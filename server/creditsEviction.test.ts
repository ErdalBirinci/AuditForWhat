import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * What the ledger's cap is allowed to delete.
 *
 * The cap exists so the sidecar file stays readable at boot. It used to drop
 * the oldest line of either kind, and a purchase and the spend it paid for are
 * two lines: dropping the purchase while keeping the spend left that address
 * summing to -1 — a buyer shown a negative balance and refused an audit they
 * had bought. The cases below pin the two halves of the fix: a purchase
 * survives every trim, and no account is ever negative because of one.
 *
 * Persistence is off (SA_PERSIST=0) because these cases only need the map, and
 * writing a five-thousand-line file per insert would make the suite slow
 * without testing anything the credits tests do not already cover.
 */
process.env.SA_PERSIST = "0";
const {
  balanceOf,
  creditEntryCount,
  creditEntriesFor,
  creditLedgerStats,
  listCreditAccounts,
  recordCredit,
  resetCreditsForTests,
} = await import("./credits.js");

/** A date that sorts by index, so "oldest" means what each case says it means. */
function at(index: number): string {
  return new Date(Date.UTC(2024, 0, 1) + index * 1000).toISOString();
}

const CAP = 5000;

describe("the credit ledger's cap", () => {
  it("drops a spend rather than the purchase it was made from", () => {
    resetCreditsForTests();
    const buyer = "pack-buyer@example.com";
    recordCredit({
      id: "session:pack-a:purchase",
      email: buyer,
      delta: 5,
      reason: "purchase",
      sessionId: "pack-a",
      at: at(0),
    });
    recordCredit({
      id: "session:pack-a:spend",
      email: buyer,
      delta: -1,
      reason: "spend",
      sessionId: "pack-a",
      at: at(1),
    });
    assert.equal(balanceOf(buyer), 4);

    /* Fill to the cap with balanced filler accounts: a purchase and the spend
       it made, so no filler is negative before the trim. */
    for (let i = 0; i < (CAP - 2) / 2; i += 1) {
      const email = `filler${i}@example.com`;
      recordCredit({
        id: `session:filler-${i}:purchase`,
        email,
        delta: 1,
        reason: "purchase",
        sessionId: `filler-${i}`,
        at: at(10 + i * 2),
      });
      recordCredit({
        id: `session:filler-${i}:spend`,
        email,
        delta: -1,
        reason: "spend",
        sessionId: `filler-${i}`,
        at: at(11 + i * 2),
      });
    }
    assert.equal(creditEntryCount(), CAP);

    /* One more line has to make room. The oldest spend in the file is the one
       this buyer's pack made, at(1). */
    recordCredit({
      id: "session:newest:purchase",
      email: "newest@example.com",
      delta: 1,
      reason: "purchase",
      sessionId: "newest",
      at: at(999_999),
    });

    assert.equal(creditEntryCount(), CAP, "the trim did not make room");
    assert.equal(
      creditLedgerStats().trimmed,
      1,
      "the trim went uncounted, so the operator cannot see it happened",
    );
    assert.ok(
      creditEntriesFor(buyer, 10).some((entry) => entry.delta === 5),
      "the purchase was deleted and the spend that orphaned it was kept",
    );
    /* Not 4: the trim removed the spend this buyer had made, which can only
       raise a balance. What must never happen is a number below zero. */
    assert.equal(balanceOf(buyer), 5);
    for (const account of listCreditAccounts()) {
      assert.ok(
        account.balance >= 0,
        `${account.email} reads ${account.balance} after the trim`,
      );
    }
  });

  it("grows instead of deleting a paid line when every line is a purchase", () => {
    resetCreditsForTests();
    for (let i = 0; i < CAP; i += 1) {
      recordCredit({
        id: `session:owned-${i}:purchase`,
        email: `owned${i}@example.com`,
        delta: 1,
        reason: "purchase",
        sessionId: `owned-${i}`,
        at: at(i),
      });
    }
    assert.equal(creditEntryCount(), CAP);

    recordCredit({
      id: "session:late:purchase",
      email: "late@example.com",
      delta: 1,
      reason: "purchase",
      sessionId: "late",
      at: at(CAP + 1),
    });

    assert.equal(
      creditEntryCount(),
      CAP + 1,
      "a purchase was thrown away to keep the file at its old size",
    );
    assert.equal(
      balanceOf("owned0@example.com"),
      1,
      "the oldest purchase was deleted to make room for the newest",
    );
    assert.equal(balanceOf("late@example.com"), 1);
    /* A ledger of nothing but purchases deletes nothing, so the count stays
       zero while the file grows past the cap; both numbers have to be true. */
    assert.equal(
      creditLedgerStats().trimmed,
      0,
      "a ledger of purchases claims the cap deleted something",
    );
    assert.equal(creditLedgerStats().entries, CAP + 1);
    assert.equal(creditLedgerStats().maxEntries, CAP);
  });

  it("keeps trimming spends without ever driving an account negative", () => {
    resetCreditsForTests();
    const buyer = "repeat-buyer@example.com";
    recordCredit({
      id: "session:only:purchase",
      email: buyer,
      delta: 30,
      reason: "purchase",
      sessionId: "only",
      at: at(0),
    });

    /* Balanced filler orders — a purchase and the spend it made — keep the
       assertion below meaningful: a filler made of a bare spend would read -1
       before the cap was ever reached. The buyer holds enough credits to cover
       every spend written further down, which matters because these lines go
       straight into the ledger rather than through spendCredit's guard. */
    for (let i = 0; i < 2499; i += 1) {
      const email = `other${i}@example.com`;
      recordCredit({
        id: `session:other-${i}:purchase`,
        email,
        delta: 1,
        reason: "purchase",
        sessionId: `other-${i}`,
        at: at(10 + i * 2),
      });
      recordCredit({
        id: `session:other-${i}:spend`,
        email,
        delta: -1,
        reason: "spend",
        sessionId: `other-${i}`,
        at: at(11 + i * 2),
      });
    }
    recordCredit({
      id: "session:late:purchase",
      email: "late@example.com",
      delta: 1,
      reason: "purchase",
      sessionId: "late",
      at: at(5000),
    });
    assert.equal(creditEntryCount(), CAP);

    for (let i = 0; i < 25; i += 1) {
      recordCredit({
        id: `session:extra-${i}:spend`,
        email: buyer,
        delta: -1,
        reason: "spend",
        sessionId: `extra-${i}`,
        at: at(20_000 + i),
      });
    }

    assert.equal(creditEntryCount(), CAP, "the cap stopped holding");
    assert.equal(
      creditLedgerStats().trimmed,
      25,
      "the count does not match the trims this case made",
    );
    assert.ok(
      creditEntriesFor(buyer, 40).some((entry) => entry.delta === 30),
      "the purchase was trimmed",
    );
    for (const account of listCreditAccounts()) {
      assert.ok(
        account.balance >= 0,
        `${account.email} reads ${account.balance}`,
      );
    }
  });
});
