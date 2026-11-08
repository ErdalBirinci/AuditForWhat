import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { verifyPageBase, verifyPageUrl } from "./verifyLink.js";

describe("the address printed on a dossier", () => {
  it("points at the verification page, not the JSON endpoint", () => {
    const url = verifyPageUrl(
      "audit_8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b",
      "https://example.test/codeforwhat/",
    );
    assert.equal(
      url,
      "https://example.test/codeforwhat/verify/?audit=audit_8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b",
    );
    assert.ok(!url.includes("/api/"), "the reader was sent to the API");
  });

  it("keeps the mount path and never doubles a slash", () => {
    assert.equal(
      verifyPageUrl("audit_a", "https://example.test/codeforwhat"),
      "https://example.test/codeforwhat/verify/?audit=audit_a",
    );
    assert.equal(verifyPageUrl("audit_a", "/"), "/verify/?audit=audit_a");
    assert.equal(verifyPageUrl("audit_a", ""), "/verify/?audit=audit_a");
  });

  it("encodes an id rather than pasting it into the query", () => {
    const url = verifyPageUrl("audit_a&next=https://elsewhere.test/", "/");
    assert.equal(
      url,
      `/verify/?audit=${encodeURIComponent("audit_a&next=https://elsewhere.test/")}`,
    );
    assert.equal(
      new URL(url, "https://example.test").searchParams.get("next"),
      null,
    );
  });

  it("builds the base from the origin the console is on", () => {
    // The test runner has no Vite env, so BASE_URL falls back to `/`; what
    // matters is that the origin is kept and the trailing slash is normalised.
    assert.equal(
      verifyPageBase("https://example.test"),
      "https://example.test/",
    );
    assert.equal(
      verifyPageBase("https://example.test/"),
      "https://example.test/",
    );
    assert.equal(verifyPageBase(), "/");
  });
});
