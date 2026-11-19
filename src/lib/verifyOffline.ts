/**
 * A dossier checked in the reader's own browser.
 *
 * The `/verify/` page asks the engine, which is the right answer for a reader
 * holding an audit id and nothing else. It is the wrong answer for the two
 * people who most need to check a dossier: the client whose engine has been
 * decommissioned, and the regulator who will not fetch a page from the party
 * being audited. Both hold the JSON. This module is what turns that file into
 * an answer without a server, a dependency or an account.
 *
 * The algorithms are the engine's, implemented again because they have to run
 * in a browser: sorted-key canonical JSON, `chain = SHA-256(prev | digest)`,
 * and HMAC-SHA-256 over the root (and the record digest, from ledger version
 * 2). A second implementation is a risk, so the test checks it against the
 * frozen sample the engine produced — a chain that verifies there and does not
 * verify here is the bug the fixture exists to catch.
 */

export interface OfflineChainResult {
  ok: boolean;
  brokenAt: number | null;
  reason: string | null;
}

export interface OfflineVerification {
  auditId: string | null;
  target: string | null;
  finishedAt: string | null;
  entries: number;
  chain: OfflineChainResult;
  rootMatches: boolean;
  /**
   * Whether the record's own fields still hash to the sealed digest.
   *
   * Null for a ledger-version-1 seal: those signatures cover the chain root
   * only, and reporting "false" would accuse every dossier written before the
   * record digest existed.
   */
  recordMatches: boolean | null;
  /**
   * True or false under the key the reader supplied, null when no key was
   * supplied. Null is not a finding about the dossier.
   */
  signature: boolean | null;
  sealRoot: string | null;
  sealKeyId: string | null;
  sealedAt: string | null;
  ledgerVersion: number | null;
  anchor: {
    state: string;
    genTime: string | null;
    authority: string | null;
    imprintMatches: boolean;
    reason: string | null;
  } | null;
  problems: string[];
}

/** Canonical JSON: sorted keys, no whitespace, `undefined` dropped. */
export function canonicalJson(value: unknown): string {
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

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === "string" ? encoder.encode(input) : input;
  // WebCrypto is present in every secure context; a page served over plain
  // HTTP on a LAN address has no `subtle`, and the caller must say so rather
  // than fall back to a slower implementation it cannot trust.
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return toHex(digest);
}

interface LedgerEntryLike {
  seq: number;
  at: string;
  type: string;
  subject: string;
  digest: string;
  prev: string;
  chain: string;
}

export const GENESIS = "0".repeat(64);

async function verifyChain(
  entries: LedgerEntryLike[],
): Promise<OfflineChainResult> {
  let prev = GENESIS;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index] as LedgerEntryLike;
    if (entry.seq !== index) {
      return {
        ok: false,
        brokenAt: entry.seq,
        reason:
          "Sequence numbers are not contiguous; an entry was removed or reordered.",
      };
    }
    if (entry.prev !== prev) {
      return {
        ok: false,
        brokenAt: entry.seq,
        reason:
          "Previous-hash pointer does not match the preceding entry; the chain was rewritten.",
      };
    }
    const expected = await sha256Hex(`${entry.prev}|${entry.digest}`);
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

/** The record, hashed with its `seal` field removed. Mirrors the engine. */
export async function recordDigestOf(record: unknown): Promise<string> {
  const copy = { ...(record as Record<string, unknown>) };
  delete copy.seal;
  return sha256Hex(canonicalJson(JSON.parse(JSON.stringify(copy)) as unknown));
}

async function verifySignature(
  root: string,
  signature: string,
  keyMaterial: string,
  recordDigest: string | null,
): Promise<boolean> {
  const keyBytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(keyMaterial)),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const payload = recordDigest
    ? `codeforwhat/seal/v2|${root}|${recordDigest}`
    : `codeforwhat/seal/v1|${root}`;
  const signatureBytes = new Uint8Array(
    (signature.match(/.{1,2}/g) ?? []).map((pair) => Number.parseInt(pair, 16)),
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    signatureBytes,
    encoder.encode(payload),
  );
}

/**
 * Verify one dossier or one stored audit.
 *
 * Accepts either shape — the export wraps the record in `{ audit }`, the store
 * saves the record itself — because a reader does not know which file they were
 * handed and should not have to.
 */
export async function verifyOffline(
  input: unknown,
  keyMaterial: string | null = null,
): Promise<OfflineVerification> {
  const record = ((input as { audit?: unknown })?.audit ?? input) as Record<
    string,
    unknown
  >;

  const result: OfflineVerification = {
    auditId: typeof record?.id === "string" ? record.id : null,
    target: typeof record?.target === "string" ? record.target : null,
    finishedAt:
      typeof record?.finishedAt === "string" ? record.finishedAt : null,
    entries: 0,
    chain: { ok: false, brokenAt: null, reason: null },
    rootMatches: false,
    recordMatches: null,
    signature: null,
    sealRoot: null,
    sealKeyId: null,
    sealedAt: null,
    ledgerVersion: null,
    anchor: null,
    problems: [],
  };

  if (!record || typeof record !== "object") {
    result.problems.push("That file is not a JSON object.");
    result.chain.reason = "no record";
    return result;
  }
  if (!Array.isArray(record.ledger)) {
    result.problems.push("That file carries no ledger.");
    result.chain.reason = "no ledger";
    return result;
  }
  const seal = record.seal as Record<string, unknown> | undefined;
  if (!seal || typeof seal.root !== "string") {
    result.problems.push("That file carries no seal.");
    result.chain.reason = "no seal";
    return result;
  }

  const entries = record.ledger as LedgerEntryLike[];
  result.entries = entries.length;
  result.sealRoot = seal.root;
  result.sealKeyId = typeof seal.keyId === "string" ? seal.keyId : null;
  result.sealedAt = typeof seal.sealedAt === "string" ? seal.sealedAt : null;
  result.ledgerVersion =
    typeof seal.ledgerVersion === "number"
      ? seal.ledgerVersion
      : typeof seal.recordDigest === "string"
        ? 2
        : 1;
  const stamp = seal.trustedTimestamp as Record<string, unknown> | undefined;
  if (stamp && typeof stamp === "object") {
    result.anchor = {
      state: String(stamp.state ?? "unknown"),
      genTime: typeof stamp.genTime === "string" ? stamp.genTime : null,
      authority: typeof stamp.authority === "string" ? stamp.authority : null,
      imprintMatches: stamp.imprintMatches === true,
      reason: typeof stamp.reason === "string" ? stamp.reason : null,
    };
  }

  result.chain = await verifyChain(entries);
  const rootOfChain =
    entries.length === 0 ? GENESIS : (entries[entries.length - 1]?.chain ?? "");
  result.rootMatches = rootOfChain === seal.root;
  if (!result.rootMatches) {
    result.problems.push(
      "The stored root is not the root this chain produces.",
    );
  }

  if (typeof seal.recordDigest === "string") {
    result.recordMatches = (await recordDigestOf(record)) === seal.recordDigest;
    if (!result.recordMatches) {
      result.problems.push(
        "The record's own fields no longer hash to the sealed digest; something was edited after sealing.",
      );
    }
  }

  if (keyMaterial) {
    if (typeof seal.signature !== "string") {
      result.signature = false;
      result.problems.push("The seal carries no signature to check.");
    } else {
      result.signature = await verifySignature(
        seal.root,
        seal.signature,
        keyMaterial,
        typeof seal.recordDigest === "string" ? seal.recordDigest : null,
      );
      if (!result.signature) {
        result.problems.push(
          "The HMAC does not verify under the key supplied. The dossier was sealed under a different key, or the root was changed.",
        );
      }
    }
  }

  return result;
}

/** One line a reader can act on, without overstating what was checked. */
export function verdictLine(result: OfflineVerification): string {
  if (!result.chain.ok) return "The evidence chain is broken.";
  if (!result.rootMatches) return "The chain does not match the stored seal.";
  if (result.recordMatches === false)
    return "The chain is intact, but the record was edited after sealing.";
  if (result.signature === false)
    return "The chain is intact, but the HMAC does not verify under this key.";
  if (result.signature === null)
    return "The chain and record verify. The HMAC was not checked — no operator key was supplied.";
  return "Chain, record and HMAC all verify.";
}
