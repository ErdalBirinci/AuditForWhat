import { config } from "./config.js";
import {
  diffObservations,
  regressions,
  type DriftEntry,
} from "../src/shared/drift.js";
import type { AuditResult } from "./types.js";
import { getAudit, listAudits } from "./store.js";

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

  const endpoint = config.alerts.webhook;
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
      console.error(`[alerts] ${response.status} from the webhook`);
      return { sent: false, reason: `webhook answered ${response.status}` };
    }
    return { sent: true, reason: null };
  } catch (error) {
    // A webhook that times out is a fact about the webhook. The audit is
    // finished and saved either way, so this must not propagate.
    console.error(
      "[alerts] webhook failed",
      error instanceof Error ? error.message : String(error),
    );
    return { sent: false, reason: "webhook unreachable" };
  } finally {
    clearTimeout(timer);
  }
}
