/**
 * Where the engine answers right now.
 *
 * The console is a static page on GitHub Pages and the engine is a process on
 * another host. `VITE_API_BASE` records the address that was true at build
 * time — which is exactly the problem this module exists for: behind a quick
 * tunnel the engine gets a new hostname on every start, so the baked address is
 * wrong after every restart, and the only cure was to republish the site at the
 * new one. A console that has to be rebuilt to talk to a process on the same
 * desk is not a deployment, it is a re-enactment.
 *
 * So the address is resolved when the page loads, from a small document the
 * operator's own `engine:live` script rewrites after it opens the tunnel. The
 * bundle keeps the baked origin as the fallback, which means:
 *
 *   - a pointer that answers wins, and a restart costs one file update;
 *   - a pointer that is absent, unreachable or malformed changes nothing, so a
 *     stale pointer degrades to exactly the behaviour of not having one;
 *   - the pointer is read over HTTPS only, from a bare origin, so a compromised
 *     document cannot aim the console at `http:` or at a path that would later
 *     be joined onto a different host.
 *
 * Nothing here is a secret, and it is worth being clear about that: the origin
 * is already baked into this bundle and printed on every error the console
 * raises, so publishing it changes nothing an attacker did not already have.
 * What the pointer must not be able to do is redirect credentials elsewhere
 * quietly — which is why it is a public read and a write only the operator's
 * own GitHub credentials can perform, and why a failed read is never fatal.
 */
export interface EngineAddress {
  /** The origin to call, or `""` when the engine is this page's own host. */
  origin: string;
  source: "pointer" | "baked" | "same-origin";
  /** The pointer's own timestamp, when it carried one. Diagnostic only. */
  updatedAt: string | null;
}

/** Long enough for a cold GitHub CDN edge, short enough not to stall a load. */
const DEFAULT_TIMEOUT_MS = 4000;

/**
 * A bare HTTPS origin, or null.
 *
 * `new URL` is lenient in ways that matter here: it accepts `https://host/path`,
 * `https://host?x=1`, `https://user:pass@host` and `http://host`, and the
 * console would then build every call by appending `/api/...` to something that
 * is not an origin. Each of those is refused rather than trimmed — a pointer
 * that says `https://host/engine` is a pointer written by something that does
 * not understand this contract, and guessing at its intent is how a console
 * ends up calling a 404 for an hour.
 */
export function normaliseOrigin(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.pathname !== "/" && parsed.pathname !== "") return null;
  if (parsed.search || parsed.hash) return null;
  if (parsed.username || parsed.password) return null;
  return parsed.origin;
}

/**
 * The pointer URL for one read.
 *
 * `gist.githubusercontent.com` — and every other raw host on GitHub — caches
 * for five minutes at the edge, keyed on the whole URL. Reading the same
 * address every time would therefore show a console the hostname from before
 * the last restart, which is the failure this module was written to remove.
 * The query string is the cache key, so a fresh one per load asks the origin.
 * `no-store` on the request alone does not help: that is the browser's cache,
 * not the CDN's.
 */
export function pointerRequestUrl(pointer: string, now: number): string {
  const base = pointer.trim();
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}v=${now}`;
}

/**
 * The origin inside a pointer document, or null.
 *
 * Two shapes are accepted because two are easy to produce by hand: the object
 * `engine:live` writes, and a bare URL, which is what someone types if they
 * ever fix one of these themselves. Everything else is a document this console
 * does not understand, and it says so by returning null rather than by
 * guessing.
 */
export function parsePointer(body: string): EngineAddress | null {
  const text = body.trim();
  if (!text) return null;

  if (!text.startsWith("{")) {
    const origin = normaliseOrigin(text);
    return origin ? { origin, source: "pointer", updatedAt: null } : null;
  }

  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    return null;
  }
  if (!document || typeof document !== "object") return null;

  const fields = document as { origin?: unknown; updatedAt?: unknown };
  const origin = normaliseOrigin(fields.origin);
  if (!origin) return null;
  return {
    origin,
    source: "pointer",
    updatedAt: typeof fields.updatedAt === "string" ? fields.updatedAt : null,
  };
}

/** Read and parse one pointer. Never throws: every failure is "no answer". */
export async function readPointer(
  pointer: string,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now(),
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<EngineAddress | null> {
  if (!pointer.trim()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(pointerRequestUrl(pointer, now), {
      cache: "no-store",
      signal: controller.signal,
      // A JSON document served as `text/plain` is what a gist raw URL returns,
      // and it parses all the same. Asking for the type keeps a plain-text
      // pointer working too.
      headers: { accept: "application/json, text/plain;q=0.9" },
    });
    if (!response.ok) return null;
    return parsePointer(await response.text());
  } catch {
    // Offline, blocked, timed out, CORS-refused: the fallback is the address
    // this build was made with, which is a working console and not a blank one.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The address to call: the pointer when it answers, the baked origin otherwise.
 *
 * `baked` is not validated the way the pointer is, on purpose. It is a build
 * constant, it is `""` for a same-origin deployment and it may be an `http:`
 * loopback in development; refusing it would break the one deployment that has
 * no tunnel at all.
 */
export async function resolveEngineAddress(options: {
  pointer: string;
  baked: string;
  fetchImpl?: typeof fetch;
  now?: number;
  timeoutMs?: number;
}): Promise<EngineAddress> {
  const baked = options.baked.replace(/\/+$/, "");

  const pointed = await readPointer(
    options.pointer,
    options.fetchImpl ?? fetch,
    options.now ?? Date.now(),
    options.timeoutMs,
  );
  if (pointed) return pointed;

  return baked
    ? { origin: baked, source: "baked", updatedAt: null }
    : { origin: "", source: "same-origin", updatedAt: null };
}
