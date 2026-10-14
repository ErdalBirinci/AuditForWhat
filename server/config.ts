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
    maxPages: envInt("CRAWL_MAX_PAGES", 6),
    maxDepth: envInt("CRAWL_MAX_DEPTH", 2),
    timeoutMs: envInt("CRAWL_TIMEOUT_MS", 12_000),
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
      `CodeforwhatSovereignAuditor/${"1.0"} (+https://codeforwhat.net/auditor; compliance-audit)`,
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
    viewportWidth: envInt("BROWSER_VIEWPORT_WIDTH", 1440),
    viewportHeight: envInt("BROWSER_VIEWPORT_HEIGHT", 900),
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
  },
} as const;

export type AppConfig = typeof config;
