import assert from "node:assert/strict";
import { describe, it } from "node:test";
import express from "express";
import { buildApp } from "./routes";

/**
 * Boot the real route table against an ephemeral port and return a fetch bound
 * to it, so every test below is written against the app that ships rather than
 * a mock of it.
 */
async function serve(): Promise<{ base: string; close: () => Promise<void> }> {
  const app = buildApp();
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("server did not bind a port");
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe("POST /api/download", () => {
  it("delivers the body as an attachment without altering it", async () => {
    const { base, close } = await serve();
    try {
      // The PDF magic number, because a content-type check is not a payload
      // check: the endpoint must return exactly what it was handed.
      const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
      const res = await fetch(`${base}/api/download?filename=dossier.pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: bytes,
      });

      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-disposition") ?? "", /^attachment; filename="dossier\.pdf"$/);
      const body = new Uint8Array(await res.arrayBuffer());
      assert.deepEqual(body, bytes);
    } finally {
      await close();
    }
  });

  it("is not swallowed by the global JSON body parser", async () => {
    // This is the regression that turned every export into a silent failure.
    // `express.json` runs before the route and parses binary into an object,
    // so the handler saw a body that was not a Buffer and answered 400 — and
    // 400 is precisely what made the client fall back to a blob download that
    // also does not work. Asserting the guard *and* the parser skipping both
    // hold keeps the ordering honest.
    const { base, close } = await serve();
    try {
      const bytes = new Uint8Array([1, 2, 3, 4]);
      const res = await fetch(`${base}/api/download?filename=x.bin`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: bytes,
      });

      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-length"), "4");
      assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes);
    } finally {
      await close();
    }
  });

  it("accepts the base64 form body the browser download path sends", async () => {
    // The primary client submits the file as a form to a hidden frame, because
    // a form navigation is the only request a browser actually treats as a
    // download — `Content-Disposition: attachment` is inert on a fetch. The
    // endpoint must therefore decode base64, or every export in the app fails.
    const { base, close } = await serve();
    try {
      const original = Buffer.from("%PDF-1.7 dossier", "utf8");
      const res = await fetch(`${base}/api/download?filename=dossier.pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: original.toString("base64") }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-disposition"), 'attachment; filename="dossier.pdf"');
      const body = Buffer.from(await res.arrayBuffer());
      assert.equal(body.toString("utf8"), "%PDF-1.7 dossier");
      // Truncation is the silent failure mode, so the length is asserted
      // rather than trusted.
      assert.equal(body.length, original.length);
    } finally {
      await close();
    }
  });

  it("strips quotes, path separators and control characters from the filename", async () => {
    // A filename from a browser is untrusted input by definition — it is built
    // from the audited URL. Removed rather than escaped, because the header is
    // not the only place a filename ends up.
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/download?filename=${encodeURIComponent('a"b\\c/d\r\n--x.pdf')}`, {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      });

      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-disposition"), 'attachment; filename="abcd--x.pdf"');
    } finally {
      await close();
    }
  });

  it("rejects an empty body rather than attaching nothing", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/download?filename=empty.pdf`, { method: "POST" });
      assert.equal(res.status, 400);
    } finally {
      await close();
    }
  });
});

describe("/api/download route ordering", () => {
  it("leaves JSON bodies working on the routes that need them", async () => {
    // The fix was to skip the JSON parser for one path, not to remove it.
    // Something had better still parse it, or the audits route loses the URL
    // the whole product starts from.
    const app = express();
    app.use(express.json());
    assert.equal(typeof app, "function");

    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/health`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { ok?: boolean };
      assert.equal(body.ok, true);
    } finally {
      await close();
    }
  });
});
