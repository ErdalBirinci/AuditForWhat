import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { gistOf, readJurisdiction } from "./jurisdiction.js";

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
    assert.ok(reading.reasons.every((reason) => reason.gist.length > 0));

    // The gist keeps the trigger and drops the tail that repeats the verdict.
    const pipeda = reading.reasons.find((reason) => reason.name === "PIPEDA");
    assert.ok(pipeda);
    assert.ok(pipeda.gist.length < pipeda.text.length);
    assert.ok(!/cross-reference/i.test(pipeda.gist));
    const eprivacy = reading.reasons.find((r) => r.name === "ePrivacy");
    assert.ok(eprivacy);
    assert.ok(!/best-practice/i.test(eprivacy.gist));
    // The CCPA mention inside the trigger stays in the trigger, not a block.
    assert.match(reading.trigger, /CCPA turns on the business/);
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

describe("gistOf", () => {
  it("stops before a citation and before the restatement", () => {
    assert.equal(
      gistOf(
        "Ley 25.326 is territorial to processing in Argentine territory. Without Argentine signals on this evidence it is reported as a cross-reference, not as binding law.",
      ),
      "Ley 25.326 is territorial to processing in Argentine territory.",
    );
  });

  it("keeps a second sentence that carries something new", () => {
    assert.equal(
      gistOf("First fact. Second fact. Third fact that is dropped."),
      "First fact. Second fact.",
    );
  });
});
