import type {
  A11yObservation,
  AiActObservation,
  CertificateFact,
  Confidence,
  ConsentObservation,
  DarkPatternObservation,
  ImpressumObservation,
  Infrastructure,
  InternationalExtras,
  SecurityHeadersReport,
  Tracker,
  TransparencyObservation,
  Verdict,
} from "../types.js";
import { certificatePosture, readMailPolicy } from "./transport.js";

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

export function evalSecurity(
  h: SecurityHeadersReport,
  infra: Infrastructure,
  // The certificate the origin served, when the inspection layer read one.
  // Optional so a caller that only holds headers still gets a security reading.
  certificate: CertificateFact | null = null,
): EvalMap {
  const out: EvalMap = {};

  const headerSummary = [
    h.hsts.present
      ? `Strict-Transport-Security: ${h.hsts.value}`
      : "Strict-Transport-Security absent",
    h.csp.present
      ? `Content-Security-Policy present${h.csp.unsafeInline ? " with 'unsafe-inline'" : ""}${h.csp.unsafeEval ? " with 'unsafe-eval'" : ""}`
      : "Content-Security-Policy absent",
    h.xFrameOptions.present
      ? `X-Frame-Options: ${h.xFrameOptions.value}`
      : "X-Frame-Options absent",
    h.referrerPolicy.present
      ? `Referrer-Policy: ${h.referrerPolicy.value}`
      : "Referrer-Policy absent",
    h.xContentTypeOptions.present
      ? "X-Content-Type-Options: nosniff"
      : "X-Content-Type-Options absent",
    h.permissionsPolicy.present
      ? "Permissions-Policy present"
      : "Permissions-Policy absent",
  ];

  /**
   * The certificate the origin actually served.
   *
   * HSTS and a TLS handshake describe how the connection is meant to work; the
   * certificate says whether it still works today. An expiry inside the renewal
   * window is the failure that arrives without anyone changing anything, and a
   * lapsed certificate hands every visitor an interstitial to click through, so
   * the encryption Art. 32 relies on becomes a warning people are trained to
   * ignore.
   */
  const cert = certificatePosture(certificate);
  const certSentence =
    cert.state === "expired"
      ? ` The certificate the origin served expired ${Math.abs(cert.daysRemaining ?? 0)} day(s) ago${certificate?.validTo ? ` (valid until ${certificate.validTo})` : ""}: every browser now shows an interstitial, and the encryption Art. 32 relies on is one visitors are trained to click through.`
      : cert.state === "expiring"
        ? ` The certificate the origin served expires in ${cert.daysRemaining} day(s)${certificate?.validTo ? ` (${certificate.validTo})` : ""}, inside the ${cert.warningDays}-day renewal window this audit treats as a finding.`
        : cert.state === "valid"
          ? ` The certificate the origin served is valid${certificate?.validTo ? ` until ${certificate.validTo}` : ""} with ${cert.daysRemaining} day(s) remaining.`
          : cert.state === "unknown"
            ? " The certificate the origin served carried no readable expiry date, so whether it is about to lapse could not be established."
            : "";
  const certEvidence = certSentence.trim()
    ? [
        `Certificate: ${cert.state}${cert.daysRemaining === null ? "" : ` (${cert.daysRemaining} day(s) remaining)`}`,
      ]
    : [];

  const transportOk =
    h.https && h.hsts.present && (h.hsts.maxAge ?? 0) >= 15_552_000;
  const transportBase: Verdict = transportOk
    ? "pass"
    : h.https
      ? "warn"
      : "fail";
  const transportVerdict: Verdict =
    transportBase === "fail" || cert.state === "expired"
      ? "fail"
      : cert.state === "expiring"
        ? "warn"
        : transportBase;
  out["GDPR-A32"] = ev(
    transportVerdict,
    `Article 32 requires technical measures appropriate to the risk, and encryption in transit is the floor for that assessment. Observed: ${headerSummary.join("; ")}.${certSentence}`,
    transportVerdict === "pass"
      ? "No transport-hardening action required. Keep the HSTS value under review and diarise the certificate renewal date."
      : !h.https
        ? "Serve the entire origin over TLS and redirect HTTP to HTTPS before any other control is assessed. Without transport encryption, Art. 32 is not satisfied and the Art. 33 breach clock is exposed on every request."
        : cert.state === "expired"
          ? `Renew and redeploy the certificate immediately; it lapsed ${Math.abs(cert.daysRemaining ?? 0)} day(s) ago. Then automate renewal so the next expiry cannot become an outage, and keep HSTS at max-age=31536000 with includeSubDomains.`
          : cert.state === "expiring"
            ? `Renew the certificate before ${certificate?.validTo ?? "it lapses"} and automate the renewal, because a certificate inside its last ${cert.warningDays} days is an outage scheduled by a calendar. Then raise Strict-Transport-Security to max-age=31536000; includeSubDomains.`
            : "Raise Strict-Transport-Security to max-age=31536000; includeSubDomains; preload. Add a Content-Security-Policy that omits 'unsafe-inline' and 'unsafe-eval', and set X-Content-Type-Options: nosniff.",
    [...headerSummary, ...certEvidence],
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
  const cspSeverityOk =
    h.csp.present &&
    !h.csp.unsafeInline &&
    !h.csp.unsafeEval &&
    !h.csp.reportOnly;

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

  const mail = readMailPolicy(infra.mailPolicy);
  const cryptoOk =
    h.https &&
    (h.hsts.maxAge ?? 0) >= 10_368_000 &&
    infra.mailPolicy.mtasts !== null &&
    mail.enforced;
  const spfSentence = mail.spf.present
    ? `SPF published with a ${mail.spf.all ?? "missing"} all-qualifier`
    : "SPF not published";
  const dmarcSentence = mail.dmarc.present
    ? mail.dmarc.policy
      ? `DMARC published with p=${mail.dmarc.policy}${mail.dmarc.reports ? " and aggregate reporting" : " but no aggregate reporting"}`
      : "DMARC published without a readable policy tag"
    : "DMARC not published";
  out["NIS-21H"] = ev(
    cryptoOk ? "pass" : "warn",
    `Art. 21(2)(h) covers policies on the use of cryptography. ${h.https ? "Transport encryption is in use." : "Transport encryption is absent."} Mail transfer authentication: ${spfSentence}; ${dmarcSentence}; MTA-STS ${infra.mailPolicy.mtasts ? "published" : "not found"}.${
      mail.dmarc.policy === "none"
        ? " A p=none policy requests no action from a receiving server, so a forged sender is still delivered under the domain's name."
        : mail.spf.allowsAll
          ? " An SPF record ending in +all or ?all authorises every sender, so SPF cannot contradict a forged envelope."
          : ""
    }`,
    cryptoOk
      ? "Document the cryptography policy as a governed artefact so the control can be evidenced at audit."
      : !mail.enforced
        ? "Publish a DMARC policy that asks for a verdict (p=reject, or p=quarantine while a rollout is watched) and an SPF record that ends in -all rather than +all or ?all; a policy that authorises everything authenticates nothing. Then add MTA-STS so mail transport encryption is enforceable rather than opportunistic."
        : "Publish MTA-STS and raise Strict-Transport-Security to at least max-age=10368000 so mail and web transport are both enforced rather than opportunistic. Document a cryptography policy covering TLS versions, cipher suites and key rotation.",
    [
      `SPF: ${infra.mailPolicy.spf ?? "not found"}`,
      `DMARC: ${infra.mailPolicy.dmarc ?? "not found"}`,
      `MTA-STS: ${infra.mailPolicy.mtasts ?? "not found"}`,
      `DMARC policy: ${mail.dmarc.policy ?? "not readable"}`,
      `SPF all-qualifier: ${mail.spf.all ?? "not readable"}`,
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
    securityTxt.foundAt
      ? [`Found at ${securityTxt.foundAt}`, ...securityTxt.issues]
      : securityTxt.issues,
  );

  out["NIS-21B"] = ev(
    securityTxt.contact.length > 0 || h.securityTxt.policy.length > 0
      ? "pass"
      : "warn",
    `Art. 21(2)(b) requires incident handling policies. The observable proxy is whether a published channel exists for an incident to be reported into. ${securityTxt.contact.length ? `${securityTxt.contact.length} contact route(s) published.` : "No security contact published."}`,
    securityTxt.contact.length
      ? "Document and rehearse the escalation from the published channel to the 24-hour early warning and the 72-hour incident notification."
      : "Publish a security contact in security.txt and state the incident handling and escalation process in the security or trust page.",
    securityTxt.contact.length
      ? securityTxt.contact
      : ["No security contact route found"],
  );

  const supplyChain = h.csp.thirdPartyOrigins.length;
  out["NIS-21E"] = ev(
    supplyChain === 0 ? (h.csp.present ? "pass" : "unknown") : "warn",
    `Art. 21(2)(e) covers supply chain security including the security of procurement. ${supplyChain} third-party origin(s) are permitted by the Content-Security-Policy, which is a partial inventory but not a provenance record.`,
    "Maintain a software bill of materials for every client-side dependency, pin versions, apply subresource integrity where the CDN permits it, and contract a security notification obligation with each processor.",
    h.csp.thirdPartyOrigins
      .slice(0, 12)
      .concat([`Total CSP origins: ${supplyChain}`]),
  );

  // Flags on the cookies that exist. An empty jar reports `secure: true` and
  // `httpOnly: false` by default, which read as "a cookie served without
  // HttpOnly" on a response that set no cookie at all: a site with no session
  // cookie was being failed for a missing flag it had no place to set.
  const ccpaSecOk =
    h.https &&
    (h.setCookie.count === 0 || (h.setCookie.secure && h.setCookie.httpOnly));
  out["CCPA-SEC"] = ev(
    ccpaSecOk ? "pass" : "fail",
    `Civ. Code § 1798.150 gives consumers a private right of action for a breach caused by failure to maintain reasonable security. Observed: HTTPS ${h.https ? "yes" : "no"}, ${h.setCookie.count === 0 ? "no cookie set by the response, so no cookie flag is missing" : `cookies flagged Secure ${h.setCookie.secure ? "yes" : "no"}, HttpOnly ${h.setCookie.httpOnly ? "yes" : "no"}, SameSite ${h.setCookie.sameSite ?? "not set"}`}.`,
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
    securityTxt.contact.length
      ? [`Published contact: ${securityTxt.contact.join(", ")}`]
      : ["No security contact published"],
  );

  // The lifetime cap. CNIL guidance caps consent-based cookie storage at 13
  // months (and the data collected through them at 25), and it is the figure
  // the Union's regulators apply in enforcement; Garante guidance separately
  // requires the refusal to hold for at least six months. The evidence is the
  // landing response's own Set-Cookie attributes, which is a fact about the
  // server, not a claim by the site.
  const lifetimes = h.setCookie.lifetimes ?? [];
  const overThirteenMonths = lifetimes.filter((l) => l.days > 400);
  out["EP-LIFETIME"] = ev(
    overThirteenMonths.length ? "fail" : "pass",
    `The ePrivacy duty runs for as long as the storage does, and CNIL guidance - applied across the Union in enforcement - caps consent-based cookie lifetime at 13 months. ${lifetimes.length ? `${lifetimes.length} persistent cookie(s) on the landing response: ${lifetimes.map((l) => `${l.name} (${l.days} days)`).join(", ")}.` : "No persistent cookie was set on the landing response."} ${overThirteenMonths.length ? `${overThirteenMonths.length} exceed the 13-month cap.` : "None exceeds the 13-month cap."}`,
    overThirteenMonths.length
      ? `Shorten Max-Age/Expires on ${overThirteenMonths.map((l) => l.name).join(", ")} to 13 months or less, or classify the cookie as strictly necessary and disclose that classification in the cookie policy. Re-ask for consent at least every six months, which is the Garante figure for the refusal record itself.`
      : "Re-check with each tag-manager change; a lifetime is a per-cookie attribute that a vendor update can alter without a deploy.",
    lifetimes.length
      ? lifetimes.map((l) => `${l.name}: ${l.days} days`)
      : ["No persistent cookie on the landing response"],
    "medium",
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
  const measuredPreConsent =
    c.timing?.ran === true
      ? c.timing.firedBeforeConsent.filter(
          (u) => !c.preConsentScripts.includes(u),
        )
      : [];

  const staticPreConsent =
    c.preConsentCookies.length || c.preConsentScripts.length;

  const preConsentDetail =
    staticPreConsent || measuredPreConsent.length
      ? `Non-essential storage or access was detected before any consent record exists${measuredPreConsent.length ? ", measured in a browser that received no interaction at all" : ""}: ${c.preConsentCookies.map((x) => x.name).join(", ") || "no cookies from headers"}${c.preConsentScripts.length ? `; scripts: ${c.preConsentScripts.join(", ")}` : ""}${measuredPreConsent.length ? `; requests observed before any consent interaction: ${measuredPreConsent.join(", ")}` : ""}.`
      : c.bannerDetected
        ? "A consent interface is present and no non-essential cookie was provably written before a consent record. This is an absence of proof rather than proof of absence, because a response header alone cannot show when a cookie was written."
        : "No consent interface and no non-essential storage were detected in the response.";

  const priorVerdict: Verdict =
    staticPreConsent || measuredPreConsent.length
      ? "fail"
      : c.bannerDetected
        ? "pass"
        : "unknown";

  out["EP-CONSENT"] = ev(
    priorVerdict,
    `Article 5(3) ePrivacy requires consent before storing information on, or gaining access to, information already stored in, the terminal equipment. The CJEU held in Planet49 (C-673/17) that this applies irrespective of whether the information has any effect, and that a pre-ticked box is not valid consent. ${preConsentDetail}`,
    "Delay every non-essential script, pixel and cookie until an affirmative consent record exists. Do not load the tag manager in a blocked state and then release it - withhold the request entirely, because a request that reaches a third party already discloses the IP address and the referrer.",
    [
      c.priorConsent
        ? "No pre-consent storage detected"
        : "Pre-consent storage detected",
      c.bannerLibrary
        ? `Consent platform: ${c.bannerLibrary}`
        : "No consent platform detected",
      ...(measuredPreConsent.length
        ? [`Measured before consent: ${measuredPreConsent.length} request(s)`]
        : []),
    ],
  );

  out["PECR-6"] = ev(
    priorVerdict,
    `Regulation 6 PECR mirrors Article 5(3) ePrivacy and is enforced by the ICO against UK-facing services regardless of where the controller is established. ${preConsentDetail}`,
    "Apply the same prior-consent gate for UK traffic. Where a single global banner is used, the strictest applicable standard should govern the default state for all visitors.",
    [
      c.priorConsent
        ? "No pre-consent storage detected"
        : "Pre-consent storage detected",
    ],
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

  // The refusal pass, measured separately from the static reading: parity in
  // the markup says what the interface promises; the click says what it
  // honours. A banner whose decline is recorded and ignored fails here even
  // where the two controls look identical.
  const decline = c.timing?.reject;
  const gpc = c.timing?.gpc ?? null;
  // A signal the site promised to honour and then ignored is the same defect as
  // a decline button that records a choice: the visitor said no and the site
  // carried on. Counted here rather than as a control of its own because it is
  // the same question — does refusal change what the page does — asked through
  // the one channel that needs no interface.
  const gpcIgnored = Boolean(gpc && !gpc.honored && c.gpcSupported);
  const cosmeticDecline =
    (decline?.clicked === true && decline.firedAfterReject.length > 0) ||
    gpcIgnored;
  const rejectVerdict: Verdict = !c.bannerDetected
    ? "unknown"
    : cosmeticDecline
      ? "fail"
      : c.rejectAllLabel
        ? c.rejectParity
          ? "pass"
          : "warn"
        : "fail";
  out["EP-REJECT"] = ev(
    rejectVerdict,
    `EDPB Guidelines 05/2020 require that declining be as easy as accepting. ${c.bannerDetected ? `Accept control: "${c.acceptAllLabel ?? "not found"}". Reject control: "${c.rejectAllLabel ?? "not found"}". ${c.rejectParity ? "The two carry comparable prominence." : "The reject control is presented with lower prominence than the accept control."}` : "No consent interface was detected, so the parity test does not apply."}`,
    rejectVerdict === "pass"
      ? "Keep parity in any banner redesign; it is the element most often lost in a rebrand."
      : "Give the decline control equal weight, equal size and an equally short label to the accept control, on the first layer of the interface. Do not place it behind a settings view.",
    [
      c.acceptAllLabel
        ? `Accept: ${c.acceptAllLabel}`
        : "Accept control not found",
      c.rejectAllLabel
        ? `Reject: ${c.rejectAllLabel}`
        : "Reject control not found",
      ...(decline?.clicked && decline.firedAfterReject.length > 0
        ? [
            `Declined in the browser: ${decline.firedAfterReject.length} non-essential request(s) still ran`,
          ]
        : decline?.clicked
          ? ["Declined in the browser: no non-essential request ran"]
          : []),
      ...(gpc
        ? [
            gpcIgnored
              ? `Sec-GPC: 1 sent: ${gpc.requests.length} non-essential request(s) and ${gpc.cookies.length} cookie(s) despite the signal the notice promises to honour`
              : gpc.honored
                ? "Sec-GPC: 1 sent: no non-essential request or cookie followed"
                : "Sec-GPC: 1 sent: the signal is not honoured on this site, which makes no promise to",
          ]
        : []),
    ],
  );

  out["EP-REVOKE"] = ev(
    !c.bannerDetected ? "unknown" : c.withdrawalMechanism ? "pass" : "fail",
    `Article 13(2)(c) ePrivacy requires that withdrawal be as easy as giving consent. ${c.withdrawalMechanism ? "A withdrawal or re-entry route into the consent settings was detected." : "No withdrawal mechanism was detected in the visible interface."}`,
    "Expose a persistent control in the footer that reopens the consent settings, and honour a withdrawal signal immediately on the current page as well as on subsequent visits.",
    [
      c.withdrawalMechanism
        ? "Withdrawal route detected"
        : "No withdrawal route detected",
    ],
  );

  out["EP-GRANULAR"] = ev(
    !c.bannerDetected ? "unknown" : c.granularCategories ? "pass" : "fail",
    `Consent must be granular per purpose under Art. 2(h) ePrivacy and the EDPB opinion. ${c.granularCategories ? "Per-purpose controls were detected." : "Only a single bundled accept was found; no per-purpose control exists."}`,
    "Offer at least separate controls for necessary, functional, analytics and marketing purposes, with the necessary category fixed on and disclosed as such.",
    [
      c.granularCategories
        ? "Granular controls detected"
        : "No granular controls detected",
    ],
  );

  out["EP-POLICY"] = ev(
    c.cookiePolicyLink ? "pass" : "warn",
    `Article 13(1) ePrivacy requires clear and comprehensive information about the purposes of the storage or access and the applicable right to refuse. ${c.cookiePolicyLink ? "A cookie information link was detected." : "No cookie information link was detected."}`,
    "Publish a cookie policy listing each cookie with its name, purpose, duration, provider and category, and link it from the first layer of the banner.",
    [
      c.cookiePolicyLink
        ? "Cookie policy link detected"
        : "No cookie policy link detected",
    ],
  );

  out["FTC-BANNER"] = ev(
    !c.bannerDetected
      ? "unknown"
      : c.rejectAllLabel && c.rejectParity
        ? "pass"
        : "fail",
    `Section 5 of the FTC Act reaches representations that are likely to mislead a reasonable consumer. ${c.bannerDetected ? `The interface represents a choice. ${c.rejectAllLabel ? (c.rejectParity ? "The choice is presented evenhandedly." : "The accept option is presented as primary and the decline option as secondary, which is the pattern the FTC has challenged as a dark pattern.") : "No decline option exists, so the representation of a choice is false on its face."}` : "No consent interface was detected, so no representation is made."}`,
    c.rejectAllLabel && c.rejectParity
      ? "Keep the representation and the behaviour aligned; do not set any cookie the banner says will not be set."
      : "Present a genuine binary choice. If the site says the visitor can decline, the decline must exist, must work, and must not cost the visitor anything the accept option does not cost.",
    c.suspiciousPatterns.length
      ? c.suspiciousPatterns
      : ["No banner-accuracy findings"],
  );

  out["APAC-CONSENT"] = ev(
    priorVerdict === "fail"
      ? "fail"
      : priorVerdict === "unknown"
        ? "warn"
        : "pass",
    `The APAC baseline - Singapore PDPA consent and purpose limitation, Thailand PDPA Sec. 19, Indonesia PDP Law Art. 20 - requires a lawful basis and purpose specification before collection. ${preConsentDetail}`,
    "Apply the prior-consent gate globally rather than per region, so the strictest standard is the default.",
    [
      c.priorConsent
        ? "No pre-consent storage detected"
        : "Pre-consent storage detected",
    ],
  );

  // The opt-in family. One crawl produces one measured state; a dozen statutes
  // attach to that same state, so the verdict follows the measurement and only
  // the citation, the reasoning and the remediation change per control. What
  // differs per statute is what the authority does about the same fact - and
  // that difference is exactly what the reader needs to see per jurisdiction.
  const optIn: Verdict =
    priorVerdict === "fail"
      ? "fail"
      : priorVerdict === "unknown"
        ? "warn"
        : "pass";
  const optInEvidence = [
    c.priorConsent
      ? "No pre-consent storage detected"
      : "Pre-consent storage detected",
    c.bannerLibrary
      ? `Consent platform: ${c.bannerLibrary}`
      : "No consent platform detected",
    ...(measuredPreConsent.length
      ? [`Measured before consent: ${measuredPreConsent.length} request(s)`]
      : []),
  ];

  out["TR-3-CONSENT"] = ev(
    optIn,
    `KVKK Art. 3 and Art. 6 make açık rıza - freely given, specific, informed and unambiguous - the lawful basis for non-essential processing, and the KVKK Board's Decision 2026/347 requires the consent text to stand separate from the aydınlatma metni instead of being merged into its tail as "okudum ve kabul ediyorum". ${preConsentDetail}`,
    optIn === "pass"
      ? "Keep açık rıza as its own control with its own text, separate from the aydınlatma metni, and keep the consent record with its timestamp; the Board treats the record as the controller's proof."
      : "Give açık rıza as a separate, unticked control with its own short text, before any non-essential request leaves the browser, and keep a timestamped record of each consent event.",
    optInEvidence,
    "high",
  );

  out["IN-CONSENT"] = ev(
    optIn,
    `The DPDP Rules 2025 require consent to be free, specific, informed, unconditional and unambiguous, given by an affirmative act, with a granular purpose split and a withdrawal route of equal ease; the operative duties start on 13 May 2027, so this is assessed as readiness. ${preConsentDetail}`,
    optIn === "pass"
      ? "Keep the consent manager's purpose split and withdrawal link aligned with the Rule 3 notice when the duties become operative in May 2027."
      : "Gate every non-essential request behind an affirmative act, split consent per purpose, and publish the withdrawal link named in the Rule 3 notice.",
    optInEvidence,
    "medium",
  );

  out["KR-CONSENT"] = ev(
    optIn,
    `PIPA Art. 17(1) requires consent before collection, and the PIPC standard splits consent per activity and per data type - collection and use, third-party provision, overseas transfer and sensitive data each take their own affirmative act. ${preConsentDetail}`,
    optIn === "pass"
      ? "Keep the per-activity consent split intact across redesigns, and add the guardian-consent branch for users under 14 where the service is reachable by them."
      : "Replace the bundled accept with separate unticked controls per activity and per data type, and add the 만 14세 미만 법정대리인 consent branch where minors may reach the service.",
    optInEvidence,
    "high",
  );

  out["IL-CONSENT"] = ev(
    optIn,
    `The Privacy Protection Authority's March 2026 position statement holds that pre-ticked boxes, consent implied from continued use, and silence are "suspicious consent", and shifts the burden of proving validity to the database owner. ${preConsentDetail}`,
    optIn === "pass"
      ? "Retain the consent record with its text and timestamp; under Amendment 13 the controller carries the burden of proving validity."
      : "Use an unticked, granular first-layer banner with an explicit reject, and store a proof-of-consent record; silence and scrolling must not count as consent.",
    optInEvidence,
    "high",
  );

  out["GCC-CONSENT"] = ev(
    optIn,
    `Saudi PDPL Art. 8 requires consent that is free, specific, informed and express for sensitive data and direct marketing, and the UAE PDPL Art. 4 carries the same shape; the Saudi regulator has issued dozens of confirmed-violation decisions since enforcement began in September 2024. ${preConsentDetail}`,
    optIn === "pass"
      ? "Keep the timestamped consent receipt the Saudi regulations contemplate; it is the artefact the authority asks for first."
      : "Put an explicit, unticked consent control ahead of every non-essential request, and keep a consent receipt naming the purposes and the time of the act.",
    optInEvidence,
    "high",
  );

  out["MX-CONSENT"] = ev(
    optIn,
    `LFPDPPP Art. 8 requires express consent for the processing of sensitive personal data, and Art. 17 makes consent revocable at any time. ${preConsentDetail}`,
    optIn === "pass"
      ? "Separate the sensitive-data consent from the general one where health, biometric or financial data is involved; Art. 8 demands express consent for that category specifically."
      : "Obtain express, unticked consent before any non-essential collection, and publish the revocation route the Art. 17 right requires.",
    optInEvidence,
    "high",
  );

  out["AR-CONSENT"] = ev(
    optIn,
    `Ley 25.326 Art. 5 requires consent for processing, with the Art. 7 exceptions, and AAIP Resolution 126/2024 reclassified processing of sensitive data without consent as a "muy grave" infraction. ${preConsentDetail}`,
    optIn === "pass"
      ? "Keep the consent record; since the 2024 sanction taxonomy the absence of one for sensitive data is the heaviest category AAIP applies."
      : "Collect consent before tracking begins and state the Art. 6 information - purpose, holder, use, transfer, and the AAIP complaint clause - at the point of collection.",
    optInEvidence,
    "high",
  );

  out["CO-CONSENT"] = ev(
    optIn,
    `Ley 1581 Art. 9 and Decreto 1377 require prior express authorisation for sensitive personal data and financial information, and Ley 2300 de 2023 strengthened the regime. ${preConsentDetail}`,
    optIn === "pass"
      ? "Keep the express authorisation distinct from the general one for sensitive and financial categories, and keep the authorisation record."
      : "Obtain prior express authorisation before any sensitive or financial data is collected, and publish the habeas data route alongside it.",
    optInEvidence,
    "high",
  );

  out["LGPD-CONSENT"] = ev(
    optIn,
    `LGPD Art. 6 X makes consent a processing basis with the Art. 8 formalities, and the ANPD cookie guidance of 2022 requires the banner to allow refusal of non-essential cookies before any tracking begins. ${preConsentDetail}`,
    optIn === "pass"
      ? "Keep the refusal path free of any additional step; the ANPD guidance treats a refusal that costs more than an accept as no refusal at all."
      : "Block non-essential cookies and scripts until consent exists, offer the refusal on the same layer as the accept, and record the consent with its purposes.",
    optInEvidence,
    "high",
  );

  // CIPA stands apart: § 637.2 gives a private plaintiff USD 5 000 for each
  // interception, so the question is not the banner's quality but whether any
  // request left the browser before the visitor agreed to anything. A clean
  // measurement passes even without a banner, because there is nothing to
  // consent to - and an unmeasured state is a warn, never a pass.
  const cipaVerdict: Verdict =
    staticPreConsent || measuredPreConsent.length
      ? "fail"
      : c.timing?.ran === true
        ? "pass"
        : "warn";
  out["CIPA-631"] = ev(
    cipaVerdict,
    `Section 631(a) CIPA forbids recording or otherwise intercepting a communication transmitted without the consent of all parties, and § 637.2 sets statutory damages of USD 5 000 per violation enforceable by private plaintiffs. Each request to a third party transmits the visitor's IP address, referrer and path to that party. ${preConsentDetail}`,
    cipaVerdict === "fail"
      ? "Withhold every third-party request until an affirmative consent exists and record the consent; this is the single highest-exposure control in this audit on a per-violation basis."
      : "Keep the pre-consent state clean and re-measure after every tag change; the claim is pleaded per request, not per page.",
    optInEvidence,
  );

  void region;
  return out;
}

export function evalTrackers(
  trackers: Tracker[],
  euHosted: boolean,
  region: string,
): EvalMap {
  const out: EvalMap = {};
  const marketing = trackers.filter((t) => t.category === "marketing");
  const analytics = trackers.filter((t) => t.category === "analytics");
  const outsideEu = trackers.filter((t) => t.transfersOutsideEu);

  const summary =
    `${trackers.length} distinct third-party resource(s) across the crawl: ${marketing.length} marketing, ${analytics.length} analytics, ${trackers.filter((t) => t.purpose === "tag-manager").length} tag management, ${trackers.filter((t) => t.purpose === "session-replay").length} session replay.` +
    (trackers.length
      ? ` Vendors: ${[...new Set(trackers.map((t) => t.name))].slice(0, 12).join(", ")}.`
      : "");

  const verdict: Verdict =
    marketing.length >= 3
      ? "fail"
      : marketing.length > 0 || analytics.length >= 3
        ? "warn"
        : trackers.length
          ? "pass"
          : "pass";
  out["GDPR-A5C"] = ev(
    verdict,
    `Art. 5(1)(c) limits personal data to what is adequate, relevant and limited to what is necessary. ${summary} Every additional vendor is a separate processing operation, a separate Art. 30 record entry and a separate transfer surface.`,
    marketing.length
      ? "Retire marketing tags that no longer carry a demonstrable purpose. Consolidate the remainder behind a single tag manager that is gated on consent, and keep a written retention and deletion instruction per vendor."
      : "Keep the vendor inventory under periodic review and record the purpose, lawful basis and retention period for each entry.",
    trackers.slice(0, 15).map((t) => `${t.name} (${t.domain}) x${t.count}`),
  );

  const transferVerdict: Verdict =
    outsideEu.length > 0
      ? "fail"
      : euHosted &&
          trackers.some(
            (t) =>
              t.countryHint &&
              ![
                "DE",
                "FR",
                "NL",
                "IE",
                "SE",
                "DK",
                "FI",
                "BE",
                "AT",
                "ES",
                "IT",
                "PT",
                "LU",
                "MT",
                "CY",
                "PL",
                "CZ",
                "SK",
                "HU",
                "RO",
                "BG",
                "HR",
                "SI",
                "EE",
                "LV",
                "LT",
                "GR",
              ].includes(t.countryHint),
          )
        ? "warn"
        : trackers.length
          ? "warn"
          : "unknown";

  out["GDPR-A44"] = ev(
    transferVerdict,
    `Chapter V requires a transfer tool for transfers to third countries. ${
      outsideEu.length
        ? `${outsideEu.length} vendor(s) are established outside the Union: ${outsideEu
            .map((t) => `${t.name} (${t.countryHint ?? "unknown"})`)
            .slice(0, 10)
            .join(", ")}.`
        : "No vendor with a known third-country establishment was detected in the client-side inventory."
    } Note that a vendor served from a Union edge node is still the same controller abroad: the CDN location does not determine the transfer.`,
    transferVerdict === "fail"
      ? "Put Standard Contractual Clauses or the UK Addendum in place with each third-country vendor, run and document a transfer impact assessment per Schrems II (C-311/18), and record supplementary measures where the law of the destination country does not provide essentially equivalent protection. Consider EU-US Data Privacy Framework certification where the vendor holds it."
      : "Maintain the transfer register and re-run the assessment whenever a vendor changes its corporate establishment or sub-processor list.",
    trackers
      .filter((t) => t.countryHint)
      .slice(0, 12)
      .map((t) => `${t.name}: ${t.countryHint}`),
  );

  out["UK-A46"] = ev(
    transferVerdict,
    `UK GDPR Chapter V mirrors the EU rules and additionally requires the IDTA or the UK Addendum to the EU SCCs for transfers to countries without an adequacy regulation. ${outsideEu.length ? `${outsideEu.length} third-country vendor(s) detected.` : "No third-country vendor detected."}`,
    "Use the ICO International Data Transfer Agreement or the UK Addendum, and keep the transfer risk assessment on file. Note that a transfer to a country covered by EU adequacy is not automatically covered for UK data subjects.",
    trackers
      .filter((t) => t.countryHint)
      .slice(0, 8)
      .map((t) => `${t.name}: ${t.countryHint}`),
    "medium",
  );

  out["LGPD-A33"] = ev(
    transferVerdict,
    `LGPD Art. 33 permits international transfer only on one of the listed hypotheses, the most common being standard clauses and binding corporate rules. ${outsideEu.length ? `${outsideEu.length} vendor(s) with a known foreign establishment are processing data collected by this site.` : "No foreign vendor detected in the client-side inventory."}`,
    "Adopt the ANPD-approved standard contractual clauses with each processor, or another Art. 33 hypothesis, and publish the destination countries in the privacy notice.",
    trackers
      .filter((t) => t.countryHint)
      .slice(0, 8)
      .map((t) => `${t.name}: ${t.countryHint}`),
    "medium",
  );

  const foreignCount =
    outsideEu.length || trackers.filter((t) => t.countryHint).length;
  out["APAC-TRANSFER"] = ev(
    transferVerdict,
    `The APAC transfer limitation obligation - Singapore PDPA s.26, Thailand PDPA s.28, Indonesia PDP Law Art. 56 - requires comparable protection or consent for overseas transfer. ${foreignCount ? `${foreignCount} vendor(s) with a known foreign establishment are in the client-side inventory.` : "No foreign vendor detected."}`,
    "Assess the destination jurisdiction, bind the recipient contractually, and disclose the transfer in the privacy policy.",
    trackers
      .filter((t) => t.countryHint)
      .slice(0, 8)
      .map((t) => `${t.name}: ${t.countryHint}`),
    "medium",
  );

  void region;
  return out;
}

export function evalTransparency(t: TransparencyObservation): EvalMap {
  const out: EvalMap = {};
  const policy = t.privacyPolicyUrl
    ? `Privacy notice published at ${t.privacyPolicyUrl}.`
    : "No privacy notice link was found on the landing page.";
  const found = t.noticeDisclosures
    .filter((d) => d.present)
    .map((d) => `Art. ${d.article}`);
  const missing = t.noticeDisclosures
    .filter((d) => !d.present)
    .map((d) => `Art. ${d.article}`);

  out["GDPR-A13"] = ev(
    t.privacyPolicyUrl && t.mentionsRetention && t.mentionsLegalBases
      ? "pass"
      : t.privacyPolicyUrl
        ? "warn"
        : "fail",
    `Art. 13 requires fifteen specific items of information at the time of collection, including the purposes, the legal basis, the recipients, the retention period and the existence of the data subject rights. ${policy} The notice was checked item by item where it was fetched. Found: ${found.join(", ") || "nothing on the checklist"}. Not found: ${missing.join(", ") || "nothing"}. Detected on the notice: legal bases ${t.mentionsLegalBases ? "yes" : "no"}, retention ${t.mentionsRetention ? "yes" : "no"}, erasure ${t.mentionsErasure ? "yes" : "no"}, transfers ${t.mentionsTransfers ? "yes" : "no"}, complaint right ${t.mentionsComplaint ? "yes" : "no"}.`,
    t.privacyPolicyUrl
      ? "Complete the notice against the Art. 13 checklist. The items most often missing in practice are the retention period per purpose, the legitimate interests pursued where Art. 6(1)(f) is relied on, and the existence of automated decision-making."
      : "Publish a layered privacy notice and link it in the footer of every page and at every point of collection. A notice that exists only after an account is created cannot satisfy Art. 13.",
    [
      policy,
      t.noticeCheckedUrl
        ? `Notice read at ${t.noticeCheckedUrl}, ${t.noticeDisclosures.length} items checked`
        : "No notice page was reachable to check item by item",
      t.piiCollectingFields.length
        ? `Fields collecting personal data: ${t.piiCollectingFields.join(", ")}`
        : "No personal-data fields detected",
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
    [
      t.mentionsErasure
        ? "Erasure right disclosed"
        : "Erasure right not found in the notice",
    ],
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
    [
      t.mentionsComplaint
        ? "Complaint right disclosed"
        : "Complaint right not found",
    ],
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
    [
      t.mentionsBreach
        ? "Breach handling referenced"
        : "No breach handling found",
    ],
  );

  out["GDPR-A30"] = ev(
    "unknown",
    `Art. 30 requires the controller to maintain a record of processing activities. ${t.piiCollectingFields.length ? `This site collects at least ${t.piiCollectingFields.length} category(ies) of personal data through its forms, which must appear in the record.` : "No collection surface was detected on the landing page, but the record obligation does not depend on the landing page alone."}`,
    "Maintain the Art. 30(1) record with purposes, categories of data subject and data, recipients, third-country transfers, retention periods and a general description of security measures. This is a document obligation and cannot be evidenced from the outside.",
    [
      t.piiCollectingFields.length
        ? `Personal-data fields: ${t.piiCollectingFields.join(", ")}`
        : "No collection surface detected",
    ],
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
    [
      t.ccpaSensitiveLimitLink
        ? "Limit-use link present"
        : "Limit-use link absent",
    ],
  );

  out["CCPA-GPC"] = ev(
    t.mentionsGpc ? "pass" : "warn",
    `§ 1798.135(d) requires a business that sells or shares personal information to treat a recognised browser's opt-out preference signal as a valid consumer request. ${t.mentionsGpc ? "The GPC is referenced in the published material." : "No acknowledgement of the Global Privacy Control signal was found."}`,
    t.mentionsGpc
      ? "Verify the signal is honoured on the server, not only client-side, and that it persists across sessions."
      : "Detect the Sec-GPC header and the navigator.globalPrivacyControl property, treat either one as a request not to sell or share, and record the election without requiring a user account.",
    [t.mentionsGpc ? "GPC referenced" : "GPC not referenced"],
  );

  // The instrument-specific transparency set. Each statute has its own notice
  // shape, so the same crawl facts are read against that shape; where a statute
  // demands an item the crawl cannot see, the verdict degrades to a warning
  // with the manual step named rather than inventing a breach.
  const officer = t.mentionsInfoOfficer || t.mentionsDpo;
  const transferTools = t.mentionsSafeguards === true;
  const rights = t.mentionsAccess || t.mentionsErasure;
  const year = t.noticeYear ?? null;

  out["GDPR-A46"] = ev(
    transferTools ? "pass" : "warn",
    `Art. 46 requires appropriate safeguards - standard contractual clauses, binding corporate rules or an adequacy decision - for each transfer to a third country, and Art. 13(1)(f) requires the notice to name the safeguard, not just the transfer. ${t.mentionsTransfers ? "The notice discloses transfers" : "The notice does not disclose transfers"}; ${transferTools ? "a transfer tool is named." : "no transfer tool is named in the notice the crawl read."}`,
    transferTools
      ? "Match each named tool to the actual vendor list and keep the transfer impact assessment alongside it; a named SCC that no vendor has signed is a worse position than a disclosed gap."
      : "Name the transfer tool in the notice for each third-country transfer - SCCs with the Schrems II assessment, BCRs, or the applicable adequacy decision - and keep the signed instrument on file.",
    [
      transferTools ? "Transfer tool named" : "No transfer tool named",
      t.mentionsTransfers ? "Transfers disclosed" : "Transfers not disclosed",
    ],
    "medium",
  );

  out["GDPR-A5D"] = ev(
    year !== null && year >= new Date().getFullYear() - 2 ? "pass" : "warn",
    `Art. 5(1)(d) requires personal data to be accurate and, where necessary, kept up to date, and every supervisory authority treats a notice that has not been reviewed since before the current law came into force as evidence that the processing map is stale. ${year !== null ? `The notice states it was last updated in ${year}.` : "The notice states no last-updated date."}`,
    year !== null && year >= new Date().getFullYear() - 2
      ? "Re-review the notice at each material change and after each new instrument takes effect, and record the review date."
      : "Add a visible last-updated date to the notice and review it against the instruments now in force; an undated notice cannot be shown to have been reviewed at all.",
    [year !== null ? `Notice year: ${year}` : "No last-updated date found"],
    "low",
  );

  out["TR-10-NOTICE"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : t.mentionsLegalBases && t.mentionsRetention && rights
        ? "pass"
        : "warn",
    `KVKK Art. 10 and the 2018 Aydınlatma Tebliği require the aydınlatma metni to name the controller, the purposes of processing, the legal basis, the recipients, the transfer ground, the retention period and the Art. 11 rights. ${policy} Detected: legal bases ${t.mentionsLegalBases ? "yes" : "no"}, retention ${t.mentionsRetention ? "yes" : "no"}, rights ${rights ? "yes" : "no"}, transfers ${t.mentionsTransfers ? "yes" : "no"}.`,
    t.privacyPolicyUrl
      ? "Complete the notice against the Tebliğ item list and link it from the first page and every collection point, as the Board's decisions repeatedly require."
      : "Publish an aydınlatma metni reachable from the landing page and from the çerez politikası, with every item the Tebliğ lists.",
    [
      t.mentionsLegalBases ? "Legal bases referenced" : "No legal basis found",
      t.mentionsRetention
        ? "Retention referenced"
        : "No retention period found",
    ],
    "high",
  );

  out["TR-11-RIGHTS"] = ev(
    t.mentionsAccess && t.mentionsErasure
      ? "pass"
      : t.privacyPolicyUrl || rights
        ? "warn"
        : "fail",
    `KVKK Art. 11 enumerates the right to learn whether personal data is processed, to request information, to correct, to have data erased, and to object to consequences analysed to the detriment of the data subject. ${t.mentionsAccess ? "Access is disclosed." : "Access is not disclosed."} ${t.mentionsErasure ? "Erasure is disclosed." : "Erasure is not disclosed."}`,
    t.mentionsAccess && t.mentionsErasure
      ? "Keep the KVKK contact route staffed inside the 30-day statutory answer window and log each request."
      : "List the Art. 11 rights in the aydınlatma metni with a working application channel and the Board reference, and state the answer period.",
    [
      t.mentionsAccess ? "Access disclosed" : "Access not disclosed",
      t.mentionsErasure ? "Erasure disclosed" : "Erasure not disclosed",
    ],
    "medium",
  );

  out["TR-9-XBORDER"] = ev(
    t.mentionsTransfers && transferTools ? "pass" : "warn",
    `KVKK Art. 9, as amended in 2024, permits transfer abroad on an adequacy decision, on appropriate safeguards - including the unmodified SCCs with a notification to the Board within five working days - or on one of the incidental grounds. ${t.mentionsTransfers ? "The notice discloses transfers abroad." : "The notice discloses no transfer abroad."} ${transferTools ? "A transfer ground is named." : "No transfer ground is named."}`,
    t.mentionsTransfers && transferTools
      ? "File the SCC set with the Board notification within the five-working-day window and keep the record with the audit trail."
      : "Name the Art. 9 ground for each transfer abroad in the aydınlatma metni - adequacy, SCCs with the Board notification, or a documented incidental ground.",
    [
      t.mentionsTransfers ? "Transfers disclosed" : "Transfers not disclosed",
      transferTools ? "Transfer ground named" : "No transfer ground named",
    ],
    "medium",
  );

  out["IN-NOTICE"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : t.mentionsLegalBases && t.mentionsConsentWithdrawal
        ? "pass"
        : "warn",
    `Rule 3 of the DPDP Rules 2025 requires a standalone notice in plain language, with an itemised list of the personal data collected and an itemised purpose for each, plus the route to withdraw consent and to complain to the Board. ${policy} The duties become operative on 13 May 2027, so this is assessed as readiness. Detected: purposes ${t.mentionsLegalBases ? "yes" : "no"}, withdrawal route ${t.mentionsConsentWithdrawal ? "yes" : "no"}.`,
    t.privacyPolicyUrl
      ? "Reshape the notice to the Rule 3 itemised format before May 2027, with the data list and purpose list as separate tables and the withdrawal link in the notice itself."
      : "Publish a standalone Rule 3 notice ahead of the May 2027 operative date, in the tabular itemised format the Rules prescribe.",
    [
      t.mentionsConsentWithdrawal
        ? "Withdrawal route disclosed"
        : "No withdrawal route found",
    ],
    "medium",
  );

  out["IN-DPO"] = ev(
    officer ? "pass" : "warn",
    `Section 14 DPDP Act requires a Significant Data Fiduciary to appoint a contact person and publish the contact route; the duty becomes operative on 13 May 2027. ${officer ? "A designated officer route is referenced in the notice." : "No designated contact is referenced."}`,
    officer
      ? "Keep the published route answered inside the statutory windows; the Rules set a 72-hour window for the breach contact."
      : "Assess whether the entity is a Significant Data Fiduciary and, where it is, publish the contact person's route before the May 2027 date.",
    [officer ? "Officer route referenced" : "No officer route referenced"],
    "low",
  );

  out["JP-NOTICE"] = ev(
    !t.privacyPolicyUrl ? "fail" : t.mentionsLegalBases ? "pass" : "warn",
    `APPI Art. 21 requires a business handling personal information to disclose the purpose of use, and the PPC guidelines treat a purpose stated only in vague terms as no disclosure at all. ${policy} ${t.mentionsLegalBases ? "Purposes of use are referenced." : "No purpose of use was found in the notice."}`,
    t.privacyPolicyUrl
      ? "State the 利用目的 specifically enough that a data subject can foresee the handling, and disclose any change promptly as Art. 21(2) requires."
      : "Publish a 個人情報の取扱いについて notice with the purpose of use stated item by item.",
    [t.mentionsLegalBases ? "Purposes referenced" : "No purposes found"],
    "medium",
  );

  out["JP-XBORDER"] = ev(
    t.mentionsTransfers && transferTools ? "pass" : "warn",
    `APPI Art. 28(3) permits provision to a third party in a foreign country only where the data subject is given advance information on the country, the recipient's data protection system and the means of exercising rights against that recipient - or consents to it. ${t.mentionsTransfers ? "The notice discloses foreign provision." : "The notice discloses no foreign provision."} ${transferTools ? "A transfer basis is named." : "No transfer basis is named."} The PPC's surcharge against a major retailer over unconsented transfers shows how seriously this is enforced.`,
    t.mentionsTransfers && transferTools
      ? "Keep the three Art. 28(3) items - country, recipient system, rights route - current with the vendor list."
      : "Name the destination country, the recipient's protection system and the rights route in the notice before the provision happens, or collect consent for it.",
    [
      t.mentionsTransfers
        ? "Foreign provision disclosed"
        : "No foreign provision disclosed",
      transferTools ? "Basis named" : "No basis named",
    ],
    "medium",
  );

  out["JP-RIGHTS"] = ev(
    t.mentionsAccess ? "pass" : "warn",
    `APPI Arts. 33-35 give the data subject rights to demand disclosure of the retained data and of the provision record, and to demand correction of inaccurate data. ${t.mentionsAccess ? "A disclosure request route is referenced." : "No disclosure request route was found."}`,
    t.mentionsAccess
      ? "Publish the disclosure-fee schedule and the answer window the PPC guidelines set, so the route is exercisable without a lawyer."
      : "Add a disclosure and correction request route to the privacy policy, naming the contact and the procedure.",
    [
      t.mentionsAccess
        ? "Disclosure route referenced"
        : "No disclosure route found",
    ],
    "low",
  );

  out["KR-NOTICE"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : t.mentionsRetention && t.mentionsLegalBases
        ? "pass"
        : "warn",
    `PIPA Art. 30 requires the 개인정보 처리방침 to state the purposes of collection and use, the retention period and the third-party provision, in a form the PIPC prescribes. ${policy} ${t.mentionsRetention ? "Retention is disclosed." : "Retention is not disclosed."} ${t.mentionsLegalBases ? "Purposes are referenced." : "Purposes are not referenced."}`,
    t.privacyPolicyUrl
      ? "Reshape the 처리방침 to the PIPC standard items and publish it on the first page as well as in the footer."
      : "Publish a 개인정보 처리방침 with every Art. 30 item, on the landing page and at each collection point.",
    [t.mentionsRetention ? "Retention disclosed" : "Retention not disclosed"],
    "medium",
  );

  out["KR-XBORDER"] = ev(
    t.mentionsTransfers && transferTools ? "pass" : "warn",
    `PIPA Art. 28-8 requires the overseas transfer notice to name the destination country, the recipient, the purpose and method of transfer, the items transferred and the data subject's refusal right. ${t.mentionsTransfers ? "The notice discloses overseas transfer." : "The notice discloses no overseas transfer."} ${transferTools ? "A transfer basis is named." : "No transfer basis is named."}`,
    t.mentionsTransfers && transferTools
      ? "Keep the Art. 28-8 items in the notice matched to the actual recipients; the 2025 amendment tightened the enforcement posture on this clause."
      : "Add the statutory overseas-transfer items to the 처리방침, or obtain the separate consent PIPA requires before the transfer.",
    [
      t.mentionsTransfers ? "Transfer disclosed" : "No transfer disclosed",
      transferTools ? "Basis named" : "No basis named",
    ],
    "medium",
  );

  out["KR-CPO"] = ev(
    officer ? "pass" : "warn",
    `PIPA Art. 31 requires a chief privacy officer, and the 2026 amendment in force from 11 September 2026 makes the accountability of the CPO and the representative a named enforcement target. ${officer ? "A privacy contact route is referenced." : "No privacy officer contact was found."}`,
    officer
      ? "Publish the CPO's name and contact route, not only the generic privacy mailbox; the PIPC names the officer in its corrective orders."
      : "Designate a chief privacy officer and publish the contact route in the 개인정보 처리방침.",
    [officer ? "Officer route referenced" : "No officer route referenced"],
    "low",
  );

  out["IL-NOTICE"] = ev(
    !t.privacyPolicyUrl ? "fail" : t.mentionsLegalBases ? "pass" : "warn",
    `The Privacy Protection Regulations (Notice to the Subject) 2018 require the notice to state whether providing the data is mandatory or voluntary, the purposes of collection, and the rights of the subject, with the PPA's 2025 Amendment 13 alignment making the notice the first artefact an inspector reads. ${policy} ${t.mentionsLegalBases ? "Purposes are referenced." : "No purpose statement was found."}`,
    t.privacyPolicyUrl
      ? "State the mandatory-versus-voluntary character of each collection and the consequences of refusal, which the Regulations require expressly."
      : "Publish the Regulations' notice in Hebrew, reachable from the landing page, with the mandatory/voluntary statement.",
    [t.mentionsLegalBases ? "Purposes referenced" : "No purposes found"],
    "medium",
  );

  out["IL-DPO"] = ev(
    officer ? "pass" : "warn",
    `Amendment 13, in force 14 August 2025, brings a data protection officer duty to larger database owners and administrative enforcement by the Privacy Protection Authority. ${officer ? "An officer route is referenced." : "No officer route was found."}`,
    officer
      ? "Keep the officer route published; the PPA's 2026 enforcement posture treats an unreachable officer as no officer."
      : "Assess the Amendment 13 DPO trigger against the database's scale and, where met, publish the officer's contact route.",
    [officer ? "Officer route referenced" : "No officer route referenced"],
    "low",
  );

  out["GCC-NOTICE"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : (t.mentionsLegalBases || t.mentionsRetention) && rights
        ? "pass"
        : "warn",
    `Saudi PDPL Arts. 13-14 require the notice to name the purposes, the data categories, the recipients, the retention and the rights, and the UAE PDPL Art. 13 carries the same shape. ${policy} Detected: purposes ${t.mentionsLegalBases ? "yes" : "no"}, retention ${t.mentionsRetention ? "yes" : "no"}, rights ${rights ? "yes" : "no"}.`,
    t.privacyPolicyUrl
      ? "Complete the notice against the Arts. 13-14 item list, and publish the Arabic version alongside the English one where the service reaches Gulf users."
      : "Publish a PDPL notice with the statutory items, in Arabic and English, reachable from the landing page.",
    [
      t.mentionsLegalBases ? "Purposes referenced" : "No purposes found",
      rights ? "Rights disclosed" : "Rights not disclosed",
    ],
    "medium",
  );

  out["GCC-XBORDER"] = ev(
    t.mentionsTransfers && transferTools ? "pass" : "warn",
    `Saudi PDPL Art. 29 permits cross-border transfer only to a country with an adequate level of protection, or on one of the regulator's permits or SCC routes, and UAE PDPL Art. 22 requires an adequate level or the subject's consent. ${t.mentionsTransfers ? "The notice discloses transfer abroad." : "The notice discloses no transfer abroad."} ${transferTools ? "A transfer basis is named." : "No transfer basis is named."}`,
    t.mentionsTransfers && transferTools
      ? "Keep the adequacy or permit analysis current; the Saudi regulations require it before the transfer, not after."
      : "Name the Art. 29 basis for each transfer abroad in the notice, or obtain the consent the UAE regime requires.",
    [
      t.mentionsTransfers ? "Transfer disclosed" : "No transfer disclosed",
      transferTools ? "Basis named" : "No basis named",
    ],
    "medium",
  );

  out["GCC-MARKETING"] = ev(
    t.mentionsMarketingOptout ? "pass" : "warn",
    `Saudi PDPL Art. 47 makes direct marketing by every means subject to the data subject's consent and gives an unconditional right to stop it. ${t.mentionsMarketingOptout ? "An objection or opt-out route for marketing is referenced." : "No marketing objection route was found."}`,
    t.mentionsMarketingOptout
      ? "Keep the opt-out effective across every channel the controller uses, including the ones a crawl cannot see."
      : "Publish a direct-marketing objection route that works by reply, as the Gulf regimes contemplate, and honour it without requiring an account.",
    [
      t.mentionsMarketingOptout
        ? "Objection route referenced"
        : "No objection route found",
    ],
    "low",
  );

  out["NG-DPO"] = ev(
    officer ? "pass" : "warn",
    `NDPA s. 4 and the GAID 2025 directive require a designated data protection officer with a published contact route for controllers above the threshold. ${officer ? "An officer route is referenced." : "No officer route was found."}`,
    officer
      ? "Keep the route published; the NDPC issues compliance notices in bulk and an unreachable officer is answered with escalation."
      : "Designate the officer the GAID directive requires and publish the contact route in the privacy notice.",
    [officer ? "Officer route referenced" : "No officer route referenced"],
    "low",
  );

  out["NG-MARKETING"] = ev(
    t.mentionsMarketingOptout ? "pass" : "warn",
    `NDPA s. 44 gives a data subject the right to object to processing for direct marketing, and the objection must be given effect. ${t.mentionsMarketingOptout ? "An objection route is referenced." : "No objection route was found."}`,
    t.mentionsMarketingOptout
      ? "Keep the objection effective on every list the controller or its processors hold."
      : "Add a direct-marketing objection route to the notice and make it effective across every list without delay.",
    [
      t.mentionsMarketingOptout
        ? "Objection route referenced"
        : "No objection route found",
    ],
    "low",
  );

  out["MX-NOTICE"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : t.mentionsAccess && t.mentionsErasure && t.mentionsCorrection
        ? "pass"
        : "warn",
    `LFPDPPP Arts. 15-16 require the aviso de privacidad integral to state the identity of the controller, the purposes, the transfers, and the ARCO rights with their exercise route, in the same language as the collection. ${policy} Detected: access ${t.mentionsAccess ? "yes" : "no"}, correction ${t.mentionsCorrection ? "yes" : "no"}, erasure ${t.mentionsErasure ? "yes" : "no"}.`,
    t.privacyPolicyUrl
      ? "Publish the aviso simplificado alongside the integral one at the point of collection, as Art. 17 requires."
      : "Publish an aviso de privacidad integral reachable from the landing page, with the ARCO route and the language of collection.",
    [
      t.mentionsAccess ? "Access disclosed" : "Access not disclosed",
      t.mentionsErasure ? "Erasure disclosed" : "Erasure not disclosed",
    ],
    "high",
  );

  out["MX-TRANSFER"] = ev(
    t.mentionsTransfers ? "pass" : "warn",
    `LFPDPPP Arts. 36-37 require the aviso to list the transfers and the purposes of each, naming the legal exception relied on. ${t.mentionsTransfers ? "Transfers are listed." : "No transfer was listed in the notice."}`,
    t.mentionsTransfers
      ? "Keep the transfer list matched to the actual processor inventory; an incomplete list is the most common SIC finding."
      : "List every transfer in the aviso with its purpose and the Art. 37 exception, or state that no transfer occurs.",
    [t.mentionsTransfers ? "Transfers listed" : "No transfers listed"],
    "medium",
  );

  out["AR-NOTICE"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : rights && t.mentionsComplaint
        ? "pass"
        : "warn",
    `Ley 25.326 Art. 6 requires the aviso to state the data holder's identity, the purpose, the transfer, and the AAIP complaint clause, with Resolution 126/2024 restating the required content. ${policy} ${t.mentionsComplaint ? "The AAIP complaint clause is present." : "The AAIP complaint clause was not found."}`,
    t.privacyPolicyUrl
      ? "Add the verbatim AAIP complaint clause; the sanction taxonomy treats its absence as a defective aviso."
      : "Publish an aviso with the Art. 6 items and the AAIP complaint clause, reachable from the landing page.",
    [
      t.mentionsComplaint
        ? "Complaint clause present"
        : "Complaint clause absent",
      rights ? "Rights disclosed" : "Rights not disclosed",
    ],
    "medium",
  );

  out["CO-NOTICE"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : t.mentionsLegalBases && rights
        ? "pass"
        : "warn",
    `Ley 1581 Art. 9 and Decreto 1377 Art. 3 require the tratamiento notice to state the purpose, the authorized processing, the rights and the habeas data route, in the language of collection. ${policy} Detected: purposes ${t.mentionsLegalBases ? "yes" : "no"}, rights ${rights ? "yes" : "no"}.`,
    t.privacyPolicyUrl
      ? "Publish the privacy policy linked from the collection form itself, as Decreto 1377 requires, not only in the footer."
      : "Publish a tratamiento notice with the Decreto 1377 items at the point of collection.",
    [
      t.mentionsLegalBases ? "Purposes referenced" : "No purposes found",
      rights ? "Rights disclosed" : "Rights not disclosed",
    ],
    "medium",
  );

  out["LGPD-A18"] = ev(
    !t.privacyPolicyUrl
      ? "fail"
      : t.mentionsAccess && t.mentionsErasure && t.mentionsCorrection
        ? "pass"
        : "warn",
    `LGPD Art. 18 enumerates the confirmation of processing, access, correction, anonymisation or deletion, portability and the information about sharing. ${t.mentionsAccess ? "Access is disclosed." : "Access is not disclosed."} ${t.mentionsErasure ? "Erasure is disclosed." : "Erasure is not disclosed."} ${t.mentionsCorrection ? "Correction is disclosed." : "Correction is not disclosed."}`,
    t.mentionsAccess && t.mentionsErasure && t.mentionsCorrection
      ? "Keep the Art. 18(9) answer inside the simplified format the ANPD expects, and log each request."
      : "List the Art. 18 rights with the encarregado's channel, and answer in the consolidated form Art. 18(9) prescribes.",
    [
      t.mentionsAccess ? "Access disclosed" : "Access not disclosed",
      t.mentionsErasure ? "Erasure disclosed" : "Erasure not disclosed",
    ],
    "medium",
  );

  return out;
}

export function evalA11y(a: A11yObservation): EvalMap {
  const out: EvalMap = {};
  const m = a.markers;

  const pass =
    (m.formControls === 0 || m.unlabelledControls === 0) &&
    (m.imagesTotal === 0 || m.imagesWithoutAlt === 0);
  const wcagNote = `Static markers measured: language ${m.hasLang ? m.langValue : "absent"}, title ${m.hasTitle ? "present" : "absent"}, images ${m.imagesTotal} with ${m.imagesWithoutAlt} lacking alt text, form controls ${m.formControls} with ${m.unlabelledControls} lacking a programmatic label, heading level skips ${m.headingsSkips}, landmarks ${m.hasMainLandmark ? "main present" : "no main"}/${m.hasNavLandmark ? "nav present" : "no nav"}, skip link ${m.hasSkipLink ? "present" : "absent"}, zoom ${m.zoomDisabled ? "disabled by viewport meta" : "not disabled"}, focus ring removal ${m.focusOutlineRemoved ? "detected" : "not detected"}, positive tabindex ${m.positiveTabindex}.`;

  out["EAA-LANG"] = ev(
    m.hasLang ? "pass" : "fail",
    `WCAG 2.1 AA 3.1.1 requires the human language of each page to be programmatically determinable. ${m.hasLang ? `The root element declares lang="${m.langValue}".` : "No lang attribute was found on the root element."}`,
    m.hasLang
      ? "Keep the declaration accurate on every page, including translated ones."
      : 'Add <html lang="en"> (or the correct ISO 639-1 code) to the document root. Screen readers select a voice from this attribute; without it the page is read in the wrong language.',
    [m.hasLang ? `lang="${m.langValue}"` : "lang attribute absent"],
  );

  out["EAA-TITLE"] = ev(
    m.hasTitle ? "pass" : "fail",
    `WCAG 2.1 AA 2.4.2 requires a descriptive page title. ${m.hasTitle ? `Title: "${m.titleValue}"` : "No <title> element was found."}`,
    m.hasTitle
      ? "Keep titles unique per page and put the page's purpose first."
      : "Add a unique, descriptive <title> for each page.",
    [m.titleValue ?? "No title"],
  );

  out["EAA-ALT"] = ev(
    m.imagesTotal === 0
      ? "unknown"
      : m.imagesWithoutAlt === 0
        ? "pass"
        : "fail",
    `WCAG 2.1 AA 1.1.1 requires a text alternative for every non-text content. ${m.imagesWithoutAlt} of ${m.imagesTotal} images have no alt attribute and are not marked decorative.`,
    m.imagesWithoutAlt === 0
      ? "Periodically re-test after content changes; CMS editors routinely publish images without alt text."
      : 'Add alt to each informative image describing its function in context. For purely decorative images use alt="" with role="presentation", which is different from omitting the attribute.',
    [`${m.imagesWithoutAlt}/${m.imagesTotal} images without alt`],
  );

  out["EAA-LABEL"] = ev(
    m.formControls === 0
      ? "unknown"
      : m.unlabelledControls === 0
        ? "pass"
        : "fail",
    `WCAG 2.1 AA 1.3.1, 3.3.2 and 4.1.2 require that each input has a programmatically associated name. ${m.unlabelledControls} of ${m.formControls} controls have no label element, aria-label, aria-labelledby or title.`,
    m.unlabelledControls === 0
      ? "Preserve the association through any form redesign; placeholder text is not a label."
      : "Associate a <label for> with every control. A placeholder disappears on input and fails 3.3.2, and it is the single most common cause of this failure.",
    [`${m.unlabelledControls}/${m.formControls} unlabelled controls`],
  );

  out["EAA-HEADINGS"] = ev(
    m.headingsSkips === 0 ? "pass" : "fail",
    `WCAG 2.1 AA 1.3.1 requires headings to reflect the document structure. ${m.headingsSkips} level skip(s) detected${m.headingOutline.length ? `. Outline begins: ${m.headingOutline.slice(0, 5).join(" | ")}` : "."}`,
    m.headingsSkips === 0
      ? "Maintain the outline as content changes."
      : "Remove the skipped levels so each heading follows its parent, and do not select a heading level for its visual size.",
    [m.headingOutline.slice(0, 8).join(" | ") || "No headings found"],
  );

  out["EAA-LANDMARK"] = ev(
    m.hasMainLandmark ? "pass" : "fail",
    `WCAG 2.1 AA 1.3.1 requires that content structure be programmatically determinable through landmarks. ${m.hasMainLandmark ? "A main landmark is present." : "No <main> or role=main was found."} ${m.hasNavLandmark ? "Navigation landmark present." : "No navigation landmark."}`,
    m.hasMainLandmark
      ? "Keep exactly one main landmark per page."
      : 'Wrap the primary content in <main id="main"> and add <nav> around the primary navigation, so a screen reader user can jump straight to content.',
    [
      m.hasMainLandmark ? "main present" : "main absent",
      m.hasNavLandmark ? "nav present" : "nav absent",
    ],
  );

  out["EAA-SKIP"] = ev(
    m.hasSkipLink ? "pass" : "fail",
    `WCAG 2.1 AA 2.4.1 requires a mechanism to bypass blocks of content repeated on every page. ${m.hasSkipLink ? "A skip link was detected." : "No skip link was found."}`,
    m.hasSkipLink
      ? "Keep the link as the first focusable element on the page."
      : "Add a visually-hidden-until-focused link at the top of the document that moves focus to #main. This is the single highest-value keyboard fix on a navigation-heavy site.",
    [m.hasSkipLink ? "Skip link present" : "No skip link"],
  );

  out["EAA-ZOOM"] = ev(
    m.zoomDisabled ? "fail" : "pass",
    `WCAG 2.1 AA 1.4.4 and 1.4.10 require content to be usable at 200% text resize and at 320 CSS pixels without two-dimensional scrolling. ${m.zoomDisabled ? "The viewport meta disables pinch zoom or caps the maximum scale, which blocks a user with low vision from enlarging the page. This is a failure of 1.4.4 and is treated by regulators as a deliberate obstruction." : "The viewport declaration permits zoom."}`,
    m.zoomDisabled
      ? "Remove user-scalable=no and maximum-scale from the viewport meta. There is no permitted exception; the only legitimate reason to do this is to block double-tap zoom on a map, which should be handled per component instead."
      : "Keep the declaration free of zoom restrictions.",
    [m.zoomDisabled ? "Zoom disabled by viewport meta" : "Zoom permitted"],
  );

  out["EAA-FOCUS"] = ev(
    m.focusOutlineRemoved ? "fail" : "pass",
    `WCAG 2.1 AA 2.4.7 requires a visible mode of operation for keyboard focus. ${m.focusOutlineRemoved ? "Author CSS was found that sets outline:none on :focus without supplying a replacement indicator, which makes keyboard navigation unusable." : "No author rule suppressing the focus outline was found in the inline styles."}`,
    m.focusOutlineRemoved
      ? "Restore a focus indicator. Use :focus-visible with a 2px outline and a 2px offset so the indicator is visible against adjacent colour at 3:1, which also satisfies SC 1.4.11 and the 2.2 SC 2.4.13 area target."
      : "Do not add outline:none to :focus rules in any component.",
    [
      m.focusOutlineRemoved
        ? "outline:none on :focus detected"
        : "No suppression detected",
    ],
  );

  out["EAA-TABINDEX"] = ev(
    m.positiveTabindex === 0 ? "pass" : "fail",
    `WCAG 2.1 AA 2.4.3 requires a logical focus order. ${m.positiveTabindex} element(s) carry a positive tabindex, which inverts the document order and is almost never intentional.`,
    m.positiveTabindex === 0
      ? "Keep tabindex limited to 0 and -1."
      : "Remove every positive tabindex. Reorder the DOM instead; a positive value costs more to maintain than it gives in control.",
    [`${m.positiveTabindex} positive tabindex values`],
  );

  out["EAA-LINKTEXT"] = ev(
    m.ambiguousLinkText > 0 ? "warn" : "pass",
    `WCAG 2.1 AA 2.4.4 requires the purpose of a link to be determinable from the link text alone, or from the link together with its programmatically determined context. ${m.ambiguousLinkText} link(s) use text such as "click here", "more" or "read more" out of context.`,
    m.ambiguousLinkText
      ? "Replace the label with text naming the destination, so the link reads 'Download the accessibility statement' rather than 'click here'."
      : "Keep link text specific as content grows.",
    [`${m.ambiguousLinkText} ambiguous link labels`],
    "medium",
  );

  out["EAA-REDUCED"] = ev(
    m.reducedMotionAware ? "pass" : m.ariaLiveRegions >= 0 ? "warn" : "unknown",
    `WCAG 2.2 SC 2.2.2 requires that moving, blinking, scrolling or auto-updating content lasting more than five seconds can be paused, stopped or hidden; SC 2.3.3 (AAA) addresses motion animation triggered by interaction. ${m.reducedMotionAware ? "The stylesheets reference prefers-reduced-motion, so the site already honours the user preference." : "No prefers-reduced-motion rule was found."}`,
    m.reducedMotionAware
      ? "Extend the rule to every animation, including the consent banner entrance animation."
      : "Add a @media (prefers-reduced-motion: reduce) block that removes transforms and transitions, and ensure any auto-updating region has a pause control.",
    [
      m.reducedMotionAware
        ? "prefers-reduced-motion present"
        : "No reduced-motion rule",
    ],
    "medium",
  );

  out["EAA-CAPTIONS"] = ev(
    m.videosWithoutCaptions === 0 ? "pass" : "fail",
    `WCAG 2.1 AA 1.2.2 requires captions for pre-recorded audio in video. ${m.videosWithoutCaptions} video element(s) load a source without a captions or subtitles track.`,
    m.videosWithoutCaptions === 0
      ? "Require captions as part of the publishing workflow."
      : 'Add <track kind="captions"> to every video, with WebVTT files reviewed for accuracy, not machine output alone.',
    [`${m.videosWithoutCaptions} videos without captions`],
  );

  out["EAA-FORMAUTOCOMP"] = ev(
    m.formControls === 0
      ? "unknown"
      : m.autocompleteAttributes > 0
        ? "pass"
        : "warn",
    `WCAG 2.1 AA 1.3.5 requires that the purpose of inputs collecting information about the user can be programmatically determined, so browsers can autofill. ${m.autocompleteAttributes} control(s) carry an autocomplete token.`,
    m.autocompleteAttributes > 0
      ? "Extend the tokens to every personal-data field."
      : "Add autocomplete tokens such as name, email, tel, street-address and postal-code to the relevant inputs.",
    [`${m.autocompleteAttributes} autocomplete tokens`],
    "medium",
  );

  out["EAA-ERRORS"] = ev(
    m.errorIdentification > 0
      ? "pass"
      : m.formControls > 0
        ? "warn"
        : "unknown",
    `WCAG 2.1 AA 3.3.1 requires that an input error be automatically detected and described to the user in text. ${m.errorIdentification} error-indicating construct(s) were found.`,
    m.errorIdentification > 0
      ? "Keep error text adjacent to the field and announced through an aria-live region."
      : "Add server- and client-side error messages in text, associated with the field through aria-describedby and role=alert, and never signal an error by colour alone.",
    [`${m.errorIdentification} error indicators`],
    "medium",
  );

  const statement = a.accessibilityStatement;
  out["EAA-STATEMENT"] = ev(
    statement.present && statement.mentionsWcag
      ? "pass"
      : statement.present
        ? "warn"
        : "fail",
    `Article 14 EAA and the EN 301 549 conformance framework expect a published accessibility statement for services in scope, including the conformance status, the known limitations, the enforcement procedure and a contact route. ${statement.present ? `A statement was found at ${statement.url ?? "an inline location"}${statement.mentionsWcag ? " referencing a recognised standard" : ", but no recognised standard is named"}.` : "No accessibility statement was found."}`,
    statement.present && statement.mentionsWcag
      ? "Review the statement at each release so the conformance claim stays accurate; an inaccurate claim is a worse position than an honest limitation."
      : "Publish an accessibility statement naming WCAG 2.1 AA and EN 301 549 as the target, listing known non-conformances, giving a response time for accommodation requests, and pointing to the enforcement body.",
    [statement.url ?? "No statement found"],
  );

  out["EAA-CONTRAST"] = ev(
    "unknown",
    `WCAG 2.1 AA 1.4.3 requires 4.5:1 for body text and 3:1 for large text (18pt, or 14pt bold), and 1.4.11 requires 3:1 for the visual information that identifies a UI component and its state. ${m.imagesTotal} image(s) render, and text drawn over an image or set from a stylesheet cannot be contrast-checked from a static fetch.`,
    "Measure with a contrast checker in the rendered page, sampling every text token against the surface it actually sits on - including the elevated glass panels, where a token that passes on the page background can fall below 4.5:1.",
    ["Structural limitation - requires rendered measurement"],
    "low",
  );

  out["EAA-TARGET"] = ev(
    m.targetSizeRisky > 0 ? "warn" : "unknown",
    `WCAG 2.2 AA 2.5.8 requires a target of at least 24 by 24 CSS pixels, subject to the spacing, equivalent, inline, user-agent and essential exceptions; 44 by 44 is the AAA aim under 2.5.5. ${m.targetSizeRisky} control(s) declare an explicit inline box smaller than 24px.`,
    "Set interactive controls to a minimum of 44 by 44 CSS pixels for touch, or rely on the spacing exception only where a 24px-diameter circle centred on the target does not intersect another target.",
    [`${m.targetSizeRisky} candidate undersized targets`],
    "low",
  );

  out["EAA-MARK"] = ev(
    "unknown",
    "Whether the service falls within the scope of Directive (EU) 2019/882 depends on its category and on the transposition in the member state of establishment, and on any disproportionate-burden assessment the controller has made.",
    "Record the scope determination and the disproportionate-burden reasoning in writing. Both are the first documents a market surveillance authority requests.",
    ["Document obligation"],
    "low",
  );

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

  // The measured half of the family. The static markers above read the
  // markup; this reads the rendered page in a real browser, and a verdict
  // the markup could only guess at is one the reader can reproduce. Where
  // the two disagree, the measurement is what a visitor's browser actually
  // met — the same precedence the consent probe has over the static read.
  const axe = a.axe;
  const axeVerdict: Verdict = !axe?.ran
    ? "unknown"
    : axe.violations.length === 0
      ? "pass"
      : axe.violations.some(
            (v) => v.impact === "critical" || v.impact === "serious",
          )
        ? "fail"
        : "warn";
  out["EAA-AXE"] = ev(
    axeVerdict,
    `Measured by axe-core in a real browser against the rendered page, not read from the markup. ${
      axe?.ran
        ? axe.violations.length > 0
          ? `${axe.violations.length} violation(s) across ${new Set(axe.violations.map((v) => v.rule)).size} rule(s): ${axe.violations
              .slice(0, 5)
              .map(
                (v) =>
                  `${v.rule}${v.criterion ? ` (${v.criterion})` : ""} ×${v.nodes}`,
              )
              .join(", ")}${axe.violations.length > 5 ? " and others" : ""}.`
          : "No violations — the rendered page passed every automated WCAG 2.2 AA check axe-core runs."
        : "The scan did not run on this audit, so the rendered page was not measured — an absence of evidence, not a clean result."
    }`,
    axeVerdict === "pass"
      ? "Re-run after each release; the checks are cheap and the regressions are silent."
      : "Fix the critical and serious violations first; each row names the rule, the criterion and the elements involved. Where a static marker and this measurement disagree, the measurement is what a visitor's browser actually met.",
    [
      ...(axe?.ran
        ? axe.violations
            .slice(0, 10)
            .map(
              (v) =>
                `${v.rule}${v.criterion ? ` — WCAG ${v.criterion}` : ""} — ${v.impact ?? "minor"} — ${v.nodes} element(s)${v.target ? ` — ${v.target.slice(0, 60)}` : ""}`,
            )
        : ["The scan did not run on this audit"]),
    ],
    axe?.ran ? "high" : "low",
  );

  return out;
}

export function evalDarkPatterns(d: DarkPatternObservation): EvalMap {
  const out: EvalMap = {};
  const hits = [
    d.confirmshaming.length
      ? `${d.confirmshaming.length} confirmshaming instance(s): ${d.confirmshaming.slice(0, 3).join(" | ")}`
      : null,
    d.misleadingHierarchy.length
      ? `${d.misleadingHierarchy.length} misdirected primary-action instance(s)`
      : null,
    d.preselection.length
      ? `${d.preselection.length} preselected consent option(s)`
      : null,
    d.hiddenInformation.length
      ? `${d.hiddenInformation.length} hidden mandatory link(s)`
      : null,
    d.visualInterference.length
      ? `${d.visualInterference.length} attention-capture construct(s)`
      : null,
    d.roachMotel.length
      ? `${d.roachMotel.length} asymmetric withdrawal construct(s)`
      : null,
    d.forcedAction.length
      ? `${d.forcedAction.length} forced-continuity construct(s)`
      : null,
    d.urgentLanguage.length
      ? `${d.urgentLanguage.length} urgency phrase(s)`
      : null,
    d.disguisedAds.length
      ? `${d.disguisedAds.length} advertisement-labelling instance(s)`
      : null,
  ].filter((x): x is string => Boolean(x));

  const severityVerdict: Verdict =
    d.confirmshaming.length +
      d.misleadingHierarchy.length +
      d.preselection.length +
      d.hiddenInformation.length >
    0
      ? "fail"
      : hits.length
        ? "warn"
        : "pass";

  out["DSA-A25"] = ev(
    severityVerdict,
    `Art. 25(1) DSA prohibits the design of online interfaces that materially distorts or impairs the ability of recipients to make free and informed decisions, including in two ways: by presenting choices in a way that exploits attention or errors, and by prompting the user to make a particular choice through the pop-up's design, wording or placement. ${hits.length ? `Observed: ${hits.join("; ")}.` : "No prohibited design construct was detected in the crawled interface."}`,
    severityVerdict === "pass"
      ? "Re-run this check after every interface change; the Commission's guidelines on dark patterns treat pre-selection and confirmshaming as the highest-frequency violations."
      : "Remove the constructs listed above. Specifically: make decline a first-class control with equal prominence, remove pre-ticked consent boxes (which the CJEU also held invalid in Planet49), do not style the decline label as a taunt, and keep mandatory legal links visible.",
    hits.length ? hits : ["No dark-pattern constructs detected"],
  );

  out["DSA-A25P"] = ev(
    d.confirmshaming.length +
      d.preselection.length +
      d.misleadingHierarchy.length >
      0
      ? "fail"
      : "pass",
    `Art. 25(1)(a) targets deception exploiting attention or errors; Art. 25(1)(b) targets prompt design that nudges toward a particular choice. ${d.confirmshaming.length ? `Confirmshaming: ${d.confirmshaming.slice(0, 2).join(" | ")}.` : "No confirmshaming detected."} ${d.preselection.length ? `Preselection detected in ${d.preselection.length} control(s).` : "No preselection detected."}`,
    "Rewrite any decline label that implies the user is foolish for choosing it, and remove every default-checked box that is not strictly necessary for the transaction the user requested.",
    hits.length ? hits : ["No prohibited nudge detected"],
  );

  out["FTC-PATTERNS"] = ev(
    d.confirmshaming.length + d.preselection.length + d.urgentLanguage.length >
      0
      ? "fail"
      : "pass",
    `The FTC's Dark Patterns Report (May 2022) and the Rule on Unfair or Deceptive Fees treat confirmshaming, forced continuity, disguise of advertising and false urgency as unfair or deceptive practices. ${hits.length ? `Observed: ${hits.join("; ")}.` : "No such construct detected."}`,
    "Remove false urgency and confirmshaming. If a deadline is real, state it factually; if it is not, the pattern is deception under § 45(a).",
    hits.length ? hits : ["No deceptive pattern detected"],
  );

  out["DSA-A24"] = ev(
    d.disguisedAds.length > 0 ? "warn" : "pass",
    `Art. 24(1) requires advertising on the interface to be presented clearly and unambiguously, indicating on whose behalf it is presented, and Art. 24(3) requires the natural or legal person on whose behalf the advertisement is presented to be identifiable. ${d.disguisedAds.length ? `Advertising labels were detected in ${d.disguisedAds.length} place(s).` : "No advertisement labelling was detected. This is only a failure if advertising is in fact present."}`,
    "Label every advertisement unambiguously and keep a record identifying the advertiser, which the platform must retain for six months under Art. 24(4).",
    d.disguisedAds
      .slice(0, 5)
      .concat(["Assessment requires confirmation that advertising is present"]),
    d.disguisedAds.length ? "high" : "medium",
  );

  void d.hiddenInformation;
  return out;
}

export function evalAiAct(a: AiActObservation): EvalMap {
  const out: EvalMap = {};
  const surfaceSummary = a.aiSurfaces.length
    ? a.aiSurfaces
        .map(
          (s) => `${s.kind}${s.vendor ? ` (${s.vendor})` : ""}: ${s.evidence}`,
        )
        .join("; ")
    : "No AI surface was detected in the crawled client-side inventory.";

  out["AI-A50-1"] = ev(
    a.aiSurfaces.length === 0
      ? "unknown"
      : a.disclosurePresent
        ? "pass"
        : "fail",
    `Art. 50(1) AI Act requires providers of AI systems intended to interact directly with natural persons to design and develop them so that the persons concerned are informed that they are interacting with an AI system, unless that is obvious from the circumstances and the context of use. ${surfaceSummary} ${a.disclosurePresent ? `Disclosure language detected: ${a.disclosureEvidence.slice(0, 3).join(" | ")}.` : "No disclosure language was found."}`,
    a.disclosurePresent
      ? "Keep the disclosure on the first interaction rather than buried in a policy page, and make it specific about the system's capabilities and limits."
      : "Add a plain statement at the point of interaction that the visitor is talking to an AI system, what it can and cannot do, and how to reach a human. Place it in the interface, not in the privacy notice: Art. 50 is an interface obligation with extraterritorial reach under Art. 2(1)(c).",
    a.aiSurfaces.slice(0, 8).map((s) => `${s.kind}: ${s.evidence}`),
  );

  out["AI-A50-2"] = ev(
    a.syntheticMediaMarkers.length === 0
      ? "unknown"
      : a.deepfakeLabelling
        ? "pass"
        : "fail",
    `Art. 50(2) requires providers of AI systems generating synthetic audio, image, video or text to mark the outputs in a machine-readable format and as detectably artificially generated or manipulated, with effect from 2 August 2026. ${a.syntheticMediaMarkers.length ? `Synthetic-media markers detected: ${a.syntheticMediaMarkers.slice(0, 5).join(" | ")}.` : "No synthetic media marker was detected."}`,
    a.syntheticMediaMarkers.length === 0
      ? "If the site later publishes AI-generated imagery or voice, apply provenance marking such as C2PA credentials at the point of generation."
      : a.deepfakeLabelling
        ? "Ensure the machine-readable marking survives compression and CDN processing."
        : "Mark every synthetic output visibly and machine-readably. Visible labelling for deepfakes is Art. 50(4) and is separate from the technical marking duty in Art. 50(2).",
    a.syntheticMediaMarkers.slice(0, 5),
  );

  out["AI-A50-3"] = ev(
    a.syntheticMediaMarkers.length === 0
      ? "unknown"
      : a.deepfakeLabelling
        ? "pass"
        : "warn",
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

  // The PRC labelling duty attaches to the same synthetic-media evidence the
  // Art. 50 controls read, but it is a visible-marking duty with its own
  // national standard, so it fails where the EU marking control only warns.
  out["CN-AIGC-LABEL"] = ev(
    a.syntheticMediaMarkers.length === 0
      ? "pass"
      : a.deepfakeLabelling
        ? "pass"
        : "fail",
    `The CAC Measures for Labelling AI-Generated Synthetic Content, effective 1 September 2025 with national standard GB 45438-2025, require both a visible label reading 人工智能生成 (AI-generated) and a metadata label on every AI-generated text, image, audio and video item distributed in the PRC. ${a.syntheticMediaMarkers.length ? `Synthetic-media markers detected: ${a.syntheticMediaMarkers.slice(0, 5).join(" | ")}.` : "No synthetic media was detected in the crawl, so no labelling duty attaches on this evidence."}`,
    a.syntheticMediaMarkers.length === 0
      ? "Where AI-generated content is later published to a PRC-facing surface, apply both labels at the point of distribution; the CAC campaign against unlabelled content is run per item."
      : a.deepfakeLabelling
        ? "Keep the metadata label intact through CDN and compression processing; the visible label alone does not satisfy the standard."
        : "Apply the visible 人工智能生成 label and the GB 45438-2025 metadata label to every synthetic item; the CAC enforces per item, not per site.",
    a.syntheticMediaMarkers.slice(0, 5),
    "medium",
  );

  return out;
}

export function evalImpressum(i: ImpressumObservation): EvalMap {
  const out: EvalMap = {};
  const missing: string[] = [];
  if (!i.hasCompanyName)
    missing.push("the legal name and legal form of the provider");
  if (!i.hasPostalAddress) missing.push("a postal address");
  if (!i.hasPhone)
    missing.push("a telephone number or an equivalent immediate contact route");
  if (!i.hasEmail) missing.push("an electronic mail address");
  if (!i.hasRegisterEntry)
    missing.push(
      "the register in which the provider is entered and the registration number",
    );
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
    [
      `Email: ${i.hasEmail ? "found" : "missing"}`,
      `Telephone: ${i.hasPhone ? "found" : "missing"}`,
    ],
  );

  out["DDG-5-REGISTER"] = ev(
    i.hasRegisterEntry && i.hasVatId ? "pass" : "warn",
    `Section 5(1) Nos. 4 and 5 DDG require the register entry with the court of registry and the registration number, and - where the undertaking is subject to VAT - the VAT identification number. ${i.hasRegisterEntry ? "Register information was found." : "No register information was found."} ${i.hasVatId ? "A VAT identifier was found." : "No VAT identifier was found."}`,
    i.hasRegisterEntry && i.hasVatId
      ? "Keep the entries current through any re-registration."
      : "Add the register court, the registration number and the USt-IdNr. For a Kleingewerbe or a natural person without registration the corresponding duties do not apply, but that determination should itself be recorded.",
    [
      `Register: ${i.hasRegisterEntry ? "found" : "missing"}`,
      `VAT ID: ${i.hasVatId ? "found" : "missing"}`,
    ],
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
    [
      t.privacyPolicyUrl
        ? `Privacy notice: ${t.privacyPolicyUrl}`
        : "No privacy notice",
    ],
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

/**
 * The second wave of instruments: consumer, privacy and product-security
 * statutes beyond the original twelve. Each entry maps one control to a signal
 * the crawl actually produces - a notice, a header, a dark-pattern detector, a
 * consent state - and where the crawl structurally cannot decide, the entry is
 * an honest unknown for the manual workstream rather than an invented verdict.
 * Article references were checked against the instruments themselves; the
 * detail text says what was observed so a reviewer can re-run the call.
 */
export function evalInternational(
  t: TransparencyObservation,
  c: ConsentObservation,
  h: SecurityHeadersReport,
  d: DarkPatternObservation,
  x: InternationalExtras,
): EvalMap {
  const out: EvalMap = {};
  const notice = t.privacyPolicyUrl;

  // Transport posture stands in for the open-textured "reasonable steps" /
  // "appropriate safeguards" security duties in the CRA, PIPEDA, FADP, APPs
  // and POPIA - a crawl sees the transport guarantees and nothing deeper, and
  // the detail text says so rather than implying a full security review.
  const transportOk =
    h.https && h.hsts.present && (h.hsts.maxAge ?? 0) >= 15_552_000;
  const transport: Verdict = transportOk ? "pass" : h.https ? "warn" : "fail";
  const transportEvidence = [
    h.https ? "HTTPS in use" : "no HTTPS",
    h.hsts.present
      ? `Strict-Transport-Security: ${h.hsts.value}`
      : "Strict-Transport-Security absent",
  ];
  const transportDetail = transportOk
    ? `Transport posture meets the 180-day HSTS floor used for security controls: ${transportEvidence.join("; ")}.`
    : transport === "warn"
      ? `Transport is served over HTTPS, but HSTS is absent or shorter than 180 days, so downgrade protection is weaker than the floor: ${transportEvidence.join("; ")}.`
      : `Transport protections are missing: ${transportEvidence.join("; ")}.`;

  const accessBits = [
    t.mentionsAccess ? "access described" : "no access route found",
    t.mentionsCorrection ? "correction described" : "no correction route found",
  ].join(", ");

  // --- Cyber Resilience Act ---
  const stx = h.securityTxt;
  out["CRA-13-CVD"] = ev(
    stx.valid ? "pass" : stx.contact.length > 0 ? "warn" : "fail",
    `Art. 13(1) requires appropriate policies and procedures, and Annex I Part II point (5) requires a coordinated vulnerability disclosure policy whose contact point is reachable. The crawlable part of that duty is a published reporting channel. Observed: ${
      stx.valid
        ? `a valid security.txt at ${stx.foundAt}`
        : stx.contact.length
          ? `${stx.contact.length} security contact record(s), but no valid security.txt`
          : "no security contact and no security.txt"
    }.`,
    stx.valid
      ? "Keep the security.txt current: renew Expires before it lapses, keep Contact and Policy aligned with the real handling process, and exercise the channel before the CRA reporting dates."
      : "Publish /.well-known/security.txt with Contact, Expires and Policy fields, and stand up the coordinated vulnerability disclosure process that Art. 13(1) and Annex I Part II point (5) require - Art. 14 reporting has applied since 11 September 2026.",
    stx.foundAt
      ? [`security.txt: ${stx.foundAt}`, ...stx.contact.slice(0, 5)]
      : ["No security contact published"],
    "high",
  );
  out["CRA-13-PROT"] = ev(
    transport,
    `Art. 13(2)(a) with Annex I Part I require products with digital elements to protect against unauthorised access, including the confidentiality of data in transit. This control assesses the observable transport guarantee only: ${transportDetail}`,
    "Serve the whole product surface over HTTPS with a 180-day HSTS policy including subdomains, then run a full Annex I Part I review against the product's threat model.",
    transportEvidence,
    "high",
  );
  out["CRA-13-SUPPORT"] = ev(
    x.supportDisclosure ? "pass" : "warn",
    `Art. 13(8) requires a support period of at least five years unless a shorter one is justified, and Art. 13(19) requires the end date of that period to be given to the customer at purchase. ${x.supportDisclosure ? "The site states when support ends." : "No support-period or end-of-support statement was found in the crawled text."}`,
    "State the support period and its end date (month and year) in the product documentation and at the point of purchase.",
    x.supportDisclosure
      ? ["End-of-support statement found in crawled text"]
      : ["No support-period statement found in crawled text"],
    "medium",
  );
  Object.assign(
    out,
    manualControls({
      "CRA-14-REPORT":
        "Art. 14(3) obliges manufacturers to notify the CSIRT of an actively exploited vulnerability without undue delay - an early warning within 24 hours, a notification within 72 hours and a final report within 14 days (one month for incidents).",
    }),
  );

  // --- Unfair Commercial Practices Directive ---
  const examples = (xs: string[]) =>
    xs.slice(0, 3).map((e) => `"${e.slice(0, 90)}"`);
  out["UCPD-8-AGG"] = ev(
    d.confirmshaming.length || d.forcedAction.length ? "fail" : "pass",
    `Art. 8 prohibits harassment, undue influence and exploitation of a misfortune that materially impairs the consumer's freedom of choice, which is the standard the Commission's guidance applies to confirm-shaming and forced-action patterns. Observed: ${d.confirmshaming.length} confirm-shaming and ${d.forcedAction.length} forced-action pattern(s).`,
    "Offer the decline path with the same prominence as the accept path, and remove wording that shames or obstructs a refusal.",
    [...examples(d.confirmshaming), ...examples(d.forcedAction)],
    "high",
  );
  out["UCPD-7-OMIT"] = ev(
    d.hiddenInformation.length ? "fail" : "pass",
    `Art. 7(2) and 7(4) treat the omission of material information the consumer needs - including information about the trader's identity and about costs - as unfair when it causes or is likely to cause a transactional decision the consumer would not otherwise take. Observed: ${d.hiddenInformation.length} hidden or de-emphasised mandatory element(s).`,
    "Present material terms, mandatory costs and required links where the decision is made, at the same visual weight as the promotional copy.",
    examples(d.hiddenInformation),
    "high",
  );
  out["UCPD-5-URGENT"] = ev(
    d.urgentLanguage.length ? "fail" : "pass",
    `Art. 5(3) covers commercial practices containing false information that deceive or are likely to deceive the average consumer, which is where invented time pressure and false scarcity sit under the Commission's guidance. Observed: ${d.urgentLanguage.length} urgency or scarcity claim(s).`,
    "Remove countdowns, stock claims and deadlines that do not reflect real availability, or substantiate each claim and keep the evidence on file.",
    examples(d.urgentLanguage),
    "medium",
  );
  out["UCPD-AI13-ADS"] = ev(
    d.disguisedAds.length ? "fail" : "pass",
    `Annex I point (13) blacklists using editorial content to promote a product where the trader paid for the promotion without clearly disclosing that fact. Observed: ${d.disguisedAds.length} disclosure gap(s) where an advertisement is presented as editorial or organic content.`,
    "Label paid and affiliate placements conspicuously at the point of the message, not only on a linked disclosure page.",
    examples(d.disguisedAds),
    "medium",
  );

  // --- PIPEDA ---
  out["CA-12-OPEN"] = ev(
    notice ? "pass" : "fail",
    `Principle 8 (s. 12) requires policies and practices relating to personal information to be readily available to individuals in a form that is generally understandable, and to be specific about what an individual can expect. ${notice ? `Privacy notice found at ${notice}.` : "No privacy notice link was found on the crawled pages."}`,
    "Publish a plain-language privacy notice reachable from every page, naming the practices, purposes and contact routes an individual can expect.",
    notice
      ? [`Privacy notice: ${notice}`]
      : ["No privacy notice on the crawled pages"],
    "high",
  );
  out["CA-13-ACCESS"] = ev(
    t.mentionsAccess ? "pass" : "warn",
    `Principle 9 (s. 13) requires an individual, on request, to be informed of the existence, use and disclosure of their personal information and to be given access to it. ${t.mentionsAccess ? "A right-of-access route is described in the crawled text." : "No right-of-access route was found in the crawled text."}`,
    "Publish how an individual requests access - the form, the address, the identity-verification step and the response timeline.",
    [t.mentionsAccess ? "Access route found" : "No access route found"],
    "high",
  );
  out["CA-14-CHALLENGE"] = ev(
    t.mentionsComplaint && notice ? "pass" : "warn",
    `Principle 10 (s. 14) requires a procedure for challenging compliance and recourse to the Privacy Commissioner for individuals who remain unsatisfied. Observed: complaint procedure ${t.mentionsComplaint ? "found" : "not found"}, privacy notice ${notice ? "found" : "missing"}.`,
    "Describe the internal complaint procedure, name the Office of the Privacy Commissioner of Canada as the recourse, and give the OPC's contact details.",
    [
      t.mentionsComplaint
        ? "Complaint procedure found"
        : "No complaint procedure found",
    ],
    "medium",
  );
  out["CA-7-CONSENT"] = ev(
    !c.bannerDetected ? "unknown" : c.priorConsent ? "pass" : "fail",
    `Principle 3 (s. 7) requires meaningful consent: the knowledge and understanding that permits an individual to opt in, and consent that continues until they withdraw it. Observed banner state: ${
      c.bannerDetected
        ? `banner present, prior consent ${c.priorConsent ? "given" : "not given"}${c.preConsentTrackers.length ? `, ${c.preConsentTrackers.length} tracker(s) set before consent` : ""}`
        : "no consent banner observed, so pre-consent processing cannot be judged from the page"
    }.`,
    c.bannerDetected
      ? "Collect and document consent before any non-exempt processing, with a genuinely optional opt-in and a withdrawal path as easy as the grant."
      : "If the site sets non-essential cookies or tracks individuals, present a consent layer before processing; if it does not, record that finding in the audit trail so the unknown is closed.",
    [
      c.bannerDetected
        ? `Consent banner observed; prior consent ${c.priorConsent ? "given" : "not given"}`
        : "No consent banner observed",
    ],
    "medium",
  );
  out["CA-101-BREACH"] = ev(
    t.mentionsBreach ? "pass" : "warn",
    `Section 10.1 requires a report to the Privacy Commissioner as soon as feasible after a breach of security safeguards creating a real risk of significant harm, with notification to affected individuals and record-keeping. Observed: ${t.mentionsBreach ? "a breach section in the crawled text" : "no breach section in the crawled text"}.`,
    "Document the breach-reporting path to the OPC, the harm assessment, individual notification content and the retention record for every breach.",
    [
      t.mentionsBreach
        ? "Breach disclosure found"
        : "No breach disclosure found",
    ],
    "high",
  );
  out["CA-11-SAFE"] = ev(
    transport,
    `Principle 7 (s. 11) requires safeguards appropriate to the sensitivity of the information, including protection against loss, theft and unauthorised access. This control observes transport safeguards only: ${transportDetail}`,
    "Serve the whole surface over HTTPS with a 180-day HSTS policy, then document the wider safeguard set - access control, encryption at rest, retention limits - against the sensitivity of what is held.",
    transportEvidence,
    "high",
  );

  // --- Swiss FADP ---
  out["CH-19-INFO"] = ev(
    notice ? (t.noticePagesRead > 0 ? "pass" : "warn") : "fail",
    `Art. 19 obliges the controller to inform the data subject, in a form that is generally understandable, about the identity of the controller, the purposes and categories of processing, the recipients, the rights and the right to complain to the FDPIC. Observed: ${
      notice
        ? t.noticePagesRead > 0
          ? `notice published at ${notice} and opened by the audit`
          : `notice linked at ${notice}, but the audit could not open it`
        : "no privacy notice found"
    }.`,
    "Publish the Art. 19 information in the notice itself in generally understandable form, and keep the link reachable.",
    notice ? [`Privacy notice: ${notice}`] : ["No privacy notice found"],
    "high",
  );
  out["CH-25-ACCESS"] = ev(
    t.mentionsAccess ? "pass" : "warn",
    `Art. 25 gives the data subject the right to request information about the processing of their data free of charge and once per year, in the form generally used. Observed: ${t.mentionsAccess ? "an access route in the crawled text" : "no access route in the crawled text"}.`,
    "Publish how to exercise the right of information - the channel, the identity-verification step and the response timing.",
    [t.mentionsAccess ? "Access route found" : "No access route found"],
    "medium",
  );
  out["CH-24-BREACH"] = ev(
    t.mentionsBreach ? "pass" : "warn",
    `Art. 24(1) requires the controller to notify the FDPIC as soon as possible of breaches of data security, and the data subject where there is a high risk to their personality or fundamental rights. Observed: ${t.mentionsBreach ? "a breach section in the crawled text" : "no breach section in the crawled text"}.`,
    "Document the notification path to the FDPIC (and to data subjects for high-risk breaches) with timing, content and an internal record of every breach.",
    [
      t.mentionsBreach
        ? "Breach disclosure found"
        : "No breach disclosure found",
    ],
    "high",
  );
  out["CH-8-SEC"] = ev(
    transport,
    `Art. 8 requires technical and organisational measures appropriate to the risk, taking the state of the art and the nature of the data into account. This control observes transport measures only: ${transportDetail}`,
    "Serve the whole surface over HTTPS with a 180-day HSTS policy, then document the wider technical and organisational measures - access control, encryption, logging, deletion - against the actual risk.",
    transportEvidence,
    "medium",
  );
  out["CH-16-XBORDER"] = ev(
    t.mentionsTransfers ? "pass" : "unknown",
    `Arts. 16-17 permit disclosure abroad only where the destination state provides adequate protection or a statutory derogation applies. Observed: ${
      t.mentionsTransfers
        ? "cross-border processing is disclosed in the crawled text, so the Art. 16(2) / Art. 17 basis should be stated for each destination"
        : "no cross-border processing disclosed; whether transfers occur is not determinable from the page alone"
    }.`,
    t.mentionsTransfers
      ? "Name the destination countries, the adequacy decision or safeguard (SCCs, DPA) relied on for each, and list them in the register of processing activities."
      : "If any transfer exists - processors, analytics, hosting - disclose it and document the adequacy decision or safeguard for each destination; if none exists, close this control in the audit trail.",
    [
      t.mentionsTransfers
        ? "Cross-border processing disclosed"
        : "No cross-border processing disclosed",
    ],
    "medium",
  );
  out["CH-22-DPIA"] = ev(
    t.mentionsDpia ? "pass" : "unknown",
    `Arts. 22-23 require a data protection impact assessment before processing that may entail a high risk to the personality or fundamental rights of data subjects, and prior consultation with the FDPIC where the risk cannot be mitigated. Observed: ${
      t.mentionsDpia
        ? "a DPIA reference in the crawled text"
        : "no DPIA reference in the crawled text"
    }. Whether high-risk processing exists is a question of substance a crawl cannot answer.`,
    "Screen each processing activity against the high-risk criteria, run and document the DPIA where triggered, and consult the FDPIC where the risk remains high.",
    [t.mentionsDpia ? "DPIA reference found" : "No DPIA reference found"],
    "medium",
  );

  // --- Privacy Act 1988 (Cth) / Australian Privacy Principles ---
  out["AU-APP1-POLICY"] = ev(
    notice ? "pass" : "fail",
    `APP 1.3 requires a clearly expressed and up-to-date privacy policy, and APP 1.4 requires it to cover how individuals may access and correct their information, the kinds of information collected, and the main consequences of not providing it. ${notice ? `Privacy policy found at ${notice}.` : "No privacy policy link was found on the crawled pages."}`,
    "Publish an APP 1.4 compliant privacy policy - about the entity, the kinds of information held, how it is collected and used, disclosure, access and correction, complaints, and whether information goes overseas.",
    notice
      ? [`Privacy policy: ${notice}`]
      : ["No privacy policy on the crawled pages"],
    "high",
  );
  out["AU-APP5-NOTICE"] = ev(
    notice ? "pass" : t.piiCollectingFields.length > 0 ? "fail" : "unknown",
    `APP 5.1 requires an entity, at or before the time of collection, to take reasonable steps to notify an individual of the entity's identity and contact details, the purposes of collection, the consequences if information is not provided, to whom it is usually disclosed, and how to access and correct it. Observed: ${
      notice
        ? "a published notice that the collection flow can point to"
        : t.piiCollectingFields.length
          ? `${t.piiCollectingFields.length} collection field(s) without any published notice`
          : "no collection fields and no published notice on the crawled pages"
    }.`,
    "Put the APP 5 collection notice at the form itself (or a directly linked notice) covering identity, purpose, disclosure, consequences and the access route.",
    [
      t.piiCollectingFields.length
        ? `Collection fields: ${t.piiCollectingFields.slice(0, 8).join(", ")}`
        : "No collection fields observed",
    ],
    "high",
  );
  out["AU-APP7-MARKETING"] = ev(
    t.mentionsMarketingOptout ? "pass" : "warn",
    `APP 7.1 prohibits direct marketing by electronic communication without consent, and APP 7.8 requires a simple means of opt-out in every marketing message that is given effect within five business days. Observed: ${t.mentionsMarketingOptout ? "an unsubscribe or opt-out mechanism in the crawled text" : "no marketing opt-out mechanism in the crawled text"}.`,
    "Add a working unsubscribe link to every marketing message, honour it within five business days, and record the consent or exception relied on for each campaign.",
    [
      t.mentionsMarketingOptout
        ? "Marketing opt-out found"
        : "No marketing opt-out found",
    ],
    "medium",
  );
  out["AU-APP8-XBORDER"] = ev(
    t.mentionsTransfers ? "pass" : "warn",
    `APP 8.1 prohibits disclosing personal information to an overseas recipient unless APP 8.2 applies - the individual consents, or the recipient is bound by comparable privacy protections, or a specified exception is met. Observed: ${
      t.mentionsTransfers
        ? "overseas disclosure is disclosed in the crawled text; the APP 8.2 basis should be stated for each recipient"
        : "no overseas disclosure in the crawled text"
    }.`,
    "Name the overseas recipients or countries, and record for each whether consent or contractual/legally binding obligations supply the APP 8.2 basis.",
    [
      t.mentionsTransfers
        ? "Overseas disclosure mentioned"
        : "No overseas disclosure mentioned",
    ],
    "medium",
  );
  out["AU-APP11-SEC"] = ev(
    transport,
    `APP 11.1 requires reasonable steps to protect personal information from misuse, interference and loss, and from unauthorised access, modification or disclosure. This control observes transport protections only: ${transportDetail}`,
    "Serve the whole surface over HTTPS with a 180-day HSTS policy, then document the wider reasonable-steps set - access control, encryption at rest, destruction schedules - against the sensitivity of what is held.",
    transportEvidence,
    "high",
  );
  out["AU-APP12-ACCESS"] = ev(
    t.mentionsAccess && t.mentionsCorrection ? "pass" : "warn",
    `APP 12.3 requires an entity on request to give access to the personal information it holds, and APP 13.1 to correct information that is inaccurate, out-of-date, incomplete, irrelevant or misleading. Observed: ${accessBits}.`,
    "Publish both request channels - access under APP 12 and correction under APP 13 - with the identity step, response time (30 days) and the complaint route to the OAIC.",
    [accessBits],
    "medium",
  );
  out["AU-NDB-BREACH"] = ev(
    t.mentionsBreach ? "pass" : "warn",
    `The Notifiable Data Breaches scheme (Part IIIC) requires an entity to assess a suspected eligible data breach expeditiously and, where it qualifies, notify the OAIC and affected individuals as soon as practicable. Observed: ${t.mentionsBreach ? "a breach section in the crawled text" : "no breach section in the crawled text"}.`,
    "Document the assessment step, the eligible-data-breach test, the OAIC notification content and the individual notification statement, and keep a register of assessments.",
    [
      t.mentionsBreach
        ? "Breach disclosure found"
        : "No breach disclosure found",
    ],
    "high",
  );

  // --- POPIA ---
  out["ZA-18-NOTICE"] = ev(
    notice ? "pass" : "fail",
    `Section 18(1) requires the data subject to be made aware, before collection or as soon as reasonably practicable after it, of what is collected, the responsible party's identity and address, the purpose, whether supply is voluntary or mandatory, the consequences of failure to provide, any third-country transfer, the recipients, the rights of access, correction and objection, and the right to complain to the Information Regulator with its contact details. Observed: ${
      notice
        ? `a privacy notice at ${notice}`
        : "no privacy notice found on the crawled pages"
    }.`,
    "Publish a notice covering every s. 18(1)(a)-(h) item, and repeat it at the point of collection for each form.",
    notice
      ? [`Privacy notice: ${notice}`]
      : ["No privacy notice on the crawled pages"],
    "high",
  );
  out["ZA-18-REGULATOR"] = ev(
    t.mentionsComplaint ? "pass" : "warn",
    `Section 18(1)(h)(v) requires the notice to state the data subject's right to lodge a complaint with the Information Regulator, and that right to carry the Regulator's contact details. Observed: ${
      t.mentionsComplaint
        ? "a complaint reference in the crawled text"
        : "no complaint reference in the crawled text"
    }.`,
    "State the complaint right in the notice with the Information Regulator's current contact details, alongside the internal escalation route.",
    [
      t.mentionsComplaint
        ? "Complaint reference found"
        : "No complaint reference found",
    ],
    "medium",
  );
  out["ZA-23-ACCESS"] = ev(
    t.mentionsAccess && t.mentionsCorrection ? "pass" : "warn",
    `Section 23 gives the data subject the right to confirm free of charge whether the responsible party holds personal information about them and to request the record, and s. 24 the right to correction or deletion of inaccurate, irrelevant, excessive, out-of-date, incomplete, misleading or unlawfully collected information. Observed: ${accessBits}.`,
    "Publish both routes - confirmation and record access under s. 23, correction and deletion under s. 24 - with the identity step and the Regulator's complaint contact as recourse.",
    [accessBits],
    "high",
  );
  out["ZA-22-BREACH"] = ev(
    t.mentionsBreach ? "pass" : "warn",
    `Section 22(1)-(2) requires notification of the Information Regulator and the affected data subject, as soon as reasonably possible, where there are reasonable grounds to believe personal information has been accessed or acquired by an unauthorised person. Observed: ${t.mentionsBreach ? "a breach section in the crawled text" : "no breach section in the crawled text"}.`,
    "Document the discovery-to-notification path to the Regulator and data subjects, the delay grounds (law-enforcement needs), and the written content of the data-subject notification under s. 22(4)-(5).",
    [
      t.mentionsBreach
        ? "Breach disclosure found"
        : "No breach disclosure found",
    ],
    "high",
  );
  out["ZA-19-SEC"] = ev(
    transport,
    `Section 19 requires the responsible party to secure the integrity and confidentiality of personal information and to take reasonable measures to prevent loss of, damage to, or unauthorised access to it. This control observes transport measures only: ${transportDetail}`,
    "Serve the whole surface over HTTPS with a 180-day HSTS policy, then document the wider reasonable measures - access control, encryption, processing restrictions - that s. 19 expects.",
    transportEvidence,
    "medium",
  );
  out["ZA-55-INFO"] = ev(
    t.mentionsInfoOfficer ? "pass" : "warn",
    `Section 55 makes the head of the responsible party its Information Officer by default, and Regulation 4(1) of the POPIA Regulations adds duties: a compliance framework, a personal information impact assessment, a manual under the PAIA provisions, and internal measures for access requests. Observed: ${
      t.mentionsInfoOfficer
        ? "an Information Officer reference in the crawled text"
        : "no Information Officer reference in the crawled text"
    }.`,
    "Name the Information Officer publicly, register the role with the Information Regulator, and publish the PAIA/POPIA manual as Regulation 4(1)(c) requires.",
    [
      t.mentionsInfoOfficer
        ? "Information Officer mentioned"
        : "No Information Officer mentioned",
    ],
    "medium",
  );
  Object.assign(
    out,
    manualControls({
      "ZA-69-MARKETING":
        "Section 69 prohibits electronic direct marketing without consent, limits the approach for consent to a single request, and s. 69(4) requires every message to carry the sender's identity and an address to which a stop request may be sent.",
    }),
  );

  // --- PIPL ---
  out["CN-17-NOTICE"] = ev(
    notice ? "pass" : "fail",
    `Article 17(1) requires notification before processing: the identity and contact details of the personal information processor, the purposes and methods of processing, the categories of personal information processed, the retention period, and the procedures by which individuals exercise their rights under Art. 45 to 47 - in clear and easily understandable language. Observed: ${
      notice
        ? `a privacy notice at ${notice}`
        : "no privacy notice found on the crawled pages"
    }.`,
    "Publish every Art. 17(1) item in clear language, in Chinese where the service is offered, and repeat it at the point of collection.",
    notice
      ? [`Privacy notice: ${notice}`]
      : ["No privacy notice on the crawled pages"],
    "high",
  );
  out["CN-15-WITHDRAW"] = ev(
    t.mentionsConsentWithdrawal ? "pass" : "warn",
    `Article 15 gives individuals the right to withdraw consent, and requires the processor to provide a convenient method of withdrawal - which must be as easy as giving consent. Observed: ${
      t.mentionsConsentWithdrawal
        ? "a consent-withdrawal route in the crawled text"
        : "no consent-withdrawal route in the crawled text"
    }.`,
    "Add a withdrawal path (an in-notice toggle or a one-step form) as easy as the opt-in, and confirm withdrawal propagates to every downstream recipient.",
    [
      t.mentionsConsentWithdrawal
        ? "Withdrawal route found"
        : "No withdrawal route found",
    ],
    "medium",
  );
  out["CN-38-XBORDER"] = ev(
    t.mentionsTransfers ? "pass" : "unknown",
    `Arts. 38-39 require a lawful route for providing personal information abroad - a security assessment, certification, or the CAC standard contract - and separate consent from the individual after notice of the overseas recipient's identity, contact details, purposes, categories and methods of exercising rights. Observed: ${
      t.mentionsTransfers
        ? "cross-border processing is disclosed; the Art. 38 route and Art. 39 separate consent should be documented for each transfer"
        : "no cross-border processing disclosed; whether transfers occur is not determinable from the page alone"
    }.`,
    t.mentionsTransfers
      ? "Document which Art. 38 route applies to each transfer and capture the separate Art. 39 consent with the full recipient disclosure."
      : "If any transfer exists, route it through the applicable Art. 38 mechanism and collect separate consent with the Art. 39 disclosures; if none exists, close this control in the audit trail.",
    [
      t.mentionsTransfers
        ? "Cross-border processing disclosed"
        : "No cross-border processing disclosed",
    ],
    "medium",
  );
  out["CN-52-OFFICER"] = ev(
    t.mentionsDpo ? "pass" : "warn",
    `Article 52 requires processors handling personal information above the volume threshold set by the CAC to designate a personal information protection officer, and to publish the officer's name and contact details. Observed: ${
      t.mentionsDpo
        ? "an officer contact in the crawled text"
        : "no officer contact in the crawled text"
    }.`,
    "Designate the personal information protection officer (Art. 52), publish the name and contact route, and give the officer the Art. 53 duties over compliance and education.",
    [t.mentionsDpo ? "Officer contact found" : "No officer contact found"],
    "medium",
  );
  out["CN-45-ACCESS"] = ev(
    t.mentionsAccess ? (t.mentionsErasure ? "pass" : "warn") : "warn",
    `Arts. 44-47 give individuals the right to know and decide on processing, to request an explanation of processing rules, to copy and reproduce their information, and to correct or delete it. Observed: ${accessBits}${t.mentionsErasure ? ", erasure described" : ", no erasure route found"}.`,
    "Publish the Art. 45-47 exercise channels - access and copy, correction, deletion - with identity verification and response timing, in Chinese and in the language of the service.",
    [t.mentionsAccess ? "Access route found" : "No access route found"],
    "high",
  );
  out["CN-31-CHILDREN"] = ev(
    !x.childDirected ? "unknown" : t.mentionsChildren ? "pass" : "warn",
    `Article 31 requires separate rules for personal information of minors under fourteen: consent from the minor's guardian, and special rules from the CAC on handlers of that information. Observed: ${
      !x.childDirected
        ? "no children's surface was detected, so whether under-14 users are in scope cannot be judged from the crawl"
        : t.mentionsChildren
          ? "a children's privacy section in the crawled text"
          : "a children's surface was detected but no children's privacy information"
    }.`,
    "Where under-14 users are in scope, gate collection on guardian consent, publish the children's privacy rules, and register the special rules the CAC requires.",
    [
      x.childDirected
        ? "Children's surface detected"
        : "No children's surface detected",
    ],
    "medium",
  );

  // --- US State Consumer Privacy Acts ---
  out["US-SP-NOTICE"] = ev(
    notice ? "pass" : "fail",
    `The VCDPA (Va. Code § 59.1-578(B)) and CTDPA (Conn. Gen. Stat. § 42-518(a)) require a reasonably accessible, clear and complete privacy notice covering the categories of data, purposes, recipients, the rights and how to exercise them, and the sale/targeted-advertising disclosures. Observed: ${
      notice
        ? `a privacy notice at ${notice}`
        : "no privacy notice found on the crawled pages"
    }.`,
    "Publish a privacy notice containing every § 59.1-578(B) / § 42-518(a) element, including the categories processed, the purpose, the recipients, and each right with its exercise channel.",
    notice
      ? [`Privacy notice: ${notice}`]
      : ["No privacy notice on the crawled pages"],
    "high",
  );
  out["US-SP-APPEAL"] = ev(
    t.mentionsAppeal ? "pass" : "fail",
    `Virginia (§ 59.1-577(C)) and Connecticut (§ 42-518(d)) require a controller that refuses a consumer's request to provide the reasons and an appeal process, conspicuously available, answered within 60 days (Connecticut: 45 plus a 60-day extension), with the attorney general contacted where the appeal is denied. Observed: ${
      t.mentionsAppeal
        ? "an appeal process in the crawled text"
        : "no appeal process in the crawled text"
    }.`,
    "Add a conspicuous appeal channel to the privacy notice: how to appeal a denial, the response deadline, and the step of notifying the state attorney general when the appeal is denied.",
    [t.mentionsAppeal ? "Appeal process found" : "No appeal process found"],
    "high",
  );
  out["US-SP-UOOM"] = ev(
    t.mentionsGpc ? "pass" : "warn",
    `Colorado (C.R.S. § 6-1-1306(1)(a)(IV), § 6-1-1313 and 4 CCR 904-3 Rules 5.07-5.08) has required controllers to recognise universally accepted opt-out preference signals, such as Global Privacy Control, since 1 July 2024; Connecticut follows the same duty. Observed: ${
      t.mentionsGpc
        ? "the notice acknowledges the opt-out preference signal"
        : "no acknowledgement of opt-out preference signals in the crawled text"
    }.`,
    "Implement Sec-GPC handling: honour the signal as a valid opt-out for sale and targeted advertising on every page, without requiring an account, and say so in the notice.",
    [t.mentionsGpc ? "GPC acknowledged" : "No GPC acknowledgement"],
    "high",
  );
  out["US-SP-TARGETED"] = ev(
    t.mentionsTargetedAds || t.ccpaOptOutLink ? "pass" : "unknown",
    `Va. Code § 59.1-578(D) and Conn. Gen. Stat. § 42-518(a)(5)-(6) require a controller that sells personal data or processes it for targeted advertising to disclose that processing clearly and conspicuously and to provide a means to opt out (a link, for Connecticut). Observed: ${
      t.mentionsTargetedAds || t.ccpaOptOutLink
        ? "a sale or targeted-advertising disclosure or opt-out link"
        : "no sale or targeted-advertising disclosure - whether the controller engages in either is not determinable from the page"
    }.`,
    t.mentionsTargetedAds || t.ccpaOptOutLink
      ? "Confirm the opt-out link routes to a mechanism that effects the opt-out for both sale and targeted advertising, including for opt-out preference signals."
      : "If the site sells personal data or runs targeted advertising, add the clear and conspicuous disclosure and the opt-out link; if it does neither, record that in the audit trail to close the control.",
    [
      t.ccpaOptOutLink
        ? "Do-not-sell/share link found"
        : t.mentionsTargetedAds
          ? "Targeted-advertising disclosure found"
          : "No sale or targeted-advertising disclosure",
    ],
    "medium",
  );
  Object.assign(
    out,
    manualControls({
      "US-SP-SENSITIVE":
        "Va. Code § 59.1-578(A) prohibits processing sensitive data - including precise geolocation, health, biometric and genetic data, and data of known children - without consent (or a statutory exception).",
      "US-SP-ASSESS":
        "C.R.S. § 6-1-1309 requires documented data protection assessments before processing that presents a heightened risk of harm, such as targeted advertising, sale, and certain profiling or sensitive-data uses.",
    }),
  );

  // --- COPPA ---
  out["US-COPPA-NOTICE"] = ev(
    t.mentionsChildren ? "pass" : "fail",
    `16 C.F.R. § 312.4 requires a direct online notice and a privacy policy covering the practices of the operator with respect to children's personal information - the types collected, uses, disclosure practices, and the means by which a parent can review and delete them. Observed: ${
      t.mentionsChildren
        ? "a children's privacy reference in the crawled text"
        : "no children's privacy reference in the crawled text"
    } (the site was scoped to COPPA by a detected children's surface).`,
    "Publish the § 312.4 online notice and privacy policy at the children's section: what is collected from children, how it is used, to whom it is disclosed, and how a parent reviews, deletes or refuses further collection.",
    [
      t.mentionsChildren
        ? "Children's privacy reference found"
        : "No children's privacy reference found",
    ],
    "high",
  );
  out["US-COPPA-REVIEW"] = ev(
    !t.mentionsChildren ? "fail" : t.mentionsErasure ? "pass" : "warn",
    `16 C.F.R. § 312.6 gives a parent the right to review the personal information collected from their child, to refuse further collection or use, and to direct its deletion. Observed: ${
      t.mentionsChildren
        ? t.mentionsErasure
          ? "both a children's section and a deletion route"
          : "a children's section, but no deletion route"
        : "no children's section to carry the parental rights"
    }.`,
    "Add a parent-facing review and delete channel - identity verification against § 312.6(b) standards, the review, the refusal of further collection, and the deletion - and describe it in the children's notice.",
    [t.mentionsErasure ? "Deletion route found" : "No deletion route found"],
    "medium",
  );
  out["US-COPPA-RETENTION"] = ev(
    t.mentionsChildren && t.mentionsRetention ? "pass" : "warn",
    `16 C.F.R. § 312.10 requires a written, reasonably accessible children's information retention policy - a child's personal information may be retained only as long as reasonably necessary for the purpose collected, and then deleted securely. Observed: ${
      t.mentionsChildren && t.mentionsRetention
        ? "a children's section with a retention statement"
        : t.mentionsChildren
          ? "a children's section without a retention statement"
          : "no children's section"
    }.`,
    "Write the children's retention policy: the purpose, the retention period, secure deletion at expiry, and a reference to it from the children's notice.",
    [
      t.mentionsRetention
        ? "Retention statement found"
        : "No retention statement found",
    ],
    "medium",
  );
  Object.assign(
    out,
    manualControls({
      "US-COPPA-CONSENT":
        "16 C.F.R. § 312.5 requires verifiable parental consent before collecting, using or disclosing personal information from a child - the consent mechanism and its verification are interactive and must be tested by hand.",
      "US-COPPA-FIELD":
        "16 C.F.R. § 312.7 prohibits conditioning a child's participation on disclosure of more personal information than is reasonably necessary for the activity - whether an activity needs each field is a product judgement.",
    }),
  );

  // --- VPPA ---
  const gated = c.bannerDetected && c.priorConsent;
  out["US-VPPA-DISC"] = ev(
    x.videoEmbeds === 0
      ? "na"
      : x.trackerCount > 0 && !gated
        ? "fail"
        : x.trackerCount > 0
          ? "warn"
          : "pass",
    `18 U.S.C. § 2710(b)(1) forbids a video tape service provider from knowingly disclosing personally identifiable information concerning any consumer, which courts have applied to embedded video players that transmit viewing activity alongside trackers. Observed: ${
      x.videoEmbeds === 0
        ? "no third-party video player on the crawl, so no disclosure channel exists here"
        : `${x.videoEmbeds} page(s) embed a third-party video player with ${x.trackerCount} third-party tracker(s) present, ${gated ? "behind a consent gate that records prior consent" : "and no consent gate recorded prior consent"}`
    }.`,
    x.videoEmbeds === 0
      ? "No action needed for this control on this crawl; re-run it if video players are added."
      : gated
        ? "Confirm the consent the player relies on is informed written consent under § 2710(b)(2)(B), obtained before the player loads, and scope it to each disclosure."
        : "Do not load the third-party player or any tracker before consent: gate the embed behind a consent layer, or switch to a no-cookie embed so viewing activity is not transmitted to third parties.",
    [
      `Video embeds: ${x.videoEmbeds}`,
      `Third-party trackers: ${x.trackerCount}`,
      c.bannerDetected
        ? `Consent banner observed; prior consent ${c.priorConsent ? "given" : "not given"}`
        : "No consent banner",
    ],
    "high",
  );
  Object.assign(
    out,
    manualControls({
      "US-VPPA-CONSENT":
        "18 U.S.C. § 2710(b)(2)(B) requires informed written consent, obtained in a manner reasonably calculated to inform, before each disclosure of viewing activity - the form, timing and scope of that consent are interactive facts.",
      "US-VPPA-RETAIN":
        "18 U.S.C. § 2710(e) requires personally identifiable information to be destroyed as soon as practicable and no later than one year after it is no longer necessary for the purpose collected - retention schedules live outside the site.",
    }),
  );

  return out;
}
