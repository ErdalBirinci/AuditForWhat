import dns from "node:dns/promises";
import net from "node:net";
import { Buffer } from "node:buffer";
import { config } from "../config.js";
import { browserEnabled, renderPage } from "./browser.js";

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

/**
 * A deliberately conservative HTTP client.
 *
 * Design constraints that matter for an auditor:
 *  - it never throws: a network failure is an observation, not an exception;
 *  - it is bounded in time, redirects and bytes so a hostile target cannot
 *    pin a worker;
 *  - it retries once with a browser-like header set when a WAF challenge is
 *    suspected, because many edge defenses allow a request they consider
 *    "ordinary" and refuse one they consider a bot - that difference is itself
 *    audit evidence.
 */
export async function request(
  url: string,
  opts: RequestOptions = {},
): Promise<HttpResult> {
  const timeoutMs = opts.timeoutMs ?? 12_000;
  const maxBytes = opts.maxBytes ?? 1_500_000;
  const redirectsLeft = opts.redirects ?? 6;
  const started = performance.now();

  // A full navigation header set. Cloudflare and its peers score a request on
  // the presence of the Sec-Fetch and Client Hints headers as much as on the
  // user agent, so a partial set reads as a script rather than a browser.
  const browserish: Record<string, string> = {
    // Never `opts.userAgent` on the opening request — see the note above.
    "user-agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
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
    ...(opts.headers ?? {}),
  };
  const operatorCookies = config.crawl.extraCookies;

  /** Parse `Set-Cookie` into name=value pairs a subsequent request can send. */
  const collectCookies = (headerValue: string | undefined): string[] => {
    if (!headerValue) return [];
    return headerValue
      .split(/,(?=\s*[a-zA-Z0-9_-]+=)/)
      .map((raw) => raw.split(";")[0]?.trim() ?? "")
      .filter(Boolean);
  };

  const attempt = async (
    headers: Record<string, string>,
    cookies: string[] = [],
  ): Promise<HttpResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const externalAbort = () => controller.abort();
    opts.signal?.addEventListener("abort", externalAbort, { once: true });

    const allCookies = [...operatorCookies, ...cookies];
    const requestHeaders = allCookies.length
      ? { ...headers, cookie: allCookies.join("; ") }
      : headers;

    try {
      const res = await fetch(url, {
        method: opts.method ?? "GET",
        headers: requestHeaders,
        redirect: "manual",
        signal: controller.signal,
        ...(opts.body !== undefined ? { body: opts.body } : {}),
      });
      const ms = Math.round(performance.now() - started);
      const hdrs = headerMap(res);
      const setCookies = collectCookies(hdrs["set-cookie"]);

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
            cookiesSent: allCookies.map((c) => c.split("=")[0]?.trim() ?? ""),
            error:
              redirectsLeft <= 0
                ? "too many redirects"
                : "redirect without location",
            redirected: true,
            observation,
          };
        }
        return request(new URL(location, url).toString(), {
          ...opts,
          redirects: redirectsLeft - 1,
          observer: opts.observer,
        });
      }

      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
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
        cookiesSent: allCookies.map((c) => c.split("=")[0]?.trim() ?? ""),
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
      opts.signal?.removeEventListener("abort", externalAbort);
    }
  };

  let result = await attempt(browserish);

  // Every cookie every attempt in this ladder has seen, by name. An edge
  // mints part of a session on one response and the rest on the next, so the
  // browser transport below is handed the whole of it rather than only the
  // last reply's share.
  const jar = new Map<string, string>();
  const eat = (pairs: string[]): void => {
    for (const pair of pairs) {
      const eq = pair.indexOf("=");
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  };
  eat(result.setCookies);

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
    // challenges; it cannot clear a managed challenge, which needs the
    // challenge script executed first.
    if (result.setCookies.length > 0) {
      await sleep(800);
      const withCookies = await attempt(browserish, result.setCookies);
      eat(withCookies.setCookies);
      if (withCookies.ok) {
        withCookies.observation.detail =
          `${withCookies.observation.detail ?? ""} cleared-after-cookie-roundtrip`.trim();
        return withCookies;
      }
      result = withCookies;
    }

    // Rung 2: an honest user agent. Some configurations block requests that
    // look like a browser toolkit and permit the stated one, because the
    // stated one identifies itself as an auditor.
    if (!opts.signal?.aborted) {
      await sleep(600);
      const plain = await attempt({
        "user-agent":
          opts.userAgent ??
          "CodeforwhatSovereignAuditor/1.0 (compliance-audit)",
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      });
      eat(plain.setCookies);
      if (plain.ok) {
        plain.observation.detail =
          `${plain.observation.detail ?? ""} cleared-with-identifying-ua`.trim();
        return plain;
      }
      // Neither rung cleared it. Keep whichever response carried a
      // classification, because that is what the operator needs to read.
      if (!result.challenge && plain.challenge) result = plain;
    }

    // Rung 3: a real browser. This exists because it is the only rung that can
    // clear a Cloudflare Managed Challenge — `Cf-Mitigated: challenge`, where
    // the body is the challenge script and the clearance cookie is minted by
    // *executing* it. No header set, no cookie round-trip and no user agent can
    // fake that: the gate is asking for a JavaScript runtime with a plausible
    // fingerprint, and the only honest answer is a browser.
    //
    // Without this rung a site behind a managed challenge was unreachable by
    // any path in this file, and the audit reported the target as down or empty
    // when the truth was "we did not bring a browser". The gap was invisible
    // because the two rungs above do clear the easier gates, so it only showed
    // on targets that turn on the strict one — which is why it looked for so
    // long like a bug specific to one domain.
    if (browserEnabled() && !result.ok && !opts.signal?.aborted) {
      // Let the edge's own rate window close before the next request, or the
      // browser is refused for the transient burst the fetch rungs just made.
      await sleep(500);
      // Set before the render, and whether or not it succeeds. This is not a
      // success marker - it records that a browser has already had this URL,
      // so a caller with its own browser retry stands down instead of firing
      // a second engine at the same page. That matters most when this rung
      // *fails*: the extra attempt adds nothing but a second refusal, and two
      // refusals in a row is precisely the threshold at which that caller's
      // rate-limit guard turns the browser off for the whole crawl. One
      // unlucky page used to end every page after it.
      result.clearedByBrowser = true;
      // No user agent override: the browser's own pair of UA + client hints
      // is mutually consistent and consistent with its TLS stack, and that
      // consistency is what the gate scores — see the note in renderLocked.
      // The session every rung above accumulated goes with it, so the browser
      // presents the same cookies the fetch attempts held: an operator's
      // CRAWL_EXTRA_COOKIES included, which previously reached only the fetch
      // path and left the one transport that could clear the gate starting
      // cold on every single render.
      const rendered = await renderPage(url, {
        observer: opts.observer,
        signal: opts.signal,
        cookies: [...jar.keys()].map(
          (name) => `${name}=${jar.get(name) ?? ""}`,
        ),
      });

      if (rendered && (rendered.status === 200 || rendered.challengeCleared)) {
        const html = rendered.html;
        const browserFinal = rendered.finalUrl || url;
        result = {
          ok: true,
          clearedByBrowser: true,
          url,
          finalUrl: browserFinal,
          status: rendered.status ?? 200,
          headers: rendered.headers,
          body: html,
          bytes: Buffer.byteLength(html),
          ms: rendered.ms,
          waf:
            classifyChallenge(rendered.status ?? 403, rendered.headers, html)
              ?.vendor ?? null,
          // Not a challenge any more: the browser already executed it.
          challenge: null,
          setCookies: rendered.cookies.map((c) => `${c.name}=${c.value}`),
          cookiesSent: [],
          error: null,
          redirected: browserFinal !== url,
          observation: result.observation,
        };
      }
    }
  }

  return result;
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
    if (lower.startsWith("::ffff:")) return isPrivateIp(lower.slice(7));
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
export async function resolveDns(hostname: string): Promise<DnsSummary> {
  const summary: DnsSummary = {
    addresses: [],
    nameservers: [],
    mx: [],
    txt: [],
    caa: [],
    errors: [],
  };

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    summary.addresses = records.map((r) => r.address);
  } catch (err) {
    summary.errors.push(
      `A/AAAA: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const safe = async <T>(
    fn: () => Promise<T>,
    push: (v: T) => void,
    label: string,
  ) => {
    try {
      const value = await fn();
      if (value) push(value);
    } catch (err) {
      summary.errors.push(
        `${label}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  await safe(
    async () => await dns.resolveNs(hostname),
    (v) => (summary.nameservers = v),
    "NS",
  );
  await safe(
    async () => (await dns.resolveMx(hostname)).map((r) => r.exchange),
    (v) => (summary.mx = v),
    "MX",
  );
  await safe(
    async () => (await dns.resolveTxt(hostname)).map((r) => r.join("")),
    (v) => (summary.txt = v),
    "TXT",
  );
  await safe(
    async () => (await dns.resolveCaa(hostname)).map((r) => `${r.issue ?? ""}`),
    (v) => (summary.caa = v),
    "CAA",
  );

  return summary;
}

export async function reverseDns(ip: string): Promise<string | null> {
  try {
    const host = await dns.reverse(ip);
    return host[0] ?? null;
  } catch {
    return null;
  }
}
export async function resolveTxt(name: string): Promise<string[]> {
  try {
    return (await dns.resolveTxt(name)).map((r) => r.join(""));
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
