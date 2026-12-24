import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
/** Repository root - server/config.ts lives one level below it. */
export const ROOT = path.resolve(here, "..");

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function envBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return !["0", "false", "no", "off"].includes(raw.toLowerCase());
}

/** Parse `Name: value, Name2: value2` into a header map. */
function parsePairs(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const pair of raw.split(",")) {
    const idx = pair.indexOf(":");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim().toLowerCase();
    const value = pair.slice(idx + 1).trim();
    if (key && value) out[key] = value;
  }
  return out;
}

const dataDir = path.resolve(ROOT, process.env.DATA_DIR ?? "./data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const config = {
  port: envInt("PORT", 5181),
  host: process.env.HOST ?? "127.0.0.1",
  dataDir,
  version: "1.0.0",

  crawl: {
    /*
     * Fifteen pages, three levels deep.
     *
     * Six was not a sample, it was the navigation bar: home, pricing, about,
     * contact, privacy, imprint — the same six pages on every site, which is
     * why every audit found the same things. Fifteen is enough to reach the
     * sub-pages a legal notice links to and the checkout flow a shop hides one
     * level down, while staying inside a wall clock a customer will wait for
     * and inside the memory a 2 GB worker has left once Chromium is running.
     * The crawl is politeness-bounded (three at a time, robots honoured, a WAF
     * refusal ends it) and the page budget is a ceiling, not a target: a
     * six-page site still costs six pages.
     */
    maxPages: envInt("CRAWL_MAX_PAGES", 15),
    /**
     * The page budget for the public demo's anonymous scan.
     *
     * A visitor who opens `/demo/` is shown a real audit, so the run has to be
     * real — but it is also unauthenticated and unpaying, and every page costs
     * this host a request to a stranger's server. Three pages is the landing
     * page plus the two documents a notice links to, which is where the
     * findings that matter live, and it keeps one demo behind a fifth of a
     * paid audit's budget. The sitemap is not read on this path at all.
     */
    demoMaxPages: envInt("DEMO_AUDIT_MAX_PAGES", 3),
    /**
     * How many of those pages may come from the sitemap.
     *
     * A sitemap declares the whole public surface, and a shop with a thousand
     * products declares a thousand URLs. Reading the file is one request;
     * seeding every entry into the queue would cost a page each, so the sitemap
     * gets a slice of the same budget instead of a lane of its own. On a
     * thousand-page site the audit reads fifteen pages and its coverage line
     * says fifteen of a thousand — a larger sample is not worth a worker that
     * is still crawling when the next audit arrives.
     */
    sitemapPages: envInt("CRAWL_MAX_SITEMAP_PAGES", 15),
    maxDepth: envInt("CRAWL_MAX_DEPTH", 3),
    timeoutMs: envInt("CRAWL_TIMEOUT_MS", 12_000),
    /**
     * Retries for a page whose connection timed out or failed. A transient
     * timeout on a reused socket or a temporarily throttled origin should cost
     * one short backoff, not a page missing from the sample and an error row on
     * the operator's timeline.
     */
    requestRetries: envInt("CRAWL_REQUEST_RETRIES", 3),
    requestRetryDelayMs: envInt("CRAWL_REQUEST_RETRY_DELAY_MS", 400),
    /**
     * Wall-clock ceiling on the crawl phase. The audit must finish inside the
     * stream's lifetime; a target that stalls every request is recorded as a
     * bounded sample instead of holding the run open until the proxy cuts it.
     */
    crawlBudgetMs: envInt("CRAWL_BUDGET_MS", 120_000),
    concurrency: envInt("CRAWL_CONCURRENCY", 3),
    /**
     * The user agent that identifies us when we are turned away.
     *
     * This is *not* the user agent used to fetch pages. See the note on
     * `browserish` in util/http.ts: sending an honest "this is a bot" string
     * on the first request gets refused outright by every edge that does bot
     * scoring, because a bot-named client with a browser TLS handshake is a
     * contradiction it charges for. A self-describing UA belongs on the retry,
     * where the point is to be caught and identified — not on the request
     * that is supposed to get through.
     *
     * Leaving this undefined is the default, and it means "fetch like a
     * browser, and only say who we are when refused".
     */
    userAgent:
      process.env.REQUEST_USER_AGENT ??
      `AuditForWhat/${"1.0"} (+https://codeforwhat.net/auditor; compliance-audit)`,
    /**
     * Operator-supplied credentials for an authorised audit of a protected
     * target. `CRAWL_EXTRA_COOKIES` accepts a `name=value` pair separated by
     * semicolons, which is how a cf_clearance cookie captured from the
     * operator's own browser session is supplied. Values are never written to
     * the evidence ledger; only the cookie names are.
     */
    extraHeaders: parsePairs(process.env.CRAWL_EXTRA_HEADERS),
    extraCookies: (process.env.CRAWL_EXTRA_COOKIES ?? "")
      .split(";")
      .map((s) => s.trim())
      .filter((s) => /^[^=;]+=[^;]*$/.test(s)),
    /**
     * Use a browser already installed on this host as the transport. This is
     * what clears a managed challenge, and it is also what makes the rendered
     * DOM observable rather than inferred. When no browser is found the fetch
     * transport is used and the audit reports that its coverage is static.
     */
    browser: envBool("CRAWL_BROWSER", true),
    browserTimeoutMs: envInt("BROWSER_TIMEOUT_MS", 25_000),
    /**
     * Wall-clock ceiling on browser renders across one crawl.
     *
     * A target that refuses the browser transport on every page would otherwise
     * spend a full render (and a profile reset) per page and keep the crawl
     * silent for minutes. Once the budget is spent, remaining pages stay on the
     * fetch path and are reported as not retrieved.
     */
    browserBudgetMs: envInt("CRAWL_BROWSER_BUDGET_MS", 45_000),
    viewportWidth: envInt("BROWSER_VIEWPORT_WIDTH", 1440),
    viewportHeight: envInt("BROWSER_VIEWPORT_HEIGHT", 900),
    /**
     * The second viewport the consent probe measures the banner in.
     *
     * A consent interface is a layout, and a layout is not the same on a phone:
     * a decline control can be pushed below the fold or hidden at phone width
     * while the desktop reading calls the two controls equal. 375x812 is the
     * common small-phone viewport, and it is a measurement of the site rather
     * than a device the operator claims to support.
     */
    mobileViewportWidth: envInt("BROWSER_MOBILE_WIDTH", 375),
    mobileViewportHeight: envInt("BROWSER_MOBILE_HEIGHT", 812),
    /**
     * How long each browser-bound measurement may take before the audit gives up
     * on it.
     *
     * Every protocol call already has its own timeout, but they are sequential:
     * a host whose renderer stops answering spends all of them in a row, and the
     * audit then sits silent for minutes — long enough for the proxy in front of
     * the engine to close the stream, which the browser reports as "network
     * error". The ceiling belongs on the phase, not on the call inside it. What
     * could not be measured is reported as not measured, never as a pass.
     */
    consentProbeTimeoutMs: envInt("CONSENT_PROBE_TIMEOUT_MS", 45_000),
    accessibilityScanTimeoutMs: envInt("A11Y_SCAN_TIMEOUT_MS", 120_000),
  },

  /**
   * What the evidence filing does to the evidence.
   *
   * A capture is a photograph of somebody's page, taken while signed in as
   * nobody, and a consent banner or a contact form can put an address, a phone
   * number or an account number into it. `REDACT_CAPTURES=1` blurs those before
   * the bytes are taken, and the record then says so — a dossier whose pictures
   * have been sanitised claims no less than one that also states it.
   *
   * Off by default, because the audit is read by the operator and the person
   * being audited: a blurred picture is weaker evidence of a layout defect than
   * a sharp one, and turning it on is a choice about who else will see the file.
   */
  evidence: {
    redactCaptures: envBool("REDACT_CAPTURES", false),
  },

  /**
   * Where a finished audit tells someone what changed.
   *
   * A scheduled re-run that finds a new tracker is worth a notification only if
   * it reaches the person who can act on it, and this service should not have to
   * hold an SMTP account to say so: a webhook is one POST to an address the
   * operator already controls (a Slack incoming hook, a ticket endpoint, a small
   * relay of their own). Empty means nothing is sent — the diff is still on the
   * record and on the report.
   */
  alerts: {
    webhook: (process.env.ALERT_WEBHOOK_URL ?? "").trim(),
    /** Seconds. A slow endpoint must not hold an audit open. */
    timeoutMs: envInt("ALERT_TIMEOUT_SECONDS", 8) * 1000,
  },

  /**
   * Who may call this API, and from where.
   *
   * `apiToken` empty is the local single-operator case: it works, and
   * `assertSafeBind` keeps it on loopback so it cannot become a public
   * unauthenticated service by accident. `allowedOrigins` is the browser half
   * of the same question — the previous `cors({origin: true})` reflected every
   * caller, which let any page the operator visited read and delete the whole
   * audit store.
   */

  server: {
    apiToken: (process.env.SA_API_TOKEN ?? "").trim(),
    allowedOrigins: (
      process.env.ALLOWED_ORIGINS ??
      "http://127.0.0.1:5180,http://localhost:5180"
    )
      .split(",")
      .map((s) => s.trim().replace(/\/$/, ""))
      .filter(Boolean),
    allowInsecureBind: envBool("SA_ALLOW_INSECURE_BIND", false),
    /** A dossier with captures is a few hundred kilobytes; 12mb is generous
     *  room for one and nothing like room for an unbounded upload. */
    bodyLimit: process.env.SA_BODY_LIMIT ?? "12mb",
    /** Per-caller ceilings, per route, per minute. Zero disables a limit. */
    rateLimit: {
      audits: envInt("RATE_LIMIT_AUDITS", 12),
      deliver: envInt("RATE_LIMIT_DELIVER", 10),
      downloads: envInt("RATE_LIMIT_DOWNLOADS", 30),
      writes: envInt("RATE_LIMIT_WRITES", 60),
      /** The anonymous free check: one outbound fetch per call. */
      precheck: envInt("RATE_LIMIT_PRECHECK", 6),
      /** The public demo's audits: a crawl, not a fetch. The window is ten
       *  minutes (set where the limiter is built), because one audit is dozens
       *  of requests and three of them is a curious visitor, not a farm. */
      demoAudits: envInt("RATE_LIMIT_DEMO_AUDITS", 3),
      /** Public report reads: a share link or an integrity lookup. Generous for
       *  a reader reopening a dossier, tight enough that walking an identifier
       *  one digit at a time is not a strategy. */
      reportReads: envInt("RATE_LIMIT_REPORT_READS", 60),
      /** Stripe sessions per caller per minute. */
      checkout: envInt("RATE_LIMIT_CHECKOUT", 8),
      /** Sign-in codes per caller per minute. Each request can send one mail,
       *  so this is the antispam budget. */
      credits: envInt("RATE_LIMIT_CREDITS", 6),
      /** Balance reads and credit orders. The order path is the one a legitimate
       *  buyer repeats — one audit per site — so its ceiling is a burst guard,
       *  not a mailbox guard. */
      creditOrders: envInt("RATE_LIMIT_CREDIT_ORDERS", 30),
      /** Funnel events per caller per minute; one page view is one event. */
      funnel: envInt("RATE_LIMIT_FUNNEL", 120),
    },
  },

  /**
   * How much crawling this process will do at once.
   *
   * Each audit is its own browser session and its own several thousand
   * requests; three concurrent ones on a laptop is where the machine starts
   * swapping. The queue is what turns "more callers" into "a longer line"
   * instead of "a dead host".
   */
  queue: {
    concurrency: envInt("AUDIT_CONCURRENCY", 2),
    maxQueued: envInt("AUDIT_MAX_QUEUED", 25),
    /**
     * The wall-clock ceiling of one audit stream, whatever it is doing.
     *
     * A last resort, not a target: the phases are bounded individually, and this
     * is what guarantees a caller always receives a verdict rather than a closed
     * connection. Five minutes is longer than any crawl this engine allows and
     * shorter than the proxy in front of it will wait.
     */
    streamDeadlineMs: envInt("AUDIT_STREAM_DEADLINE_MS", 300_000),
  },

  /**
   * How long a finished audit is kept, and how many.
   *
   * The count ceiling alone is a memory bound, not a retention policy: a quiet
   * store keeps a three-year-old record forever, and the product sells
   * compliance to controllers whose own notices must state a storage limit. A
   * non-zero `SA_RETENTION_DAYS` drops records older than that on boot, on save
   * and on the health probe, and the drop is counted in `/api/health` so an
   * operator can see the policy acting. Zero keeps today's behaviour.
   */
  store: {
    maxAudits: envInt("SA_MAX_AUDITS", 500),
    /** Full audits held in memory for repeated reads; the rest are on disk. */
    cacheSize: envInt("SA_CACHE_AUDITS", 8),
    retentionDays: envInt("SA_RETENTION_DAYS", 0),
  },

  /**
   * Who signs the accessibility documents.
   *
   * An accessibility statement is a representation by the operator, and the two
   * fields a reader acts on — a contact for feedback and the enforcement route —
   * cannot be derived from an audit. They are configuration, and when they are
   * empty the generated document says so in the place where they belong rather
   * than omitting the paragraph: a statement without a feedback address is
   * itself non-conformant, and silently leaving the section out would publish
   * the defect as if it were a choice.
   */
  accessibility: {
    organisation: (process.env.A11Y_ORGANISATION ?? "").trim(),
    contactEmail: (process.env.A11Y_CONTACT_EMAIL ?? "").trim(),
    enforcementBody: (process.env.A11Y_ENFORCEMENT_BODY ?? "").trim(),
  },

  geo: {
    providers: (process.env.GEO_PROVIDERS ?? "ipapi.co,ipwho.is,freeipapi.com")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    timeoutMs: envInt("GEO_TIMEOUT_MS", 4000),
  },

  ledger: {
    operatorKey: process.env.OPERATOR_HMAC_KEY ?? "",
    keyFile: path.join(dataDir, "operator.key"),
    /**
     * An RFC 3161 authority, when the operator wants the seal bound to a clock
     * they do not own.
     *
     * The HMAC proves the record has not changed; it cannot prove when it was
     * signed. Empty keeps the audit entirely local — no outbound call, nothing
     * to configure — and the record then says no anchor was requested rather
     * than pretending the seal has one.
     */
    tsaUrl: (process.env.TSA_URL ?? "").trim(),
    tsaTimeoutMs: envInt("TSA_TIMEOUT_MS", 5000),
  },
} as const;

export type AppConfig = typeof config;
/**
 * The operator tokens this deployment configures, in the order they are
 * trusted: `SA_API_TOKEN` first, then anything in `SA_API_TOKENS`.
 *
 * Read from the environment on each call rather than snapshotted into `config`,
 * because three consumers need the same answer and only one of them is the API
 * gate. The buyer-session key and the share-link key derive their material from
 * the *first* token in the list, and a deployment that configures only
 * `SA_API_TOKENS` must not fall through to a per-boot key on either of them —
 * which is what reading `SA_API_TOKEN` alone did, silently, until the next
 * restart took every session and every share link with it.
 */
/**
 * Read-only client tokens, each naming the client it may read.
 *
 * An agency running audits for several clients needs a way to hand one of them
 * their own records without handing them the operator token, which can crawl,
 * delete and mail. The shape is `token:clientId`, comma-separated; a pair with
 * no id is dropped rather than admitted as "every client", because a typo must
 * not widen access.
 */
export function clientTokens(): { token: string; clientId: string }[] {
  return (process.env.SA_CLIENT_TOKENS ?? "")
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .flatMap((pair) => {
      const index = pair.lastIndexOf(":");
      if (index <= 0) return [];
      const token = pair.slice(0, index).trim();
      const clientId = pair.slice(index + 1).trim();
      if (!token || !/^[A-Za-z0-9_-]{1,64}$/.test(clientId)) return [];
      return [{ token, clientId }];
    });
}

export function operatorSecrets(): string[] {
  const primary = (process.env.SA_API_TOKEN ?? "").trim();
  const listed = (process.env.SA_API_TOKENS ?? "")
    .split(",")
    .flatMap((part) => part.split(/\s+/))
    .map((token) => token.trim())
    .filter(Boolean);
  return primary ? [primary, ...listed] : listed;
}
