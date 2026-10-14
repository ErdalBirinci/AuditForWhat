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
    const material = keyMaterial ?? config.ledger.operatorKey ?? "";
    let secret: string;
    let ephemeral = false;

    if (material) {
      secret = material;
    } else {
      const keyFile = config.ledger.keyFile;
      let stored: string | null = null;
      if (fs.existsSync(keyFile)) {
        stored = fs.readFileSync(keyFile, "utf8").trim();
      }
      if (!stored) {
        stored = crypto.randomBytes(32).toString("hex");
        try {
          fs.mkdirSync(path.dirname(keyFile), { recursive: true });
          fs.writeFileSync(keyFile, stored, { mode: 0o600 });
        } catch {
          // A read-only data directory means the key will not survive a
          // restart. Say so in the key id so an operator discovers it now
          // rather than when a verification fails later.
          ephemeral = true;
        }
      }
      secret = stored;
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
    const entry: LedgerEntry = { seq: this.entries.length, at, type, subject, digest, prev: this.prev, chain };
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

  seal(): Seal {
    const root = this.root();
    const signature = crypto.createHmac("sha256", this.key).update(`codeforwhat/seal/v1|${root}`).digest("hex");
    return {
      algorithm: "SHA-256",
      signatureAlgorithm: "HMAC-SHA-256",
      genesis: GENESIS,
      root,
      signature,
      keyId: this.keyId,
      sealedAt: new Date().toISOString(),
      entries: this.entries.length,
      verificationInstructions:
        "Recompute each chain value as SHA-256(prev || digest) walking from the genesis hash, and each digest as SHA-256 of the canonical JSON of {type, subject, at, data}. The root must equal seal.root, and the HMAC-SHA-256 of `codeforwhat/seal/v1|<root>` under the operator key must equal seal.signature. Any mismatch means an entry was altered after sealing.",
    };
  }

  /** Structural verification of a stored ledger, independent of the key. */
  static verifyChain(entries: LedgerEntry[]): { ok: boolean; brokenAt: number | null; reason: string | null } {
    let prev = GENESIS;
    for (const entry of entries) {
      if (entry.seq !== entries.indexOf(entry)) {
        return { ok: false, brokenAt: entry.seq, reason: "Sequence numbers are not contiguous; an entry was removed." };
      }
      if (entry.prev !== prev) {
        return { ok: false, brokenAt: entry.seq, reason: "Previous-hash pointer does not match the preceding entry; the chain was reordered or rewritten." };
      }
      const expected = sha256(`${entry.prev}|${entry.digest}`);
      if (expected !== entry.chain) {
        return { ok: false, brokenAt: entry.seq, reason: "Chain hash does not recompute from prev and digest; this entry's content was altered." };
      }
      prev = entry.chain;
    }
    return { ok: true, brokenAt: null, reason: null };
  }

  static verifySignature(root: string, signature: string, keyMaterial: string): boolean {
    const key = crypto.createHash("sha256").update(keyMaterial).digest();
    const expected = crypto.createHmac("sha256", key).update(`codeforwhat/seal/v1|${root}`).digest("hex");
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(signature ?? "", "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}
