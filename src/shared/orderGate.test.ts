import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CODE_LENGTH,
  codeIsComplete,
  emailHost,
  emailMatchesSite,
  normalizeCode,
  siteHost,
} from "./orderGate";

/**
 * The rule these tests describe decides whether a buyer may pay, so both
 * directions matter: a match that is refused costs a sale, and a non-match
 * that is allowed means an audit of somebody else's site is delivered to a
 * stranger's inbox.
 */
describe("siteHost", () => {
  it("folds a bare domain, a URL and a www prefix to one host", () => {
    assert.equal(siteHost("example.com"), "example.com");
    assert.equal(siteHost("https://example.com/path?q=1"), "example.com");
    assert.equal(siteHost("www.example.com"), "example.com");
    assert.equal(siteHost("WWW.Example.COM."), "example.com");
  });

  it("answers nothing for what it cannot parse", () => {
    assert.equal(siteHost(""), "");
    assert.equal(siteHost(null), "");
    assert.equal(siteHost("javascript:alert(1)"), "");
  });
});

describe("emailHost", () => {
  it("takes the domain half", () => {
    assert.equal(emailHost("someone@Example.com"), "example.com");
    assert.equal(
      emailHost("  a.b+tag@mail.example.co.uk  "),
      "mail.example.co.uk",
    );
  });

  it("answers nothing when there is no address in it", () => {
    assert.equal(emailHost("someone"), "");
    assert.equal(emailHost("@example.com"), "");
    assert.equal(emailHost("someone@"), "");
  });
});

describe("emailMatchesSite", () => {
  it("accepts the site's own domain", () => {
    assert.equal(emailMatchesSite("example.com", "buyer@example.com"), true);
    assert.equal(
      emailMatchesSite("https://shop.example.com/x", "buyer@example.com"),
      true,
      "the site may sit on a subdomain of the address",
    );
    assert.equal(
      emailMatchesSite("example.com", "buyer@corp.example.com"),
      true,
      "the address may sit on a subdomain of the site",
    );
    assert.equal(
      emailMatchesSite("www.example.com", "buyer@example.com"),
      true,
      "www is the same site",
    );
  });

  it("refuses a different domain, including a suffix that merely looks like one", () => {
    assert.equal(emailMatchesSite("example.com", "buyer@gmail.com"), false);
    assert.equal(
      emailMatchesSite("example.com", "buyer@notexample.com"),
      false,
    );
    assert.equal(
      emailMatchesSite("example.com", "buyer@example.com.evil.net"),
      false,
    );
    assert.equal(
      emailMatchesSite("example.com", "buyer@sub.example.org"),
      false,
    );
  });

  it("refuses when either side is missing", () => {
    assert.equal(emailMatchesSite("", "buyer@example.com"), false);
    assert.equal(emailMatchesSite("example.com", ""), false);
    assert.equal(emailMatchesSite("example.com", "not-an-address"), false);
  });
});

describe("normalizeCode", () => {
  it("keeps the digits a mail client left behind", () => {
    assert.equal(normalizeCode("123 456"), "123456");
    assert.equal(normalizeCode(" 123-456\n"), "123456");
    assert.equal(normalizeCode("004211"), "004211", "leading zeros survive");
  });

  it("drops everything that is not a digit, and stops at the length", () => {
    assert.equal(normalizeCode("abc"), "");
    assert.equal(normalizeCode("1234567"), "123456");
    assert.equal(normalizeCode(null), "");
  });
});

describe("codeIsComplete", () => {
  it("wants exactly CODE_LENGTH digits", () => {
    assert.equal(codeIsComplete("123456"), true);
    assert.equal(codeIsComplete("12345"), false);
    assert.equal(codeIsComplete("12345a"), false);
    assert.equal(codeIsComplete("1".repeat(CODE_LENGTH - 1)), false);
  });
});
