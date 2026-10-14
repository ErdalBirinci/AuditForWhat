/**
 * Domain model for the Sovereign Auditor.
 *
 * The engine produces these shapes and the UI consumes them verbatim, so this
 * file is the contract for the whole application.
 */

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
  | "apac";

export type LegalFamily = "EU" | "DE" | "US" | "UK" | "BR" | "APAC";

export type Region =
  | "EU"
  | "DE"
  | "UK"
  | "US"
  | "BR"
  | "APAC"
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
  mailPolicy: { spf: string | null; dmarc: string | null; mtasts: string | null };
  tls: { https: boolean; redirectFromHttp: boolean; hstsPreloadListed: boolean | null };
  notes: string[];
}

export interface Territoriality {
  hostingRegion: Region;
  principle: string;
  binding: FrameworkId[];
  excluded: { id: FrameworkId; name: string; reason: string }[];
  reasoning: string[];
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
  /** Filename of the rendered capture, when the browser transport took one and
   *  persistence is on. The bytes live on disk, not in this record. */
  screenshot?: string | null;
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
  hsts: { present: boolean; value: string | null; maxAge: number | null; includeSubDomains: boolean; preload: boolean };
  csp: { present: boolean; value: string | null; unsafeInline: boolean; unsafeEval: boolean; reportOnly: boolean; thirdPartyOrigins: string[] };
  xFrameOptions: { present: boolean; value: string | null };
  referrerPolicy: { present: boolean; value: string | null };
  xContentTypeOptions: { present: boolean; value: string | null };
  permissionsPolicy: { present: boolean; value: string | null };
  crossOriginPolicy: { present: boolean; value: string | null };
  setCookie: { count: number; secure: boolean; httpOnly: boolean; sameSite: string | null; names: string[] };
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
  pages: number;
  countryHint: string | null;
  transfersOutsideEu: boolean;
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
  cookiePolicyLink: boolean;
  consentRecordedProof: boolean;
  gpcSupported: boolean;
  suspiciousPatterns: string[];
  score: number;
}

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
  accessibilityStatement: { present: boolean; url: string | null; mentionsWcag: boolean };
  score: number;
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
}

export interface EngineInfo {
  /** Always the local heuristic rule engine. The field is kept so an
   *  enrichment layer can be introduced later without changing the contract. */
  primary: "heuristic";
  note: string;
  latencyMs: number;
  intelligence: IntelligenceNarrative | null;
}

export interface IntelligenceNarrative {
  summary: string;
  jurisdictionReasoning: string;
  priorityActions: { action: string; rationale: string; framework: FrameworkId | "general" }[];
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
}

export interface Scorecard {
  overall: number;
  verdict: Verdict;
  byFamily: { family: LegalFamily; score: number; binding: number }[];
  blockingFindings: number;
  manualReview: number;
}

export interface AuditResult {
  id: string;
  version: string;
  target: string;
  canonicalUrl: string;
  operator: string | null;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  engine: EngineInfo;
  infrastructure: Infrastructure;
  territoriality: Territoriality;
  crawl: { pages: CrawlPage[]; robots: RobotsReport; blocked: boolean; waf: string | null; requested: number; fetched: number };
  headers: SecurityHeadersReport;
  trackers: Tracker[];
  cookies: ObservedCookie[];
  consent: ConsentObservation;
  accessibility: A11yObservation;
  darkPatterns: DarkPatternObservation;
  aiAct: AiActObservation;
  impressum: ImpressumObservation;
  transparency: TransparencyObservation;
  frameworks: FrameworkAssessment[];
  scorecard: Scorecard;
  ledger: LedgerEntry[];
  seal: Seal;
  phases: PhaseRecord[];
  timeline: TimelineEntry[];
  dossier: DossierSection[];
  limitations: string[];
}

export interface DossierSection {
  heading: string;
  body: string[];
  table?: { columns: string[]; rows: string[][] };
}

/** Server-sent event envelope pushed to the HUD while an audit runs. */
export type AuditEvent =
  | { type: "phase"; phase: PhaseRecord }
  | { type: "timeline"; entry: TimelineEntry }
  | { type: "page"; page: CrawlPage }
  | { type: "log"; level: "info" | "warn" | "error"; message: string; at: string }
  | { type: "progress"; phase: PhaseId; progress: number; note?: string }
  | { type: "done"; result: AuditResult }
  | { type: "failed"; message: string };
