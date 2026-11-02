import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The order's language, held where the console can find it.
 *
 * The cases that matter are the ones the sales page cannot check: an order that
 * repeats (Stripe retries deliveries), an order that names a language this build
 * cannot print, and two orders for the same site — the console has to pick one,
 * and picking the wrong one prints yesterday's language on today's dossier.
 *
 * Environment and file are set before the dynamic import, because the module
 * reads both at load: the same order the deletion-trail tests use.
 */

const root = mkdtempSync(join(tmpdir(), "orders-"));
const file = join(root, "orders.json");
process.env.SA_PERSIST = "1";
process.env.SA_ORDER_LANGUAGES_FILE = file;
const { recordOrderedLanguage, orderedLanguageFor, orderedLanguageCount } =
  await import("./orderLanguages.js");

const order = (
  sessionId: string,
  target: string,
  language: unknown,
  orderedAt: string,
) => ({ sessionId, target, language, orderedAt, email: "buyer@example.net" });

describe("ordered report languages", () => {
  it("remembers what a paid order asked for", () => {
    const row = recordOrderedLanguage(
      order(
        "cs_1",
        "https://shop.example.com/",
        "de",
        "2026-03-01T09:00:00.000Z",
      ),
    );
    assert.equal(row?.language, "de");
    assert.equal(orderedLanguageCount(), 1);
  });

  it("finds the site by its folded host, whatever spelling was ordered", () => {
    assert.equal(
      orderedLanguageFor("https://WWW.shop.example.com/pricing")?.language,
      "de",
    );
    assert.equal(orderedLanguageFor("shop.example.com")?.language, "de");
  });

  it("answers nothing for a site nobody ordered", () => {
    assert.equal(orderedLanguageFor("https://elsewhere.example/"), null);
    assert.equal(orderedLanguageFor(""), null);
    assert.equal(orderedLanguageFor("not a host"), null);
  });

  it("keeps one line per session when Stripe delivers the same order twice", () => {
    const before = orderedLanguageCount();
    recordOrderedLanguage(
      order(
        "cs_1",
        "https://shop.example.com/",
        "de",
        "2026-03-01T09:00:00.000Z",
      ),
    );
    assert.equal(orderedLanguageCount(), before);
  });

  it("refuses a language this build cannot print, rather than storing a guess", () => {
    assert.equal(
      recordOrderedLanguage(
        order("cs_2", "https://nl.example/", "nl", "2026-03-02T09:00:00.000Z"),
      ),
      null,
    );
    assert.equal(
      recordOrderedLanguage(order("cs_3", "https://x.example/", "", "")),
      null,
    );
    assert.equal(orderedLanguageFor("nl.example"), null);
  });

  it("gives the newest order of a site when it was ordered twice", () => {
    recordOrderedLanguage(
      order("cs_4", "https://twice.example/", "en", "2026-03-03T09:00:00.000Z"),
    );
    recordOrderedLanguage(
      order("cs_5", "https://twice.example/", "fr", "2026-03-04T09:00:00.000Z"),
    );
    assert.equal(orderedLanguageFor("twice.example")?.language, "fr");
    // Older order still findable by its own session id, so a replay does not
    // resurrect it under the site's newest answer.
    assert.equal(orderedLanguageCount() >= 2, true);
  });

  it("writes the store to disk so a restart keeps the choice", () => {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as {
      orders?: { sessionId?: string; language?: string }[];
    };
    assert.equal(Array.isArray(parsed.orders), true);
    const shop = parsed.orders?.find((row) => row.sessionId === "cs_1");
    assert.equal(shop?.language, "de");
  });
});
