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

const {
  streamExportRecords,
  checkRestoredRecord,
  checkRestoredCapture,
  MAX_IMPORT_RECORDS,
} = await import("./importExport.js");
const { EvidenceLedger, sha256 } = await import("./engine/ledger.js");
const { serve } = await import("./testkit");
const { clearAudits } = await import("./store.js");

const TOKEN = "Bearer test-operator-token";
const KEY = "test-operator-key-material";

/** An export document in the shape `/api/audits/export` writes it. */
function exportDocument(records: unknown[], captures: unknown[] = []): string {
  return (
    `{"version":${captures.length > 0 ? 2 : 1},"exportedAt":"2026-10-28T10:00:00.000Z",` +
    `"engine":"test","records":[${records.map((r) => JSON.stringify(r)).join(",")}],` +
    `"captures":[${captures.map((c) => JSON.stringify(c)).join(",")}],` +
    `"count":${records.length},"captureCount":${captures.length}}`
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

  it("hands over the pictures in the document's second list", async () => {
    const doc = exportDocument(
      [record("audit_a")],
      [
        { audit: "audit_a", file: "000-aaaaaaaa.png", data: "AAAA" },
        { audit: "audit_a", file: "001-bbbbbbbb.png", data: "BBBB" },
      ],
    );
    const records: string[] = [];
    const captures: string[] = [];
    const result = await streamExportRecords(
      characters(doc, 7),
      (value) => records.push((value as { id: string }).id),
      { onCapture: (value) => captures.push((value as { file: string }).file) },
    );
    assert.deepEqual(records, ["audit_a"]);
    assert.deepEqual(captures, ["000-aaaaaaaa.png", "001-bbbbbbbb.png"]);
    assert.equal(result.captures, 2);
    assert.equal(result.seen, 1);
  });

  it("reads a version 1 file, which carries no pictures at all", async () => {
    // Backups taken before the pictures travelled have to keep working: the
    // engine that reads them is the one that is already deployed.
    const doc =
      '{"version":1,"exportedAt":"2026-10-28T10:00:00.000Z","engine":"test",' +
      `"records":[${JSON.stringify(record("audit_v1"))}],"count":1}`;
    let handed = 0;
    const result = await streamExportRecords(characters(doc, 11), () => {
      handed += 1;
    });
    assert.equal(handed, 1);
    assert.equal(result.captures, 0);
  });

  it("refuses a document that lists pictures before its records", async () => {
    const doc =
      '{"version":2,"captures":[],"records":[],"count":0,"captureCount":0}';
    await assert.rejects(
      streamExportRecords(characters(doc, 9), () => {}),
      /pictures before its records/,
    );
  });

  it("stops at the picture cap instead of reading an unbounded list", async () => {
    const doc = exportDocument(
      [record("audit_a")],
      [
        { audit: "audit_a", file: "000-aaaaaaaa.png", data: "AAAA" },
        { audit: "audit_a", file: "001-bbbbbbbb.png", data: "BBBB" },
      ],
    );
    let filed = 0;
    await assert.rejects(
      streamExportRecords(characters(doc, 12), () => {}, {
        maxCaptures: 1,
        onCapture: () => {
          filed += 1;
        },
      }),
      /more than 1 pictures/,
    );
    assert.equal(filed, 1);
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

/** Bytes that stand in for a PNG: the checks here are about digests, not
 *  image formats, and a real screenshot would only make the test slower. */
const SHOT = Buffer.from("89504e470d0a1a0a-page-as-bytes", "utf8");
const SHOT_FILE = "000-aaaaaaaa.png";

/** A record whose first page names one capture, with its digest. */
function recordNamingCapture(
  id = "audit_a",
  file = SHOT_FILE,
  bytes = SHOT,
): Record<string, unknown> {
  return record(id, {
    body: {
      crawl: {
        pages: [
          {
            url: "https://example.com/",
            captures: [{ file, source: "crawl", sha256: sha256(bytes) }],
          },
        ],
      },
    },
  });
}

/** A picture entry as the export writes it. */
function captureEntry(
  overrides: Record<string, unknown> = {},
  bytes = SHOT,
): Record<string, unknown> {
  return {
    audit: "audit_a",
    file: SHOT_FILE,
    sha256: sha256(bytes),
    data: bytes.toString("base64"),
    ...overrides,
  };
}

describe("verifying a restored picture", () => {
  it("accepts a picture the record names, with the bytes it declares", () => {
    const check = checkRestoredCapture(
      captureEntry(),
      recordNamingCapture() as never,
    );
    assert.equal(check.ok, true);
    assert.equal(check.file, SHOT_FILE);
    assert.equal(check.reason, null);
    assert.equal(check.bytes?.toString("base64"), SHOT.toString("base64"));
  });

  it("refuses a picture whose bytes do not hash to what the sealed record names", () => {
    // The seal covers the record, and the record carries the digest; so a
    // swapped screenshot fails here without the seal having to cover images.
    const doctored = Buffer.from("a different page entirely", "utf8");
    const check = checkRestoredCapture(
      captureEntry({}, doctored),
      recordNamingCapture() as never,
    );
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /altered after it was captured/);
  });

  it("refuses a picture the record does not name", () => {
    const check = checkRestoredCapture(
      captureEntry({ file: "001-bbbbbbbb.png" }),
      recordNamingCapture() as never,
    );
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /does not name this picture/);
  });

  it("refuses a picture whose audit is not in the store", () => {
    const check = checkRestoredCapture(captureEntry(), undefined);
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /nothing to belong to/);
  });

  it("refuses a file name that would write outside the capture directory", () => {
    const check = checkRestoredCapture(
      captureEntry({ file: "../../operator.key" }),
      recordNamingCapture() as never,
    );
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /not one this store writes/);
  });

  it("refuses a picture that carries no bytes", () => {
    const check = checkRestoredCapture(
      captureEntry({ data: "" }),
      recordNamingCapture() as never,
    );
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /carries no bytes/);
  });

  it("refuses an entry whose own digest disagrees with its bytes", () => {
    const check = checkRestoredCapture(
      captureEntry({ sha256: "f".repeat(64) }),
      recordNamingCapture() as never,
    );
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /altered in transit/);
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

  it("refuses to file pictures when this engine keeps none, and says so", async () => {
    // SA_PERSIST=0: the records are still restorable in memory, but a capture
    // has nowhere to go. Counting it as restored would be a lie the report
    // would then repeat.
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/import`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body: exportDocument(
          [recordNamingCapture("audit_pics_off")],
          [captureEntry({ audit: "audit_pics_off" })],
        ),
      });
      assert.equal(res.status, 200);
      const json = (await res.json()) as {
        imported: number;
        captures: {
          written: number;
          refused: number;
          refusedRows: { reason: string }[];
        };
      };
      assert.equal(json.imported, 1);
      assert.equal(json.captures.written, 0);
      assert.equal(json.captures.refused, 1);
      assert.match(
        json.captures.refusedRows[0]?.reason ?? "",
        /persistence is off/,
      );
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
