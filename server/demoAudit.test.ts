import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

/*
 * The public demo's audit route.
 *
 * The demo screen is a sales surface, so it cannot ask a visitor for an operator
 * token — and it is not a reason to leave the store open either. The property
 * under test is the shape of that compromise: the route answers a caller with no
 * credential, it refuses everything that is not a public target, it never spends
 * more than the demo's page budget, and it stops answering after the per-caller
 * ceiling.
 *
 * A crawl is deliberately never started here: every request below is refused
 * before a socket opens, so the suite touches no network and the assertions are
 * about the route's own gates rather than about somebody's website.
 */

process.env.SA_PERSIST = "0";
process.env.SA_API_TOKEN = "operator-token-for-the-demo-test";

const { serve } = await import("./testkit");
const { config } = await import("./config");

after(() => {
  delete process.env.SA_API_TOKEN;
});

function post(base: string, body: unknown): Promise<Response> {
  return fetch(`${base}/api/demo/audits`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/demo/audits", () => {
  it("answers a visitor with no token, where the operator's route refuses one", async () => {
    const { base, close } = await serve();
    try {
      const operator = await fetch(`${base}/api/audits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "example.com" }),
      });
      assert.equal(
        operator.status,
        401,
        "the operator's route must stay behind its token",
      );

      const demo = await post(base, {});
      // 400 for the missing target rather than 401: the route is open, and the
      // refusal names the body instead of a credential the visitor has not got.
      assert.equal(demo.status, 400);
      const body = (await demo.json()) as { error?: string };
      assert.match(body.error ?? "", /target URL is required/i);
    } finally {
      await close();
    }
  });

  it("refuses a target inside this network before it fetches anything", async () => {
    const { base, close } = await serve();
    try {
      for (const url of ["http://127.0.0.1/", "http://10.0.0.5/admin"]) {
        const res = await post(base, { url });
        assert.equal(res.status, 400, `${url} is not a public target`);
        const body = (await res.json()) as { code?: string };
        assert.equal(body.code, "private-target");
      }
    } finally {
      await close();
    }
  });

  it("runs on the demo's own page budget, not the deployment's", async () => {
    // The budget the route passes to the orchestrator is what keeps an
    // anonymous audit from reading a fifteen-page site on the operator's account.
    assert.ok(config.crawl.demoMaxPages > 0);
    assert.ok(
      config.crawl.demoMaxPages < config.crawl.maxPages,
      "a demo audit costs less than a paid one",
    );
  });

  it("publishes its ceiling and stops at it", async () => {
    const { base, close } = await serve();
    try {
      const limit = config.server.rateLimit.demoAudits;
      assert.ok(limit > 0, "the open route must have a ceiling");

      for (let attempt = 1; attempt <= limit; attempt += 1) {
        const res = await post(base, {});
        assert.equal(res.status, 400);
        assert.equal(res.headers.get("x-ratelimit-limit"), String(limit));
      }

      const refused = await post(base, {});
      assert.equal(refused.status, 429);
      const body = (await refused.json()) as { code?: string };
      assert.equal(body.code, "rate-limited");
      assert.ok(Number(refused.headers.get("retry-after")) > 0);
    } finally {
      await close();
    }
  });
});
