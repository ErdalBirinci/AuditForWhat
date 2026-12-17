import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import type { AuditResult } from "./types.js";

/*
 * Share links, end to end: the record, its pictures, and what a wipe does.
 *
 * Every module below reads its directory when it is imported, so the
 * environment is set before the first import. A test file is its own process
 * under `node --test`, which is what makes that safe here — and the directory
 * is a temporary one, so the suite never writes into `data/`.
 */
const root = mkdtempSync(join(tmpdir(), "sa-share-"));
process.env.SA_PERSIST = "1";
process.env.SA_PERSIST_DIR = join(root, "audits");
process.env.OPERATOR_HMAC_KEY = "share-restart-test-key";
process.env.SA_TRIAGE_DIR = join(root, "triage");
process.env.SA_RESTORE_NOTES_DIR = join(root, "restore-notes");
process.env.SA_DELETIONS_FILE = join(root, "deletions.jsonl");
process.env.DATA_DIR = root;

const { saveAudit, saveScreenshot } = await import("./store.js");
const { serve } = await import("./testkit.js");
const routesUrl = pathToFileURL(
  join(process.cwd(), "server", "routes.ts"),
).href;
const storeUrl = pathToFileURL(join(process.cwd(), "server", "store.ts")).href;

/** A 1×1 PNG. The bytes are asserted back, so they have to be a real image and
 *  not a marker: `/api/share/:token/captures/:file` streams the file it holds. */
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

/** Only the fields the store, the share route and the wipe actually read. */
/** Boot the real route table in a fresh process, with its own data directory. */
function serverScript(body: string): string {
  return `
    const { buildApp } = await import(${JSON.stringify(routesUrl)});
    const server = buildApp().listen(0, "127.0.0.1", async () => {
      try {
        const address = server.address();
        const port = typeof address === "object" && address ? address.port : 0;
        const base = "http://127.0.0.1:" + port;
        ${body}
      } catch (error) {
        console.error(error);
        server.close(() => process.exit(1));
      }
    });
  `;
}

function spawnFresh(
  script: string,
  env: Record<string, string>,
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", script],
    {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  return {
    status: result.status,
    stdout: typeof result.stdout === "string" ? result.stdout : "",
    stderr: typeof result.stderr === "string" ? result.stderr : "",
  };
}

function isolatedEnv(root: string, extra: Record<string, string> = {}) {
  return {
    DATA_DIR: root,
    SA_PERSIST: "1",
    SA_PERSIST_DIR: join(root, "audits"),
    SA_TRIAGE_DIR: join(root, "triage"),
    SA_RESTORE_NOTES_DIR: join(root, "restore-notes"),
    SA_DELETIONS_FILE: join(root, "deletions.jsonl"),
    OPERATOR_HMAC_KEY: "share-restart-test-key",
    ...extra,
  };
}

function record(id: string): AuditResult {
  const at = new Date().toISOString();
  return {
    id,
    target: "https://shared.example/",
    canonicalUrl: "https://shared.example/",
    startedAt: at,
    finishedAt: at,
    durationMs: 1,
    operator: null,
    scorecard: { overall: 70, verdict: "warn" },
    territoriality: { hostingRegion: "eu", binding: [] },
    engine: { primary: "rule" },
    ledger: [],
    seal: { root: "0", sealedAt: at, keyId: "k" },
  } as unknown as AuditResult;
}

async function createShare(base: string, id: string): Promise<string> {
  const response = await fetch(`${base}/api/audits/${id}/share`, {
    method: "POST",
  });
  assert.equal(response.status, 201);
  const body = (await response.json()) as { path?: string };
  const token =
    String(body.path ?? "")
      .split("/")
      .pop() ?? "";
  assert.match(token, /^share_/);
  return token;
}

describe("a shared dossier", () => {
  it("serves its pictures under the link's own token, with no operator token", async () => {
    const { base, close } = await serve();
    try {
      saveAudit(record("audit_shared_1"));
      const file = saveScreenshot("audit_shared_1", 1, PNG);
      assert.ok(file, "the capture should have been filed");
      const token = await createShare(base, "audit_shared_1");

      // No Authorization header: this is the reader the link was sent to. The
      // route used to answer 401 here, which is why a shared report drew every
      // picture as a failed tile.
      const response = await fetch(
        `${base}/api/share/${token}/captures/${file}`,
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "image/png");
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), PNG);
    } finally {
      await close();
    }
  });

  it("refuses pictures for a token it does not hold, and after revocation", async () => {
    const { base, close } = await serve();
    try {
      saveAudit(record("audit_shared_2"));
      const file = saveScreenshot("audit_shared_2", 1, PNG);
      assert.ok(file);
      const token = await createShare(base, "audit_shared_2");

      const unknown = await fetch(
        `${base}/api/share/share_not_a_link/captures/${file}`,
      );
      assert.equal(unknown.status, 404);

      const revoked = await fetch(`${base}/api/audits/audit_shared_2/share`, {
        method: "DELETE",
      });
      assert.equal(revoked.status, 200);
      const closed = await fetch(`${base}/api/share/${token}/captures/${file}`);
      assert.equal(closed.status, 404);
      const recordClosed = await fetch(`${base}/api/share/${token}`);
      assert.equal(recordClosed.status, 404);
    } finally {
      await close();
    }
  });
});

describe("a share link after a restart", () => {
  it("loads a signed link from the persisted share list", async () => {
    const { base, close } = await serve();
    let token = "";
    try {
      saveAudit(record("audit_restart_1"));
      token = await createShare(base, "audit_restart_1");
      assert.match(token, /^share_v1_.+\..+$/);
    } finally {
      await close();
    }
    const restarted = spawnFresh(
      serverScript(`
        const response = await fetch(
          base + "/api/share/" + encodeURIComponent(process.env.TEST_SHARE_TOKEN),
        );
        process.stdout.write(String(response.status));
        server.close(() => process.exit(0));
      `),
      { TEST_SHARE_TOKEN: token },
    );
    assert.equal(restarted.status, 0, restarted.stderr);
    assert.equal(
      restarted.stdout.trim(),
      "200",
      "a signed share link was dropped when the server restarted",
    );
  });
});

describe("share persistence trouble", () => {
  it("logs a corrupt shares.json, reports it in health, and still starts", () => {
    const corruptRoot = mkdtempSync(join(tmpdir(), "sa-share-corrupt-"));
    writeFileSync(join(corruptRoot, "shares.json"), "{not json");
    const result = spawnFresh(
      serverScript(`
        const health = await (await fetch(base + "/api/health")).json();
        process.stdout.write(JSON.stringify(health.shares));
        server.close(() => process.exit(0));
      `),
      isolatedEnv(corruptRoot),
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /\[shares\].*corrupt/i);
    assert.deepEqual(JSON.parse(result.stdout.trim()), {
      persisted: true,
      loaded: 0,
      error: "shares.json is corrupt",
    });
  });

  it("reports a save failure and does not mint a link that cannot persist", () => {
    const failRoot = mkdtempSync(join(tmpdir(), "sa-share-save-fail-"));
    mkdirSync(join(failRoot, "shares.json"));
    const failed = spawnFresh(
      serverScript(`
        const { saveAudit } = await import(${JSON.stringify(storeUrl)});
        saveAudit(JSON.parse(process.env.TEST_RECORD));
        const response = await fetch(base + "/api/audits/audit_save_fail_1/share", {
          method: "POST",
        });
        const body = await response.json();
        const health = await (await fetch(base + "/api/health")).json();
        process.stdout.write(JSON.stringify({ status: response.status, body, shares: health.shares }));
        server.close(() => process.exit(0));
      `),
      isolatedEnv(failRoot, {
        TEST_RECORD: JSON.stringify(record("audit_save_fail_1")),
      }),
    );
    assert.equal(failed.status, 0, failed.stderr);
    assert.match(failed.stderr, /\[shares\] could not save/);
    const outcome = JSON.parse(failed.stdout.trim()) as {
      status: number;
      body: { error?: string };
      shares: { persisted: boolean; loaded: number; error: string | null };
    };
    assert.equal(outcome.status, 500);
    assert.match(outcome.body.error ?? "", /could not be saved/);
    assert.equal(outcome.shares.error, "shares.json could not be saved");
    assert.equal(outcome.shares.loaded, 0);
    assert.equal(
      readFileSync(join(failRoot, "shares.json.tmp"), "utf8").startsWith("{"),
      true,
      "the failed write should have left its temp file for inspection",
    );
  });
});

describe("a share link is a capability, not a guessable address", () => {
  it("refuses a token whose last character was changed", async () => {
    const { base, close } = await serve();
    try {
      saveAudit(record("audit_tamper_1"));
      const token = await createShare(base, "audit_tamper_1");
      const last = token.slice(-1);
      const edited = token.slice(0, -1) + (last === "A" ? "B" : "A");

      const honest = await fetch(`${base}/api/share/${token}`);
      assert.equal(honest.status, 200);
      const tampered = await fetch(`${base}/api/share/${edited}`);
      assert.equal(
        tampered.status,
        404,
        "a token one character away from a real one opened a report",
      );
    } finally {
      await close();
    }
  });

  it("opens only the audit it was minted for, and no picture of another", async () => {
    const { base, close } = await serve();
    try {
      saveAudit(record("audit_scope_1"));
      saveAudit(record("audit_scope_2"));
      const own = saveScreenshot("audit_scope_1", 1, PNG);
      const foreign = saveScreenshot("audit_scope_2", 1, PNG);
      assert.ok(own && foreign);
      const token = await createShare(base, "audit_scope_1");

      const opened = (await (
        await fetch(`${base}/api/share/${token}`)
      ).json()) as { id?: string };
      assert.equal(opened.id, "audit_scope_1");

      // Knowing the neighbouring dossier's id does not turn this link into a
      // key for it, and naming its picture does not fetch it either.
      const other = await fetch(
        `${base}/api/share/${token}/captures/${foreign}`,
      );
      assert.equal(other.status, 404);
      const mine = await fetch(`${base}/api/share/${token}/captures/${own}`);
      assert.equal(mine.status, 200);
    } finally {
      await close();
    }
  });

  it("answers the public check for an exact id and nothing next to it", async () => {
    const { base, close } = await serve();
    try {
      saveAudit(record("audit_verify_7"));
      const exact = await fetch(`${base}/api/verify/audit_verify_7`);
      assert.equal(exact.status, 200);
      for (const guess of ["audit_verify_8", "audit_verify_6", "1", "2"]) {
        const miss = await fetch(`${base}/api/verify/${guess}`);
        assert.equal(miss.status, 404, `${guess} was answered`);
      }
    } finally {
      await close();
    }
  });
});

describe("a store wipe", () => {
  it("also disarms schedules and closes every share link", async () => {
    const { base, close } = await serve();
    try {
      saveAudit(record("audit_wipe_1"));
      const token = await createShare(base, "audit_wipe_1");
      const armed = await fetch(`${base}/api/schedules`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: "https://wipe.example/",
          intervalHours: 720,
        }),
      });
      assert.ok(armed.ok, `arming a schedule answered ${armed.status}`);

      const wiped = await fetch(`${base}/api/audits`, { method: "DELETE" });
      assert.equal(wiped.status, 200);
      const body = (await wiped.json()) as {
        cleared: number;
        schedules: number;
        shares: number;
      };
      assert.ok(body.cleared >= 1);
      assert.ok(body.schedules >= 1, "the armed schedule should be counted");
      assert.ok(body.shares >= 1, "the live link should be counted");

      // The point of counting them is that they are gone: a wipe that left the
      // crawl armed would refill the store on the next tick.
      const schedules = await fetch(`${base}/api/schedules`);
      assert.deepEqual(await schedules.json(), []);
      const shared = await fetch(`${base}/api/share/${token}`);
      assert.equal(shared.status, 404);
    } finally {
      await close();
    }
  });
});
