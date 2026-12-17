import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { operatorSecrets } from "./config.js";

/**
 * A share link names one dossier, and nothing else.
 *
 * The link used to be a random token held in a map. Random is not the same as
 * unforgeable: the map answers whatever string it is handed, so the only thing
 * between a reader and a neighbouring dossier was that they could not guess a
 * UUID — an assumption about the identifier, not a property of the credential.
 * This module makes the credential carry its own proof: which audit it opens,
 * the day it stops, and an HMAC over both. Change one character — the "add one
 * to the number in the address" case — and the proof fails before any lookup
 * happens.
 *
 * The key is deliberately not derived from the audit id, a counter or the
 * creation order: two links minted a millisecond apart share no prefix a
 * reader could walk.
 *
 * Legacy `share_<uuid>` tokens already in customers' inboxes stay readable.
 * They are random too, and they are still checked against the map, but nothing
 * mints them any more.
 */
const PREFIX = "share_v1_";
const MAX_TOKEN_LENGTH = 512;
const AUDIT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const LEGACY =
  /^share_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The signing key.
 *
 * Derived from a secret the deployment already holds, with a per-boot fallback
 * for the local single-user case. Two consequences, both stated rather than
 * discovered later: rotating `OPERATOR_HMAC_KEY` or `SA_API_TOKEN` retires
 * every share link minted under the old value, and an instance with none of
 * them set drops its links when it restarts. The operator token comes from
 * `operatorSecrets()`, so a deployment that configures only `SA_API_TOKENS` is
 * covered as well. Both are safer outcomes than
 * a signing key that outlives the secret it was derived from.
 */
const bootSecret = randomBytes(32);

function signingKey(): Buffer {
  const material =
    process.env.OPERATOR_HMAC_KEY?.trim() || operatorSecrets()[0] || "";
  if (material) {
    return createHash("sha256")
      .update(`report-key|${material}`, "utf8")
      .digest();
  }
  return bootSecret;
}

function sign(payload: string): Buffer {
  return createHmac("sha256", signingKey())
    .update(`codeforwhat/share/v1|${payload}`, "utf8")
    .digest();
}

export interface ReportKey {
  auditId: string;
  expiresAt: string;
}

/** Mint the capability for one audit, valid until `expiresAt`. */
export function mintReportKey(auditId: string, expiresAt: string): string {
  if (!AUDIT_ID.test(auditId)) {
    throw new Error("A report key needs a valid audit id.");
  }
  if (!Number.isFinite(Date.parse(expiresAt))) {
    throw new Error("A report key needs a parseable expiry.");
  }
  const payload = Buffer.from(
    JSON.stringify({
      a: auditId,
      e: expiresAt,
      // A nonce is not needed for unforgeability under HMAC, and it is what
      // keeps two links for the same audit from being the same string: revoking
      // one must not revoke the other.
      n: randomBytes(12).toString("hex"),
    }),
    "utf8",
  ).toString("base64url");
  return `${PREFIX}${payload}.${sign(payload).toString("base64url")}`;
}

/**
 * The audit a token opens, or null for anything this host did not mint.
 *
 * Order matters: the signature is checked before the payload is parsed and
 * before the route consults its map, so a tampered or invented token costs one
 * HMAC and reveals nothing — not even whether its audit exists.
 */
export function readReportKey(raw: unknown): ReportKey | null {
  if (
    typeof raw !== "string" ||
    raw.length > MAX_TOKEN_LENGTH ||
    !raw.startsWith(PREFIX)
  ) {
    return null;
  }
  const rest = raw.slice(PREFIX.length);
  const dot = rest.lastIndexOf(".");
  if (dot <= 0 || dot === rest.length - 1) return null;
  const payload = rest.slice(0, dot);
  const signature = rest.slice(dot + 1);
  const presented = Buffer.from(signature, "base64url");
  /* Base64 has unused pad bits in its last character, so two spellings can
     decode to the same bytes. Accept only the canonical spelling, or a token
     with an edited character would pass as if it had not been edited. */
  if (presented.toString("base64url") !== signature) return null;
  const expected = sign(payload);
  if (
    presented.length !== expected.length ||
    !timingSafeEqual(presented, expected)
  ) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const body = parsed as { a?: unknown; e?: unknown } | null;
  if (!body || typeof body.a !== "string" || typeof body.e !== "string") {
    return null;
  }
  if (!AUDIT_ID.test(body.a) || !Number.isFinite(Date.parse(body.e))) {
    return null;
  }
  return { auditId: body.a, expiresAt: body.e };
}

/** True for the random-uuid tokens minted before signing existed. */
export function isLegacyShareToken(raw: unknown): boolean {
  return typeof raw === "string" && LEGACY.test(raw);
}
