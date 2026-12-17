import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { awaitFinishedAudit } from "./auditRecovery";

const audit = { id: "audit_recovered", target: "https://example.com/" };

function notFound(): Error & { status: number } {
  const error = new Error("not found") as Error & { status: number };
  error.status = 404;
  return error;
}

describe("awaitFinishedAudit", () => {
  it("polls by id until the saved record arrives", async () => {
    const seen: string[] = [];
    const sleeps: number[] = [];
    let calls = 0;
    const result = await awaitFinishedAudit(
      "audit_recovered",
      new AbortController().signal,
      {
        fetchAudit: async (id) => {
          seen.push(id);
          calls += 1;
          if (calls < 3) throw notFound();
          return audit;
        },
        pollIntervalMs: 17,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.equal(result, audit);
    assert.deepEqual(seen, [
      "audit_recovered",
      "audit_recovered",
      "audit_recovered",
    ]);
    assert.deepEqual(sleeps, [17, 17]);
  });

  it("uses the three-second production poll interval by default", async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const result = await awaitFinishedAudit(
      "audit_recovered",
      new AbortController().signal,
      {
        fetchAudit: async () => {
          calls += 1;
          if (calls === 1) throw notFound();
          return audit;
        },
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    assert.equal(result, audit);
    assert.deepEqual(sleeps, [3000]);
  });

  it("stops waiting when the signal aborts during a poll delay", async () => {
    const controller = new AbortController();
    let calls = 0;
    const result = await awaitFinishedAudit(
      "audit_recovered",
      controller.signal,
      {
        fetchAudit: async () => {
          calls += 1;
          throw notFound();
        },
        sleep: async (_ms, signal) =>
          new Promise<void>((resolve) => {
            signal.addEventListener("abort", () => resolve(), { once: true });
            queueMicrotask(() => controller.abort());
          }),
      },
    );

    assert.equal(result, null);
    assert.equal(calls, 1);
  });

  it("gives up after repeated unreachable failures but resets on a 404", async () => {
    const outcomes = ["error", "error", "404", "error", "error", "ok"] as const;
    let calls = 0;
    const recovered = await awaitFinishedAudit(
      "audit_recovered",
      new AbortController().signal,
      {
        fetchAudit: async () => {
          const outcome = outcomes[calls];
          calls += 1;
          if (outcome === "error") throw new Error("network");
          if (outcome === "404") throw notFound();
          return audit;
        },
        unreachableLimit: 3,
        sleep: async () => {},
      },
    );

    assert.equal(recovered, audit);
    assert.equal(calls, 6);

    calls = 0;
    const failed = await awaitFinishedAudit(
      "audit_recovered",
      new AbortController().signal,
      {
        fetchAudit: async () => {
          calls += 1;
          throw new Error("network");
        },
        unreachableLimit: 3,
        sleep: async () => {},
      },
    );

    assert.equal(failed, null);
    assert.equal(calls, 3);
  });

  it("stops at the deadline while the audit is still pending", async () => {
    let clock = 0;
    let calls = 0;
    const result = await awaitFinishedAudit(
      "audit_recovered",
      new AbortController().signal,
      {
        fetchAudit: async () => {
          calls += 1;
          throw notFound();
        },
        now: () => clock,
        deadlineMs: 10,
        pollIntervalMs: 4,
        sleep: async (ms) => {
          clock += ms;
        },
      },
    );

    assert.equal(result, null);
    assert.equal(calls, 3);
  });
});
