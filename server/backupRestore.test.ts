import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

/**
 * The drill: a backup is a backup once it has been restored.
 *
 * Until this file existed, no copy the engine had ever written had been put
 * back. Everything the product sells rests on the store, so a copy that cannot
 * be restored is worse than no copy at all: it looks like safety.
 *
 * The test uses the paths an operator would use and nothing private to the
 * test: two records are sealed by the real ledger, imported through
 * `/api/audits/import`, copied by the same function the engine's timer calls,
 * wiped, and imported back from the file on disk. What it asserts afterwards is
 * the claim the product makes — chain, root and HMAC still verify — and that a
 * copy whose seal no longer matches its ledger is refused rather than stored.
 */
const ROOT = mkdtempSync(join(tmpdir(), "auditforwhat-restore-"));
const KEY = "restore-drill-operator-key";

process.env.SA_PERSIST = "1";
process.env.SA_PERSIST_DIR = join(ROOT, "audits");
process.env.DATA_DIR = ROOT;
process.env.OPERATOR_HMAC_KEY = KEY;
process.env.SA_API_TOKEN = "restore-drill-token";

const { serve } = await import("./testkit");
const { copyDue, prune, writeBackup } = await import("./backupSchedule.js");
const { clearAudits, getAudit, listAudits } = await import("./store.js");
const { checkRestoredRecord } = await import("./importExport.js");
const { EvidenceLedger, operatorKeyId, operatorKeyMaterial } =
  await import("./engine/ledger.js");

const AUTH = "Bearer restore-drill-token";

/** A record sealed by the real ledger, in the shape the importer accepts. */
function sealed(id: string): Record<string, unknown> {
  const ledger = new EvidenceLedger(KEY);
  ledger.add("audit.started", "https://example.com/", {
    target: "example.com",
  });
  ledger.add("audit.finished", "https://example.com/", { score: 87 });
  return {
    id,
    target: "example.com",
    canonicalUrl: "https://example.com/",
    finishedAt: "2026-10-28T10:00:00.000Z",
    durationMs: 1200,
    scorecard: { overall: 87, verdict: "partial" },
    territoriality: { hostingRegion: "eu", binding: [] },
    engine: { primary: "restore-drill" },
    ledger: ledger.list,
    seal: ledger.seal(),
  };
}

/** An export document in the shape the export route writes it. */
function document(records: unknown[]): string {
  return (
    `{"version":1,"exportedAt":"2026-10-28T10:00:00.000Z","engine":"restore-drill",` +
    `"records":[${records.map((item) => JSON.stringify(item)).join(",")}],` +
    `"captures":[],"count":${records.length},"captureCount":0}`
  );
}

interface ImportReply {
  imported: number;
  skipped: number;
  signature: { verified: number; notCheckable: number; mismatch: number };
  records: { id: string; status: string; reason: string | null }[];
}

async function importInto(
  base: string,
  body: string,
): Promise<{ status: number; reply: ImportReply }> {
  const response = await fetch(`${base}/api/audits/import`, {
    method: "POST",
    headers: { authorization: AUTH, "content-type": "application/json" },
    body,
  });
  return {
    status: response.status,
    reply: (await response.json()) as ImportReply,
  };
}

let backupFile = "";

after(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

describe("restoring a scheduled backup", () => {
  it("brings every record back with chain, root and HMAC intact", async () => {
    const { base, close } = await serve();
    try {
      const first = sealed("audit_a");
      const second = sealed("audit_b");
      const seed = await importInto(base, document([first, second]));
      assert.equal(seed.status, 200);
      assert.equal(seed.reply.signature.verified, 2);

      const backup = await writeBackup();
      backupFile = backup.file;
      assert.equal(backup.records, 2);
      assert.equal(backup.verified, 2);
      assert.deepEqual(backup.problems, []);
      // The digest the copy reports has to be the digest of the bytes on disk.
      const onDisk = createHash("sha256")
        .update(readFileSync(backup.file))
        .digest("hex");
      assert.equal(backup.digest, onDisk);
      assert.equal(backup.bytes, statSync(backup.file).size);
      const sidecar = readFileSync(`${backup.file}.sha256`, "utf8");
      assert.ok(
        sidecar.startsWith(backup.digest),
        "the .sha256 does not name the digest of the file beside it",
      );

      // The loss this drill is about: the store is gone, the file is not.
      clearAudits();
      assert.equal(listAudits().length, 0);

      const restored = await importInto(
        base,
        readFileSync(backup.file, "utf8"),
      );
      assert.equal(restored.status, 200);
      assert.equal(restored.reply.imported, 2);

      const record = getAudit("audit_a");
      assert.deepEqual(record?.ledger, first.ledger);
      assert.deepEqual(record?.seal, first.seal);
      const verdict = checkRestoredRecord(
        record,
        operatorKeyMaterial(),
        operatorKeyId(),
      );
      assert.equal(verdict.ok, true);
      assert.equal(verdict.signature, "verified");
    } finally {
      await close();
    }
  });

  it("keeps the newest copies that fit in the byte budget", () => {
    const dir = join(ROOT, "prune-drill");
    mkdirSync(dir, { recursive: true });
    for (const day of ["01", "02", "03", "04"]) {
      writeFileSync(
        join(dir, `auditforwhat-store-2026-11-${day}T00-00-00.json`),
        Buffer.alloc(100),
      );
    }

    prune(dir, 7, 250);

    // Two 100-byte copies fit 250 bytes; the newest is kept regardless.
    assert.deepEqual(readdirSync(dir).sort(), [
      "auditforwhat-store-2026-11-03T00-00-00.json",
      "auditforwhat-store-2026-11-04T00-00-00.json",
    ]);
  });
  it("takes the boot copy only when the newest is older than the interval", () => {
    const dir = join(ROOT, "due-drill");
    const day = 24 * 3_600_000;

    // No directory at all: a host that has never copied owes one.
    assert.equal(copyDue(dir, day), true);

    mkdirSync(dir, { recursive: true });
    assert.equal(copyDue(dir, day), true, "an empty directory owed no copy");

    const copy = join(dir, "auditforwhat-store-2026-11-17T00-00-00.json");
    writeFileSync(copy, "{}");
    assert.equal(
      copyDue(dir, day),
      false,
      "a fresh copy did not stop a second one",
    );
    // The file is brand new, so only a clock past the interval makes it due.
    assert.equal(copyDue(dir, 1000, Date.now() + 5_000), true);
    assert.equal(copyDue(dir, day, Date.now() + 5_000), false);
  });

  it("refuses a copy whose root no longer matches its chain", async () => {
    const { base, close } = await serve();
    try {
      const original = readFileSync(backupFile, "utf8");
      const tampered = original.replace(
        /"root":"([0-9a-f])/,
        (_match, first: string) => `"root":"${first === "0" ? "1" : "0"}`,
      );
      assert.notEqual(tampered, original, "nothing was tampered with");

      const refused = await importInto(base, tampered);
      assert.equal(refused.reply.imported, 0);
      assert.equal(refused.reply.skipped, 2);
      assert.ok(
        refused.reply.records.every((row) => row.reason !== null),
        "a refused record must say why",
      );
      assert.equal(
        listAudits().length,
        2,
        "the refused copy touched the store",
      );
    } finally {
      await close();
    }
  });
});
