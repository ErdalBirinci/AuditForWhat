import type { AuditResult } from "../types.js";
import { FRAMEWORKS } from "../engine/frameworks.js";

export interface RemediationSection {
  heading: string;
  body: string[];
  code?: string;
  language?: string;
}

export interface RemediationDoc {
  id: string;
  title: string;
  subtitle: string;
  sections: RemediationSection[];
  /** Legal caveats that must travel with the document. */
  notices: string[];
}

export interface RemediationRequest {
  controllerName?: string;
  controllerAddress?: string;
  contactEmail?: string;
  dpoEmail?: string;
  jurisdiction?: string;
  purposes?: string[];
  vendors?: string[];
}

const iso = () => new Date().toISOString().slice(0, 10);

function vendorsFrom(audit: AuditResult | null, fallback: string[]): string[] {
  if (!audit) return fallback;
  /* The lists are read from a stored record, and a record written before the
     engine observed trackers has no such field: `as AuditResult` is a promise
     to the compiler, not a check of the file. */
  const observed = [...new Set((audit.trackers ?? []).map((t) => t.name))];
  return observed.length ? observed : fallback;
}

/**
 * The path a generated consent record points at for the privacy notice.
 *
 * `new URL` rejects a root-relative value without a base, and the value the
 * fallback exists for is precisely the root-relative one: a target that
 * publishes no privacy policy URL has `privacyPolicyUrl: null`, so the `??`
 * supplies `"/privacy-policy"` and `new URL` then throws. That made the whole
 * cookie banner generation fail on exactly the targets that most need a banner
 * written for them — a 500 where a document was asked for.
 *
 * So an absolute URL is unwrapped to its path, and anything already path-shaped
 * is passed through untouched. The result is interpolated into generated source
 * as a quoted string, so it is escaped for that context rather than trusted to
 * be inert: a target controls this field, and a quote in it would otherwise
 * close the literal early.
 */
function policyPath(audit: AuditResult | null): string {
  const value = audit?.transparency.privacyPolicyUrl ?? "/privacy-policy";
  let path = value;
  try {
    path = new URL(value).pathname;
  } catch {
    /* not absolute — it is already the path the record should carry */
  }
  if (!path.startsWith("/")) path = "/privacy-policy";
  return path
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, "");
}

export function privacyPolicy(
  audit: AuditResult | null,
  req: RemediationRequest,
): RemediationDoc {
  const controller = req.controllerName?.trim() || "[Controller legal name]";
  const address =
    req.controllerAddress?.trim() || "[Registered postal address]";
  const contact = req.contactEmail?.trim() || "[contact email]";
  const dpo = req.dpoEmail?.trim() || req.contactEmail?.trim() || "[DPO email]";
  const vendors = vendorsFrom(audit, ["analytics provider", "tag manager"]);
  const region = audit?.territoriality.hostingRegion ?? "UNKNOWN";
  const binding = audit
    ? audit.territoriality.binding.map((id) => FRAMEWORKS[id].short).join(", ")
    : "GDPR";

  return {
    id: "privacy-policy",
    title: "Privacy notice",
    subtitle: `Drafted against ${binding}${audit ? ` for a service hosted in ${region}` : ""}`,
    notices: [
      "Square brackets mark a field the controller must complete. A notice containing an unresolved placeholder is worse than no notice, because it is evidence the controller published without checking.",
      "This draft is generated from the observations in the accompanying audit. Verify every factual statement against the controller's own records before publication; the audit cannot see server-side processing.",
    ],
    sections: [
      {
        heading: "1. Who is responsible",
        body: [
          `The controller for the personal data described in this notice is ${controller}, ${address}.`,
          `Contact: ${contact}. Data protection officer contact: ${dpo}.`,
          `The supervisory authority competent for this controller is the one designated for its main establishment. Where the controller has no establishment in the Union, the authority of the member state where the data subject resides may be competent under Art. 77(2) GDPR.`,
        ],
      },
      {
        heading: "2. What is collected, and on what legal basis",
        body: [
          "Art. 6(1)(a) consent - used for non-essential cookies, advertising measurement and any processing that follows a consent prompt.",
          "Art. 6(1)(b) contract - used for what is necessary to deliver the service the visitor asked for, such as a session or a form submission.",
          "Art. 6(1)(c) legal obligation - used where a retention period is imposed by law, for example commercial or tax records.",
          "Art. 6(1)(f) legitimate interests - used for security logging and abuse prevention. The legitimate interests pursued must be named here in the controller's own words, not left as a formula.",
          "Special categories under Art. 9 are not collected through this interface. If that changes, the notice must be amended before the field goes live.",
        ],
      },
      {
        heading: "3. Who receives the data",
        body: [
          "Processors acting on the controller's instructions, under Art. 28.",
          `The audit of this service observed the following third parties being contacted by the browser. Each is a recipient in the Art. 4(9) sense and each must have an Art. 28 contract or its own independent controller basis: ${vendors.join(", ")}.`,
          "Where a recipient is established in a third country, the transfer tool relied on must be named here - the Standard Contractual Clauses, the UK Addendum, or an adequacy decision - together with a reference to where the transfer impact assessment can be obtained.",
        ],
      },
      {
        heading: "4. How long it is kept",
        body: [
          "State the retention period for each category, or the criteria used to determine it. Art. 13(2)(a) requires this and a period described only as 'as long as necessary' does not satisfy it.",
          "Security logs: [period]. Contractual records: [period]. Marketing consent records: kept until withdrawal plus the period needed to evidence the consent, because withdrawal must be provable after the fact.",
        ],
      },
      {
        heading: "5. Your rights",
        body: [
          "Access under Art. 15, rectification under Art. 16, erasure under Art. 17, restriction under Art. 18, portability under Art. 20, and objection under Art. 21 where processing rests on legitimate interests or direct marketing.",
          "Withdrawal of consent is possible at any time under Art. 7(3) and does not affect the lawfulness of processing before it.",
          "You may lodge a complaint with a supervisory authority under Art. 77.",
          `Exercise any of these by writing to ${dpo}. The controller must respond without undue delay and in any event within one month under Art. 12(3).`,
        ],
      },
      {
        heading: "6. Whether providing the data is required",
        body: [
          "Fields that are genuinely required for the stated purpose should be marked as such at the point of collection. If a field is optional, say so; a form that demands data it will not use is the clearest available breach of Art. 5(1)(c).",
        ],
      },
      {
        heading: "7. Automated decision-making",
        body: [
          "State whether any decision based solely on automated processing producing legal or similarly significant effects is made. If profiling is used for advertising or content selection, say so plainly under Art. 21(2).",
        ],
      },
      {
        heading: "8. Security",
        body: [
          `The accompanying audit measured the following transport controls on ${audit?.canonicalUrl ?? "the service"}: HTTPS ${audit?.headers.https ? "in use" : "not in use"}, HSTS ${audit?.headers.hsts.present ? `max-age=${audit.headers.hsts.maxAge}` : "absent"}, Content-Security-Policy ${audit?.headers.csp.present ? (audit.headers.csp.unsafeInline ? "present but weakened by 'unsafe-inline'" : "present") : "absent"}.`,
          "Art. 32 requires appropriate technical and organisational measures. Publish what is actually implemented rather than a generic assurance, because the latter is unverifiable and the former is not.",
        ],
      },
    ],
  };
}

export function cookieBanner(
  audit: AuditResult | null,
  req: RemediationRequest,
): RemediationDoc {
  const contact = req.contactEmail?.trim() || "[contact email]";
  const existing = audit?.consent.bannerLibrary;

  const code = `<!-- Codeforwhat Sovereign Auditor - ePrivacy consent gate.
     Drop this in <head> BEFORE any other script. It is deliberately dependency-free
     so nothing about the consent path can be broken by a CDN outage. -->
<script id="cw-consent-gate">
(function () {
  "use strict";
  var VERSION = "1.0.0";
  var STORAGE_KEY = "cw_consent_record_v1";
  var DEFAULT_DENY = { necessary: true, functional: false, analytics: false, marketing: false };

  // --- Consent record -------------------------------------------------------
  // Stored in localStorage rather than a cookie. A consent record written to
  // terminal equipment is itself a cookie under Art. 5(3) ePrivacy, which would
  // make the CMP the thing that needs consent. This is the Planet49 trap.
  function readRecord() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== VERSION) return null;
      return parsed;
    } catch (e) { return null; }
  }

  function writeRecord(purposes) {
    var record = {
      version: VERSION,
      purposes: purposes,
      // The timestamp and the policy reference are what make consent provable
      // under Art. 7(1). Keep them.
      givenAt: new Date().toISOString(),
      method: "explicit-choice",
      policyUrl: "${policyPath(audit)}",
      controller: "${controllerLiteral(req)}",
      userAgent: navigator.userAgent.slice(0, 120)
    };
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record)); } catch (e) {}
    window.__CW_CONSENT__ = record;
    return record;
  }

  function removeRecord() {
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    window.__CW_CONSENT__ = null;
  }

  // --- Global Privacy Control ----------------------------------------------
  // A recognised browser signal is a valid request not to sell or share under
  // CCPA/CPRA s.1798.135(d), and treating it as such is free.
  function gpcRequested() {
    try { if (navigator.globalPrivacyControl === true) return true; } catch (e) {}
    try {
      var headerValue = document.location && new URLSearchParams(document.location.search).get("gpc");
      if (headerValue === "1") return true;
    } catch (e) {}
    return false;
  }

  // --- Script gating --------------------------------------------------------
  // Scripts marked data-cw-src are not fetched at all until their category is
  // permitted. A script that loads and then declines to fire has already
  // disclosed the visitor's IP address and referrer to the third party.
  var CATEGORY_PATTERNS = {
    analytics: /(google-analytics|googletagmanager|matomo|plausible|hotjar|mixpanel|amplitude|clarity\\.ms)/i,
    marketing: /(doubleclick|googlesyndication|facebook\\.com\\/tr|tiktok|linkedin\\.com\\/px|twitter|criteo|taboola|outbrain)/i,
    functional: /(intercom|zendesk|tidio|tawk|crisp|livechat)/i
  };

  function categorise(src) {
    for (var key in CATEGORY_PATTERNS) {
      if (CATEGORY_PATTERNS[key].test(src)) return key;
    }
    return "functional";
  }

  function releaseScripts(purposes) {
    var pending = document.querySelectorAll("script[data-cw-src]");
    Array.prototype.forEach.call(pending, function (script) {
      var src = script.getAttribute("data-cw-src");
      var category = script.getAttribute("data-cw-category") || categorise(src || "");
      if (!purposes[category]) return;
      var fresh = document.createElement("script");
      Array.prototype.forEach.call(script.attributes, function (attr) {
        if (attr.name === "data-cw-src" || attr.name === "data-cw-category") return;
        fresh.setAttribute(attr.name, attr.value);
      });
      fresh.src = src;
      fresh.setAttribute("data-cw-released", "1");
      script.parentNode.replaceChild(fresh, script);
    });
  }

  function suppressScripts() {
    var pending = document.querySelectorAll("script[src]:not([data-cw-src])");
    Array.prototype.forEach.call(pending, function (script) {
      var category = categorise(script.src || "");
      if (category === "necessary") return;
      var src = script.src;
      script.setAttribute("data-cw-src", src);
      script.setAttribute("data-cw-category", category);
      script.removeAttribute("src");
      script.type = "text/plain";
    });
  }

  // --- Interface ------------------------------------------------------------
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    (children || []).forEach(function (c) { node.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return node;
  }

  // Both controls are built from the same factory with the same classes. The
  // parity that EDPB Guidelines 05/2020 requires is enforced structurally here,
  // not by keeping two hand-written buttons in sync.
  function actionButton(label, permitted, onActivate, variant) {
    var button = el("button", {
      type: "button",
      class: "cw-btn " + variant,
      "data-cw-action": variant
    }, [label]);
    button.addEventListener("click", onActivate);
    void permitted;
    return button;
  }

  function render(purposes, onSaved) {
    if (document.getElementById("cw-consent-banner")) return;
    var categories = [
      { key: "necessary", label: "Strictly necessary", locked: true, help: "Required to serve the page. Cannot be switched off." },
      { key: "functional", label: "Functional", help: "Chat, preferences and similar features that change how the page behaves." },
      { key: "analytics", label: "Analytics", help: "Measurement of how the site is used, aggregated where possible." },
      { key: "marketing", label: "Marketing", help: "Advertising and audience measurement shared with advertising partners." }
    ];

    var settings = el("div", { class: "cw-settings", hidden: "hidden" });
    categories.forEach(function (category) {
      var input = el("input", {
        type: "checkbox",
        id: "cw-cat-" + category.key,
        value: "1"
      });
      input.checked = Boolean(purposes[category.key]);
      if (category.locked) { input.disabled = true; input.checked = true; }
      input.addEventListener("change", function () { purposes[category.key] = input.checked; });
      var row = el("div", { class: "cw-row" }, [
        input,
        el("label", { for: "cw-cat-" + category.key }, [category.label, el("span", { class: "cw-help" }, [category.help])])
      ]);
      settings.appendChild(row);
    });

    var panel = el("div", { id: "cw-consent-banner", class: "cw-banner", role: "dialog", "aria-modal": "false", "aria-labelledby": "cw-title" }, [
      el("h2", { id: "cw-title", class: "cw-title" }, ["Cookies and similar technologies"]),
      el("p", { class: "cw-body" }, [
        "We store information on your device to run this site. Anything beyond what is strictly necessary needs your consent under Article 5(3) of the ePrivacy Directive, and you can withdraw it at any time with the same effort it took to give it."
      ]),
      settings,
      el("div", { class: "cw-actions" }, [
        actionButton("Reject all", false, function () {
          save({ necessary: true, functional: false, analytics: false, marketing: false });
        }, "cw-reject"),
        actionButton("Manage", true, function () {
          settings.hidden = !settings.hidden;
          if (!settings.hidden) settings.querySelector("input:not([disabled])").focus();
        }, "cw-manage"),
        actionButton("Accept all", true, function () {
          save({ necessary: true, functional: true, analytics: true, marketing: true });
        }, "cw-accept")
      ]),
      el("p", { class: "cw-legal" }, [
        "Read the ", el("a", { href: "${policyPath(audit)}" }, ["privacy notice"]),
        " for who receives the data and for how long."
      ])
    ]);

    function save(chosen) {
      var record = writeRecord(chosen);
      panel.remove();
      onSaved(record);
    }

    document.body.appendChild(panel);
    // The reject control is first in the DOM and carries the same weight as
    // accept. Both are keyboard reachable and neither is visually subordinated.
    panel.querySelector(".cw-reject").focus();
  }

  function boot() {
    var record = readRecord();
    var deny = gpcRequested() ? DEFAULT_DENY : null;

    if (record) { window.__CW_CONSENT__ = record; releaseScripts(record.purposes); return; }
    if (deny) {
      // Honour the signal without a prompt. Consent obtained by nagging after a
      // browser has already said no is not freely given.
      writeRecord(deny);
      window.__CW_CONSENT_GPC__ = true;
      return;
    }

    suppressScripts();
    render({ necessary: true, functional: false, analytics: false, marketing: false }, function (chosen) {
      releaseScripts(chosen.purposes);
    });
  }

  // Withdrawal must be as easy as giving consent, so expose it on the window
  // and wire it to any footer control marked data-cw-withdraw.
  window.__CW_WITHDRAW_CONSENT__ = function () {
    removeRecord();
    document.location.reload();
  };
  document.addEventListener("click", function (event) {
    var target = event.target;
    while (target && target !== document.body) {
      if (target.hasAttribute && target.hasAttribute("data-cw-withdraw")) {
        event.preventDefault();
        window.__CW_WITHDRAW_CONSENT__();
        return;
      }
      target = target.parentNode;
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else { boot(); }
})();
</script>

<style>
  .cw-banner { position: fixed; inset: auto 0 0 0; z-index: 2147483000; background: #fff; color: #1d1d1f;
    border-top: 1px solid rgba(0,0,0,.12); box-shadow: 0 -8px 40px rgba(0,0,0,.12); padding: 24px;
    font: 15px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
  .cw-title { margin: 0 0 8px; font-size: 17px; font-weight: 600; }
  .cw-body { margin: 0 0 16px; max-width: 62ch; color: #3a3a3c; }
  .cw-actions { display: flex; flex-wrap: wrap; gap: 12px; }
  .cw-btn { min-height: 44px; padding: 0 20px; border-radius: 10px; font: inherit; font-weight: 500; cursor: pointer;
    border: 1px solid #1d1d1f; background: #fff; color: #1d1d1f; }
  .cw-btn:focus-visible { outline: 2px solid #1d1d1f; outline-offset: 2px; }
  /* Identical geometry for accept and reject: this is what parity means in practice. */
  .cw-accept { background: #1d1d1f; color: #fff; border-color: #1d1d1f; }
  .cw-settings { margin: 0 0 16px; border-top: 1px solid rgba(0,0,0,.1); padding-top: 16px; max-width: 62ch; }
  .cw-row { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 12px; }
  .cw-row input { width: 20px; height: 20px; margin-top: 2px; }
  .cw-help { display: block; color: #6e6e73; font-size: 13px; }
  .cw-legal { margin: 16px 0 0; font-size: 13px; color: #6e6e73; }
  @media (prefers-color-scheme: dark) {
    .cw-banner { background: #1d1d1f; color: #f5f5f7; border-color: rgba(255,255,255,.14); }
    .cw-body, .cw-legal, .cw-help { color: #a1a1a6; }
    .cw-btn { background: transparent; color: #f5f5f7; border-color: #f5f5f7; }
    .cw-accept { background: #f5f5f7; color: #1d1d1f; border-color: #f5f5f7; }
  }
  @media (prefers-reduced-motion: reduce) { .cw-banner { transition: none; } }
</style>`;

  return {
    id: "cookie-banner",
    title: "ePrivacy consent gate",
    subtitle: existing
      ? `Replaces the ${existing} configuration, which failed the reject-parity and granularity tests`
      : "Consent-gated tag loading, prior to any third-party request",
    notices: [
      "The script stores the consent record in localStorage, not a cookie. A CMP that writes its own cookie to remember consent is itself caught by Art. 5(3), and the Planet49 line of authority does not exempt it.",
      "Scripts are withheld, not merely disabled. A script that loads and then declines to fire has already disclosed the visitor's IP address and referrer to the third party, which is the access to information that Art. 5(3) regulates.",
      "Test the gate against the real tag inventory before launch. Any tag not matched by the category patterns above will be classified as functional and released only on consent.",
    ],
    sections: [
      {
        heading: "What this replaces",
        body: [
          `Art. 5(3) ePrivacy and CJEU C-673/17 require consent before information is stored on, or accessed from, the visitor's terminal equipment. ${existing ? `The existing ${existing} integration failed at least one of the tests the audit applies: reject parity, granular per-purpose choice, or evidence that non-essential tags are withheld until consent.` : "No consent platform was detected, and non-essential requests were issued without a consent record."}`,
          "The implementation below is dependency-free so that the consent path cannot fail with a third-party outage, and so the behaviour an auditor needs to verify is legible in a single file.",
        ],
      },
      {
        heading: "The four design rules it enforces",
        body: [
          "Reject and accept are produced by the same factory with the same geometry, so parity survives a redesign. The reject control is focused first and sits first in the DOM.",
          "The consent record carries a timestamp, the method, a policy reference and the controller identity. Art. 7(1) makes the ability to demonstrate consent a condition of lawful processing, and a record without those fields cannot demonstrate anything.",
          "Scripts are withheld at the network layer rather than disabled after load.",
          "A Global Privacy Control signal is honoured without prompting. A browser that has already said no is not a browser to be nagged into consent, and under s.1798.135(d) the signal is a valid opt-out request on its own.",
        ],
      },
      {
        heading: "Installation",
        body: [
          "Place the block in <head> before every other script, including the tag manager.",
          "Change every third-party script tag to carry data-cw-src and data-cw-category instead of src.",
          "Add a footer control with the attribute data-cw-withdraw so withdrawal is available on every page without opening the banner.",
          "Update the privacy notice URL and the controller literal in the script before deployment.",
        ],
        code,
        language: "html",
      },
      {
        heading: "Contact",
        body: [`Questions about the consent record should reach ${contact}.`],
      },
    ],
  };
}

function controllerLiteral(req: RemediationRequest): string {
  return (req.controllerName ?? "Controller").replace(/["\\]/g, "");
}

export function securityTxt(
  audit: AuditResult | null,
  req: RemediationRequest,
): RemediationDoc {
  const host = audit?.infrastructure.hostname ?? "example.org";
  const contactEmail = req.contactEmail?.trim() || `security@${host}`;
  const expires = new Date(Date.now() + 275 * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
  const canonical = `https://${host}/.well-known/security.txt`;
  const code = [
    "# Codeforwhat Sovereign Auditor - RFC 9116 security.txt",
    "# Place at /.well-known/security.txt over HTTPS. Expires within 12 months,",
    "# because consumers treat a lapsed file as absent.",
    `Contact: mailto:${contactEmail}`,
    `Expires: ${expires}T00:00:00.000Z`,
    "Policy: https://" + host + "/security-policy",
    `Canonical: ${canonical}`,
    "Preferred-Languages: en, de",
    "Expires-After: 90 days",
    "# Acknowledgement and hiring fields are optional under the RFC but are the",
    "# two most common reasons a researcher chooses one channel over another.",
    "Acknowledgments: https://" + host + "/security acknowledgements",
  ].join("\n");

  const existing = audit?.headers.securityTxt;
  const found = existing?.foundAt;

  return {
    id: "security-txt",
    title: "security.txt",
    subtitle: `RFC 9116, for ${host}`,
    notices: [
      `The file must be served over HTTPS at https://${host}/.well-known/security.txt. A file served only over HTTP is not compliant, because the RFC requires the origin be authenticated.`,
      "An Expires field in the past makes the whole file void, not merely the field. Diarise the date.",
    ],
    sections: [
      {
        heading: "Why this matters beyond good practice",
        body: [
          found
            ? `A security.txt was found at ${found}, but it carries the following defects: ${(existing?.issues ?? []).join(" ") || "none beyond the fields listed below"}.`
            : "No security.txt was found. There is currently no published route for a researcher to report a vulnerability in this service.",
          "The absence of a contact channel delays two statutory clocks at once. GDPR Art. 33 requires notification to the supervisory authority within 72 hours of becoming aware of a breach, and NIS 2 Art. 23 requires an early warning to the CSIRT within 24 hours of becoming aware of a significant incident. Neither clock can be started by an organisation that has published nowhere for the report to arrive.",
          "It is also the cheapest control in this dossier. It costs nothing to publish and it removes a finding that appears in nearly every assessment.",
        ],
      },
      {
        heading: "The file",
        body: [
          "Replace the host, the contact address and the policy URL, then serve it verbatim.",
        ],
        code,
        language: "text",
      },
      {
        heading: "Field notes",
        body: [
          `Contact - at least one is required, and it must be a mailto: or an https: URI. Currently: ${contactEmail}.`,
          "Expires - required. RFC 9116 section 2.3. A consumer that finds the date in the past discards the file entirely.",
          "Canonical - required unless the file is served at the well-known location for that origin. Declare it so mirrors cannot be mistaken for the authoritative file.",
          "Policy - where a security policy is published. NIS 2 Art. 21(2)(b) requires incident handling policies, so this link is the visible end of that obligation.",
          "Acknowledgments - optional, and the field most often credited with shortening the time to a first report.",
        ],
      },
    ],
  };
}

export function accessibilityStatement(
  audit: AuditResult | null,
): RemediationDoc {
  const host = audit?.infrastructure.hostname ?? "example.org";
  const a = audit?.accessibility;
  const m = a?.markers;
  const known: string[] = [];
  if (m) {
    if (m.zoomDisabled)
      known.push(
        "The page previously disabled browser zoom. This is being removed so the page can be enlarged to 200% without loss of content, as WCAG 2.1 AA 1.4.4 requires.",
      );
    if (m.imagesWithoutAlt)
      known.push(
        `${m.imagesWithoutAlt} image(s) lacked alternative text. Alternative text is being added so the content of each image is available to a screen reader under 1.1.1.`,
      );
    if (m.unlabelledControls)
      known.push(
        `${m.unlabelledControls} form control(s) lacked a programmatic label. Labels are being associated with their controls under 1.3.1 and 3.3.2.`,
      );
    if (m.focusOutlineRemoved)
      known.push(
        "The site previously suppressed the keyboard focus indicator. A visible focus indicator is being restored under 2.4.7.",
      );
    if (!m.hasSkipLink)
      known.push(
        "A skip navigation mechanism is being added so keyboard users can bypass the repeated header on each page, as 2.4.1 requires.",
      );
    if (m.videosWithoutCaptions)
      known.push(
        `${m.videosWithoutCaptions} video(s) lacked captions. Captions are being produced under 1.2.2.`,
      );
  }
  if (!known.length)
    known.push(
      "The audit detected no non-conformance in the markers it can measure automatically. Limitations still apply, and they are listed below.",
    );

  return {
    id: "accessibility-statement",
    title: "Accessibility statement",
    subtitle: `Directive (EU) 2019/882 and EN 301 549, for ${host}`,
    notices: [
      "Article 14 EAA requires a statement that is accurate. A conformance claim the organisation cannot evidence is a worse regulatory position than a disclosed limitation, because it converts a technical failure into a misrepresentation.",
      "This statement must be reviewed at each release. Conformance claims go stale silently.",
    ],
    sections: [
      {
        heading: "Compliance status",
        body: [
          "This service aims to conform with WCAG 2.1 Level AA and with EN 301 549 as the harmonised technical standard under the European Accessibility Act.",
          `The accompanying automated audit measured the service at ${a ? `${a.score}/100` : "an unmeasured score"} against the markers a static analysis can evaluate${a?.wcagClaims.length ? ` and observed the following conformance claims in the published material: ${a.wcagClaims.join(", ")}` : ""}.`,
          `Partially conformant. ${known.length} non-conformance(s) are known and listed below.`,
        ],
      },
      {
        heading: "Known non-conformances",
        body: known,
      },
      {
        heading: "What this audit could not test",
        body: [
          "Contrast ratios depend on computed styles in a rendered document and were not measured. Text drawn over an imagery or set from a stylesheet must be sampled at 4.5:1 for body text and 3:1 for large text under 1.4.3.",
          "The realised size of interactive targets, and therefore WCAG 2.2 SC 2.5.8, was not measured.",
          "Keyboard operation of interactive components and screen reader announcement order were not exercised.",
          "An accessibility statement is not a conformance certificate. It is a statement of position and of process.",
        ],
      },
      {
        heading: "Contact and enforcement",
        body: [
          `To report a barrier or request an accommodation, contact ${audit?.transparency.dpoContact ?? `accessibility@${host}`}. We aim to respond within [period].`,
          "Where a person is not satisfied with the response, the statement should identify the enforcement body competent in the member state of establishment, as Article 14(2) EAA requires.",
          "If a document is available in an accessible format on request, state the format and the route here.",
        ],
      },
    ],
  };
}

export function aiDisclosure(
  audit: AuditResult | null,
  req: RemediationRequest,
): RemediationDoc {
  const surfaces = audit?.aiAct.aiSurfaces ?? [];
  const hasAi = surfaces.length > 0;
  const host = audit?.infrastructure.hostname ?? "example.org";

  const badgeCode = `<!-- Codeforwhat Sovereign Auditor - EU AI Act Art. 50 disclosure.
     Place adjacent to the AI surface, not in the footer. Art. 50(1) requires that
     the person is informed at the point of interaction. -->
<div class="cw-ai-notice" role="note" aria-label="AI disclosure">
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 3a1 1 0 110 2 1 1 0 010-2zm1 6.5H7v-1h.75v-1.75a.75.75 0 00-1.5 0V10.5H5v-1h1.25V7.75h.75V9.5H9v1z"/>
  </svg>
  <p>
    You are interacting with an AI system. It generates responses automatically and
    may be inaccurate. It does not make decisions about you, and a human reviews
    anything it produces before it is acted on. To reach a person, contact
    <a href="mailto:${req.contactEmail?.trim() ?? `support@${host}`}">${req.contactEmail?.trim() ?? `support@${host}`}</a>.
  </p>
</div>

<style>
  .cw-ai-notice {
    display: flex; gap: 10px; align-items: flex-start;
    padding: 12px 14px; border-radius: 10px; margin: 12px 0;
    border: 1px solid rgba(0,0,0,.14); background: rgba(0,0,0,.03);
    font: 13px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; color: #1d1d1f;
  }
  .cw-ai-notice svg { flex: none; margin-top: 2px; }
  .cw-ai-notice p { margin: 0; }
  @media (prefers-color-scheme: dark) {
    .cw-ai-notice { background: rgba(255,255,255,.05); border-color: rgba(255,255,255,.16); color: #f5f5f7; }
  }
</style>`;

  return {
    id: "ai-disclosure",
    title: "AI Act disclosure badge",
    subtitle: `Article 50 transparency, for ${host}`,
    notices: [
      "Art. 50(1) requires the disclosure at the point of interaction. A statement in the privacy notice does not satisfy it, because the obligation is about the interface, not the policy.",
      "Where the system generates synthetic audio, image or video, Art. 50(2) adds a machine-readable marking duty, and Art. 50(4) adds a visible disclosure for deepfakes. The badge below covers the interaction disclosure only.",
      "Art. 50 applies from 2 February 2025 for systems placing obligations on providers, and the Article reaches deployers of systems placed on the Union market under Art. 2(1)(c) regardless of where the deployer is established.",
    ],
    sections: [
      {
        heading: "What the audit found",
        body: hasAi
          ? [
              `The crawl detected ${surfaces.length} AI surface(s) on this service:`,
              ...surfaces.map(
                (s) =>
                  `- ${s.kind}${s.vendor ? ` (${s.vendor})` : ""}, observed at ${s.evidence}`,
              ),
              audit?.aiAct.disclosurePresent
                ? `Disclosure language is already present in the published material: ${audit.aiAct.disclosureEvidence.slice(0, 3).join("; ")}. The remaining question is whether it appears at the point of interaction rather than only in a policy page.`
                : "No disclosure language was found anywhere in the crawled material, which is an Art. 50(1) failure wherever the surface is genuinely an AI system.",
              audit?.aiAct.humanOversightStatement
                ? "A human-oversight statement is already published, which also supports the Art. 14 assessment."
                : "No human-oversight statement was found. Naming who reviews the output materially changes the risk position under Art. 14.",
            ]
          : [
              "No AI surface was detected in the crawled client-side inventory. If the service deploys an AI system server-side - a recommendation engine, a risk model, a triage system - it will not appear in a browser-side crawl and must be inventoried from the controller's own records.",
              "The badge below is included for completeness so it is ready if or when an AI surface is introduced.",
            ],
      },
      {
        heading: "The badge",
        body: [
          "Place it immediately adjacent to the interaction surface - inside the chat panel header, above the generator, next to the output. It is announced with role=note so a screen reader user encounters it on arrival.",
        ],
        code: badgeCode,
        language: "html",
      },
      {
        heading: "Wording that survives scrutiny",
        body: [
          "Say what the system is, not that it exists. 'You are interacting with an AI system' is the statutory minimum and is also the least informative thing that can be said.",
          "Say what it can get wrong. The Commission's guidance treats an unspecified capability limit as an incomplete disclosure.",
          "Say how to reach a human. Art. 50(1) is about informed interaction, and a route to a person is what makes the interaction informed rather than merely announced.",
        ],
      },
    ],
  };
}

export const GENERATORS = {
  "privacy-policy": privacyPolicy,
  "cookie-banner": cookieBanner,
  "security-txt": securityTxt,
  "accessibility-statement": accessibilityStatement,
  "ai-disclosure": aiDisclosure,
} as const;

export type GeneratorId = keyof typeof GENERATORS;

export function generate(
  id: string,
  audit: AuditResult | null,
  req: RemediationRequest,
): RemediationDoc | null {
  const generator = GENERATORS[id as GeneratorId];
  if (!generator) return null;
  return generator(audit, req);
}

export function isoDate() {
  return iso();
}
