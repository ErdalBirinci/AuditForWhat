import type {
  A11yObservation,
  AiActObservation,
  Confidence,
  ConsentObservation,
  SecurityHeadersReport,
  TransparencyObservation,
  Verdict,
} from "../types.js";
import type { EvalMap } from "./evaluators.js";
import { EXTRA_ROWS, type CheckId } from "./extraControls.js";
import { EXTRA_ROWS_2 } from "./extraControls2.js";
import { EXTRA_ROWS_3 } from "./extraControls3.js";

/**
 * What the second coverage wave reads.
 *
 * Every field here is already on the record or is a single regex over the crawl
 * the orchestrator has already paid for. Nothing in this module fetches, and
 * nothing invents an observation: a check with no evidence behind it returns
 * "not observed" rather than a verdict.
 */
export interface ExtraEvidence {
  notice: TransparencyObservation;
  consent: ConsentObservation;
  headers: SecurityHeadersReport;
  a11y: A11yObservation;
  ai: AiActObservation;
  /** A terms-of-service page or link was found in the crawl. */
  termsMentioned: boolean;
  /** A payment surface (Stripe, PayPal, Adyen, hosted checkout) was observed. */
  paymentSurface: boolean;
  /** The site publishes an ISO 27001, SOC 2, NIST or OWASP claim. */
  assuranceMentions: boolean;
  /** The crawl mentions a controller registry (VERBİS and the like). */
  registryMention: boolean;
  /** A child-directed surface was detected in the crawl. */
  childDirected: boolean;
  trackerCount: number;
}

interface Reading {
  verdict: Verdict;
  observed: string;
  remediation: string;
  confidence?: Confidence;
}

const HSTS_FLOOR = 15_552_000;

/** Both coverage waves in one list: the evaluator and its tests read this. */
export const ALL_EXTRA_ROWS = [...EXTRA_ROWS, ...EXTRA_ROWS_2, ...EXTRA_ROWS_3];

function transport(e: ExtraEvidence): { ok: boolean; https: boolean } {
  return {
    ok:
      e.headers.https &&
      e.headers.hsts.present &&
      (e.headers.hsts.maxAge ?? 0) >= HSTS_FLOOR,
    https: e.headers.https,
  };
}

/**
 * One reading per check id.
 *
 * The sentences avoid the two failures that make an automated finding useless:
 * claiming more than was seen ("the site does not honour deletion requests")
 * and hedging into silence ("could not be assessed"). Each one states the
 * observation, the threshold and what would change the verdict.
 */
const READINGS: Record<CheckId, (e: ExtraEvidence) => Reading> = {
  notice: (e) => {
    const url = e.notice.privacyPolicyUrl;
    return url
      ? {
          verdict: "pass",
          observed: `a privacy notice is published at ${url} and was read for the disclosures this control requires (${e.notice.noticePagesRead} page(s)).`,
          remediation: "",
        }
      : {
          verdict: "fail",
          observed:
            "no privacy notice was linked from the crawl, so the disclosures this control requires have no published home.",
          remediation:
            "Publish a privacy notice linked from every page footer and name it in the page's own language; link it from the consent banner as well, so the notice is reachable at the moment consent is asked for.",
        };
  },

  consent: (e) => {
    const c = e.consent;
    if (!c.bannerDetected) {
      return {
        verdict: "fail",
        observed:
          "no consent interface was detected, and this control requires one before non-essential processing.",
        remediation:
          "Introduce a consent interface that offers acceptance and refusal on the first layer, records the choice, and loads nothing non-essential before it is answered.",
      };
    }
    const honoured = c.priorConsent;
    const parity = c.rejectParity;
    return {
      verdict: honoured && parity ? "pass" : "warn",
      observed: `a ${c.bannerLibrary ?? "custom"} interface was found, ${honoured ? "with" : "without"} a measured prior-consent state and ${parity ? "with" : "without"} a refusal control of equal prominence${c.withdrawalMechanism ? ", and a withdrawal route" : ""}.`,
      remediation:
        honoured && parity
          ? ""
          : "Make refusal as easy as acceptance and load no non-essential script before the choice is recorded; the banner is the mechanism, and the timing is the evidence.",
    };
  },

  transfer: (e) => {
    const t = e.notice;
    return {
      verdict:
        t.mentionsTransfers && t.mentionsSafeguards
          ? "pass"
          : t.mentionsTransfers
            ? "warn"
            : "fail",
      observed: t.mentionsTransfers
        ? `the notice ${t.mentionsSafeguards ? "names a transfer tool (adequacy, SCCs or BCRs)" : "admits that transfers happen without naming a transfer tool"}.`
        : "the notice does not address cross-border transfer at all.",
      remediation:
        t.mentionsTransfers && t.mentionsSafeguards
          ? ""
          : "Name the destination countries and the transfer tool relied on (an adequacy decision, the 2021 SCCs with a transfer impact assessment, or binding corporate rules); a transfer disclosed without its basis is the finding regulators repeat most.",
    };
  },

  breach: (e) => {
    const mentioned = e.notice.mentionsBreach;
    const channel = e.headers.securityTxt.valid;
    return {
      verdict:
        mentioned && channel ? "pass" : mentioned || channel ? "warn" : "fail",
      observed: `${mentioned ? "the notice describes a breach process" : "the notice says nothing about breach handling"}, and ${channel ? "a valid security.txt gives a route for a report to arrive" : "no valid security.txt publishes a route for a report"}.`,
      remediation:
        mentioned && channel
          ? ""
          : "Publish a reachable security contact and state the notification process and the statutory clock that applies to you; a clock nobody can start is the finding, not the wording of the policy.",
    };
  },

  dpo: (e) => {
    const t = e.notice;
    const named =
      t.mentionsDpo || t.mentionsInfoOfficer || Boolean(t.dpoContact);
    return {
      verdict: named ? "pass" : t.privacyPolicyUrl ? "warn" : "fail",
      observed: named
        ? `the notice names a data protection contact${t.dpoContact ? ` (${t.dpoContact})` : ""}.`
        : "the notice names no data protection officer or privacy contact.",
      remediation: named
        ? ""
        : "Name the role and a reachable channel for it. Where the instrument requires a designated officer (LGPD Art. 41, Quebec Art. 3.1, PIPA Art. 31, Kenya s. 46), the designation is checked against a registry as well.",
    };
  },

  rights: (e) => {
    const t = e.notice;
    const all = t.mentionsAccess && t.mentionsCorrection && t.mentionsErasure;
    return {
      verdict: all ? "pass" : t.privacyPolicyUrl ? "warn" : "fail",
      observed: `${t.mentionsAccess ? "access" : "no access route"}, ${t.mentionsCorrection ? "rectification" : "no rectification route"} and ${t.mentionsErasure ? "erasure" : "no erasure route"} are described in the notice.`,
      remediation: all
        ? ""
        : "Describe each right with the route to exercise it and the response window that applies; a right the notice does not name is one a data subject cannot use, and regulators treat the notice as the evidence of the process.",
    };
  },

  security: (e) => {
    const t = transport(e);
    return {
      verdict: t.ok ? "pass" : t.https ? "warn" : "fail",
      observed: t.https
        ? `HTTPS is served${e.headers.hsts.present ? ` with HSTS ${e.headers.hsts.value}` : " without HSTS"}${t.ok ? "" : ", below the 180-day floor this audit applies"}.`
        : "the origin answers over plain HTTP.",
      remediation: t.ok
        ? ""
        : "Serve every page over HTTPS and publish HSTS with a max-age of at least 180 days; this is the crawlable half of every 'appropriate technical measures' duty, and the detail says so rather than implying a full security review.",
    };
  },

  marketing: (e) => {
    const t = e.notice;
    return {
      verdict: t.mentionsMarketingOptout
        ? "pass"
        : t.privacyPolicyUrl
          ? "warn"
          : "fail",
      observed: t.mentionsMarketingOptout
        ? "the notice describes how to opt out of marketing."
        : "the notice does not describe a marketing opt-out.",
      remediation: t.mentionsMarketingOptout
        ? ""
        : "State the opt-out route and honour it in every subsequent message; consent for marketing is separate from consent for the service, and the unsubscribe has to work without asking the recipient to log in.",
    };
  },

  children: (e) => {
    if (!e.childDirected) {
      return {
        verdict: "na",
        observed:
          "no child-directed surface was detected in the crawl, so this control was not triggered.",
        remediation: "",
      };
    }
    return {
      verdict: e.notice.mentionsChildren ? "pass" : "fail",
      observed: e.notice.mentionsChildren
        ? "a child-directed surface was detected and the notice addresses children's data."
        : "a child-directed surface was detected and the notice does not address children's data.",
      remediation: e.notice.mentionsChildren
        ? ""
        : "Add a children's section to the notice with the age gate, the parental-consent route and the retention rule; a site that invites children and says nothing about them is the finding the age-appropriate design codes were written for.",
    };
  },

  ai: (e) => {
    if (e.ai.aiSurfaces.length === 0) {
      return {
        verdict: "na",
        observed:
          "no AI surface was detected in the crawl, so this control was not triggered.",
        remediation: "",
      };
    }
    return {
      verdict: e.ai.disclosurePresent ? "pass" : "fail",
      observed: `${e.ai.aiSurfaces.length} AI surface(s) were detected (${e.ai.aiSurfaces
        .slice(0, 3)
        .map((s) => s.kind)
        .join(
          ", ",
        )}) and ${e.ai.disclosurePresent ? "the interface discloses that the user is interacting with a system" : "the interface does not disclose it"}.`,
      remediation: e.ai.disclosurePresent
        ? ""
        : "Tell the user, at the latest at the first interaction, that they are dealing with an AI system; Art. 50(1) attaches to the interface, not to the model card.",
    };
  },

  deepfake: (e) => {
    const synthetic = e.ai.syntheticMediaMarkers.length;
    if (synthetic === 0 && e.ai.aiSurfaces.length === 0) {
      return {
        verdict: "na",
        observed:
          "no synthetic or manipulated media was detected, so the labelling duty was not triggered.",
        remediation: "",
      };
    }
    return {
      verdict: e.ai.deepfakeLabelling ? "pass" : "fail",
      observed: `${synthetic} synthetic-media marker(s) were found and ${e.ai.deepfakeLabelling ? "the content is labelled" : "the content carries no label"}.`,
      remediation: e.ai.deepfakeLabelling
        ? ""
        : "Label generated or manipulated media where it is presented, in a clear and machine-readable form; the duty is on the deployer who publishes it, not only on the model provider.",
    };
  },

  a11y: (e) => {
    const score = e.a11y.score;
    return {
      verdict: score >= 85 ? "pass" : score >= 65 ? "warn" : "fail",
      observed: `the static WCAG marker score is ${score}/100${e.a11y.accessibilityStatement.present ? ` and an accessibility statement is published at ${e.a11y.accessibilityStatement.url}` : " and no accessibility statement was found"}.`,
      remediation:
        score >= 85
          ? ""
          : "Fix the markers the accessibility section lists (alt text, labels, headings, focus, zoom) before commissioning a manual audit; a national accessibility law is enforced against the conformance claim, and the claim is only defensible after the manual pass.",
    };
  },

  terms: (e) => ({
    verdict: e.termsMentioned ? "pass" : "warn",
    observed: e.termsMentioned
      ? "a terms-of-service page or link was found in the crawl."
      : "no terms-of-service page or link was found in the crawl.",
    remediation: e.termsMentioned
      ? ""
      : "Publish terms that state the content rules, the enforcement process and the contract terms the instrument requires; a consumer-facing service without them is missing the document the transparency duties attach to.",
  }),

  contact: (e) => {
    const form = e.notice.contactForms > 0;
    const sec = e.headers.securityTxt.valid;
    return {
      verdict: form || sec ? "pass" : "warn",
      observed: `${form ? `${e.notice.contactForms} contact form(s)` : "no contact form"} and ${sec ? "a valid security.txt" : "no valid security.txt"} were found.`,
      remediation:
        form || sec
          ? ""
          : "Publish a reachable contact route (a form, an address, or security.txt) and acknowledge receipt; several of the instruments assessed here make the acknowledgement itself the duty.",
    };
  },

  payment: (e) => {
    if (!e.paymentSurface) {
      return {
        verdict: "na",
        observed:
          "no payment surface was detected, so the card-data controls were not triggered.",
        remediation: "",
      };
    }
    return {
      verdict: e.trackerCount <= 2 ? "pass" : "warn",
      observed: `a payment surface was observed with ${e.trackerCount} third-party resource(s) on the crawl; requirement 6.4.3 asks for an inventory of every script on the payment page and 11.6.1 for tamper detection on them.`,
      remediation:
        e.trackerCount <= 2
          ? ""
          : "Inventory the scripts that can run on the payment page, authorise them by hash or CSP nonce, and monitor for changes; a tag manager on a cardholder page is the finding, not the tag itself.",
    };
  },

  standard: (e) => ({
    verdict: e.assuranceMentions ? "pass" : "warn",
    observed: e.assuranceMentions
      ? "the site publishes an assurance claim (ISO 27001, SOC 2, NIST or OWASP)."
      : "the site publishes no assurance claim; the standard is voluntary, so this is not a failure.",
    remediation: e.assuranceMentions
      ? ""
      : "If a buyer is asking for assurance, publish the scope of the certification and the audit period rather than a logo; a claim without a scope is the one an auditor will qualify.",
  }),

  registry: (e) => ({
    verdict: e.registryMention ? "pass" : "warn",
    observed: e.registryMention
      ? "the crawl mentions a controller-registry entry (VERBİS or equivalent)."
      : "no registry entry is mentioned in the crawl; the registry itself is not public, so absence here is not proof of non-registration.",
    remediation: e.registryMention
      ? ""
      : "Confirm the registration in the registry and publish the registry number in the notice; the registration is checked against the authority's own records, not against the website.",
  }),

  manual: () => ({
    verdict: "unknown",
    observed: "this control is not decidable from the public surface.",
    remediation:
      "Assign to the manual workstream and record the test method, the sample and the result in the audit trail.",
    confidence: "low",
  }),
};

/** Evaluate every control in the second coverage wave. */
export function evaluateExtras(e: ExtraEvidence): EvalMap {
  const out: EvalMap = {};
  for (const row of ALL_EXTRA_ROWS) {
    const reading = READINGS[row.check](e);
    // A manual row is rendered through `manualControls` with its own reason, so
    // the basis sentence is not repeated as though it had been tested.
    if (row.check === "manual") continue;
    out[row.id] = {
      verdict: reading.verdict,
      detail: `${row.basis} ${
        reading.verdict === "na"
          ? reading.observed
          : `On this audit: ${reading.observed}`
      }`,
      remediation: reading.remediation,
      evidence: [
        reading.observed,
        `Reading: ${row.check}`,
        `Citation: ${row.article}`,
      ],
      confidence: reading.confidence ?? "high",
    };
  }
  return out;
}

/** The reasons handed to `manualControls` for the rows a crawl cannot decide. */
export function manualExtraReasons(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of ALL_EXTRA_ROWS) {
    if (row.check !== "manual") continue;
    out[row.id] = row.basis;
  }
  return out;
}
