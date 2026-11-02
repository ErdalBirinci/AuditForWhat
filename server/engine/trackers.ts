import type { ObservedCookie, Tracker, TrackerPurpose } from "../types.js";

interface Vendor {
  match: string[] | RegExp;
  name: string;
  purpose: TrackerPurpose;
  category: Tracker["category"];
  /** ISO country code for the vendor's main establishment, used for transfer analysis. */
  country: string | null;
}

/**
 * Vendor knowledge base.
 *
 * `country` is the vendor's corporate establishment, not the country of the
 * edge node that served the request. That distinction is the whole point of
 * the transfer analysis: a request served from a Frankfurt CDN node still
 * exposes data to a controller established elsewhere.
 */
const VENDORS: Vendor[] = [
  {
    match: [
      "google-analytics.com",
      "googletagmanager.com",
      "analytics.google.com",
      "stats.g.doubleclick.net",
    ],
    name: "Google Analytics",
    purpose: "analytics",
    category: "analytics",
    country: "US",
  },
  {
    match: [
      "doubleclick.net",
      "googlesyndication.com",
      "googleadservices.com",
      "adservice.google.com",
      "pagead2.googlesyndication",
    ],
    name: "Google Ads / DoubleClick",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["google.com/recaptcha", "www.google.com/pagead", "apis.google.com"],
    name: "Google reCAPTCHA / APIs",
    purpose: "unknown",
    category: "functional",
    country: "US",
  },
  {
    match: [
      "connect.facebook.net",
      "facebook.com/tr",
      "fbcdn.net",
      "facebook.com/plugins",
    ],
    name: "Meta Pixel",
    purpose: "social-pixel",
    category: "marketing",
    country: "US",
  },
  {
    match: ["analytics.tiktok.com", "tiktok.com/i18n/pixel"],
    name: "TikTok Pixel",
    purpose: "social-pixel",
    category: "marketing",
    country: "US",
  },
  {
    match: ["snap.licdn.com", "linkedin.com/px", "ads.linkedin.com"],
    name: "LinkedIn Insight Tag",
    purpose: "social-pixel",
    category: "marketing",
    country: "US",
  },
  {
    match: [
      "static.ads-twitter.com",
      "analytics.twitter.com",
      "platform.twitter.com",
    ],
    name: "X / Twitter Pixel",
    purpose: "social-pixel",
    category: "marketing",
    country: "US",
  },
  {
    match: ["bat.bing.com", "clarity.ms"],
    name: "Microsoft Clarity / Bing Ads",
    purpose: "session-replay",
    category: "analytics",
    country: "US",
  },
  {
    match: ["hotjar.com", "static.hotjar.com", "script.hotjar.com"],
    name: "Hotjar",
    purpose: "heatmap",
    category: "analytics",
    country: "MT",
  },
  {
    match: ["matomo.cloud", "matomo.cloud", "piwik"],
    name: "Matomo",
    purpose: "analytics",
    category: "analytics",
    country: "FR",
  },
  {
    match: ["plausible.io", "plausible"],
    name: "Plausible",
    purpose: "analytics",
    category: "analytics",
    country: "EE",
  },
  {
    match: ["simpleanalytics"],
    name: "Simple Analytics",
    purpose: "analytics",
    category: "analytics",
    country: "NL",
  },
  {
    match: ["umami"],
    name: "Umami",
    purpose: "analytics",
    category: "analytics",
    country: null,
  },
  {
    match: ["criteo.com", "criteo.net"],
    name: "Criteo",
    purpose: "advertising",
    category: "marketing",
    country: "FR",
  },
  {
    match: ["amazon-adsystem.com", "aax.amazon-adsystem"],
    name: "Amazon Advertising",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["adnxs.com", "candid"],
    name: "Xandr / AppNexus",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["rubiconproject.com", "rubicon"],
    name: "Magnite / Rubicon",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["pubmatic.com"],
    name: "PubMatic",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["openx.net", "openx"],
    name: "OpenX",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["taboola.com", "trc.taboola"],
    name: "Taboola",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["outbrain.com"],
    name: "Outbrain",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["crazyegg.com"],
    name: "Crazy Egg",
    purpose: "heatmap",
    category: "analytics",
    country: "US",
  },
  {
    match: ["fullstory.com"],
    name: "FullStory",
    purpose: "session-replay",
    category: "analytics",
    country: "US",
  },
  {
    match: ["mouseflow.com"],
    name: "Mouseflow",
    purpose: "session-replay",
    category: "analytics",
    country: "DK",
  },
  {
    match: ["clarity.ms"],
    name: "Microsoft Clarity",
    purpose: "session-replay",
    category: "analytics",
    country: "US",
  },
  {
    match: ["mixpanel.com"],
    name: "Mixpanel",
    purpose: "analytics",
    category: "analytics",
    country: "US",
  },
  {
    match: ["amplitude.com", "cdn.amplitude.com"],
    name: "Amplitude",
    purpose: "analytics",
    category: "analytics",
    country: "US",
  },
  {
    match: ["segment.com", "segment.io"],
    name: "Segment",
    purpose: "tag-manager",
    category: "analytics",
    country: "US",
  },
  {
    match: ["tealiumiq.com", "tags.tiqcdn.com"],
    name: "Tealium",
    purpose: "tag-manager",
    category: "analytics",
    country: "US",
  },
  {
    match: ["ensighten.com"],
    name: "Ensighten",
    purpose: "tag-manager",
    category: "analytics",
    country: "US",
  },
  {
    match: ["intercom.io", "intercomcdn.com"],
    name: "Intercom",
    purpose: "support-widget",
    category: "functional",
    country: "US",
  },
  {
    match: ["zendesk.com", "zdassets.com", "zendesk"],
    name: "Zendesk",
    purpose: "support-widget",
    category: "functional",
    country: "US",
  },
  {
    match: ["drift.com"],
    name: "Drift",
    purpose: "support-widget",
    category: "marketing",
    country: "US",
  },
  {
    match: ["tidio.co"],
    name: "Tidio",
    purpose: "support-widget",
    category: "functional",
    country: "PL",
  },
  {
    match: ["tawk.to"],
    name: "Tawk.to",
    purpose: "support-widget",
    category: "functional",
    country: "US",
  },
  {
    match: ["chatwoot"],
    name: "Chatwoot",
    purpose: "support-widget",
    category: "functional",
    country: "IN",
  },
  {
    match: ["crisp.chat"],
    name: "Crisp",
    purpose: "support-widget",
    category: "functional",
    country: "FR",
  },
  {
    match: ["livechatinc.com", "livechat"],
    name: "LiveChat",
    purpose: "support-widget",
    category: "functional",
    country: "US",
  },
  {
    match: ["onesignal.com"],
    name: "OneSignal",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["yandex.ru", "yandex.com", "mc.yandex"],
    name: "Yandex Metrica",
    purpose: "analytics",
    category: "analytics",
    country: "RU",
  },
  {
    match: ["baidu.com", "hm.baidu.com"],
    name: "Baidu Tongji",
    purpose: "analytics",
    category: "analytics",
    country: "CN",
  },
  {
    match: ["scorecardresearch.com"],
    name: "ScorecardResearch",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["quantserve.com"],
    name: "Quantcast",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["adsrvr.org"],
    name: "The Trade Desk",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["doubleverify.com"],
    name: "DoubleVerify",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["moatads.com"],
    name: "Oracle Moat",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["optimizely.com"],
    name: "Optimizely",
    purpose: "analytics",
    category: "functional",
    country: "US",
  },
  {
    match: ["vwo.com"],
    name: "VWO",
    purpose: "analytics",
    category: "functional",
    country: "IN",
  },
  {
    match: ["abtasty.com"],
    name: "AB Tasty",
    purpose: "analytics",
    category: "functional",
    country: "FR",
  },
  {
    match: ["cookiebot.com", "cookiebot"],
    name: "Cookiebot",
    purpose: "consent-management",
    category: "essential",
    country: "DK",
  },
  {
    match: ["cookielaw.org", "onetrust.com", "optanon"],
    name: "OneTrust",
    purpose: "consent-management",
    category: "essential",
    country: "US",
  },
  {
    match: ["usercentrics.eu", "usercentrics"],
    name: "Usercentrics",
    purpose: "consent-management",
    category: "essential",
    country: "DE",
  },
  {
    match: ["consentmanager.net"],
    name: "consentmanager.net",
    purpose: "consent-management",
    category: "essential",
    country: "AT",
  },
  {
    match: ["didomi.io"],
    name: "Didomi",
    purpose: "consent-management",
    category: "essential",
    country: "FR",
  },
  {
    match: ["axeptio.eu"],
    name: "Axeptio",
    purpose: "consent-management",
    category: "essential",
    country: "FR",
  },
  {
    match: ["borlabs-cookie"],
    name: "Borlabs Cookie",
    purpose: "consent-management",
    category: "essential",
    country: "DE",
  },
  {
    match: ["complianz"],
    name: "Complianz",
    purpose: "consent-management",
    category: "essential",
    country: "NL",
  },
  {
    match: ["osano.com"],
    name: "Osano",
    purpose: "consent-management",
    category: "essential",
    country: "US",
  },
  {
    match: ["cdn.cookielaw.org"],
    name: "OneTrust",
    purpose: "consent-management",
    category: "essential",
    country: "US",
  },
  {
    match: [
      "typekit.net",
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "use.typekit",
    ],
    name: "Font CDN",
    purpose: "cdn",
    category: "essential",
    country: "US",
  },
  {
    match: ["jsdelivr.net", "cdnjs.cloudflare.com", "unpkg.com", "cdnjs"],
    name: "Script CDN",
    purpose: "cdn",
    category: "essential",
    country: "US",
  },
  {
    match: ["cloudflare.com", "cdn-cgi/trace"],
    name: "Cloudflare",
    purpose: "cdn",
    category: "essential",
    country: "US",
  },
  {
    match: ["vitals.vercel-insights.com", "vercel"],
    name: "Vercel Speed Insights",
    purpose: "analytics",
    category: "analytics",
    country: "US",
  },
  {
    match: ["sentry.io", "browser.sentry-cdn.com"],
    name: "Sentry",
    purpose: "analytics",
    category: "functional",
    country: "US",
  },
  {
    match: ["newrelic.com", "nr-data.net"],
    name: "New Relic Browser",
    purpose: "analytics",
    category: "analytics",
    country: "US",
  },
  {
    match: ["datadoghq.com", "datadoghq-browser-agent"],
    name: "Datadog RUM",
    purpose: "analytics",
    category: "analytics",
    country: "US",
  },
  {
    match: ["pusher.com", "braze.com", "appboy.com"],
    name: "Braze / Pusher",
    purpose: "advertising",
    category: "marketing",
    country: "US",
  },
  {
    match: ["paypal.com", "braintreegateway.com", "stripe.com", "mollie.com"],
    name: "Payment processor",
    purpose: "cdn",
    category: "essential",
    country: "US",
  },
];

export function identifyVendor(resourceUrl: string): Vendor | null {
  const lower = resourceUrl.toLowerCase();
  let fallback: Vendor | null = null;
  for (const vendor of VENDORS) {
    const patterns: (string | RegExp)[] = Array.isArray(vendor.match)
      ? vendor.match
      : [vendor.match];
    for (const m of patterns) {
      if (typeof m === "string") {
        if (lower.includes(m.toLowerCase())) {
          // Consent managers and CDNs are the generic matches; prefer a more
          // specific vendor when both would apply.
          if (
            vendor.purpose === "consent-management" ||
            vendor.purpose === "cdn"
          )
            fallback ??= vendor;
          else return vendor;
        }
      } else if (m.test(lower)) {
        return vendor;
      }
    }
  }
  return fallback;
}

export function registrableDomain(hostname: string): string {
  const parts = hostname
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".");
  if (parts.length <= 2) return parts.join(".");
  const suffixTwo = new Set([
    "co.uk",
    "com.tr",
    "com.br",
    "co.jp",
    "com.au",
    "co.in",
    "com.sg",
    "co.nz",
    "org.uk",
    "gov.uk",
  ]);
  const lastTwo = parts.slice(-2).join(".");
  return suffixTwo.has(lastTwo) ? parts.slice(-3).join(".") : lastTwo;
}

const COOKIE_PURPOSE: Record<string, TrackerPurpose> = {
  _ga: "analytics",
  _gid: "analytics",
  _gat: "analytics",
  __utma: "analytics",
  __utmb: "analytics",
  __utmc: "analytics",
  __utmz: "analytics",
  _pk_id: "analytics",
  _pk_ses: "analytics",
  plausible: "analytics",
  _clck: "analytics",
  _clsk: "analytics",
  _fbp: "advertising",
  _fbc: "advertising",
  fr: "advertising",
  _gcl_au: "advertising",
  _gcl_aw: "advertising",
  _gac: "advertising",
  IDE: "advertising",
  test_cookie: "advertising",
  NID: "advertising",
  DSID: "advertising",
  receive_cookie_deprecation: "advertising",
  "__Host-nc": "consent-management",
  OptanonConsent: "consent-management",
  OptanonAlertBoxClosed: "consent-management",
  CookieConsent: "consent-management",
  cookieyes: "consent-management",
  __cm: "consent-management",
  euconsent: "consent-management",
  consentuuid: "consent-management",
  _sessionid: "essential",
  PHPSESSID: "essential",
  JSESSIONID: "essential",
  csrftoken: "essential",
  "XSRF-TOKEN": "essential",
};

export function classifyCookie(name: string): TrackerPurpose {
  const direct = COOKIE_PURPOSE[name];
  if (direct) return direct;
  const lower = name.toLowerCase();
  for (const [needle, purpose] of Object.entries(COOKIE_PURPOSE)) {
    if (lower.includes(needle.toLowerCase().replace(/^_/, ""))) return purpose;
  }
  if (lower.startsWith("_ga")) return "analytics";
  if (lower.startsWith("__utm")) return "analytics";
  if (
    lower.includes("consent") ||
    lower.includes("optanon") ||
    lower.includes("cookiebot")
  )
    return "consent-management";
  if (
    lower.includes("sess") ||
    lower.includes("token") ||
    lower.includes("csrf") ||
    lower.includes("auth")
  )
    return "essential";
  return "unknown";
}

const CONSENT_NAMES =
  /^(OptanonConsent|OptanonAlertBoxClosed|CookieConsent|cookieyes-consent|__cm?.*|consentuuid|euconsent-v2|sp_tldc|__Host-nc|CookieYes|borlabs-cookie|complianz_.*|cmapi.*|cmp.*consent.*|usercentrics.*)$/i;

export function parseSetCookie(headerLines: string[]): ObservedCookie[] {
  return headerLines.map((raw) => {
    const [pair, ...attrs] = raw.split(";").map((s) => s.trim());
    const eq = pair?.indexOf("=") ?? -1;
    const name = eq > 0 ? (pair as string).slice(0, eq) : (pair ?? "");
    const attrMap: Record<string, string> = {};
    for (const attr of attrs) {
      const i = attr.indexOf("=");
      const key = (i === -1 ? attr : attr.slice(0, i)).trim().toLowerCase();
      attrMap[key] = i === -1 ? "" : attr.slice(i + 1).trim();
    }
    const maxAge = attrMap["max-age"]
      ? Number.parseInt(attrMap["max-age"], 10)
      : null;
    return {
      name,
      firstParty: false,
      secure: "secure" in attrMap,
      httpOnly: "httponly" in attrMap,
      sameSite: attrMap["samesite"] ?? null,
      session: !attrMap["max-age"] && !attrMap["expires"],
      maxAgeSeconds: Number.isFinite(maxAge as number) ? maxAge : null,
      source: "header" as const,
      purposeHint: classifyCookie(name),
    };
  });
}

/**
 * Aggregate every script, pixel, iframe and stylesheet referenced by the crawl
 * into a third-party inventory with a transfer-risk reading.
 *
 * `euEstablished` is the hosting region, so a vendor can be flagged as a
 * Chapter V transfer surface when the service itself sits in the Union.
 */
export function buildTrackerInventory(
  pageResources: { url: string; resources: string[]; requests?: string[] }[],
  ownHostnames: Set<string>,
  euEstablished: boolean,
): Tracker[] {
  const byResource = new Map<string, Tracker>();
  const pagesSeen = new Map<string, Set<string>>();
  const NON_EU = new Set([
    "US",
    "CN",
    "RU",
    "IN",
    "JP",
    "KR",
    "SG",
    "AU",
    "CA",
    "BR",
    "IL",
    "AE",
    "TR",
  ]);

  for (const page of pageResources) {
    // What this page's browser actually requested, as distinct from what its
    // markup declared. A URL absent from both lists is a URL nothing observed.
    const observed = new Set(page.requests ?? []);
    // The union, so a URL the page asked for but never declared is still
    // counted. Whether each one was observed is then decided per URL, which is
    // the only place that distinction is true.
    const candidates = [
      ...new Set([...page.resources, ...(page.requests ?? [])]),
    ];
    for (const resource of candidates) {
      let host: string;
      try {
        host = new URL(resource).hostname.toLowerCase();
      } catch {
        continue;
      }
      const firstParty =
        ownHostnames.has(host) ||
        [...ownHostnames].some((h) => host.endsWith(`.${h}`));
      // A first-party resource is not third-party telemetry. Including it would
      // inflate the vendor count and bury the transfers that actually matter.
      if (firstParty) continue;
      const vendor = identifyVendor(resource);
      const key = `${vendor?.name ?? host}|${host}`;
      const existing = byResource.get(key);
      if (existing) {
        existing.count += 1;
        // A second reference on a page already counted still upgrades the
        // evidence: it means the runtime log saw this vendor too.
        if (observed.has(resource)) existing.runtime = true;
        pagesSeen.set(key, (pagesSeen.get(key) ?? new Set()).add(page.url));
        continue;
      }
      const pages = new Set([page.url]);
      const purpose: TrackerPurpose = vendor?.purpose ?? "unknown";
      const category: Tracker["category"] =
        vendor?.category ?? (firstParty ? "essential" : "unknown");
      pagesSeen.set(key, pages);
      byResource.set(key, {
        name: vendor?.name ?? host,
        domain: host,
        resource,
        purpose,
        category,
        count: 1,
        pages: 1,
        countryHint: vendor?.country ?? null,
        transfersOutsideEu:
          euEstablished &&
          Boolean(vendor?.country && NON_EU.has(vendor.country)),
        runtime: observed.has(resource),
        // Whether a script tag carried an integrity attribute is not currently
        // threaded through the resource collector, so this stays false rather
        // than asserting a value the audit did not measure.
        sri: false,
      });
    }
  }

  const trackers = [...byResource.entries()].map(([key, tracker]) => ({
    tracker,
    pages: pagesSeen.get(key),
  }));
  for (const entry of trackers)
    entry.tracker.pages = entry.pages?.size ?? entry.tracker.pages;

  return trackers
    .map((entry) => entry.tracker)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function isConsentManagerCookie(name: string): boolean {
  return CONSENT_NAMES.test(name);
}

export { VENDORS as TRACKER_VENDORS };
export { COOKIE_PURPOSE as COOKIE_PURPOSE_HINTS };
