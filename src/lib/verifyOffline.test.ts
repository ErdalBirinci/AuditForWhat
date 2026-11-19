import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  canonicalJson,
  recordDigestOf,
  verifyOffline,
  verdictLine,
} from "./verifyOffline.js";

/*
 * The verifier, checked against the engine's own output.
 *
 * The first test is the one that matters: `src/sample/audit.json` was produced
 * by the server's `generate()` and sealed by `EvidenceLedger`, and it is frozen
 * in the repository. A browser implementation that recomputes a different chain
 * from the same bytes is wrong, and this is the fixture that says so without
 * needing the engine to run.
 *
 * The version-2 case is built here with node's crypto and verified with
 * WebCrypto: if the two HMAC constructions disagreed, the test would fail
 * rather than both halves agreeing with themselves.
 */

const sample = JSON.parse(
  readFileSync(new URL("../sample/audit.json", import.meta.url), "utf8"),
) as Record<string, unknown>;

describe("verifyOffline", () => {
  it("recomputes the frozen sample's chain and finds the sealed root", async () => {
    const result = await verifyOffline(sample);
    assert.equal(result.chain.ok, true, result.chain.reason ?? "");
    assert.equal(result.rootMatches, true);
    assert.equal(result.entries, (sample.ledger as unknown[]).length);
    assert.equal(
      result.recordMatches,
      null,
      "ledger version 1 covers the chain",
    );
    assert.equal(result.signature, null, "no key was supplied");
    assert.match(verdictLine(result), /HMAC was not checked/);
  });

  it("breaks the chain when an entry's digest is edited", async () => {
    const copy = structuredClone(sample);
    const ledger = copy.ledger as { digest: string }[];
    (ledger[2] as { digest: string }).digest = "00".repeat(32);
    const result = await verifyOffline(copy);
    assert.equal(result.chain.ok, false);
    assert.equal(result.chain.brokenAt, 2);
    assert.match(verdictLine(result), /chain is broken/);
  });

  it("does not accept an edited record under a version-2 seal", async () => {
    const base: Record<string, unknown> = {
      id: "audit_offline_fixture",
      target: "https://example.com",
      finishedAt: "2026-11-19T12:00:00.000Z",
      scorecard: { overall: 71, verdict: "warn" },
      ledger: [],
      seal: { root: "" },
    };
    const key = "an operator key";
    // An empty ledger's root is the genesis hash, which is what the seal above
    // names: the fixture has to agree or the root check, not the HMAC, would be
    // the thing under test.
    const root = "0".repeat(64);
    const digest = await recordDigestOf(base);
    const signature = createHmac(
      "sha256",
      createHash("sha256").update(key).digest(),
    )
      .update(`codeforwhat/seal/v2|${root}|${digest}`)
      .digest("hex");
    const sealed: Record<string, unknown> = {
      ...base,
      seal: {
        root,
        signature,
        keyId: "fixture",
        sealedAt: "2026-11-19T12:00:00.000Z",
        ledgerVersion: 2,
        recordDigest: digest,
      },
    };

    const good = await verifyOffline(sealed, key);
    assert.equal(good.recordMatches, true);
    assert.equal(good.signature, true);
    assert.match(verdictLine(good), /all verify/);

    const tampered = structuredClone(sealed);
    (tampered.scorecard as { overall: number }).overall = 99;
    const bad = await verifyOffline(tampered, key);
    assert.equal(bad.recordMatches, false);
    // The HMAC still verifies: it covers the sealed digest, not the bytes on
    // the page. That is exactly why the record digest exists — the signature
    // alone cannot see this edit, and the verdict says which check caught it.
    assert.equal(bad.signature, true);
    assert.match(verdictLine(bad), /edited after sealing/);

    const wrongKey = await verifyOffline(sealed, "another key");
    assert.equal(wrongKey.signature, false);
  });

  it("canonicalises keys the way the engine hashes them", () => {
    assert.equal(
      canonicalJson({ b: 2, a: 1, nested: { d: 4, c: 3 } }),
      '{"a":1,"b":2,"nested":{"c":3,"d":4}}',
    );
    assert.equal(canonicalJson({ a: undefined, b: 1 }), '{"b":1}');
  });

  it("says a file is not a dossier instead of failing silently", async () => {
    const result = await verifyOffline({ hello: "world" });
    assert.equal(result.chain.ok, false);
    assert.equal(result.problems.length, 1);
    assert.match(verdictLine(result), /broken/);
  });
});
