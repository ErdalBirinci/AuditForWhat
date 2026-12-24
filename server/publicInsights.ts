import { appendFileSync, existsSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";
import { loadHtml } from "./util/html.js";
import { listAudits } from "./store.js";
import { request } from "./util/http.js";

/**
 * The free check the sales page offers.
 *
 * It exists because the order form asked for money first and answered the
 * visitor's actual question — "is anything wrong with my site?" — afterwards.
 * One request, one response, and the three claims that response can settle
 * without crawling: the security headers the server sends, the cookies it sets
 * before anybody consented, and whether a privacy notice is linked at all.
 *
 * It is deliberately not a smaller audit. There is no crawl, no consent probe,
 * no ledger, no score — a number would imply the rest of the work happened.
 * The page says so in the same breath, and the checks are named as fragments so
 * nobody mistakes a passing header for a passing audit.
 */
export interface PrecheckCheck {
  id: string;
  ok: boolean;
  /** A fact, not a sentence: numbers and header values translate badly. */
  detail: string;
}

export interface PrecheckReport {
  host: string;
  url: string;
  status: number;
  checks: PrecheckCheck[];
}

/** A CMP announcing itself — by class, id, script or vendor name. */
const CONSENT_MARKER =
  /(cookiebot|onetrust|usercentrics|tarteaucitron|complianz|borlabs|iubenda|cookieyes|osano|klaro|cookie-consent|cookieconsent|consent-banner|cmplz|gdpr-consent|dsgvo-consent)/i;

/** An anchor that is about the privacy notice, in the languages this sells in. */
const PRIVACY_LINK =
  /(privacy|datenschutz|confidentialit|gizlilik|privacidad|privacybeleid|integritetspolicy|privatliv)/i;

/** What the check reads, split out from the fetch so it can be tested without
 *  a network: the parse is the part with the judgement in it, and a test that
 *  had to stand up a server to reach it would be a test of the server. */
export interface PrecheckInput {
  url: string;
  finalUrl: string;
  host: string;
  status: number;
  headers: Record<string, string>;
  setCookies: string[];
  body: string;
}

/** `name=value; Path=/; Domain=x` → the name and whether it names another host. */
export function readCookies(
  lines: string[],
  host: string,
): { names: string[]; thirdParty: number } {
  const names: string[] = [];
  let thirdParty = 0;
  for (const line of lines) {
    const [pair = "", ...attributes] = line.split(";");
    const name = pair.split("=")[0]?.trim() ?? "";
    if (name) names.push(name);
    const domain = attributes
      .map((attribute) => attribute.trim())
      .find((attribute) => /^domain=/i.test(attribute))
      ?.slice(7)
      .replace(/^\./, "")
      .toLowerCase();
    if (domain && !host.endsWith(domain) && !domain.endsWith(host))
      thirdParty += 1;
  }
  return { names, thirdParty };
}

export async function runPrecheck(url: string): Promise<PrecheckReport> {
  const result = await request(url, { timeoutMs: 10_000, maxBytes: 700_000 });
  if (!result.ok) {
    throw new Error(result.error ?? "the target did not answer");
  }

  const host = (() => {
    try {
      return new URL(result.finalUrl || url).hostname;
    } catch {
      return url;
    }
  })();

  return precheckChecks({
    url,
    finalUrl: result.finalUrl || url,
    host,
    status: result.status ?? 0,
    headers: result.headers,
    setCookies: result.setCookies,
    body: result.body,
  });
}

/** The judgement, given one response. */
export function precheckChecks(input: PrecheckInput): PrecheckReport {
  const { headers, host } = input;
  const get = (name: string) => headers[name.toLowerCase()] ?? null;

  const csp = get("content-security-policy");
  const hsts = get("strict-transport-security");
  const xfo = get("x-frame-options");
  const frameAncestors = csp
    ? (/frame-ancestors[^;]*/i.exec(csp)?.[0] ?? null)
    : null;
  const { names, thirdParty } = readCookies(input.setCookies, host);

  const $ = loadHtml(input.body);
  const consent = CONSENT_MARKER.test(input.body);
  const privacy = $("a[href]")
    .toArray()
    .some((element) => {
      const href = $(element).attr("href") ?? "";
      const text = $(element).text();
      return PRIVACY_LINK.test(href) || PRIVACY_LINK.test(text);
    });

  return {
    host,
    url: input.finalUrl || input.url,
    status: input.status,
    checks: [
      {
        id: "csp",
        ok: Boolean(csp),
        detail: csp ? "policy sent" : "no policy",
      },
      {
        id: "hsts",
        ok: Boolean(hsts),
        detail: hsts
          ? (/max-age=\d+/i.exec(hsts)?.[0] ?? "header sent")
          : "no header",
      },
      {
        id: "cookies",
        ok: names.length === 0,
        detail:
          names.length === 0
            ? "0 cookies"
            : `${names.length} ${names.length === 1 ? "cookie" : "cookies"}${thirdParty > 0 ? ` · ${thirdParty} third-party` : ""}`,
      },
      {
        id: "consent",
        ok: consent,
        detail: consent ? "banner in HTML" : "no banner in HTML",
      },
      {
        id: "privacy",
        ok: privacy,
        detail: privacy ? "link in HTML" : "no link in HTML",
      },
      {
        id: "framing",
        ok: Boolean(xfo) || Boolean(frameAncestors),
        detail: xfo
          ? `x-frame-options: ${xfo.toLowerCase()}`
          : frameAncestors
            ? "frame-ancestors"
            : "none",
      },
    ],
  };
}

/* ── What the last dossiers scored ─────────────────────────────────────────
 *
 * The sales page's only social proof, and it is not social: these are the
 * engine's own sealed records, bucketed. Names and targets never leave the
 * store — the caller gets counts, a median and nothing it could turn back into
 * a customer.
 */
export interface ScoreDistribution {
  count: number;
  median: number;
  buckets: { from: number; count: number }[];
}

export function scoreDistribution(): ScoreDistribution {
  return bucketScores(
    listAudits()
      .map((audit) => audit.score)
      .filter((score) => Number.isFinite(score)),
  );
}

/** The bucketing on its own, so it can be tested without a store — and a test
 *  of it must not be the thing that deletes the operator's records. */
export function bucketScores(input: number[]): ScoreDistribution {
  const scores = input.map((score) =>
    Math.min(100, Math.max(0, Math.round(score))),
  );

  /* The last bucket is closed on both ends, or a dossier that scored 100 — the
     best result this product can produce — would be missing from the picture
     that is meant to describe the outcomes. */
  const buckets = [0, 20, 40, 60, 80].map((from) => ({
    from,
    count: scores.filter(
      (score) =>
        score >= from && (from === 80 ? score <= 100 : score < from + 20),
    ).length,
  }));

  if (scores.length === 0) return { count: 0, median: 0, buckets };

  const sorted = [...scores].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);

  return { count: scores.length, median, buckets };
}

/* ── The funnel ────────────────────────────────────────────────────────────
 *
 * Five event names, no identifier, no address, no cookie — so these are counts
 * rather than journeys, which is the most a page may collect while it argues
 * that its customers should collect less. Anything not on the list is dropped
 * rather than written: this file is not a place for a caller to put arbitrary
 * strings.
 */
const FUNNEL_EVENTS = new Set([
  "landing.view",
  "order.view",
  "order.submit",
  "demo.click",
  "precheck.run",
]);

/** 2 MB, then the file rotates once. Four counters do not deserve more room
 *  than that, and a log that grows without a ceiling on a small volume is how
 *  a disk fills up quietly. */
const FUNNEL_MAX_BYTES = 2_000_000;

export function recordFunnelEvent(
  event: unknown,
  file = join(config.dataDir, "funnel.jsonl"),
): boolean {
  if (typeof event !== "string" || !FUNNEL_EVENTS.has(event)) return false;
  try {
    if (existsSync(file) && statSync(file).size > FUNNEL_MAX_BYTES) {
      renameSync(file, `${file}.1`);
    }
    appendFileSync(
      file,
      `${JSON.stringify({ at: new Date().toISOString(), event })}\n`,
    );
    return true;
  } catch {
    // A read-only data directory means the page works and the counts do not.
    return false;
  }
}
