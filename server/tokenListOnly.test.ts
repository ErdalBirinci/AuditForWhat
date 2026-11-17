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
