import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  prominenceParity,
  viewportAsymmetry,
  type ConsentControlMeasure,
  type MobileConsentProbe,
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

/*
 * The phone-width comparison.
 *
 * These are the cases the pass exists for, and each one has to be told apart
 * from "we did not look": a report that treats a layout it never measured as a
 * layout that matched is the overstatement the second viewport was added to
 * prevent.
 */
function phone(
  overrides: Partial<MobileConsentProbe> = {},
): MobileConsentProbe {
  return {
    width: 375,
    height: 812,
    measured: true,
    bannerVisible: true,
    accept: control(),
    reject: control({ label: "Reject all" }),
    parity: "equal",
    reason: null,
    ...overrides,
  };
}

describe("viewportAsymmetry", () => {
  const desktopEqual = {
    accept: control(),
    reject: control({ label: "Reject all" }),
    parity: "equal" as const,
  };

  it("calls a decline control that is absent on the phone layout missing", () => {
    assert.equal(
      viewportAsymmetry(
        desktopEqual,
        phone({ reject: null, parity: "unequal" }),
      ),
      "reject-missing",
    );
  });

  it("calls a banner that is not painted at all hidden", () => {
    assert.equal(
      viewportAsymmetry(
        desktopEqual,
        phone({ bannerVisible: false, accept: null, reject: null }),
        true,
      ),
      "hidden",
    );
  });

  it("does not call a site hidden when it showed no banner on either layout", () => {
    assert.equal(
      viewportAsymmetry(
        desktopEqual,
        phone({ bannerVisible: false, accept: null, reject: null }),
        false,
      ),
      "unknown",
    );
    assert.equal(
      viewportAsymmetry(
        desktopEqual,
        phone({ bannerVisible: false, accept: null, reject: null }),
      ),
      "unknown",
    );
  });

  it("calls a hierarchy that only appears on the phone a difference", () => {
    assert.equal(
      viewportAsymmetry(
        desktopEqual,
        phone({
          accept: control({ width: 300, height: 52 }),
          reject: control({ label: "Reject all", width: 90, height: 22 }),
          parity: "unequal",
        }),
      ),
      "more-unequal",
    );
  });

  it("does not report the desktop's own bias twice", () => {
    assert.equal(
      viewportAsymmetry(
        { ...desktopEqual, parity: "unequal" },
        phone({ parity: "unequal" }),
      ),
      "none",
    );
  });

  it("answers unknown when the phone pass did not measure anything", () => {
    assert.equal(viewportAsymmetry(desktopEqual, null), "unknown");
    assert.equal(
      viewportAsymmetry(desktopEqual, phone({ measured: false })),
      "unknown",
    );
    assert.equal(
      viewportAsymmetry(desktopEqual, phone({ bannerVisible: null })),
      "unknown",
    );
  });
});
