import type { ControlDef, FrameworkId, Severity } from "../types.js";
import type { CheckId, ExtraRow } from "./extraControls.js";

const row = (
  id: string,
  framework: FrameworkId,
  article: string,
  title: string,
  severity: Severity,
  check: CheckId,
  basis: string,
): ExtraRow => ({ id, framework, article, title, severity, check, basis });

/**
 * The controls the third wave adds, for instruments that were not in the table
 * at all rather than assessed weakly.
 *
 * Two kinds sit here and they are deliberately different. A control whose check
 * is `manual` says the duty exists but the evidence for it lives inside the
 * organisation - a written release before biometric collection, a notification
 * as a data intermediation service - and a person has to produce it. A control
 * with a real check reads something the crawl already paid for. Neither claims
 * more than the observation supports: where an instrument only bites when a
 * capability is deployed, the basis says so, because a site that never touches
 * a biometric identifier is outside BIPA rather than in breach of it.
 */
export const EXTRA_ROWS_3: ExtraRow[] = [
  // ------------------------------------------------- US biometric statutes
  row(
    "BIPA-15A",
    "biometric",
    "740 ILCS 14/15(a)",
    "Written biometric retention policy and destruction schedule",
    "high",
    "manual",
    "Section 15(a) requires a private entity in possession of biometric identifiers to develop a written policy, make it available to the public, retain the identifier only as long as necessary and destroy it on the earlier of the purpose being satisfied or three years after the last interaction. The policy is a document, so the audit asks for it rather than inferring it.",
  ),
  row(
    "BIPA-15B",
    "biometric",
    "740 ILCS 14/15(b)",
    "Written release before collection of biometric identifiers",
    "high",
    "manual",
    "Section 15(b) requires informed written consent before a biometric identifier is collected, stating the purpose and the retention period. A consent banner is not that release, so evidence is the signed instrument and the notice that names biometric data.",
  ),
  row(
    "BIPA-15C",
    "biometric",
    "740 ILCS 14/15(c)-(d)",
    "No sale or profit from biometric identifiers",
    "high",
    "manual",
    "Sections 15(c) and 15(d) forbid selling, leasing, trading or otherwise profiting from a biometric identifier, and forbid disclosure except on enumerated grounds. The evidence is the vendor inventory and the data-sharing terms.",
  ),
  row(
    "CUBI-503",
    "biometric",
    "Tex. Bus. & Com. Code § 503.001",
    "Texas capture notice and destruction duty",
    "high",
    "notice",
    "Section 503.001 requires a person who captures a biometric identifier for a commercial purpose to inform the individual before capture, to destroy it within a reasonable time and not to sell it. Where a site performs none of this, the control reads the public notice for any biometric disclosure at all, because a notice that never mentions biometric data cannot support the duty when the capability is switched on.",
  ),

  // ------------------------------------------- public-sector accessibility
  row(
    "PSBAR-8",
    "psbar",
    "SI 2018/952 reg. 8; Decision (EU) 2018/1523",
    "Published accessibility statement in the model format",
    "high",
    "a11y",
    "Regulation 8 requires a published accessibility statement, and the EU model statement fixes its contents: conformance status, non-accessible content, preparation date, method and a feedback route. The crawl reads whether a statement exists and names the standard it claims.",
  ),
  row(
    "PSBAR-9",
    "psbar",
    "SI 2018/952 reg. 9",
    "Feedback route and enforcement escalation",
    "medium",
    "contact",
    "Regulation 9 requires a mechanism for a user to report an accessibility problem and to request inaccessible content, with a stated response route. A statement without a working contact route fails the duty it is meant to satisfy.",
  ),
  row(
    "PSBAR-7",
    "psbar",
    "SI 2018/952 reg. 7",
    "Disproportionate burden assessment recorded",
    "medium",
    "manual",
    "Regulation 7 permits content to be excluded only where compliance would impose a disproportionate burden, and requires the assessment to be documented and reviewed. The assessment is internal, so the audit asks for it and records the answer rather than assuming the exemption.",
  ),
  row(
    "WAD-MON",
    "psbar",
    "Directive (EU) 2016/2102 Art. 8",
    "Monitoring and reporting to the national body",
    "low",
    "manual",
    "Article 8 requires member states to monitor compliance and requires the body to report on the outcome. An operator subject to the Directive answers the monitoring questionnaire, which is evidence held outside the website.",
  ),

  // --------------------------------------------------- Türkiye: ETK 6563
  row(
    "TR-ETK-4",
    "tretk",
    "ETK Art. 4; Distance Contracts Regulation Art. 5",
    "Pre-contract information for distance contracts",
    "high",
    "terms",
    "Article 4 and the Regulation require the seller to give the seller's identity and contact details, the main characteristics and total price of the goods or service, delivery conditions and the right of withdrawal before the order is placed. The audit reads the terms and checkout pages for those disclosures.",
  ),
  row(
    "TR-ETK-5",
    "tretk",
    "ETK Art. 5",
    "Order confirmation and withdrawal instructions",
    "medium",
    "terms",
    "Article 5 requires the confirmation of the order to restate the withdrawal right and its exercise, with the model withdrawal form available. A checkout that never names the withdrawal route fails this even where a terms page exists.",
  ),
  row(
    "TR-ETK-6",
    "tretk",
    "ETK Art. 6; ETBIS",
    "Registration in the Electronic Commerce Information System",
    "medium",
    "registry",
    "Article 6 requires an electronic commerce service provider to register in ETBIS and to publish its ETBIS number. The registration is a state record, and the number on the site is the readable part of it.",
  ),
  row(
    "TR-ETK-12",
    "tretk",
    "ETK Art. 12; Commercial Communication Regulation Art. 5",
    "Prior approval for commercial electronic messages",
    "high",
    "marketing",
    "Article 12 permits commercial electronic messages only with prior approval obtained through the İYS registry, with the burden of proof on the sender and an opt-out in every message. The control reads whether the site's marketing surface states how approval is obtained and withdrawn.",
  ),

  // ------------------------------------------------------------ EU DGA
  row(
    "DGA-11",
    "dga",
    "Art. 11",
    "Notification as a data intermediation service",
    "medium",
    "manual",
    "Article 11 requires a provider of data intermediation services to notify the national competent body before starting, and the notification is entered in a public register. Whether the service falls inside the definition is a legal characterisation the operator has to record.",
  ),
  row(
    "DGA-12",
    "dga",
    "Art. 12",
    "Neutrality conditions for data intermediation",
    "medium",
    "manual",
    "Article 12 forbids using the data held for any purpose other than the intermediation service, and forbids unfair terms on access. The evidence is the service contract and the technical separation, not a page.",
  ),
  row(
    "DGA-31",
    "dga",
    "Art. 31",
    "Safeguards against unlawful third-country access",
    "high",
    "transfer",
    "Article 31 requires a holder of non-personal data to take reasonable measures against unlawful governmental access from a third country, including contractual terms. Where non-personal data is hosted or served from outside the Union, the transfer surface is what the audit can read.",
  ),
];

export const EXTRA_CONTROLS_3: ControlDef[] = EXTRA_ROWS_3.map((r) => ({
  id: r.id,
  framework: r.framework,
  article: r.article,
  title: r.title,
  severity: r.severity,
  ...(r.check === "manual" ? { manualOnly: true } : {}),
}));
