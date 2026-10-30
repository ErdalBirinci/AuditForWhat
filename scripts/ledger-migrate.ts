#!/usr/bin/env node
/**
 * Bind every stored dossier's record to its seal.
 *
 *   npm run ledger:migrate -- --dir data/audits --dry-run
 *   npm run ledger:migrate -- --dir data/audits
 *
 * Run it where the operator key is, against the store directory, then restart
 * the engine so the migrated records are read from disk. The script does not
 * talk to the API: a migration is a rewrite of the evidence itself, and giving
 * it an HTTP endpoint would put that rewrite one authentication mistake away
 * from the open internet.
 *
 * Two rules it will not break:
 *
 *   - a record that does not verify under the *current* rules is not migrated.
 *     Attesting "this is what the operator had" over a broken chain would
 *     publish the tampering as the truth.
 *   - a record sealed by another key is left alone. Re-signing it here would
 *     replace "sealed somewhere this host cannot check" with this host's
 *     signature over content it never produced.
 *
 * Every migrated file is read back and checked before the run says it is done,
 * because the failure mode of a migration is a store that looks fine and no
 * longer verifies.
 */
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkRestoredRecord } from "../server/importExport.js";
import { operatorKeyId, operatorKeyMaterial } from "../server/engine/ledger.js";
import { resealIfLegacy } from "../server/engine/reseal.js";
import type { AuditResult } from "../server/types.js";

/** `audit_<id>.json`, and not the `.summary.json` beside it. */
const AUDIT_FILE = /^audit_[A-Za-z0-9_-]+\.json$/;

function parseArgs(argv: string[]) {
  const args = {
    dir: process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits"),
    dryRun: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dir") args.dir = argv[++index] ?? args.dir;
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        "usage: ledger:migrate [--dir <store dir>] [--dry-run]\n" +
          "  Requires OPERATOR_HMAC_KEY (or the key file) of the host that sealed the records.\n",
      );
      process.exit(0);
    } else throw new Error(`unknown argument ${arg}`);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const keyMaterial = operatorKeyMaterial();
  const keyId = operatorKeyId();
  if (!keyMaterial || !keyId) {
    throw new Error(
      "No operator key on this host. Set OPERATOR_HMAC_KEY to the key that sealed these dossiers — a migration under a different key would re-sign evidence this host cannot vouch for.",
    );
  }

  const dir = resolve(args.dir);
  const files = readdirSync(dir).filter((name) => AUDIT_FILE.test(name));
  const counts = {
    total: files.length,
    migrated: 0,
    bound: 0,
    foreign: 0,
    unsealed: 0,
    unverifiable: 0,
    failed: 0,
  };
  const problems: string[] = [];

  process.stdout.write(
    `${args.dryRun ? "Dry run against" : "Migrating"} ${dir} (${files.length} record(s))\n`,
  );

  for (const name of files) {
    const file = join(dir, name);
    const record = JSON.parse(readFileSync(file, "utf8")) as AuditResult;

    /*
     * Before anything is rewritten: does this record hold together right now?
     * A legacy record passes this on its chain and its version-1 HMAC, which is
     * the most that can be asked of it.
     */
    const before = checkRestoredRecord(record, keyMaterial, keyId);
    if (!before.ok) {
      counts.unverifiable += 1;
      if (problems.length < 10)
        problems.push(`${record.id}: not migrated — ${before.reason}`);
      continue;
    }

    const outcome = resealIfLegacy(record, keyMaterial, keyId);
    if (outcome.status === "bound") counts.bound += 1;
    else if (outcome.status === "foreign-key") {
      counts.foreign += 1;
      if (problems.length < 10)
        problems.push(
          `${record.id}: sealed under key ${record.seal.keyId.slice(0, 8)}…, left as it is`,
        );
    } else if (outcome.status === "unsealed") counts.unsealed += 1;
    else {
      if (args.dryRun) counts.migrated += 1;
      else {
        const temp = `${file}.tmp`;
        writeFileSync(temp, JSON.stringify(outcome.record));
        renameSync(temp, file);

        const after = checkRestoredRecord(
          JSON.parse(readFileSync(file, "utf8")),
          keyMaterial,
          keyId,
        );
        if (!after.ok || after.signature !== "verified") {
          counts.failed += 1;
          if (problems.length < 10)
            problems.push(
              `${record.id}: migrated but does not verify — ${after.reason ?? `signature ${after.signature}`}`,
            );
        } else counts.migrated += 1;
      }
    }
  }

  process.stdout.write(
    `\n  records        ${counts.total}\n` +
      `  migrated       ${counts.migrated}${args.dryRun ? " (would be)" : ""}\n` +
      `  already bound  ${counts.bound}\n` +
      `  other key      ${counts.foreign}\n` +
      `  unsealed       ${counts.unsealed}\n` +
      `  unverifiable   ${counts.unverifiable}\n` +
      `  failed         ${counts.failed}\n`,
  );
  for (const line of problems) process.stdout.write(`    ${line}\n`);

  if (counts.failed > 0) {
    process.stdout.write(
      "\nFAILED: a migrated record does not verify. Restore it from a backup before serving this store.\n",
    );
    process.exit(1);
  }
  if (!args.dryRun && counts.migrated > 0) {
    process.stdout.write(
      "\nRestart the engine so the migrated records are read from disk.\n",
    );
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
}
