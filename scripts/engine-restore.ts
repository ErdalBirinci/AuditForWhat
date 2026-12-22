#!/usr/bin/env node
/**
 * Put a backup back, on this engine or on a fresh one.
 *
 *   npm run engine:restore -- --bundle backups/auditforwhat-store-….json \
 *     --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
 *
 * The restore path already existed as an endpoint: it reads the document as a
 * stream, verifies every record's chain, root and HMAC before storing it, and
 * refuses a picture whose bytes do not hash to what the sealed record names. It
 * is not re-implemented here. What the endpoint cannot do is decide how much to
 * send at once, and that is the whole of this script:
 *
 *   - the engine's body limit is 12 MB by default and a real store is larger
 *     than that (the store this was written against is 18 MB for 53 dossiers),
 *     so a single POST is refused before the importer ever sees it;
 *   - a document is therefore split into batches that each fit, and each batch
 *     is a complete, valid export document — the importer accepts the store in
 *     as many pieces as arrive, because records are independent and a capture
 *     only needs its own record to be present.
 *
 * Order matters in one direction: records go before captures inside a batch,
 * and a batch that carries captures carries the records they belong to.
 *
 * The run fails if any record's signature comes back `mismatch`, which is the
 * one verdict that means the file was altered rather than merely sealed under a
 * key this host does not hold.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface Batch {
  records: unknown[];
  captures: unknown[];
  bytes: number;
}

/** Room for the wrapper: version, timestamp, engine, counts, brackets. */
const DOCUMENT_OVERHEAD = 512;

function sizeOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

/**
 * Split a store into documents the engine will accept.
 *
 * Greedy and in file order, because the alternative — packing by some measure
 * of "importance" — would make the batches depend on the contents in a way
 * nobody could predict from the size of the file. A record larger than the
 * budget gets a batch of its own and is reported: it will be refused for being
 * over the limit, and the operator needs to know which record and why rather
 * than see the run stop with a 413 and no name.
 */
export function planBatches(
  records: unknown[],
  captures: unknown[],
  maxBytes: number,
): { batches: Batch[]; oversized: string[] } {
  const budget = Math.max(1024, maxBytes);
  const batches: Batch[] = [];
  const oversized: string[] = [];
  let current: Batch = { records: [], captures: [], bytes: DOCUMENT_OVERHEAD };

  const flush = () => {
    if (current.records.length > 0 || current.captures.length > 0) {
      batches.push(current);
    }
    current = { records: [], captures: [], bytes: DOCUMENT_OVERHEAD };
  };

  for (const record of records) {
    const size = sizeOf(record) + 1;
    const id = (record as { id?: unknown })?.id;
    if (DOCUMENT_OVERHEAD + size > budget) {
      oversized.push(typeof id === "string" ? id : "(record without an id)");
    }
    if (current.bytes + size > budget) flush();
    current.records.push(record);
    current.bytes += size;
  }

  // Captures go with their record's batch when they fit there; a picture whose
  // record is in another batch (or whose audit the batch does not carry) gets a
  // batch of its own, which the importer refuses cleanly rather than silently.
  for (const capture of captures) {
    const audit = (capture as { audit?: unknown })?.audit;
    const size = sizeOf(capture) + 1;
    const host = batches.find(
      (batch) =>
        batch.bytes + size <= budget &&
        batch.records.some(
          (record) => (record as { id?: unknown })?.id === audit,
        ),
    );
    if (host) {
      host.captures.push(capture);
      host.bytes += size;
      continue;
    }
    if (current.bytes + size > budget) flush();
    current.captures.push(capture);
    current.bytes += size;
  }
  flush();

  return { batches, oversized };
}

/** One batch as the document the importer reads. */
export function batchDocument(batch: Batch, exportedAt: string) {
  return {
    version: 2,
    exportedAt,
    engine: "engine:restore",
    records: batch.records,
    captures: batch.captures,
    count: batch.records.length,
    captureCount: batch.captures.length,
  };
}

interface Args {
  bundle: string;
  origin: string;
  token: string;
  batchBytes: number;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    bundle: "",
    origin: (process.env.SA_ENGINE_ORIGIN ?? "").replace(/\/+$/, ""),
    token: process.env.SA_API_TOKEN ?? "",
    batchBytes: 8_000_000,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--bundle") args.bundle = argv[++index] ?? "";
    else if (arg === "--origin")
      args.origin = (argv[++index] ?? "").replace(/\/+$/, "");
    else if (arg === "--batch-bytes")
      args.batchBytes = Number(argv[++index] ?? args.batchBytes);
    else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        "usage: engine:restore --bundle <file.json> --origin https://<engine> [--batch-bytes 8000000]\n",
      );
      process.exit(0);
    } else throw new Error(`unknown argument ${arg}`);
  }
  if (!args.bundle) throw new Error("--bundle is required");
  if (!args.origin)
    throw new Error("--origin is required (or set SA_ENGINE_ORIGIN)");
  if (!args.token)
    throw new Error(
      "SA_API_TOKEN is not set; derive it with `npm run token:derive`",
    );
  return args;
}

async function call(
  url: string,
  token: string,
  init: RequestInit = {},
  attempt = 1,
): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    cache: "no-store",
  });
  // The write limiter answers 429 when a restore of many batches arrives faster
  // than it is willing to count; waiting is the whole fix, and it is what an
  // operator would do by hand.
  if ((response.status === 429 || response.status >= 500) && attempt <= 3) {
    await new Promise((done) => setTimeout(done, 1_000 * attempt));
    return call(url, token, init, attempt + 1);
  }
  return response;
}

interface ImportReply {
  imported?: number;
  skipped?: number;
  signature?: { verified?: number; notCheckable?: number; mismatch?: number };
  captures?: { written?: number; skipped?: number; refused?: number };
  error?: string;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const file = resolve(args.bundle);
  const document = JSON.parse(readFileSync(file, "utf8")) as {
    records?: unknown[];
    captures?: unknown[];
    exportedAt?: string;
  };
  const records = Array.isArray(document.records) ? document.records : [];
  const captures = Array.isArray(document.captures) ? document.captures : [];
  if (records.length === 0) throw new Error(`${file} holds no records`);

  const before = await call(`${args.origin}/api/audits`, args.token);
  if (!before.ok)
    throw new Error(`/api/audits answered ${before.status} before the restore`);
  const listed = (await before.json()) as unknown[] | { audits?: unknown[] };
  const heldBefore = Array.isArray(listed)
    ? listed.length
    : (listed.audits ?? []).length;

  const { batches, oversized } = planBatches(
    records,
    captures,
    args.batchBytes,
  );
  process.stdout.write(
    `Restoring ${records.length} record(s) and ${captures.length} capture(s) into ${args.origin}\n` +
      `  ${batches.length} batch(es), engine holds ${heldBefore} record(s) now\n`,
  );
  for (const id of oversized)
    process.stdout.write(`  too large for one request even alone: ${id}\n`);

  let imported = 0;
  let skipped = 0;
  let mismatch = 0;
  let notCheckable = 0;
  let written = 0;
  let refusedCaptures = 0;

  for (const [index, batch] of batches.entries()) {
    const response = await call(
      `${args.origin}/api/audits/import`,
      args.token,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          batchDocument(batch, document.exportedAt ?? new Date().toISOString()),
        ),
      },
    );
    const reply = (await response.json().catch(() => ({}))) as ImportReply;
    if (!response.ok) {
      process.stdout.write(
        `  batch ${index + 1}/${batches.length} refused (${response.status}): ${reply.error ?? "no message"}\n`,
      );
      process.exitCode = 1;
      continue;
    }
    imported += reply.imported ?? 0;
    skipped += reply.skipped ?? 0;
    mismatch += reply.signature?.mismatch ?? 0;
    notCheckable += reply.signature?.notCheckable ?? 0;
    written += reply.captures?.written ?? 0;
    refusedCaptures += reply.captures?.refused ?? 0;
    process.stdout.write(
      `  batch ${index + 1}/${batches.length}: ${reply.imported ?? 0} imported, ${reply.skipped ?? 0} already held\n`,
    );
  }

  const after = await call(`${args.origin}/api/audits`, args.token);
  const listedAfter = (await after.json()) as
    unknown[] | { audits?: unknown[] };
  const heldAfter = Array.isArray(listedAfter)
    ? listedAfter.length
    : (listedAfter.audits ?? []).length;

  process.stdout.write(
    `\n  imported       ${imported}\n` +
      `  already held   ${skipped}\n` +
      `  signatures     ${notCheckable} not checkable here, ${mismatch} mismatch\n` +
      `  captures       ${written} written, ${refusedCaptures} refused\n` +
      `  store now      ${heldAfter} record(s) (was ${heldBefore})\n`,
  );

  if (mismatch > 0) {
    process.stdout.write(
      `\nFAILED: ${mismatch} record(s) carry a signature that does not verify — the bundle was altered after it was sealed, and those records were refused.\n`,
    );
    process.exitCode = 1;
  } else if (imported + skipped < records.length) {
    process.stdout.write(
      `\nFAILED: ${records.length - imported - skipped} record(s) in the bundle were neither imported nor already held.\n`,
    );
    process.exitCode = 1;
  } else {
    process.stdout.write(
      `\nRestored. Verify with:\n  curl -s ${args.origin}/api/health\n`,
    );
  }
}

// Only run when invoked, so a test can import the planner without a network.
if (process.argv[1] && process.argv[1].endsWith("engine-restore.ts")) {
  main().catch((error) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  });
}
