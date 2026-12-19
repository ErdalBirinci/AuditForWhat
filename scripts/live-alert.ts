#!/usr/bin/env node
/**
 * Tell the operator when a live check goes red — without a service to sign up for.
 *
 * The problem this solves is not "send a message". It is that the check which
 * matters runs on a schedule and after a publish, when nobody is looking, and a
 * red run in the Actions tab is not a notification: it is a page somebody has to
 * remember to visit. A week of unnoticed red is the same failure as no check at
 * all, only more expensive because it looks like coverage.
 *
 * Two channels, and the pair is deliberate:
 *
 * 1. **An issue in this repository.** Created once for the current outage and
 *    commented on for every run that fails while it is open, with the owner
 *    mentioned — GitHub mails a mention, so the message reaches an inbox with no
 *    SMTP credential on the runner and no third party holding a copy. Closing it
 *    is the recovery, so the issue list answers "is anything broken right now"
 *    without reading a log.
 *
 * 2. **`ALERT_WEBHOOK_URL`, when one is set.** One JSON body carrying `text`,
 *    `content` and `message`, which is what Slack, Discord and ntfy read
 *    respectively — pointing this at a team channel is a repository secret, not
 *    a code change, and no vendor SDK is involved.
 *
 * Both channels fail soft and separately: a webhook that is down must not stop
 * the issue from being opened, and an issue that cannot be written must not stop
 * the webhook. The script exits non-zero only when every configured channel
 * failed, because an alerting step that turns a red run into a red run *about
 * alerting* hides the failure it was supposed to report.
 *
 *   ALERT_STATE=failed ALERT_DETAIL_FILE=/tmp/verify.log npm run alert:live
 *   ALERT_STATE=recovered npm run alert:live
 *
 * Nothing here is specific to which check failed: it reports what it is given,
 * which is the output of the step that went red.
 */

/** The title every alert issue starts with; the scope is appended to it. */
export const ALERT_TITLE = "Live deployment check is failing";

/**
 * The issue one check owns.
 *
 * A single title for every check was a bug with a shape: the checks share a
 * channel, so a passing page check closed the issue an audit failure had just
 * opened — the alarm went quiet while the thing it named was still broken. The
 * scope is each workflow's name for itself, and a check closes only its own.
 */
export function alertTitle(scope: string): string {
  const trimmed = scope.trim();
  return trimmed ? ALERT_TITLE + " (" + trimmed + ")" : ALERT_TITLE;
}

/**
 * Whether a second failing run should stay quiet.
 *
 * An outage that repeats is worth repeating: every comment is a new sighting of
 * it. A fact that stays true until somebody acts is not — a trim already
 * reported would be commented on again every night the schedule runs, and an
 * alert that noisy stops being read. `ALERT_ONCE` is how a caller says which of
 * the two it has.
 */
export function repeatIsQuiet(
  state: AlertInput["state"],
  once: boolean,
  hasOpenIssue: boolean,
): boolean {
  return once && state === "failed" && hasOpenIssue;
}

/** How much of the failing output is quoted. Enough for every failing line a
 *  check can print, short enough that an issue stays readable on a phone. */
export const DETAIL_LIMIT = 6000;

export interface AlertInput {
  state: "failed" | "recovered";
  subject: string;
  details: string;
  runUrl: string | null;
  mention: string;
  /** Which check this issue belongs to; empty means the single-check setup. */
  scope?: string;
}

/**
 * One body every webhook shape can read.
 *
 * Slack reads `text`, Discord reads `content`, ntfy reads `message` — and the
 * three are the same sentence, so a reader of any of them sees the summary
 * first and the run link second. The structured fields are there for anything
 * that wants to route on them (an automation, a second script), not because
 * this script needs them back.
 */
export function webhookPayload(input: AlertInput): Record<string, unknown> {
  const message = `${input.subject} (${input.state})\n\n${clip(input.details)}${
    input.runUrl ? `\n\n${input.runUrl}` : ""
  }`;
  return {
    state: input.state,
    subject: input.subject,
    details: clip(input.details),
    runUrl: input.runUrl,
    text: message,
    content: message,
    message,
  };
}

/** Cut a log down to what a notification should carry, and say that it did. */
export function clip(text: string, limit = DETAIL_LIMIT): string {
  const trimmed = text.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit)}\n… (truncated)`;
}

/**
 * The issue body.
 *
 * It repeats the run link outside the quoted output on purpose: the log lines
 * are the evidence, the link is the way to the rest of it, and a reader who
 * only skims the first paragraph still has the one thing they need.
 */
export function issueBody(input: AlertInput, now = new Date()): string {
  const heading =
    input.state === "recovered"
      ? `Passing again as of ${now.toISOString()}`
      : `Failing since ${now.toISOString()}`;
  return [
    `**${input.subject}**`,
    "",
    `${input.mention} this is the check that fails when the live deployment and`,
    "this repository disagree — a stale engine image, a page serving another",
    "document, or a host that answers without a token.",
    "",
    `- State: **${input.state}** (${heading})`,
    ...(input.scope ? [`- Check: **${input.scope}**`] : []),
    ...(input.runUrl ? [`- Run: ${input.runUrl}`] : []),
    "",
    "What the check said:",
    "",
    "```text",
    clip(input.details),
    "```",
    "",
    "<sub>Written by `npm run alert:live` from the workflow that ran the check.</sub>",
  ].join("\n");
}

/** Recovery is a comment and a close, not a second issue. */
export function recoveryComment(input: AlertInput, now = new Date()): string {
  return [
    `Recovered at ${now.toISOString()}: ${input.subject}.`,
    "",
    ...(input.runUrl ? [`Run: ${input.runUrl}`] : []),
    "",
    input.details.trim() ? "```text\n" + clip(input.details) + "\n```" : "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

const API = "https://api.github.com";

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

async function github(
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
      "user-agent": "auditforwhat-live-alert/1.0",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, json };
}

/**
 * The open issue one check owns, or `undefined`.
 *
 * Asked twice, seconds apart, because GitHub's issue list is eventually
 * consistent: an issue the failure step created a moment ago can be missing
 * from the next read, which made recovery answer "nothing to close" and left an
 * alert open for a run that had already gone green.
 */
async function findOpenIssue(
  token: string,
  repo: string,
  title: string,
): Promise<{ number?: number } | undefined> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const list = await github(
      token,
      "GET",
      `/repos/${repo}/issues?state=open&per_page=100`,
    );
    const issues = Array.isArray(list.json)
      ? (list.json as { title?: unknown; number?: number }[])
      : [];
    const found = issues.find((issue) => issue?.title === title);
    if (found) return found;
    if (attempt === 0) await new Promise((done) => setTimeout(done, 2500));
  }
  return undefined;
}

async function main(): Promise<number> {
  const state = env("ALERT_STATE") === "recovered" ? "recovered" : "failed";
  const subject =
    env("ALERT_SUBJECT") ||
    (state === "recovered"
      ? "Live check is passing again"
      : "Live verification failed");

  /* Which check is speaking. Without it every check shares one issue, and one
     passing check silences another's failure. */
  const scope = env("ALERT_SCOPE");
  /* A caller watching a fact rather than an outage asks to be heard once. */
  const once = env("ALERT_ONCE") === "1";
  const detailFile = env("ALERT_DETAIL_FILE");
  let details = env("ALERT_DETAIL");
  if (detailFile) {
    try {
      const { readFileSync } = await import("node:fs");
      const fromFile = readFileSync(detailFile, "utf8");
      if (fromFile.trim()) details = fromFile;
    } catch {
      // The file is written by the step that failed; a step that died before
      // writing it still deserves an alert, with whatever the env carried.
    }
  }

  const repo = env("GITHUB_REPOSITORY");
  const server = env("GITHUB_SERVER_URL") || "https://github.com";
  const runId = env("GITHUB_RUN_ID");
  const runUrl =
    repo && runId ? `${server}/${repo}/actions/runs/${runId}` : null;

  if (!repo) {
    process.stderr.write(
      "GITHUB_REPOSITORY is not set, so there is no repository to file the alert in.\n",
    );
    return 1;
  }

  const token = env("GH_TOKEN") || env("GITHUB_TOKEN");
  const webhook = env("ALERT_WEBHOOK_URL");
  let openedWorked = false;
  let webhookWorked = false;
  const problems: string[] = [];

  /* The mention is the whole email path: GitHub mails a mention regardless of
     watch settings, and the owner is the only account that can act on it. */
  let mention = "";
  if (token) {
    const repoInfo = await github(token, "GET", `/repos/${repo}`);
    const owner = (repoInfo.json as { owner?: { login?: unknown } } | null)
      ?.owner?.login;
    if (typeof owner === "string" && owner) mention = `@${owner}`;
  }

  const input: AlertInput = { state, subject, details, runUrl, mention, scope };

  // ── channel 1: the issue ────────────────────────────────────────────────
  if (!token) {
    problems.push("no GH_TOKEN/GITHUB_TOKEN, so no issue could be filed");
  } else {
    try {
      const existing = await findOpenIssue(token, repo, alertTitle(scope));

      if (state === "recovered") {
        if (existing) {
          await github(
            token,
            "POST",
            `/repos/${repo}/issues/${existing.number}/comments`,
            { body: recoveryComment(input) },
          );
          await github(
            token,
            "PATCH",
            `/repos/${repo}/issues/${existing.number}`,
            {
              state: "closed",
            },
          );
          process.stdout.write(`closed #${existing.number}\n`);
        } else {
          process.stdout.write("no open alert to close\n");
        }
        openedWorked = true;
      } else if (repeatIsQuiet(state, once, true)) {
        process.stdout.write(
          `#${existing?.number} already reports this; not repeating it\n`,
        );
        openedWorked = true;
      } else if (existing) {
        const posted = await github(
          token,
          "POST",
          `/repos/${repo}/issues/${existing.number}/comments`,
          { body: issueBody(input) },
        );
        if (posted.status >= 300) {
          problems.push(
            `commenting on #${existing.number} answered ${posted.status}`,
          );
        } else {
          process.stdout.write(`commented on #${existing.number}\n`);
          openedWorked = true;
        }
      } else {
        const created = await github(token, "POST", `/repos/${repo}/issues`, {
          title: alertTitle(scope),
          body: issueBody(input),
        });
        if (created.status >= 300) {
          problems.push(`opening the alert issue answered ${created.status}`);
        } else {
          process.stdout.write(`opened #${created.json?.number}\n`);
          openedWorked = true;
        }
      }
    } catch (error) {
      problems.push(
        `the issue channel failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // ── channel 2: the webhook, when one is configured ──────────────────────
  if (webhook) {
    try {
      const response = await fetch(webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(webhookPayload(input)),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status >= 300) {
        problems.push(`the webhook answered ${response.status}`);
      } else {
        process.stdout.write(`webhook answered ${response.status}\n`);
        webhookWorked = true;
      }
    } catch (error) {
      problems.push(
        `the webhook failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  } else {
    process.stdout.write(
      "ALERT_WEBHOOK_URL is not set; the issue is the only channel this run used.\n",
    );
  }

  for (const problem of problems) process.stderr.write(`${problem}\n`);
  // A recovered run whose issue was already closed has nothing to prove.
  if (state === "recovered") return problems.length === 0 ? 0 : 1;
  return openedWorked || webhookWorked ? 0 : 1;
}

/* Only when run directly: the tests import the builders above, and a main that
   fired on import would file issues during `npm test`. */
const invoked =
  process.argv[1] !== undefined &&
  (await import("node:url")).pathToFileURL(process.argv[1]).href ===
    import.meta.url;
if (invoked) {
  main()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      process.stderr.write(
        `alerting failed: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exit(1);
    });
}
