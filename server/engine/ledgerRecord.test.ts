import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EvidenceLedger } from "./ledger.js";
import { resealIfLegacy } from "./reseal.js";
import { checkRestoredRecord } from "../importExport.js";
import type { AuditResult } from "../types.js";

/**
 * What a seal covers.
 *
 * The chain commits to a digest of each payload and then throws the payload
 * away, so it can prove its own sequence is intact and could not prove that a
 * record's `subject`, its score or a finding had been edited afterwards. That
 * was measured on a copy of a live dossier: changing a sealed entry's subject
 * and leaving its digest alone verified clean.
 *
 * These tests hold both halves of the fix: a version-2 seal fails on any edit,
 * anywhere, and the migration moves an existing version-1 dossier onto one
 * without pretending it can bind the past.
 */

const KEY = "test-operator-key-material-0000000000000000";
const OTHER = "another-operator-key-1111111111111111111111";

const keyIdOf = (key = KEY) => new EvidenceLedger(key).keyId;

/** A record shaped like a real one, with the ledger that sealed it. */
function ledgerOf() {
  const ledger = new EvidenceLedger(KEY);
  ledger.add("crawl", "https://example.com/", {
    pages: 1,
    requested: 2,
    fetched: 2,
  });
  ledger.add("scorecard", "https://example.com/", { overall: 87 });
  return ledger;
}

function body(ledger: EvidenceLedger) {
  return {
    id: "audit_sealed_1",
    target: "example.com",
    canonicalUrl: "https://example.com/",
    finishedAt: "2026-10-30T10:00:00.000Z",
    durationMs: 1234,
    scorecard: { overall: 87, verdict: "partial" },
    findings: [{ id: "f1", severity: "medium", title: "A finding" }],
    ledger: ledger.list,
  };
}

/**
 * A record with the fields these checks look at. The store's `AuditResult` has
 * twenty more, none of which a hash or a seal inspects, so the cast is the
 * honest way to say "this is a slice, not a lie about the whole".
 */
const asRecord = (value: object): AuditResult =>
  value as unknown as AuditResult;

/** Version 2: the seal that covers the record as well as the chain. */
function sealedV2(): AuditResult {
  const ledger = ledgerOf();
  const base = body(ledger);
  const recordDigest = EvidenceLedger.recordDigestOf(base);
  return asRecord({ ...base, seal: ledger.seal({ recordDigest }) });
}

/** Version 1: what every dossier written before this carried. */
function sealedV1(): AuditResult {
  const ledger = ledgerOf();
  return asRecord({ ...body(ledger), seal: ledger.seal() });
}

const verdict = (record: unknown) =>
  checkRestoredRecord(record, KEY, keyIdOf());

describe("a version-2 seal", () => {
  it("verifies, and names what it covers", () => {
    const record = sealedV2();
    const check = verdict(record);
    assert.equal(check.ok, true, check.reason ?? "");
    assert.equal(check.signature, "verified");
    assert.equal(record.seal.ledgerVersion, 2);
    assert.equal(
      EvidenceLedger.recordDigestOf(record),
      record.seal.recordDigest,
      "the digest is of the record as stored, seal excluded",
    );
  });

  it("fails when a ledger entry's subject is edited", () => {
    const record = sealedV2();
    const tampered = structuredClone(record);
    tampered.ledger[0]!.subject = "https://somewhere-else.example/";

    const check = verdict(tampered);
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /does not hash to the digest/);
  });

  it("fails when a score is edited", () => {
    const record = sealedV2();
    const tampered = structuredClone(record);
    tampered.scorecard.overall = 100;

    assert.equal(verdict(tampered).ok, false);
  });

  it("fails when a field that is not in any ledger entry is edited", () => {
    const record = sealedV2();
    const tampered = structuredClone(record);
    // `target` is the record's own header, not a ledger payload: the entry
    // digests could not have caught this one either way.
    tampered.target = "someone-else.example";

    assert.equal(verdict(tampered).ok, false);
  });

  it("fails when the record and its digest are edited together", () => {
    const record = sealedV2();
    const tampered = structuredClone(record);
    tampered.scorecard.overall = 100;
    // The obvious next move after an edit: recompute the digest. The digest is
    // signed with the root, so this is where the signature does its work.
    tampered.seal.recordDigest = EvidenceLedger.recordDigestOf(tampered);

    const check = verdict(tampered);
    assert.equal(check.ok, false);
    assert.equal(check.signature, "mismatch");
    assert.match(check.reason ?? "", /signature does not verify/);
  });

  it("is not forgeable without the operator key", () => {
    const record = sealedV2();
    const tampered = structuredClone(record);
    tampered.scorecard.overall = 100;
    tampered.seal.recordDigest = EvidenceLedger.recordDigestOf(tampered);
    tampered.seal.signature = EvidenceLedger.sign(
      tampered.seal.root,
      tampered.seal.recordDigest,
      OTHER,
    );

    // Signed under a key this host does not hold: not checkable here, and the
    // importer refuses it as a mismatch only when the key id matches.
    const check = verdict(tampered);
    assert.equal(check.ok, false);
  });

  it("cannot be replayed as a version-1 signature", () => {
    const record = sealedV2();
    assert.equal(
      EvidenceLedger.verifySignature(
        record.seal.root,
        record.seal.signature,
        KEY,
      ),
      false,
      "a version-2 signature over root+digest must not verify as a version-1 one over root alone",
    );
  });
});

describe("a version-1 seal", () => {
  it("still verifies, so old dossiers stay restorable", () => {
    const check = verdict(sealedV1());
    assert.equal(check.ok, true, check.reason ?? "");
    assert.equal(check.signature, "verified");
  });

  it("does not catch an edited subject — the gap the migration closes", () => {
    const record = sealedV1();
    const tampered = structuredClone(record);
    tampered.ledger[0]!.subject = "https://somewhere-else.example/";

    assert.equal(
      verdict(tampered).ok,
      true,
      "the old seal commits to the chain alone; this is why version 2 exists",
    );
  });
});

describe("resealIfLegacy", () => {
  it("binds a version-1 record and keeps the root it was sealed under", () => {
    const legacy = sealedV1();
    const outcome = resealIfLegacy(legacy, KEY, keyIdOf());

    assert.equal(outcome.status, "migrated");
    assert.equal(outcome.record.seal.root, legacy.seal.root);
    assert.equal(outcome.record.seal.ledgerVersion, 2);
    assert.equal(outcome.record.seal.previousSignature, legacy.seal.signature);
    assert.ok(outcome.record.seal.migratedAt);
    assert.match(
      outcome.record.seal.verificationInstructions,
      /seal\/v2/,
      "the instructions travel with the seal they describe",
    );

    const check = verdict(outcome.record);
    assert.equal(check.ok, true, check.reason ?? "");
    assert.equal(check.signature, "verified");
  });

  it("makes an edited subject fail once the record is bound", () => {
    const migrated = resealIfLegacy(sealedV1(), KEY, keyIdOf()).record;
    const tampered = structuredClone(migrated);
    tampered.ledger[1]!.subject = "https://somewhere-else.example/";

    const check = verdict(tampered);
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /does not hash to the digest/);
  });

  it("leaves an already-bound record alone", () => {
    const bound = sealedV2();
    const outcome = resealIfLegacy(bound, KEY, keyIdOf());
    assert.equal(outcome.status, "bound");
    assert.deepEqual(outcome.record, bound);
  });

  it("refuses to re-sign a record sealed by another key", () => {
    const ledger = new EvidenceLedger(OTHER);
    ledger.add("crawl", "https://example.com/", { pages: 1 });
    const foreign = asRecord({ ...body(ledger), seal: ledger.seal() });

    const outcome = resealIfLegacy(foreign, KEY, keyIdOf());
    assert.equal(outcome.status, "foreign-key");
    assert.deepEqual(
      outcome.record.seal,
      foreign.seal,
      "a host cannot vouch for evidence it never produced",
    );
  });

  it("does not touch a record with no seal at all", () => {
    const ledger = ledgerOf();
    const unsealed = { ...body(ledger) } as unknown as Parameters<
      typeof resealIfLegacy
    >[0];
    assert.equal(resealIfLegacy(unsealed, KEY, keyIdOf()).status, "unsealed");
  });
});
