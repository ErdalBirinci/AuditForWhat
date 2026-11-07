import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  forgetBuyerAccessForTests,
  issueCode,
  issueSession,
  readSession,
  sendSignInCode,
  verifyCode,
} from "./buyerAccess.js";

/**
 * The way back into credits that were already paid for.
 *
 * The cases here are the ones a stolen address would find: a code that keeps
 * working after it was used, a code that can be guessed, a code that never
 * expires, a token whose address can be edited, and a token that outlives its
 * hour. Each of those is a credit somebody else bought.
 */

const EMAIL = "buyer@example.com";

describe("buyer access", () => {
  it("signs in once with the code it mailed", () => {
    forgetBuyerAccessForTests();
    const issued = issueCode(EMAIL);
    assert.ok(issued);
    assert.match(issued.code, /^\d{6}$/);

    assert.equal(verifyCode(EMAIL, issued.code), EMAIL);
    assert.equal(
      verifyCode(EMAIL, issued.code),
      null,
      "a used code is a second way in",
    );
  });

  it("refuses a code that was never issued for the address", () => {
    forgetBuyerAccessForTests();
    const issued = issueCode(EMAIL);
    assert.ok(issued);
    const wrong = issued.code === "000000" ? "111111" : "000000";
    assert.equal(verifyCode(EMAIL, wrong), null);
    assert.equal(verifyCode("other@example.com", issued.code), null);
  });

  it("stops accepting guesses after five attempts", () => {
    forgetBuyerAccessForTests();
    const issued = issueCode(EMAIL);
    assert.ok(issued);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal(verifyCode(EMAIL, "999999"), null);
    }
    assert.equal(
      verifyCode(EMAIL, issued.code),
      null,
      "the code survived five wrong guesses",
    );
  });

  it("refuses a code past its ten minutes", () => {
    forgetBuyerAccessForTests();
    const issued = issueCode(EMAIL, -1);
    assert.ok(issued);
    assert.equal(verifyCode(EMAIL, issued.code), null);
  });

  it("does not mail a second code inside the minute", () => {
    forgetBuyerAccessForTests();
    assert.ok(issueCode(EMAIL));
    assert.equal(issueCode(EMAIL), null);
    assert.ok(issueCode("another@example.com"));
  });

  it("reads back the address its own token carries", () => {
    forgetBuyerAccessForTests();
    const session = issueSession("Buyer@Example.com");
    assert.ok(session);
    assert.deepEqual(readSession(session.token), {
      email: EMAIL,
      expiresAt: session.expiresAt,
    });
  });

  it("refuses a token whose address was edited", () => {
    const session = issueSession(EMAIL);
    assert.ok(session);
    const [payload, signature] = session.token.split(".");
    assert.ok(payload && signature);
    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { email: string; expiresAt: number };
    const forged = Buffer.from(
      JSON.stringify({ ...decoded, email: "thief@example.com" }),
      "utf8",
    ).toString("base64url");

    assert.equal(readSession(`${forged}.${signature}`), null);
    assert.equal(readSession(`${payload}.${signature.slice(0, -2)}00`), null);
    assert.equal(readSession("not-a-token"), null);
    assert.equal(readSession(null), null);
  });

  it("refuses a token past its hour", () => {
    const session = issueSession(EMAIL, -1);
    assert.ok(session);
    assert.equal(readSession(session.token), null);
  });

  it("says it did not mail a code when no provider is configured", async () => {
    const saved = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const outcome = await sendSignInCode(EMAIL, "123456");
      assert.equal(outcome.sent, false);
    } finally {
      if (saved !== undefined) process.env.RESEND_API_KEY = saved;
    }
  });
});
