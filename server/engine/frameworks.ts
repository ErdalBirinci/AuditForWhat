import type { ControlDef, FrameworkDef, FrameworkId, Severity } from "../types.js";

export const FRAMEWORKS: Record<FrameworkId, FrameworkDef> = {
  gdpr: {
    id: "gdpr", name: "General Data Protection Regulation", short: "GDPR",
    family: "EU", citation: "Regulation (EU) 2016/679", homeRegions: ["EU", "DE"],
    regulator: "National supervisory authorities / EDPB", maxPenalty: "EUR 20 000 000 or 4% of global annual turnover",
  },
  eprivacy: {
    id: "eprivacy", name: "ePrivacy Directive", short: "ePrivacy",
    family: "EU", citation: "Directive 2002/58/EC, as construed in C-673/17 (Planet49)", homeRegions: ["EU", "DE"],
    regulator: "National telecom regulators", maxPenalty: "Set by member state transposition",
  },
  eaa: {
    id: "eaa", name: "European Accessibility Act", short: "EAA",
    family: "EU", citation: "Directive (EU) 2019/882; EN 301 549; WCAG 2.1 AA", homeRegions: ["EU", "DE"],
    regulator: "Market surveillance authorities", maxPenalty: "Up to EUR 5 000 000 or 1% of worldwide turnover under national transposition",
  },
  dsa: {
    id: "dsa", name: "Digital Services Act", short: "DSA",
    family: "EU", citation: "Regulation (EU) 2022/2065", homeRegions: ["EU", "DE"],
    regulator: "European Commission / national Digital Services Coordinators", maxPenalty: "6% of global annual turnover",
  },
  aiact: {
    id: "aiact", name: "EU Artificial Intelligence Act", short: "AI Act",
    family: "EU", citation: "Regulation (EU) 2024/1689, Art. 50", homeRegions: ["EU", "DE"],
    regulator: "National competent authorities / AI Office", maxPenalty: "EUR 15 000 000 or 3% of global annual turnover for Art. 50 breaches",
  },
  nis2: {
    id: "nis2", name: "Network and Information Security Directive 2", short: "NIS 2",
    family: "EU", citation: "Directive (EU) 2022/2555", homeRegions: ["EU", "DE"],
    regulator: "National CSIRTs / competent authorities", maxPenalty: "EUR 10 000 000 or 2% of global annual turnover for important entities",
  },
  ddg: {
    id: "ddg", name: "Digital Services Act (German) - Impressum", short: "DDG § 5",
    family: "DE", citation: "Digitale-Dienste-Gesetz § 5 (successor to TMG § 5)", homeRegions: ["DE"],
    regulator: "Competent higher administrative authority / Wettbewerbszentrale", maxPenalty: "Injunctive relief, competitor warnings, fines under national law",
  },
  ccpa: {
    id: "ccpa", name: "California Consumer Privacy Act as amended by the CPRA", short: "CCPA/CPRA",
    family: "US", citation: "Cal. Civ. Code § 1798.100 et seq.", homeRegions: ["US"],
    regulator: "California Privacy Protection Agency / Attorney General", maxPenalty: "USD 2 500 per violation, USD 7 500 per intentional violation or involving minors",
  },
  ada: {
    id: "ada", name: "Americans with Disabilities Act, Title III", short: "ADA Title III",
    family: "US", citation: "42 U.S.C. § 12181 et seq., applied through WCAG 2.1 AA", homeRegions: ["US"],
    regulator: "US Department of Justice / private enforcement", maxPenalty: "Injunctive relief, attorneys' fees; civil penalties in government actions",
  },
  ftc: {
    id: "ftc", name: "FTC Act, Section 5", short: "FTC Act § 5",
    family: "US", citation: "15 U.S.C. § 45(a) - unfair or deceptive acts or practices", homeRegions: ["US"],
    regulator: "Federal Trade Commission", maxPenalty: "Civil penalties, disgorgement, consent orders with 20-year monitoring",
  },
  ukgdpr: {
    id: "ukgdpr", name: "UK General Data Protection Regulation", short: "UK GDPR",
    family: "UK", citation: "UK GDPR read with the Data Protection Act 2018", homeRegions: ["UK"],
    regulator: "Information Commissioner's Office", maxPenalty: "GBP 17 500 000 or 4% of global annual turnover",
  },
  pecr: {
    id: "pecr", name: "Privacy and Electronic Communications Regulations", short: "PECR",
    family: "UK", citation: "SI 2003/2426, Reg. 6 and Reg. 22", homeRegions: ["UK"],
    regulator: "Information Commissioner's Office", maxPenalty: "Up to GBP 500 000",
  },
  lgpd: {
    id: "lgpd", name: "Lei Geral de Proteção de Dados", short: "LGPD",
    family: "BR", citation: "Lei nº 13.709/2018", homeRegions: ["BR"],
    regulator: "Autoridade Nacional de Proteção de Dados", maxPenalty: "Up to 2% of Brazilian revenue, capped at BRL 50 000 000 per infraction",
  },
  apac: {
    id: "apac", name: "APAC data protection baseline", short: "APAC PDPA",
    family: "APAC", citation: "Singapore PDPA 2012, Thailand PDPA 2019, Indonesia PDP Law 2022, Japan APPI", homeRegions: ["APAC"],
    regulator: "PDPC (SG), PDPC (TH), PDP Authority (ID), PPC (JP)", maxPenalty: "Jurisdiction specific; up to 4% of annual turnover in Singapore",
  },
};

const ctl = (id: string, framework: FrameworkId, article: string, title: string, severity: Severity, manualOnly = false): ControlDef =>
  ({ id, framework, article, title, severity, ...(manualOnly ? { manualOnly: true } : {}) });

export const CONTROLS: ControlDef[] = [
  // --- GDPR ---
  ctl("GDPR-A5C", "gdpr", "Art. 5(1)(c)", "Data minimisation - third-party collection surface", "high"),
  ctl("GDPR-A13", "gdpr", "Art. 13", "Information provided where personal data are collected", "high"),
  ctl("GDPR-A17", "gdpr", "Art. 17", "Right to erasure disclosed and actionable", "medium"),
  ctl("GDPR-A20", "gdpr", "Art. 20", "Right to data portability disclosed", "low"),
  ctl("GDPR-A25", "gdpr", "Art. 25", "Data protection by design and by default", "critical"),
  ctl("GDPR-A30", "gdpr", "Art. 30", "Records of processing activities signalled", "low", true),
  ctl("GDPR-A32", "gdpr", "Art. 32", "Security of processing - transport and header controls", "high"),
  ctl("GDPR-A33", "gdpr", "Art. 33", "Breach notification readiness", "medium"),
  ctl("GDPR-A35", "gdpr", "Art. 35", "Data protection impact assessment signalled", "medium", true),
  ctl("GDPR-A37", "gdpr", "Art. 37-39", "Data protection officer contact route", "medium"),
  ctl("GDPR-A44", "gdpr", "Arts. 44-49", "International transfers to third countries", "high"),
  ctl("GDPR-A77", "gdpr", "Art. 77", "Right to lodge a complaint with a supervisory authority", "low"),

  // --- ePrivacy ---
  ctl("EP-CONSENT", "eprivacy", "Art. 5(3); C-673/17", "Prior consent before storage or access on terminal equipment", "critical"),
  ctl("EP-REJECT", "eprivacy", "Art. 2(h); Art. 13(2)", "Reject-all offered with equal prominence to accept-all", "high"),
  ctl("EP-REVOKE", "eprivacy", "Art. 13(2)", "Consent withdrawal as easy as giving consent", "medium"),
  ctl("EP-GRANULAR", "eprivacy", "Art. 2(h)", "Granular per-purpose consent choices", "medium"),
  ctl("EP-POLICY", "eprivacy", "Art. 13(1)", "Cookie information notice", "medium"),

  // --- EAA / EN 301 549 / WCAG 2.1 AA ---
  ctl("EAA-LANG", "eaa", "EN 301 549 cl. 9.1.1.1 / WCAG 2.1 AA 3.1.1", "Page language declared", "high"),
  ctl("EAA-TITLE", "eaa", "WCAG 2.1 AA 2.4.2", "Document has a descriptive title", "medium"),
  ctl("EAA-ALT", "eaa", "WCAG 2.1 AA 1.1.1", "Non-text content has text alternatives", "high"),
  ctl("EAA-LABEL", "eaa", "WCAG 2.1 AA 1.3.1, 3.3.2, 4.1.2", "Form controls have programmatic labels", "high"),
  ctl("EAA-HEADINGS", "eaa", "WCAG 2.1 AA 1.3.1", "Heading structure supports navigation", "medium"),
  ctl("EAA-LANDMARK", "eaa", "WCAG 2.1 AA 1.3.1", "Structural landmarks present", "medium"),
  ctl("EAA-SKIP", "eaa", "WCAG 2.1 AA 2.4.1", "Skip navigation mechanism", "medium"),
  ctl("EAA-ZOOM", "eaa", "WCAG 2.1 AA 1.4.4, 1.4.10", "Reflow and zoom not disabled", "high"),
  ctl("EAA-FOCUS", "eaa", "WCAG 2.1 AA 2.4.7", "Visible focus indicator not removed by author CSS", "high"),
  ctl("EAA-TABINDEX", "eaa", "WCAG 2.1 AA 2.4.3", "Positive tabindex values", "medium"),
  ctl("EAA-LINKTEXT", "eaa", "WCAG 2.1 AA 2.4.4", "Link purpose determinable from link text alone", "low"),
  ctl("EAA-REDUCED", "eaa", "WCAG 2.1 AA 2.3.3 (AAA) / 2.2.2 (A)", "Motion and auto-updating content honoured", "medium"),
  ctl("EAA-CAPTIONS", "eaa", "WCAG 2.1 AA 1.2.2", "Captions for pre-recorded video", "high"),
  ctl("EAA-FORMAUTOCOMP", "eaa", "WCAG 2.1 AA 1.3.5", "Input purpose for personal data fields", "medium"),
  ctl("EAA-ERRORS", "eaa", "WCAG 2.1 AA 3.3.1", "Error identification mechanism", "medium"),
  ctl("EAA-CONTRAST", "eaa", "WCAG 2.1 AA 1.4.3, 1.4.11", "Contrast minimum of 4.5:1 for text and 3:1 for UI components", "high", true),
  ctl("EAA-TARGET", "eaa", "WCAG 2.2 AA 2.5.8", "Target size minimum of 24 by 24 CSS pixels", "medium", true),
  ctl("EAA-STATEMENT", "eaa", "Directive (EU) 2019/882 Art. 14", "Accessibility statement published", "high"),
  ctl("EAA-MARK", "eaa", "Directive (EU) 2019/882", "Conformance and accessibility contact route", "medium", true),

  // --- DSA ---
  ctl("DSA-A15", "dsa", "Art. 15(1)", "Terms and conditions disclose the essential contractual elements", "medium"),
  ctl("DSA-A17", "dsa", "Art. 17", "Internal complaint-handling mechanism available", "medium"),
  ctl("DSA-A24", "dsa", "Art. 24(1)", "Advertising presented as such", "high"),
  ctl("DSA-A25", "dsa", "Art. 25(1)", "No dark patterns in interface design", "critical"),
  ctl("DSA-A25P", "dsa", "Art. 25(1)(a)-(b)", "No deceptive design exploiting attention or errors", "high"),
  ctl("DSA-A30", "dsa", "Art. 30", "Traders identified and information provided", "medium"),
  ctl("DSA-A39", "dsa", "Art. 39", "Advertisement repository access (VLOP designation dependent)", "low", true),

  // --- EU AI Act ---
  ctl("AI-A50-1", "aiact", "Art. 50(1)", "Natural persons informed they are interacting with an AI system", "high"),
  ctl("AI-A50-2", "aiact", "Art. 50(2)", "Synthetic audio, image, video or text content marked as manipulatively generated", "high"),
  ctl("AI-A50-3", "aiact", "Art. 50(4)", "Deepfakes disclosed and annotated", "high"),
  ctl("AI-A14", "aiact", "Art. 14", "Human oversight arrangements", "medium", true),
  ctl("AI-A13", "aiact", "Art. 13", "Transparency and provision of information to deployers", "medium", true),

  // --- NIS 2 ---
  ctl("NIS-21B", "nis2", "Art. 21(2)(b)", "Incident handling policies and procedures", "medium"),
  ctl("NIS-21E", "nis2", "Art. 21(2)(e)", "Supply chain security - third-party script provenance", "high"),
  ctl("NIS-21F", "nis2", "Art. 21(2)(f)", "Network and information system security", "high"),
  ctl("NIS-21H", "nis2", "Art. 21(2)(h)", "Policies on the use of cryptography and encryption", "high"),
  ctl("NIS-23", "nis2", "Art. 23", "Early incident reporting contact route", "high"),
  ctl("NIS-21A", "nis2", "Art. 21(2)(a), 20", "Risk management policies and governance", "low", true),

  // --- DDG § 5 ---
  ctl("DDG-5-IDENT", "ddg", "§ 5(1) Nr. 1", "Name and postal address of the provider", "critical"),
  ctl("DDG-5-CONTACT", "ddg", "§ 5(1) Nr. 2", "Electronic contact details and telephone availability", "high"),
  ctl("DDG-5-REGISTER", "ddg", "§ 5(1) Nr. 4-5", "Register entry, court of registry and VAT identifier", "medium"),
  ctl("DDG-5-REPR", "ddg", "§ 5(1) Nr. 3", "Authorised representative, where applicable", "medium", true),

  // --- CCPA / CPRA ---
  ctl("CCPA-OPTOUT", "ccpa", "§ 1798.135(a)", "Do Not Sell or Share My Personal Information link", "high"),
  ctl("CCPA-SENSITIVE", "ccpa", "§ 1798.121", "Limit the Use of My Sensitive Personal Information link", "medium"),
  ctl("CCPA-NOTICE", "ccpa", "§ 1798.100(a)", "Notice at collection", "high"),
  ctl("CCPA-GPC", "ccpa", "§ 1798.135(d)", "Global Privacy Control signal honoured", "high"),
  ctl("CCPA-SEC", "ccpa", "§ 1798.150", "Reasonable security procedures", "medium"),

  // --- ADA Title III ---
  ctl("ADA-CONFORM", "ada", "42 U.S.C. § 12182(b)(2)(A)", "Effective communication and equal access conformance", "high"),
  ctl("ADA-STATEMENT", "ada", "DOJ guidance", "Accessibility statement and accommodation contact", "medium"),

  // --- FTC Act § 5 ---
  ctl("FTC-BANNER", "ftc", "15 U.S.C. § 45(a)", "Cookie banner representations match observed behaviour", "critical"),
  ctl("FTC-PATTERNS", "ftc", "15 U.S.C. § 45(a)", "Deceptive interface patterns", "high"),
  ctl("FTC-ENDORSE", "ftc", "16 CFR Part 255", "Material connection and endorsement disclosure", "low", true),

  // --- UK GDPR ---
  ctl("UK-A13", "ukgdpr", "UK GDPR Art. 13", "Privacy information provided", "high"),
  ctl("UK-A25", "ukgdpr", "UK GDPR Art. 25", "Data protection by design and by default", "critical"),
  ctl("UK-A46", "ukgdpr", "UK GDPR Arts. 44-49", "International transfers and the IDTA or Addendum", "high"),
  ctl("UK-A37", "ukgdpr", "UK GDPR Art. 37", "Data protection officer contact route", "medium"),

  // --- PECR ---
  ctl("PECR-6", "pecr", "Reg. 6", "Prior consent for storing or accessing terminal equipment", "critical"),
  ctl("PECR-22", "pecr", "Reg. 22", "Direct marketing consent and opt-out", "medium", true),

  // --- LGPD ---
  ctl("LGPD-A6", "lgpd", "Art. 6", "Legal bases for processing disclosed", "high"),
  ctl("LGPD-A9", "lgpd", "Art. 9", "Data subject rights and the encarregado route", "medium"),
  ctl("LGPD-A33", "lgpd", "Art. 33", "International transfer safeguards", "high"),
  ctl("LGPD-A41", "lgpd", "Art. 41", "Designation of the encarregado published", "medium"),

  // --- APAC baseline ---
  ctl("APAC-CONSENT", "apac", "PDPA consent and purpose limitation", "Consent and purpose limitation obligations", "high"),
  ctl("APAC-DPO", "apac", "PDPA accountability", "Designated data protection officer or complaint channel", "medium"),
  ctl("APAC-BREACH", "apac", "PDPA breach notification", "Breach notification readiness", "medium"),
  ctl("APAC-TRANSFER", "apac", "PDPA transfer limitation", "Cross-border transfer safeguards", "high"),
];

export const CONTROLS_BY_ID: Record<string, ControlDef> = Object.fromEntries(CONTROLS.map((c) => [c.id, c]));

export function controlsFor(framework: FrameworkId): ControlDef[] {
  return CONTROLS.filter((c) => c.framework === framework);
}

/** Composite severity - critical outranks high, and so on. */
const RANK: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };

export function maxSeverity(a: Severity, b: Severity): Severity {
  return RANK[a] >= RANK[b] ? a : b;
}
