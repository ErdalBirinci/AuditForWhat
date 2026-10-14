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

/**
 * Audit store.
 *
 * Audits hold the full evidence chain, so they are large, and an operator
 * running this against a client's infrastructure should not leave a copy of
 * that client's compliance evidence on a shared host unless they mean to.
 *
 * That concern is why persistence is opt-out rather than unconditional: the
 * in-memory store alone cannot answer the question an auditor actually asks
 * next, which is "what changed since last time". Comparison needs at least
 * two audits to survive, and a restart is not a meaningful reason to lose
 * them.
 *
 *   SA_PERSIST=0   keep audits in memory only; nothing touches disk
 *   SA_PERSIST_DIR override the directory (default <cwd>/data/audits)
 *
 * Files are written atomically — a partially written audit would fail chain
 * verification, which is worse than a missing one.
 *
 * Clearing is deliberately exposed as an API, not only as a filesystem
 * action: if you switched persistence on for a client engagement, you should
 * be able to end it without knowing where the files live.
 */
const MAX_AUDITS = 25;

const persisted = process.env.SA_PERSIST !== "0";
const directory = process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");

/** Audit ids are generated here, but a caller-supplied value could reach a
 *  file path. Only this shape is ever used to build one. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
/** Captures are served back to the operator, so the name is never taken on
 *  trust — a `..` in it would read outside the audit's own directory. */
const SAFE_SHOT = /^[a-z0-9-]{1,48}\.png$/;

const store = new Map<string, AuditResult>();

/** Sits beside the audit directory rather than inside it: a capture is
 *  evidence the audit refers to, not part of the record the chain covers. */
const screenshotRoot = () => join(dirname(directory), "screenshots");

function ensureDirectory(): void {
  mkdirSync(directory, { recursive: true });
}

function loadPersisted(): void {
  if (!persisted) return;
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return; // nothing has been saved yet
  }
  for (const entry of entries) {
    if (!entry.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(readFileSync(join(directory, entry), "utf8")) as AuditResult;
      if (parsed && typeof parsed.id === "string" && SAFE_ID.test(parsed.id)) {
        store.set(parsed.id, parsed);
      }
    } catch {
      // A corrupt or truncated file must not stop the rest from loading.
    }
  }
  // Restore the eviction order the in-memory map would have had.
  const ordered = [...store.values()].sort((a, b) => (a.finishedAt < b.finishedAt ? -1 : 1));
  store.clear();
  for (const result of ordered) store.set(result.id, result);
}

function evict(): void {
  while (store.size > MAX_AUDITS) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
    if (persisted && SAFE_ID.test(oldest)) {
      try {
        rmSync(join(directory, `${oldest}.json`));
      } catch {
        /* already gone */
      }
    }
  }
}

loadPersisted();

export function saveAudit(result: AuditResult): void {
  store.set(result.id, result);
  evict();
  if (!persisted || !SAFE_ID.test(result.id)) return;
  try {
    ensureDirectory();
    const file = join(directory, `${result.id}.json`);
    const temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify(result));
    renameSync(temp, file);
  } catch {
    // A disk that will not take the write leaves the audit in memory for this
    // session. Losing persistence must not fail the audit itself.
  }
}

/** Wipe every stored audit, in memory and on disk, and every capture with it. */
export function clearAudits(): number {
  const count = store.size;
  store.clear();
  clearScreenshots();
  if (!persisted) return count;
  try {
    for (const entry of readdirSync(directory)) {
      if (entry.endsWith(".json")) rmSync(join(directory, entry), { force: true });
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
export function saveScreenshot(auditId: string, index: number, bytes: Uint8Array): string | null {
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

export function getAudit(id: string): AuditResult | undefined {
  return store.get(id);
}

export function persistenceEnabled(): boolean {
  return persisted;
}

export interface AuditSummary {
  id: string;
  target: string;
  canonicalUrl: string;
  finishedAt: string;
  durationMs: number;
  score: number;
  verdict: AuditResult["scorecard"]["verdict"];
  hostingRegion: AuditResult["territoriality"]["hostingRegion"];
  bindingFrameworks: number;
  engine: AuditResult["engine"]["primary"];
}

export function listAudits(): AuditSummary[] {
  return [...store.values()]
    .map((r) => ({
      id: r.id,
      target: r.target,
      canonicalUrl: r.canonicalUrl,
      finishedAt: r.finishedAt,
      durationMs: r.durationMs,
      score: r.scorecard.overall,
      verdict: r.scorecard.verdict,
      hostingRegion: r.territoriality.hostingRegion,
      bindingFrameworks: r.territoriality.binding.length,
      engine: r.engine.primary,
    }))
    .sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1));
}
