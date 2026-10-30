import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { LedgerEntry, Seal } from "../types.js";
import { config } from "../config.js";

export const GENESIS = "0".repeat(64);

/** Canonical JSON: sorted keys, no whitespace, so hashing is reproducible. */
export function canonical(value: unknown): string {
  const walk = (input: unknown): unknown => {
    if (input === null || typeof input !== "object") return input;
    if (Array.isArray(input)) return input.map(walk);
    const entries = Object.entries(input as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries.map(([k, v]) => [k, walk(v)]));
  };
  return JSON.stringify(walk(value));
}

export function sha256(input: string | Buffer): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * The operator key this process would seal under, without creating one.
 *
 * The constructor below mints a key into the data directory on first use,
 * which is right for sealing and wrong for verifying: a verification that
 * conjured a fresh key would answer "invalid" for every dossier ever sealed by
 * somebody else, and would look exactly like tampering. So the question "is
 * there a key here" is separate from "give me a key", and this is the first
 * one. `null` means this host cannot verify a signature — not that the
 * signature is bad.
 */
export function operatorKeyMaterial(): string | null {
  const fromEnv = config.ledger.operatorKey;
  if (fromEnv) return fromEnv;
  try {
    const stored = fs.readFileSync(config.ledger.keyFile, "utf8").trim();
    return stored || null;
  } catch {
    return null;
  }
}

/**
 * The key id this process would seal under, computed without minting a key.
 *
 * A restored record carries the id of the key that sealed it, and comparing the
 * two is how an import tells "sealed under a key this host does not hold" from
 * "sealed under this key and altered since" — the first is a rebuild, the
 * second is tampering, and they must not be reported as the same thing.
 */
export function operatorKeyId(): string | null {
  const material = operatorKeyMaterial();
  if (!material) return null;
  return sha256(`codeforwhat/sovereign-auditor/keyid/v1/${material}`).slice(
    0,
    32,
  );
}

/**
 * Tamper-evident append-only ledger.
 *
 * Each entry commits to the entry before it, so altering or removing any
 * historical entry breaks every chain hash after it. The chain root is then
 * sealed with an HMAC-SHA-256 keyed by operator key material that never leaves
 * the server, which converts the chain from "self-consistent" to
 * "unforgeable by an attacker who can only write to the data store".
 */
export class EvidenceLedger {
  private entries: LedgerEntry[] = [];
  private prev = GENESIS;
  private readonly key: Buffer;
  readonly keyId: string;

  constructor(keyMaterial?: string) {
    const material = keyMaterial ?? operatorKeyMaterial();
    let secret: string;
    let ephemeral = false;

    if (material) {
      secret = material;
    } else {
      // No key anywhere: this is the first run, and the seal has to be
      // computed under something. Mint one and keep it, so the next run — and
      // the verification above — finds the same key.
      const keyFile = config.ledger.keyFile;
      secret = crypto.randomBytes(32).toString("hex");
      try {
        fs.mkdirSync(path.dirname(keyFile), { recursive: true });
        fs.writeFileSync(keyFile, secret, { mode: 0o600 });
      } catch {
        // A read-only data directory means the key will not survive a
        // restart. Say so in the key id so an operator discovers it now
        // rather than when a verification fails later.
        ephemeral = true;
      }
    }

    this.key = crypto.createHash("sha256").update(secret).digest();
    this.keyId = ephemeral
      ? "ephemeral-key"
      : sha256(`codeforwhat/sovereign-auditor/keyid/v1/${secret}`).slice(0, 32);
  }

  add(type: string, subject: string, data: unknown): LedgerEntry {
    const at = new Date().toISOString();
    const digest = sha256(canonical({ type, subject, at, data }));
    const chain = sha256(`${this.prev}|${digest}`);
    const entry: LedgerEntry = {
      seq: this.entries.length,
      at,
      type,
      subject,
      digest,
      prev: this.prev,
      chain,
    };
    this.entries.push(entry);
    this.prev = chain;
    return entry;
  }

  get list(): LedgerEntry[] {
    return [...this.entries];
  }

  root(): string {
    return this.prev;
  }

  seal(options: { recordDigest?: string } = {}): Seal {
    const root = this.root();
    const recordDigest = options.recordDigest;
    const signature = crypto
      .createHmac("sha256", this.key)
      .update(EvidenceLedger.sealPayload(root, recordDigest))
      .digest("hex");
    return {
      algorithm: "SHA-256",
      signatureAlgorithm: "HMAC-SHA-256",
      genesis: GENESIS,
      root,
      signature,
      keyId: this.keyId,
      sealedAt: new Date().toISOString(),
      entries: this.entries.length,
      // The version is written down rather than inferred from the presence of
      // a digest, because a reader has to be able to tell an old seal from a
      // tampered one without guessing.
      ledgerVersion: recordDigest ? 2 : 1,
      ...(recordDigest ? { recordDigest } : {}),
      verificationInstructions: EvidenceLedger.instructions(recordDigest),
    };
  }

  /** Structural verification of a stored ledger, independent of the key. */
  static verifyChain(entries: LedgerEntry[]): {
    ok: boolean;
    brokenAt: number | null;
    reason: string | null;
  } {
    let prev = GENESIS;
    for (const entry of entries) {
      if (entry.seq !== entries.indexOf(entry)) {
        return {
          ok: false,
          brokenAt: entry.seq,
          reason: "Sequence numbers are not contiguous; an entry was removed.",
        };
      }
      if (entry.prev !== prev) {
        return {
          ok: false,
          brokenAt: entry.seq,
          reason:
            "Previous-hash pointer does not match the preceding entry; the chain was reordered or rewritten.",
        };
      }
      const expected = sha256(`${entry.prev}|${entry.digest}`);
      if (expected !== entry.chain) {
        return {
          ok: false,
          brokenAt: entry.seq,
          reason:
            "Chain hash does not recompute from prev and digest; this entry's content was altered.",
        };
      }
      prev = entry.chain;
    }
    return { ok: true, brokenAt: null, reason: null };
  }

  /**
   * What the HMAC is computed over.
   *
   * Two shapes, and the prefix is what keeps them apart: a version-1 seal signs
   * the root alone, a version-2 seal signs the root *and* the record digest, in
   * that order. Without the prefix a version-2 signature could be replayed as a
   * version-1 one, or the reverse, and the difference between them is exactly
   * whether the record's own fields are covered.
   */
  /** What a reader has to do to check one of these, in their own hands. */
  static instructions(recordDigest?: string | null): string {
    return recordDigest
      ? "Recompute each chain value as SHA-256(prev || digest) walking from the genesis hash. The root must equal seal.root. SHA-256 of the canonical JSON of the record with its `seal` field removed must equal seal.recordDigest, and the HMAC-SHA-256 of `codeforwhat/seal/v2|<root>|<recordDigest>` under the operator key must equal seal.signature. The digest is signed with the root, so editing the record and recomputing it still fails the HMAC. A seal at ledger version 1 covers the root alone: its chain verifies, and its record's own fields are not committed to."
      : "Recompute each chain value as SHA-256(prev || digest) walking from the genesis hash. The root must equal seal.root, and the HMAC-SHA-256 of `codeforwhat/seal/v1|<root>` under the operator key must equal seal.signature. This seal is ledger version 1: it commits to the chain, not to the record's own fields.";
  }

  /**
   * Sign a root for somebody who is not this ledger instance — the migration
   * of an existing seal is exactly that case.
   */
  static sign(
    root: string,
    recordDigest: string | null,
    keyMaterial: string,
  ): string {
    const key = crypto.createHash("sha256").update(keyMaterial).digest();
    return crypto
      .createHmac("sha256", key)
      .update(EvidenceLedger.sealPayload(root, recordDigest))
      .digest("hex");
  }

  static sealPayload(root: string, recordDigest?: string | null): string {
    return recordDigest
      ? `codeforwhat/seal/v2|${root}|${recordDigest}`
      : `codeforwhat/seal/v1|${root}`;
  }

  /**
   * The record, hashed — everything a seal should have covered and did not.
   *
   * The ledger commits to a digest of each payload and then throws the payload
   * away, so verification can prove the digest sequence and cannot recompute a
   * digest from the record in front of it. `subject`, `type`, `at`, every
   * finding and every score were therefore only as trustworthy as the disk.
   *
   * This hashes the record with its `seal` removed — the ledger included, so an
   * entry's own fields are covered too — and the result is signed with the root.
   * Editing anything, anywhere, and then recomputing this digest still fails,
   * because the HMAC is over the digest.
   */
  static recordDigestOf(record: unknown): string {
    const copy = { ...(record as Record<string, unknown>) };
    delete copy.seal;
    // Normalised through JSON first, so a value that exists only in memory
    // (an `undefined`, a `-0`) hashes to what the store will read back.
    return sha256(canonical(JSON.parse(JSON.stringify(copy))));
  }

  static verifySignature(
    root: string,
    signature: string,
    keyMaterial: string,
    recordDigest: string | null = null,
  ): boolean {
    const key = crypto.createHash("sha256").update(keyMaterial).digest();
    const expected = crypto
      .createHmac("sha256", key)
      .update(EvidenceLedger.sealPayload(root, recordDigest))
      .digest("hex");
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(signature ?? "", "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}
