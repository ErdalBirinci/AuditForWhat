import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_SHARE_TTL_DAYS,
  shareDaysLeft,
  shareExpired,
  shareExpiry,
} from "./shareTtl";

/**
 * A share link's lifetime is the only thing standing between a forwarded mail
 * and a customer's evidence two years later, so the arithmetic is pinned here
 * rather than trusted to the route that calls it.
 */
describe("share link lifetime", () => {
  const created = "2026-01-01T00:00:00.000Z";

  it("adds whole days to the creation instant", () => {
    assert.equal(shareExpiry(created, 90), "2026-04-01T00:00:00.000Z");
  });

  it("falls back to the default when the configured lifetime is nonsense", () => {
    // A zero or negative SHARE_TTL_DAYS would otherwise issue links that are
    // already dead, which is a bug an operator could never see on the page.
    assert.equal(
      shareExpiry(created, 0),
      shareExpiry(created, DEFAULT_SHARE_TTL_DAYS),
    );
    assert.equal(
      shareExpiry(created, Number.NaN),
      shareExpiry(created, DEFAULT_SHARE_TTL_DAYS),
    );
  });

  it("counts from now when the creation date cannot be read", () => {
    const now = Date.parse("2026-06-01T00:00:00.000Z");
    assert.equal(
      shareExpiry("not-a-date", 1, now),
      new Date(now + 86_400_000).toISOString(),
    );
  });

  it("is live until its own instant and dead from then on", () => {
    const expiresAt = shareExpiry(created, 30);
    const at = Date.parse(expiresAt);
    assert.equal(shareExpired(expiresAt, at - 1), false);
    assert.equal(shareExpired(expiresAt, at), true);
  });

  it("treats a link with no date, or an unreadable one, as expired", () => {
    // The safe polarity: honouring a token whose lifetime cannot be established
    // is the failure that leaks a dossier.
    assert.equal(shareExpired(null), true);
    assert.equal(shareExpired("whenever"), true);
  });

  it("rounds days left up, so the last day is not reported as zero", () => {
    const expiresAt = shareExpiry(created, 10);
    const dayBefore = Date.parse(expiresAt) - 86_400_000 + 1;
    assert.equal(shareDaysLeft(expiresAt, dayBefore), 1);
    assert.equal(shareDaysLeft(expiresAt, Date.parse(expiresAt) + 1), 0);
  });
});
