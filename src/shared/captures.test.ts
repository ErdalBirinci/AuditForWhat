import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  captureProvenanceLine,
  captureRedactionLine,
  capturesOf,
} from "./captures";
import { translate, type T } from "../i18n";
import type { CrawlPage } from "../../server/types.js";

/**
 * `capturesOf` is the one reader of a page's pictures, and it has to be right
 * about three shapes at once: a record with the current list, a record written
 * before a page could hold more than one (a filename in `screenshot`, and
 * possibly no source at all), and a page no browser ever read. Getting it wrong
 * is silent either way — a picture that exists and is never printed, or the
 * same picture printed twice under two captions.
 */
describe("capturesOf", () => {
  const page = (over: Partial<CrawlPage>): CrawlPage =>
    ({
      url: "https://example.com/",
      depth: 0,
      status: 200,
      contentType: "text/html",
      title: null,
      lang: null,
      bytes: 0,
      ms: 0,
      waf: null,
      transport: "http",
      challengeCleared: false,
      signature: "",
      ...over,
    }) as CrawlPage;

  it("lists every picture the consent probe filed", () => {
    const captures = capturesOf(
      page({
        screenshot: "000-aaaaaaaa.png",
        captureSource: "consent",
        captures: [
          { file: "000-aaaaaaaa.png", source: "consent" },
          { file: "001-bbbbbbbb.png", source: "consent-reject" },
        ],
      }),
    );
    assert.deepEqual(
      captures.map((capture) => capture.source),
      ["consent", "consent-reject"],
      "the pair is the evidence and the order is the order it happened in",
    );
  });

  it("falls back to the single filename an older record carries", () => {
    assert.deepEqual(
      capturesOf(
        page({ screenshot: "000-aaaaaaaa.png", captureSource: "a11y" }),
      ),
      [{ file: "000-aaaaaaaa.png", source: "a11y" }],
    );
    // Written before captures carried provenance: the crawl's transport is the
    // only pass that filed one back then.
    assert.deepEqual(capturesOf(page({ screenshot: "000-aaaaaaaa.png" })), [
      { file: "000-aaaaaaaa.png", source: "crawl" },
    ]);
  });

  it("returns nothing for a page no browser read", () => {
    assert.deepEqual(capturesOf(page({})), []);
    assert.deepEqual(capturesOf(page({ screenshot: null })), []);
  });
});

/**
 * The provenance line is printed in two places from one function — the console
 * beside the picture and the dossier under it — and a reader who compares them
 * is exactly the reader this line exists for. So what it says has to be right,
 * and it has to say nothing at all when the record has nothing to say: a
 * placeholder left in, or a digest printed as a blank, is a claim about bytes
 * that no one made.
 */
describe("captureProvenanceLine", () => {
  const t: T = (key) => translate("en", key);

  it("prints the time, the viewport and a shortened digest", () => {
    const line = captureProvenanceLine(
      {
        capturedAt: "2026-04-01T09:30:00.000Z",
        viewport: { width: 1440, height: 900 },
        sha256: "a".repeat(64),
      },
      "en",
      t,
    );
    assert.ok(line, "a capture with a digest has something to say about itself");
    assert.match(line, /1440×900/);
    assert.match(line, /sha256 aaaaaaaaaaaaaaaa/);
    assert.ok(
      !line.includes("a".repeat(17)),
      "the full digest is eight lines of hex on paper, not a caption",
    );
    assert.ok(!line.includes("{when}") && !line.includes("{hash}"));
  });

  /**
   * An old record, or a capture that lost its digest on the way to the report.
   * Printing the line with empty fields would read as a digest of nothing; the
   * line is absent instead, and the reader is left with what is true — a picture
   * with no provenance rather than a picture with a false one.
   */
  it("says nothing for a capture with no digest", () => {
    assert.equal(captureProvenanceLine({}, "en", t), null);
  });

  it("says which parts were not recorded rather than leaving gaps", () => {
    const line = captureProvenanceLine({ sha256: "b".repeat(64) }, "en", t);
    assert.ok(line);
    assert.match(line, /time not recorded/);
    assert.match(line, /viewport not measured/);
  });

  it("names the redaction count only when something was blurred", () => {
    assert.equal(captureRedactionLine({}, t), null);
    assert.equal(
      captureRedactionLine({ redacted: false, redactions: 0 }, t),
      null,
      "a page that carried no personal data is not a sanitised page",
    );
    assert.match(
      captureRedactionLine({ redacted: true, redactions: 3 }, t) ?? "",
      /\(3 mark\(s\)\)/,
    );
  });
});
