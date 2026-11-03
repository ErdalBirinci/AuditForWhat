import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { emailHost, normalizeCode, siteHost } from "../src/shared/orderGate";

/**
 * The code a buyer types, and the sealed envelope that lets two stateless
 * endpoints agree about it.
 *
 * The order endpoints run on a host with no disk and no database, so a code
 * that is only a row would be a code that is gone by the next request. The
 * alternative kept here is an envelope: the code, the address and the site are
 * encrypted under a secret only the deployment holds, and the ciphertext is
 * handed to the buyer's page. Checking a code means opening the envelope and
 * comparing — no storage, no second round trip, and nothing a caller can forge,
 * because AES-GCM's tag fails on any edit.
 *
 * The code is *inside* the ciphertext rather than hashed beside it. A hash
 * would be six digits deep and could be exhausted offline by the one person
 * holding the envelope, which is the person the code is supposed to restrain.
 */
export const CODE_TTL_MS = 15 * 60 * 1000;

/** What the envelope carries. Short keys because it is encrypted and stored in
 *  a sessionStorage-sized string. */
type Sealed = {
  /** The address the code was mailed to. */
  email: string;
  /** The host of the site being ordered for, folded. */
  host: string;
  /** The digits themselves. */
  code: string;
  /** When the envelope stops counting, in epoch milliseconds. */
  expiresAt: number;
};

export type CodeVerdict =
  "ok" | "wrong" | "expired" | "mismatch" | "missing" | "invalid";

/**
 * A six-digit code, uniformly drawn.
 *
 * `randomInt` rather than `Math.random`: this is a credential, and a code from
 * a predictable generator is a code the person who will receive it could also
 * have written.
 */
export function mintOrderCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** The key the envelope is encrypted under. Hashed rather than used raw so a
 *  secret of any length becomes exactly the 32 bytes AES-256 wants. */
function keyOf(secret: string): Buffer {
  if (!secret) throw new Error("A sealing secret is required.");
  return createHash("sha256").update(`order-code:${secret}`).digest();
}

/**
 * Seal `{email, host, code, expiresAt}` into one URL-safe string.
 *
 * Layout: 12-byte IV, 16-byte GCM tag, then the ciphertext. Fixed-width fields
 * in front so opening needs no separators and no length guessing.
 */
export function sealOrderCode(
  payload: { email: string; site: string; code: string; expiresAt: number },
  secret: string,
): string {
  const body: Sealed = {
    email: payload.email.trim(),
    host: siteHost(payload.site),
    code: normalizeCode(payload.code),
    expiresAt: payload.expiresAt,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(body), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
    "base64url",
  );
}

/** The envelope's contents, or null when it was not sealed by this secret. */
export function openOrderCode(token: unknown, secret: string): Sealed | null {
  if (typeof token !== "string" || token.length === 0 || token.length > 4096) {
    return null;
  }
  let raw: Buffer;
  try {
    raw = Buffer.from(token, "base64url");
  } catch {
    return null;
  }
  if (raw.length <= 28) return null;
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plain) as Partial<Sealed>;
    if (
      typeof parsed.email !== "string" ||
      typeof parsed.host !== "string" ||
      typeof parsed.code !== "string" ||
      typeof parsed.expiresAt !== "number"
    ) {
      return null;
    }
    return {
      email: parsed.email,
      host: parsed.host,
      code: parsed.code,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    // A wrong secret, a truncated token or an edited byte all land here, and
    // all of them mean the same thing to the caller.
    return null;
  }
}

/** Constant-time string comparison, so a wrong code cannot be narrowed down by
 *  timing the answer. Both sides are hashed first to make the lengths equal. */
function sameDigest(a: string, b: string): boolean {
  return timingSafeEqual(
    createHash("sha256").update(a).digest(),
    createHash("sha256").update(b).digest(),
  );
}

/**
 * Whether `code` is the one sealed for this address and this site.
 *
 * The address and the site are checked against the envelope as well as the
 * digits: an envelope issued for one site must not unlock an order for another,
 * which is the whole point of binding it.
 */
export function checkOrderCode(input: {
  token: unknown;
  code: unknown;
  email: string;
  site: string;
  secret: string;
  now?: number;
}): CodeVerdict {
  const now = input.now ?? Date.now();
  const typed = normalizeCode(input.code);
  if (typed.length !== 6) return "missing";
  const sealed = openOrderCode(input.token, input.secret);
  if (!sealed) return "invalid";
  if (
    emailHost(sealed.email) !== emailHost(input.email) ||
    sealed.host !== siteHost(input.site)
  ) {
    return "mismatch";
  }
  if (!Number.isFinite(sealed.expiresAt) || sealed.expiresAt <= now) {
    return "expired";
  }
  return sameDigest(typed, sealed.code) ? "ok" : "wrong";
}
