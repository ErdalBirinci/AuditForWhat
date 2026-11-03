import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CODE_TTL_MS,
  checkOrderCode,
  mintOrderCode,
  openOrderCode,
  sealOrderCode,
} from "./orderCode";

/**
 * The envelope is the only thing standing between "I asked for a code" and "I
 * can pay", so every way of getting it wrong is asserted here: the right code
 * for the wrong address, a good envelope after its expiry, one edited base64url
 * character, and a secret the deployment does not hold.
 */
const SECRET = "test-secret-not-a-real-one";
const SITE = "https://shop.example.com/";
const EMAIL = "buyer@example.com";

function sealed(options?: {
  site?: string;
  email?: string;
  code?: string;
  expiresAt?: number;
  secret?: string;
}): { token: string; code: string } {
  const code = options?.code ?? "482913";
  const token = sealOrderCode(
    {
      email: options?.email ?? EMAIL,
      site: options?.site ?? SITE,
      code,
      expiresAt: options?.expiresAt ?? Date.now() + CODE_TTL_MS,
    },
    options?.secret ?? SECRET,
  );
  return { token, code };
}

describe("mintOrderCode", () => {
  it("draws six digits, zeros included", () => {
    for (let i = 0; i < 200; i += 1) {
      const code = mintOrderCode();
      assert.equal(code.length, 6);
      assert.match(code, /^[0-9]{6}$/);
    }
  });

  it("does not hand out the same code every time", () => {
    const codes = new Set(Array.from({ length: 50 }, () => mintOrderCode()));
    assert.ok(codes.size > 45, `only ${codes.size} distinct codes in 50 draws`);
  });
});

describe("sealOrderCode / openOrderCode", () => {
  it("round-trips the address, the host and the code", () => {
    const { token, code } = sealed();
    const opened = openOrderCode(token, SECRET);
    assert.ok(opened);
    assert.equal(opened.email, EMAIL);
    assert.equal(opened.host, "shop.example.com");
    assert.equal(opened.code, code);
  });

  it("keeps the code out of the token in plain sight", () => {
    const { token, code } = sealed();
    const asText = Buffer.from(token, "base64url").toString("latin1");
    assert.equal(asText.includes(code), false, "the digits must be encrypted");
    assert.equal(asText.includes(EMAIL), false, "so must the address");
  });

  it("produces a different token each time, even for one code", () => {
    const { code } = sealed();
    const a = sealOrderCode(
      { email: EMAIL, site: SITE, code, expiresAt: Date.now() + 1000 },
      SECRET,
    );
    const b = sealOrderCode(
      { email: EMAIL, site: SITE, code, expiresAt: Date.now() + 1000 },
      SECRET,
    );
    assert.notEqual(a, b, "the IV must not repeat");
  });

  it("refuses what it did not seal", () => {
    const { token } = sealed();
    assert.equal(openOrderCode(token, "some-other-secret"), null);
    assert.equal(openOrderCode("", SECRET), null);
    assert.equal(openOrderCode(null, SECRET), null);
    assert.equal(openOrderCode("not-base64!", SECRET), null);
    /* A single flipped character anywhere in the token is a failed tag, not a
       slightly different order. */
    const bent = `${token.slice(0, 10)}${token[10] === "A" ? "B" : "A"}${token.slice(11)}`;
    assert.equal(openOrderCode(bent, SECRET), null);
  });
});

describe("checkOrderCode", () => {
  const now = Date.now();

  it("accepts the code it mailed, with the spacing a mail client adds", () => {
    const { token, code } = sealed();
    assert.equal(
      checkOrderCode({
        token,
        code,
        email: EMAIL,
        site: SITE,
        secret: SECRET,
        now,
      }),
      "ok",
    );
    assert.equal(
      checkOrderCode({
        token,
        code: `${code.slice(0, 3)} ${code.slice(3)}`,
        email: "BUYER@Example.com",
        site: SITE,
        secret: SECRET,
        now,
      }),
      "ok",
    );
  });

  it("refuses a different six digits", () => {
    const { token, code } = sealed();
    const other = code === "000000" ? "000001" : "000000";
    assert.equal(
      checkOrderCode({
        token,
        code: other,
        email: EMAIL,
        site: SITE,
        secret: SECRET,
        now,
      }),
      "wrong",
    );
  });

  it("refuses the right code for another address or another site", () => {
    const { token, code } = sealed();
    assert.equal(
      checkOrderCode({
        token,
        code,
        email: "someone@other.example",
        site: SITE,
        secret: SECRET,
        now,
      }),
      "mismatch",
    );
    assert.equal(
      checkOrderCode({
        token,
        code,
        email: EMAIL,
        site: "example.org",
        secret: SECRET,
        now,
      }),
      "mismatch",
    );
  });

  it("stops counting after the quarter hour", () => {
    const { token, code } = sealed({ expiresAt: now + 1000 });
    assert.equal(
      checkOrderCode({
        token,
        code,
        email: EMAIL,
        site: SITE,
        secret: SECRET,
        now: now + 999,
      }),
      "ok",
    );
    assert.equal(
      checkOrderCode({
        token,
        code,
        email: EMAIL,
        site: SITE,
        secret: SECRET,
        now: now + 1001,
      }),
      "expired",
    );
  });

  it("separates 'no code typed' from 'a code that is not ours'", () => {
    const { token } = sealed();
    assert.equal(
      checkOrderCode({
        token,
        code: "",
        email: EMAIL,
        site: SITE,
        secret: SECRET,
        now,
      }),
      "missing",
    );
    assert.equal(
      checkOrderCode({
        token,
        code: "12345",
        email: EMAIL,
        site: SITE,
        secret: SECRET,
        now,
      }),
      "missing",
    );
    assert.equal(
      checkOrderCode({
        token: "forged",
        code: "123456",
        email: EMAIL,
        site: SITE,
        secret: SECRET,
        now,
      }),
      "invalid",
    );
  });
});
