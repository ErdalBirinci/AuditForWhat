import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_EMAIL_LENGTH,
  MAX_URL_LENGTH,
  hostKey,
  normalizeSite,
  validEmail,
} from "./url";

/**
 * These two answers used to be given three times over, in two files and a
 * form, and two of the three had drifted: the browser's copy carried no
 * length limit, so an address it accepted was rejected later by a server for
 * a reason nobody could see from the form. The limits are therefore asserted
 * against the shared numbers rather than against literals — a test that
 * repeated `2048` here would prove nothing about whether `routes.ts` is using
 * the same one.
 */
describe("normalizeSite", () => {
  it("makes a bare domain absolute", () => {
    assert.equal(normalizeSite("example.com"), "https://example.com/");
  });

  it("keeps an address that is already a URL", () => {
    assert.equal(
      normalizeSite("http://example.com/path"),
      "http://example.com/path",
    );
  });

  it("ignores the space a person pasted around it", () => {
    assert.equal(normalizeSite("   example.com  "), "https://example.com/");
  });

  it("rejects a host with no dot", () => {
    // `localhost` would reach the crawler and fail there, three phases later,
    // as a DNS error rather than as a message at the field.
    assert.equal(normalizeSite("localhost"), null);
    assert.equal(normalizeSite("intranet"), null);
  });

  it("only ever returns http or https", () => {
    assert.equal(normalizeSite("ftp://example.com"), null);
    assert.equal(normalizeSite("javascript:alert(1)"), null);
    assert.equal(normalizeSite("file:///etc/passwd"), null);
  });

  it("accepts exactly the ceiling and refuses one character past it", () => {
    const atCeiling = `example.com/${"a".repeat(MAX_URL_LENGTH - "example.com/".length)}`;
    assert.equal(atCeiling.length, MAX_URL_LENGTH);
    assert.notEqual(normalizeSite(atCeiling), null, "the limit is inclusive");
    assert.equal(
      normalizeSite(`${atCeiling}a`),
      null,
      "one character over must be rejected",
    );
  });

  it("refuses anything that is not a string", () => {
    assert.equal(normalizeSite(null), null);
    assert.equal(normalizeSite(undefined), null);
    assert.equal(normalizeSite(12), null);
    assert.equal(normalizeSite({}), null);
  });
});

/**
 * The join key between a record and the trail.
 *
 * The engine decides which removals belong to a dossier and the console decides
 * which belong under a trend row; both compare a canonical URL against a target
 * somebody typed. Two implementations of this answer would drift, and the drift
 * would show as a removal attributed to the wrong site — which is why there is
 * one function and why its folding rules are pinned here.
 */
describe("hostKey", () => {
  it("answers the same for two spellings of one site", () => {
    for (const value of [
      "https://example.com/",
      "https://example.com/pricing",
      "example.com",
      "HTTPS://Example.COM",
      "https://www.example.com/",
      "www.example.com",
    ]) {
      assert.equal(hostKey(value), "example.com", value);
    }
  });

  it("keeps two different sites apart", () => {
    assert.notEqual(
      hostKey("https://example.com"),
      hostKey("https://example.net"),
    );
    // A subdomain is its own site: `shop.example.com` and `www.example.com`
    // are not the same host once the `www.` fold has been applied.
    assert.equal(hostKey("https://shop.example.com"), "shop.example.com");
  });

  it("folds to nothing rather than to a guess", () => {
    assert.equal(hostKey(""), "");
    assert.equal(hostKey("   "), "");
    assert.equal(hostKey("not a host"), "");
    assert.equal(hostKey(null), "");
    assert.equal(hostKey(undefined), "");
    assert.equal(hostKey(42), "");
  });
});

describe("validEmail", () => {
  it("accepts a deliverable address", () => {
    assert.equal(validEmail("ops@example.com"), true);
    assert.equal(validEmail("  ops@example.co.uk "), true);
  });

  it("rejects what the form would otherwise let through", () => {
    assert.equal(validEmail(""), false);
    assert.equal(validEmail("not-an-address"), false);
    assert.equal(
      validEmail("no-tld@example"),
      false,
      "a domain with no dot has no deliverable name",
    );
    assert.equal(validEmail("two @at signs@example.com"), false);
  });

  it("refuses anything past RFC 5321's path limit", () => {
    const long = `${"a".repeat(MAX_EMAIL_LENGTH)}@example.com`;
    assert.ok(long.length > MAX_EMAIL_LENGTH);
    assert.equal(validEmail(long), false);

    const atLimit = `${"a".repeat(MAX_EMAIL_LENGTH - "@example.com".length)}@example.com`;
    assert.equal(atLimit.length, MAX_EMAIL_LENGTH);
    assert.equal(validEmail(atLimit), true, "the limit is inclusive");
  });

  it("refuses anything that is not a string", () => {
    // The server narrows on this predicate, so a non-string reaching it is a
    // contract break rather than a formatting problem.
    assert.equal(validEmail(null), false);
    assert.equal(validEmail(undefined), false);
    assert.equal(validEmail({ email: "ops@example.com" }), false);
  });

  it("narrows, so `if (!validEmail(x))` leaves x typed as string", () => {
    const input: unknown = "ops@example.com";
    if (validEmail(input)) {
      // Compiles only while the return type is `raw is string`.
      const checked: string = input;
      assert.equal(checked, "ops@example.com");
    } else {
      assert.fail("expected the predicate to accept a valid address");
    }
  });
});
