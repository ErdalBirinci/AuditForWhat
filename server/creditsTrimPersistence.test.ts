import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The trim count has to outlive the process that made it.
 *
 * The count exists so an operator can be told the cap has started deleting
 * spend lines, and that alert is asked for by a workflow that reads
 * `/api/health` long after the trim — possibly after a deploy, a rollback or a
 * restart replaced the process. A counter kept only in memory would answer zero
 * on that next boot, which reads as "nothing was ever deleted" and is the one
 * wrong answer an alert must not give.
 *
 * The file is seeded before the import because the module loads it at import
 * time, the order credits.test.ts uses.
 */
const root = mkdtempSync(join(tmpdir(), "credits-trim-"));
const file = join(root, "credits.json");
process.env.SA_PERSIST = "1";
process.env.SA_CREDITS_FILE = file;
writeFileSync(
  file,
  JSON.stringify({
    entries: [
      {
        id: "session:seed:purchase",
        at: "2024-01-01T00:00:00.000Z",
        email: "seed@example.com",
        delta: 1,
        reason: "purchase",
        site: "",
        sessionId: "seed",
      },
    ],
    trimmed: 7,
  }),
);

const { creditLedgerStats, recordCredit, resetCreditsForTests } =
  await import("./credits.js");

describe("the ledger's trim count", () => {
  it("survives a restart, because the alert reads it after one", () => {
    assert.equal(
      creditLedgerStats().trimmed,
      7,
      "a fresh process forgot the trims the file records",
    );
    assert.equal(creditLedgerStats().entries, 1);
    assert.equal(creditLedgerStats().maxEntries, 5000);
  });

  it("is written back with every line, not only when it changes", () => {
    recordCredit({
      id: "session:next:purchase",
      email: "next@example.com",
      delta: 1,
      reason: "purchase",
      sessionId: "next",
    });

    const saved = JSON.parse(readFileSync(file, "utf8")) as {
      entries?: unknown[];
      trimmed?: number;
    };
    assert.equal(saved.trimmed, 7, "the count was dropped from the file");
    assert.equal(saved.entries?.length, 2);
  });

  it("starts from zero when the file carries no count", () => {
    resetCreditsForTests();
    assert.equal(creditLedgerStats().trimmed, 0);
    const saved = JSON.parse(readFileSync(file, "utf8")) as {
      trimmed?: number;
    };
    assert.equal(saved.trimmed, 0);
  });
});
