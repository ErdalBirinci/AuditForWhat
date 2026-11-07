import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { serve } from "./testkit.js";

/**
 * The buy button, from the browser's side.
 *
 * These two routes were written for a separate serverless host and, when the
 * engine's origin became the one the sales page is built with, the global
 * operator guard started answering 401 to every customer — so the primary call
 * to action on a page that sells an audit could not take money. The assertion
 * that matters is therefore the first one: not 401. What comes next is the
 * order gate — an approval box and two contract boxes — and after that,
 * configuration (a missing key is a 500 that names it). Each is a different
 * failure from being locked out, which is the one this test exists to rule out.
 */
describe("the order endpoints", () => {
  const configured = Boolean(process.env.STRIPE_SECRET_KEY?.trim());

  it("lets a customer reach checkout without an operator token", async (t) => {
    if (configured) {
      // A real key would open a real Stripe session; that is not a test.
      t.skip("STRIPE_SECRET_KEY is set in this environment");
      return;
    }
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          site: "example.com",
          email: "buyer@example.com",
        }),
      });
      assert.notEqual(
        res.status,
        401,
        "the operator guard is in front of the buy button",
      );
      /* The gate answers next, and it answers 400 rather than 401: the body
         above carries no approval, so the handler refuses it before it reaches
         Stripe. That is still the proof this test is for —
         the request reached the handler instead of the operator guard — and the
         message says what the buyer has to supply. */
      assert.equal(res.status, 400);
      const body = (await res.json()) as { error?: string };
      assert.match(body.error ?? "", /approval/);
    } finally {
      await close();
    }
  });

  it("lets a report go to an address on another domain", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          site: "example.com",
          email: "buyer@gmail.com",
          consent: true,
          terms: true,
          withdrawal: true,
        }),
      });
      /* Nothing pairs the inbox with the site any more, so this address must
         not be refused on the way in. The handler speaks next — an approval,
         a configuration error or Stripe itself — and any of those is the
         handler; 401 is the guard and a domain complaint is the old rule. */
      assert.notEqual(res.status, 401, "the operator guard is in front of it");
      const body = (await res.json()) as { error?: string };
      assert.doesNotMatch(body.error ?? "", /domain/i);
    } finally {
      await close();
    }
  });

  it("refuses an address it cannot audit before it reaches the payment provider", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          site: "not a site",
          email: "buyer@example.com",
        }),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as { error?: string };
      assert.match(body.error ?? "", /valid website address/i);
    } finally {
      await close();
    }
  });

  it("accepts Stripe's webhook without a token and rejects an unsigned body", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: "evt_test",
          type: "checkout.session.completed",
        }),
      });
      assert.notEqual(res.status, 401);
      // No signature header, so the only honest answer is a refusal — and a
      // refusal here must not be a 2xx, or Stripe stops retrying a real event.
      assert.ok(res.status >= 400, `expected a refusal, got ${res.status}`);
    } finally {
      await close();
    }
  });
});
