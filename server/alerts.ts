import { config } from "./config.js";
import {
  alertAllowed,
  effectiveWebhook,
  normalizeWebhookUrl,
} from "./alertSettings.js";
import {
  diffObservations,
  regressions,
  type DriftEntry,
} from "../src/shared/drift.js";
import type { AuditResult } from "./types.js";
import { getAudit, listAudits } from "./store.js";
import { readTriage } from "./triage.js";

/**
 * Tell the operator's own endpoint that a re-run found something.
 *
 * The message is deliberately small and boring: what changed, on which target,
 * and the two record ids a reader can open. It carries no evidence, no captures
 * and no customer data beyond the URL the audit was asked for, because the
 * destination is a chat channel or a ticket queue — a place with a different
 * audience from the dossier.
 *
 * Two rules keep this from becoming noise:
 *   - only regressions are announced. A site that fixed a header is visible in
 *     the report; a site that dropped one is the reason this exists.
 *   - nothing is sent when the endpoint is unset, and a failure to send is
 *     logged and swallowed. A notification is not part of the audit: an audit
 *     that succeeded must not be reported as failed because a webhook was down.
 */

/** The audit before this one for the same canonical target, if there is one. */
export function previousAudit(audit: AuditResult): AuditResult | null {
  const finishedAt = Date.parse(audit.finishedAt);
  if (!Number.isFinite(finishedAt)) return null;

  const earlier = listAudits()
    .filter((candidate) => candidate.id !== audit.id)
    .filter((candidate) => candidate.canonicalUrl === audit.canonicalUrl)
    .filter((candidate) => {
      const at = Date.parse(candidate.finishedAt);
      return Number.isFinite(at) && at < finishedAt;
    })
    .sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt));

  const newest = earlier[0];
  return newest ? (getAudit(newest.id) ?? null) : null;
}

/** What changed between the two records, as the report and the webhook both read it. */
export function driftBetween(
  previous: AuditResult | null,
  audit: AuditResult,
): { changes: DriftEntry[]; regressions: DriftEntry[] } {
  if (!previous) return { changes: [], regressions: [] };
  const changes = diffObservations(previous, audit);
  return { changes, regressions: regressions(changes) };
}

/** A one-line summary, for a chat channel where the first line is all that is read. */
function headline(audit: AuditResult, worse: DriftEntry[]): string {
  const score = audit.scorecard.overall;
  if (worse.length === 0) {
    return `${audit.canonicalUrl}: nothing got worse since the last audit (score ${score})`;
  }
  const named = worse
    .slice(0, 4)
    .map((entry) => `${entry.area} ${entry.subject}`)
    .join(", ");
  return `${audit.canonicalUrl}: ${worse.length} regression(s) since the last audit (score ${score}) — ${named}`;
}

/**
 * Post the change set, if there is anywhere to post it and anything to say.
 *
 * Returns what it did so a caller (and a test) can assert the decision without
 * reading a log line.
 */
export async function notifyDrift(
  audit: AuditResult,
  previous: AuditResult | null,
): Promise<{ sent: boolean; reason: string | null }> {
  if (!previous)
    return { sent: false, reason: "no previous audit of this target" };

  const { regressions: worse } = driftBetween(previous, audit);
  if (worse.length === 0) return { sent: false, reason: "nothing got worse" };

  const allowed = alertAllowed("regressions");
  if (!allowed.allowed) return { sent: false, reason: allowed.reason };

  const endpoint = effectiveWebhook();
  if (!endpoint) return { sent: false, reason: "ALERT_WEBHOOK_URL is empty" };

  const payload = {
    // `text` is what a Slack incoming webhook renders; the structured fields
    // beside it are what any other receiver reads. One body, two audiences.
    text: headline(audit, worse),
    target: audit.canonicalUrl,
    auditId: audit.id,
    previousId: previous.id,
    score: audit.scorecard.overall,
    previousScore: previous.scorecard.overall,
    regressions: worse,
  };

  const outcome = await postWebhook(endpoint, payload);
  if (!outcome.sent) {
    console.error(`[alerts] ${outcome.reason ?? "webhook failed"}`);
  }
  return outcome;
}

/**
 * One JSON POST to the configured webhook.
 *
 * Shared by the drift alert, the Slack summary, the test button and the due
 * soon notice, so every one of them respects the same timeout and reports the
 * same two failure modes.
 */
export async function postWebhook(
  endpoint: string,
  payload: Record<string, unknown>,
): Promise<{ sent: boolean; reason: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.alerts.timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { sent: false, reason: `webhook answered ${response.status}` };
    }
    return { sent: true, reason: null };
  } catch {
    return { sent: false, reason: "webhook unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

/** The test button: send a small payload to the saved webhook or a new URL. */
export async function testAlertWebhook(override?: unknown): Promise<{
  sent: boolean;
  reason: string | null;
}> {
  let endpoint = effectiveWebhook();
  if (override !== undefined) {
    try {
      endpoint = normalizeWebhookUrl(override);
    } catch (error) {
      return {
        sent: false,
        reason: error instanceof Error ? error.message : "Invalid webhook URL.",
      };
    }
  }
  if (!endpoint) {
    return { sent: false, reason: "No webhook is configured." };
  }
  return postWebhook(endpoint, {
    text: "AuditForWhat alert test — the webhook is configured correctly.",
    test: true,
    at: new Date().toISOString(),
  });
}

/**
 * Tell the operator that accepted findings are due soon.
 *
 * Checked when a scheduled audit finishes, because that is the moment the
 * engine already has a fresh record and an operator is expecting a message.
 * Overdue entries are included with the next seven days so a missed deadline
 * is not hidden by the window.
 */
export async function notifyDueSoon(
  audit: AuditResult,
  now = new Date(),
): Promise<{ sent: boolean; reason: string | null }> {
  const allowed = alertAllowed("dueSoon", now);
  if (!allowed.allowed) return { sent: false, reason: allowed.reason };
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const due = readTriage(audit.id).filter(
    (entry) =>
      entry.state === "accepted" &&
      entry.dueDate !== null &&
      entry.dueDate <= soon,
  );
  if (due.length === 0) return { sent: false, reason: "nothing is due soon" };
  const endpoint = effectiveWebhook();
  if (!endpoint) {
    return { sent: false, reason: "ALERT_WEBHOOK_URL is not configured." };
  }
  const lines = due
    .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))
    .slice(0, 10)
    .map((entry) => {
      const late = entry.dueDate !== null && entry.dueDate < today;
      return `- ${entry.findingId}${entry.owner ? ` (${entry.owner})` : ""} — due ${entry.dueDate}${late ? " · overdue" : ""}`;
    });
  return postWebhook(endpoint, {
    text: `AuditForWhat due soon — ${audit.canonicalUrl}: ${due.length} accepted finding(s) due.\n${lines.join("\n")}`,
    target: audit.canonicalUrl,
    auditId: audit.id,
    score: audit.scorecard.overall,
    dueSoon: due.map((entry) => ({
      findingId: entry.findingId,
      owner: entry.owner,
      dueDate: entry.dueDate,
    })),
  });
}
