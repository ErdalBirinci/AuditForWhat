import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolvePublicRoute } from "./publicRoute.js";

/**
 * The two public routes are links somebody saved, printed on a PDF, or sent in
 * a mail. A route that resolves only in the spelling the author happened to try
 * is a dead link with a working page behind it.
 */
describe("a public route", () => {
  const base = "/AuditForWhat/";

  it("strips the site's base path", () => {
    assert.equal(
      resolvePublicRoute("/AuditForWhat/verify", "", base).path,
      "/verify",
    );
  });

  it("accepts the trailing slash the footer links to", () => {
    assert.equal(
      resolvePublicRoute("/AuditForWhat/verify/", "", base).path,
      "/verify",
    );
  });

  it("resolves a path handed back by the 404 fallback", () => {
    const route = resolvePublicRoute(
      "/AuditForWhat/demo/",
      "?p=%2FAuditForWhat%2Fverify%2F",
      base,
    );
    assert.equal(route.path, "/verify");
    assert.equal(route.restored, "/AuditForWhat/verify/");
  });

  it("keeps a share token intact", () => {
    assert.equal(
      resolvePublicRoute("/AuditForWhat/share/abc123", "", base).path,
      "/share/abc123",
    );
  });

  it("leaves every other path alone, so the auditor still opens", () => {
    assert.equal(
      resolvePublicRoute("/AuditForWhat/demo/", "", base).path,
      "/demo",
    );
    assert.equal(resolvePublicRoute("/", "", "/").path, "/");
  });

  it("does not strip a base prefix that is not there", () => {
    // A build served at a domain root must not lose the first path segment to
    // a base it does not have.
    assert.equal(resolvePublicRoute("/verify/", "", "/").path, "/verify");
  });
});
