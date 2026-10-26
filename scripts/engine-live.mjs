#!/usr/bin/env node
/**
 * Bring the console back to life, in one command.
 *
 * The deployment this supports is the temporary one: the engine runs on this
 * machine and a Cloudflare quick tunnel gives it a public HTTPS name, which is
 * what the console on GitHub Pages calls. Both halves die with the machine, and
 * the tunnel gets a *new* hostname every time it starts — so restoring access is
 * not "start two processes", it is "start two processes and republish the site
 * at the new address", which is three things to remember and two to get wrong.
 *
 *   node scripts/engine-live.mjs
 *
 * It reuses an engine that is already listening, disposes of the tunnel on
 * Ctrl+C, and leaves the site pointing at a URL that no longer exists if you
 * stop it — which is the honest state of a tunnel deployment, and the reason
 * `deploy/engine` exists for the permanent one.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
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

function gh(args) {
  const result = spawnSync("gh", args, { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`gh ${args.join(" ")} failed:\n${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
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
    console.error("The engine did not answer /api/health. See the output above.");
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
    const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(chunk.toString());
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
gh(["variable", "set", "ORDER_API_ORIGIN", "--repo", repo, "--body", publicUrl]);
log(`Set ORDER_API_ORIGIN on ${repo}.`);

gh(["workflow", "run", "site.yml", "--repo", repo]);
log(
  "Republishing. Pages takes about a minute; the console is reachable after it, behind the passphrase — the operator token is derived from it, so nothing has to be pasted.",
);

const stop = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

log("Press Ctrl+C to stop the tunnel and the engine.");
log("The tunnel hostname changes every run; this script republishes with the new one.");
