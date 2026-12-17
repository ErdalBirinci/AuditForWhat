import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nonEssentialRequests } from "./consentProbe.js";

/**
 * What counts as a request a visitor did not agree to.
 *
 * The classifier is the input to the most expensive findings this engine
 * produces — a critical GDPR Art. 25 or CIPA section 631 finding turns a
 * dossier into a failure — so a false positive here is not a cosmetic bug. It
 * failed exactly that way once: the test was a substring regex over the whole
 * URL, and this engine's own bundle `assets/sectors-Dacad9V5.js` matched
 * `ads?` inside its build hash. The site sets no cookie and calls nobody, the
 * audit reported advertising requested before consent, and the deploy gate
 * refused the release. Because a build hash is regenerated on every release,
 * the same false positive returns whenever a hash happens to spell a vendor
 * word, so the rule is pinned here: a word, not three letters somewhere.
 */

describe("nonEssentialRequests", () => {
  it("does not read a build hash as an advertising request", () => {
    const own = [
      "https://erdalbirinci.github.io/AuditForWhat/assets/sectors-Dacad9V5.js",
      "https://erdalbirinci.github.io/AuditForWhat/assets/index-Dad9V5x.js",
      "https://erdalbirinci.github.io/AuditForWhat/assets/Landing-Dtrack9.js",
    ];
    assert.deepEqual(
      nonEssentialRequests(own),
      [],
      "a first-party bundle was reported as a pre-consent third-party request",
    );
  });

  it("still names an analytics or advertising endpoint", () => {
    const flagged = nonEssentialRequests([
      "https://www.google-analytics.com/collect?v=1",
      "https://connect.facebook.net/en_US/fbevents.js",
      "https://example-analytics.test/pixel.gif",
      "https://cdn.hotjar.com/hotjar-123.js",
      "https://o1.ingest.sentry.io/api/1/envelope/",
      "https://adserver.example.net/serve",
    ]);
    assert.equal(flagged.length, 6);
  });

  it("reads the host and the path, not the query string's noise", () => {
    assert.deepEqual(
      nonEssentialRequests(["https://cdn.example.com/site.css"]),
      [],
    );
    assert.deepEqual(
      nonEssentialRequests([
        "https://cdn.example.com/site.css?ref=analytics&utm_term=ads",
      ]),
      [],
      "a query string decided whether a static asset was a tracker",
    );
    assert.deepEqual(
      nonEssentialRequests([
        "https://static.example.com/vendor/doubleclick.js",
      ]),
      ["https://static.example.com/vendor/doubleclick.js"],
    );
  });

  it("dedupes, because the same endpoint can be called twice", () => {
    const twice = nonEssentialRequests([
      "https://www.google-analytics.com/collect?v=1",
      "https://www.google-analytics.com/collect?v=1",
    ]);
    assert.equal(twice.length, 1);
  });
});
