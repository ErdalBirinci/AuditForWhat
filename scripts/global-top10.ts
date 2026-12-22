#!/usr/bin/env node
/**
 * Run the monthly top-ten audit and publish what it measured.
 *
 * The landing page's table is not a handwritten list: every figure in it came
 * out of this engine against a public landing page. That property only holds if
 * the list is produced by a run someone can repeat, so this script does the
 * whole loop — audit each domain, write this month's snapshot to
 * `data/globalTop10/<YYYY-MM>.json`, then regenerate the module the site
 * imports from the newest two snapshots.
 *
 *   npm run top10:refresh                 # this month, live engine
 *   npm run top10:render                  # re-render from the snapshots, no crawl
 *   GLOBAL_TOP10_MONTH=2026-12 npm run top10:refresh
 *
 * A domain that answers with a challenge is carried as `blocked` with the
 * reason, not dropped and not scored: the gap is part of what the table is
 * honest about, and a page nobody read cannot have a number.
 *
 * Exit codes: 0 a snapshot was written, 1 nothing measured at all, 2 no token.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { format } from "prettier";
import {
  buildTable,
  monthOf,
  renderModule,
  type WorldCategory,
  type WorldSnapshot,
  type WorldSnapshotEntry,
} from "../src/data/top10History.js";

const ROOT = resolve(import.meta.dirname, "..");
const DIR = join(ROOT, "data", "globalTop10");
const MODULE = join(ROOT, "src", "data", "globalTop10.ts");

/** The engine that does the work. Same default the live checks use. */
const ENGINE = (
  process.env.GLOBAL_TOP10_ENGINE ||
  process.env.LIVE_AUDIT_ENGINE ||
  "https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io"
).replace(/\/+$/, "");
const TOKEN = (process.env.SA_API_TOKEN ?? "").trim();

/**
 * The ten domains and their rank, fixed by the public traffic rankings rather
 * than by this engine's opinion of them. Changing this list means changing the
 * claim the section makes, so it is a reviewable edit, not a runtime input.
 */
export const DOMAINS: {
  rank: number;
  domain: string;
  category: WorldCategory;
}[] = [
  { rank: 1, domain: "google.com", category: "search" },
  { rank: 2, domain: "youtube.com", category: "video" },
  { rank: 3, domain: "facebook.com", category: "social" },
  { rank: 4, domain: "chatgpt.com", category: "ai" },
  { rank: 5, domain: "instagram.com", category: "social" },
  { rank: 6, domain: "reddit.com", category: "community" },
  { rank: 7, domain: "whatsapp.com", category: "messaging" },
  { rank: 8, domain: "x.com", category: "social" },
  { rank: 9, domain: "wikipedia.org", category: "reference" },
  { rank: 10, domain: "tiktok.com", category: "video" },
];

/** The ranking both sources agreed on when the list was fixed. */
const SOURCE =
  "Semrush Traffic Analytics (September 2026) and Similarweb (August 2026)";

const MONTH =
  (process.env.GLOBAL_TOP10_MONTH ?? "").trim() || monthOf(new Date());
const MEASURED_AT =
  (process.env.GLOBAL_TOP10_MEASURED_AT ?? "").trim() ||
  new Date().toISOString().slice(0, 10);

/** A crawl of a busy site is a browser on the other side; one attempt, then one retry. */
const ATTEMPTS = 2;
const AUDIT_TIMEOUT_MS = 300_000;
const RETRY_MS = 5_000;

interface AuditResultLike {
  id: string;
  scorecard?: { overall?: number; verdict?: string; blockingFindings?: number };
  crawl?: { pages?: unknown[] };
}

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

async function auditDomain(domain: string): Promise<WorldSnapshotEntry> {
  const base = {
    rank: DOMAINS.find((entry) => entry.domain === domain)!.rank,
    domain,
    category: DOMAINS.find((entry) => entry.domain === domain)!.category,
  };
  let lastError = "";

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${ENGINE}/api/audits`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${TOKEN}`,
        },
        body: JSON.stringify({
          url: `https://${domain}/`,
          operator: `monthly top ten ${MONTH}`,
        }),
        signal: AbortSignal.timeout(AUDIT_TIMEOUT_MS),
      });
      if (response.status !== 200 || !response.body) {
        throw new Error(
          `audit refused: ${response.status} ${(await response.text()).slice(0, 200)}`,
        );
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let result: AuditResultLike | null = null;
      let failed: string | null = null;
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        let at: number;
        while ((at = buffer.indexOf("\n\n")) !== -1) {
          const frame = buffer.slice(0, at);
          buffer = buffer.slice(at + 2);
          for (const line of frame.split("\n")) {
            if (!line.startsWith("data: ")) continue;
            const event = JSON.parse(line.slice(6)) as {
              type?: string;
              message?: string;
              result?: AuditResultLike;
            };
            if (event.type === "done" && event.result) result = event.result;
            if (event.type === "failed") failed = String(event.message ?? "");
          }
        }
      }
      if (!result) {
        throw new Error(
          `no result: ${failed ?? "the stream ended without a done frame"}`,
        );
      }

      const overall = result.scorecard?.overall;
      const verdict = result.scorecard?.verdict;
      if (typeof overall !== "number") {
        throw new Error("the result carried no numeric score");
      }
      return {
        ...base,
        status: "measured",
        score: Math.round(overall),
        verdict:
          verdict === "pass" || verdict === "warn" || verdict === "fail"
            ? verdict
            : "fail",
        pages: Array.isArray(result.crawl?.pages)
          ? result.crawl!.pages!.length
          : 0,
        blocking: Number(result.scorecard?.blockingFindings ?? 0),
        note: null,
        auditId: result.id ?? null,
      };
    } catch (error) {
      lastError = reason(error);
      process.stdout.write(`   ${domain}: ${lastError}\n`);
      if (attempt < ATTEMPTS) {
        await new Promise((done) => setTimeout(done, RETRY_MS));
      }
    }
  }

  /* Not dropped and not scored: the row says the page could not be read, and
     the reason travels with it so the gap can be checked. */
  return {
    ...base,
    status: "blocked",
    score: null,
    verdict: null,
    pages: 0,
    blocking: 0,
    /* Neutral about cause on purpose: a 503 from the engine and a
       challenge from the site look the same from here, and blaming the site
       for our own host's refusal would be a false claim on a public page. */
    note: `The crawl did not complete: ${lastError.slice(0, 180)}`,
    auditId: null,
  };
}

async function loadSnapshots(): Promise<WorldSnapshot[]> {
  const names = (await readdir(DIR)).filter((name) => name.endsWith(".json"));
  const snapshots: WorldSnapshot[] = [];
  for (const name of names) {
    const parsed = JSON.parse(
      await readFile(join(DIR, name), "utf8"),
    ) as WorldSnapshot;
    snapshots.push(parsed);
  }
  return snapshots;
}

async function publish(snapshots: WorldSnapshot[]): Promise<void> {
  const source = await format(renderModule(snapshots), {
    parser: "typescript",
  });
  await writeFile(MODULE, source.replace(/\n/g, "\r\n"));
  const table = buildTable(snapshots);
  process.stdout.write(
    `\nwrote ${table.month} (${table.entries.length} rows, ` +
      `${table.previousMonth ? `compared with ${table.previousMonth}` : "first month"})\n`,
  );
}

async function main(): Promise<number> {
  await mkdir(DIR, { recursive: true });

  if (process.argv.includes("--render-only")) {
    await publish(await loadSnapshots());
    return 0;
  }

  if (!TOKEN) {
    process.stderr.write(
      "SA_API_TOKEN is not set. In CI it is derived from MPR_PASSPHRASE; locally, `npm run token:derive -- --write` writes it into .env.\n",
    );
    return 2;
  }

  process.stdout.write(`engine ${ENGINE}\nmonth  ${MONTH}\n\n`);

  const entries: WorldSnapshotEntry[] = [];
  for (const { domain } of DOMAINS) {
    process.stdout.write(`${domain}\n`);
    entries.push(await auditDomain(domain));
  }

  const snapshot: WorldSnapshot = {
    month: MONTH,
    measuredAt: MEASURED_AT,
    source: SOURCE,
    entries,
  };
  await writeFile(
    join(DIR, `${MONTH}.json`),
    `${JSON.stringify(snapshot, null, 2)}\n`,
  );

  await publish(await loadSnapshots());

  const measured = entries.filter(
    (entry) => entry.status === "measured",
  ).length;
  process.stdout.write(`measured ${measured}/${entries.length}\n`);
  if (measured === 0) {
    process.stderr.write(
      "no domain produced a score, so this run says nothing about the web\n",
    );
    return 1;
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    process.stderr.write(`${reason(error)}\n`);
    process.exit(1);
  },
);
