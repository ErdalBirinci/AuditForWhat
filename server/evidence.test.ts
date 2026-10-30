import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuditResult, LedgerEntry, Seal } from "./types.js";

/**
 * The seal has to be checkable, not merely described.
 *
 * `/api/audits/:id/evidence/verify` used to answer `signatureVerifiableHere:
 * false` and leave the HMAC to "whoever holds the key" — which meant nobody,
 * because nothing could be given the key. These cases hold the endpoint and the
 * `npm run verify` script to the claim printed on every dossier.
 */
process.env.SA_PERSIST = "0";
process.env.OPERATOR_HMAC_KEY = "test-operator-key";

const { EvidenceLedger } = await import("./engine/ledger.js");
const { saveAudit } = await import("./store.js");
const { serve } = await import("./testkit");

/** The endpoint reads these fields; the rest of the dossier is not its business. */
function stubAudit(id: string, ledger: LedgerEntry[], seal: Seal): AuditResult {
  const now = new Date("2026-08-01T10:00:00.000Z").toISOString();
  return {
    id,
    version: "1.0.0",
    target: "https://example.eu",
    canonicalUrl: "https://example.eu/",
    operator: null,
    startedAt: now,
    finishedAt: now,
    durationMs: 1200,
    ledger,
    seal,
    scorecard: { overall: 41, verdict: "fail" },
    territoriality: { hostingRegion: "EU", binding: [] },
    engine: { primary: "heuristic" },
    crawl: { pages: [] },
  } as unknown as AuditResult;
}

function sealedAudit(id: string, keyMaterial?: string): AuditResult {
  const ledger = new EvidenceLedger(keyMaterial);
  ledger.add("infrastructure", "example.eu", { country: "DE" });
  ledger.add("crawl", "https://example.eu/", { status: 200 });
  ledger.add("headers", "https://example.eu/", { csp: false });
  return stubAudit(id, ledger.list, ledger.seal());
}

describe("GET /api/audits/:id/evidence/verify", () => {
  it("verifies the chain, the root and the signature when the key is here", async () => {
    const audit = sealedAudit("audit_evidence_ok");
    saveAudit(audit);
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/${audit.id}/evidence/verify`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        chain: { ok: boolean };
        rootMatches: boolean;
        signatureVerified: boolean | null;
        seal: { signatureVerifiableHere: boolean };
      };
      assert.equal(body.chain.ok, true);
      assert.equal(body.rootMatches, true);
      assert.equal(body.signatureVerified, true);
      assert.equal(body.seal.signatureVerifiableHere, true);
    } finally {
      await close();
    }
  });

  it("names the entry when a digest no longer recomputes", async () => {
    const audit = sealedAudit("audit_evidence_tampered");
    const tampered = audit.ledger.map((entry) => ({ ...entry }));
    // The interesting tamper is not the chain hash — that is derived — but the
    // recorded digest, which is what commits to the observation.
    const target = tampered[1];
    assert.ok(target);
    target.digest = "0".repeat(64);
    saveAudit(stubAudit("audit_evidence_tampered_2", tampered, audit.seal));

    const { base, close } = await serve();
    try {
      const res = await fetch(
        `${base}/api/audits/audit_evidence_tampered_2/evidence/verify`,
      );
      const body = (await res.json()) as {
        chain: { ok: boolean; brokenAt: number | null; reason: string | null };
        rootMatches: boolean;
      };
      assert.equal(body.chain.ok, false);
      assert.equal(body.chain.brokenAt, 1);
      assert.match(body.chain.reason ?? "", /altered/);
      assert.equal(body.rootMatches, false);
    } finally {
      await close();
    }
  });

  it("reports a signature it cannot confirm rather than one that is wrong", async () => {
    // Sealed under a different operator key: this host holds the entries, the
    // root and the signature, and the key it has is not the one the seal names.
    // That is the rebuilt-container case, and it must not read as "tampered".
    //
    // `null` rather than `false`, and the difference is the whole point: this
    // endpoint returns `false` for "this host holds the sealing key and the
    // signature failed", which is an accusation, and it has no business making
    // one it cannot support. A store can legitimately hold seals from two keys
    // — a migrated dossier carries the one that sealed it — so the key id is
    // compared before the HMAC is even attempted.
    const audit = sealedAudit("audit_evidence_other_key", "a-different-key");
    saveAudit(audit);
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/${audit.id}/evidence/verify`);
      const body = (await res.json()) as {
        chain: { ok: boolean };
        signatureVerified: boolean | null;
        seal: { note: string };
      };
      assert.equal(body.chain.ok, true);
      assert.equal(body.signatureVerified, null);
      assert.match(body.seal.note, /not the one this seal names/);
    } finally {
      await close();
    }
  });
});

describe("npm run verify", () => {
  const script = join(process.cwd(), "scripts", "verify-seal.ts");

  function run(args: string[], env: NodeJS.ProcessEnv) {
    return spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, ...env },
    });
  }

  it("verifies a dossier the operator sealed", () => {
    const audit = sealedAudit("audit_cli_ok");
    const dir = mkdtempSync(join(tmpdir(), "sa-verify-"));
    const file = join(dir, "dossier.json");
    writeFileSync(
      file,
      JSON.stringify({
        exportedAt: audit.finishedAt,
        generator: "test",
        audit,
      }),
    );

    const result = run([file], { OPERATOR_HMAC_KEY: "test-operator-key" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Chain\s+intact/);
    assert.match(result.stdout, /Signature\s+verified/);
    assert.match(result.stdout, /chain and seal verify/);
  });

  it("refuses to call an unchecked seal verified", () => {
    const audit = sealedAudit("audit_cli_nokey");
    const dir = mkdtempSync(join(tmpdir(), "sa-verify-"));
    const file = join(dir, "dossier.json");
    writeFileSync(file, JSON.stringify(audit));

    // DATA_DIR is isolated on purpose. With no key in the environment the CLI
    // falls back to `data/operator.key`, so a developer who has ever run the
    // engine on this checkout has a key there — and this test then answers
    // "signature INVALID" (status 1) instead of "NOT CHECKED" (status 2),
    // failing for a reason that has nothing to do with the code under test.
    const result = run([file], {
      OPERATOR_HMAC_KEY: "",
      DATA_DIR: join(dir, "data"),
    });
    // 2, not 0: the chain is fine, the seal could not be checked, and a tool
    // that answered "verified" there would be lying about the only part that
    // needs a key.
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.match(result.stdout, /NOT CHECKED/);
  });

  it("fails a dossier whose entry was altered", () => {
    const audit = sealedAudit("audit_cli_tampered");
    const tampered = audit.ledger.map((entry) => ({ ...entry }));
    const target = tampered[2];
    assert.ok(target);
    target.chain = "f".repeat(64);
    const dir = mkdtempSync(join(tmpdir(), "sa-verify-"));
    const file = join(dir, "dossier.json");
    writeFileSync(
      file,
      JSON.stringify({
        audit: stubAudit("audit_cli_tampered", tampered, audit.seal),
      }),
    );

    const result = run([file], { OPERATOR_HMAC_KEY: "test-operator-key" });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /BROKEN at entry 2/);
  });
});
