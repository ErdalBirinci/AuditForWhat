import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normaliseOrigin,
  parsePointer,
  pointerRequestUrl,
  resolveEngineAddress,
} from "./engineAddress.js";

/** A fetch that answers one body, and records what it was asked for. */
function answering(body: string, status = 200) {
  const calls: string[] = [];
  const impl = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(body, { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const LIVE = "https://instruction-senate-downtown-doll.trycloudflare.com";
const BAKED = "https://yesterday-had-a-different-name.trycloudflare.com";

describe("engineAddress", () => {
  it("prefers the pointer, so a restarted tunnel needs no republish", async () => {
    // The whole point: the bundle was built against BAKED, the tunnel has since
    // been given a new hostname, and the console has to call the new one without
    // anybody rebuilding it.
    const { impl } = answering(JSON.stringify({ origin: LIVE }));
    const address = await resolveEngineAddress({
      pointer: "https://example.test/engine.json",
      baked: BAKED,
      fetchImpl: impl,
    });

    assert.equal(address.origin, LIVE);
    assert.equal(address.source, "pointer");
  });

  it("falls back to the built origin when the pointer is not configured", async () => {
    const { impl, calls } = answering("{}");
    const address = await resolveEngineAddress({
      pointer: "",
      baked: BAKED,
      fetchImpl: impl,
    });

    assert.equal(address.origin, BAKED);
    assert.equal(address.source, "baked");
    assert.deepEqual(calls, [], "nothing to read, so nothing is fetched");
  });

  it("falls back when the pointer cannot be reached at all", async () => {
    const impl = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    const address = await resolveEngineAddress({
      pointer: "https://example.test/engine.json",
      baked: BAKED + "/",
      fetchImpl: impl,
    });

    // The trailing slash is the other half of the same bug: appending
    // "/api/health" to "https://host/" is "https://host//api/health", which the
    // engine answers 404 to.
    assert.equal(address.origin, BAKED);
    assert.equal(address.source, "baked");
  });

  it("falls back when the pointer answer never arrives", async () => {
    const impl = ((_input: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      })) as unknown as typeof fetch;

    const address = await resolveEngineAddress({
      pointer: "https://example.test/engine.json",
      baked: BAKED,
      fetchImpl: impl,
      timeoutMs: 20,
    });

    assert.equal(address.origin, BAKED);
  });

  it("falls back when the pointer answers with a page instead", async () => {
    // A host that stopped serving the document, an HTML error page, a
    // repository that was renamed: all of it is "no answer", and none of it may
    // become the origin the console calls.
    const { impl } = answering("<html>Not Found</html>", 200);
    const address = await resolveEngineAddress({
      pointer: "https://example.test/engine.json",
      baked: BAKED,
      fetchImpl: impl,
    });

    assert.equal(address.origin, BAKED);
  });

  it("falls back when the pointer answers with a status that is not 200", async () => {
    const { impl } = answering(JSON.stringify({ origin: LIVE }), 503);
    const address = await resolveEngineAddress({
      pointer: "https://example.test/engine.json",
      baked: BAKED,
      fetchImpl: impl,
    });

    assert.equal(address.origin, BAKED);
  });

  it("says same-origin when neither is configured", async () => {
    const address = await resolveEngineAddress({ pointer: "", baked: "" });
    assert.equal(address.origin, "");
    assert.equal(address.source, "same-origin");
  });

  it("reads the timestamp the script wrote, and ignores a wrong type for it", async () => {
    assert.equal(
      parsePointer(
        '{"origin":"' + LIVE + '","updatedAt":"2026-10-29T21:23:47Z"}',
      )?.updatedAt,
      "2026-10-29T21:23:47Z",
    );
    assert.equal(
      parsePointer(`{"origin":"${LIVE}","updatedAt":7}`)?.updatedAt,
      null,
    );
  });

  it("accepts a bare URL, which is what a hand-fixed pointer looks like", () => {
    const parsed = parsePointer(`\n ${LIVE}\n`);
    assert.equal(parsed?.origin, LIVE);
    assert.equal(parsed?.updatedAt, null);
  });
});

describe("normaliseOrigin", () => {
  it("keeps a bare HTTPS origin", () => {
    assert.equal(normaliseOrigin(LIVE), LIVE);
    assert.equal(normaliseOrigin(`${LIVE}/`), LIVE);
    assert.equal(normaliseOrigin(`  ${LIVE}  `), LIVE);
  });

  it("refuses anything that is not an origin", () => {
    // Each of these would make `origin + "/api/health"` a request to somewhere
    // other than the engine's API, so each is refused instead of trimmed.
    assert.equal(normaliseOrigin("https://host.example/engine"), null);
    assert.equal(normaliseOrigin("https://host.example?x=1"), null);
    assert.equal(normaliseOrigin("https://host.example#top"), null);
    assert.equal(normaliseOrigin("https://user:pass@host.example"), null);
    assert.equal(normaliseOrigin("http://host.example"), null);
    assert.equal(normaliseOrigin("javascript:alert(1)"), null);
    assert.equal(normaliseOrigin(""), null);
    assert.equal(normaliseOrigin(undefined), null);
    assert.equal(normaliseOrigin(42), null);
  });
});

describe("pointerRequestUrl", () => {
  it("asks for a fresh URL each time, so the CDN answers from the origin", () => {
    const first = pointerRequestUrl("https://example.test/engine.json", 1);
    const second = pointerRequestUrl("https://example.test/engine.json", 2);
    assert.notEqual(first, second);
    assert.ok(first.endsWith("v=1"));
  });

  it("keeps a query string the pointer already had", () => {
    assert.ok(
      pointerRequestUrl(
        "https://example.test/engine.json?ref=main",
        9,
      ).includes("?ref=main&v=9"),
    );
  });
});
