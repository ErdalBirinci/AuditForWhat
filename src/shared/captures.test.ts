import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capturesOf } from "./captures";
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
