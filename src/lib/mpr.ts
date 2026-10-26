/**
 * The door in front of `/MPR/`.
 *
 * GitHub Pages is a static host: every file it serves is a file anyone can
 * download. So this is a lock on a door in a glass wall, and it is worth being
 * precise about what it buys and what it does not.
 *
 * What it buys: the console is not reachable by opening the site and looking
 * for a link, the passphrase appears nowhere in the bundle, a wrong guess costs
 * 600,000 SHA-256 rounds, and someone who finds the path is asked a question
 * instead of being handed the operator surface.
 *
 * What it cannot buy: the check runs in the visitor's own browser, so a person
 * who reads the JavaScript can skip it, and there is no server here to rate
 * limit a guess. The engine that does the analysis is not published on this
 * host at all — the crawl, the rule tables and the ledger live on a server this
 * repository does not name — and that separation, not this file, is what keeps
 * the work private. Anything that needs real access control has to be refused
 * by a server; `docs/DEPLOYMENT.md` says where that belongs.
 *
 * The passphrase is not stored, here or anywhere else. What is stored is a
 * PBKDF2 verifier — the derived key for a random salt and a high iteration
 * count — which cannot be turned back into the passphrase and makes each guess
 * expensive. Rotating the passphrase means replacing the two constants below
 * with fresh ones; the recipe is in `docs/DEPLOYMENT.md`.
 */

/** 16 random bytes, base64. Not secret: a salt only has to be unique. */
const SALT_B64 = "+Ws2kJJlxziS3qMnu9A83Q==";

/** The PBKDF2-SHA-256 key for the passphrase, 32 bytes, base64. */
const VERIFIER_B64 = "OpHt4MrwZZGWTBzwHxTwaZEkI/mUpzM7ChaTcRdrXkE=";

/** OWASP's current floor for PBKDF2-HMAC-SHA-256. Costs the operator ~80 ms. */
const ITERATIONS = 600_000;

/**
 * A second, separate salt for the engine credential.
 *
 * The console asks for one secret, not two. The operator token is *derived*
 * from the passphrase that opens the console, so unlocking the console is also
 * authenticating to the engine — no second prompt, nothing to paste, and
 * nothing extra to lose. The engine is configured with the same derivation
 * (`npm run token:derive`), so the two agree without either side storing the
 * passphrase.
 *
 * This does not weaken the engine: the token's whole job is to separate the
 * operator from everyone else, and everyone else does not know the passphrase.
 * Someone who has it was already inside the console.
 */
const OPERATOR_SALT_B64 = "0YF0S3Y5xwGkUq1BOdKX7g==";

/** Cheaper than the gate's verifier: this runs once per unlock, not per guess. */
const OPERATOR_ITERATIONS = 210_000;

/** Per tab, not per browser: closing it locks the console again. */
const STORAGE_KEY = "mpr.unlocked";

/* `Uint8Array<ArrayBuffer>` rather than a bare `Uint8Array`: Web Crypto's
   `BufferSource` refuses a view over `ArrayBufferLike`, which is what a
   `SharedArrayBuffer` would be, and the bare type widens to exactly that. */
function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a[index]! ^ b[index]!;
  }
  return diff === 0;
}

/**
 * PBKDF2-HMAC-SHA-256, 32 bytes out.
 *
 * Exported so a test can pin it against node's own `pbkdf2Sync`: the two
 * constants above are only meaningful if this derivation is the one that
 * produced them, and a silently different byte order, hash or key length would
 * lock the operator out of their own console with no error to explain it.
 */
export async function deriveKey(
  passphrase: string,
  saltBase64: string,
  iterations: number,
): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto is not available");

  const key = await subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: fromBase64(saltBase64),
      iterations,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return new Uint8Array(bits);
}

/**
 * True only for the configured passphrase.
 *
 * An empty string, a missing Web Crypto (an insecure origin) and a derivation
 * that throws all answer the same way: no. A gate that fails open is not a
 * gate, and the caller has no branch for "maybe".
 */
export async function verifyPassphrase(passphrase: string): Promise<boolean> {
  if (!passphrase) return false;
  try {
    const derived = await deriveKey(passphrase, SALT_B64, ITERATIONS);
    return same(derived, fromBase64(VERIFIER_B64));
  } catch {
    return false;
  }
}

/**
 * The operator token the engine expects, as hex.
 *
 * Deterministic: the same passphrase always produces the same token, which is
 * what lets a server be configured with it once and keep working across
 * restarts, rebuilds and tunnel hostnames.
 */
export async function deriveOperatorToken(passphrase: string): Promise<string> {
  const derived = await deriveKey(
    passphrase,
    OPERATOR_SALT_B64,
    OPERATOR_ITERATIONS,
  );
  return Array.from(derived, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/**
 * Is this page the operator console?
 *
 * One definition, used by the entry to choose a shell and by the token prompt to
 * decide whether a rejected credential is something it can fix by itself.
 */
export function isConsolePath(): boolean {
  return /\/MPR\/?$/i.test(window.location.pathname);
}

/** Whether this tab was unlocked already. A reload keeps it; a new tab does not. */
export function isUnlocked(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === VERIFIER_B64;
  } catch {
    return false;
  }
}

export function rememberUnlock(): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, VERIFIER_B64);
  } catch {
    // Storage can be denied outright (private modes, embedded frames). The
    // console still opens; it just asks again on the next reload.
  }
}

export function forgetUnlock(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear if storage was never available.
  }
}
