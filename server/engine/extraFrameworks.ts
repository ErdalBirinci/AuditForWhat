import type { FrameworkDef, FrameworkId } from "../types.js";

/**
 * The instruments the second coverage wave added.
 *
 * These live apart from `frameworks.ts` for one reason: that file is the
 * original table, read by the browser through `rule-version.ts`, and its size
 * is already the largest single object in the bundle. Splitting the table keeps
 * each file reviewable, and the merge point (`FRAMEWORKS`) still hands callers
 * one record.
 *
 * Every entry names the instrument, the regulator that enforces it and the
 * ceiling it can impose, because a finding that cites an article without saying
 * who enforces it is a citation a reader has to go and verify.
 */
export const EXTRA_FRAMEWORKS: Record<string, FrameworkDef> = {
  usai: {
    id: "usai" as FrameworkId,
    name: "United States state artificial-intelligence statutes",
    short: "US State AI",
    family: "US",
    citation:
      "Cal. Bus. & Prof. Code § 22757 (SB 942); Tex. Bus. & Com. Code § 551 (TRAIGA); 775 ILCS 5/2-102 (HB 3773); Colo. Rev. Stat. § 6-1-1701 (SB 24-205)",
    homeRegions: ["US"],
    regulator: "State attorneys general; California Civil Rights Department",
    maxPenalty:
      "USD 5 000 per violation (SB 942); USD 10 000-200 000 per violation (TRAIGA); state UDAP remedies",
  },
  mhmda: {
    id: "mhmda" as FrameworkId,
    name: "Washington My Health My Data Act and Nevada SB 220",
    short: "MHMDA",
    family: "US",
    citation: "RCW 19.373; Nev. Rev. Stat. § 603A.210",
    homeRegions: ["US"],
    regulator:
      "Washington Attorney General (private right of action under RCW 19.373.130)",
    maxPenalty:
      "Consumer private right of action under the Washington Consumer Protection Act",
  },
  hipaa: {
    id: "hipaa" as FrameworkId,
    name: "HIPAA Privacy and Security Rules",
    short: "HIPAA",
    family: "US",
    citation:
      "45 C.F.R. Parts 160 and 164; OCR Bulletin on Online Tracking Technologies (2022, revised 2024)",
    homeRegions: ["US"],
    regulator: "HHS Office for Civil Rights",
    maxPenalty:
      "USD 100-50 000 per violation, annual cap USD 1 500 000 per provision",
  },
  pci: {
    id: "pci" as FrameworkId,
    name: "PCI DSS v4.0.1",
    short: "PCI DSS",
    family: "US",
    citation:
      "PCI DSS v4.0.1, requirements 4.2.1, 6.4.3 and 11.6.1 (future-dated requirements mandatory since 31 March 2025)",
    homeRegions: ["GLOBAL"],
    regulator:
      "PCI Security Standards Council; acquiring banks enforce contractually",
    maxPenalty:
      "Contractual - fines, levies and loss of card-acceptance rights",
  },
  ussec: {
    id: "ussec" as FrameworkId,
    name: "US sectoral privacy statutes (GLBA, FERPA, FCRA)",
    short: "US Sectoral",
    family: "US",
    citation:
      "15 U.S.C. § 6801 (GLBA Safeguards Rule, 16 C.F.R. Part 314); 20 U.S.C. § 1232g (FERPA, 34 C.F.R. § 99.30); 15 U.S.C. § 1681 (FCRA, 15 U.S.C. § 1681b)",
    homeRegions: ["US"],
    regulator: "FTC; Department of Education; CFPB",
    maxPenalty:
      "GLBA: USD 100 000 per violation; FERPA: loss of federal funding",
  },
  usmarketing: {
    id: "usmarketing" as FrameworkId,
    name: "US marketing and communications statutes",
    short: "CAN-SPAM / TCPA",
    family: "US",
    citation:
      "15 U.S.C. § 7701 et seq. (CAN-SPAM); 47 U.S.C. § 227 (TCPA); 16 C.F.R. Part 310 (Telemarketing Sales Rule)",
    homeRegions: ["US"],
    regulator: "FTC; Federal Communications Commission",
    maxPenalty:
      "CAN-SPAM: USD 53 088 per email; TCPA: USD 500-1 500 per call or text",
  },
  tr5651: {
    id: "tr5651" as FrameworkId,
    name: "Law No. 5651 on Regulating Internet Publications",
    short: "Law 5651",
    family: "TR",
    citation: "Law No. 5651 (5651 sayılı Kanun), Arts. 5, 8 and 9",
    homeRegions: ["TR"],
    regulator: "BTK and the criminal courts of peace",
    maxPenalty: "Administrative fines; access blocking; content-removal orders",
  },
  apac2: {
    id: "apac2" as FrameworkId,
    name: "National Asia-Pacific data protection statutes",
    short: "APAC national",
    family: "APAC",
    citation:
      "Malaysia PDPA 2010 (as amended 2024); Vietnam PDPD 13/2023; Philippines DPA 2012; Taiwan PDPA; Hong Kong PDPO (Cap. 486); New Zealand Privacy Act 2020; Pakistan PDP Bill; Bangladesh DPA 2023; Sri Lanka DPA 2022",
    homeRegions: ["APAC"],
    regulator:
      "PDPC (MY), MPS/A05 (VN), NPC (PH), PDPC (TW), PCPD (HK), OPC (NZ), and national authorities",
    maxPenalty:
      "MY: MYR 1 000 000 / 3% of turnover; VN: VND 5% of revenue; PH: PHP 5 000 000; HK: HKD 50 000 and imprisonment",
  },
  law25: {
    id: "law25" as FrameworkId,
    name: "Quebec Law 25 (Loi modernisant des dispositions législatives en matière de protection des renseignements personnels)",
    short: "Quebec Law 25",
    family: "CA",
    citation:
      "Act respecting the protection of personal information in the private sector (CQLR c P-39.1), as modernised by Law 25; Arts. 8, 3.1, 3.2, 3.3",
    homeRegions: ["CA"],
    regulator: "Commission d'accès à l'information du Québec (CAI)",
    maxPenalty: "CAD 25 000 000 or 4% of worldwide turnover",
  },
  casl: {
    id: "casl" as FrameworkId,
    name: "Canada's Anti-Spam Legislation",
    short: "CASL",
    family: "CA",
    citation: "S.C. 2010, c. 23, ss. 6 and 11",
    homeRegions: ["CA"],
    regulator: "CRTC; Competition Bureau; Office of the Privacy Commissioner",
    maxPenalty: "CAD 10 000 000 per violation for businesses",
  },
  aoda: {
    id: "aoda" as FrameworkId,
    name: "Accessibility for Ontarians with Disabilities Act",
    short: "AODA",
    family: "CA",
    citation:
      "S.O. 2005, c. 11; Integrated Accessibility Standards (O. Reg. 191/11), ss. 14 and 26",
    homeRegions: ["CA"],
    regulator:
      "Ontario Ministry of Seniors and Accessibility; Accessibility Standards Advisory Council",
    maxPenalty: "CAD 100 000 per day for corporations",
  },
  osa: {
    id: "osa" as FrameworkId,
    name: "UK Online Safety Act 2023 and the Age Appropriate Design Code",
    short: "UK OSA",
    family: "UK",
    citation:
      "Online Safety Act 2023, ss. 9, 12, 35 and 36; DPA 2018 s. 123 and the Age Appropriate Design Code; Digital Markets, Competition and Consumers Act 2024, Part 4",
    homeRegions: ["UK"],
    regulator:
      "Ofcom; Information Commissioner's Office; Competition and Markets Authority",
    maxPenalty:
      "GBP 18 000 000 or 10% of global turnover (OSA); GBP 300 000 (DMCC)",
  },
  cn2: {
    id: "cn2" as FrameworkId,
    name: "PRC Cybersecurity, Data Security and algorithmic recommendation law",
    short: "CN CSL/DSL",
    family: "CN",
    citation:
      "Cybersecurity Law Arts. 21 and 41; Data Security Law Arts. 21 and 27; Cross-border Data Transfer Measures (2024); Internet Information Service Algorithm Recommendation Provisions, Arts. 17 and 24",
    homeRegions: ["CN"],
    regulator:
      "Cyberspace Administration of China (CAC); Ministry of Public Security",
    maxPenalty:
      "CNY 50 000 000 or 5% of prior-year turnover; suspension of service",
  },
  in2: {
    id: "in2" as FrameworkId,
    name: "India's CERT-In directions and SPDI Rules",
    short: "CERT-In / SPDI",
    family: "APAC",
    citation:
      "CERT-In Directions of 28 April 2022 (6-hour incident reporting, 180-day log retention); IT Act 2000 s. 43A and SPDI Rules 2011, Rules 4-8",
    homeRegions: ["APAC"],
    regulator: "CERT-In; Ministry of Electronics and Information Technology",
    maxPenalty:
      "Up to INR 15 000 000 under IT Act s. 43A and s. 70B(7) for CERT-In failures",
  },
  africa2: {
    id: "africa2" as FrameworkId,
    name: "National African and Gulf data protection statutes",
    short: "Africa/Gulf national",
    family: "MEA",
    citation:
      "Kenya DPA 2019 ss. 25, 43, 46; Ghana DPA 2012 ss. 20, 27; Morocco Law 09-08; Egypt PDPL 151/2020; Jordan PDPL 24/2023; Qatar PDPPL 13/2016; Bahrain PDPL 30/2018; Oman PDPL 6/2022; Kuwait CITRA Data Privacy Regulations",
    homeRegions: ["MEA"],
    regulator:
      "ODPC (KE), DPC (GH), CNDP (MA), PDPL unit (EG), MoDEE (JO), NCSA (QA), PDPA (BH), MTCIT (OM), CITRA (KW)",
    maxPenalty:
      "KE: KES 5 000 000 or 1% of turnover; GH: GHS 4 800 000; QA: QAR 5 000 000; others administrative",
  },
  latam2: {
    id: "latam2" as FrameworkId,
    name: "National Latin American data protection statutes",
    short: "LATAM national",
    family: "LATAM",
    citation:
      "Chile Law 21.719 (in force 1 December 2026); Peru Law 29733; Ecuador LOPDP 2021; Uruguay Law 18.331",
    homeRegions: ["LATAM"],
    regulator:
      "Consejo para la Transparencia (CL); ANPD (PE); DPE (EC); URCDP (UY)",
    maxPenalty:
      "CL: 20 000 UTM; PE: 100 UIT; EC: 1% of turnover; UY: 500 000 UI",
  },
  a11ynat: {
    id: "a11ynat" as FrameworkId,
    name: "National accessibility laws and WCAG 2.2",
    short: "National a11y",
    family: "GLOBAL",
    citation:
      "Germany BFSG § 3; France RGAA 4.1; Italy AgID Linee guida; Austria BaFG § 2; Canada ACA s. 5; US Section 508 (36 C.F.R. Part 1194); Israel IS 5568; Japan JIS X 8341-3; India RPwD Act s. 40; Brazil LBI Art. 63; Australia DDA s. 24; WCAG 2.2 AA; EN 301 549 v4.1.1",
    homeRegions: ["GLOBAL"],
    regulator: "National market-surveillance and equality bodies",
    maxPenalty:
      "National civil and administrative penalties; injunctions and damages",
  },
  eufin: {
    id: "eufin" as FrameworkId,
    name: "EU financial-sector digital resilience and crypto rules",
    short: "DORA / PSD2 / MiCA",
    family: "EU",
    citation:
      "Regulation (EU) 2022/2554 (DORA) Arts. 28 and 30; Directive (EU) 2015/2366 (PSD2) Art. 97; Regulation (EU) 2023/1114 (MiCA) Arts. 6 and 88",
    homeRegions: ["EU", "DE"],
    regulator:
      "European supervisory authorities; national competent authorities",
    maxPenalty:
      "DORA: 1% of average daily worldwide turnover; MiCA: 12.5% of turnover",
  },
  tcf: {
    id: "tcf" as FrameworkId,
    name: "Consent-signal interoperability standards (TCF 2.2, GPP, Consent Mode)",
    short: "TCF / GPP",
    family: "GLOBAL",
    citation:
      "IAB Europe Transparency and Consent Framework v2.2 policies; Global Privacy Platform specification; Google Consent Mode v2",
    homeRegions: ["GLOBAL"],
    regulator: "IAB Europe and the Belgian Data Protection Authority (APD/GBA)",
    maxPenalty:
      "Contractual removal from the framework; GDPR exposure for the resulting consent",
  },
  std: {
    id: "std" as FrameworkId,
    name: "Voluntary assurance standards (ISO, SOC 2, NIST, OWASP)",
    short: "Assurance",
    family: "GLOBAL",
    citation:
      "ISO/IEC 27001:2022 A.8.24; ISO/IEC 27701:2019 7.2.1; ISO/IEC 42001:2023 A.6; SOC 2 CC6.1 and CC7.2; NIST CSF 2.0 GV; NIST AI RMF 1.0; OWASP ASVS 5.0; OWASP Top 10:2021 A06",
    homeRegions: ["GLOBAL"],
    regulator:
      "Accredited certification bodies; auditor opinions; no public enforcement",
    maxPenalty:
      "Commercial - lost contracts, qualified opinions, exclusions from tenders",
  },
};
