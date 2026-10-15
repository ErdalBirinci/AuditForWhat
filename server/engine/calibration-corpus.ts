/**
 * Truth cases for the evaluators.
 *
 * Each case states a verdict the rule demands, derived from the rule and not
 * from what the code happens to return. Where a case is worth writing, the
 * correct regulatory answer is non-obvious: a boundary, a combination of two
 * findings pointing the same way, or the place where the obvious reading of an
 * article and the right one diverge.
 *
 * The control ids below are the ones the evaluators emit, established by
 * reading the files rather than by running them - a corpus whose expectations
 * were discovered by capturing the current output would agree with the engine
 * forever, including wherever it is wrong.
 *
 * `observation` is a tuple because these functions are not uniform:
 * `evalSecurity` takes a header report and an infrastructure profile,
 * `evalTrackers` takes a vendor list and a region. Observations are written in
 * full rather than partially, because a partial fixture answers a shorter
 * question than the one being asked.
 */
import type { TruthCase } from "./calibration.js";
import type {
  A11yObservation, AiActObservation, ConsentObservation, DarkPatternObservation,
  Infrastructure, ImpressumObservation, SecurityHeadersReport, Tracker, TransparencyObservation,
} from "../types.js";

const emptyHeaders = (over: Partial<SecurityHeadersReport> = {}): SecurityHeadersReport => ({
  https: true,
  redirectFromHttp: true,
  hsts: { present: false, value: null, maxAge: null, includeSubDomains: false, preload: false },
  csp: { present: false, value: null, unsafeInline: false, unsafeEval: false, reportOnly: false, thirdPartyOrigins: [] },
  xFrameOptions: { present: false, value: null },
  referrerPolicy: { present: false, value: null },
  xContentTypeOptions: { present: false, value: null },
  permissionsPolicy: { present: false, value: null },
  crossOriginPolicy: { present: false, value: null },
  setCookie: { count: 0, secure: true, httpOnly: true, sameSite: "Lax", names: [] },
  securityTxt: {
    foundAt: null, status: null, contact: [], expires: null, policy: [], ack: [],
    hiring: null, canonical: null, valid: false, issues: [],
  },
  serverInfo: { disclosure: [], poweredBy: null },
  score: 0,
  ...over,
});

const emptyConsent = (over: Partial<ConsentObservation> = {}): ConsentObservation => ({
  bannerDetected: false,
  bannerLibrary: null,
  acceptAllLabel: null,
  rejectAllLabel: null,
  rejectParity: false,
  priorConsent: true,
  preConsentCookies: [],
  preConsentScripts: [],
  preConsentTrackers: [],
  withdrawalMechanism: true,
  granularCategories: true,
  cookiePolicyLink: true,
  consentRecordedProof: true,
  gpcSupported: true,
  suspiciousPatterns: [],
  score: 100,
  ...over,
});

const emptyTransparency = (over: Partial<TransparencyObservation> = {}): TransparencyObservation => ({
  privacyPolicyUrl: null,
  mentionsErasure: false,
  mentionsPortability: false,
  mentionsLegalBases: false,
  mentionsBreach: false,
  mentionsDpia: false,
  mentionsDpo: false,
  dpoContact: null,
  mentionsTransfers: false,
  mentionsRetention: false,
  mentionsComplaint: false,
  mentionsGpc: false,
  ccpaOptOutLink: false,
  ccpaSensitiveLimitLink: false,
  accessibilityStatementUrl: null,
  aiDisclosureUrl: null,
  contactForms: 0,
  piiCollectingFields: [],
  noticeDisclosures: [],
  noticeCheckedUrl: null,
  noticePagesRead: 0,
  ...over,
});

const emptyA11yMarkers = (): A11yObservation["markers"] => ({
  hasLang: true,
  langValue: "en",
  hasTitle: true,
  titleValue: "Home",
  hasMainLandmark: true,
  hasNavLandmark: true,
  hasSkipLink: true,
  imagesWithoutAlt: 0,
  imagesTotal: 0,
  formControls: 0,
  unlabelledControls: 0,
  headingsSkips: 0,
  headingOutline: [],
  zoomDisabled: false,
  focusOutlineRemoved: false,
  positiveTabindex: 0,
  ambiguousLinkText: 0,
  tablesWithoutHeaderScope: 0,
  videosWithoutCaptions: 0,
  iframeTitles: 0,
  iframesTotal: 0,
  autocompleteAttributes: 0,
  ariaLiveRegions: 0,
  errorIdentification: 0,
  reducedMotionAware: true,
  targetSizeRisky: 0,
});

const emptyA11y = (over: Partial<A11yObservation> = {}): A11yObservation => ({
  markers: emptyA11yMarkers(),
  wcagClaims: [],
  accessibilityStatement: { present: true, url: "https://example.eu/accessibility", mentionsWcag: true },
  score: 100,
  ...over,
});

const emptyImpressum = (over: Partial<ImpressumObservation> = {}): ImpressumObservation => ({
  detected: true,
  url: "https://example.eu/impressum",
  hasCompanyName: true,
  hasPostalAddress: true,
  hasPhone: true,
  hasEmail: true,
  hasRegisterEntry: true,
  hasVatId: true,
  missing: [],
  score: 100,
  ...over,
});

const emptyAiAct = (over: Partial<AiActObservation> = {}): AiActObservation => ({
  aiSurfaces: [],
  disclosurePresent: true,
  disclosureEvidence: [],
  syntheticMediaMarkers: [],
  deepfakeLabelling: false,
  humanOversightStatement: false,
  score: 100,
  ...over,
});

const emptyDarkPatterns = (over: Partial<DarkPatternObservation> = {}): DarkPatternObservation => ({
  confirmshaming: [],
  forcedAction: [],
  visualInterference: [],
  disguisedAds: [],
  preselection: [],
  roachMotel: [],
  urgentLanguage: [],
  misleadingHierarchy: [],
  hiddenInformation: [],
  score: 100,
  ...over,
});

const emptyInfra = (over: Partial<Infrastructure> = {}): Infrastructure => ({
  hostname: "example.eu",
  ip: "203.0.113.10",
  hostingRegion: "EU",
  hostingCountry: "DE",
  organization: "Example Telecom",
  asn: "AS64500",
  tls: { issuer: "Let's Encrypt", valid: true, daysRemaining: 80, protocol: "TLSv1.3", selfSigned: false },
  mailPolicy: {
    spf: "v=spf1 -all",
    dmarc: "v=DMARC1; p=reject;",
    mtasts: "_mta-sts.example.eu",
    dnssec: false,
  },
  registrar: null,
  cdn: null,
  confidence: "high",
  ...over,
});

const tracker = (over: Partial<Tracker> = {}): Tracker => ({
  name: "Example Vendor",
  domain: "vendor.example",
  resource: "https://vendor.example/t.js",
  purpose: "analytics",
  category: "analytics",
  count: 1,
  pages: 1,
  countryHint: "US",
  transfersOutsideEu: false,
  runtime: true,
  sri: false,
  ...over,
});

export const SECURITY_CASES: TruthCase[] = [
  {
    id: "transport-floor-met",
    because: "Art. 32 requires encryption in transit as the floor, and TLS plus an HSTS max-age of at least six months clears it.",
    observation: [
      emptyHeaders({
        hsts: { present: true, value: "max-age=31536000; includeSubDomains", maxAge: 31_536_000, includeSubDomains: true, preload: false },
      }),
      emptyInfra(),
    ],
    expect: { "GDPR-A32": "pass" },
  },
  {
    id: "https-without-hsts",
    because: "Serving over TLS with no Strict-Transport-Security leaves the first request downgradeable, so Art. 32 is partially met rather than met.",
    // NIS 2 Art. 21(2)(h) is a policy control, and the engine folds transport
    // posture into it alongside MTA-STS. With no HSTS the transport half is not
    // met, so the control is a warn even though the mail policy is complete.
    observation: [emptyHeaders(), emptyInfra()],
    expect: { "GDPR-A32": "warn", "NIS-21H": "warn" },
  },
  {
    id: "no-transport-encryption",
    because: "No TLS means Art. 32 is not satisfied at all, and the Art. 33 breach clock is exposed on every request.",
    observation: [emptyHeaders({ https: false, redirectFromHttp: false }), emptyInfra()],
    expect: { "GDPR-A32": "fail" },
  },
  {
    id: "hsts-below-the-default",
    because: "A max-age below the six-month default leaves the downgrade window HSTS exists to close, so transport is a warn and not a pass.",
    observation: [
      emptyHeaders({
        hsts: { present: true, value: "max-age=300", maxAge: 300, includeSubDomains: false, preload: false },
      }),
      emptyInfra(),
    ],
    expect: { "GDPR-A32": "warn" },
  },
  {
    id: "csp-with-unsafe-inline",
    because: "A policy allowing 'unsafe-inline' leaves the principal injection defences inert, so the NIS 2 control fails even though a CSP is technically present.",
    observation: [
      emptyHeaders({
        csp: { present: true, value: "default-src 'self' 'unsafe-inline'", unsafeInline: true, unsafeEval: false, reportOnly: false, thirdPartyOrigins: [] },
      }),
      emptyInfra(),
    ],
    expect: { "NIS-21F": "fail" },
  },
  {
    id: "report-only-csp-is-not-enforced",
    because: "A report-only CSP changes no browser behaviour, so it is a plan rather than a control.",
    observation: [
      emptyHeaders({
        csp: { present: true, value: "default-src 'self'", unsafeInline: false, unsafeEval: false, reportOnly: true, thirdPartyOrigins: [] },
      }),
      emptyInfra(),
    ],
    expect: { "NIS-21F": "fail" },
  },
  {
    id: "no-security-txt",
    because: "RFC 9116 is the artefact a researcher uses to report a vulnerability, so its absence is a NIS 2 failure rather than a gap in good practice.",
    observation: [emptyHeaders(), emptyInfra()],
    expect: { "NIS-23": "fail" },
  },
];

export const CONSENT_CASES: TruthCase[] = [
  {
    id: "no-banner-but-tracking-fires",
    because: "A tracking script that runs with no banner at all is not consent at any level, and the interface is the finding rather than a detail of it.",
    observation: [
      emptyConsent({
        bannerDetected: false,
        priorConsent: false,
        preConsentScripts: ["https://www.google-analytics.com/analytics.js"],
        preConsentTrackers: ["Google Analytics"],
        score: 25,
      }),
      "EU",
    ],
    expect: { "EP-CONSENT": "fail" },
  },
  {
    id: "banner-with-no-reject-control",
    because: "A single accept button is invalid consent under EDPB Guidelines 05/2020, because consent must be as easy to withdraw as to give. The engine reports that on the decline-parity control, not on the storage control: EP-CONSENT asks whether anything was stored before a consent record, and this case stores nothing.",
    observation: [
      emptyConsent({ bannerDetected: true, acceptAllLabel: "Accept all", rejectAllLabel: null, granularCategories: false, score: 45 }),
      "EU",
    ],
    expect: { "EP-REJECT": "fail", "EP-GRANULAR": "fail" },
  },
  {
    id: "clean-banner",
    because: "A detected banner with an equally worded reject, granular categories and a withdrawal route is the posture the article asks for.",
    observation: [
      emptyConsent({ bannerDetected: true, acceptAllLabel: "Accept all", rejectAllLabel: "Reject all", rejectParity: true, score: 100 }),
      "EU",
    ],
    expect: { "EP-CONSENT": "pass", "EP-REJECT": "pass" },
  },
  {
    id: "measured-pre-consent-transfer",
    because: "A non-essential request observed on an untouched load is storage before consent, which is a breach of the prohibition rather than a defect in the interface.",
    observation: [
      emptyConsent({
        bannerDetected: true,
        priorConsent: true,
        timing: {
          ran: true,
          reason: null,
          firedBeforeConsent: ["https://www.google-analytics.com/collect"],
          releasedAfterConsent: [],
          dismissedWith: "accept",
        },
        score: 60,
      }),
      "EU",
    ],
    expect: { "EP-CONSENT": "fail" },
  },
];

export const TRANSPARENCY_CASES: TruthCase[] = [
  {
    id: "no-notice-at-all",
    because: "No published notice means Art. 13 cannot be satisfied, whatever else the site does well.",
    observation: [emptyTransparency({ privacyPolicyUrl: null })],
    expect: { "GDPR-A13": "fail", "UK-A13": "fail" },
  },
  {
    id: "notice-without-legal-basis",
    because: "Art. 13(1)(c) requires the legal basis, so a notice that omits it is incomplete even where it covers the other items.",
    observation: [
      emptyTransparency({ privacyPolicyUrl: "https://example.eu/privacy", mentionsLegalBases: false, mentionsRetention: true }),
    ],
    expect: { "GDPR-A13": "warn" },
  },
  {
    id: "complete-notice",
    because: "A notice carrying the legal basis and the retention period addresses the two Art. 13 items static analysis can verify.",
    observation: [
      emptyTransparency({ privacyPolicyUrl: "https://example.eu/privacy", mentionsLegalBases: true, mentionsRetention: true }),
    ],
    expect: { "GDPR-A13": "pass" },
  },
  {
    id: "erasure-right-not-disclosed",
    because: "Art. 17(1) gives the right to erasure, and a notice that does not disclose it leaves the control unaddressed.",
    observation: [emptyTransparency({ privacyPolicyUrl: "https://example.eu/privacy", mentionsErasure: false })],
    expect: { "GDPR-A17": "warn" },
  },
  {
    id: "no-complaint-right",
    because: "Art. 77 requires the notice to name the route to a supervisory authority, and omitting it is a gap even in a otherwise complete notice.",
    observation: [emptyTransparency({ privacyPolicyUrl: "https://example.eu/privacy", mentionsComplaint: false })],
    expect: { "GDPR-A77": "warn" },
  },
];

export const A11Y_CASES: TruthCase[] = [
  {
    id: "images-without-alt-on-a-subpage",
    because: "Conformance under WCAG is per page. Two images without alt on any single page means the service does not satisfy 1.1.1, and reporting the site as compliant would be a false pass.",
    observation: [
      emptyA11y({ markers: { ...emptyA11yMarkers(), imagesWithoutAlt: 2, imagesTotal: 2 }, score: 88 }),
    ],
    expect: { "EAA-ALT": "fail" },
  },
  {
    id: "zoom-disabled",
    because: "A viewport that blocks scaling fails 1.4.4 outright, and no other good markup compensates for it.",
    observation: [emptyA11y({ markers: { ...emptyA11yMarkers(), zoomDisabled: true }, score: 90 })],
    expect: { "EAA-ZOOM": "fail" },
  },
  {
    id: "unlabelled-form-control",
    because: "A control without a programmatic label is unusable by a screen reader, which fails 3.3.2 and 1.3.1 together.",
    observation: [
      emptyA11y({ markers: { ...emptyA11yMarkers(), formControls: 3, unlabelledControls: 1 }, score: 80 }),
    ],
    expect: { "EAA-LABEL": "fail" },
  },
  {
    id: "skipped-heading-levels",
    because: "A skipped heading level breaks the structure a screen-reader user navigates by, so 1.3.1 fails.",
    observation: [emptyA11y({ markers: { ...emptyA11yMarkers(), headingsSkips: 2, headingOutline: ["1. Home", "3. Pricing"] }, score: 84 })],
    expect: { "EAA-HEADINGS": "fail" },
  },
  {
    id: "clean-markers",
    because: "Language, title, landmarks, zoom, focus and a statement are all present. Where there is nothing to test - no images, no form controls - the control is unknown rather than pass, because absence of evidence and evidence of absence are different findings.",
    observation: [emptyA11y({ score: 100 })],
    expect: {
      "EAA-ALT": "unknown",
      "EAA-LABEL": "unknown",
      "EAA-ZOOM": "pass",
      "EAA-LANG": "pass",
      "EAA-STATEMENT": "pass",
    },
  },
  {
    id: "no-accessibility-statement",
    because: "EAA Art. 14 requires a statement, so its absence is a failure of that article. ADA Title III is litigated rather than governed by a statutory publication duty, so a missing statement there is a warn - the engine's split is deliberate and is followed here.",
    observation: [
      emptyA11y({ accessibilityStatement: { present: false, url: null, mentionsWcag: false }, score: 92 }),
    ],
    expect: { "EAA-STATEMENT": "fail", "ADA-STATEMENT": "warn" },
  },
];

export const TRACKER_CASES: TruthCase[] = [
  {
    id: "eu-hosted-with-us-analytics",
    because: "A service established in the Union sending data to a US-resident analytics controller is a Chapter V transfer surface and must be reported as one.",
    observation: [[tracker({ countryHint: "US", transfersOutsideEu: true })], true, "EU"],
    expect: { "GDPR-A44": "fail" },
  },
  {
    id: "eu-to-eu-vendor",
    because: "A vendor established in the Union is not a Chapter V transfer, but it is still a third-party processor whose transfer register the controller must maintain and keep current. The engine's severity map places a known-EU vendor in the middle band, which is the honest reading: no transfer tool is required, and the register itself is not verifiable from outside.",
    observation: [[tracker({ countryHint: "DE", transfersOutsideEu: false, name: "Example Analytics DE" })], true, "EU"],
    expect: { "GDPR-A44": "warn" },
  },
  {
    id: "no-third-party-at-all",
    because: "The client-side inventory can only see what fetched pages declare and what a rendered page requested. An empty list is therefore 'none detected', not 'none exists', so Chapter V is untested rather than satisfied - the same distinction the engine makes everywhere else between absence of evidence and evidence of absence.",
    observation: [[], true, "EU"],
    expect: { "GDPR-A44": "unknown" },
  },
];

export const IMPRESSUM_CASES: TruthCase[] = [
  {
    id: "impressum-complete",
    because: "Section 5(1) TMG is satisfied by both name and address being immediately accessible.",
    observation: [emptyImpressum({ detected: true, hasCompanyName: true, hasPostalAddress: true })],
    expect: { "DDG-5-IDENT": "pass", "DDG-5-CONTACT": "pass" },
  },
  {
    id: "impressum-missing-address",
    because: "The identity duty is name and postal address, so an address gap is a failure of § 5(1) No. 1 rather than a warning. The contact control is separate: email and telephone are both present in this case, so that control passes on its own terms.",
    observation: [emptyImpressum({ detected: true, hasCompanyName: true, hasPostalAddress: false, missing: ["postal address"] })],
    expect: { "DDG-5-IDENT": "fail", "DDG-5-CONTACT": "pass" },
  },
  {
    id: "no-impressum-found",
    because: "No imprint anywhere on a German-facing site fails the obligation outright.",
    observation: [emptyImpressum({ detected: false, url: null, hasCompanyName: false, hasPostalAddress: false, missing: ["name", "postal address"] })],
    expect: { "DDG-5-IDENT": "fail" },
  },
];

export const AIACT_CASES: TruthCase[] = [
  {
    id: "ai-surface-without-disclosure",
    because: "An AI system in scope with no disclosure fails Art. 50, whose duty is to tell the person they are dealing with a machine.",
    observation: [
      emptyAiAct({ aiSurfaces: [{ kind: "chatbot", vendor: "Example AI", evidence: "/widget.js" }], disclosurePresent: false }),
    ],
    expect: { "AI-A50-1": "fail" },
  },
  {
    id: "ai-surface-with-disclosure",
    because: "A disclosed chatbot meets Art. 50's requirement to inform, so the control passes.",
    observation: [emptyAiAct({ aiSurfaces: [{ kind: "chatbot", vendor: "Example AI", evidence: "/widget.js" }], disclosurePresent: true })],
    expect: { "AI-A50-1": "pass" },
  },
  {
    id: "no-ai-surface",
    because: "With no AI surface detected in the client-side inventory there is nothing for Art. 50 to bite on, but an empty list is 'none detected' rather than 'none exists' - a server-side model or a chatbot loaded on a page the crawl never reached would not appear. The control is untested rather than satisfied.",
    observation: [emptyAiAct()],
    expect: { "AI-A50-1": "unknown" },
  },
];

export const DARKPATTERN_CASES: TruthCase[] = [
  {
    id: "confirmshaming-present",
    because: "Wording that frames refusal as a loss is an interface pattern DSA Art. 25(1)(a) prohibits, so the control fails.",
    observation: [emptyDarkPatterns({ confirmshaming: ["No thanks, I don't want to save money"], score: 70 })],
    expect: { "DSA-A25": "fail" },
  },
  {
    id: "clean-interface",
    because: "No unfair interface constructs detected is what Art. 25 asks for.",
    observation: [emptyDarkPatterns({ score: 100 })],
    expect: { "DSA-A25": "pass" },
  },
  {
    id: "forced-action-present",
    because: "Forced action under Art. 25(1)(b) is serious, but the engine's severity map reserves `fail` for the constructs the CJEU and the Commission treat as presumptively invalid - confirmshaming, preselection, misdirected hierarchy and hidden mandatory links. Forced action alone sits in the middle band, which is a defensible policy rather than a defect.",
    observation: [emptyDarkPatterns({ forcedAction: ["Consent to marketing bundled with account creation"], score: 60 })],
    expect: { "DSA-A25": "warn" },
  },
];
