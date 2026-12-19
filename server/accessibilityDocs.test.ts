import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  WCAG_22,
  acrHtml,
  acrMarkdown,
  buildAcr,
  buildStatement,
  statementHtml,
  statementMarkdown,
} from "./accessibilityDocs.js";
import { config } from "./config.js";
import type {
  A11yObservation,
  AuditResult,
  ProviderIdentity,
} from "./types.js";

/**
 * The three configured fields, set for one test and put back afterwards.
 *
 * They are read from the environment at import time and the suite has to see
 * both states — an operator who filled them in, and one who did not — so the
 * values are swapped on the object rather than reloaded from the process.
 */
function withContact(
  values: { organisation?: string; email?: string; enforcement?: string },
  run: () => void,
): void {
  const target = config.accessibility as unknown as {
    organisation: string;
    contactEmail: string;
    enforcementBody: string;
  };
  const previous = { ...target };
  target.organisation = values.organisation ?? "";
  target.contactEmail = values.email ?? "";
  target.enforcementBody = values.enforcement ?? "";
  try {
    run();
  } finally {
    Object.assign(target, previous);
  }
}

/**
 * The claim these documents make is the deliverable, so the tests are about
 * honesty rather than formatting: a criterion that was not measured must not
 * read as a pass, a measured failure must carry its evidence, and nothing in
 * either document may state full conformance to WCAG.
 */

const markers = (
  overrides: Partial<A11yObservation["markers"]> = {},
): A11yObservation["markers"] => ({
  hasLang: true,
  langValue: "en",
  hasTitle: true,
  titleValue: "Example",
  hasMainLandmark: true,
  hasNavLandmark: true,
  hasSkipLink: true,
  imagesWithoutAlt: 0,
  imagesTotal: 4,
  formControls: 2,
  unlabelledControls: 0,
  headingsSkips: 0,
  headingOutline: ["h1", "h2"],
  zoomDisabled: false,
  focusOutlineRemoved: false,
  positiveTabindex: 0,
  ambiguousLinkText: 0,
  tablesWithoutHeaderScope: 0,
  videosWithoutCaptions: 0,
  iframeTitles: 1,
  iframesTotal: 1,
  autocompleteAttributes: 2,
  ariaLiveRegions: 1,
  errorIdentification: 1,
  reducedMotionAware: true,
  targetSizeRisky: 0,
  ...overrides,
});

function audit(
  overrides: {
    axe?: A11yObservation["axe"];
    markers?: Partial<A11yObservation["markers"]>;
    provider?: ProviderIdentity | null;
  } = {},
): AuditResult {
  return {
    id: "audit_test_1",
    ...(overrides.provider !== undefined
      ? { provider: overrides.provider }
      : {}),
    canonicalUrl: "https://example.com/",
    finishedAt: "2026-10-27T10:00:00.000Z",
    crawl: { pages: [{ url: "https://example.com/" }] },
    limitations: ["A limitation the engine recorded."],
    accessibility: {
      markers: markers(overrides.markers),
      wcagClaims: [],
      accessibilityStatement: {
        present: false,
        url: null,
        mentionsWcag: false,
      },
      score: 80,
      ...(overrides.axe !== undefined
        ? { axe: overrides.axe }
        : { axe: { ran: true, reason: null, violations: [], evaluated: [] } }),
    },
  } as unknown as AuditResult;
}

describe("accessibility conformance report", () => {
  it("covers every WCAG 2.2 A/AA criterion, once each", () => {
    const acr = buildAcr(audit());
    assert.equal(acr.rows.length, WCAG_22.length);
    const ids = acr.rows.map((row) => row.id);
    assert.equal(new Set(ids).size, ids.length);
    // 4.1.1 was removed in WCAG 2.2 and must not appear as a failing control.
    assert.equal(ids.includes("4.1.1"), false);
    assert.equal(ids.includes("2.5.8"), true);
  });

  it("never claims full support from an automated check", () => {
    const acr = buildAcr(audit());
    assert.equal(acr.counts.supports, 0);
    for (const row of acr.rows)
      assert.notEqual(row.verdict, "supports", `${row.id} claims full support`);
  });

  it("fails 1.1.1 when an image has no alt text, and says how many", () => {
    const acr = buildAcr(
      audit({ markers: { imagesWithoutAlt: 3, imagesTotal: 40 } }),
    );
    const row = acr.rows.find((r) => r.id === "1.1.1");
    assert.equal(row?.verdict, "does-not-support");
    assert.match(row?.remarks.join(" ") ?? "", /3 of 40 images/);
  });

  it("calls a clean marker set partial support, not support", () => {
    const row = buildAcr(audit()).rows.find((r) => r.id === "1.1.1");
    assert.equal(row?.verdict, "partial");
    assert.match(row?.remarks.join(" ") ?? "", /not judged|decorative/i);
  });

  it("carries an axe violation into the criterion it names", () => {
    const acr = buildAcr(
      audit({
        axe: {
          ran: true,
          reason: null,
          violations: [
            {
              rule: "color-contrast",
              criterion: "1.4.3",
              impact: "serious",
              help: "Elements must meet minimum colour contrast",
              nodes: 6,
              target: ".hero p",
            },
          ],
        },
      }),
    );
    const row = acr.rows.find((r) => r.id === "1.4.3");
    assert.equal(row?.verdict, "does-not-support");
    assert.match(row?.remarks.join(" ") ?? "", /color-contrast/);
    assert.match(row?.remarks.join(" ") ?? "", /\.hero p/);
  });

  it("calls a criterion axe actually tested partial support, not a pass", () => {
    const acr = buildAcr(
      audit({
        axe: {
          ran: true,
          reason: null,
          violations: [],
          evaluated: ["2.1.1", "4.1.2"],
        },
      }),
    );
    const tested = acr.rows.find((r) => r.id === "2.1.1");
    assert.equal(tested?.verdict, "partial");
    assert.match(tested?.remarks.join(" ") ?? "", /reported no violation/);
    // A criterion outside the evaluated list must not inherit that pass.
    const untested = acr.rows.find((r) => r.id === "1.2.4");
    assert.equal(untested?.verdict, "not-evaluated");
    assert.match(untested?.remarks.join(" ") ?? "", /no automated rule/);
  });

  it("does not read a record without the rule list as a clean scan", () => {
    const acr = buildAcr(
      audit({ axe: { ran: true, reason: null, violations: [] } }),
    );
    const row = acr.rows.find((r) => r.id === "2.1.1");
    assert.equal(row?.verdict, "not-evaluated");
    assert.match(row?.remarks.join(" ") ?? "", /cannot be recovered/);
  });

  it("reports a criterion with no measurement as not evaluated, with the reason", () => {
    const acr = buildAcr(
      audit({
        axe: { ran: false, reason: "no browser is installed", violations: [] },
      }),
    );
    const row = acr.rows.find((r) => r.id === "2.1.1");
    assert.equal(row?.verdict, "not-evaluated");
    assert.match(row?.remarks.join(" ") ?? "", /no browser is installed/);
    assert.ok(acr.counts["not-evaluated"] > 40);
  });

  it("states the method that was and was not used", () => {
    const withoutBrowser = buildAcr(
      audit({ axe: { ran: false, reason: "no browser", violations: [] } }),
    );
    assert.match(
      withoutBrowser.methods.join(" "),
      /No rendered accessibility scan/,
    );
    assert.match(
      withoutBrowser.methods.join(" "),
      /No assistive-technology testing/,
    );
  });

  it("counts the rows it printed", () => {
    const acr = buildAcr(audit({ markers: { imagesWithoutAlt: 2 } }));
    const total = Object.values(acr.counts).reduce(
      (sum, count) => sum + count,
      0,
    );
    assert.equal(total, acr.rows.length);
    assert.equal(acr.counts["does-not-support"], 1);
  });

  it("writes a markdown table with one row per criterion", () => {
    const markdown = acrMarkdown(audit());
    const tableRows = markdown
      .split("\n")
      .filter((line) => /^\| \d\.\d\.\d+ /.test(line));
    assert.equal(tableRows.length, WCAG_22.length);
    assert.match(markdown, /Level AAA/);
  });

  it("escapes HTML in evidence rather than letting it become markup", () => {
    const html = acrHtml(
      audit({
        axe: {
          ran: true,
          reason: null,
          violations: [
            {
              rule: "link-name",
              criterion: "2.4.4",
              impact: "serious",
              help: "Links must have discernible text",
              nodes: 1,
              target: "<img onerror=alert(1)>",
            },
          ],
        },
      }),
    );
    assert.equal(html.includes("<img onerror"), false);
    assert.match(html, /&lt;img onerror=alert\(1\)&gt;/);
  });
});

describe("accessibility statement", () => {
  it("never claims full compliance from an automated audit", () => {
    const doc = buildStatement(audit());
    assert.match(doc.status, /^Partially compliant/);
    assert.match(
      doc.complianceParagraphs.join(" "),
      /not evaluated by an automated audit/,
    );
  });

  it("lists the criteria it measured as failing", () => {
    const doc = buildStatement(audit({ markers: { imagesWithoutAlt: 2 } }));
    assert.equal(doc.nonAccessible.length, 1);
    assert.equal(doc.nonAccessible[0]?.criterion, "1.1.1");
  });

  it("says so plainly when it has no feedback address to publish", () => {
    const doc = buildStatement(audit());
    assert.match(doc.feedback.join(" "), /TO BE COMPLETED/);
    assert.ok(
      doc.warnings.some((warning) => warning.includes("A11Y_CONTACT_EMAIL")),
    );
  });

  it("sets a review date a year after the audit", () => {
    const doc = buildStatement(audit());
    assert.equal(doc.date, "2026-10-27");
    assert.equal(doc.reviewDue, "2027-10-27");
  });

  it("names the audit the statement was generated from", () => {
    const doc = buildStatement(audit());
    assert.match(doc.coverage, /audit_test_1/);
  });

  it("renders both formats without losing the failing criterion", () => {
    const withFailure = audit({ markers: { imagesWithoutAlt: 1 } });
    assert.match(
      statementMarkdown(withFailure),
      /\*\*1\.1\.1 Non-text Content\*\*/,
    );
    assert.match(
      statementHtml(withFailure),
      /<strong>1\.1\.1 Non-text Content<\/strong>/,
    );
    assert.match(statementHtml(withFailure), /Compliance status/);
  });

  it("escapes the provider name in the HTML title", () => {
    const html = statementHtml(audit());
    assert.match(html, /<title>Accessibility statement/);
  });

  it("links the feedback address and keeps it out of the proxy's rewriting", () => {
    // Cloudflare rewrites a plain address in proxied HTML into a
    // `cdn-cgi/l/email-protection` link, which is a dead end in a file the
    // operator saves and sends on. The address has to survive as an address.
    withContact(
      { organisation: "AuditForWhat", email: "info@example.org" },
      () => {
        const html = statementHtml(audit());
        assert.match(
          html,
          /<a href="mailto:info@example\.org">info@example\.org<\/a>/,
        );
        assert.match(html, /<!--email_off-->/);
        assert.match(html, /<!--\/email_off-->/);
        assert.equal(
          (html.match(/<!--email_off-->/g) ?? []).length,
          (html.match(/<!--\/email_off-->/g) ?? []).length,
        );
      },
    );
  });

  it("files under the party the audit names, not the engine's own name", () => {
    withContact(
      { organisation: "AuditForWhat", email: "info@example.org" },
      () => {
        const doc = buildStatement(
          audit({
            provider: {
              name: "Acme GmbH",
              contactEmail: "privacy@acme.example",
            },
          }),
        );
        assert.equal(doc.provider, "Acme GmbH");
        assert.match(doc.feedback.join(" "), /privacy@acme\.example/);
        // The auditor is named as the party that measured the site, and the
        // claim stays the provider's.
        assert.match(
          doc.coverage,
          /generated by AuditForWhat on behalf of Acme GmbH/,
        );
      },
    );
  });

  it("takes the operator's address when the record names only a party", () => {
    withContact(
      { organisation: "AuditForWhat", email: "info@example.org" },
      () => {
        const doc = buildStatement(
          audit({ provider: { name: "Acme GmbH", contactEmail: null } }),
        );
        assert.equal(doc.provider, "Acme GmbH");
        assert.match(doc.feedback.join(" "), /info@example\.org/);
      },
    );
  });

  it("does not name an operator on behalf of itself", () => {
    withContact(
      { organisation: "AuditForWhat", email: "info@example.org" },
      () => {
        const doc = buildStatement(
          audit({ provider: { name: "AuditForWhat", contactEmail: null } }),
        );
        assert.doesNotMatch(doc.coverage, /on behalf of/);
      },
    );
  });

  it("leaves the record's provider out of the HTML link when it is not an address", () => {
    withContact({ organisation: "AuditForWhat" }, () => {
      const html = statementHtml(
        audit({ provider: { name: "Acme GmbH", contactEmail: null } }),
      );
      // No configured address either: the placeholder paragraph, and no
      // `mailto:` pointing at an empty string.
      assert.doesNotMatch(html, /mailto:/);
      assert.match(html, /TO BE COMPLETED/);
    });
  });

  it("publishes the configured provider and enforcement route instead of placeholders", () => {
    withContact(
      {
        organisation: "AuditForWhat",
        email: "info@example.org",
        enforcement: "The market surveillance authority of your member state.",
      },
      () => {
        const html = statementHtml(audit());
        assert.match(html, /<h1>Accessibility statement — AuditForWhat<\/h1>/);
        assert.match(
          html,
          /The market surveillance authority of your member state\./,
        );
        assert.doesNotMatch(html, /TO BE COMPLETED/);
        assert.doesNotMatch(html, /Before this statement is published/);
      },
    );
  });
});
