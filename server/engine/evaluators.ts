import type {
  A11yObservation, AiActObservation, Confidence, ConsentObservation, DarkPatternObservation,
  ImpressumObservation, Infrastructure, SecurityHeadersReport, Tracker, TransparencyObservation, Verdict,
} from "../types.js";

export interface ControlEval {
  verdict: Verdict;
  evidence: string[];
  detail: string;
  remediation: string;
  confidence: Confidence;
}

export type EvalMap = Record<string, ControlEval>;

const ev = (
  verdict: Verdict,
  detail: string,
  remediation: string,
  evidence: string[],
  confidence: Confidence = "high",
): ControlEval => ({ verdict, detail, remediation, evidence, confidence });

/** Controls an automated crawl structurally cannot decide, and why. */
export function manualControls(reason: Record<string, string>): EvalMap {
  const out: EvalMap = {};
  for (const [id, why] of Object.entries(reason)) {
    out[id] = ev(
      "unknown",
      `${why} Static analysis cannot decide this control; an auditor must test it by hand before the dossier is final.`,
      "Assign to the manual workstream. Record the test method, the sample size and the result in the audit trail so the finding is defensible.",
      ["Not evaluated automatically - structural limitation"],
      "low",
    );
  }
  return out;
}

export function evalSecurity(h: SecurityHeadersReport, infra: Infrastructure): EvalMap {
  const out: EvalMap = {};

  const headerSummary = [
    h.hsts.present ? `Strict-Transport-Security: ${h.hsts.value}` : "Strict-Transport-Security absent",
    h.csp.present ? `Content-Security-Policy present${h.csp.unsafeInline ? " with 'unsafe-inline'" : ""}${h.csp.unsafeEval ? " with 'unsafe-eval'" : ""}` : "Content-Security-Policy absent",
    h.xFrameOptions.present ? `X-Frame-Options: ${h.xFrameOptions.value}` : "X-Frame-Options absent",
    h.referrerPolicy.present ? `Referrer-Policy: ${h.referrerPolicy.value}` : "Referrer-Policy absent",
    h.xContentTypeOptions.present ? "X-Content-Type-Options: nosniff" : "X-Content-Type-Options absent",
    h.permissionsPolicy.present ? "Permissions-Policy present" : "Permissions-Policy absent",
  ];

  const transportOk = h.https && h.hsts.present && (h.hsts.maxAge ?? 0) >= 15_552_000;
  out["GDPR-A32"] = ev(
    transportOk ? "pass" : h.https ? "warn" : "fail",
    `Article 32 requires technical measures appropriate to the risk, and encryption in transit is the floor for that assessment. Observed: ${headerSummary.join("; ")}.`,
    transportOk
      ? "No transport-hardening action required. Keep the HSTS value under review at each renewal."
      : h.https
        ? "Raise Strict-Transport-Security to max-age=31536000; includeSubDomains; preload. Add a Content-Security-Policy that omits 'unsafe-inline' and 'unsafe-eval', and set X-Content-Type-Options: nosniff."
        : "Serve the entire origin over TLS and redirect HTTP to HTTPS before any other control is assessed. Without transport encryption, Art. 32 is not satisfied and the Art. 33 breach clock is exposed on every request.",
    headerSummary,
  );

  /**
   * Whether the CSP actually constrains the page.
   *
   * `reportOnly` is part of the test, and its absence here was a false
   * assurance caught by the calibration corpus: a policy sent as
   * `Content-Security-Policy-Report-Only` changes no browser behaviour, so a
   * site that deployed a strict report-only policy was reported as satisfying
   * a control about an enforced defence. The header summary now says which
   * mode the policy arrived in, because "we have a CSP" and "we enforce one"
   * are different findings.
   */
  const cspSeverityOk = h.csp.present && !h.csp.unsafeInline && !h.csp.unsafeEval && !h.csp.reportOnly;

  const cspFinding: string = !h.csp.present
    ? "There is no Content-Security-Policy, so a single injected script runs with the full authority of the page."
    : h.csp.reportOnly
      ? `The Content-Security-Policy is sent as report-only, which records violations without blocking them, so nothing is actually prevented from executing.`
      : `The Content-Security-Policy allows${h.csp.unsafeInline ? " 'unsafe-inline'" : ""}${h.csp.unsafeEval ? " 'unsafe-eval'" : ""}, which leaves the principal injection defences inert.`;

  out["NIS-21F"] = ev(
    cspSeverityOk ? "pass" : "fail",
    `Art. 21(2)(f) NIS 2 requires security of network and information systems. ${cspFinding}`,
    "Publish a Content-Security-Policy with default-src 'self', object-src 'none', frame-ancestors, script-src restricted to an allow-list plus nonces or hashes, and no 'unsafe-inline' or 'unsafe-eval'. Serve it enforced first, then remove report-only.",
    headerSummary,
  );

  const cryptoOk = h.https && (h.hsts.maxAge ?? 0) >= 10_368_000 && infra.mailPolicy.mtasts !== null;
  out["NIS-21H"] = ev(
    cryptoOk ? "pass" : "warn",
    `Art. 21(2)(h) covers policies on the use of cryptography. ${h.https ? "Transport encryption is in use." : "Transport encryption is absent."} Mail transfer authentication: SPF ${infra.mailPolicy.spf ? "published" : "not found"}, DMARC ${infra.mailPolicy.dmarc ? "published" : "not found"}, MTA-STS ${infra.mailPolicy.mtasts ? "published" : "not found"}.`,
    cryptoOk
      ? "Document the cryptography policy as a governed artefact so the control can be evidenced at audit."
      : "Publish MTA-STS and a DMARC policy with p=reject to make mail transport encryption enforceable rather than opportunistic. Document a cryptography policy covering TLS versions, cipher suites and key rotation.",
    [
      `SPF: ${infra.mailPolicy.spf ?? "not found"}`,
      `DMARC: ${infra.mailPolicy.dmarc ?? "not found"}`,
      `MTA-STS: ${infra.mailPolicy.mtasts ?? "not found"}`,
    ],
  );

  const securityTxt = h.securityTxt;
  out["NIS-23"] = ev(
    securityTxt.valid ? "pass" : "fail",
    securityTxt.valid
      ? `RFC 9116 security.txt published at ${securityTxt.foundAt} with ${securityTxt.contact.length} contact record(s) and a valid Expires field.`
      : `Art. 23 NIS 2 requires early warning to the CSIRT within 24 hours of becoming aware of a significant incident. ${securityTxt.issues.join(" ")}`,
    securityTxt.valid
      ? "Maintain the file and diarise the Expires date, because a lapsed file is treated as absent by consumers."
      : "Generate /.well-known/security.txt with Contact, Expires within twelve months, Policy and Canonical fields. This is the route a researcher uses to report a vulnerability, and the absence of one delays the Art. 33 GDPR clock as well as the NIS 2 Art. 23 clock.",
    securityTxt.foundAt ? [`Found at ${securityTxt.foundAt}`, ...securityTxt.issues] : securityTxt.issues,
  );

  out["NIS-21B"] = ev(
    securityTxt.contact.length > 0 || h.securityTxt.policy.length > 0 ? "pass" : "warn",
    `Art. 21(2)(b) requires incident handling policies. The observable proxy is whether a published channel exists for an incident to be reported into. ${securityTxt.contact.length ? `${securityTxt.contact.length} contact route(s) published.` : "No security contact published."}`,
    securityTxt.contact.length
      ? "Document and rehearse the escalation from the published channel to the 24-hour early warning and the 72-hour incident notification."
      : "Publish a security contact in security.txt and state the incident handling and escalation process in the security or trust page.",
    securityTxt.contact.length ? securityTxt.contact : ["No security contact route found"],
  );

  const supplyChain = h.csp.thirdPartyOrigins.length;
  out["NIS-21E"] = ev(
    supplyChain === 0 ? (h.csp.present ? "pass" : "unknown") : "warn",
    `Art. 21(2)(e) covers supply chain security including the security of procurement. ${supplyChain} third-party origin(s) are permitted by the Content-Security-Policy, which is a partial inventory but not a provenance record.`,
    "Maintain a software bill of materials for every client-side dependency, pin versions, apply subresource integrity where the CDN permits it, and contract a security notification obligation with each processor.",
    h.csp.thirdPartyOrigins.slice(0, 12).concat([`Total CSP origins: ${supplyChain}`]),
  );

  const ccpaSecOk = h.https && h.setCookie.secure && h.setCookie.httpOnly;
  out["CCPA-SEC"] = ev(
    ccpaSecOk ? "pass" : "fail",
    `Civ. Code § 1798.150 gives consumers a private right of action for a breach caused by failure to maintain reasonable security. Observed: HTTPS ${h.https ? "yes" : "no"}, cookies flagged Secure ${h.setCookie.secure ? "yes" : "no"}, HttpOnly ${h.setCookie.httpOnly ? "yes" : "no"}, SameSite ${h.setCookie.sameSite ?? "not set"}.`,
    ccpaSecOk
      ? "No action required on transport controls."
      : "Serve over HTTPS, set Secure and HttpOnly on every session and identifier cookie, and set SameSite=Lax or Strict unless cross-site transmission is a documented requirement.",
    [
      `HTTPS: ${h.https}`,
      `Cookie names observed: ${h.setCookie.names.join(", ") || "none"}`,
      `SameSite: ${h.setCookie.sameSite ?? "not set"}`,
    ],
  );

  out["GDPR-A33"] = ev(
    securityTxt.contact.length > 0 ? "pass" : "warn",
    `Art. 33 requires notification to the supervisory authority within 72 hours of becoming aware of a personal data breach. The organisation needs a channel that starts that clock from an external report as well as an internal one. ${securityTxt.contact.length ? "An external security contact is published." : "No external security contact is published, so a researcher who finds a breach has no way to start the clock."}`,
    securityTxt.contact.length
      ? "Rehearse the 72-hour decision tree at least annually and keep a written record of the reasoning for a decision not to notify."
      : "Publish a security contact and document the breach decision tree, including the Art. 33(1) content requirements and the Art. 34 high-risk communication test.",
    securityTxt.contact.length ? [`Published contact: ${securityTxt.contact.join(", ")}`] : ["No security contact published"],
  );

  return out;
}

export function evalConsent(c: ConsentObservation, region: string): EvalMap {
  const out: EvalMap = {};

  // The measured pre-consent request, separate from the static reading.
  //
  // The static reading can only see what the markup declares; the probe sees
  // what a browser with no interaction at all actually requested. The second
  // is stronger evidence and outranks the first, so where both exist and they
  // disagree, the measurement is what the verdict follows.
  const measuredPreConsent = c.timing?.ran === true
    ? c.timing.firedBeforeConsent.filter((u) => !(c.preConsentScripts.includes(u)))
    : [];

  const staticPreConsent = c.preConsentCookies.length || c.preConsentScripts.length;

  const preConsentDetail =
    staticPreConsent || measuredPreConsent.length
      ? `Non-essential storage or access was detected before any consent record exists${measuredPreConsent.length ? ", measured in a browser that received no interaction at all" : ""}: ${c.preConsentCookies.map((x) => x.name).join(", ") || "no cookies from headers"}${c.preConsentScripts.length ? `; scripts: ${c.preConsentScripts.join(", ")}` : ""}${measuredPreConsent.length ? `; requests observed before any consent interaction: ${measuredPreConsent.join(", ")}` : ""}.`
      : c.bannerDetected
        ? "A consent interface is present and no non-essential cookie was provably written before a consent record. This is an absence of proof rather than proof of absence, because a response header alone cannot show when a cookie was written."
        : "No consent interface and no non-essential storage were detected in the response.";

  const priorVerdict: Verdict = staticPreConsent || measuredPreConsent.length ? "fail" : c.bannerDetected ? "pass" : "unknown";

  out["EP-CONSENT"] = ev(
    priorVerdict,
    `Article 5(3) ePrivacy requires consent before storing information on, or gaining access to, information already stored in, the terminal equipment. The CJEU held in Planet49 (C-673/17) that this applies irrespective of whether the information has any effect, and that a pre-ticked box is not valid consent. ${preConsentDetail}`,
    "Delay every non-essential script, pixel and cookie until an affirmative consent record exists. Do not load the tag manager in a blocked state and then release it - withhold the request entirely, because a request that reaches a third party already discloses the IP address and the referrer.",
    [c.priorConsent ? "No pre-consent storage detected" : "Pre-consent storage detected", c.bannerLibrary ? `Consent platform: ${c.bannerLibrary}` : "No consent platform detected", ...(measuredPreConsent.length ? [`Measured before consent: ${measuredPreConsent.length} request(s)`] : [])],
  );

  out["PECR-6"] = ev(
    priorVerdict,
    `Regulation 6 PECR mirrors Article 5(3) ePrivacy and is enforced by the ICO against UK-facing services regardless of where the controller is established. ${preConsentDetail}`,
    "Apply the same prior-consent gate for UK traffic. Where a single global banner is used, the strictest applicable standard should govern the default state for all visitors.",
    [c.priorConsent ? "No pre-consent storage detected" : "Pre-consent storage detected"],
  );

  out["UK-A25"] = ev(
    priorVerdict,
    `UK GDPR Art. 25 requires data protection by design and by default, and the default must be the most privacy-friendly option. ${preConsentDetail}`,
    "Make the pre-consent state the most restrictive state: no non-essential cookies set, no third-party requests issued, and no personal data processed beyond what is strictly necessary to serve the page.",
    [c.bannerDetected ? "Consent interface present" : "No consent interface"],
  );

  out["GDPR-A25"] = ev(
    priorVerdict,
    `Art. 25(1) requires appropriate technical and organisational measures at the time of determining the means of processing, and Art. 25(2) requires that by default only personal data necessary for each specific purpose are processed. ${preConsentDetail}`,
    priorVerdict === "pass"
      ? "Record the design decision in the Art. 30 record so the measure can be evidenced."
      : "Re-architect tag loading so that consent is a precondition of the request rather than a condition of the callback. This is a design change, not a banner change.",
    [c.bannerDetected ? "Consent interface present" : "No consent interface"],
  );

  const rejectVerdict: Verdict = !c.bannerDetected ? "unknown" : c.rejectAllLabel ? (c.rejectParity ? "pass" : "warn") : "fail";
  out["EP-REJECT"] = ev(
    rejectVerdict,
    `EDPB Guidelines 05/2020 require that declining be as easy as accepting. ${c.bannerDetected ? `Accept control: "${c.acceptAllLabel ?? "not found"}". Reject control: "${c.rejectAllLabel ?? "not found"}". ${c.rejectParity ? "The two carry comparable prominence." : "The reject control is presented with lower prominence than the accept control."}` : "No consent interface was detected, so the parity test does not apply."}`,
    rejectVerdict === "pass"
      ? "Keep parity in any banner redesign; it is the element most often lost in a rebrand."
      : "Give the decline control equal weight, equal size and an equally short label to the accept control, on the first layer of the interface. Do not place it behind a settings view.",
    [c.acceptAllLabel ? `Accept: ${c.acceptAllLabel}` : "Accept control not found", c.rejectAllLabel ? `Reject: ${c.rejectAllLabel}` : "Reject control not found"],
  );

  out["EP-REVOKE"] = ev(
    !c.bannerDetected ? "unknown" : c.withdrawalMechanism ? "pass" : "fail",
    `Article 13(2)(c) ePrivacy requires that withdrawal be as easy as giving consent. ${c.withdrawalMechanism ? "A withdrawal or re-entry route into the consent settings was detected." : "No withdrawal mechanism was detected in the visible interface."}`,
    "Expose a persistent control in the footer that reopens the consent settings, and honour a withdrawal signal immediately on the current page as well as on subsequent visits.",
    [c.withdrawalMechanism ? "Withdrawal route detected" : "No withdrawal route detected"],
  );

  out["EP-GRANULAR"] = ev(
    !c.bannerDetected ? "unknown" : c.granularCategories ? "pass" : "fail",
    `Consent must be granular per purpose under Art. 2(h) ePrivacy and the EDPB opinion. ${c.granularCategories ? "Per-purpose controls were detected." : "Only a single bundled accept was found; no per-purpose control exists."}`,
    "Offer at least separate controls for necessary, functional, analytics and marketing purposes, with the necessary category fixed on and disclosed as such.",
    [c.granularCategories ? "Granular controls detected" : "No granular controls detected"],
  );

  out["EP-POLICY"] = ev(
    c.cookiePolicyLink ? "pass" : "warn",
    `Article 13(1) ePrivacy requires clear and comprehensive information about the purposes of the storage or access and the applicable right to refuse. ${c.cookiePolicyLink ? "A cookie information link was detected." : "No cookie information link was detected."}`,
    "Publish a cookie policy listing each cookie with its name, purpose, duration, provider and category, and link it from the first layer of the banner.",
    [c.cookiePolicyLink ? "Cookie policy link detected" : "No cookie policy link detected"],
  );

  out["FTC-BANNER"] = ev(
    !c.bannerDetected ? "unknown" : c.rejectAllLabel && c.rejectParity ? "pass" : "fail",
    `Section 5 of the FTC Act reaches representations that are likely to mislead a reasonable consumer. ${c.bannerDetected ? `The interface represents a choice. ${c.rejectAllLabel ? (c.rejectParity ? "The choice is presented evenhandedly." : "The accept option is presented as primary and the decline option as secondary, which is the pattern the FTC has challenged as a dark pattern.") : "No decline option exists, so the representation of a choice is false on its face."}` : "No consent interface was detected, so no representation is made."}`,
    c.rejectAllLabel && c.rejectParity
      ? "Keep the representation and the behaviour aligned; do not set any cookie the banner says will not be set."
      : "Present a genuine binary choice. If the site says the visitor can decline, the decline must exist, must work, and must not cost the visitor anything the accept option does not cost.",
    c.suspiciousPatterns.length ? c.suspiciousPatterns : ["No banner-accuracy findings"],
  );

  out["APAC-CONSENT"] = ev(
    priorVerdict === "fail" ? "fail" : priorVerdict === "unknown" ? "warn" : "pass",
    `The APAC baseline - Singapore PDPA consent and purpose limitation, Thailand PDPA Sec. 19, Indonesia PDP Law Art. 20 - requires a lawful basis and purpose specification before collection. ${preConsentDetail}`,
    "Apply the prior-consent gate globally rather than per region, so the strictest standard is the default.",
    [c.priorConsent ? "No pre-consent storage detected" : "Pre-consent storage detected"],
  );

  void region;
  return out;
}

export function evalTrackers(trackers: Tracker[], euHosted: boolean, region: string): EvalMap {
  const out: EvalMap = {};
  const marketing = trackers.filter((t) => t.category === "marketing");
  const analytics = trackers.filter((t) => t.category === "analytics");
  const outsideEu = trackers.filter((t) => t.transfersOutsideEu);

  const summary =
    `${trackers.length} distinct third-party resource(s) across the crawl: ${marketing.length} marketing, ${analytics.length} analytics, ${trackers.filter((t) => t.purpose === "tag-manager").length} tag management, ${trackers.filter((t) => t.purpose === "session-replay").length} session replay.` +
    (trackers.length ? ` Vendors: ${[...new Set(trackers.map((t) => t.name))].slice(0, 12).join(", ")}.` : "");

  const verdict: Verdict = marketing.length >= 3 ? "fail" : marketing.length > 0 || analytics.length >= 3 ? "warn" : trackers.length ? "pass" : "pass";
  out["GDPR-A5C"] = ev(
    verdict,
    `Art. 5(1)(c) limits personal data to what is adequate, relevant and limited to what is necessary. ${summary} Every additional vendor is a separate processing operation, a separate Art. 30 record entry and a separate transfer surface.`,
    marketing.length
      ? "Retire marketing tags that no longer carry a demonstrable purpose. Consolidate the remainder behind a single tag manager that is gated on consent, and keep a written retention and deletion instruction per vendor."
      : "Keep the vendor inventory under periodic review and record the purpose, lawful basis and retention period for each entry.",
    trackers.slice(0, 15).map((t) => `${t.name} (${t.domain}) x${t.count}`),
  );

  const transferVerdict: Verdict = outsideEu.length > 0 ? "fail" : euHosted && trackers.some((t) => t.countryHint && !["DE", "FR", "NL", "IE", "SE", "DK", "FI", "BE", "AT", "ES", "IT", "PT", "LU", "MT", "CY", "PL", "CZ", "SK", "HU", "RO", "BG", "HR", "SI", "EE", "LV", "LT", "GR"].includes(t.countryHint)) ? "warn" : trackers.length ? "warn" : "unknown";

  out["GDPR-A44"] = ev(
    transferVerdict,
    `Chapter V requires a transfer tool for transfers to third countries. ${outsideEu.length ? `${outsideEu.length} vendor(s) are established outside the Union: ${outsideEu.map((t) => `${t.name} (${t.countryHint ?? "unknown"})`).slice(0, 10).join(", ")}.` : "No vendor with a known third-country establishment was detected in the client-side inventory."} Note that a vendor served from a Union edge node is still the same controller abroad: the CDN location does not determine the transfer.`,
    transferVerdict === "fail"
      ? "Put Standard Contractual Clauses or the UK Addendum in place with each third-country vendor, run and document a transfer impact assessment per Schrems II (C-311/18), and record supplementary measures where the law of the destination country does not provide essentially equivalent protection. Consider EU-US Data Privacy Framework certification where the vendor holds it."
      : "Maintain the transfer register and re-run the assessment whenever a vendor changes its corporate establishment or sub-processor list.",
    trackers.filter((t) => t.countryHint).slice(0, 12).map((t) => `${t.name}: ${t.countryHint}`),
  );

  out["UK-A46"] = ev(
    transferVerdict,
    `UK GDPR Chapter V mirrors the EU rules and additionally requires the IDTA or the UK Addendum to the EU SCCs for transfers to countries without an adequacy regulation. ${outsideEu.length ? `${outsideEu.length} third-country vendor(s) detected.` : "No third-country vendor detected."}`,
    "Use the ICO International Data Transfer Agreement or the UK Addendum, and keep the transfer risk assessment on file. Note that a transfer to a country covered by EU adequacy is not automatically covered for UK data subjects.",
    trackers.filter((t) => t.countryHint).slice(0, 8).map((t) => `${t.name}: ${t.countryHint}`),
    "medium",
  );

  out["LGPD-A33"] = ev(
    transferVerdict,
    `LGPD Art. 33 permits international transfer only on one of the listed hypotheses, the most common being standard clauses and binding corporate rules. ${outsideEu.length ? `${outsideEu.length} vendor(s) with a known foreign establishment are processing data collected by this site.` : "No foreign vendor detected in the client-side inventory."}`,
    "Adopt the ANPD-approved standard contractual clauses with each processor, or another Art. 33 hypothesis, and publish the destination countries in the privacy notice.",
    trackers.filter((t) => t.countryHint).slice(0, 8).map((t) => `${t.name}: ${t.countryHint}`),
    "medium",
  );

  const foreignCount = outsideEu.length || trackers.filter((t) => t.countryHint).length;
  out["APAC-TRANSFER"] = ev(
    transferVerdict,
    `The APAC transfer limitation obligation - Singapore PDPA s.26, Thailand PDPA s.28, Indonesia PDP Law Art. 56 - requires comparable protection or consent for overseas transfer. ${foreignCount ? `${foreignCount} vendor(s) with a known foreign establishment are in the client-side inventory.` : "No foreign vendor detected."}`,
    "Assess the destination jurisdiction, bind the recipient contractually, and disclose the transfer in the privacy policy.",
    trackers.filter((t) => t.countryHint).slice(0, 8).map((t) => `${t.name}: ${t.countryHint}`),
    "medium",
  );

  void region;
  return out;
}

export function evalTransparency(t: TransparencyObservation): EvalMap {
  const out: EvalMap = {};
  const policy = t.privacyPolicyUrl ? `Privacy notice published at ${t.privacyPolicyUrl}.` : "No privacy notice link was found on the landing page.";
  const found = t.noticeDisclosures.filter((d) => d.present).map((d) => `Art. ${d.article}`);
  const missing = t.noticeDisclosures.filter((d) => !d.present).map((d) => `Art. ${d.article}`);

  out["GDPR-A13"] = ev(
    t.privacyPolicyUrl && t.mentionsRetention && t.mentionsLegalBases ? "pass" : t.privacyPolicyUrl ? "warn" : "fail",
    `Art. 13 requires fifteen specific items of information at the time of collection, including the purposes, the legal basis, the recipients, the retention period and the existence of the data subject rights. ${policy} The notice was checked item by item where it was fetched. Found: ${found.join(", ") || "nothing on the checklist"}. Not found: ${missing.join(", ") || "nothing"}. Detected on the notice: legal bases ${t.mentionsLegalBases ? "yes" : "no"}, retention ${t.mentionsRetention ? "yes" : "no"}, erasure ${t.mentionsErasure ? "yes" : "no"}, transfers ${t.mentionsTransfers ? "yes" : "no"}, complaint right ${t.mentionsComplaint ? "yes" : "no"}.`,
    t.privacyPolicyUrl
      ? "Complete the notice against the Art. 13 checklist. The items most often missing in practice are the retention period per purpose, the legitimate interests pursued where Art. 6(1)(f) is relied on, and the existence of automated decision-making."
      : "Publish a layered privacy notice and link it in the footer of every page and at every point of collection. A notice that exists only after an account is created cannot satisfy Art. 13.",
    [
      policy,
      t.noticeCheckedUrl
        ? `Notice read at ${t.noticeCheckedUrl}, ${t.noticeDisclosures.length} items checked`
        : "No notice page was reachable to check item by item",
      t.piiCollectingFields.length ? `Fields collecting personal data: ${t.piiCollectingFields.join(", ")}` : "No personal-data fields detected",
    ],
  );

  out["UK-A13"] = ev(
    t.privacyPolicyUrl ? "pass" : "fail",
    `UK GDPR Art. 13 imposes the same fifteen items and is enforced by the ICO. ${policy}`,
    "Publish the UK-specific notice, which must identify the ICO as the supervisory authority and give the UK establishment address of the controller.",
    [policy],
  );

  out["GDPR-A17"] = ev(
    t.mentionsErasure ? "pass" : "warn",
    `Art. 17(1) gives the data subject the right to obtain erasure without undue delay. ${t.mentionsErasure ? "The right is disclosed in the published notice." : "The notice does not disclose the right to erasure."}`,
    t.mentionsErasure
      ? "Evidence the erasure workflow end to end, including backups and processor deletion certificates, so the one-month deadline in Art. 12(3) can be met."
      : "Add an explicit erasure section naming the exceptions in Art. 17(3) that the controller relies on, and give a route to exercise the right.",
    [t.mentionsErasure ? "Erasure right disclosed" : "Erasure right not found in the notice"],
  );

  out["GDPR-A20"] = ev(
    t.mentionsPortability ? "pass" : "warn",
    `Art. 20 applies where processing rests on consent or contract and is carried out by automated means. ${t.mentionsPortability ? "The right is disclosed." : "The notice does not disclose the right to data portability."}`,
    "Disclose the portability right and provide a machine-readable export in a structured, commonly used format.",
    [t.mentionsPortability ? "Portability disclosed" : "Portability not found"],
  );

  out["GDPR-A37"] = ev(
    t.mentionsDpo ? "pass" : "warn",
    `Arts. 37-39 require a DPO where the core activities consist of large-scale systematic monitoring or large-scale processing of special categories. ${t.mentionsDpo ? `A DPO is referenced${t.dpoContact ? ` with contact ${t.dpoContact}` : " without a published contact"}.` : "No DPO is referenced in the notice."}`,
    t.mentionsDpo
      ? "Publish the DPO's direct contact route and the basis on which the appointment was made, and record the DPO's reporting line in the governance documentation."
      : "Assess the Art. 37(1) triggers. Where they are met, appoint a DPO and publish the contact details; where they are not met, record the assessment, because it is the first question a supervisory authority asks.",
    [t.mentionsDpo ? "DPO referenced in the notice" : "No DPO referenced"],
  );

  out["UK-A37"] = ev(
    t.mentionsDpo ? "pass" : "warn",
    `UK GDPR Art. 37 mirrors the EU duty. ${t.mentionsDpo ? "A DPO is referenced." : "No DPO is referenced."}`,
    "Appoint where the UK GDPR triggers are met and publish the contact route.",
    [t.mentionsDpo ? "DPO referenced" : "No DPO referenced"],
  );

  out["GDPR-A77"] = ev(
    t.mentionsComplaint ? "pass" : "warn",
    `Art. 77 gives the data subject the right to lodge a complaint with a supervisory authority, and Art. 12(1) requires the controller to inform the data subject of that right. ${t.mentionsComplaint ? "The right is disclosed." : "The notice does not disclose the right to complain."}`,
    "Add a complaint section naming the competent supervisory authority and its contact details, and state that the data subject may also seek a judicial remedy.",
    [t.mentionsComplaint ? "Complaint right disclosed" : "Complaint right not found"],
  );

  out["LGPD-A6"] = ev(
    t.mentionsLegalBases ? "pass" : "fail",
    `LGPD Art. 6 sets the principles and Art. 7 the legal bases, and Art. 9 requires the data subject to be informed of them. ${t.mentionsLegalBases ? "Legal bases are referenced in the notice." : "No legal basis is identified in the notice."}`,
    "State which of the Art. 7 grounds is relied on for each processing operation, and give the data subject a plain-language description of each purpose.",
    [t.mentionsLegalBases ? "Legal bases referenced" : "No legal basis found"],
  );

  out["LGPD-A9"] = ev(
    t.mentionsErasure && t.mentionsDpo ? "pass" : "warn",
    `Art. 9 requires confirmation of processing and access to the data, plus identification of the encarregado. ${t.mentionsDpo ? "An encarregado route is referenced." : "No encarregado is referenced."} ${t.mentionsErasure ? "Erasure is disclosed." : "Erasure is not disclosed."}`,
    "Publish the Art. 9(2) information set and the encarregado's contact details, and confirm the data subject rights are operational within the statutory periods.",
    [t.mentionsDpo ? "Encarregado referenced" : "No encarregado referenced"],
  );

  out["LGPD-A41"] = ev(
    t.mentionsDpo ? "pass" : "fail",
    `Art. 41 requires the controller to publish the identity and contact details of the encarregado. ${t.mentionsDpo ? "An encarregado is referenced." : "No encarregado is published."}`,
    "Publish the encarregado's name and a working contact channel in the privacy notice, as required by the ANPD guidance.",
    [t.mentionsDpo ? "Encarregado published" : "No encarregado published"],
  );

  out["APAC-DPO"] = ev(
    t.mentionsDpo ? "pass" : "warn",
    `Singapore PDPA s.11(3) requires a designated individual or DPO whose business contact information is made available, and the regional equivalents share the accountability duty. ${t.mentionsDpo ? "A contact route is referenced." : "No designated contact is referenced."}`,
    "Publish the DPO's business contact information on the website, not only in the Data Protection Policy document.",
    [t.mentionsDpo ? "DPO referenced" : "No DPO referenced"],
  );

  out["APAC-BREACH"] = ev(
    t.mentionsBreach ? "pass" : "warn",
    `Singapore PDPA s.26D and Indonesia PDP Law Art. 46 require notification of a notifiable breach. ${t.mentionsBreach ? "Breach handling is referenced." : "No breach handling is referenced."}`,
    "Document the breach assessment and notification procedure, including the regional notification deadlines.",
    [t.mentionsBreach ? "Breach handling referenced" : "No breach handling found"],
  );

  out["GDPR-A30"] = ev(
    "unknown",
    `Art. 30 requires the controller to maintain a record of processing activities. ${t.piiCollectingFields.length ? `This site collects at least ${t.piiCollectingFields.length} category(ies) of personal data through its forms, which must appear in the record.` : "No collection surface was detected on the landing page, but the record obligation does not depend on the landing page alone."}`,
    "Maintain the Art. 30(1) record with purposes, categories of data subject and data, recipients, third-country transfers, retention periods and a general description of security measures. This is a document obligation and cannot be evidenced from the outside.",
    [t.piiCollectingFields.length ? `Personal-data fields: ${t.piiCollectingFields.join(", ")}` : "No collection surface detected"],
    "low",
  );

  out["GDPR-A35"] = ev(
    "unknown",
    `Art. 35 requires a DPIA where processing is likely to result in a high risk, including large-scale processing and systematic monitoring. ${t.piiCollectingFields.length ? "The presence of a collection surface alone does not trigger it; the volume and sensitivity do." : "No processing surface was detected on the landing page."}`,
    "Assess the Art. 35(1) and Art. 35(3) triggers and the black-list and white-list decisions published by the competent supervisory authority, and record the assessment whether or not a DPIA is produced.",
    ["Document obligation - not determinable by web audit"],
    "low",
  );

  out["CCPA-NOTICE"] = ev(
    t.privacyPolicyUrl ? "pass" : "fail",
    `§ 1798.100(a) requires notice at or before the point of collection of the categories of personal information and the purposes. ${policy}`,
    t.privacyPolicyUrl
      ? "Verify that the notice at collection names each category collected, the purpose, whether it is sold or shared, and the retention period or criteria for each."
      : "Publish a notice at collection linked from every collection point.",
    [policy],
  );

  out["CCPA-OPTOUT"] = ev(
    t.ccpaOptOutLink ? "pass" : "fail",
    `§ 1798.135(a) requires a clear and conspicuous link titled "Do Not Sell or Share My Personal Information" where personal information is sold or shared. ${t.ccpaOptOutLink ? "The link is present." : "The link is absent."}`,
    t.ccpaOptOutLink
      ? "Confirm the link resolves to a working opt-out that applies to all covered channels, and that it is honoured for at least 12 months."
      : "Add the required link to the landing page and every page that collects personal information, and implement the opt-out mechanism behind it. Where no selling or sharing occurs, document that determination rather than omitting the link silently.",
    [t.ccpaOptOutLink ? "Opt-out link present" : "Opt-out link absent"],
  );

  out["CCPA-SENSITIVE"] = ev(
    t.ccpaSensitiveLimitLink ? "pass" : "unknown",
    `§ 1798.121 gives consumers the right to limit use and disclosure of sensitive personal information. ${t.ccpaSensitiveLimitLink ? "The limit-use link is present." : "No limit-use link was detected. This obligation only bites where sensitive personal information is collected and used beyond the § 1798.121(a) purposes."}`,
    t.ccpaSensitiveLimitLink
      ? "Verify the mechanism produces a binding election across all processing systems."
      : "Determine whether sensitive personal information is collected. If it is, add the 'Limit the Use of My Sensitive Personal Information' link and the underlying election mechanism.",
    [t.ccpaSensitiveLimitLink ? "Limit-use link present" : "Limit-use link absent"],
  );

  out["CCPA-GPC"] = ev(
    t.mentionsGpc ? "pass" : "warn",
    `§ 1798.135(d) requires a business that sells or shares personal information to treat a recognised browser's opt-out preference signal as a valid consumer request. ${t.mentionsGpc ? "The GPC is referenced in the published material." : "No acknowledgement of the Global Privacy Control signal was found."}`,
    t.mentionsGpc
      ? "Verify the signal is honoured on the server, not only client-side, and that it persists across sessions."
      : "Detect the Sec-GPC header and the navigator.globalPrivacyControl property, treat either one as a request not to sell or share, and record the election without requiring a user account.",
    [t.mentionsGpc ? "GPC referenced" : "GPC not referenced"],
  );

  return out;
}

export function evalA11y(a: A11yObservation): EvalMap {
  const out: EvalMap = {};
  const m = a.markers;

  const pass = (m.formControls === 0 || m.unlabelledControls === 0) && (m.imagesTotal === 0 || m.imagesWithoutAlt === 0);
  const wcagNote = `Static markers measured: language ${m.hasLang ? m.langValue : "absent"}, title ${m.hasTitle ? "present" : "absent"}, images ${m.imagesTotal} with ${m.imagesWithoutAlt} lacking alt text, form controls ${m.formControls} with ${m.unlabelledControls} lacking a programmatic label, heading level skips ${m.headingsSkips}, landmarks ${m.hasMainLandmark ? "main present" : "no main"}/${m.hasNavLandmark ? "nav present" : "no nav"}, skip link ${m.hasSkipLink ? "present" : "absent"}, zoom ${m.zoomDisabled ? "disabled by viewport meta" : "not disabled"}, focus ring removal ${m.focusOutlineRemoved ? "detected" : "not detected"}, positive tabindex ${m.positiveTabindex}.`;

  out["EAA-LANG"] = ev(m.hasLang ? "pass" : "fail", `WCAG 2.1 AA 3.1.1 requires the human language of each page to be programmatically determinable. ${m.hasLang ? `The root element declares lang="${m.langValue}".` : "No lang attribute was found on the root element."}`, m.hasLang ? "Keep the declaration accurate on every page, including translated ones." : 'Add <html lang="en"> (or the correct ISO 639-1 code) to the document root. Screen readers select a voice from this attribute; without it the page is read in the wrong language.', [m.hasLang ? `lang="${m.langValue}"` : "lang attribute absent"]);

  out["EAA-TITLE"] = ev(m.hasTitle ? "pass" : "fail", `WCAG 2.1 AA 2.4.2 requires a descriptive page title. ${m.hasTitle ? `Title: "${m.titleValue}"` : "No <title> element was found."}`, m.hasTitle ? "Keep titles unique per page and put the page's purpose first." : "Add a unique, descriptive <title> for each page.", [m.titleValue ?? "No title"]);

  out["EAA-ALT"] = ev(m.imagesTotal === 0 ? "unknown" : m.imagesWithoutAlt === 0 ? "pass" : "fail", `WCAG 2.1 AA 1.1.1 requires a text alternative for every non-text content. ${m.imagesWithoutAlt} of ${m.imagesTotal} images have no alt attribute and are not marked decorative.`, m.imagesWithoutAlt === 0 ? "Periodically re-test after content changes; CMS editors routinely publish images without alt text." : "Add alt to each informative image describing its function in context. For purely decorative images use alt=\"\" with role=\"presentation\", which is different from omitting the attribute.", [`${m.imagesWithoutAlt}/${m.imagesTotal} images without alt`]);

  out["EAA-LABEL"] = ev(m.formControls === 0 ? "unknown" : m.unlabelledControls === 0 ? "pass" : "fail", `WCAG 2.1 AA 1.3.1, 3.3.2 and 4.1.2 require that each input has a programmatically associated name. ${m.unlabelledControls} of ${m.formControls} controls have no label element, aria-label, aria-labelledby or title.`, m.unlabelledControls === 0 ? "Preserve the association through any form redesign; placeholder text is not a label." : "Associate a <label for> with every control. A placeholder disappears on input and fails 3.3.2, and it is the single most common cause of this failure.", [`${m.unlabelledControls}/${m.formControls} unlabelled controls`]);

  out["EAA-HEADINGS"] = ev(m.headingsSkips === 0 ? "pass" : "fail", `WCAG 2.1 AA 1.3.1 requires headings to reflect the document structure. ${m.headingsSkips} level skip(s) detected${m.headingOutline.length ? `. Outline begins: ${m.headingOutline.slice(0, 5).join(" | ")}` : "."}`, m.headingsSkips === 0 ? "Maintain the outline as content changes." : "Remove the skipped levels so each heading follows its parent, and do not select a heading level for its visual size.", [m.headingOutline.slice(0, 8).join(" | ") || "No headings found"]);

  out["EAA-LANDMARK"] = ev(m.hasMainLandmark ? "pass" : "fail", `WCAG 2.1 AA 1.3.1 requires that content structure be programmatically determinable through landmarks. ${m.hasMainLandmark ? "A main landmark is present." : "No <main> or role=main was found."} ${m.hasNavLandmark ? "Navigation landmark present." : "No navigation landmark."}`, m.hasMainLandmark ? "Keep exactly one main landmark per page." : "Wrap the primary content in <main id=\"main\"> and add <nav> around the primary navigation, so a screen reader user can jump straight to content.", [m.hasMainLandmark ? "main present" : "main absent", m.hasNavLandmark ? "nav present" : "nav absent"]);

  out["EAA-SKIP"] = ev(m.hasSkipLink ? "pass" : "fail", `WCAG 2.1 AA 2.4.1 requires a mechanism to bypass blocks of content repeated on every page. ${m.hasSkipLink ? "A skip link was detected." : "No skip link was found."}`, m.hasSkipLink ? "Keep the link as the first focusable element on the page." : "Add a visually-hidden-until-focused link at the top of the document that moves focus to #main. This is the single highest-value keyboard fix on a navigation-heavy site.", [m.hasSkipLink ? "Skip link present" : "No skip link"]);

  out["EAA-ZOOM"] = ev(m.zoomDisabled ? "fail" : "pass", `WCAG 2.1 AA 1.4.4 and 1.4.10 require content to be usable at 200% text resize and at 320 CSS pixels without two-dimensional scrolling. ${m.zoomDisabled ? "The viewport meta disables pinch zoom or caps the maximum scale, which blocks a user with low vision from enlarging the page. This is a failure of 1.4.4 and is treated by regulators as a deliberate obstruction." : "The viewport declaration permits zoom."}`, m.zoomDisabled ? "Remove user-scalable=no and maximum-scale from the viewport meta. There is no permitted exception; the only legitimate reason to do this is to block double-tap zoom on a map, which should be handled per component instead." : "Keep the declaration free of zoom restrictions.", [m.zoomDisabled ? "Zoom disabled by viewport meta" : "Zoom permitted"]);

  out["EAA-FOCUS"] = ev(m.focusOutlineRemoved ? "fail" : "pass", `WCAG 2.1 AA 2.4.7 requires a visible mode of operation for keyboard focus. ${m.focusOutlineRemoved ? "Author CSS was found that sets outline:none on :focus without supplying a replacement indicator, which makes keyboard navigation unusable." : "No author rule suppressing the focus outline was found in the inline styles."}`, m.focusOutlineRemoved ? "Restore a focus indicator. Use :focus-visible with a 2px outline and a 2px offset so the indicator is visible against adjacent colour at 3:1, which also satisfies SC 1.4.11 and the 2.2 SC 2.4.13 area target." : "Do not add outline:none to :focus rules in any component.", [m.focusOutlineRemoved ? "outline:none on :focus detected" : "No suppression detected"]);

  out["EAA-TABINDEX"] = ev(m.positiveTabindex === 0 ? "pass" : "fail", `WCAG 2.1 AA 2.4.3 requires a logical focus order. ${m.positiveTabindex} element(s) carry a positive tabindex, which inverts the document order and is almost never intentional.`, m.positiveTabindex === 0 ? "Keep tabindex limited to 0 and -1." : "Remove every positive tabindex. Reorder the DOM instead; a positive value costs more to maintain than it gives in control.", [`${m.positiveTabindex} positive tabindex values`]);

  out["EAA-LINKTEXT"] = ev(m.ambiguousLinkText > 0 ? "warn" : "pass", `WCAG 2.1 AA 2.4.4 requires the purpose of a link to be determinable from the link text alone, or from the link together with its programmatically determined context. ${m.ambiguousLinkText} link(s) use text such as "click here", "more" or "read more" out of context.`, m.ambiguousLinkText ? "Replace the label with text naming the destination, so the link reads 'Download the accessibility statement' rather than 'click here'." : "Keep link text specific as content grows.", [`${m.ambiguousLinkText} ambiguous link labels`], "medium");

  out["EAA-REDUCED"] = ev(m.reducedMotionAware ? "pass" : m.ariaLiveRegions >= 0 ? "warn" : "unknown", `WCAG 2.2 SC 2.2.2 requires that moving, blinking, scrolling or auto-updating content lasting more than five seconds can be paused, stopped or hidden; SC 2.3.3 (AAA) addresses motion animation triggered by interaction. ${m.reducedMotionAware ? "The stylesheets reference prefers-reduced-motion, so the site already honours the user preference." : "No prefers-reduced-motion rule was found."}`, m.reducedMotionAware ? "Extend the rule to every animation, including the consent banner entrance animation." : "Add a @media (prefers-reduced-motion: reduce) block that removes transforms and transitions, and ensure any auto-updating region has a pause control.", [m.reducedMotionAware ? "prefers-reduced-motion present" : "No reduced-motion rule"], "medium");

  out["EAA-CAPTIONS"] = ev(m.videosWithoutCaptions === 0 ? "pass" : "fail", `WCAG 2.1 AA 1.2.2 requires captions for pre-recorded audio in video. ${m.videosWithoutCaptions} video element(s) load a source without a captions or subtitles track.`, m.videosWithoutCaptions === 0 ? "Require captions as part of the publishing workflow." : "Add <track kind=\"captions\"> to every video, with WebVTT files reviewed for accuracy, not machine output alone.", [`${m.videosWithoutCaptions} videos without captions`]);

  out["EAA-FORMAUTOCOMP"] = ev(m.formControls === 0 ? "unknown" : m.autocompleteAttributes > 0 ? "pass" : "warn", `WCAG 2.1 AA 1.3.5 requires that the purpose of inputs collecting information about the user can be programmatically determined, so browsers can autofill. ${m.autocompleteAttributes} control(s) carry an autocomplete token.`, m.autocompleteAttributes > 0 ? "Extend the tokens to every personal-data field." : "Add autocomplete tokens such as name, email, tel, street-address and postal-code to the relevant inputs.", [`${m.autocompleteAttributes} autocomplete tokens`], "medium");

  out["EAA-ERRORS"] = ev(m.errorIdentification > 0 ? "pass" : m.formControls > 0 ? "warn" : "unknown", `WCAG 2.1 AA 3.3.1 requires that an input error be automatically detected and described to the user in text. ${m.errorIdentification} error-indicating construct(s) were found.`, m.errorIdentification > 0 ? "Keep error text adjacent to the field and announced through an aria-live region." : "Add server- and client-side error messages in text, associated with the field through aria-describedby and role=alert, and never signal an error by colour alone.", [`${m.errorIdentification} error indicators`], "medium");

  const statement = a.accessibilityStatement;
  out["EAA-STATEMENT"] = ev(statement.present && statement.mentionsWcag ? "pass" : statement.present ? "warn" : "fail", `Article 14 EAA and the EN 301 549 conformance framework expect a published accessibility statement for services in scope, including the conformance status, the known limitations, the enforcement procedure and a contact route. ${statement.present ? `A statement was found at ${statement.url ?? "an inline location"}${statement.mentionsWcag ? " referencing a recognised standard" : ", but no recognised standard is named"}.` : "No accessibility statement was found."}`, statement.present && statement.mentionsWcag ? "Review the statement at each release so the conformance claim stays accurate; an inaccurate claim is a worse position than an honest limitation." : "Publish an accessibility statement naming WCAG 2.1 AA and EN 301 549 as the target, listing known non-conformances, giving a response time for accommodation requests, and pointing to the enforcement body.", [statement.url ?? "No statement found"]);

  out["EAA-CONTRAST"] = ev("unknown", `WCAG 2.1 AA 1.4.3 requires 4.5:1 for body text and 3:1 for large text (18pt, or 14pt bold), and 1.4.11 requires 3:1 for the visual information that identifies a UI component and its state. ${m.imagesTotal} image(s) render, and text drawn over an image or set from a stylesheet cannot be contrast-checked from a static fetch.`, "Measure with a contrast checker in the rendered page, sampling every text token against the surface it actually sits on - including the elevated glass panels, where a token that passes on the page background can fall below 4.5:1.", ["Structural limitation - requires rendered measurement"], "low");

  out["EAA-TARGET"] = ev(m.targetSizeRisky > 0 ? "warn" : "unknown", `WCAG 2.2 AA 2.5.8 requires a target of at least 24 by 24 CSS pixels, subject to the spacing, equivalent, inline, user-agent and essential exceptions; 44 by 44 is the AAA aim under 2.5.5. ${m.targetSizeRisky} control(s) declare an explicit inline box smaller than 24px.`, "Set interactive controls to a minimum of 44 by 44 CSS pixels for touch, or rely on the spacing exception only where a 24px-diameter circle centred on the target does not intersect another target.", [`${m.targetSizeRisky} candidate undersized targets`], "low");

  out["EAA-MARK"] = ev("unknown", "Whether the service falls within the scope of Directive (EU) 2019/882 depends on its category and on the transposition in the member state of establishment, and on any disproportionate-burden assessment the controller has made.", "Record the scope determination and the disproportionate-burden reasoning in writing. Both are the first documents a market surveillance authority requests.", ["Document obligation"], "low");

  out["ADA-CONFORM"] = ev(
    pass ? "pass" : "fail",
    `Title III of the ADA requires effective communication and equal enjoyment of goods and services. Federal courts and the DOJ treat WCAG 2.1 AA as the operative standard. ${wcagNote}`,
    pass
      ? "Retain the evidence. The accessible features measured here are the ones most often lost in a redesign."
      : "Remediate the failing markers in order of user impact: zoom, labels, alt text, focus, skip link. That order matters because zoom and focus affect every keyboard and low-vision user on every page, while a single missing alt affects one image.",
    [wcagNote],
  );

  out["ADA-STATEMENT"] = ev(
    statement.present ? "pass" : "warn",
    `An accessibility statement is the standard evidence that a business has considered its obligations and offers an accommodation route. ${statement.present ? `Found at ${statement.url ?? "an inline location"}.` : "None found."}`,
    statement.present
      ? "Include a named contact, a response commitment and the standard targeted."
      : "Publish an accessibility statement with a contact for accommodation requests and a commitment to respond within a stated period.",
    [statement.url ?? "No statement found"],
    "medium",
  );

  return out;
}

export function evalDarkPatterns(d: DarkPatternObservation): EvalMap {
  const out: EvalMap = {};
  const hits = [
    d.confirmshaming.length ? `${d.confirmshaming.length} confirmshaming instance(s): ${d.confirmshaming.slice(0, 3).join(" | ")}` : null,
    d.misleadingHierarchy.length ? `${d.misleadingHierarchy.length} misdirected primary-action instance(s)` : null,
    d.preselection.length ? `${d.preselection.length} preselected consent option(s)` : null,
    d.hiddenInformation.length ? `${d.hiddenInformation.length} hidden mandatory link(s)` : null,
    d.visualInterference.length ? `${d.visualInterference.length} attention-capture construct(s)` : null,
    d.roachMotel.length ? `${d.roachMotel.length} asymmetric withdrawal construct(s)` : null,
    d.forcedAction.length ? `${d.forcedAction.length} forced-continuity construct(s)` : null,
    d.urgentLanguage.length ? `${d.urgentLanguage.length} urgency phrase(s)` : null,
    d.disguisedAds.length ? `${d.disguisedAds.length} advertisement-labelling instance(s)` : null,
  ].filter((x): x is string => Boolean(x));

  const severityVerdict: Verdict =
    d.confirmshaming.length + d.misleadingHierarchy.length + d.preselection.length + d.hiddenInformation.length > 0
      ? "fail"
      : hits.length ? "warn" : "pass";

  out["DSA-A25"] = ev(
    severityVerdict,
    `Art. 25(1) DSA prohibits the design of online interfaces that materially distorts or impairs the ability of recipients to make free and informed decisions, including in two ways: by presenting choices in a way that exploits attention or errors, and by prompting the user to make a particular choice through the pop-up's design, wording or placement. ${hits.length ? `Observed: ${hits.join("; ")}.` : "No prohibited design construct was detected in the crawled interface."}`,
    severityVerdict === "pass"
      ? "Re-run this check after every interface change; the Commission's guidelines on dark patterns treat pre-selection and confirmshaming as the highest-frequency violations."
      : "Remove the constructs listed above. Specifically: make decline a first-class control with equal prominence, remove pre-ticked consent boxes (which the CJEU also held invalid in Planet49), do not style the decline label as a taunt, and keep mandatory legal links visible.",
    hits.length ? hits : ["No dark-pattern constructs detected"],
  );

  out["DSA-A25P"] = ev(
    d.confirmshaming.length + d.preselection.length + d.misleadingHierarchy.length > 0 ? "fail" : "pass",
    `Art. 25(1)(a) targets deception exploiting attention or errors; Art. 25(1)(b) targets prompt design that nudges toward a particular choice. ${d.confirmshaming.length ? `Confirmshaming: ${d.confirmshaming.slice(0, 2).join(" | ")}.` : "No confirmshaming detected."} ${d.preselection.length ? `Preselection detected in ${d.preselection.length} control(s).` : "No preselection detected."}`,
    "Rewrite any decline label that implies the user is foolish for choosing it, and remove every default-checked box that is not strictly necessary for the transaction the user requested.",
    hits.length ? hits : ["No prohibited nudge detected"],
  );

  out["FTC-PATTERNS"] = ev(
    d.confirmshaming.length + d.preselection.length + d.urgentLanguage.length > 0 ? "fail" : "pass",
    `The FTC's Dark Patterns Report (May 2022) and the Rule on Unfair or Deceptive Fees treat confirmshaming, forced continuity, disguise of advertising and false urgency as unfair or deceptive practices. ${hits.length ? `Observed: ${hits.join("; ")}.` : "No such construct detected."}`,
    "Remove false urgency and confirmshaming. If a deadline is real, state it factually; if it is not, the pattern is deception under § 45(a).",
    hits.length ? hits : ["No deceptive pattern detected"],
  );

  out["DSA-A24"] = ev(
    d.disguisedAds.length > 0 ? "warn" : "pass",
    `Art. 24(1) requires advertising on the interface to be presented clearly and unambiguously, indicating on whose behalf it is presented, and Art. 24(3) requires the natural or legal person on whose behalf the advertisement is presented to be identifiable. ${d.disguisedAds.length ? `Advertising labels were detected in ${d.disguisedAds.length} place(s).` : "No advertisement labelling was detected. This is only a failure if advertising is in fact present."}`,
    "Label every advertisement unambiguously and keep a record identifying the advertiser, which the platform must retain for six months under Art. 24(4).",
    d.disguisedAds.slice(0, 5).concat(["Assessment requires confirmation that advertising is present"]),
    d.disguisedAds.length ? "high" : "medium",
  );

  void d.hiddenInformation;
  return out;
}

export function evalAiAct(a: AiActObservation): EvalMap {
  const out: EvalMap = {};
  const surfaceSummary = a.aiSurfaces.length
    ? a.aiSurfaces.map((s) => `${s.kind}${s.vendor ? ` (${s.vendor})` : ""}: ${s.evidence}`).join("; ")
    : "No AI surface was detected in the crawled client-side inventory.";

  out["AI-A50-1"] = ev(
    a.aiSurfaces.length === 0 ? "unknown" : a.disclosurePresent ? "pass" : "fail",
    `Art. 50(1) AI Act requires providers of AI systems intended to interact directly with natural persons to design and develop them so that the persons concerned are informed that they are interacting with an AI system, unless that is obvious from the circumstances and the context of use. ${surfaceSummary} ${a.disclosurePresent ? `Disclosure language detected: ${a.disclosureEvidence.slice(0, 3).join(" | ")}.` : "No disclosure language was found."}`,
    a.disclosurePresent
      ? "Keep the disclosure on the first interaction rather than buried in a policy page, and make it specific about the system's capabilities and limits."
      : "Add a plain statement at the point of interaction that the visitor is talking to an AI system, what it can and cannot do, and how to reach a human. Place it in the interface, not in the privacy notice: Art. 50 is an interface obligation with extraterritorial reach under Art. 2(1)(c).",
    a.aiSurfaces.slice(0, 8).map((s) => `${s.kind}: ${s.evidence}`),
  );

  out["AI-A50-2"] = ev(
    a.syntheticMediaMarkers.length === 0 ? "unknown" : a.deepfakeLabelling ? "pass" : "fail",
    `Art. 50(2) requires providers of AI systems generating synthetic audio, image, video or text to mark the outputs in a machine-readable format and as detectably artificially generated or manipulated, with effect from 2 August 2026. ${a.syntheticMediaMarkers.length ? `Synthetic-media markers detected: ${a.syntheticMediaMarkers.slice(0, 5).join(" | ")}.` : "No synthetic media marker was detected."}`,
    a.syntheticMediaMarkers.length === 0
      ? "If the site later publishes AI-generated imagery or voice, apply provenance marking such as C2PA credentials at the point of generation."
      : a.deepfakeLabelling
        ? "Ensure the machine-readable marking survives compression and CDN processing."
        : "Mark every synthetic output visibly and machine-readably. Visible labelling for deepfakes is Art. 50(4) and is separate from the technical marking duty in Art. 50(2).",
    a.syntheticMediaMarkers.slice(0, 5),
  );

  out["AI-A50-3"] = ev(
    a.syntheticMediaMarkers.length === 0 ? "unknown" : a.deepfakeLabelling ? "pass" : "warn",
    `Art. 50(4) requires deployers of deepfakes to disclose that the content has been artificially generated or manipulated, with an appropriate degree of prominence, and separately requires disclosure of AI-generated text published to inform the public on matters of public interest. ${a.deepfakeLabelling ? "Labelling language was detected." : "No labelling language was detected."}`,
    "Disclose deepfakes with a prominence proportionate to how deceptive the content is, and disclose AI-generated text where it informs the public.",
    a.syntheticMediaMarkers.slice(0, 5),
  );

  out["AI-A14"] = ev(
    "unknown",
    `Art. 14 requires appropriate human-machine configuration tools and human oversight arrangements proportionate to the risks, including the ability of a natural person to understand, monitor and interrupt or stop the system. ${a.aiSurfaces.length ? "An AI surface exists, so the deployment is in scope for the oversight assessment." : "No AI surface was detected."}`,
    "Document who monitors the system, what they can override, and the stop procedure. Where the system makes or informs decisions about individuals, this becomes a high-risk obligation under Art. 14(4)(d).",
    ["Document obligation - not determinable by web audit"],
    "low",
  );

  out["AI-A13"] = ev(
    "unknown",
    "Art. 13 requires providers to draw up technical documentation and instructions for use so deployers can comply, including accuracy, robustness and cybersecurity levels.",
    "Obtain and retain the Art. 13 documentation for every AI system procured, as evidence of the deployer's own Art. 26 duties.",
    ["Document obligation - not determinable by web audit"],
    "low",
  );

  return out;
}

export function evalImpressum(i: ImpressumObservation): EvalMap {
  const out: EvalMap = {};
  const missing: string[] = [];
  if (!i.hasCompanyName) missing.push("the legal name and legal form of the provider");
  if (!i.hasPostalAddress) missing.push("a postal address");
  if (!i.hasPhone) missing.push("a telephone number or an equivalent immediate contact route");
  if (!i.hasEmail) missing.push("an electronic mail address");
  if (!i.hasRegisterEntry) missing.push("the register in which the provider is entered and the registration number");
  if (!i.hasVatId) missing.push("the VAT identifier");

  out["DDG-5-IDENT"] = ev(
    i.hasCompanyName && i.hasPostalAddress ? "pass" : "fail",
    `Section 5(1) No. 1 DDG requires the full name and the postal address of the provider of telemedia to be made immediately accessible on every page. ${i.hasCompanyName ? "An entity form was found." : "No entity form was found."} ${i.hasPostalAddress ? "A postal address was found." : "No postal address was found."}${i.url ? ` Legal page located at ${i.url}.` : " No legal page was located."}`,
    missing.length
      ? `Complete the imprint with ${missing.join(", ")}. The duty is immediate accessibility on every page, so the imprint must be reachable in one click from any page, not only from the footer of the home page.`
      : "Keep the imprint on every page. The Higher Regional Court of Cologne and the Hamburg Regional Court have repeatedly imposed injunctions for even a transient failure to display it.",
    [
      i.url ? `Legal page: ${i.url}` : "No legal page found",
      `Name: ${i.hasCompanyName ? "found" : "missing"}`,
      `Postal address: ${i.hasPostalAddress ? "found" : "missing"}`,
    ],
  );

  out["DDG-5-CONTACT"] = ev(
    i.hasPhone && i.hasEmail ? "pass" : "fail",
    `Section 5(1) No. 2 DDG requires an electronic mail address and, unless the communication is secured by technical means ensuring the recipient is aware, a telephone number or another means of contact enabling immediate contact. ${i.hasEmail ? "An email address was found." : "No email address was found."} ${i.hasPhone ? "A telephone number was found." : "No telephone number was found."}`,
    i.hasPhone && i.hasEmail
      ? "Keep both routes staffed; an unanswered statutory contact channel is treated as absent."
      : "Add both an electronic mail address and a telephone number to the imprint. Email alone satisfies the requirement only where technical means make the recipient aware of it, which is not the usual reading.",
    [`Email: ${i.hasEmail ? "found" : "missing"}`, `Telephone: ${i.hasPhone ? "found" : "missing"}`],
  );

  out["DDG-5-REGISTER"] = ev(
    i.hasRegisterEntry && i.hasVatId ? "pass" : "warn",
    `Section 5(1) Nos. 4 and 5 DDG require the register entry with the court of registry and the registration number, and - where the undertaking is subject to VAT - the VAT identification number. ${i.hasRegisterEntry ? "Register information was found." : "No register information was found."} ${i.hasVatId ? "A VAT identifier was found." : "No VAT identifier was found."}`,
    i.hasRegisterEntry && i.hasVatId
      ? "Keep the entries current through any re-registration."
      : "Add the register court, the registration number and the USt-IdNr. For a Kleingewerbe or a natural person without registration the corresponding duties do not apply, but that determination should itself be recorded.",
    [`Register: ${i.hasRegisterEntry ? "found" : "missing"}`, `VAT ID: ${i.hasVatId ? "found" : "missing"}`],
    "medium",
  );

  out["DDG-5-REPR"] = ev(
    "unknown",
    `Section 5(1) No. 3 DDG requires the name and postal address of an authorised representative within the Union for providers established outside the Union who offer services to recipients in Germany. ${i.hasRepresentation ? "Representation language was found, but whether a representative is required depends on the provider's establishment, which this audit cannot determine." : "No representation language was found."}`,
    "If the provider is established outside the Union and offers services to recipients in Germany, appoint and disclose an authorised representative with a postal address within the Union.",
    ["Requires the controller's establishment to be established as a fact"],
    "low",
  );

  return out;
}

export function evalDsaExtras(t: TransparencyObservation): EvalMap {
  const out: EvalMap = {};

  out["DSA-A15"] = ev(
    t.privacyPolicyUrl ? "warn" : "fail",
    `Art. 15(1)(a)-(c) DSA requires the terms and conditions to set out the main functionalities, the restrictions, the content moderation policy and the redress options in plain and intelligible language, including a statement of the grounds for restrictions. ${t.privacyPolicyUrl ? "A privacy notice is published, but the terms and conditions themselves were not separately verified in this crawl." : "No privacy notice was found, which makes the Art. 15 disclosure unlikely to be satisfied."}`,
    "Publish terms and conditions in plain language covering each Art. 15(1) item, and address them to recipients in all the languages the service is offered in under Art. 15(6).",
    [t.privacyPolicyUrl ? `Privacy notice: ${t.privacyPolicyUrl}` : "No privacy notice"],
    "medium",
  );

  out["DSA-A17"] = ev(
    "unknown",
    "Art. 17 requires an easily accessible online complaint-handling mechanism, available and usable in the languages in which the service is offered, with the internal complaint-handling system's information obligations under Art. 20. A mechanism that exists only for logged-in users does not satisfy the accessibility requirement for all recipients.",
    "Provide an internal complaint-handling form reachable without an account, acknowledge receipt, and give the status and outcome within six months.",
    ["Requires interactive testing of the complaint flow"],
    "low",
  );

  out["DSA-A30"] = ev(
    "unknown",
    "Art. 30 requires that information be provided about each trader on whose behalf information is presented, including the name, address, telephone, email, registration number, and a statement of whether they are established in the Union. This applies to online platforms allowing consumers to conclude distance contracts.",
    "Where the service operates a marketplace or platform function, publish a trader information page and retain the Art. 30 data for six months after the end of the offer.",
    ["Requires knowledge of the platform's commercial model"],
    "low",
  );

  out["DSA-A39"] = ev(
    "unknown",
    "Art. 39 applies to online platforms that publish advertising, and Art. 14 to VLOPs and VLOSEs in addition. The advertisement repository obligation attaches only once the provider has been designated, so it is conditional on a status this audit cannot determine.",
    "Determine whether the provider has been designated as a VLOP or VLOSE under Art. 33. If so, the repository, audit and data-access obligations all attach, with the first compliance date running from designation.",
    ["Conditional on designation status"],
    "low",
  );

  return out;
}
