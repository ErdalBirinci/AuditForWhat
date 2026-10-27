import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as cheerio from "cheerio";

import {
  analyseSubresources,
  assessClaims,
  classifyField,
  extractForms,
  gradeCsp,
} from "./inspection.js";
import type { PageArtifact } from "./crawler.js";
import type { ConsentObservation, ObservedCookie, Tracker } from "../types.js";

/** A page as the crawler hands it over, with the fields the analysis reads. */
function page(
  url: string,
  body: string,
  headers: Record<string, string> = {},
): PageArtifact {
  const $ = cheerio.load(body);
  return {
    url,
    finalUrl: url,
    depth: 0,
    status: 200,
    headers,
    body,
    $,
    title: $("title").first().text().trim() || null,
    lang: $("html").attr("lang") ?? null,
    bytes: Buffer.byteLength(body, "utf8"),
    ms: 10,
    waf: null,
    contentType: "text/html",
    cookies: [],
    transport: "http",
    challengeCleared: false,
  };
}

function tracker(overrides: Partial<Tracker>): Tracker {
  return {
    name: "Vendor",
    domain: "vendor.example",
    resource: "https://vendor.example/script.js",
    purpose: "analytics",
    category: "analytics",
    count: 1,
    pages: 1,
    countryHint: "US",
    transfersOutsideEu: false,
    runtime: true,
    sri: false,
    ...overrides,
  };
}

function consent(
  overrides: Partial<ConsentObservation> = {},
): ConsentObservation {
  return {
    bannerDetected: true,
    bannerLibrary: null,
    acceptAllLabel: "Accept",
    rejectAllLabel: "Reject",
    rejectParity: true,
    priorConsent: false,
    preConsentCookies: [],
    preConsentScripts: [],
    preConsentTrackers: [],
    withdrawalMechanism: false,
    granularCategories: false,
    cookiePolicyLink: true,
    consentRecordedProof: false,
    gpcSupported: false,
    suspiciousPatterns: [],
    score: 50,
    ...overrides,
  };
}

describe("data-classification of form fields", () => {
  test("credentials, payment and government identifiers are named as such", () => {
    assert.equal(classifyField("password", "pass", null), "credential");
    assert.equal(classifyField("text", "cc-number", "cc-number"), "payment");
    assert.equal(classifyField("text", "tckn", null), "government-id");
    assert.equal(classifyField("email", "e-mail", null), "contact");
    assert.equal(classifyField("hidden", "csrf", null), "hidden");
    assert.equal(classifyField("text", "favourite_colour", null), "other");
  });

  test("a local-language name is still recognised", () => {
    assert.equal(classifyField("text", "soyad", null), "identity");
    assert.equal(classifyField("text", "telefon", null), "contact");
  });
});

describe("Content-Security-Policy grading", () => {
  test("no policy at all is the failing grade, and says why", () => {
    const posture = gradeCsp(null, null, false);
    assert.equal(posture.present, false);
    assert.equal(posture.grade, "F");
    assert.match(posture.defects[0]?.issue ?? "", /No Content-Security-Policy/);
  });

  test("a report-only policy blocks nothing and is graded as such", () => {
    const posture = gradeCsp(null, "default-src 'self'", false);
    assert.equal(posture.enforced, false);
    assert.equal(posture.reportOnly, true);
    assert.ok(
      posture.defects.some((defect) => /Report-Only/.test(defect.issue)),
    );
  });

  test("unsafe-inline and a wildcard are named defects, not a present tick", () => {
    const posture = gradeCsp(
      "default-src *; script-src 'unsafe-inline' 'unsafe-eval' *",
      null,
      false,
    );
    const issues = posture.defects.map((defect) => defect.issue).join(" ");
    assert.match(issues, /unsafe-inline/);
    assert.match(issues, /unsafe-eval/);
    assert.match(issues, /wildcard/);
    assert.ok(posture.score < 60);
  });

  test("a nonce-based policy with strict-dynamic earns the top grade", () => {
    const posture = gradeCsp(
      "default-src 'none'; script-src 'nonce-abc123' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests",
      null,
      true,
    );
    assert.equal(posture.grade, "A");
    assert.equal(posture.nonceOrHash, true);
    assert.equal(posture.strictDynamic, true);
    assert.equal(posture.defects.length, 0);
  });

  test("a repeated directive is reported as dead policy text", () => {
    const posture = gradeCsp(
      "default-src 'self'; script-src 'self'; script-src 'unsafe-inline'",
      null,
      true,
    );
    assert.ok(
      posture.defects.some(
        (defect) =>
          defect.directive === "script-src" &&
          /more than once/.test(defect.issue),
      ),
    );
  });

  test("frame-ancestors is not demanded when X-Frame-Options already covers it", () => {
    const posture = gradeCsp(
      "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; upgrade-insecure-requests",
      null,
      true,
    );
    assert.ok(
      !posture.defects.some((defect) => defect.directive === "frame-ancestors"),
    );
  });
});

describe("notice claims against measured behaviour", () => {
  const notice = page(
    "https://example.eu/privacy",
    `<html><head><title>Privacy policy</title></head><body>
      <p>We do not sell or share your personal information with third parties.</p>
      <p>We use only strictly necessary cookies.</p>
      <p>You may withdraw your consent at any time.</p>
      <p>This website does not use cookies.</p>
    </body></html>`,
  );

  test("a sharing promise beside an advertising pixel is a contradiction", () => {
    const claims = assessClaims([notice], {
      trackers: [
        tracker({
          name: "Meta Pixel",
          purpose: "advertising",
          category: "marketing",
          transfersOutsideEu: true,
        }),
      ],
      cookies: [],
      consent: consent(),
    });
    const sale = claims.find((claim) => claim.id === "no-sale-share");
    assert.equal(sale?.status, "contradicted");
    assert.match(sale?.measured ?? "", /Meta Pixel/);
    assert.equal(claims[0]?.status, "contradicted", "contradictions first");
  });

  test("the measured column carries the contradictory cookie by name", () => {
    const cookie: ObservedCookie = {
      name: "_ga",
      firstParty: true,
      secure: true,
      httpOnly: false,
      sameSite: "Lax",
      session: false,
      maxAgeSeconds: 63_072_000,
      source: "header",
      purposeHint: "analytics",
    };
    const claims = assessClaims([notice], {
      trackers: [],
      cookies: [cookie],
      consent: consent(),
    });
    const essential = claims.find(
      (claim) => claim.id === "essential-cookies-only",
    );
    assert.equal(essential?.status, "contradicted");
    assert.match(essential?.measured ?? "", /_ga/);
    assert.equal(
      claims.find((claim) => claim.id === "no-cookies")?.status,
      "contradicted",
    );
  });

  test("a claim with no measurable counterpart is undecided, not confirmed", () => {
    const gpc = page(
      "https://example.eu/privacy",
      "<html><body><p>We honour the Global Privacy Control signal.</p></body></html>",
    );
    const claims = assessClaims([gpc], {
      trackers: [],
      cookies: [],
      consent: consent({ gpcSupported: false }),
    });
    assert.equal(claims[0]?.status, "unclear");
  });

  test("an opt-out link label is a control, not a promise", () => {
    const label = page(
      "https://example.eu/privacy",
      `<html><body><p>You can exercise this right by pressing the “Do not sell or share my information” link in the banner.</p></body></html>`,
    );
    const claims = assessClaims([label], {
      trackers: [tracker({ purpose: "advertising" })],
      cookies: [],
      consent: consent(),
    });
    assert.equal(claims.length, 0);
  });

  test("the quote is a window around the promise, not the paragraph's start", () => {
    const prefix =
      "During the relevant period the controller relied on several grounds including consent and legitimate interests and contractual necessity and legal obligation and ";
    const long = page(
      "https://example.eu/privacy",
      `<html><body><p>${prefix}We do not sell or share your personal information.</p></body></html>`,
    );
    const claims = assessClaims([long], {
      trackers: [],
      cookies: [],
      consent: consent(),
    });
    const claim = claims.find((entry) => entry.id === "no-sale-share");
    assert.ok(claim);
    assert.match(claim.claim, /We do not sell or share/);
    assert.ok(claim.claim.startsWith("…"), "cut text is marked as cut");
  });

  test("a claim scoped to minors is not applied site-wide", () => {
    const scoped = page(
      "https://example.eu/privacy",
      `<html><body><p>We do not disclose personal data to advertising partners for users under the age of 18.</p></body></html>`,
    );
    const claims = assessClaims([scoped], {
      trackers: [tracker({ purpose: "advertising" })],
      cookies: [],
      consent: consent(),
    });
    assert.equal(claims.length, 0);
  });

  test("a careers or applicant notice is not the consumer site's promise", () => {
    const careers = page(
      "https://example.eu/careers/privacy",
      `<html><body><p>We do not sell the personal information of applicants, nor do we share it for cross-context behavioral advertising.</p></body></html>`,
    );
    const claims = assessClaims([careers], {
      trackers: [tracker({ purpose: "advertising" })],
      cookies: [],
      consent: consent(),
    });
    assert.equal(claims.length, 0);
  });

  test("mentioning GPC is not promising to honour it", () => {
    const mention = page(
      "https://example.eu/privacy",
      `<html><body><p>You can visit our services via a browser with a recognized opt-out preference signal enabled, such as the Global Privacy Control (GPC).</p></body></html>`,
    );
    const claims = assessClaims([mention], {
      trackers: [],
      cookies: [],
      consent: consent(),
    });
    assert.equal(claims.length, 0);
  });

  test("a typographic apostrophe still reads as a claim", () => {
    const curly = page(
      "https://example.eu/privacy",
      `<html><body><p>We don’t sell your personal information.</p></body></html>`,
    );
    const claims = assessClaims([curly], {
      trackers: [],
      cookies: [],
      consent: consent(),
    });
    assert.equal(claims[0]?.id, "no-sale-share");
    assert.equal(claims[0]?.status, "consistent");
  });

  test("a negative clause introduced by a contrast is not a promise", () => {
    const contrast = page(
      "https://example.eu/privacy",
      `<html><body><p>We share this with our analytics vendor, but we do not share your IP address.</p></body></html>`,
    );
    const claims = assessClaims([contrast], {
      trackers: [],
      cookies: [],
      consent: consent(),
    });
    assert.equal(claims.length, 0);
  });

  test("no notice page means no claim is invented", () => {
    const landing = page(
      "https://example.eu/",
      "<html><body><p>We do not sell your data.</p></body></html>",
    );
    const claims = assessClaims([landing], {
      trackers: [],
      cookies: [],
      consent: consent(),
    });
    assert.equal(claims.length, 0);
  });
});

describe("form inventory", () => {
  test("a third-party action and its sensitive fields are both reported", () => {
    const forms = extractForms(
      [
        page(
          "https://example.eu/contact",
          `<html><body>
            <form action="https://forms.vendor.example/submit" method="post">
              <input name="email" type="email" required>
              <input name="password" type="password">
              <input name="csrf" type="hidden" value="x">
              <button type="submit">Send</button>
            </form>
          </body></html>`,
        ),
      ],
      new Set(["example.eu"]),
    );
    assert.equal(forms.length, 1);
    const form = forms[0];
    assert.equal(form?.thirdParty, true);
    assert.equal(form?.secure, true);
    assert.equal(form?.method, "POST");
    assert.deepEqual(form?.sensitive, ["contact", "credential"]);
    assert.match(form?.notes.join(" ") ?? "", /does not own/);
    // A hidden CSRF field is listed as a field but is not a sensitive class.
    assert.equal(form?.fields.length, 3);
  });

  test("a consent control inside the form is observed, not assumed", () => {
    const forms = extractForms(
      [
        page(
          "https://example.eu/signup",
          `<html><body>
            <form method="post">
              <input name="email" type="email">
              <input name="privacy_consent" type="checkbox">
            </form>
          </body></html>`,
        ),
      ],
      new Set(["example.eu"]),
    );
    assert.equal(forms[0]?.consentControl, true);
    assert.equal(
      forms[0]?.notes.some((note) => /no acknowledgement/.test(note)),
      false,
    );
  });

  test("plain-HTTP submission on an HTTPS page is a note", () => {
    const forms = extractForms(
      [
        page(
          "https://example.eu/",
          `<html><body><form action="http://example.eu/post"><input name="email"></form></body></html>`,
        ),
      ],
      new Set(["example.eu"]),
    );
    assert.equal(forms[0]?.secure, false);
    assert.match(forms[0]?.notes.join(" ") ?? "", /plain HTTP/i);
  });

  test("a captcha vendor is identified from the form's own markup", () => {
    const forms = extractForms(
      [
        page(
          "https://example.eu/",
          `<html><body><form><div class="g-recaptcha"></div><input name="email"></form></body></html>`,
        ),
      ],
      new Set(["example.eu"]),
    );
    assert.equal(forms[0]?.captcha, "Google reCAPTCHA");
  });
});

describe("subresource integrity and mixed content", () => {
  test("counts cross-origin scripts and names the hosts without hashes", () => {
    const result = analyseSubresources([
      page(
        "https://example.eu/",
        `<html><head>
          <script src="https://cdn.example.net/a.js"></script>
          <script src="https://cdn.example.net/b.js" integrity="sha384-abc"></script>
          <link rel="stylesheet" href="https://fonts.example.org/site.css">
        </head><body></body></html>`,
      ),
    ]);
    assert.equal(result.integrity.externalScripts, 2);
    assert.equal(result.integrity.scriptsWithSri, 1);
    assert.equal(result.integrity.externalStyles, 1);
    assert.deepEqual(result.integrity.unprotectedHosts, ["cdn.example.net"]);
  });

  test("a plain-HTTP subresource on an HTTPS page is mixed content", () => {
    const result = analyseSubresources([
      page(
        "https://example.eu/",
        `<html><body><img src="http://images.example.net/a.png"></body></html>`,
      ),
    ]);
    assert.deepEqual(result.mixedContent, ["http://images.example.net/a.png"]);
  });
});
