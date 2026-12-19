import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import checkout from "./checkout";

/**
 * The page's disabled button is a courtesy; this handler is the rule.
 *
 * Every case below is a body that a browser would refuse to send — a form
 * edited by hand, a cached page from before the gate existed, or a script that
 * found the endpoint. The assertion is the same in each: no Stripe session is
 * created, and the refusal names what is missing.
 *
 * Two expectations changed with the shop's rule. An address on another domain
 * is no longer refused, and no code is mailed, so the only things between a
 * body and Stripe are the approval and the two contract boxes. The last case
 * proves the gate is passable: those three arrive, and the handler gets as far
 * as Stripe, where this test stub has no key — so a 500 that names
 * STRIPE_SECRET_KEY is the pass mark.
 */
const SITE = "https://shop.example.com/";
const EMAIL = "buyer@example.com";

type Captured = {
  status: number;
  payload: { error?: string; url?: string } | null;
};

async function call(body: unknown): Promise<Captured> {
  const captured: Captured = { status: 0, payload: null };
  const res = {
    status(code: number) {
      captured.status = code;
      return res;
    },
    json(payload: unknown) {
      captured.payload = payload as Captured["payload"];
    },
    setHeader() {
      /* CORS is not what this test is about. */
    },
    end() {
      /* OPTIONS only. */
    },
  };
  await checkout({ method: "POST", body, headers: {} } as never, res as never);
  return captured;
}

describe("/api/checkout and the order gate", () => {
  const previous = { base: process.env.SITE_BASE };
  before(() => {
    /* The handler builds success_url before it touches Stripe, so a stub with
       no SITE_BASE would stop one step earlier than this test is about. */
    process.env.SITE_BASE = "https://example.test/AuditForWhat";
    delete process.env.STRIPE_SECRET_KEY;
  });
  after(() => {
    if (previous.base === undefined) delete process.env.SITE_BASE;
    else process.env.SITE_BASE = previous.base;
  });

  const approved = {
    site: SITE,
    email: EMAIL,
    consent: true,
    terms: true,
    withdrawal: true,
  };

  it("refuses an order with no approval", async () => {
    const result = await call({ ...approved, consent: false });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /approval/i);
  });

  it("refuses an order whose terms were never accepted", async () => {
    const result = await call({ ...approved, terms: false });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /terms/i);
  });

  it("refuses an order without the agreement that the audit starts at once", async () => {
    const result = await call({ ...approved, withdrawal: false });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /withdrawal/i);
  });

  it("refuses a site address it cannot read", async () => {
    const result = await call({ ...approved, site: "" });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /website/i);
  });

  it("takes the report address the buyer names, on any domain", async () => {
    /* The rule that an inbox had to sit on the audited site's domain is gone.
       A stranger's address is a sale, not a refusal: this one reaches Stripe. */
    const result = await call({ ...approved, email: "someone@gmail.com" });
    assert.equal(result.status, 500);
    assert.match(String(result.payload?.error), /STRIPE_SECRET_KEY/);
  });

  it("gets past the gate with the three approvals, and stops only where the stub has no Stripe key", async () => {
    const result = await call({ ...approved, marketing: true });
    assert.equal(result.status, 500);
    assert.match(String(result.payload?.error), /STRIPE_SECRET_KEY/);
  });

  it("takes a sector it knows and drops one it does not", async () => {
    /* Neither value is a reason to refuse: the sector shapes the dossier, and a
       typo in a chooser must not cost a sale the rest of the gate approved. Both
       calls reach the Stripe stub, which is the pass mark this test shares with
       the one above — only the metadata differs. */
    for (const sector of ["health", "crypto-broker"]) {
      const result = await call({ ...approved, sector });
      assert.equal(result.status, 500);
      assert.match(String(result.payload?.error), /STRIPE_SECRET_KEY/);
    }
  });
});
