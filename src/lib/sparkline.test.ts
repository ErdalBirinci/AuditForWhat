import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { seriesSlots } from "./sparkline.js";

/**
 * The chart's ordering rule, on its own.
 *
 * Every case here is one the eye cannot check on a rendered row: a removal put
 * on the wrong side of an audit turns a recovery into a decline, and the picture
 * stays perfectly plausible either way. So the sequence is asserted as data.
 */

const reading = (at: string, value: number, label = at.slice(0, 10)) => ({
  at,
  value,
  label,
});

describe("seriesSlots", () => {
  it("interleaves the two lists by when each reading was taken", () => {
    const slots = seriesSlots(
      [
        reading("2026-01-01T09:00:00.000Z", 61, "01 Jan"),
        reading("2026-03-01T09:00:00.000Z", 78, "01 Mar"),
      ],
      [reading("2026-02-01T09:00:00.000Z", 66, "01 Feb")],
      "deleted record",
    );

    assert.deepEqual(
      slots.map((slot) => slot.value),
      [61, 66, 78],
    );
    assert.deepEqual(
      slots.map((slot) => slot.kind ?? "audit"),
      ["audit", "removed", "audit"],
    );
  });

  it("keeps a removal taken before the first audit at the front", () => {
    const slots = seriesSlots(
      [reading("2026-05-01T09:00:00.000Z", 70)],
      [reading("2026-04-01T09:00:00.000Z", 55)],
      "deleted record",
    );

    assert.deepEqual(
      slots.map((slot) => slot.kind ?? "audit"),
      ["removed", "audit"],
    );
  });

  it("keeps a removal taken after the newest audit at the end", () => {
    /* The case the live store actually had: the record was deleted in the
       afternoon, the last surviving audit was taken that morning. */
    const slots = seriesSlots(
      [
        reading("2026-01-01T08:00:00.000Z", 44),
        reading("2026-01-02T11:33:00.000Z", 47),
      ],
      [reading("2026-01-02T15:10:00.000Z", 47)],
      "deleted record",
    );

    assert.deepEqual(
      slots.map((slot) => slot.kind ?? "audit"),
      ["audit", "audit", "removed"],
    );
    assert.equal(slots.at(-1)?.value, 47);
  });

  it("puts the gap after an audit taken at the same moment", () => {
    const slots = seriesSlots(
      [reading("2026-01-01T10:00:00.000Z", 50)],
      [reading("2026-01-01T10:00:00.000Z", 50)],
      "deleted record",
    );

    assert.deepEqual(
      slots.map((slot) => slot.kind ?? "audit"),
      ["audit", "removed"],
    );
  });

  it("sorts an unparsable timestamp last rather than rewriting the past", () => {
    const slots = seriesSlots(
      [
        reading("2026-01-01T09:00:00.000Z", 30),
        reading("2026-02-01T09:00:00.000Z", 40),
      ],
      [reading("not-a-date", 20)],
      "deleted record",
    );

    assert.deepEqual(
      slots.map((slot) => slot.value),
      [30, 40, 20],
    );
  });

  it("keeps the order it was given within one list", () => {
    const slots = seriesSlots(
      [
        reading("2026-01-01T09:00:00.000Z", 31),
        reading("2026-01-01T09:00:00.000Z", 32),
        reading("2026-01-01T09:00:00.000Z", 33),
      ],
      [],
      "deleted record",
    );

    assert.deepEqual(
      slots.map((slot) => slot.value),
      [31, 32, 33],
    );
  });

  it("names the wording on the removed slot and leaves the audits bare", () => {
    const slots = seriesSlots(
      [reading("2026-01-01T09:00:00.000Z", 61, "01 Jan")],
      [reading("2026-02-01T09:00:00.000Z", 66, "01 Feb")],
      "silinmiş kayıt",
    );
    const kept = slots[0];
    const gone = slots[1];
    assert.ok(kept && gone);

    assert.equal(kept.title, undefined);
    assert.equal(gone.kind, "removed");
    assert.equal(gone.title, "01 Feb · 66 · silinmiş kayıt");
  });

  it("returns an empty axis when there is nothing to draw", () => {
    assert.deepEqual(seriesSlots([], [], "deleted record"), []);
  });
});
