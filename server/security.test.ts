import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

/**
 * The three holes this file exists to keep shut.
 *
 * Each of them was live: an unauthenticated request could point the crawler at
 * `127.0.0.1` and get a screenshot of whatever answered, any origin could read
 * and delete every stored audit because CORS reflected the caller, and the
 * dossier endpoint would mail arbitrary bytes to an arbitrary address. They are
 * tested through the real route table rather than against the helpers, because
 * the bug in each case was the wiring, not the predicate.
 *
 * `SA_API_TOKEN` and `SA_PERSIST` have to be set before `./testkit` pulls in
 * `./config`, which reads them once at import — hence the dynamic import. The
 * audit queue and store also live in that module graph, so a test that used a
 * static import would silently run against whatever the process environment
 * happened to be.
 */
process.env.SA_PERSIST = "0";
process.env.SA_API_TOKEN = "test-operator-token";
process.env.ALLOWED_ORIGINS = "http://127.0.0.1:5180";

const { serve } = await import("./testkit");
const { CORS_METHODS } = await import("./routes.js");

const TOKEN = "Bearer test-operator-token";

async function postAudit(
  base: string,
  url: string,
): Promise<{ status: number; body: { error?: string; code?: string } }> {
  const res = await fetch(`${base}/api/audits`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: TOKEN },
    body: JSON.stringify({ url }),
  });
  // A refusal is JSON; a started audit is an SSE stream. Only the refusal is
  // read here, and the stream is closed by aborting it below.
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) {
    await res.body?.cancel();
    return { status: res.status, body: {} };
  }
  return { status: res.status, body: (await res.json()) as { error?: string } };
}

describe("audit targets", () => {
  it("refuses a loopback address instead of crawling it", async () => {
    const { base, close } = await serve();
    try {
      // The exact request that used to produce a report about this host.
      const { status, body } = await postAudit(base, "http://127.0.0.1:8080/");
      assert.equal(status, 400);
      assert.equal(body.code, "private-target");
      assert.match(body.error ?? "", /SA_ALLOW_PRIVATE_TARGETS/);
    } finally {
      await close();
    }
  });

  it("refuses the cloud metadata address", async () => {
    const { base, close } = await serve();
    try {
      const { status, body } = await postAudit(
        base,
        "http://169.254.169.254/latest/meta-data/",
      );
      assert.equal(status, 400);
      assert.equal(body.code, "private-target");
    } finally {
      await close();
    }
  });

  it("refuses an audit whose provider is malformed instead of dropping it", async () => {
    const { base, close } = await serve();
    try {
      // The target is fine; only the party is wrong. Ignoring it would file the
      // customer's statement under the auditor's own name, and nobody would see
      // that until the document had been sent.
      const res = await fetch(`${base}/api/audits`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body: JSON.stringify({ url: "example.com", provider: { name: "  " } }),
      });
      const body = (await res.json()) as { error?: string };
      assert.equal(res.status, 400);
      assert.match(body.error ?? "", /provider\.name/);
    } finally {
      await close();
    }
  });

  it("refuses a private address written as a hostname", async () => {
    const { base, close } = await serve();
    try {
      for (const target of [
        "http://localhost:5181/",
        "http://10.0.0.5/",
        "http://192.168.1.1/",
        "http://[::1]:3000/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://printer.local/",
      ]) {
        const { status, body } = await postAudit(base, target);
        assert.equal(status, 400, `${target} must be refused`);
        assert.equal(body.code, "private-target", `${target} must say why`);
      }
    } finally {
      await close();
    }
  });

  it("refuses to schedule a crawl of a private address", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/schedules`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: TOKEN },
        body: JSON.stringify({
          url: "http://127.0.0.1:6379",
          intervalHours: 24,
        }),
      });
      const body = (await res.json()) as { code?: string };
      assert.equal(res.status, 400);
      assert.equal(body.code, "private-target");
    } finally {
      await close();
    }
  });
});

describe("CORS", () => {
  it("does not name an origin it was not configured to allow", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`, {
        headers: { origin: "https://evil.example", authorization: TOKEN },
      });
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get("access-control-allow-origin"),
        null,
        "a foreign origin must not be reflected",
      );
    } finally {
      await close();
    }
  });

  it("names the configured origin", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`, {
        headers: { origin: "http://127.0.0.1:5180", authorization: TOKEN },
      });
      assert.equal(
        res.headers.get("access-control-allow-origin"),
        "http://127.0.0.1:5180",
      );
    } finally {
      await close();
    }
  });

  it("does not preflight a delete for a foreign origin", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`, {
        method: "OPTIONS",
        headers: {
          origin: "https://evil.example",
          "access-control-request-method": "DELETE",
        },
      });
      assert.equal(res.headers.get("access-control-allow-origin"), null);
    } finally {
      await close();
    }
  });

  /**
   * Every verb the route table registers has to be preflightable.
   *
   * The allowlist is a second route table, and the two drift silently: an
   * endpoint that uses a verb no route used before passes every same-origin
   * test, passes curl, and is then refused by the browser, which sends the
   * preflight, reads a list that never named the verb, and drops the real
   * request without it ever reaching this server. The triage endpoint shipped
   * in exactly that state: `PUT`, registered and absent. This reads the route
   * table rather than a copy of it.
   */
  it("names a method for every verb the routes register", async () => {
    const source = readFileSync(
      new URL("./routes.ts", import.meta.url),
      "utf8",
    );
    const registered = new Set(
      [...source.matchAll(/app\.(get|post|put|patch|delete)\(/g)].map((match) =>
        (match[1] ?? "").toUpperCase(),
      ),
    );
    const allowed = new Set<string>(CORS_METHODS);

    assert.ok(registered.size > 3, "the route scan found almost nothing");
    for (const verb of registered) {
      assert.ok(
        allowed.has(verb),
        `${verb} is registered as a route and is not in the CORS allowlist: a browser will drop it after the preflight`,
      );
    }
    assert.ok(allowed.has("OPTIONS"), "the preflight is answered with OPTIONS");
  });

  it("preflights a put from the allowed origin, naming the verb", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/x/triage/Y`, {
        method: "OPTIONS",
        headers: {
          origin: "http://127.0.0.1:5180",
          "access-control-request-method": "PUT",
          "access-control-request-headers": "content-type",
        },
      });
      assert.equal(res.status, 204);
      assert.match(
        res.headers.get("access-control-allow-methods") ?? "",
        /PUT/,
        "a PUT whose preflight does not name it is discarded by the browser",
      );
    } finally {
      await close();
    }
  });
});

describe("operator token", () => {
  it("answers health without one, because a probe is not a capability", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/health`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { auth?: { required?: boolean } };
      assert.equal(body.auth?.required, true);
    } finally {
      await close();
    }
  });

  it("refuses an unauthenticated read of the audit list", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`);
      assert.equal(res.status, 401);
      assert.equal(
        res.headers.get("www-authenticate"),
        'Bearer realm="sovereign-auditor"',
      );
    } finally {
      await close();
    }
  });

  it("refuses an unauthenticated delete of every audit", async () => {
    const { base, close } = await serve();
    try {
      // This is the request that used to arrive from any page the operator
      // had open, and it used to answer 200 with a count.
      const res = await fetch(`${base}/api/audits`, { method: "DELETE" });
      assert.equal(res.status, 401);
    } finally {
      await close();
    }
  });

  it("refuses an unauthenticated mail of a dossier", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/deliver`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          auditId: "audit_whatever",
          email: "victim@example.com",
          pdf: "JVBERi0=",
        }),
      });
      assert.equal(res.status, 401);
    } finally {
      await close();
    }
  });

  it("refuses a wrong token, and a token in the wrong place", async () => {
    const { base, close } = await serve();
    try {
      const wrong = await fetch(`${base}/api/audits`, {
        headers: { authorization: "Bearer not-the-token" },
      });
      assert.equal(wrong.status, 401);

      const queryOnly = await fetch(
        `${base}/api/audits?token=test-operator-token`,
      );
      assert.equal(
        queryOnly.status,
        401,
        "a token in the URL is not a credential",
      );
    } finally {
      await close();
    }
  });

  it("marks what it answers as private and uncacheable", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`, {
        headers: { authorization: TOKEN },
      });
      assert.equal(res.status, 200);
      // One customer's store, reached with a bearer token. A shared proxy in
      // front of a tunnel stores a response that does not say otherwise.
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    } finally {
      await close();
    }
  });

  it("accepts the configured token", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits`, {
        headers: { authorization: TOKEN },
      });
      assert.equal(res.status, 200);
    } finally {
      await close();
    }
  });

  it("does not put the UI it serves behind the token", async () => {
    /*
     * A container serves this bundle and its API from one process, with
     * `SA_API_TOKEN` required by the compose file. The token check used to run
     * on every request, so the container answered 401 to its own index.html:
     * the interface was unreachable in exactly the deployment that has the
     * strongest reason to keep a token, and the way out was to start without
     * one. Files are not the capability — `/api/*` is.
     */
    const dir = join(tmpdir(), "codeforwhat-security-ui");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>ui</title>");
    writeFileSync(join(dir, "app.js"), "console.log(1)");
    process.env.SERVE_UI = dir;
    try {
      const { base, close } = await serve();
      try {
        for (const path of ["/", "/app.js"]) {
          const res = await fetch(`${base}${path}`);
          assert.equal(res.status, 200, `${path} is a file, not a capability`);
        }
        // The API beside it is still the operator's.
        const api = await fetch(`${base}/api/audits`);
        assert.equal(api.status, 401);
      } finally {
        await close();
      }
    } finally {
      delete process.env.SERVE_UI;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the form download open, because a form cannot send a header", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/download?filename=test.pdf`, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
      });
      assert.equal(res.status, 200);
      assert.match(
        res.headers.get("content-disposition") ?? "",
        /attachment; filename="test\.pdf"/,
      );
      await res.arrayBuffer();
    } finally {
      await close();
    }
  });
});

/**
 * Removing a record is the one operation that destroys evidence, so it is
 * tested through the route table: an unknown id must not be reported as a
 * deletion, the trail has to hold what was removed, and the trail itself is
 * operator-only — a public list of the targets somebody asked to forget would
 * be worse than the record it replaced.
 */
describe("record removal", () => {
  const fakeAudit = (id: string, target = "https://removal.example/") =>
    ({
      id,
      version: "1.0.0",
      target,
      canonicalUrl: target,
      operator: "operator@example.org",
      startedAt: "2026-01-01T00:00:00.000Z",
      finishedAt: "2026-01-01T00:01:00.000Z",
      durationMs: 60_000,
      engine: { primary: "local" },
      territoriality: { hostingRegion: "DE", binding: [] },
      scorecard: { overall: 42, verdict: "fail" },
      audits: undefined,
    }) as unknown as Parameters<(typeof import("./store.js"))["saveAudit"]>[0];

  it("answers 404 for an id it does not hold", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/audit_not_here`, {
        method: "DELETE",
        headers: { authorization: TOKEN },
      });
      assert.equal(res.status, 404);
    } finally {
      await close();
    }
  });

  it("removes the record, and keeps an entry naming what went", async () => {
    const { base, close } = await serve();
    try {
      const { saveAudit } = await import("./store.js");
      saveAudit(fakeAudit("audit_removal_1"));

      const removed = await fetch(`${base}/api/audits/audit_removal_1`, {
        method: "DELETE",
        headers: { authorization: TOKEN },
      });
      const body = (await removed.json()) as {
        deleted?: boolean;
        entry?: { target?: string; score?: number };
      };
      assert.equal(removed.status, 200);
      assert.equal(body.deleted, true);
      assert.equal(body.entry?.target, "https://removal.example/");
      assert.equal(body.entry?.score, 42);

      const gone = await fetch(`${base}/api/audits/audit_removal_1`, {
        headers: { authorization: TOKEN },
      });
      assert.equal(gone.status, 404);

      const trail = await fetch(`${base}/api/audits/deleted`, {
        headers: { authorization: TOKEN },
      });
      const listed = (await trail.json()) as {
        count: number;
        deletions: { id: string }[];
      };
      assert.ok(listed.count >= 1);
      assert.equal(listed.deletions[0]?.id, "audit_removal_1");
    } finally {
      await close();
    }
  });

  /**
   * A dossier carries its own site's removals, and nobody else's.
   *
   * The trail is the operator's account of the whole store; pasting it into a
   * customer's file would disclose which other sites were audited and dropped.
   * Scoping is therefore the property under test, not the formatting: the two
   * records this host lost must arrive in the record's history, newest first,
   * and a newer removal of a different site must not arrive at all.
   */
  it("hands a dossier its own site's removals, and only those", async () => {
    const { base, close } = await serve();
    try {
      const { saveAudit } = await import("./store.js");
      saveAudit(fakeAudit("audit_history_older", "https://history.example/"));
      saveAudit(
        fakeAudit("audit_history_newer", "https://www.history.example/pricing"),
      );
      saveAudit(fakeAudit("audit_history_other", "https://neighbour.example/"));
      saveAudit(
        fakeAudit("audit_history_alive", "https://history.example/report"),
      );

      for (const id of [
        "audit_history_older",
        "audit_history_newer",
        "audit_history_other",
      ]) {
        const removed = await fetch(`${base}/api/audits/${id}`, {
          method: "DELETE",
          headers: { authorization: TOKEN },
        });
        assert.equal(removed.status, 200);
      }

      const res = await fetch(`${base}/api/audits/audit_history_alive`, {
        headers: { authorization: TOKEN },
      });
      const body = (await res.json()) as {
        id?: string;
        priorDeletions?: { id: string; target: string }[];
      };
      assert.equal(body.id, "audit_history_alive");
      assert.deepEqual(
        body.priorDeletions?.map((entry) => entry.id),
        ["audit_history_newer", "audit_history_older"],
      );
      assert.ok(
        body.priorDeletions?.every(
          (entry) => !/neighbour\.example/.test(entry.target),
        ),
        "a removal of another site reached this dossier",
      );
    } finally {
      await close();
    }
  });

  it("leaves the history out when this site lost nothing", async () => {
    const { base, close } = await serve();
    try {
      const { saveAudit } = await import("./store.js");
      saveAudit(fakeAudit("audit_history_clean", "https://clean.example/"));

      const res = await fetch(`${base}/api/audits/audit_history_clean`, {
        headers: { authorization: TOKEN },
      });
      const body = (await res.json()) as Record<string, unknown>;
      assert.equal("priorDeletions" in body, false);
    } finally {
      await close();
    }
  });

  it("exports the store as one file, named and complete", async () => {
    const { base, close } = await serve();
    try {
      const { saveAudit } = await import("./store.js");
      saveAudit(fakeAudit("audit_export_1"));

      const res = await fetch(`${base}/api/audits/export`, {
        headers: { authorization: TOKEN },
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type") ?? "", /application\/json/);
      assert.match(
        res.headers.get("content-disposition") ?? "",
        /attachment; filename="codeforwhat-store-\d{4}-\d{2}-\d{2}\.json"/,
      );

      const body = (await res.json()) as {
        version?: number;
        count?: number;
        records?: { id: string; seal?: unknown }[];
      };
      // The count is the number of records actually in the file, and it is the
      // library's own record — not a summary this endpoint rebuilt.
      assert.equal(body.count, body.records?.length);
      assert.ok((body.count ?? 0) >= 1);
      assert.equal(
        body.records?.some((record) => record.id === "audit_export_1"),
        true,
      );
    } finally {
      await close();
    }
  });

  it("keeps the export and the trail behind the operator token", async () => {
    const { base, close } = await serve();
    try {
      for (const path of ["/api/audits/export", "/api/audits/deleted"]) {
        const res = await fetch(`${base}${path}`);
        assert.equal(
          res.status,
          401,
          `${path} must refuse an anonymous caller`,
        );
      }
    } finally {
      await close();
    }
  });

  it("keeps the trail behind the operator token", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/deleted`);
      assert.equal(res.status, 401);
    } finally {
      await close();
    }
  });

  it("writes a line for every record when the whole store is cleared", async () => {
    // A wipe is the operation whose trail matters most: "we deleted 46 records"
    // answers nobody's question about one site, so each record gets its own.
    const { base, close } = await serve();
    try {
      const { saveAudit } = await import("./store.js");
      saveAudit(fakeAudit("audit_bulk_1"));
      saveAudit(fakeAudit("audit_bulk_2"));

      const res = await fetch(`${base}/api/audits`, {
        method: "DELETE",
        headers: { authorization: TOKEN },
      });
      const body = (await res.json()) as {
        cleared?: number;
        recorded?: number;
      };
      assert.equal(res.status, 200);
      assert.ok((body.recorded ?? 0) >= 2);
      assert.ok((body.cleared ?? 0) >= 2);

      const trail = await fetch(`${base}/api/audits/deleted`, {
        headers: { authorization: TOKEN },
      });
      const listed = (await trail.json()) as {
        deletions: { id: string; operator?: string | null }[];
      };
      const ids = listed.deletions.map((entry) => entry.id);
      assert.ok(ids.includes("audit_bulk_1"));
      assert.ok(ids.includes("audit_bulk_2"));

      const remaining = await fetch(`${base}/api/audits`, {
        headers: { authorization: TOKEN },
      });
      const rows = (await remaining.json()) as { id: string }[];
      assert.equal(
        rows.some((row) => row.id.startsWith("audit_bulk_")),
        false,
      );
    } finally {
      await close();
    }
  });
});
