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

  it("never empties a line or cuts one mid-sentence", () => {
    const reading = readJurisdiction(
      sample.engine.intelligence.jurisdictionReasoning,
    );
    for (const reason of reading.reasons) {
      assert.ok(reason.gist.length > 0, `${reason.name} lost its gist`);
      assert.ok(
        reason.text.startsWith(reason.gist),
        `${reason.name} gist is not its own opening`,
      );
      assert.match(
        reason.gist,
        /[.!?)]$/,
        `${reason.name} gist ends mid-sentence`,
      );
      assert.equal(
        reason.gist.split("(").length,
        reason.gist.split(")").length,
        `${reason.name} gist has an unclosed parenthesis`,
      );
    }
  });

  // Verbatim from the saved records in the workspace (audit-final.json), where
  // the reporting tail follows a sentence that ends in an all-caps word.
  it("reads the UK OSA and CN Advertising blocks as the report shows them", () => {
    const reading = readJurisdiction(
      "United States hosting produced a presumption that UK GDPR sits outside the binding set. " +
        "That presumption is a starting point, not a conclusion: the instruments carry their own territorial triggers - CCPA turns on the business's revenue. " +
        "UK OSA: The Act reaches services with a significant number of UK users, or which are capable of being used in the UK. Without a UK user base on this evidence it is reported as a cross-reference, not as binding law. " +
        "CN Advertising: The Advertising Law is territorial to the PRC. Without a PRC establishment on this evidence it is reported as a cross-reference, not as binding law.",
    );
    const [osa, cn] = reading.reasons;
    assert.ok(osa && cn);
    assert.deepEqual(
      reading.reasons.map((reason) => reason.name),
      ["UK OSA", "CN Advertising"],
    );
    assert.equal(
      osa.gist,
      "The Act reaches services with a significant number of UK users, or which are capable of being used in the UK.",
    );
    assert.equal(cn.gist, "The Advertising Law is territorial to the PRC.");
    assert.match(reading.trigger, /CCPA turns on the business/);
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

  it("ends the gist at a restatement even after an all-caps sentence end", () => {
    assert.equal(
      gistOf(
        "The Act reaches services capable of being used in the UK. Without a UK user base on this evidence it is reported as a cross-reference, not as binding law.",
      ),
      "The Act reaches services capable of being used in the UK.",
    );
  });

  it("drops a tail that says only where the finding is reported", () => {
    assert.equal(
      gistOf(
        "§ 5 DDG reaches services offered to German recipients. Hosted elsewhere with a non-German domain, it is reported as a reference obligation for any German-facing activity.",
      ),
      "§ 5 DDG reaches services offered to German recipients.",
    );
    assert.equal(
      gistOf(
        "APAC data protection statutes are territorial to each jurisdiction. Outside the region on this evidence, the regional baseline is reported for cross-border planning only.",
      ),
      "APAC data protection statutes are territorial to each jurisdiction.",
    );
  });

  it("does not cut a sentence at an abbreviation", () => {
    assert.equal(
      gistOf("Filing is due under Art. The register is public."),
      "Filing is due under Art. The register is public.",
    );
    assert.equal(
      gistOf("Personal data means data as defined, e.g. The name of a person."),
      "Personal data means data as defined, e.g. The name of a person.",
    );
  });
});
