import type { Finding } from "../types";

export type EffortBand = "review" | "days" | "hours" | "quick";

/**
 * A rough effort band for a finding.
 *
 * Deliberately a band, not an hour count: the engine knows the control and its
 * severity, not the client's stack. A critical or high failing control is
 * usually a change of days, a medium one of hours, and a low or informational
 * one is a quick edit. A control that needs a person is marked as a review
 * rather than given a number nobody can defend.
 */
export function effortBand(finding: Finding): EffortBand {
  if (finding.manualOnly || finding.verdict === "unknown") return "review";
  if (finding.severity === "critical" || finding.severity === "high") {
    return "days";
  }
  if (finding.severity === "medium") return "hours";
  return "quick";
}
