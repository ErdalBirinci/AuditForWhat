/**
 * The store's own copy, taken by the engine on a timer.
 *
 * The copy used to be taken by a GitHub Actions job that fetched it over the
 * API. That job never ran once the account's billing lapsed, and a backup whose
 * schedule depends on a second service is a backup that stops without anyone
 * touching it. The engine already holds the store and the operator key, so it
 * takes the copy itself: same export document the `/api/audits/export` route
 * streams, same verifier, written to `DATA_DIR/backups` on the volume it is
 * reading from.
 *
 * What this is not: an off-site copy. A file beside the store shares the
 * volume's fate, and the volume is one device in one region. It does cover the
 * failures that actually happen day to day — a delete, a bad import, a
 * corrupted record — and it restores in one command. An off-site copy needs a
 * destination the operator owns, which is a credential this repository must not
 * invent.
 *
 * Every copy is verified before it is called good: each record's chain is
 * recomputed from genesis, its root compared with the last chain value, its
 * HMAC checked against this host's operator key, and each capture's bytes
 * hashed against the digest its record names. A copy that fails any of that is
 * still kept — it is what the engine had — and the problems are reported, so a
 * store that has already gone wrong is loud instead of discovered later.
 */
import { createHash } from "node:crypto";
import {
  appendFileSync,
  createReadStream,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { capturesOf } from "../src/shared/captures.js";
import { config } from "./config.js";
import { operatorKeyId, operatorKeyMaterial, sha256 } from "./engine/ledger.js";
import {
  checkRestoredCapture,
  checkRestoredRecord,
  streamExportRecords,
} from "./importExport.js";
import {
  getAudit,
  listAudits,
  persistenceEnabled,
  readScreenshot,
} from "./store.js";
import type { AuditResult } from "./types.js";

export interface BackupResult {
  file: string;
  digest: string;
  bytes: number;
  records: number;
  captures: number;
  /** Records whose chain, root and HMAC all checked out. */
  verified: number;
  /** Why a record or capture was refused, first ten each. */
  problems: string[];
}

/** How many copies to keep. A week of dailies is the point of the schedule. */
const KEEP = Number.parseInt(process.env.BACKUP_KEEP ?? "7", 10) || 7;

/**
 * How many bytes of copies to keep, newest first.
 *
 * A copy is not the size of the store: captures are base64 in the export, so a
 * 61 MB store wrote a 214 MB file. Seven of those on a 3 GB volume would leave
 * nothing for the store to grow into, and a backup schedule that fills the disk
 * is an outage the backup itself causes. One copy is always kept; this budget
 * is what a second and later one has to fit inside.
 */
const MAX_BYTES =
  Number.parseInt(process.env.BACKUP_MAX_BYTES ?? "1000000000", 10) ||
  1_000_000_000;

export function backupsDir(): string {
  return join(config.dataDir, "backups");
}

/**
 * Write the document `/api/audits/export` would stream, a piece at a time.
 *
 * The pieces come from the same three reads the route uses — the summary list,
 * each record, each capture's bytes — because a scheduled copy that exported
 * something the download does not would be a second definition of the store's
 * contents, and the two would drift.
 *
 * It is written straight to disk rather than assembled: the first real copy was
 * 214 MB from a 61 MB store, and holding that as a buffer plus a string array
 * meant roughly twice the file in memory on a 2 GB machine. A backup that the
 * store's own growth turns into an out-of-memory kill is not a backup.
 */
function writeExportDocument(file: string): {
  digest: string;
  bytes: number;
  records: number;
  captures: number;
} {
  const hash = createHash("sha256");
  const emit = (chunk: string) => {
    hash.update(chunk);
    appendFileSync(file, chunk);
  };

  emit(
    `{"version":2,"exportedAt":${JSON.stringify(new Date().toISOString())},` +
      `"engine":${JSON.stringify(config.version)},"records":[`,
  );
  const held: { id: string; record: AuditResult }[] = [];
  for (const summary of listAudits()) {
    const record = getAudit(summary.id);
    if (!record) continue;
    emit(`${held.length === 0 ? "" : ","}${JSON.stringify(record)}`);
    held.push({ id: record.id, record });
  }

  emit(`],"captures":[`);
  const filed = new Set<string>();
  let captures = 0;
  for (const { id, record } of held) {
    for (const page of record.crawl?.pages ?? []) {
      for (const capture of capturesOf(page)) {
        const key = `${id}/${capture.file}`;
        if (filed.has(key)) continue;
        filed.add(key);
        const bytes = readScreenshot(id, capture.file);
        if (!bytes) continue;
        emit(
          `${captures === 0 ? "" : ","}{"audit":${JSON.stringify(id)},` +
            `"file":${JSON.stringify(capture.file)},"sha256":"${sha256(bytes)}",` +
            `"data":"${bytes.toString("base64")}"}`,
        );
        captures += 1;
      }
    }
  }
  emit(`],"count":${held.length},"captureCount":${captures}}`);

  return {
    digest: hash.digest("hex"),
    bytes: statSync(file).size,
    records: held.length,
    captures,
  };
}

/**
 * Is a copy owed right now?
 *
 * Because a timer alone is not enough on a host that restarts. This machine was
 * stopped every five minutes by the platform's trial limit, and a deploy or a
 * crash restarts an ordinary one; an in-process 24-hour timer never fires on a
 * process that does not live 24 hours. So the check runs shortly after boot and
 * decides from the copies already on disk: nothing to copy until the newest one
 * is older than the interval. A machine that restarts hourly still takes one
 * copy a day, and a restart loop takes none.
 */
export function copyDue(
  dir: string,
  intervalMs: number,
  now = Date.now(),
): boolean {
  let newest = 0;
  try {
    for (const name of readdirSync(dir)) {
      // Any engine backup prefix counts, including copies written before a
      // rename: an older copy must still stop a second one from being taken.
      if (!/^[a-z0-9][a-z0-9-]*-store-.*\.json$/.test(name)) continue;
      const at = statSync(join(dir, name)).mtimeMs;
      if (at > newest) newest = at;
    }
  } catch {
    // No directory yet: nothing has ever been copied here.
    return true;
  }
  if (newest === 0) return true;
  return now - newest >= intervalMs;
}

/** Re-read a copy of the file with the verifier the importer uses. */
async function verify(file: string): Promise<{
  verified: number;
  problems: string[];
}> {
  const records = new Map<string, AuditResult>();
  const problems: string[] = [];
  const keyMaterial = operatorKeyMaterial();
  const keyId = operatorKeyId();
  let verified = 0;

  await streamExportRecords(
    createReadStream(file),
    (value) => {
      const record = value as AuditResult;
      if (typeof record?.id === "string") records.set(record.id, record);
      const check = checkRestoredRecord(value, keyMaterial, keyId);
      if (!check.ok) {
        if (problems.length < 10) problems.push(`${check.id}: ${check.reason}`);
        return;
      }
      if (check.signature === "verified") verified += 1;
      else if (problems.length < 10)
        problems.push(`${check.id}: signature ${check.signature}`);
    },
    {
      onCapture: (entry) => {
        const audit = (entry as { audit?: unknown })?.audit;
        const check = checkRestoredCapture(
          entry,
          typeof audit === "string" ? records.get(audit) : undefined,
        );
        if (!check.ok && problems.length < 10)
          problems.push(`${check.audit}/${check.file}: ${check.reason}`);
      },
    },
  );
  return { verified, problems };
}

/**
 * Keep the newest copies that fit, and delete the rest.
 *
 * Exported because this arithmetic is the difference between a schedule and a
 * full disk, and it is worth a test that does not need a store to run.
 */
export function prune(
  dir: string,
  keep = KEEP,
  maxBytes = MAX_BYTES,
): string[] {
  const copies = readdirSync(dir)
    .filter((name) => /^[a-z0-9][a-z0-9-]*-store-.*\.json$/.test(name))
    .sort()
    .reverse();
  const removed: string[] = [];
  let bytes = 0;
  copies.forEach((name, index) => {
    const size = statSync(join(dir, name)).size;
    // The newest copy is kept whatever it weighs: a schedule that keeps
    // nothing is not a backup, and one oversized copy still restores.
    const fits = index === 0 || bytes + size <= maxBytes;
    if (index < Math.max(1, keep) && fits) {
      bytes += size;
      return;
    }
    for (const suffix of ["", ".sha256"]) {
      try {
        unlinkSync(join(dir, name + suffix));
      } catch {
        // A copy that is already gone is the outcome wanted here.
      }
    }
    removed.push(name);
  });
  return removed;
}

/**
 * Take one copy and verify it.
 *
 * Throws when persistence is off: an in-memory store has nothing to copy, and a
 * green result for an empty file would be worse than an error.
 */
export async function writeBackup(): Promise<BackupResult> {
  if (!persistenceEnabled()) {
    throw new Error(
      "This engine keeps no store on disk (persistence is off), so there is nothing to back up.",
    );
  }

  const dir = backupsDir();
  mkdirSync(dir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = join(dir, `auditforwhat-store-${stamp}.json`);
  // The file is truncated before the first append, so a failed run leaves an
  // obviously partial copy rather than a mixture of two.
  writeFileSync(file, "");
  const { digest, bytes, records, captures } = writeExportDocument(file);
  writeFileSync(`${file}.sha256`, `${digest}  ${file.split(/[\\/]/).pop()}\n`);

  const { verified, problems } = await verify(file);
  prune(dir);

  return { file, digest, bytes, records, captures, verified, problems };
}

/**
 * Start the timer, and return a function that stops it.
 *
 * `BACKUP_INTERVAL_HOURS=0` disables it. After boot the check waits a minute and
 * then takes a copy only if the newest one is older than the interval: a host
 * that restarts still gets its copy, and a restart loop gets none.
 */
export function startBackupSchedule(): (() => void) | null {
  if (!persistenceEnabled()) return null;
  const hours = Number.parseFloat(process.env.BACKUP_INTERVAL_HOURS ?? "24");
  if (!Number.isFinite(hours) || hours <= 0) return null;

  const firstDelayMinutes = Number.parseFloat(
    process.env.BACKUP_FIRST_DELAY_MINUTES ?? "1",
  );
  const firstDelay =
    (Number.isFinite(firstDelayMinutes) && firstDelayMinutes >= 0
      ? firstDelayMinutes
      : 1) * 60_000;

  const run = () => {
    void writeBackup()
      .then((result) => {
        console.log(
          `[backup] ${result.file} — ${result.records} record(s), ${result.captures} capture(s), ` +
            `${result.verified} verified, ${result.bytes} bytes` +
            (result.problems.length > 0
              ? `, problems: ${result.problems.join("; ")}`
              : ""),
        );
      })
      .catch((error: unknown) => {
        console.error(
          `[backup] failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  };

  // On boot, not on a stopwatch: take a copy only if the newest one on disk is
  // older than the interval, so restarts neither starve the schedule nor pile
  // copies up.
  const first = setTimeout(() => {
    if (copyDue(backupsDir(), hours * 3_600_000)) run();
  }, firstDelay);
  first.unref();
  const timer = setInterval(run, hours * 3_600_000);
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
