#!/usr/bin/env node
/**
 * Move the console off the tunnel and onto an engine that stays up.
 *
 *   node scripts/engine-cutover.mjs --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
 *   node scripts/engine-cutover.mjs --origin https://… --check-only
 *
 * The temporary deployment (`engine:live`) is a process on this machine behind a
 * quick tunnel. It works, and it stops working when the machine does — which is
 * the one thing a console sold as a service cannot do. The permanent deployments
 * are the live Cloady engine and `deploy/engine` (the same image on a host you
 * control, behind Caddy), with addresses that do not change.
 *
 * What this script is for is the cutover, because the interesting failures are
 * not in `docker compose up` — they are in the four things that have to be true
 * before the console may be pointed at a new origin, and in the two pieces of
 * state outside the server that decide where the published console looks:
 *
 *   - `ORDER_API_ORIGIN`, which a publish bakes in as the fallback;
 *   - the pointer document, which currently names a tunnel and wins over the
 *     baked origin. Left alone, every browser that has the console open keeps
 *     calling a hostname that no longer exists, and the site looks broken while
 *     the new engine is perfectly healthy behind it.
 *
 * The checks are deliberately the questions a load balancer cannot answer:
 *
 *   - is a token required? An engine on the public internet without one is an
 *     open crawler pointed at whoever a stranger names;
 *   - is the store persisted? A container without its volume comes up healthy
 *     and loses every dossier on the next restart, which is the failure an
 *     operator discovers from a customer;
 *   - is the browser in the image? Without Chromium the audit still runs and
 *     every dossier quietly drops to fetch-only coverage;
 *   - does the Pages origin get its CORS echo? Without it a healthy engine
 *     answers the console and the browser discards every reply.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PROBE_TIMEOUT_MS = 20_000;

function parseArgs(argv) {
  const args = {
    origin: "",
    caller: "https://erdalbirinci.github.io",
    checkOnly: false,
    allowHttp: false,
    noPublish: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--origin") args.origin = argv[++index] ?? "";
    else if (arg === "--caller") args.caller = argv[++index] ?? "";
    else if (arg === "--check-only") args.checkOnly = true;
    else if (arg === "--allow-http") args.allowHttp = true;
    else if (arg === "--no-publish") args.noPublish = true;
    else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        "usage: engine-cutover --origin https://<engine host> " +
          "[--caller https://<console origin>] [--check-only] [--allow-http] [--no-publish]\n",
      );
      process.exit(0);
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  if (!args.origin) throw new Error("--origin is required");
  return args;
}

/**
 * The origin, or a refusal.
 *
 * A path here would be silently joined onto every API call and produce a 404
 * that reads like an engine fault, and `http:` would be refused by the browser
 * before the request left the page. Both are worth catching here, where the
 * message can say which one it was.
 */
function normaliseOrigin(raw, allowHttp) {
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error(`"${raw}" is not a URL`);
  }
  if (url.protocol !== "https:" && !(allowHttp && url.protocol === "http:")) {
    throw new Error(
      `${url.origin} is ${url.protocol}; the console is served over HTTPS and a browser will not call it`,
    );
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error(
      `${raw} is not a bare origin; use scheme and host only, e.g. ${url.origin}`,
    );
  }
  return url.origin;
}

async function probe(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers,
      signal: controller.signal,
      redirect: "manual",
      cache: "no-store",
    });
    return {
      status: response.status,
      headers: response.headers,
      body: await response.text().catch(() => ""),
    };
  } finally {
    clearTimeout(timer);
  }
}

const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  process.stdout.write(`  ${ok ? "ok  " : "FAIL"}  ${name}\n`);
  if (detail) process.stdout.write(`        ${detail}\n`);
}

/** Every check an engine has to pass before the console may be pointed at it. */
async function checkEngine(origin, caller) {
  process.stdout.write(`\nChecking ${origin}\n`);

  let health;
  try {
    health = await probe(`${origin}/api/health`);
  } catch (error) {
    record(
      "engine answers",
      false,
      `${origin}/api/health is unreachable (${error.message}). A firewall, a certificate that is not issued yet, or a container that is not up — all three look like this from here.`,
    );
    return;
  }

  if (health.status !== 200) {
    record(
      "engine answers",
      false,
      `/api/health answered ${health.status}. A 404 here is usually Caddy resolving but the auditor behind it not running.`,
    );
    return;
  }

  let body;
  try {
    body = JSON.parse(health.body);
  } catch {
    record(
      "engine answers",
      false,
      "/api/health did not return JSON; something other than this engine is answering on this host",
    );
    return;
  }

  record("engine answers", body.ok === true, `version ${body.version ?? "?"}`);

  record(
    "a token is required",
    body.auth?.required === true,
    body.auth?.required
      ? "SA_API_TOKEN is set, so a stranger cannot aim the crawler"
      : "SA_API_TOKEN is empty: this engine will crawl whatever it is told, for anyone who finds it",
  );

  /*
   * The volume question, asked the way a restart would ask it. `persisted:
   * false` means the store is in memory or on a path that is not a mount, and
   * the dossiers written today are the dossiers lost at the next deploy.
   */
  record(
    "the store is on a volume",
    body.store?.persisted === true,
    body.store?.persisted
      ? `${body.store.audits} audit(s) on disk`
      : "the store is not persisted, so every dossier this host produces dies with the container",
  );

  const browserInstalled = Boolean(body.browserTransport?.installed);
  record(
    "the browser is in the image",
    body.browserTransport?.enabled === true && browserInstalled,
    body.browserTransport?.enabled && browserInstalled
      ? "Chromium found: managed challenges are cleared and the post-script DOM is read"
      : "no Chromium: audits still run, but every dossier says it only read static HTML",
  );

  /*
   * The token, tested rather than reported. `/api/audits` is the endpoint that
   * lists a customer's store; a 200 here without a header is the whole store
   * readable by anyone who guesses the hostname.
   */
  try {
    const listed = await probe(`${origin}/api/audits`);
    record(
      "an unauthenticated list is refused",
      listed.status === 401,
      listed.status === 401
        ? "401 as it should be"
        : `/api/audits answered ${listed.status} without a token`,
    );
  } catch (error) {
    record("an unauthenticated list is refused", false, error.message);
  }

  /*
   * The CORS echo, with the header the browser will actually send. A missing
   * `access-control-allow-origin` is not an engine fault, and it looks exactly
   * like one from the console: every call fails without a status.
   */
  try {
    const echoed = await probe(`${origin}/api/health`, { origin: caller });
    const allow = echoed.headers.get("access-control-allow-origin");
    record(
      "the console's origin is allowed",
      allow === caller,
      allow === caller
        ? `${caller} is echoed by ALLOWED_ORIGINS`
        : `answered ${allow ?? "no access-control-allow-origin"} for ${caller}; set ALLOWED_ORIGINS to the console's origin (scheme and host, no path)`,
    );
  } catch (error) {
    record("the console's origin is allowed", false, error.message);
  }
}

function gh(args, input) {
  const result = spawnSync("gh", args, {
    cwd: ROOT,
    encoding: "utf8",
    input,
  });
  if (result.status !== 0) {
    throw new Error(
      `gh ${args.join(" ")} failed:\n${result.stderr || result.stdout}`,
    );
  }
  return result.stdout.trim();
}

const POINTER_STATE = join(ROOT, ".tools", "engine-pointer.json");

function readPointerState() {
  try {
    const state = JSON.parse(readFileSync(POINTER_STATE, "utf8"));
    if (typeof state?.id === "string" && typeof state?.rawUrl === "string") {
      return state;
    }
  } catch {
    // absent or unreadable: there is no pointer to retire
  }
  return null;
}

/**
 * Repoint the console's pointer at the permanent origin.
 *
 * Not optional, and not cosmetic: the pointer wins over the baked origin in
 * `src/lib/engineAddress.ts`, so a document still naming a tunnel keeps every
 * open tab — and every cached bundle — calling a hostname that was deleted with
 * the machine. Repointing it means the two paths agree, and a console that
 * reads either one lands on the engine that stays up.
 */
function retirePointer(origin) {
  const state = readPointerState();
  if (!state) {
    process.stdout.write(
      "  no pointer document on this machine; the baked origin is the only path\n",
    );
    return null;
  }
  const document = `${JSON.stringify({ origin, updatedAt: new Date().toISOString() })}\n`;
  gh([
    "api",
    "-X",
    "PATCH",
    `gists/${state.id}`,
    "-f",
    `files[engine.json][content]=${document}`,
  ]);
  process.stdout.write(`  pointed the console's pointer at ${origin}\n`);
  return state.rawUrl;
}

async function waitForPublish(runId) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const run = JSON.parse(
      gh(["run", "view", String(runId), "--json", "status,conclusion"]),
    );
    if (run.status === "completed") return run.conclusion;
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  return "timed-out";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const origin = normaliseOrigin(args.origin, args.allowHttp);
  const caller = args.caller.replace(/\/+$/, "");

  await checkEngine(origin, caller);

  const failed = results.filter((result) => !result.ok);
  process.stdout.write(
    `\n${results.length - failed.length}/${results.length} checks passed\n`,
  );
  if (failed.length > 0) {
    process.stdout.write(
      "Nothing was changed. Fix the failures above and run this again — the console has not been pointed anywhere.\n",
    );
    process.exit(1);
  }

  if (args.checkOnly) {
    process.stdout.write(
      "Check-only: ORDER_API_ORIGIN and the pointer were left alone.\n",
    );
    return;
  }

  const repo = gh([
    "repo",
    "view",
    "--json",
    "nameWithOwner",
    "--jq",
    ".nameWithOwner",
  ]);
  gh(["variable", "set", "ORDER_API_ORIGIN", "--repo", repo, "--body", origin]);
  process.stdout.write(`\n  set ORDER_API_ORIGIN to ${origin}\n`);
  retirePointer(origin);

  if (args.noPublish) {
    process.stdout.write(
      "Skipping the publish. The published console still carries the previous origin until site.yml runs.\n",
    );
    return;
  }

  gh(["workflow", "run", "site.yml", "--repo", repo]);
  process.stdout.write("  published site.yml; waiting for it to finish\n");
  const runId = gh([
    "run",
    "list",
    "--repo",
    repo,
    "--workflow",
    "site.yml",
    "--limit",
    "1",
    "--json",
    "databaseId",
    "--jq",
    ".[0].databaseId",
  ]);
  const conclusion = await waitForPublish(runId);
  process.stdout.write(`\n  site.yml finished: ${conclusion}\n`);
  if (conclusion !== "success") {
    process.exit(1);
  }
  process.stdout.write(
    `\nThe console now calls ${origin}, which outlives this machine. The temporary tunnel can be stopped.\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
});
