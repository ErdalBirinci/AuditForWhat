import assert from "node:assert/strict";
import { test } from "node:test";
import { compareAudits } from "./compare.js";
import type { AuditResult, Finding, FrameworkAssessment, Verdict } from "../types.js";

/**
 * The fixtures cast partial objects, because AuditResult carries two dozen
 * sections that this function never reads. Building full ones would make the
 * test about the fixture rather than about the classification.
 */

function finding(
  id: string,
  verdict: Verdict,
  severity: Finding["severity"] = "high",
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

function audit(score: number, findings: Finding[], binding = true): AuditResult {
  const frameworks = [{ id: "GDPR", binding, findings }] as unknown as FrameworkAssessment[];
  return { scorecard: { overall: score }, frameworks } as unknown as AuditResult;
}

test("a control going from fail to pass is resolved, not silently dropped", () => {
  const result = compareAudits(audit(40, [finding("A", "fail")]), audit(70, [finding("A", "pass")]));
  assert.equal(result.resolved.length, 1);
  assert.equal(result.resolved[0]?.id, "A");
  assert.equal(result.resolved[0]?.before, "fail");
  assert.equal(result.resolved[0]?.after, "pass");
  assert.equal(result.persisting.length, 0);
  assert.equal(result.introduced.length, 0);
});

test("a control going from pass to fail is introduced, and counts against the run", () => {
  const result = compareAudits(audit(80, [finding("A", "pass")]), audit(55, [finding("A", "fail")]));
  assert.equal(result.introduced.length, 1);
  assert.equal(result.resolved.length, 0);
  assert.equal(result.scoreDelta, -25);
});

test("a control that fails identically in both audits persists", () => {
  const result = compareAudits(
    audit(30, [finding("A", "fail", "critical")]),
    audit(31, [finding("A", "fail", "critical")]),
  );
  assert.equal(result.persisting.length, 1);
  assert.equal(result.resolved.length, 0);
  assert.equal(result.changed.length, 0);
});

test("the same verdict at a different severity is a change, not a stale row", () => {
  const result = compareAudits(
    audit(30, [finding("A", "fail", "critical")]),
    audit(45, [finding("A", "fail", "low")]),
  );
  assert.equal(result.changed.length, 1);
  assert.equal(result.persisting.length, 0);
  assert.equal(result.changed[0]?.severity, "low");
});

test("warn to fail is a change; warn to na is resolved", () => {
  const result = compareAudits(
    audit(50, [finding("A", "warn"), finding("B", "warn")]),
    audit(60, [finding("A", "fail"), finding("B", "na")]),
  );
  assert.deepEqual(result.changed.map((c) => c.id), ["A"]);
  assert.deepEqual(result.resolved.map((c) => c.id), ["B"]);
});

test("controls present on only one side are reported apart from regressions", () => {
  const result = compareAudits(
    audit(60, [finding("OLD", "fail")]),
    audit(60, [finding("NEW", "fail")]),
  );
  assert.deepEqual(result.removed.map((c) => c.id), ["OLD"]);
  assert.deepEqual(result.added.map((c) => c.id), ["NEW"]);
  // A control the baseline never had is not a regression this audit caused.
  assert.equal(result.introduced.length, 0);
});

test("controls that pass on both sides are left out entirely", () => {
  const result = compareAudits(
    audit(90, [finding("A", "pass"), finding("B", "pass"), finding("C", "pass")]),
    audit(90, [finding("A", "pass"), finding("B", "pass"), finding("C", "pass")]),
  );
  const total =
    result.resolved.length +
    result.introduced.length +
    result.changed.length +
    result.persisting.length +
    result.removed.length +
    result.added.length;
  assert.equal(total, 0);
});

test("a change under a non-binding framework is not reported as progress", () => {
  const result = compareAudits(
    audit(40, [finding("X", "fail")], false),
    audit(40, [finding("X", "pass")], false),
  );
  assert.equal(result.resolved.length, 0);
});
