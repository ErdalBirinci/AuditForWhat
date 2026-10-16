import type { AuditResult, Finding } from "./types.js";

/**
 * Whether a scheduled re-audit moved backwards enough to mail about.
 *
 * A schedule exists so the operator does not have to ask "did it get better";
 * the regression mail is that same promise kept when they are not looking.
 * Two signals, both measured against the immediately previous audit of the
 * same target: the overall score fell by at least the threshold, or a
 * finding that was not critical then is critical now.
 *
 * The threshold is deliberate. A score moves for reasons that are not a
 * regression — a new tracker on a page, a changed header — and a
 * notification that fires on noise is one that gets muted. Five points is
 * the smallest move a reader would call a trend rather than a wobble.
 */
export const REGRESSION_DROP_POINTS = 5;

export interface RegressionSignals {
  /** How many points the score fell. Negative means it rose. */
  scoreDrop: number;
  /** Findings that are critical now and were not critical then. */
  newCritical: Finding[];
  /** The score fell by at least the threshold. */
  regressed: boolean;
  /** At least one finding escalated to critical. */
  escalated: boolean;
}

/** Only binding frameworks, matching what the comparison shows: a control
 *  under an excluded instrument was never outstanding work, so its escalation
 *  is not a regression the operator needs to be woken for. */
const bindingFindings = (result: AuditResult): Finding[] =>
  result.frameworks.filter((f) => f.binding).flatMap((f) => f.findings);

export function regressionSignals(
  before: AuditResult,
  current: AuditResult,
): RegressionSignals {
  const scoreDrop = before.scorecard.overall - current.scorecard.overall;
  const criticalBefore = new Set(
    bindingFindings(before)
      .filter((f) => f.severity === "critical")
      .map((f) => f.id),
  );
  const newCritical = bindingFindings(current).filter(
    (f) => f.severity === "critical" && !criticalBefore.has(f.id),
  );
  return {
    scoreDrop,
    newCritical,
    regressed: scoreDrop >= REGRESSION_DROP_POINTS,
    escalated: newCritical.length > 0,
  };
}
