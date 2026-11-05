import type { FrameworkDef, FrameworkId } from "../types.js";

/**
 * The third coverage wave: four instruments the register was still missing.
 *
 * Each of these is binding today and each was absent from the table, which is
 * the one failure mode an auditor cannot forgive: not a weak reading, but a
 * duty that never appeared at all. They are kept in their own file because the
 * base table is already the largest object in the browser bundle, and because
 * a reader checking "what did wave three add" should be able to open one file.
 *
 * Every entry names the instrument, the enforcer and the ceiling, on the same
 * rule as the other two waves: a finding that cites an article without saying
 * who enforces it is a citation the reader has to go and verify.
 */
export const EXTRA_FRAMEWORKS_3: Record<string, FrameworkDef> = {
  biometric: {
    id: "biometric" as FrameworkId,
    name: "United States biometric privacy statutes",
    short: "BIPA / CUBI",
    family: "US",
    citation:
      "740 ILCS 14/15 (Illinois Biometric Information Privacy Act); Tex. Bus. & Com. Code § 503.001 (CUBI); Wash. Rev. Code ch. 19.375; Colo. Rev. Stat. § 6-1-1308(7)",
    homeRegions: ["US"],
    regulator:
      "State attorneys general; private plaintiffs with a statutory cause of action (BIPA § 20)",
    maxPenalty:
      "USD 1 000 per negligent and USD 5 000 per intentional or reckless BIPA violation, plus fees; USD 25 000 per CUBI violation",
  },
  psbar: {
    id: "psbar" as FrameworkId,
    name: "Public-sector web accessibility duties",
    short: "PSBAR / WAD",
    family: "GLOBAL",
    citation:
      "Public Sector Bodies (Websites and Mobile Applications) (No. 2) Accessibility Regulations 2018 (SI 2018/952); Directive (EU) 2016/2102; Commission Implementing Decision (EU) 2018/1523 (model statement)",
    homeRegions: ["UK", "EU", "DE"],
    regulator:
      "UK Government Digital Service and the Equality and Human Rights Commission; EU national monitoring bodies",
    maxPenalty:
      "UK: Equality Act 2010 duties and enforcement by the Commission; EU: national monitoring, action plans and infringement",
  },
  tretk: {
    id: "tretk" as FrameworkId,
    name: "Türkiye: Law No. 6563 on the Regulation of Electronic Commerce",
    short: "ETK 6563",
    family: "TR",
    citation:
      "Law No. 6563 Arts. 4-6 and 12; Regulation on Distance Contracts (2022) Art. 5; Law No. 6502 Art. 48; ETBIS registration",
    homeRegions: ["TR"],
    regulator:
      "T.C. Ticaret Bakanlığı (Ministry of Trade) and the Reklam Kurulu (Advertising Board)",
    maxPenalty:
      "Administrative fines under Art. 12, escalating per breach, and suspension of electronic commerce activity for repeat failures",
  },
  dga: {
    id: "dga" as FrameworkId,
    name: "EU Data Governance Act",
    short: "DGA",
    family: "EU",
    citation:
      "Regulation (EU) 2022/868, Arts. 11-14 (data intermediation services), Art. 31 (third-country access safeguards)",
    homeRegions: ["EU", "DE"],
    regulator:
      "National competent bodies for data intermediation services; European Data Innovation Board",
    maxPenalty:
      "Withdrawal of the right to provide the service and periodic penalty payments under Arts. 33-34",
  },
};
