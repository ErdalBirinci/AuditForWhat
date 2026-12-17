import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AuditResult } from "./types.js";

/*
 * The operator-facing features added on top of the sealed record: alert
 * preferences, the portfolio summary, per-finding history and share link
 * policy. Each module reads its directory at import, so the temporary root is
 * set before the first dynamic import.
 */
const root = mkdtempSync(join(tmpdir(), "sa-features-"));
process.env.SA_PERSIST = "1";
process.env.SA_PERSIST_DIR = join(root, "audits");
process.env.SA_TRIAGE_DIR = join(root, "triage");
process.env.SA_RESTORE_NOTES_DIR = join(root, "restore-notes");
process.env.SA_DELETIONS_FILE = join(root, "deletions.jsonl");
process.env.DATA_DIR = root;
process.env.ALERT_WEBHOOK_URL = "";
process.env.RESEND_API_KEY = "";

const { saveAudit, saveScreenshot } = await import("./store.js");
const { setTriage } = await import("./triage.js");
const { serve } = await import("./testkit.js");
const {
  alertAllowed,
  effectiveWebhook,
  inQuietHours,
  publicAlertSettings,
  resetAlertSettings,
  updateAlertSettings,
} = await import("./alertSettings.js");
const { findingHistoryFor } = await import("./findingHistory.js");
const { portfolioSummary } = await import("./portfolio.js");

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

function finding(
  id: string,
  severity: string,
  verdict: "pass" | "warn" | "fail",
) {
  return { id, title: `Finding ${id}`, severity, verdict };
}

function record(
  id: string,
  options: {
    target?: string;
    finishedAt?: string;
    score?: number;
    findings?: ReturnType<typeof finding>[];
  } = {},
): AuditResult {
  const at = options.finishedAt ?? new Date().toISOString();
  const target = options.target ?? "https://features.example/";
  return {
    id,
    target,
    canonicalUrl: target,
    startedAt: at,
    finishedAt: at,
    durationMs: 1,
    operator: null,
    provider: null,
    scorecard: { overall: options.score ?? 70, verdict: "warn" },
    territoriality: { hostingRegion: "eu", binding: [] },
    engine: { primary: "rule" },
    ledger: [],
    seal: { root: "0", sealedAt: at, keyId: "k" },
    frameworks: [
      {
        id: "gdpr",
        binding: true,
        findings: options.findings ?? [],
      },
    ],
  } as unknown as AuditResult;
}

describe("alert settings and notification preferences", () => {
  it("saves a webhook without returning its full secret, and falls back to env", () => {
    resetAlertSettings();
    const saved = updateAlertSettings({
      webhookUrl: "https://hooks.example.test/services/T0/B0/secret42",
      events: { dueSoon: false },
      quietHours: { enabled: true, start: "22:00", end: "07:00" },
    });
    assert.equal(saved.configured, true);
    assert.equal(saved.source, "settings");
    assert.ok(saved.hint?.endsWith("…et42"));
    assert.ok(!JSON.stringify(saved).includes("secret42"));
    assert.equal(saved.events.dueSoon, false);
    assert.equal(saved.events.regressions, true);
    const disk = readFileSync(join(root, "alerts", "settings.json"), "utf8");
    assert.match(disk, /hooks\.example\.test/);

    updateAlertSettings({ webhookUrl: null });
    assert.equal(effectiveWebhook(), null);
    assert.equal(publicAlertSettings().source, null);
  });

  it("refuses bad addresses, unknown events and malformed clock times", () => {
    resetAlertSettings();
    assert.throws(() =>
      updateAlertSettings({ webhookUrl: "ftp://example.test" }),
    );
    assert.throws(() => updateAlertSettings({ events: { invented: true } }));
    assert.throws(() =>
      updateAlertSettings({ quietHours: { start: "25:99" } }),
    );
    assert.throws(() => updateAlertSettings({ events: { dueSoon: "yes" } }));
    assert.equal(publicAlertSettings().configured, false);
  });

  it("gates each event and applies quiet hours across midnight", () => {
    resetAlertSettings();
    updateAlertSettings({
      events: { regressions: false },
      quietHours: { enabled: true, start: "22:00", end: "07:00" },
    });
    const late = new Date(2026, 0, 1, 23, 30);
    const early = new Date(2026, 0, 1, 6, 59);
    const morning = new Date(2026, 0, 1, 7, 0);
    const noon = new Date(2026, 0, 1, 12, 0);
    assert.equal(inQuietHours(late), true);
    assert.equal(inQuietHours(early), true);
    assert.equal(inQuietHours(morning), false);
    assert.equal(inQuietHours(noon), false);
    assert.equal(alertAllowed("dueSoon", late).allowed, false);
    assert.equal(alertAllowed("regressions", noon).allowed, false);
    assert.equal(alertAllowed("dueSoon", noon).allowed, true);

    updateAlertSettings({
      events: { regressions: true },
      quietHours: { enabled: false },
    });
    assert.equal(alertAllowed("regressions", noon).allowed, true);
    resetAlertSettings();
  });

  it("exposes GET/PUT and a test button that refuses an invalid URL", async () => {
    const { base, close } = await serve();
    resetAlertSettings();
    try {
      const initial = await fetch(`${base}/api/settings/alerts`);
      assert.equal(initial.status, 200);
      const empty = (await initial.json()) as { configured: boolean };
      assert.equal(empty.configured, false);

      const saved = await fetch(`${base}/api/settings/alerts`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          webhookUrl: "https://hooks.example.test/services/T1/B1/abcdefgh",
          events: { newCritical: false, dueSoon: true },
          quietHours: { enabled: true, start: "21:30", end: "06:30" },
        }),
      });
      assert.equal(saved.status, 200);
      const body = (await saved.json()) as {
        configured: boolean;
        hint?: string;
        events: { newCritical: boolean; dueSoon: boolean };
        quietHours: { enabled: boolean; start: string; end: string };
      };
      assert.equal(body.configured, true);
      assert.equal(body.events.newCritical, false);
      assert.equal(body.events.dueSoon, true);
      assert.equal(body.quietHours.start, "21:30");
      assert.ok(!(body.hint ?? "").includes("abcdefgh"));

      const readBack = (await (
        await fetch(`${base}/api/settings/alerts`)
      ).json()) as typeof body;
      assert.equal(readBack.quietHours.enabled, true);
      assert.equal(readBack.events.newCritical, false);

      const bad = await fetch(`${base}/api/settings/alerts`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ events: { nope: true } }),
      });
      assert.equal(bad.status, 400);

      const badTest = await fetch(`${base}/api/settings/alerts/test`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ webhookUrl: "not a url" }),
      });
      assert.equal(badTest.status, 400);
    } finally {
      resetAlertSettings();
      await close();
    }
  });
});

describe("finding history and portfolio", () => {
  const target = "https://history.example/";
  saveAudit(
    record("audit_hist_1", {
      target,
      finishedAt: "2026-01-01T00:00:00.000Z",
      score: 60,
      findings: [
        finding("f.critical", "critical", "fail"),
        finding("f.high", "high", "warn"),
      ],
    }),
  );
  saveAudit(
    record("audit_hist_2", {
      target,
      finishedAt: "2026-02-01T00:00:00.000Z",
      score: 70,
      findings: [
        finding("f.critical", "critical", "pass"),
        finding("f.high", "high", "warn"),
        finding("f.new", "high", "fail"),
      ],
    }),
  );
  saveAudit(
    record("audit_hist_3", {
      target,
      finishedAt: "2026-03-01T00:00:00.000Z",
      score: 65,
      findings: [
        finding("f.critical", "critical", "fail"),
        finding("f.high", "high", "warn"),
        finding("f.new", "high", "fail"),
      ],
    }),
  );
  setTriage(
    "audit_hist_3",
    "f.critical",
    {
      state: "accepted",
      owner: "Legal",
      dueDate: "2026-03-05",
      note: "Tracked until fix",
    },
    new Date("2026-03-02T00:00:00.000Z"),
  );
  setTriage(
    "audit_hist_3",
    "f.high",
    {
      state: "accepted",
      owner: "Ops",
      dueDate: "2026-12-20",
      note: "Planned in sprint",
    },
    new Date("2026-03-02T00:00:00.000Z"),
  );

  it("reports a finding returning after it was fixed", () => {
    const latest = record("audit_hist_3", {
      target,
      finishedAt: "2026-03-01T00:00:00.000Z",
      score: 65,
      findings: [
        finding("f.critical", "critical", "fail"),
        finding("f.high", "high", "warn"),
        finding("f.new", "high", "fail"),
      ],
    });
    const history = findingHistoryFor(latest);
    assert.deepEqual(
      history.audits.map((entry) => entry.id),
      ["audit_hist_1", "audit_hist_2", "audit_hist_3"],
    );
    const critical = history.findings.find((row) => row.id === "f.critical");
    assert.deepEqual(
      critical?.points.map((point) => point.verdict),
      ["fail", "pass", "fail"],
    );
    const added = history.findings.find((row) => row.id === "f.new");
    assert.deepEqual(
      added?.points.map((point) => point.verdict),
      [null, "fail", "fail"],
    );
  });

  it("summarises open criticals and the nearest deadlines", () => {
    const portfolio = portfolioSummary(new Date("2026-12-17T12:00:00.000Z"));
    const site = portfolio.sites.find((entry) => entry.target === target);
    assert.ok(site, "the target should appear in the portfolio");
    assert.equal(site.score, 65);
    assert.equal(site.openCritical, 1);
    assert.equal(site.openHigh, 2);
    assert.equal(site.overdue, 1);
    assert.equal(site.dueSoon, 1);
    assert.equal(site.nextDueDate, "2026-03-05");
    assert.deepEqual(site.trend, [60, 70, 65]);
  });

  it("serves both summaries over the API and refuses an unknown audit", async () => {
    const { base, close } = await serve();
    try {
      const history = await fetch(
        `${base}/api/audits/audit_hist_3/finding-history`,
      );
      assert.equal(history.status, 200);
      const data = (await history.json()) as {
        findings: { id: string; points: unknown[] }[];
      };
      assert.ok(data.findings.some((row) => row.id === "f.critical"));
      const missing = await fetch(
        `${base}/api/audits/audit_missing/finding-history`,
      );
      assert.equal(missing.status, 404);

      const portfolio = await fetch(`${base}/api/portfolio`);
      assert.equal(portfolio.status, 200);
      const body = (await portfolio.json()) as {
        sites: { target: string; openCritical: number }[];
        totals: { sites: number };
      };
      const site = body.sites.find((entry) => entry.target === target);
      assert.equal(site?.openCritical, 1);
      assert.ok(body.totals.sites >= 1);
    } finally {
      await close();
    }
  });
});

describe("share link policy", () => {
  it("checks password, policy, expiry and capture access", async () => {
    const { base, close } = await serve();
    try {
      saveAudit(
        record("audit_share_opts", {
          target: "https://share-options.example/",
        }),
      );
      const file = saveScreenshot("audit_share_opts", 1, PNG);
      assert.ok(file);

      const created = await fetch(`${base}/api/audits/audit_share_opts/share`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ttlDays: 7,
          password: "s3cret",
          allowDownload: false,
          watermark: "Confidential · Acme",
        }),
      });
      assert.equal(created.status, 201);
      const body = (await created.json()) as {
        path: string;
        expiresAt: string;
        options: {
          passwordProtected: boolean;
          allowDownload: boolean;
          watermark: string | null;
        };
      };
      const token = body.path.split("/").pop() ?? "";
      assert.match(token, /^share_/);
      assert.equal(body.options.passwordProtected, true);
      assert.equal(body.options.allowDownload, false);
      assert.equal(body.options.watermark, "Confidential · Acme");
      const days =
        (Date.parse(body.expiresAt) - Date.now()) / (24 * 60 * 60 * 1000);
      assert.ok(days > 6.9 && days <= 7, `lifetime was ${days} days`);

      const metaResponse = await fetch(`${base}/api/share/${token}/meta`);
      assert.equal(metaResponse.status, 200);
      const meta = (await metaResponse.json()) as Record<string, unknown>;
      assert.equal(meta.passwordProtected, true);
      assert.equal(meta.allowDownload, false);
      assert.equal(meta.watermark, "Confidential · Acme");
      assert.ok(!("password" in meta));
      assert.ok(!JSON.stringify(meta).includes("s3cret"));

      const refused = await fetch(`${base}/api/share/${token}`);
      assert.equal(refused.status, 403);
      assert.equal(
        ((await refused.json()) as { code?: string }).code,
        "share-password",
      );
      const wrong = await fetch(`${base}/api/share/${token}`, {
        headers: { "x-share-password": "wrong" },
      });
      assert.equal(wrong.status, 403);
      const opened = await fetch(`${base}/api/share/${token}`, {
        headers: { "x-share-password": "s3cret" },
      });
      assert.equal(opened.status, 200);
      assert.equal(
        ((await opened.json()) as { id?: string }).id,
        "audit_share_opts",
      );
      const queryOpened = await fetch(
        `${base}/api/share/${token}?password=${encodeURIComponent("s3cret")}`,
      );
      assert.equal(queryOpened.status, 200);

      const noPasswordCapture = await fetch(
        `${base}/api/share/${token}/captures/${file}`,
      );
      assert.equal(noPasswordCapture.status, 403);
      const capture = await fetch(
        `${base}/api/share/${token}/captures/${file}?password=s3cret`,
      );
      assert.equal(capture.status, 200);
      assert.deepEqual(new Uint8Array(await capture.arrayBuffer()), PNG);

      const badTtl = await fetch(`${base}/api/audits/audit_share_opts/share`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ttlDays: 0 }),
      });
      assert.equal(badTtl.status, 400);
      const shortPassword = await fetch(
        `${base}/api/audits/audit_share_opts/share`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password: "abc" }),
        },
      );
      assert.equal(shortPassword.status, 400);
      const badWatermark = await fetch(
        `${base}/api/audits/audit_share_opts/share`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ watermark: 42 }),
        },
      );
      assert.equal(badWatermark.status, 400);
    } finally {
      await close();
    }
  });
});
