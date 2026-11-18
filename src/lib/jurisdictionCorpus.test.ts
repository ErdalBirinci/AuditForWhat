import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { readJurisdiction, type JurisdictionReason } from "./jurisdiction.js";

/**
 * The shortening rules, run against the engine's own prose.
 *
 * The frozen sample is one record. It is enough to prove the panel renders, and
 * it was not enough to prove the rules: the four records filed here are where
 * the shape actually differs — 61, 62, 64 and 77 instruments, all-caps sentence
 * ends ("…used in the UK. Without…"), citations the splitter must not cut, and
 * lines whose opening sentence is itself the restatement.
 *
 * A scan once found sixteen lines still carrying the closing tail; it was a
 * one-off script over files that live outside this repository. This is the same
 * check, kept where it runs on every `npm test`.
 */
const fixture = JSON.parse(
  readFileSync(
    new URL("./fixtures/jurisdiction-reasoning.json", import.meta.url),
    "utf8",
  ),
) as { note: string; records: { source: string; text: string }[] };

/**
 * The closing sentence the engine repeats per instrument, in every wording the
 * saved records use. A line may keep it only as its opening sentence.
 */
const TAIL =
  /cross-reference|reported (?:as|for)|reference (?:framework|obligation)|best-practice baseline|baseline (?:only|is reported)|voluntary conformance|benchmark rather than|not as binding law|applied as a|readiness/i;

/** The last sentence of a line, split the way a reader reads it. */
function lastSentence(text: string): string {
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
  return parts[parts.length - 1] ?? "";
}

const corpus = fixture.records.map((record) => ({
  source: record.source,
  text: record.text,
  reading: readJurisdiction(record.text),
}));

/** The four blocks whose tails the one-off scan found still printed. */
const NAMED = ["DDG § 5", "APAC PDPA", "UK OSA", "CN Advertising"];

describe("the engine's saved records", () => {
  it("are four distinct prose paragraphs, each with more than sixty instruments", () => {
    assert.ok(fixture.records.length >= 4, "the fixture lost a record");
    for (const { source, reading } of corpus) {
      assert.ok(
        reading.reasons.length >= 60,
        `${source} read as ${reading.reasons.length} instruments`,
      );
      assert.ok(
        reading.presumption.length > 0,
        `${source} lost the hosting presumption`,
      );
      assert.ok(reading.trigger.length > 0, `${source} lost the trigger note`);
      assert.equal(
        reading.paragraphs,
        reading.reasons.length + 2,
        `${source} counts a different number of paragraphs than it prints`,
      );
    }
  });

  it("never leave a line empty, invented or cut mid-sentence", () => {
    for (const { source, reading } of corpus) {
      for (const reason of reading.reasons) {
        const where = `${source}: ${reason.name}`;
        assert.ok(reason.gist.length > 0, `${where} lost its line`);
        assert.ok(
          reason.text.startsWith(reason.gist),
          `${where} prints words the engine did not write`,
        );
        assert.match(reason.gist, /[.!?)]$/, `${where} ends mid-sentence`);
        assert.equal(
          reason.gist.split("(").length,
          reason.gist.split(")").length,
          `${where} has an unclosed parenthesis`,
        );
        assert.ok(
          !/\s{2,}/.test(reason.gist),
          `${where} carries the whitespace of a bad join`,
        );
        assert.ok(
          reason.gist.length <= reason.text.length,
          `${where} grew when it was shortened`,
        );
      }
    }
  });

  it("drop the closing restatement from every line that has one", () => {
    for (const { source, reading } of corpus) {
      for (const reason of reading.reasons) {
        const last = lastSentence(reason.gist);
        // A single-sentence line is the engine's opening sentence, which is
        // kept verbatim even when it says how the instrument is reported.
        if (last === reason.gist.trim()) continue;
        assert.ok(
          !TAIL.test(last),
          `${source}: ${reason.name} still ends with the reporting tail — "${last}"`,
        );
      }
    }
  });

  it("keep the cases the rule exists for, so the test cannot pass vacuously", () => {
    const trimmed: JurisdictionReason[] = [];
    for (const { reading } of corpus) {
      for (const reason of reading.reasons) {
        if (TAIL.test(reason.text) && !TAIL.test(reason.gist))
          trimmed.push(reason);
      }
    }
    assert.ok(
      trimmed.length >= 12,
      `only ${trimmed.length} lines still exercise the rule; the fixture stopped covering it`,
    );

    for (const name of NAMED) {
      const rows = corpus.flatMap(({ reading }) =>
        reading.reasons.filter((reason) => reason.name === name),
      );
      assert.ok(rows.length > 0, `${name} is not in the fixture any more`);
      for (const row of rows) {
        assert.ok(
          !TAIL.test(lastSentence(row.gist)),
          `${name} prints the reporting tail again`,
        );
      }
    }
  });

  it("are shorter on the page than in the record", () => {
    const raw = corpus.reduce(
      (sum, { reading }) =>
        sum + reading.reasons.reduce((n, reason) => n + reason.text.length, 0),
      0,
    );
    const shown = corpus.reduce(
      (sum, { reading }) =>
        sum + reading.reasons.reduce((n, reason) => n + reason.gist.length, 0),
      0,
    );
    assert.ok(
      shown < raw * 0.6,
      `the one-line view is ${Math.round((shown / raw) * 100)}% of the prose, which is not a shortening`,
    );
  });
});
