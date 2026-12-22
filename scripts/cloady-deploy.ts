#!/usr/bin/env node
/**
 * Deploy the engine through Cloady and reopen a share link afterwards.
 *
 * The legacy deployment workflow is not the deployment this project uses
 * today: the live engine is built and deployed by Cloady. A deploy that restarts
 * the engine is still a deploy that could forget saved share links, so the same
 * check the legacy workflow ran has to follow this one too.
 *
 * The sequence, in order:
 *
 *   1. Mint a share link on the engine that is serving now, unless an existing
 *      token was passed in `VERIFY_SHARE_TOKEN`. The token is never printed.
 *   2. Start a Cloady production deploy of the app.
 *   3. Poll the deploy list until that deploy reports `live`. A failed deploy
 *      ends the run without a live check, because there is nothing new to check.
 *   4. Run `verify:live` with the pre-deploy share token, the Cloady engine
 *      origin and the published site origin. The run fails when the old link
 *      no longer opens or when `/api/health` reports a share store error.
 *
 *   CLOADY_TOKEN_FILE=~/Desktop/cloady-token.txt npm run engine:deploy:cloady
 *   CLOADY_TOKEN=... VERIFY_SHARE_TOKEN=share_v1_... npm run engine:deploy:cloady
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DEFAULT_SITE_ORIGIN } from "./verify-live.js";

/** The Cloady API origin. */
export const CLOADY_API_ORIGIN = "https://cloady.com";

/** The live engine Cloady publishes this repository to. */
export const DEFAULT_CLOADY_ENGINE_ORIGIN =
  "https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io";

export const DEFAULT_CLOADY_WORKSPACE = "erdal-birinci";
export const DEFAULT_CLOADY_APP = "auditforwhat-engine";
export const DEFAULT_CLOADY_ENV = "production";
export const DEFAULT_POLL_MS = 15_000;
export const DEFAULT_TIMEOUT_MS = 20 * 60_000;

export interface CloadyDeployConfig {
  apiOrigin: string;
  workspace: string;
  app: string;
  environment: string;
  engineOrigin: string;
  siteOrigin: string;
  /** Cloady account token: starts the deploy and reads its status. */
  cloadyToken: string;
  /** Operator token of the engine: mints the share link before the deploy. */
  apiToken: string;
  /** Existing share token to reopen; a new link is minted when empty. */
  shareToken: string;
  pollMs: number;
  timeoutMs: number;
}

export interface CloadyDeployDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  runVerify: (overrides: Record<string, string>) => Promise<number>;
  log: (line: string) => void;
  now: () => number;
}

interface CloadyDeployRow {
  id?: unknown;
  status?: unknown;
  sha?: unknown;
  commitMsg?: unknown;
  createdAt?: unknown;
}

const trimSlash = (origin: string) => origin.replace(/\/+$/, "");

export function deployUrl(config: CloadyDeployConfig): string {
  return `${config.apiOrigin}/api/workspaces/${encodeURIComponent(
    config.workspace,
  )}/apps/${encodeURIComponent(config.app)}/deploy?env=${encodeURIComponent(
    config.environment,
  )}`;
}

export function deploysUrl(config: CloadyDeployConfig): string {
  return `${config.apiOrigin}/api/workspaces/${encodeURIComponent(
    config.workspace,
  )}/apps/${encodeURIComponent(config.app)}/deploys?env=${encodeURIComponent(
    config.environment,
  )}`;
}

/**
 * The share token from a share-creation answer, or an error that never echoes
 * the body: the body carries the token on success and must not leak into a log.
 */
export function parseShareCreate(status: number, body: string): string {
  if (status < 200 || status >= 300) {
    throw new Error(`share creation answered ${status}, not 2xx`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error("share creation answered something that is not JSON");
  }
  const path =
    parsed && typeof parsed === "object"
      ? (parsed as { path?: unknown }).path
      : undefined;
  const token =
    typeof path === "string" && path
      ? (path.split("/").filter(Boolean).pop() ?? "")
      : "";
  if (!token) throw new Error("share creation answered no share token");
  return token;
}

/** The deploy id in a start answer, when Cloady gives one. */
export function parseDeployId(status: number, body: string): string | null {
  if (status < 200 || status >= 300) {
    throw new Error(`Cloady deploy start answered ${status}, not 2xx`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const answer = parsed as {
    id?: unknown;
    deployId?: unknown;
    deploy?: { id?: unknown };
  };
  for (const candidate of [answer.id, answer.deployId, answer.deploy?.id]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate;
  }
  return null;
}

export type CloadyDeployState = "pending" | "live" | "failed";

/** Whether a deploy row is still running, serving, or finished badly. */
export function deployState(status: unknown): CloadyDeployState {
  const value = typeof status === "string" ? status.trim().toLowerCase() : "";
  if (value === "live") return "live";
  if (
    value === "failed" ||
    value === "error" ||
    value === "errored" ||
    value === "cancelled" ||
    value === "canceled" ||
    value === "stopped"
  ) {
    return "failed";
  }
  return "pending";
}

/**
 * The deploy this run started. By id when Cloady returned one; otherwise the
 * newest row created around the start time, which is the only handle a start
 * answer with no body leaves.
 */
export function pickDeploy(
  rows: unknown,
  deployId: string | null,
  startedAtMs: number,
): CloadyDeployRow | null {
  if (!Array.isArray(rows)) return null;
  const deploys = rows.filter(
    (row): row is CloadyDeployRow =>
      Boolean(row) && typeof row === "object" && !Array.isArray(row),
  );
  if (deployId) {
    return deploys.find((row) => row.id === deployId) ?? null;
  }
  const fresh = deploys
    .filter((row) => {
      const created =
        typeof row.createdAt === "string" ? Date.parse(row.createdAt) : NaN;
      return Number.isFinite(created) && created >= startedAtMs - 60_000;
    })
    .sort((a, b) => {
      const left = Date.parse(String(a.createdAt ?? ""));
      const right = Date.parse(String(b.createdAt ?? ""));
      return (
        (Number.isFinite(right) ? right : 0) -
        (Number.isFinite(left) ? left : 0)
      );
    });
  return fresh[0] ?? null;
}

/** Mint a throwaway share link from the newest audit on the live engine. */
export async function mintShareToken(
  config: CloadyDeployConfig,
  fetchImpl: typeof fetch,
): Promise<string> {
  const headers = { Authorization: `Bearer ${config.apiToken}` };
  const list = await fetchImpl(`${trimSlash(config.engineOrigin)}/api/audits`, {
    headers,
    signal: AbortSignal.timeout(20_000),
  });
  const listBody = await list.text();
  if (list.status !== 200) {
    throw new Error(`/api/audits answered ${list.status}, not 200`);
  }
  let rows: unknown;
  try {
    rows = JSON.parse(listBody);
  } catch {
    throw new Error("/api/audits answered something that is not JSON");
  }
  const auditId = Array.isArray(rows)
    ? (rows as { id?: unknown }[]).find(
        (row) => row && typeof row.id === "string" && row.id,
      )?.id
    : undefined;
  if (typeof auditId !== "string" || !auditId) {
    throw new Error("no existing audit could be read to mint a share link");
  }
  const created = await fetchImpl(
    `${trimSlash(config.engineOrigin)}/api/audits/${encodeURIComponent(
      auditId,
    )}/share`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        ttlDays: 7,
        allowDownload: false,
        watermark: "Deploy check",
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  const body = await created.text();
  if (created.status < 200 || created.status >= 300) {
    throw new Error(`share creation answered ${created.status}, not 2xx`);
  }
  return parseShareCreate(created.status, body);
}

/**
 * Run the whole deploy-and-check sequence. Returns the exit code the CLI uses.
 */
export async function deployAndVerify(
  configIn: CloadyDeployConfig,
  deps: CloadyDeployDeps,
): Promise<number> {
  const config: CloadyDeployConfig = {
    ...configIn,
    engineOrigin: trimSlash(configIn.engineOrigin),
    siteOrigin: trimSlash(configIn.siteOrigin),
    apiOrigin: trimSlash(configIn.apiOrigin),
  };
  const { fetch: fetchImpl, sleep, runVerify, log, now } = deps;

  let shareToken = config.shareToken.trim();
  if (shareToken) {
    log(
      "Reusing the existing share link for the post-deploy check (token hidden).",
    );
  } else {
    if (!config.apiToken.trim()) {
      throw new Error(
        "SA_API_TOKEN is required to mint a share link before the deploy",
      );
    }
    shareToken = await mintShareToken(config, fetchImpl);
    log(
      "Minted a share link before the deploy; the live check will reopen it after the deploy (token hidden).",
    );
  }

  const startedAtMs = now();
  const start = await fetchImpl(deployUrl(config), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.cloadyToken}`,
      "Content-Type": "application/json",
    },
    body: "{}",
    signal: AbortSignal.timeout(30_000),
  });
  const startBody = await start.text();
  if (start.status < 200 || start.status >= 300) {
    throw new Error(`Cloady deploy start answered ${start.status}, not 2xx`);
  }
  const deployId = parseDeployId(start.status, startBody);
  log(
    deployId
      ? `Started Cloady deploy ${deployId}.`
      : "Started a Cloady deploy; watching the newest deploy row.",
  );

  const attempts = Math.max(
    1,
    Math.ceil(config.timeoutMs / Math.max(1, config.pollMs)),
  );
  let liveRow: CloadyDeployRow | null = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const response = await fetchImpl(deploysUrl(config), {
      headers: { Authorization: `Bearer ${config.cloadyToken}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 200) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await response.text());
      } catch {
        parsed = null;
      }
      const rows =
        parsed && typeof parsed === "object"
          ? (parsed as { deploys?: unknown }).deploys
          : null;
      const row = pickDeploy(rows, deployId, startedAtMs);
      if (row) {
        const state = deployState(row.status);
        const id =
          typeof row.id === "string" && row.id
            ? row.id
            : (deployId ?? "(unknown id)");
        if (state === "live") {
          liveRow = row;
          break;
        }
        if (state === "failed") {
          log(
            `Cloady deploy ${id} ended with status ${String(
              row.status,
            )}. The share check was not run.`,
          );
          return 1;
        }
        if (attempt === 1 || attempt % 4 === 0) {
          log(
            `Cloady deploy ${id} is ${String(
              row.status ?? "pending",
            )}; waiting.`,
          );
        }
      } else if (attempt === 1) {
        log("No matching deploy row is visible yet; waiting.");
      }
    } else if (attempt === 1 || attempt % 4 === 0) {
      log(
        `Cloady deploy list answered ${response.status} on attempt ${attempt}/${attempts}.`,
      );
    }
    if (attempt < attempts) await sleep(config.pollMs);
  }

  if (!liveRow) {
    log(
      "Timed out waiting for the Cloady deploy to become live. The share check was not run.",
    );
    return 1;
  }
  const liveId =
    typeof liveRow.id === "string" && liveRow.id
      ? liveRow.id
      : (deployId ?? "(unknown id)");
  const sha =
    typeof liveRow.sha === "string" && liveRow.sha
      ? ` (${liveRow.sha.slice(0, 7)})`
      : "";
  log(`Cloady deploy ${liveId} is live${sha}.`);

  const verifyCode = await runVerify({
    VERIFY_SHARE_TOKEN: shareToken,
    VERIFY_ENGINE_ORIGIN: config.engineOrigin,
    VERIFY_SITE_ORIGIN: config.siteOrigin,
  });
  if (verifyCode !== 0) {
    log(
      "Post-deploy live check failed: the old share link did not pass verification.",
    );
    return verifyCode;
  }
  log(
    "Post-deploy live check passed: the old share link still opens on the live engine.",
  );
  return 0;
}

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = "1";
    }
  }
  return args;
}

function readCloadyToken(args: Record<string, string>): string {
  const inline = env("CLOADY_TOKEN");
  if (inline) return inline;
  const file = (args["token-file"] || env("CLOADY_TOKEN_FILE") || "").trim();
  if (!file) {
    throw new Error(
      "Set CLOADY_TOKEN or CLOADY_TOKEN_FILE (or pass --token-file).",
    );
  }
  const token = readFileSync(file, "utf8").trim();
  if (!token) throw new Error("The Cloady token file is empty.");
  return token;
}

function spawnVerifyLive(overrides: Record<string, string>): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("npm", ["run", "verify:live"], {
      stdio: "inherit",
      env: { ...process.env, ...overrides },
      shell: process.platform === "win32",
    });
    child.on("error", (error) => {
      process.stderr.write(`verify:live could not start: ${error.message}\n`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const pollMs =
    Number(args["poll-ms"] || env("CLOADY_POLL_MS")) || DEFAULT_POLL_MS;
  const timeoutMs =
    Number(args["timeout-ms"] || env("CLOADY_TIMEOUT_MS")) ||
    DEFAULT_TIMEOUT_MS;
  const config: CloadyDeployConfig = {
    apiOrigin: CLOADY_API_ORIGIN,
    workspace:
      args.workspace || env("CLOADY_WORKSPACE") || DEFAULT_CLOADY_WORKSPACE,
    app: args.app || env("CLOADY_APP") || DEFAULT_CLOADY_APP,
    environment: args.env || env("CLOADY_ENV") || DEFAULT_CLOADY_ENV,
    engineOrigin: trimSlash(
      args["engine-origin"] ||
        env("VERIFY_ENGINE_ORIGIN") ||
        DEFAULT_CLOADY_ENGINE_ORIGIN,
    ),
    siteOrigin: trimSlash(
      args["site-origin"] || env("VERIFY_SITE_ORIGIN") || DEFAULT_SITE_ORIGIN,
    ),
    cloadyToken: readCloadyToken(args),
    apiToken: env("SA_API_TOKEN"),
    shareToken: args["share-token"] || env("VERIFY_SHARE_TOKEN"),
    pollMs,
    timeoutMs,
  };
  process.stdout.write(
    `Deploying ${config.workspace}/${config.app} (${config.environment}) through Cloady; live check against ${config.engineOrigin}.\n`,
  );
  return deployAndVerify(config, {
    fetch: globalThis.fetch.bind(globalThis),
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    runVerify: spawnVerifyLive,
    log: (line) => process.stdout.write(`${line}\n`),
    now: Date.now,
  });
}

const invoked =
  process.argv[1] !== undefined &&
  pathToFileURL(process.argv[1]).href === import.meta.url;
if (invoked) {
  main()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      process.stderr.write(
        `Cloady deploy failed: ${
          error instanceof Error ? error.message : String(error)
        }\n`,
      );
      process.exit(1);
    });
}
