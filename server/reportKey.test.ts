import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isLegacyShareToken,
  mintReportKey,
  readReportKey,
} from "./reportKey.js";

const EXPIRES = "2027-01-01T00:00:00.000Z";

describe("a report key", () => {
  it("reads back the audit and the day it was minted for", () => {
    const token = mintReportKey(
      "audit_8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b",
      EXPIRES,
    );
    assert.deepEqual(readReportKey(token), {
      auditId: "audit_8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b",
      expiresAt: EXPIRES,
    });
  });

  it("refuses every single-character edit", () => {
    const token = mintReportKey("audit_a", EXPIRES);
    // The "add one to the address" case, applied to every position: not one
    // edit may survive, because the signature covers the whole payload.
    for (let i = 0; i < token.length; i += 1) {
      const original = token[i];
      const replacement = original === "A" ? "B" : original === "z" ? "y" : "A";
      const edited = token.slice(0, i) + replacement + token.slice(i + 1);
      assert.equal(readReportKey(edited), null, `edit at ${i} was accepted`);
    }
  });

  it("does not let an audit's link name another audit", () => {
    const token = mintReportKey("audit_a", EXPIRES);
    const parsed = readReportKey(token);
    assert.equal(parsed?.auditId, "audit_a");
    // The only way to name another audit is to sign for it, which needs the
    // key. A reader holding one link has no path from it to a sibling.
    const other = readReportKey(mintReportKey("audit_b", EXPIRES));
    assert.equal(other?.auditId, "audit_b");
    assert.notEqual(token, mintReportKey("audit_b", EXPIRES));
  });

  it("mints a different token for the same audit", () => {
    assert.notEqual(
      mintReportKey("audit_a", EXPIRES),
      mintReportKey("audit_a", EXPIRES),
      "two links for one audit must be independently revocable",
    );
  });

  it("refuses invented tokens, numeric ids and overlong input", () => {
    for (const value of [
      "",
      "share_v1_",
      "share_v1_payload",
      "share_v1_payload.",
      "share_v1_.signature",
      "share_v1_NotASignature.AlsoNotASignature",
      "share_1",
      "1",
      "audit_a",
      `share_v1_${"A".repeat(600)}`,
      null,
      undefined,
      42,
    ]) {
      assert.equal(readReportKey(value), null, `accepted ${String(value)}`);
    }
  });

  it("recognises the legacy random shape without treating it as signed", () => {
    const legacy = "share_8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b";
    assert.equal(isLegacyShareToken(legacy), true);
    assert.equal(readReportKey(legacy), null);
    assert.equal(isLegacyShareToken("share_1"), false);
    assert.equal(isLegacyShareToken(mintReportKey("audit_a", EXPIRES)), false);
  });

  it("refuses to mint a key for something that is not an audit id", () => {
    assert.throws(() => mintReportKey("../../etc/passwd", EXPIRES));
    assert.throws(() => mintReportKey("audit_a", "not a date"));
  });
});
