#!/usr/bin/env node
/**
 * Prove the live engine can still do the thing it sells: run one audit against
 * a real site, then download, verify and render what a customer would receive.
 *
 * The other checks in this repository ask questions *about* the deployment —
 * which rule table it runs, whether a page answers. None of them runs an audit.
 * That leaves the most expensive path in the product unwatched: a change can
 * keep `/api/health` green and every page loading while the crawl, the scoring,
 * the seal or the dossier download is broken, and the first person to find out
 * is a paying customer.
 *
 * What it asserts, in order, and why each step is not redundant:
 *
 *   1. the audit finishes and produces a result — the phases, the score and the
 *      findings come back over the same stream the console reads;
 *   2. the record is in the store, not only on the stream — an audit that is
 *      shown and then lost cannot be re-downloaded or compared;
 *   3. the sealed dossier downloads, and its hash chain replays *here*, in a
 *      process that does not trust the host that produced it;
 *   4. the host's own verifier agrees, including the HMAC — the one claim a
 *      customer cannot check without the operator's key;
 *   5. the dossier renders to a PDF with the same builder the console calls, and
 *      those bytes survive the download route unchanged. The route is the part a
 *      browser really uses, and it has taken payload-shape bugs before.
 *
 * Attempts, and why the check has them. An audit is a two-minute stream through
 * a TLS proxy while a browser on the other side crawls; a dropped connection
 * mid-crawl says nothing about the product. The first version of this script
 * treated that as a failure and reported a broken deployment that was not
 * broken — the run died at the `scripts` phase with `TypeError: terminated`.
 * Every attempt is a fresh audit, so the retry costs a second crawl and hides
 * nothing: the phases it prints show how far each one got, and only the last
 * failure is what the run reports.
 *
 * It cleans up after itself in one respect only: the record stays in the store.
 * The dossier is the proof, a stored dossier is what a customer can be shown,
 * and one record per week sits comfortably inside the store's own bound.
 *
 *   npm run audit:live
 *   LIVE_AUDIT_TARGET=https://example.com npm run audit:live
 *
 * Exit codes: 0 every step passed, 1 something above failed, 2 it could not
 * start (no token, no engine address).
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { EvidenceLedger } from "../server/engine/ledger.js";
import { dossierAttachment } from "../src/lib/pdf.js";

/** The published site: real pages, real crawl, and our own target. */
export const DEFAULT_TARGET = "https://erdalbirinci.github.io/AuditForWhat/";
export const DEFAULT_ENGINE =
  "https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io";

/**
 * The floor a passing run has to clear.
 *
 * Not 100: a site can legitimately lose a few points to a new tracker or a
 * missing heading, and a check that treats any movement as a broken deployment
 * is a check that gets muted. What must not pass is a *blocking* finding — the
 * verdict the engine itself calls a failure — or a score so low that the audit
 * plainly did not see the site.
 */
export const DEFAULT_MIN_SCORE = 70;

/** Attempts at the audit itself. A dropped stream is the network, not the product. */
const ATTEMPTS = Math.max(1, Number(process.env.LIVE_AUDIT_ATTEMPTS ?? 3) || 3);
const RETRY_MS = 5_000;

export interface ScoreInput {
  score: number;
  blockingFindings: number;
  minScore: number;
}

/** Why a finished audit is not a passing one, or `[]`. */
export function scoreProblems(input: ScoreInput): string[] {
  const problems: string[] = [];
  if (!Number.isFinite(input.score)) {
    problems.push("the result carried no numeric score");
  } else if (input.score < input.minScore) {
    problems.push(
      `scored ${input.score}/100, below the floor of ${input.minScore} — the audit ran but did not really see the site`,
    );
  }
  if (input.blockingFindings > 0) {
    problems.push(
      `carries ${input.blockingFindings} blocking finding(s): the engine's own verdict on this target is a failure`,
    );
  }
  return problems;
}

export interface SealInput {
  chainOk: boolean;
  rootMatches: boolean;
  recordMatches: boolean | null;
  signatureVerified: boolean | null;
}

/**
 * Why a downloaded dossier does not verify, or `[]`.
 *
 * `null` is treated as a failure rather than a pass for both the record digest
 * and the signature: this host holds the operator key and stamps its own
 * dossiers, so "not checkable here" on a dossier it just produced means the two
 * halves of the seal are not the ones this deployment is configured with — the
 * condition a reader would otherwise discover while trying to verify by hand.
 */
export function sealProblems(input: SealInput): string[] {
  const problems: string[] = [];
  if (!input.chainOk)
    problems.push("the evidence chain does not replay from genesis");
  if (!input.rootMatches)
    problems.push("the last chain value is not the seal's root");
  if (input.recordMatches !== true) {
    problems.push(
      input.recordMatches === null
        ? "the seal carries no record digest, so the record itself is not committed to"
        : "the record no longer hashes to the digest in its seal",
    );
  }
  if (input.signatureVerified !== true) {
    problems.push(
      input.signatureVerified === null
        ? "the host could not check its own signature: the operator key is missing or has another id"
        : "the seal's HMAC does not verify under the operator key",
    );
  }
  return problems;
}

/** A PDF begins with `%PDF-` and ends with an end-of-file marker. */
export function pdfProblems(head: string, tail: string): string[] {
  const problems: string[] = [];
  if (head !== "%PDF-")
    problems.push(
      `the file does not start with %PDF- (saw ${JSON.stringify(head)})`,
    );
  if (!tail.includes("%%EOF"))
    problems.push("the file has no %%EOF trailer, so it is truncated");
  return problems;
}

interface AuditResultLike {
  id: string;
  canonicalUrl: string;
  finishedAt: string;
  scorecard: {
    overall: number;
    verdict: string;
    blockingFindings: number;
    manualFindings?: number;
  };
  frameworks: { binding?: boolean; findings?: unknown[] }[];
  crawl: { pages?: unknown[] };
  ledger: unknown[];
  seal: { root: string; keyId?: string; recordDigest?: string };
}

interface AuditEventLike {
  type?: string;
  phase?: { id: string; status: string };
  level?: string;
  message?: string;
  result?: AuditResultLike;
}

const ENGINE = (
  process.env.VERIFY_ENGINE_ORIGIN ||
  process.env.LIVE_AUDIT_ENGINE ||
  DEFAULT_ENGINE
).replace(/\/+$/, "");
const TARGET = (process.env.LIVE_AUDIT_TARGET || DEFAULT_TARGET).trim();
const MIN_SCORE = Number(process.env.LIVE_AUDIT_MIN_SCORE ?? DEFAULT_MIN_SCORE);
const ARTIFACTS = process.env.LIVE_AUDIT_ARTIFACT_DIR || "evidence";
const TOKEN = (process.env.SA_API_TOKEN ?? "").trim();

const out = (line: string) => process.stdout.write(`${line}\n`);
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const kb = (bytes: Buffer) => `${(bytes.byteLength / 1024).toFixed(1)} kB`;
const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * One audit, start to finish, over the stream the console reads.
 *
 * It throws rather than returning a verdict, and the caller decides what a
 * throw means: the only thing this function knows is that it did not get a
 * result, which is not yet a statement about the deployment.
 */
async function auditOnce(
  auth: Record<string, string>,
): Promise<AuditResultLike> {
  let response: Response;
  try {
    response = await fetch(`${ENGINE}/api/audits`, {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: JSON.stringify({ url: TARGET, operator: "ci live audit" }),
      signal: AbortSignal.timeout(240_000),
    });
  } catch (error) {
    throw new Error(`the audit request failed: ${reason(error)}`);
  }
  if (response.status !== 200 || !response.body) {
    throw new Error(
      `the audit was refused: ${response.status} ${(
        await response.text()
      ).slice(0, 300)}`,
    );
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let result: AuditResultLike | null = null;
  let failed: string | null = null;
  try {
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      let at: number;
      while ((at = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const event = JSON.parse(line.slice(6)) as AuditEventLike;
          if (event.type === "phase" && event.phase?.status === "done") {
            out(`   done ${event.phase.id}`);
          }
          if (event.type === "log" && event.level && event.level !== "info") {
            out(`   ${event.level}: ${event.message}`);
          }
          if (event.type === "done" && event.result) result = event.result;
          if (event.type === "failed") {
            failed = String(event.message ?? "no reason given");
          }
        }
      }
    }
  } catch (error) {
    // A stream that ends early is a transport fact. What arrived before it is
    // printed above, so the reader can see how far the audit got.
    throw new Error(`the audit stream was cut off: ${reason(error)}`);
  }

  if (!result) {
    throw new Error(
      `the audit produced no result: ${failed ?? "the stream ended without a done frame"}`,
    );
  }
  return result;
}

async function main(): Promise<number> {
  if (!TOKEN) {
    process.stderr.write(
      "SA_API_TOKEN is not set. In CI it is derived from MPR_PASSPHRASE; locally, `npm run token:derive -- --write` writes it into .env.\n",
    );
    return 2;
  }
  const auth = { authorization: `Bearer ${TOKEN}` };
  const problems: string[] = [];

  out(`engine  ${ENGINE}`);
  out(`target  ${TARGET}`);
  out(`floor   ${MIN_SCORE}/100, no blocking findings\n`);

  // ── 1. the audit, retried on transport failures only ────────────────────
  out("1. run the audit");
  const started = Date.now();
  let audit: AuditResultLike | null = null;
  let lastError = "";
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (ATTEMPTS > 1) out(`   attempt ${attempt}/${ATTEMPTS}`);
    try {
      audit = await auditOnce(auth);
      break;
    } catch (error) {
      lastError = reason(error);
      out(`   ${lastError}`);
      if (attempt < ATTEMPTS) {
        out(
          `   retrying in ${RETRY_MS / 1000}s: a cut stream is the network, not the engine`,
        );
        await sleep(RETRY_MS);
      }
    }
  }
  if (!audit) {
    process.stderr.write(
      `the audit did not complete in ${ATTEMPTS} attempt(s): ${lastError}\n`,
    );
    return 1;
  }

  const frameworks = Array.isArray(audit.frameworks) ? audit.frameworks : [];
  const findings = frameworks.reduce(
    (count, framework) => count + (framework.findings?.length ?? 0),
    0,
  );
  out(
    `   ${Math.round((Date.now() - started) / 1000)}s  id=${audit.id}  score=${audit.scorecard.overall}/100  verdict=${audit.scorecard.verdict}`,
  );
  out(
    `   frameworks=${frameworks.length} binding=${frameworks.filter((entry) => entry.binding).length} findings=${findings} pages=${audit.crawl?.pages?.length ?? 0}\n`,
  );

  /* The attestation step runs after this one and has to know which record it
     speaks about: the id is the only thing that ties a declaration to the seal
     it closes. A pointer file, because scraping the id back out of the log the
     runner just tee'd is a second parser waiting to drift. */
  const recordOut = process.env.LIVE_AUDIT_RECORD_OUT;
  if (recordOut) {
    writeFileSync(recordOut, JSON.stringify({ id: audit.id }, null, 2));
  }

  problems.push(
    ...scoreProblems({
      score: audit.scorecard.overall,
      blockingFindings: audit.scorecard.blockingFindings ?? 0,
      minScore: MIN_SCORE,
    }),
  );

  // ── 2. it is in the store ───────────────────────────────────────────────
  out("2. the stored record");
  const listResponse = await fetch(`${ENGINE}/api/audits`, { headers: auth });
  const listed = (await listResponse.json()) as unknown;
  const inList =
    Array.isArray(listed) &&
    listed.some((row) => (row as { id?: unknown })?.id === audit!.id);
  const recordResponse = await fetch(`${ENGINE}/api/audits/${audit.id}`, {
    headers: auth,
  });
  const stored = (await recordResponse.json()) as AuditResultLike;
  out(`   list ${listResponse.status}: contains this id = ${inList}`);
  out(
    `   record ${recordResponse.status}: id match = ${stored.id === audit.id}\n`,
  );
  if (!inList) problems.push("the finished audit is not in the store's list");
  if (stored.id !== audit.id)
    problems.push("the stored record is not the one that was streamed");

  // ── 3. download, then verify away from the host ─────────────────────────
  out("3. download the sealed dossier");
  const dossierResponse = await fetch(
    `${ENGINE}/api/audits/${audit.id}/dossier`,
    { headers: auth },
  );
  const dossierBytes = Buffer.from(await dossierResponse.arrayBuffer());
  mkdirSync(ARTIFACTS, { recursive: true });
  const dossierPath = `${ARTIFACTS}/live-audit-${audit.id}.dossier.json`;
  writeFileSync(dossierPath, dossierBytes);
  const dossier = JSON.parse(dossierBytes.toString("utf8")) as {
    audit: AuditResultLike;
  };
  const downloaded = dossier.audit;
  out(
    `   ${dossierResponse.status} ${dossierResponse.headers.get("content-disposition") ?? ""}`,
  );
  out(
    `   ${kb(dossierBytes)} sha256=${sha(dossierBytes).slice(0, 16)}… -> ${dossierPath}\n`,
  );
  if (dossierResponse.status !== 200) {
    problems.push(`the dossier download answered ${dossierResponse.status}`);
  }

  out("4. verify it here, and on the host");
  const chain = EvidenceLedger.verifyChain(
    downloaded.ledger as Parameters<typeof EvidenceLedger.verifyChain>[0],
  );
  const lastEntry = downloaded.ledger[downloaded.ledger.length - 1] as
    { chain?: string } | undefined;
  const rootMatches = chain.ok
    ? lastEntry?.chain === downloaded.seal.root
    : false;
  const recordMatches =
    typeof downloaded.seal.recordDigest === "string"
      ? EvidenceLedger.recordDigestOf(downloaded) ===
        downloaded.seal.recordDigest
      : null;
  const verifyResponse = await fetch(
    `${ENGINE}/api/audits/${audit.id}/evidence/verify`,
    { headers: auth },
  );
  const hostVerdict = (await verifyResponse.json()) as {
    chain?: { ok?: boolean };
    rootMatches?: boolean;
    recordMatches?: boolean | null;
    signatureVerified?: boolean | null;
  };
  out(
    `   local:  entries=${downloaded.ledger.length} chain=${chain.ok} root=${rootMatches} record=${recordMatches}`,
  );
  out(
    `   host:   ${verifyResponse.status} chain=${hostVerdict.chain?.ok} root=${hostVerdict.rootMatches} record=${hostVerdict.recordMatches} signature=${hostVerdict.signatureVerified}\n`,
  );
  problems.push(
    ...sealProblems({
      chainOk: chain.ok,
      rootMatches,
      recordMatches,
      signatureVerified:
        hostVerdict.chain?.ok === true &&
        hostVerdict.rootMatches === true &&
        hostVerdict.recordMatches === true
          ? hostVerdict.signatureVerified === true
          : (hostVerdict.signatureVerified ?? null),
    }),
  );

  // ── 4. the customer's file, and the route a browser uses ────────────────
  out("5. render the customer dossier");
  const pdf = await dossierAttachment(downloaded as never, "en");
  const pdfBytes = Buffer.from(pdf.base64, "base64");
  const pdfPath = `${ARTIFACTS}/live-audit-${audit.id}.pdf`;
  writeFileSync(pdfPath, pdfBytes);
  const head = pdfBytes.subarray(0, 5).toString("latin1");
  const tail = pdfBytes.subarray(-1024).toString("latin1");
  out(`   ${pdf.filename}`);
  out(
    `   ${kb(pdfBytes)} sha256=${sha(pdfBytes).slice(0, 16)}… -> ${pdfPath}\n`,
  );
  problems.push(...pdfProblems(head, tail));

  out("6. hand those bytes back through the download route");
  const downloadResponse = await fetch(
    `${ENGINE}/api/download?filename=${encodeURIComponent(pdf.filename)}`,
    {
      method: "POST",
      headers: { ...auth, "content-type": "application/pdf" },
      body: pdfBytes,
    },
  );
  const returned = Buffer.from(await downloadResponse.arrayBuffer());
  const identical = sha(returned) === sha(pdfBytes);
  out(
    `   ${downloadResponse.status} ${kb(returned)} identical=${identical} ${downloadResponse.headers.get("content-disposition") ?? ""}\n`,
  );
  if (downloadResponse.status !== 200) {
    problems.push(`the download route answered ${downloadResponse.status}`);
  }
  if (!identical)
    problems.push(
      "the download route returned different bytes than it was sent",
    );

  if (problems.length > 0) {
    process.stderr.write("the live audit did not pass:\n");
    for (const problem of problems) process.stderr.write(`  - ${problem}\n`);
    return 1;
  }
  out("RESULT: audit ran, dossier verified, report rendered and downloadable.");
  return 0;
}

/* Only when run directly: the tests import the pure checks above. */
const invoked =
  process.argv[1] !== undefined &&
  (await import("node:url")).pathToFileURL(process.argv[1]).href ===
    import.meta.url;
if (invoked) {
  main()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      process.stderr.write(
        `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
      );
      process.exit(1);
    });
}
