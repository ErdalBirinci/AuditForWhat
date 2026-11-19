import type { Finding, Verdict } from "../types.js";

/**
 * What a re-check moved, control by control.
 *
 * The `/changes` endpoint diffs two audits at the observation level, which is
 * the right answer when the question is "what did the site start doing". This
 * is the narrower question a client asks after a fix: "did this control move,
 * and did anything else break while it did". It compares the same control id in
 * the two records and puts each one in exactly one lane, so a resolved finding
 * cannot also be counted as persisting.
 */
export interface ControlMove {
  id: string;
  framework: string;
  title: string;
  severity: string;
  before: Verdict;
  after: Verdict;
}

export interface RecheckComparison {
  /** Open before, conforming now. */
  resolved: ControlMove[];
  /** Defective before and after; `before`/`after` say whether it improved. */
  persisting: ControlMove[];
  /** Conforming before, not conforming now — the cost of the fix. */
  introduced: ControlMove[];
  /** Not measured before or after; neither a pass nor a failure. */
  unmeasured: number;
  /** Controls present in both records. */
  compared: number;
}

const DEFECT = new Set<Verdict>(["fail", "warn"]);

function move(finding: Finding): ControlMove {
  return {
    id: finding.id,
    framework: finding.framework,
    title: finding.title,
    severity: finding.severity,
    before: finding.verdict,
    after: finding.verdict,
  };
}

export function compareFindings(
  before: Finding[],
  after: Finding[],
): RecheckComparison {
  const next = new Map(after.map((finding) => [finding.id, finding]));
  const resolved: ControlMove[] = [];
  const persisting: ControlMove[] = [];
  const introduced: ControlMove[] = [];
  let unmeasured = 0;
  let compared = 0;

  for (const old of before) {
    const now = next.get(old.id);
    if (!now) continue;
    compared += 1;
    if (old.verdict === "unknown" || now.verdict === "unknown") {
      unmeasured += 1;
      continue;
    }
    if (DEFECT.has(old.verdict) && now.verdict === "pass") {
      resolved.push({ ...move(now), before: old.verdict });
      continue;
    }
    if (old.verdict === "pass" && DEFECT.has(now.verdict)) {
      introduced.push({ ...move(now), before: old.verdict });
      continue;
    }
    if (DEFECT.has(old.verdict) && DEFECT.has(now.verdict)) {
      persisting.push({ ...move(now), before: old.verdict });
    }
  }

  // A gauge, so the caller can order lanes by exposure without re-deriving it.
  const order: Record<string, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  const bySeverity = (a: ControlMove, b: ControlMove): number =>
    (order[a.severity] ?? 9) - (order[b.severity] ?? 9);
  resolved.sort(bySeverity);
  persisting.sort(bySeverity);
  introduced.sort(bySeverity);

  return { resolved, persisting, introduced, unmeasured, compared };
}
