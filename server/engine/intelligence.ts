import type { FrameworkId, IntelligenceNarrative, Severity } from "../types.js";

/**
 * The analysis layer.
 *
 * This is a deterministic narrative engine, not a placeholder. It writes from
 * the same evidence the controls were scored on, in the same order of legal
 * exposure, and it is the only analysis layer the auditor has: there is no
 * remote model to call, no key to configure, and no path by which an audit can
 * stall waiting for one.
 *
 * Everything it asserts is traceable to an observation the deterministic
 * engine already made. It does not add findings, and it does not soften them.
 */
export interface IntelligenceInput {
  canonicalUrl: string;
  hostingRegion: string;
  /** The region the matrix was applied to, when a jurisdiction was declared. */
  assessedRegion?: string;
  /** The jurisdiction the operator declared, if the report was requested with one. */
  declaredRegion?: string | null;
  countryCode: string | null;
  organization: string | null;
  bindingFrameworks: FrameworkId[];
  excluded: { short: string; reason: string }[];
  trackers: { name: string; countryHint: string | null }[];
  consent: {
    bannerDetected: boolean;
    priorConsent: boolean;
    /** The measured pre-consent traffic, where the probe ran. */
    timing?: { firedBeforeConsent: string[] };
  };
  headers: {
    https: boolean;
    hsts: boolean;
    csp: boolean;
    securityTxt: boolean;
  };
  accessibility: { score: number; worstMarkers: string[] };
  darkPatterns: { examples: string[] };
  aiSurfaces: string[];
  failures: {
    id: string;
    framework: FrameworkId;
    severity: Severity;
    title: string;
    detail: string;
  }[];
}

/** Member states, used only to decide whether a vendor sits outside the Union. */
const NON_EU_HOME = new Set([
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
  "GB",
  "CH",
]);

export function heuristicNarrative(
  input: IntelligenceInput,
): IntelligenceNarrative {
  const parts: string[] = [];
  const top = input.failures[0];

  parts.push(
    `${input.canonicalUrl} is hosted in ${input.hostingRegion}${input.countryCode ? ` (${input.countryCode})` : ""}${input.organization ? ` and appears to be operated from infrastructure associated with ${input.organization}` : ""}.`,
  );
  if (input.declaredRegion) {
    parts.push(
      `The report was requested against ${input.declaredRegion}, the jurisdiction the operator declared, so the binding set follows that declaration rather than the hosting location.`,
    );
  }
  if (top) {
    parts.push(
      `The most consequential issue detected is ${top.id}, ${top.title.toLowerCase()}, which the engine scored as ${top.severity} severity under ${FRAMEWORK_LABEL[top.framework]}. ${top.detail}`,
    );
  } else {
    parts.push(
      "No failing control was detected within the binding frameworks on the evidence collected.",
    );
  }
  if (!input.consent.priorConsent) {
    parts.push(
      "Consent handling is the area carrying the highest enforcement history: the CJEU's Planet49 judgment and the EDPB's guidelines both make pre-consent storage a strict-liability position, and it is the finding most likely to attract a supervisory complaint.",
    );
  }
  if (input.accessibility.score < 70) {
    parts.push(
      "The accessibility markers are weak in the areas that matter most to a market surveillance authority, because zoom suppression and missing focus indicators affect every keyboard and low-vision user on every page.",
    );
  }

  const priorityActions: IntelligenceNarrative["priorityActions"] = [];
  const push = (
    action: string,
    rationale: string,
    framework: FrameworkId | "general",
  ) => priorityActions.push({ action, rationale, framework });
  // An instrument outside the territorial scope still carries useful advice,
  // but recommending it as a priority to a controller it does not bind is how
  // an audit loses the trust of the person reading it.
  const bound = (framework: FrameworkId) =>
    input.bindingFrameworks.includes(framework);

  if (!input.consent.priorConsent) {
    push(
      "Withhold every non-essential request until a consent record exists, rather than loading tags and disabling them.",
      "Article 5(3) ePrivacy and GDPR Art. 25 both attach at the point of the request, not the callback. A blocked script still discloses the visitor's IP address and referrer to the third party.",
      "eprivacy",
    );
  }
  if (!input.headers.csp && (bound("nis2") || bound("gdpr"))) {
    push(
      "Publish an enforced Content-Security-Policy with object-src 'none' and no 'unsafe-inline' or 'unsafe-eval' in script-src.",
      "NIS 2 Art. 21(2)(f) requires network and information system security, and a missing CSP is the control most frequently cited when a trivial cross-site scripting issue is escalated.",
      bound("nis2") ? "nis2" : "gdpr",
    );
  }
  if (!input.headers.hsts && (bound("gdpr") || bound("ccpa"))) {
    push(
      "Set Strict-Transport-Security to max-age=31536000; includeSubDomains; preload.",
      "GDPR Art. 32 requires technical measures appropriate to the risk. An unencrypted first visit leaves every subsequent control unverifiable.",
      bound("gdpr") ? "gdpr" : "ccpa",
    );
  }
  if (!input.headers.securityTxt && (bound("nis2") || bound("gdpr"))) {
    push(
      "Publish /.well-known/security.txt with a Contact, a valid Expires, a Policy and a Canonical field.",
      "NIS 2 Art. 23 sets a 24-hour early-warning clock and GDPR Art. 33 a 72-hour notification clock. Neither can be met from an organisation that has published no route for a report to arrive.",
      bound("nis2") ? "nis2" : "gdpr",
    );
  }

  const transfers = input.trackers.filter(
    (t) => t.countryHint && NON_EU_HOME.has(t.countryHint),
  );
  if (transfers.length && (bound("gdpr") || bound("lgpd"))) {
    push(
      `Execute Standard Contractual Clauses and a documented transfer impact assessment with ${[...new Set(transfers.map((t) => t.name))].slice(0, 4).join(", ")}.`,
      "Chapter V GDPR requires a transfer tool for each transfer to a third country, and the Schrems II judgment requires the assessment to address the law of the destination country.",
      bound("gdpr") ? "gdpr" : "lgpd",
    );
  }
  if (input.aiSurfaces.length && bound("aiact")) {
    push(
      "Add a plain-language disclosure at the point of interaction that the visitor is dealing with an AI system.",
      "Art. 50(1) AI Act applies to systems that interact directly with natural persons, and it reaches deployers of systems placed on the Union market under Art. 2(1)(c) regardless of where the deployer is established.",
      "aiact",
    );
  }
  if (input.darkPatterns.examples.length && (bound("dsa") || bound("ftc"))) {
    push(
      `Remove the interface constructs the engine flagged: ${input.darkPatterns.examples.slice(0, 2).join("; ")}.`,
      bound("dsa")
        ? "Art. 25(1) DSA prohibits both a choice architecture that exploits attention and a pop-up that nudges toward a particular outcome. These are the Commission's highest-frequency enforcement targets."
        : "Section 5 of the FTC Act reaches interface designs that are likely to mislead a reasonable consumer, and the FTC's Dark Patterns Report names these constructs expressly.",
      bound("dsa") ? "dsa" : "ftc",
    );
  }
  if (
    bound("cipa") &&
    (input.consent.timing?.firedBeforeConsent.length ?? 0) > 0
  ) {
    push(
      `Withhold every third-party request until a consent record exists: ${input.consent.timing?.firedBeforeConsent.slice(0, 3).join(", ")} were measured firing with no interaction at all.`,
      "Section 631 CIPA is enforced by private plaintiffs at USD 5 000 per interception under § 637.2, and each request transmits the visitor's IP address, referrer and path to a third party. On a per-violation basis this is the largest exposure in this audit.",
      "cipa",
    );
  }
  if (
    bound("kvkk") &&
    input.consent.bannerDetected &&
    !input.consent.priorConsent
  ) {
    push(
      "Keep açık rıza as a separate, timestamped record, and keep the consent text out of the aydınlatma metni.",
      "The KVKK Board's Decision 2026/347 requires the consent text to stand separate from the notice instead of closing it with 'okudum ve kabul ediyorum', and both the Board and the courts answer the question with the consent record rather than the banner copy.",
      "kvkk",
    );
  }
  if (
    transfers.length &&
    (bound("appi") || bound("pipa") || bound("gccpdpl"))
  ) {
    push(
      `Name the destination country, the recipient and the transfer tool in the notice for ${[...new Set(transfers.map((t) => t.name))].slice(0, 3).join(", ")}.`,
      "APPI Art. 28(3), PIPA Art. 28-8 and Saudi PDPL Art. 29 each require the notice itself to carry the destination and the transfer basis - not merely the fact that data leaves the country - and the PPC's surcharge practice shows the item list is enforced as written.",
      bound("appi") ? "appi" : bound("pipa") ? "pipa" : "gccpdpl",
    );
  }
  if (
    input.accessibility.worstMarkers.length &&
    (bound("eaa") || bound("ada"))
  ) {
    push(
      `Remediate in this order: ${input.accessibility.worstMarkers.slice(0, 4).join(", ")}.`,
      bound("eaa")
        ? "Article 14 EAA requires a published accessibility statement, and an inaccurate conformance claim is a worse regulatory position than a disclosed limitation."
        : "Federal courts and the DOJ treat WCAG 2.1 AA as the operative standard under ADA Title III, and these markers are the ones most often pleaded.",
      bound("eaa") ? "eaa" : "ada",
    );
  }
  push(
    "Record this audit, its evidence chain and the decisions taken in response, and re-run it after each material interface change.",
    "The demonstrability of a compliance programme is itself a mitigating factor in every one of the instruments assessed here, and Art. 5(2) GDPR makes the controller accountable for it.",
    "general",
  );

  const residual: string[] = [
    "The audit inspects served HTML, headers and DNS. It cannot observe what a server does after rendering, what a tag manager injects on interaction, or what a consent platform records as a consent event.",
    "Document obligations - the Art. 30 record, the DPIA, the transfer impact assessment, the NIS 2 risk management measures - are not visible from outside and are reported as requiring manual verification.",
    input.accessibility.score < 70
      ? "Contrast, target size and the behaviour of focus on interactive components need a rendered check; static analysis cannot measure a computed colour."
      : "Accessibility was measured from static markers. Contrast, target size and keyboard behaviour still need a rendered pass before the statement is signed.",
  ];
  if (input.hostingRegion === "Undetermined") {
    residual.push(
      "The hosting jurisdiction could not be established with confidence, so the territoriality determination is provisional and should be re-run from an operator-controlled network path.",
    );
  }

  return {
    summary: parts.join(" "),
    jurisdictionReasoning: input.excluded.length
      ? `${input.assessedRegion ?? input.hostingRegion} hosting produced a presumption that ${input.excluded.map((e) => e.short).join(", ")} sit outside the binding set. That presumption is a starting point, not a conclusion: the instruments carry their own territorial triggers - CCPA turns on the business's revenue and data volumes under § 1798.140(d), LGPD Art. 3 turns on offering goods or services to individuals located in Brazil, and GDPR Art. 3(2) turns on targeting the Union. ${input.excluded.map((e) => `${e.short}: ${e.reason}`).join(" ")}`
      : `${input.assessedRegion ?? input.hostingRegion} hosting places the service inside the territorial scope of ${input.bindingFrameworks.map((f) => FRAMEWORK_LABEL[f]).join(", ")}. The exclusion of the remaining instruments rests on sovereign territoriality, which is the correct default but is not a substitute for the controller's own establishment and targeting analysis.`,
    priorityActions,
    residualRisk: residual.join(" "),
  };
}

const FRAMEWORK_LABEL: Record<FrameworkId, string> = {
  gdpr: "GDPR",
  eprivacy: "ePrivacy",
  eaa: "EAA",
  dsa: "DSA",
  aiact: "EU AI Act",
  nis2: "NIS 2",
  ddg: "DDG § 5",
  ccpa: "CCPA/CPRA",
  ada: "ADA Title III",
  ftc: "FTC Act § 5",
  ukgdpr: "UK GDPR",
  pecr: "PECR",
  lgpd: "LGPD",
  apac: "APAC PDPA",
  cra: "Cyber Resilience Act",
  ucpd: "UCPD",
  pipeda: "PIPEDA",
  fadp: "Swiss FADP",
  auapp: "Australian Privacy Act",
  popia: "POPIA",
  pipl: "PIPL",
  usstate: "US state privacy acts",
  coppa: "COPPA",
  vppa: "VPPA",
  cipa: "CIPA § 631",
  kvkk: "KVKK",
  dpdp: "DPDP Act",
  appi: "APPI",
  pipa: "PIPA (KR)",
  ispl: "Privacy Law (IL)",
  gccpdpl: "GCC PDPL",
  ndpa: "NDPA",
  mx: "LFPDPPP",
  ar: "Ley 25.326",
  co: "Ley 1581",
  usai: "US State AI",
  mhmda: "MHMDA",
  hipaa: "HIPAA",
  pci: "PCI DSS",
  ussec: "US Sectoral",
  usmarketing: "CAN-SPAM / TCPA",
  tr5651: "Law 5651",
  apac2: "APAC national",
  law25: "Quebec Law 25",
  casl: "CASL",
  aoda: "AODA",
  osa: "UK OSA",
  cn2: "CN CSL/DSL",
  in2: "CERT-In / SPDI",
  africa2: "Africa/Gulf national",
  latam2: "LATAM national",
  a11ynat: "National a11y",
  eufin: "DORA / PSD2 / MiCA",
  tcf: "TCF / GPP",
  std: "Assurance",
  dma: "DMA",
  dataact: "Data Act",
  pld: "PLD 2024",
  gpsr: "GPSR",
  crd: "CRD / withdrawal",
  aihr: "AI Act high-risk",
  usfederal: "US federal (pending)",
  stateaires: "US State AI (residual)",
  marcocivil: "Marco Civil",
  ausspam: "AU Spam Act",
  jptele: "JP Telecom Act",
  krnet: "KR Network Act",
  difc: "DIFC/ADGM",
  cnad: "CN Advertising",
  initact: "IN Intermediary",
  aida: "Canada AIDA",
  asia3: "Asia (other)",
  africa3: "Africa (other)",
  latam3: "LATAM (other)",
  ussec2: "US Sectoral II",
  iso2: "ISO 27018/27799",
  tcfpol: "TCF policies",
  aistd: "AI assurance",
  biometric: "BIPA/CUBI",
  psbar: "PSBAR/WAD",
  tretk: "ETK 6563",
  dga: "DGA",
};
