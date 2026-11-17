import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * A deployment that keeps its operator tokens only in `SA_API_TOKENS`.
 *
 * `SA_API_TOKEN` is the first token and the only one most deployments ever
 * set, but it is not required: the list alone has to make the service
 * authenticated, or `assertSafeBind` refuses a public interface (or worse,
 * the service starts open) while the operator believes a token is configured.
 * The two keys derived from that token — buyer sessions and share links — have
 * to see the list too, or they fall back to a per-boot secret and drop
 * everything they signed on the next restart.
 *
 * The environment is set before the dynamic imports so the modules under test
 * are built from it.
 */
process.env.SA_PERSIST = "0";
process.env.SA_API_TOKEN = "";
process.env.SA_BUYER_SECRET = "";
process.env.OPERATOR_HMAC_KEY = "";
process.env.SA_API_TOKENS = "alpha-operator-token, beta-operator-token";

const { assertSafeBind, authorized, tokenConfigured } =
  await import("./auth.js");
const { serve } = await import("./testkit");
const { createHash, createHmac } = await import("node:crypto");
const { readSession } = await import("./buyerAccess.js");
const { readReportKey } = await import("./reportKey.js");
const { applyOrderState } = await import("./orderState.js");

/** The key each module derives from a token, mirrored so the test can sign. */
const keyFor = (prefix: string, token: string) =>
  createHash("sha256")
    .update(prefix + token, "utf8")
    .digest();

const sign = (key: Buffer, message: string) =>
  createHmac("sha256", key)
    .update(message, "utf8")
    .digest()
    .toString("base64url");

const payloadOf = (body: unknown) =>
  Buffer.from(JSON.stringify(body), "utf8").toString("base64url");

describe("tokens only in SA_API_TOKENS", () => {
  it("counts as configured, so a public bind is allowed", () => {
    assert.equal(tokenConfigured(), true);
    assert.doesNotThrow(() => assertSafeBind("0.0.0.0"));
  });

  it("admits the listed tokens and nothing else", () => {
    assert.equal(authorized("Bearer alpha-operator-token"), true);
    assert.equal(authorized("Bearer beta-operator-token"), true);
    assert.equal(authorized("Bearer gamma-operator-token"), false);
    assert.equal(authorized(undefined), false);
  });

  it("forwards an order to the engine with the list's token", async () => {
    const { createServer } = await import("node:http");
    const seen: { authorization?: string; body: string }[] = [];
    const server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => (body += chunk));
      request.on("end", () => {
        seen.push({ authorization: request.headers.authorization, body });
        response.writeHead(200, { "content-type": "application/json" });
        response.end("{}");
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    // The forward path only runs where the process keeps no state, which is
    // what the top of this file configures.
    process.env.SA_ENGINE_ORIGIN = `http://127.0.0.1:${port}`;
    try {
      const outcome = await applyOrderState({
        kind: "subscription",
        id: "sub_1",
        site: "example.com",
        status: "active",
      });
      assert.deepEqual(outcome, {
        via: "engine",
        permanent: false,
        error: null,
      });
      const [first] = seen;
      assert.ok(first, "the engine endpoint was not called");
      assert.equal(first.authorization, "Bearer alpha-operator-token");
      assert.equal(JSON.parse(first.body).id, "sub_1");
    } finally {
      delete process.env.SA_ENGINE_ORIGIN;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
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

describe("secrets derived from the operator tokens", () => {
  // Both cases are signed here from the documented derivation rather than
  // through the module: a key that had fallen back to the per-boot secret would
  // refuse these, which is the failure the list is meant to prevent.
  it("signs buyer sessions with the first listed token", () => {
    const expiresAt = Date.now() + 60_000;
    const payload = payloadOf({ email: "buyer@example.com", expiresAt });
    const signature = sign(
      keyFor("buyer-access|", "alpha-operator-token"),
      payload,
    );

    assert.deepEqual(readSession(payload + "." + signature), {
      email: "buyer@example.com",
      expiresAt,
    });
  });

  it("reads share links signed with the first listed token, and refuses the rest", () => {
    const expiresAt = "2030-01-01T00:00:00.000Z";
    const payload = payloadOf({
      a: "audit-1",
      e: expiresAt,
      n: "00112233445566778899aabb",
    });
    const link = (token: string) =>
      "share_v1_" +
      payload +
      "." +
      sign(keyFor("report-key|", token), "codeforwhat/share/v1|" + payload);

    assert.deepEqual(readReportKey(link("alpha-operator-token")), {
      auditId: "audit-1",
      expiresAt,
    });
    // The first token seeds the key, so a link keeps working after a restart
    // even when the list happens to be written in another order.
    assert.equal(readReportKey(link("beta-operator-token")), null);
  });
});
