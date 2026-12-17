import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import type { AuditOptions } from "./engine/orchestrator.js";
import type { AuditResult } from "./types.js";

/*
 * Stream recovery, the demo result lookup and server-side cancellation.
 *
 * The routes are exercised through the real app, with the orchestrator replaced
 * by a controllable fake so the tests never touch the network. The properties
 * under test are the ones that failed in the field: a dropped stream must not
 * kill the audit, a finished demo audit is readable by its random id, and Stop
 * actually aborts the server-side work without saving a record.
 */

process.env.SA_PERSIST = "0";
process.env.SA_API_TOKEN = "recovery-test-token";
process.env.SA_ALLOW_PRIVATE_TARGETS = "1";

const { serve } = await import("./testkit");
const { config } = await import("./config");

after(() => {
  delete process.env.SA_API_TOKEN;
  delete process.env.SA_ALLOW_PRIVATE_TARGETS;
});

const sample = JSON.parse(
  readFileSync(new URL("../src/sample/audit.json", import.meta.url), "utf8"),
) as AuditResult;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(
  check: () => T | undefined | null | false,
  ms = 2_000,
): Promise<T> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await delay(10);
  }
  throw new Error("timed out waiting for the expected state");
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function abortedError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}

function resultFor(options: AuditOptions): AuditResult {
  const now = new Date().toISOString();
  return {
    ...sample,
    id: options.auditId ?? `audit_${crypto.randomUUID()}`,
    target: options.url,
    canonicalUrl: options.url,
    operator: options.operator ?? null,
    startedAt: now,
    finishedAt: now,
    durationMs: 1,
  };
}

/** Reads the SSE response until the `started` frame and returns its id. */
async function readStarted(
  res: Response,
): Promise<{ id: string; drop: () => Promise<void> }> {
  assert.equal(res.status, 200);
  assert.ok(res.body, "the audit stream has a body");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (let i = 0; i < 20; i += 1) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const match = /"type":"started","auditId":"(audit_[a-z0-9-]+)"/i.exec(
      buffer,
    );
    if (match?.[1]) {
      return {
        id: match[1],
        drop: async () => {
          await reader.cancel().catch(() => undefined);
        },
      };
    }
  }
  throw new Error(`no started frame in stream: ${buffer.slice(0, 200)}`);
}

/** A fake run that waits until it is cancelled, then rejects. */
function cancellableRun() {
  let received: AuditOptions | null = null;
  const started = deferred<void>();
  const run = (options: AuditOptions): Promise<AuditResult> => {
    received = options;
    started.resolve();
    return new Promise<AuditResult>((_resolve, reject) => {
      if (options.signal?.aborted) {
        reject(abortedError());
        return;
      }
      options.signal?.addEventListener("abort", () => reject(abortedError()), {
        once: true,
      });
    });
  };
  return {
    run,
    started: started.promise,
    options: () => received,
  };
}

/** Polls a cancel route until the route's cleanup has removed the id. */
async function waitUntilCancelGone(url: string, token?: string): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    const res = await fetch(url, {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    if (res.status === 404) return;
    await delay(10);
  }
  throw new Error("cancel route did not clean up the finished audit");
}

describe("stream recovery and demo result lookup", () => {
  it("keeps a demo audit running after its stream closes and serves it by id", async () => {
    const gate = deferred<void>();
    let received: AuditOptions | null = null;
    const run = async (options: AuditOptions): Promise<AuditResult> => {
      received = options;
      await gate.promise;
      return resultFor(options);
    };
    const { base, close } = await serve({ runAudit: run });
    try {
      const res = await fetch(`${base}/api/demo/audits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "http://127.0.0.1/" }),
      });
      const { id, drop } = await readStarted(res);
      const options = await waitFor(() => received);
      assert.equal(options.auditId, id, "the stream id names the run");
      assert.equal(options.maxPages, config.crawl.demoMaxPages);

      // The visitor's connection disappears mid-run.
      await drop();
      await delay(60);
      assert.equal(
        options.signal?.aborted,
        false,
        "dropping the stream must not abort the audit",
      );

      const pending = await fetch(`${base}/api/demo/audits/${id}`);
      assert.equal(pending.status, 404, "not saved yet");

      gate.resolve();
      let record: AuditResult | null = null;
      const deadline = Date.now() + 2_000;
      while (Date.now() < deadline) {
        const r = await fetch(`${base}/api/demo/audits/${id}`);
        if (r.status === 200) {
          record = (await r.json()) as AuditResult;
          break;
        }
        await delay(20);
      }
      assert.ok(record, "the finished demo result is served by its id");
      assert.equal(record.id, id);
      assert.equal(record.target, "http://127.0.0.1/");

      const unknown = await fetch(
        `${base}/api/demo/audits/audit_00000000-0000-0000-0000-000000000000`,
      );
      assert.equal(unknown.status, 404);
    } finally {
      await close();
    }
  });
});

function startedIdFromStream(body: string): string {
  const match = /"type":"started","auditId":"(audit_[a-z0-9-]+)"/i.exec(body);
  assert.ok(match?.[1], `no started frame in stream: ${body.slice(0, 200)}`);
  return match[1];
}

describe("demo result endpoint", () => {
  it("serves a finished demo record by id without a token and marks it no-store", async () => {
    const { base, close } = await serve({
      runAudit: async (options) => resultFor(options),
    });
    try {
      const stream = await fetch(`${base}/api/demo/audits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "http://127.0.0.1/" }),
      });
      assert.equal(stream.status, 200);
      const id = startedIdFromStream(await stream.text());

      const result = await fetch(`${base}/api/demo/audits/${id}`);
      assert.equal(result.status, 200);
      assert.match(result.headers.get("cache-control") ?? "", /no-store/);
      const record = (await result.json()) as AuditResult;
      assert.equal(record.id, id);
      assert.equal(record.target, "http://127.0.0.1/");
    } finally {
      await close();
    }
  });

  it("does not expose an operator audit through the open demo route", async () => {
    const { base, close } = await serve({
      runAudit: async (options) => resultFor(options),
    });
    try {
      const stream = await fetch(`${base}/api/audits`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer recovery-test-token",
        },
        body: JSON.stringify({ url: "http://127.0.0.1/" }),
      });
      assert.equal(stream.status, 200);
      const id = startedIdFromStream(await stream.text());

      const stored = await fetch(`${base}/api/audits/${id}`, {
        headers: { authorization: "Bearer recovery-test-token" },
      });
      assert.equal(stored.status, 200);

      const demo = await fetch(`${base}/api/demo/audits/${id}`);
      assert.equal(demo.status, 404, "the demo route only serves demo runs");
    } finally {
      await close();
    }
  });
});

describe("server-side cancellation", () => {
  it("cancels a running demo audit without a token and saves no record", async () => {
    const fake = cancellableRun();
    const { base, close } = await serve({ runAudit: fake.run });
    try {
      const res = await fetch(`${base}/api/demo/audits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "http://127.0.0.1/" }),
      });
      const { id, drop } = await readStarted(res);
      await fake.started;

      const cancel = await fetch(`${base}/api/demo/audits/${id}/cancel`, {
        method: "POST",
      });
      assert.equal(cancel.status, 200);
      assert.deepEqual(await cancel.json(), { cancelled: true });
      await waitFor(() => (fake.options()?.signal?.aborted ? true : undefined));
      await waitUntilCancelGone(`${base}/api/demo/audits/${id}/cancel`);
      await drop();

      const after = await fetch(`${base}/api/demo/audits/${id}`);
      assert.equal(after.status, 404, "a cancelled audit has no result");
    } finally {
      await close();
    }
  });

  it("cancels a running operator audit only with the operator token", async () => {
    const fake = cancellableRun();
    const { base, close } = await serve({ runAudit: fake.run });
    try {
      const res = await fetch(`${base}/api/audits`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer recovery-test-token",
        },
        body: JSON.stringify({ url: "http://127.0.0.1/" }),
      });
      const { id, drop } = await readStarted(res);
      await fake.started;

      const unauthorised = await fetch(`${base}/api/audits/${id}/cancel`, {
        method: "POST",
      });
      assert.equal(unauthorised.status, 401);
      assert.equal(fake.options()?.signal?.aborted, false);

      const cancel = await fetch(`${base}/api/audits/${id}/cancel`, {
        method: "POST",
        headers: { authorization: "Bearer recovery-test-token" },
      });
      assert.equal(cancel.status, 200);
      assert.deepEqual(await cancel.json(), { cancelled: true });
      await waitFor(() => (fake.options()?.signal?.aborted ? true : undefined));
      await waitUntilCancelGone(
        `${base}/api/audits/${id}/cancel`,
        "recovery-test-token",
      );
      await drop();

      const stored = await fetch(`${base}/api/audits/${id}`, {
        headers: { authorization: "Bearer recovery-test-token" },
      });
      assert.equal(stored.status, 404, "a cancelled audit is not saved");
    } finally {
      await close();
    }
  });
});
