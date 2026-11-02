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
 * that matters is therefore the first one: not 401. What comes next is
 * configuration (a missing key is a 500 that names it), and that is a different
 * failure from being locked out.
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
      assert.equal(res.status, 500);
      const body = (await res.json()) as { error?: string };
      // Whichever variable this environment is missing, the answer names it.
      // "Internal error." is what the same request used to produce.
      assert.match(body.error ?? "", /SITE_BASE|STRIPE_SECRET_KEY/);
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
