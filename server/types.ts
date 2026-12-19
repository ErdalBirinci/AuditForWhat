/**
 * Domain model for the AuditForWhat.
 *
 * The engine produces these shapes and the UI consumes them verbatim, so this
 * file is the contract for the whole application.
 */

import type { ServiceSurface } from "./engine/serviceSurface.js";
import type { Sector } from "../src/shared/sectors.js";

export type Severity = "critical" | "high" | "medium" | "low" | "info";

/** `na` means the control is outside territorial scope, not untested. */
export type Verdict = "pass" | "fail" | "warn" | "unknown" | "na";

export type Confidence = "high" | "medium" | "low";

export type FrameworkId =
  | "gdpr"
  | "eprivacy"
  | "eaa"
  | "dsa"
  | "aiact"
  | "nis2"
  | "ddg"
  | "ccpa"
  | "ada"
  | "ftc"
  | "ukgdpr"
  | "pecr"
  | "lgpd"
  | "apac"
  | "cra"
  | "ucpd"
  | "pipeda"
  | "fadp"
  | "auapp"
  | "popia"
  | "pipl"
  | "usstate"
  | "coppa"
  | "vppa"
  | "kvkk"
  | "dpdp"
  | "appi"
  | "pipa"
  | "ispl"
  | "gccpdpl"
  | "ndpa"
  | "mx"
  | "ar"
  | "co"
  | "cipa"
  | "usai"
  | "mhmda"
  | "hipaa"
  | "pci"
  | "ussec"
  | "usmarketing"
  | "tr5651"
  | "apac2"
  | "law25"
  | "casl"
  | "aoda"
  | "osa"
  | "cn2"
  | "in2"
  | "africa2"
  | "latam2"
  | "a11ynat"
  | "eufin"
  | "tcf"
  | "std"
  | "dma"
  | "dataact"
  | "pld"
  | "gpsr"
  | "crd"
  | "aihr"
  | "usfederal"
  | "stateaires"
  | "marcocivil"
  | "ausspam"
  | "jptele"
  | "krnet"
  | "difc"
  | "cnad"
  | "initact"
  | "aida"
  | "asia3"
  | "africa3"
  | "latam3"
  | "ussec2"
  | "iso2"
  | "tcfpol"
  | "aistd"
  | "biometric"
  | "psbar"
  | "tretk"
  | "dga";

export type LegalFamily =
  | "EU"
  | "DE"
  | "US"
  | "UK"
  | "BR"
  | "APAC"
  | "CA"
  | "CH"
  | "AU"
  | "ZA"
  | "CN"
  | "TR"
  | "MEA"
  | "LATAM"
  | "GLOBAL";

export type Region =
  | "EU"
  | "DE"
  | "UK"
  | "US"
  | "BR"
  | "APAC"
  | "CA"
  | "CH"
  | "AU"
  | "ZA"
  | "CN"
  | "TR"
  | "MEA"
  | "LATAM"
  | "GLOBAL"
  | "UNKNOWN";

export interface FrameworkDef {
  id: FrameworkId;
  name: string;
  short: string;
  family: LegalFamily;
  citation: string;
  /** Region whose establishment triggers the presumption of applicability. */
  homeRegions: Region[];
  regulator: string;
  maxPenalty: string;
}

export interface ControlDef {
  id: string;
  framework: FrameworkId;
  article: string;
  title: string;
  severity: Severity;
  /** True when static analysis cannot decide it and an auditor must test by hand. */
  manualOnly?: boolean;
}

export interface Finding {
  id: string;
  framework: FrameworkId;
  article: string;
  title: string;
  verdict: Verdict;
  severity: Severity;
  confidence: Confidence;
  evidence: string[];
  detail: string;
  remediation: string;
  manualOnly?: boolean;
}

/**
 * What an operator decided about a finding.
 *
 * A finding is a control's verdict at one moment; a decision is what a person
 * did about it afterwards, and the two have different lifetimes — which is why
 * a decision lives beside the audit rather than inside it, and why `open` is
 * the absence of one. See server/triage.ts.
 */
export type TriageState = "open" | "accepted" | "fixed" | "false-positive";

export interface TriageEntry {
  findingId: string;
  state: TriageState;
  owner: string | null;
  /** YYYY-MM-DD, the shape an input[type=date] sends. */
  dueDate: string | null;
  note: string | null;
  updatedAt: string;
}

/**
 * What an auditor decided about a control the crawl cannot decide.
 *
 * Kept apart from `Finding` because the two have different authors and
 * different lifetimes: a finding is what the engine measured at one moment, an
 * attestation is what a person tested afterwards. Merging them would put a
 * human's assertion inside a number the engine signs.
 */
/**
 * The outcome a person recorded. `na` is not a fourth opinion about the same
 * question: it says the duty does not reach this service, which is the honest
 * answer for a video-privacy or biometric statute at a business that rents no
 * video and captures no face. Scoring skips it, and the annex keeps the
 * screening that produced it so a later reader can disagree with the reason.
 */
export type AttestationResult = "pass" | "warn" | "fail" | "na";

export interface AttestationEvidence {
  name: string;
  /** SHA-256 of `text`, so a reader can check the copy they hold. */
  sha256: string;
  bytes: number;
  /** The excerpt itself, so the dossier carries the evidence it cites. */
  text: string;
}

export interface Attestation {
  controlId: string;
  result: AttestationResult;
  /** How it was tested, specifically enough that somebody can repeat it. */
  method: string;
  /** What was tested: the document, the account, the build. */
  sample: string;
  note: string | null;
  evidence: AttestationEvidence[];
  attestedBy: string;
  attestedAt: string;
}

export interface AttestationSeal {
  algorithm: "sha256";
  root: string;
  sealedAt: string;
}

/** One audit's manual outcomes, sealed on their own chain. */
export interface AttestationAnnex {
  version: 1;
  auditId: string;
  /** The digest of the sealed record this annex speaks about. */
  recordDigest: string;
  entries: Attestation[];
  seal: AttestationSeal;
}

/** The record's score with attested controls counted in, reported separately. */
export interface AttestedScore {
  overall: number;
  verdict: Verdict;
  attested: number;
  manualReview: number;
  byFramework: { id: string; before: number; after: number }[];
}

/**
 * One attempt to file a picture into this dossier, refused.
 *
 * A restore checks every picture against the digest its page declares, so a
 * doctored screenshot is not filed — and the refusal is a fact about the
 * dossier that outlives the request that produced it. It lives beside the
 * record rather than inside it for the reason the captures and the triage
 * decisions do: the record is the sealed evidence chain, and appending to it
 * would change the hash that makes it checkable. See server/restoreNotes.ts.
 */
export interface RestoreRefusal {
  /** When the attempt arrived, ISO. */
  at: string;
  /** The capture file the attempt named, as it named it. */
  file: string;
  /** What this engine said, in the sentence the operator was shown. */
  reason: string;
}

export interface TriageCounts {
  total: number;
  open: number;
  accepted: number;
  fixed: number;
  falsePositive: number;
}

export interface TriageRecord {
  auditId: string;
  entries: TriageEntry[];
  counts: TriageCounts;
}

export interface FrameworkAssessment {
  id: FrameworkId;
  name: string;
  short: string;
  citation: string;
  family: LegalFamily;
  regulator: string;
  maxPenalty: string;
  /** Territorial gate: false means the framework was excluded, not failed. */
  binding: boolean;
  applicability: string;
  score: number;
  verdict: Verdict;
  findings: Finding[];
  needsManualReview: number;
}

export type PhaseId =
  | "resolve"
  | "robots"
  | "headers"
  | "crawl"
  | "scripts"
  | "consent"
  | "accessibility"
  | "regulatory"
  | "intelligence"
  | "services"
  | "inspection"
  | "seal";

export type PhaseStatus = "pending" | "running" | "done" | "skipped" | "failed";

export interface PhaseRecord {
  id: PhaseId;
  status: PhaseStatus;
  startedAt?: string;
  finishedAt?: string;
  /** 0..1 within the phase. */
  progress: number;
  note?: string;
}

export interface TimelineEntry {
  at: string;
  seq: number;
  method: string;
  url: string;
  status: number | null;
  ms: number;
  bytes: number;
  outcome: "ok" | "redirect" | "blocked" | "error" | "timeout";
  detail?: string;
}

export interface NameserverRecord {
  host: string;
}

export interface Infrastructure {
  hostname: string;
  addresses: string[];
  primaryIp: string | null;
  isPrivate: boolean;
  reverseDns: string | null;
  asn: string | null;
  organization: string | null;
  isp: string | null;
  country: string | null;
  countryCode: string | null;
  region: string | null;
  city: string | null;
  hostingRegion: Region;
  confidence: Confidence;
  resolverSource: string;
  nameservers: NameserverRecord[];
  mailPolicy: {
    spf: string | null;
    dmarc: string | null;
    mtasts: string | null;
  };
  tls: {
    https: boolean;
    redirectFromHttp: boolean;
    hstsPreloadListed: boolean | null;
  };
  notes: string[];
}

export interface Territoriality {
  hostingRegion: Region;
  /** The jurisdiction the operator declared, when the report was requested with one. */
  declaredRegion?: Region | null;
  /** The region the matrix was applied to: the declaration, else the hosting region. */
  basis?: Region;
  principle: string;
  binding: FrameworkId[];
  excluded: { id: FrameworkId; name: string; reason: string }[];
  reasoning: string[];
}

/**
 * One picture of a page, and the pass that took it.
 *
 * The passes meet a page in different states, and the difference is the
 * evidence: the crawl's transport renders what the site served, the consent
 * probe renders a first visit before anything is touched, the accessibility
 * scan renders the document axe-core then runs against, and the probe's refusal
 * pass renders the page after the decline control was pressed and the document
 * reloaded. Two of those describe the same state; the refusal one does not, which
 * is why a page can hold more than one picture and why each carries its source.
 */
export interface PageCapture {
  /** Filename under the operator's store. The bytes are never in this record. */
  file: string;
  source: "crawl" | "consent" | "consent-reject" | "a11y";
  /**
   * When the browser took it, ISO 8601.
   *
   * Optional because every capture filed before this field existed has no
   * answer, and a picture with no time is not a picture taken at midnight.
   */
  capturedAt?: string;
  /** The layout it was painted in, in CSS pixels. */
  viewport?: { width: number; height: number };
  /** The agent string the site was shown for this render. */
  userAgent?: string;
  /**
   * sha256 of the PNG bytes.
   *
   * The one field that lets a reader check the copy they hold against the copy
   * the audit filed, without trusting the host that stored it: hash the file
   * and compare. Absent on older records, and on nothing else.
   */
  sha256?: string;
  /**
   * Whether personal data was blurred before the bytes were taken.
   *
   * Both fields are absent when the redaction pass did not run, present when it
   * did — `{ redacted: false, redactions: 0 }` then means "looked, and this page
   * carried none", which is a different statement from silence.
   */
  redacted?: boolean;
  /** How many elements were blurred. */
  redactions?: number;
  /**
   * Frames whose text the redaction pass could not read, and in which nothing is
   * therefore blurred.
   *
   * A frame from another origin — or a sandboxed one without
   * `allow-same-origin` — is painted into the picture like any other part of the
   * page, and no script on that page can look inside it. Counting them is the
   * difference between "this page carried no personal data" and "this page
   * carried personal data this pass never saw", which the record could not
   * otherwise tell apart.
   *
   * A closed shadow root is the same blind spot and is deliberately *not*
   * counted: nothing in the DOM reports that one exists, so a number here is
   * always a floor rather than a total. Present exactly when the pass ran, like
   * the two fields above.
   */
  unseenFrames?: number;
}

/**
 * One URL shape the crawl read, and how many pages it held.
 *
 * Templates are how a coverage figure stays readable: twenty-five pages of a
 * shop are not twenty-five findings, and a dossier that lists every URL hides
 * the fact that nineteen of them were the same product page.
 */
export interface CrawlTemplate {
  /** Path with its identifiers replaced: `/product/:n`, `/account/settings`. */
  pattern: string;
  sampled: number;
  /** Depths at which this template was read, ascending. */
  depths: number[];
  /** One URL that stands for the template, so a reader can open it. */
  example: string;
}

/** How much of the discovered site the crawl actually read. */
export interface CrawlCoverage {
  /** Candidate URLs known to the crawl; never fewer than it read. */
  discovered: number;
  sampled: number;
  /** `sampled / discovered`, rounded to two places; 1 when nothing was known. */
  ratio: number;
  templates: CrawlTemplate[];
  /** Templates read exactly once, where one sample cannot separate page from template. */
  thin: string[];
}

export interface CrawlPage {
  url: string;
  depth: number;
  status: number;
  contentType: string | null;
  title: string | null;
  lang: string | null;
  bytes: number;
  ms: number;
  waf: string | null;
  /** `browser` means the DOM is post-script, so injection is observed not inferred. */
  transport: "http" | "browser";
  /** True when the first navigation landed on a challenge and polling got past it. */
  challengeCleared: boolean;
  /** Filename of the primary rendered capture, when the browser transport took
   *  one and persistence is on. The bytes live on disk, not in this record.
   *  Kept alongside `captures` because records written before it existed — and
   *  the committed sample — name their one picture here. */
  screenshot?: string | null;
  /**
   * Every picture of this page, in the order taken.
   *
   * Optional: an older record has only `screenshot`, and a page read without a
   * browser has neither. `capturesOf` in src/shared/captures.ts is the one
   * reader, so no caller has to decide which shape it is looking at.
   */
  captures?: PageCapture[];
  /**
   * Which pass of the audit took the capture.
   *
   * A picture of a page is only evidence of something specific, and the three
   * passes meet the page in three different states: the crawl's browser
   * transport renders whatever the site serves, the consent probe renders a
   * first visit before any interaction, and the accessibility scan renders the
   * document axe-core was then run against. Without this the dossier cannot say
   * which of those a reader is looking at, and an unattributed screenshot is
   * decoration rather than proof.
   *
   * Absent on records written before captures carried their provenance, and
   * absent whenever there is no capture.
   */
  captureSource?: PageCapture["source"];
  /** Raw head snippet kept for evidence, capped. */
  signature: string;
}

export interface RobotsReport {
  fetched: boolean;
  status: number | null;
  crawlDelay: number | null;
  sitemaps: string[];
  disallowsForUs: string[];
  /** Advisory only - an audit is a legitimate purpose, not a scrape. */
  respected: boolean;
  note: string;
}

export interface SecurityHeadersReport {
  https: boolean;
  redirectFromHttp: boolean;
  hsts: {
    present: boolean;
    value: string | null;
    maxAge: number | null;
    includeSubDomains: boolean;
    preload: boolean;
  };
  csp: {
    present: boolean;
    value: string | null;
    unsafeInline: boolean;
    unsafeEval: boolean;
    reportOnly: boolean;
    thirdPartyOrigins: string[];
  };
  xFrameOptions: { present: boolean; value: string | null };
  referrerPolicy: { present: boolean; value: string | null };
  xContentTypeOptions: { present: boolean; value: string | null };
  permissionsPolicy: { present: boolean; value: string | null };
  crossOriginPolicy: { present: boolean; value: string | null };
  setCookie: {
    count: number;
    secure: boolean;
    httpOnly: boolean;
    sameSite: string | null;
    names: string[];
    lifetimes?: { name: string; days: number }[];
  };
  securityTxt: {
    foundAt: string | null;
    status: number | null;
    contact: string[];
    expires: string | null;
    policy: string[];
    ack: string[];
    hiring: string | null;
    canonical: string | null;
    valid: boolean;
    issues: string[];
  };
  serverInfo: { disclosure: string[]; poweredBy: string | null };
  score: number;
}

export type TrackerPurpose =
  | "analytics"
  | "advertising"
  | "tag-manager"
  | "session-replay"
  | "social-pixel"
  | "heatmap"
  | "consent-management"
  | "cdn"
  | "support-widget"
  | "essential"
  | "unknown";

export interface Tracker {
  name: string;
  domain: string;
  resource: string;
  purpose: TrackerPurpose;
  category: "essential" | "functional" | "analytics" | "marketing" | "unknown";
  count: number;
  /**
   * How many fetched pages referenced it.
   *
   * Distinct pages, not references: a vendor loaded twice on one page is two
   * references on one page, and the difference between "one page" and "two
   * pages" is what a reader uses to decide whether this is a site-wide choice.
   */
  pages: number;
  countryHint: string | null;
  transfersOutsideEu: boolean;
  /**
   * True when a browser observed this vendor's request at runtime, not just a
   * tag in the markup.
   *
   * A tag injected by a script after load is invisible to a static read, so a
   * vendor with `runtime: false` is one the audit can only see declared. That
   * is weaker evidence than it looks, and the report says so.
   */
  runtime: boolean;
  sri: boolean;
}

export interface ObservedCookie {
  name: string;
  firstParty: boolean;
  secure: boolean;
  httpOnly: boolean;
  sameSite: string | null;
  session: boolean;
  maxAgeSeconds: number | null;
  source: "header" | "markup";
  purposeHint: TrackerPurpose;
}

export interface ConsentObservation {
  bannerDetected: boolean;
  bannerLibrary: string | null;
  acceptAllLabel: string | null;
  rejectAllLabel: string | null;
  /** Reject/decline offered with equal prominence to accept. */
  rejectParity: boolean;
  priorConsent: boolean;
  preConsentCookies: ObservedCookie[];
  preConsentScripts: string[];
  preConsentTrackers: string[];
  withdrawalMechanism: boolean;
  granularCategories: boolean;
  /**
   * The category keys the banner's own interface offers, verbatim, when they
   * could be read.
   *
   * Optional, and null when they could not: a banner can be detected and still
   * expose no key to read — a consent platform that builds its preferences
   * panel only when it is opened — and an empty list would then be read as "the
   * interface offers no categories", which is the opposite of the truth.
   */
  bannerCategories?: string[] | null;
  /**
   * Where those keys were read.
   *
   * `rendered` is the banner as a browser painted it; `markup` is the served
   * HTML, which is a weaker reading and says so in the report.
   */
  bannerCategoriesSource?: "rendered" | "markup" | null;
  cookiePolicyLink: boolean;
  consentRecordedProof: boolean;
  gpcSupported: boolean;
  suspiciousPatterns: string[];
  /**
   * What the two-pass probe measured, when it ran.
   *
   * Absent on records written before the probe existed, so the renderer treats
   * the absence as "not measured" and never as "nothing found".
   */
  timing?: {
    ran: boolean;
    reason: string | null;
    /** Non-essential requests made with no interaction at all. */
    firedBeforeConsent: string[];
    /** Requests released only after consent was given. */
    releasedAfterConsent: string[];
    /** Whether the probe found a control to dismiss the banner with. */
    dismissedWith: "accept" | null;
    /**
     * Whether a consent control was painted inside the viewport on the
     * untouched first visit. Optional: absent on observations written before it
     * was measured, and null when the page could not be asked.
     *
     * Read with the refusal's own reading, this is what makes the pair of
     * captures interpretable: visible before and gone after is a refusal that
     * was applied, while never visible in either state is a consent manager
     * that does not paint here.
     */
    bannerVisibleBefore?: boolean | null;
    /**
     * The second pass: a click on the decline control, applied and
     * re-measured on a fresh load.
     *
     * Null when the probe did not run, or when the site showed no consent
     * interface to decline. When it ran, firedAfterReject is the list of
     * non-essential third-party requests still made after the refusal — the
     * fact that decides whether a banner's promise to refuse is real or
     * merely recorded.
     */
    reject?: {
      clicked: boolean;
      /** The label as the page itself words it, verbatim. */
      label: string | null;
      /** Non-essential third-party requests still made after the rejection. */
      firedAfterReject: string[];
      /**
       * Whether a consent control was still painted inside the viewport after
       * the refusal and the reload. Optional on older observations; null when
       * the check could not run.
       */
      bannerStillVisible?: boolean | null;
      /** Why the decline pass could not run, when it could not. */
      reason: string | null;
    };
    /**
     * The signal pass: what a visit releases when the browser announces an
     * opt-out with `Sec-GPC: 1` and nothing is clicked.
     *
     * `gpcSupported` above is what the notice *says*; this is what the site
     * *does* with the signal. A controller that publishes a promise it does not
     * keep is the case worth reporting, and only the pair shows it. Null when
     * the pass did not run — absence is not evidence either way.
     */
    gpc?: {
      signalSent: boolean;
      /** True when nothing non-essential was requested or written. */
      honored: boolean;
      /** Non-essential third-party requests still made with the signal set. */
      requests: string[];
      /** Non-essential cookies still written with the signal set. */
      cookies: string[];
      reason: string | null;
    } | null;
    /**
     * The same banner measured at phone width, when the second pass ran.
     *
     * Optional and nullable: absent on records written before the pass existed,
     * null when there was no first pass to follow it. `measured: false` is a
     * pass that ran and could not read the page, which is not a layout that was
     * found equal.
     */
    mobile?: {
      width: number;
      height: number;
      measured: boolean;
      bannerVisible: boolean | null;
      accept: {
        label: string;
        width: number;
        height: number;
        fontSize: number;
        fontWeight: number;
        colour: string;
        background: string;
      } | null;
      reject: {
        label: string;
        width: number;
        height: number;
        fontSize: number;
        fontWeight: number;
        colour: string;
        background: string;
      } | null;
      parity: "equal" | "unequal" | "unknown";
      reason: string | null;
    } | null;
    /**
     * How the accept and decline controls were painted, when the probe measured
     * them. Optional: absent on observations written before the measurement.
     */
    prominence?: {
      accept: {
        label: string;
        width: number;
        height: number;
        fontSize: number;
        fontWeight: number;
        colour: string;
        background: string;
      } | null;
      reject: {
        label: string;
        width: number;
        height: number;
        fontSize: number;
        fontWeight: number;
        colour: string;
        background: string;
      } | null;
      parity: "equal" | "unequal" | "unknown";
    } | null;
    /** The accept, reopen, decline walk, when it could be taken. */
    withdrawal?: {
      reopened: boolean;
      label: string | null;
      firedAfterWithdrawal: string[];
      reason: string | null;
    } | null;
    /** The category-off-and-save pass, when it could be run. */
    granular?: {
      switchedOff: string[];
      saved: boolean;
      firedAfterPartial: string[];
      reason: string | null;
    } | null;
  };
  score: number;
}

/**
 * One page's marker reading.
 *
 * A site-wide marker set answers "does this service have alt text"; the per-page
 * rows answer "which page did not". Reported separately because the two are
 * different questions, and a site score of 70 that is really five pages at 95
 * and one page at 20 needs the second half of that sentence to be actionable.
 *
 * `failures` names the checks this page failed, in the engine's terms — the
 * frontend has no marker vocabulary, and translating these at render time would
 * put a second compiler for the same results in the browser.
 */
export interface A11yPageScore {
  url: string;
  score: number;
  failures: string[];
}

import type { AxeViolation } from "./engine/axeScan.js";

export interface A11yObservation {
  markers: {
    hasLang: boolean;
    langValue: string | null;
    hasTitle: boolean;
    titleValue: string | null;
    hasMainLandmark: boolean;
    hasNavLandmark: boolean;
    hasSkipLink: boolean;
    imagesWithoutAlt: number;
    imagesTotal: number;
    formControls: number;
    unlabelledControls: number;
    headingsSkips: number;
    headingOutline: string[];
    zoomDisabled: boolean;
    focusOutlineRemoved: boolean;
    positiveTabindex: number;
    ambiguousLinkText: number;
    tablesWithoutHeaderScope: number;
    videosWithoutCaptions: number;
    iframeTitles: number;
    iframesTotal: number;
    autocompleteAttributes: number;
    ariaLiveRegions: number;
    errorIdentification: number;
    reducedMotionAware: boolean;
    targetSizeRisky: number;
  };
  wcagClaims: string[];
  accessibilityStatement: {
    present: boolean;
    url: string | null;
    mentionsWcag: boolean;
  };
  score: number;
  /**
   * The measured axe-core scan, when it ran.
   *
   * The static markers read the markup; this reads the rendered page, which
   * is the only way to measure contrast, focus order and the accessibility
   * tree. Absent when the scan did not run — no browser, or no document —
   * and the renderer treats that as "not measured", never as "nothing found".
   */
  axe?: {
    ran: boolean;
    reason: string | null;
    violations: AxeViolation[];
    /**
     * The WCAG criteria axe actually applied a rule to, whether or not it found
     * a violation. Absent on records written before it was captured: the
     * conformance report then treats those criteria as not evaluated rather
     * than as passes, because a missing list is not a clean one.
     */
    evaluated?: string[];
  };
  /**
   * One row per page read, worst first. Absent on records written before the
   * markers were read per page — the committed sample among them — so the
   * renderer treats it as optional rather than assuming a shape is there.
   */
  pages?: A11yPageScore[];
}

export interface DarkPatternObservation {
  confirmshaming: string[];
  forcedAction: string[];
  visualInterference: string[];
  disguisedAds: string[];
  preselection: string[];
  roachMotel: string[];
  urgentLanguage: string[];
  misleadingHierarchy: string[];
  hiddenInformation: string[];
  score: number;
}

export interface AiActObservation {
  aiSurfaces: { kind: string; evidence: string; vendor: string | null }[];
  disclosurePresent: boolean;
  disclosureEvidence: string[];
  syntheticMediaMarkers: string[];
  deepfakeLabelling: boolean;
  humanOversightStatement: boolean;
  score: number;
}

export interface ImpressumObservation {
  detected: boolean;
  url: string | null;
  hasCompanyName: boolean;
  hasPostalAddress: boolean;
  hasPhone: boolean;
  hasEmail: boolean;
  hasRegisterEntry: boolean;
  hasVatId: boolean;
  hasRepresentation: boolean;
  score: number;
}

/**
 * One disclosure GDPR Articles 13 and 14 require, and whether the audit found
 * it in the published notice.
 *
 * The requirement is named by article rather than paraphrased, and the
 * evidence is the matched sentence, so a reader who disputes a "missing" can go
 * and read it rather than arguing with a boolean. An audit that reports
 * "retention: no" and stops is asserting something it has not shown.
 */
export interface DisclosureCheck {
  article: string;
  requirement: string;
  present: boolean;
  /** The sentence found, or null. Shows the finding is a reading, not a guess. */
  evidence: string | null;
}

export interface TransparencyObservation {
  privacyPolicyUrl: string | null;
  mentionsErasure: boolean;
  mentionsPortability: boolean;
  mentionsLegalBases: boolean;
  mentionsBreach: boolean;
  mentionsDpia: boolean;
  mentionsDpo: boolean;
  dpoContact: string | null;
  mentionsTransfers: boolean;
  mentionsRetention: boolean;
  mentionsComplaint: boolean;
  mentionsGpc: boolean;
  ccpaOptOutLink: boolean;
  ccpaSensitiveLimitLink: boolean;
  accessibilityStatementUrl: string | null;
  aiDisclosureUrl: string | null;
  contactForms: number;
  piiCollectingFields: string[];
  /** The Article 13/14 items the notice was checked against. */
  noticeDisclosures: DisclosureCheck[];
  /** The notice actually read, when one was fetched. Null means none was. */
  noticeCheckedUrl: string | null;
  noticePagesRead: number;
  mentionsAccess: boolean;
  mentionsCorrection: boolean;
  mentionsChildren: boolean;
  mentionsAppeal: boolean;
  mentionsConsentWithdrawal: boolean;
  mentionsInfoOfficer: boolean;
  mentionsTargetedAds: boolean;
  mentionsMarketingOptout: boolean;
  /**
   * The notice names a transfer tool - SCCs, adequacy, BCRs - rather than only
   * admitting that transfers happen. Optional because observations written
   * before this check existed answer a shorter question, not this one.
   */
  mentionsSafeguards?: boolean;
  /** Year the notice states it was last updated, where the notice declares one. */
  noticeYear?: number | null;
}

/**
 * Signals the jurisdictional evaluators need that no module computes on its
 * own: video embeds and tracker co-occurrence for the VPPA, a children's
 * surface for COPPA, and the CRA support-period disclosure.
 */
export interface InternationalExtras {
  /** A children's surface was detected anywhere in the crawl. */
  childDirected: boolean;
  /** Pages embedding a third-party video player (YouTube, Vimeo, and such). */
  videoEmbeds: number;
  /** The site states when product or service support ends. */
  supportDisclosure: boolean;
  /** Third-party trackers observed on the crawl. */
  trackerCount: number;
}

export interface EngineInfo {
  /** Always the local heuristic rule engine. The field is kept so an
   *  enrichment layer can be introduced later without changing the contract. */
  primary: "heuristic";
  note: string;
  latencyMs: number;
  intelligence: IntelligenceNarrative | null;
  /**
   * The rule table that decided this audit's verdicts.
   *
   * Optional because audits filed before the stamp existed carry none, and an
   * unknown rule set is not the same as a changed one: a comparison that
   * treated a missing version as drift would report every older baseline as a
   * rule change.
   */
  rules?: { version: string; controls: number };
}

export interface IntelligenceNarrative {
  summary: string;
  jurisdictionReasoning: string;
  priorityActions: {
    action: string;
    rationale: string;
    framework: FrameworkId | "general";
  }[];
  residualRisk: string;
}

export interface LedgerEntry {
  seq: number;
  at: string;
  type: string;
  subject: string;
  digest: string;
  prev: string;
  chain: string;
}

export interface Seal {
  algorithm: "SHA-256";
  signatureAlgorithm: "HMAC-SHA-256";
  genesis: string;
  root: string;
  signature: string;
  keyId: string;
  sealedAt: string;
  entries: number;
  verificationInstructions: string;
  /**
   * The record itself, hashed: every field except this seal, including each
   * ledger entry.
   *
   * The chain commits to digests of payloads it does not keep, so it can prove
   * its own sequence is intact and cannot prove that a record's `subject`, its
   * scorecard or a finding was not edited afterwards — measured, not assumed:
   * changing an entry's subject used to pass verification. This is the value
   * that closes it, and it is signed together with the root, so editing the
   * record and recomputing the digest still fails the HMAC.
   *
   * Absent on seals written before this existed (ledger version 1).
   */
  recordDigest?: string;
  /** 1 = the signature covers the root alone. 2 = root and recordDigest. */
  ledgerVersion?: 1 | 2;
  /**
   * When a record written under version 1 was bound under version 2.
   *
   * A migrated seal commits to the record **as it stood at migration time**:
   * the entries sealed before it keep their digests and cannot be recomputed,
   * so the migration pins the present and says so rather than claiming the
   * past. `previousSignature` is the version-1 HMAC, kept so a reader can see
   * that the root it covers has not changed.
   */
  migratedAt?: string;
  previousSignature?: string;
  /**
   * An RFC 3161 anchor for the root, when `TSA_URL` is configured.
   *
   * `state: "stamped"` and `imprintMatches: true` means the token's
   * messageImprint is this root, checked locally. The authority's own signature
   * over the token is not validated here — the raw token is stored so a reader
   * can check it with `openssl ts -verify` — and the record says which half was
   * checked rather than letting "stamped" imply both.
   */
  trustedTimestamp?: {
    state: "stamped" | "rejected" | "unavailable";
    authority: string | null;
    genTime: string | null;
    imprint: string;
    imprintMatches: boolean;
    token: string | null;
    reason: string | null;
    verification: string;
  };
}

export interface Scorecard {
  overall: number;
  verdict: Verdict;
  byFamily: { family: LegalFamily; score: number; binding: number }[];
  blockingFindings: number;
  manualReview: number;
}

/**
 * One sentence the published notice wrote, held against what the crawl and the
 * browser measured.
 *
 * A privacy notice is a representation about behaviour, and the only way to
 * audit it is to compare the two. "We do not share data with third parties" is
 * a claim that can be checked against the third-party requests the page made,
 * and a report that lists each promises the site made beside the measurement
 * that supports or contradicts it is doing something a checklist cannot.
 *
 * `status` is deliberately allowed to be `unclear`: a site that says it honours
 * Global Privacy Control has made a promise the audit can confirm only in the
 * affirmative case, and calling the absence of a detection a failure would be
 * asserting something the measurement does not support.
 */
export interface ClaimCheck {
  /** Stable identifier, so a comparison between two audits can follow it. */
  id: string;
  /** The sentence as the notice words it, capped. */
  claim: string;
  /** Where the sentence was found, so a reader can go and read it in context. */
  sourceUrl: string | null;
  /** What the audit measured, in its own words and numbers. */
  measured: string;
  status: "contradicted" | "consistent" | "unclear";
  severity: Severity;
}

/** One class of data a form field asks for. */
export type FieldClass =
  | "identity"
  | "contact"
  | "credential"
  | "payment"
  | "government-id"
  | "health"
  | "birthdate"
  | "address"
  | "free-text"
  | "choice"
  | "hidden"
  | "other";

export interface FormFieldFact {
  name: string;
  /** `input` type, or the tag name for select/textarea. */
  type: string;
  classification: FieldClass;
  autocomplete: string | null;
  required: boolean;
}

/**
 * A form as the rendered document declares it: what it asks for, and where the
 * answer would be sent.
 *
 * Nothing here is submitted. The audit reads the declared action and the field
 * names, which is exactly the information layer a visitor gets before typing,
 * and the layer a privacy notice is supposed to describe. Whether the
 * submission is encrypted is decided by the action's own scheme, not by the
 * page's.
 */
export interface FormFact {
  pageUrl: string;
  action: string | null;
  actionOrigin: string | null;
  /** True when the action resolves to a host the audited site does not own. */
  thirdParty: boolean;
  method: string;
  /** Whether the typed data would travel over TLS, from the action's scheme. */
  secure: boolean | null;
  fields: FormFieldFact[];
  /** Distinct sensitive classifications the form asks for. */
  sensitive: FieldClass[];
  /** A consent or privacy acknowledgement control exists inside the form. */
  consentControl: boolean;
  /** Captcha vendor found in the form's markup, where one was. */
  captcha: string | null;
  notes: string[];
}

/** One way a Content-Security-Policy is weaker than it reads. */
export interface CspDefect {
  /** The directive the defect belongs to, or `policy` for the document. */
  directive: string;
  issue: string;
  severity: Severity;
}

/**
 * A Content-Security-Policy graded directive by directive.
 *
 * Presence is the measurement the header score already made; this answers the
 * next question, which is whether the policy that is present would stop a
 * script injection. A policy containing 'unsafe-inline' and a wildcard source
 * is present and nearly inert, and reporting only "CSP: yes" is the kind of
 * half-answer this layer exists to replace.
 */
export interface CspPosture {
  present: boolean;
  /** An enforcing policy, not only a report-only one. */
  enforced: boolean;
  reportOnly: boolean;
  grade: "A" | "B" | "C" | "D" | "F";
  score: number;
  directives: string[];
  defects: CspDefect[];
  /** A nonce or hash is used, which is what makes a strict policy deployable. */
  nonceOrHash: boolean;
  strictDynamic: boolean;
}

/** Subresource integrity coverage over what the pages actually load. */
export interface IntegrityPosture {
  /** Cross-origin scripts declared by the pages read. */
  externalScripts: number;
  scriptsWithSri: number;
  externalStyles: number;
  stylesWithSri: number;
  /** Hosts serving at least one script with no integrity attribute. */
  unprotectedHosts: string[];
}

/** The certificate the origin served, as a TLS client saw it. */
export interface CertificateFact {
  issuer: string | null;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  /** TLS version negotiated, e.g. TLSv1.3. */
  protocol: string | null;
  cipher: string | null;
  altNames: number;
  selfSigned: boolean;
}

/** One declared cookie and how it compares with what the responses set. */
export interface CookieTableIssue {
  name: string;
  /** What kind of disagreement this row records. */
  kind: "undeclared" | "duration" | "purpose";
  /** The declaration as the notice words it, or "not declared". */
  declared: string;
  /** What the response headers showed, or "not observed". */
  observed: string;
  /** One sentence a reader can act on, in the audit's own words. */
  detail: string;
}

/**
 * The cookie table a notice publishes, held against the cookies the responses
 * actually set.
 *
 * A cookie notice's table is a representation about storage, and the audit can
 * check three of its columns without opening anything: the name, the lifetime
 * and the purpose. The fourth — the provider — is only observable when the
 * cookie is third-party, which a response header cannot show, so it is not
 * checked here rather than guessed at.
 */
export interface CookieTableCheck {
  /** Tables whose columns were identifiable as a cookie inventory. */
  tablesRead: number;
  declaredCount: number;
  observedCount: number;
  issues: CookieTableIssue[];
  undeclared: number;
  durationMismatches: number;
  purposeMismatches: number;
  unverified: number;
  /** Why the comparison could not run, when it could not. */
  notes: string[];
  /**
   * The notice's categories held against the banner's own keys.
   *
   * Optional: records written before this comparison carry none, and the
   * renderer treats the absence as "not measured" rather than "nothing found".
   */
  categories?: CategoryParity;
}

/** The four buckets a purpose is reduced to on both sides of the comparison. */
export type CookieCategoryBucket =
  "essential" | "analytics" | "advertising" | "other";

/** One category the notice's table declares, held against the banner's keys. */
export interface CategoryParityIssue {
  /** The bucket the disagreement is about. */
  category: CookieCategoryBucket;
  /**
   * What kind of disagreement this row records.
   *
   * `not-offered` is a purpose the notice describes that the interface gives
   * the visitor no key for; `unused-key` is the reverse, a key for a purpose
   * the notice never describes; `observed-without-key` is storage that was
   * seen in a category neither the notice nor the banner names, so there was
   * nothing to consent to and nothing to refuse.
   */
  kind: "not-offered" | "unused-key" | "observed-without-key";
  /** The declaration side, as the comparison read it. */
  declared: string;
  /** The interface side, as the comparison read it. */
  offered: string;
  /** One sentence a reader can act on, in the audit's own words. */
  detail: string;
}

/**
 * What the notice's cookie table calls its categories, against the categories
 * the consent banner actually offers a key for.
 *
 * The two documents are written by different people for different purposes,
 * and the disagreement between them is the finding: a notice can describe
 * analytics and advertising cookies in detail while its banner offers a single
 * accept button, and a banner can brandish a "Marketing" toggle on a site whose
 * notice has never mentioned one. Neither document alone shows that.
 *
 * The keys are read from the rendered banner where a browser ran, and from the
 * served markup otherwise; which one it was is recorded, because a consent
 * platform that builds its preferences panel only when it is opened lists no
 * keys in either place before the click.
 */
export interface CategoryParity {
  /** Buckets the notice's own table puts at least one cookie into. */
  declared: CookieCategoryBucket[];
  /** Buckets the consent banner offers a key for. */
  offered: CookieCategoryBucket[];
  /** The banner's keys as the interface itself words them, verbatim. */
  labels: string[];
  /** Where the keys were read. `null` when they could not be read at all. */
  source: "rendered" | "markup" | null;
  /**
   * Whether the two sides were actually held against each other.
   *
   * False when a side was missing — no table, no banner, no key the audit could
   * place in a bucket — and the record then carries a note instead of a verdict.
   * Without this, an empty `issues` list reads the same whether the comparison
   * found no disagreement or never ran, and the renderer would print a clean
   * result for a comparison that never happened.
   *
   * Absent on records written before the flag existed. A renderer must not
   * treat that as `false` for the issue list — an old record that carries
   * findings still has them — but must not print a clean verdict either.
   */
  compared?: boolean;
  issues: CategoryParityIssue[];
  notOffered: number;
  unusedKeys: number;
  observedWithoutKey: number;
  /** Why the comparison could not run, when it could not. */
  notes: string[];
}

/**
 * The third layer of the audit: what the site promises, what it asks for, and
 * how it protects the answers.
 *
 * Everything here is derived from artefacts the audit already holds — the
 * notice text, the rendered markup, the response headers and one TLS
 * handshake — so it adds no crawl. That is deliberate: depth that doubles the
 * audit's runtime is depth nobody schedules.
 */
export interface DeepInspection {
  claims: ClaimCheck[];
  forms: FormFact[];
  /** Optional: records written before the comparison existed carry none. */
  cookieTable?: CookieTableCheck;
  csp: CspPosture;
  integrity: IntegrityPosture;
  /** Third-party resources requested over plain HTTP from an HTTPS page. */
  mixedContent: string[];
  certificate: CertificateFact | null;
  /** Why the certificate was not read, when it was not. */
  certificateError: string | null;
  summary: {
    claimsChecked: number;
    contradicted: number;
    forms: number;
    sensitiveForms: number;
    /** Undeclared, longer-lived or differently-purposed cookies. */
    cookieDiscrepancies: number;
    cspGrade: CspPosture["grade"];
  };
}

/**
 * Who the accessibility documents are filed by.
 *
 * The reader of a statement wants to know which organisation stands behind the
 * service, and that organisation owns the audited site — not the operator who
 * ran the crawl. One engine serves many customers, so the party on the document
 * is a fact about the audit, not about the process: naming the auditor as the
 * provider would make every statement about the wrong party. It is carried on
 * the record for that reason, and the engine's own `A11Y_ORGANISATION` is only
 * the default for records that name nobody.
 */
export interface ProviderIdentity {
  /** The organisation, as it should be published on the document. */
  name: string;
  /** Where a reader reports a barrier. Null means "use the operator's". */
  contactEmail: string | null;
}

/**
 * The regimes the auditor knows about and does not assess.
 *
 * Printed with the dossier so that a reader can tell an instrument that does
 * not apply from one that was never examined.
 */
export interface UnassessedRegime {
  id: string;
  name: string;
  jurisdiction: string;
  status: "in-force" | "pending" | "voluntary";
  citation: string;
  reason: string;
}

export interface ScopeRegister {
  /** How many instruments the scored table covers. */
  assessed: number;
  unassessed: UnassessedRegime[];
  note: string;
}

export interface AuditResult {
  id: string;
  version: string;
  target: string;
  canonicalUrl: string;
  operator: string | null;
  /**
   * The client a read-only token owns this record for.
   *
   * Absent on records written before client tokens existed and on records the
   * operator did not assign, which are visible to the operator alone. It is
   * part of the sealed record: reassigning a dossier to another client changes
   * the record digest and fails verification, as it should.
   */
  clientId?: string;
  /**
   * The sector the operator said the business is in, when they said one.
   * Optional because every record written before the question existed carries
   * none, and an audit of the operator's own site may simply not answer it.
   */
  sector?: Sector | null;
  /**
   * The organisation the accessibility documents are filed by. Optional because
   * records written before this existed carry none — and because an audit of
   * the operator's own site does not need to repeat it.
   */
  provider?: ProviderIdentity | null;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  engine: EngineInfo;
  infrastructure: Infrastructure;
  territoriality: Territoriality;
  crawl: {
    pages: CrawlPage[];
    robots: RobotsReport;
    blocked: boolean;
    waf: string | null;
    requested: number;
    fetched: number;
    /**
     * Candidate pages the crawl knew about, read or not.
     *
     * Optional because the frozen samples in `src/sample/` predate it; the
     * dossier falls back to `requested` rather than drawing a coverage bar
     * against a denominator of zero.
     */
    discovered?: number;
    /**
     * What the crawl read against what it knew about.
     *
     * Optional for the same reason as `discovered`: records frozen before the
     * measurement exist, and a dossier that invented a ratio for them would be
     * claiming a sampling it never took.
     */
    coverage?: CrawlCoverage;
  };
  headers: SecurityHeadersReport;
  trackers: Tracker[];
  cookies: ObservedCookie[];
  consent: ConsentObservation;
  accessibility: A11yObservation;
  darkPatterns: DarkPatternObservation;
  aiAct: AiActObservation;
  impressum: ImpressumObservation;
  transparency: TransparencyObservation;
  /**
   * The unauthenticated machine-facing surface.
   *
   * Optional because the sample records in `src/sample/` were frozen before
   * this existed, and the report renders the section as "not measured" rather
   * than dropping a field off an object it was promised.
   */
  serviceSurface?: ServiceSurface;
  /**
   * The claim, collection and transport layers, added after the first records
   * were frozen. Optional for the same reason as `serviceSurface`: a record
   * written before the layer existed says "not measured", not "nothing found".
   */
  deepInspection?: DeepInspection;
  /**
   * Credential material found in the bytes the crawl received.
   *
   * Optional because records frozen before the check existed carry none, and a
   * record that silently invented an empty scan would read as "nothing found"
   * when the truth is "not searched".
   *
   * The values are masked before they reach this object: a dossier is
   * downloadable and forwarded, so storing a live key in it would make the
   * auditor the leak.
   */
  secrets?: SecretScan;
  frameworks: FrameworkAssessment[];
  scorecard: Scorecard;
  ledger: LedgerEntry[];
  seal: Seal;
  phases: PhaseRecord[];
  timeline: TimelineEntry[];
  dossier: DossierSection[];
  limitations: string[];
  /**
   * What this audit covers, and what it knowingly does not.
   *
   * Optional because records frozen before the register existed carry none,
   * and a dossier that invented an empty register would be claiming the
   * opposite of what an empty register means.
   */
  /**
   * What the sector added to this audit. Optional because an audit run without
   * a sector has nothing to say here, and a record written before the question
   * existed must not pretend it asked.
   */
  sectorReview?: SectorReview;
  scope?: ScopeRegister;
}

export type SecretKind =
  | "stripe-live"
  | "aws-access-key"
  | "google-api-key"
  | "github-token"
  | "slack-token"
  | "sendgrid-key"
  | "private-key"
  | "openai-key";

export type SecretConfidence = "critical" | "high" | "medium";

/** One match, already redacted: no field here holds the credential itself. */
export interface LeakedKeyHit {
  page: string;
  kind: SecretKind;
  /** `sk_live_…4f2a`: enough to recognise the key, not enough to use it. */
  masked: string;
  /** The characters around the match, with the match replaced by a marker. */
  context: string;
  confidence: SecretConfidence;
}

export interface SecretScan {
  scannedPages: number;
  scannedBytes: number;
  hits: LeakedKeyHit[];
}

export interface DossierSection {
  heading: string;
  body: string[];
  table?: { columns: string[]; rows: string[][] };
}

/**
 * One sector-specific disclosure question, answered from the crawl.
 *
 * `found` and `missing` are statements about pages, not about the law: the
 * first says the artefact was on a page this audit read, the second says it was
 * not on any of them. `review` is the third answer, and it is the honest one
 * whenever the question needs an interaction, a register lookup or a fact the
 * public site cannot carry.
 */
export interface SectorCheck {
  id: string;
  /** The provision that asks for the disclosure, with its article. */
  instrument: string;
  requirement: string;
  status: "found" | "missing" | "review";
  /** Where it was seen, or nothing when it was not. */
  evidence: string[];
  note: string;
}

/** What the buyer's sector adds to an audit, and what the crawl made of it. */
export interface SectorReview {
  sector: Sector;
  sectorLabel: string;
  basis: string;
  checks: SectorCheck[];
  /** The annexes the person writing the dossier has to open. */
  annexes: string[];
}

/**
 * A standing instruction to re-run an audit on an interval.
 *
 * Kept as its own record rather than as a field on the audit: an audit is
 * a sealed, immutable account of one crawl, and an instruction about the
 * future cannot live inside one without breaking that.
 */
export interface Schedule {
  id: string;
  target: string;
  operator: string | null;
  /** Whole hours, 1–720. */
  intervalHours: number;
  enabled: boolean;
  /** ISO timestamp — the next moment this schedule becomes due. */
  nextRunAt: string;
  lastRunAt: string | null;
  lastResultId: string | null;
  lastOutcome: "ok" | "failed" | null;
  lastError: string | null;
}

/** Server-sent event envelope pushed to the HUD while an audit runs. */
export type AuditEvent =
  | { type: "started"; auditId: string }
  | { type: "phase"; phase: PhaseRecord }
  | { type: "timeline"; entry: TimelineEntry }
  | { type: "page"; page: CrawlPage }
  | {
      type: "log";
      level: "info" | "warn" | "error";
      message: string;
      at: string;
    }
  | { type: "progress"; phase: PhaseId; progress: number; note?: string }
  | { type: "done"; result: AuditResult }
  | { type: "failed"; message: string };
