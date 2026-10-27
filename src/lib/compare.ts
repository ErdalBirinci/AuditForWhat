import type { AuditResult, Finding, FrameworkAssessment, FrameworkId, Verdict } from "../types";

/**
 * What changed between two audits of the same target.
 *
 * This is the question an auditor actually asks after fixing something, and
 * it is the one an audit tool that only ever produces snapshots cannot answer.
 * The diff is pure so it can be tested without a server or a browser: the
 * classification below is easy to get subtly wrong, and getting it wrong
 * silently misreports a client's progress.
 */

/** A verdict that needs nothing done to it. `na` counts as passing: a control
 *  that does not bind this target is not outstanding work. */
function isPassing(verdict: Verdict): boolean {
  return verdict === "pass" || verdict === "na";
}

export type ChangeKind =
  | "resolved"
  | "introduced"
  | "changed"
  | "persisting"
  | "removed"
  | "added";

export interface FindingChange {
  id: string;
  title: string;
  framework: FrameworkId;
  severity: Finding["severity"];
  before: Verdict | null;
  after: Verdict | null;
  kind: ChangeKind;
}

/**
 * Whether the two audits were decided by the same rule table.
 *
 * `changed` is only ever true when both sides state a version. An audit filed
 * before the stamp existed, or one produced by a different deployment, is
 * unknown rather than different, and reporting unknown as drift would put an
 * "the engine changed" banner on comparisons that are entirely comparable.
 */
export interface RuleDrift {
  before: string | null;
  after: string | null;
  changed: boolean;
}

export interface Comparison {
  scoreBefore: number;
  scoreAfter: number;
  scoreDelta: number;
  ruleDrift: RuleDrift;
  resolved: FindingChange[];
  introduced: FindingChange[];
  changed: FindingChange[];
  persisting: FindingChange[];
  removed: FindingChange[];
  added: FindingChange[];
}

/** Only binding frameworks, matching what the findings list shows. A control
 *  under an excluded instrument was never outstanding, so a change in it is
 *  not progress. */
const bindingFindings = (frameworks: FrameworkAssessment[]): Finding[] =>
  frameworks.filter((f) => f.binding).flatMap((f) => f.findings);

export function compareAudits(baseline: AuditResult, current: AuditResult): Comparison {
  const before = new Map(bindingFindings(baseline.frameworks).map((f) => [f.id, f]));
  const after = new Map(bindingFindings(current.frameworks).map((f) => [f.id, f]));

  const changes: FindingChange[] = [];
  const seen = new Set<string>();

  for (const [id, old] of before) {
    seen.add(id);
    const now = after.get(id);
    if (!now) {
      changes.push({
        id,
        title: old.title,
        framework: old.framework,
        severity: old.severity,
        before: old.verdict,
        after: null,
        kind: "removed",
      });
      continue;
    }

    const wasPassing = isPassing(old.verdict);
    const isNowPassing = isPassing(now.verdict);

    // A control that passed in both audits is not a change, so it is left out
    // entirely rather than filling the report with noise.
    if (wasPassing && isNowPassing) continue;

    let kind: ChangeKind;
    if (wasPassing) kind = "introduced";
    else if (isNowPassing) kind = "resolved";
    else if (old.verdict === now.verdict && old.severity === now.severity) kind = "persisting";
    else kind = "changed";

    changes.push({
      id,
      title: now.title,
      framework: now.framework,
      severity: now.severity,
      before: old.verdict,
      after: now.verdict,
      kind,
    });
  }

  for (const [id, now] of after) {
    if (seen.has(id)) continue;
    // A control the current audit knows about and the baseline did not. Most
    // often a framework revision, not a newly discovered problem, so it is
    // reported apart from `introduced`.
    changes.push({
      id,
      title: now.title,
      framework: now.framework,
      severity: now.severity,
      before: null,
      after: now.verdict,
      kind: "added",
    });
  }

  const pick = (kind: ChangeKind) => changes.filter((c) => c.kind === kind);
  const scoreAfter = current.scorecard.overall;
  const scoreBefore = baseline.scorecard.overall;
  const ruleBefore = baseline.engine?.rules?.version ?? null;
  const ruleAfter = current.engine?.rules?.version ?? null;

  return {
    scoreBefore,
    scoreAfter,
    scoreDelta: scoreAfter - scoreBefore,
    ruleDrift: {
      before: ruleBefore,
      after: ruleAfter,
      changed:
        ruleBefore !== null && ruleAfter !== null && ruleBefore !== ruleAfter,
    },
    resolved: pick("resolved"),
    introduced: pick("introduced"),
    changed: pick("changed"),
    persisting: pick("persisting"),
    removed: pick("removed"),
    added: pick("added"),
  };
}
