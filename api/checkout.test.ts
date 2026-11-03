import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import checkout from "./checkout";
import { sealOrderCode, CODE_TTL_MS } from "../server/orderCode";

/**
 * The page's disabled button is a courtesy; this handler is the rule.
 *
 * Every case below is a body that a browser would refuse to send — a form
 * edited by hand, a cached page from before the gate existed, or a script that
 * found the endpoint. The assertion is the same in each: no Stripe session is
 * created, and the refusal names what is missing.
 *
 * The last case is the one that proves the gate is passable: a correct code and
 * the approval box get the handler as far as Stripe, where this test stub has
 * no key — so a 500 that names STRIPE_SECRET_KEY is the pass mark.
 */
const SECRET = "test-secret-not-a-real-one";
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

function sealedChallenge(
  code = "123456",
  expiresAt = Date.now() + CODE_TTL_MS,
) {
  return sealOrderCode({ email: EMAIL, site: SITE, code, expiresAt }, SECRET);
}

describe("/api/checkout and the order gate", () => {
  const previous = {
    code: process.env.ORDER_CODE_SECRET,
    base: process.env.SITE_BASE,
  };
  before(() => {
    process.env.ORDER_CODE_SECRET = SECRET;
    /* The handler builds success_url before it touches Stripe, so a stub with
       no SITE_BASE would stop one step earlier than this test is about. */
    process.env.SITE_BASE = "https://example.test/codeforwhat";
    delete process.env.STRIPE_SECRET_KEY;
  });
  after(() => {
    if (previous.code === undefined) delete process.env.ORDER_CODE_SECRET;
    else process.env.ORDER_CODE_SECRET = previous.code;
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

  it("refuses an address on another domain", async () => {
    const result = await call({
      ...approved,
      email: "buyer@gmail.com",
      challenge: sealedChallenge(),
      code: "123456",
    });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /domain/i);
  });

  it("refuses an order with no approval, even with a correct code", async () => {
    const result = await call({
      site: SITE,
      email: EMAIL,
      consent: false,
      challenge: sealedChallenge(),
      code: "123456",
    });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /approval/i);
  });

  it("refuses an order whose terms were never accepted", async () => {
    const result = await call({
      ...approved,
      terms: false,
      challenge: sealedChallenge(),
      code: "123456",
    });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /terms/i);
  });

  it("refuses an order without the agreement that the audit starts at once", async () => {
    const result = await call({
      ...approved,
      withdrawal: false,
      challenge: sealedChallenge(),
      code: "123456",
    });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /withdrawal/i);
  });

  it("refuses a body that never asked for a code", async () => {
    const result = await call({ ...approved });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /code/i);
  });

  it("refuses six digits that are not the mailed ones", async () => {
    const result = await call({
      ...approved,
      challenge: sealedChallenge("123456"),
      code: "654321",
    });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /code/i);
  });

  it("refuses an envelope sealed for another site", async () => {
    const result = await call({
      ...approved,
      challenge: sealOrderCode(
        {
          email: EMAIL,
          site: "https://other.example.org/",
          code: "123456",
          expiresAt: Date.now() + CODE_TTL_MS,
        },
        SECRET,
      ),
      code: "123456",
    });
    assert.equal(result.status, 400);
    assert.match(String(result.payload?.error), /code/i);
  });

  it("refuses an expired code", async () => {
    const result = await call({
      ...approved,
      challenge: sealedChallenge("123456", Date.now() - 1000),
      code: "123456",
    });
    assert.equal(result.status, 400);
    assert.match(
      String(result.payload?.error),
      /expired|could not be checked/i,
    );
  });

  it("gets past the gate with a correct code, and stops only where the stub has no Stripe key", async () => {
    const result = await call({
      ...approved,
      challenge: sealedChallenge("123456"),
      code: "123 456",
      marketing: true,
    });
    assert.equal(result.status, 500);
    assert.match(String(result.payload?.error), /STRIPE_SECRET_KEY/);
  });

  it("takes a sector it knows and drops one it does not", async () => {
    /* Neither value is a reason to refuse: the sector shapes the dossier, and a
       typo in a chooser must not cost a sale the rest of the gate approved. Both
       calls reach the Stripe stub, which is the pass mark this test shares with
       the one above — only the metadata differs. */
    for (const sector of ["health", "crypto-broker"]) {
      const result = await call({
        ...approved,
        sector,
        challenge: sealedChallenge("123456"),
        code: "123456",
      });
      assert.equal(result.status, 500);
      assert.match(String(result.payload?.error), /STRIPE_SECRET_KEY/);
    }
  });
});
