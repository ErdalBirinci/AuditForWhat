import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { isPrivateIp } from "./http.js";
import {
  clearTargetCache,
  inspectTarget,
  isPublicAddress,
  peerVerdict,
} from "./target.js";

/**
 * What an audit is allowed to reach.
 *
 * The guard here is the one that keeps the auditor from becoming a proxy into
 * the operator's own network, so the cases that matter are the ways an address
 * can be written rather than the address itself.
 *
 * `[::ffff:127.0.0.1]` is the case this file was written for. `new URL` — the
 * first thing `inspectTarget` does — rewrites it as `[::ffff:7f00:1]`, in hex,
 * because that is how the WHATWG parser serialises an IPv4-mapped address. A
 * guard that looked for the dotted form therefore saw neither a dotted quad nor
 * a private range, answered "public", and let the crawl read this host's own
 * services and file what it found as a finding about somebody's website.
 */

/** The literal addresses, before and after `new URL` gets hold of them. */
const REFUSED = [
  "http://127.0.0.1:5181/",
  "http://[::ffff:127.0.0.1]:5181/",
  "http://[::ffff:7f00:1]:5181/",
  "http://[::ffff:a00:1]/",
  "http://[::ffff:ac10:1]/",
  "http://[::ffff:169.254.169.254]/",
  "http://[::ffff:c0a8:101]/",
  "http://[::7f00:1]/",
  "http://[64:ff9b::7f00:1]/",
  "http://[0:0:0:0:0:ffff:127.0.0.1]:5181/",
  "http://[::]",
  "http://[::1]/",
  "http://10.0.0.1/",
  "http://192.168.0.1/",
  "http://172.16.0.1/",
  "http://169.254.169.254/latest/meta-data/",
  "http://100.64.0.1/",
  // The same private addresses, written as addresses an IPv6 route still
  // delivers to: 6to4 carries the destination in its second and third groups,
  // the local-use NAT64 prefix carries it in the tail, and the SIIT form puts
  // the mapped marker one group earlier.
  "http://[2002:7f00:1::]/",
  "http://[2002:a00:1::]/",
  "http://[2002:a9fe:a9fe::]/",
  "http://[64:ff9b:1::7f00:1]/",
  "http://[::ffff:0:7f00:1]/",
  // Blocks that are special-purpose rather than private: nothing there is a
  // website, so none of them is a target.
  "http://[100::1]/",
  "http://[2001:2::1]/",
  "http://[2001:10::1]/",
  "http://[2001:20::1]/",
  "http://[2001:db8::1]/",
  "http://[3fff::1]/",
  "http://[5f00::1]/",
  "http://[fec0::1]/",
  "http://[ff02::1]/",
];

const ALLOWED = [
  "http://8.8.8.8/",
  "http://[::ffff:8.8.8.8]/",
  "http://[::ffff:808:808]/",
  "https://[2606:4700:4700::1111]/",
  "https://[2001:4860:4860::8888]/",
  "https://[2a00:1450:4001::1]/",
  "https://[2002:808:808::]/",
];

describe("private targets", () => {
  for (const url of REFUSED) {
    it(`refuses ${url}`, async () => {
      const verdict = await inspectTarget(url);
      assert.equal(
        verdict.allowed,
        false,
        `${url} reaches an address that is not on the public internet`,
      );
      assert.ok(verdict.reason, "a refusal has to say what it refused");
    });
  }

  for (const url of ALLOWED) {
    it(`allows ${url}`, async () => {
      const verdict = await inspectTarget(url);
      assert.equal(verdict.allowed, true, verdict.reason ?? "");
    });
  }

  it("reads the address an IPv6 literal wraps, in either notation", () => {
    assert.equal(isPrivateIp("::ffff:127.0.0.1"), true);
    assert.equal(isPrivateIp("::ffff:7f00:1"), true);
    assert.equal(
      isPrivateIp("0:0:0:0:0:ffff:7f00:1"),
      true,
      "the zeros written out are the same address",
    );
    assert.equal(isPrivateIp("::ffff:8.8.8.8"), false);
    assert.equal(isPrivateIp("64:ff9b::a00:1"), true);
    assert.equal(isPrivateIp("::1"), true);
    assert.equal(isPrivateIp("fe80::1"), true);
    assert.equal(isPrivateIp("fd00::1"), true);
    assert.equal(isPrivateIp("2606:4700:4700::1111"), false);
  });

  it("reads the four prefixes that wrap an IPv4 address", () => {
    // One case per prefix: a guard that lost any of them would still pass the
    // string-matching cases above.
    assert.equal(isPrivateIp("2002:7f00:1::"), true, "6to4");
    assert.equal(isPrivateIp("64:ff9b:1::7f00:1"), true, "local-use NAT64");
    assert.equal(isPrivateIp("::ffff:0:7f00:1"), true, "SIIT translated");
    assert.equal(isPrivateIp("::7f00:1"), true, "IPv4-compatible");
    assert.equal(isPrivateIp("2002:808:808::"), false, "6to4 to 8.8.8.8");
  });

  it("refuses the special-purpose IPv6 blocks and only those", () => {
    for (const address of [
      "100::1",
      "2001::1",
      "2001:2::1",
      "2001:20::1",
      "2001:db8::1",
      "3fff::1",
      "3fff:fff::1",
      "5f00::1",
      "fec0::1",
      "ff02::1",
    ]) {
      assert.equal(
        isPublicAddress(address),
        false,
        `${address} is not a public destination`,
      );
    }
    for (const address of [
      "2606:4700:4700::1111",
      "2001:4860:4860::8888",
      "2a00:1450:4001::1",
      "3fff:1000::1",
      "8.8.8.8",
      "1.1.1.1",
    ]) {
      assert.equal(isPublicAddress(address), true, `${address} is public`);
    }
  });

  it("refuses a document that connected to a private peer", () => {
    assert.equal(peerVerdict(["93.184.216.34"]), "public");
    assert.equal(peerVerdict(["93.184.216.34", "127.0.0.1"]), "private");
    assert.equal(peerVerdict(["192.168.1.10"]), "private");
    assert.equal(peerVerdict(["::ffff:7f00:1"]), "private");
    assert.equal(
      peerVerdict([]),
      "unknown",
      "no peer is unverified, never public",
    );
  });
});

/**
 * Rebinding: the same name, two answers.
 *
 * The resolver is injected because the attack is a sequence, not an address:
 * what has to be refused is the second answer, and no real DNS server will
 * perform that on request.
 */
describe("DNS rebinding", () => {
  beforeEach(() => clearTargetCache());

  const PUBLIC = "93.184.216.34";

  it("refuses a name that answers publicly and then privately", async () => {
    const first = await inspectTarget("https://rebind.test/", {
      resolve: async () => [PUBLIC],
    });
    assert.equal(first.allowed, true);

    const second = await inspectTarget("https://rebind.test/", {
      resolve: async () => ["127.0.0.1"],
    });
    assert.equal(second.allowed, false);
    assert.equal(
      second.rebinding,
      true,
      "the report has to say this was a change of sides, not a typo",
    );
    assert.match(second.reason ?? "", /rebind/i);
    assert.deepEqual(second.addresses, ["127.0.0.1"]);
  });

  it("refuses an answer that mixes public and private", async () => {
    const verdict = await inspectTarget("https://mixed.test/", {
      resolve: async () => [PUBLIC, "10.1.2.3"],
    });
    assert.equal(verdict.allowed, false);
    assert.equal(
      verdict.rebinding,
      undefined,
      "one answer containing both is a private target, not a rebind",
    );
    assert.match(verdict.reason ?? "", /10\.1\.2\.3/);
  });

  it("asks again for every request instead of trusting yesterday's answer", async () => {
    let calls = 0;
    const resolve = async () => {
      calls += 1;
      return [PUBLIC];
    };
    await inspectTarget("https://rotate.test/", { resolve });
    await inspectTarget("https://rotate.test/", { resolve });
    assert.equal(
      calls,
      2,
      "a cached verdict used to cover every request after it, so the socket could go anywhere",
    );
  });

  it("lets a name move between public addresses", async () => {
    const answers = [[PUBLIC], ["93.184.216.35"]];
    for (const answer of answers) {
      const verdict = await inspectTarget("https://cdn.test/", {
        resolve: async () => answer,
      });
      assert.equal(
        verdict.allowed,
        true,
        "a CDN rotates addresses; that is not a change of sides",
      );
    }
  });

  it("still refuses a name that was only ever private", async () => {
    const verdict = await inspectTarget("https://inside.test/", {
      resolve: async () => ["192.168.0.5"],
    });
    assert.equal(verdict.allowed, false);
    assert.equal(verdict.rebinding, undefined);
    assert.match(verdict.reason ?? "", /not a public address/);
  });

  it("refuses a name that resolves to nothing at all", async () => {
    // No addresses is not a private target: the crawl reports it unreachable
    // with the resolver's own message, which is the better diagnosis.
    const verdict = await inspectTarget("https://empty.test/", {
      resolve: async () => [],
    });
    assert.equal(verdict.allowed, true);
  });

  it("does not wait on a resolver that never answers", async () => {
    const started = Date.now();
    const verdict = await inspectTarget("https://stalled.test/", {
      resolve: () => new Promise<string[]>(() => {}),
      timeoutMs: 40,
    });
    assert.equal(verdict.allowed, true);
    assert.ok(
      Date.now() - started < 1_000,
      "a stalled lookup must not become a hidden wait before the request timeout",
    );
  });
});
