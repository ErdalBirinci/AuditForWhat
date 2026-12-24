import { loadHtml } from "../util/html.js";
import type { SectorCheck, SectorReview } from "../types.js";
import { sectorLabel, type Sector } from "../../src/shared/sectors.js";

/**
 * What the sector changes about a website audit.
 *
 * The jurisdictional matrix decides which instruments bind from where the
 * business is established and where its site is served from. It has nothing to
 * say about what the business *does*, and that is a separate set of duties: a
 * pharmacy owes a medicinal warning and a register deep-link, a tour operator
 * owes an insolvency-protection statement, a software vendor owes a
 * vulnerability-disclosure channel and a support-period end date. A dossier
 * that applies the same checklist to all of them is either wrong for the shop
 * or wrong for the clinic.
 *
 * What this module can honestly do is narrow. A crawl sees pages, links, form
 * fields and headers; it does not see a risk register, an incident process or a
 * signed contract. So each check is phrased as a *disclosure* question — "is
 * this artefact on the site?" — with three answers: found, not found in the
 * pages crawled, or review (it needs a person, an interaction, or a fact the
 * crawl cannot establish). Nothing here emits "violates": an audit that claims
 * a legal conclusion from a page fetch is the defect it is supposed to find.
 */

export interface SectorEvidence {
  /** Pages the crawler actually read, in crawl order. */
  pages: { url: string; text: string; links: string[]; forms: string[] }[];
  /** Host the audit ran against, for the note that names what was crawled. */
  host: string;
}

export interface SectorProfile {
  /** The annexes the person writing the report opens for this sector. */
  annexes: string[];
  checks: {
    id: string;
    instrument: string;
    requirement: string;
    /** Strings or patterns that count as the disclosure being present. */
    markers: RegExp[];
    /** Set when the check can only ever be resolved by a person. */
    review?: string;
  }[];
}

const SECURITY_MARKERS = [
  /security\.txt/i,
  /responsible disclosure|coordinated disclosure|schwachstelle melden|vulnerability disclosure/i,
  /\/security\b|\/sicherheit\b/i,
];

const VULN_CONTACT = [
  /security@|security\.|cert@|psirt@/i,
  /single point of contact|sicherheitskontakt/i,
];

/**
 * The sector table.
 *
 * Each row is an artefact a regulator, a customer or a court would expect to
 * find on the public site, with the provision that asks for it. The list is
 * deliberately short: a check nobody can defend from the crawled evidence is a
 * false accusation with a citation attached, and it costs the operator the one
 * thing an audit sells — being believed.
 */
export const SECTOR_PROFILES: Record<Sector, SectorProfile> = {
  ecommerce: {
    annexes: [
      "Consumer withdrawal and cancellation (§§ 355, 312g, 312k BGB)",
      "Price indication and prior-price history (§ 6a PAngV; Omnibus 2019/2161)",
      "Trader traceability for marketplaces (DSA Art. 30)",
      "Accessible checkout (EAA 2019/882)",
    ],
    checks: [
      {
        id: "withdrawal",
        instrument: "§§ 355, 312k BGB",
        requirement:
          "A withdrawal notice, and a cancellation route reachable without logging in",
        markers: [
          /widerruf|cayma|withdrawal|right of cancellation/i,
          /vertr(ä|ae)ge hier k(ü|ue)ndigen|cancel contract|abonnement k(ü|ue)ndigen/i,
        ],
      },
      {
        id: "prior-price",
        instrument: "§ 6a PAngV; Directive (EU) 2019/2161",
        requirement:
          "On any price reduction, the lowest price of the previous 30 days",
        markers: [
          /vorher|statt\s|previously|was\s?€|lowest price|niedrigster preis/i,
        ],
        review:
          "The crawler can see a reference price printed beside a discount; whether it is the lowest price of the preceding 30 days needs the price history, which one crawl does not have.",
      },
      {
        id: "trader-identity",
        instrument: "DSA Art. 30; § 5 DDG",
        requirement:
          "Trader name, address and register or VAT details where offers are made",
        markers: [
          /impressum|imprint|legal notice/i,
          /ust-?id|vat|handelsregister|company register/i,
        ],
      },
    ],
  },
  saas: {
    annexes: [
      "Coordinated vulnerability disclosure (CRA 2024/2847 Art. 13(8), Annex I II(5))",
      "Support period and security-update commitment (CRA Art. 13(9), (19))",
      "Processor obligations and subprocessors (GDPR Art. 28)",
      "Accessibility of the service (EAA 2019/882)",
    ],
    checks: [
      {
        id: "vuln-disclosure",
        instrument: "CRA 2024/2847 Art. 13(8); Annex I Part II(5)",
        requirement: "A published route for reporting vulnerabilities",
        markers: SECURITY_MARKERS,
      },
      {
        id: "support-period",
        instrument: "CRA 2024/2847 Art. 13(19)",
        requirement:
          "A stated support period, at least to the month, and how updates are delivered",
        markers: [
          /support (period|until|end)|ende der unterst(ü|ue)tzung|security updates until|maintenance until/i,
        ],
        review:
          "A date on the page is not the date the vendor honours; the report records what was published and leaves the commitment to the contract.",
      },
      {
        id: "subprocessors",
        instrument: "GDPR Art. 28(2), (4)",
        requirement: "A data-processing agreement and a subprocessor list",
        markers: [
          /sub-?processor|unterauftragnehmer|data processing agreement|\bavv\b|\bdpa\b/i,
        ],
      },
      {
        id: "vuln-contact",
        instrument: "CRA 2024/2847 Art. 13(16)",
        requirement: "A single point of contact for security reports",
        markers: VULN_CONTACT,
      },
    ],
  },
  finance: {
    annexes: [
      "ICT third-party and resilience duties (DORA 2022/2554 Art. 5–16, 28–44)",
      "Strong customer authentication in the payment path (PSD2 Art. 97)",
      "Supervisory disclosure in the imprint (§ 5(1)3 DDG)",
      "Special-category data in the privacy notice (GDPR Art. 9)",
    ],
    checks: [
      {
        id: "supervisor",
        instrument: "§ 5(1)3 DDG",
        requirement:
          "The competent supervisory authority, where the service needs authorisation",
        markers: [
          /bafin|fca|cssf|baFin|supervisory authority|aufsichtsbeh(ö|oe)rde|regulat(ed|or)/i,
        ],
      },
      {
        id: "sca",
        instrument: "PSD2 Art. 97; RTS (EU) 2018/389",
        requirement:
          "Strong customer authentication in the payment or account-access flow",
        markers: [
          /3-?d ?secure|\bsca\b|strong customer authentication|zwei-faktor/i,
        ],
        review:
          "Whether SCA actually engages is decided inside the payment flow, by a person who can complete a transaction; a marker on a page is not the flow.",
      },
      {
        id: "security-page",
        instrument: "DORA Art. 13(2); GDPR Art. 32",
        requirement:
          "A published security or fraud-reporting route, and how incidents reach customers",
        markers: [/fraud|betrug|security contact|sicherheit|phishing/i],
      },
    ],
  },
  health: {
    annexes: [
      "Special-category data (GDPR Art. 9, Art. 9(2)(h)–(i))",
      "Medicinal advertising and mandatory warnings (HWG; § 11a ApoG)",
      "Distance-selling register and safety logo for medicines",
      "Patient-facing accessibility (EAA 2019/882)",
    ],
    checks: [
      {
        id: "special-category",
        instrument: "GDPR Art. 9, 9(2)(h)",
        requirement:
          "Explicit handling of health data in the privacy notice, with its legal basis",
        markers: [
          /gesundheitsdaten|health data|art\.?\s?9|besondere kategorien|special categor/i,
        ],
      },
      {
        id: "medicine-warning",
        instrument: "HWG § 4; § 11a ApoG",
        requirement:
          "The mandatory risk wording, and no advertising of prescription-only medicines to the public",
        markers: [
          /zu risiken und nebenwirkungen|risiken und nebenwirkungen/i,
          /verschreibungspflicht|prescription[- ]only|rezeptpflicht/i,
        ],
      },
      {
        id: "safety-logo",
        instrument: "§ 11a ApoG; EU safety logo",
        requirement:
          "The safety logo linking to the national distance-selling register",
        markers: [/sicherheitslogo|safety logo|bfarm|distanzhandelsregister/i],
        review:
          "The logo is only worth anything if the link lands on this pharmacy's own register entry; the report names the target it found and leaves the match to a person.",
      },
    ],
  },
  food: {
    annexes: [
      "Mandatory food information in distance selling (Reg. (EU) 1169/2011 Art. 14)",
      "The fourteen allergens (Art. 21 and Annex II)",
      "Nutrition declaration (Art. 30–35)",
      "Health claims (Reg. (EC) 1924/2006)",
    ],
    checks: [
      {
        id: "allergens",
        instrument: "Reg. (EU) 1169/2011 Art. 14, Art. 21, Annex II",
        requirement:
          "Allergen information available before the order is placed",
        markers: [
          /allergen|gluten|lactose|milch|n(ü|ue)sse|nuts|soja|soy|ei\b|egg|fisch|fish|sesam|sesame|sellerie|celery|senf|mustard|sulfit|sulphite|lupine|weichtier|mollusc/i,
        ],
      },
      {
        id: "nutrition",
        instrument: "Reg. (EU) 1169/2011 Art. 30",
        requirement: "A nutrition declaration for pre-packed food sold online",
        markers: [/n(ä|ae)hrwert|nutrition|brennwert|kcal|kj\b/i],
      },
      {
        id: "claims",
        instrument: "Reg. (EC) 1924/2006 Art. 10",
        requirement:
          "Health claims only where authorised, and never on alcoholic beverages above 1.2 %",
        markers: [
          /gesund|healthy|bek(ö|oe)mmlich|f(ö|oe)rdert die|supports? (the )?immune/i,
        ],
        review:
          "Authorisation of a specific claim is a register question (Reg. 432/2012), not a text match; the report lists the claims it found.",
      },
    ],
  },
  travel: {
    annexes: [
      "Pre-contract information and insolvency protection (PTD (EU) 2015/2302 Art. 5)",
      "Price-change and cancellation terms (Art. 17, Art. 19)",
      "Accessible booking (EAA 2019/882)",
    ],
    checks: [
      {
        id: "insolvency",
        instrument: "PTD (EU) 2015/2302 Art. 5(1)(e), Art. 19",
        requirement:
          "The insolvency-protection statement and the name of the guarantor",
        markers: [
          /insolvenz|insolvency protection|financially protected|reisesicherungsschein|guarantee fund/i,
        ],
      },
      {
        id: "precontract",
        instrument: "PTD (EU) 2015/2302 Art. 5",
        requirement:
          "Standard pre-contract information before the booking is confirmed",
        markers: [
          /reiseinformation|pre-?contract|allgemeine reisebedingungen|booking conditions|terms of travel/i,
        ],
      },
    ],
  },
  education: {
    annexes: [
      "Children's consent (GDPR Art. 8)",
      "Special-category data in enrolment (GDPR Art. 9)",
      "Consumer terms for paid courses (§§ 312g, 355 BGB)",
    ],
    checks: [
      {
        id: "age-gate",
        instrument: "GDPR Art. 8",
        requirement:
          "A consent route for learners below the national age of digital consent",
        markers: [
          /eltern|parental consent|guardian|erziehungsberechtigt|mindestalter|age of consent/i,
        ],
      },
      {
        id: "accreditation",
        instrument: "§ 5 DDG; state recognition rules",
        requirement:
          "Recognition, accreditation or awarding body, where the offer depends on one",
        markers: [
          /akkreditiert|accredit|staatlich anerkannt|recognised by|awarding body/i,
        ],
        review:
          "Whether a stated recognition is current is a register question; the report records the claim and the body named.",
      },
    ],
  },
  realestate: {
    annexes: [
      "Regulated-profession disclosure in the imprint (§ 5(1)5 DDG)",
      "Energy performance information in listings (GEG § 87; EPC)",
      "Distance-contract information (DL-InfoV)",
    ],
    checks: [
      {
        id: "chamber",
        instrument: "§ 5(1)5 DDG; § 34c GewO",
        requirement:
          "Chamber, professional title and the rules that apply, where the activity is regulated",
        markers: [
          /kammer|chamber of commerce|ihk|handwerkskammer|architektenkammer|§ ?34c|gewerbeerlaubnis/i,
        ],
      },
      {
        id: "energy",
        instrument: "GEG § 87; Energy Performance of Buildings Directive",
        requirement:
          "Energy performance indicators in a property advertisement",
        markers: [
          /energieausweis|energy performance|energiekennwert|epc\b|energy certificate/i,
        ],
      },
    ],
  },
  agency: {
    annexes: [
      "Editorial responsibility (§ 18(2) MStV)",
      "Advertising labelling (UCPD; Omnibus 2019/2161)",
      "Notice-and-action for hosted content (DSA Art. 16)",
    ],
    checks: [
      {
        id: "visdp",
        instrument: "§ 18(2) MStV",
        requirement:
          "A named person responsible for journalistic-editorial content",
        markers: [
          /v\.?i\.?s\.?d\.?p|verantwortlich f(ü|ue)r den inhalt|responsible for (the )?content/i,
        ],
      },
      {
        id: "ad-labelling",
        instrument: "UCPD Art. 7; Directive (EU) 2019/2161",
        requirement: "Paid placements labelled as advertising",
        markers: [/anzeige|werbung|advertisement|paid partnership|sponsored/i],
        review:
          "Labelling is judged per placement; the report lists what it found and leaves campaign-by-campaign review to a person.",
      },
    ],
  },
  industry: {
    annexes: [
      "Coordinated vulnerability disclosure and support period (CRA 2024/2847)",
      "Product safety and traceability (GPSR (EU) 2023/988)",
      "Safety data sheets for supplied substances",
      "NIS2 duties where the entity is in Annex I or II (2022/2555 Art. 21, 23)",
    ],
    checks: [
      {
        id: "vuln-disclosure",
        instrument: "CRA 2024/2847 Art. 13(8); Annex I Part II(5)",
        requirement: "A published route for reporting vulnerabilities",
        markers: SECURITY_MARKERS,
      },
      {
        id: "sds",
        instrument: "REACH Art. 31; GPSR (EU) 2023/988",
        requirement:
          "Safety data sheets or product-safety information for what is sold",
        markers: [
          /sicherheitsdatenblatt|safety data sheet|\bsds\b|produktsicherheit|product safety/i,
        ],
      },
      {
        id: "nis2",
        instrument: "NIS2 (EU) 2022/2555 Art. 21, 23",
        requirement:
          "Risk-management and incident-reporting duties, where the entity falls in Annex I or II",
        markers: [],
        review:
          "Whether the entity is essential or important depends on size and sector classification, which a crawl cannot decide. The technical measures are assessed; the classification is left to the operator.",
      },
    ],
  },
  nonprofit: {
    annexes: [
      "Accessibility statement (BFSG § 14; BITV 2.0 for public bodies)",
      "Transparency and funding disclosure",
      "Special-category data for associations with a political, religious or philosophical aim (GDPR Art. 9(2)(d))",
    ],
    checks: [
      {
        id: "a11y-statement",
        instrument: "BFSG § 14; BITV 2.0 § 12b",
        requirement:
          "An accessibility statement naming the conformance level and the feedback route",
        markers: [
          /barrierefreiheitserkl(ä|ae)rung|accessibility statement|erkl(ä|ae)rung zur barrierefreiheit/i,
        ],
      },
      {
        id: "transparency",
        instrument: "GDPR Art. 13; funding-transparency rules",
        requirement:
          "Who runs the organisation, and where its money comes from",
        markers: [
          /transparenz|transparency|jahresbericht|annual report|satzung|statut/i,
        ],
      },
    ],
  },
  other: {
    annexes: ["The general duties that bind every commercial site"],
    checks: [
      {
        id: "imprint",
        instrument: "§ 5 DDG",
        requirement: "An imprint reachable within two clicks",
        markers: [/impressum|imprint|legal notice/i],
      },
      {
        id: "privacy",
        instrument: "GDPR Art. 13",
        requirement: "A privacy notice reachable from every page",
        markers: [/datenschutz|privacy policy|privacy notice/i],
      },
    ],
  },
};

/** Strip a page to the text a reader would see, links and form fields kept. */
export function gatherSectorEvidence(
  pages: { url: string; body: string }[],
  host: string,
): SectorEvidence {
  const seen = new Set<string>();
  const evidence: SectorEvidence["pages"] = [];
  for (const page of pages.slice(0, 40)) {
    if (seen.has(page.url)) continue;
    seen.add(page.url);
    const $ = loadHtml(page.body);
    $("script, style, noscript, svg").remove();
    const links = $("a[href]")
      .map((_, el) => String($(el).attr("href") ?? ""))
      .get()
      .filter((href) => href.length > 0)
      .slice(0, 400);
    const forms = $("form")
      .map((_, el) => {
        const fields = $(el)
          .find("input, select, textarea")
          .map((__, field) =>
            [
              $(field).attr("type") ?? "",
              $(field).attr("name") ?? "",
              $(field).attr("id") ?? "",
              $(field).attr("autocomplete") ?? "",
            ].join(" "),
          )
          .get();
        return [$(el).attr("action") ?? "", ...fields].join(" | ");
      })
      .get();
    const text = `${$("title").text()} ${$("body").text()}`
      .replace(/\s+/g, " ")
      .slice(0, 60_000);
    evidence.push({ url: page.url, text, links, forms });
  }
  return { pages: evidence, host };
}

/** Every string the crawl can see, text and hrefs together, per page. */
function haystack(page: SectorEvidence["pages"][number]): string {
  return `${page.text} ${page.links.join(" ")} ${page.forms.join(" ")}`;
}

/**
 * Build the sector review from what the crawl actually holds.
 *
 * Deterministic on purpose: the same pages produce the same verdict, so the
 * review can live inside a hash-sealed record and mean the same thing when it
 * is read back a year later.
 */
export function reviewSector(
  sector: Sector,
  evidence: SectorEvidence,
): SectorReview {
  const profile = SECTOR_PROFILES[sector];
  const checks: SectorCheck[] = profile.checks.map((check) => {
    if (check.review) {
      const hits = findHits(check.markers, evidence);
      return {
        id: check.id,
        instrument: check.instrument,
        requirement: check.requirement,
        status: "review",
        evidence: hits,
        note: check.review,
      };
    }
    const hits = findHits(check.markers, evidence);
    return {
      id: check.id,
      instrument: check.instrument,
      requirement: check.requirement,
      status: hits.length > 0 ? "found" : "missing",
      evidence: hits,
      note:
        hits.length > 0
          ? "Found in the pages crawled. This records that the disclosure exists, not that it is correct."
          : `Not found in the ${evidence.pages.length} page(s) this audit could read. A page it did not reach may still carry it.`,
    };
  });

  return {
    sector,
    sectorLabel: sectorLabel(sector),
    basis:
      "Sector review: what a crawl of the public site can see of the duties this business's sector adds to the general ones. A finding here is a statement about a page, link or form field — never a legal conclusion, and never a substitute for the auditor's own reading of the business.",
    checks,
    annexes: profile.annexes,
  };
}

function findHits(markers: RegExp[], evidence: SectorEvidence): string[] {
  const hits: string[] = [];
  for (const page of evidence.pages) {
    const hay = haystack(page);
    for (const marker of markers) {
      const match = hay.match(marker);
      if (!match) continue;
      const line = `“${match[0]}” on ${page.url}`;
      if (!hits.includes(line)) hits.push(line);
    }
  }
  return hits.slice(0, 5);
}
