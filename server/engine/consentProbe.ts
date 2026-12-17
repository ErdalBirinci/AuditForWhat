/**
 * What a visitor's browser does before and after consent was given.
 *
 * This exists because of one sentence in the consent engine: a banner is
 * present, therefore it is impossible to prove from the response alone that a
 * cookie was written before consent. That sentence is honest, and it is also
 * the whole question. ePrivacy Article 5(3) and Planet49 turn on *when* the
 * storage happens, so an audit that can only say "a banner exists and some
 * cookies exist" cannot answer the finding it reports.
 *
 * Two passes in a throwaway browser context answer it. The first loads the page
 * untouched and records what runs with no interaction at all. The second
 * dismisses the banner the way a person would, reloads, and records what the
 * fresh visit loads instead. The difference between the two lists is the
 * measured behaviour of the consent gate: requests only in the first list are
 * storage before consent, and requests only in the second are the ones the
 * gate was correctly holding back.
 *
 * The context is isolated, not the shared crawl profile. The crawl profile is
 * deliberately persistent so an edge clearance carries between pages; that is
 * exactly wrong here, where a cookie from any earlier page would be read as
 * the site's own pre-consent behaviour.
 */
import { browserEnabled, withIsolatedPage } from "../util/browser.js";
import { shoot } from "../util/capture.js";
import type { CaptureShot } from "../util/capture.js";
import { config } from "../config.js";
import {
  identifyVendor,
  isConsentManagerCookie,
  classifyCookie,
} from "./trackers.js";

/** What this probe needs of a clickable element, stated structurally. */
type Clickable = { textContent: string | null; click(): void };

/** What the visibility check needs of one: where it was painted. */
type OnScreen = Clickable & {
  getBoundingClientRect(): {
    width: number;
    height: number;
    top: number;
    bottom: number;
  };
};

/** What a granular pass needs of one switch, stated structurally. */
type Switchable = Clickable & {
  checked?: boolean;
  getAttribute(name: string): string | null;
  closest(selector: string): { textContent: string | null } | null;
  parentElement: { textContent: string | null } | null;
};

/* The evaluate() callbacks below are serialised and executed inside the
   browser tab, not in Node. The DOM globals they touch are therefore declared
   here structurally, instead of pulling the whole DOM lib into the server
   build. */
declare const document: {
  documentElement: unknown;
  body: unknown;
  querySelectorAll<E>(selector: string): ArrayLike<E> & Iterable<E>;
};

/**
 * Read the category keys a rendered banner offers.
 *
 * Two readings are layered, because a banner has two ways of naming its
 * purposes: attributes and vendor class names (`data-cookiecategory`,
 * `.ot-cat-header`) that say what a key is, and plain labelled checkboxes whose
 * text says it. The second reading is the risky one — a newsletter opt-in
 * inside a container that merely calls itself a consent form would be read as a
 * marketing key — so both are scoped to containers that talk about cookies, and
 * the engine classifies only the labels it recognises as a category at all.
 *
 * Read without opening anything: the preferences panel of most consent
 * platforms is in the document after load even while it is hidden, and clicking
 * into it would change the state the two passes exist to compare.
 *
 * The callback is deliberately a flat expression that only reads the DOM and
 * pushes strings into an array. Anything named inside it — a helper arrow in a
 * `const`, a nested function — is rewritten by the bundler with its name-keeping
 * helper, and that helper is not defined in the page: the whole scan then throws
 * on the first call and a swallowed error reads exactly like a banner that
 * offers no keys. Normalising and de-duplicating the text happens on this side,
 * where a mistake is visible, rather than inside a function nobody can debug.
 */
async function readBannerCategoryLabels(tab: {
  evaluate<T>(
    fn: (spec: CategoryScanSpec) => T,
    spec: CategoryScanSpec,
  ): Promise<T>;
}): Promise<string[]> {
  const raw = await tab
    .evaluate((spec: CategoryScanSpec) => {
      const panel = new RegExp(spec.panel, "i");
      const out: string[] = [];
      for (const node of document.querySelectorAll<ScanElement>(
        spec.container,
      )) {
        if (out.length >= 120) break;
        // The document itself is not a panel. A page whose `<html>` or `<body>`
        // carries a consent class — mozilla.org does — would otherwise be read
        // as one, and its newsletter opt-in would arrive as a category key.
        if (node === document.documentElement || node === document.body)
          continue;
        const text = node.textContent ?? "";
        // A container holding the whole page is a wrapper, not a panel.
        if (text.length > spec.maxText) continue;
        // A container that never mentions cookies is a form, not a panel.
        if (!panel.test(text.slice(0, 2000))) continue;
        for (const el of node.querySelectorAll<ScanElement>(spec.control)) {
          const label = el.closest("label");
          out.push(
            el.getAttribute("data-cookiecategory") ?? "",
            el.getAttribute("data-cmp-category") ?? "",
            el.getAttribute("data-cookie-category") ?? "",
            el.getAttribute("aria-label") ?? "",
            // The element's own text: a vendor's key is often a span labelled
            // by its contents, with no attribute and no wrapping label at all.
            el.textContent ?? "",
            label ? (label.textContent ?? "") : "",
          );
        }
        for (const el of node.querySelectorAll<ScanElement>(
          "input[type=checkbox], input[type=radio], [role=switch]",
        )) {
          const label = el.closest("label");
          const row = el.parentElement;
          // A row like `<div><input><span>Marketing</span></div>` labels its
          // toggle by proximity, and the parent is the only place that text is.
          // Read only when the parent is small enough to be a row: the parent
          // of a control in a one-line banner is the panel itself, and its text
          // is the whole notice rather than a key.
          const rowText =
            row && row.children.length <= 2 ? (row.textContent ?? "") : "";
          out.push(
            el.getAttribute("aria-label") ?? "",
            label ? (label.textContent ?? "") : "",
            rowText,
          );
        }
      }
      return out;
    }, CATEGORY_SCAN_SPEC)
    // A scan that throws is an absence of keys, and an absence of keys is what
    // a banner with no categories also looks like. The operator's log is the
    // only place the two can be told apart after the fact.
    .catch((error: unknown) => {
      console.error(
        "[consent] category scan failed:",
        error instanceof Error ? error.message : String(error),
      );
      return [];
    });

  const found: string[] = [];
  const seen = new Set<string>();
  for (const value of raw as string[]) {
    const text = value
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s"'`“”‘’]+|[\s"'`“”‘’]+$/g, "")
      .trim()
      .slice(0, 60);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(text);
    if (found.length >= 40) break;
  }
  return found;
}
declare const getComputedStyle: (element: unknown) => {
  visibility: string;
  display: string;
  color: string;
  backgroundColor: string;
  fontSize: string;
  fontWeight: string;
};
declare const innerHeight: number;
import { ACCEPT_LABEL, REJECT } from "./consent.js";
import { CATEGORY_SCAN_SPEC, type CategoryScanSpec } from "./cookieTable.js";

/** What a key scan needs of one node, stated structurally. */
type ScanElement = {
  textContent: string | null;
  getAttribute(name: string): string | null;
  closest(selector: string): ScanElement | null;
  parentElement: (ScanElement & { children: { length: number } }) | null;
  querySelectorAll<E>(selector: string): ArrayLike<E> & Iterable<E>;
};

/** A vendor that exists to serve ads, measure behaviour, or embed a social widget.
 *  Consent-management, CDN and essential assets are excluded: they are the
 *  machinery of the notice itself, not the thing being noticed. */
const NON_ESSENTIAL = new Set([
  "advertising",
  "analytics",
  "social-pixel",
  "functional",
]);

export interface ConsentProbeState {
  cookies: string[];
  requests: string[];
}

export interface ConsentProbeResult {
  /** Whether the probe ran at all. False means no evidence, not clean evidence. */
  ran: boolean;
  /** Why it did not run, when it did not. Reported rather than swallowed. */
  reason: string | null;
  /**
   * The category keys the rendered banner offers, as the interface words them.
   *
   * Null when the probe did not run. An empty list means it ran and the
   * document held no key — which is what a consent platform that builds its
   * preferences panel only when it is opened looks like from here, and why the
   * engine treats an empty list as "not read" rather than as "no keys".
   */
  bannerCategories: string[] | null;
  /**
   * Whether a consent control was painted inside the viewport on the untouched
   * first visit. Null when it could not be measured.
   *
   * This exists to keep the pictures honest. A site can carry a consent
   * manager whose controls live in the DOM but never become visible on this
   * host — geo-gated, or waiting for a trigger — and then the first visit and
   * the post-refusal visit photograph identically. Without this fact the pair
   * would look like a refusal that changed nothing, when the truth is that the
   * interface was never on screen to begin with.
   */
  bannerVisibleBefore: boolean | null;
  before: ConsentProbeState;
  /** Absent when no accept control could be found to dismiss the banner with. */
  after: ConsentProbeState | null;
  dismissedWith: "accept" | null;
  /** Non-essential third-party requests made with no interaction at all. */
  firedBeforeConsent: string[];
  /** Third-party requests that appeared only after consent was given. */
  releasedAfterConsent: string[];
  /** Non-essential cookies present before any interaction. */
  cookiesBeforeConsent: string[];
  /**
   * The refusal pass: a click on the decline control, applied and re-measured
   * on a fresh load. Null when the probe did not run or the site showed no
   * consent interface to refuse.
   */
  reject: RejectProbeResult | null;
  /**
   * The signal pass: a fresh visit that announces the visitor's opt-out with
   * `Sec-GPC: 1` and touches nothing.
   *
   * A site can publish a privacy notice that promises to honour the Global
   * Privacy Control and still release every tracker to a browser that sends it.
   * The only way to tell the two apart is to send the signal and count what
   * fires, which is what this pass does — no click, no banner interaction, just
   * the header every request carries.
   */
  gpc: GpcProbeResult | null;
  /** How the painted accept and decline controls compared. */
  prominence?: ConsentProminence;
  /** The accept, reopen, decline walk. Null when it could not be taken. */
  withdrawal?: WithdrawalProbeResult | null;
  /** The category-off-and-save pass. Null when it could not be run. */
  granular?: GranularProbeResult | null;
  /**
   * The same banner, measured at phone width.
   *
   * Null when the pass did not run at all (no first pass to follow, or no
   * browser); `measured: false` when it ran and the page could not be read. An
   * absent field on a stored record means the engine that wrote it did not look
   * at a second viewport, which is "not measured" and never "identical".
   */
  mobile?: MobileConsentProbe | null;
}

/** What the banner looks like at phone width, without clicking anything. */
export interface MobileConsentProbe {
  width: number;
  height: number;
  measured: boolean;
  /** Whether an accept control was painted inside the phone viewport. */
  bannerVisible: boolean | null;
  accept: ConsentControlMeasure | null;
  reject: ConsentControlMeasure | null;
  parity: ConsentProminence["parity"];
  reason: string | null;
}

export interface GpcProbeResult {
  /** Non-essential third-party requests still made with the signal set. */
  requests: string[];
  /** Non-essential cookies still written with the signal set. */
  cookies: string[];
  /** Why the pass could not run, when it could not. */
  reason: string | null;
}

export interface RejectProbeResult {
  /** Whether a decline control was found and clicked on a fresh visit. */
  clicked: boolean;
  /** The label as the page itself words it, verbatim. */
  label: string | null;
  /** Non-essential third-party requests still made after the refusal. */
  firedAfterReject: string[];
  /**
   * Whether a consent control was still painted inside the viewport after the
   * refusal and the reload. Null when the check could not run.
   *
   * Read against `bannerVisibleBefore`, this is the difference between a
   * refusal that was applied and one that was only recorded: visible before and
   * gone after is an interface honouring the choice, still visible after is the
   * opposite, and never visible in either state is a consent manager that does
   * not paint on this host — a fact about the measurement, not about the site's
   * compliance.
   */
  bannerStillVisible: boolean | null;
  /** Why the decline pass could not run, when it could not. */
  reason: string | null;
}

/** One consent control as the browser painted it. */
export interface ConsentControlMeasure {
  label: string;
  width: number;
  height: number;
  fontSize: number;
  fontWeight: number;
  colour: string;
  background: string;
}

/**
 * Whether the two controls that decide a consent choice were painted with the
 * same emphasis.
 *
 * The EDPB's Guidelines 05/2020 ask for a refusal that is as easy as the
 * acceptance, and the commonest way a site breaks that is not by hiding the
 * control: it is by painting it smaller, grey and to the side while "Accept
 * all" is a filled brand-coloured button. Markup cannot show that, because the
 * classes that say `secondary` are the vendor's private vocabulary. The painted
 * box can.
 *
 * This is a measurement, not a design review: it says the two controls were not
 * presented with equal weight, and leaves the judgement of how far apart is too
 * far to the thresholds below, which are stated so a reader can disagree with
 * them.
 */
export interface ConsentProminence {
  accept: ConsentControlMeasure | null;
  reject: ConsentControlMeasure | null;
  parity: "equal" | "unequal" | "unknown";
}

/**
 * A visit that switches one category off, saves, and counts what still fires.
 *
 * "Granular consent" is only real if the switch does something. A banner that
 * lists Analytics and Marketing with working-looking toggles, then loads the
 * same tags whichever way they are set, has offered the appearance of a choice;
 * the only way to tell is to set them and reload.
 */
export interface GranularProbeResult {
  /** The category rows that were switched off, as the interface worded them. */
  switchedOff: string[];
  /** Whether a save or confirm control was found and pressed afterwards. */
  saved: boolean;
  /** Non-essential third-party requests still made after the choice was saved. */
  firedAfterPartial: string[];
  /** Why the pass could not run, when it could not. */
  reason: string | null;
}

/**
 * Accept, reopen the choice, withdraw it, and count what still fires.
 *
 * Article 7(3) GDPR makes withdrawal as easy as giving consent, and a site can
 * satisfy that on paper — a "Cookie settings" link in the footer — while the
 * withdrawal it leads to changes nothing. This pass is the visitor's walk
 * through that link, not a reading of it.
 */
export interface WithdrawalProbeResult {
  /** Whether a control reopening the consent choice was found and pressed. */
  reopened: boolean;
  /** The control that withdrew consent, as the page worded it. */
  label: string | null;
  /** Non-essential third-party requests still made after the withdrawal. */
  firedAfterWithdrawal: string[];
  /** Why the pass could not run, when it could not. */
  reason: string | null;
}

/** Controls that reopen a consent choice once it has been made. */
const SETTINGS_LABEL =
  /\b(manage|settings|preferences|customi[sz]e|cookie settings|privacy settings|einstellungen|ayarlar|tercihler|paramètres)\b/i;

/** What a granular pass needs of a rendered banner, stated structurally. */
const GRANULAR_SPEC = {
  purpose:
    "advertis|market|analytic|statistic|measurement|functional|preference|social|personaliz",
  essential:
    "necessary|essential|strictly|gerekli|notwendig|nécessaire|obligatoire|zorunlu",
  save: "save|confirm|apply|accept selected|allow selected|save settings|save preferences|kaydet|speichern|enregistrer|onayla",
};

/**
 * Compare two painted controls into equal, unequal, or not measured.
 *
 * Areas within a quarter of each other, type sizes within ten percent, and the
 * same text colour count as equal. The thresholds are deliberately generous:
 * a reject button two pixels shorter than the accept button is not the pattern
 * the guidance describes, and calling it one would fill the report with noise
 * that hides the sites where the difference is a factor of three.
 *
 * One control painted and the other not is `unequal` rather than `unknown`: the
 * visitor is offered an accept button and no refusal, which is the clearest
 * version of the hierarchy.
 */
export function prominenceParity(
  accept: ConsentControlMeasure | null,
  reject: ConsentControlMeasure | null,
): ConsentProminence["parity"] {
  if (!accept && !reject) return "unknown";
  if (!accept || !reject) return "unequal";

  const acceptArea = accept.width * accept.height;
  const rejectArea = reject.width * reject.height;
  if (acceptArea <= 0 || rejectArea <= 0) return "unequal";

  const areaRatio =
    Math.min(acceptArea, rejectArea) / Math.max(acceptArea, rejectArea);
  const fontRatio =
    Math.min(accept.fontSize, reject.fontSize) /
    Math.max(accept.fontSize, reject.fontSize);
  const sameColour =
    accept.colour.trim().toLowerCase() === reject.colour.trim().toLowerCase();

  return areaRatio >= 0.75 && fontRatio >= 0.9 && sameColour
    ? "equal"
    : "unequal";
}

/**
 * Measure the accept and decline controls as they were painted.
 *
 * Only boxes with area on screen are read: a control in the DOM but collapsed,
 * hidden, or waiting in a preferences panel is not what a first visit offers,
 * and counting it would make a banner with no visible refusal look equal.
 * Background is recorded for the reader but not compared — many banners
 * legitimately paint both controls on the same neutral surface, and a
 * difference there is not a hierarchy.
 */
async function measureProminence(tab: {
  evaluate<T>(
    fn: (spec: { accept: string; reject: string }) => T,
    spec: { accept: string; reject: string },
  ): Promise<T>;
}): Promise<{
  accept: ConsentControlMeasure | null;
  reject: ConsentControlMeasure | null;
}> {
  return tab
    .evaluate(
      (spec: { accept: string; reject: string }) => {
        const accept = new RegExp(spec.accept, "i");
        const reject = new RegExp(spec.reject, "i");
        const nodes = [
          ...document.querySelectorAll<OnScreen>(
            "button, a[role=button], input[type=button], [role=button], .cc-btn, .cmp__button",
          ),
        ];
        let acceptMeasure: ConsentControlMeasure | null = null;
        let rejectMeasure: ConsentControlMeasure | null = null;
        for (const el of nodes) {
          if (acceptMeasure && rejectMeasure) break;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden")
            continue;
          const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
          if (!acceptMeasure && accept.test(text)) {
            acceptMeasure = {
              label: text.slice(0, 80),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              fontSize: Math.round(Number.parseFloat(style.fontSize) || 0),
              fontWeight: Number.parseInt(style.fontWeight, 10) || 400,
              colour: style.color,
              background: style.backgroundColor,
            };
          } else if (!rejectMeasure && reject.test(text)) {
            rejectMeasure = {
              label: text.slice(0, 80),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              fontSize: Math.round(Number.parseFloat(style.fontSize) || 0),
              fontWeight: Number.parseInt(style.fontWeight, 10) || 400,
              colour: style.color,
              background: style.backgroundColor,
            };
          }
        }
        return { accept: acceptMeasure, reject: rejectMeasure };
      },
      { accept: ACCEPT_LABEL.source, reject: REJECT.source },
    )
    .catch(() => ({ accept: null, reject: null }));
}

/**
 * Read the state of a rendered tab: its cookies, and every URL it asked for.
 *
 * Both lists are read from the page rather than from the cookie jar so they
 * describe the same moment: a cookie set after the read, or a request issued
 * after it, belongs to neither pass.
 */
async function readState(tab: {
  cookies(): Promise<{ name: string; value: string }[]>;
  evaluate<T>(fn: () => T): Promise<T>;
}): Promise<ConsentProbeState> {
  const cookies = await tab.cookies().catch(() => []);
  const requests = await tab
    .evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => /^https?:/i.test(name)),
    )
    .catch(() => []);
  return {
    cookies: cookies.map((c) => `${c.name}=${c.value}`),
    requests: [...new Set(requests)],
  };
}

/** Settle, rather than wait for network idle: an advertising tag that never
 *  resolves keeps the page busy forever and idle would never arrive. */
async function settle(tab: {
  evaluate<T>(fn: () => T): Promise<T>;
}): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 4000) {
    const pending = await tab
      .evaluate(
        // getEntriesByType is typed as PerformanceEntry, which carries no
        // timing detail: the entry is narrowed structurally to the one field
        // this check needs rather than pulling the DOM lib into the server
        // build.
        () =>
          performance
            .getEntriesByType("resource")
            .filter((entry) => !(entry as { responseEnd?: number }).responseEnd)
            .length,
      )
      .catch(() => 0);
    if (pending === 0) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  // A fixed grace period after the requests drain, so a pixel that fires on a
  // timer rather than on load is still caught.
  await new Promise((resolve) => setTimeout(resolve, 500));
}

/**
 * Whether a consent control matching `pattern` is painted inside the viewport.
 *
 * Being in the DOM is not being on screen. A consent manager can ship its
 * buttons hidden, or paint them below the fold, and a viewport capture then
 * shows a page with no banner at all — which reads as a refusal that was
 * honoured even when no interface was ever visible. Measuring the box is what
 * lets the dossier say which of those it is holding instead of leaving a reader
 * to guess from a picture.
 *
 * Null when the page could not be asked — a tab that closed, a navigation in
 * flight — because an unanswered question is not a negative answer.
 */
async function consentControlOnScreen(
  tab: { evaluate<T>(fn: (pattern: string) => T, pattern: string): Promise<T> },
  pattern: RegExp,
): Promise<boolean | null> {
  return tab
    .evaluate((source: string) => {
      const accept = new RegExp(source, "i");
      const candidates = [
        ...document.querySelectorAll<OnScreen>(
          "button, a[role=button], input[type=button], [role=button], .cc-btn, .cmp__button",
        ),
      ];
      return candidates
        .filter((el) =>
          accept.test((el.textContent ?? "").replace(/\s+/g, " ").trim()),
        )
        .some((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.bottom > 0 &&
            rect.top < innerHeight &&
            style.visibility !== "hidden" &&
            style.display !== "none"
          );
        });
    }, pattern.source)
    .catch(() => null);
}

/**
 * How long a consent interface is given to paint.
 *
 * Not every CMP is in the first paint: a banner injected by a tag manager, a
 * consent platform that fetches its own configuration first, or a main thread
 * busy with the page's own scripts routinely shows up a second or two after the
 * document lands. Reading the viewport the instant the network drains measures
 * the page *before* the interface that is the subject of the measurement, and
 * the dossier then says the visitor met no banner on a site whose banner every
 * visitor meets — the one direction of error that turns a finding into a pass.
 *
 * Both passes wait the same window, because the comparison is only fair if the
 * refusal is given exactly as long to come back as the first visit was given to
 * appear.
 */
const BANNER_WAIT_MS = 6_000;

/**
 * Poll for a painted consent control until it appears or the window closes.
 *
 * Null means the page could not be asked at all — a closed tab, a navigation in
 * flight — which is an unanswered question, not a negative answer. False means
 * it answered, repeatedly, and there was nothing on screen.
 */
async function waitForConsentControl(
  tab: { evaluate<T>(fn: (pattern: string) => T, pattern: string): Promise<T> },
  pattern: RegExp,
): Promise<boolean | null> {
  const started = Date.now();
  let answered = false;
  for (;;) {
    const seen = await consentControlOnScreen(tab, pattern);
    if (seen !== null) {
      answered = true;
      if (seen) return true;
    }
    if (Date.now() - started >= BANNER_WAIT_MS) return answered ? false : null;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/**
 * Load the page twice and record what changed between an untouched visit and
 * one where the banner had been dismissed.
 *
 * Returns `ran: false` rather than throwing when there is no browser on the
 * host, when the page itself could not be loaded, or when nothing usable was
 * found. A probe that could not run is an absence of evidence, and the caller
 * must not read it as either a pass or a failure.
 *
 * `onCapture` receives the page as it was painted at up to two moments. The
 * first is the untouched visit, before the accept control is pressed: a reader
 * who is told that a tag fired before any interaction can look at the state the
 * visitor was in when it fired. The second is after the decline control was
 * pressed and the page reloaded, which is the only picture that answers whether
 * a refusal was applied rather than merely recorded — a banner that is still
 * standing there is the finding, not a rendering fault. Handed out rather than
 * returned, so the bytes never enter the observation the dossier stores, and
 * handed out as a `CaptureShot` rather than as bare bytes so the time, the
 * viewport and the digest travel with them to where the evidence is filed.
 */
/**
 * What the phone-width pass found, compared with the desktop pass.
 *
 * A separate function because it is the part that can be tested without a
 * browser: the probe measures two sets of boxes, and whether the difference
 * between them is a finding is arithmetic over those boxes. The return value
 * names the asymmetry rather than describing it, so the caller writes the
 * sentence and the test asserts the classification.
 *
 * `unknown` is the honest answer whenever either side did not measure. A
 * desktop-only reading cannot be compared to an absent one, and reporting that
 * as "none" would turn an unasked question into a pass.
 */
export function viewportAsymmetry(
  desktop: ConsentProminence | null | undefined,
  mobile: MobileConsentProbe | null | undefined,
  desktopBannerVisible: boolean | null | undefined = null,
): "hidden" | "reject-missing" | "more-unequal" | "none" | "unknown" {
  if (!mobile) return "unknown";
  if (!mobile.measured || mobile.bannerVisible === null) return "unknown";
  if (mobile.bannerVisible === false) {
    // "Hidden on the phone" is a claim about a difference, and a site that
    // painted no banner at either width has not hidden anything. Without a
    // desktop reading of the banner itself the honest answer is `unknown`.
    return desktopBannerVisible === true ? "hidden" : "unknown";
  }
  if (!desktop) return "unknown";
  if (mobile.accept && !mobile.reject) return "reject-missing";
  if (!mobile.accept || !mobile.reject) return "unknown";
  if (desktop.parity === "equal" && mobile.parity === "unequal")
    return "more-unequal";
  return "none";
}

/**
 * The banner as a phone shows it: one fresh load, two boxes, no clicks.
 *
 * Deliberately read-only. The click passes already answer what happens when a
 * control is pressed; this pass answers a different question — whether the
 * control is on the screen at all — and pressing something here would mutate
 * the state it is supposed to describe.
 */
async function probeMobileConsent(
  url: string,
  cookies: string[] | undefined,
  signal?: AbortSignal,
): Promise<MobileConsentProbe> {
  const width = config.crawl.mobileViewportWidth;
  const height = config.crawl.mobileViewportHeight;
  const blank = (
    reason: string | null,
    measured = false,
  ): MobileConsentProbe => ({
    width,
    height,
    measured,
    bannerVisible: null,
    accept: null,
    reject: null,
    parity: "unknown",
    reason,
  });

  if (!browserEnabled()) return blank("no browser is installed on this host");

  return withIsolatedPage(
    async (tab) => {
      tab.setDefaultTimeout(config.crawl.browserTimeoutMs);
      await tab
        .goto(url, {
          waitUntil: "domcontentloaded",
          timeout: config.crawl.browserTimeoutMs,
        })
        .catch(() => null);
      const html = await tab.content().catch(() => "");
      if (html.length === 0)
        return blank("the page produced no document at the phone viewport");

      await settle(tab);
      // Same wait as the desktop pass, so a banner that paints late is measured
      // rather than declared absent at the first second.
      const bannerVisible = await waitForConsentControl(tab, ACCEPT_LABEL);
      const measured = await measureProminence(tab);
      return {
        width,
        height,
        measured: true,
        bannerVisible,
        accept: measured.accept,
        reject: measured.reject,
        parity: prominenceParity(measured.accept, measured.reject),
        reason: null,
      };
    },
    { cookies, url, viewport: { width, height }, signal },
  );
}

export async function probeConsent(
  url: string,
  opts: {
    cookies?: string[];
    onCapture?: (shot: CaptureShot, state: "before" | "after-reject") => void;
    signal?: AbortSignal;
  } = {},
): Promise<ConsentProbeResult> {
  const empty = (): ConsentProbeResult => ({
    ran: false,
    reason: null,
    bannerCategories: null,
    bannerVisibleBefore: null,
    before: { cookies: [], requests: [] },
    after: null,
    dismissedWith: null,
    firedBeforeConsent: [],
    releasedAfterConsent: [],
    cookiesBeforeConsent: [],
    reject: null,
    gpc: null,
    prominence: { accept: null, reject: null, parity: "unknown" },
    withdrawal: null,
    granular: null,
  });

  if (!browserEnabled())
    return { ...empty(), reason: "no browser is installed on this host" };

  try {
    // The isolated context: a first-time visitor, every time. Anything the
    // crawl profile already learned about this host is deliberately excluded.
    const first = await withIsolatedPage(
      async (tab) => {
        tab.setDefaultTimeout(config.crawl.browserTimeoutMs);

        await tab
          .goto(url, {
            waitUntil: "domcontentloaded",
            timeout: config.crawl.browserTimeoutMs,
          })
          .catch(() => null);
        // A page that produced no document at all cannot answer the question.
        const html = await tab.content().catch(() => "");
        if (html.length === 0)
          return {
            ...empty(),
            reason: "the page produced no document in the isolated context",
          };

        await settle(tab);
        // Read before anything is clicked: the keys are part of the state the
        // banner was found in, not of the state the click leaves behind.
        const bannerCategories = await readBannerCategoryLabels(tab);
        const before = await readState(tab);
        // Measured before the capture and before the click: this is the state
        // the picture is about to show. Given the full window to appear, so a
        // banner that paints a second late is measured rather than missed.
        const bannerVisibleBefore = await waitForConsentControl(
          tab,
          ACCEPT_LABEL,
        );
        const measured = await measureProminence(tab);
        const prominence: ConsentProminence = {
          ...measured,
          parity: prominenceParity(measured.accept, measured.reject),
        };

        // The untouched first visit, captured before anything is clicked. This
        // is the banner as a visitor meets it - above the fold or not, with the
        // decline control the markup claims, on the page as rendered.
        if (opts.onCapture) {
          const shot = await shoot(tab);
          if (shot) opts.onCapture(shot, "before");
        }

        // Dismiss the banner the way a person does: by clicking the accept control.
        // No label matching beyond that, because a CMP's own markup is the only
        // reliable description of its own accept button.
        //
        // The pattern is passed in as a string and rebuilt inside the page because
        // the page has none of this module's scope: a regex literal out here would
        // be a second, silently-diverging definition of what "accept" means.
        const clicked = await tab
          .evaluate((pattern: string) => {
            const accept = new RegExp(pattern, "i");
            const candidates = [
              ...document.querySelectorAll<Clickable>(
                "button, a[role=button], input[type=button], [role=button], .cc-btn, .cmp__button",
              ),
            ];
            const target = candidates.find((el) =>
              accept.test((el.textContent ?? "").replace(/\s+/g, " ").trim()),
            );
            if (!target) return false;
            target.click();
            return true;
          }, ACCEPT_LABEL.source)
          .catch(() => false);

        let after: ConsentProbeState | null = null;
        let withdrawal: WithdrawalProbeResult | null = null;
        if (clicked) {
          // A reload, not just a re-read. The question is what a fresh visit loads
          // once consent is recorded, which is the state every returning visitor
          // is in; re-reading the same document would measure a page that has
          // already been mutated by the click.
          await tab
            .goto(url, {
              waitUntil: "domcontentloaded",
              timeout: config.crawl.browserTimeoutMs,
            })
            .catch(() => null);
          await settle(tab);
          after = await readState(tab);

          /* Withdrawal, walked rather than read: a person who accepts and then
             changes their mind has to be able to get back to the choice. The
             static reading calls a "Cookie settings" link a mechanism; this
             presses it, declines again, reloads, and counts what the site
             releases. A mechanism that leads nowhere is the finding, and the
             only way to see that is to follow it. */
          const settingsLabel = await tab
            .evaluate((pattern: string) => {
              const settings = new RegExp(pattern, "i");
              const candidates = [
                ...document.querySelectorAll<OnScreen>(
                  "button, a, [role=button], .cc-btn, .cmp__button, a[href*='cookie'], a[href*='privacy']",
                ),
              ];
              const target = candidates.find((el) => {
                const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
                if (!settings.test(text)) return false;
                const rect = el.getBoundingClientRect();
                const style = getComputedStyle(el);
                return (
                  rect.width > 0 &&
                  rect.height > 0 &&
                  style.display !== "none" &&
                  style.visibility !== "hidden"
                );
              });
              if (!target) return null;
              const text = (target.textContent ?? "")
                .replace(/\s+/g, " ")
                .trim();
              target.click();
              return text.slice(0, 80);
            }, SETTINGS_LABEL.source)
            .catch(() => null);

          if (settingsLabel === null) {
            withdrawal = {
              reopened: false,
              label: null,
              firedAfterWithdrawal: [],
              reason:
                "no control on the page reopened the consent choice after it was given",
            };
          } else {
            await settle(tab);
            const withdrawnWith = await tab
              .evaluate((pattern: string) => {
                const decline = new RegExp(pattern, "i");
                const candidates = [
                  ...document.querySelectorAll<Clickable>(
                    "button, a[role=button], input[type=button], [role=button], .cc-btn, .cmp__button",
                  ),
                ];
                const target = candidates.find((el) =>
                  decline.test(
                    (el.textContent ?? "").replace(/\s+/g, " ").trim(),
                  ),
                );
                if (!target) return null;
                const text = (target.textContent ?? "")
                  .replace(/\s+/g, " ")
                  .trim();
                target.click();
                return text.slice(0, 80);
              }, REJECT.source)
              .catch(() => null);

            if (withdrawnWith === null) {
              withdrawal = {
                reopened: true,
                label: settingsLabel,
                firedAfterWithdrawal: [],
                reason:
                  "the reopened panel offered no control to withdraw consent",
              };
            } else {
              await tab
                .goto(url, {
                  waitUntil: "domcontentloaded",
                  timeout: config.crawl.browserTimeoutMs,
                })
                .catch(() => null);
              await settle(tab);
              const afterWithdrawal = await readState(tab);
              withdrawal = {
                reopened: true,
                label: withdrawnWith,
                firedAfterWithdrawal: nonEssentialRequests(
                  afterWithdrawal.requests,
                ).slice(0, 40),
                reason: null,
              };
            }
          }
        }

        const result: ConsentProbeResult = {
          ...empty(),
          ran: true,
          bannerCategories,
          bannerVisibleBefore,
          before,
          after,
          dismissedWith: clicked ? "accept" : null,
          prominence,
          withdrawal,
          ...diff(before, after),
        };
        return result;
      },
      // The landing page's clearance, so a gated host is measured rather than
      // refused: without it the isolated context meets the challenge page and
      // the probe reports "no banner" for a site whose banner it never saw.
      { cookies: opts.cookies, url, signal: opts.signal },
    );

    /* The refusal pass. The acceptance above says nothing about what a
       visitor who says no gets: a second, separate visit clicks the decline
       control, reloads, and counts what still fires. A second context because
       the first just applied an acceptance, which the second must not
       inherit. Skipped entirely when the first pass could not run — a host
       that produced no document has no interface to refuse either. */
    let reject: RejectProbeResult | null = null;
    if (first.ran) {
      reject = await withIsolatedPage(
        async (tab) => {
          tab.setDefaultTimeout(config.crawl.browserTimeoutMs);
          await tab
            .goto(url, {
              waitUntil: "domcontentloaded",
              timeout: config.crawl.browserTimeoutMs,
            })
            .catch(() => null);
          const html = await tab.content().catch(() => "");
          if (html.length === 0)
            return {
              clicked: false,
              label: null,
              firedAfterReject: [],
              bannerStillVisible: null,
              reason: "the page produced no document in the isolated context",
            };
          await settle(tab);

          // Only a site with a consent interface has something to refuse. A
          // page with no banner at all is not a decline that failed to run,
          // and reporting one would be noise on the majority of the web. The
          // wait is the same one the first pass gets, and it is needed here for
          // the same reason: a banner that arrives late is a banner, and
          // declaring "no interface" at the first second would skip the whole
          // refusal on the sites that paint one slightly after load.
          const hasInterface = await waitForConsentControl(tab, ACCEPT_LABEL);
          if (hasInterface === null)
            return {
              clicked: false,
              label: null,
              firedAfterReject: [],
              bannerStillVisible: null,
              reason: "the page could not be asked whether it showed a banner",
            };
          if (!hasInterface)
            return {
              clicked: false,
              label: null,
              firedAfterReject: [],
              bannerStillVisible: null,
              reason: "no consent interface present",
            };

          const label = await tab
            .evaluate((pattern: string) => {
              const decline = new RegExp(pattern, "i");
              const candidates = [
                ...document.querySelectorAll<Clickable>(
                  "button, a[role=button], input[type=button], [role=button], .cc-btn, .cmp__button",
                ),
              ];
              const target = candidates.find((el) =>
                decline.test(
                  (el.textContent ?? "").replace(/\s+/g, " ").trim(),
                ),
              );
              if (!target) return null;
              const text = (target.textContent ?? "")
                .replace(/\s+/g, " ")
                .trim();
              target.click();
              return text;
            }, REJECT.source)
            .catch(() => null);
          if (label === null)
            return {
              clicked: false,
              label: null,
              firedAfterReject: [],
              bannerStillVisible: null,
              reason: "no clickable decline control on the rendered page",
            };

          // A reload, for the same reason as the acceptance pass: the question
          // is what a fresh visit loads once the refusal is recorded.
          await tab
            .goto(url, {
              waitUntil: "domcontentloaded",
              timeout: config.crawl.browserTimeoutMs,
            })
            .catch(() => null);
          await settle(tab);

          // Was the interface still on screen? Measured beside the picture, so
          // a reader is not asked to infer the answer from two images that may
          // be identical because nothing was ever painted in the viewport. The
          // same window the first visit got: measuring the absence of a banner
          // at the first second would call a slow CMP honoured.
          const bannerStillVisible = await waitForConsentControl(
            tab,
            ACCEPT_LABEL,
          );

          // The refusal, as the reader who made it sees it. Taken before the
          // request list is read so the two describe the same moment: a banner
          // gone and no request released is one finding, a banner still there
          // is another, and the picture is what tells them apart.
          if (opts.onCapture) {
            const shot = await shoot(tab);
            if (shot) opts.onCapture(shot, "after-reject");
          }

          const after = await readState(tab);
          return {
            clicked: true,
            label,
            firedAfterReject: nonEssentialRequests(after.requests),
            bannerStillVisible,
            reason: null,
          };
        },
        { cookies: opts.cookies, url, signal: opts.signal },
      ).catch((err: Error) => ({
        clicked: false,
        label: null,
        firedAfterReject: [],
        bannerStillVisible: null,
        reason: err.message,
      }));
    }

    /* The signal pass. Nothing is clicked and no banner is dismissed: the
       question is what a visit releases when the visitor has already said no in
       the only way a browser can say it without an interface. Skipped when the
       first pass found no document, like the refusal pass, because a host that
       serves nothing has nothing to measure here either. */
    let gpc: GpcProbeResult | null = null;
    if (first.ran) {
      gpc = await withIsolatedPage(
        async (tab) => {
          tab.setDefaultTimeout(config.crawl.browserTimeoutMs);
          // The header is the whole experiment: set on every request the page
          // makes, not only on the document, which is how a real browser that
          // honours the setting sends it.
          await tab.setExtraHTTPHeaders({ "Sec-GPC": "1" });
          await tab
            .goto(url, {
              waitUntil: "domcontentloaded",
              timeout: config.crawl.browserTimeoutMs,
            })
            .catch(() => null);
          const html = await tab.content().catch(() => "");
          if (html.length === 0)
            return {
              requests: [],
              cookies: [],
              reason: "the page produced no document in the isolated context",
            };
          await settle(tab);
          const state = await readState(tab);
          return {
            requests: nonEssentialRequests(state.requests).slice(0, 40),
            cookies: nonEssentialCookies(state.cookies).slice(0, 40),
            reason: null,
          };
        },
        { cookies: opts.cookies, url, signal: opts.signal },
      ).catch((err: Error) => ({
        requests: [],
        cookies: [],
        reason: err.message,
      }));
    }

    /* The granular pass. Everything above measures the two ends of the
       banner: accept everything, refuse everything. Most modern banners offer a
       third answer, and it is the one a careful visitor picks — keep the
       necessary, switch the rest off. Whether that answer is honoured is a
       separate measurement, so it gets a separate visit: a fresh context, the
       non-essential toggles switched off, the choice saved, the page reloaded,
       and the requests counted. A tag that fires after that is a category the
       interface offered but did not enforce. */
    let granular: GranularProbeResult | null = null;
    if (first.ran) {
      granular = await withIsolatedPage(
        async (tab) => {
          tab.setDefaultTimeout(config.crawl.browserTimeoutMs);
          await tab
            .goto(url, {
              waitUntil: "domcontentloaded",
              timeout: config.crawl.browserTimeoutMs,
            })
            .catch(() => null);
          const html = await tab.content().catch(() => "");
          if (html.length === 0)
            return {
              switchedOff: [],
              saved: false,
              firedAfterPartial: [],
              reason: "the page produced no document in the isolated context",
            };
          await settle(tab);

          // Without an interface there is nothing to switch off, and a site
          // with no banner is handled by the passes above rather than here.
          const hasInterface = await waitForConsentControl(tab, ACCEPT_LABEL);
          if (hasInterface === null)
            return {
              switchedOff: [],
              saved: false,
              firedAfterPartial: [],
              reason: "the page could not be asked whether it showed a banner",
            };
          if (!hasInterface)
            return {
              switchedOff: [],
              saved: false,
              firedAfterPartial: [],
              reason: "no consent interface present",
            };

          const applied = await tab
            .evaluate(
              (spec: { purpose: string; essential: string; save: string }) => {
                const purpose = new RegExp(spec.purpose, "i");
                const essential = new RegExp(spec.essential, "i");
                const save = new RegExp(spec.save, "i");
                const switchedOff: string[] = [];
                for (const el of document.querySelectorAll<Switchable>(
                  "input[type=checkbox], [role=switch], button[aria-checked]",
                )) {
                  if (switchedOff.length >= 8) break;
                  const row = el.closest("label") ?? el.parentElement;
                  const text = (row?.textContent ?? "")
                    .replace(/\s+/g, " ")
                    .trim();
                  // A row holding the whole notice is not a category, and a
                  // necessary category is one the site must not let us switch.
                  if (!text || text.length > 160) continue;
                  if (!purpose.test(text) || essential.test(text)) continue;
                  const on =
                    el.checked === true ||
                    el.getAttribute("aria-checked") === "true";
                  if (!on) continue;
                  el.click();
                  switchedOff.push(text.slice(0, 60));
                }
                let saved = false;
                for (const el of document.querySelectorAll<Clickable>(
                  "button, a[role=button], input[type=button], [role=button], .cc-btn, .cmp__button",
                )) {
                  const text = (el.textContent ?? "")
                    .replace(/\s+/g, " ")
                    .trim();
                  if (!save.test(text)) continue;
                  el.click();
                  saved = true;
                  break;
                }
                return { switchedOff, saved };
              },
              GRANULAR_SPEC,
            )
            .catch(() => ({ switchedOff: [] as string[], saved: false }));

          if (applied.switchedOff.length === 0)
            return {
              switchedOff: [],
              saved: false,
              firedAfterPartial: [],
              reason:
                "the rendered interface offered no switchable non-essential category",
            };

          // Reloaded, because the question is what a returning visitor with
          // that choice recorded is served, not what the page does to itself
          // in the seconds after the click.
          await tab
            .goto(url, {
              waitUntil: "domcontentloaded",
              timeout: config.crawl.browserTimeoutMs,
            })
            .catch(() => null);
          await settle(tab);
          const afterPartial = await readState(tab);
          return {
            switchedOff: applied.switchedOff,
            saved: applied.saved,
            firedAfterPartial: nonEssentialRequests(
              afterPartial.requests,
            ).slice(0, 40),
            reason: null,
          };
        },
        { cookies: opts.cookies, url, signal: opts.signal },
      ).catch((err: Error) => ({
        switchedOff: [] as string[],
        saved: false,
        firedAfterPartial: [] as string[],
        reason: err.message,
      }));
    }

    /*
     * The phone-width pass, last and read-only.
     *
     * It loads the page fresh at 375px, measures the two controls and does not
     * click: the first pass already established what the interface does when
     * pressed, and this one answers a layout question about the same banner. A
     * failure here must not cost the passes that did run, so it resolves to
     * "not measured" with its reason rather than throwing.
     */
    const mobile = first.ran
      ? await probeMobileConsent(url, opts.cookies, opts.signal).catch(
          (err) => ({
            width: config.crawl.mobileViewportWidth,
            height: config.crawl.mobileViewportHeight,
            measured: false,
            bannerVisible: null,
            accept: null,
            reject: null,
            parity: "unknown" as const,
            reason: err instanceof Error ? err.message : String(err),
          }),
        )
      : null;

    return { ...first, reject, gpc, granular, mobile };
  } catch (err) {
    // A probe that half-ran is the same as one that did not. Saying so plainly
    // beats a report that quietly assumes a clean result.
    return {
      ...empty(),
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Compare the two passes into the two findings the probe exists to produce.
 *
 * Both lists are restricted to non-essential third parties on both sides. A
 * first-party request released after consent is not a consent finding, and
 * neither is the consent manager's own post-consent script, which would
 * otherwise appear in `releasedAfterConsent` on every banner that works.
 */
/**
 * The requests a reader would call non-essential: vendors that exist to serve
 * ads, measure behaviour, or embed a social widget, plus the names that say so
 * themselves. Consent-management, CDN and essential assets are excluded: they
 * are the machinery of the notice itself.
 *
 * Shared by both passes. The refusal pass asks the same question as the
 * acceptance pass — what a visitor gets — of the opposite button, and a
 * predicate with two opinions would measure two different things.
 */
/**
 * The cookies a reader would call non-essential: everything the consent
 * manager did not write and the classifier does not call essential.
 *
 * Shared by the pre-consent reading and the signal pass, so "a cookie appeared
 * although no consent was given" means the same thing in both.
 */
function nonEssentialCookies(cookies: string[]): string[] {
  return cookies
    .filter((c) => !isConsentManagerCookie(c.split("=")[0] ?? ""))
    .filter((c) => classifyCookie(c.split("=")[0] ?? "") !== "essential");
}

/** The words a URL carries: host labels and path segments.
 *
 *  Not the query string: a campaign parameter or a search term can contain any
 *  word at all, and `?ref=analytics` on a stylesheet says nothing about who
 *  receives the request. */
function urlWords(value: string): string[] {
  let text = value;
  try {
    const parsed = new URL(value);
    text = `${parsed.hostname} ${parsed.pathname}`;
  } catch {
    /* Not a URL on its own: a host or a path is read the same way. */
  }
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
}

/**
 * The words that say what a request is for.
 *
 * Matched whole, because the letters are not the name. The previous test ran a
 * substring regex over the entire URL, so this engine's own bundle
 * `assets/sectors-Dacad9V5.js` matched `ads?` inside its build hash and was
 * reported as advertising requested before consent: a critical GDPR Art. 25 and
 * CIPA section 631 finding against a site that sets no cookie and calls nobody.
 * The deploy gate then refused a release for it, and the audit of that site
 * scored 92 where the same site scored 100 minutes earlier — the only thing
 * that had changed was the hash, and a hash is rebuilt on every release, so the
 * false positive is a class rather than an incident.
 */
const NON_ESSENTIAL_WORDS = new Set([
  "ad",
  "ads",
  "adserver",
  "adserving",
  "analytic",
  "analytics",
  "beacon",
  "clarity",
  "doubleclick",
  "facebook",
  "hotjar",
  "pixel",
  "sentry",
  "telemetry",
  "tiktok",
  "track",
  "tracker",
  "tracking",
  "twitter",
]);

/** A request a reader would call non-essential, by vendor table or by name. */
export function nonEssentialRequests(urls: string[]): string[] {
  const isNonEssential = (u: string): boolean => {
    const vendor = identifyVendor(u);
    if (vendor && NON_ESSENTIAL.has(vendor.purpose)) return true;
    // A vendor the table does not know is not thereby essential. Judge it by
    // the words the URL itself carries, which is what a reader would do.
    return urlWords(u).some((word) => NON_ESSENTIAL_WORDS.has(word));
  };
  return [...new Set(urls)].filter(isNonEssential);
}

function diff(
  before: ConsentProbeState,
  after: ConsentProbeState | null,
): {
  firedBeforeConsent: string[];
  releasedAfterConsent: string[];
  cookiesBeforeConsent: string[];
} {
  // The essential list is a superset test: a request the gate holds back is
  // still a real request, so `after` minus `before` is the honest direction.
  const beforeSet = new Set(before.requests);
  const afterSet = new Set(after?.requests ?? []);
  const released = nonEssentialRequests([...afterSet]).filter(
    (u) => !beforeSet.has(u),
  );
  const fired = nonEssentialRequests(before.requests);

  const cookies = nonEssentialCookies(before.cookies);

  return {
    firedBeforeConsent: fired.slice(0, 40),
    releasedAfterConsent: released.slice(0, 40),
    cookiesBeforeConsent: cookies.slice(0, 40),
  };
}
