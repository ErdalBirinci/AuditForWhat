#!/usr/bin/env node
/**
 * Take a copy of the store that is worth restoring from.
 *
 *   npm run engine:backup -- --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
 *   npm run engine:backup -- --origin … --out /some/synced/dir
 *
 * The engine's volume holds every dossier this deployment has produced, and a
 * volume is not a backup: it is one device, attached to one deployment, in one
 * region, and deleting it deletes what is on it. A platform snapshot covers an
 * accidental `rm`, and does not cover the account, the region or a volume that
 * is rebuilt from nothing.
 *
 * So the copy is taken over the API, by the route the engine already has for it,
 * and — this is the part that makes it a backup rather than a download — it is
 * verified here, before it is called good:
 *
 *   - the evidence chain of every record is recomputed from genesis;
 *   - the root is checked against the last chain value;
 *   - the HMAC is checked under this host's operator key, when the key id
 *     matches, which is the same rule the importer applies;
 *   - every capture's bytes are hashed and compared with the digest the file
 *     carries and the digest the sealed record names.
 *
 * A file that fails any of those is still written — it is what the engine
 * returned, and deleting it would hide the problem — but the run exits non-zero
 * so a scheduled backup that has been quietly producing rubbish goes red on the
 * day it starts, not on the day somebody needs it.
 *
 * The reading is done by `streamExportRecords`, the same reader the importer
 * uses, so a backup that passes here and fails there would mean the two have
 * drifted — which is itself worth knowing.
 */
import {
  createReadStream,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  checkRestoredCapture,
  checkRestoredRecord,
  streamExportRecords,
} from "../server/importExport.js";
import type { AuditResult } from "../server/types.js";
import {
  operatorKeyId,
  operatorKeyMaterial,
  sha256,
} from "../server/engine/ledger.js";

interface Args {
  origin: string;
  out: string;
  token: string;
  verify: string;
}

function parseArgs(argv: string[]): Args {
  const args = {
    origin: (process.env.SA_ENGINE_ORIGIN ?? "").replace(/\/+$/, ""),
    out: "backups",
    token: process.env.SA_API_TOKEN ?? "",
    verify: "",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--origin")
      args.origin = (argv[++index] ?? "").replace(/\/+$/, "");
    else if (arg === "--out") args.out = argv[++index] ?? "backups";
    else if (arg === "--verify") args.verify = argv[++index] ?? "";
    else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        "usage: engine:backup --origin https://<engine> [--out backups]\n" +
          "       engine:backup --verify <file.json>\n" +
          "  SA_API_TOKEN is read from the environment (.env is loaded by npm).\n",
      );
      process.exit(0);
    } else throw new Error(`unknown argument ${arg}`);
  }
  if (!args.origin && !args.verify)
    throw new Error(
      "--origin is required (or set SA_ENGINE_ORIGIN), or pass --verify <file>",
    );
  if (!args.token) {
    throw new Error(
      "SA_API_TOKEN is not set. Derive it from the console passphrase with `npm run token:derive`, then re-run.",
    );
  }
  return args;
}

/**
 * The count the document declares, read from its tail.
 *
 * The export writes it last, after both lists, so this is the only place it can
 * be found without parsing the whole file — and parsing the whole file is what
 * this script exists to avoid.
 */
export function declaredCount(bytes: Buffer): number | null {
  const tail = bytes.subarray(Math.max(0, bytes.length - 120)).toString("utf8");
  const match = /"count":(\d+)/.exec(tail);
  return match ? Number(match[1]) : null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dir = resolve(args.out);
  mkdirSync(dir, { recursive: true });

  /*
   * Two modes, one verifier: take a copy, or check a copy that was taken
   * earlier. The second is what an operator needs a year from now, when the
   * engine that produced a backup has been rebuilt and the only question left
   * is whether the file still holds what its seal says it does.
   */
  let file: string;
  let body: Buffer;
  if (args.verify) {
    file = resolve(args.verify);
    body = readFileSync(file);
    process.stdout.write(`Verifying ${file}\n`);
  } else {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    file = join(dir, `auditforwhat-store-${stamp}.json`);

    process.stdout.write(`Backing up ${args.origin}\n`);
    const response = await fetch(`${args.origin}/api/audits/export`, {
      headers: {
        authorization: `Bearer ${args.token}`,
        accept: "application/json",
      },
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(
        `/api/audits/export answered ${response.status}. A 401 means the token does not match this engine; a 404 means the host is not this engine at all.`,
      );
    }
    body = Buffer.from(await response.arrayBuffer());
    writeFileSync(file, body);
  }

  const digest = sha256(body);
  if (!args.verify)
    writeFileSync(
      `${file}.sha256`,
      `${digest}  ${file.split(/[\\/]/).pop()}\n`,
    );

  const declared = declaredCount(readFileSync(file));
  const keyMaterial = operatorKeyMaterial();
  const keyId = operatorKeyId();

  let verified = 0;
  let notCheckable = 0;
  let broken = 0;
  let captureRefused = 0;
  const brokenIds: string[] = [];
  const captureIds: string[] = [];
  /*
   * The records, so a picture can be checked against the one that names it.
   * A capture's bytes are only evidence if the sealed record declares them and
   * the digest agrees, and the export writes records before pictures precisely
   * so a reader can make that comparison in one pass.
   */
  const records = new Map<string, AuditResult>();

  const stats = await streamExportRecords(
    createReadStream(file),
    (record) => {
      const id = (record as { id?: unknown })?.id;
      if (typeof id === "string") records.set(id, record as AuditResult);
      const verdict = checkRestoredRecord(record, keyMaterial, keyId);
      if (!verdict.ok) {
        broken += 1;
        if (brokenIds.length < 10)
          brokenIds.push(`${verdict.id}: ${verdict.reason}`);
        return;
      }
      if (verdict.signature === "verified") verified += 1;
      else if (verdict.signature === "not-checkable") notCheckable += 1;
      else {
        broken += 1;
        if (brokenIds.length < 10)
          brokenIds.push(`${verdict.id}: signature mismatch`);
      }
    },
    {
      onCapture: (entry) => {
        const audit = (entry as { audit?: unknown })?.audit;
        const check = checkRestoredCapture(
          entry,
          typeof audit === "string" ? records.get(audit) : undefined,
        );
        if (!check.ok) {
          captureRefused += 1;
          if (captureIds.length < 10)
            captureIds.push(`${check.audit}/${check.file}: ${check.reason}`);
        }
      },
    },
  );

  const megabytes = (body.length / 1024 / 1024).toFixed(1);
  process.stdout.write(
    `\n  file      ${file}\n` +
      `  size      ${megabytes} MB\n` +
      `  sha256    ${digest}\n` +
      `  records   ${stats.seen} read${declared === null ? "" : `, ${declared} declared`}\n` +
      `  seals     ${verified} verified, ${notCheckable} not checkable here, ${broken} broken\n` +
      `  captures  ${stats.captures} read, ${captureRefused} refused\n`,
  );

  const problems: string[] = [];
  if (declared !== null && declared !== stats.seen)
    problems.push(
      `the file declares ${declared} records and ${stats.seen} were readable`,
    );
  if (stats.seen === 0) problems.push("the file holds no records at all");
  if (broken > 0) problems.push(`${broken} record(s) do not verify`);
  if (captureRefused > 0)
    problems.push(`${captureRefused} capture(s) do not verify`);
  for (const line of [...brokenIds, ...captureIds])
    process.stdout.write(`    ${line}\n`);

  if (problems.length > 0) {
    process.stdout.write(
      `\nBACKUP NOT TRUSTWORTHY: ${problems.join("; ")}.\nThe file was written so it can be inspected, but it is not a backup.\n`,
    );
    process.exit(1);
  }

  process.stdout.write(
    `\nRestore with:\n  npm run engine:restore -- --bundle "${file}" --origin <engine>\n`,
  );
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
