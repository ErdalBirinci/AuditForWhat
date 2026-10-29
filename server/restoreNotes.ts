import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { RestoreRefusal } from "./types.js";

/**
 * What this engine refused to file into a dossier, kept with the dossier.
 *
 * A restore verifies every picture against the digest the record's own page
 * declares, so a substituted screenshot never reaches the store — and the
 * refusal then existed only in the reply to whoever sent it. That is the wrong
 * lifetime for this fact: an attempt to slip a doctored exhibit into a
 * customer's dossier is something the dossier should be able to account for
 * afterwards, in a report read a week later by somebody who never saw the
 * request. "We were shown a picture and would not file it" is a claim an
 * auditor wants on paper, next to the evidence it was aimed at.
 *
 * It sits beside the record rather than inside it, for the reason the captures
 * and the triage decisions do: the record is the sealed chain, and appending a
 * note to the file would change the hash the seal covers — the note would
 * destroy the very property it is meant to report on. The seal is what the
 * dossier claims; this file is what happened to the dossier, and the report
 * says which is which.
 *
 * The notes die with the audit. A note about a dossier this host no longer
 * holds names nothing a reader can open, and keeping the file would keep the
 * customer's file names after the operator asked for the store to be cleared.
 *
 *   SA_PERSIST=0              notes live in memory only
 *   SA_RESTORE_NOTES_DIR      override the directory (default
 *                             <cwd>/data/restore-notes)
 */

const persisted = process.env.SA_PERSIST !== "0";
const directory =
  process.env.SA_RESTORE_NOTES_DIR ??
  join(process.cwd(), "data", "restore-notes");

/** The store's own rule for an audit id, because the id becomes a file name. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * How many refusals one dossier keeps.
 *
 * A store-wide backup names every picture it carries, so one doctored file
 * aimed at fifty records is fifty notes; an operator retrying a broken backup
 * can produce the same note dozens of times. Fifty keeps a decade of ordinary
 * attempts and bounds a file that anybody holding the operator token can append
 * to — the ceiling is what stops a writable log from becoming a way to fill the
 * disk, and it is per dossier, so one noisy record cannot crowd out another.
 */
export const MAX_RESTORE_NOTES = 50;

const MAX_FILE = 120;
const MAX_REASON = 400;

const cache = new Map<string, RestoreRefusal[]>();

const fileOf = (auditId: string) => join(directory, `${auditId}.json`);

/** Trim to `null` rather than to an empty string: a stored `""` reads as a
 *  note that was written and came out blank. */
function text(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed.slice(0, limit);
}

/** One note read back from disk. A hand-edited or half-written file yields
 *  fewer notes, never a thrown error: a report missing a line is an annoyance,
 *  an engine that will not answer is an outage. */
function parseNote(raw: unknown): RestoreRefusal | null {
  if (raw === null || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const at = text(candidate.at, 40);
  if (!at || Number.isNaN(Date.parse(at))) return null;
  const file = text(candidate.file, MAX_FILE);
  const reason = text(candidate.reason, MAX_REASON);
  if (!file || !reason) return null;
  return { at: new Date(at).toISOString(), file, reason };
}

function load(auditId: string): RestoreRefusal[] {
  const held = cache.get(auditId);
  if (held) return held;

  const notes: RestoreRefusal[] = [];
  if (persisted && SAFE_ID.test(auditId) && existsSync(fileOf(auditId))) {
    try {
      const raw: unknown = JSON.parse(readFileSync(fileOf(auditId), "utf8"));
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const note = parseNote(item);
          if (note) notes.push(note);
        }
      }
    } catch {
      // A corrupt notes file costs the notes in it, and nothing else.
    }
  }
  // Oldest first on disk, so the cap drops the oldest by construction.
  notes.sort((a, b) => a.at.localeCompare(b.at));
  cache.set(auditId, notes);
  return notes;
}

function persist(auditId: string, notes: RestoreRefusal[]): void {
  if (!persisted || !SAFE_ID.test(auditId)) return;
  mkdirSync(dirname(fileOf(auditId)), { recursive: true });
  const file = fileOf(auditId);
  const temp = `${file}.tmp`;
  writeFileSync(temp, JSON.stringify(notes, null, 2));
  renameSync(temp, file);
}

/**
 * Record that a picture was refused for this dossier.
 *
 * Returns the note it kept, or `null` when the id is not one the store would
 * accept — an unusable id has no dossier to attach anything to, and writing it
 * would create a file nobody could read back.
 */
export function recordRestoreRefusal(
  auditId: unknown,
  file: unknown,
  reason: unknown,
  now = new Date(),
): RestoreRefusal | null {
  if (typeof auditId !== "string" || !SAFE_ID.test(auditId)) return null;
  const note: RestoreRefusal = {
    at: now.toISOString(),
    file: text(file, MAX_FILE) ?? "(unnamed file)",
    reason:
      text(reason, MAX_REASON) ?? "The picture was refused for this dossier.",
  };
  const notes = load(auditId);
  notes.push(note);
  if (notes.length > MAX_RESTORE_NOTES)
    notes.splice(0, notes.length - MAX_RESTORE_NOTES);
  persist(auditId, notes);
  return note;
}

/** Every refusal recorded against one dossier, newest first. */
export function readRestoreRefusals(auditId: string): RestoreRefusal[] {
  if (!SAFE_ID.test(auditId)) return [];
  return [...load(auditId)].sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Called when an audit leaves the store, beside `forgetAudit`.
 *
 * The notes are about a record that no longer exists: nothing can open them,
 * and a cleared store that kept them would keep the file names of the clients
 * it was cleared for.
 */
export function forgetRestoreNotes(auditId: string): void {
  if (!SAFE_ID.test(auditId)) return;
  cache.delete(auditId);
  if (!persisted) return;
  rmSync(fileOf(auditId), { force: true });
}
