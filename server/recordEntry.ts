import type { AuditResult } from "./types.js";

/**
 * What counts as an audit record on disk.
 *
 * A store directory holds two kinds of file per audit — `<id>.json` and
 * `<id>.summary.json` — plus screenshots elsewhere, and only the first is a
 * record. The rule lived in more than one place: the store got it right and the
 * sample freeze did not, so `npm run sample` read a summary as if it were an
 * audit and crashed on the first field a summary does not carry. `npm run
 * predeploy` runs that step, so the deploy gate died on a file the engine had
 * written itself.
 *
 * Stating the rule once, as a function of the file name, is what stops a third
 * caller from re-deriving it: any reader of a store directory asks here.
 */
export const SUMMARY_SUFFIX = ".summary.json";

/** The store's own id alphabet. A file name is data, so it is matched, not
 *  trusted: this is what keeps `..` and separators out of a path. */
const RECORD_FILE = /^([A-Za-z0-9_-]{1,80})\.json$/;

/** The audit id a file name names, or null when the entry is not a record. */
export function auditRecordId(entry: string): string | null {
  if (entry.endsWith(SUMMARY_SUFFIX)) return null;
  return RECORD_FILE.exec(entry)?.[1] ?? null;
}

/**
 * Whether a parsed value is a whole record rather than a fragment of one.
 *
 * The freeze and the store both `JSON.parse` a file and typed the result with
 * `as AuditResult`, which is a promise to the compiler rather than a check of
 * the file. What is actually on disk may be a summary, a truncated write, or a
 * record from a build that predates a field. This asks for the parts every
 * reader below touches, so a fragment is skipped with a warning instead of
 * reaching `generate` and taking the whole run down with a property access.
 */
export function isAuditRecord(value: unknown): value is AuditResult {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  const scorecard = row.scorecard as { overall?: unknown } | undefined;
  const crawl = row.crawl as { pages?: unknown } | undefined;
  const seal = row.seal as { root?: unknown } | undefined;
  const territoriality = row.territoriality as
    { binding?: unknown } | undefined;
  return (
    typeof row.id === "string" &&
    typeof row.canonicalUrl === "string" &&
    typeof row.finishedAt === "string" &&
    typeof scorecard?.overall === "number" &&
    typeof seal?.root === "string" &&
    Array.isArray(crawl?.pages) &&
    Array.isArray(row.frameworks) &&
    Array.isArray(row.ledger) &&
    Array.isArray(territoriality?.binding)
  );
}
