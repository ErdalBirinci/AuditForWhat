import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CHANGE_LINES,
  changeBullets,
  changeRows,
  compareAudits,
} from "./compare.js";
import { DRIFT_LISTED } from "../shared/drift.js";
import { translate } from "../i18n.js";
import type {
  AuditResult,
  Finding,
  FrameworkAssessment,
  Verdict,
} from "../types.js";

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

function audit(
  score: number,
  findings: Finding[],
  binding = true,
): AuditResult {
  const frameworks = [
    { id: "GDPR", binding, findings },
  ] as unknown as FrameworkAssessment[];
  return {
    scorecard: { overall: score },
    frameworks,
  } as unknown as AuditResult;
}

/** An audit as the engine now files it, with the rule table it was decided by
 *  recorded on it. A version of `null` is the shape every earlier audit has:
 *  no `engine.rules` at all. */
function stamped(result: AuditResult, version: string | null): AuditResult {
  if (version === null) return result;
  return {
    ...result,
    engine: { rules: { version, controls: 400 } },
  } as unknown as AuditResult;
}

test("two audits decided by different rule tables say so", () => {
  const drift = compareAudits(
    stamped(audit(40, [finding("A", "fail")]), "aaaaaaaaaaaa"),
    stamped(audit(60, [finding("A", "pass")]), "bbbbbbbbbbbb"),
  );
  assert.equal(drift.ruleDrift.changed, true);
  assert.equal(drift.ruleDrift.before, "aaaaaaaaaaaa");
  assert.equal(drift.ruleDrift.after, "bbbbbbbbbbbb");
});

test("the same rule table is not reported as drift", () => {
  const same = compareAudits(
    stamped(audit(40, [finding("A", "fail")]), "cccccccccccc"),
    stamped(audit(60, [finding("A", "pass")]), "cccccccccccc"),
  );
  assert.equal(same.ruleDrift.changed, false);
});

/** The banner claims the engine moved. Saying that about a report whose rule
 *  set is simply not recorded would be an invention, and on a dossier from
 *  before the stamp existed it would be the common case. */
test("an unrecorded rule set is unknown, not different", () => {
  const unrecorded = compareAudits(
    audit(40, [finding("A", "fail")]),
    stamped(audit(60, [finding("A", "pass")]), "dddddddddddd"),
  );
  assert.equal(unrecorded.ruleDrift.changed, false);
  assert.equal(unrecorded.ruleDrift.before, null);
  assert.equal(unrecorded.ruleDrift.after, "dddddddddddd");
});

test("a control going from fail to pass is resolved, not silently dropped", () => {
  const result = compareAudits(
    audit(40, [finding("A", "fail")]),
    audit(70, [finding("A", "pass")]),
  );
  assert.equal(result.resolved.length, 1);
  assert.equal(result.resolved[0]?.id, "A");
  assert.equal(result.resolved[0]?.before, "fail");
  assert.equal(result.resolved[0]?.after, "pass");
  assert.equal(result.persisting.length, 0);
  assert.equal(result.introduced.length, 0);
});

test("a control going from pass to fail is introduced, and counts against the run", () => {
  const result = compareAudits(
    audit(80, [finding("A", "pass")]),
    audit(55, [finding("A", "fail")]),
  );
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
  assert.deepEqual(
    result.changed.map((c) => c.id),
    ["A"],
  );
  assert.deepEqual(
    result.resolved.map((c) => c.id),
    ["B"],
  );
});

test("controls present on only one side are reported apart from regressions", () => {
  const result = compareAudits(
    audit(60, [finding("OLD", "fail")]),
    audit(60, [finding("NEW", "fail")]),
  );
  assert.deepEqual(
    result.removed.map((c) => c.id),
    ["OLD"],
  );
  assert.deepEqual(
    result.added.map((c) => c.id),
    ["NEW"],
  );
  // A control the baseline never had is not a regression this audit caused.
  assert.equal(result.introduced.length, 0);
});

test("controls that pass on both sides are left out entirely", () => {
  const result = compareAudits(
    audit(90, [
      finding("A", "pass"),
      finding("B", "pass"),
      finding("C", "pass"),
    ]),
    audit(90, [
      finding("A", "pass"),
      finding("B", "pass"),
      finding("C", "pass"),
    ]),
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

/**
 * The block the dossier prints.
 *
 * Tested here rather than through the PDF for the reason the capture lines are:
 * the embedded fonts turn the printed words into glyph codes, so the only place
 * the sentence can be read back is where it is assembled. `site()` carries the
 * sections the observation diff reads, which the older fixtures never needed.
 */
function site(
  score: number,
  trackers: { name: string; category: string }[],
): AuditResult {
  return {
    scorecard: { overall: score, verdict: "fail" },
    trackers,
    cookies: [],
    headers: {
      csp: { present: false },
      hsts: { present: false },
      xFrameOptions: { present: false },
      referrerPolicy: { present: false },
      xContentTypeOptions: { present: false },
    },
    consent: {
      bannerDetected: false,
      bannerLibrary: null,
      acceptAllLabel: null,
      rejectAllLabel: null,
      rejectParity: true,
      gpcSupported: false,
      timing: null,
    },
    accessibility: { axe: null, score: null },
    frameworks: [],
  } as unknown as AuditResult;
}

const en = (key: string) => translate("en", key);

test("the change block prints the score move with its sign", () => {
  const rows = changeRows(
    site(62, []),
    stamped(site(71, []), "dddddddddddd"),
    en,
  );
  assert.deepEqual(rows[0], ["Score", "62 -> 71 (+9)"]);
});

test("a score that fell is printed with its minus, not as a gain", () => {
  const rows = changeRows(site(71, []), site(62, []), en);
  assert.deepEqual(rows[0], ["Score", "71 -> 62 (-9)"]);
});

test("names the observation that moved, in the reader's language", () => {
  const lines = changeBullets(
    site(40, [{ name: "Meta Pixel", category: "advertising" }]),
    site(40, []),
    en,
  );
  assert.deepEqual(lines, ["Tracker · Meta Pixel: advertising -> — (removed)"]);
});

test("says so when nothing moved, rather than printing an empty list", () => {
  assert.deepEqual(changeBullets(site(40, []), site(40, []), en), [
    "No observation changed between these two audits.",
  ]);
});

test("adds the rule-table note under the movement it explains", () => {
  const lines = changeBullets(
    stamped(site(40, []), "aaaaaaaaaaaa"),
    stamped(site(40, []), "bbbbbbbbbbbb"),
    en,
  );
  assert.match(lines.at(-1) ?? "", /different rule tables/);
  assert.match(lines.at(-1) ?? "", /aaaaaaaaaaaa -> bbbbbbbbbbbb/);
});

/**
 * The screen and the paper read one cap.
 *
 * They used to hold their own numbers — fourteen rows on screen, ten on paper —
 * so an export of the same two audits looked like it had lost four changes.
 * The block on screen now imports the same constant, and this asserts the two
 * names still agree: a second literal in either surface is exactly the bug.
 */
test("the screen and the paper stop at the same line", () => {
  assert.equal(CHANGE_LINES, DRIFT_LISTED);

  const many = Array.from({ length: 12 }, (_, i) => ({
    name: `Vendor ${i}`,
    category: "advertising",
  }));
  const lines = changeBullets(site(40, many), site(40, []), en);
  assert.equal(lines.length, DRIFT_LISTED + 1);
  assert.equal(lines.at(-1), "2 further change(s) not listed");
});

/**
 * The characters the embedded font actually has.
 *
 * The dossier's faces are subset at generation time
 * (`scripts/make-pdffont.py`): ASCII, Latin-1, Latin Extended-A, and the
 * punctuation it lists. Anything else is drawn as nothing, silently — which is
 * how "37 → 37" became "37  37" on page four of a paid report. Labels are ours,
 * so this can be asserted; a tracker name in a script the font cannot draw is a
 * separate and larger problem than a missing arrow.
 */
test("the labels this block prints use only glyphs the dossier's font carries", () => {
  const allowed = (char: string) => {
    const code = char.codePointAt(0) ?? 0;
    return (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0x17f) ||
      [
        0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026, 0x2022, 0x20ac,
        0x2122,
      ].includes(code)
    );
  };
  const rows = changeRows(site(40, []), site(71, []), en);
  const labels = [
    ...rows.map(([label]) => label),
    ...changeBullets(site(40, []), site(40, []), en),
    // A bullet that actually moved, not only the stand-in sentence: the arrow
    // lives in this branch, and testing the "nothing changed" line alone is how
    // "47  45" reached a paid report.
    ...changeBullets(
      site(40, [{ name: "Meta Pixel", category: "advertising" }]),
      site(40, []),
      en,
    ),
    ...changeBullets(
      stamped(site(40, []), "aaaaaaaaaaaa"),
      stamped(site(40, []), "bbbbbbbbbbbb"),
      en,
    ),
  ];
  const missing = labels
    .flatMap((line) => [...line])
    .filter((char) => !allowed(char));
  assert.deepEqual(missing, []);
});
