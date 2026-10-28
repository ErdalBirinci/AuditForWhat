import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  AuditResult,
  Finding,
  Severity,
  Verdict,
} from "../server/types.js";
import type { DriftEntry } from "../src/shared/drift.js";
import { decide } from "./audit-gate.js";

/**
 * The gate's rules, asserted rather than crawled.
 *
 * Every branch here is a judgement somebody will want to change — is a medium
 * finding blocking, does a low score alone fail the build — and a rule that can
 * only be exercised by running a real audit against a real site is a rule that
 * ships untested. So the decision is a pure function and this is its table.
 */

function finding(
  id: string,
  severity: Severity,
  verdict: Verdict = "fail",
): Finding {
  return {
    id,
    framework: "gdpr",
    article: "Art. 32",
    title: `${id} title`,
    verdict,
    severity,
    confidence: "high",
    evidence: [],
    detail: "",
    remediation: "",
  };
}

function audit(
  score: number,
  findings: Finding[],
  binding = true,
): AuditResult {
  return {
    scorecard: { overall: score, verdict: score >= 70 ? "pass" : "fail" },
    frameworks: [{ id: "gdpr", binding, findings }],
  } as unknown as AuditResult;
}

describe("audit gate", () => {
  it("passes a clean site above the floor", () => {
    const decision = decide(audit(88, [finding("A", "critical", "pass")]), {
      minScore: 60,
      failOn: "critical",
    });
    assert.equal(decision.passed, true);
    assert.deepEqual(decision.reasons, []);
  });

  it("fails a site under the floor even with nothing outstanding", () => {
    const decision = decide(audit(41, []), {
      minScore: 60,
      failOn: "critical",
    });
    assert.equal(decision.passed, false);
    assert.match(decision.reasons[0] ?? "", /below the floor of 60/);
  });

  it("fails on an outstanding critical control", () => {
    const decision = decide(audit(90, [finding("DDG-5", "critical")]), {
      minScore: 60,
      failOn: "critical",
    });
    assert.equal(decision.passed, false);
    assert.match(decision.reasons.join(" "), /DDG-5 \(critical\)/);
  });

  it("does not fail on a control that is not binding for the target", () => {
    const decision = decide(
      audit(90, [finding("GDPR-32", "critical")], false),
      { minScore: 60, failOn: "critical" },
    );
    assert.equal(decision.passed, true);
  });

  it("respects the threshold: high does not fail on a medium", () => {
    const medium = [finding("M-1", "medium")];
    assert.equal(
      decide(audit(90, medium), { minScore: 60, failOn: "high" }).passed,
      true,
    );
    assert.equal(
      decide(audit(90, medium), { minScore: 60, failOn: "medium" }).passed,
      false,
    );
  });

  it("ignores severity entirely when told to, but still applies the floor", () => {
    assert.equal(
      decide(audit(90, [finding("C-1", "critical")]), {
        minScore: 60,
        failOn: "none",
      }).passed,
      true,
    );
    assert.equal(
      decide(audit(10, []), { minScore: 60, failOn: "none" }).passed,
      false,
    );
  });

  it("does not count a control that passed or was out of scope", () => {
    const decision = decide(
      audit(90, [finding("A", "critical", "pass"), finding("B", "high", "na")]),
      { minScore: 60, failOn: "low" },
    );
    assert.equal(decision.passed, true);
  });

  it("fails a passing score when the site regressed against the baseline", () => {
    const regression: DriftEntry = {
      area: "tracker",
      kind: "added",
      subject: "Meta Pixel",
      before: null,
      after: "marketing",
    };
    const decision = decide(audit(95, []), {
      minScore: 60,
      failOn: "none",
      regressions: [regression],
    });
    assert.equal(decision.passed, false);
    assert.match(decision.reasons[0] ?? "", /Meta Pixel/);
  });

  it("names every reason it failed for, not just the first", () => {
    const decision = decide(audit(20, [finding("X", "critical")]), {
      minScore: 60,
      failOn: "critical",
      regressions: [
        {
          area: "header",
          kind: "removed",
          subject: "Strict-Transport-Security",
          before: "present",
          after: "absent",
        },
      ],
    });
    assert.equal(decision.reasons.length, 3);
  });

  it("reports the score it measured, so the summary cannot disagree with it", () => {
    const decision = decide(audit(73, []), { minScore: 60, failOn: "high" });
    assert.equal(decision.score, 73);
    assert.equal(decision.verdict, "pass");
  });
});
