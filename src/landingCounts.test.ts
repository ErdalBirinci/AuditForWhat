import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DICTS, LOCALES, translate } from "./i18n";
import { FRAMEWORK_COUNT, TOTAL_FRAMEWORKS } from "./landingCounts";
import { FRAMEWORKS } from "../server/engine/frameworks.js";

/**
 * The landing states counts about the audit, and a count on a sales page is
 * a claim the reader cannot check until after they have bought — which is
 * exactly the kind of statement that goes stale silently when an instrument
 * is added six months later. Both counts are therefore tied to what they
 * describe: the promised total to the engine's own instrument table, and the
 * register rows to the four dictionaries that must carry them.
 *
 * The number itself is never asserted from this file's literal — if the
 * constant and the engine drift, the constant loses, because the engine is
 * the thing the customer's audit will run against.
 */
describe("landing counts", () => {
  it("promises exactly the instruments the engine holds", () => {
    assert.equal(
      TOTAL_FRAMEWORKS,
      Object.keys(FRAMEWORKS).length,
      "landingCounts.TOTAL_FRAMEWORKS has drifted from server/engine/frameworks.ts — an instrument was added or removed without updating the landing's claim",
    );
  });

  it("states that count through the {count} placeholder in every locale", () => {
    for (const locale of LOCALES) {
      const body = DICTS[locale.id]["landing.examines.body"];
      assert.ok(body, `${locale.id}: landing.examines.body is missing`);
      assert.ok(
        body.includes("{count}"),
        `${locale.id}: landing.examines.body no longer carries {count}, so the count this page states can no longer follow the engine`,
      );
    }
  });

  it("has a name and a note in every locale for each register row", () => {
    for (const locale of LOCALES) {
      for (let index = 0; index < FRAMEWORK_COUNT; index += 1) {
        for (const kind of ["name", "note"]) {
          const key = `landing.fw.${index}.${kind}`;
          const value = translate(locale.id, key);
          assert.notEqual(
            value,
            key,
            `${locale.id}: ${key} is missing — the register grid renders a raw key past FRAMEWORK_COUNT`,
          );
          assert.notEqual(value, "", `${locale.id}: ${key} is empty`);
        }
      }
    }
  });
});
