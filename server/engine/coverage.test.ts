import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CrawlPage } from "../types.js";
import { buildCoverage, templateOf } from "./coverage.js";

function page(url: string, depth = 0): CrawlPage {
  return {
    url,
    depth,
    status: 200,
    contentType: "text/html",
    title: null,
    lang: null,
    bytes: 1,
    ms: 1,
    waf: null,
    transport: "http",
    challengeCleared: false,
  } as CrawlPage;
}

describe("templateOf", () => {
  it("keeps named segments and replaces identifiers", () => {
    assert.equal(
      templateOf("https://x.test/account/settings"),
      "/account/settings",
    );
    assert.equal(
      templateOf("https://x.test/blog/2024/hello"),
      "/blog/:n/hello",
    );
    assert.equal(
      templateOf("https://x.test/o/2b7c1c1e-3a55-4b9c-9a51-2f0f0c0d1e2f"),
      "/o/:id",
    );
    assert.equal(
      templateOf("https://x.test/p/de305d54-75b4-431b-adb2-eb6b9e546014/x"),
      "/p/:id/x",
    );
    assert.equal(
      templateOf("https://x.test/posts/2026/03/why-a-crawl-stops-early"),
      "/posts/:n/:n/why-a-crawl-stops-early",
    );
  });

  it("ignores the query, collapses deep paths and reads a bare origin", () => {
    assert.equal(templateOf("https://x.test/a/b?utm=1#top"), "/a/b");
    assert.equal(templateOf("https://x.test"), "/");
    assert.equal(templateOf("https://x.test/a/b/c/d/e/f"), "/a/b/c/d/…");
  });
});

describe("buildCoverage", () => {
  it("counts what was read against what was discovered", () => {
    const coverage = buildCoverage(
      [
        page("https://x.test/", 0),
        page("https://x.test/blog/1", 1),
        page("https://x.test/blog/2", 1),
        page("https://x.test/account/settings", 2),
      ],
      12,
    );
    assert.equal(coverage.sampled, 4);
    assert.equal(coverage.discovered, 12);
    assert.equal(coverage.ratio, 0.33);
    assert.equal(coverage.templates[0]?.pattern, "/blog/:n");
    assert.equal(coverage.templates[0]?.sampled, 2);
    assert.deepEqual(coverage.thin, ["/", "/account/settings"]);
  });

  it("never reports a ratio above one when the crawl knew fewer URLs than it read", () => {
    const coverage = buildCoverage(
      [page("https://x.test/a"), page("https://x.test/b")],
      1,
    );
    assert.equal(coverage.discovered, 2);
    assert.equal(coverage.ratio, 1);
    assert.deepEqual(coverage.thin, ["/a", "/b"]);
  });

  it("leaves error responses out of the sample and says nothing was known", () => {
    const failed = { ...page("https://x.test/gone"), status: 404 };
    const coverage = buildCoverage([failed], 0);
    assert.equal(coverage.sampled, 0);
    assert.equal(coverage.discovered, 0);
    assert.equal(coverage.ratio, 1);
    assert.deepEqual(coverage.templates, []);
  });
});
