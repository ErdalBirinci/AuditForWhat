import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { AuditResult } from "./types.js";
import { config } from "./config.js";

/**
 * Audit store.
 *
 * Audits hold the full evidence chain, so they are large, and an operator
 * running this against a client's infrastructure should not leave a copy of
 * that client's compliance evidence on a shared host unless they mean to.
 * That concern is why persistence is opt-out rather than unconditional.
 *
 * Two things about the previous shape stopped it being a store rather than a
 * cache: it kept every full audit in memory, and it dropped the twenty-sixth
 * with no way to raise the ceiling. An operator who ran a weekly re-audit for
 * six months lost the beginning of it, and a process restart after a busy
 * afternoon had to parse every stored audit to answer the one question the
 * list view asks.
 *
 * So the directory is the record, and it is read in two layers:
 *
 *   <id>.json          the full audit, read when its report is opened
 *   <id>.summary.json  the few fields the list view needs, read once at boot
 *
 * The summary file is derived state — losing it costs a re-parse, never an
 * audit — and older directories that only have the full files are migrated on
 * the way in. Only a bounded number of full audits are held in memory
 * (`SA_CACHE_AUDITS`), so a store of five hundred audits costs five hundred
 * small summaries rather than a gigabyte of resident JSON.
 *
 *   SA_PERSIST=0        keep audits in memory only; nothing touches disk
 *   SA_PERSIST_DIR      override the directory (default <cwd>/data/audits)
 *   SA_MAX_AUDITS       how many audits are kept before the oldest is dropped
 *   SA_CACHE_AUDITS     how many full audits stay resident
 *
 * Files are written atomically — a partially written audit would fail chain
 * verification, which is worse than a missing one.
 *
 * Clearing is deliberately exposed as an API, not only as a filesystem
 * action: if you switched persistence on for a client engagement, you should
 * be able to end it without knowing where the files live.
 */

const persisted = process.env.SA_PERSIST !== "0";
const directory =
  process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");
const maxAudits = Math.max(1, config.store.maxAudits);
const cacheLimit = persisted ? Math.max(1, config.store.cacheSize) : maxAudits;
/**
 * How long a record may stay, independent of how many there are.
 *
 * `SA_MAX_AUDITS` is a memory ceiling: an idle store keeps its oldest record
 * forever, which is the wrong default for evidence about somebody else's
 * website. A non-zero day count drops anything finished before the cutoff, so
 * the operator can say "ninety days" and mean it. Zero is the old behaviour and
 * the default, because deleting evidence is never something to opt out of by
 * accident.
 */
const retentionDays = Math.max(0, config.store.retentionDays);
const RETENTION_MS = retentionDays * 86_400_000;
/** How many records this process has dropped under the age policy. */
let prunedByAge = 0;

/** Audit ids are generated here, but a caller-supplied value could reach a
 *  file path. Only this shape is ever used to build one. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
/** Captures are served back to the operator, so the name is never taken on
 *  trust — a `..` in it would read outside the audit's own directory. */
const SAFE_SHOT = /^[a-z0-9-]{1,48}\.png$/;

const SUMMARY_SUFFIX = ".summary.json";

export interface AuditSummary {
  id: string;
  target: string;
  canonicalUrl: string;
  /** The client a read-only token may open this record for, when assigned. */
  clientId?: string;
  finishedAt: string;
  durationMs: number;
  score: number;
  verdict: AuditResult["scorecard"]["verdict"];
  hostingRegion: AuditResult["territoriality"]["hostingRegion"];
  bindingFrameworks: number;
  engine: AuditResult["engine"]["primary"];
}

/** Oldest first, so eviction is `shift`. */
const summaries = new Map<string, AuditSummary>();
/** Newest first, bounded: full audits are read from disk on demand. */
const resident = new Map<string, AuditResult>();

/** Sits beside the audit directory rather than inside it: a capture is
 *  evidence the audit refers to, not part of the record the chain covers. */
const screenshotRoot = () => join(dirname(directory), "screenshots");

function ensureDirectory(): void {
  mkdirSync(directory, { recursive: true });
}

function auditFile(id: string): string {
  return join(directory, `${id}.json`);
}

function summaryFile(id: string): string {
  return join(directory, `${id}${SUMMARY_SUFFIX}`);
}

function writeAtomic(file: string, body: string): void {
  const temp = `${file}.tmp`;
  writeFileSync(temp, body);
  renameSync(temp, file);
}

function summaryOf(result: AuditResult): AuditSummary {
  return {
    id: result.id,
    target: result.target,
    canonicalUrl: result.canonicalUrl,
    ...(result.clientId ? { clientId: result.clientId } : {}),
    finishedAt: result.finishedAt,
    durationMs: result.durationMs,
    score: result.scorecard.overall,
    verdict: result.scorecard.verdict,
    hostingRegion: result.territoriality.hostingRegion,
    bindingFrameworks: result.territoriality.binding.length,
    engine: result.engine.primary,
  };
}

function isSummary(value: unknown): value is AuditSummary {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    SAFE_ID.test(row.id) &&
    typeof row.target === "string" &&
    (row.clientId === undefined || typeof row.clientId === "string") &&
    typeof row.finishedAt === "string" &&
    typeof row.score === "number"
  );
}

function loadPersisted(): void {
  if (!persisted) return;
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return; // nothing has been saved yet
  }

  // Summaries first: they are the cheap answer, and a directory written by a
  // newer version has one for every audit.
  for (const entry of entries) {
    if (!entry.endsWith(SUMMARY_SUFFIX)) continue;
    const id = entry.slice(0, -SUMMARY_SUFFIX.length);
    try {
      const parsed: unknown = JSON.parse(
        readFileSync(join(directory, entry), "utf8"),
      );
      if (isSummary(parsed) && parsed.id === id && SAFE_ID.test(id)) {
        summaries.set(id, parsed);
      }
    } catch {
      // A corrupt summary costs a re-parse below, not an audit.
    }
  }

  // Anything with a full record and no summary is migrated once, here, so the
  // next boot is cheap. Nothing is held in memory afterwards.
  for (const entry of entries) {
    if (!entry.endsWith(".json") || entry.endsWith(SUMMARY_SUFFIX)) continue;
    const id = entry.slice(0, -".json".length);
    if (!SAFE_ID.test(id) || summaries.has(id)) continue;
    try {
      const parsed = JSON.parse(
        readFileSync(join(directory, entry), "utf8"),
      ) as AuditResult;
      if (!parsed || parsed.id !== id) continue;
      const summary = summaryOf(parsed);
      summaries.set(id, summary);
      try {
        writeAtomic(summaryFile(id), JSON.stringify(summary));
      } catch {
        // A read-only directory still lists correctly for this process.
      }
    } catch {
      // A corrupt or truncated file must not stop the rest from loading.
    }
  }

  // Restore the order the store would have had: oldest first, so the oldest is
  // the one evicted.
  const ordered = [...summaries.values()].sort((a, b) =>
    a.finishedAt < b.finishedAt ? -1 : a.finishedAt > b.finishedAt ? 1 : 0,
  );
  summaries.clear();
  for (const summary of ordered) summaries.set(summary.id, summary);
  evict();
  pruneExpired();
}

/** Remove one record's files and captures, keeping the deletion off the
 *  summaries list — the caller has already decided it is gone. */
function dropFiles(id: string): void {
  if (!persisted || !SAFE_ID.test(id)) return;
  for (const file of [auditFile(id), summaryFile(id)]) {
    try {
      rmSync(file);
    } catch {
      /* already gone */
    }
  }
  try {
    rmSync(join(screenshotRoot(), id), { recursive: true, force: true });
  } catch {
    /* a capture directory that will not go must not keep the record */
  }
}

/**
 * Drop every record finished before the retention cutoff.
 *
 * Run on boot and after every save rather than on a timer: this process has no
 * scheduler of its own for the store, and a policy that only acts when somebody
 * restarts is a policy an idle deployment never applies. The count is kept so
 * `/api/health` can say the policy is doing something instead of asking an
 * operator to trust it.
 */
export function pruneExpired(now = Date.now()): number {
  if (!retentionDays) return 0;
  const cutoff = now - RETENTION_MS;
  let dropped = 0;
  for (const [id, summary] of summaries) {
    const finished = Date.parse(summary.finishedAt);
    if (!Number.isFinite(finished) || finished >= cutoff) continue;
    summaries.delete(id);
    resident.delete(id);
    dropFiles(id);
    dropped += 1;
  }
  prunedByAge += dropped;
  return dropped;
}

function evict(): void {
  pruneExpired();
  while (summaries.size > maxAudits) {
    const oldest = summaries.keys().next().value;
    if (oldest === undefined) break;
    summaries.delete(oldest);
    resident.delete(oldest);
    if (persisted && SAFE_ID.test(oldest)) {
      for (const file of [auditFile(oldest), summaryFile(oldest)]) {
        try {
          rmSync(file);
        } catch {
          /* already gone */
        }
      }
    }
  }
  // The resident cache is a cache, not the store: dropping from it never drops
  // a record.
  while (resident.size > cacheLimit) {
    const oldest = resident.keys().next().value;
    if (oldest === undefined) break;
    resident.delete(oldest);
  }
}

loadPersisted();

function remember(result: AuditResult): void {
  resident.delete(result.id);
  resident.set(result.id, result);
}

export function saveAudit(result: AuditResult): void {
  const summary = summaryOf(result);
  /*
   * A record that is already outside the retention window is not brought back
   * by being saved.
   *
   * The prune runs below, before the files are written, so an expired record
   * used to be dropped from the list and then have its JSON written to disk a
   * few lines later — gone from the console, present on the volume, and no
   * longer covered by the policy that was supposed to delete it. Refusing the
   * write is the only order that leaves nothing behind.
   */
  if (
    retentionDays > 0 &&
    Date.parse(result.finishedAt) < Date.now() - RETENTION_MS
  ) {
    prunedByAge += 1;
    return;
  }
  summaries.delete(result.id);
  summaries.set(result.id, summary);
  remember(result);
  evict();

  if (!persisted || !SAFE_ID.test(result.id)) return;
  try {
    ensureDirectory();
    // Full record first: a summary that outlives its audit would be a list row
    // that opens onto a 404.
    writeAtomic(auditFile(result.id), JSON.stringify(result));
    writeAtomic(summaryFile(result.id), JSON.stringify(summary));
  } catch {
    // A disk that will not take the write leaves the audit in memory for this
    // session. Losing persistence must not fail the audit itself.
  }
}

/**
 * Remove one audit, in memory and on disk, with its captures.
 *
 * The store had only an all-or-nothing clear, which is the wrong instrument for
 * the ordinary reasons to remove a single record: a crawl aimed at the wrong
 * target, a test run against a placeholder host, a customer asking to be
 * forgotten. Clearing the whole store to drop one row is not a choice anybody
 * should have to make, and the alternative — leaving it there — is worse.
 *
 * The seal goes with the record it seals. A hash of a deleted page is the page
 * in another form, and a chain that no longer has an entry to check proves
 * nothing about a document nobody can open.
 *
 * Returns whether anything was actually removed, so the caller can answer 404
 * for an id that was already gone rather than reporting a deletion it did not do.
 */
export function deleteAudit(id: string): boolean {
  if (!SAFE_ID.test(id)) return false;
  const known = summaries.delete(id);
  resident.delete(id);
  if (!persisted) return known;

  let removed = known;
  for (const file of [auditFile(id), summaryFile(id)]) {
    try {
      rmSync(file);
      removed = true;
    } catch {
      // Already gone, or a read-only directory. The memory drop above stands,
      // and the caller still learns what happened.
    }
  }
  try {
    rmSync(join(screenshotRoot(), id), { recursive: true, force: true });
  } catch {
    // A capture directory that will not go is not a reason to keep the record.
  }
  return removed;
}

/** Wipe every stored audit, in memory and on disk, and every capture with it. */
export function clearAudits(): number {
  const count = summaries.size;
  summaries.clear();
  resident.clear();
  clearScreenshots();
  if (!persisted) return count;
  try {
    for (const entry of readdirSync(directory)) {
      if (!entry.endsWith(".json")) continue;
      rmSync(join(directory, entry), { force: true });
    }
  } catch {
    /* nothing to clear */
  }
  return count;
}

/**
 * Store a rendered page as evidence.
 *
 * The operator's client's pages are now on this host in two forms, and both
 * have to answer to the same switch: `SA_PERSIST=0` writes nothing, and the
 * clearing API removes both. A capture that survived the clear would be the
 * one thing the operator cannot account for.
 *
 * Returns the filename to record on the page, or null when persistence is off
 * or the write failed — a capture that cannot be kept must not fail the audit
 * that produced it.
 */
export function saveScreenshot(
  auditId: string,
  index: number,
  bytes: Uint8Array,
): string | null {
  if (!persisted || !SAFE_ID.test(auditId)) return null;
  const name = `${String(index).padStart(3, "0")}-${randomUUID().slice(0, 8)}.png`;
  try {
    const dir = join(screenshotRoot(), auditId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, name), bytes);
    return name;
  } catch {
    return null;
  }
}

/**
 * Put a capture back under the filename its record names.
 *
 * `saveScreenshot` mints a name, because it is filing a picture the record has
 * not mentioned yet. A restore may not: the record already says which file a
 * reader must open, and a freshly minted name would file the picture somewhere
 * nothing looks — a dossier that lists a capture and cannot show it, which is
 * the failure this whole path exists to avoid. The name is checked against the
 * same pattern the read path enforces, so a backup cannot write anywhere but
 * into its own audit's capture directory.
 *
 * Returns false when persistence is off or the write failed, so the import can
 * report an image it did not keep instead of counting it.
 */
export function restoreScreenshot(
  auditId: string,
  file: string,
  bytes: Uint8Array,
): boolean {
  if (!persisted || !SAFE_ID.test(auditId) || !SAFE_SHOT.test(file))
    return false;
  try {
    const dir = join(screenshotRoot(), auditId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, file), bytes);
    return true;
  } catch {
    return false;
  }
}

export function readScreenshot(auditId: string, file: string): Buffer | null {
  if (!SAFE_ID.test(auditId) || !SAFE_SHOT.test(file)) return null;
  try {
    return readFileSync(join(screenshotRoot(), auditId, file));
  } catch {
    return null;
  }
}

function clearScreenshots(): void {
  if (!persisted) return;
  try {
    rmSync(screenshotRoot(), { recursive: true, force: true });
  } catch {
    /* nothing to clear */
  }
}

/**
 * Read one audit.
 *
 * The resident cache is consulted first and then promoted, so a report that is
 * opened twice in a row — the list, then the report, then the dossier export —
 * reads the file once. An id that is not in the summaries is not in the store:
 * that is the same answer as before, and it does not become an expensive
 * filesystem probe an unauthenticated caller can aim at a path.
 */
export function getAudit(id: string): AuditResult | undefined {
  if (!SAFE_ID.test(id)) return undefined;
  const hit = resident.get(id);
  if (hit) {
    resident.delete(id);
    resident.set(id, hit);
    return hit;
  }
  if (!summaries.has(id)) return undefined;
  if (!persisted) return undefined;
  try {
    const parsed = JSON.parse(
      readFileSync(auditFile(id), "utf8"),
    ) as AuditResult;
    if (!parsed || parsed.id !== id) return undefined;
    remember(parsed);
    evict();
    return parsed;
  } catch {
    return undefined;
  }
}

export function persistenceEnabled(): boolean {
  return persisted;
}

export function listAudits(): AuditSummary[] {
  return [...summaries.values()]
    .sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1))
    .map((summary) => ({ ...summary }));
}

/**
 * The records one client token may read.
 *
 * Filtered by the assignment written into the record, never by a value the
 * caller supplied: a client id in a URL is a claim, and this is the answer to
 * "what is mine". A record with no assignment belongs to the operator alone.
 */
export function listAuditsFor(clientId: string): AuditSummary[] {
  if (!clientId) return [];
  return listAudits().filter((summary) => summary.clientId === clientId);
}

/** How much this process is holding, for `/api/health`. */
export function storeStats(): {
  audits: number;
  resident: number;
  maxAudits: number;
  persisted: boolean;
  retentionDays: number;
  prunedByAge: number;
} {
  return {
    audits: summaries.size,
    resident: resident.size,
    maxAudits,
    persisted,
    retentionDays,
    prunedByAge,
  };
}
