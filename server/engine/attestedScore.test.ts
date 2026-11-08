import { test } from "node:test";
import assert from "node:assert/strict";
import { attestedScore } from "./scoring.js";

type Assessments = Parameters<typeof attestedScore>[0];

/** One binding framework: a manual control and an automatic one. */
function assessments(): Assessments {
  return [
    {
      id: "vppa",
      binding: true,
      score: 100,
      findings: [
        {
          id: "US-VPPA-CONSENT",
          framework: "vppa",
          article: "18 U.S.C. § 2710(b)(2)(B)",
          title: "Informed written consent for each disclosure",
          severity: "high",
          verdict: "unknown",
          manualOnly: true,
        },
        {
          id: "VPPA-NOTICE",
          framework: "vppa",
          article: "18 U.S.C. § 2710(b)",
          title: "Notice of the disclosure",
          severity: "medium",
          verdict: "pass",
        },
      ],
    },
  ] as unknown as Assessments;
}

test("an undecided manual control keeps the attested verdict short of pass", () => {
  const score = attestedScore(assessments(), new Map());
  assert.equal(score.manualReview, 1);
  assert.equal(score.verdict, "warn");
});

test("na closes the control without claiming it was tested", () => {
  const score = attestedScore(
    assessments(),
    new Map([["US-VPPA-CONSENT", "na" as const]]),
  );
  assert.equal(score.manualReview, 0);
  assert.equal(score.attested, 1);
  assert.equal(score.verdict, "pass");
  assert.equal(score.overall, 100);
});

test("a warned control still counts, and its weight is what lowers the score", () => {
  const score = attestedScore(
    assessments(),
    new Map([["US-VPPA-CONSENT", "warn" as const]]),
  );
  /* The control is closed — a person looked — so nothing is left undecided.
     What a warn does is lower the number, and on a high-severity control that
     is enough to keep the attested verdict out of "pass": the engine does not
     launder a partial result into a clean one. */
  assert.equal(score.manualReview, 0);
  assert.equal(score.verdict, "warn");
  assert.ok(score.overall < 100, "a warn is not a pass inside the number");
});

test("an attested fail on a high-severity control blocks the verdict", () => {
  const score = attestedScore(
    assessments(),
    new Map([["US-VPPA-CONSENT", "fail" as const]]),
  );
  assert.equal(score.manualReview, 0);
  assert.equal(score.verdict, "fail");
});
