import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Resend } from "resend";
import type { ProviderIdentity, Schedule } from "./types.js";
import { runAudit } from "./engine/orchestrator.js";
import { auditQueue } from "./queue.js";
import { getAudit, listAudits, saveAudit } from "./store.js";
import { regressionSignals } from "./regression.js";
import { notifyDrift, notifyDueSoon } from "./alerts.js";
import { alertAllowed } from "./alertSettings.js";
import { readTriage } from "./triage.js";
import { buildDigest } from "./digest.js";
import { markDone, markFailed, markRunning } from "./auditStatus.js";
import type { AuditResult } from "./types.js";

/**
 * Scheduled re-audits.
 *
 * One audit answers "what is wrong today". The question an operator keeps
 * asking afterwards is "did this get better", and that one needs a second
 * audit on a later day — a commitment that quietly fails the moment the
 * tool is closed. So the schedule lives with the process that already
 * knows how to crawl:
 *
 *   - intervals are whole hours between 1 and 720 (a month). A schedule
 *     with minute-level granularity is an obligation nobody keeps;
 *   - runs are serial, one per tick, so a backlog of due targets cannot
 *     stampede a customer's server the moment this one comes back up;
 *   - a failed run advances `nextRunAt` exactly like a successful one.
 *     Retrying in a tight loop because a host is down would turn the
 *     auditor into the outage.
 *
 * Persistence mirrors the audit store deliberately: `SA_PERSIST=0` keeps
 * even the schedule in memory, because a list of the targets an operator
 * is watching is the same sensitive fact as the audit records themselves.
 *
 *   <dataDir>/schedules.json   sits beside the audits directory
 */

export const MIN_INTERVAL_HOURS = 1;
export const MAX_INTERVAL_HOURS = 720;
/** A schedule list is an obligation list. Unbounded growth is how an
 *  obligation list becomes wallpaper nobody reads. */
export const MAX_SCHEDULES = 50;

const persisted = process.env.SA_PERSIST !== "0";
const auditsDir =
  process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");
const file = join(dirname(auditsDir), "schedules.json");

/** Only this shape is ever used to build a file path. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

const schedules = new Map<string, Schedule>();

/* ------------------------------------------------------- pure predicates */

/**
 * Whole hours only, bounded. Returns the value or `null`, so a caller can
 * turn a rejected interval into one readable message instead of four.
 */
export function normalizeInterval(hours: unknown): number | null {
  if (typeof hours !== "number" || !Number.isInteger(hours)) return null;
  if (hours < MIN_INTERVAL_HOURS || hours > MAX_INTERVAL_HOURS) return null;
  return hours;
}

export function dueAt(nowMs: number, intervalHours: number): string {
  return new Date(nowMs + intervalHours * 3_600_000).toISOString();
}

/** A paused schedule is never due, however long it has sat. */
export function isDue(schedule: Schedule, nowMs: number): boolean {
  return schedule.enabled && Date.parse(schedule.nextRunAt) <= nowMs;
}

/* ------------------------------------------------------------- the store */

function persist(): void {
  if (!persisted) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(
      temp,
      JSON.stringify(
        { version: 1, schedules: [...schedules.values()] },
        null,
        2,
      ),
    );
    renameSync(temp, file); // a half-written obligation list loads as none
  } catch {
    // Disk trouble must not take the API down with it; the schedule still
    // runs from memory for the life of this process.
  }
}

function loadPersisted(): void {
  if (!persisted) return;
  let parsed: { schedules?: unknown };
  try {
    parsed = JSON.parse(readFileSync(file, "utf8")) as { schedules?: unknown };
  } catch {
    return; // nothing saved yet
  }
  if (!Array.isArray(parsed.schedules)) return;
  for (const entry of parsed.schedules) {
    const row = entry as Partial<Schedule>;
    if (
      !row ||
      typeof row.id !== "string" ||
      !SAFE_ID.test(row.id) ||
      typeof row.target !== "string" ||
      normalizeInterval(row.intervalHours) === null ||
      typeof row.nextRunAt !== "string" ||
      Number.isNaN(Date.parse(row.nextRunAt))
    ) {
      continue; // a corrupt row must not stop the rest from loading
    }
    schedules.set(row.id, {
      id: row.id,
      target: row.target,
      operator: typeof row.operator === "string" ? row.operator : null,
      intervalHours: row.intervalHours as number,
      enabled: row.enabled !== false,
      nextRunAt: row.nextRunAt,
      lastRunAt: typeof row.lastRunAt === "string" ? row.lastRunAt : null,
      lastResultId:
        typeof row.lastResultId === "string" ? row.lastResultId : null,
      lastOutcome:
        row.lastOutcome === "ok" || row.lastOutcome === "failed"
          ? row.lastOutcome
          : null,
      lastError: typeof row.lastError === "string" ? row.lastError : null,
    });
  }
}

loadPersisted();

export function listSchedules(): Schedule[] {
  return [...schedules.values()].sort((a, b) =>
    a.nextRunAt < b.nextRunAt ? -1 : a.nextRunAt > b.nextRunAt ? 1 : 0,
  );
}

export function getSchedule(id: string): Schedule | undefined {
  return schedules.get(id);
}

/**
 * Create the schedule for a target, or retune the one that already exists.
 *
 * One schedule per target on purpose: two standing instructions to audit
 * the same host is two crawls of a customer's server and an ambiguity in
 * the UI about which one the operator actually wanted. A retune re-arms
 * the first run immediately, because the point of pressing the button was
 * to start measuring now.
 */
export function createSchedule(input: {
  url: string;
  intervalHours: unknown;
  operator: string | null;
}): { schedule?: Schedule; error?: string } {
  const interval = normalizeInterval(input.intervalHours);
  if (interval === null) {
    return {
      error: `The interval must be a whole number of hours between ${MIN_INTERVAL_HOURS} and ${MAX_INTERVAL_HOURS}.`,
    };
  }

  const existing = [...schedules.values()].find((s) => s.target === input.url);
  if (existing) {
    existing.intervalHours = interval;
    existing.operator = input.operator;
    existing.enabled = true;
    existing.nextRunAt = new Date().toISOString();
    persist();
    return { schedule: existing };
  }

  if (schedules.size >= MAX_SCHEDULES) {
    return {
      error: `At most ${MAX_SCHEDULES} schedules can be armed at once.`,
    };
  }

  const schedule: Schedule = {
    id: `sched_${randomUUID()}`,
    target: input.url,
    operator: input.operator,
    intervalHours: interval,
    enabled: true,
    nextRunAt: new Date().toISOString(),
    lastRunAt: null,
    lastResultId: null,
    lastOutcome: null,
    lastError: null,
  };
  schedules.set(schedule.id, schedule);
  persist();
  return { schedule };
}

/**
 * Flip the enabled flag and/or the interval.
 *
 * Any interaction re-arms `nextRunAt`, and that is deliberate: pausing for
 * a month and pressing resume should mean "measure again, starting now",
 * not "measure again from whenever the old timer happened to land".
 */
export function updateSchedule(
  id: string,
  patch: { enabled?: boolean; intervalHours?: unknown },
): Schedule | null {
  const schedule = schedules.get(id);
  if (!schedule) return null;

  if (typeof patch.enabled === "boolean") schedule.enabled = patch.enabled;
  if (patch.intervalHours !== undefined) {
    const interval = normalizeInterval(patch.intervalHours);
    if (interval === null) return null;
    schedule.intervalHours = interval;
  }
  schedule.nextRunAt = new Date().toISOString();
  persist();
  return schedule;
}

export function deleteSchedule(id: string): boolean {
  const removed = schedules.delete(id);
  if (removed) persist();
  return removed;
}

/** Drop every schedule, for the store wipe. Returns how many were armed: a
 *  standing instruction aimed at a target whose records were just deleted is
 *  the thing a wipe must not leave running. */
export function clearSchedules(): number {
  const count = schedules.size;
  if (count === 0) return 0;
  schedules.clear();
  persist();
  return count;
}

/** The earliest armed-and-due schedule, or none. */
export function nextDue(nowMs: number): Schedule | null {
  let best: Schedule | null = null;
  for (const schedule of schedules.values()) {
    if (!isDue(schedule, nowMs)) continue;
    if (!best || schedule.nextRunAt < best.nextRunAt) best = schedule;
  }
  return best;
}

/** Record a run's outcome and arm the next one. Called for failures too —
 *  see the header: a failed run still advances. */
export function recordRun(
  id: string,
  outcome: { resultId?: string | null; error?: string | null },
): void {
  const schedule = schedules.get(id);
  if (!schedule) return; // deleted while it was running
  const now = Date.now();
  schedule.lastRunAt = new Date(now).toISOString();
  schedule.lastResultId = outcome.resultId ?? null;
  schedule.lastOutcome = outcome.error ? "failed" : "ok";
  schedule.lastError = outcome.error ?? null;
  schedule.nextRunAt = dueAt(now, schedule.intervalHours);
  persist();
}

/* -------------------------------------------------------------- the loop */

let running = false;

/**
 * One scheduled crawl at a time, one tick apart. Returns the stop function
 * so a test (or a shutting-down server) can take the loop back.
 *
 * The tick fires once at start-up as well: a target that came due while
 * the server was down should run when it comes back, not a minute later.
 */
export function startScheduler(tickMs = 60_000): () => void {
  const tick = () => {
    if (running) return;
    const due = nextDue(Date.now());
    if (!due) return;
    running = true;
    void runSchedule(due.id).finally(() => {
      running = false;
    });
  };

  const timer = setInterval(tick, tickMs);
  timer.unref?.();
  tick();

  /*
   * The weekly digest runs on its own clock.
   *
   * Deliberately not on start-up: a restart is a deploy, not a week, and a
   * mailbox that receives a digest every time the machine is recycled is a
   * mailbox that filters it. The first one arrives one interval after boot.
   */
  const hours = Math.max(
    1,
    Number.parseInt(process.env.DIGEST_INTERVAL_HOURS ?? "", 10) || 168,
  );
  const digestTimer = setInterval(() => {
    void sendWeeklyDigest(hours).catch((error: unknown) => {
      console.error("[scheduler] weekly digest failed:", error);
    });
  }, hours * 3_600_000);
  digestTimer.unref?.();

  return () => {
    clearInterval(timer);
    clearInterval(digestTimer);
  };
}

/**
 * Mail the operator one summary of the window.
 *
 * Off unless `DIGEST_EMAIL_TO` and a mail key are both set: an operator who did
 * not ask for a weekly mail should not get one, and a mail key alone is used by
 * the order and regression paths. A send that fails is logged, never retried in
 * a loop — the records are on disk and the next interval will carry them.
 */
async function sendWeeklyDigest(windowHours: number): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to = (process.env.DIGEST_EMAIL_TO ?? "").trim();
  if (!apiKey || !to) return;

  const digest = buildDigest(
    listAudits(),
    listSchedules(),
    new Date(),
    Math.max(1, Math.round(windowHours / 24)),
  );
  if (!digest) return;

  const outcome = await new Resend(apiKey).emails.send({
    from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
    to,
    subject: digest.subject,
    text: digest.text,
  });
  if (outcome.error) {
    console.error("[scheduler] weekly digest rejected", outcome.error);
    return;
  }
  console.log(
    `[scheduler] weekly digest sent: ${digest.audits} audit(s), average ${digest.average}/100`,
  );
}

/**
 * The party the last record for this target named.
 *
 * A scheduled run has no form in front of it, and filing a customer's recurring
 * audit under the operator's own name would put the wrong organisation on every
 * statement it generates. So each run inherits the provider from the newest
 * record for the same target — the one the operator filed by hand, or the one
 * this loop wrote last, which then carries it forward indefinitely. A target
 * nobody has filed by hand has no provider, and the engine default applies,
 * exactly as it did before this existed.
 */
/**
 * The audit this run is compared against.
 *
 * Same target, finished earlier, newest first — not merely the newest record,
 * because a schedule that was retargeted is measuring a different site and an
 * old record of the old target is not a baseline for the new one.
 */
function previousFor(current: AuditResult): AuditResult | null {
  const earlier = listAudits()
    .filter(
      (a) =>
        a.target === current.target &&
        a.id !== current.id &&
        a.finishedAt < current.finishedAt,
    )
    .sort((a, b) => (a.finishedAt > b.finishedAt ? -1 : 1))[0];
  return earlier ? (getAudit(earlier.id) ?? null) : null;
}

function providerFor(target: string): ProviderIdentity | null {
  const latest = listAudits()
    .filter((audit) => audit.target === target)
    .sort((a, b) => (a.finishedAt > b.finishedAt ? -1 : 1))[0];
  if (!latest) return null;
  // The summary is enough to find the record; the party is on the record.
  return getAudit(latest.id)?.provider ?? null;
}

async function runSchedule(id: string): Promise<void> {
  const schedule = schedules.get(id);
  if (!schedule) return;
  const auditId = `audit_${randomUUID()}`;
  markRunning(auditId, schedule.target, "scheduled");
  try {
    /**
     * The same slots a requested audit uses.
     *
     * A schedule is a standing instruction, and ten of them coming due while
     * somebody was auditing a site used to mean eleven crawls at once. Waiting
     * here costs the schedule a little latency and costs the host nothing.
     */
    const result = await auditQueue.run(() =>
      runAudit({
        auditId,
        url: schedule.target,
        operator: schedule.operator,
        provider: providerFor(schedule.target),
        emit: () => {
          /* no live HUD for an unattended run; the record is the audience */
        },
      }),
    );
    saveAudit(result);
    markDone(result.id);
    recordRun(id, { resultId: result.id });
    console.log(
      `[scheduler] ${schedule.target} -> ${result.scorecard.overall}/100 (${result.id})`,
    );
    // A notification that fails must not fail the run: the audit is saved
    // and the schedule advanced before this is attempted, and the mail is a
    // courtesy on top of a record that already exists.
    /* Both notifications, from one predecessor.
     *
     * The webhook is the same one a requested audit posts to: a scheduled re-run
     * that finds a new tracker is the case ALERT_WEBHOOK_URL exists for, and it
     * used to be that only a manual audit ever reached it. The mail is the
     * operator's own copy. Neither is a step of the audit — the record is saved
     * and the schedule advanced first — so a failure is logged and swallowed. */
    const before = previousFor(result);
    void notifyDrift(result, before).catch((error: unknown) => {
      console.error(
        `[scheduler] drift webhook for ${schedule.target} failed:`,
        error,
      );
    });
    void notifyRegression(schedule, result, before).catch((error: unknown) => {
      console.error(
        `[scheduler] regression mail for ${schedule.target} failed:`,
        error,
      );
    });
    void notifyDueSoon(result).catch((error: unknown) => {
      console.error(
        `[scheduler] due-soon webhook for ${schedule.target} failed:`,
        error,
      );
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    markFailed(auditId, message);
    recordRun(id, { error: message });
    console.log(`[scheduler] ${schedule.target} failed: ${message}`);
  }
}

/**
 * The host as a human files it, for the subject line and the salutation.
 */
function hostnameOf(target: string): string {
  try {
    return new URL(target).hostname;
  } catch {
    return target;
  }
}

/**
 * Mail the operator when a scheduled run moved backwards.
 *
 * The previous audit is the latest one of the same target that finished
 * before this one — not just any earlier record, because a schedule that
 * retargeted is measuring a different site. Silently skipped when there is
 * no mail key, no operator address, or no previous audit: a first run has
 * nothing to regress from, and a notification nobody can receive is not a
 * notification.
 */
async function notifyRegression(
  schedule: Schedule,
  current: AuditResult,
  before: AuditResult | null,
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  /* The schedule's own operator first. A plan bought through the sales page has
     none — the buyer is not the operator — so the order inbox is the address
     that is actually read. Before this, a paid monitoring plan produced no mail
     at all, which is the one notification a customer has paid for. */
  const to =
    schedule.operator?.trim() || (process.env.ORDER_INBOX ?? "").trim();
  if (!apiKey || !to) return;
  if (!before) return;

  const signals = regressionSignals(before, current);
  /* A decision is the difference between "new problem" and "the one we are
     carrying". An `accepted` entry on the previous audit takes that finding out
     of the escalation signal; the score-drop signal is untouched, because a
     score measures the site and not the client's appetite for the finding. */
  const accepted = new Set(
    readTriage(before.id)
      .filter((entry) => entry.state === "accepted")
      .map((entry) => entry.findingId),
  );
  const escalated = signals.newCritical.filter(
    (finding) => !accepted.has(finding.id),
  );
  const scoreAllowed = alertAllowed("scoreDrop");
  const criticalAllowed = alertAllowed("newCritical");
  const scoreWorse = signals.regressed && scoreAllowed.allowed;
  const criticalWorse = escalated.length > 0 && criticalAllowed.allowed;
  if (!scoreWorse && !criticalWorse) return;

  const hostname = hostnameOf(current.target);
  const lines = [
    `AuditForWhat - regression on ${hostname}`,
    "",
    `The scheduled re-audit of ${current.target} finished ${current.finishedAt}.`,
    `Score: ${current.scorecard.overall}/100, down from ${before.scorecard.overall}/100 on ${before.finishedAt}.`,
  ];
  if (scoreWorse) {
    lines.push(
      `The score fell by ${signals.scoreDrop} point(s) since the previous run.`,
    );
  }
  if (criticalWorse) {
    lines.push("", "New critical finding(s):");
    for (const f of escalated.slice(0, 10)) {
      lines.push(`- ${f.id} ${f.title}`);
    }
  }
  lines.push(
    "",
    "This is a scheduled notification, not a legal opinion. The dossier holds the evidence behind each finding.",
  );

  const outcome = await new Resend(apiKey).emails.send({
    /* Same fallback as the delivery mail: reaches the account's own address
       before a domain is verified. */
    from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
    to,
    subject: `Regression on ${hostname} - ${current.scorecard.overall}/100 (was ${before.scorecard.overall})`,
    text: lines.join("\n"),
  });
  // Resend answers with `{ error }` rather than throwing, and a rejected
  // message must not fail the run the way a delivered one does not.
  if (outcome.error) {
    console.error("[scheduler] regression mail rejected", outcome.error);
  }
}
