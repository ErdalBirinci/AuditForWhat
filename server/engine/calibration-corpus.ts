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
  A11yObservation,
  AiActObservation,
  ConsentObservation,
  DarkPatternObservation,
  Infrastructure,
  ImpressumObservation,
  InternationalExtras,
  SecurityHeadersReport,
  Tracker,
  TransparencyObservation,
} from "../types.js";

const emptyHeaders = (
  over: Partial<SecurityHeadersReport> = {},
): SecurityHeadersReport => ({
  https: true,
  redirectFromHttp: true,
  hsts: {
    present: false,
    value: null,
    maxAge: null,
    includeSubDomains: false,
    preload: false,
  },
  csp: {
    present: false,
    value: null,
    unsafeInline: false,
    unsafeEval: false,
    reportOnly: false,
    thirdPartyOrigins: [],
  },
  xFrameOptions: { present: false, value: null },
  referrerPolicy: { present: false, value: null },
  xContentTypeOptions: { present: false, value: null },
  permissionsPolicy: { present: false, value: null },
  crossOriginPolicy: { present: false, value: null },
  setCookie: {
    count: 0,
    secure: true,
    httpOnly: true,
    sameSite: "Lax",
    names: [],
    lifetimes: [],
  },
  securityTxt: {
    foundAt: null,
    status: null,
    contact: [],
    expires: null,
    policy: [],
    ack: [],
    hiring: null,
    canonical: null,
    valid: false,
    issues: [],
  },
  serverInfo: { disclosure: [], poweredBy: null },
  score: 0,
  ...over,
});

const emptyConsent = (
  over: Partial<ConsentObservation> = {},
): ConsentObservation => ({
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

const emptyTransparency = (
  over: Partial<TransparencyObservation> = {},
): TransparencyObservation => ({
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
  mentionsAccess: false,
  mentionsCorrection: false,
  mentionsChildren: false,
  mentionsAppeal: false,
  mentionsConsentWithdrawal: false,
  mentionsInfoOfficer: false,
  mentionsTargetedAds: false,
  mentionsMarketingOptout: false,
  mentionsSafeguards: false,
  noticeYear: null,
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
  accessibilityStatement: {
    present: true,
    url: "https://example.eu/accessibility",
    mentionsWcag: true,
  },
  score: 100,
  ...over,
});

const emptyImpressum = (
  over: Partial<ImpressumObservation> = {},
): ImpressumObservation => ({
  detected: true,
  url: "https://example.eu/impressum",
  hasRepresentation: false,
  hasCompanyName: true,
  hasPostalAddress: true,
  hasPhone: true,
  hasEmail: true,
  hasRegisterEntry: true,
  hasVatId: true,
  score: 100,
  ...over,
});

const emptyAiAct = (
  over: Partial<AiActObservation> = {},
): AiActObservation => ({
  aiSurfaces: [],
  disclosurePresent: true,
  disclosureEvidence: [],
  syntheticMediaMarkers: [],
  deepfakeLabelling: false,
  humanOversightStatement: false,
  score: 100,
  ...over,
});

const emptyDarkPatterns = (
  over: Partial<DarkPatternObservation> = {},
): DarkPatternObservation => ({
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
  addresses: ["203.0.113.10"],
  primaryIp: "203.0.113.10",
  isPrivate: false,
  reverseDns: null,
  asn: "AS64500",
  organization: "Example Telecom",
  isp: null,
  country: "Germany",
  countryCode: "DE",
  region: null,
  city: null,
  hostingRegion: "EU",
  confidence: "high",
  resolverSource: "dns",
  nameservers: [],
  mailPolicy: {
    spf: "v=spf1 -all",
    dmarc: "v=DMARC1; p=reject;",
    mtasts: "_mta-sts.example.eu",
  },
  tls: { https: true, redirectFromHttp: true, hstsPreloadListed: false },
  notes: [],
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
    because:
      "Art. 32 requires encryption in transit as the floor, and TLS plus an HSTS max-age of at least six months clears it.",
    observation: [
      emptyHeaders({
        hsts: {
          present: true,
          value: "max-age=31536000; includeSubDomains",
          maxAge: 31_536_000,
          includeSubDomains: true,
          preload: false,
        },
      }),
      emptyInfra(),
    ],
    expect: { "GDPR-A32": "pass" },
  },
  {
    id: "https-without-hsts",
    because:
      "Serving over TLS with no Strict-Transport-Security leaves the first request downgradeable, so Art. 32 is partially met rather than met.",
    // NIS 2 Art. 21(2)(h) is a policy control, and the engine folds transport
    // posture into it alongside MTA-STS. With no HSTS the transport half is not
    // met, so the control is a warn even though the mail policy is complete.
    observation: [emptyHeaders(), emptyInfra()],
    expect: { "GDPR-A32": "warn", "NIS-21H": "warn" },
  },
  {
    id: "no-transport-encryption",
    because:
      "No TLS means Art. 32 is not satisfied at all, and the Art. 33 breach clock is exposed on every request.",
    observation: [
      emptyHeaders({ https: false, redirectFromHttp: false }),
      emptyInfra(),
    ],
    expect: { "GDPR-A32": "fail" },
  },
  {
    id: "dmarc-records-but-enforces-nothing",
    because:
      "A DMARC record with p=none asks receiving servers to report and deliver anyway, so a forged sender still arrives under the domain's name; Art. 21(2)(h) is a policy control and this policy does nothing.",
    observation: [
      emptyHeaders({
        hsts: {
          present: true,
          value: "max-age=31536000; includeSubDomains",
          maxAge: 31_536_000,
          includeSubDomains: true,
          preload: false,
        },
      }),
      emptyInfra({
        mailPolicy: {
          spf: "v=spf1 include:_spf.example -all",
          dmarc: "v=DMARC1; p=none; rua=mailto:d@example.eu",
          mtasts: "_mta-sts.example.eu",
        },
      }),
    ],
    expect: { "NIS-21H": "warn" },
  },
  {
    id: "spf-authorises-every-sender",
    because:
      "An SPF record ending in +all authorises the whole internet, so an enforcing DMARC policy has no authentication result to act on.",
    observation: [
      emptyHeaders({
        hsts: {
          present: true,
          value: "max-age=31536000; includeSubDomains",
          maxAge: 31_536_000,
          includeSubDomains: true,
          preload: false,
        },
      }),
      emptyInfra({
        mailPolicy: {
          spf: "v=spf1 +all",
          dmarc: "v=DMARC1; p=reject;",
          mtasts: "_mta-sts.example.eu",
        },
      }),
    ],
    expect: { "NIS-21H": "warn" },
  },
  {
    id: "lapsed-certificate",
    because:
      "A certificate that expired hands every visitor a browser interstitial, so the transport encryption Art. 32 relies on is not in place however strict the HSTS value is.",
    observation: [
      emptyHeaders({
        hsts: {
          present: true,
          value: "max-age=31536000; includeSubDomains",
          maxAge: 31_536_000,
          includeSubDomains: true,
          preload: false,
        },
      }),
      emptyInfra(),
      {
        issuer: "Example CA",
        subject: "example.eu",
        validFrom: "2025-01-01T00:00:00.000Z",
        validTo: "2025-04-01T00:00:00.000Z",
        daysRemaining: -200,
        protocol: "TLSv1.3",
        cipher: "TLS_AES_256_GCM_SHA384",
        altNames: 2,
        selfSigned: false,
      },
    ],
    expect: { "GDPR-A32": "fail" },
  },
  {
    id: "certificate-inside-the-renewal-window",
    because:
      "A certificate with twelve days left still works today, and the failure is scheduled rather than present, so the control is a warning and not a pass.",
    observation: [
      emptyHeaders({
        hsts: {
          present: true,
          value: "max-age=31536000; includeSubDomains",
          maxAge: 31_536_000,
          includeSubDomains: true,
          preload: false,
        },
      }),
      emptyInfra(),
      {
        issuer: "Example CA",
        subject: "example.eu",
        validFrom: "2025-01-01T00:00:00.000Z",
        validTo: "2026-11-13T00:00:00.000Z",
        daysRemaining: 12,
        protocol: "TLSv1.3",
        cipher: "TLS_AES_256_GCM_SHA384",
        altNames: 2,
        selfSigned: false,
      },
    ],
    expect: { "GDPR-A32": "warn" },
  },
  {
    id: "hsts-below-the-default",
    because:
      "A max-age below the six-month default leaves the downgrade window HSTS exists to close, so transport is a warn and not a pass.",
    observation: [
      emptyHeaders({
        hsts: {
          present: true,
          value: "max-age=300",
          maxAge: 300,
          includeSubDomains: false,
          preload: false,
        },
      }),
      emptyInfra(),
    ],
    expect: { "GDPR-A32": "warn" },
  },
  {
    id: "csp-with-unsafe-inline",
    because:
      "A policy allowing 'unsafe-inline' leaves the principal injection defences inert, so the NIS 2 control fails even though a CSP is technically present.",
    observation: [
      emptyHeaders({
        csp: {
          present: true,
          value: "default-src 'self' 'unsafe-inline'",
          unsafeInline: true,
          unsafeEval: false,
          reportOnly: false,
          thirdPartyOrigins: [],
        },
      }),
      emptyInfra(),
    ],
    expect: { "NIS-21F": "fail" },
  },
  {
    id: "report-only-csp-is-not-enforced",
    because:
      "A report-only CSP changes no browser behaviour, so it is a plan rather than a control.",
    observation: [
      emptyHeaders({
        csp: {
          present: true,
          value: "default-src 'self'",
          unsafeInline: false,
          unsafeEval: false,
          reportOnly: true,
          thirdPartyOrigins: [],
        },
      }),
      emptyInfra(),
    ],
    expect: { "NIS-21F": "fail" },
  },
  {
    id: "no-security-txt",
    because:
      "RFC 9116 is the artefact a researcher uses to report a vulnerability, so its absence is a NIS 2 failure rather than a gap in good practice.",
    observation: [emptyHeaders(), emptyInfra()],
    expect: { "NIS-23": "fail" },
  },
  {
    id: "cookie-past-thirteen-months",
    because:
      "CNIL guidance, applied across the Union in enforcement, caps consent-based cookie storage at 13 months; a 730-day analytics cookie fails the lifetime control on its own attribute, which is a fact about the server rather than a claim by the site.",
    observation: [
      emptyHeaders({
        setCookie: {
          count: 2,
          secure: true,
          httpOnly: false,
          sameSite: "Lax",
          names: ["_ga", "session"],
          lifetimes: [
            { name: "_ga", days: 730 },
            { name: "session", days: 30 },
          ],
        },
      }),
      emptyInfra(),
    ],
    expect: { "EP-LIFETIME": "fail" },
  },
  {
    id: "all-cookies-inside-the-cap",
    because:
      "Persistent cookies inside the 13-month cap, with nothing beyond it, satisfy the lifetime guidance; the pass is about the measured attributes, not about the vendor list behind them.",
    observation: [
      emptyHeaders({
        setCookie: {
          count: 2,
          secure: true,
          httpOnly: true,
          sameSite: "Lax",
          names: ["consent", "session"],
          lifetimes: [
            { name: "consent", days: 180 },
            { name: "session", days: 30 },
          ],
        },
      }),
      emptyInfra(),
    ],
    expect: { "EP-LIFETIME": "pass" },
  },
];

export const CONSENT_CASES: TruthCase[] = [
  {
    id: "no-banner-but-tracking-fires",
    because:
      "A tracking script that runs with no banner at all is not consent at any level, and the interface is the finding rather than a detail of it.",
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
    because:
      "A single accept button is invalid consent under EDPB Guidelines 05/2020, because consent must be as easy to withdraw as to give. The engine reports that on the decline-parity control, not on the storage control: EP-CONSENT asks whether anything was stored before a consent record, and this case stores nothing.",
    observation: [
      emptyConsent({
        bannerDetected: true,
        acceptAllLabel: "Accept all",
        rejectAllLabel: null,
        granularCategories: false,
        score: 45,
      }),
      "EU",
    ],
    expect: { "EP-REJECT": "fail", "EP-GRANULAR": "fail" },
  },
  {
    id: "clean-banner",
    because:
      "A detected banner with an equally worded reject, granular categories and a withdrawal route is the posture the article asks for.",
    observation: [
      emptyConsent({
        bannerDetected: true,
        acceptAllLabel: "Accept all",
        rejectAllLabel: "Reject all",
        rejectParity: true,
        score: 100,
      }),
      "EU",
    ],
    expect: { "EP-CONSENT": "pass", "EP-REJECT": "pass" },
  },
  {
    id: "decline-clicked-and-honoured",
    because:
      "The live refusal pass is the behaviour behind the parity: a decline control that is clicked on a fresh visit and after which no non-essential third-party request runs is a gate that honours a refusal the way it honours an acceptance. The static reading alone cannot say this — the markup can promise parity and the site can ignore it.",
    observation: [
      emptyConsent({
        bannerDetected: true,
        acceptAllLabel: "Accept all",
        rejectAllLabel: "Reject all",
        rejectParity: true,
        timing: {
          ran: true,
          reason: null,
          firedBeforeConsent: [],
          releasedAfterConsent: ["https://doubleclick.net/gtag/js?id=AW-1"],
          dismissedWith: "accept",
          reject: {
            clicked: true,
            label: "Reject all",
            firedAfterReject: [],
            reason: null,
          },
        },
        score: 100,
      }),
      "EU",
    ],
    expect: { "EP-REJECT": "pass" },
  },
  {
    id: "decline-clicked-but-ignored",
    because:
      "A decline that is recorded and not honoured is consent theatre: the visitor is given a control whose promise the site does not keep, and the non-essential requests that still fire after the refusal are the evidence. This fails EP-REJECT even where the two controls look identical in the markup.",
    observation: [
      emptyConsent({
        bannerDetected: true,
        acceptAllLabel: "Accept all",
        rejectAllLabel: "Reject all",
        rejectParity: true,
        timing: {
          ran: true,
          reason: null,
          firedBeforeConsent: [],
          releasedAfterConsent: [],
          dismissedWith: "accept",
          reject: {
            clicked: true,
            label: "Reject all",
            firedAfterReject: [
              "https://doubleclick.net/gtag/js?id=AW-1",
              "https://analytics.tiktok.com/i18n/pixel/events.js",
            ],
            reason: null,
          },
        },
        score: 75,
      }),
      "EU",
    ],
    expect: { "EP-REJECT": "fail" },
  },
  {
    id: "measured-pre-consent-transfer",
    because:
      "A non-essential request observed on an untouched load is storage before consent, which is a breach of the prohibition rather than a defect in the interface.",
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
  {
    id: "clean-banner-passes-the-opt-in-family",
    because:
      "The opt-in family reads one measured state under nine statutes: a banner with nothing stored before the consent record satisfies KVKK açık rıza, DPDP readiness, PIPA Art. 17, the PPA consent standard, the Saudi and Emirati consent duties, the Mexican express-consent rule, the Argentine consent rule, the Colombian prior authorisation and the ANPD cookie guidance alike - the statutes differ in citation and consequence, not in the fact.",
    observation: [
      emptyConsent({
        bannerDetected: true,
        acceptAllLabel: "Accept all",
        rejectAllLabel: "Reject all",
        rejectParity: true,
      }),
      "TR",
    ],
    expect: {
      "TR-3-CONSENT": "pass",
      "IN-CONSENT": "pass",
      "KR-CONSENT": "pass",
      "IL-CONSENT": "pass",
      "GCC-CONSENT": "pass",
      "MX-CONSENT": "pass",
      "AR-CONSENT": "pass",
      "CO-CONSENT": "pass",
      "LGPD-CONSENT": "pass",
    },
  },
  {
    id: "pre-consent-firing-fails-the-family-and-cipa",
    because:
      "A script that runs before any consent record is the same fact under every opt-in statute, and under § 631 CIPA it is also an interception pleaded per request at USD 5 000 - which is why the CIPA control fails on the same evidence rather than on the banner's quality.",
    observation: [
      emptyConsent({
        bannerDetected: true,
        priorConsent: false,
        preConsentScripts: ["https://www.google-analytics.com/analytics.js"],
        preConsentTrackers: ["Google Analytics"],
        score: 30,
      }),
      "US",
    ],
    expect: {
      "TR-3-CONSENT": "fail",
      "IN-CONSENT": "fail",
      "KR-CONSENT": "fail",
      "IL-CONSENT": "fail",
      "GCC-CONSENT": "fail",
      "MX-CONSENT": "fail",
      "AR-CONSENT": "fail",
      "CO-CONSENT": "fail",
      "LGPD-CONSENT": "fail",
      "CIPA-631": "fail",
    },
  },
  {
    id: "measured-clean-passes-cipa-without-any-banner",
    because:
      "CIPA asks whether a communication was intercepted, not whether a banner exists; a probe that ran and measured zero requests before interaction is affirmative evidence of no interception, while the banner-based statutes can only warn, because a consent surface is their unit of analysis.",
    observation: [
      emptyConsent({
        bannerDetected: false,
        timing: {
          ran: true,
          reason: null,
          firedBeforeConsent: [],
          releasedAfterConsent: [],
          dismissedWith: null,
        },
      }),
      "US",
    ],
    expect: {
      "CIPA-631": "pass",
      "TR-3-CONSENT": "warn",
      "LGPD-CONSENT": "warn",
    },
  },
  {
    id: "unmeasured-state-warns-never-passes",
    because:
      "Where the probe did not run and no banner exists, the engine has no evidence either way; CIPA warns rather than passes, because a pass here would assert the absence of interception the audit never measured.",
    observation: [
      emptyConsent({
        bannerDetected: false,
        timing: {
          ran: false,
          reason: "browser transport unavailable",
          firedBeforeConsent: [],
          releasedAfterConsent: [],
          dismissedWith: null,
        },
      }),
      "US",
    ],
    expect: { "CIPA-631": "warn", "KR-CONSENT": "warn" },
  },
];

export const TRANSPARENCY_CASES: TruthCase[] = [
  {
    id: "no-notice-at-all",
    because:
      "No published notice means Art. 13 cannot be satisfied, whatever else the site does well.",
    observation: [emptyTransparency({ privacyPolicyUrl: null })],
    expect: { "GDPR-A13": "fail", "UK-A13": "fail" },
  },
  {
    id: "notice-without-legal-basis",
    because:
      "Art. 13(1)(c) requires the legal basis, so a notice that omits it is incomplete even where it covers the other items.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.eu/privacy",
        mentionsLegalBases: false,
        mentionsRetention: true,
      }),
    ],
    expect: { "GDPR-A13": "warn" },
  },
  {
    id: "complete-notice",
    because:
      "A notice carrying the legal basis and the retention period addresses the two Art. 13 items static analysis can verify.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.eu/privacy",
        mentionsLegalBases: true,
        mentionsRetention: true,
      }),
    ],
    expect: { "GDPR-A13": "pass" },
  },
  {
    id: "erasure-right-not-disclosed",
    because:
      "Art. 17(1) gives the right to erasure, and a notice that does not disclose it leaves the control unaddressed.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.eu/privacy",
        mentionsErasure: false,
      }),
    ],
    expect: { "GDPR-A17": "warn" },
  },
  {
    id: "no-complaint-right",
    because:
      "Art. 77 requires the notice to name the route to a supervisory authority, and omitting it is a gap even in a otherwise complete notice.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.eu/privacy",
        mentionsComplaint: false,
      }),
    ],
    expect: { "GDPR-A77": "warn" },
  },
  {
    id: "transfer-tool-named-cleared-everywhere",
    because:
      "One notice fact answers five transfer clauses: naming the SCCs satisfies GDPR Art. 46's notice item, KVKK Art. 9's 2024 ground, APPI Art. 28(3)'s basis, PIPA Art. 28-8 and the GCC adequate-level clause, because each demands the tool in the notice rather than the bare fact of transfer.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.com/privacy",
        mentionsTransfers: true,
        mentionsSafeguards: true,
      }),
    ],
    expect: {
      "GDPR-A46": "pass",
      "TR-9-XBORDER": "pass",
      "JP-XBORDER": "pass",
      "KR-XBORDER": "pass",
      "GCC-XBORDER": "pass",
    },
  },
  {
    id: "transfers-admitted-without-a-tool",
    because:
      "A notice that admits transfers but names no safeguard fails the Art. 13(1)(f) item under every statute at once: the disclosure of the transfer is not the disclosure of its ground, and the authority asks for the ground.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.com/privacy",
        mentionsTransfers: true,
        mentionsSafeguards: false,
      }),
    ],
    expect: {
      "GDPR-A46": "warn",
      "TR-9-XBORDER": "warn",
      "JP-XBORDER": "warn",
      "KR-XBORDER": "warn",
      "GCC-XBORDER": "warn",
    },
  },
  {
    id: "kvkk-notice-with-the-teblij-items",
    because:
      "The aydınlatma metni carrying legal bases, a retention period and the Art. 11 rights is the item list the 2018 Teblij prescribes, so both the notice control and the rights control pass on their own items.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.com.tr/gizlilik",
        mentionsLegalBases: true,
        mentionsRetention: true,
        mentionsErasure: true,
        mentionsAccess: true,
      }),
    ],
    expect: { "TR-10-NOTICE": "pass", "TR-11-RIGHTS": "pass" },
  },
  {
    id: "no-notice-under-any-statute",
    because:
      "Without a reachable notice the itemised statutes fail at the same point for their own reasons: KVKK demands the aydınlatma metni on the first page, and the Argentine aviso is defective without the AAIP clause that only a notice can carry.",
    observation: [emptyTransparency()],
    expect: {
      "TR-10-NOTICE": "fail",
      "TR-11-RIGHTS": "fail",
      "MX-NOTICE": "fail",
      "AR-NOTICE": "fail",
      "CO-NOTICE": "fail",
      "LGPD-A18": "fail",
    },
  },
  {
    id: "notice-undated-and-stale",
    because:
      "An undated notice cannot be shown to have been reviewed, and a notice last touched in 2018 predates every instrument it is now measured against; Art. 5(1)(d) accuracy warns rather than fails, because staleness is evidence of neglect rather than a breach in itself.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.eu/privacy",
        noticeYear: 2018,
      }),
    ],
    expect: { "GDPR-A5D": "warn" },
  },
  {
    id: "notice-reviewed-this-year",
    because:
      "A last-updated date within two years is the minimum an authority accepts as evidence of review, so the accuracy control passes on the date alone.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.eu/privacy",
        noticeYear: new Date().getFullYear() - 1,
      }),
    ],
    expect: { "GDPR-A5D": "pass" },
  },
  {
    id: "india-readiness-shape",
    because:
      "A Rule 3 notice with stated purposes and a withdrawal link passes the readiness control, while the absent contact route warns rather than fails, because the s. 14 duty becomes operative only in May 2027.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.in/privacy",
        mentionsLegalBases: true,
        mentionsConsentWithdrawal: true,
      }),
    ],
    expect: { "IN-NOTICE": "pass", "IN-DPO": "warn" },
  },
  {
    id: "jp-and-kr-notice-items",
    because:
      "The APPI purpose-of-use disclosure and the PIPA 처리방침 items are both satisfied by a notice stating purposes and retention, while the Art. 33 route and the Art. 31 officer each pass or warn on their own item - a notice can satisfy one statute's item and leave another's open.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.co.jp/privacy",
        mentionsLegalBases: true,
        mentionsRetention: true,
        mentionsAccess: true,
        mentionsDpo: true,
        dpoContact: "privacy@example.co.jp",
      }),
    ],
    expect: {
      "JP-NOTICE": "pass",
      "KR-NOTICE": "pass",
      "JP-RIGHTS": "pass",
      "KR-CPO": "pass",
      "IL-NOTICE": "pass",
      "IL-DPO": "pass",
    },
  },
  {
    id: "gcc-notice-with-rights-and-marketing-route",
    because:
      "Purposes, erasure and access together satisfy the Arts. 13-14 item list, and a published marketing objection route satisfies Art. 47 on its own - the two duties are collected and answered separately in Saudi enforcement decisions.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.sa/privacy",
        mentionsLegalBases: true,
        mentionsErasure: true,
        mentionsAccess: true,
        mentionsMarketingOptout: true,
      }),
    ],
    expect: { "GCC-NOTICE": "pass", "GCC-MARKETING": "pass" },
  },
  {
    id: "latam-rights-full-set",
    because:
      "Access, correction and erasure together are the ARCO set the Mexican aviso must state, the Art. 18 enumeration under LGPD, and - with the AAIP clause and stated purposes - the Argentine and Colombian notice items at once; each statute is read against its own list, and here every list is complete.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.mx/aviso",
        mentionsAccess: true,
        mentionsCorrection: true,
        mentionsErasure: true,
        mentionsComplaint: true,
        mentionsLegalBases: true,
        mentionsTransfers: true,
      }),
    ],
    expect: {
      "MX-NOTICE": "pass",
      "AR-NOTICE": "pass",
      "CO-NOTICE": "pass",
      "LGPD-A18": "pass",
      "MX-TRANSFER": "pass",
    },
  },
];

export const A11Y_CASES: TruthCase[] = [
  {
    id: "images-without-alt-on-a-subpage",
    because:
      "Conformance under WCAG is per page. Two images without alt on any single page means the service does not satisfy 1.1.1, and reporting the site as compliant would be a false pass.",
    observation: [
      emptyA11y({
        markers: { ...emptyA11yMarkers(), imagesWithoutAlt: 2, imagesTotal: 2 },
        score: 88,
      }),
    ],
    expect: { "EAA-ALT": "fail" },
  },
  {
    id: "zoom-disabled",
    because:
      "A viewport that blocks scaling fails 1.4.4 outright, and no other good markup compensates for it.",
    observation: [
      emptyA11y({
        markers: { ...emptyA11yMarkers(), zoomDisabled: true },
        score: 90,
      }),
    ],
    expect: { "EAA-ZOOM": "fail" },
  },
  {
    id: "unlabelled-form-control",
    because:
      "A control without a programmatic label is unusable by a screen reader, which fails 3.3.2 and 1.3.1 together.",
    observation: [
      emptyA11y({
        markers: {
          ...emptyA11yMarkers(),
          formControls: 3,
          unlabelledControls: 1,
        },
        score: 80,
      }),
    ],
    expect: { "EAA-LABEL": "fail" },
  },
  {
    id: "skipped-heading-levels",
    because:
      "A skipped heading level breaks the structure a screen-reader user navigates by, so 1.3.1 fails.",
    observation: [
      emptyA11y({
        markers: {
          ...emptyA11yMarkers(),
          headingsSkips: 2,
          headingOutline: ["1. Home", "3. Pricing"],
        },
        score: 84,
      }),
    ],
    expect: { "EAA-HEADINGS": "fail" },
  },
  {
    id: "clean-markers",
    because:
      "Language, title, landmarks, zoom, focus and a statement are all present. Where there is nothing to test - no images, no form controls - the control is unknown rather than pass, because absence of evidence and evidence of absence are different findings.",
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
    because:
      "EAA Art. 14 requires a statement, so its absence is a failure of that article. ADA Title III is litigated rather than governed by a statutory publication duty, so a missing statement there is a warn - the engine's split is deliberate and is followed here.",
    observation: [
      emptyA11y({
        accessibilityStatement: {
          present: false,
          url: null,
          mentionsWcag: false,
        },
        score: 92,
      }),
    ],
    expect: { "EAA-STATEMENT": "fail", "ADA-STATEMENT": "warn" },
  },
  {
    id: "measured-clean-passes-the-automated-family",
    because:
      "A scan that ran and measured zero violations is affirmative evidence the rendered page passes every automated WCAG 2.2 AA check — the same standard the consent probe sets: a measurement outranks a heuristic.",
    observation: [
      emptyA11y({
        axe: { ran: true, reason: null, violations: [] },
        score: 100,
      }),
    ],
    expect: { "EAA-AXE": "pass" },
  },
  {
    id: "measured-serious-violation-fails-the-automated-family",
    because:
      "axe-core found a serious violation in the rendered page — a contrast or name-role-value failure a static read cannot see. The measurement is what a visitor's browser met, and it fails the control even where the markers are clean.",
    observation: [
      emptyA11y({
        markers: { ...emptyA11yMarkers(), hasLang: true, hasTitle: true },
        axe: {
          ran: true,
          reason: null,
          violations: [
            {
              rule: "color-contrast",
              criterion: "1.4.3",
              impact: "serious",
              help: "Elements must meet minimum color contrast ratio thresholds",
              nodes: 4,
              target: "div.hero > p",
            },
          ],
        },
        score: 90,
      }),
    ],
    expect: { "EAA-AXE": "fail" },
  },
  {
    id: "unmeasured-automated-family-warns-never-passes",
    because:
      "Where the scan did not run — no browser, or no document — the rendered page was not measured, and a pass would assert a conformance nobody checked.",
    observation: [
      emptyA11y({
        axe: {
          ran: false,
          reason: "no browser is installed on this host",
          violations: [],
        },
        score: 95,
      }),
    ],
    expect: { "EAA-AXE": "unknown" },
  },
];

export const TRACKER_CASES: TruthCase[] = [
  {
    id: "eu-hosted-with-us-analytics",
    because:
      "A service established in the Union sending data to a US-resident analytics controller is a Chapter V transfer surface and must be reported as one.",
    observation: [
      [tracker({ countryHint: "US", transfersOutsideEu: true })],
      true,
      "EU",
    ],
    expect: { "GDPR-A44": "fail" },
  },
  {
    id: "eu-to-eu-vendor",
    because:
      "A vendor established in the Union is not a Chapter V transfer, but it is still a third-party processor whose transfer register the controller must maintain and keep current. The engine's severity map places a known-EU vendor in the middle band, which is the honest reading: no transfer tool is required, and the register itself is not verifiable from outside.",
    observation: [
      [
        tracker({
          countryHint: "DE",
          transfersOutsideEu: false,
          name: "Example Analytics DE",
        }),
      ],
      true,
      "EU",
    ],
    expect: { "GDPR-A44": "warn" },
  },
  {
    id: "no-third-party-at-all",
    because:
      "The client-side inventory can only see what fetched pages declare and what a rendered page requested. An empty list is therefore 'none detected', not 'none exists', so Chapter V is untested rather than satisfied - the same distinction the engine makes everywhere else between absence of evidence and evidence of absence.",
    observation: [[], true, "EU"],
    expect: { "GDPR-A44": "unknown" },
  },
];

export const IMPRESSUM_CASES: TruthCase[] = [
  {
    id: "impressum-complete",
    because:
      "Section 5(1) TMG is satisfied by both name and address being immediately accessible.",
    observation: [
      emptyImpressum({
        detected: true,
        hasCompanyName: true,
        hasPostalAddress: true,
      }),
    ],
    expect: { "DDG-5-IDENT": "pass", "DDG-5-CONTACT": "pass" },
  },
  {
    id: "impressum-missing-address",
    because:
      "The identity duty is name and postal address, so an address gap is a failure of § 5(1) No. 1 rather than a warning. The contact control is separate: email and telephone are both present in this case, so that control passes on its own terms.",
    observation: [
      emptyImpressum({
        detected: true,
        hasCompanyName: true,
        hasPostalAddress: false,
      }),
    ],
    expect: { "DDG-5-IDENT": "fail", "DDG-5-CONTACT": "pass" },
  },
  {
    id: "no-impressum-found",
    because:
      "No imprint anywhere on a German-facing site fails the obligation outright.",
    observation: [
      emptyImpressum({
        detected: false,
        url: null,
        hasCompanyName: false,
        hasPostalAddress: false,
      }),
    ],
    expect: { "DDG-5-IDENT": "fail" },
  },
];

export const AIACT_CASES: TruthCase[] = [
  {
    id: "ai-surface-without-disclosure",
    because:
      "An AI system in scope with no disclosure fails Art. 50, whose duty is to tell the person they are dealing with a machine.",
    observation: [
      emptyAiAct({
        aiSurfaces: [
          { kind: "chatbot", vendor: "Example AI", evidence: "/widget.js" },
        ],
        disclosurePresent: false,
      }),
    ],
    expect: { "AI-A50-1": "fail" },
  },
  {
    id: "ai-surface-with-disclosure",
    because:
      "A disclosed chatbot meets Art. 50's requirement to inform, so the control passes.",
    observation: [
      emptyAiAct({
        aiSurfaces: [
          { kind: "chatbot", vendor: "Example AI", evidence: "/widget.js" },
        ],
        disclosurePresent: true,
      }),
    ],
    expect: { "AI-A50-1": "pass" },
  },
  {
    id: "no-ai-surface",
    because:
      "With no AI surface detected in the client-side inventory there is nothing for Art. 50 to bite on, but an empty list is 'none detected' rather than 'none exists' - a server-side model or a chatbot loaded on a page the crawl never reached would not appear. The control is untested rather than satisfied.",
    observation: [emptyAiAct()],
    expect: { "AI-A50-1": "unknown" },
  },
  {
    id: "synthetic-media-unlabelled-fails-the-prc-labelling-duty",
    because:
      "Synthetic media without visible labelling fails the CAC Measures of 1 September 2025 on their own terms: the Chinese duty is a per-item visible marking obligation enforced by campaign, where the EU Art. 50(2) control only warns about the machine-readable layer.",
    observation: [
      emptyAiAct({
        syntheticMediaMarkers: ["og:image marked synthetic"],
        deepfakeLabelling: false,
      }),
    ],
    expect: { "CN-AIGC-LABEL": "fail", "AI-A50-2": "fail" },
  },
  {
    id: "labelled-synthetic-media-clears-the-duty",
    because:
      "Where the markers exist and labelling language accompanies them, the visible-marking limb of the Measures is satisfied on the crawl's evidence; the metadata limb is named in the detail rather than assumed either way.",
    observation: [
      emptyAiAct({
        syntheticMediaMarkers: ["og:image marked synthetic"],
        deepfakeLabelling: true,
      }),
    ],
    expect: { "CN-AIGC-LABEL": "pass", "AI-A50-3": "pass" },
  },
  {
    id: "no-synthetic-media-no-labelling-duty",
    because:
      "With no synthetic media in the crawl the labelling duty has nothing to attach to, and the control passes on the absence of the artefact rather than being left untested - there is no synthetic content to label.",
    observation: [emptyAiAct()],
    expect: { "CN-AIGC-LABEL": "pass" },
  },
];

export const DARKPATTERN_CASES: TruthCase[] = [
  {
    id: "confirmshaming-present",
    because:
      "Wording that frames refusal as a loss is an interface pattern DSA Art. 25(1)(a) prohibits, so the control fails.",
    observation: [
      emptyDarkPatterns({
        confirmshaming: ["No thanks, I don't want to save money"],
        score: 70,
      }),
    ],
    expect: { "DSA-A25": "fail" },
  },
  {
    id: "clean-interface",
    because:
      "No unfair interface constructs detected is what Art. 25 asks for.",
    observation: [emptyDarkPatterns({ score: 100 })],
    expect: { "DSA-A25": "pass" },
  },
  {
    id: "forced-action-present",
    because:
      "Forced action under Art. 25(1)(b) is serious, but the engine's severity map reserves `fail` for the constructs the CJEU and the Commission treat as presumptively invalid - confirmshaming, preselection, misdirected hierarchy and hidden mandatory links. Forced action alone sits in the middle band, which is a defensible policy rather than a defect.",
    observation: [
      emptyDarkPatterns({
        forcedAction: ["Consent to marketing bundled with account creation"],
        score: 60,
      }),
    ],
    expect: { "DSA-A25": "warn" },
  },
];

const emptyInternationalExtras = (
  over: Partial<InternationalExtras> = {},
): InternationalExtras => ({
  childDirected: false,
  videoEmbeds: 0,
  supportDisclosure: false,
  trackerCount: 0,
  ...over,
});

/**
 * Truth cases for evalInternational - the second wave of instruments (CRA,
 * UCPD, PIPEDA, FADP, the Australian APPs, POPIA, PIPL, the state consumer
 * privacy acts, COPPA and the VPPA). Each case fixes one observation and the
 * verdict the control must take on it, so a later refactor that changes the
 * outcome is caught rather than silently shipped.
 */
export const INTERNATIONAL_CASES: TruthCase[] = [
  {
    id: "no-security-contact-no-notice",
    because:
      "Three instruments, three independent observations from one crawl: no security contact fails the CRA disclosure control, HTTPS without HSTS lands on the transport warn path, and no privacy notice fails PIPEDA Principle 8 and FADP Art. 19.",
    observation: [
      emptyTransparency(),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: {
      "CRA-13-CVD": "fail",
      "CRA-13-PROT": "warn",
      "CA-12-OPEN": "fail",
      "CH-19-INFO": "fail",
    },
  },
  {
    id: "security-txt-and-hsts-present",
    because:
      "A valid security.txt is the crawlable evidence of the coordinated vulnerability disclosure channel Annex I Part II point (5) requires, and a 365-day HSTS policy clears the transport floor both CRA and PIPEDA Principle 7 are judged against.",
    observation: [
      emptyTransparency({
        privacyPolicyUrl: "https://example.ch/privacy",
        noticePagesRead: 1,
      }),
      emptyConsent(),
      emptyHeaders({
        hsts: {
          present: true,
          value: "max-age=31536000; includeSubDomains",
          maxAge: 31_536_000,
          includeSubDomains: true,
          preload: false,
        },
        securityTxt: {
          foundAt: "/.well-known/security.txt",
          status: 200,
          contact: ["mailto:sec@example.ch"],
          expires: "2027-01-01",
          policy: [],
          ack: [],
          hiring: null,
          canonical: null,
          valid: true,
          issues: [],
        },
      }),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: {
      "CRA-13-CVD": "pass",
      "CRA-13-PROT": "pass",
      "CH-19-INFO": "pass",
      "CA-12-OPEN": "pass",
    },
  },
  {
    id: "aggressive-interface",
    because:
      "Confirm-shaming and forced action are the Art. 8 patterns the detector reports and the control fails on them; the false-scarcity claim fails UCPD Art. 5(3) on its own evidence, independently of the other patterns.",
    observation: [
      emptyTransparency(),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns({
        confirmshaming: ["No thanks, I don't like saving money"],
        forcedAction: ["You must create an account to continue"],
        urgentLanguage: ["Only 1 left - reserved in your cart"],
        score: 45,
      }),
      emptyInternationalExtras(),
    ],
    expect: { "UCPD-8-AGG": "fail", "UCPD-5-URGENT": "fail" },
  },
  {
    id: "clean-interface",
    because:
      "Absence of the patterns is the pass condition for the UCPD controls - no hidden mandatory links, no urgency claims, no disguised ads - and PIPEDA's consent control stays an unknown when no banner exists to judge.",
    observation: [
      emptyTransparency(),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns({ score: 100 }),
      emptyInternationalExtras(),
    ],
    expect: {
      "UCPD-8-AGG": "pass",
      "UCPD-7-OMIT": "pass",
      "UCPD-5-URGENT": "pass",
      "UCPD-AI13-ADS": "pass",
      "CA-7-CONSENT": "unknown",
    },
  },
  {
    id: "banner-without-prior-consent",
    because:
      "A recorded consent banner with no prior consent is the pre-consent processing state PIPEDA Principle 3 (s. 7) forbids, so the control fails on the consent observation rather than on the notice.",
    observation: [
      emptyTransparency(),
      emptyConsent({
        bannerDetected: true,
        priorConsent: false,
        preConsentTrackers: ["tracker.example"],
      }),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: { "CA-7-CONSENT": "fail" },
  },
  {
    id: "collect-without-notice",
    because:
      "Collection fields with no published notice is exactly the APP 5.1 failure mode - information is taken before any notice exists to accompany it - while the APP 1.3 policy control fails on the same input for its own reason.",
    observation: [
      emptyTransparency({ piiCollectingFields: ["email", "postcode"] }),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: { "AU-APP5-NOTICE": "fail", "AU-APP1-POLICY": "fail" },
  },
  {
    id: "regulator-reference-without-notice",
    because:
      "POPIA s. 18(1)(h)(v) is specifically about carrying the Information Regulator complaint right: a complaint reference passes it even though the wider s. 18 notice control fails on the missing notice - the two duties are separate.",
    observation: [
      emptyTransparency({ mentionsComplaint: true }),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: { "ZA-18-REGULATOR": "pass", "ZA-18-NOTICE": "fail" },
  },
  {
    id: "withdrawal-route-present",
    because:
      "PIPL Art. 15 asks whether a convenient withdrawal route exists; the route in the crawled text passes the control on its own.",
    observation: [
      emptyTransparency({ mentionsConsentWithdrawal: true }),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: { "CN-15-WITHDRAW": "pass" },
  },
  {
    id: "withdrawal-route-absent",
    because:
      "Without the route the control warns rather than fails: consent may still be withdrawable through a channel the crawl did not read, so the verdict goes to the manual workstream instead of inventing a breach.",
    observation: [
      emptyTransparency(),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: { "CN-15-WITHDRAW": "warn" },
  },
  {
    id: "notice-without-appeal",
    because:
      "The appeal duty (Va. Code § 59.1-577(C), Conn. Gen. Stat. § 42-518(d)) fails when the published notice carries no appeal process, while the notice control itself passes - a notice can exist and still be non-compliant.",
    observation: [
      emptyTransparency({ privacyPolicyUrl: "https://example.com/privacy" }),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: { "US-SP-NOTICE": "pass", "US-SP-APPEAL": "fail" },
  },
  {
    id: "gpc-acknowledged",
    because:
      "An acknowledged Global Privacy Control reference passes Colorado's universal opt-out control: the crawl can prove the signal is engaged with, and the implementation check is called out in the detail text rather than assumed either way.",
    observation: [
      emptyTransparency({ mentionsGpc: true }),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras(),
    ],
    expect: { "US-SP-UOOM": "pass" },
  },
  {
    id: "child-site-without-children-notice",
    because:
      "A scoped child-directed site with no children's privacy reference fails 16 C.F.R. § 312.4, has no § 312.6 parental review route to point at, and warns on § 312.10 because a retention policy cannot attach to a section that does not exist.",
    observation: [
      emptyTransparency(),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras({ childDirected: true }),
    ],
    expect: {
      "US-COPPA-NOTICE": "fail",
      "US-COPPA-REVIEW": "fail",
      "US-COPPA-RETENTION": "warn",
    },
  },
  {
    id: "no-video-player",
    because:
      "The VPPA control is scoped by observation: with no video player on the crawl it returns 'na' and drops out of the score denominator instead of pretending a review happened.",
    observation: [
      emptyTransparency(),
      emptyConsent(),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras({ trackerCount: 7 }),
    ],
    expect: { "US-VPPA-DISC": "na" },
  },
  {
    id: "video-embed-without-consent",
    because:
      "An embedded player alongside third-party trackers with no recorded consent is the § 2710(b)(1) failure mode: viewing activity reaches third parties with no consent gate in front of it.",
    observation: [
      emptyTransparency(),
      emptyConsent({ bannerDetected: false, priorConsent: false }),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras({ videoEmbeds: 2, trackerCount: 7 }),
    ],
    expect: { "US-VPPA-DISC": "fail" },
  },
  {
    id: "video-embed-behind-consent",
    because:
      "With a consent gate recording prior consent the same embed warns instead of failing: consent exists, but whether it is informed written consent under § 2710(b)(2)(B) is a manual question the crawl cannot settle.",
    observation: [
      emptyTransparency(),
      emptyConsent({ bannerDetected: true, priorConsent: true }),
      emptyHeaders(),
      emptyDarkPatterns(),
      emptyInternationalExtras({ videoEmbeds: 2, trackerCount: 7 }),
    ],
    expect: { "US-VPPA-DISC": "warn" },
  },
];
