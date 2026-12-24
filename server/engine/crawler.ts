import * as cheerio from "cheerio";
import type { CrawlPage, RobotsReport } from "../types.js";
import { saveScreenshot } from "../store.js";
import { config } from "../config.js";
import { loadHtml } from "../util/html.js";
import { captureRecord } from "../util/capture.js";
import { createBrowserBudget } from "./browserBudget.js";
import type { CaptureShot } from "../util/capture.js";
import {
  isOriginBrowserBlocked,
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
  screenshot?: CaptureShot | null;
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
  /** Distinct candidate URLs found — the denominator of crawl coverage. */
  discovered: number;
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

/**
 * Collapse a path to the template it belongs to.
 *
 * The page budget is the scarcest thing in this crawl, and a catalogue eats it
 * whole: `/product/1001`, `/product/1002`, `/product/1003` are three requests
 * that answer the same questions about consent, telemetry and headers. Grouping
 * them lets the crawler spend the budget on distinct templates instead.
 *
 * Deliberately conservative: only numeric, hex and uuid-shaped segments are
 * folded. `/about` and `/about-us` stay apart, because two pages whose names
 * differ by words are two pages that may hold different text.
 */
export function templateKey(pathname: string): string {
  const parts = pathname
    .split("/")
    .filter(Boolean)
    .map((part) => {
      if (/^\d+$/.test(part)) return ":n";
      if (/^[0-9a-f]{8,}$/i.test(part)) return ":h";
      if (
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          part,
        )
      )
        return ":uuid";
      return part.replace(/\d+/g, ":n");
    });
  return `/${parts.join("/")}`;
}

/**
 * The `<loc>` entries of a sitemap or sitemap index.
 *
 * Regex rather than an XML parser on purpose: a sitemap is a machine-written
 * document with one element that matters, and pulling a DOM parser into the
 * crawl for it would be a dependency with its own failure modes. The five
 * entities that can legally appear in a URL are decoded; anything else is left
 * as written rather than guessed at.
 */
export function parseSitemap(xml: string, limit = 400): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const pattern = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) && out.length < limit) {
    const raw = (match[1] ?? "")
      .trim()
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
  }
  return out;
}

/**
 * How many `<loc>` entries a sitemap document declares.
 *
 * Counted rather than parsed: the coverage denominator should say a site is a
 * thousand pages wide, but building a thousand candidate URLs just to say so is
 * work the crawl would then have to carry. This is one regex pass over bytes
 * that are already in memory, and it returns a number.
 */
export function countSitemapEntries(xml: string): number {
  return (xml.match(/<loc>/gi) ?? []).length;
}

/** True when the document lists other sitemaps rather than pages. */
export function isSitemapIndex(xml: string): boolean {
  return /<sitemapindex[\s>]/i.test(xml);
}

export interface SitemapSeedState {
  seen: Set<string>;
  discovered: Set<string>;
  templateCounts: Map<string, number>;
  queue: { url: string; depth: number }[];
  templateShare: number;
  /**
   * How many entries this sitemap may queue. Everything beyond it is still
   * counted as discovered — a coverage bar that reported "15 of 15" because the
   * sitemap was capped would be lying about the size of the site — but it is
   * not queued, so a thousand-page catalogue costs one request, not a thousand.
   */
  limit?: number;
}

/**
 * Turn a sitemap's entries into crawl candidates.
 *
 * Split out of `crawl` so the three rules it applies — robots, deduplication
 * and the template ceiling — can be tested without a network. In the crawl it
 * runs against a real target; in the suite it runs against a list of URLs and
 * a normalizer that resolves them against example.com, which is the only way
 * to assert "a catalogue does not eat the page budget" without publishing one.
 */
export function seedFromSitemap(
  entries: string[],
  normalize: (href: string) => string | null,
  rules: RobotsRules,
  state: SitemapSeedState,
): { seeded: number; clustered: number; disallowed: number; capped: number } {
  let seeded = 0;
  let clustered = 0;
  let disallowed = 0;
  let capped = 0;
  const limit = state.limit ?? Number.POSITIVE_INFINITY;
  /*
   * `state.seen` cannot carry this: the crawl fills it when a URL is drawn
   * from the queue, so a URL seeded here but not yet fetched is absent from it
   * — and adding it there would make the fetch loop skip the page as already
   * visited. The queue is therefore deduplicated against itself, which also
   * covers a sitemap that lists the same page in two entries.
   */
  const queued = new Set(state.queue.map((item) => item.url));
  for (const candidate of entries) {
    const normalized = normalize(candidate);
    if (!normalized) continue;
    // Found whether or not it is read: coverage counts candidates, so a URL
    // dropped for robots or clustering still belongs in the denominator.
    state.discovered.add(normalized);
    if (state.seen.has(normalized) || queued.has(normalized)) continue;
    if (seeded >= limit) {
      capped += 1;
      continue;
    }
    const pathname = new URL(normalized).pathname;
    if (isDisallowed(pathname, rules)) {
      disallowed += 1;
      continue;
    }
    const key = templateKey(pathname);
    const taken = state.templateCounts.get(key) ?? 0;
    if (taken >= state.templateShare) {
      clustered += 1;
      continue;
    }
    state.templateCounts.set(key, taken + 1);
    state.queue.push({ url: normalized, depth: 1 });
    queued.add(normalized);
    seeded += 1;
  }
  return { seeded, clustered, disallowed, capped };
}

export interface CrawlOptions {
  maxPages: number;
  maxDepth: number;
  concurrency: number;
  timeoutMs: number;
  /** Extra attempts per page after a timeout or network error. */
  retries?: number;
  /** Wall-clock ceiling for the crawl phase, so a slow target cannot outlive the stream. */
  crawlBudgetMs?: number;
  observer?: Observer;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, url: string) => void;
  onLog?: (level: "info" | "warn" | "error", message: string) => void;
  /** Lets a rendered page be filed as evidence under the audit it belongs to. */
  auditId?: string;
  /** How many pages the sitemap may seed; defaults to the whole budget. */
  sitemapPages?: number;
  /**
   * Pages to read instead of discovering them.
   *
   * A re-check exists to answer "did these controls move", and the pages that
   * carry the evidence are the ones the previous audit read. Seeding them
   * directly keeps the second run to the same handful of pages instead of
   * crawling the site again, and it keeps the two records comparable: a page
   * the first audit never read cannot be a regression in the second.
   *
   * Same-origin only, resolved through the crawl's own normalizer, and still
   * subject to the page budget, robots and the template ceiling — the seeds are
   * a hint, not a bypass.
   */
  seedUrls?: string[];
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
  const crawlStartedAt = Date.now();
  const crawlBudgetMs = Math.max(
    0,
    opts.crawlBudgetMs ?? config.crawl.crawlBudgetMs,
  );
  const budgetExpired = () => Date.now() - crawlStartedAt >= crawlBudgetMs;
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
  /** Every distinct candidate URL ever found, read or not — the coverage base. */
  const discoveredUrls = new Set<string>([start.toString()]);
  /** How many URLs each page template has already taken into the queue. */
  const templateCounts = new Map<string, number>();
  /** Per-template ceiling: see templateKey for why a catalogue is clustered. */
  const TEMPLATE_SHARE = 2;
  const queue: { url: string; depth: number }[] = [
    { url: start.toString(), depth: 0 },
  ];
  templateCounts.set(templateKey(start.pathname), 1);

  const artifacts: PageArtifact[] = [];
  const records: CrawlPage[] = [];
  let requested = 0;
  let waf: string | null = null;
  let landingChallenge: ChallengeReport | null = null;
  /** Set when the browser transport was offered and did not get through either. */
  let browserRefused = false;
  /** Logs the circuit breaking once rather than once per skipped page. */
  let backoffAnnounced = false;
  /** Wall-clock ceiling for browser transports in this crawl. */
  const browserBudget = createBrowserBudget(config.crawl.browserBudgetMs);
  /**
   * Parallel requests for the next batch. A batch that met a transport timeout
   * lowers it by one: an origin that stalls under three parallel requests is
   * usually throttling, and backing off gets more pages through in less time
   * than retrying the same burst. Two clean batches restore it by one.
   */
  let effectiveConcurrency = Math.max(1, opts.concurrency);
  let cleanBatches = 0;

  /**
   * Resolve a link the way a browser does: against the page that carried it.
   *
   * Resolving against `origin` instead was wrong for every site that is not at
   * the root. A page at `/codeforwhat/privacy/` carrying `../` sent the crawl
   * to `https://host/` — somebody else's page at the same origin — and a
   * relative `privacy/` on `/codeforwhat/` was looked for at `/privacy/`,
   * which 404s. The audit then reported a site's own pages as missing and
   * scored the wrong document, while the landing page happened to work because
   * its own URL and the origin agree there.
   */
  const normalize = (href: string, base: string = origin): string | null => {
    try {
      const u = new URL(href, base);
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

  /*
   * A re-check's evidence pages, queued before discovery so the budget is spent
   * on what the previous audit actually read. `normalize` refuses another
   * origin, so a hand-edited seed cannot turn the audit into a crawl of
   * somebody else's site, and the template ceiling still applies below.
   */
  if (opts.seedUrls?.length) {
    const budget = Math.max(0, opts.maxPages - 1);
    let seeded = 0;
    const queued = new Set(queue.map((item) => item.url));
    for (const candidate of opts.seedUrls) {
      if (seeded >= budget) break;
      const url = normalize(candidate);
      if (!url || url === start.toString() || queued.has(url)) continue;
      queued.add(url);
      discoveredUrls.add(url);
      queue.push({ url, depth: 1 });
      seeded += 1;
    }
  }

  /*
   * Sitemap seeding.
   *
   * A link graph gets you the pages the site links prominently, which is the
   * same six pages every audit of every site reads: home, pricing, about,
   * contact, privacy, imprint. The sitemap is where a site declares its whole
   * public surface, and reading it is what turns a sample into coverage. It is
   * a file the operator published for exactly this purpose, so no extra
   * politeness is owed beyond the same bounded request the crawl already
   * makes; a missing or malformed sitemap costs one request and is logged.
   *
   * Sitemap indexes are followed one level deep — the convention is
   * index → pages, and a sitemap pointing at another index would otherwise
   * recurse without a bound.
   */
  const sitemapPages: string[] = [];
  /*
   * The sitemap's slice of the page budget.
   *
   * Parsing is bounded too, and for the same reason: a catalogue sitemap can
   * list tens of thousands of URLs, and an audit that spends its wall clock
   * building a queue it will never drain has already failed. Six candidates per
   * page are enough to survive robots, deduplication and the template ceiling
   * and still fill the slice.
   */
  const sitemapBudget = Math.max(
    1,
    Math.min(opts.sitemapPages ?? opts.maxPages, opts.maxPages),
  );
  const sitemapParseLimit = Math.max(60, sitemapBudget * 6);
  const sitemapSources = robots.sitemaps.length
    ? robots.sitemaps.slice(0, 3)
    : [new URL("/sitemap.xml", origin).toString()];
  let sitemapsRead = 0;
  /** Every URL the sitemaps declared, parsed or not — the coverage base. */
  let sitemapDeclared = 0;
  for (const sitemapUrl of sitemapSources) {
    if (sitemapPages.length >= sitemapParseLimit) break;
    const sitemapRes = await request(sitemapUrl, {
      timeoutMs: Math.min(opts.timeoutMs, 8000),
      observer,
      headers:
        sessionCookies.length > 0 ? { cookie: sessionCookies.join("; ") } : {},
    });
    if (!sitemapRes.ok || !sitemapRes.body) {
      if (sitemapRes.status !== 404)
        onLog(
          "info",
          `Sitemap ${sitemapUrl} answered ${sitemapRes.status ?? "ERR"}; the crawl continues on the link graph.`,
        );
      continue;
    }
    sitemapsRead += 1;
    const entries = parseSitemap(sitemapRes.body, sitemapParseLimit);
    if (isSitemapIndex(sitemapRes.body)) {
      for (const child of entries.slice(0, 4)) {
        if (sitemapPages.length >= sitemapParseLimit) break;
        const childRes = await request(child, {
          timeoutMs: Math.min(opts.timeoutMs, 8000),
          observer,
          headers:
            sessionCookies.length > 0
              ? { cookie: sessionCookies.join("; ") }
              : {},
        });
        if (!childRes.ok || !childRes.body) continue;
        sitemapDeclared += countSitemapEntries(childRes.body);
        sitemapPages.push(...parseSitemap(childRes.body, sitemapParseLimit));
      }
    } else {
      sitemapDeclared += countSitemapEntries(sitemapRes.body);
      sitemapPages.push(...entries);
    }
  }
  if (sitemapPages.length) {
    const seeded = seedFromSitemap(sitemapPages, normalize, robots, {
      seen,
      discovered: discoveredUrls,
      templateCounts,
      queue,
      templateShare: TEMPLATE_SHARE,
      limit: sitemapBudget,
    });
    onLog(
      "info",
      `${sitemapsRead} sitemap(s) read: ${sitemapDeclared} URL(s) declared, ${sitemapPages.length} parsed, ${seeded.seeded} seeded into the crawl (ceiling ${sitemapBudget})${
        seeded.clustered
          ? `, ${seeded.clustered} clustered into templates already covered`
          : ""
      }${seeded.disallowed ? `, ${seeded.disallowed} disallowed by robots.txt` : ""}.`,
    );
  }

  while (
    !opts.signal?.aborted &&
    !budgetExpired() &&
    queue.length &&
    artifacts.length < opts.maxPages
  ) {
    /*
     * Legal priority, applied to the queue before each batch is drawn.
     *
     * This sort used to sit after the loop, where it ordered an already-drained
     * queue and changed nothing — so in practice the crawl followed link order
     * and spent its budget on whatever the navigation bar listed first.
     */
    queue.sort(
      (a, b) =>
        legalRank(new URL(a.url).pathname) -
          legalRank(new URL(b.url).pathname) || a.depth - b.depth,
    );
    const batch: { url: string; depth: number }[] = [];
    while (
      queue.length &&
      batch.length < effectiveConcurrency &&
      artifacts.length + batch.length < opts.maxPages
    ) {
      const next = queue.shift();
      if (!next) break;
      if (seen.has(next.url)) continue;
      seen.add(next.url);
      batch.push(next);
    }
    if (!batch.length) break;

    let batchTimedOut = false;
    const fetched = await mapLimit(
      batch,
      effectiveConcurrency,
      async (item) => {
        if (opts.signal?.aborted || budgetExpired()) return null;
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
          retries: opts.retries ?? config.crawl.requestRetries,
          retryDelayMs: config.crawl.requestRetryDelayMs,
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
        if (res.challenge && !landingChallenge)
          landingChallenge = res.challenge;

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
        let screenshot: CaptureShot | null = null;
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
          // A browser can clear a refusal, not a timeout: paying a 25-second
          // render after a dead connection only made the crawl slower and the
          // worker heavier, and it was what pushed a slow target's audit into
          // the proxy's silence. Only an HTTP answer is worth rescuing.
          res.status !== null &&
          !res.clearedByBrowser &&
          browserEnabled() &&
          !isOriginBrowserBlocked(item.url) &&
          !opts.signal?.aborted &&
          !browserIsBeingRefused() &&
          browserBudget.canStart()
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
            deadlineAt: browserBudget.until,
          });

          // If the challenge did not clear AND nothing has cleared yet, the
          // profile is holding a clearance the target has stopped accepting.
          // Discard it and try once more from nothing - a fresh profile is the
          // state that actually gets through. Once something HAS cleared, the
          // profile is working; a refusal on another host is that host's policy,
          // and throwing away the clearance the rest of the crawl depends on
          // would be trading a known-good state for nothing.
          if (
            !rendered?.ok &&
            !opts.signal?.aborted &&
            !browserHasCleared() &&
            !browserIsBeingRefused() &&
            browserBudget.canRetry()
          ) {
            onLog(
              "info",
              `Browser transport was itself challenged on ${item.url}; discarding the profile and retrying once.`,
            );
            await resetBrowser();
            rendered = await renderPage(item.url, {
              observer,
              signal: opts.signal,
              cookies: sessionCookies,
              deadlineAt: browserBudget.until,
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
          if (res.status === null) batchTimedOut = true;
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
          const reason =
            res.error ?? (res.status ? `HTTP ${res.status}` : "no response");
          onLog(
            "warn",
            `Could not read ${item.url}: ${reason}${res.waf ? ` (${res.waf})` : ""}; recorded as unreachable and the crawl continues.`,
          );
          return null;
        }

        const $ = loadHtml(html);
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
      },
    );
    if (opts.signal?.aborted) break;
    if (batchTimedOut) {
      cleanBatches = 0;
      if (effectiveConcurrency > 1) {
        effectiveConcurrency -= 1;
        onLog(
          "info",
          `Transport timeout in this batch; slowing the crawl to ${effectiveConcurrency} parallel request(s).`,
        );
      }
    } else if (effectiveConcurrency < opts.concurrency) {
      cleanBatches += 1;
      if (cleanBatches >= 2) {
        effectiveConcurrency += 1;
        cleanBatches = 0;
      }
    }

    for (const artifact of fetched) {
      if (!artifact) continue;
      artifacts.push(artifact);
      const head = artifact.$ ? (artifact.$("head").html() ?? "") : "";
      // Filed under the audit it belongs to, and skipped entirely when the
      // operator turned persistence off — a capture is client evidence too.
      const shot = artifact.screenshot ?? null;
      const capture = shot
        ? saveScreenshot(opts.auditId ?? "", records.length, shot.bytes)
        : null;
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
        screenshot: capture,
        // The transport that read the page also painted the picture, so the
        // capture is of the page as served. The dossier reads this to say what
        // the image is evidence of rather than leaving the reader to assume.
        ...(capture && shot
          ? {
              captureSource: "crawl" as const,
              captures: [
                {
                  file: capture,
                  source: "crawl" as const,
                  ...captureRecord(shot),
                },
              ],
            }
          : {}),
        signature: head.replace(/\s+/g, " ").slice(0, 2400),
      });

      if (artifact.depth >= opts.maxDepth) continue;
      const $ = artifact.$;
      if (!$) continue;
      $("a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        const normalized = normalize(href, artifact.url);
        if (!normalized || seen.has(normalized)) return;
        const path = new URL(normalized).pathname;
        // Keep the crawl near substantive pages rather than assets and calendars.
        if (
          /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|css|js|woff2?|xml|json)$/i.test(
            path,
          )
        )
          return;
        // Found, whether or not it is read: coverage counts candidates.
        discoveredUrls.add(normalized);
        const key = templateKey(path);
        const taken = templateCounts.get(key) ?? 0;
        if (taken >= TEMPLATE_SHARE) return;
        templateCounts.set(key, taken + 1);
        queue.push({ url: normalized, depth: artifact.depth + 1 });
      });
    }
  }

  // The page budget is finite, and against a target that rate limits it is
  // scarce. Spending it on /pricing/ while /privacy-policy/ goes unread
  // produces an audit that is confident about the wrong things, so a link
  // naming a statutory obligation is fetched before one that does not — the
  // ordering is applied inside the loop, where it still has a queue to order.
  if (queue.length) {
    onLog(
      "info",
      budgetExpired()
        ? `Crawl time budget of ${Math.round(crawlBudgetMs / 1000)}s reached; ${queue.length} candidate page(s) left uncrawled and the audit continues with the pages already read.`
        : `${queue.length} candidate page(s) left uncrawled at the page limit; coverage is bounded by design.`,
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
    /*
     * What the crawl knew existed, not what it managed to read.
     *
     * This is the denominator the dossier's coverage bar needs. Without it a
     * report can only say "six pages read", which reads as complete or as
     * incomplete depending on who is reading it; with it the reader is told
     * six of forty, and can judge the finding list accordingly.
     */
    discovered: Math.max(
      discoveredUrls.size,
      artifacts.length + queue.length,
      sitemapDeclared,
    ),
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
