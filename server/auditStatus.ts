import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Durable status of an audit run.
 *
 * The audit record is written only when a run finishes, so a process restart
 * in the middle of a crawl used to leave no trace at all: the operator saw a
 * stream close and nothing on disk explained why. This file keeps one small
 * row per run, written when the run starts and updated when it settles. On
 * boot, any row still marked `running` is marked `interrupted`, which is the
 * honest answer after a restart: the process that was doing the work is gone.
 *
 * It sits beside the audit store rather than inside it for the same reason
 * triage decisions do: the audit file is the sealed evidence chain, and this
 * is an operational fact about the process.
 *
 *   SA_PERSIST=0       status lives in memory only
 *   SA_PERSIST_DIR     override the audit directory (status sits beside it)
 */

export type AuditRunStatus =
  "running" | "done" | "failed" | "cancelled" | "interrupted";

export type AuditRunKind = "operator" | "demo" | "scheduled" | "recheck";

export interface AuditRunRecord {
  id: string;
  target: string;
  kind: AuditRunKind;
  status: AuditRunStatus;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
}

const persisted = process.env.SA_PERSIST !== "0";
const auditsDir =
  process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");
const file = join(dirname(auditsDir), "audit-status.json");
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_RECORDS = 500;

const runs = new Map<string, AuditRunRecord>();
const counters = {
  started: 0,
  done: 0,
  failed: 0,
  cancelled: 0,
  interrupted: 0,
};

function persist(): void {
  if (!persisted) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(
      temp,
      JSON.stringify({ version: 1, runs: [...runs.values()] }, null, 2),
    );
    renameSync(temp, file);
  } catch {
    // A read-only data directory must not take the API down with it.
  }
}

function isRecord(value: unknown): value is AuditRunRecord {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    SAFE_ID.test(row.id) &&
    typeof row.target === "string" &&
    (row.kind === "operator" ||
      row.kind === "demo" ||
      row.kind === "scheduled" ||
      row.kind === "recheck") &&
    (row.status === "running" ||
      row.status === "done" ||
      row.status === "failed" ||
      row.status === "cancelled" ||
      row.status === "interrupted") &&
    typeof row.startedAt === "string"
  );
}

function loadPersisted(): void {
  if (!persisted) return;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as {
      runs?: unknown;
    };
    if (!Array.isArray(parsed.runs)) return;
    for (const entry of parsed.runs) {
      if (!isRecord(entry)) continue;
      runs.set(entry.id, {
        ...entry,
        finishedAt:
          typeof entry.finishedAt === "string" ? entry.finishedAt : null,
        error: typeof entry.error === "string" ? entry.error : null,
      });
    }
  } catch {
    // Nothing saved yet, or a corrupt file: start with an empty map.
  }
}

function trim(): void {
  if (runs.size <= MAX_RECORDS) return;
  const ordered = [...runs.values()].sort((a, b) =>
    a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0,
  );
  for (const row of ordered.slice(0, runs.size - MAX_RECORDS)) {
    runs.delete(row.id);
  }
}

loadPersisted();

export function markRunning(
  id: string,
  target: string,
  kind: AuditRunKind,
  now = new Date(),
): AuditRunRecord | null {
  if (!SAFE_ID.test(id)) return null;
  const record: AuditRunRecord = {
    id,
    target,
    kind,
    status: "running",
    startedAt: now.toISOString(),
    finishedAt: null,
    error: null,
  };
  runs.set(id, record);
  counters.started += 1;
  trim();
  persist();
  return record;
}

function settle(
  id: string,
  status: Exclude<AuditRunStatus, "running">,
  error: string | null = null,
  now = new Date(),
): AuditRunRecord | null {
  const record = runs.get(id);
  if (!record) return null;
  if (record.status !== "running") return record;
  record.status = status;
  record.finishedAt = now.toISOString();
  record.error = error;
  if (status === "done") counters.done += 1;
  else if (status === "failed") counters.failed += 1;
  else if (status === "cancelled") counters.cancelled += 1;
  else counters.interrupted += 1;
  persist();
  return record;
}

export function markDone(id: string, now = new Date()): AuditRunRecord | null {
  return settle(id, "done", null, now);
}

export function markFailed(
  id: string,
  error: string,
  now = new Date(),
): AuditRunRecord | null {
  return settle(id, "failed", error, now);
}

export function markCancelled(
  id: string,
  now = new Date(),
): AuditRunRecord | null {
  return settle(id, "cancelled", null, now);
}

/**
 * Mark every run left in `running` as interrupted. Called once at process
 * start, before the server accepts requests: a row that says running after a
 * restart is a row whose process no longer exists.
 */
export function recoverInterrupted(now = new Date()): number {
  let recovered = 0;
  for (const record of runs.values()) {
    if (record.status !== "running") continue;
    record.status = "interrupted";
    record.finishedAt = now.toISOString();
    record.error = "The engine restarted before this audit finished.";
    counters.interrupted += 1;
    recovered += 1;
  }
  if (recovered > 0) persist();
  return recovered;
}

export function getRun(id: string): AuditRunRecord | null {
  return runs.get(id) ?? null;
}

export function listRuns(limit = 50): AuditRunRecord[] {
  return [...runs.values()]
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
    .slice(0, Math.max(1, limit));
}

export function statusStats(): {
  total: number;
  running: number;
  done: number;
  failed: number;
  cancelled: number;
  interrupted: number;
} {
  const stats = {
    total: runs.size,
    running: 0,
    done: 0,
    failed: 0,
    cancelled: 0,
    interrupted: 0,
  };
  for (const record of runs.values()) stats[record.status] += 1;
  return stats;
}

export function runCounters(): typeof counters {
  return { ...counters };
}
