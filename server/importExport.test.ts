import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Reading a backup back in.
 *
 * The import is the one route where a file from outside becomes evidence
 * inside, so these tests are about the two halves of that: the reader sees
 * every record in the file without holding the file, and nothing enters the
 * store until its own seal says it may. A restore that trusted the file would
 * be a way to put a forged dossier into a store that otherwise only holds
 * records this engine produced.
 *
 * `SA_PERSIST` is set before the dynamic imports because `./importExport`
 * pulls in `./engine/ledger`, which pulls in `./config` — a static import
 * would read whatever environment the test process happened to have.
 */
process.env.SA_PERSIST = "0";
process.env.SA_API_TOKEN = "test-operator-token";

const { streamExportRecords, checkRestoredRecord, MAX_IMPORT_RECORDS } =
  await import("./importExport.js");
const { EvidenceLedger } = await import("./engine/ledger.js");
const { serve } = await import("./testkit");
const { clearAudits } = await import("./store.js");

const TOKEN = "Bearer test-operator-token";
const KEY = "test-operator-key-material";

/** An export document in the shape `/api/audits/export` writes it. */
function exportDocument(records: unknown[]): string {
  return (
    `{"version":1,"exportedAt":"2026-10-28T10:00:00.000Z",` +
    `"engine":"test","records":[${records.map((r) => JSON.stringify(r)).join(",")}],` +
    `"count":${records.length}}`
  );
}

/** Split a string into chunks of `size` characters, as a stream would. */
async function* characters(text: string, size: number) {
  for (let at = 0; at < text.length; at += size)
    yield text.slice(at, at + size);
}

/** Split into byte chunks, so a multi-byte character can straddle two of them. */
async function* bytes(text: string, size: number) {
  const buffer = Buffer.from(text, "utf8");
  for (let at = 0; at < buffer.length; at += size)
    yield buffer.subarray(at, at + size);
}

/**
 * A sealed record, produced by the real ledger rather than by hand: the point
 * of these tests is what the verifier does with a seal this codebase accepts.
 */
function record(
  id: string,
  options: { key?: string; body?: Record<string, unknown> } = {},
): Record<string, unknown> {
  const ledger = new EvidenceLedger(options.key ?? KEY);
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
    engine: { primary: "test" },
    ledger: ledger.list,
    seal: ledger.seal(),
    ...options.body,
  };
}

/** The key id the ledger above sealed under, without minting another key. */
function keyIdOf(key = KEY): string {
  return new EvidenceLedger(key).keyId;
}

describe("streaming an export", () => {
  it("hands over every record in a file it reads in pieces", async () => {
    const doc = exportDocument([record("audit_a"), record("audit_b")]);
    const seen: string[] = [];
    const result = await streamExportRecords(characters(doc, 17), (value) => {
      seen.push((value as { id: string }).id);
    });
    assert.deepEqual(seen, ["audit_a", "audit_b"]);
    assert.equal(result.seen, 2);
    assert.equal(result.bytes, Buffer.byteLength(doc));
  });

  it("does not split a multi-byte character that lands on a chunk boundary", async () => {
    // One byte per chunk guarantees the boundary falls inside the "ı" and "ş".
    const doc = exportDocument([
      record("audit_tr", { body: { note: "İçerik ışığı — şğüöç" } }),
    ]);
    const seen: { note?: string }[] = [];
    await streamExportRecords(bytes(doc, 1), (value) => {
      seen.push(value as { note?: string });
    });
    assert.equal(seen[0]?.note, "İçerik ışığı — şğüöç");
  });

  it("refuses a file that stops before the list closes", async () => {
    const doc = exportDocument([record("audit_a")]);
    // A download interrupted at 90% looks exactly like this.
    const cut = doc.slice(0, Math.floor(doc.length * 0.9));
    await assert.rejects(
      streamExportRecords(characters(cut, 32), () => {}),
      /ended before the records list did/,
    );
  });

  it("refuses a document whose records key is not a list", async () => {
    await assert.rejects(
      streamExportRecords(characters('{"records":{"id":"x"}}', 4), () => {}),
      /`records` is not a list/,
    );
  });

  it("refuses a record that is not valid JSON rather than skipping it", async () => {
    const doc = '{"records":[{"id":"audit_a",}],"count":1}';
    await assert.rejects(
      streamExportRecords(characters(doc, 5), () => {}),
      /not valid JSON/,
    );
  });

  it("stops at the record cap instead of reading an unbounded file", async () => {
    const doc = exportDocument([record("audit_a"), record("audit_b")]);
    let handed = 0;
    await assert.rejects(
      streamExportRecords(
        characters(doc, 16),
        () => {
          handed += 1;
        },
        { maxRecords: 1 },
      ),
      /more than 1 records/,
    );
    // The cap is enforced before the second record is handed over.
    assert.equal(handed, 1);
  });

  it("refuses a stream past its byte ceiling", async () => {
    const doc = exportDocument([record("audit_a")]);
    await assert.rejects(
      streamExportRecords(characters(doc, 8), () => {}, { maxBytes: 64 }),
      /upload stopped at/,
    );
  });

  it("has a cap a real store cannot reach", () => {
    // The store is bounded at 500; a cap below that would refuse a full backup.
    assert.ok(MAX_IMPORT_RECORDS >= 500);
  });
});

describe("verifying a restored record", () => {
  it("accepts a record sealed by this engine's key, and says so", () => {
    const check = checkRestoredRecord(record("audit_a"), KEY, keyIdOf());
    assert.equal(check.ok, true);
    assert.equal(check.signature, "verified");
    assert.equal(check.reason, null);
  });

  it("accepts a record sealed elsewhere as unverifiable rather than as tampered", () => {
    // A rebuild onto a fresh host has no way to hold the old key; refusing
    // these would make a restore onto a new deployment impossible, and calling
    // them verified would be a lie.
    const check = checkRestoredRecord(
      record("audit_a"),
      KEY,
      "a-key-id-from-another-host",
    );
    assert.equal(check.ok, true);
    assert.equal(check.signature, "not-checkable");
  });

  it("refuses a record whose chain no longer recomputes", () => {
    const tampered = record("audit_a");
    const entries = tampered.ledger as { digest: string }[];
    const first = entries[0];
    assert.ok(first);
    // One character in one historical entry: what editing the file by hand
    // looks like at the record's own level.
    first.digest = first.digest.replace(/^./, (lead) =>
      lead === "0" ? "1" : "0",
    );
    const check = checkRestoredRecord(tampered, KEY, keyIdOf());
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /chain does not verify/);
    // The seal itself is untouched and this host holds its key, so the label
    // must not read "not checkable": that would send the operator looking for
    // a missing key instead of at the record that was edited.
    assert.equal(check.signature, "verified");
    // And the reason is one sentence, not the engine's full stop plus ours.
    assert.equal(check.reason?.endsWith("..") ?? false, false);
  });

  it("refuses a record whose root is not the last chain value", () => {
    const tampered = record("audit_a");
    tampered.seal = { ...(tampered.seal as object), root: "f".repeat(64) };
    const check = checkRestoredRecord(tampered, KEY, keyIdOf());
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /root is not the last entry's hash/);
  });

  it("refuses a record whose seal counts a different number of entries", () => {
    const tampered = record("audit_a");
    tampered.seal = { ...(tampered.seal as object), entries: 99 };
    const check = checkRestoredRecord(tampered, KEY, keyIdOf());
    assert.equal(check.ok, false);
    assert.match(
      check.reason ?? "",
      /seal counts 99 entries and the record holds 2/,
    );
  });

  it("reports a corrupt seal under this host's key as a mismatch", () => {
    const tampered = record("audit_a");
    tampered.seal = { ...(tampered.seal as object), signature: "a".repeat(64) };
    const check = checkRestoredRecord(tampered, KEY, keyIdOf());
    assert.equal(check.ok, false);
    assert.equal(check.signature, "mismatch");
  });

  it("refuses a signature that does not verify under the key it names", () => {
    // Correct key id, wrong key: the seal was rewritten after it was written.
    const check = checkRestoredRecord(
      record("audit_a"),
      "another-key",
      keyIdOf(),
    );
    assert.equal(check.ok, false);
    assert.equal(check.signature, "mismatch");
    assert.match(check.reason ?? "", /signature does not verify/);
  });

  it("refuses a record with no seal at all", () => {
    const check = checkRestoredRecord(
      record("audit_a", { body: { seal: undefined } }),
      KEY,
      keyIdOf(),
    );
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /no seal/);
  });

  it("refuses a record whose id could not be addressed later", () => {
    const check = checkRestoredRecord(
      record("../../etc/passwd"),
      KEY,
      keyIdOf(),
    );
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /no usable id/);
  });
});

describe("POST /api/audits/import", () => {
  it("will not restore anything without the operator token", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/import`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: exportDocument([record("audit_a")]),
      });
      assert.equal(res.status, 401);
      await res.body?.cancel();
    } finally {
      await close();
    }
  });

  it("stores a verified record, which the store then lists", async () => {
    const { base, close } = await serve();
    try {
      const body = exportDocument([record("audit_restored_1")]);
      const res = await fetch(`${base}/api/audits/import`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body,
      });
      assert.equal(res.status, 200);
      const json = (await res.json()) as {
        imported: number;
        skipped: number;
        records: { id: string; status: string }[];
      };
      assert.equal(json.imported, 1);
      assert.equal(json.skipped, 0);
      assert.equal(json.records[0]?.id, "audit_restored_1");

      const list = (await (
        await fetch(`${base}/api/audits`, { headers: { authorization: TOKEN } })
      ).json()) as { id: string }[];
      assert.ok(list.some((row) => row.id === "audit_restored_1"));
    } finally {
      await close();
      clearAudits();
    }
  });

  it("reports a tampered record as skipped instead of storing it", async () => {
    const { base, close } = await serve();
    try {
      const tampered = record("audit_tampered_1");
      const entries = tampered.ledger as { digest: string }[];
      const last = entries[1];
      assert.ok(last);
      last.digest = "0".repeat(64);
      const res = await fetch(`${base}/api/audits/import`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body: exportDocument([tampered]),
      });
      assert.equal(res.status, 200);
      const json = (await res.json()) as {
        imported: number;
        skipped: number;
        records: { status: string; reason: string | null }[];
      };
      assert.equal(json.imported, 0);
      assert.equal(json.skipped, 1);
      assert.match(json.records[0]?.reason ?? "", /chain does not verify/);

      const list = (await (
        await fetch(`${base}/api/audits`, { headers: { authorization: TOKEN } })
      ).json()) as { id: string }[];
      assert.equal(
        list.some((row) => row.id === "audit_tampered_1"),
        false,
      );
    } finally {
      await close();
      clearAudits();
    }
  });

  it("keeps the stored copy when the file repeats an id already in the store", async () => {
    const { base, close } = await serve();
    try {
      const original = record("audit_dup_1");
      const first = await fetch(`${base}/api/audits/import`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body: exportDocument([original]),
      });
      assert.equal(first.status, 200);

      // A second copy with the same id but a different score, sealed properly:
      // the store must not have its evidence rewritten from the file.
      const ledger = new EvidenceLedger(KEY);
      ledger.add("audit.started", "https://example.com/", {});
      ledger.add("audit.finished", "https://example.com/", { score: 12 });
      const replacement = {
        ...record("audit_dup_1"),
        scorecard: { overall: 12, verdict: "fail" },
        ledger: ledger.list,
        seal: ledger.seal(),
      };
      const second = await fetch(`${base}/api/audits/import`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body: exportDocument([replacement]),
      });
      const json = (await second.json()) as {
        imported: number;
        skipped: number;
        records: { reason: string | null }[];
      };
      assert.equal(json.imported, 0);
      assert.equal(json.skipped, 1);
      assert.match(json.records[0]?.reason ?? "", /Already in the store/);

      const stored = (await (
        await fetch(`${base}/api/audits/audit_dup_1`, {
          headers: { authorization: TOKEN },
        })
      ).json()) as { scorecard: { overall: number } };
      assert.equal(stored.scorecard.overall, 87);
    } finally {
      await close();
      clearAudits();
    }
  });

  it("answers 400 and keeps what it read when the file breaks midway", async () => {
    const { base, close } = await serve();
    try {
      // Two records, cut inside the second one: the first is complete, so a
      // restorer who kept nothing would be discarding a record it had already
      // verified.
      const doc = exportDocument([
        record("audit_partial_1"),
        record("audit_partial_2"),
      ]);
      const firstLength = JSON.stringify(record("audit_partial_1")).length;
      const cutAt = doc.indexOf("{", doc.indexOf("records")) + firstLength + 40;
      const res = await fetch(`${base}/api/audits/import`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body: doc.slice(0, cutAt),
      });
      assert.equal(res.status, 400);
      const json = (await res.json()) as { imported: number; error: string };
      // The record before the break is in the store; the answer says so rather
      // than pretending the whole file failed.
      assert.equal(json.imported, 1);
      assert.match(json.error, /ended before the records list did/);
    } finally {
      await close();
      clearAudits();
    }
  });
});
