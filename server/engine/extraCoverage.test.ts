import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CONTROLS, CONTROLS_BY_ID, FRAMEWORKS } from "./frameworks.js";
import { ALL_EXTRA_ROWS } from "./extraEvaluators.js";
import {
  evaluateExtras,
  manualExtraReasons,
  type ExtraEvidence,
} from "./extraEvaluators.js";
import { UNASSESSED, UNASSESSED_NOTE } from "./unassessed.js";
import { applicability, regionOf } from "./jurisdiction.js";
import type { FrameworkId } from "../types.js";

/**
 * The second coverage wave is a table, so its invariants are tested as a table:
 * every row has a home, every home has a rule, and every rule returns a
 * decision. These are the failures that would otherwise surface only when a
 * real audit threw in production - a control with no framework, a framework
 * with no territorial rule, a manual row that never reaches the manual list.
 */

const evidence = {
  notice: {
    privacyPolicyUrl: "https://example.com/privacy",
    mentionsErasure: true,
    mentionsPortability: false,
    mentionsLegalBases: true,
    mentionsBreach: true,
    mentionsDpia: false,
    mentionsDpo: true,
    dpoContact: "dpo@example.com",
    mentionsTransfers: true,
    mentionsRetention: true,
    mentionsComplaint: true,
    mentionsGpc: false,
    ccpaOptOutLink: false,
    ccpaSensitiveLimitLink: false,
    accessibilityStatementUrl: "https://example.com/a11y",
    aiDisclosureUrl: null,
    contactForms: 1,
    piiCollectingFields: ["email"],
    noticeDisclosures: [],
    noticeCheckedUrl: "https://example.com/privacy",
    noticePagesRead: 1,
    mentionsAccess: true,
    mentionsCorrection: true,
    mentionsChildren: true,
    mentionsAppeal: false,
    mentionsConsentWithdrawal: true,
    mentionsInfoOfficer: true,
    mentionsTargetedAds: true,
    mentionsMarketingOptout: true,
    mentionsSafeguards: true,
  },
  consent: {
    bannerDetected: true,
    bannerLibrary: "cookiebot",
    acceptAllLabel: "Accept",
    rejectAllLabel: "Reject",
    rejectParity: true,
    priorConsent: true,
    preConsentCookies: [],
    preConsentScripts: [],
    preConsentTrackers: [],
    withdrawalMechanism: true,
    granularCategories: true,
    cookiePolicyLink: true,
    consentRecordedProof: true,
    gpcSupported: true,
    suspiciousPatterns: [],
    score: 100,
  },
  headers: {
    https: true,
    hsts: { present: true, value: "max-age=31536000", maxAge: 31_536_000 },
    csp: { present: true, unsafeInline: false, unsafeEval: false },
    xFrameOptions: { present: true, value: "DENY" },
    referrerPolicy: { present: true, value: "no-referrer" },
    xContentTypeOptions: { present: true },
    permissionsPolicy: { present: true },
    securityTxt: {
      present: true,
      valid: true,
      contact: ["mailto:security@example.com"],
      foundAt: "https://example.com/.well-known/security.txt",
    },
    score: 100,
  },
  a11y: {
    markers: {},
    wcagClaims: [],
    accessibilityStatement: {
      present: true,
      url: "https://example.com/a11y",
      mentionsWcag: true,
    },
    score: 92,
  },
  ai: {
    aiSurfaces: [
      { kind: "chatbot", evidence: "intercom bot", vendor: "Intercom" },
    ],
    disclosurePresent: true,
    disclosureEvidence: ["AI assistant"],
    syntheticMediaMarkers: ["generated image"],
    deepfakeLabelling: true,
    humanOversightStatement: false,
    score: 80,
  },
  termsMentioned: true,
  paymentSurface: true,
  assuranceMentions: true,
  registryMention: true,
  childDirected: true,
  trackerCount: 1,
} as unknown as ExtraEvidence;

describe("extra coverage wave", () => {
  test("every row has a unique id and a control in the table", () => {
    const seen = new Set<string>();
    for (const row of ALL_EXTRA_ROWS) {
      assert.ok(!seen.has(row.id), `duplicate control id ${row.id}`);
      seen.add(row.id);
      assert.ok(CONTROLS_BY_ID[row.id], `${row.id} is not in CONTROLS`);
    }
    assert.equal(seen.size, ALL_EXTRA_ROWS.length);
  });

  test("no control id collides with the original table", () => {
    const counts = new Map<string, number>();
    for (const control of CONTROLS) {
      counts.set(control.id, (counts.get(control.id) ?? 0) + 1);
    }
    const duplicates = [...counts.entries()].filter(([, n]) => n > 1);
    assert.deepEqual(duplicates, [], "a control id is defined twice");
  });

  test("every new framework has at least one control", () => {
    const original: FrameworkId[] = [
      "gdpr",
      "eprivacy",
      "eaa",
      "dsa",
      "aiact",
      "nis2",
      "ddg",
      "ccpa",
      "ada",
      "ftc",
      "ukgdpr",
      "pecr",
      "lgpd",
      "apac",
      "cra",
      "ucpd",
      "pipeda",
      "fadp",
      "auapp",
      "popia",
      "pipl",
      "usstate",
      "coppa",
      "vppa",
      "cipa",
      "kvkk",
      "dpdp",
      "appi",
      "pipa",
      "ispl",
      "gccpdpl",
      "ndpa",
      "mx",
      "ar",
      "co",
    ];
    const added = (Object.keys(FRAMEWORKS) as FrameworkId[]).filter(
      (id) => !original.includes(id),
    );
    assert.equal(
      added.length,
      43,
      "the second and third waves added forty-three instruments",
    );
    for (const id of added) {
      const own = CONTROLS.filter((c) => c.framework === id);
      assert.ok(own.length > 0, `${id} has no controls`);
    }
  });

  test("every automated row produces a real verdict, and every manual row a reason", () => {
    const evals = evaluateExtras(evidence);
    const reasons = manualExtraReasons();
    for (const row of ALL_EXTRA_ROWS) {
      if (row.check === "manual") {
        assert.ok(reasons[row.id], `${row.id} is manual but has no reason`);
        assert.equal(evals[row.id], undefined);
        continue;
      }
      const evaluation = evals[row.id];
      assert.ok(evaluation, `${row.id} has no evaluation`);
      assert.notEqual(
        evaluation.verdict,
        "unknown",
        `${row.id} is not decidable`,
      );
      assert.ok(evaluation.detail.length > 80, `${row.id} states no reasoning`);
      assert.ok(
        evaluation.evidence.length >= 2,
        `${row.id} carries no evidence`,
      );
    }
  });

  test("a bare crawl does not accuse a site of failing a control it never triggered", () => {
    const empty = {
      ...evidence,
      notice: { ...evidence.notice, privacyPolicyUrl: null },
      ai: {
        aiSurfaces: [],
        disclosurePresent: false,
        disclosureEvidence: [],
        syntheticMediaMarkers: [],
        deepfakeLabelling: false,
        humanOversightStatement: false,
        score: 0,
      },
      childDirected: false,
      paymentSurface: false,
    } as ExtraEvidence;
    const evals = evaluateExtras(empty);
    for (const id of ["DSA-A28", "AI-A50-4", "PCI-6.4.3"]) {
      const verdict = evals[id]?.verdict;
      assert.ok(
        verdict === "na" || verdict === undefined,
        `${id} should not fail without its trigger, got ${verdict}`,
      );
    }
  });

  test("every instrument in the table returns a territorial decision", () => {
    const observations = {
      hasEuLanguageHint: false,
      tracksEuUsers: false,
      hostingCountry: "DE",
    };
    for (const id of Object.keys(FRAMEWORKS) as FrameworkId[]) {
      const decision = applicability(id, regionOf("DE"), "de", observations);
      assert.equal(typeof decision.binding, "boolean", `${id} has no boolean`);
      assert.ok(decision.reason.length > 40, `${id} has no substantive reason`);
    }
  });

  test("a national instrument binds on its own country and not on another", () => {
    const tr = applicability("tr5651", "UNKNOWN", "com", {
      hasEuLanguageHint: false,
      tracksEuUsers: false,
      hostingCountry: "TR",
    });
    const us = applicability("tr5651", "UNKNOWN", "com", {
      hasEuLanguageHint: false,
      tracksEuUsers: false,
      hostingCountry: "US",
    });
    assert.equal(tr.binding, true);
    assert.equal(us.binding, false);
  });

  test("Canada is a region of its own, and a .ca domain no longer reads as the United States", () => {
    assert.equal(regionOf("CA"), "CA");
    assert.equal(regionOf("CH"), "CH");
    assert.equal(regionOf("ZA"), "ZA");
    const ca = applicability("pipeda", "CA", "ca", {
      hasEuLanguageHint: false,
      tracksEuUsers: false,
      hostingCountry: "CA",
    });
    assert.equal(ca.binding, true);
  });

  test("the scope register is stated, not implied", () => {
    const ids = UNASSESSED.map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length, "duplicate register id");
    assert.ok(
      UNASSESSED.length >= 1,
      "the register lost its pending instruments",
    );
    for (const regime of UNASSESSED) {
      assert.ok(regime.name.length > 3, `${regime.id} has no name`);
      assert.ok(regime.reason.length > 40, `${regime.id} has no reason`);
      assert.ok(
        ["in-force", "pending", "voluntary"].includes(regime.status),
        `${regime.id} has no status`,
      );
    }
    assert.match(UNASSESSED_NOTE, /not in force yet/);
  });
});
