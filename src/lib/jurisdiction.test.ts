import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { readJurisdiction } from "./jurisdiction.js";

const sample = JSON.parse(
  readFileSync(new URL("../sample/audit.json", import.meta.url), "utf8"),
) as { engine: { intelligence: { jurisdictionReasoning: string } } };

describe("readJurisdiction", () => {
  it("separates the presumption, the trigger note and each instrument", () => {
    const reading = readJurisdiction(
      sample.engine.intelligence.jurisdictionReasoning,
    );

    assert.match(reading.presumption, /hosting produced a presumption/);
    assert.ok(!reading.presumption.includes("That presumption"));
    assert.match(
      reading.trigger,
      /GDPR Art\. 3\(2\) turns on targeting the Union/,
    );

    const names = reading.reasons.map((reason) => reason.name);
    // Names with a period inside them ("Ley 25.326") and with a section mark
    // ("DDG § 5") are the two the split is easy to get wrong on.
    for (const expected of ["ePrivacy", "UK GDPR", "Ley 25.326", "DDG § 5"]) {
      assert.ok(
        names.includes(expected),
        `${expected} was not read as a block`,
      );
    }
    assert.ok(reading.reasons.every((reason) => reason.text.length > 0));
    // Every block's reason belongs to it and nothing is dropped on the floor.
    assert.ok(reading.reasons.length >= 20);
    assert.equal(reading.paragraphs, reading.reasons.length + 2);
  });

  it("keeps prose that is not in that shape instead of losing it", () => {
    const reading = readJurisdiction(
      "One sentence. A second one, with no blocks.",
    );
    assert.equal(
      reading.presumption,
      "One sentence. A second one, with no blocks.",
    );
    assert.deepEqual(reading.reasons, []);
  });

  it("says nothing about an empty reading", () => {
    const reading = readJurisdiction("   ");
    assert.equal(reading.presumption, "");
    assert.equal(reading.paragraphs, 0);
  });
});
