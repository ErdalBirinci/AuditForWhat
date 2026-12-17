export interface RecoverableAudit {
  id: string;
}

export interface AuditRecoveryOptions<T extends RecoverableAudit> {
  fetchAudit: (id: string) => Promise<T>;
  pollIntervalMs?: number;
  deadlineMs?: number;
  unreachableLimit?: number;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const NOT_FOUND_STATUS = 404;
const DEFAULT_POLL_INTERVAL_MS = 3000;
const DEFAULT_DEADLINE_MS = 10 * 60_000;
const DEFAULT_UNREACHABLE_LIMIT = 20;

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function isNotFound(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { status?: unknown }).status === NOT_FOUND_STATUS
  );
}

/**
 * Wait for an audit whose live stream ended before `done`.
 *
 * The server detaches streams at their ceiling and keeps the audit running, so
 * a closed connection is not a failed audit. The id announced at the start of
 * the run is polled until the saved record arrives (or the visitor cancels or
 * the wait times out).
 */
export async function awaitFinishedAudit<T extends RecoverableAudit>(
  id: string,
  signal: AbortSignal,
  options: AuditRecoveryOptions<T>,
): Promise<T | null> {
  const {
    fetchAudit,
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    deadlineMs = DEFAULT_DEADLINE_MS,
    unreachableLimit = DEFAULT_UNREACHABLE_LIMIT,
    now = Date.now,
    sleep = defaultSleep,
  } = options;
  const deadline = now() + deadlineMs;
  let unreachable = 0;
  while (!signal.aborted && now() < deadline) {
    try {
      const audit = await fetchAudit(id);
      if (audit.id === id) return audit;
    } catch (err) {
      // A 404 means the engine is alive and the audit is not saved yet. Any
      // other failure (engine restarting, network gone) is counted, so a dead
      // connection reports itself in about a minute instead of polling silently.
      if (isNotFound(err)) {
        unreachable = 0;
      } else if (++unreachable >= unreachableLimit) {
        return null;
      }
    }
    if (signal.aborted) break;
    await sleep(pollIntervalMs, signal);
  }
  return null;
}
