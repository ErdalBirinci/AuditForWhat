import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

/**
 * What an engine with no token does when something is in front of it.
 *
 * `assertSafeBind` refuses to listen on a public interface without
 * `SA_API_TOKEN`, and that check is about the *listener*: a process bound to
 * 127.0.0.1 behind `cloudflared tunnel` is on the public internet while looking
 * perfectly loopback from the inside. The tunnel hostname is published in a
 * pointer document, so in that state anyone who reads it holds a complete,
 * unauthenticated audit store — every customer's dossier, every crawl this host
 * can start, and the mail endpoint.
 *
 * The second lock is in `requireOperator`: a request carrying a proxy's headers
 * is refused outright when no token is configured. It fails closed on purpose,
 * so a forged `x-forwarded-for` from a local caller costs that caller access
 * rather than granting it, and the local single-user case (no headers at all)
 * keeps working exactly as before.
 *
 * `SA_API_TOKEN` has to be empty before `./config` is imported, which reads the
 * environment once — hence the dynamic import below, and a test file of its own
 * rather than a case inside `security.test.ts`, which configures a token.
 */
process.env.SA_PERSIST = "0";
process.env.SA_API_TOKEN = "";

const { serve } = await import("./testkit");

const UI_DIR = join(tmpdir(), "auditforwhat-proxy-guard-ui");
mkdirSync(UI_DIR, { recursive: true });
writeFileSync(
  join(UI_DIR, "index.html"),
  "<!doctype html><title>console</title>",
);

after(() => rmSync(UI_DIR, { recursive: true, force: true }));

describe("an engine with no token behind a proxy", () => {
  it("refuses the audit store when a tunnel forwarded the request", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`, {
        headers: { "cf-connecting-ip": "203.0.113.7" },
      });
      assert.equal(res.status, 503);
      const body = (await res.json()) as { code?: string; error?: string };
      assert.equal(body.code, "token-required");
      assert.match(body.error ?? "", /SA_API_TOKEN/);
    } finally {
      await close();
    }
  });

  it("refuses every reverse proxy's own header, not just Cloudflare's", async () => {
    const { base, close } = await serve();
    try {
      for (const header of [
        "cf-ray",
        "x-forwarded-for",
        "x-real-ip",
        "forwarded",
      ]) {
        const res = await fetch(`${base}/api/audits`, {
          headers: { [header]: "1.2.3.4" },
        });
        assert.equal(
          res.status,
          503,
          `${header} marks the request as forwarded`,
        );
      }
    } finally {
      await close();
    }
  });

  it("refuses health too, because the address is public either way", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/health`, {
        headers: { "x-forwarded-for": "203.0.113.7" },
      });
      assert.equal(res.status, 503);
    } finally {
      await close();
    }
  });

  it("still answers a caller on this machine", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`);
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(await res.json()));
    } finally {
      await close();
    }
  });

  it("serves the UI it was built with, token or not", async () => {
    process.env.SERVE_UI = UI_DIR;
    const { base, close } = await serve();
    try {
      const page = await fetch(`${base}/`);
      assert.equal(page.status, 200);
      assert.match(page.headers.get("content-type") ?? "", /text\/html/);
      const forwarded = await fetch(`${base}/`, {
        headers: { "x-forwarded-for": "203.0.113.7" },
      });
      assert.equal(
        forwarded.status,
        200,
        "a bundle of public files is not a capability to protect",
      );
    } finally {
      delete process.env.SERVE_UI;
      await close();
    }
  });
});
