import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { serve } from "./testkit.js";
import {
  bucketScores,
  precheckChecks,
  readCookies,
  recordFunnelEvent,
  type PrecheckInput,
} from "./publicInsights.js";

/**
 * The free check is the one route an anonymous visitor can point at a third
 * party, and its answer is the first claim the sales page makes. Both halves
 * are tested here without a network: `precheckChecks` is the whole judgement
 * given one response, so a test that needed a real host would be testing DNS.
 */

function response(overrides: Partial<PrecheckInput> = {}): PrecheckInput {
  return {
    url: "https://example.eu/",
    finalUrl: "https://example.eu/",
    host: "example.eu",
    status: 200,
    headers: {},
    setCookies: [],
    body: "<html><body><p>Hello</p></body></html>",
    ...overrides,
  };
}

function check(input: PrecheckInput, id: string) {
  const found = precheckChecks(input).checks.find((entry) => entry.id === id);
  assert.ok(found, `no check named ${id}`);
  return found;
}

describe("the free check", () => {
  it("reports the six fragments it can settle, and nothing else", () => {
    const report = precheckChecks(response());
    assert.deepEqual(
      report.checks.map((entry) => entry.id),
      ["csp", "hsts", "cookies", "consent", "privacy", "framing"],
    );
  });

  it("reads a sent policy as present, with its value", () => {
    const csp = check(
      response({
        headers: {
          "content-security-policy":
            "default-src 'self'; frame-ancestors 'none'",
        },
      }),
      "csp",
    );
    assert.equal(csp.ok, true);
    assert.equal(csp.detail, "policy sent");
  });

  it("says a missing policy is missing rather than scoring it", () => {
    const csp = check(response(), "csp");
    assert.equal(csp.ok, false);
    assert.equal(csp.detail, "no policy");
  });

  it("counts the cookies a first response sets", () => {
    const cookies = check(
      response({
        setCookies: [
          "_ga=GA1.1.1; Path=/; Domain=.example.eu",
          "session=abc; Path=/; HttpOnly",
        ],
      }),
      "cookies",
    );
    assert.equal(cookies.ok, false);
    assert.equal(cookies.detail, "2 cookies");
  });

  it("counts one cookie as a cookie, not as cookies", () => {
    const cookies = check(
      response({ setCookies: ["_ga=1; Domain=.example.eu"] }),
      "cookies",
    );
    assert.equal(cookies.detail, "1 cookie");
  });

  it("names a cookie minted for another host as third-party", () => {
    const { thirdParty } = readCookies(
      ["_fbp=1; Domain=.facebook.com", "session=1; Domain=example.eu"],
      "example.eu",
    );
    assert.equal(thirdParty, 1);
  });

  it("does not call a parent-domain cookie third-party", () => {
    /* `.example.eu` on `www.example.eu` is the site's own cookie written the
       way most sites write it; counting it as third-party would put a red
       finding on almost every correct implementation. */
    const { thirdParty } = readCookies(
      ["session=1; Domain=.example.eu; Path=/"],
      "www.example.eu",
    );
    assert.equal(thirdParty, 0);
  });

  it("is clean on cookies only when the first response sets none", () => {
    assert.equal(check(response(), "cookies").ok, true);
    assert.equal(check(response(), "cookies").detail, "0 cookies");
  });

  it("finds a consent gate by the vendors that ship one", () => {
    assert.equal(
      check(
        response({
          body: "<script src='/uc.js' id='usercentrics-root'></script>",
        }),
        "consent",
      ).ok,
      true,
    );
    assert.equal(check(response(), "consent").ok, false);
  });

  it("finds a privacy notice linked by its text or its address", () => {
    assert.equal(
      check(
        response({
          body: "<a href='/legal'>Datenschutz</a>",
        }),
        "privacy",
      ).ok,
      true,
    );
    assert.equal(
      check(
        response({ body: "<a href='/privacy-policy'>Legal</a>" }),
        "privacy",
      ).ok,
      true,
    );
    assert.equal(
      check(response({ body: "<a href='/about'>About</a>" }), "privacy").ok,
      false,
    );
  });

  it("accepts either clickjacking protection, and names which came", () => {
    assert.equal(
      check(response({ headers: { "x-frame-options": "DENY" } }), "framing")
        .detail,
      "x-frame-options: deny",
    );
    assert.equal(
      check(
        response({
          headers: { "content-security-policy": "frame-ancestors 'self'" },
        }),
        "framing",
      ).detail,
      "frame-ancestors",
    );
    assert.equal(check(response(), "framing").ok, false);
  });

  it("does not mistake a policy that says nothing about framing for protection", () => {
    const framing = check(
      response({
        headers: { "content-security-policy": "default-src 'self'" },
      }),
      "framing",
    );
    assert.equal(framing.ok, false);
  });
});

describe("the score distribution", () => {
  it("buckets scores into fives and reports an odd median", () => {
    const distribution = bucketScores([4, 21, 47, 52, 95]);
    assert.equal(distribution.count, 5);
    assert.equal(distribution.median, 47);
    assert.deepEqual(
      distribution.buckets.map((bucket) => bucket.count),
      [1, 1, 2, 0, 1],
    );
  });

  it("averages the two middles when the count is even", () => {
    assert.equal(bucketScores([10, 30, 50, 90]).median, 40);
  });

  it("keeps a score of exactly 100 inside the last bucket", () => {
    const distribution = bucketScores([100]);
    assert.deepEqual(
      distribution.buckets.map((bucket) => bucket.count),
      [0, 0, 0, 0, 1],
    );
  });

  it("answers no records with zeroes rather than an invented median", () => {
    const distribution = bucketScores([]);
    assert.equal(distribution.count, 0);
    assert.equal(distribution.median, 0);
    assert.equal(
      distribution.buckets.reduce((sum, bucket) => sum + bucket.count, 0),
      0,
    );
  });
});

describe("the public endpoints", () => {
  it("serves the distribution without a token", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/stats/distribution`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { count: number; buckets: unknown[] };
      assert.equal(typeof body.count, "number");
      assert.equal(body.buckets.length, 5);
    } finally {
      await close();
    }
  });

  it("refuses a private target before making any request", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/precheck`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site: "127.0.0.1:5181" }),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as { code?: string };
      assert.equal(body.code, "private-target");
    } finally {
      await close();
    }
  });

  it("answers a funnel event with 204 and nothing in the body", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/funnel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: "landing.view" }),
      });
      assert.equal(res.status, 204);
      assert.equal(await res.text(), "");
    } finally {
      await close();
    }
  });
});

describe("the funnel", () => {
  const dir = mkdtempSync(join(tmpdir(), "sa-funnel-"));
  const file = join(dir, "funnel.jsonl");

  it("writes an allowed event with a timestamp and nothing else", () => {
    assert.equal(recordFunnelEvent("landing.view", file), true);
    const line = readFileSync(file, "utf8").trim();
    const parsed = JSON.parse(line) as Record<string, unknown>;
    assert.equal(parsed.event, "landing.view");
    assert.equal(typeof parsed.at, "string");
    assert.deepEqual(Object.keys(parsed).sort(), ["at", "event"]);
  });

  it("drops a name that is not on the list, rather than writing it", () => {
    const before = readFileSync(file, "utf8");
    assert.equal(recordFunnelEvent("../../etc/passwd", file), false);
    assert.equal(recordFunnelEvent({ event: "landing.view" }, file), false);
    assert.equal(readFileSync(file, "utf8"), before);
  });

  it("rotates rather than growing without a ceiling", () => {
    writeFileSync(file, "x".repeat(2_000_001));
    assert.equal(recordFunnelEvent("order.view", file), true);
    const kept = readFileSync(`${file}.1`, "utf8");
    assert.equal(kept.length, 2_000_001);
    const written = readFileSync(file, "utf8").trim();
    assert.equal(
      (JSON.parse(written) as { event: string }).event,
      "order.view",
    );
  });
});
