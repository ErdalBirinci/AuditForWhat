import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  clientHintHeaders,
  combineCookieHeader,
  originSessionCookie,
  originSessionIdentity,
  request,
  seedOriginSession,
} from "./http.js";

/**
 * These cases stand a real HTTP server up on loopback and then ask the
 * transport to fetch it — which is exactly the shape the private-target guard
 * refuses in production. The opt-out is what makes the transport testable at
 * all; the guard itself is covered in server/security.test.ts, against the
 * routes, with the flag left alone.
 */
process.env.SA_ALLOW_PRIVATE_TARGETS = "1";

/**
 * The precedence order: the freshest pair goes out first, and nothing an
 * earlier source carries is lost to a later one.
 */
test("combineCookieHeader", async (t) => {
  await t.test("resolves duplicates first-source-wins", () => {
    assert.equal(
      combineCookieHeader(["a=fresh", "b=1"], ["a=stale", "b=2"]),
      "a=fresh; b=1",
    );
  });

  await t.test("keeps values' own = padding intact", () => {
    assert.equal(
      combineCookieHeader(["cf_clearance=abc123==.def456=="]),
      "cf_clearance=abc123==.def456==",
    );
  });

  await t.test("parses a joined Cookie header as readily as pairs", () => {
    // A later source only ever adds what no earlier source carried…
    assert.equal(
      combineCookieHeader("a=1; b=2", ["b=other", "c=3"]),
      "a=1; b=2; c=3",
    );
    // …and an earlier source wins regardless of which shape it arrived in.
    assert.equal(
      combineCookieHeader(["b=override", "c=3"], "a=1; b=2"),
      "b=override; c=3; a=1",
    );
  });

  await t.test("is null when every source is empty", () => {
    assert.equal(combineCookieHeader([], null, undefined, ""), null);
    assert.equal(combineCookieHeader(), null);
  });

  await t.test("drops segments that are not name=value", () => {
    assert.equal(combineCookieHeader(["", "novalue", "=x", "ok=1"]), "ok=1");
  });
});

/**
 * The origin session: what the landing page earned, offered to every later
 * request to that origin — the mechanism whose absence put 403s in sections
 * the crawl had already read.
 */
test("seedOriginSession / originSessionCookie", async (t) => {
  // One jar per ORIGIN, never per path — the sharing is the mechanism, so
  // each subtest that inspects a jar gets its own host to keep it honest.
  await t.test("shares across paths of the same origin", () => {
    seedOriginSession("https://share.example/landing", ["cf_clearance=abc=="]);
    assert.equal(
      originSessionCookie("https://share.example/.well-known/security.txt"),
      "cf_clearance=abc==",
    );
  });

  await t.test("does not cross origins, schemes or ports", () => {
    seedOriginSession("https://one.example/", ["a=1"]);
    assert.equal(originSessionCookie("https://two.example/"), null);
    assert.equal(originSessionCookie("http://one.example/"), null);
    assert.equal(originSessionCookie("https://one.example:8443/"), null);
  });

  await t.test("truncates raw Set-Cookie strings at the attributes", () => {
    seedOriginSession("https://raw.example/landing", [
      "cf_clearance=xyz==; path=/; expires=Wed, 21 Oct 2026 07:28:00 GMT",
    ]);
    const cookie = originSessionCookie("https://raw.example/other");
    assert.equal(cookie, "cf_clearance=xyz==");
    // No cookie literally named `path` may leave this jar.
    assert.ok(!cookie?.includes("path="));
    assert.ok(!cookie?.includes("expires="));
  });

  await t.test("later values replace earlier ones by name", () => {
    seedOriginSession("https://rotate.example/", ["token=one"]);
    seedOriginSession("https://rotate.example/", ["token=two", "extra=1"]);
    assert.equal(
      originSessionCookie("https://rotate.example/"),
      "token=two; extra=1",
    );
  });

  await t.test("an unparseable url seeds nothing and reads null", () => {
    seedOriginSession("not a url", ["a=1"]);
    assert.equal(originSessionCookie("not a url"), null);
  });

  await t.test("records the identity the session was minted under", () => {
    seedOriginSession(
      "https://minted.example/",
      ["a=1"],
      "Chrome-Identity/155",
    );
    assert.equal(
      originSessionIdentity("https://minted.example/any"),
      "Chrome-Identity/155",
    );
    assert.equal(originSessionIdentity("https://unminted.example/"), null);
  });
});

/**
 * The fetch path's identity headers. An edge binds its clearance to the user
 * agent that minted it, so the fetch presents that agent — and the hints
 * have to change with it, or the fetch rebuilds on itself the exact
 * UA/Client-Hint inconsistency that made the challenge refuse the browser.
 */
test("clientHintHeaders", async (t) => {
  const chrome155 =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36";

  await t.test("states the agent's own major version in the hints", () => {
    const hints = clientHintHeaders(chrome155);
    assert.equal(hints["user-agent"], chrome155);
    assert.ok(hints["sec-ch-ua"]?.includes('v="155"'));
    assert.ok(hints["sec-ch-ua"]?.includes('"Google Chrome"'));
  });

  await t.test("maps the platform out of the agent", () => {
    assert.equal(
      clientHintHeaders(chrome155)["sec-ch-ua-platform"],
      '"Windows"',
    );
    assert.equal(
      clientHintHeaders(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36",
      )["sec-ch-ua-platform"],
      '"macOS"',
    );
  });

  await t.test("flags a mobile agent", () => {
    assert.equal(clientHintHeaders(chrome155)["sec-ch-ua-mobile"], "?0");
    assert.equal(
      clientHintHeaders(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36",
      )["sec-ch-ua-mobile"],
      "?1",
    );
  });

  await t.test("names Edge for an Edg agent", () => {
    assert.ok(
      clientHintHeaders(`${chrome155} Edg/155.0.0.0`)["sec-ch-ua"]?.includes(
        '"Microsoft Edge"',
      ),
    );
  });

  await t.test("never throws on an agent with no recognisable version", () => {
    const hints = clientHintHeaders("SomeCustomAgent/2.0");
    assert.ok(hints["sec-ch-ua"]?.includes('v="131"'));
    assert.equal(hints["sec-ch-ua-platform"], '"Linux"');
  });
});

/**
 * The end-to-end regression for the cold-section 403s: a local edge that
 * gates like a managed challenge — refuse until the session's cookies arrive
 * together — and the audit's later fetch that must pass it on the strength
 * of what the crawl already earned.
 *
 * The case this pins is the one that broke: the ladder's cookie round-trip
 * REPLACED the caller's session cookie with only the challenge response's
 * own set-cookies, so the retry went out without the clearance. Here the
 * first attempt carries the jar's `session=keep` (a cookie no response has
 * set), the challenge response mints `bm=1`, and the round-trip must send
 * BOTH or the gate never opens.
 *
 * An abort signal at 1300ms is the failure mode: the round-trip returns at
 * ~850ms on success, while a regression that fails the round-trip reaches
 * the rung-3 browser launch at ~1550ms — after the abort, which skips it.
 * A broken merge therefore fails fast as a test instead of quietly starting
 * Chrome against the fixture.
 */
test("a later fetch passes a gated origin on the session the crawl earned", async () => {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    const cookie = req.headers.cookie ?? "";
    seen.push(cookie);
    if (cookie.includes("session=keep") && cookie.includes("bm=1")) {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("cleared");
      return;
    }
    res.writeHead(403, {
      "content-type": "text/plain",
      "set-cookie": "bm=1; path=/",
    });
    res.end("gate");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}/gated`;

  try {
    // What the crawl earned earlier in the audit — never set by this URL.
    seedOriginSession(url, ["session=keep"]);
    const res = await request(url, {
      timeoutMs: 3000,
      redirects: 0,
      signal: AbortSignal.timeout(1300),
    });

    assert.equal(res.status, 200, `expected the gate open, got ${res.status}`);
    assert.equal(res.ok, true);
    assert.ok(
      res.observation.detail?.includes("cleared-after-cookie-roundtrip"),
    );
    // The session was on the very first attempt, before any edge response.
    assert.ok(
      seen[0]?.includes("session=keep"),
      `first attempt saw: ${seen[0]}`,
    );
    // And the round-trip sent the fresh cookie AND the standing session —
    // the merge this whole mechanism depends on.
    assert.ok(seen[1]?.includes("bm=1"), `round-trip saw: ${seen[1]}`);
    assert.ok(seen[1]?.includes("session=keep"), `round-trip saw: ${seen[1]}`);
    // The response's set-cookie is now the origin's, for every later fetch.
    assert.ok(originSessionCookie(url)?.includes("bm=1"));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

/**
 * The regression for the wall of 403s: a gate is discovered once per origin,
 * not once per URL.
 *
 * This local edge refuses the browserish identity with a classified managed
 * challenge (marker body, `cf-mitigated`, and it mints a session cookie like
 * the real one does) and permits the declared auditor. The first URL walks
 * discovery — refusal, no cookie round-trip because the classification says
 * none can pass, then the honest identity. The second URL must start at the
 * winning rung: exactly one request, no browserish attempt, no ladder. Three
 * requests total where the ungated behaviour would be six.
 */
test("a gate learned on one URL is not rediscovered on the next", async () => {
  const seen: { path: string; ua: string }[] = [];
  const server = http.createServer((req, res) => {
    const ua = String(req.headers["user-agent"] ?? "");
    seen.push({ path: req.url ?? "", ua });
    if (ua.includes("CodeforwhatSovereignAuditor")) {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("declared");
      return;
    }
    res.writeHead(403, {
      "content-type": "text/html",
      "cf-mitigated": "challenge",
      "set-cookie": "bm=1; path=/",
    });
    res.end("<title>Just a moment...</title>checking your browser");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;

  try {
    const first = await request(`${origin}/one`, {
      timeoutMs: 3000,
      redirects: 0,
      signal: AbortSignal.timeout(2500),
    });
    assert.equal(
      first.status,
      200,
      `discovery should clear, got ${first.status}`,
    );
    // Browserish refused, honest cleared — and no round-trip between them,
    // because the classification says no cookie set passes this challenge.
    assert.equal(seen.length, 2, JSON.stringify(seen));
    assert.ok(seen[0]?.ua.includes("Chrome"), seen[0]?.ua);
    assert.ok(seen[1]?.ua.includes("CodeforwhatSovereignAuditor"), seen[1]?.ua);
    assert.ok(
      first.observation.detail?.includes("cleared-with-identifying-ua"),
    );

    const second = await request(`${origin}/two`, {
      timeoutMs: 3000,
      redirects: 0,
      signal: AbortSignal.timeout(2500),
    });
    assert.equal(
      second.status,
      200,
      `memory should clear, got ${second.status}`,
    );
    // The regression itself: one request for the second URL, on the winning
    // identity, with no ladder walked and no blocked row in the timeline.
    assert.equal(seen.length, 3, JSON.stringify(seen));
    assert.ok(seen[2]?.path === "/two", seen[2]?.path);
    assert.ok(seen[2]?.ua.includes("CodeforwhatSovereignAuditor"), seen[2]?.ua);
    assert.equal(second.observation.detail, undefined);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

/**
 * The complementary half: what the memory must NOT suppress.
 *
 * A 429 is classified `passableByHeaders` — a slower request clears it — so
 * the cookie round-trip still fires here (third request on the first URL),
 * the honest identity clears it, and only then does the memory form. The
 * second URL then starts at the winning rung like the managed-challenge case.
 */
test("a passable rate limit still walks the cookie round-trip", async () => {
  const seen: { ua: string }[] = [];
  const server = http.createServer((req, res) => {
    const ua = String(req.headers["user-agent"] ?? "");
    seen.push({ ua });
    if (ua.includes("CodeforwhatSovereignAuditor")) {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("declared");
      return;
    }
    res.writeHead(429, {
      "content-type": "text/plain",
      "retry-after": "1",
      "set-cookie": "bm=1; path=/",
    });
    res.end("slow down");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;

  try {
    const first = await request(`${origin}/one`, {
      timeoutMs: 5000,
      redirects: 0,
      signal: AbortSignal.timeout(4000),
    });
    assert.equal(first.status, 200, `should clear, got ${first.status}`);
    // browserish → round-trip → honest: the rung the challenge allows still
    // ran, unlike on the managed challenge above.
    assert.equal(seen.length, 3, JSON.stringify(seen));
    assert.ok(seen[1]?.ua.includes("Chrome"), seen[1]?.ua);
    assert.ok(seen[2]?.ua.includes("CodeforwhatSovereignAuditor"), seen[2]?.ua);
    assert.ok(
      first.observation.detail?.includes("cleared-with-identifying-ua"),
    );

    const second = await request(`${origin}/two`, {
      timeoutMs: 5000,
      redirects: 0,
      signal: AbortSignal.timeout(4000),
    });
    assert.equal(
      second.status,
      200,
      `memory should clear, got ${second.status}`,
    );
    assert.equal(seen.length, 4, JSON.stringify(seen));
    assert.ok(seen[3]?.ua.includes("CodeforwhatSovereignAuditor"), seen[3]?.ua);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
