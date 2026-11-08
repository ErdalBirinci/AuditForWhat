import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The credit panel's two promises, from the browser's side.
 *
 * The first is that one audit costs one credit however the request arrives: a
 * form delivered twice — a double click, a retried fetch, a flaky mobile
 * network — must not spend two. The route used to mint a fresh ledger id per
 * delivery, so a retry was a second order and the panel's balance dropped by
 * two for one audit.
 *
 * The second is that the sign-in answer already carries the history the panel
 * draws. It answered with a balance and no lines, so a buyer who had just
 * proved the address saw an empty ledger until a reload asked `/me`.
 *
 * Environment and file are set before the dynamic imports, because the ledger
 * and the sign-in codes both read them at load — the order credits.test.ts
 * uses. `testkit` is imported the same way: it pulls in the route table, which
 * pulls the ledger in.
 */
const root = mkdtempSync(join(tmpdir(), "credit-order-"));
process.env.SA_PERSIST = "1";
process.env.SA_CREDITS_FILE = join(root, "credits.json");
process.env.SA_BUYER_SECRET = "credit-order-test-secret-0123456789";
delete process.env.RESEND_API_KEY;

const { balanceOf, creditEntryCount, purchaseCredits, resetCreditsForTests } =
  await import("./credits.js");
const { issueCode, issueSession } = await import("./buyerAccess.js");
const { serve } = await import("./testkit.js");

const EMAIL = "credit-buyer@example.com";
/** The three approvals the route requires; a credit does not arrive with one. */
const APPROVALS = { consent: true, terms: true, withdrawal: true };

function place(
  base: string,
  token: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetch(`${base}/api/credits/order`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

describe("a credit order", () => {
  it("spends one credit when the same request is delivered twice", async () => {
    resetCreditsForTests();
    purchaseCredits({
      sessionId: "cs_credit_order_1",
      email: EMAIL,
      credits: 3,
    });
    // The pack is three and the audit it bought spends one: two left.
    assert.equal(balanceOf(EMAIL), 2);

    const token = issueSession(EMAIL)?.token;
    assert.ok(token);
    const { base, close } = await serve();
    try {
      const body = {
        site: "example.com",
        ...APPROVALS,
        idempotencyKey: "order-key-1234567890",
      };

      const first = await place(base, token, body);
      assert.equal(first.status, 201);
      const firstBody = (await first.json()) as {
        order?: { id: string };
        balance?: number;
      };
      assert.ok(firstBody.order?.id);
      assert.equal(firstBody.balance, 1);

      const second = await place(base, token, body);
      assert.equal(second.status, 200, "a retry is not a second order");
      const secondBody = (await second.json()) as {
        order?: { id: string };
        balance?: number;
        repeated?: boolean;
      };
      assert.equal(secondBody.order?.id, firstBody.order?.id);
      assert.equal(
        secondBody.balance,
        1,
        "the retry spent a credit the buyer did not buy",
      );
      assert.equal(secondBody.repeated, true);
      assert.equal(balanceOf(EMAIL), 1);
    } finally {
      await close();
    }
  });

  it("answers a retry with the order even after it spent the last credit", async () => {
    resetCreditsForTests();
    purchaseCredits({
      sessionId: "cs_credit_order_2",
      email: EMAIL,
      credits: 2,
    });
    assert.equal(balanceOf(EMAIL), 1);

    const token = issueSession(EMAIL)?.token;
    assert.ok(token);
    const { base, close } = await serve();
    try {
      const body = {
        site: "example.com",
        ...APPROVALS,
        idempotencyKey: "order-key-last-credit",
      };

      const first = await place(base, token, body);
      assert.equal(first.status, 201);
      assert.equal(balanceOf(EMAIL), 0);

      /* With the idempotency check after the balance check this answered 402
         to a buyer whose order had in fact been taken. */
      const second = await place(base, token, body);
      assert.equal(second.status, 200);
      const secondBody = (await second.json()) as { balance?: number };
      assert.equal(secondBody.balance, 0);
      assert.equal(balanceOf(EMAIL), 0);
    } finally {
      await close();
    }
  });

  it("signs a buyer in with the history the panel draws", async () => {
    resetCreditsForTests();
    purchaseCredits({
      sessionId: "cs_credit_order_3",
      email: EMAIL,
      credits: 3,
    });
    const issued = issueCode(EMAIL);
    assert.ok(issued);

    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/credits/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: EMAIL, code: issued.code }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        token?: string;
        balance?: number;
        entries?: { delta?: number; site?: string }[];
      };
      assert.ok(body.token, "no token came back");
      assert.ok(Array.isArray(body.entries), "the answer carried no history");
      assert.equal(body.balance, 2);
      assert.ok(
        (body.entries ?? []).length >= 2,
        "the purchase and the spend it made are both missing",
      );
      assert.ok(
        (body.entries ?? []).some((entry) => entry.delta === 3),
        "the pack the buyer paid for is not in the list",
      );
    } finally {
      await close();
    }
  });

  it("puts the ledger's size and its trims where the operator already looks", async () => {
    resetCreditsForTests();
    purchaseCredits({
      sessionId: "cs_credit_order_4",
      email: EMAIL,
      credits: 3,
    });

    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/health`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        credits?: { entries?: number; maxEntries?: number; trimmed?: number };
      };
      assert.ok(body.credits, "health did not report the credit ledger");
      assert.equal(
        body.credits.entries,
        creditEntryCount(),
        "the size health reports is not the ledger's own size",
      );
      assert.equal(body.credits.maxEntries, 5000);
      assert.equal(body.credits.trimmed, 0);
    } finally {
      await close();
    }
  });
});
