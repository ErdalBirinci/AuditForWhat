import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LOCALES } from "../i18n";
import {
  REPORT_LANGUAGES,
  isReportLanguage,
  reportLanguageName,
} from "./reportLanguage";

/**
 * The two lists this holds together.
 *
 * The order form offers the languages the interface already knows, and the
 * checkout handler writes one of them into a payment session. The engine can
 * print a dossier in the languages its dictionary has. If those three ever
 * disagree, the failure is a customer paying for a report in a language that
 * arrives in another one — so the comparison lives here rather than in a
 * comment asking people to keep them in step.
 */
describe("report languages", () => {
  it("are exactly the languages the build can print", () => {
    assert.deepEqual(
      [...REPORT_LANGUAGES].sort(),
      LOCALES.map((locale) => locale.id).sort(),
    );
  });

  it("accepts each one and nothing else", () => {
    for (const language of REPORT_LANGUAGES) {
      assert.equal(isReportLanguage(language), true);
    }
  });

  it("refuses the near-misses a form or a hand-written request can carry", () => {
    for (const value of [
      "DE",
      "de-DE",
      "deutsch",
      "",
      "en ",
      5,
      null,
      undefined,
      {},
    ]) {
      assert.equal(isReportLanguage(value), false, `accepted ${String(value)}`);
    }
  });

  it("names each language for the operator's mail", () => {
    assert.equal(reportLanguageName("de"), "German");
    assert.equal(reportLanguageName("tr"), "Turkish");
    assert.equal(reportLanguageName("fr"), "French");
    assert.equal(reportLanguageName("en"), "English");
  });

  it("falls back to English rather than to a blank line in the mail", () => {
    /* A session created before this field existed carries no language at all,
       and the mail still has to say something true. */
    assert.equal(reportLanguageName(undefined), "English");
    assert.equal(reportLanguageName("klingon"), "English");
  });
});
