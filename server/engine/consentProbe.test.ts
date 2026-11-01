import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  prominenceParity,
  type ConsentControlMeasure,
} from "./consentProbe.js";

/*
 * The comparison, not the browser.
 *
 * Whether a page paints its decline control as brightly as its accept control
 * is measured inside the tab; whether the two measurements amount to equal
 * emphasis is arithmetic, and arithmetic is the part that can be checked here.
 * The thresholds matter more than they look: a reject button a third of the
 * width of the accept button, or in a different colour, is the visual
 * interference the EDPB describes, and a comparison that quietly rounded those
 * away would turn every finding into a pass.
 */
function control(
  overrides: Partial<ConsentControlMeasure> = {},
): ConsentControlMeasure {
  return {
    label: "Accept all",
    width: 160,
    height: 44,
    fontSize: 16,
    fontWeight: 600,
    colour: "rgb(255, 255, 255)",
    background: "rgb(0, 102, 204)",
    ...overrides,
  };
}

describe("prominenceParity", () => {
  it("calls two controls painted with the same weight equal", () => {
    assert.equal(
      prominenceParity(control(), control({ label: "Reject all" })),
      "equal",
    );
  });

  it("tolerates a small size difference", () => {
    assert.equal(
      prominenceParity(
        control(),
        control({ label: "Reject all", width: 150, height: 40 }),
      ),
      "equal",
    );
  });

  it("calls a much smaller reject control unequal", () => {
    assert.equal(
      prominenceParity(
        control(),
        control({ label: "Reject all", width: 80, height: 22 }),
      ),
      "unequal",
    );
  });

  it("calls a smaller type size unequal", () => {
    assert.equal(
      prominenceParity(
        control(),
        control({ label: "Reject all", fontSize: 11 }),
      ),
      "unequal",
    );
  });

  it("treats a different colour as a different emphasis", () => {
    assert.equal(
      prominenceParity(
        control(),
        control({ label: "Reject all", colour: "rgb(90, 90, 90)" }),
      ),
      "unequal",
    );
  });

  it("treats a control that was not painted as a missing option", () => {
    assert.equal(prominenceParity(control(), null), "unequal");
    assert.equal(prominenceParity(null, control()), "unequal");
  });

  it("says unknown only when neither control was measured", () => {
    assert.equal(prominenceParity(null, null), "unknown");
  });

  it("does not divide by zero when a control has no painted box", () => {
    assert.equal(
      prominenceParity(control({ width: 0, height: 0 }), control()),
      "unequal",
    );
  });
});
