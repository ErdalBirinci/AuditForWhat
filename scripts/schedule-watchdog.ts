#!/usr/bin/env node
/**
 * Did the scheduled audit actually run?
 *
 * `live-audit.yml` says `- cron: "40 4 * * 1"`, and a cron line is a wish, not a
 * run. GitHub's scheduler is best-effort, and a workflow whose schedule was never
 * registered is indistinguishable from a healthy week: both are silent, and the
 * audit cannot notice its own absence. This asks the question the cron cannot ask
 * about itself — has that workflow produced a `schedule` run inside the window?
 *
 * The window is eight days because the trigger is weekly. Seven would alarm on
 * the Monday morning the run is merely late (this repository's scheduler has been
 * observed hours behind), and an alarm that fires on a healthy week gets muted,
 * which is how a real silence goes unheard.
 *
 * Only `schedule` runs count. A deploy-triggered or manual run proves the
 * workflow *works*, which was never in doubt; counting one would let a person's
 * dispatch cover a dead cron for a week.
 *
 * It answers the way every other live check here does — a non-zero exit, which
 * the workflow's `failure()` step turns into an issue. Nothing here writes one.
 *
 *   WATCHDOG_WORKFLOW=live-audit.yml npm run audit:watch
 */

/** What is watched unless a dispatch says otherwise. */
export const DEFAULT_WORKFLOW = "live-audit.yml";

/** Window for a weekly trigger: a week plus a day of scheduler lag. */
export const DEFAULT_WINDOW_DAYS = 8;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ScheduleRun {
  databaseId?: number | string | null;
  event?: string | null;
  createdAt?: string | null;
  conclusion?: string | null;
  htmlUrl?: string | null;
}

/** The shape the REST API actually sends: snake_case, not the names we use. */
export interface ApiRun {
  id?: number | string | null;
  event?: string | null;
  created_at?: string | null;
  conclusion?: string | null;
  html_url?: string | null;
}

/**
 * Normalise one API run at the boundary.
 *
 * Not ceremony: the first version read `createdAt` off objects that carry
 * `created_at`, so every run dated as unreadable and a healthy schedule looked
 * dead. The alarm it raised was right by accident, which is worse than wrong.
 */
export function fromApiRun(raw: ApiRun): ScheduleRun {
  return {
    databaseId: raw.id ?? null,
    event: raw.event ?? null,
    createdAt: raw.created_at ?? null,
    conclusion: raw.conclusion ?? null,
    htmlUrl: raw.html_url ?? null,
  };
}

export interface EvaluateOptions {
  now?: Date;
  windowDays?: number;
  workflow?: string;
  /**
   * When the workflow file itself first appeared, from the API.
   *
   * A workflow that did not exist when the window opened cannot have missed a
   * firing inside it. This repository's weekly audit was added on a Friday and
   * the watchdog demanded a Monday run from a window that began eight days
   * before the file existed — an alarm about a cron that was not due yet, which
   * is how the next real silence gets ignored.
   */
  workflowSince?: string | null;
}

export interface Verdict {
  ok: boolean;
  workflow: string;
  windowDays: number;
  newest: ScheduleRun | null;
  ageHours: number | null;
  /** The lines the run prints; the alarm quotes them verbatim. */
  said: string[];
}

/** A duration a person reads on a phone, not a number of milliseconds. */
function span(hours: number): string {
  if (hours < 1) return `${Math.round(hours * 60)} minutes`;
  if (hours < 48) return `${hours.toFixed(1)} hours`;
  return `${(hours / 24).toFixed(1)} days`;
}

/**
 * The whole decision, as one pure function.
 *
 * It is separate from the API call so the rule can be tested without a token, a
 * network, or a repository: "what would we say about these runs" is the part
 * that must be right, and the fetch is the part that merely has to happen.
 */
export function evaluateSchedule(
  runs: readonly ScheduleRun[],
  options: EvaluateOptions = {},
): Verdict {
  const now = options.now ?? new Date();
  const workflow = options.workflow?.trim() || DEFAULT_WORKFLOW;
  const asked = options.windowDays ?? DEFAULT_WINDOW_DAYS;
  const windowDays =
    Number.isFinite(asked) && asked > 0 ? asked : DEFAULT_WINDOW_DAYS;
  const since = new Date(now.getTime() - windowDays * DAY_MS);
  const created = Date.parse(String(options.workflowSince ?? ""));
  const ageDays = Number.isFinite(created)
    ? (now.getTime() - created) / DAY_MS
    : null;
  const notYetDue = ageDays !== null && ageDays < windowDays;
  const startAt =
    Number.isFinite(created) && created > since.getTime()
      ? new Date(created)
      : since;

  const scheduled = (Array.isArray(runs) ? runs : [])
    .map((run) => ({ run, at: Date.parse(String(run?.createdAt ?? "")) }))
    .filter((entry) => entry.run?.event === "schedule")
    // A run whose date cannot be read is not evidence of anything; treating it
    // as fresh would be the one way this check could lie in the safe direction.
    .filter((entry) => Number.isFinite(entry.at))
    .filter((entry) => entry.at >= startAt.getTime())
    .sort((left, right) => right.at - left.at);

  const newest = scheduled[0]?.run ?? null;
  const ageHours = newest
    ? (now.getTime() - Date.parse(String(newest.createdAt))) / 3_600_000
    : null;

  const said = [
    `watched   ${workflow} (event=schedule)`,
    Number.isFinite(created) && created > since.getTime()
      ? `window    ${windowDays} days, counted from ${startAt.toISOString()} because the workflow only appeared then`
      : `window    ${windowDays} days, since ${since.toISOString()}`,
    ...(ageDays !== null
      ? [`age       the workflow file is ${span(ageDays * 24)} old`]
      : []),
    newest && ageHours !== null
      ? `last      #${newest.databaseId ?? "?"} ${new Date(Date.parse(String(newest.createdAt))).toISOString()} (${newest.conclusion ?? "no conclusion"}), ${span(ageHours)} ago`
      : "last      none - no schedule run of it in that window",
    newest && ageHours !== null
      ? `RESULT: the scheduled trigger fired, last ${span(ageHours)} ago`
      : notYetDue
        ? `RESULT: ${workflow} is younger than the ${windowDays}-day window, so no scheduled run is overdue yet`
        : `RESULT: ${workflow} has not run on schedule in ${windowDays} days - the weekly trigger is not firing`,
  ];

  return {
    ok: newest !== null || notYetDue,
    workflow,
    windowDays,
    newest,
    ageHours,
    said,
  };
}

/**
 * A workflow file name, and nothing else.
 *
 * The value arrives from a dispatch input and goes into a URL path, so anything
 * that is not a plain file name is refused rather than escaped into something
 * that would quietly watch a different workflow than the one asked about.
 */
export function workflowId(value: string): string {
  const trimmed = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(trimmed) ? trimmed : "";
}

const API = "https://api.github.com";

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

async function main(): Promise<number> {
  const repo = env("GITHUB_REPOSITORY");
  const token = env("GH_TOKEN") || env("GITHUB_TOKEN");
  const asked = env("WATCHDOG_WORKFLOW");
  const workflow = workflowId(asked || DEFAULT_WORKFLOW);
  const windowDays = Number(env("WATCHDOG_WINDOW_DAYS") || DEFAULT_WINDOW_DAYS);

  if (!repo) {
    process.stderr.write(
      "GITHUB_REPOSITORY is not set, so there is no repository whose runs could be listed.\n",
    );
    return 1;
  }
  if (!workflow) {
    process.stderr.write(
      `"${asked}" is not a workflow file name, so there is nothing to ask about.\n`,
    );
    return 1;
  }
  if (!token) {
    process.stderr.write(
      "No GH_TOKEN/GITHUB_TOKEN, so the run list cannot be read. A watchdog that cannot look is not a pass.\n",
    );
    return 1;
  }

  /* When the workflow file appeared. Read before the run list so the window
     can start there; a failure here only costs the softening, never the check. */
  let workflowSince: string | null = null;
  try {
    const meta = await fetch(
      `${API}/repos/${repo}/actions/workflows/${encodeURIComponent(workflow)}`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "user-agent": "auditforwhat-schedule-watchdog/1.0",
        },
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (meta.ok) {
      const body = (await meta.json()) as { created_at?: string | null };
      workflowSince = body.created_at ?? null;
    }
  } catch {
    /* The age is a courtesy; the run list is the check. */
  }

  const url = `${API}/repos/${repo}/actions/workflows/${encodeURIComponent(workflow)}/runs?event=schedule&per_page=50`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "auditforwhat-schedule-watchdog/1.0",
      },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    process.stderr.write(
      `Listing ${workflow}'s schedule runs failed: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return 1;
  }

  if (!response.ok) {
    // 403 is the interesting one: `actions: read` missing. Reported as a
    // failure, because a watchdog that was not allowed to look has not
    // established that anything is fine.
    process.stderr.write(
      `Listing ${workflow}'s schedule runs answered ${response.status}.\n`,
    );
    return 1;
  }

  const body = (await response.json()) as { workflow_runs?: ApiRun[] };
  const runs = (
    Array.isArray(body.workflow_runs) ? body.workflow_runs : []
  ).map(fromApiRun);
  const verdict = evaluateSchedule(runs, {
    windowDays,
    workflow,
    workflowSince,
  });

  for (const line of verdict.said) process.stdout.write(`${line}\n`);
  return verdict.ok ? 0 : 1;
}

/* Only when run directly: the tests import the decision above, and a main that
   fired on import would call the API during `npm test`. */
const invoked =
  process.argv[1] !== undefined &&
  (await import("node:url")).pathToFileURL(process.argv[1]).href ===
    import.meta.url;
if (invoked) {
  main()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      process.stderr.write(
        `watchdog failed: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exit(1);
    });
}
