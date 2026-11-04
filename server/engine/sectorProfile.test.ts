import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SECTORS } from "../../src/shared/sectors.js";
import {
  SECTOR_PROFILES,
  gatherSectorEvidence,
  reviewSector,
} from "./sectorProfile.js";

const page = (url: string, body: string) => ({ url, body });

const available = [
  page(
    "https://shop.example.com/",
    `<html><body><a href="/impressum">Impressum</a>
     <p>Allergene: Gluten, Milch, Nüsse. Nährwert: 512 kcal.</p>
     <a href="/widerruf">Widerruf</a>
     <form action="/cart"><input name="postcode" /></form></body></html>`,
  ),
];

/**
 * The sector review sits inside a sealed record, so what it says has to be
 * reproducible from the evidence and honestly bounded by it: the same pages
 * produce the same verdict, and a missing artefact is reported as "not on the
 * pages read", never as a legal conclusion.
 */
describe("the sector review", () => {
  it("has a profile for every sector, each with checks and annexes", () => {
    for (const sector of SECTORS) {
      const profile = SECTOR_PROFILES[sector];
      assert.ok(profile.checks.length > 0, `${sector} has no checks`);
      assert.ok(profile.annexes.length > 0, `${sector} names no annexes`);
      for (const check of profile.checks) {
        assert.ok(check.instrument.length > 0);
        assert.ok(check.requirement.length > 0);
        assert.ok(
          check.review !== undefined || check.markers.length > 0,
          `${check.id} can neither be found nor deferred`,
        );
      }
    }
  });

  it("finds what a food site publishes, and says where", () => {
    const review = reviewSector(
      "food",
      gatherSectorEvidence(available, "shop.example.com"),
    );
    const allergens = review.checks.find((c) => c.id === "allergens");
    assert.equal(allergens?.status, "found");
    assert.match(allergens?.evidence[0] ?? "", /shop\.example\.com/);
    const nutrition = review.checks.find((c) => c.id === "nutrition");
    assert.equal(nutrition?.status, "found");
  });

  it("reports an absent disclosure as absent from the pages read", () => {
    const review = reviewSector(
      "food",
      gatherSectorEvidence(
        [page("https://clinic.example.com/", "<p>Welcome.</p>")],
        "clinic.example.com",
      ),
    );
    const allergens = review.checks.find((c) => c.id === "allergens");
    assert.equal(allergens?.status, "missing");
    assert.match(allergens?.note ?? "", /1 page/);
    assert.match(allergens?.note ?? "", /may still carry it/);
  });

  it("defers to a person wherever the crawl cannot decide", () => {
    const review = reviewSector(
      "health",
      gatherSectorEvidence(available, "shop.example.com"),
    );
    const logo = review.checks.find((c) => c.id === "safety-logo");
    assert.equal(logo?.status, "review");
    assert.ok((logo?.note.length ?? 0) > 20);
  });

  it("keeps the annex list, and never claims a legal conclusion", () => {
    const review = reviewSector(
      "finance",
      gatherSectorEvidence(available, "shop.example.com"),
    );
    assert.equal(review.sectorLabel, "Finance, insurance and payments");
    assert.ok(review.annexes.some((a) => /DORA/.test(a)));
    assert.match(review.basis, /never a legal conclusion/);
  });

  it("answers the same evidence the same way twice", () => {
    const once = reviewSector(
      "saas",
      gatherSectorEvidence(available, "shop.example.com"),
    );
    const twice = reviewSector(
      "saas",
      gatherSectorEvidence(available, "shop.example.com"),
    );
    assert.deepEqual(once, twice);
  });

  it("reads links and form fields, not only prose", () => {
    const evidence = gatherSectorEvidence(available, "shop.example.com");
    assert.ok(evidence.pages[0]?.links.includes("/impressum"));
    assert.ok(evidence.pages[0]?.forms.some((f) => f.includes("postcode")));
    assert.equal(evidence.host, "shop.example.com");
  });
});
