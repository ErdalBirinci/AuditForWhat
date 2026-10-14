import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { parseRobots, isDisallowed } from "./crawler.js";
import { applicability, regionOf, EU_EEA } from "./jurisdiction.js";
import { classifyCookie, identifyVendor, parseSetCookie, buildTrackerInventory } from "./trackers.js";
import { analyseSecurityTxt } from "./headers.js";
import { EvidenceLedger, canonical, sha256, GENESIS } from "./ledger.js";
import { heuristicNarrative, type IntelligenceInput } from "./intelligence.js";
import { assessFramework, buildScorecard } from "./scoring.js";
import type { EvalMap } from "./evaluators.js";

describe("robots.txt parsing", () => {
  test("selects the specific agent block over the wildcard", () => {
    const rules = parseRobots(
      [
        "User-agent: *",
        "Disallow: /private/",
        "Disallow: /tmp",
        "",
        "User-agent: CodeforwhatSovereignAuditor",
        "Disallow: /audit-only/",
        "Crawl-delay: 2",
        "",
        "Sitemap: https://example.com/sitemap.xml",
      ].join("\n"),
      "CodeforwhatSovereignAuditor/1.0",
    );

    assert.deepEqual(rules.disallow, ["/audit-only/"]);
    assert.equal(rules.crawlDelay, 2);
    assert.deepEqual(rules.sitemaps, ["https://example.com/sitemap.xml"]);
    assert.equal(rules.matchedAgent, "codeforwhatsovereignauditor");
  });

  test("falls back to the wildcard block and strips comments", () => {
    const rules = parseRobots(
      ["User-agent: *", "Disallow: /a # trailing comment", "# a full-line comment", "Disallow: /b"].join("\n"),
      "SomethingElse/1.0",
    );
    assert.deepEqual(rules.disallow, ["/a", "/b"]);
  });

  test("treats an empty Disallow as allow-all", () => {
    const rules = parseRobots("User-agent: *\nDisallow:", "X/1.0");
    assert.deepEqual(rules.disallow, []);
    assert.equal(isDisallowed("/anything", rules), null);
  });

  test("matches path prefixes as RFC 9309 requires", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /admin", "X/1.0");
    assert.equal(isDisallowed("/admin", rules), "/admin");
    assert.equal(isDisallowed("/admin/users", rules), "/admin");
    // RFC 9309 s2.2.2 defines the match as a prefix comparison with no
    // segment boundary, so /admin does cover /administrator. That is the
    // behaviour every major crawler implements, and diverging from it would
    // make this audit fetch paths the operator asked it not to.
    assert.equal(isDisallowed("/administrator", rules), "/admin");
    assert.equal(isDisallowed("/marketing", rules), null, "a different first segment must not match");
    assert.equal(isDisallowed("/Admin", rules), null, "paths are case sensitive");
  });
});

describe("territoriality matrix", () => {
  test("maps country codes to regions, separating German national law from the EU", () => {
    assert.equal(regionOf("DE"), "DE");
    assert.equal(regionOf("FR"), "EU");
    assert.equal(regionOf("NO"), "EU"); // EEA but not EU - DDG does not apply
    assert.equal(regionOf("GB"), "UK");
    assert.equal(regionOf("US"), "US");
    assert.equal(regionOf("BR"), "BR");
    assert.equal(regionOf("SG"), "APAC");
    assert.equal(regionOf("CH"), "UNKNOWN");
    assert.equal(regionOf(null), "UNKNOWN");
    assert.ok(EU_EEA.has("NO"));
  });

  const eu = { hasEuLanguageHint: true, tracksEuUsers: true };
  const nonEu = { hasEuLanguageHint: false, tracksEuUsers: false };

  test("excludes US instruments when hosted in the EU, and records why", () => {
    for (const id of ["ccpa", "ada", "ftc"] as const) {
      const decision = applicability(id, "EU", "eu", eu);
      assert.equal(decision.binding, false, `${id} should not bind an EU-hosted service`);
      assert.ok(decision.reason.length > 60, `${id} must carry a reason`);
    }
    // The exclusion note must still name the instrument's own trigger, so the
    // reader is not left thinking the question was simply never asked.
    assert.match(applicability("ccpa", "EU", "eu", eu).reason, /1798\.140\(i\)|threshold/i);
  });

  test("binds the EU instruments when hosted in the EU", () => {
    for (const id of ["gdpr", "eprivacy", "eaa", "dsa", "aiact", "nis2"] as const) {
      assert.equal(applicability(id, "EU", "eu", eu).binding, true, `${id} should bind an EU-hosted service`);
    }
    assert.equal(applicability("ddg", "DE", "de", eu).binding, true);
  });

  test("DDG binds a .de domain even when the infrastructure sits elsewhere", () => {
    const decision = applicability("ddg", "US", "de", nonEu);
    assert.equal(decision.binding, true);
    assert.match(decision.reason, /German jurisdiction/);
  });

  test("does not bind DDG for a non-German service hosted outside Germany", () => {
    assert.equal(applicability("ddg", "US", "com", nonEu).binding, false);
  });

  test("binds US instruments when hosted in the US", () => {
    for (const id of ["ccpa", "ada", "ftc"] as const) {
      assert.equal(applicability(id, "US", "com", nonEu).binding, true);
    }
  });

  test("keeps GDPR in scope for a non-EU host under the targeting criterion", () => {
    const decision = applicability("gdpr", "US", "com", eu);
    assert.equal(decision.binding, true);
    assert.match(decision.reason, /Art\. 3\(2\)/);
  });
});

describe("cookie and vendor classification", () => {
  test("classifies known analytics and advertising cookies", () => {
    assert.equal(classifyCookie("_ga"), "analytics");
    assert.equal(classifyCookie("_ga_G-9X1B2C3D4"), "analytics");
    assert.equal(classifyCookie("__utmb"), "analytics");
    assert.equal(classifyCookie("_fbp"), "advertising");
    assert.equal(classifyCookie("OptanonConsent"), "consent-management");
    assert.equal(classifyCookie("PHPSESSID"), "essential");
  });

  test("identifies vendors by host and prefers the specific vendor over a CDN", () => {
    assert.equal(identifyVendor("https://www.google-analytics.com/analytics.js")?.name, "Google Analytics");
    assert.equal(identifyVendor("https://connect.facebook.net/en_US/fbevents.js")?.name, "Meta Pixel");
    assert.equal(identifyVendor("https://static.hotjar.com/c/hotjar-1.js")?.name, "Hotjar");
    // A vendor's own CDN still reads as the vendor.
    assert.equal(identifyVendor("https://cdn.matomo.cloud/matomo.js")?.name, "Matomo");
    // A generic CDN is reported as the CDN. Attributing a jsDelivr path to
    // Matomo would put a name in the transfer register that the URL does not
    // support, which is worse than naming the host.
    assert.equal(identifyVendor("https://cdn.jsdelivr.net/npm/matomo.js")?.name, "Script CDN");
  });

  test("parses Set-Cookie attributes", () => {
    const cookies = parseSetCookie(["sid=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"]);
    assert.equal(cookies.length, 1);
    assert.equal(cookies[0]?.name, "sid");
    assert.equal(cookies[0]?.secure, true);
    assert.equal(cookies[0]?.httpOnly, true);
    assert.equal(cookies[0]?.sameSite, "Lax");
    assert.equal(cookies[0]?.session, true);
  });

  test("excludes first-party resources from the third-party inventory", () => {
    const inventory = buildTrackerInventory(
      [{ url: "https://example.eu/", resources: ["https://example.eu/app.js", "https://www.google-analytics.com/analytics.js"] }],
      new Set(["example.eu"]),
      true,
    );
    assert.equal(inventory.length, 1);
    assert.equal(inventory[0]?.name, "Google Analytics");
    assert.equal(inventory[0]?.transfersOutsideEu, true, "a US vendor on an EU service is a transfer surface");
  });
});

describe("security.txt (RFC 9116)", () => {
  const fetcher = (body: string, ok = true) => async () => ({ status: ok ? 200 : 404, body, ok });

  test("accepts a compliant file", async () => {
    const future = new Date(Date.now() + 86_400_000 * 30).toISOString();
    const result = await analyseSecurityTxt(
      "https://example.com",
      fetcher(`Contact: mailto:security@example.com\nExpires: ${future}\nCanonical: https://example.com/.well-known/security.txt\n`),
    );
    assert.equal(result.valid, true, `expected valid, got: ${result.issues.join(" | ")}`);
    assert.equal(result.foundAt, "https://example.com/.well-known/security.txt");
  });

  test("rejects a file with no Expires field", async () => {
    const result = await analyseSecurityTxt("https://example.com", fetcher("Contact: mailto:a@b.c\n"));
    assert.equal(result.valid, false);
    assert.ok(result.issues.some((i) => /Expires/i.test(i)));
  });

  test("rejects a lapsed file, because consumers treat it as void", async () => {
    const result = await analyseSecurityTxt(
      "https://example.com",
      fetcher("Contact: mailto:a@b.c\nExpires: 2020-01-01T00:00:00.000Z\n"),
    );
    assert.equal(result.valid, false);
    assert.ok(result.issues.some((i) => /past/i.test(i)));
  });

  test("rejects a non-URI Contact", async () => {
    const future = new Date(Date.now() + 86_400_000 * 30).toISOString();
    const result = await analyseSecurityTxt("https://example.com", fetcher(`Contact: the security team\nExpires: ${future}\n`));
    assert.equal(result.valid, false);
    assert.ok(result.issues.some((i) => /mailto/i.test(i)));
  });

  test("reports absence with both candidate paths checked", async () => {
    const calls: string[] = [];
    const result = await analyseSecurityTxt("https://example.com", async (url) => {
      calls.push(url);
      return { status: 404, body: "", ok: false };
    });
    assert.equal(result.foundAt, null);
    assert.equal(result.valid, false);
    assert.deepEqual(calls, ["https://example.com/.well-known/security.txt", "https://example.com/security.txt"]);
  });
});

describe("evidence ledger", () => {
  test("chains entries and verifies", () => {
    const ledger = new EvidenceLedger("test-key");
    ledger.add("a", "one", { value: 1 });
    ledger.add("b", "two", { value: 2 });
    ledger.add("c", "three", { value: 3 });

    const verification = EvidenceLedger.verifyChain(ledger.list);
    assert.equal(verification.ok, true);
    assert.equal(ledger.list.length, 3);
    assert.equal(ledger.list[0]?.prev, GENESIS);
    assert.equal(ledger.root(), ledger.list[2]?.chain);
  });

  test("detects an altered entry", () => {
    const ledger = new EvidenceLedger("test-key");
    ledger.add("a", "one", { value: 1 });
    ledger.add("b", "two", { value: 2 });

    const entries = ledger.list.map((e) => ({ ...e }));
    // Rewrite history the way an attacker with write access would.
    if (entries[0]) entries[0].digest = sha256("something else");

    const verification = EvidenceLedger.verifyChain(entries);
    assert.equal(verification.ok, false);
    assert.equal(verification.brokenAt, 0);
    assert.match(verification.reason ?? "", /alter/i);
  });

  test("detects a removed entry", () => {
    const ledger = new EvidenceLedger("test-key");
    ledger.add("a", "one", { value: 1 });
    ledger.add("b", "two", { value: 2 });
    ledger.add("c", "three", { value: 3 });

    const entries = ledger.list.filter((e) => e.seq !== 1);
    const verification = EvidenceLedger.verifyChain(entries);
    assert.equal(verification.ok, false);
  });

  test("detects a reordered chain", () => {
    const ledger = new EvidenceLedger("test-key");
    ledger.add("a", "one", { value: 1 });
    ledger.add("b", "two", { value: 2 });

    const entries = ledger.list.map((e) => ({ ...e })).reverse().map((e, i) => ({ ...e, seq: i }));
    const verification = EvidenceLedger.verifyChain(entries);
    assert.equal(verification.ok, false);
  });

  test("verifies the seal signature against the operator key", () => {
    const ledger = new EvidenceLedger("operator-secret");
    ledger.add("a", "one", { value: 1 });
    const seal = ledger.seal();

    assert.equal(EvidenceLedger.verifySignature(seal.root, seal.signature, "operator-secret"), true);
    assert.equal(EvidenceLedger.verifySignature(seal.root, seal.signature, "wrong-key"), false);
    assert.equal(
      EvidenceLedger.verifySignature(seal.root, "00".repeat(32), "operator-secret"),
      false,
      "a forged signature must not verify",
    );
  });

  test("canonical JSON is key-order independent", () => {
    assert.equal(canonical({ b: 1, a: 2 }), canonical({ a: 2, b: 1 }));
    assert.notEqual(canonical({ a: 2, b: 1 }), canonical({ a: 2, b: 2 }));
  });
});

describe("intelligence layer", () => {
  const input: IntelligenceInput = {
    canonicalUrl: "https://example.eu/",
    hostingRegion: "European Union / EEA",
    countryCode: "DE",
    organization: "Hetzner",
    bindingFrameworks: ["gdpr", "eprivacy", "eaa", "dsa", "aiact", "nis2", "ddg"],
    excluded: [{ short: "CCPA/CPRA", reason: "Not established in the United States." }],
    trackers: [{ name: "Google Analytics", countryHint: "US" }],
    consent: { bannerDetected: true, priorConsent: true },
    headers: { https: true, hsts: false, csp: false, securityTxt: false },
    accessibility: { score: 60, worstMarkers: ["no skip link (2.4.1)"] },
    darkPatterns: { examples: [] },
    aiSurfaces: [],
    failures: [],
  };

  test("the narrative is substantive, not a placeholder", () => {
    const narrative = heuristicNarrative(input);
    assert.ok(narrative.summary.length > 200);
    assert.ok(narrative.priorityActions.length >= 4, "it must still produce an actionable plan");
    assert.ok(narrative.residualRisk.length > 100);
    assert.ok(narrative.jurisdictionReasoning.length > 100);
  });

  test("it does not recommend instruments that do not bind the controller", () => {
    const narrative = heuristicNarrative(input);
    const frameworks = new Set(narrative.priorityActions.map((a) => a.framework));
    assert.equal(frameworks.has("ccpa"), false);
    assert.equal(frameworks.has("ada"), false);
    assert.equal(frameworks.has("nis2"), true);
    assert.equal(frameworks.has("eaa"), true);
  });

  test("it leads with the most severe failure, and attributes it to its real framework", () => {
    const narrative = heuristicNarrative({
      ...input,
      failures: [
        { id: "DDG-5-IDENT", framework: "ddg", severity: "critical", title: "Name and postal address of the provider", detail: "No postal address was found." },
        { id: "NIS-21F", framework: "nis2", severity: "high", title: "Network and information system security", detail: "No Content-Security-Policy." },
      ],
    });
    assert.match(narrative.summary, /DDG-5-IDENT/);
    assert.match(narrative.summary, /DDG § 5/, "the framework must be named correctly, not inferred from the id prefix");
    assert.match(narrative.summary, /name and postal address/);
  });

  test("it recommends the consent gate when pre-consent storage is detected", () => {
    const narrative = heuristicNarrative({ ...input, consent: { bannerDetected: false, priorConsent: false } });
    const consentAction = narrative.priorityActions.find((a) => a.framework === "eprivacy");
    assert.ok(consentAction, "a pre-consent finding must produce the consent action");
    assert.match(consentAction?.rationale ?? "", /Planet49|Article 5\(3\)/);
  });

  test("it warns that the territoriality determination is provisional when the region is unknown", () => {
    const narrative = heuristicNarrative({ ...input, hostingRegion: "Undetermined", countryCode: null });
    assert.match(narrative.residualRisk, /provisional/);
  });

  test("an empty exclusion list still produces a complete jurisdiction section", () => {
    const narrative = heuristicNarrative({ ...input, excluded: [] });
    assert.ok(narrative.jurisdictionReasoning.length > 100);
    assert.match(narrative.jurisdictionReasoning, /sovereign territoriality/i);
  });
});

describe("scoring", () => {
  const evals: EvalMap = {
    "GDPR-A32": { verdict: "fail", evidence: [], detail: "", remediation: "", confidence: "high" },
    "GDPR-A13": { verdict: "pass", evidence: [], detail: "", remediation: "", confidence: "high" },
    "GDPR-A30": { verdict: "unknown", evidence: [], detail: "", remediation: "", confidence: "low" },
  };

  test("excludes untestable controls from the denominator rather than scoring them as failures", () => {
    const assessment = assessFramework("gdpr", evals, true, "binding");
    // Art. 32 is high severity (weight 6) failing, Art. 13 high (6) passing,
    // Art. 30 is a document obligation and must not drag the score. The other
    // nine GDPR controls have no evaluation here and default to unknown, so
    // they are counted for manual review but contribute nothing to the score.
    assert.equal(assessment.score, 50, "an unknown control must not count as a failure");
    assert.equal(assessment.findings.length, 12);
    assert.equal(assessment.needsManualReview, 10);
    assert.equal(assessment.verdict, "fail");
  });

  test("an excluded framework reports na, not a score", () => {
    const assessment = assessFramework("ccpa", evals, false, "outside scope");
    assert.equal(assessment.verdict, "na");
    assert.equal(assessment.binding, false);
  });

  test("a framework with no determinable control defaults to full marks rather than zero", () => {
    const assessment = assessFramework(
      "dsa",
      { "DSA-A17": { verdict: "unknown", evidence: [], detail: "", remediation: "", confidence: "low" } },
      true,
      "binding",
    );
    assert.equal(assessment.score, 100);
    assert.equal(assessment.needsManualReview, 7, "all seven DSA controls are untested here");
  });

  test("the scorecard blocks on a high-severity failure", () => {
    const assessments = [
      assessFramework("gdpr", evals, true, "binding"),
      assessFramework("ddg", {}, true, "binding"),
    ];
    const scorecard = buildScorecard(assessments);
    assert.equal(scorecard.verdict, "fail");
    assert.equal(scorecard.blockingFindings, 1);
    assert.ok(scorecard.byFamily.some((f) => f.family === "EU" || f.family === "DE"));
  });
});
