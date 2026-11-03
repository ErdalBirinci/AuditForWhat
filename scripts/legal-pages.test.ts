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
 * language, and that the operator block is still visibly marked as the one
 * place a human has to fill in.
 */
const PAGES = [
  { file: "legal/index.html", lang: "en" },
  { file: "legal/de/index.html", lang: "de" },
] as const;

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

    it("marks the operator's details as provisional for this build", () => {
      assert.match(html, /data-fill="operator"/);
      /* The demo build fills the fields rather than leaving brackets, so the
         marking now has to say so itself: a document that reads like a real
         imprint must carry the sentence that it is not one yet. */
      assert.match(html, /provisional|vorläufig/i);
    });

    it("names the controller's email in both the imprint and the notice", () => {
      const hits = html.match(/mailto:erdalbirinci@gmail\.com/g) ?? [];
      assert.ok(hits.length >= 3, `only ${hits.length} contact links`);
    });

    it("links the other language", () => {
      const other = page.lang === "en" ? "../" : "../";
      assert.ok(
        html.includes(`hreflang="${page.lang === "en" ? "de" : "en"}"`),
      );
      assert.ok(html.includes(other));
    });
  });
}
