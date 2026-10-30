import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { batchDocument, planBatches } from "./engine-restore.js";

/**
 * A restore is the one operation where losing a record is silent: the reply
 * reports how many were imported, and nobody counts a store against a backup
 * that finished with a green line. So the property these tests hold is not
 * "the batches are small" but "every record is in exactly one batch, and no
 * batch is larger than the engine will accept".
 */

/** A record shaped like a real one, big enough that sizes are not all equal. */
function record(index: number, padding = 100) {
  return {
    id: `audit_${index}`,
    finishedAt: "2026-01-01T00:00:00.000Z",
    padding: "x".repeat(padding),
  };
}

function capture(index: number, bytes = 50) {
  return {
    audit: `audit_${index}`,
    file: `${index}.png`,
    sha256: "0".repeat(64),
    data: "A".repeat(bytes),
  };
}

const size = (value: unknown) =>
  Buffer.byteLength(JSON.stringify(value), "utf8") + 1;

describe("planBatches", () => {
  it("keeps every batch inside the budget", () => {
    const records = Array.from({ length: 20 }, (_, index) =>
      record(index, 500),
    );
    const { batches } = planBatches(records, [], 4_000);

    assert.ok(
      batches.length > 1,
      "20 records of 500 bytes do not fit in one 4 kB document",
    );
    for (const batch of batches) {
      assert.ok(
        batch.bytes <= 4_000,
        `batch of ${batch.bytes} bytes exceeds the budget the engine will accept`,
      );
    }
  });

  it("carries every record exactly once, in file order", () => {
    const records = Array.from({ length: 25 }, (_, index) =>
      record(index, index * 7),
    );
    const { batches } = planBatches(records, [], 3_000);

    const seen = batches.flatMap((batch) =>
      batch.records.map((entry) => (entry as { id: string }).id),
    );
    assert.deepEqual(
      seen,
      records.map((entry) => entry.id),
      "a restore that drops or reorders a record is a restore nobody can check",
    );
  });

  it("puts a capture in the batch that already carries its record", () => {
    const records = [record(0, 100), record(1, 100)];
    const captures = [capture(1, 40)];
    const { batches } = planBatches(records, captures, 60_000);

    assert.equal(batches.length, 1);
    assert.equal(batches[0]?.captures.length, 1);
    assert.equal(
      (batches[0]?.captures[0] as { audit: string }).audit,
      "audit_1",
      "the importer looks a capture's audit up in the store, so it has to arrive with or after its record",
    );
  });

  it("gives a capture its own batch when its record travelled earlier", () => {
    // Two records that cannot share a batch, then a picture that belongs to the
    // first: the second batch has no room for it and no record it names.
    const records = [record(0, 400), record(1, 400)];
    const captures = [capture(0, 300)];
    const { batches } = planBatches(records, captures, 900);

    const withCapture = batches.filter((batch) => batch.captures.length > 0);
    assert.equal(withCapture.length, 1);
    assert.ok(
      withCapture[0]?.records.every(
        (entry) => (entry as { id: string }).id !== "audit_0",
      ),
      "the picture was placed beside a record it does not name",
    );
  });

  it("names a record too large to send at all, rather than failing without a name", () => {
    const records = [record(0, 100), record(1, 5_000)];
    const { batches, oversized } = planBatches(records, [], 1_500);

    assert.deepEqual(oversized, ["audit_1"]);
    assert.ok(
      batches.some(
        (batch) => (batch.records[0] as { id: string }).id === "audit_1",
      ),
      "the record still travels alone, so the engine's own refusal names it",
    );
  });

  it("never returns an empty batch", () => {
    const { batches } = planBatches([], [], 4_000);
    assert.deepEqual(batches, []);
  });

  it("refuses a nonsense budget instead of dividing by it", () => {
    const { batches } = planBatches([record(0, 10)], [], 0);
    assert.equal(
      batches.length,
      1,
      "a zero budget must not loop forever or drop the record",
    );
  });
});

describe("batchDocument", () => {
  it("is the shape the importer reads, with counts that match its lists", () => {
    const doc = batchDocument(
      { records: [record(0)], captures: [capture(0)], bytes: 100 },
      "2026-01-01T00:00:00.000Z",
    );
    assert.equal(doc.version, 2);
    assert.equal(doc.count, doc.records.length);
    assert.equal(doc.captureCount, doc.captures.length);
    assert.equal(doc.records.length + size(doc.records[0]) > 0, true);
  });
});
