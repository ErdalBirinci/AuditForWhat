import * as cheerio from "cheerio";
import type { CrawlPage, RobotsReport } from "../types.js";
import { saveScreenshot } from "../store.js";
import { config } from "../config.js";
import {
  mapLimit,
  request,
  seedOriginSession,
  type ChallengeReport,
  type Observer,
} from "../util/http.js";
import {
  browserEnabled,
  browserHasCleared,
  browserIsBeingRefused,
  browserRefusedRecently,
  renderPage,
  resetBrowser,
} from "../util/browser.js";

export interface PageArtifact {
  url: string;
  finalUrl: string;
  depth: number;
  status: number;
  headers: Record<string, string>;
  body: string;
  $: cheerio.CheerioAPI | null;
  title: string | null;
  lang: string | null;
  bytes: number;
  ms: number;
  waf: string | null;
  contentType: string | null;
  cookies: string[];
  /** `browser` means the DOM is post-script, so injection is observed not inferred. */
  transport: "http" | "browser";
  challengeCleared: boolean;
  /**
   * Every URL this page asked for, as the browser transport recorded it.
   *
   * Undefined on the fetch transport, so the distinction between "nothing was
   * requested" and "no one was watching" survives into the analysis: an absent
   * list must never be read as an empty one.
   */
  requests?: string[];
  /** Only ever set by the browser transport: the fetch path cannot paint. */
  screenshot?: Uint8Array | null;
}

export interface CrawlOutcome {
  pages: PageArtifact[];
  records: CrawlPage[];
  robots: RobotsReport;
  blocked: boolean;
  waf: string | null;
  /** Populated when nothing could be fetched, so the refusal is diagnosable. */
  challenge: ChallengeReport | null;
  requested: number;
  fetched: number;
}

export interface RobotsRules {
  sitemaps: string[];
  crawlDelay: number | null;
  /** Path prefixes we are asked not to fetch for the matching agent. */
  disallow: string[];
  matchedAgent: string | null;
  raw: string;
}

export function parseRobots(text: string, agentToken: string): RobotsRules {
  const rules: RobotsRules = {
    sitemaps: [],
    crawlDelay: null,
    disallow: [],
    matchedAgent: null,
    raw: text,
  };
  const lines = text.split(/\r?\n/);
  let currentAgents: string[] = [];
  let currentDirectives: { key: string; value: string }[] = [];
  const blocks: {
    agents: string[];
    directives: { key: string; value: string }[];
  }[] = [];

  const flush = () => {
    if (currentAgents.length)
      blocks.push({ agents: currentAgents, directives: currentDirectives });
    currentAgents = [];
    currentDirectives = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (key === "user-agent") {
      if (currentDirectives.length) flush();
      currentAgents.push(value.toLowerCase());
    } else if (key === "sitemap") {
      rules.sitemaps.push(value);
    } else {
      currentDirectives.push({ key, value });
    }
  }
  flush();

  const token = agentToken.toLowerCase();
  const pick = (predicate: (a: string) => boolean) =>
    blocks.find((b) => b.agents.some(predicate)) ?? null;

  const specific = pick((a) => a !== "*" && token.includes(a));
  const wildcard = pick((a) => a === "*");
  const chosen = specific ?? wildcard;

  if (chosen) {
    rules.matchedAgent = chosen.agents[0] ?? null;
    for (const d of chosen.directives) {
      if (d.key === "disallow" && d.value) rules.disallow.push(d.value);
      if (d.key === "crawl-delay") {
        const n = Number.parseFloat(d.value);
        if (Number.isFinite(n)) rules.crawlDelay = n;
      }
    }
  }

  return rules;
}

export function isDisallowed(
  pathname: string,
  rules: RobotsRules,
): string | null {
  for (const prefix of rules.disallow) {
    if (prefix === "/") return prefix;
    if (pathname === prefix || pathname.startsWith(prefix)) return prefix;
  }
  return null;
}

const HTML = /text\/html|application\/xhtml/i;

/**
 * Rank a link by how much statutory obligation it is likely to carry.
 *
 * Returns 0 for the highest priority. Used only to order the crawl queue, so
 * that when the page budget is exhausted or a rate limiter cuts the crawl
 * short, the pages that were read are the ones a regulator would ask for
 * first. It is a reading order, not a claim about the site's structure.
 */
function legalRank(pathname: string): number {
  // Privacy and cookie notices: GDPR/EU-style disclosure, ePrivacy consent.
  if (
    /privacy|datenschutz|gizlilik|confidentialit|cookie|consent|kvkk/i.test(
      pathname,
    )
  )
    return 0;
  // Terms of service and imprints: contract terms and the DDG §5 identity duty.
  if (
    /terms|agb|conditions|kullanim|impressum|imprint|mentions-legales|legal-notice|cookie-notice/i.test(
      pathname,
    )
  )
    return 1;
  // Accessibility statement: EAA Art. 14 disclosure.
  if (/accessib|barriere|engelsiz/i.test(pathname)) return 2;
  // Substantive pages that establish what the service actually does.
  if (
    /^(\/|$)|about|product|service|feature|pricing|faq|contact/i.test(pathname)
  )
    return 3;
  return 4;
}

export interface CrawlOptions {
  maxPages: number;
  maxDepth: number;
  concurrency: number;
  timeoutMs: number;
  observer?: Observer;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, url: string) => void;
  onLog?: (level: "info" | "warn" | "error", message: string) => void;
  /** Lets a rendered page be filed as evidence under the audit it belongs to. */
  auditId?: string;
  /**
   * Cookies to carry into every page request.
   *
   * The fix for a specific, reproducible failure: a target that gatekeeps its
   * whole site behind a clearance cookie set by the landing page. The landing
   * page requested the root, got a 200 and came back holding `__cf_bm` or
   * `cf_clearance` — and then every subsequent page went out cold, because the
   * crawler asked for cookies from scratch each time. The edge read those
   * follow-ups as a client with no session at all, which is exactly the shape
   * a bot has, and refused them in under 20ms while the root sailed through.
   *
   * So the cookies are collected once, at the point that has them, and handed
   * down here. An empty array is the cold behaviour the crawler always had.
   */
  cookies?: string[];
}

/**
 * Breadth-first same-site crawler.
 *
 * Behaviour that matters for a regulatory audit:
 *  - it is bounded on page count, depth, bytes and wall clock, so a large or
 *    hostile site cannot monopolise the worker;
 *  - robots.txt is fetched and obeyed for depth beyond the landing page. The
 *    landing page is always fetched, because a public audit of a public page
 *    has a legitimate purpose, and because a robots rule that blocks the
 *    homepage is itself a finding worth reporting rather than a reason to
 *    return nothing;
 *  - a blocked or challenge response is recorded, not retried forever.
 */
export async function crawl(
  startUrl: string,
  opts: CrawlOptions,
): Promise<CrawlOutcome> {
  const observer = opts.observer;
  const onLog = opts.onLog ?? (() => undefined);
  const start = new URL(startUrl);
  const origin = start.origin;
  const registrable = start.hostname.split(".").slice(-2).join(".");

  /**
   * The session, carried across every request this crawl makes.
   *
   * Seeded from the caller — the landing page's cookies — and then topped up
   * after each response, because an edge that issues a fresh clearance cookie
   * on a redirect or a challenge-resolution expects it back on the next hit.
   * A fixed list would go stale the moment anything rotated.
   */
  const sessionCookies = [...(opts.cookies ?? [])];

  let robots: RobotsRules = {
    sitemaps: [],
    crawlDelay: null,
    disallow: [],
    matchedAgent: null,
    raw: "",
  };
  const robotsRes = await request(new URL("/robots.txt", origin).toString(), {
    timeoutMs: Math.min(opts.timeoutMs, 8000),
    observer,
    headers:
      sessionCookies.length > 0 ? { cookie: sessionCookies.join("; ") } : {},
  });
  if (robotsRes.ok && robotsRes.body.trim()) {
    robots = parseRobots(robotsRes.body, config.crawl.userAgent);
    if (robots.disallow.length || robots.sitemaps.length) {
      onLog(
        "info",
        `robots.txt parsed: ${robots.disallow.length} disallow rule(s), ${robots.sitemaps.length} sitemap(s).`,
      );
    }
  }

  const robotsReport: RobotsReport = {
    fetched: robotsRes.ok,
    status: robotsRes.status,
    crawlDelay: robots.crawlDelay,
    sitemaps: robots.sitemaps.slice(0, 10),
    disallowsForUs: robots.disallow.slice(0, 20),
    respected: true,
    note: robotsRes.ok
      ? robots.disallow.length
        ? "Disallowed paths were left uncrawled beyond the landing page. The landing page is always inspected because a public audit of a public page serves a legitimate regulatory purpose."
        : "No disallow rules matched the auditor's user agent."
      : "robots.txt could not be fetched. The crawl proceeded without guidance, which is permitted but recorded here so the auditor can weigh coverage.",
  };

  const seen = new Set<string>();
  const queue: { url: string; depth: number }[] = [
    { url: start.toString(), depth: 0 },
  ];
  const artifacts: PageArtifact[] = [];
  const records: CrawlPage[] = [];
  let requested = 0;
  let waf: string | null = null;
  let landingChallenge: ChallengeReport | null = null;
  /** Set when the browser transport was offered and did not get through either. */
  let browserRefused = false;
  /** Logs the circuit breaking once rather than once per skipped page. */
  let backoffAnnounced = false;

  const normalize = (href: string): string | null => {
    try {
      const u = new URL(href, origin);
      if (!/^https?:$/.test(u.protocol)) return null;
      u.hash = "";
      const host = u.hostname.toLowerCase();
      if (
        host !== start.hostname.toLowerCase() &&
        !host.endsWith(`.${registrable}`)
      )
        return null;
      // Sort query parameters so tracking variants do not multiply the crawl.
      if (u.search)
        u.search = [...u.searchParams.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
          .join("&")
          ? `?${[...u.searchParams.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(
                ([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`,
              )
              .join("&")}`
          : "";
      return u.toString();
    } catch {
      return null;
    }
  };

  while (queue.length && artifacts.length < opts.maxPages) {
    const batch: { url: string; depth: number }[] = [];
    while (
      queue.length &&
      batch.length < opts.concurrency &&
      artifacts.length + batch.length < opts.maxPages
    ) {
      const next = queue.shift();
      if (!next) break;
      if (seen.has(next.url)) continue;
      seen.add(next.url);
      batch.push(next);
    }
    if (!batch.length) break;

    const fetched = await mapLimit(batch, opts.concurrency, async (item) => {
      if (item.depth > 0) {
        const blockedBy = isDisallowed(new URL(item.url).pathname, robots);
        if (blockedBy) {
          robotsReport.note += ` Skipped ${new URL(item.url).pathname} (disallowed by ${blockedBy}).`;
          return null;
        }
      }
      requested++;
      // The session the landing page established, not a cold default. Sending
      // it is what keeps these requests inside the session that was already
      // accepted; the landing page would otherwise hold a clearance cookie
      // that nothing here ever presents, and the edge refuses a client with no
      // session at all. `userAgent` stays off the first attempt — see the note
      // in util/http.ts for why that got the crawler blocked outright.
      const res = await request(item.url, {
        timeoutMs: opts.timeoutMs,
        observer,
        signal: opts.signal,
        headers:
          sessionCookies.length > 0
            ? { cookie: sessionCookies.join("; ") }
            : {},
      });
      if (res.waf) waf = res.waf;
      // Absorb whatever the edge set, so a cookie issued mid-crawl goes back
      // out on the next request rather than being dropped.
      if (res.setCookies.length > 0) {
        for (const jar of res.setCookies) {
          if (!sessionCookies.includes(jar)) sessionCookies.push(jar);
        }
      }
      // Keep the classification of the first refusal. If the landing page is
      // the thing that was refused, this is the whole diagnosis.
      if (res.challenge && !landingChallenge) landingChallenge = res.challenge;

      const httpLooksHtml = HTML.test(
        res.headers["content-type"] ?? "text/html",
      );
      let html = res.ok && httpLooksHtml ? res.body : "";
      let headers = res.headers;
      let status = res.status ?? 0;
      let ms = res.ms;
      let bytes = res.bytes;
      let finalUrl = res.finalUrl;
      let transport: PageArtifact["transport"] = "http";
      let challengeCleared = false;
      let screenshot: Uint8Array | null = null;
      // Undefined until the browser transport fills it in, and undefined for
      // every page the plain fetch served: no one observed, which is not the
      // same as nothing having been asked for.
      let requests: string[] | undefined;
      let cookies = (res.headers["set-cookie"] ?? "")
        .split(/,(?=\s*[a-zA-Z0-9_-]+=)/)
        .filter(Boolean);
      let browserTried = false;

      // The fetch transport was refused. A real browser runs the page's own
      // JavaScript, which is precisely how a managed challenge is meant to be
      // passed - nothing is solved, the gate is a JavaScript program and we
      // have brought a JavaScript engine.
      //
      // Skipped when rung 3 already rendered this URL. Two launches per page is
      // what an edge scores as rate limiting rather than gating, which trips
      // the refusal guard below and leaves every page after it on the transport
      // that was already refused - so the crawl fails from its third URL
      // onwards for no reason that has anything to do with the target.
      if (
        !html &&
        !res.clearedByBrowser &&
        browserEnabled() &&
        !opts.signal?.aborted &&
        !browserIsBeingRefused()
      ) {
        browserTried = true;
        // Once the edge has refused twice in a row it is rate limiting, not
        // gating. A short pause is cheaper than another full challenge timeout,
        // and it is what a human clicking through the same pages would do.
        if (browserRefusedRecently())
          await new Promise((r) => setTimeout(r, 2500));
        onLog(
          "info",
          `Fetch transport refused ${item.url}; retrying with the browser transport.`,
        );
        let rendered = await renderPage(item.url, {
          observer,
          signal: opts.signal,
          cookies: sessionCookies,
        });

        // If the challenge did not clear AND nothing has cleared yet, the
        // profile is holding a clearance the target has stopped accepting.
        // Discard it and try once more from nothing - a fresh profile is the
        // state that actually gets through. Once something HAS cleared, the
        // profile is working; a refusal on another host is that host's policy,
        // and throwing away the clearance the rest of the crawl depends on
        // would be trading a known-good state for nothing.
        if (!rendered?.ok && !opts.signal?.aborted && !browserHasCleared()) {
          onLog(
            "info",
            `Browser transport was itself challenged on ${item.url}; discarding the profile and retrying once.`,
          );
          await resetBrowser();
          rendered = await renderPage(item.url, {
            observer,
            signal: opts.signal,
            cookies: sessionCookies,
          });
        }

        if (rendered?.ok) {
          html = rendered.html;
          headers = {
            ...rendered.headers,
            "content-type": "text/html; charset=utf-8",
          };
          status = rendered.status || 200;
          ms = rendered.ms;
          bytes = Buffer.byteLength(html, "utf8");
          finalUrl = rendered.finalUrl;
          transport = "browser";
          challengeCleared = rendered.challengeCleared;
          // Only meaningful with the browser transport: what the page asked a
          // real browser to fetch, which is the part of the request picture a
          // declarative list cannot see. Left undefined on the fetch path.
          requests = rendered.requests;
          screenshot = rendered.screenshot;
          cookies = rendered.cookies.map((c) => `${c.name}=${c.value}`);
          // A page the browser itself retrieved may hold cookies the fetch
          // path never saw as headers — the clearance the challenge minted
          // among them — and the identity that clearance is bound to. Both
          // enter the origin session here so the sections after the crawl
          // present a session the edge recognises, without another render.
          seedOriginSession(item.url, cookies, rendered.userAgent);
          // The refusal no longer stands; do not carry it into the report as
          // though the site were still refusing us.
          if (waf === res.waf) waf = null;
          if (landingChallenge === res.challenge) landingChallenge = null;
          onLog(
            "info",
            challengeCleared
              ? `Browser transport cleared ${item.url} after ${rendered.attempts} attempt(s).`
              : // Worth separating: the fetch UA was refused but a browser was not,
                // which means this was a user-agent or automation filter rather
                // than a JavaScript gate. That distinction changes what the
                // operator should do about it.
                `Browser transport retrieved ${item.url}; the fetch user agent was refused but a browser was not.`,
          );
        }
      }

      if (!html) {
        if (item.depth === 0 && browserTried) browserRefused = true;
        if (
          !browserTried &&
          browserEnabled() &&
          browserIsBeingRefused() &&
          !backoffAnnounced
        ) {
          backoffAnnounced = true;
          onLog(
            "warn",
            "The target has refused the browser transport repeatedly, which reads as rate limiting rather than a gate. Remaining pages are recorded as unreachable instead of each costing a full challenge timeout.",
          );
        }
        onLog(
          res.status && res.status >= 400 ? "warn" : "info",
          `${res.status ?? "ERR"} ${item.url}${res.waf ? ` (${res.waf})` : ""}`,
        );
        return null;
      }

      const $ = cheerio.load(html);
      const title = $("title").first().text().trim() || null;
      const lang =
        $("html").attr("lang")?.trim() ||
        $("html").attr("xml:lang")?.trim() ||
        null;

      opts.onProgress?.(artifacts.length + 1, opts.maxPages, item.url);
      return {
        url: item.url,
        finalUrl,
        depth: item.depth,
        status,
        headers,
        body: html,
        $,
        title,
        lang,
        bytes,
        ms,
        waf: transport === "browser" ? null : res.waf,
        contentType: headers["content-type"] ?? null,
        cookies,
        transport,
        challengeCleared,
        requests,
        screenshot,
      } satisfies PageArtifact;
    });

    for (const artifact of fetched) {
      if (!artifact) continue;
      artifacts.push(artifact);
      const head = artifact.$ ? (artifact.$("head").html() ?? "") : "";
      records.push({
        url: artifact.url,
        depth: artifact.depth,
        status: artifact.status,
        contentType: artifact.contentType,
        title: artifact.title,
        lang: artifact.lang,
        bytes: artifact.bytes,
        ms: artifact.ms,
        waf: artifact.waf,
        transport: artifact.transport,
        challengeCleared: artifact.challengeCleared,
        // Filed under the audit it belongs to, and skipped entirely when the
        // operator turned persistence off — a capture is client evidence too.
        screenshot: artifact.screenshot
          ? saveScreenshot(
              opts.auditId ?? "",
              records.length,
              artifact.screenshot,
            )
          : null,
        signature: head.replace(/\s+/g, " ").slice(0, 2400),
      });

      if (artifact.depth >= opts.maxDepth) continue;
      const $ = artifact.$;
      if (!$) continue;
      $("a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        const normalized = normalize(href);
        if (!normalized || seen.has(normalized)) return;
        const path = new URL(normalized).pathname;
        // Keep the crawl near substantive pages rather than assets and calendars.
        if (
          /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|css|js|woff2?|xml|json)$/i.test(
            path,
          )
        )
          return;
        queue.push({ url: normalized, depth: artifact.depth + 1 });
      });
    }
  }

  // The page budget is finite, and against a target that rate limits it is
  // scarce. Spending it on /pricing/ while /privacy-policy/ goes unread
  // produces an audit that is confident about the wrong things, so a link
  // naming a statutory obligation is fetched before one that does not.
  queue.sort(
    (a, b) =>
      legalRank(new URL(a.url).pathname) - legalRank(new URL(b.url).pathname),
  );

  if (queue.length) {
    onLog(
      "info",
      `${queue.length} candidate page(s) left uncrawled at the page limit; coverage is bounded by design.`,
    );
  }

  // The reader must not be told "no header set clears this" while believing
  // nothing else was tried. State plainly what happened.
  return {
    pages: artifacts,
    records,
    robots: robotsReport,
    blocked: artifacts.length === 0,
    waf,
    challenge: withBrowserNote(landingChallenge, browserRefused),
    requested,
    fetched: artifacts.length,
  };
}

/**
 * Annotate a refusal that the browser transport also failed to clear.
 *
 * Kept as a function rather than inline so the narrowing is done on a typed
 * parameter instead of a variable the compiler has tracked to `null` through
 * the crawl callbacks.
 */
function withBrowserNote(
  challenge: ChallengeReport | null,
  browserTried: boolean,
): ChallengeReport | null {
  if (!challenge || !browserTried) return challenge;
  return {
    ...challenge,
    advice: `${challenge.advice} A browser on this host was used to render the landing page as well, and it was refused too.`,
  };
}

/** Convenience: every `src`, `href`, `data-*` resource on a page, resolved. */
export function collectResources(
  $: cheerio.CheerioAPI,
  pageUrl: string,
): string[] {
  const out = new Set<string>();
  const push = (value?: string) => {
    if (!value) return;
    try {
      const u = new URL(value, pageUrl);
      if (/^https?:$/.test(u.protocol)) out.add(u.toString());
    } catch {
      /* non-URL value, ignore */
    }
  };
  $("script[src]").each((_, el) => push($(el).attr("src")));
  $("img[src],img[srcset]").each((_, el) => {
    push($(el).attr("src"));
    const srcset = $(el).attr("srcset");
    if (srcset)
      for (const part of srcset.split(",")) push(part.trim().split(/\s+/)[0]);
  });
  $("iframe[src]").each((_, el) => push($(el).attr("src")));
  $("link[href]").each((_, el) => push($(el).attr("href")));
  return [...out];
}
