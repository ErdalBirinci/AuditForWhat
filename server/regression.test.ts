import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { regressionSignals } from "./regression.js";
import type {
  AuditResult,
  Finding,
  FrameworkAssessment,
  Verdict,
} from "./types.js";

/**
 * The fixtures cast partial objects, because AuditResult carries two dozen
 * sections this function never reads. Building full ones would make the
 * test about the fixture rather than about the decision.
 */

function finding(
  id: string,
  verdict: Verdict,
  severity: Finding["severity"],
): Finding {
  return {
    id,
    framework: "gdpr",
    article: "Art. 5",
    title: `Control ${id}`,
    verdict,
    severity,
    confidence: "high",
    evidence: [],
    detail: "",
    remediation: "",
  };
}

function audit(score: number, findings: Finding[]): AuditResult {
  const frameworks = [
    { id: "GDPR", binding: true, findings },
  ] as unknown as FrameworkAssessment[];
  return {
    scorecard: { overall: score },
    frameworks,
  } as unknown as AuditResult;
}

describe("regressionSignals", () => {
  it("stays quiet when the score held and nothing escalated", () => {
    const signals = regressionSignals(
      audit(60, [finding("A", "fail", "high")]),
      audit(62, [finding("A", "fail", "high")]),
    );
    assert.equal(signals.regressed, false);
    assert.equal(signals.escalated, false);
    assert.equal(signals.scoreDrop, -2);
  });

  it("reports a drop of exactly the threshold", () => {
    const signals = regressionSignals(audit(60, []), audit(55, []));
    assert.equal(signals.regressed, true);
    assert.equal(signals.scoreDrop, 5);
  });

  it("stays quiet one point under the threshold", () => {
    const signals = regressionSignals(audit(60, []), audit(56, []));
    assert.equal(signals.regressed, false);
    assert.equal(signals.scoreDrop, 4);
  });

  it("reports a finding that escalated to critical even with a rising score", () => {
    const signals = regressionSignals(
      audit(60, [finding("A", "fail", "high")]),
      audit(70, [finding("A", "fail", "critical")]),
    );
    assert.equal(signals.regressed, false);
    assert.equal(signals.escalated, true);
    assert.equal(signals.newCritical.length, 1);
    assert.equal(signals.newCritical[0]?.id, "A");
  });

  it("does not re-report a finding that was already critical", () => {
    const signals = regressionSignals(
      audit(60, [finding("A", "fail", "critical")]),
      audit(60, [finding("A", "fail", "critical")]),
    );
    assert.equal(signals.escalated, false);
    assert.equal(signals.newCritical.length, 0);
  });

  it("counts each newly critical finding", () => {
    const signals = regressionSignals(
      audit(60, []),
      audit(60, [
        finding("A", "fail", "critical"),
        finding("B", "fail", "critical"),
      ]),
    );
    assert.equal(signals.newCritical.length, 2);
  });
});
