import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { foldHost, siteHost } from "./orderGate";

/**
 * One question is asked of this module now: what host does an address name.
 *
 * The address rule it used to answer — the report inbox had to sit on the
 * audited site's domain — is gone, and the tests for it went with it. What is
 * left is the folding both the form and the endpoint still depend on.
 */
describe("foldHost", () => {
  it("lower-cases, drops the trailing dot and the www prefix", () => {
    assert.equal(foldHost("WWW.Example.COM."), "example.com");
    assert.equal(foldHost("  example.com  "), "example.com");
    assert.equal(foldHost("shop.example.com"), "shop.example.com");
  });

  it("returns an empty string for anything that is not a string", () => {
    assert.equal(foldHost(""), "");
    assert.equal(foldHost(null), "");
    assert.equal(foldHost(42), "");
  });
});

describe("siteHost", () => {
  it("reads a bare host and a full address alike", () => {
    assert.equal(siteHost("example.com"), "example.com");
    assert.equal(siteHost("https://example.com/path?q=1"), "example.com");
    assert.equal(siteHost("www.example.com"), "example.com");
    assert.equal(siteHost("WWW.Example.COM."), "example.com");
  });

  it("returns an empty string when there is no host to read", () => {
    assert.equal(siteHost(""), "");
    assert.equal(siteHost(null), "");
    assert.equal(siteHost("javascript:alert(1)"), "");
  });
});
