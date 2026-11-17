import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * A deployment that keeps its operator tokens only in `SA_API_TOKENS`.
 *
 * `SA_API_TOKEN` is the first token and the only one most deployments ever
 * set, but it is not required by itself: the list is enough to make the
 * service authenticated, and `assertSafeBind` has to agree. A service that
 * read only `SA_API_TOKEN` here would consider itself unauthenticated, refuse
 * to start on a public interface — or worse, start open — while the operator
 * believed a token was configured.
 *
 * `./config` reads the environment once at import, so the variables are set
 * before the dynamic import; a static one would be hoisted above them.
 */
process.env.SA_PERSIST = "0";
process.env.SA_API_TOKEN = "";
process.env.SA_BUYER_SECRET = "";
process.env.OPERATOR_HMAC_KEY = "";
process.env.SA_API_TOKENS = "alpha-operator-token, beta-operator-token";

const { assertSafeBind, authorized, tokenConfigured } =
  await import("./auth.js");
const { serve } = await import("./testkit");

describe("tokens only in SA_API_TOKENS", () => {
  it("counts as configured, so a public bind is allowed", () => {
    assert.equal(tokenConfigured(), true);
    assert.doesNotThrow(() => assertSafeBind("0.0.0.0"));
    assert.doesNotThrow(() => assertSafeBind("127.0.0.1"));
  });

  it("admits the listed tokens and nothing else", () => {
    assert.equal(authorized("Bearer alpha-operator-token"), true);
    assert.equal(authorized("Bearer beta-operator-token"), true);
    assert.equal(authorized("Bearer gamma-operator-token"), false);
    assert.equal(authorized("Bearer "), false);
    assert.equal(authorized(undefined), false);
  });

  it("guards the real route table with the list", async () => {
    const { base, close } = await serve();
    try {
      const refused = await fetch(`${base}/api/schedules`);
      assert.equal(refused.status, 401);
      const allowed = await fetch(`${base}/api/schedules`, {
        headers: { authorization: "Bearer alpha-operator-token" },
      });
      assert.equal(allowed.status, 200);
    } finally {
      await close();
    }
  });
});
const { createHash, createHmac } = await import("node:crypto");
const { issueSession, readSession } = await import("./buyerAccess.js");
const { mintReportKey, readReportKey } = await import("./reportKey.js");

describe("secrets derived from the operator tokens", () => {
  const keyFor = (prefix: string, token: string) =>
    createHash("sha256")
      .update(prefix + token, "utf8")
      .digest();

  it("signs buyer sessions with the first listed token, not a per-boot key", () => {
    // Signed here from the documented derivation rather than through the
    // module: a key that had fallen back to the per-boot secret would refuse
    // this token, which is the restart problem the list is meant to fix.
    const expiresAt = Date.now() + 60_000;
    const payload = Buffer.from(
      JSON.stringify({ email: "buyer@example.com", expiresAt }),
      "utf8",
    ).toString("base64url");
    const signature = createHmac(
      "sha256",
      keyFor("buyer-access|", "alpha-operator-token"),
    )
      .update(payload, "utf8")
      .digest()
      .toString("base64url");

    assert.deepEqual(readSession(payload + "." + signature), {
      email: "buyer@example.com",
      expiresAt,
    });

    const minted = issueSession("buyer@example.com");
    assert.equal(readSession(minted?.token)?.email, "buyer@example.com");
  });

  it("mints and reads report keys under the first listed token", () => {
    const expiresAt = "2030-01-01T00:00:00.000Z";
    const payload = Buffer.from(
      JSON.stringify({
        a: "audit-1",
        e: expiresAt,
        n: "00112233445566778899aabb",
      }),
      "utf8",
    ).toString("base64url");
    const signWith = (token: string) =>
      createHmac("sha256", keyFor("report-key|", token))
        .update("codeforwhat/share/v1|" + payload, "utf8")
        .digest()
        .toString("base64url");

    assert.deepEqual(
      readReportKey(
        "share_v1_" + payload + "." + signWith("alpha-operator-token"),
      ),
      { auditId: "audit-1", expiresAt },
    );

    // Only the first listed token seeds the key, so a link stays readable after
    // a restart even when the list is written in a different order.
    assert.equal(
      readReportKey(
        "share_v1_" + payload + "." + signWith("beta-operator-token"),
      ),
      null,
    );

    assert.equal(
      readReportKey(mintReportKey("audit-2", expiresAt))?.auditId,
      "audit-2",
    );
  });
});
