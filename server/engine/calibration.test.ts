import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calibrate,
  formatDisagreement,
  type TruthCase,
} from "./calibration.js";
import {
  evalSecurity,
  evalConsent,
  evalTransparency,
  evalA11y,
  evalTrackers,
  evalImpressum,
  evalAiAct,
  evalDarkPatterns,
  evalInternational,
} from "./evaluators.js";
import {
  SECURITY_CASES,
  CONSENT_CASES,
  TRANSPARENCY_CASES,
  A11Y_CASES,
  TRACKER_CASES,
  IMPRESSUM_CASES,
  AIACT_CASES,
  DARKPATTERN_CASES,
  INTERNATIONAL_CASES,
} from "./calibration-corpus.js";

/**
 * The engine's judgement, checked against the rule.
 *
 * Every other test here asks whether the engine runs. These ask whether it is
 * right, which is the only question a reader of the dossier depends on and the
 * only one nothing else in the suite covers.
 *
 * A failure is either a real false assurance — a control passing a site it
 * should have caught — or a real false positive. Both are reported as such,
 * with the case's reasoning attached, so the fix can be made in the open.
 */

const SUITES: {
  name: string;
  run: (...args: never[]) => unknown;
  cases: TruthCase[];
}[] = [
  { name: "evalSecurity", run: evalSecurity, cases: SECURITY_CASES },
  { name: "evalConsent", run: evalConsent as never, cases: CONSENT_CASES },
  {
    name: "evalTransparency",
    run: evalTransparency as never,
    cases: TRANSPARENCY_CASES,
  },
  { name: "evalA11y", run: evalA11y as never, cases: A11Y_CASES },
  {
    name: "evalImpressum",
    run: evalImpressum as never,
    cases: IMPRESSUM_CASES,
  },
  { name: "evalAiAct", run: evalAiAct as never, cases: AIACT_CASES },
  {
    name: "evalDarkPatterns",
    run: evalDarkPatterns as never,
    cases: DARKPATTERN_CASES,
  },
  {
    name: "evalInternational",
    run: evalInternational as never,
    cases: INTERNATIONAL_CASES,
  },
];

describe("engine calibration", () => {
  for (const suite of SUITES) {
    describe(suite.name, () => {
      it(`reaches the verdict the rule demands on all ${suite.cases.length} cases`, () => {
        const report = calibrate(suite.run as never, suite.cases);
        assert.deepEqual(
          report.disagree.map(formatDisagreement),
          [],
          `${suite.name} disagreed with the rule:\n  ${report.disagree.map(formatDisagreement).join("\n  ")}`,
        );
      });

      it("produces a verdict for every control the corpus rules on", () => {
        const report = calibrate(suite.run as never, suite.cases);
        // A control that stops running becomes `unknown`, and `assessFramework`
        // then excludes it from the denominator — a silent disappearance that
        // no other test would notice, because the score still computes.
        assert.deepEqual(
          report.missing.map(formatDisagreement),
          [],
          `${suite.name} returned no verdict for:\n  ${report.missing.map(formatDisagreement).join("\n  ")}`,
        );
      });
    });
  }

  describe("evalTrackers", () => {
    it("reads the transfer risk of a third-party vendor the way the corpus states it", () => {
      for (const truth of TRACKER_CASES) {
        const report = calibrate(evalTrackers as never, [truth]);
        assert.deepEqual(
          report.disagree.map(formatDisagreement),
          [],
          `evalTrackers disagreed with the rule:\n  ${report.disagree.map(formatDisagreement).join("\n  ")}`,
        );
      }
    });
  });
});
