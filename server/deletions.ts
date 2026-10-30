import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * What was removed, after it was removed.
 *
 * A deleted audit is gone: the record, its captures and its seal. That is the
 * point — the operator asked for it, sometimes on a customer's behalf — but a
 * console that can delete evidence needs a trace that the deletion happened, or
 * the store becomes something that quietly shrinks. So the entry is written
 * before the record is unlinked, and it is written down to facts that survive
 * the record: what the audit was about, when it was taken, its score, who asked
 * for it, and when it went.
 *
 * What it deliberately does not carry is anything the operator might have been
 * asked to forget. A target and a date are what an operator needs to answer
 * "did we delete this, and when"; the findings, the captures and the consent
 * evidence are the reason for the deletion and go with it.
 *
 * Append-only JSON lines, because this is a log rather than a store: it is read
 * newest-first, never rewritten, and a corrupt line costs one entry instead of
 * the whole trail.
 *
 *   SA_PERSIST=0        entries live in memory only
 *   data/deletions.jsonl beside the audit directory
 */

export interface DeletionRecord {
  id: string;
  target: string;
  /** When the audit itself finished, so the entry dates the record it removed. */
  finishedAt: string;
  score: number;
  /** The operator address recorded on the audit, when it carried one. */
  operator: string | null;
  deletedAt: string;
}

const persisted = process.env.SA_PERSIST !== "0";
const auditDirectory =
  process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");
const file =
  process.env.SA_DELETIONS_FILE ??
  join(dirname(auditDirectory), "deletions.jsonl");

/** The whole trail is kept in memory: it is small, it is read on every console
 *  load, and a header line on disk that will not parse must not empty it. */
const entries: DeletionRecord[] = [];

function isDeletion(value: unknown): value is DeletionRecord {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<DeletionRecord>;
  return (
    typeof row.id === "string" &&
    typeof row.target === "string" &&
    typeof row.finishedAt === "string" &&
    typeof row.score === "number" &&
    typeof row.deletedAt === "string"
  );
}

function load(): void {
  if (!persisted) return;
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    return; // nothing removed yet
  }
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const parsed: unknown = JSON.parse(line);
      if (isDeletion(parsed)) entries.push(parsed);
    } catch {
      // One truncated line — a process killed mid-append — costs that entry.
    }
  }
}

load();

/**
 * Record one or more removals.
 *
 * A bulk clear removes every record the store holds, and it is the operation
 * whose trail matters most — one press gone wrong and the whole history of a
 * customer relationship is in the bin. So it writes a line per audit, not one
 * line saying "everything"; "we deleted 46 records" answers nobody's question
 * about a particular site.
 *
 * The batch lands in a single append, and the entries are kept in memory even
 * when persistence is off, so this process still answers for what it deleted.
 */
export function recordDeletions(
  inputs: (Omit<DeletionRecord, "deletedAt"> & { deletedAt?: string })[],
): DeletionRecord[] {
  const deletedAt = new Date().toISOString();
  const written: DeletionRecord[] = inputs.map((input) => ({
    id: input.id,
    target: input.target,
    finishedAt: input.finishedAt,
    score: input.score,
    operator: input.operator ?? null,
    deletedAt: input.deletedAt ?? deletedAt,
  }));
  if (written.length === 0) return written;
  entries.push(...written);
  if (persisted) {
    try {
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(
        file,
        written.map((entry) => `${JSON.stringify(entry)}\n`).join(""),
      );
    } catch {
      // The removal itself has already happened; a log that will not append
      // must not turn it into a failed request. The entries stay in memory for
      // the life of this process.
    }
  }
  return written;
}

/** One removal. Thin wrapper over the batch, so both paths share one writer. */
export function recordDeletion(
  input: Omit<DeletionRecord, "deletedAt"> & { deletedAt?: string },
): DeletionRecord {
  return recordDeletions([input])[0] as DeletionRecord;
}

/** Newest first, capped — a trail read as a list, not as an archive. */
export function listDeletions(limit = 50): DeletionRecord[] {
  const size = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 50;
  return [...entries].reverse().slice(0, size);
}

/** How many records this engine has removed since its trail began. */
export function deletionCount(): number {
  return entries.length;
}

/**
 * The host a target names, folded so two spellings of one site compare equal.
 *
 * The trail is written with the target as it was typed — `https://example.com`,
 * `example.com/`, `https://www.example.com` — and the dossier knows the site by
 * its canonical URL. Host is the only field both sides share, so it is the join
 * key; `www.` is folded because a customer's site does not become two sites
 * because one record was opened with the prefix. A target that will not parse
 * folds to nothing and therefore matches nothing.
 */
function foldHost(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    return new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    ).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * What this engine removed from one site, newest first.
 *
 * A dossier can only speak about its own target: the global trail is the
 * operator's business, and printing flatly that "47 records were deleted" in a
 * customer's file would disclose other customers' work. What belongs on that
 * paper is the history of *this* site — earlier dossiers of it that no longer
 * exist, which is exactly what explains a gap in its trend line and answers the
 * reader who cannot find the report they were sent last month.
 *
 * Capped, like the trail itself: this is provenance, not an archive. Twenty
 * earlier removals already means the same site was audited and dropped twenty
 * times, which is a finding in its own right.
 */
export function deletionsForHost(host: string, limit = 20): DeletionRecord[] {
  const want = foldHost(host);
  if (!want) return [];
  const size = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 20;
  return [...entries]
    .reverse()
    .filter((entry) => foldHost(entry.target) === want)
    .slice(0, size);
}
