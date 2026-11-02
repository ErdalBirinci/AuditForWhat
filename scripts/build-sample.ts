/**
 * Pre-render the sample dossier that ships with the static build.
 *
 * A static host has no process to ask. The report, the remediation documents
 * and the evidence verification are all produced by this server's own code, so
 * the honest thing is to run that code once here and freeze the answers, rather
 * than reimplement any part of it in the browser. Nothing below computes a
 * result the server could not: it calls the same `generate`, the same
 * `verifyChain`, and writes what they return.
 *
 *   npm run sample
 *
 * Output lands in `src/sample/` and is imported by `src/api.ts`, which serves
 * it whenever `/api/health` does not answer — so the same bundle is a working
 * client against a live server and a self-contained preview without one.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { EvidenceLedger } from "../server/engine/ledger.js";
import { generate, isoDate } from "../server/engine/remediation.js";
import { config } from "../server/config.js";
import { auditRecordId, isAuditRecord } from "../server/recordEntry.js";
import type { AuditResult } from "../server/types.js";
import type {
  RemediationDoc,
  RemediationRequest,
} from "../server/engine/remediation.js";

/** The target frozen into the bundle: reserved by IANA for documentation, so
 *  publishing an assessment of it makes no claim about anybody's site. */
const SAMPLE_CANONICAL = "https://example.com/";

const ROOT = resolve(import.meta.dirname, "..");
const AUDITS = join(ROOT, "data", "audits");
const OUT = join(ROOT, "src", "sample");

interface AuditSummary {
  id: string;
  target: string;
  canonicalUrl: string;
  finishedAt: string;
  durationMs: number;
  score: number;
  verdict: AuditResult["scorecard"]["verdict"];
  hostingRegion: AuditResult["territoriality"]["hostingRegion"];
  bindingFrameworks: number;
  engine: string;
}

const DOCUMENTS = [
  "privacy-policy",
  "cookie-banner",
  "security-txt",
  "accessibility-statement",
  "ai-disclosure",
];

/**
 * The source record to freeze.
 *
 * Locally that is the newest audit of the sample target on disk. In CI there is
 * no `data/` at all: it is gitignored, because an audit of somebody's site is
 * not this repository's to publish, so the checkout has no records to read and
 * the committed sample stands in as the input.
 *
 * Falling back does not weaken the step, which is the only reason it runs in
 * CI. What it checks is that `generate` and `verifyChain`, as the engine stands
 * today, still produce the answers the committed files hold. Reading those
 * files back as input keeps that check running on a machine holding no other
 * copy of the audit, and a change to either function surfaces as a diff — which
 * is the deploy picking up the engine it actually shipped rather than the one
 * the freeze was originally taken against.
 */
async function pickAudit(): Promise<AuditResult> {
  let files: string[] = [];
  try {
    files = (await readdir(AUDITS)).filter((f) => auditRecordId(f) !== null);
  } catch {
    /* no data directory on this machine — the committed record is the source */
  }

  const matches: AuditResult[] = [];
  for (const file of files) {
    try {
      /* A store directory holds `<id>.json` and `<id>.summary.json` beside
         it, and the freeze used to read both as audits: the summary carries
         the sample target, so it matched, and `generate` then died on the
         first field a summary does not carry. That took `npm run sample` —
         and with it `predeploy` — down on a file the engine had written
         itself. A file is a record only if its name and its shape both say so. */
      const parsed: unknown = JSON.parse(
        await readFile(join(AUDITS, file), "utf8"),
      );
      if (!isAuditRecord(parsed)) continue;
      if (parsed.id !== auditRecordId(file)) continue;
      if (parsed.canonicalUrl === SAMPLE_CANONICAL) matches.push(parsed);
    } catch {
      /* an unreadable record is not a reason to fail the freeze */
    }
  }
  if (matches.length > 0) {
    matches.sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1));
    return matches[0] as AuditResult;
  }

  try {
    const committed: unknown = JSON.parse(
      await readFile(join(OUT, "audit.json"), "utf8"),
    );
    if (isAuditRecord(committed) && committed.canonicalUrl === SAMPLE_CANONICAL)
      return committed;
  } catch {
    /* nothing to fall back to */
  }
  throw new Error(
    `No audit of ${SAMPLE_CANONICAL} in ${AUDITS} and no committed sample in ${OUT}. Run an audit first.`,
  );
}

/**
 * The `/api/health` body, minus `browserTransport`.
 *
 * That field reports `findBrowser()` — a search of *this* machine's disk. It is
 * correct on the process that is serving, and meaningless in a file: freezing
 * it would record the browser installed on the laptop that ran `npm run
 * sample` and assert it about whoever opens the preview. The preview describes
 * the engine, which is what the number is for.
 */
function healthInfo(): Record<string, unknown> {
  return {
    ok: true,
    version: config.version,
    engine: {
      analysis: "local heuristic rule engine",
      remote: false,
    },
    crawl: {
      maxPages: config.crawl.maxPages,
      maxDepth: config.crawl.maxDepth,
      userAgent: config.crawl.userAgent,
    },
  };
}

function summarise(audit: AuditResult): AuditSummary {
  return {
    id: audit.id,
    target: audit.target,
    canonicalUrl: audit.canonicalUrl,
    finishedAt: audit.finishedAt,
    durationMs: audit.durationMs,
    score: audit.scorecard.overall,
    verdict: audit.scorecard.verdict,
    hostingRegion: audit.territoriality.hostingRegion,
    bindingFrameworks: audit.frameworks.filter((framework) => framework.binding)
      .length,
    engine: audit.engine.primary,
  };
}

/**
 * The verification the `evidence/verify` route would answer with, reproduced
 * from that route's own expression rather than from a description of it: the
 * chain is checked here, and the root is compared to the last entry here, so a
 * divergence between the two would show up as a failing preview rather than as
 * a preview that quietly agrees with itself.
 */
function verify(audit: AuditResult): Record<string, unknown> {
  const chain = EvidenceLedger.verifyChain(audit.ledger);
  const rootMatches =
    chain.ok && audit.ledger.length > 0
      ? audit.ledger[audit.ledger.length - 1]?.chain === audit.seal.root
      : audit.ledger.length === 0;

  return {
    auditId: audit.id,
    chain,
    rootMatches,
    seal: {
      algorithm: audit.seal.signatureAlgorithm,
      keyId: audit.seal.keyId,
      sealedAt: audit.seal.sealedAt,
      entries: audit.seal.entries,
      root: audit.seal.root,
      signature: audit.seal.signature,
      signatureVerifiableHere: false,
      note: "The chain can be verified from the entries alone and has been. The HMAC signature can only be verified by whoever holds the operator key, which is the point of it: an attacker who can rewrite the stored entries can also rewrite a signature computed from a key they do not hold.",
    },
    instructions: audit.seal.verificationInstructions,
  };
}

async function main(): Promise<void> {
  const audit = await pickAudit();
  await mkdir(OUT, { recursive: true });

  // A generated file is only as stable as the clock it was written against.
  // Pinning the date keeps a re-run from rewriting every document that says
  // when it was produced, which would make the diff unreadable for no reason.
  const request = {
    auditId: audit.id,
    generatedAt: isoDate(),
  } as RemediationRequest;
  const documents = Object.fromEntries(
    DOCUMENTS.map((id) => {
      const doc = generate(id, audit, request);
      if (!doc)
        throw new Error(`Generator "${id}" did not produce a document.`);
      return [
        id,
        {
          doc: doc as RemediationDoc,
          sourceAudit: audit.id,
          personalised: true,
        },
      ];
    }),
  );

  const files: [string, unknown][] = [
    ["audit.json", audit],
    ["summary.json", summarise(audit)],
    ["verify.json", verify(audit)],
    ["remediation.json", documents],
    // Read from `config` rather than retyped here: the preview's health
    // response must describe the same engine as the real one, and a copy of
    // its numbers would drift the moment CRAWL_MAX_PAGES changed.
    ["health.json", healthInfo()],
  ];

  let total = 0;
  for (const [name, data] of files) {
    const json = `${JSON.stringify(data)}\n`;
    await writeFile(join(OUT, name), json, "utf8");
    total += json.length;
    console.log(`  src/sample/${name}  ${Math.round(json.length / 1024)}KB`);
  }
  console.log(
    `\nSample frozen: ${audit.id} (${audit.scorecard.overall}/100, ${audit.scorecard.verdict}).`,
  );
  console.log(
    `Total ${(total / 1024).toFixed(0)}KB, generated ${new Date().toISOString()}.`,
  );
}

await main();
