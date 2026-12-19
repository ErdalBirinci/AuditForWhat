import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuditResult, Finding } from "./types.js";

/**
 * Operational surfaces: durable run status, Prometheus metrics, demo quota,
 * bulk triage and tracker exports. The status file is pointed at a temporary
 * directory so the test can read back what was written.
 */
const root = mkdtempSync(join(tmpdir(), "operations-"));
process.env.SA_PERSIST_DIR = join(root, "audits");
process.env.SA_TRIAGE_DIR = join(root, "triage");

const {
  markRunning,
  markDone,
  markFailed,
  markCancelled,
  recoverInterrupted,
  getRun,
  statusStats,
} = await import("./auditStatus.js");
const { saveAudit } = await import("./store.js");
const { serve } = await import("./testkit");

const FIXED = new Date("2026-08-01T10:00:00.000Z");

async function readJson<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

function finding(id: string, severity: Finding["severity"] = "high"): Finding {
  return {
    id,
    framework: "gdpr",
    article: "Art. 5",
    title: `Control ${id}`,
    verdict: "fail",
    severity,
    confidence: "high",
    evidence: ["https://example.eu/privacy"],
    detail: "Detail for the control.",
    remediation: "Fix the control.",
  };
}

function auditWith(id: string, findings: Finding[]): AuditResult {
  return {
    id,
    version: "1.0.0",
    target: "https://example.eu",
    canonicalUrl: "https://example.eu/",
    finishedAt: FIXED.toISOString(),
    durationMs: 1200,
    scorecard: { overall: 41, verdict: "fail" },
    territoriality: { hostingRegion: "EU", binding: [] },
    engine: { primary: "heuristic" },
    crawl: { pages: [], requested: 0, discovered: 0 },
    frameworks: [{ id: "GDPR", binding: true, findings }],
  } as unknown as AuditResult;
}

describe("durable audit status", () => {
  it("records each run outcome and writes the status file", () => {
    markRunning("audit_ops_done", "https://example.eu", "operator", FIXED);
    assert.equal(getRun("audit_ops_done")?.status, "running");
    markDone("audit_ops_done", FIXED);
    assert.equal(getRun("audit_ops_done")?.status, "done");
    assert.equal(getRun("audit_ops_done")?.finishedAt, FIXED.toISOString());

    markRunning("audit_ops_failed", "https://example.eu", "demo", FIXED);
    markFailed("audit_ops_failed", "boom", FIXED);
    assert.equal(getRun("audit_ops_failed")?.status, "failed");
    assert.equal(getRun("audit_ops_failed")?.error, "boom");

    markRunning(
      "audit_ops_cancelled",
      "https://example.eu",
      "scheduled",
      FIXED,
    );
    markCancelled("audit_ops_cancelled", FIXED);
    assert.equal(getRun("audit_ops_cancelled")?.status, "cancelled");

    const written = JSON.parse(
      readFileSync(join(root, "audit-status.json"), "utf8"),
    ) as { runs: { id: string; status: string }[] };
    assert.ok(
      written.runs.some(
        (row) => row.id === "audit_ops_done" && row.status === "done",
      ),
    );
  });

  it("marks runs left running after a restart as interrupted", () => {
    markRunning(
      "audit_ops_interrupted",
      "https://example.eu",
      "recheck",
      FIXED,
    );
    assert.equal(recoverInterrupted(FIXED), 1);
    const run = getRun("audit_ops_interrupted");
    assert.equal(run?.status, "interrupted");
    assert.match(run?.error ?? "", /restarted/i);
    assert.equal(statusStats().interrupted >= 1, true);
  });
});

describe("operational routes", () => {
  it("serves run status, metrics and the demo quota without a token", async () => {
    const { base, close } = await serve();
    try {
      const status = await fetch(`${base}/api/audits/status`);
      assert.equal(status.status, 200);
      const body = await readJson<{
        stats: { total: number; interrupted: number };
        runs: { id: string }[];
      }>(status);
      assert.ok(body.stats.total >= 4);
      assert.ok(body.stats.interrupted >= 1);
      assert.ok(body.runs.some((row) => row.id === "audit_ops_done"));

      const one = await fetch(
        `${base}/api/audits/audit_ops_interrupted/status`,
      );
      assert.equal(one.status, 200);
      assert.equal(
        (await readJson<{ status: string }>(one)).status,
        "interrupted",
      );
      const missing = await fetch(
        `${base}/api/audits/audit_ops_missing/status`,
      );
      assert.equal(missing.status, 404);

      const metrics = await fetch(`${base}/api/metrics`);
      assert.equal(metrics.status, 200);
      assert.match(metrics.headers.get("content-type") ?? "", /text\/plain/);
      const text = await metrics.text();
      for (const name of [
        "auditforwhat_audits_started_total",
        "auditforwhat_audits_interrupted_total",
        "auditforwhat_queue_running",
        "auditforwhat_store_audits",
        "auditforwhat_uptime_seconds",
      ]) {
        assert.match(text, new RegExp(`^${name} \\d+`, "m"));
      }
      assert.doesNotMatch(text, /audit_ops_done|example\.eu/);

      const quota = await fetch(`${base}/api/demo/quota`);
      assert.equal(quota.status, 200);
      const q = await readJson<{
        limit: number;
        remaining: number;
        resetAt: string;
        windowSeconds: number;
      }>(quota);
      assert.ok(q.limit > 0);
      assert.ok(q.remaining >= 0 && q.remaining <= q.limit);
      assert.ok(!Number.isNaN(Date.parse(q.resetAt)));
      assert.ok(q.windowSeconds > 0);
    } finally {
      await close();
    }
  });

  it("counts a demo attempt against the quota", async () => {
    const { base, close } = await serve();
    try {
      const before = await readJson<{ remaining: number }>(
        await fetch(`${base}/api/demo/quota`),
      );
      await fetch(`${base}/api/demo/audits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const after = await readJson<{ remaining: number }>(
        await fetch(`${base}/api/demo/quota`),
      );
      assert.equal(after.remaining, before.remaining - 1);
    } finally {
      await close();
    }
  });
});

describe("bulk triage and tracker exports", () => {
  const audit = auditWith("audit_ops_routes", [
    finding("GDPR-A5C", "critical"),
    finding("GDPR-A6", "medium"),
  ]);

  it("records and reopens several findings in one request", async () => {
    saveAudit(audit);
    const { base, close } = await serve();
    try {
      const accepted = await fetch(
        `${base}/api/audits/${audit.id}/triage/bulk`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            findingIds: ["GDPR-A5C", "GDPR-A6"],
            state: "accepted",
            note: "Tracked in the platform backlog.",
            owner: "Platform",
            dueDate: "2026-09-30",
          }),
        },
      );
      assert.equal(accepted.status, 200);
      const body = await readJson<{
        entries: { findingId: string; owner: string }[];
        counts: { accepted: number; open: number };
      }>(accepted);
      assert.equal(body.entries.length, 2);
      assert.equal(body.entries[0]?.owner, "Platform");
      assert.equal(body.counts.accepted, 2);
      assert.equal(body.counts.open, 0);

      const reasonless = await fetch(
        `${base}/api/audits/${audit.id}/triage/bulk`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            findingIds: ["GDPR-A5C"],
            state: "fixed",
          }),
        },
      );
      assert.equal(reasonless.status, 400);
      assert.match(
        (await readJson<{ error: string }>(reasonless)).error,
        /reason/,
      );

      const unknown = await fetch(
        `${base}/api/audits/${audit.id}/triage/bulk`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            findingIds: ["GDPR-NOPE"],
            state: "accepted",
            note: "Not a finding.",
          }),
        },
      );
      assert.equal(unknown.status, 404);

      const empty = await fetch(`${base}/api/audits/${audit.id}/triage/bulk`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ findingIds: [], state: "accepted" }),
      });
      assert.equal(empty.status, 400);

      const reopened = await fetch(
        `${base}/api/audits/${audit.id}/triage/bulk`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            findingIds: ["GDPR-A5C", "GDPR-A6"],
            state: "open",
          }),
        },
      );
      assert.equal(reopened.status, 200);
      assert.equal(
        (await readJson<{ entries: unknown[] }>(reopened)).entries.length,
        0,
      );
    } finally {
      await close();
    }
  });

  it("exports open findings as tracker CSVs and refuses bad channels", async () => {
    saveAudit(audit);
    const { base, close } = await serve();
    try {
      for (const [tracker, header] of [
        ["jira", "Summary,Description,Issue Type,Priority,Labels"],
        ["linear", "Title,Description,Priority,Labels"],
        ["asana", "Name,Notes,Priority,Tags"],
      ] as const) {
        const res = await fetch(`${base}/api/audits/${audit.id}/integrations`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ channel: tracker }),
        });
        assert.equal(res.status, 200);
        const body = await readJson<{
          filename: string;
          contentType: string;
          content: string;
        }>(res);
        assert.equal(body.filename, `auditforwhat-example.eu-${tracker}.csv`);
        assert.match(body.contentType, /text\/csv/);
        assert.ok(body.content.startsWith(header));
        assert.match(body.content, /GDPR-A5C/);
        assert.match(body.content, /GDPR-A6/);
      }

      const bad = await fetch(`${base}/api/audits/${audit.id}/integrations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel: "carrier-pigeon" }),
      });
      assert.equal(bad.status, 400);

      const badEmail = await fetch(
        `${base}/api/audits/${audit.id}/integrations`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            channel: "email",
            destination: "not-an-email",
          }),
        },
      );
      assert.equal(badEmail.status, 400);

      const missing = await fetch(
        `${base}/api/audits/audit_ops_nope/integrations`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ channel: "jira" }),
        },
      );
      assert.equal(missing.status, 404);
    } finally {
      await close();
    }
  });
});
