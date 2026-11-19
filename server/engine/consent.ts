import type * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type { ConsentObservation, ObservedCookie } from "../types.js";
import type { PageArtifact } from "./crawler.js";
import {
  classifyCookie,
  identifyVendor,
  isConsentManagerCookie,
} from "./trackers.js";
import { viewportAsymmetry, type ConsentProbeResult } from "./consentProbe.js";
import { readMarkupCategoryLabels } from "./cookieTable.js";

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

/**
 * Labels that dismiss a banner in the accepting direction.
 *
 * Exported because two places need to name the same control: the consent
 * engine, reading the markup, and the consent probe, driving the live page. A
 * second copy of this list is a second opinion about what "accept" means, and
 * the two would drift.
 */
export const ACCEPT_LABEL =
  /\b(accept|akzeptieren|accepter|kabul|alle akzeptieren|accept all|accepter tout|tümünü kabul|alle\s*akzeptieren|got it|agree|zustimmen|onayla|continuer|continue|allow all|yes)\b/i;
/**
 * Labels that dismiss a banner in the refusing direction.
 *
 * Exported for the same reason as ACCEPT_LABEL: the live decline pass drives
 * the same control the markup reading finds, and a second copy of what
 * "decline" means is a second opinion that would drift.
 */
export const REJECT =
  /\b(reject|decline|refuse|ablehnen|refuser|reddet|red det|reject all|decline all|refuser tout|tümünü reddet|alles ablehnen|deny|only necessary|nur notwendige|sadece gerekli|essential only|necessary only)\b/i;
const WITHDRAW =
  /\b(withdraw|revok|widerruf|révoquer|geri çek|withdraw consent|consent widerrufen)\b/i;
const GPC = /\bglobal privacy control\b|\bgpc\b|\bdo not sell or share\b/i;
const COOKIE_POLICY =
  /\b(cookie[- ]richtlinie|politique de cookies|çerez politikası|cookie policy|cookies policy)\b/i;

const ESSENTIAL_PATTERNS =
  /(session|sess|csrf|xsrf|token|auth|load.?balanc|ab_test|cookie.?consent|optanon|cookiebot|cookieyes|consent|__cf_bm|cf_clearance|_Secure-|__Host-)/i;

const ADVERTISING_PURPOSES = new Set(["advertising", "social-pixel"]);

/** Rough visual prominence, used for reject parity rather than as a design verdict. */
function prominence(el: cheerio.Cheerio<Element>): number {
  let score = 1;
  const cls = `${el.attr("class") ?? ""} ${el.attr("id") ?? ""}`;
  if (/primary|cta|main|hero|btn-solid|filled|accent/i.test(cls)) score += 2;
  if (/secondary|ghost|text-only|link|outline|subtle|minor/i.test(cls))
    score -= 2;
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
  /**
   * The two-pass measurement, when it ran.
   *
   * `null` is neither a pass nor a failure: it means the probe did not run,
   * and every reading it would have replaced below falls back to the static
   * reading and its hedge.
   */
  probe?: ConsentProbeResult | null;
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
      if (
        !/fixed|cookie.?bar|cookie.?banner|cookie.?notice|consent.?banner|cookie.?wall/i.test(
          style,
        )
      )
        return;
      const text = node.text().replace(/\s+/g, " ");
      if (text.length < 40 || text.length > 4000) return;
      if (!/cookie|consent|einwilligung|tracking/i.test(text)) return;
      if (!node.find("button,a,input[type=button],[role=button]").length)
        return;
      bannerDetected = true;
    });
  }

  const buttons = $root
    ? $root(
        "button, a[role=button], input[type=button], input[type=submit], [role=button]",
      )
    : null;
  const labelOf = (el: Element): string =>
    $root ? $root(el).text().replace(/\s+/g, " ") : "";
  const acceptEl = buttons
    ? buttons
        .filter((_: number, el: Element) => ACCEPT_LABEL.test(labelOf(el)))
        .first()
    : null;
  const rejectEl = buttons
    ? buttons
        .filter((_: number, el: Element) => REJECT.test(labelOf(el)))
        .first()
    : null;

  const acceptAllLabel = acceptEl?.length
    ? acceptEl.text().replace(/\s+/g, " ").trim().slice(0, 60) || null
    : null;
  const rejectAllLabel = rejectEl?.length
    ? rejectEl.text().replace(/\s+/g, " ").trim().slice(0, 60) || null
    : null;

  let rejectParity = false;
  if (rejectEl?.length && acceptEl?.length) {
    const rejectScore = prominence(rejectEl);
    const acceptScore = prominence(acceptEl);
    rejectParity = rejectScore >= acceptScore - 1;
  }

  const granularCategories = $root
    ? $(
        "input[type=checkbox], input[type=radio], [role=switch], .cmp__toggle, .cookie-category, [data-cookiecategory]",
      ).length > 0 ||
      /analytics|statistik|marketing|werbung|functional|necessary only/i.test(
        fullText,
      )
    : false;

  /*
   * The banner's category keys.
   *
   * Read from the rendered interface where the probe ran, because that is the
   * banner a visitor meets, and from the served markup otherwise. The markup
   * read is skipped entirely when the rendered one found keys: it costs a DOM
   * walk and could only add a weaker duplicate of what is already in hand.
   *
   * An empty result is recorded as null rather than as an empty list. A banner
   * with no readable key is not a banner with no categories, and the comparison
   * downstream must say "not measured" instead of holding a site to a list the
   * audit was unable to read.
   */
  const renderedCategories =
    input.probe?.ran === true ? (input.probe.bannerCategories ?? []) : [];
  const markupCategories =
    renderedCategories.length > 0 ? [] : readMarkupCategoryLabels(input.pages);
  const bannerCategories =
    renderedCategories.length > 0 ? renderedCategories : markupCategories;
  const bannerCategoriesSource: "rendered" | "markup" | null =
    renderedCategories.length > 0
      ? "rendered"
      : markupCategories.length > 0
        ? "markup"
        : null;

  const withdrawalMechanism =
    WITHDRAW.test(fullText) ||
    ($root
      ? $(
          "a[href*='cookie'], a[href*='privacy'], button[class*='cookie'], [data-cc=show-preferences], #onetrust-banner-sdk, .cc-revoke",
        ).length > 0
      : false) ||
    bannerLibrary !== null;

  const cookiePolicyLink = $root
    ? $("a")
        .toArray()
        .some((el) => {
          const t = $root(el).text().replace(/\s+/g, " ").trim();
          const href = $root(el).attr("href") ?? "";
          return COOKIE_POLICY.test(t) || /cookie/i.test(href);
        })
    : false;

  // --- Pre-consent storage analysis (Planet49, C-673/17) -------------------
  const consentManaged =
    html.includes("__tcfapi") ||
    html.includes("googlefc") ||
    html.includes("consent-default") ||
    html.includes("data-cookiecategory") ||
    html.includes("data-cookieblock") ||
    html.includes("cookieyes") ||
    /type\s*=\s*["']text\/plain["'][^>]*data-|data-cmp-src|__tcfid/i.test(html);

  const preConsentCookies: ObservedCookie[] = [];

  /**
   * Whether the probe measured storage happening before consent.
   *
   * This is the distinction the whole pre-consent analysis turns on. Without
   * the probe the only honest answer is "unknown": a banner is present, so the
   * response alone cannot order the cookie against the click. With it, the
   * cookie list from an untouched load is the ordering, measured.
   */
  const probeRan = input.probe?.ran === true;
  const provedPreConsentTrackers = probeRan
    ? (input.probe?.firedBeforeConsent ?? [])
    : [];

  for (const cookie of input.cookiesFromHeaders) {
    if (isConsentManagerCookie(cookie.name)) continue;
    if (ESSENTIAL_PATTERNS.test(cookie.name)) continue;
    const purpose = classifyCookie(cookie.name);
    if (purpose === "essential") continue;
    if (bannerDetected || consentManaged) {
      // A banner exists, so a cookie seen in the crawl's headers cannot be
      // placed before or after the click from the response alone. Record it as
      // unverified rather than asserting a breach.
      //
      // The probe is what retires this hedge for the landing page: it saw the
      // untouched load, so the timing there is measured, not inferred. Keep the
      // probe's own list out of this loop - the crawl headers are a broader
      // sample and the probe is deeper; they answer different questions.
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
      if (vendor.purpose === "consent-management" || vendor.purpose === "cdn")
        return;
      const isBlocking =
        $root(el).attr("type") === "text/plain" ||
        $root(el).attr("data-cookiecategory") ||
        $root(el).attr("data-cmp-src");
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
  const rejectIndex = rejectEl?.length
    ? html.toLowerCase().indexOf(rejectEl.text().trim().toLowerCase() || "~")
    : -1;
  const acceptIndex = acceptEl?.length
    ? html.toLowerCase().indexOf(acceptEl.text().trim().toLowerCase() || "~")
    : -1;
  if (rejectIndex > acceptIndex && acceptIndex !== -1) {
    suspiciousPatterns.push(
      "The accept control precedes the reject control in the source order, which is a recognised visual-interference pattern under DSA Art. 25(1)(b).",
    );
  }

  /**
   * The measured pre-consent finding.
   *
   * This is the one result in the whole engine that does not rest on a
   * heuristic about markup. A request that fires in a browser the audit never
   * touched, before any control was pressed, is storage before consent under
   * ePrivacy Article 5(3), and Planet49 holds that pre-ticked-by-default
   * behaviour to be not valid consent. It is reported in the visitor's terms
   * rather than the engine's because the reader has to be able to reproduce it.
   */
  if (probeRan && provedPreConsentTrackers.length > 0) {
    suspiciousPatterns.push(
      `The page made ${provedPreConsentTrackers.length} non-essential third-party request(s) in a browser with no consent interaction at all: ${provedPreConsentTrackers.slice(0, 5).join(", ")}${provedPreConsentTrackers.length > 5 ? " and others" : ""}. Measured over two passes in an isolated browser context - once on an untouched load, once after the banner was dismissed - so the request precedes any click rather than being inferred from source order. Storage before consent is not valid consent under ePrivacy Art. 5(3) and Planet49 C-673/17.`,
    );
  }
  // And the positive half, which matters as much: a gate that held its payload
  // back until consent is the behaviour the regulation is asking for.
  if (probeRan && input.probe?.releasedAfterConsent?.length) {
    suspiciousPatterns.push(
      `${input.probe.releasedAfterConsent.length} third-party request(s) were released only after consent was given, which is the consent gate working as intended. Recorded so the score above is not read as though nothing functioned.`,
    );
  }
  if (!probeRan && input.probe && !input.probe.reason) {
    suspiciousPatterns.push(
      "The pre-consent timing probe could not measure this page, so the timing of the cookies it set is unverified rather than found compliant.",
    );
  }

  /* The refusal pass. The acceptance above says nothing about what a visitor
     who says no gets. The probe clicks decline on a fresh visit and counts
     what still fires — the same question CIPA asks about interception, asked
     of the other button. */
  const decline = input.probe?.reject ?? null;
  const cosmeticDecline =
    decline?.clicked === true && decline.firedAfterReject.length > 0;

  if (cosmeticDecline) {
    suspiciousPatterns.push(
      `The decline control was clicked in a fresh browser visit, labelled "${decline.label}", and after the page reloaded ${decline.firedAfterReject.length} non-essential third-party request(s) still ran: ${decline.firedAfterReject.join(", ")}. A refusal that is recorded and not honoured is not consent — it is consent theatre, and CIPA's interception question turns on the same fact.`,
    );
  } else if (decline?.clicked) {
    suspiciousPatterns.push(
      `After the decline control ("${decline.label}") was clicked and the page reloaded, no non-essential third-party request ran — the gate honours a refusal the way it honours an acceptance. Measured in an isolated browser context, so the list is the site's behaviour rather than the audit's.`,
    );
  }
  if (bannerDetected && decline && !decline.clicked) {
    suspiciousPatterns.push(
      "The live decline pass found no clickable control on the rendered page — the interface's parity could not be exercised by an actual visitor.",
    );
  }

  /* Painted prominence. The markup reading above scores classes; this one
     measured the boxes a visitor's browser actually painted, which is the only
     reading that can tell a reject button painted grey and half-width from one
     styled with a class name the engine does not know. */
  const painted = input.probe?.prominence ?? null;
  if (painted?.parity === "unequal") {
    if (painted.accept && painted.reject) {
      suspiciousPatterns.push(
        `Measured in the rendered banner, the accept control is ${painted.accept.width}x${painted.accept.height}px at ${painted.accept.fontSize}px type and the decline control ${painted.reject.width}x${painted.reject.height}px at ${painted.reject.fontSize}px. Equal prominence is what the EDPB Guidelines 05/2020 ask for; a difference this size is a hierarchy painted rather than written, and a consent given under it is not freely given under Art. 4(11) GDPR.`,
      );
    } else if (painted.accept) {
      suspiciousPatterns.push(
        `The first visit painted an accept control (${painted.accept.width}x${painted.accept.height}px) and no decline control with area on screen. A refusal that exists only in a panel the visitor has to find is not as easy as the acceptance, which is the parity Art. 7(3) GDPR and the EDPB Guidelines 05/2020 require.`,
      );
    }
  } else if (painted?.parity === "equal") {
    suspiciousPatterns.push(
      `Measured in the rendered banner, the accept and decline controls were painted with the same weight (${painted.accept?.width}x${painted.accept?.height}px and ${painted.reject?.width}x${painted.reject?.height}px, same text colour). Recorded so the score is not read as though the interface had been judged on its classes alone.`,
    );
  }

  /*
   * The same banner at phone width.
   *
   * A hierarchy can be a media query: the accept control stays a full-width
   * button while the decline control is moved below the fold, collapsed into a
   * link, or hidden outright. The desktop reading cannot see that, and a report
   * that measured one viewport and spoke for every visitor would be overstating
   * its coverage in exactly the direction the operator is least likely to
   * check.
   */
  const mobile = input.probe?.mobile ?? null;
  const asymmetry = viewportAsymmetry(
    input.probe?.prominence,
    mobile,
    input.probe?.bannerVisibleBefore,
  );
  if (asymmetry === "hidden") {
    suspiciousPatterns.push(
      `Measured at ${mobile?.width}x${mobile?.height}px, the page painted no consent control inside the phone viewport at all, while the desktop pass found one. A refusal route that is not on the screen a phone shows is not as easy as the acceptance, and the parity Art. 7(3) GDPR and the EDPB Guidelines 05/2020 require is a property of every layout the site serves.`,
    );
  } else if (asymmetry === "reject-missing") {
    suspiciousPatterns.push(
      `Measured at ${mobile?.width}x${mobile?.height}px, the banner painted an accept control (${mobile?.accept?.width}x${mobile?.accept?.height}px) and no decline control with area on screen, although the desktop layout offered both. The choice a visitor is given depends on the device they use, which is the visual-interference pattern the EDPB describes in the layout most visitors actually see.`,
    );
  } else if (asymmetry === "more-unequal") {
    suspiciousPatterns.push(
      `At ${mobile?.width}x${mobile?.height}px the accept control is ${mobile?.accept?.width}x${mobile?.accept?.height}px at ${mobile?.accept?.fontSize}px type and the decline control ${mobile?.reject?.width}x${mobile?.reject?.height}px at ${mobile?.reject?.fontSize}px: equal on the desktop layout, a hierarchy on the phone one. The measurement is per viewport, so the difference is recorded rather than averaged away.`,
    );
  } else if (asymmetry === "none") {
    suspiciousPatterns.push(
      `Measured again at ${mobile?.width}x${mobile?.height}px, the banner painted both controls with the same relationship it showed on the desktop (${mobile?.parity}). The layout does not change the choice a phone visitor is offered.`,
    );
  } else if (mobile && !mobile.measured && mobile.reason) {
    suspiciousPatterns.push(
      `The phone-width pass could not measure this page (${mobile.reason}), so the banner's layout at ${mobile.width}x${mobile.height}px is unverified rather than found equal.`,
    );
  }

  /* The granular pass: a category switched off, saved, reloaded, and counted. */
  const granular = input.probe?.granular ?? null;
  if (granular && granular.switchedOff.length > 0) {
    if (granular.firedAfterPartial.length > 0) {
      suspiciousPatterns.push(
        `The rendered banner let ${granular.switchedOff.length} non-essential categor${granular.switchedOff.length === 1 ? "y" : "ies"} be switched off (${granular.switchedOff.slice(0, 4).join("; ")}), and after the choice was saved${granular.saved ? "" : " — no save control was found, so the toggles alone were relied on —"} and the page reloaded, ${granular.firedAfterPartial.length} non-essential third-party request(s) still ran: ${granular.firedAfterPartial.slice(0, 4).join(", ")}${granular.firedAfterPartial.length > 4 ? " and others" : ""}. A category that can be switched off but is not enforced is granularity in appearance only, and consent to the processing behind it was not validly given.`,
      );
    } else {
      suspiciousPatterns.push(
        `The rendered banner offered ${granular.switchedOff.length} non-essential categor${granular.switchedOff.length === 1 ? "y" : "ies"} (${granular.switchedOff.slice(0, 4).join("; ")}); switched off and saved in a fresh browser visit, they released no non-essential request on reload. The granularity the interface offers is enforced.`,
      );
    }
  } else if (granular?.reason) {
    suspiciousPatterns.push(
      `The granular pass could not be exercised: ${granular.reason}. Per-purpose consent is therefore unverified on this record rather than found present or absent.`,
    );
  }

  /* Withdrawal, walked: accept, reopen the choice, decline, reload, count. */
  const withdrawal = input.probe?.withdrawal ?? null;
  if (withdrawal?.reopened && withdrawal.firedAfterWithdrawal.length > 0) {
    suspiciousPatterns.push(
      `A visitor accepted the banner, reopened the choice through the page's own control ("${withdrawal.label}") and declined it; after the reload ${withdrawal.firedAfterWithdrawal.length} non-essential third-party request(s) still ran: ${withdrawal.firedAfterWithdrawal.slice(0, 4).join(", ")}. Art. 7(3) GDPR makes withdrawal as easy as consent, and a withdrawal the site records without honouring is not one.`,
    );
  } else if (withdrawal?.reopened) {
    suspiciousPatterns.push(
      `A visitor accepted the banner, reopened the choice ("${withdrawal.label}") and declined it; after the reload no non-essential third-party request ran. Withdrawal works as the interface promises.`,
    );
  } else if (withdrawal && !withdrawal.reopened && withdrawal.reason) {
    suspiciousPatterns.push(
      `Withdrawal was attempted the way a visitor would: consent was accepted, then the page was searched for a control that reopens the choice. ${withdrawal.reason}. A consent that cannot be taken back through the interface is not as easy to withdraw as to give.`,
    );
  }

  let score = 100;
  if (
    !bannerDetected &&
    (preConsentCookies.length ||
      preConsentScripts.length ||
      provedPreConsentTrackers.length)
  )
    score -= 55;
  else if (!bannerDetected) score -= 10;
  if (bannerDetected && !rejectAllLabel) score -= 25;
  if (bannerDetected && rejectAllLabel && !rejectParity) score -= 15;
  if (!granularCategories) score -= 12;
  if (!withdrawalMechanism) score -= 12;
  if (!cookiePolicyLink) score -= 10;
  // A measured pre-consent transfer is a breach of a prohibition, not a defect
  // in the interface, and the score has to move for it independently of how
  // the banner itself is labelled and styled.
  if (probeRan && provedPreConsentTrackers.length > 0) score -= 20;
  // A decline that is recorded and ignored costs what a missing decline costs:
  // the visitor is given a control whose promise the site does not keep. Not
  // more — the absence is its own harm; a theatre is the same harm with
  // better costumes.
  if (cosmeticDecline) score -= 25;
  // A category offered and not enforced is the same harm one setting at a time.
  if (granular && granular.firedAfterPartial.length > 0) score -= 15;
  // Consent given and then withdrawn, with the site releasing the same payload,
  // costs what an ignored refusal costs: Art. 7(3) makes the two equal.
  if (withdrawal?.reopened && withdrawal.firedAfterWithdrawal.length > 0)
    score -= 20;
  // A control that exists on one layout and not the other is the same harm as
  // a control that was never offered, to the visitors on that layout.
  if (asymmetry === "hidden" || asymmetry === "reject-missing") score -= 15;
  else if (asymmetry === "more-unequal") score -= 10;

  const gpcSupported =
    GPC.test(fullText) ||
    html.includes("GlobalPrivacyControl") ||
    html.includes("sec-gpc");
  if (
    !gpcSupported &&
    input.cookiesFromHeaders.some((c) =>
      ADVERTISING_PURPOSES.has(c.purposeHint),
    )
  )
    score -= 5;

  /* What the signal pass measured, when it ran. A site that writes the promise
     and ignores the header is worse than one that never made the promise: the
     visitor is given a control whose effect the site does not honour. Score is
     only reduced for that contradiction, and only when there was something to
     honour — a site with no non-essential uses is not a violation of anything. */
  const gpcProbe = input.probe?.gpc ?? null;
  const gpcReading = gpcProbe
    ? {
        signalSent: true,
        honored:
          gpcProbe.requests.length === 0 && gpcProbe.cookies.length === 0,
        requests: gpcProbe.requests,
        cookies: gpcProbe.cookies,
        reason: gpcProbe.reason,
      }
    : null;
  const gpcIgnored = Boolean(gpcReading && !gpcReading.honored && gpcSupported);
  if (gpcIgnored) score -= 10;

  const consentRecordedProof =
    /consent.*(record|log|timestamp|speicherung|enregistrement|kayıt)|__tcfapi\(['"]getConsentData/i.test(
      html,
    ) ||
    Boolean(
      bannerLibrary &&
      ["OneTrust", "Cookiebot", "Usercentrics", "Didomi", "CookieYes"].includes(
        bannerLibrary,
      ),
    );

  return {
    bannerDetected,
    bannerLibrary,
    acceptAllLabel,
    rejectAllLabel,
    rejectParity,
    priorConsent:
      preConsentCookies.length === 0 && preConsentScripts.length === 0,
    preConsentCookies,
    preConsentScripts: preConsentScripts.slice(0, 20),
    preConsentTrackers: [...new Set(preConsentTrackers)].slice(0, 20),
    withdrawalMechanism,
    granularCategories,
    bannerCategories: bannerCategories.length > 0 ? bannerCategories : null,
    bannerCategoriesSource,
    cookiePolicyLink,
    consentRecordedProof,
    gpcSupported,
    suspiciousPatterns,
    timing: input.probe
      ? {
          ran: input.probe.ran,
          reason: input.probe.reason,
          firedBeforeConsent: input.probe.firedBeforeConsent,
          releasedAfterConsent: input.probe.releasedAfterConsent,
          dismissedWith: input.probe.dismissedWith,
          bannerVisibleBefore: input.probe.bannerVisibleBefore,
          reject: decline ?? undefined,
          gpc: gpcReading,
          prominence: input.probe.prominence ?? null,
          withdrawal: input.probe.withdrawal ?? null,
          granular: input.probe.granular ?? null,
          mobile: input.probe.mobile ?? null,
        }
      : undefined,
    score: Math.max(0, Math.min(100, score)),
  };
}
