import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compareFindings } from "./recheck.js";
import type { Finding } from "../types.js";

function finding(
  id: string,
  verdict: Finding["verdict"],
  severity: Finding["severity"] = "high",
): Finding {
  return {
    id,
    framework: "gdpr",
    article: "Art. 13",
    title: `Control ${id}`,
    verdict,
    severity,
    confidence: "high",
    rationale: "",
    evidence: [],
    remediation: "",
  } as unknown as Finding;
}

describe("compareFindings", () => {
  it("puts a fixed control in resolved and nothing else", () => {
    const result = compareFindings(
      [finding("A", "fail"), finding("B", "pass")],
      [finding("A", "pass"), finding("B", "pass")],
    );
    assert.deepEqual(
      result.resolved.map((row) => row.id),
      ["A"],
    );
    assert.deepEqual(result.persisting, []);
    assert.deepEqual(result.introduced, []);
    assert.equal(result.compared, 2);
  });

  it("calls a new defect introduced rather than persisting", () => {
    const result = compareFindings(
      [finding("A", "pass")],
      [finding("A", "fail")],
    );
    assert.deepEqual(
      result.introduced.map((row) => row.id),
      ["A"],
    );
    assert.deepEqual(result.persisting, []);
    assert.equal(result.resolved.length, 0);
  });

  it("keeps a still-open control in persisting, with both verdicts", () => {
    const result = compareFindings(
      [finding("A", "fail")],
      [finding("A", "warn")],
    );
    assert.equal(result.persisting.length, 1);
    assert.equal(result.persisting[0]?.before, "fail");
    assert.equal(result.persisting[0]?.after, "warn");
    assert.equal(result.resolved.length, 0);
  });

  it("does not turn an unmeasured control into a pass or a regression", () => {
    const result = compareFindings(
      [finding("A", "unknown")],
      [finding("A", "fail")],
    );
    assert.equal(result.unmeasured, 1);
    assert.equal(result.introduced.length, 0);
    assert.equal(result.resolved.length, 0);
  });

  it("orders each lane by severity", () => {
    const result = compareFindings(
      [finding("low", "fail", "low"), finding("crit", "fail", "critical")],
      [finding("low", "warn", "low"), finding("crit", "warn", "critical")],
    );
    assert.deepEqual(
      result.persisting.map((row) => row.id),
      ["crit", "low"],
    );
  });

  it("ignores a control that only one record assessed", () => {
    const result = compareFindings(
      [finding("A", "fail")],
      [finding("B", "pass")],
    );
    assert.equal(result.compared, 0);
    assert.equal(result.resolved.length, 0);
  });
});
