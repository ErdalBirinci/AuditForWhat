import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { DICTS, LOCALES, translate } from "./i18n";
import {
  FRAMEWORK_COUNT,
  SHOTS,
  TOTAL_CONTROLS,
  TOTAL_FRAMEWORKS,
} from "./landingCounts";
import { CONTROLS, FRAMEWORKS } from "../server/engine/frameworks.js";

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

  it("counts exactly the controls the engine scores", () => {
    assert.equal(
      TOTAL_CONTROLS,
      CONTROLS.length,
      "landingCounts.TOTAL_CONTROLS has drifted from server/engine/frameworks.ts — a control was added or removed without updating the count the closing film prints",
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

/**
 * The screenshot strip is the page's one photographic claim: it shows the
 * artefact it sells. A missing file would render as a torn image on the page
 * whose whole pitch is that dossier, and an unresolved caption would hand a
 * reader a raw key — so both are asserted here, against the same dictionaries
 * the copy above is checked against.
 */
describe("landing screenshots", () => {
  it("ships every file the strip references", () => {
    for (const shot of SHOTS) {
      assert.ok(
        existsSync(new URL(`../public/shots/${shot.file}`, import.meta.url)),
        `public/shots/${shot.file} is missing — landingCounts.SHOTS still points the landing at a picture the repository no longer carries`,
      );
    }
  });

  it("names every screenshot in every locale", () => {
    for (const locale of LOCALES) {
      for (const shot of SHOTS) {
        for (const key of [shot.caption, shot.alt]) {
          const value = translate(locale.id, key);
          assert.notEqual(
            value,
            key,
            `${locale.id}: ${key} is missing — the shot strip would render a raw key`,
          );
          assert.notEqual(value, "", `${locale.id}: ${key} is empty`);
        }
      }
    }
  });
});
