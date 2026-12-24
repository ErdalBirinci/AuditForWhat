import dns from "node:dns/promises";
import net from "node:net";
import { Buffer } from "node:buffer";
import { config } from "../config.js";
import {
  browserEnabled,
  browserIsBeingRefused,
  renderPage,
} from "./browser.js";
import { inspectTarget } from "./target.js";
import { auditCredentials } from "./auditCredentials.js";

/** A single outbound HTTP observation, also used for the diagnostic timeline. */
export interface FetchObservation {
  url: string;
  method: string;
  status: number | null;
  ms: number;
  bytes: number;
  outcome: "ok" | "redirect" | "blocked" | "error" | "timeout";
  detail?: string;
  finalUrl?: string;
}

export type Observer = (o: FetchObservation) => void;

const CHALLENGE_MARKERS: { pattern: RegExp; name: string }[] = [
  { pattern: /cloudflare|cf-ray|cf-chl|__cf_chl/i, name: "Cloudflare" },
  { pattern: /akamai|akamaihd|akamaighost|\bak\b/i, name: "Akamai" },
  { pattern: /incapsula|_incap_ses|visid_incap/i, name: "Imperva Incapsula" },
  { pattern: /perimeterx|_px[a-z]?=|px-captcha/i, name: "PerimeterX" },
  { pattern: /sucuri|access denied - suct/i, name: "Sucuri" },
  { pattern: /awselb|elb\.amazonaws/i, name: "AWS ELB" },
  { pattern: /fastly|fastly-debug/i, name: "Fastly" },
  {
    pattern: /distil|datadome|shape-security|hcaptcha|recaptcha.*challenge/i,
    name: "Bot challenge",
  },
];

export function detectWaf(
  headers: Record<string, string>,
  body: string,
): string | null {
  const haystack = `${JSON.stringify(headers)}\n${body.slice(0, 20_000)}`;
  for (const marker of CHALLENGE_MARKERS) {
    if (marker.pattern.test(haystack)) return marker.name;
  }
  return null;
}

export interface ChallengeReport {
  vendor: string;
  /** Which defence it is, because the three are not interchangeable. */
  kind:
    | "managed-challenge"
    | "javascript-challenge"
    | "rate-limit"
    | "access-denied"
    | "captcha"
    | "unknown";
  status: number;
  /** Whether a browser can pass it without executing code. False for JS gates. */
  passableByHeaders: boolean;
  /** What the operator can actually do about it. */
  advice: string;
}

/**
 * Classify a blocked response.
 *
 * The distinction matters to the reader. A 429 is a throttling signal that a
 * slower crawl would clear; a 403 managed challenge is a JavaScript gate that
 * no header set clears; a rule-based denial is a policy decision by the site
 * operator. Reporting all three as "Cloudflare answered" tells the auditor
 * nothing they can act on.
 */
export function classifyChallenge(
  status: number,
  headers: Record<string, string>,
  body: string,
): ChallengeReport | null {
  const vendor = detectWaf(headers, body) ?? "an edge defense";
  const head = body.slice(0, 40_000);

  if (status === 429) {
    return {
      vendor,
      kind: "rate-limit",
      status,
      passableByHeaders: true,
      advice:
        "The target is rate limiting the audit, not refusing it. Reduce CRAWL_CONCURRENCY to 1 and raise CRAWL_TIMEOUT_MS, then re-run. The audit's own request budget is bounded, so this clears rather than recurs.",
    };
  }

  if (/just a moment|challenge-platform|cf-chl|_cf_chl|turnstile/i.test(head)) {
    return {
      vendor,
      kind: "managed-challenge",
      status,
      passableByHeaders: false,
      advice:
        "This is a Cloudflare Managed Challenge: a JavaScript gate whose cf_clearance cookie is minted by running the challenge script, so no header set clears it. The auditor retries a refused page through a real browser on this host, which is the standard way an audit tool passes such a gate. If this message reached you, that retry also failed. Remaining options: supply a cf_clearance cookie from your own browser session via CRAWL_EXTRA_COOKIES, allow-list the audit's IP range with the site operator, or re-run later - these gates are intermittent and a fresh attempt usually gets through.",
    };
  }

  if (
    /enable javascript and cookies|checking your browser|please wait while we verify|_incap_ses|px-captcha/i.test(
      head,
    )
  ) {
    return {
      vendor,
      kind: "javascript-challenge",
      status,
      passableByHeaders: false,
      advice:
        "This is a JavaScript challenge, which no header set clears. The auditor retries refused pages through a real browser; if you are reading this, that retry did not get through either. Re-run later, or supply session cookies via CRAWL_EXTRA_COOKIES.",
    };
  }

  if (/captcha|hcaptcha|recaptcha/i.test(head)) {
    return {
      vendor,
      kind: "captcha",
      status,
      passableByHeaders: false,
      advice:
        "A CAPTCHA is presented to the audit request. Supply an allow-listed cookie or an allow-listed source address.",
    };
  }

  if (
    /access denied|you have been blocked|sorry, you have been blocked|request blocked|forbidden by administrator/i.test(
      head,
    )
  ) {
    return {
      vendor,
      kind: "access-denied",
      status,
      passableByHeaders: false,
      advice:
        "The site operator has an explicit rule denying this request. That is a policy decision, not a technical failure - ask the controller to allow-list the auditor's user agent or source address for the duration of the audit.",
    };
  }

  return {
    vendor,
    kind: "unknown",
    status,
    passableByHeaders: status === 403 || status === 503,
    advice:
      "The edge returned a non-success status without a recognisable challenge signature. The response was recorded as evidence so the classifier can be extended.",
  };
}

export function headerMap(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  res.headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

export interface RequestOptions {
  timeoutMs?: number;
  userAgent?: string;
  maxBytes?: number;
  redirects?: number;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  observer?: Observer;
  signal?: AbortSignal;
  /**
   * Extra attempts after a transport failure — a timeout or a network error —
   * before the request is recorded as unreachable. HTTP answers are never
   * retried here: a refusal walks the challenge ladder instead.
   */
  retries?: number;
  /** Base delay between transport retries in ms; doubles after each attempt. */
  retryDelayMs?: number;
}

export interface HttpResult {
  ok: boolean;
  url: string;
  finalUrl: string;
  status: number | null;
  headers: Record<string, string>;
  body: string;
  bytes: number;
  ms: number;
  waf: string | null;
  /** Present only when the request was refused by an edge defense. */
  challenge: ChallengeReport | null;
  /** Cookies minted by this response, for the round-trip retry. */
  setCookies: string[];
  /** Cookies the caller asked to be sent, redacted to their names for logs. */
  cookiesSent: string[];
  error: string | null;
  redirected: boolean;
  /**
   * Set when rung 3 — the browser transport — was used for this URL, whether
   * or not it succeeded.
   *
   * The flag exists so a caller that has its own browser retry does not run a
   * second one. The crawler has that retry, and without this threaded through,
   * a refused page was rendered *twice*: once here, once again down the ladder.
   * Two launches per URL is what an edge scores as rate limiting rather than
   * gating, which trips the crawler's own refusal guard — and that guard then
   * refuses to use the browser at all for the rest of the crawl, so every
   * remaining page is left on the transport that was already refused. The pages
   * that got through did so before the guard tripped; the rest never had the
   * chance.
   *
   * Deliberately not a success marker: a flag that only cleared on success
   * would let the duplicate launch through on the exact page that failed, which
   * is where the guard was being tripped from.
   */
  clearedByBrowser: boolean;
  observation: FetchObservation;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sleep between retries, waking early when the run is cancelled. */
function waitBeforeRetry(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/**
 * The default fetch identity: a browser-shaped agent whose client hints
 * agree with it.
 *
 * Kept as one constant because attempt() must recognise this exact value to
 * know a request still carries the default identity and may be upgraded to
 * the one the origin's session was minted under.
 */
const BROWSERISH_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * A deliberately conservative HTTP client.
 *
 * Design constraints that matter for an auditor:
 *  - it never throws: a network failure is an observation, not an exception;
 *  - it is bounded in time, redirects and bytes so a hostile target cannot
 *    pin a worker;
 *  - it escalates a refusal through a ladder a real browser would walk — the
 *    session's cookies round-tripped, the declared identity, and finally the
 *    browser itself — because the difference between what a site refuses and
 *    what it permits is itself audit evidence;
 *  - it remembers which rung opened an origin, so a gate discovered once on
 *    one URL is not re-derived — at the cost of blocked rows and settle
 *    sleeps — on every later request to that origin.
 */

/**
 * The session every request to an origin may draw on, for the whole audit.
 *
 * An edge that gates one URL gates the origin: the clearance the landing page
 * earns is the clearance `/.well-known/security.txt`, the legal pages and the
 * service-surface probes need too. Before this existed each of those went out
 * cold, ran the full refusal ladder against a gate the crawl had already paid
 * to open, and — when the ladder ran out — was recorded as a 403 section in a
 * report about a site the audit had, one phase earlier, read perfectly well.
 * The jar makes the session a property of the origin rather than of whichever
 * request happened to be running when the edge minted it.
 *
 * Keyed by exact origin (scheme + host + port): a cross-origin redirect never
 * carries a cookie it was not minted for.
 */
const originSessions = new Map<string, Map<string, string>>();

/**
 * The identity each origin's session was minted under, by exact origin.
 *
 * An edge binds its clearance cookie to the user agent that earned it, so a
 * clearance minted through the installed browser (say, Chrome 155) means
 * nothing to a fetch still claiming Chrome 131 — the session is held and
 * refused at the same time, and every later request pays the whole challenge
 * ladder for a cookie it is already carrying. The browser render records its
 * agent here; the fetch path presents it with matching hints.
 */
const originIdentities = new Map<string, string>();

/**
 * Which rung last opened an origin, by exact origin.
 *
 * The ladder walks rungs in order because on an unknown origin order is all
 * you know. On an origin that has already refused, the order is a lie: an
 * edge that fingerprints the TLS stack refuses the browserish fetch on every
 * URL regardless of the cookies and headers it carries, so "attempt, settle,
 * round-trip, settle, attempt again" is two blocked rows and ~1.4 seconds of
 * sleeps per page — paid on every page of the crawl, forever, to re-derive a
 * refusal the origin handed out once. The winning rung is remembered here and
 * the next request starts at it; the ladder still exists, it just stops being
 * walked by default on a gate it has already met.
 *
 * Only the two identity-dependent rungs are worth recording. A cookie
 * round-trip win needs no entry: the jar that win filled is already offered
 * on every later first attempt.
 */
const originEscalation = new Map<string, "honest-ua" | "browser">();

/**
 * After the browser transport fails on an origin, further requests to that
 * origin skip the browser rung for a while. Otherwise every refused URL on a
 * site behind a managed challenge queues its own full navigation timeout in
 * turn, and a handful of 404 probes can add minutes to one audit.
 */
const originBrowserBlockedUntil = new Map<string, number>();
const BROWSER_RETRY_COOLDOWN_MS = 5 * 60_000;

function originKey(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

export function isOriginBrowserBlocked(url: string): boolean {
  const key = originKey(url);
  const until = originBrowserBlockedUntil.get(key) ?? 0;
  if (until > Date.now()) return true;
  if (until) originBrowserBlockedUntil.delete(key);
  return false;
}

/**
 * Record cookies for the origin of `url`, so every later request to that
 * origin offers them on its first attempt.
 *
 * Accepts both formats the engine passes around: clean `name=value` pairs and
 * raw `Set-Cookie` strings. Attributes are truncated at the first `;` — a raw
 * set-cookie otherwise arrives on the wire as a cookie literally named
 * `path`, and a clearance value padded with `=` keeps its padding because the
 * cut is at the semicolon, never at an equals sign.
 */
export function seedOriginSession(
  url: string,
  pairs: string[],
  identity?: string,
): void {
  const key = originKey(url);
  if (!key) return;
  if (identity) originIdentities.set(key, identity);
  if (pairs.length === 0) return;
  const jar = originSessions.get(key) ?? new Map<string, string>();
  for (const pair of pairs) {
    const bare = pair.split(";")[0] ?? "";
    const eq = bare.indexOf("=");
    if (eq > 0) jar.set(bare.slice(0, eq).trim(), bare.slice(eq + 1).trim());
  }
  originSessions.set(key, jar);
}

/** The origin's session as one `Cookie` header value, or null when it holds nothing. */
export function originSessionCookie(url: string): string | null {
  const jar = originSessions.get(originKey(url));
  if (!jar || jar.size === 0) return null;
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

function originSessionPairs(url: string): string[] {
  const jar = originSessions.get(originKey(url));
  if (!jar) return [];
  return [...jar].map(([name, value]) => `${name}=${value}`);
}

/** The origin's session as `name=value` pairs — exported for the callers that
 *  seed a fresh browser context (the consent probe's isolated context) with
 *  the whole session rather than one response's share of it. */
export { originSessionPairs };

/** The identity the origin's session was minted under, when one is known. */
export function originSessionIdentity(url: string): string | null {
  return originIdentities.get(originKey(url)) ?? null;
}

/**
 * One `Cookie` header from several sources, resolved name by name.
 *
 * Earlier sources win on a duplicate name, so the freshest pair — one the
 * edge just set on THIS request — goes out ahead of an accumulated session
 * value, ahead of an explicit call-site cookie, ahead of the operator's
 * standing credentials. What this replaces concatenated one list on top of
 * another, which *replaced* the caller's cookie header entirely: the crawl
 * sent its clearance in `headers.cookie`, the round-trip rung overwrote it
 * with only the challenge response's own set-cookies, and the retry went out
 * without exactly the cookie it existed to carry.
 *
 * Exported because the precedence order is the whole point, and an order that
 * silently regresses deserves a test that fails when it does.
 */
export function combineCookieHeader(
  ...sources: (string[] | string | null | undefined)[]
): string | null {
  const merged = new Map<string, string>();
  for (const source of sources) {
    if (!source) continue;
    const parts = typeof source === "string" ? source.split(";") : source;
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      const name = part.slice(0, eq).trim();
      if (!name || merged.has(name)) continue;
      merged.set(name, part.slice(eq + 1).trim());
    }
  }
  return merged.size > 0
    ? [...merged].map(([name, value]) => `${name}=${value}`).join("; ")
    : null;
}

/**
 * The Client-Hint headers that agree with `userAgent`, for the fetch path.
 *
 * The fetch transport presents the identity its session was minted under —
 * the installed browser's de-headed agent — because an edge binds its
 * clearance cookie to that agent and refuses it under any other. Presenting
 * the new user agent while the sec-ch-ua headers still claimed the old
 * version would rebuild, on the fetch path, exactly the inconsistency that
 * made the managed challenge refuse the browser in the first place. These
 * headers change with the agent or not at all.
 */
export function clientHintHeaders(userAgent: string): Record<string, string> {
  const major = /(?:Chrome|Chromium)\/(\d+)/.exec(userAgent)?.[1] ?? "131";
  const brand = /Edg\//.test(userAgent) ? "Microsoft Edge" : "Google Chrome";
  const platform = /Windows/.test(userAgent)
    ? "Windows"
    : /Macintosh|Mac OS X/.test(userAgent)
      ? "macOS"
      : /Android/.test(userAgent)
        ? "Android"
        : "Linux";
  return {
    "user-agent": userAgent,
    "sec-ch-ua": `"Chromium";v="${major}", "${brand}";v="${major}"`,
    "sec-ch-ua-mobile": /Mobile|Android|iPhone|iPad/.test(userAgent)
      ? "?1"
      : "?0",
    "sec-ch-ua-platform": `"${platform}"`,
  };
}

export async function request(
  url: string,
  opts: RequestOptions = {},
): Promise<HttpResult> {
  const timeoutMs = opts.timeoutMs ?? 12_000;
  const maxBytes = opts.maxBytes ?? 1_500_000;
  const redirectsLeft = opts.redirects ?? 6;
  const started = performance.now();

  /**
   * The last point at which every outbound request passes one gate.
   *
   * The route refuses a private target and the orchestrator refuses it too,
   * but neither of them sees a redirect issued by a public page, or a link on
   * page two that points at the router's admin interface. This does, because
   * every fetch in this file — crawl pages, robots.txt, security.txt, the
   * well-known probe, the redirect follow — goes through here.
   *
   * It is returned as a failed result rather than thrown so that a single
   * poisoned link records itself as unreachable and the rest of the audit
   * still runs.
   */
  const verdict = await inspectTarget(url);
  if (!verdict.allowed) {
    const reason = verdict.reason ?? "the target is not a public address";
    const observation: FetchObservation = {
      url,
      method: opts.method ?? "GET",
      status: null,
      ms: 0,
      bytes: 0,
      outcome: "blocked",
      detail: `refused before the request left this host: ${reason}`,
      finalUrl: url,
    };
    opts.observer?.(observation);
    return {
      ok: false,
      clearedByBrowser: false,
      url,
      finalUrl: url,
      status: null,
      headers: {},
      body: "",
      bytes: 0,
      ms: 0,
      waf: null,
      challenge: null,
      setCookies: [],
      cookiesSent: [],
      error: `blocked: ${reason}`,
      redirected: false,
      observation,
    };
  }

  // A full navigation header set. Cloudflare and its peers score a request on
  // the presence of the Sec-Fetch and Client Hints headers as much as on the
  // user agent, so a partial set reads as a script rather than a browser.
  const browserish: Record<string, string> = {
    // Never `opts.userAgent` on the opening request — see the note above.
    "user-agent": BROWSERISH_UA,
    accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
    "cache-control": "no-cache",
    pragma: "no-cache",
    ...config.crawl.extraHeaders,
    ...(auditCredentials()?.headers ?? {}),
    ...(opts.headers ?? {}),
  };

  // The stated identity — what a declared auditor actually sends. Some
  // configurations refuse everything that imitates a browser toolkit and
  // permit the one that says what it is, so this is the ladder's second rung;
  // on an origin whose memory says the browserish fingerprint is refused, it
  // is the only fetch worth making. It carries the operator's standing
  // headers either way, so an authenticated target is not dropped at the same
  // moment the identity changes.
  const honest: Record<string, string> = {
    ...config.crawl.extraHeaders,
    ...(auditCredentials()?.headers ?? {}),
    ...(opts.headers ?? {}),
    "user-agent": opts.userAgent ?? "AuditForWhat/1.0 (compliance-audit)",
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  };
  const operatorCookies = [
    ...config.crawl.extraCookies,
    ...(auditCredentials()?.cookies ?? []),
  ];

  /** Parse `Set-Cookie` into name=value pairs a subsequent request can send. */
  const collectCookies = (headerValue: string | undefined): string[] => {
    if (!headerValue) return [];
    return headerValue
      .split(/,(?=\s*[a-zA-Z0-9_-]+=)/)
      .map((raw) => raw.split(";")[0]?.trim() ?? "")
      .filter(Boolean);
  };

  /** Marks a result that came back through a redirect hop and was already observed. */
  const REDIRECTED = Symbol("redirected");

  const attemptOnce = async (
    headers: Record<string, string>,
    cookies: string[] = [],
    attemptNumber = 1,
    recordFailure = true,
  ): Promise<HttpResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const externalAbort = () => controller.abort();
    if (opts.signal?.aborted) controller.abort();
    else opts.signal?.addEventListener("abort", externalAbort, { once: true });
    /*
     * The socket and the body both race this rejection, so a request can
     * never outlive its timeout even when the runtime lets a body read hang on
     * a stalled connection. That unbounded wait was what turned one slow page
     * into a silence the proxy in front closed as a network error.
     */
    let rejectOnAbort: ((error: Error) => void) | null = null;
    const aborted = new Promise<never>((_, reject) => {
      rejectOnAbort = reject;
    });
    const onControllerAbort = () => {
      const error = new Error("request timed out");
      error.name = "AbortError";
      rejectOnAbort?.(error);
    };
    controller.signal.addEventListener("abort", onControllerAbort, {
      once: true,
    });
    if (controller.signal.aborted) onControllerAbort();

    // What this ladder just earned, what the origin has earned across the
    // audit, what the call site passed explicitly, and finally the operator's
    // standing credentials — one session, resolved name by name, freshest
    // first. See combineCookieHeader for the precedence and for what the
    // previous concatenation broke.
    const cookieHeader = combineCookieHeader(
      cookies,
      originSessionCookie(url),
      headers.cookie,
      operatorCookies,
    );
    const requestHeaders = {
      // When the origin's session was minted under a browser identity, every
      // browser-shaped request presents THAT agent and its matching hints, so
      // the clearance in the cookie jar is valid for the client offering it.
      // Only the default identity is ever upgraded: the honest-UA rung and an
      // operator's explicit headers keep the agent they chose.
      ...(originSessionIdentity(url) && headers["user-agent"] === BROWSERISH_UA
        ? clientHintHeaders(originSessionIdentity(url) as string)
        : {}),
      ...headers,
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    };
    const cookieNames = cookieHeader
      ? cookieHeader
          .split(";")
          .map((part) => part.split("=")[0]?.trim() ?? "")
          .filter(Boolean)
      : [];

    try {
      const res = await Promise.race([
        fetch(url, {
          method: opts.method ?? "GET",
          headers: requestHeaders,
          redirect: "manual",
          signal: controller.signal,
          ...(opts.body !== undefined ? { body: opts.body } : {}),
        }),
        aborted,
      ]);
      const ms = Math.round(performance.now() - started);
      const hdrs = headerMap(res);
      const setCookies = collectCookies(hdrs["set-cookie"]);
      // Whatever the edge just minted is the origin's session from now on,
      // for every request this audit makes — this one's retries included.
      seedOriginSession(url, setCookies);

      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = hdrs["location"];
        const observation: FetchObservation = {
          url,
          method: opts.method ?? "GET",
          status: res.status,
          ms,
          bytes: 0,
          outcome: "redirect",
          detail: location ? `-> ${location}` : "redirect without location",
          finalUrl: url,
        };
        opts.observer?.(observation);
        void res.body?.cancel().catch(() => undefined);
        if (!location || redirectsLeft <= 0) {
          return {
            ok: false,
            clearedByBrowser: false,
            url,
            finalUrl: url,
            status: res.status,
            headers: hdrs,
            body: "",
            bytes: 0,
            ms,
            waf: null,
            challenge: null,
            setCookies,
            cookiesSent: cookieNames,
            error:
              redirectsLeft <= 0
                ? "too many redirects"
                : "redirect without location",
            redirected: true,
            observation,
          };
        }
        const nested = await request(new URL(location, url).toString(), {
          ...opts,
          redirects: redirectsLeft - 1,
          observer: opts.observer,
        });
        (nested as HttpResult & { [REDIRECTED]?: boolean })[REDIRECTED] = true;
        return nested;
      }

      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await Promise.race([reader.read(), aborted]);
          if (done) break;
          if (value) {
            bytes += value.byteLength;
            chunks.push(value);
            if (bytes > maxBytes) {
              await reader.cancel().catch(() => undefined);
              break;
            }
          }
        }
      }
      const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      const contentType = hdrs["content-type"] ?? "";
      const textual =
        /text|json|xml|html|javascript|css/i.test(contentType) ||
        contentType === "";
      const body = textual ? buffer.toString("utf8") : "";

      const blocked =
        res.status === 403 ||
        res.status === 429 ||
        res.status === 503 ||
        res.status === 999;
      // An edge vendor's presence on a successful response is not evidence of
      // a challenge. Reporting Cloudflare because a `cf-ray` header exists
      // would make every Cloudflare-fronted site read as blocked, which is the
      // single most common false positive in this class of tool.
      const waf = blocked ? detectWaf(hdrs, body) : null;
      const challenge = blocked
        ? classifyChallenge(res.status, hdrs, body)
        : null;
      const observation: FetchObservation = {
        url,
        method: opts.method ?? "GET",
        status: res.status,
        ms,
        bytes,
        outcome: blocked ? "blocked" : "ok",
        detail: challenge
          ? `${challenge.vendor} ${challenge.kind.replace(/-/g, " ")}`
          : undefined,
        finalUrl: url,
      };
      if (attemptNumber > 1) {
        observation.detail = [
          observation.detail,
          `cleared-on-attempt-${attemptNumber}`,
        ]
          .filter(Boolean)
          .join(" ");
      }
      opts.observer?.(observation);

      return {
        ok: res.ok,
        clearedByBrowser: false,
        url,
        finalUrl: url,
        status: res.status,
        headers: hdrs,
        body,
        bytes,
        ms,
        waf,
        challenge,
        setCookies,
        cookiesSent: cookieNames,
        error: res.ok ? null : `HTTP ${res.status}`,
        redirected: false,
        observation,
      };
    } catch (err) {
      const ms = Math.round(performance.now() - started);
      const aborted = err instanceof Error && err.name === "AbortError";
      const message = aborted
        ? "request timed out"
        : err instanceof Error
          ? err.message
          : String(err);
      const observation: FetchObservation = {
        url,
        method: opts.method ?? "GET",
        status: null,
        ms,
        bytes: 0,
        outcome: aborted ? "timeout" : "error",
        detail: message,
        finalUrl: url,
      };
      if (recordFailure) opts.observer?.(observation);
      return {
        ok: false,
        clearedByBrowser: false,
        url,
        finalUrl: url,
        status: null,
        headers: {},
        body: "",
        bytes: 0,
        ms,
        waf: null,
        challenge: null,
        setCookies: [],
        cookiesSent: [],
        error: message,
        redirected: false,
        observation,
      };
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener("abort", onControllerAbort);
      opts.signal?.removeEventListener("abort", externalAbort);
    }
  };

  /**
   * One fetch attempt, retried for transient transport failures only.
   *
   * A timeout or a refused connection is often transient — an edge dropping a
   * reused keep-alive socket, a datacenter address being throttled for a
   * moment — and retrying it once or twice with a short backoff is what keeps
   * a page in the sample instead of turning it into a timeout row on the
   * timeline. The failed intermediate attempts are kept off the timeline: only
   * the answer that stands (success or the final failure) is recorded.
   */
  const attempt = async (
    headers: Record<string, string>,
    cookies: string[] = [],
  ): Promise<HttpResult> => {
    const retries = Math.max(0, Math.min(5, Math.floor(opts.retries ?? 0)));
    const baseDelay = Math.max(0, opts.retryDelayMs ?? 500);
    let last: HttpResult | null = null;
    let attempts = 0;
    for (let index = 0; index <= retries; index += 1) {
      if (index > 0) {
        if (opts.signal?.aborted) break;
        await waitBeforeRetry(
          Math.min(5_000, baseDelay * 2 ** (index - 1)),
          opts.signal,
        );
        if (opts.signal?.aborted) break;
      }
      attempts += 1;
      const finalAttempt = index === retries || Boolean(opts.signal?.aborted);
      // The failure observation is emitted here, not inside the attempt, so a
      // retried failure never reaches the timeline before its retry has run.
      const result = await attemptOnce(headers, cookies, attempts, false);
      if (result.status !== null) return result;
      if ((result as HttpResult & { [REDIRECTED]?: boolean })[REDIRECTED])
        return result;
      last = result;
      if (finalAttempt) break;
    }
    const final = last as HttpResult;
    if (attempts > 1) {
      final.observation.detail = `${final.observation.detail ?? "request failed"} (after ${attempts} attempts)`;
    }
    opts.observer?.(final.observation);
    return final;
  };

  // Which rung last opened this origin, when one has. A gate is a property of
  // the origin, not of the URL that happened to meet it first: an edge that
  // fingerprints the TLS stack refuses the browserish fetch on every single
  // URL regardless of what it carries, so after the first refusal the ladder's
  // opening rungs stop being a strategy and become a tax — two blocked rows
  // and ~1.4 seconds of settle sleeps per page, paid on every page of the
  // crawl, to re-derive a refusal the origin handed out once. The first
  // refused URL still pays for the discovery (that refusal is audit
  // evidence); every later request to the origin starts at the rung that won.
  const escalation = originEscalation.get(originKey(url));

  /**
   * Rung 3 — a real browser, used both by the ladder and by the known-gate
   * path below.
   *
   * This is the only rung that can clear a Cloudflare Managed Challenge —
   * `Cf-Mitigated: challenge`, where the body is the challenge script and the
   * clearance cookie is minted by *executing* it. No header set, no cookie
   * round-trip and no user agent can fake that: the gate is asking for a
   * JavaScript runtime with a plausible fingerprint, and the only honest
   * answer is a browser.
   *
   * Without it a site behind a managed challenge was unreachable by any path
   * in this file, and the audit reported the target as down or empty when the
   * truth was "we did not bring a browser". The gap was invisible because the
   * fetch rungs do clear the easier gates, so it only showed on targets that
   * turn on the strict one — which is why it looked for so long like a bug
   * specific to one domain.
   *
   * `prior` is the fetch result being escalated — null when the origin's
   * memory said no fetch was worth making. Its `clearedByBrowser` is set
   * before the render and whether or not the render succeeds: not a success
   * marker, but the record that a browser has already had this URL, so a
   * caller with its own browser retry stands down instead of firing a second
   * engine at the same page. That matters most when the render *fails*: the
   * extra attempt adds nothing but a second refusal, and two refusals in a
   * row is precisely the threshold at which that caller's rate-limit guard
   * turns the browser off for the whole crawl. One unlucky page used to end
   * every page after it.
   *
   * Returns null when the render got nothing — no browser installed, launch
   * failure, or an edge that refused the browser too — so the caller falls
   * back to whatever fetch is still worth trying.
   */
  const throughBrowser = async (
    prior: HttpResult | null,
  ): Promise<HttpResult | null> => {
    if (prior) prior.clearedByBrowser = true;
    // No user agent override: the browser's own pair of UA + client hints is
    // mutually consistent and consistent with its TLS stack, and that
    // consistency is what the gate scores — see the note in renderLocked.
    // The origin's whole session goes with it, so the one transport that can
    // clear a gate arrives with the cookies every rung above held — an
    // operator's CRAWL_EXTRA_COOKIES included, which previously reached only
    // the fetch path and left the browser starting cold on every render.
    const rendered = await renderPage(url, {
      observer: opts.observer,
      signal: opts.signal,
      cookies: originSessionPairs(url),
    });

    // Accepted when the browser reached a real document — `ok` means the
    // challenge markers are gone — or when the challenge demonstrably
    // cleared. The previous test, `status === 200 || challengeCleared`,
    // threw away the most common answer on a gated origin: a well-known path
    // that does not exist is a 404, the profile's clearance walks the browser
    // straight to that 404 without any challenge to clear, and the section
    // then recorded the stale 403 the fetch rungs had collected for a path
    // the audit had in fact reached.
    if (!rendered || !(rendered.ok || rendered.challengeCleared)) {
      originBrowserBlockedUntil.set(
        originKey(url),
        Date.now() + BROWSER_RETRY_COOLDOWN_MS,
      );
      return null;
    }
    originBrowserBlockedUntil.delete(originKey(url));

    const html = rendered.html;
    const browserFinal = rendered.finalUrl || url;
    const finalStatus = rendered.status ?? 200;
    const finalOk = finalStatus >= 200 && finalStatus < 300;
    const reached: HttpResult = {
      ok: finalOk,
      clearedByBrowser: true,
      url,
      finalUrl: browserFinal,
      status: finalStatus,
      headers: rendered.headers,
      body: html,
      bytes: Buffer.byteLength(html),
      ms: rendered.ms,
      waf:
        classifyChallenge(finalStatus, rendered.headers, html)?.vendor ?? null,
      // Not a challenge any more: the browser already executed it.
      challenge: null,
      setCookies: rendered.cookies.map((c) => `${c.name}=${c.value}`),
      cookiesSent: [],
      error: finalOk ? null : `HTTP ${finalStatus}`,
      redirected: browserFinal !== url,
      observation: prior?.observation ?? {
        // The render has already emitted its own observation — the browser
        // row the operator reads. With no fetch to inherit, the result
        // carries a matching record rather than one for a request that
        // never went out.
        url,
        method: opts.method ?? "GET",
        status: finalStatus,
        ms: rendered.ms,
        bytes: Buffer.byteLength(html),
        outcome: [403, 429, 503, 999].includes(finalStatus) ? "blocked" : "ok",
        detail: "browser transport, direct",
        finalUrl: browserFinal,
      },
    };
    // A browser session is a session: whatever it holds after the render —
    // the clearance the challenge script minted above all — goes back into
    // the origin jar for every fetch that follows, and the identity it was
    // minted under goes with it, so those fetches present an agent the
    // clearance is actually bound to.
    seedOriginSession(url, reached.setCookies, rendered.userAgent);
    // And the rung itself: a render that reached a document is how this
    // origin opens, so the next URL starts here instead of earning it again.
    originEscalation.set(originKey(url), "browser");
    return reached;
  };

  // Known gate, browser wins: go straight to the rung that opens it, and
  // only for a navigation the browser can actually perform — a POST the
  // ladder is escalating keeps its method on the fetch path. No settle sleep
  // either: unlike a ladder rung, no fetch in this request has just been
  // refused, and that burst is what the rung's sleep exists for.
  if (
    escalation === "browser" &&
    browserEnabled() &&
    !isOriginBrowserBlocked(url) &&
    !browserIsBeingRefused() &&
    (!opts.method || opts.method === "GET") &&
    !opts.signal?.aborted
  ) {
    const direct = await throughBrowser(null);
    if (direct) return direct;
    // The render got nothing. Fall through: the honest identity below is the
    // one fetch worth making on an origin whose browserish fingerprint is
    // refused by definition.
  }

  let result = await attempt(escalation ? honest : browserish);
  if (escalation && result.ok) {
    // The identity the memory pointed at reached a real document again — and
    // where a browser render had just failed, the honest fetch is now the
    // rung that wins, so the memory follows the evidence.
    originEscalation.set(originKey(url), "honest-ua");
  }

  // Escalation ladder for a refused request. Each rung is something a real
  // browser does, and the asymmetry between rungs is itself audit evidence.
  const retryable =
    result.status === 403 ||
    result.status === 429 ||
    result.status === 503 ||
    result.status === 999;
  if (retryable && !opts.signal?.aborted) {
    // Rung 1: cookie round-trip. The challenge response may have minted a
    // session cookie (__cf_bm and friends). A browser sends it back on the
    // next request, so we do too. This clears rate-limit and legacy JS
    // challenges.
    //
    // Two documented refusals: a classification that says no header or cookie
    // set passes (`passableByHeaders` false — the clearance for a JS gate is
    // minted by executing the challenge, not by echoing one back), and an
    // origin whose memory already knows the browserish identity is refused.
    // Neither case has a round-trip worth making.
    if (
      escalation === undefined &&
      (result.challenge?.passableByHeaders ?? true) &&
      result.setCookies.length > 0
    ) {
      await sleep(800);
      const withCookies = await attempt(browserish, result.setCookies);
      if (withCookies.ok) {
        withCookies.observation.detail =
          `${withCookies.observation.detail ?? ""} cleared-after-cookie-roundtrip`.trim();
        return withCookies;
      }
      result = withCookies;
    }

    // Rung 2: an honest user agent. Some configurations block requests that
    // look like a browser toolkit and permit the stated one, because the
    // stated one identifies itself as an auditor. Skipped when the opening
    // attempt already carried this identity — that is what an escalation to
    // `honest` IS.
    if (!opts.signal?.aborted && escalation === undefined) {
      await sleep(600);
      const plain = await attempt(honest);
      if (plain.ok) {
        plain.observation.detail =
          `${plain.observation.detail ?? ""} cleared-with-identifying-ua`.trim();
        // This rung opens this origin now: the next URL starts here instead
        // of paying for a browserish refusal it was always going to get.
        originEscalation.set(originKey(url), "honest-ua");
        return plain;
      }
      // Neither rung cleared it. Keep whichever response carried a
      // classification, because that is what the operator needs to read.
      if (!result.challenge && plain.challenge) result = plain;
    }

    // Rung 3: the browser — see throughBrowser above. The settle belongs here
    // and nowhere else: this rung runs after refusals, and the known-gate path
    // never reaches it — that path has already had this URL once in this very
    // request, and a second render would count twice against the browser's own
    // refusal guard for one unlucky page.
    if (
      browserEnabled() &&
      escalation !== "browser" &&
      !isOriginBrowserBlocked(url) &&
      !browserIsBeingRefused() &&
      !result.ok &&
      // Only an HTTP refusal is worth a browser. A timeout or a dead
      // connection is a network fact, and paying a 25-second render for it
      // only made the crawl slower and the worker heavier for nothing.
      result.status !== null &&
      !opts.signal?.aborted
    ) {
      await sleep(500);
      const reached = await throughBrowser(result);
      if (reached) return reached;
    }
  }

  return result;
}

/**
 * An IPv6 literal as eight zero-padded hextets, or null for anything else.
 *
 * Written out rather than pattern-matched because the same address has too many
 * spellings to enumerate: `::ffff:127.0.0.1`, `::ffff:7f00:1`, `::ffff:7f00:1`
 * with the zeros written out, and `::ffff:127.0.0.1` with them left off — all
 * one address, and only the last of those is what a human types.
 */
export function expandIpv6(lower: string): string[] | null {
  let text = lower;
  // A dotted quad in the tail is two hextets; fold it in before splitting.
  if (text.includes(".")) {
    const colon = text.lastIndexOf(":");
    if (colon < 0) return null;
    const quad = text
      .slice(colon + 1)
      .split(".")
      .map(Number);
    if (
      quad.length !== 4 ||
      quad.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
    )
      return null;
    const [a = 0, b = 0, c = 0, d = 0] = quad;
    text = `${text.slice(0, colon + 1)}${((a << 8) | b).toString(16)}:${(
      (c << 8) |
      d
    ).toString(16)}`;
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  // `::` stands for at least one group; a full address needs exactly eight.
  const implied = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (halves.length === 2 ? implied < 1 : head.length !== 8) return null;

  const groups = [...head, ...Array<string>(implied).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => group.padStart(4, "0"));
}

const isZero = (group: string | undefined) => group === "0000";

/**
 * The IPv4 address an IPv6 literal carries inside it, or null.
 *
 * Four prefixes embed one, and each is a way to reach an address through a
 * spelling no dotted-quad check recognises:
 *
 *   - `::ffff:0:0/96` — IPv4-mapped, what a dual-stack socket reports.
 *   - `::/96` — IPv4-compatible, deprecated but still routable on some stacks.
 *   - `64:ff9b::/96` — the well-known NAT64 prefix, how an IPv6-only network
 *     reaches IPv4. `64:ff9b:1::/48` is the local-use variant beside it.
 *   - `2002::/16` — 6to4, whose second and third groups ARE the IPv4
 *     destination, so `2002:7f00:1::` reaches 127.0.0.1.
 *
 * A guard that reads only the dotted form misses most of the ways to write one.
 * That was live rather than theoretical: `new URL("http://[::ffff:127.0.0.1]/")`
 * normalises the address to `[::ffff:7f00:1]`, because the WHATWG parser writes
 * IPv4-mapped addresses in hex — so `isPrivateIp` was handed `7f00:1`, saw
 * neither an IPv4 nor an IPv6 literal, and answered "public". The audit route
 * then crawled this host's own services and filed the screenshots as a finding
 * about somebody's website.
 */
function embeddedIpv4(lower: string): string | null {
  const groups = expandIpv6(lower);
  if (!groups) return null;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

  const quad = (hi: string, lo: string) => {
    const high = Number.parseInt(hi, 16);
    const low = Number.parseInt(lo, 16);
    return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
  };

  if (g0 === "2002") return quad(g1 ?? "0", g2 ?? "0");

  const zeros = [g0, g1, g2, g3, g4].every(isZero);
  const compatible = zeros && isZero(g5);
  const mapped = zeros && g5 === "ffff";
  const translated =
    [g0, g1, g2, g3].every(isZero) && g4 === "ffff" && isZero(g5);
  const nat64 =
    g0 === "0064" && g1 === "ff9b" && [g2, g3, g4, g5].every(isZero);
  const localNat64 =
    g0 === "0064" &&
    g1 === "ff9b" &&
    g2 === "0001" &&
    [g3, g4, g5].every(isZero);
  if (!compatible && !mapped && !translated && !nat64 && !localNat64)
    return null;

  return quad(g6 ?? "0", g7 ?? "0");
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb")
    )
      return true;
    // An address that wraps an IPv4 one is only as public as the one it wraps.
    const wrapped = embeddedIpv4(lower);
    if (wrapped) return isPrivateIp(wrapped);
    return false;
  }
  return false;
}

export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h === "::1" || h === "[::1]" || h === "") return true;
  // Anything that is only reachable from this machine. The previous
  // implementation compared the string "127.0.0.1" exactly, which let
  // 127.0.0.2 through 127.255.255.254 and every 10.x, 192.168.x and fc00::/7
  // address with it - and an address reachable only from this host is not a
  // site the audit can describe.
  if (net.isIP(h)) return isPrivateIp(h);
  return h.endsWith(".local") || h.endsWith(".internal") || h === "0.0.0.0";
}

export interface DnsSummary {
  addresses: string[];
  nameservers: string[];
  mx: string[];
  txt: string[];
  caa: string[];
  errors: string[];
}

/** Full DNS profile used by both the infrastructure resolver and NIS 2 checks. */
/**
 * A DNS query with a wall-clock ceiling.
 *
 * The Node resolver retries against the host's resolv.conf, which on a
 * container with a slow or unreachable resolver can hold one query for tens of
 * seconds. Every resolve field is optional, so a query past its ceiling is
 * dropped as an error rather than allowed to hold the audit.
 */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timed out after ${ms}ms`)),
      ms,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export async function resolveDns(hostname: string): Promise<DnsSummary> {
  const summary: DnsSummary = {
    addresses: [],
    nameservers: [],
    mx: [],
    txt: [],
    caa: [],
    errors: [],
  };

  const collect = async <T>(
    work: Promise<T>,
    label: string,
    assign: (value: T) => void,
  ) => {
    try {
      const value = await work;
      if (value) assign(value);
    } catch (err) {
      summary.errors.push(
        `${label}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  // The five queries are independent; run them together with per-query
  // ceilings instead of paying each timeout in sequence.
  await Promise.all([
    collect(
      withTimeout(
        dns.lookup(hostname, { all: true, verbatim: true }),
        3_000,
      ).then((records) => records.map((r) => r.address)),
      "A/AAAA",
      (v) => (summary.addresses = v),
    ),
    collect(
      withTimeout(dns.resolveNs(hostname), 2_500),
      "NS",
      (v) => (summary.nameservers = v),
    ),
    collect(
      withTimeout(dns.resolveMx(hostname), 2_500).then((records) =>
        records.map((r) => r.exchange),
      ),
      "MX",
      (v) => (summary.mx = v),
    ),
    collect(
      withTimeout(dns.resolveTxt(hostname), 2_500).then((records) =>
        records.map((r) => r.join("")),
      ),
      "TXT",
      (v) => (summary.txt = v),
    ),
    collect(
      withTimeout(dns.resolveCaa(hostname), 2_500).then((records) =>
        records.map((r) => `${r.issue ?? ""}`),
      ),
      "CAA",
      (v) => (summary.caa = v),
    ),
  ]);

  return summary;
}

export async function reverseDns(ip: string): Promise<string | null> {
  try {
    const host = await withTimeout(dns.reverse(ip), 2_500);
    return host[0] ?? null;
  } catch {
    return null;
  }
}
export async function resolveTxt(name: string): Promise<string[]> {
  try {
    return (await withTimeout(dns.resolveTxt(name), 2_500)).map((r) =>
      r.join(""),
    );
  } catch {
    return [];
  }
}

/** Bounded concurrency helper - the crawler uses it to stay polite. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      for (;;) {
        const index = cursor++;
        if (index >= items.length) return;
        results[index] = await worker(items[index] as T, index);
      }
    },
  );
  await Promise.all(runners);
  return results;
}
