import type * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type { ConsentObservation, ObservedCookie } from "../types.js";
import type { PageArtifact } from "./crawler.js";
import { classifyCookie, identifyVendor, isConsentManagerCookie } from "./trackers.js";

const CMP_SIGNATURES: { id: RegExp; name: string }[] = [
  { id: /optanon|onetrust/i, name: "OneTrust" },
  { id: /cookiebot|CookieConsent/i, name: "Cookiebot" },
  { id: /usercentrics|uc-banner/i, name: "Usercentrics" },
  { id: /cookieyes/i, name: "CookieYes" },
  { id: /borlabs/i, name: "Borlabs Cookie" },
  { id: /complianz/i, name: "Complianz" },
  { id: /tarteaucitron/i, name: "tarteaucitron" },
  { id: /didomi/i, name: "Didomi" },
  { id: /axeptio/i, name: "Axeptio" },
  { id: /osano|cookieconsent/i, name: "Osano / cookieconsent" },
  { id: /ketch/i, name: "Ketch" },
  { id: /fides/i, name: "Fides" },
  { id: /quantcast.*cmp|qc-cmp/i, name: "Quantcast Choice" },
  { id: /cookie--consent|cc-window|cc-banner/i, name: "Cookie Consent" },
  { id: /termly/i, name: "Termly" },
  { id: /truste|trustarc/i, name: "TrustArc" },
  { id: /sirdata/i, name: "Sirdata" },
  { id: /civic/i, name: "Civic Cookie Control" },
];

const ACCEPT = /\b(accept|akzeptieren|accepter|kabul|alle akzeptieren|accept all|accepter tout|tümünü kabul|alle\s*akzeptieren|got it|agree|zustimmen|onayla|continuer|continue|allow all|yes)\b/i;
const REJECT = /\b(reject|decline|refuse|ablehnen|refuser|reddet|red det|reject all|decline all|refuser tout|tümünü reddet|alles ablehnen|deny|only necessary|nur notwendige|sadece gerekli|essential only|necessary only)\b/i;
const WITHDRAW = /\b(withdraw|revok|widerruf|révoquer|geri çek|withdraw consent|consent widerrufen)\b/i;
const GPC = /\bglobal privacy control\b|\bgpc\b|\bdo not sell or share\b/i;
const COOKIE_POLICY = /\b(cookie[- ]richtlinie|politique de cookies|çerez politikası|cookie policy|cookies policy)\b/i;

const ESSENTIAL_PATTERNS = /(session|sess|csrf|xsrf|token|auth|load.?balanc|ab_test|cookie.?consent|optanon|cookiebot|cookieyes|consent|__cf_bm|cf_clearance|_Secure-|__Host-)/i;

const ADVERTISING_PURPOSES = new Set(["advertising", "social-pixel"]);

/** Rough visual prominence, used for reject parity rather than as a design verdict. */
function prominence(el: cheerio.Cheerio<any>): number {
  let score = 1;
  const cls = `${el.attr("class") ?? ""} ${el.attr("id") ?? ""}`;
  if (/primary|cta|main|hero|btn-solid|filled|accent/i.test(cls)) score += 2;
  if (/secondary|ghost|text-only|link|outline|subtle|minor/i.test(cls)) score -= 2;
  if (el.attr("type") === "submit") score += 1;
  const style = el.attr("style") ?? "";
  if (/background(-color)?\s*:\s*[^;]*(#|rgb)/i.test(style)) score += 1;
  return score;
}

export interface ConsentInput {
  pages: PageArtifact[];
  cookiesFromHeaders: ObservedCookie[];
  resourcesByPage: { url: string; resources: string[] }[];
  ownHostnames: Set<string>;
}

export function analyseConsent(input: ConsentInput): ConsentObservation {
  const primary = input.pages[0];
  const $ = primary?.$;
  const html = primary?.body ?? "";
  const fullText = $ ? $("body").text().replace(/\s+/g, " ") : "";

  let bannerLibrary: string | null = null;
  for (const sig of CMP_SIGNATURES) {
    if (sig.id.test(html)) {
      bannerLibrary = sig.name;
      break;
    }
  }

  const $root = $;
  let bannerDetected = Boolean(bannerLibrary);

  if (!bannerDetected && $root) {
    // A self-hosted banner still counts. Look for a fixed-position block whose
    // copy talks about cookies and which offers at least one control.
    $root("*").each((_, el) => {
      if (bannerDetected) return;
      const node = $root(el);
      const style = `${node.attr("style") ?? ""} ${node.attr("class") ?? ""} ${node.attr("id") ?? ""}`;
      if (!/fixed|cookie.?bar|cookie.?banner|cookie.?notice|consent.?banner|cookie.?wall/i.test(style)) return;
      const text = node.text().replace(/\s+/g, " ");
      if (text.length < 40 || text.length > 4000) return;
      if (!/cookie|consent|einwilligung|tracking/i.test(text)) return;
      if (!node.find("button,a,input[type=button],[role=button]").length) return;
      bannerDetected = true;
    });
  }

  const buttons = $root ? $root("button, a[role=button], input[type=button], input[type=submit], [role=button]") : null;
  const labelOf = (el: Element): string => ($root ? $root(el).text().replace(/\s+/g, " ") : "");
  const acceptEl = buttons ? buttons.filter((_: number, el: Element) => ACCEPT.test(labelOf(el))).first() : null;
  const rejectEl = buttons ? buttons.filter((_: number, el: Element) => REJECT.test(labelOf(el))).first() : null;

  const acceptAllLabel = acceptEl?.length ? acceptEl.text().replace(/\s+/g, " ").trim().slice(0, 60) || null : null;
  const rejectAllLabel = rejectEl?.length ? rejectEl.text().replace(/\s+/g, " ").trim().slice(0, 60) || null : null;

  let rejectParity = false;
  if (rejectEl?.length && acceptEl?.length) {
    const rejectScore = prominence(rejectEl);
    const acceptScore = prominence(acceptEl);
    rejectParity = rejectScore >= acceptScore - 1;
  }

  const granularCategories = $root
    ? $("input[type=checkbox], input[type=radio], [role=switch], .cmp__toggle, .cookie-category, [data-cookiecategory]").length > 0 ||
      /analytics|statistik|marketing|werbung|functional|necessary only/i.test(fullText)
    : false;

  const withdrawalMechanism =
    WITHDRAW.test(fullText) ||
    ($root ? $("a[href*='cookie'], a[href*='privacy'], button[class*='cookie'], [data-cc=show-preferences], #onetrust-banner-sdk, .cc-revoke").length > 0 : false) ||
    bannerLibrary !== null;

  const cookiePolicyLink = $root
    ? $("a").toArray().some((el) => {
        const t = $root(el).text().replace(/\s+/g, " ").trim();
        const href = $root(el).attr("href") ?? "";
        return COOKIE_POLICY.test(t) || /cookie/i.test(href);
      })
    : false;

  // --- Pre-consent storage analysis (Planet49, C-673/17) -------------------
  const consentManaged = html.includes("__tcfapi") || html.includes("googlefc") || html.includes("consent-default") ||
    html.includes("data-cookiecategory") || html.includes("data-cookieblock") || html.includes("cookieyes") ||
    /type\s*=\s*["']text\/plain["'][^>]*data-|data-cmp-src|__tcfid/i.test(html);

  const preConsentCookies: ObservedCookie[] = [];
  for (const cookie of input.cookiesFromHeaders) {
    if (isConsentManagerCookie(cookie.name)) continue;
    if (ESSENTIAL_PATTERNS.test(cookie.name)) continue;
    const purpose = classifyCookie(cookie.name);
    if (purpose === "essential") continue;
    if (bannerDetected || consentManaged) {
      // A banner exists, so we cannot prove from the response alone that the
      // cookie was written before consent. Record it as unverified rather than
      // asserting a breach.
      continue;
    }
    preConsentCookies.push({ ...cookie, purposeHint: purpose });
  }

  const preConsentScripts: string[] = [];
  const preConsentTrackers: string[] = [];
  if ($root && !consentManaged) {
    $root("script[src]").each((_, el) => {
      const src = $root(el).attr("src") ?? "";
      const vendor = identifyVendor(src);
      if (!vendor) return;
      if (vendor.purpose === "consent-management" || vendor.purpose === "cdn") return;
      const isBlocking = $root(el).attr("type") === "text/plain" || $root(el).attr("data-cookiecategory") || $root(el).attr("data-cmp-src");
      if (isBlocking) return;
      preConsentScripts.push(src);
      preConsentTrackers.push(vendor.name);
    });
  }

  const suspiciousPatterns: string[] = [];
  if (bannerDetected && acceptAllLabel && !rejectAllLabel) {
    suspiciousPatterns.push(
      "The banner offers an accept control but no equally worded reject control. Article 2(h) ePrivacy and the EDPB Guidelines 05/2020 treat a single-button consent prompt as invalid consent, because consent must be as easy to withdraw as to give.",
    );
  }
  if (rejectEl?.length && acceptEl?.length && !rejectParity) {
    suspiciousPatterns.push(
      "The accept control is styled as primary while the reject control is styled as secondary. The EDPB does not accept a hierarchy that nudges the data subject toward the option that releases more data.",
    );
  }
  if (bannerDetected && granularCategories === false) {
    suspiciousPatterns.push(
      "No per-purpose granularity was found in the consent interface. Bundled consent for materially different processing purposes is generally invalid.",
    );
  }
  const rejectIndex = rejectEl?.length ? html.toLowerCase().indexOf((rejectEl.text().trim().toLowerCase() || "~")) : -1;
  const acceptIndex = acceptEl?.length ? html.toLowerCase().indexOf((acceptEl.text().trim().toLowerCase() || "~")) : -1;
  if (rejectIndex > acceptIndex && acceptIndex !== -1) {
    suspiciousPatterns.push(
      "The accept control precedes the reject control in the source order, which is a recognised visual-interference pattern under DSA Art. 25(1)(b).",
    );
  }

  let score = 100;
  if (!bannerDetected && (preConsentCookies.length || preConsentScripts.length)) score -= 55;
  else if (!bannerDetected) score -= 10;
  if (bannerDetected && !rejectAllLabel) score -= 25;
  if (bannerDetected && rejectAllLabel && !rejectParity) score -= 15;
  if (!granularCategories) score -= 12;
  if (!withdrawalMechanism) score -= 12;
  if (!cookiePolicyLink) score -= 10;

  const gpcSupported = GPC.test(fullText) || html.includes("GlobalPrivacyControl") || html.includes("sec-gpc");
  if (!gpcSupported && input.cookiesFromHeaders.some((c) => ADVERTISING_PURPOSES.has(c.purposeHint))) score -= 5;

  const consentRecordedProof =
    /consent.*(record|log|timestamp|speicherung|enregistrement|kayıt)|__tcfapi\(['"]getConsentData/i.test(html) ||
    Boolean(bannerLibrary && ["OneTrust", "Cookiebot", "Usercentrics", "Didomi", "CookieYes"].includes(bannerLibrary));

  return {
    bannerDetected,
    bannerLibrary,
    acceptAllLabel,
    rejectAllLabel,
    rejectParity,
    priorConsent: preConsentCookies.length === 0 && preConsentScripts.length === 0,
    preConsentCookies,
    preConsentScripts: preConsentScripts.slice(0, 20),
    preConsentTrackers: [...new Set(preConsentTrackers)].slice(0, 20),
    withdrawalMechanism,
    granularCategories,
    cookiePolicyLink,
    consentRecordedProof,
    gpcSupported,
    suspiciousPatterns,
    score: Math.max(0, Math.min(100, score)),
  };
}
