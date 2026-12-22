import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The legal pages are the one part of this site that cannot be allowed to
 * disappear in a refactor: a link in the footer that 404s is a missing imprint,
 * and a missing imprint is the defect the whole product exists to find on other
 * people's sites.
 *
 * The check is structural rather than editorial. It does not proofread the
 * text — nobody's test can — it asserts that each language carries every
 * section a consumer or an authority looks for, that the document declares its
 * language, and that the published operator details stay free of placeholder
 * data and retired contradictions.
 */
const PAGES = [{ file: "legal/index.html", lang: "en" }] as const;

const SECTIONS = [
  "imprint",
  "information",
  "terms",
  "withdrawal",
  "privacy",
  "accessibility",
  "complaints",
] as const;

for (const page of PAGES) {
  describe(page.file, () => {
    const html = readFileSync(page.file, "utf8");

    it("declares the language it is written in", () => {
      assert.match(html, new RegExp(`<html lang="${page.lang}"`));
    });

    it("frames the text as a document rather than a fragment", () => {
      assert.match(html, /<!doctype html>/i);
      assert.match(html, /<main id="main">/);
      assert.match(html, /<h1>/);
    });

    for (const id of SECTIONS) {
      it(`carries the #${id} section`, () => {
        assert.match(
          html,
          new RegExp(`id="${id}"`),
          `no anchor for #${id} — the footer link would land nowhere`,
        );
      });
    }

    it("names the operator's Finnish establishment, without placeholder data", () => {
      assert.match(html, /Espoo/);
      assert.match(html, /Finland/);
      assert.doesNotMatch(
        html,
        /DE123456789|Musterstraße|Torstraße|\+49 30 12345678/,
      );
    });

    it("keeps the legal text free of the retired contradictions", () => {
      assert.doesNotMatch(html, /Monthly plans|Recurring plans|monthly plan/i);
      assert.doesNotMatch(
        html,
        /Fly\.io|Cloudflare|Berliner Beauftragte|VERBİS-registered/i,
      );
      assert.doesNotMatch(html, /until the buyer asks for deletion/i);
    });

    it("names the controller's email in both the imprint and the notice", () => {
      const hits = html.match(/mailto:erdalbirinci@gmail\.com/g) ?? [];
      assert.ok(hits.length >= 3, `only ${hits.length} contact links`);
    });
  });
}
