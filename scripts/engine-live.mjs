#!/usr/bin/env node
/**
 * Bring the console back to life, in one command.
 *
 * The deployment this supports is the temporary one: the engine runs on this
 * machine and a Cloudflare quick tunnel gives it a public HTTPS name, which is
 * what the console on GitHub Pages calls. Both halves die with the machine, and
 * the tunnel gets a *new* hostname every time it starts.
 *
 *   node scripts/engine-live.mjs
 *
 * The hostname is no longer baked into the published site. The console reads a
 * pointer document at load time (`src/lib/engineAddress.ts`), and this script
 * rewrites it with the hostname the tunnel just got — so a restart costs one
 * file update here, not a rebuild and a redeploy of the site. The baked origin
 * is still kept up to date as a fallback, because that costs one API call and
 * makes the next publish correct on its own.
 *
 * It reuses an engine that is already listening, disposes of the tunnel on
 * Ctrl+C, and leaves the pointer naming a URL that no longer exists if you stop
 * it — which is the honest state of a tunnel deployment, and the reason
 * `deploy/engine` exists for the permanent one, where no pointer is needed at
 * all because the address never changes.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The repository root, spaces and all: fileURLToPath, not a hand-rolled path. */
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const envFile = join(ROOT, ".env");
if (!existsSync(envFile)) {
  console.error(
    "No .env. Create one from .env.example and derive the operator token:\n" +
      '  read -rsp "passphrase: " MPR_PASSPHRASE; echo; export MPR_PASSPHRASE\n' +
      "  npm run token:derive -- --write",
  );
  process.exit(1);
}
const env = Object.fromEntries(
  readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at), line.slice(at + 1)];
    }),
);

const PORT = Number(env.PORT || 5181);
const CLOUDFLARED = process.env.CLOUDFLARED || "cloudflared";
const children = [];

function log(message) {
  process.stdout.write(`${message}\n`);
}

function healthy() {
  return new Promise((resolve) => {
    const req = request(
      { host: "127.0.0.1", port: PORT, path: "/api/health", timeout: 1500 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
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

/**
 * Where this machine remembers the pointer document it writes.
 *
 * Under `.tools/`, which is gitignored: the id is not a secret, but it is this
 * machine's bookkeeping, and committing it would make every clone claim to own
 * the same gist. Losing the file costs one duplicate gist, not an outage — the
 * script creates a fresh one and rewrites the repository variable to match.
 */
const POINTER_STATE = join(ROOT, ".tools", "engine-pointer.json");

const POINTER_DESCRIPTION =
  "AuditForWhat console: where the engine answers right now. Written by npm run engine:live; read by the published console at load time.";

function readPointerState() {
  try {
    const state = JSON.parse(readFileSync(POINTER_STATE, "utf8"));
    if (typeof state?.id === "string" && typeof state?.rawUrl === "string") {
      return state;
    }
  } catch {
    // absent or unreadable: the next write creates a document instead
  }
  return null;
}

function pointerDocument(origin) {
  return `${JSON.stringify({ origin, updatedAt: new Date().toISOString() })}\n`;
}

/**
 * Point the published console at `origin`.
 *
 * One document, updated in place: the URL the console reads never changes, so
 * the bundle never has to. A gist rather than a file in this repository for the
 * reason that makes it work at all — the repository is private, and the console
 * on GitHub Pages is not authenticated to read it.
 */
function writePointer(origin) {
  const override = (process.env.ENGINE_POINTER ?? "").trim();
  if (override) {
    log(
      `ENGINE_POINTER is set, so ${override} is not being written; it must be updated by whatever owns it.`,
    );
    return override;
  }

  const document = pointerDocument(origin);
  const known = readPointerState();

  let state = known;
  if (known) {
    gh([
      "api",
      "-X",
      "PATCH",
      `gists/${known.id}`,
      "-f",
      `files[engine.json][content]=${document}`,
    ]);
    log(`Pointed the console's pointer at ${origin}.`);
  } else {
    const created = gh(
      [
        "gist",
        "create",
        "--public",
        "--filename",
        "engine.json",
        "--desc",
        POINTER_DESCRIPTION,
        "-",
      ],
      document,
    );
    const id = created.split("/").pop();
    const owner =
      process.env.GITHUB_OWNER || gh(["api", "user", "--jq", ".login"]);
    state = {
      id,
      owner,
      rawUrl: `https://gist.githubusercontent.com/${owner}/${id}/raw/engine.json`,
    };
    mkdirSync(dirname(POINTER_STATE), { recursive: true });
    writeFileSync(POINTER_STATE, `${JSON.stringify(state, null, 2)}\n`);
    log(`Created the console's pointer at ${state.rawUrl}.`);
  }

  return state.rawUrl;
}

/**
 * Wait until the pointer really serves `origin`, then say so.
 *
 * GitHub's raw host caches for five minutes, keyed on the whole URL, so a read
 * with a fresh query string asks the origin — and that is exactly what the
 * console does. Checking the same way the console reads is the only check worth
 * having: a pointer that was written but is not yet served is a console that
 * still cannot reach the engine, and the operator should hear it from this
 * script rather than from a red screen later.
 */
async function verifyPointer(rawUrl, origin) {
  let last = "no answer";
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      const response = await fetch(`${rawUrl}?v=${Date.now()}`, {
        headers: { cache: "no-store" },
      });
      const body = (await response.text()).trim();
      last = `${response.status} ${body.slice(0, 120)}`;
      if (response.ok && body.includes(origin)) return true;
    } catch (error) {
      last = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  log(`The pointer does not serve ${origin} yet: ${last}`);
  log("The console will fall back to the origin baked into the last publish.");
  return false;
}

const running = await healthy();
if (running) {
  log(`Engine already answering on 127.0.0.1:${PORT}; reusing it.`);
} else {
  log(`Starting the engine on 127.0.0.1:${PORT}…`);
  const engine = spawn(
    process.execPath,
    ["--env-file-if-exists=.env", "--import", "tsx", "server/index.ts"],
    { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] },
  );
  children.push(engine);

  let up = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await healthy()) {
      up = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!up) {
    console.error(
      "The engine did not answer /api/health. See the output above.",
    );
    process.exit(1);
  }
}

log("Opening the tunnel…");
const tunnel = spawn(
  CLOUDFLARED,
  ["tunnel", "--url", `http://127.0.0.1:${PORT}`, "--no-autoupdate"],
  { stdio: ["ignore", "pipe", "pipe"] },
);
children.push(tunnel);

const publicUrl = await new Promise((resolve, reject) => {
  const timer = setTimeout(
    () => reject(new Error("cloudflared printed no hostname within 45s")),
    45_000,
  );
  const scan = (chunk) => {
    const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(
      chunk.toString(),
    );
    if (match) {
      clearTimeout(timer);
      resolve(match[0]);
    }
  };
  tunnel.stdout.on("data", scan);
  tunnel.stderr.on("data", scan);
  tunnel.on("error", (error) => {
    clearTimeout(timer);
    reject(
      new Error(
        error.code === "ENOENT"
          ? "cloudflared is not on PATH. Install it, or set CLOUDFLARED to its full path."
          : error.message,
      ),
    );
  });
});

log(`Engine is public at ${publicUrl}`);

const repo = gh([
  "repo",
  "view",
  "--json",
  "nameWithOwner",
  "--jq",
  ".nameWithOwner",
]);

const pointer = writePointer(publicUrl);
if (pointer) await verifyPointer(pointer, publicUrl);

/**
 * Kept current as well, and deliberately without a publish after it.
 *
 * `ORDER_API_ORIGIN` is what a build bakes as the fallback origin, so setting
 * it costs one API call and makes the next publish — whenever somebody makes
 * one for another reason — correct by itself. Running `gh workflow run` here
 * would be the very thing this script stopped doing: a full rebuild of a static
 * site to learn one hostname.
 */
gh([
  "variable",
  "set",
  "ORDER_API_ORIGIN",
  "--repo",
  repo,
  "--body",
  publicUrl,
]);
log(`Set ORDER_API_ORIGIN on ${repo}.`);
log(
  "No republish: the published console reads the pointer on its next load and calls this hostname directly.",
);

const stop = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

log("Press Ctrl+C to stop the tunnel and the engine.");
log(
  "The tunnel hostname changes every run; this script repoints the console's pointer instead of republishing.",
);
