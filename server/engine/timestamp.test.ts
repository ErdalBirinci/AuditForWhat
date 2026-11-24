import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  anchorRoot,
  encodeTimeStampRequest,
  parseTimeStampResponse,
} from "./timestamp.js";

/*
 * The timestamp, without a network.
 *
 * A real TSA is a third party: the test cannot ask one, and a test that only
 * asserts "a request was posted" would pass while the parser read the response
 * wrong. So the fixture is a hand-built DER `TimeStampResp` — the same shape a
 * TSA returns, wrapped the way one wraps it — and the assertions are about what
 * the engine concludes from it. The signing half is deliberately out of scope:
 * the module stores the token and the command that verifies it, and the test
 * holds that line rather than pretending to check a signature it does not.
 */

const SHA256_OID = Buffer.from("0609608648016503040201", "hex");

function tlv(tag: number, value: Buffer): Buffer {
  const length =
    value.length < 0x80
      ? Buffer.from([value.length])
      : Buffer.from([0x81, value.length]);
  return Buffer.concat([Buffer.from([tag]), length, value]);
}

function integer(value: number): Buffer {
  return tlv(0x02, Buffer.from([value]));
}

/** A response whose TSTInfo carries `digest` and `at`. */
function responseFor(
  digest: Buffer,
  at = "20261119120000Z",
  status = 0,
): Buffer {
  const tstInfo = tlv(
    0x30,
    Buffer.concat([
      integer(1),
      // A real TSTInfo wraps the OID in an AlgorithmIdentifier with NULL
      // parameters; the fixture carries them so the parser is exercised on
      // the shape a TSA actually sends rather than a friendlier one.
      tlv(0x30, Buffer.concat([SHA256_OID, Buffer.from([0x05, 0x00])])),
      tlv(0x04, digest),
      tlv(0x18, Buffer.from(at, "ascii")),
    ]),
  );
  const token = tlv(
    0x30,
    Buffer.concat([
      tlv(0x06, Buffer.from("2a864886f70d010702", "hex")),
      tlv(0xa0, tlv(0x04, tstInfo)),
    ]),
  );
  return tlv(0x30, Buffer.concat([tlv(0x30, integer(status)), token]));
}

const root = createHash("sha256").update("a seal root").digest();
const rootHex = root.toString("hex");

describe("encodeTimeStampRequest", () => {
  it("builds a DER request that names SHA-256 and carries the digest", () => {
    const der = encodeTimeStampRequest(rootHex, 7);
    assert.equal(der[0], 0x30, "the request is a SEQUENCE");
    assert.ok(der.includes(SHA256_OID));
    assert.ok(der.includes(root));
  });

  it("refuses a digest that is not 32 bytes", () => {
    assert.throws(() => encodeTimeStampRequest("00ff"), /32-byte/);
  });
});

describe("parseTimeStampResponse", () => {
  it("reads a granted token, its time, and the imprint it binds", () => {
    const parsed = parseTimeStampResponse(responseFor(root), rootHex);
    assert.equal(parsed.granted, true);
    assert.equal(parsed.status, 0);
    assert.equal(parsed.genTime, "2026-11-19T12:00:00Z");
    assert.equal(parsed.imprintMatches, true);
    assert.ok(parsed.token && parsed.token.length > 0);
  });

  it("does not accept a token that stamped a different digest", () => {
    const other = createHash("sha256").update("another root").digest();
    const parsed = parseTimeStampResponse(responseFor(other), rootHex);
    assert.equal(parsed.granted, true);
    assert.equal(parsed.imprintMatches, false);
  });

  it("reads a refusal as a refusal", () => {
    const parsed = parseTimeStampResponse(
      responseFor(root, "20261119120000Z", 2),
      rootHex,
    );
    assert.equal(parsed.granted, false);
    assert.equal(parsed.status, 2);
  });

  it("answers nothing usable for a body that is not a response", () => {
    const parsed = parseTimeStampResponse(Buffer.from("not DER"), rootHex);
    assert.equal(parsed.granted, false);
    assert.equal(parsed.token, null);
    assert.equal(parsed.imprintMatches, false);
  });
});

describe("anchorRoot", () => {
  const answer = (body: Buffer, status = 200) =>
    (async () =>
      new Response(body, {
        status,
        headers: { "content-type": "application/timestamp-reply" },
      })) as unknown as typeof fetch;

  it("reports a stamped anchor only when the imprint is this root", async () => {
    const stamp = await anchorRoot(rootHex, {
      url: "https://tsa.example.test/",
      fetchImpl: answer(responseFor(root)),
    });
    assert.equal(stamp.state, "stamped");
    assert.equal(stamp.imprintMatches, true);
    assert.equal(stamp.genTime, "2026-11-19T12:00:00Z");
    assert.equal(stamp.authority, "https://tsa.example.test");
    assert.ok(stamp.token);
  });

  it("calls a token for somebody else's digest rejected, not stamped", async () => {
    const other = createHash("sha256").update("another root").digest();
    const stamp = await anchorRoot(rootHex, {
      url: "https://tsa.example.test/",
      fetchImpl: answer(responseFor(other)),
    });
    assert.equal(stamp.state, "rejected");
    assert.equal(stamp.imprintMatches, false);
    assert.match(String(stamp.reason), /messageImprint/);
  });

  it("records an HTTP failure instead of throwing", async () => {
    const stamp = await anchorRoot(rootHex, {
      url: "https://tsa.example.test/",
      fetchImpl: answer(Buffer.from(""), 503),
    });
    assert.equal(stamp.state, "unavailable");
    assert.match(String(stamp.reason), /HTTP 503/);
  });

  it("records a network failure instead of throwing", async () => {
    const stamp = await anchorRoot(rootHex, {
      url: "https://tsa.example.test/",
      fetchImpl: (async () => {
        throw new Error("connection refused");
      }) as unknown as typeof fetch,
    });
    assert.equal(stamp.state, "unavailable");
    assert.match(String(stamp.reason), /connection refused/);
  });

  it("says no anchor was configured rather than pretending", async () => {
    const stamp = await anchorRoot(rootHex, { url: "" });
    assert.equal(stamp.state, "unavailable");
    assert.match(String(stamp.reason), /no TSA_URL/);
  });
});
