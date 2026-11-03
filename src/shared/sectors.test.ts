import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LOCALES } from "../i18n";
import { SECTORS, isSector, sectorLabel, sectorName } from "./sectors";

/**
 * The sector list is read by three places at once — the chooser, the payment
 * session's metadata and the order mail — so the failure this test is written
 * against is a sector that exists in one of them and not in the others: a form
 * that offers "health" while the mail prints a raw id, or a label that only the
 * English reader gets.
 */
describe("the sector vocabulary", () => {
  it("is a fixed list with no duplicates", () => {
    assert.ok(SECTORS.length >= 8);
    assert.equal(new Set(SECTORS).size, SECTORS.length);
    assert.ok(SECTORS.includes("other"));
  });

  it("names every sector in every language the page speaks", () => {
    for (const locale of LOCALES) {
      for (const sector of SECTORS) {
        const label = sectorLabel(sector, locale.id);
        assert.ok(
          label.trim().length > 0,
          `${sector} has no label in ${locale.id}`,
        );
      }
    }
  });

  it("gives each language its own words rather than the English ones", () => {
    const english = SECTORS.map((sector) => sectorLabel(sector, "en"));
    for (const locale of LOCALES) {
      if (locale.id === "en") continue;
      const translated = SECTORS.map((sector) =>
        sectorLabel(sector, locale.id),
      );
      assert.notDeepEqual(
        translated,
        english,
        `${locale.id} is a copy of English`,
      );
    }
  });

  it("accepts only the ids it sells", () => {
    for (const sector of SECTORS) assert.equal(isSector(sector), true);
    for (const value of ["Health", "health ", "", null, 7, {}]) {
      assert.equal(isSector(value), false, `${String(value)} was accepted`);
    }
  });

  it("prints an English name for the operator, and says when there is none", () => {
    assert.equal(sectorName("saas"), "Software, SaaS and apps");
    assert.equal(sectorName("crypto-broker"), "not stated");
    assert.equal(sectorName(undefined), "not stated");
    assert.equal(sectorLabel(undefined), "");
  });
});
