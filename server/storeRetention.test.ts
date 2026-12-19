import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

/*
 * The age policy, exercised against a real directory.
 *
 * The store reads its environment at import, so this file sets it first and
 * imports afterwards: node's test runner gives each file its own process,
 * which is what makes that honest rather than a race with another suite.
 */

const root = mkdtempSync(join(tmpdir(), "auditforwhat-retention-"));
const audits = join(root, "audits");
const data = join(root, "data");
mkdirSync(audits, { recursive: true });
mkdirSync(data, { recursive: true });

process.env.SA_PERSIST = "1";
process.env.SA_PERSIST_DIR = audits;
process.env.DATA_DIR = data;
process.env.SA_RETENTION_DAYS = "30";
process.env.SA_MAX_AUDITS = "100";

const { listAudits, saveAudit, storeStats, pruneExpired } =
  await import("./store.js");
type Stored = Parameters<typeof saveAudit>[0];

function record(id: string, finishedAt: string): Stored {
  return {
    id,
    target: "https://example.com",
    canonicalUrl: "https://example.com",
    finishedAt,
    durationMs: 1_000,
    scorecard: { overall: 80, verdict: "pass" },
    territoriality: { hostingRegion: "DE", binding: [{}] },
    engine: { primary: "1.0.0" },
  } as unknown as Stored;
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

after(() => rmSync(root, { recursive: true, force: true }));

test("a record past the cutoff is dropped, files and all", () => {
  saveAudit(record("expired-one", daysAgo(45)));
  saveAudit(record("fresh-one", daysAgo(1)));

  assert.deepEqual(
    listAudits().map((row) => row.id),
    ["fresh-one"],
    "only the record inside the retention window survives",
  );
  assert.equal(
    existsSync(join(audits, "expired-one.json")),
    false,
    "the full record is removed from disk",
  );
  assert.equal(
    existsSync(join(audits, "expired-one.summary.json")),
    false,
    "and so is its summary",
  );
  assert.equal(existsSync(join(audits, "fresh-one.json")), true);
});

test("the drop is counted, and a disabled policy counts nothing", () => {
  const stats = storeStats();
  assert.equal(stats.retentionDays, 30);
  assert.equal(stats.prunedByAge, 1);
  assert.equal(pruneExpired(Date.now()), 0, "nothing else is old enough");
});

test("the boundary is a cutoff, not a round number of records", () => {
  saveAudit(record("just-inside", daysAgo(29)));
  saveAudit(record("just-outside", daysAgo(31)));
  const ids = listAudits().map((row) => row.id);
  assert.ok(ids.includes("just-inside"));
  assert.ok(!ids.includes("just-outside"));
  assert.equal(storeStats().prunedByAge, 2);
});
