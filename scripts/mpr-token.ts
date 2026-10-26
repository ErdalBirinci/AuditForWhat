import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { deriveOperatorToken } from "../src/lib/mpr.js";

/**
 * Turn the console passphrase into the operator token the engine expects.
 *
 * The console derives this same value when it unlocks (src/lib/mpr.ts), so the
 * operator is never asked for a token: one passphrase opens the gate and
 * authenticates the API calls behind it. This script is the other half — the
 * one that puts the matching value into the engine's environment.
 *
 * The passphrase is read from `MPR_PASSPHRASE`, never from argv: a value on the
 * command line lands in the shell history and in the process list, and this is
 * the one secret that opens the console.
 *
 *   read -rsp "passphrase: " MPR_PASSPHRASE; echo
 *   export MPR_PASSPHRASE
 *   npm run token:derive -- --write     # writes SA_API_TOKEN into .env
 *
 * Without `--write` it prints the token, which is what a deployment elsewhere
 * needs: set `SA_API_TOKEN` to that value and the same passphrase works there.
 */

const passphrase = process.env.MPR_PASSPHRASE?.trim() ?? "";
if (!passphrase) {
  console.error(
    "MPR_PASSPHRASE is not set. Read it without echoing it, then run again:\n" +
      '  read -rsp "passphrase: " MPR_PASSPHRASE; echo; export MPR_PASSPHRASE',
  );
  process.exit(1);
}

const token = await deriveOperatorToken(passphrase);

if (!process.argv.includes("--write")) {
  process.stdout.write(`${token}\n`);
  process.exit(0);
}

const ENV_FILE = ".env";
if (!existsSync(ENV_FILE)) {
  console.error(
    ".env does not exist. Copy .env.example first, or deploy/engine/.env.example for a server.",
  );
  process.exit(1);
}

const current = readFileSync(ENV_FILE, "utf8");
const line = `SA_API_TOKEN=${token}`;
const next = /^SA_API_TOKEN=.*$/m.test(current)
  ? current.replace(/^SA_API_TOKEN=.*$/m, line)
  : `${current.replace(/\s*$/, "")}\n${line}\n`;

writeFileSync(ENV_FILE, next);
process.stdout.write(
  "Wrote SA_API_TOKEN to .env. Restart the engine for it to take effect.\n",
);
