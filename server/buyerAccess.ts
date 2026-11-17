import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { Resend } from "resend";
import { operatorSecrets } from "./config.js";

/**
 * A returning buyer, proving the mailbox the credits belong to.
 *
 * A pack is paid once and spent over months, so the address on the Stripe
 * session is the only identity this shop has. It cannot be asked for and
 * trusted: anybody who types somebody else's address would see their balance
 * and spend their audits. It cannot be given a password either — there is no
 * account to create, and a password store is a new thing to keep safe for a
 * shop that sells one product.
 *
 * So the proof is a code mailed to that address. Six digits, ten minutes, one
 * use, five attempts. The code is kept as a digest rather than as itself, so a
 * process that is read — a crash dump, a heap snapshot, somebody's `console.log`
 * — cannot sign in as the buyer it was sent for.
 *
 * What comes back afterwards is a signed token, not a session table: the email
 * and an expiry, with an HMAC over both. There is no state to lose on a
 * restart, and a token cannot be edited into another address without the key
 * that signed it. A restart does invalidate everything, which is the failure
 * direction that costs a buyer one more code rather than one more audit.
 */
const CODE_TTL_MS = 10 * 60_000;
/** A second send inside a minute is refused: the first mail is still arriving,
 *  and an endpoint that mails on every keystroke is a way to fill an inbox. */
const RESEND_AFTER_MS = 60_000;
const MAX_ATTEMPTS = 5;
/** Long enough to enter an address, read two mails and order an audit; short
 *  enough that a token left in a browser stops being a way in the same day. */
const SESSION_TTL_MS = 60 * 60_000;

interface PendingCode {
  /** SHA-256 of the address and the code: the code itself is never stored. */
  digest: Buffer;
  expiresAt: number;
  sentAt: number;
  attempts: number;
}

const pending = new Map<string, PendingCode>();

export interface BuyerSession {
  email: string;
  expiresAt: number;
}

function normalize(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function digestOf(email: string, code: string): Buffer {
  // The address is part of the digest: the same six digits sent to two buyers
  // are two different codes, and one cannot be replayed against the other.
  return createHash("sha256").update(`${email}\u0000${code}`, "utf8").digest();
}

/**
 * The key sessions are signed with.
 *
 * `SA_BUYER_SECRET` when the operator set one, otherwise a digest of the
 * operator token — `SA_API_TOKEN`, or the first entry of `SA_API_TOKENS` on a
 * deployment that keeps its tokens only there. A deployment that already has a
 * secret should not need a
 * second one to turn this on. With neither, the key is generated per boot: the
 * feature still works, and every token dies with the process, which is safer
 * than a constant compiled into the image.
 */
const bootSecret = randomBytes(32);

function signingKey(): Buffer {
  const configured = process.env.SA_BUYER_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return Buffer.from(configured, "utf8");
  }
  const operator = operatorSecrets()[0];
  if (operator) {
    return createHash("sha256").update(`buyer-access|${operator}`).digest();
  }
  return bootSecret;
}

function sign(payload: string): Buffer {
  return createHmac("sha256", signingKey()).update(payload, "utf8").digest();
}

/**
 * Mint a code for an address. Returns null for an address that is not one, and
 * for a second request inside the cooldown — the caller answers both the same
 * way, so neither becomes a way to ask whether an address has credits.
 */
export function issueCode(
  rawEmail: unknown,
  ttlMs = CODE_TTL_MS,
): { code: string; expiresAt: number } | null {
  const email = normalize(rawEmail);
  if (!email || !email.includes("@")) return null;

  const now = Date.now();
  const current = pending.get(email);
  if (current && now - current.sentAt < RESEND_AFTER_MS) return null;

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiresAt = now + Math.max(0, Math.trunc(ttlMs));
  pending.set(email, {
    digest: digestOf(email, code),
    expiresAt,
    sentAt: now,
    attempts: 0,
  });
  return { code, expiresAt };
}

/**
 * Check a code and consume it. Returns the address it proved, or null.
 *
 * A code is spent by the first successful use, so a mail that is read twice or
 * forwarded does not become a second way in. Five wrong guesses delete it:
 * six digits are a million possibilities, and a form that allows a million
 * guesses is a form with no lock on it at all.
 */
export function verifyCode(rawEmail: unknown, rawCode: unknown): string | null {
  const email = normalize(rawEmail);
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) return null;

  const entry = pending.get(email);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pending.delete(email);
    return null;
  }

  const presented = digestOf(email, code);
  const matches =
    presented.length === entry.digest.length &&
    timingSafeEqual(presented, entry.digest);

  entry.attempts += 1;
  if (!matches) {
    if (entry.attempts >= MAX_ATTEMPTS) pending.delete(email);
    return null;
  }

  pending.delete(email);
  return email;
}

/** Sign a session for an address, or null when there is no address to sign. */
export function issueSession(
  rawEmail: unknown,
  ttlMs = SESSION_TTL_MS,
): { token: string; email: string; expiresAt: number } | null {
  const email = normalize(rawEmail);
  if (!email || !email.includes("@")) return null;

  const expiresAt = Date.now() + Math.max(0, Math.trunc(ttlMs));
  const payload = Buffer.from(
    JSON.stringify({ email, expiresAt }),
    "utf8",
  ).toString("base64url");
  return {
    token: `${payload}.${sign(payload).toString("base64url")}`,
    email,
    expiresAt,
  };
}

/**
 * The address a token names, or null for anything that is not one of ours.
 *
 * The signature is checked before the payload is parsed: a body is data until
 * something has vouched for it, and JSON.parse on a stranger's string is how a
 * type assertion becomes a crash in an unrelated request.
 */
export function readSession(token: unknown): BuyerSession | null {
  if (typeof token !== "string") return null;
  const trimmed = token.trim();
  const dot = trimmed.lastIndexOf(".");
  if (dot <= 0) return null;

  const payload = trimmed.slice(0, dot);
  const presented = Buffer.from(trimmed.slice(dot + 1), "base64url");
  const expected = sign(payload);
  if (
    presented.length !== expected.length ||
    !timingSafeEqual(presented, expected)
  ) {
    return null;
  }

  let parsed: { email?: unknown; expiresAt?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: unknown;
      expiresAt?: unknown;
    };
  } catch {
    return null;
  }
  if (typeof parsed.email !== "string") return null;
  if (typeof parsed.expiresAt !== "number") return null;
  if (parsed.expiresAt <= Date.now()) return null;

  const email = normalize(parsed.email);
  if (!email) return null;
  return { email, expiresAt: parsed.expiresAt };
}

/**
 * Mail a sign-in code, or say that it was not mailed.
 *
 * Without `RESEND_API_KEY` the code is written to the log instead of the
 * buyer's inbox: the operator can still read it back to a customer who calls,
 * and the alternative — refusing the feature on a host that has no mail key —
 * would be a shop that cannot hand over what it has already sold. The failure
 * is reported rather than swallowed so the caller can say what happened.
 */
export async function sendSignInCode(
  email: string,
  code: string,
): Promise<{ sent: boolean }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.warn(
      `[credits] no RESEND_API_KEY, so the sign-in code for ${email} was not mailed. It is ${code} and expires in ten minutes.`,
    );
    return { sent: false };
  }

  try {
    const outcome = await new Resend(apiKey).emails.send({
      /* Same fallback as the order mail: reaches the account's own address
         before a domain is verified, which is where a first send goes. */
      from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
      to: email,
      subject: `Your audit credits — sign-in code ${code}`,
      text: [
        "A sign-in code was requested for the audit credits bought with this address.",
        "",
        `Code: ${code}`,
        "",
        "It expires in ten minutes and works once. If this was not you, ignore the message: nothing has changed, and nobody can sign in without this code.",
      ].join("\n"),
    });
    // Resend answers with `{ error }` rather than throwing, and a rejected
    // message and a delivered one are the same code path here otherwise.
    if (outcome.error) {
      console.error("[credits] sign-in mail rejected", outcome.error);
      return { sent: false };
    }
    return { sent: true };
  } catch (error) {
    console.error("[credits] sign-in mail failed", error);
    return { sent: false };
  }
}

/** Test-only: forget every code between cases in one process. */
export function forgetBuyerAccessForTests(): void {
  pending.clear();
}
