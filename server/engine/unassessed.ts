/**
 * The regimes this auditor knows about and does not assess.
 *
 * The failure mode this file exists to prevent is silence: a dossier that
 * lists eighty instruments reads as complete, and a reader has no way to tell
 * whether the regime they care about is absent because it does not apply or
 * because nobody wrote a control for it. Those two mean opposite things, and
 * only one of them is the auditor's fault.
 *
 * Each entry therefore states what the instrument is, who enforces it, whether
 * it is in force, and why it has no control in this table. The list is kept
 * short on purpose: it holds instruments a reader is likely to ask about, not
 * every statute in the world.
 */
export interface UnassessedRegime {
  id: string;
  name: string;
  jurisdiction: string;
  /** in-force: binding today; pending: enacted or proposed but not yet binding. */
  status: "in-force" | "pending" | "voluntary";
  citation: string;
  reason: string;
}

export const UNASSESSED: UnassessedRegime[] = [
  {
    id: "dma",
    name: "Digital Markets Act",
    jurisdiction: "European Union",
    status: "in-force",
    citation: "Regulation (EU) 2022/1925",
    reason:
      "Duties attach to a gatekeeper designation by the Commission, which a crawl cannot establish and which no ordinary service holds.",
  },
  {
    id: "data-act",
    name: "EU Data Act",
    jurisdiction: "European Union",
    status: "in-force",
    citation: "Regulation (EU) 2023/2854",
    reason:
      "The obligations concern connected-product data and cloud switching contracts, not a public web surface.",
  },
  {
    id: "pld",
    name: "Product Liability Directive (new)",
    jurisdiction: "European Union",
    status: "in-force",
    citation: "Directive (EU) 2024/2853",
    reason:
      "Liability for defective software turns on harm and causation, which is a court's finding rather than a page's property.",
  },
  {
    id: "gpsr",
    name: "General Product Safety Regulation",
    jurisdiction: "European Union",
    status: "in-force",
    citation: "Regulation (EU) 2023/988",
    reason:
      "Marketplace traceability duties depend on the seller and product records behind the listing, which the listing does not expose.",
  },
  {
    id: "crd-withdrawal",
    name: "Consumer Rights Directive - withdrawal function",
    jurisdiction: "European Union",
    status: "in-force",
    citation:
      "Directive 2011/83/EU as amended by Directive (EU) 2023/2673 (applies 19 June 2026)",
    reason:
      "The online withdrawal button is checkable only once a distance contract exists, which requires a transaction the audit does not perform.",
  },
  {
    id: "eprivacy-regulation",
    name: "ePrivacy Regulation",
    jurisdiction: "European Union",
    status: "pending",
    citation: "Proposal COM(2017) 10",
    reason:
      "Still not adopted; the Directive and its national transpositions are the binding instrument and are assessed.",
  },
  {
    id: "ai-act-high-risk",
    name: "AI Act high-risk obligations",
    jurisdiction: "European Union",
    status: "pending",
    citation:
      "Regulation (EU) 2024/1689, Arts. 8-15 and Annex III, as rescheduled by Regulation (EU) 2026/1744",
    reason:
      "The high-risk regime now applies from 2 December 2027, and classification depends on the intended purpose rather than on the interface.",
  },
  {
    id: "us-federal-privacy",
    name: "US federal comprehensive privacy statute",
    jurisdiction: "United States",
    status: "pending",
    citation: "No enacted federal statute",
    reason:
      "There is no federal comprehensive law; the state acts in the table are the binding instruments, and the sectoral ones are assessed separately.",
  },
  {
    id: "state-ai-residual",
    name: "Remaining US state AI statutes",
    jurisdiction: "United States",
    status: "in-force",
    citation:
      "Utah AI Policy Act; Colorado SB 24-205 as amended; Illinois HB 3773",
    reason:
      "Colorado's act was narrowed during 2026 litigation and the remaining state acts turn on intended use, so they are listed here rather than scored on a page that cannot show intent.",
  },
  {
    id: "marco-civil",
    name: "Marco Civil da Internet",
    jurisdiction: "Brazil",
    status: "in-force",
    citation: "Lei 12.965/2014",
    reason:
      "Net-neutrality and connection-log duties sit with the access provider and the application logs, which are not on the public surface.",
  },
  {
    id: "au-spam",
    name: "Spam Act 2003",
    jurisdiction: "Australia",
    status: "in-force",
    citation: "Spam Act 2003 (Cth)",
    reason:
      "Consent records for commercial electronic messages sit in the sender's systems; the notice's marketing disclosure is scored under the APPs instead.",
  },
  {
    id: "jp-telecom",
    name: "Telecommunications Business Act - external transmission",
    jurisdiction: "Japan",
    status: "in-force",
    citation:
      "Telecommunications Business Act Art. 27-12 (in force 16 May 2023)",
    reason:
      "The opt-out applies to the transmission of user information to third parties by the telecom operator, which is not observable from the site being audited.",
  },
  {
    id: "kr-network-act",
    name: "Network Act and Location Information Act",
    jurisdiction: "Republic of Korea",
    status: "in-force",
    citation:
      "Act on Promotion of Information and Communications Network Utilization; Location Information Act",
    reason:
      "The duties duplicate PIPA's notice and consent standard for the surface a crawl can see; the location-specific duties need an app-level observation.",
  },
  {
    id: "difc-adgm",
    name: "DIFC DP Law 2020 and ADGM DP Regulations 2021",
    jurisdiction: "United Arab Emirates (free zones)",
    status: "in-force",
    citation: "DIFC Law No. 5 of 2020; ADGM DP Regulations 2021",
    reason:
      "The free-zone regimes bind entities licensed in the zone, a fact that is not derivable from the public service.",
  },
  {
    id: "cn-advertising",
    name: "PRC Advertising Law",
    jurisdiction: "China",
    status: "in-force",
    citation: "Advertising Law of the PRC, Arts. 9 and 28",
    reason:
      "The prohibited-claims catalogue is assessed only where an advertisement is identified; the crawl does not classify commercial claims.",
  },
  {
    id: "in-it-act",
    name: "India IT Act intermediary rules",
    jurisdiction: "India",
    status: "in-force",
    citation:
      "IT Act 2000 s. 79; Intermediary Guidelines and Digital Media Ethics Code Rules 2021",
    reason:
      "Safe-harbour duties depend on the intermediary classification and the grievance-officer records, which the public surface does not establish.",
  },
  {
    id: "aida",
    name: "Canada AIDA",
    jurisdiction: "Canada",
    status: "pending",
    citation: "Bill C-27, Part 3 (died on the order paper)",
    reason:
      "The bill did not pass; Quebec Law 25 and PIPEDA are the binding instruments and are assessed.",
  },
  {
    id: "us-state-residual",
    name: "US state privacy acts outside the scored set",
    jurisdiction: "United States",
    status: "in-force",
    citation:
      "Indiana, Tennessee, Kentucky, Rhode Island, Delaware, Iowa, Nebraska, New Hampshire, New Jersey, Maryland, Minnesota",
    reason:
      "Their obligations are near-identical to the scored acts; the table scores the distinct duty families and names the acts in each control's citation rather than multiplying near-duplicate rows.",
  },
  {
    id: "kh-mn-kz",
    name: "Cambodia, Mongolia and Kazakhstan data protection laws",
    jurisdiction: "Asia",
    status: "in-force",
    citation:
      "Cambodia PDP Law 2019; Mongolia Law on Personal Information Protection 2021; Kazakhstan Law 94-V 2013",
    reason:
      "The regimes are new and enforcement practice is thin; they are listed so a reader knows the omission is deliberate.",
  },
  {
    id: "africa-residual",
    name: "African data protection statutes outside the scored set",
    jurisdiction: "Africa",
    status: "in-force",
    citation:
      "Nigeria NDPA (scored); Rwanda 058/2021; Uganda DPPA 2019; Tanzania PDPA 2022; Zambia DPA 2021; Botswana DPA 2024; Senegal; Côte d'Ivoire; Cameroon; Angola; Mozambique",
    reason:
      "The scored set covers the regimes with published enforcement; the remainder are listed here so coverage is stated rather than implied.",
  },
  {
    id: "latam-residual",
    name: "Latin American statutes outside the scored set",
    jurisdiction: "Latin America",
    status: "in-force",
    citation:
      "Paraguay 6534/2020; Bolivia; Costa Rica 8968; Panama 81/2019; Dominican Republic 172-13",
    reason:
      "Their notice and consent duties are structurally the same as the scored neighbours; the table scores the distinct regimes and names these in the register.",
  },
  {
    id: "sectoral-us",
    name: "US sectoral regimes outside the scored set",
    jurisdiction: "United States",
    status: "in-force",
    citation:
      "HIPAA (scored); GLBA (scored); FERPA (scored); FCRA (scored); 42 C.F.R. Part 2; FISMA",
    reason:
      "The scored sectoral set covers the duties visible on a public service; the remainder bind government systems or clinical records.",
  },
  {
    id: "iso-27018",
    name: "ISO/IEC 27018 and 27799",
    jurisdiction: "International",
    status: "voluntary",
    citation: "ISO/IEC 27018:2019; ISO/IEC 27799:2016",
    reason:
      "Cloud-privacy and health-informatics extensions of the scored 27001/27701 pair; they are certification scopes rather than public duties.",
  },
  {
    id: "tcf-policies",
    name: "IAB TCF publisher and CMP policies",
    jurisdiction: "International",
    status: "voluntary",
    citation: "TCF v2.2 Policies (publisher, CMP and vendor agreements)",
    reason:
      "The technical string is scored; the contractual policy set is enforced between the parties and is not public.",
  },
  {
    id: "ai-standards",
    name: "ISO/IEC 42001 certification and NIST AI RMF profiles",
    jurisdiction: "International",
    status: "voluntary",
    citation: "ISO/IEC 42001:2023; NIST AI RMF 1.0",
    reason:
      "The management-system requirements are scored as a published claim; the certification itself is an auditor's opinion, not a page property.",
  },
];

/** The sentence the dossier prints above the register. */
export const UNASSESSED_NOTE =
  "Instruments in this register are known to the auditor and deliberately outside the scored set. Their exclusion is stated so that a reader can tell an instrument that does not apply from one that was never examined.";
