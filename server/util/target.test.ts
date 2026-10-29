import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPrivateIp } from "./http.js";
import { inspectTarget } from "./target.js";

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
  "http://[::]/",
  "http://[::1]/",
  "http://10.0.0.1/",
  "http://192.168.0.1/",
  "http://172.16.0.1/",
  "http://169.254.169.254/latest/meta-data/",
  "http://100.64.0.1/",
];

const ALLOWED = [
  "http://8.8.8.8/",
  "http://[::ffff:8.8.8.8]/",
  "http://[::ffff:808:808]/",
  "https://[2606:4700:4700::1111]/",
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
});
