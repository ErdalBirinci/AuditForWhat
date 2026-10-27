import { createHash } from "node:crypto";
import type {
  ControlDef,
  FrameworkDef,
  FrameworkId,
  Severity,
} from "../types.js";

export const FRAMEWORKS: Record<FrameworkId, FrameworkDef> = {
  gdpr: {
    id: "gdpr",
    name: "General Data Protection Regulation",
    short: "GDPR",
    family: "EU",
    citation: "Regulation (EU) 2016/679",
    homeRegions: ["EU", "DE"],
    regulator: "National supervisory authorities / EDPB",
    maxPenalty: "EUR 20 000 000 or 4% of global annual turnover",
  },
  eprivacy: {
    id: "eprivacy",
    name: "ePrivacy Directive",
    short: "ePrivacy",
    family: "EU",
    citation: "Directive 2002/58/EC, as construed in C-673/17 (Planet49)",
    homeRegions: ["EU", "DE"],
    regulator: "National telecom regulators",
    maxPenalty: "Set by member state transposition",
  },
  eaa: {
    id: "eaa",
    name: "European Accessibility Act",
    short: "EAA",
    family: "EU",
    citation: "Directive (EU) 2019/882; EN 301 549; WCAG 2.1 AA",
    homeRegions: ["EU", "DE"],
    regulator: "Market surveillance authorities",
    maxPenalty:
      "Up to EUR 5 000 000 or 1% of worldwide turnover under national transposition",
  },
  dsa: {
    id: "dsa",
    name: "Digital Services Act",
    short: "DSA",
    family: "EU",
    citation: "Regulation (EU) 2022/2065",
    homeRegions: ["EU", "DE"],
    regulator: "European Commission / national Digital Services Coordinators",
    maxPenalty: "6% of global annual turnover",
  },
  aiact: {
    id: "aiact",
    name: "EU Artificial Intelligence Act",
    short: "AI Act",
    family: "EU",
    citation: "Regulation (EU) 2024/1689, Art. 50",
    homeRegions: ["EU", "DE"],
    regulator: "National competent authorities / AI Office",
    maxPenalty:
      "EUR 15 000 000 or 3% of global annual turnover for Art. 50 breaches",
  },
  nis2: {
    id: "nis2",
    name: "Network and Information Security Directive 2",
    short: "NIS 2",
    family: "EU",
    citation: "Directive (EU) 2022/2555",
    homeRegions: ["EU", "DE"],
    regulator: "National CSIRTs / competent authorities",
    maxPenalty:
      "EUR 10 000 000 or 2% of global annual turnover for important entities",
  },
  ddg: {
    id: "ddg",
    name: "Digital Services Act (German) - Impressum",
    short: "DDG § 5",
    family: "DE",
    citation: "Digitale-Dienste-Gesetz § 5 (successor to TMG § 5)",
    homeRegions: ["DE"],
    regulator:
      "Competent higher administrative authority / Wettbewerbszentrale",
    maxPenalty:
      "Injunctive relief, competitor warnings, fines under national law",
  },
  ccpa: {
    id: "ccpa",
    name: "California Consumer Privacy Act as amended by the CPRA",
    short: "CCPA/CPRA",
    family: "US",
    citation: "Cal. Civ. Code § 1798.100 et seq.",
    homeRegions: ["US"],
    regulator: "California Privacy Protection Agency / Attorney General",
    maxPenalty:
      "USD 2 500 per violation, USD 7 500 per intentional violation or involving minors",
  },
  ada: {
    id: "ada",
    name: "Americans with Disabilities Act, Title III",
    short: "ADA Title III",
    family: "US",
    citation: "42 U.S.C. § 12181 et seq., applied through WCAG 2.1 AA",
    homeRegions: ["US"],
    regulator: "US Department of Justice / private enforcement",
    maxPenalty:
      "Injunctive relief, attorneys' fees; civil penalties in government actions",
  },
  ftc: {
    id: "ftc",
    name: "FTC Act, Section 5",
    short: "FTC Act § 5",
    family: "US",
    citation: "15 U.S.C. § 45(a) - unfair or deceptive acts or practices",
    homeRegions: ["US"],
    regulator: "Federal Trade Commission",
    maxPenalty:
      "Civil penalties, disgorgement, consent orders with 20-year monitoring",
  },
  ukgdpr: {
    id: "ukgdpr",
    name: "UK General Data Protection Regulation",
    short: "UK GDPR",
    family: "UK",
    citation: "UK GDPR read with the Data Protection Act 2018",
    homeRegions: ["UK"],
    regulator: "Information Commissioner's Office",
    maxPenalty: "GBP 17 500 000 or 4% of global annual turnover",
  },
  pecr: {
    id: "pecr",
    name: "Privacy and Electronic Communications Regulations",
    short: "PECR",
    family: "UK",
    citation: "SI 2003/2426, Reg. 6 and Reg. 22",
    homeRegions: ["UK"],
    regulator: "Information Commissioner's Office",
    maxPenalty: "Up to GBP 500 000",
  },
  lgpd: {
    id: "lgpd",
    name: "Lei Geral de Proteção de Dados",
    short: "LGPD",
    family: "BR",
    citation: "Lei nº 13.709/2018",
    homeRegions: ["BR"],
    regulator: "Autoridade Nacional de Proteção de Dados",
    maxPenalty:
      "Up to 2% of Brazilian revenue, capped at BRL 50 000 000 per infraction",
  },
  apac: {
    id: "apac",
    name: "APAC data protection baseline",
    short: "APAC PDPA",
    family: "APAC",
    citation:
      "Singapore PDPA 2012, Thailand PDPA 2019, Indonesia PDP Law 2022, Japan APPI",
    homeRegions: ["APAC"],
    regulator: "PDPC (SG), PDPC (TH), PDP Authority (ID), PPC (JP)",
    maxPenalty:
      "Jurisdiction specific; up to 4% of annual turnover in Singapore",
  },
  cra: {
    id: "cra",
    name: "Cyber Resilience Act (Regulation (EU) 2024/2847)",
    short: "Cyber Resilience Act",
    family: "EU",
    citation: "Regulation (EU) 2024/2847 (Cyber Resilience Act)",
    homeRegions: ["EU"],
    regulator:
      "National market surveillance authorities, with CSIRTs coordinated by ENISA",
    maxPenalty:
      "Up to EUR 15 000 000 or 2.5 % of total worldwide annual turnover (Art. 64(2))",
  },
  ucpd: {
    id: "ucpd",
    name: "Unfair Commercial Practices Directive (Directive 2005/29/EC, as amended)",
    short: "Unfair Commercial Practices Directive",
    family: "EU",
    citation:
      "Directive 2005/29/EC (UCPD), as amended by Directive (EU) 2019/2161",
    homeRegions: ["EU"],
    regulator:
      "National consumer protection authorities (CPC Network, ECC-Net)",
    maxPenalty:
      "Set by national transposition; Directive (EU) 2019/2161 requires effective, proportionate and dissuasive fines with minimum levels",
  },
  pipeda: {
    id: "pipeda",
    name: "Personal Information Protection and Electronic Documents Act (PIPEDA)",
    short: "PIPEDA",
    family: "CA",
    citation: "S.C. 2000, c. 5 (PIPEDA), Schedule 1 and s. 10.1",
    homeRegions: ["CA"],
    regulator: "Office of the Privacy Commissioner of Canada (OPC)",
    maxPenalty:
      "No administrative fines; Federal Court orders and damages as the Court considers just (ss. 14-16)",
  },
  fadp: {
    id: "fadp",
    name: "Swiss Federal Act on Data Protection (FADP / revDSG)",
    short: "Swiss FADP",
    family: "CH",
    citation:
      "Federal Act of 25 September 2020 on Data Protection (FADP, SR 235.1)",
    homeRegions: ["CH"],
    regulator: "Federal Data Protection and Information Commissioner (FDPIC)",
    maxPenalty:
      "Criminal fines up to CHF 250 000 for responsible individuals; up to CHF 50 000 for legal persons (Art. 60 et seq.)",
  },
  auapp: {
    id: "auapp",
    name: "Privacy Act 1988 (Cth) - Australian Privacy Principles",
    short: "Privacy Act / APPs",
    family: "AU",
    citation:
      "Privacy Act 1988 (Cth), Schedule 1 (APP 1-13); Part IIIC (Notifiable Data Breaches)",
    homeRegions: ["AU"],
    regulator: "Office of the Australian Information Commissioner (OAIC)",
    maxPenalty:
      "Civil penalties for serious or repeated interference with privacy up to A$50 million (body corporate)",
  },
  popia: {
    id: "popia",
    name: "Protection of Personal Information Act 4 of 2013 (POPIA)",
    short: "POPIA",
    family: "ZA",
    citation: "Protection of Personal Information Act 4 of 2013 (POPIA)",
    homeRegions: ["ZA"],
    regulator: "Information Regulator (South Africa)",
    maxPenalty:
      "Administrative fines up to R10 million; imprisonment up to 10 years for serious offences (ss. 107, 109)",
  },
  pipl: {
    id: "pipl",
    name: "Personal Information Protection Law (PIPL, People's Republic of China)",
    short: "PIPL",
    family: "CN",
    citation:
      "Personal Information Protection Law of the PRC (adopted 20 August 2021)",
    homeRegions: ["CN"],
    regulator:
      "Cyberspace Administration of China (CAC) and provincial cyberspace authorities",
    maxPenalty:
      "Up to RMB 50 000 000 or 5 % of prior-year turnover; responsible individuals fined RMB 100 000-1 000 000 (Art. 66)",
  },
  usstate: {
    id: "usstate",
    name: "US State Consumer Privacy Acts (VCDPA, CPA, CTDPA, UCPA)",
    short: "US State Privacy Laws",
    family: "US",
    citation:
      "Va. Code § 59.1-575 et seq.; Colo. Rev. Stat. § 6-1-1301 et seq.; Conn. Gen. Stat. § 42-515 et seq.; Utah Code § 13-61-101 et seq.",
    homeRegions: ["US"],
    regulator: "State attorneys general",
    maxPenalty:
      "Attorney-general enforcement with statutory civil penalties (e.g. Va. Code § 59.1-579: up to $7 500 per violation)",
  },
  coppa: {
    id: "coppa",
    name: "Children's Online Privacy Protection Act (COPPA)",
    short: "COPPA",
    family: "US",
    citation: "15 U.S.C. § 6501 et seq.; 16 C.F.R. Part 312",
    homeRegions: ["US"],
    regulator: "Federal Trade Commission (FTC)",
    maxPenalty:
      "Civil penalties per violation of the COPPA Rule, adjusted annually (currently above US$50 000)",
  },
  vppa: {
    id: "vppa",
    name: "Video Privacy Protection Act (VPPA)",
    short: "Video Privacy Protection Act",
    family: "US",
    citation: "Video Privacy Protection Act, 18 U.S.C. § 2710",
    homeRegions: ["US"],
    regulator: "US federal courts (private right of action for disclosure)",
    maxPenalty:
      "Actual damages or US$2 500 liquidated damages, punitive damages and fees (§ 2710(c))",
  },
  cipa: {
    id: "cipa",
    name: "California Invasion of Privacy Act",
    short: "CIPA",
    family: "US",
    citation: "Cal. Penal Code § 631; private right of action under § 637.2",
    homeRegions: ["US"],
    regulator: "California courts (private plaintiffs); district attorneys",
    maxPenalty: "Statutory damages of USD 5 000 per violation (§ 637.2)",
  },
  kvkk: {
    id: "kvkk",
    name: "Personal Data Protection Law (KVKK)",
    short: "KVKK",
    family: "TR",
    citation:
      "Law No. 6698 on the Protection of Personal Data (6698 sayılı KVKK)",
    homeRegions: ["TR"],
    regulator: "Kişisel Verileri Koruma Kurumu (KVKK Board)",
    maxPenalty:
      "Administrative fines; the 2026 range runs from TRY 341 809 to TRY 17 092 242 (Art. 18)",
  },
  dpdp: {
    id: "dpdp",
    name: "Digital Personal Data Protection Act 2023",
    short: "DPDP Act",
    family: "APAC",
    citation: "DPDP Act 2023 read with the DPDP Rules 2025 (G.S.R. 846(E))",
    homeRegions: ["APAC"],
    regulator: "Data Protection Board of India",
    maxPenalty: "Up to INR 25 000 000 000 per breach category (s. 33)",
  },
  appi: {
    id: "appi",
    name: "Act on the Protection of Personal Information (Japan)",
    short: "APPI",
    family: "APAC",
    citation:
      "Act No. 57 of 2003, as amended (2020, 2022; 2025 amendment promulgated)",
    homeRegions: ["APAC"],
    regulator: "Personal Information Protection Commission (PPC)",
    maxPenalty:
      "PPC supervisory order and surcharge; criminal fines up to JPY 1 000 000 (Art. 178)",
  },
  pipa: {
    id: "pipa",
    name: "Personal Information Protection Act (Republic of Korea)",
    short: "PIPA (KR)",
    family: "APAC",
    citation: "PIPA as amended, in force 2 October 2025 and 11 September 2026",
    homeRegions: ["APAC"],
    regulator: "Personal Information Protection Commission (PIPC)",
    maxPenalty:
      "Up to 3% of global revenue; 10% for repeat or aggravated breaches under the 2026 amendment",
  },
  ispl: {
    id: "ispl",
    name: "Protection of the Privacy Law (Israel), as amended by Amendment 13",
    short: "Privacy Law (IL)",
    family: "MEA",
    citation:
      "Protection of Privacy Law 5741-1981; Amendment 13 in force 14 August 2025",
    homeRegions: ["MEA"],
    regulator: "Privacy Protection Authority (PPA)",
    maxPenalty:
      "Administrative fines under Amendment 13; exemplary damages up to NIS 10 000 without proof of damage",
  },
  gccpdpl: {
    id: "gccpdpl",
    name: "GCC personal data protection baseline (Saudi PDPL, UAE PDPL and equivalents)",
    short: "GCC PDPL",
    family: "MEA",
    citation:
      "Saudi PDPL and Implementing Regulations (enforced from 14 September 2024); UAE Federal Decree-Law 45/2021",
    homeRegions: ["MEA"],
    regulator: "SDAIA (Saudi Arabia); TDRA and the UAE Data Office",
    maxPenalty:
      "KSA: fines up to SAR 5 000 000; UAE: penalties set by Cabinet decision",
  },
  ndpa: {
    id: "ndpa",
    name: "Nigeria Data Protection Act 2023",
    short: "NDPA",
    family: "MEA",
    citation:
      "Nigeria Data Protection Act 2023 with the General Application and Implementation Directive 2025",
    homeRegions: ["MEA"],
    regulator: "Nigeria Data Protection Commission (NDPC)",
    maxPenalty:
      "Fines up to NGN 250 000 000 for controllers of major importance; compliance notices",
  },
  mx: {
    id: "mx",
    name: "Federal Law on Protection of Personal Data Held by Private Parties (Mexico)",
    short: "LFPDPPP",
    family: "LATAM",
    citation:
      "Ley Federal de Protección de Datos Personales en Posesión de los Particulares, as reformed 2025",
    homeRegions: ["LATAM"],
    regulator: "Secretaría de Economía, as successor authority to INAI",
    maxPenalty:
      "Fines up to MXN 25 900 000 or 4% of income; sanctions under the reformed regime",
  },
  ar: {
    id: "ar",
    name: "Personal Data Protection Law 25.326 (Argentina)",
    short: "Ley 25.326",
    family: "LATAM",
    citation:
      "Ley 25.326; Reglamento Decreto 1558/2001; AAIP Resolution 126/2024",
    homeRegions: ["LATAM"],
    regulator: "Agencia de Acceso a la Información Pública (AAIP)",
    maxPenalty:
      "Warnings, fines and suspension of processing (Arts. 31-37); sensitive data without consent reclassified as 'muy grave' in 2024",
  },
  co: {
    id: "co",
    name: "Data Protection Law 1581 of 2012 (Colombia)",
    short: "Ley 1581",
    family: "LATAM",
    citation: "Ley 1581 de 2012; Decreto 1377 de 2013; Ley 2300 de 2023",
    homeRegions: ["LATAM"],
    regulator: "Superintendencia de Industria y Comercio (SIC)",
    maxPenalty:
      "Fines up to COP 2 000 statutory units; corrective sanctions under Decreto 1377",
  },
};

const ctl = (
  id: string,
  framework: FrameworkId,
  article: string,
  title: string,
  severity: Severity,
  manualOnly = false,
): ControlDef => ({
  id,
  framework,
  article,
  title,
  severity,
  ...(manualOnly ? { manualOnly: true } : {}),
});

export const CONTROLS: ControlDef[] = [
  // --- GDPR ---
  ctl(
    "GDPR-A5C",
    "gdpr",
    "Art. 5(1)(c)",
    "Data minimisation - third-party collection surface",
    "high",
  ),
  ctl(
    "GDPR-A13",
    "gdpr",
    "Art. 13",
    "Information provided where personal data are collected",
    "high",
  ),
  ctl(
    "GDPR-A17",
    "gdpr",
    "Art. 17",
    "Right to erasure disclosed and actionable",
    "medium",
  ),
  ctl(
    "GDPR-A20",
    "gdpr",
    "Art. 20",
    "Right to data portability disclosed",
    "low",
  ),
  ctl(
    "GDPR-A25",
    "gdpr",
    "Art. 25",
    "Data protection by design and by default",
    "critical",
  ),
  ctl(
    "GDPR-A30",
    "gdpr",
    "Art. 30",
    "Records of processing activities signalled",
    "low",
    true,
  ),
  ctl(
    "GDPR-A32",
    "gdpr",
    "Art. 32",
    "Security of processing - transport and header controls",
    "high",
  ),
  ctl("GDPR-A33", "gdpr", "Art. 33", "Breach notification readiness", "medium"),
  ctl(
    "GDPR-A35",
    "gdpr",
    "Art. 35",
    "Data protection impact assessment signalled",
    "medium",
    true,
  ),
  ctl(
    "GDPR-A37",
    "gdpr",
    "Art. 37-39",
    "Data protection officer contact route",
    "medium",
  ),
  ctl(
    "GDPR-A44",
    "gdpr",
    "Arts. 44-49",
    "International transfers to third countries",
    "high",
  ),
  ctl(
    "GDPR-A77",
    "gdpr",
    "Art. 77",
    "Right to lodge a complaint with a supervisory authority",
    "low",
  ),

  // --- ePrivacy ---
  ctl(
    "EP-CONSENT",
    "eprivacy",
    "Art. 5(3); C-673/17",
    "Prior consent before storage or access on terminal equipment",
    "critical",
  ),
  ctl(
    "EP-REJECT",
    "eprivacy",
    "Art. 2(h); Art. 13(2)",
    "Reject-all offered with equal prominence to accept-all",
    "high",
  ),
  ctl(
    "EP-REVOKE",
    "eprivacy",
    "Art. 13(2)",
    "Consent withdrawal as easy as giving consent",
    "medium",
  ),
  ctl(
    "EP-GRANULAR",
    "eprivacy",
    "Art. 2(h)",
    "Granular per-purpose consent choices",
    "medium",
  ),
  ctl(
    "EP-POLICY",
    "eprivacy",
    "Art. 13(1)",
    "Cookie information notice",
    "medium",
  ),

  // --- EAA / EN 301 549 / WCAG 2.1 AA ---
  ctl(
    "EAA-LANG",
    "eaa",
    "EN 301 549 cl. 9.1.1.1 / WCAG 2.1 AA 3.1.1",
    "Page language declared",
    "high",
  ),
  ctl(
    "EAA-TITLE",
    "eaa",
    "WCAG 2.1 AA 2.4.2",
    "Document has a descriptive title",
    "medium",
  ),
  ctl(
    "EAA-ALT",
    "eaa",
    "WCAG 2.1 AA 1.1.1",
    "Non-text content has text alternatives",
    "high",
  ),
  ctl(
    "EAA-LABEL",
    "eaa",
    "WCAG 2.1 AA 1.3.1, 3.3.2, 4.1.2",
    "Form controls have programmatic labels",
    "high",
  ),
  ctl(
    "EAA-HEADINGS",
    "eaa",
    "WCAG 2.1 AA 1.3.1",
    "Heading structure supports navigation",
    "medium",
  ),
  ctl(
    "EAA-LANDMARK",
    "eaa",
    "WCAG 2.1 AA 1.3.1",
    "Structural landmarks present",
    "medium",
  ),
  ctl(
    "EAA-SKIP",
    "eaa",
    "WCAG 2.1 AA 2.4.1",
    "Skip navigation mechanism",
    "medium",
  ),
  ctl(
    "EAA-ZOOM",
    "eaa",
    "WCAG 2.1 AA 1.4.4, 1.4.10",
    "Reflow and zoom not disabled",
    "high",
  ),
  ctl(
    "EAA-FOCUS",
    "eaa",
    "WCAG 2.1 AA 2.4.7",
    "Visible focus indicator not removed by author CSS",
    "high",
  ),
  ctl(
    "EAA-TABINDEX",
    "eaa",
    "WCAG 2.1 AA 2.4.3",
    "Positive tabindex values",
    "medium",
  ),
  ctl(
    "EAA-LINKTEXT",
    "eaa",
    "WCAG 2.1 AA 2.4.4",
    "Link purpose determinable from link text alone",
    "low",
  ),
  ctl(
    "EAA-REDUCED",
    "eaa",
    "WCAG 2.1 AA 2.3.3 (AAA) / 2.2.2 (A)",
    "Motion and auto-updating content honoured",
    "medium",
  ),
  ctl(
    "EAA-CAPTIONS",
    "eaa",
    "WCAG 2.1 AA 1.2.2",
    "Captions for pre-recorded video",
    "high",
  ),
  ctl(
    "EAA-FORMAUTOCOMP",
    "eaa",
    "WCAG 2.1 AA 1.3.5",
    "Input purpose for personal data fields",
    "medium",
  ),
  ctl(
    "EAA-ERRORS",
    "eaa",
    "WCAG 2.1 AA 3.3.1",
    "Error identification mechanism",
    "medium",
  ),
  ctl(
    "EAA-CONTRAST",
    "eaa",
    "WCAG 2.1 AA 1.4.3, 1.4.11",
    "Contrast minimum of 4.5:1 for text and 3:1 for UI components",
    "high",
    true,
  ),
  ctl(
    "EAA-TARGET",
    "eaa",
    "WCAG 2.2 AA 2.5.8",
    "Target size minimum of 24 by 24 CSS pixels",
    "medium",
    true,
  ),
  ctl(
    "EAA-STATEMENT",
    "eaa",
    "Directive (EU) 2019/882 Art. 14",
    "Accessibility statement published",
    "high",
  ),
  ctl(
    "EAA-MARK",
    "eaa",
    "Directive (EU) 2019/882",
    "Conformance and accessibility contact route",
    "medium",
    true,
  ),
  // The measured half of the same family: where the static markers read the
  // markup, this reads the rendered page in a real browser, and a verdict
  // the markup could only guess at is one the reader can reproduce.
  ctl(
    "EAA-AXE",
    "eaa",
    "WCAG 2.2 AA",
    "Automated checks measured in a real browser (axe-core)",
    "high",
  ),

  // --- DSA ---
  ctl(
    "DSA-A15",
    "dsa",
    "Art. 15(1)",
    "Terms and conditions disclose the essential contractual elements",
    "medium",
  ),
  ctl(
    "DSA-A17",
    "dsa",
    "Art. 17",
    "Internal complaint-handling mechanism available",
    "medium",
  ),
  ctl("DSA-A24", "dsa", "Art. 24(1)", "Advertising presented as such", "high"),
  ctl(
    "DSA-A25",
    "dsa",
    "Art. 25(1)",
    "No dark patterns in interface design",
    "critical",
  ),
  ctl(
    "DSA-A25P",
    "dsa",
    "Art. 25(1)(a)-(b)",
    "No deceptive design exploiting attention or errors",
    "high",
  ),
  ctl(
    "DSA-A30",
    "dsa",
    "Art. 30",
    "Traders identified and information provided",
    "medium",
  ),
  ctl(
    "DSA-A39",
    "dsa",
    "Art. 39",
    "Advertisement repository access (VLOP designation dependent)",
    "low",
    true,
  ),

  // --- EU AI Act ---
  ctl(
    "AI-A50-1",
    "aiact",
    "Art. 50(1)",
    "Natural persons informed they are interacting with an AI system",
    "high",
  ),
  ctl(
    "AI-A50-2",
    "aiact",
    "Art. 50(2)",
    "Synthetic audio, image, video or text content marked as manipulatively generated",
    "high",
  ),
  ctl(
    "AI-A50-3",
    "aiact",
    "Art. 50(4)",
    "Deepfakes disclosed and annotated",
    "high",
  ),
  ctl(
    "AI-A14",
    "aiact",
    "Art. 14",
    "Human oversight arrangements",
    "medium",
    true,
  ),
  ctl(
    "AI-A13",
    "aiact",
    "Art. 13",
    "Transparency and provision of information to deployers",
    "medium",
    true,
  ),

  // --- NIS 2 ---
  ctl(
    "NIS-21B",
    "nis2",
    "Art. 21(2)(b)",
    "Incident handling policies and procedures",
    "medium",
  ),
  ctl(
    "NIS-21E",
    "nis2",
    "Art. 21(2)(e)",
    "Supply chain security - third-party script provenance",
    "high",
  ),
  ctl(
    "NIS-21F",
    "nis2",
    "Art. 21(2)(f)",
    "Network and information system security",
    "high",
  ),
  ctl(
    "NIS-21H",
    "nis2",
    "Art. 21(2)(h)",
    "Policies on the use of cryptography and encryption",
    "high",
  ),
  ctl(
    "NIS-23",
    "nis2",
    "Art. 23",
    "Early incident reporting contact route",
    "high",
  ),
  ctl(
    "NIS-21A",
    "nis2",
    "Art. 21(2)(a), 20",
    "Risk management policies and governance",
    "low",
    true,
  ),

  // --- DDG § 5 ---
  ctl(
    "DDG-5-IDENT",
    "ddg",
    "§ 5(1) Nr. 1",
    "Name and postal address of the provider",
    "critical",
  ),
  ctl(
    "DDG-5-CONTACT",
    "ddg",
    "§ 5(1) Nr. 2",
    "Electronic contact details and telephone availability",
    "high",
  ),
  ctl(
    "DDG-5-REGISTER",
    "ddg",
    "§ 5(1) Nr. 4-5",
    "Register entry, court of registry and VAT identifier",
    "medium",
  ),
  ctl(
    "DDG-5-REPR",
    "ddg",
    "§ 5(1) Nr. 3",
    "Authorised representative, where applicable",
    "medium",
    true,
  ),

  // --- CCPA / CPRA ---
  ctl(
    "CCPA-OPTOUT",
    "ccpa",
    "§ 1798.135(a)",
    "Do Not Sell or Share My Personal Information link",
    "high",
  ),
  ctl(
    "CCPA-SENSITIVE",
    "ccpa",
    "§ 1798.121",
    "Limit the Use of My Sensitive Personal Information link",
    "medium",
  ),
  ctl("CCPA-NOTICE", "ccpa", "§ 1798.100(a)", "Notice at collection", "high"),
  ctl(
    "CCPA-GPC",
    "ccpa",
    "§ 1798.135(d)",
    "Global Privacy Control signal honoured",
    "high",
  ),
  ctl(
    "CCPA-SEC",
    "ccpa",
    "§ 1798.150",
    "Reasonable security procedures",
    "medium",
  ),

  // --- ADA Title III ---
  ctl(
    "ADA-CONFORM",
    "ada",
    "42 U.S.C. § 12182(b)(2)(A)",
    "Effective communication and equal access conformance",
    "high",
  ),
  ctl(
    "ADA-STATEMENT",
    "ada",
    "DOJ guidance",
    "Accessibility statement and accommodation contact",
    "medium",
  ),

  // --- FTC Act § 5 ---
  ctl(
    "FTC-BANNER",
    "ftc",
    "15 U.S.C. § 45(a)",
    "Cookie banner representations match observed behaviour",
    "critical",
  ),
  ctl(
    "FTC-PATTERNS",
    "ftc",
    "15 U.S.C. § 45(a)",
    "Deceptive interface patterns",
    "high",
  ),
  ctl(
    "FTC-ENDORSE",
    "ftc",
    "16 CFR Part 255",
    "Material connection and endorsement disclosure",
    "low",
    true,
  ),

  // --- UK GDPR ---
  ctl(
    "UK-A13",
    "ukgdpr",
    "UK GDPR Art. 13",
    "Privacy information provided",
    "high",
  ),
  ctl(
    "UK-A25",
    "ukgdpr",
    "UK GDPR Art. 25",
    "Data protection by design and by default",
    "critical",
  ),
  ctl(
    "UK-A46",
    "ukgdpr",
    "UK GDPR Arts. 44-49",
    "International transfers and the IDTA or Addendum",
    "high",
  ),
  ctl(
    "UK-A37",
    "ukgdpr",
    "UK GDPR Art. 37",
    "Data protection officer contact route",
    "medium",
  ),

  // --- PECR ---
  ctl(
    "PECR-6",
    "pecr",
    "Reg. 6",
    "Prior consent for storing or accessing terminal equipment",
    "critical",
  ),
  ctl(
    "PECR-22",
    "pecr",
    "Reg. 22",
    "Direct marketing consent and opt-out",
    "medium",
    true,
  ),

  // --- LGPD ---
  ctl(
    "LGPD-A6",
    "lgpd",
    "Art. 6",
    "Legal bases for processing disclosed",
    "high",
  ),
  ctl(
    "LGPD-A9",
    "lgpd",
    "Art. 9",
    "Data subject rights and the encarregado route",
    "medium",
  ),
  ctl(
    "LGPD-A33",
    "lgpd",
    "Art. 33",
    "International transfer safeguards",
    "high",
  ),
  ctl(
    "LGPD-A41",
    "lgpd",
    "Art. 41",
    "Designation of the encarregado published",
    "medium",
  ),

  // --- APAC baseline ---
  ctl(
    "APAC-CONSENT",
    "apac",
    "PDPA consent and purpose limitation",
    "Consent and purpose limitation obligations",
    "high",
  ),
  ctl(
    "APAC-DPO",
    "apac",
    "PDPA accountability",
    "Designated data protection officer or complaint channel",
    "medium",
  ),
  ctl(
    "APAC-BREACH",
    "apac",
    "PDPA breach notification",
    "Breach notification readiness",
    "medium",
  ),
  ctl(
    "APAC-TRANSFER",
    "apac",
    "PDPA transfer limitation",
    "Cross-border transfer safeguards",
    "high",
  ),

  // --- Cyber Resilience Act ---
  ctl(
    "CRA-13-CVD",
    "cra",
    "Art. 13(1); Annex I Part II(5)",
    "Coordinated vulnerability disclosure policy with a published reporting channel",
    "high",
  ),
  ctl(
    "CRA-13-PROT",
    "cra",
    "Art. 13(2)(a); Annex I Part I",
    "Products protected against unauthorised access - transport protections observed",
    "high",
  ),
  ctl(
    "CRA-13-SUPPORT",
    "cra",
    "Art. 13(8), 13(19)",
    "Support period and its end date stated for products with digital elements",
    "medium",
  ),
  ctl(
    "CRA-14-REPORT",
    "cra",
    "Art. 14(3)",
    "Actively exploited vulnerabilities reported to the CSIRT within 24 h / 72 h",
    "high",
    true,
  ),

  // --- Unfair Commercial Practices Directive ---
  ctl(
    "UCPD-8-AGG",
    "ucpd",
    "Art. 8",
    "No aggressive or coercive practices (confirm-shaming, forced action)",
    "high",
  ),
  ctl(
    "UCPD-7-OMIT",
    "ucpd",
    "Art. 7(2), 7(4)",
    "Material information not omitted - no hidden mandatory links or costs",
    "high",
  ),
  ctl(
    "UCPD-5-URGENT",
    "ucpd",
    "Art. 5(3)",
    "No false urgency or false scarcity claims",
    "medium",
  ),
  ctl(
    "UCPD-AI13-ADS",
    "ucpd",
    "Annex I(13)",
    "Editorial content promoting a product disclosed as advertising",
    "medium",
  ),

  // --- PIPEDA ---
  ctl(
    "CA-12-OPEN",
    "pipeda",
    "Sch. 1, Principle 8 (s.12)",
    "Openness - policies and practices readily available",
    "high",
  ),
  ctl(
    "CA-13-ACCESS",
    "pipeda",
    "Sch. 1, Principle 9 (s.13)",
    "Individual access - how to request the personal information held",
    "high",
  ),
  ctl(
    "CA-14-CHALLENGE",
    "pipeda",
    "Sch. 1, Principle 10 (s.14)",
    "Challenging compliance - complaint procedure and OPC recourse",
    "medium",
  ),
  ctl(
    "CA-7-CONSENT",
    "pipeda",
    "Sch. 1, Principle 3 (s.7)",
    "Meaningful consent - no processing before consent",
    "high",
  ),
  ctl(
    "CA-101-BREACH",
    "pipeda",
    "s.10.1",
    "Breach of security safeguards reported to the OPC as soon as feasible",
    "high",
  ),
  ctl(
    "CA-11-SAFE",
    "pipeda",
    "Sch. 1, Principle 7 (s.11)",
    "Safeguards appropriate to the sensitivity of the information",
    "high",
  ),

  // --- Swiss FADP ---
  ctl(
    "CH-19-INFO",
    "fadp",
    "Art. 19",
    "Duty to provide information - information in a generally accessible form",
    "high",
  ),
  ctl(
    "CH-25-ACCESS",
    "fadp",
    "Art. 25",
    "Right of information - access on request",
    "medium",
  ),
  ctl(
    "CH-24-BREACH",
    "fadp",
    "Art. 24",
    "Breach notification to the FDPIC as soon as possible",
    "high",
  ),
  ctl(
    "CH-8-SEC",
    "fadp",
    "Art. 8",
    "Data security - technical and organisational measures",
    "medium",
  ),
  ctl(
    "CH-16-XBORDER",
    "fadp",
    "Art. 16-17",
    "Disclosure abroad - adequate protection or a statutory derogation",
    "medium",
  ),
  ctl(
    "CH-22-DPIA",
    "fadp",
    "Art. 22-23",
    "Data protection impact assessment for high-risk processing",
    "medium",
  ),

  // --- Privacy Act 1988 (Cth) / APPs ---
  ctl(
    "AU-APP1-POLICY",
    "auapp",
    "APP 1.3-1.4",
    "Clearly expressed, up-to-date privacy policy with the required matters",
    "high",
  ),
  ctl(
    "AU-APP5-NOTICE",
    "auapp",
    "APP 5.1",
    "Collection notice available at or before collection",
    "high",
  ),
  ctl(
    "AU-APP7-MARKETING",
    "auapp",
    "APP 7.1, 7.8",
    "Direct marketing - opt-out available in every communication",
    "medium",
  ),
  ctl(
    "AU-APP8-XBORDER",
    "auapp",
    "APP 8.1",
    "Reasonable steps for overseas recipients' compliance",
    "medium",
  ),
  ctl(
    "AU-APP11-SEC",
    "auapp",
    "APP 11.1",
    "Reasonable steps to protect personal information",
    "high",
  ),
  ctl(
    "AU-APP12-ACCESS",
    "auapp",
    "APP 12.3, 13.1",
    "Access to and correction of personal information on request",
    "medium",
  ),
  ctl(
    "AU-NDB-BREACH",
    "auapp",
    "Part IIIC (NDB scheme)",
    "Eligible data breaches notified to the OAIC and affected individuals",
    "high",
  ),

  // --- POPIA ---
  ctl(
    "ZA-18-NOTICE",
    "popia",
    "s.18(1)(a)-(h)",
    "Notification of the data subject at collection",
    "high",
  ),
  ctl(
    "ZA-18-REGULATOR",
    "popia",
    "s.18(1)(h)(v)",
    "Right to lodge a complaint with the Information Regulator, with contact details",
    "medium",
  ),
  ctl(
    "ZA-23-ACCESS",
    "popia",
    "ss. 23-24",
    "Access to and correction of personal information",
    "high",
  ),
  ctl(
    "ZA-22-BREACH",
    "popia",
    "s.22(1)-(2)",
    "Security compromises notified to the Regulator and data subjects as soon as reasonably possible",
    "high",
  ),
  ctl(
    "ZA-19-SEC",
    "popia",
    "s.19",
    "Security measures for integrity and confidentiality",
    "medium",
  ),
  ctl(
    "ZA-55-INFO",
    "popia",
    "s. 55; Reg. 4(1)",
    "Designated Information Officer with a published manual",
    "medium",
  ),
  ctl(
    "ZA-69-MARKETING",
    "popia",
    "s.69",
    "Consent for electronic direct marketing; identification and opt-out contact in every message",
    "medium",
    true,
  ),

  // --- PIPL ---
  ctl(
    "CN-17-NOTICE",
    "pipl",
    "Art. 17(1)",
    "Notice - identity, purposes, categories, retention and how to exercise rights",
    "high",
  ),
  ctl(
    "CN-15-WITHDRAW",
    "pipl",
    "Art. 15",
    "Consent may be withdrawn; a convenient withdrawal means is provided",
    "medium",
  ),
  ctl(
    "CN-38-XBORDER",
    "pipl",
    "Art. 38-39",
    "Cross-border transfer - separate consent and overseas recipient details",
    "medium",
  ),
  ctl(
    "CN-52-OFFICER",
    "pipl",
    "Art. 52",
    "Personal information protection officer and contact route",
    "medium",
  ),
  ctl(
    "CN-45-ACCESS",
    "pipl",
    "Arts. 44-47",
    "Rights to know, copy, correct and delete personal information",
    "high",
  ),
  ctl(
    "CN-31-CHILDREN",
    "pipl",
    "Art. 31",
    "Guardian consent for processing personal information of children under 14",
    "medium",
  ),

  // --- US State Consumer Privacy Acts ---
  ctl(
    "US-SP-NOTICE",
    "usstate",
    "Va. Code § 59.1-578(B); Conn. Gen. Stat. § 42-518(a)",
    "Privacy notice with the required elements",
    "high",
  ),
  ctl(
    "US-SP-APPEAL",
    "usstate",
    "Va. Code § 59.1-577(C); Conn. Gen. Stat. § 42-518(d)",
    "Published appeal process for denied requests",
    "high",
  ),
  ctl(
    "US-SP-UOOM",
    "usstate",
    "C.R.S. § 6-1-1306(1)(a)(IV), § 6-1-1313; 4 CCR 904-3 Rules 5.07-5.08",
    "Universal opt-out mechanisms recognised (opt-out preference signals)",
    "high",
  ),
  ctl(
    "US-SP-TARGETED",
    "usstate",
    "Va. Code § 59.1-578(D); Conn. Gen. Stat. § 42-518(a)(5)-(6)",
    "Sale and targeted advertising disclosed with an opt-out link",
    "medium",
  ),
  ctl(
    "US-SP-SENSITIVE",
    "usstate",
    "Va. Code § 59.1-578(A)",
    "Consent before processing sensitive data",
    "medium",
    true,
  ),
  ctl(
    "US-SP-ASSESS",
    "usstate",
    "C.R.S. § 6-1-1309",
    "Data protection assessments for risky processing",
    "medium",
    true,
  ),

  // --- COPPA ---
  ctl(
    "US-COPPA-NOTICE",
    "coppa",
    "16 C.F.R. § 312.4",
    "Online notice covering collection, uses, disclosure and parental rights",
    "high",
  ),
  ctl(
    "US-COPPA-CONSENT",
    "coppa",
    "16 C.F.R. § 312.5",
    "Verifiable parental consent before collecting from a child",
    "high",
    true,
  ),
  ctl(
    "US-COPPA-REVIEW",
    "coppa",
    "16 C.F.R. § 312.6",
    "Parental review, deletion and refusal of further collection",
    "medium",
  ),
  ctl(
    "US-COPPA-RETENTION",
    "coppa",
    "16 C.F.R. § 312.10",
    "Written children's data retention and deletion policy",
    "medium",
  ),
  ctl(
    "US-COPPA-FIELD",
    "coppa",
    "16 C.F.R. § 312.7",
    "Participation not conditioned on unnecessary collection",
    "low",
    true,
  ),

  // --- VPPA ---
  ctl(
    "US-VPPA-DISC",
    "vppa",
    "18 U.S.C. § 2710(b)(1)",
    "No disclosure of viewing activity to third parties without consent",
    "high",
  ),
  ctl(
    "US-VPPA-CONSENT",
    "vppa",
    "18 U.S.C. § 2710(b)(2)(B)",
    "Informed written consent for each disclosure",
    "high",
    true,
  ),
  ctl(
    "US-VPPA-RETAIN",
    "vppa",
    "18 U.S.C. § 2710(e)",
    "Viewing records destroyed within one year of no longer being needed",
    "medium",
    true,
  ),

  // --- extensions on existing instruments ---
  ctl(
    "GDPR-A46",
    "gdpr",
    "Arts. 44-46",
    "Transfer safeguards named in the notice",
    "medium",
  ),
  ctl(
    "GDPR-A5D",
    "gdpr",
    "Art. 5(1)(d)",
    "Notice currency - the last-updated disclosure",
    "low",
  ),
  ctl(
    "EP-LIFETIME",
    "eprivacy",
    "Art. 5(3); CNIL 13-month guidance",
    "Non-essential cookies live no longer than 13 months",
    "medium",
  ),
  ctl(
    "LGPD-A18",
    "lgpd",
    "Art. 18",
    "Data subject rights listed in the notice",
    "medium",
  ),
  ctl(
    "LGPD-CONSENT",
    "lgpd",
    "Arts. 7-8; ANPD cookie guidance",
    "Opt-in consent before non-essential tracking",
    "high",
  ),
  ctl(
    "CA-QC-LANG",
    "pipeda",
    "Charte de la langue française Arts. 41, 57 (Law 96/25)",
    "French-language notice and consent interface",
    "low",
    true,
  ),
  ctl(
    "US-SP-MINORS",
    "usstate",
    "Md. Code Com. Law § 14-4608; Conn. Gen. Stat. § 42-515 et seq.",
    "No sale, sharing or targeted advertising to consumers known to be under 18",
    "medium",
    true,
  ),
  ctl(
    "CN-AIGC-LABEL",
    "pipl",
    "CAC labelling Measures Art. 6; GB 45438-2025",
    "AI-generated content labelled as artificially generated",
    "medium",
  ),

  // --- KVKK (Türkiye) ---
  ctl(
    "TR-10-NOTICE",
    "kvkk",
    "Art. 10; Aydınlatma Tebliği 2018",
    "Aydınlatma metni published with the statutory items",
    "high",
  ),
  ctl(
    "TR-11-RIGHTS",
    "kvkk",
    "Art. 11",
    "Data subject rights listed in the notice",
    "medium",
  ),
  ctl(
    "TR-9-XBORDER",
    "kvkk",
    "Art. 9; cross-border transfer regulation of 2024",
    "Cross-border transfer safeguards disclosed",
    "medium",
  ),
  ctl(
    "TR-3-CONSENT",
    "kvkk",
    "Arts. 3, 6; Board Decision 2026/347",
    "Açık rıza given separately from the notice text",
    "high",
  ),

  // --- DPDP Act (India) ---
  ctl(
    "IN-NOTICE",
    "dpdp",
    "Rules 2025, Rule 3",
    "Standalone notice with itemised data and purposes",
    "medium",
  ),
  ctl(
    "IN-CONSENT",
    "dpdp",
    "Rules 2025, Rule 4",
    "Consent granular per purpose, withdrawal of equal ease",
    "medium",
  ),
  ctl(
    "IN-DPO",
    "dpdp",
    "s. 14 (SDF duties from 13 May 2027)",
    "Contact route for the data fiduciary",
    "low",
  ),

  // --- APPI (Japan) ---
  ctl(
    "JP-NOTICE",
    "appi",
    "Art. 21",
    "Purpose of use disclosed in the privacy policy",
    "medium",
  ),
  ctl(
    "JP-XBORDER",
    "appi",
    "Art. 28(3)",
    "Cross-border third-party disclosure items named",
    "medium",
  ),
  ctl(
    "JP-RIGHTS",
    "appi",
    "Arts. 33-35",
    "Disclosure and correction request route published",
    "low",
  ),

  // --- PIPA (Republic of Korea) ---
  ctl(
    "KR-NOTICE",
    "pipa",
    "Art. 30",
    "개인정보 처리방침 published with the statutory items",
    "medium",
  ),
  ctl(
    "KR-CONSENT",
    "pipa",
    "Art. 17",
    "Separate consent per activity and per data type",
    "high",
  ),
  ctl(
    "KR-XBORDER",
    "pipa",
    "Art. 28-8",
    "Overseas transfer statutory items disclosed",
    "medium",
  ),
  ctl(
    "KR-CPO",
    "pipa",
    "Art. 31; 2026 amendment",
    "Chief privacy officer contact published",
    "low",
  ),

  // --- Protection of Privacy Law (Israel) ---
  ctl(
    "IL-NOTICE",
    "ispl",
    "Privacy Protection Regulations (Notice to the Subject) 2018",
    "Privacy notice with controller, purposes and rights",
    "medium",
  ),
  ctl(
    "IL-CONSENT",
    "ispl",
    "PPA consent position statement, March 2026",
    "Consent free of pre-ticked or implied consent",
    "high",
  ),
  ctl(
    "IL-DPO",
    "ispl",
    "Amendment 13 (2025)",
    "DPO designation route published",
    "low",
  ),

  // --- GCC PDPL baseline ---
  ctl(
    "GCC-NOTICE",
    "gccpdpl",
    "Saudi PDPL Arts. 13-14; UAE PDPL Art. 13",
    "Notice with categories, purposes and rights",
    "medium",
  ),
  ctl(
    "GCC-CONSENT",
    "gccpdpl",
    "Saudi PDPL Art. 8; UAE PDPL Art. 4",
    "Explicit consent for processing",
    "high",
  ),
  ctl(
    "GCC-XBORDER",
    "gccpdpl",
    "Saudi PDPL Art. 29; UAE PDPL Art. 22",
    "Cross-border transfer on an adequate level of protection",
    "medium",
  ),
  ctl(
    "GCC-MARKETING",
    "gccpdpl",
    "Saudi PDPL Art. 47",
    "Direct-marketing consent and objection route",
    "low",
  ),

  // --- NDPA (Nigeria) ---
  ctl(
    "NG-DPO",
    "ndpa",
    "NDPA s. 4; GAID 2025",
    "Data protection contact published",
    "low",
  ),
  ctl(
    "NG-MARKETING",
    "ndpa",
    "NDPA s. 44",
    "Direct-marketing objection route",
    "low",
  ),
  ctl(
    "NG-AUDIT",
    "ndpa",
    "GAID 2025",
    "Annual data protection audit within the 15-month cycle",
    "low",
    true,
  ),

  // --- LFPDPPP (Mexico) ---
  ctl(
    "MX-NOTICE",
    "mx",
    "Arts. 15-16",
    "Aviso de privacidad integral with ARCO rights",
    "high",
  ),
  ctl(
    "MX-CONSENT",
    "mx",
    "Arts. 8, 17",
    "Express consent for sensitive personal data",
    "high",
  ),
  ctl(
    "MX-TRANSFER",
    "mx",
    "Arts. 36-37",
    "Transfers listed with the statutory exceptions",
    "medium",
  ),

  // --- Ley 25.326 (Argentina) ---
  ctl(
    "AR-NOTICE",
    "ar",
    "Art. 6; AAIP Res. 126/2024",
    "Aviso with rights and the AAIP complaint clause",
    "medium",
  ),
  ctl(
    "AR-CONSENT",
    "ar",
    "Arts. 5, 7",
    "Express consent for sensitive data",
    "high",
  ),

  // --- Ley 1581 (Colombia) ---
  ctl(
    "CO-NOTICE",
    "co",
    "Ley 1581 Art. 9; Decreto 1377 Art. 3",
    "Tratamiento notice with purposes and rights",
    "medium",
  ),
  ctl(
    "CO-CONSENT",
    "co",
    "Ley 1581 Art. 9; Ley 2300 de 2023",
    "Prior express consent for sensitive data",
    "high",
  ),

  // --- CIPA (California) ---
  ctl(
    "CIPA-631",
    "cipa",
    "Penal Code § 631; § 637.2",
    "No interception of communications before consent",
    "critical",
  ),
];

export const CONTROLS_BY_ID: Record<string, ControlDef> = Object.fromEntries(
  CONTROLS.map((c) => [c.id, c]),
);

/**
 * The identity of the control table an audit was decided by.
 *
 * A verdict is a function of two things: what the site did, and what the table
 * says about it. Re-run the same target after the table changes and the diff
 * shows movement that belongs to the engine rather than to the client — and
 * the comparison screen exists to answer "did my fixes work", so it would
 * credit a rule change to a fix or blame it as a regression. Stamping the
 * table is what makes the two causes separable, for the reader and for the
 * code that compares two audits.
 *
 * The hash covers the fields that decide a verdict, never the evaluator
 * bodies: hashing those would make every refactor look like a rule change to
 * everyone holding a dossier. Twelve hex characters, because a collision here
 * would be a labelling error rather than a security failure, and a stamp a
 * person can compare between two printed reports is worth more than a long one.
 */
export function controlTableVersion(controls: ControlDef[]): string {
  const canonical = controls
    .map((control) =>
      [
        control.id,
        control.framework,
        control.article,
        control.title,
        control.severity,
        control.manualOnly ? "manual" : "auto",
      ].join("\u0000"),
    )
    .sort()
    .join("\u001f");
  return createHash("sha256").update(canonical).digest("hex").slice(0, 12);
}

/** The shipping table's own version, stamped on every audit it decides. */
export const RULES_VERSION = controlTableVersion(CONTROLS);

export function controlsFor(framework: FrameworkId): ControlDef[] {
  return CONTROLS.filter((c) => c.framework === framework);
}

/** Composite severity - critical outranks high, and so on. */
const RANK: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

export function maxSeverity(a: Severity, b: Severity): Severity {
  return RANK[a] >= RANK[b] ? a : b;
}
