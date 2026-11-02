import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DICTS, LOCALES, translate } from "./i18n";

/**
 * The dictionaries are four hand-maintained objects, so a key that exists in
 * one and not the others does not fail a build — it fails a reader, in the
 * quietest possible way: `translate` falls back to the key's own text, and
 * somebody's Russian... somebody's German page sprouts an English sentence
 * that nobody notices until they do.
 *
 * Two things are checked for that reason. The key sets must match, because
 * that is the gap. The placeholders must match too, because a missing
 * `{price}` is a *second* silent failure: the key resolves, the copy renders,
 * and the button the customer is about to press reads "Pay {price} and start".
 *
 * The reference is `en`. Not because English is the source language — every
 * string was written deliberately in all four — but because a parity test
 * needs a fixed side to diff against, and `en` is the one the fallback
 * returns for a missing key, so a difference against it is precisely the
 * difference a reader would see.
 */
describe("i18n dictionaries", () => {
  const reference = DICTS.en;

  it("has one dictionary per locale", () => {
    for (const locale of LOCALES) {
      assert.ok(DICTS[locale.id], `no dictionary for ${locale.id}`);
    }
    assert.equal(Object.keys(DICTS).length, LOCALES.length);
  });

  for (const locale of LOCALES.filter((l) => l.id !== "en")) {
    const dict = DICTS[locale.id];

    describe(locale.id, () => {
      it("has every key en has", () => {
        const missing = Object.keys(reference).filter((key) => !(key in dict));
        assert.deepEqual(
          missing,
          [],
          `${locale.id} is missing ${missing.length} key(s):\n  ${missing.join("\n  ")}`,
        );
      });

      it("has no key en does not have", () => {
        const extra = Object.keys(dict).filter((key) => !(key in reference));
        assert.deepEqual(
          extra,
          [],
          `${locale.id} has ${extra.length} key(s) en does not:\n  ${extra.join("\n  ")}`,
        );
      });

      it("translates the same placeholders en uses", () => {
        const drift: string[] = [];
        for (const [key, value] of Object.entries(reference)) {
          const translated = dict[key];
          if (translated === undefined) continue;

          const expected = [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
          const actual = [...translated.matchAll(/\{(\w+)\}/g)].map(
            (m) => m[1],
          );

          const missing = expected.filter((p) => !actual.includes(p));
          const added = actual.filter((p) => !expected.includes(p));
          if (missing.length > 0 || added.length > 0) {
            drift.push(
              `${key}: expected {${expected.join("} {")}}, got {${actual.join("} {") || "nothing"}}` +
                (added.length > 0 ? ` (+${added.join(", +")})` : ""),
            );
          }
        }
        assert.deepEqual(
          drift,
          [],
          `${locale.id} placeholder drift:\n  ${drift.join("\n  ")}`,
        );
      });

      it("has no empty translation", () => {
        const blank = Object.entries(dict)
          .filter(([, value]) => value.trim() === "")
          .map(([key]) => key);
        assert.deepEqual(
          blank,
          [],
          `${locale.id} has ${blank.length} blank string(s)`,
        );
      });

      it("actually differs from en — a copy is not a translation", () => {
        /* A dictionary left identical to `en` wholesale is a block someone
           meant to fill in later, and it fails silently: the key resolves,
           the sentence renders, and it renders in the wrong language.

           Scoped to prose deliberately. Single technical tokens are allowed
           to coincide, and must be: `headers.csp` is the literal header name,
           `app.name` is the product, `robots.txt` is a file — translating
           those would be a bug, not a fix. The languages also genuinely
           share words, so a shorter value matching en proves nothing about
           effort (`System` in German, `Score` in French, `Region` in German).

           Three lowercase words or more is the line, because no sentence of
           that length survives translation byte for byte — that is where an
           untouched copy hides, and it is the only thing this test can
           assert without a human reading every string. The count is of
           words rather than of whitespace tokens: splitting
           `security.txt (RFC 9116)` yields three tokens and flagged a
           filename as untranslated, and brackets, digits and header names
           are not prose. Counting lowercase runs excludes them without an
           allowlist, which would itself drift. */
        const isProse = (value: string) =>
          value
            .trim()
            .split(/\s+/)
            .filter((word) => /[a-zà-ÿ]{4,}/.test(word)).length >= 3;

        const untranslated = Object.entries(dict)
          .filter(([key, value]) => value === reference[key] && isProse(value))
          .map(([key]) => key);
        assert.deepEqual(
          untranslated,
          [],
          `${locale.id} still carries en verbatim for ${untranslated.length} key(s):\n  ${untranslated.join("\n  ")}`,
        );
      });
    });
  }

  it("resolves every en key through translate", () => {
    for (const key of Object.keys(reference)) {
      for (const locale of LOCALES) {
        const value = translate(locale.id, key);
        assert.notEqual(
          value,
          key,
          `${locale.id}: ${key} fell back to the key itself`,
        );
        assert.notEqual(value, "", `${locale.id}: ${key} is empty`);
      }
    }
  });
});
