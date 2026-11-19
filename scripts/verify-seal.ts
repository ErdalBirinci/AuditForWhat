import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EvidenceLedger,
  GENESIS,
  operatorKeyMaterial,
} from "../server/engine/ledger.js";
import type { AuditResult } from "../server/types.js";

/**
 * Verify a dossier's evidence seal, from the command line.
 *
 * The chain is self-describing: replaying it from the entries proves no entry
 * was altered or removed after sealing. The signature is not — it needs the
 * operator's key — and until this script existed there was no way to present
 * that key to anything, which made the dossier's strongest claim its least
 * checkable one.
 *
 *   npm run verify -- dossier.json
 *   npm run verify -- dossier.json --key ./data/operator.key
 *
 * The key comes from `--key <file>` or from `OPERATOR_HMAC_KEY`, in that
 * order. Both are the operator's own material; neither is ever written to the
 * audit, the dossier or this script's output.
 *
 * Exit codes: 0 verified, 1 verification failed, 2 the input or the key could
 * not be read. A script that answers 0 for "could not check" is worse than no
 * script, so "no key here" is never success.
 */

function flag(name: string): string | null {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? "";
}

function fail(message: string, code: number): never {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

const target = process.argv[2];
if (!target || target.startsWith("--")) {
  process.stderr.write(
    [
      "Usage: npm run verify -- <dossier.json> [--key <operator-key-file>]",
      "",
      "Accepts a dossier exported from the report view, or a stored audit file",
      "under data/audits/ — both carry the ledger and the seal.",
      "",
    ].join("\n"),
  );
  process.exit(2);
}

let parsed: unknown;
try {
  parsed = JSON.parse(readFileSync(resolve(target), "utf8"));
} catch (error) {
  fail(
    `Could not read ${target}: ${error instanceof Error ? error.message : String(error)}`,
    2,
  );
}

/** A dossier wraps the audit; a stored audit is the audit itself. */
const audit = ((parsed as { audit?: AuditResult }).audit ??
  (parsed as AuditResult)) as AuditResult | undefined;

if (
  !audit ||
  typeof audit !== "object" ||
  !Array.isArray(audit.ledger) ||
  !audit.seal ||
  typeof audit.seal.root !== "string"
) {
  fail(
    "That file is not an audit or a dossier: it carries no ledger and no seal.",
    2,
  );
}

const chain = EvidenceLedger.verifyChain(audit.ledger);
const lastEntry = audit.ledger[audit.ledger.length - 1];
const rootOfChain =
  audit.ledger.length === 0 ? GENESIS : (lastEntry?.chain ?? "");
const rootMatches = rootOfChain === audit.seal.root;

const keyFlag = flag("--key");
const keyMaterial = keyFlag
  ? (() => {
      try {
        return readFileSync(resolve(keyFlag), "utf8").trim();
      } catch (error) {
        fail(
          `Could not read the key file ${keyFlag}: ${error instanceof Error ? error.message : String(error)}`,
          2,
        );
      }
    })()
  : operatorKeyMaterial();

/*
 * The record's own fields, for a version-2 seal.
 *
 * Without this the tool said "chain and seal verify" about a dossier whose
 * score, finding or entry subject had been edited, because the chain commits to
 * digests of payloads it does not keep. `null` is a version-1 seal: it never
 * committed to the record, and saying "no" there would accuse every dossier
 * written before this existed.
 */
const recordMatches =
  typeof audit.seal.recordDigest === "string"
    ? EvidenceLedger.recordDigestOf(audit) === audit.seal.recordDigest
    : null;

const stamp = audit.seal.trustedTimestamp;
const lines = [
  `Target            ${audit.target}`,
  `Finished          ${audit.finishedAt}`,
  `Entries           ${audit.ledger.length}`,
  `Chain             ${chain.ok ? "intact" : `BROKEN at entry ${chain.brokenAt}: ${chain.reason}`}`,
  `Root matches seal ${rootMatches ? "yes" : "NO — the stored root is not this chain's root"}`,
  `Record matches    ${
    recordMatches === null
      ? "not covered (ledger version 1)"
      : recordMatches
        ? "yes"
        : "NO — a field was edited after sealing"
  }`,
  `Trusted time      ${
    !stamp
      ? "not anchored — no RFC 3161 token on this seal"
      : stamp.state === "stamped" && stamp.imprintMatches
        ? `${stamp.genTime ?? "time not read"} by ${stamp.authority ?? "an unrecorded authority"} — token binds this root; check its signature with: openssl ts -verify -in token.der -CAfile tsa-chain.pem`
        : `NOT ESTABLISHED — ${stamp.reason ?? stamp.state}`
  }`,
];

let signatureOk: boolean | null = null;
if (!keyMaterial) {
  lines.push(
    "Signature         NOT CHECKED — no operator key (set OPERATOR_HMAC_KEY or pass --key)",
  );
} else {
  signatureOk = EvidenceLedger.verifySignature(
    audit.seal.root,
    audit.seal.signature,
    keyMaterial,
    typeof audit.seal.recordDigest === "string"
      ? audit.seal.recordDigest
      : null,
  );
  lines.push(
    `Signature         ${signatureOk ? "verified" : "INVALID under this key"} (${audit.seal.signatureAlgorithm}, key ${audit.seal.keyId})`,
  );
}

process.stdout.write(`${lines.join("\n")}\n\n`);

if (!chain.ok || !rootMatches || recordMatches === false) {
  process.stdout.write("Verdict: the evidence does not verify.\n");
  process.exit(1);
}
if (signatureOk === null) {
  process.stdout.write(
    "Verdict: the chain verifies; the seal is unchecked without the key that produced it.\n",
  );
  process.exit(2);
}
if (!signatureOk) {
  process.stdout.write(
    "Verdict: the chain verifies but the seal does not. The dossier was not sealed by this key.\n",
  );
  process.exit(1);
}
process.stdout.write("Verdict: chain and seal verify.\n");
process.exit(0);
