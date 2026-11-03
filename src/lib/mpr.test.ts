import assert from "node:assert/strict";
import { pbkdf2Sync } from "node:crypto";
import { describe, it } from "node:test";
import {
  GATE_KEYS,
  deriveKey,
  deriveOperatorToken,
  isUnlocked,
  verifyPassphrase,
} from "./mpr.js";

/** Sixteen bytes, 0..15. Not the salt in use — a fixed one to compare against. */
const SALT = "AAECAwQFBgcICQoLDA0ODw==";

describe("deriveKey", () => {
  it("produces the bytes node's PBKDF2-HMAC-SHA-256 produces", async () => {
    const expected = pbkdf2Sync(
      "a passphrase",
      Buffer.from(SALT, "base64"),
      1_000,
      32,
      "sha256",
    );
    const actual = await deriveKey("a passphrase", SALT, 1_000);
    assert.deepEqual(Buffer.from(actual), expected);
  });

  it("answers differently for a different passphrase", async () => {
    const one = await deriveKey("first", SALT, 1_000);
    const other = await deriveKey("second", SALT, 1_000);
    assert.notDeepEqual(Buffer.from(one), Buffer.from(other));
  });

  it("answers differently for a different salt", async () => {
    const one = await deriveKey("same", SALT, 1_000);
    const other = await deriveKey("same", "Dw4NDAsKCQgHBgUEAwIBAA==", 1_000);
    assert.notDeepEqual(Buffer.from(one), Buffer.from(other));
  });
});

describe("verifyPassphrase", () => {
  it("refuses an empty passphrase", async () => {
    assert.equal(await verifyPassphrase(""), false);
  });

  it("refuses a passphrase that is not the configured one", async () => {
    assert.equal(await verifyPassphrase("not-the-passphrase"), false);
  });
});

describe("deriveOperatorToken", () => {
  it("is the same 64-character hex for the same passphrase", async () => {
    const first = await deriveOperatorToken("a passphrase");
    const again = await deriveOperatorToken("a passphrase");
    assert.equal(first, again);
    assert.match(first, /^[0-9a-f]{64}$/);
  });

  it("is different for a different passphrase", async () => {
    assert.notEqual(
      await deriveOperatorToken("a passphrase"),
      await deriveOperatorToken("another passphrase"),
    );
  });
});

describe("isUnlocked", () => {
  it("is closed in a process that never unlocked anything", () => {
    assert.equal(isUnlocked(), false);
  });
});

describe("GATE_KEYS", () => {
  it("admits more than one passphrase, each with its own salt and key", () => {
    assert.ok(GATE_KEYS.length >= 2);
    assert.equal(
      new Set(GATE_KEYS.map((gate) => gate.saltB64)).size,
      GATE_KEYS.length,
    );
    assert.equal(
      new Set(GATE_KEYS.map((gate) => gate.verifierB64)).size,
      GATE_KEYS.length,
    );
    for (const gate of GATE_KEYS) {
      assert.equal(Buffer.from(gate.saltB64, "base64").length, 16);
      assert.equal(Buffer.from(gate.verifierB64, "base64").length, 32);
    }
  });
});
