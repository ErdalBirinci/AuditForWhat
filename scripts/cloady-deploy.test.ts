import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SITE_ORIGIN } from "./verify-live.js";
import {
  DEFAULT_CLOADY_ENGINE_ORIGIN,
  deployAndVerify,
  deployState,
  deployUrl,
  deploysUrl,
  parseDeployId,
  parseShareCreate,
  pickDeploy,
  type CloadyDeployConfig,
  type CloadyDeployDeps,
} from "./cloady-deploy.js";

/**
 * The Cloady deploy is the deployment this project actually runs, so the share
 * check has to be wired here as tightly as it is in the legacy workflow: mint a
 * link before the restart, wait for the new deploy to be live, and only then
 * run the live check with that token. These tests use a fake Cloady and a fake
 * verifier, so a broken order or a dropped token fails here instead of on the
 * one deploy that mattered.
 */

const config: CloadyDeployConfig = {
  apiOrigin: "https://cloady.test",
  workspace: "erdal-birinci",
  app: "auditforwhat-engine",
  environment: "production",
  engineOrigin: DEFAULT_CLOADY_ENGINE_ORIGIN,
  siteOrigin: DEFAULT_SITE_ORIGIN,
  cloadyToken: "cloady-secret",
  apiToken: "operator-secret",
  shareToken: "",
  pollMs: 10,
  timeoutMs: 100,
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function fakeDeps(
  fetchImpl: typeof fetch,
  overrides: Partial<CloadyDeployDeps> = {},
): CloadyDeployDeps & {
  logs: string[];
  verifyCalls: Record<string, string>[];
} {
  const logs: string[] = [];
  const verifyCalls: Record<string, string>[] = [];
  return {
    fetch: fetchImpl,
    sleep: async () => {},
    runVerify: async (env) => {
      verifyCalls.push(env);
      return 0;
    },
    log: (line) => logs.push(line),
    now: () => Date.parse("2026-12-17T20:00:00.000Z"),
    logs,
    verifyCalls,
    ...overrides,
  };
}

function happyFetch(
  calls: string[],
  deployStatuses: string[] = ["building", "live"],
): typeof fetch {
  let poll = 0;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (url.endsWith("/api/audits")) {
      assert.equal(
        (init?.headers as Record<string, string>)?.Authorization,
        "Bearer operator-secret",
      );
      return jsonResponse(200, [{ id: "audit_1" }]);
    }
    if (url.includes("/api/audits/audit_1/share")) {
      assert.equal(method, "POST");
      return jsonResponse(201, { path: "/share/share_v1_old" });
    }
    if (url.includes("/deploy?env=production")) {
      assert.equal(method, "POST");
      return jsonResponse(200, { id: "deploy_1" });
    }
    if (url.includes("/deploys?env=production")) {
      const status = deployStatuses[Math.min(poll, deployStatuses.length - 1)];
      poll += 1;
      return jsonResponse(200, {
        deploys: [
          {
            id: "deploy_1",
            status,
            sha: "abcdef1234567890",
            createdAt: "2026-12-17T20:00:00.000Z",
          },
        ],
      });
    }
    throw new Error(`unexpected fetch ${method} ${url}`);
  }) as typeof fetch;
}

describe("cloady deploy URLs and parsing", () => {
  it("targets the Cloady deploy and status endpoints", () => {
    assert.equal(
      deployUrl(config),
      "https://cloady.test/api/workspaces/erdal-birinci/apps/auditforwhat-engine/deploy?env=production",
    );
    assert.equal(
      deploysUrl(config),
      "https://cloady.test/api/workspaces/erdal-birinci/apps/auditforwhat-engine/deploys?env=production",
    );
  });

  it("extracts the share token without returning the whole path", () => {
    assert.equal(
      parseShareCreate(201, JSON.stringify({ path: "/share/share_v1_abc" })),
      "share_v1_abc",
    );
    assert.throws(() => parseShareCreate(500, "{}"), /answered 500/);
    assert.throws(() => parseShareCreate(201, "{}"), /no share token/);
    assert.throws(() => parseShareCreate(201, "not json"), /not JSON/);
  });

  it("reads a deploy id when the start answer carries one", () => {
    assert.equal(parseDeployId(200, '{"id":"d1"}'), "d1");
    assert.equal(parseDeployId(200, '{"deploy":{"id":"d2"}}'), "d2");
    assert.equal(parseDeployId(200, "{}"), null);
    assert.throws(() => parseDeployId(502, "bad"), /answered 502/);
  });

  it("maps Cloady statuses into pending, live and failed", () => {
    assert.equal(deployState("live"), "live");
    assert.equal(deployState("building"), "pending");
    assert.equal(deployState("queued"), "pending");
    assert.equal(deployState("failed"), "failed");
    assert.equal(deployState("error"), "failed");
    assert.equal(deployState(undefined), "pending");
  });

  it("finds the deploy by id, or the newest fresh row when no id exists", () => {
    const rows = [
      { id: "old", status: "deployed", createdAt: "2026-12-17T19:00:00.000Z" },
      { id: "new", status: "building", createdAt: "2026-12-17T20:00:00.000Z" },
    ];
    const started = Date.parse("2026-12-17T20:00:00.000Z");
    assert.equal(pickDeploy(rows, "new", started)?.id, "new");
    assert.equal(pickDeploy(rows, null, started)?.id, "new");
    assert.equal(pickDeploy([], "new", started), null);
  });

  it("defaults the live check to the Cloady engine and published site", () => {
    assert.equal(
      DEFAULT_CLOADY_ENGINE_ORIGIN,
      "https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io",
    );
    assert.equal(
      DEFAULT_SITE_ORIGIN,
      "https://erdalbirinci.github.io/AuditForWhat",
    );
  });
});

describe("deployAndVerify", () => {
  it("mints a link before the deploy, waits for live, then verifies with it", async () => {
    const calls: string[] = [];
    const deps = fakeDeps(happyFetch(calls));
    const code = await deployAndVerify(config, deps);
    assert.equal(code, 0);

    const shareAt = calls.findIndex((call) => call.includes("/share"));
    const deployAt = calls.findIndex((call) => call.includes("/deploy?"));
    const statusAt = calls.findIndex((call) => call.includes("/deploys?"));
    assert.ok(shareAt >= 0, "a share link must be minted");
    assert.ok(
      deployAt > shareAt,
      "the share link must exist before the deploy",
    );
    assert.ok(statusAt > deployAt, "the deploy must be polled after it starts");

    assert.equal(deps.verifyCalls.length, 1);
    assert.deepEqual(deps.verifyCalls[0], {
      VERIFY_SHARE_TOKEN: "share_v1_old",
      VERIFY_ENGINE_ORIGIN: DEFAULT_CLOADY_ENGINE_ORIGIN,
      VERIFY_SITE_ORIGIN: DEFAULT_SITE_ORIGIN,
    });
    const output = deps.logs.join("\n");
    assert.equal(
      output.includes("share_v1_old"),
      false,
      "the token must stay hidden",
    );
    assert.equal(output.includes("operator-secret"), false);
    assert.equal(output.includes("cloady-secret"), false);
    assert.match(output, /is live/);
    assert.match(output, /old share link still opens/);
  });

  it("reuses an existing share token instead of minting another", async () => {
    const calls: string[] = [];
    const deps = fakeDeps(happyFetch(calls));
    const code = await deployAndVerify(
      { ...config, shareToken: "share_v1_existing" },
      deps,
    );
    assert.equal(code, 0);
    assert.equal(
      calls.some((call) => call.includes("/api/audits")),
      false,
      "no share link should be minted when one was supplied",
    );
    assert.equal(deps.verifyCalls[0]?.VERIFY_SHARE_TOKEN, "share_v1_existing");
  });

  it("does not verify when the deploy ends in failure", async () => {
    const calls: string[] = [];
    const deps = fakeDeps(happyFetch(calls, ["building", "failed"]));
    const code = await deployAndVerify(config, deps);
    assert.equal(code, 1);
    assert.equal(deps.verifyCalls.length, 0);
    assert.match(deps.logs.join("\n"), /ended with status failed/);
  });

  it("fails when the deploy never becomes live", async () => {
    const calls: string[] = [];
    const deps = fakeDeps(happyFetch(calls, ["building"]), {
      timeoutMs: 20,
      pollMs: 10,
    });
    const code = await deployAndVerify(config, deps);
    assert.equal(code, 1);
    assert.equal(deps.verifyCalls.length, 0);
    assert.match(deps.logs.join("\n"), /Timed out/);
  });

  it("turns a red live check into a failed deploy run", async () => {
    const calls: string[] = [];
    const deps = fakeDeps(happyFetch(calls), {
      runVerify: async () => 1,
    });
    const code = await deployAndVerify(config, deps);
    assert.equal(code, 1);
    assert.match(deps.logs.join("\n"), /live check failed/);
  });

  it("stops before deploying when no share link can be minted", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return jsonResponse(503, { error: "engine unavailable" });
    }) as typeof fetch;
    const deps = fakeDeps(fetchImpl);
    await assert.rejects(() => deployAndVerify(config, deps), /answered 503/);
    assert.equal(
      calls.some((call) => call.includes("/deploy?")),
      false,
      "a missing share canary must not start a deploy",
    );
  });

  it("requires an operator token when it has to mint a share link", async () => {
    const calls: string[] = [];
    const deps = fakeDeps(happyFetch(calls));
    await assert.rejects(
      () => deployAndVerify({ ...config, apiToken: "" }, deps),
      /SA_API_TOKEN/,
    );
    assert.equal(calls.length, 0);
  });
});
