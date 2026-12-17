import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { TriageCounts, TriageEntry, TriageState } from "./types.js";

/**
 * What the operator decided about each finding.
 *
 * A finding is a control's verdict at the moment of the audit; a decision is
 * what a person did about it afterwards, and the two have different lifetimes.
 * "Accepted until Q3, owner platform team" is not a fact about the site — it is
 * a fact about the organisation — and re-running the audit cannot produce it.
 * Without somewhere to keep it, every run re-presents the same twenty findings
 * as news, the client cannot tell progress from repetition, and a regression
 * alert fires for something everybody already agreed to carry.
 *
 * It sits beside the audit store rather than inside it, for the reason the
 * captures do: the audit file is the evidence chain the seal covers, and
 * editing it to record a decision would change the hash that makes it
 * checkable. A decision is also the operator's own note, so it travels into no
 * shared report and no dossier — nothing outside this module and the console
 * ever reads it.
 *
 * `open` is the absence of an entry rather than an entry carrying a state, so
 * a finding nobody has looked at and one deliberately left open are the same
 * thing: no decision. That keeps the file to the decisions that were actually
 * made, and stops a default from looking like a judgement.
 *
 *   SA_PERSIST=0       decisions live in memory only
 *   SA_TRIAGE_DIR      override the directory (default <cwd>/data/triage)
 */

const persisted = process.env.SA_PERSIST !== "0";
/* The data volume holds the audit store on a deployed container (`DATA_DIR`
   and `SA_PERSIST_DIR` are /data and /data/audits there). Decisions belong on
   that same writable volume, not under the image's /app directory, which the
   unprivileged process cannot create. */
const directory =
  process.env.SA_TRIAGE_DIR ??
  join(process.env.DATA_DIR ?? join(process.cwd(), "data"), "triage");

/** The same shape the store accepts for an audit id, because the id becomes a
 *  file name. Control ids are dotted and prefixed, so they are allowed those
 *  characters and no path separator. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const SAFE_FINDING = /^[A-Za-z0-9_.:-]{1,120}$/;

const MAX_NOTE = 600;
const MAX_OWNER = 120;

export const TRIAGE_STATES: readonly TriageState[] = [
  "open",
  "accepted",
  "fixed",
  "false-positive",
];

export function isTriageState(value: unknown): value is TriageState {
  return (
    typeof value === "string" &&
    (TRIAGE_STATES as readonly string[]).includes(value)
  );
}

const cache = new Map<string, Map<string, TriageEntry>>();

const fileOf = (auditId: string) => join(directory, `${auditId}.json`);

/** Trim to `null` rather than to an empty string: a stored `""` reads as a
 *  note that was written and came out blank. */
function text(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed.slice(0, limit);
}

/** ISO calendar date, the shape an input[type=date] sends. Anything else is
 *  refused rather than stored, because a due date nobody can parse is worse
 *  than no due date: it sorts to the front of a list and means nothing. */
function isoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error("A due date must be written as YYYY-MM-DD.");
  }
  return trimmed;
}

/** An entry read back from disk. A hand-edited or half-written file yields
 *  fewer decisions, never a thrown error: the route that lost a note is an
 *  annoyance, an engine that will not start is an outage. */
function parseEntry(raw: unknown): TriageEntry | null {
  if (raw === null || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const findingId = candidate.findingId;
  if (typeof findingId !== "string" || !SAFE_FINDING.test(findingId))
    return null;
  if (!isTriageState(candidate.state) || candidate.state === "open")
    return null;
  const updatedAt =
    typeof candidate.updatedAt === "string" && candidate.updatedAt !== ""
      ? candidate.updatedAt
      : new Date(0).toISOString();
  let dueDate: string | null = null;
  try {
    dueDate = isoDate(candidate.dueDate);
  } catch {
    dueDate = null;
  }
  return {
    findingId,
    state: candidate.state,
    owner: text(candidate.owner, MAX_OWNER),
    dueDate,
    note: text(candidate.note, MAX_NOTE),
    updatedAt,
  };
}

function load(auditId: string): Map<string, TriageEntry> {
  const held = cache.get(auditId);
  if (held) return held;

  const entries = new Map<string, TriageEntry>();
  if (persisted && SAFE_ID.test(auditId) && existsSync(fileOf(auditId))) {
    try {
      const raw: unknown = JSON.parse(readFileSync(fileOf(auditId), "utf8"));
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const entry = parseEntry(item);
          if (entry) entries.set(entry.findingId, entry);
        }
      }
    } catch {
      // A corrupt decisions file costs the decisions in it, and nothing else.
    }
  }
  cache.set(auditId, entries);
  return entries;
}

function persist(auditId: string, entries: Map<string, TriageEntry>): void {
  if (!persisted || !SAFE_ID.test(auditId)) return;
  mkdirSync(dirname(fileOf(auditId)), { recursive: true });
  const file = fileOf(auditId);
  const temp = `${file}.tmp`;
  writeFileSync(temp, JSON.stringify([...entries.values()], null, 2));
  renameSync(temp, file);
}

/** Every decision recorded against one audit, newest first. */
export function readTriage(auditId: string): TriageEntry[] {
  return [...load(auditId).values()].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

/**
 * Record a decision, or withdraw it.
 *
 * `open` withdraws: the finding goes back to being one nobody has decided
 * about, which is what the operator means when they undo. The other three
 * states require a reason — a client handed a list of findings somebody
 * silently closed has no way to argue with it, and the reason is the only part
 * of a triage record that a later reader can check.
 */
export function setTriage(
  auditId: string,
  findingId: string,
  patch: {
    state: TriageState;
    owner?: unknown;
    dueDate?: unknown;
    note?: unknown;
  },
  now = new Date(),
): TriageEntry | null {
  if (!SAFE_ID.test(auditId)) throw new Error("Unusable audit id.");
  if (!SAFE_FINDING.test(findingId)) throw new Error("Unusable control id.");
  if (!isTriageState(patch.state)) throw new Error("Unknown triage state.");

  const entries = load(auditId);
  if (patch.state === "open") {
    const existed = entries.delete(findingId);
    if (existed) persist(auditId, entries);
    return null;
  }

  const note = text(patch.note, MAX_NOTE);
  if (note === null) {
    throw new Error(
      "A decision needs a reason, so a later reader can check it.",
    );
  }

  const entry: TriageEntry = {
    findingId,
    state: patch.state,
    owner: text(patch.owner, MAX_OWNER),
    dueDate: isoDate(patch.dueDate),
    note,
    updatedAt: now.toISOString(),
  };
  entries.set(findingId, entry);
  persist(auditId, entries);
  return entry;
}

/**
 * Record the same decision against several findings at once.
 *
 * The whole batch is validated before anything is written, so a typo in one
 * control id cannot leave half the selection decided and half untouched.
 */
export function setTriageMany(
  auditId: string,
  findingIds: string[],
  patch: {
    state: TriageState;
    owner?: unknown;
    dueDate?: unknown;
    note?: unknown;
  },
  now = new Date(),
): TriageEntry[] {
  if (!SAFE_ID.test(auditId)) throw new Error("Unusable audit id.");
  if (!isTriageState(patch.state)) throw new Error("Unknown triage state.");
  if (patch.state !== "open" && text(patch.note, MAX_NOTE) === null) {
    throw new Error(
      "A decision needs a reason, so a later reader can check it.",
    );
  }
  for (const findingId of findingIds) {
    if (!SAFE_FINDING.test(findingId)) {
      throw new Error("Unusable control id.");
    }
  }
  for (const findingId of findingIds) {
    setTriage(auditId, findingId, patch, now);
  }
  return readTriage(auditId);
}

/** Drop every decision for an audit, or one of them. Returns how many went. */
export function clearTriage(auditId: string, findingId?: string): number {
  const entries = load(auditId);
  let removed = 0;
  if (findingId === undefined) {
    removed = entries.size;
    entries.clear();
  } else if (entries.delete(findingId)) {
    removed = 1;
  }
  if (removed > 0) persist(auditId, entries);
  return removed;
}

/**
 * The message a caller may see when a decision is refused.
 *
 * The errors this module throws are written for the operator — they say what
 * to do about the input — so they are passed through. Anything else is a bug
 * in here, and a bug's message is not something to hand to a browser.
 */
export function triageRefusal(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return /^(A decision needs a reason|A due date must be written|Unknown triage state|Unusable )/.test(
    message,
  )
    ? message
    : "The decision could not be recorded.";
}

/**
 * The counts the console reports, from the audit's own findings.
 *
 * A decision about a control the rule table no longer has is not counted: it
 * would put a number next to a finding nobody can open, and the total is
 * measured from the audit, not from the decisions file, so the two can never
 * disagree about how many findings there are. `open` is therefore everything
 * nobody has decided about, including everything nobody has looked at.
 */
export function countTriage(
  findingIds: string[],
  entries: TriageEntry[],
): TriageCounts {
  const byId = new Map(entries.map((entry) => [entry.findingId, entry]));
  const counts: TriageCounts = {
    total: findingIds.length,
    open: 0,
    accepted: 0,
    fixed: 0,
    falsePositive: 0,
  };
  for (const id of findingIds) {
    const state = byId.get(id)?.state;
    if (state === "accepted") counts.accepted += 1;
    else if (state === "fixed") counts.fixed += 1;
    else if (state === "false-positive") counts.falsePositive += 1;
    else counts.open += 1;
  }
  return counts;
}

/** Called when an audit is dropped from the store: decisions about an audit
 *  that no longer exists are unattached notes, and nothing may read them. */
export function forgetAudit(auditId: string): void {
  cache.delete(auditId);
  if (!persisted || !SAFE_ID.test(auditId)) return;
  rmSync(fileOf(auditId), { force: true });
}
