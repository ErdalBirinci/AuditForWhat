import type { AuditSummary } from "./store.js";
import type { Schedule } from "./types.js";

/**
 * The weekly summary, as text.
 *
 * The webhook tells an operator about a regression the moment it happens, which
 * is the right shape for one site. The question after a week is different:
 * across everything being watched, which targets moved, which did not, and is
 * the portfolio better or worse than it was. That answer is a digest, and it is
 * built here as a pure function so the arithmetic — the window, the per-target
 * latest, the change — is testable without a mailbox.
 */
export interface Digest {
  subject: string;
  text: string;
  /** How many audits fell inside the window. */
  audits: number;
  /** How many distinct targets they cover. */
  targets: number;
  average: number;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function buildDigest(
  audits: AuditSummary[],
  schedules: Schedule[],
  now = new Date(),
  windowDays = 7,
): Digest | null {
  const cutoff = now.getTime() - windowDays * 86_400_000;
  const inside = audits
    .filter((audit) => {
      const finished = Date.parse(audit.finishedAt);
      return Number.isFinite(finished) && finished >= cutoff;
    })
    .sort((a, b) => (a.finishedAt < b.finishedAt ? -1 : 1));

  if (inside.length === 0) return null;

  const byTarget = new Map<string, AuditSummary[]>();
  for (const audit of inside) {
    const key = audit.canonicalUrl || audit.target;
    const list = byTarget.get(key);
    if (list) list.push(audit);
    else byTarget.set(key, [audit]);
  }

  const average = Math.round(
    inside.reduce((sum, audit) => sum + audit.score, 0) / inside.length,
  );
  const lines = [
    `AuditForWhat - the last ${windowDays} day(s)`,
    "",
    `${inside.length} audit(s) across ${byTarget.size} target(s). Average score ${average}/100.`,
    `${schedules.length} scheduled target(s) armed.`,
    "",
    "By target, newest record first:",
  ];

  const rows = [...byTarget.entries()]
    .map(([key, list]) => {
      const latest = list[list.length - 1] as AuditSummary;
      const previous =
        list.length > 1 ? (list[list.length - 2] as AuditSummary) : null;
      return {
        host: hostOf(key),
        score: latest.score,
        verdict: latest.verdict,
        delta: previous ? latest.score - previous.score : null,
        runs: list.length,
        finishedAt: latest.finishedAt,
      };
    })
    .sort((a, b) => a.score - b.score);

  for (const row of rows) {
    const delta =
      row.delta === null
        ? "first run in the window"
        : row.delta === 0
          ? "unchanged"
          : row.delta > 0
            ? `+${row.delta}`
            : `${row.delta}`;
    lines.push(
      `- ${row.host}: ${row.score}/100 (${row.verdict}) - ${delta}, ${row.runs} run(s)`,
    );
  }

  lines.push(
    "",
    "A digest is a summary, not a legal opinion. Open the dossier for the evidence behind a score.",
  );

  return {
    subject: `AuditForWhat weekly digest - ${inside.length} audit(s), average ${average}/100`,
    text: lines.join("\n"),
    audits: inside.length,
    targets: byTarget.size,
    average,
  };
}
