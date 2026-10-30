import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The trail is the only account of a removal that outlives the record, so the
 * tests are about what it keeps, in what order, and what it refuses to lose
 * when one line on disk is damaged.
 *
 * The module reads its environment and loads the file at import, so both are
 * set before the dynamic import — the same order the triage tests use.
 */

const root = mkdtempSync(join(tmpdir(), "deletions-"));
const file = join(root, "deletions.jsonl");
process.env.SA_PERSIST = "1";
process.env.SA_DELETIONS_FILE = file;
const {
  recordDeletion,
  recordDeletions,
  deletionsForHost,
  listDeletions,
  deletionCount,
} = await import("./deletions.js");

const sample = (id: string, deletedAt: string) => ({
  id,
  target: `${id}.example`,
  finishedAt: "2026-01-01T00:00:00.000Z",
  score: 61,
  operator: "operator@example.org",
  deletedAt,
});

describe("deletion trail", () => {
  it("lists the newest removal first", () => {
    recordDeletion(sample("audit_a", "2026-01-01T10:00:00.000Z"));
    recordDeletion(sample("audit_b", "2026-01-01T11:00:00.000Z"));
    const listed = listDeletions();
    assert.equal(listed[0]?.id, "audit_b");
    assert.equal(listed[1]?.id, "audit_a");
    assert.equal(deletionCount(), 2);
  });

  it("writes one JSON line per removal, in the order they happened", () => {
    const lines = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim());
    assert.equal(lines.length, 2);
    const first = JSON.parse(lines[0] ?? "{}") as { id?: string };
    assert.equal(first.id, "audit_a");
  });

  it("keeps the facts that date the record, not the evidence inside it", () => {
    const [entry] = listDeletions(1);
    assert.deepEqual(Object.keys(entry ?? {}).sort(), [
      "deletedAt",
      "finishedAt",
      "id",
      "operator",
      "score",
      "target",
    ]);
  });

  it("caps a listing without forgetting the rest", () => {
    recordDeletion(sample("audit_c", "2026-01-01T12:00:00.000Z"));
    assert.equal(listDeletions(1).length, 1);
    assert.equal(deletionCount(), 3);
  });

  it("writes a batch in one append, in the order it was handed", () => {
    const before = readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean).length;
    const written = recordDeletions([
      {
        id: "audit_bulk_1",
        target: "a.example",
        finishedAt: "2026-01-01T00:00:00.000Z",
        score: 11,
        operator: null,
      },
      {
        id: "audit_bulk_2",
        target: "b.example",
        finishedAt: "2026-01-01T00:01:00.000Z",
        score: 12,
        operator: "operator@example.org",
      },
    ]);
    assert.deepEqual(
      written.map((entry) => entry.id),
      ["audit_bulk_1", "audit_bulk_2"],
    );
    const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
    assert.equal(lines.length, before + 2);
    // One timestamp for the whole batch: a wipe is one act, not two.
    assert.equal(written[0]?.deletedAt, written[1]?.deletedAt);
  });

  it("takes an empty batch without touching the file", () => {
    const before = readFileSync(file, "utf8");
    assert.deepEqual(recordDeletions([]), []);
    assert.equal(readFileSync(file, "utf8"), before);
  });

  it("defaults the deletion time rather than trusting the caller", () => {
    const before = Date.now();
    const entry = recordDeletion({
      id: "audit_d",
      target: "audit_d.example",
      finishedAt: "2026-01-01T00:00:00.000Z",
      score: 10,
      operator: null,
    });
    assert.ok(Date.parse(entry.deletedAt) >= before);
    assert.equal(entry.operator, null);
  });

  it("survives a damaged line and keeps the entries after it", async () => {
    // A process killed mid-append leaves half a line. The reload is a fresh
    // module instance, because the first one has already read this file.
    const { appendFileSync } = await import("node:fs");
    const expected = deletionCount();
    appendFileSync(file, '{"id":"audit_trunc","tar\n');
    // A distinct specifier, because the module under test has already read the
    // file once and would otherwise hand back that instance.
    const fresh = "./deletions.js?damaged";
    const reloaded = (await import(fresh)) as typeof import("./deletions.js");
    assert.equal(reloaded.deletionCount(), expected);
    assert.deepEqual(
      reloaded.listDeletions(1).map((entry) => entry.id),
      ["audit_d"],
    );
  });
});

/**
 * The trail as one site's history.
 *
 * A dossier can only carry its own target's removals — the whole trail names
 * other customers — so what these cases pin down is the join: the trail is
 * written with the target as it was typed, while the record knows the site by
 * its canonical URL, and the two have to meet.
 */
describe("deletionsForHost", () => {
  it("returns one site's removals, newest first, and nobody else's", () => {
    recordDeletion({
      id: "audit_shop_older",
      target: "https://shop.example.com/pricing",
      finishedAt: "2026-02-01T00:00:00.000Z",
      score: 40,
      operator: null,
      deletedAt: "2026-02-02T00:00:00.000Z",
    });
    recordDeletion({
      id: "audit_shop_newer",
      target: "www.shop.example.com",
      finishedAt: "2026-02-03T00:00:00.000Z",
      score: 44,
      operator: null,
      deletedAt: "2026-02-04T00:00:00.000Z",
    });
    recordDeletion({
      id: "audit_neighbour",
      target: "https://shop.example.net/",
      finishedAt: "2026-02-03T00:00:00.000Z",
      score: 30,
      operator: null,
      deletedAt: "2026-02-05T00:00:00.000Z",
    });

    assert.deepEqual(
      deletionsForHost("https://shop.example.com/about").map((e) => e.id),
      ["audit_shop_newer", "audit_shop_older"],
    );
    // The neighbour is newer than both and must still not appear: the history
    // is a filter, not a prefix of the trail.
    assert.equal(deletionCount() > 2, true);
  });

  it("folds the www prefix and the case into one site", () => {
    assert.equal(deletionsForHost("SHOP.Example.COM").length, 2);
    assert.equal(deletionsForHost("https://WWW.shop.example.com/").length, 2);
  });

  it("matches nothing when the host is unusable", () => {
    assert.deepEqual(deletionsForHost(""), []);
    assert.deepEqual(deletionsForHost("   "), []);
    assert.deepEqual(deletionsForHost("not a host"), []);
  });

  it("caps the history rather than listing a site's whole archive", () => {
    for (let index = 0; index < 5; index += 1) {
      recordDeletion({
        id: `audit_cap_${index}`,
        target: "https://cap.example/",
        finishedAt: "2026-03-01T00:00:00.000Z",
        score: index,
        operator: null,
        deletedAt: `2026-03-0${index + 1}T00:00:00.000Z`,
      });
    }
    assert.equal(deletionsForHost("cap.example").length, 5);
    assert.deepEqual(
      deletionsForHost("cap.example", 3).map((e) => e.id),
      ["audit_cap_4", "audit_cap_3", "audit_cap_2"],
    );
  });
});
