import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The ledger behind "one credit is one audit".
 *
 * The cases that matter are the ones Stripe cannot check for this shop: a
 * delivery retried twice must not credit a pack twice, an audit bought in the
 * same session must spend exactly one credit, and a credit that is not there
 * must not be spent — a balance below zero would be the ledger quietly selling
 * an audit nobody paid for.
 *
 * Environment and file are set before the dynamic import, because the module
 * reads both at load: the same order the order-language tests use.
 */

const root = mkdtempSync(join(tmpdir(), "credits-"));
const file = join(root, "credits.json");
process.env.SA_PERSIST = "1";
process.env.SA_CREDITS_FILE = file;
const {
  balanceOf,
  creditEntries,
  listCreditAccounts,
  purchaseCredits,
  resetCreditsForTests,
  spendCredit,
} = await import("./credits.js");

const EMAIL = "buyer@example.com";

describe("the credit ledger", () => {
  it("adds a pack and spends one credit on the audit it bought", () => {
    resetCreditsForTests();
    const outcome = purchaseCredits({
      sessionId: "cs_test_1",
      email: EMAIL,
      credits: 5,
      site: "https://shop.example.com/",
    });
    assert.ok(outcome);
    assert.equal(outcome.purchased.delta, 5);
    assert.equal(outcome.spent?.delta, -1);
    assert.equal(balanceOf(EMAIL), 4);
  });

  it("does not credit a pack twice when Stripe retries the delivery", () => {
    resetCreditsForTests();
    for (let i = 0; i < 3; i += 1) {
      purchaseCredits({
        sessionId: "cs_test_2",
        email: EMAIL,
        credits: 10,
      });
    }
    assert.equal(balanceOf(EMAIL), 9);
    assert.equal(creditEntries().length, 2);
  });

  it("adds up several orders for one address", () => {
    resetCreditsForTests();
    purchaseCredits({ sessionId: "cs_a", email: EMAIL, credits: 1 });
    purchaseCredits({ sessionId: "cs_b", email: EMAIL, credits: 5 });
    assert.equal(balanceOf(EMAIL), 4);
    assert.equal(EMAIL.toUpperCase(), "BUYER@EXAMPLE.COM");
    assert.equal(balanceOf("BUYER@Example.com"), 4, "one mailbox, one balance");
  });

  it("refuses to spend a credit that is not there", () => {
    resetCreditsForTests();
    assert.equal(
      spendCredit({ sessionId: "cs_unpaid", email: "nobody@example.com" }),
      null,
    );
    assert.equal(balanceOf("nobody@example.com"), 0);
  });

  it("groups the lines into one account per address", () => {
    resetCreditsForTests();
    purchaseCredits({ sessionId: "cs_c", email: EMAIL, credits: 10 });
    purchaseCredits({
      sessionId: "cs_d",
      email: "other@example.org",
      credits: 1,
    });
    const accounts = listCreditAccounts();
    assert.equal(accounts.length, 2);
    assert.equal(accounts[0]?.email, EMAIL);
    assert.equal(accounts[0]?.balance, 9);
    assert.equal(accounts[0]?.purchased, 10);
    assert.equal(accounts[0]?.spent, 1);
    assert.equal(accounts[1]?.balance, 0);
  });

  it("keeps both lines on disk, so a restart does not forget them", () => {
    resetCreditsForTests();
    purchaseCredits({ sessionId: "cs_e", email: EMAIL, credits: 5 });
    const saved = JSON.parse(readFileSync(file, "utf8")) as {
      entries: { delta: number; reason: string }[];
    };
    assert.equal(saved.entries.length, 2);
    assert.deepEqual(saved.entries.map((entry) => entry.reason).sort(), [
      "purchase",
      "spend",
    ]);
  });

  it("refuses a line it cannot attribute", () => {
    resetCreditsForTests();
    assert.equal(
      purchaseCredits({ sessionId: "cs_f", email: "", credits: 5 }),
      null,
    );
    assert.equal(
      purchaseCredits({ sessionId: "", email: EMAIL, credits: 5 }),
      null,
    );
    assert.equal(
      purchaseCredits({ sessionId: "cs_g", email: EMAIL, credits: 0 }),
      null,
    );
  });
});
