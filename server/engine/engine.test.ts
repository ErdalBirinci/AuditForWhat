import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as cheerio from "cheerio";
import { openPhases, PHASE_ORDER } from "./orchestrator.js";
import { CONTROLS } from "./frameworks.js";
import { RULES_VERSION, controlTableVersion } from "./rule-version.js";

import {
  isSitemapIndex,
  isDisallowed,
  parseRobots,
  parseSitemap,
  seedFromSitemap,
  templateKey,
} from "./crawler.js";
import {
  applicability,
  regionOf,
  regionLabel,
  EU_EEA,
} from "./jurisdiction.js";
import {
  applyDeclaredRegion,
  isDeclarableRegion,
} from "../../src/shared/regions.js";
import {
  classifyCookie,
  identifyVendor,
  parseSetCookie,
  buildTrackerInventory,
} from "./trackers.js";
import { analyseSecurityTxt } from "./headers.js";
import { EvidenceLedger, canonical, sha256, GENESIS } from "./ledger.js";
import { heuristicNarrative, type IntelligenceInput } from "./intelligence.js";
import { analyseAccessibility } from "./a11y.js";
import { analyseConsent } from "./consent.js";
import { analyseTransparency } from "./transparency.js";
import { probeServiceSurface, parseOidc } from "./serviceSurface.js";
import type { PageArtifact } from "./crawler.js";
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
      [
        "User-agent: *",
        "Disallow: /a # trailing comment",
        "# a full-line comment",
        "Disallow: /b",
      ].join("\n"),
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
    assert.equal(
      isDisallowed("/marketing", rules),
      null,
      "a different first segment must not match",
    );
    assert.equal(
      isDisallowed("/Admin", rules),
      null,
      "paths are case sensitive",
    );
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
    assert.equal(regionOf("CH"), "CH");
    assert.equal(regionOf("CA"), "CA");
    assert.equal(regionOf("ZA"), "ZA");
    assert.equal(regionOf(null), "UNKNOWN");
    assert.ok(EU_EEA.has("NO"));
  });

  const eu = { hasEuLanguageHint: true, tracksEuUsers: true };
  const nonEu = { hasEuLanguageHint: false, tracksEuUsers: false };

  test("a declared jurisdiction replaces the hosting region, so the other continent's statutes never enter the set", () => {
    // A European business behind an American edge: hosting says US, the
    // operator says EU. The declaration has to win on both halves of the
    // evidence, otherwise CCPA re-enters through the country code.
    const european = applyDeclaredRegion("EU", "US", "US");
    assert.deepEqual(european, { region: "EU", country: null });
    const europeanScope = {
      ...nonEu,
      hostingCountry: european.country,
      declaredRegion: european.region,
    };
    assert.equal(
      applicability("ccpa", european.region, "com", europeanScope).binding,
      false,
      "a declared EU establishment must not be assessed against CCPA",
    );
    assert.equal(
      applicability("ada", european.region, "com", europeanScope).binding,
      false,
    );
    assert.equal(
      applicability("gdpr", european.region, "com", europeanScope).binding,
      true,
    );

    // The mirror case: an American business on German infrastructure. The
    // hosting region must not drag the EU set in behind the declaration.
    const american = applyDeclaredRegion("US", "DE", "DE");
    assert.deepEqual(american, { region: "US", country: "US" });
    const americanScope = {
      ...nonEu,
      hostingCountry: american.country,
      declaredRegion: american.region,
    };
    assert.equal(
      applicability("ccpa", american.region, "com", americanScope).binding,
      true,
    );
    assert.equal(
      applicability("gdpr", american.region, "com", americanScope).binding,
      false,
    );

    // No declaration leaves the crawl in charge, which is the behaviour every
    // audit had before the field existed.
    assert.deepEqual(applyDeclaredRegion(null, "UK", "GB"), {
      region: "UK",
      country: "GB",
    });
  });

  test("only the regions the matrix can assess are declarable", () => {
    assert.equal(isDeclarableRegion("EU"), true);
    assert.equal(isDeclarableRegion("TR"), true);
    assert.equal(isDeclarableRegion("UNKNOWN"), false);
    assert.equal(isDeclarableRegion("GLOBAL"), false);
    assert.equal(isDeclarableRegion("eu"), false);
    assert.equal(isDeclarableRegion(null), false);
    assert.equal(isDeclarableRegion({ region: "EU" }), false);
  });

  test("excludes US instruments when hosted in the EU, and records why", () => {
    for (const id of ["ccpa", "ada", "ftc"] as const) {
      const decision = applicability(id, "EU", "eu", eu);
      assert.equal(
        decision.binding,
        false,
        `${id} should not bind an EU-hosted service`,
      );
      assert.ok(decision.reason.length > 60, `${id} must carry a reason`);
    }
    // The exclusion note must still name the instrument's own trigger, so the
    // reader is not left thinking the question was simply never asked.
    assert.match(
      applicability("ccpa", "EU", "eu", eu).reason,
      /1798\.140\(i\)|threshold/i,
    );
  });

  test("binds the EU instruments when hosted in the EU", () => {
    for (const id of [
      "gdpr",
      "eprivacy",
      "eaa",
      "dsa",
      "aiact",
      "nis2",
    ] as const) {
      assert.equal(
        applicability(id, "EU", "eu", eu).binding,
        true,
        `${id} should bind an EU-hosted service`,
      );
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

  test("maps the new regions apart from their neighbours", () => {
    assert.equal(regionOf("TR"), "TR");
    assert.equal(regionOf("SA"), "MEA");
    assert.equal(regionOf("IL"), "MEA");
    assert.equal(regionOf("NG"), "MEA");
    assert.equal(regionOf("MX"), "LATAM");
    assert.equal(regionOf("AR"), "LATAM");
    assert.equal(regionOf("CO"), "LATAM");
    assert.equal(regionOf("BR"), "BR"); // Brazil keeps its own region
    assert.equal(regionLabel("TR"), "Türkiye");
    assert.equal(regionLabel("MEA"), "Middle East & Africa");
    assert.equal(regionLabel("LATAM"), "Latin America");
  });

  const bare = { hasEuLanguageHint: false, tracksEuUsers: false };

  test("binds the national statutes on establishment and domain signals", () => {
    assert.equal(applicability("kvkk", "TR", "tr", bare).binding, true);
    assert.equal(applicability("kvkk", "US", "com", bare).binding, false);
    assert.equal(applicability("dpdp", "APAC", "in", bare).binding, true);
    assert.equal(applicability("dpdp", "APAC", "sg", bare).binding, false); // a Singapore site is not Indian law
    assert.equal(applicability("appi", "APAC", "jp", bare).binding, true);
    assert.equal(applicability("pipa", "APAC", "kr", bare).binding, true);
    assert.equal(applicability("ispl", "MEA", "il", bare).binding, true);
    assert.equal(applicability("gccpdpl", "MEA", "sa", bare).binding, true);
    assert.equal(applicability("ndpa", "MEA", "ng", bare).binding, true);
    assert.equal(applicability("mx", "LATAM", "mx", bare).binding, true);
    assert.equal(applicability("ar", "LATAM", "com", bare).binding, false);
  });

  test("a .tr domain binds KVKK even when the infrastructure sits elsewhere", () => {
    const decision = applicability("kvkk", "US", "com.tr", bare);
    assert.equal(decision.binding, true);
    assert.match(decision.reason, /6698/);
  });

  test("script hints bind the statute whose hook is the audience", () => {
    assert.equal(
      applicability("appi", "US", "com", { ...bare, jaHint: true }).binding,
      true,
    );
    assert.equal(
      applicability("pipa", "US", "com", { ...bare, koHint: true }).binding,
      true,
    );
    assert.equal(
      applicability("kvkk", "US", "com", { ...bare, trHint: true }).binding,
      true,
    );
    assert.equal(
      applicability("gccpdpl", "US", "com", { ...bare, arHint: true }).binding,
      true,
    );
    assert.equal(
      applicability("dpdp", "US", "com", { ...bare, indicHint: true }).binding,
      true,
    );
    assert.equal(
      applicability("ispl", "US", "com", { ...bare, heHint: true }).binding,
      true,
    );
  });

  test("CIPA follows the US establishment signal and names its own trigger when excluded", () => {
    assert.equal(applicability("cipa", "US", "com", bare).binding, true);
    const excluded = applicability("cipa", "EU", "eu", bare);
    assert.equal(excluded.binding, false);
    assert.match(excluded.reason, /parties/);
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
    assert.equal(
      identifyVendor("https://www.google-analytics.com/analytics.js")?.name,
      "Google Analytics",
    );
    assert.equal(
      identifyVendor("https://connect.facebook.net/en_US/fbevents.js")?.name,
      "Meta Pixel",
    );
    assert.equal(
      identifyVendor("https://static.hotjar.com/c/hotjar-1.js")?.name,
      "Hotjar",
    );
    // A vendor's own CDN still reads as the vendor.
    assert.equal(
      identifyVendor("https://cdn.matomo.cloud/matomo.js")?.name,
      "Matomo",
    );
    // A generic CDN is reported as the CDN. Attributing a jsDelivr path to
    // Matomo would put a name in the transfer register that the URL does not
    // support, which is worse than naming the host.
    assert.equal(
      identifyVendor("https://cdn.jsdelivr.net/npm/matomo.js")?.name,
      "Script CDN",
    );
  });

  test("parses Set-Cookie attributes", () => {
    const cookies = parseSetCookie([
      "sid=abc123; Path=/; HttpOnly; Secure; SameSite=Lax",
    ]);
    assert.equal(cookies.length, 1);
    assert.equal(cookies[0]?.name, "sid");
    assert.equal(cookies[0]?.secure, true);
    assert.equal(cookies[0]?.httpOnly, true);
    assert.equal(cookies[0]?.sameSite, "Lax");
    assert.equal(cookies[0]?.session, true);
  });

  test("excludes first-party resources from the third-party inventory", () => {
    const inventory = buildTrackerInventory(
      [
        {
          url: "https://example.eu/",
          resources: [
            "https://example.eu/app.js",
            "https://www.google-analytics.com/analytics.js",
          ],
        },
      ],
      new Set(["example.eu"]),
      true,
    );
    assert.equal(inventory.length, 1);
    assert.equal(inventory[0]?.name, "Google Analytics");
    assert.equal(
      inventory[0]?.transfersOutsideEu,
      true,
      "a US vendor on an EU service is a transfer surface",
    );
  });
});

describe("security.txt (RFC 9116)", () => {
  const fetcher =
    (body: string, ok = true) =>
    async () => ({ status: ok ? 200 : 404, body, ok });

  test("accepts a compliant file", async () => {
    const future = new Date(Date.now() + 86_400_000 * 30).toISOString();
    const result = await analyseSecurityTxt(
      "https://example.com",
      fetcher(
        `Contact: mailto:security@example.com\nExpires: ${future}\nCanonical: https://example.com/.well-known/security.txt\n`,
      ),
    );
    assert.equal(
      result.valid,
      true,
      `expected valid, got: ${result.issues.join(" | ")}`,
    );
    assert.equal(
      result.foundAt,
      "https://example.com/.well-known/security.txt",
    );
  });

  test("rejects a file with no Expires field", async () => {
    const result = await analyseSecurityTxt(
      "https://example.com",
      fetcher("Contact: mailto:a@b.c\n"),
    );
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
    const result = await analyseSecurityTxt(
      "https://example.com",
      fetcher(`Contact: the security team\nExpires: ${future}\n`),
    );
    assert.equal(result.valid, false);
    assert.ok(result.issues.some((i) => /mailto/i.test(i)));
  });

  test("collapses a flood of separator-less lines into one counted issue", async () => {
    const flood = Array.from(
      { length: 400 },
      (_, i) => `<script id="s${i}">`,
    ).join("\n");
    const result = await analyseSecurityTxt(
      "https://example.com",
      fetcher(
        `Contact: mailto:a@b.c\nExpires: 2099-01-01T00:00:00.000Z\n${flood}`,
      ),
    );
    // One issue per line put the whole endpoint into the report, the
    // assessment prose and the evidence list; the count carries it instead.
    assert.equal(
      result.issues.filter((i) => i.startsWith("Unparsable line:")).length,
      0,
    );
    assert.ok(
      result.issues.some((i) => i.startsWith("400 lines carry no")),
      JSON.stringify(result.issues),
    );
    assert.ok(
      result.issues.length <= 3,
      `issues must stay bounded, got ${result.issues.length}`,
    );
  });

  test("keeps each separator-less line when there are only a few", async () => {
    const result = await analyseSecurityTxt(
      "https://example.com",
      fetcher(
        "Contact: mailto:a@b.c\nExpires: 2099-01-01T00:00:00.000Z\njunk one\njunk two",
      ),
    );
    assert.equal(
      result.issues.filter((i) => i.startsWith("Unparsable line:")).length,
      2,
    );
  });

  test("reports absence with both candidate paths checked", async () => {
    const calls: string[] = [];
    const result = await analyseSecurityTxt(
      "https://example.com",
      async (url) => {
        calls.push(url);
        return { status: 404, body: "", ok: false };
      },
    );
    assert.equal(result.foundAt, null);
    assert.equal(result.valid, false);
    assert.deepEqual(calls, [
      "https://example.com/.well-known/security.txt",
      "https://example.com/security.txt",
    ]);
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

    const entries = ledger.list
      .map((e) => ({ ...e }))
      .reverse()
      .map((e, i) => ({ ...e, seq: i }));
    const verification = EvidenceLedger.verifyChain(entries);
    assert.equal(verification.ok, false);
  });

  test("verifies the seal signature against the operator key", () => {
    const ledger = new EvidenceLedger("operator-secret");
    ledger.add("a", "one", { value: 1 });
    const seal = ledger.seal();

    assert.equal(
      EvidenceLedger.verifySignature(
        seal.root,
        seal.signature,
        "operator-secret",
      ),
      true,
    );
    assert.equal(
      EvidenceLedger.verifySignature(seal.root, seal.signature, "wrong-key"),
      false,
    );
    assert.equal(
      EvidenceLedger.verifySignature(
        seal.root,
        "00".repeat(32),
        "operator-secret",
      ),
      false,
      "a forged signature must not verify",
    );
  });

  test("canonical JSON is key-order independent", () => {
    assert.equal(canonical({ b: 1, a: 2 }), canonical({ a: 2, b: 1 }));
    assert.notEqual(canonical({ a: 2, b: 1 }), canonical({ a: 2, b: 2 }));
  });
});

describe("accessibility markers across the crawl", () => {
  /**
   * A page as the crawler hands it to the engine: a parsed DOM and the body it
   * was parsed from. Every other field is what the analysis never reads, so the
   * helper fills them once and the tests only say what they changed.
   */
  function page(url: string, body: string): PageArtifact {
    const $ = cheerio.load(body);
    return {
      url,
      finalUrl: url,
      depth: url === "https://example.eu/" ? 0 : 1,
      status: 200,
      headers: {},
      body,
      $,
      title: $("title").first().text().trim() || null,
      lang: $("html").attr("lang") ?? null,
      bytes: Buffer.byteLength(body, "utf8"),
      ms: 12,
      waf: null,
      contentType: "text/html",
      cookies: [],
      transport: "http",
      challengeCleared: false,
    };
  }

  const clean =
    '<html lang="en"><head><title>Home</title></head><body><main><h1>Home</h1></main></body></html>';

  test("reads the marker set from every page, not the landing page alone", () => {
    const result = analyseAccessibility([
      page("https://example.eu/", clean),
      page(
        "https://example.eu/privacy",
        '<html lang="en"><head><title>Privacy</title></head><body><main><img><img></main></body></html>',
      ),
    ]);

    // Two images on a subpage, one at the top. The landing page has none.
    assert.equal(result.markers.imagesTotal, 2);
    assert.equal(result.markers.imagesWithoutAlt, 2);
    assert.equal(result.pages?.length, 2);
    // Worst first: the subpage carries the defect, so it is row one.
    assert.equal(result.pages?.[0]?.url, "https://example.eu/privacy");
    assert.ok(
      result.pages?.[0]?.failures.some((failure) => /alt text/.test(failure)),
      "the subpage row must name the check it failed",
    );
  });

  test("reduces to conformance rather than an average", () => {
    const result = analyseAccessibility([
      page("https://example.eu/", clean),
      // A subpage with no language attribute: the kind of defect an average
      // across the crawl would bury under a well-built landing page.
      page(
        "https://example.eu/terms",
        "<html><head><title>Terms</title></head><body><h1>Terms</h1></body></html>",
      ),
    ]);

    assert.equal(
      result.markers.hasLang,
      false,
      "a page without lang falsifies the site",
    );
    assert.equal(
      result.markers.hasMainLandmark,
      false,
      "a page without a main landmark falsifies the site",
    );
    assert.equal(
      result.markers.hasTitle,
      true,
      "both pages had a title, so the site does",
    );
    assert.ok(
      result.pages?.some(
        (p) => p.url === "https://example.eu/terms" && p.score < 100,
      ),
    );
  });

  test("a page row is not marked down for a site-wide disclosure it cannot carry", () => {
    const result = analyseAccessibility([
      page("https://example.eu/", clean),
      page("https://example.eu/about", clean),
    ]);

    // No accessibility statement exists anywhere, so the site score pays that
    // weight and the page rows do not. Both measure the same pages, so the gap
    // is the statement and nothing else — which is the check.
    assert.equal(result.accessibilityStatement.present, false);
    assert.ok(
      result.score < 100,
      "the site score must answer for the missing statement",
    );
    for (const row of result.pages ?? []) {
      assert.equal(
        row.score > result.score,
        true,
        `${row.url} must not be charged for the site's statement`,
      );
    }
  });

  test("no pages means an empty marker set and a zero score, not a crash", () => {
    const result = analyseAccessibility([]);

    assert.equal(result.score, 0);
    assert.equal(result.markers.imagesWithoutAlt, 0);
    assert.deepEqual(result.pages ?? [], []);
  });
});

describe("tracker inventory", () => {
  test("marks a vendor the browser saw request at runtime, not only one declared in markup", () => {
    const own = new Set(["example.eu"]);
    const inventory = buildTrackerInventory(
      [
        {
          url: "https://example.eu/",
          // The markup declares Google Analytics and nothing else.
          resources: ["https://www.googletagmanager.com/gtag/js?id=G-1"],
          // The browser's request log also holds the pixel that script injected.
          requests: ["https://www.google-analytics.com/collect?v=1"],
        },
      ],
      own,
      false,
    );

    const gtm = inventory.find((t) => t.domain === "www.googletagmanager.com");
    const ga = inventory.find((t) => t.domain === "www.google-analytics.com");

    // The injected pixel was never in the markup, so it is only in the
    // inventory because the request log was read.
    assert.ok(gtm, "the declared vendor is inventoried");
    assert.ok(
      ga,
      "the runtime-only vendor is inventoried from the request log",
    );
    assert.equal(
      gtm?.runtime,
      false,
      "a vendor only in the markup was not observed",
    );
    assert.equal(
      ga?.runtime,
      true,
      "a vendor only in the request log was observed",
    );
  });

  test("counts distinct pages, not references, and leaves runtime false when nothing was observed", () => {
    const own = new Set<string>();
    const inventory = buildTrackerInventory(
      [
        {
          url: "https://example.eu/",
          resources: ["https://fonts.example.com/a.css"],
        },
        // Same vendor on a second page: one reference each, two pages.
        {
          url: "https://example.eu/about",
          resources: ["https://fonts.example.com/b.css"],
        },
        // Fetch-only page: requests absent, not empty.
        { url: "https://example.eu/privacy", resources: [] },
      ],
      own,
      false,
    );

    assert.equal(inventory[0]?.count, 2, "both references are counted");
    assert.equal(inventory[0]?.pages, 2, "but across two distinct pages");
    assert.equal(
      inventory[0]?.runtime,
      false,
      "nothing was observed, so nothing is marked as seen live",
    );
  });
});

describe("consent timing evidence", () => {
  const own = new Set(["example.eu"]);

  /** Minimal pages: the consent engine reads the landing page's markup. */
  function page(body: string): PageArtifact {
    const $ = cheerio.load(body);
    return {
      url: "https://example.eu/",
      finalUrl: "https://example.eu/",
      depth: 0,
      status: 200,
      headers: {},
      body,
      $,
      title: "Home",
      lang: "en",
      bytes: Buffer.byteLength(body, "utf8"),
      ms: 10,
      waf: null,
      contentType: "text/html",
      cookies: [],
      transport: "browser",
      challengeCleared: false,
      requests: [],
    };
  }

  const banner = `
    <html lang="en"><head><title>Home</title></head><body>
      <div class="cc-banner">
        <button class="cc-btn">Accept all</button>
        <button class="cc-btn">Reject all</button>
      </div>
      <a href="/privacy">Privacy</a>
    </body></html>`;

  test("a measured pre-consent request is reported, not hedged", () => {
    const result = analyseConsent({
      pages: [page(banner)],
      cookiesFromHeaders: [],
      resourcesByPage: [],
      ownHostnames: own,
      probe: {
        ran: true,
        reason: null,
        bannerCategories: null,
        bannerVisibleBefore: true,
        before: { cookies: [], requests: [] },
        after: { cookies: [], requests: [] },
        dismissedWith: "accept",
        firedBeforeConsent: ["https://www.google-analytics.com/collect?v=1"],
        releasedAfterConsent: [],
        cookiesBeforeConsent: [],
        reject: null,
        gpc: null,
      },
    });

    // This is the finding the probe exists to produce, and it has to reach the
    // reader as a measurement rather than as a possibility.
    assert.ok(
      result.suspiciousPatterns.some(
        (p) =>
          /non-essential third-party request/i.test(p) && /measured/i.test(p),
      ),
      "the pattern must say the pre-consent request was measured",
    );
    assert.ok(
      result.score < 100,
      "a measured pre-consent transfer moves the score",
    );
  });

  /**
   * A banner whose notice promises to honour the Global Privacy Control. The
   * promise is the whole point: the signal pass on its own says what the site
   * does, and only the pair of them says whether it did what it said.
   */
  const promising = `
    <html lang="en"><head><title>Home</title></head><body>
      <div class="cc-banner">
        <button class="cc-btn">Accept all</button>
        <button class="cc-btn">Reject all</button>
      </div>
      <p>We honour the Global Privacy Control signal.</p>
      <a href="/privacy">Privacy</a>
    </body></html>`;

  test("a signal the notice promises to honour and the site ignores is a failed refusal", () => {
    const result = analyseConsent({
      pages: [page(promising)],
      cookiesFromHeaders: [],
      resourcesByPage: [],
      ownHostnames: own,
      probe: {
        ran: true,
        reason: null,
        bannerCategories: null,
        bannerVisibleBefore: true,
        before: { cookies: [], requests: [] },
        after: null,
        dismissedWith: null,
        firedBeforeConsent: [],
        releasedAfterConsent: [],
        cookiesBeforeConsent: [],
        reject: null,
        gpc: {
          requests: ["https://www.google-analytics.com/collect?v=1"],
          cookies: ["_ga=GA1.1"],
          reason: null,
        },
      },
    });

    assert.equal(
      result.timing?.gpc?.honored,
      false,
      "the signal was sent and the site answered it with a tracker",
    );
    assert.equal(result.timing?.gpc?.requests.length, 1);
    assert.equal(result.timing?.gpc?.cookies.length, 1);
    assert.ok(
      result.score <= 80,
      "a promise contradicted by the measurement costs score",
    );
  });

  test("honouring the signal costs nothing that ignoring it costs", () => {
    const measure = (requests: string[]) =>
      analyseConsent({
        pages: [page(promising)],
        cookiesFromHeaders: [],
        resourcesByPage: [],
        ownHostnames: own,
        probe: {
          ran: true,
          reason: null,
          bannerCategories: null,
          bannerVisibleBefore: true,
          before: { cookies: [], requests: [] },
          after: null,
          dismissedWith: null,
          firedBeforeConsent: [],
          releasedAfterConsent: [],
          cookiesBeforeConsent: [],
          reject: null,
          gpc: { requests, cookies: [], reason: null },
        },
      });

    const quiet = measure([]);
    const ignored = measure(["https://www.google-analytics.com/collect?v=1"]);

    assert.equal(quiet.timing?.gpc?.honored, true);
    assert.equal(ignored.timing?.gpc?.honored, false);
    assert.ok(
      quiet.score > ignored.score,
      "the same site must score better when it honours the signal",
    );
  });

  test("the timing block is carried through so the report can show the URLs", () => {
    const result = analyseConsent({
      pages: [page(banner)],
      cookiesFromHeaders: [],
      resourcesByPage: [],
      ownHostnames: own,
      probe: {
        ran: true,
        reason: null,
        bannerCategories: null,
        bannerVisibleBefore: null,
        before: { cookies: [], requests: [] },
        after: null,
        dismissedWith: null,
        firedBeforeConsent: ["https://example-analytics.test/pixel.gif"],
        releasedAfterConsent: ["https://example-social.test/widget.js"],
        cookiesBeforeConsent: [],
        reject: null,
        gpc: null,
      },
    });

    assert.equal(result.timing?.ran, true);
    assert.deepEqual(result.timing?.firedBeforeConsent, [
      "https://example-analytics.test/pixel.gif",
    ]);
    assert.deepEqual(result.timing?.releasedAfterConsent, [
      "https://example-social.test/widget.js",
    ]);
    // The gate working is recorded as a pattern too: it is the other half of the
    // answer, and leaving it out would read as "nothing functioned".
    assert.ok(
      result.suspiciousPatterns.some((p) => /working as intended/i.test(p)),
    );
  });

  test("no probe leaves the timing unverified, and says so instead of passing it", () => {
    const result = analyseConsent({
      pages: [page(banner)],
      cookiesFromHeaders: [],
      resourcesByPage: [],
      ownHostnames: own,
      probe: null,
    });

    assert.equal(
      result.timing,
      undefined,
      "nothing is asserted about a probe that did not run",
    );
    assert.ok(
      !result.suspiciousPatterns.some((p) =>
        /non-essential third-party request/i.test(p),
      ),
    );
  });
});

describe("Art. 13 / 14 notice contents", () => {
  function noticePage(body: string): {
    pages: PageArtifact[];
    legal: PageArtifact[];
  } {
    const $ = cheerio.load(body);
    const page: PageArtifact = {
      url: "https://example.eu/privacy",
      finalUrl: "https://example.eu/privacy",
      depth: 0,
      status: 200,
      headers: {},
      body,
      $,
      title: "Privacy",
      lang: "en",
      bytes: Buffer.byteLength(body, "utf8"),
      ms: 10,
      waf: null,
      contentType: "text/html",
      cookies: [],
      transport: "http",
      challengeCleared: false,
      requests: [],
    };
    return { pages: [page], legal: [page] };
  }

  test("finds the disclosures the notice actually contains, and records the sentence", () => {
    const { pages, legal } = noticePage(`
      <html lang="en"><head><title>Privacy</title></head><body>
        <p>We are the controller of your personal data and our data protection officer is reachable at dpo@example.eu.</p>
        <p>The legal basis for the processing is Art. 6(1)(a) and Art. 6(1)(f) GDPR. The legitimate interests we pursue are network security and fraud prevention.</p>
        <p>Recipients of your data are categories of hosting providers located in the EU.</p>
        <p>We retain your data for 90 days after your last login.</p>
        <p>You may withdraw your consent at any time, and lodge a complaint with a supervisory authority.</p>
      </body></html>`);

    const result = analyseTransparency({ pages, fetchedLegalPages: legal });
    const byArticle = new Map(
      result.noticeDisclosures.map((d) => [d.article, d]),
    );

    assert.equal(
      byArticle.get("13(1)(a)")?.present,
      true,
      "controller identity",
    );
    assert.equal(
      byArticle.get("13(1)(b)")?.present,
      true,
      "data protection officer",
    );
    assert.equal(byArticle.get("13(1)(c)")?.present, true, "legal bases");
    assert.equal(
      byArticle.get("13(1)(d)")?.present,
      true,
      "legitimate interests",
    );
    assert.equal(byArticle.get("13(1)(e)")?.present, true, "recipients");
    assert.equal(byArticle.get("13(2)(a)")?.present, true, "retention");
    assert.equal(byArticle.get("13(2)(c)")?.present, true, "withdrawal");
    assert.equal(byArticle.get("13(2)(d)")?.present, true, "complaint");
    // Not disclosed anywhere in the text above.
    assert.equal(
      byArticle.get("13(1)(f)")?.present,
      false,
      "third-country transfers",
    );
    assert.equal(
      byArticle.get("13(2)(f)")?.present,
      false,
      "automated decision-making",
    );

    // The evidence is the sentence, not a boolean, so a reader can check it.
    const retention = byArticle.get("13(2)(a)");
    assert.ok(
      retention?.evidence?.includes("90 days"),
      "the matched sentence is carried out",
    );
  });

  test("no reachable notice leaves the record empty and says so", () => {
    const landing = cheerio.load(
      '<html lang="en"><head><title>Home</title></head><body><a href="/privacy">Privacy</a></body></html>',
    );
    const page: PageArtifact = {
      url: "https://example.eu/",
      finalUrl: "https://example.eu/",
      depth: 0,
      status: 200,
      headers: {},
      body: "x",
      $: landing,
      title: "Home",
      lang: "en",
      bytes: 1,
      ms: 10,
      waf: null,
      contentType: "text/html",
      cookies: [],
      transport: "http",
      challengeCleared: false,
    };
    const result = analyseTransparency({
      pages: [page],
      fetchedLegalPages: [],
    });

    assert.equal(result.noticeCheckedUrl, null, "no notice was read");
    assert.equal(
      result.noticeDisclosures.length,
      0,
      "nothing is claimed as checked",
    );
  });
});

/**
 * The service surface is read through the transport, so most of it cannot be
 * tested against a local server: the loopback guard refuses exactly the
 * address a local test would have to use, and asserting the probe reaches
 * 127.0.0.1 would be asserting that guard does not work.
 *
 * So the test splits where the code splits. The guard is tested for what it
 * refuses, and the document parser is tested directly because it is the part
 * with logic in it.
 */
describe("service surface", () => {
  test("refuses an origin the audit has no business describing", async () => {
    // The whole 127/8 block, not just 127.0.0.1, plus the private ranges an
    // off-box client cannot reach.
    for (const origin of [
      "http://127.0.0.1:5181",
      "http://127.0.0.2:5181",
      "http://localhost:5181",
      "http://10.0.0.5:5181",
      "http://192.168.1.10:5181",
      "http://[::1]:5181",
    ]) {
      const surface = await probeServiceSurface(origin);
      assert.equal(
        surface.unavailableReason,
        "the origin is not routable, so no well-known path can be described",
        `${origin} must be refused`,
      );
      assert.equal(
        surface.reachableCount,
        0,
        `${origin} must report nothing scanned`,
      );
    }
  });

  test("an unroutable origin is reported rather than thrown", async () => {
    const surface = await probeServiceSurface("not-a-url");
    assert.equal(
      surface.unavailableReason,
      "the origin is not routable, so no well-known path can be described",
    );
  });

  test("a discovery document is read for what it advertises", () => {
    const oidc = parseOidc(
      JSON.stringify({
        issuer: "https://example.eu",
        authorization_endpoint: "https://example.eu/authorize",
        token_endpoint: "https://example.eu/token",
        jwks_uri: "https://example.eu/jwks",
        end_session_endpoint: "https://example.eu/logout",
        grant_types_supported: ["authorization_code", "implicit"],
        code_challenge_methods_supported: ["plain"],
        scopes_supported: ["openid", "profile", "email"],
      }),
    );

    assert.ok(oidc);
    assert.equal(oidc.issuer, "https://example.eu");
    assert.equal(oidc.authorizationEndpoint, "https://example.eu/authorize");
    assert.equal(
      oidc.endSessionEndpoint,
      "https://example.eu/logout",
      "a logout endpoint is what makes withdrawability testable",
    );
    assert.equal(oidc.advertisesPkceS256, false, "plain is not S256");
    assert.deepEqual(
      oidc.riskyGrantTypes,
      ["implicit"],
      "the implicit flow was removed from OAuth 2.1 for leaking in the URL fragment",
    );
    assert.deepEqual(oidc.scopesRequestable, ["openid", "profile", "email"]);
  });

  test("the password grant is flagged where it is advertised", () => {
    const oidc = parseOidc(
      JSON.stringify({
        grant_types_supported: ["password", "authorization_code"],
      }),
    );
    assert.deepEqual(
      oidc?.riskyGrantTypes,
      ["password"],
      "the resource-owner grant cannot present the authorization screen",
    );
  });

  test("a discovery document that is not JSON is a null, never a crash", () => {
    assert.equal(parseOidc("<html>Home</html>"), null);
    assert.equal(parseOidc(""), null);
    // An empty JSON object is still a discovery document; it just discloses
    // nothing, and the caller has to be able to tell that apart.
    assert.deepEqual(parseOidc("{}")?.issuer, null);
  });

  test("a document without code_challenge_methods_supported is not recorded as advertising S256", () => {
    // The default is "not advertised", not "S256 present". A missing field
    // means the server never said, which is a different finding from a
    // server that published it.
    const oidc = parseOidc(
      JSON.stringify({
        issuer: "https://example.eu",
        grant_types_supported: [],
      }),
    );
    assert.equal(oidc?.advertisesPkceS256, false);
  });
});

describe("intelligence layer", () => {
  const input: IntelligenceInput = {
    canonicalUrl: "https://example.eu/",
    hostingRegion: "European Union / EEA",
    countryCode: "DE",
    organization: "Hetzner",
    bindingFrameworks: [
      "gdpr",
      "eprivacy",
      "eaa",
      "dsa",
      "aiact",
      "nis2",
      "ddg",
    ],
    excluded: [
      { short: "CCPA/CPRA", reason: "Not established in the United States." },
    ],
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
    assert.ok(
      narrative.priorityActions.length >= 4,
      "it must still produce an actionable plan",
    );
    assert.ok(narrative.residualRisk.length > 100);
    assert.ok(narrative.jurisdictionReasoning.length > 100);
  });

  test("it does not recommend instruments that do not bind the controller", () => {
    const narrative = heuristicNarrative(input);
    const frameworks = new Set(
      narrative.priorityActions.map((a) => a.framework),
    );
    assert.equal(frameworks.has("ccpa"), false);
    assert.equal(frameworks.has("ada"), false);
    assert.equal(frameworks.has("nis2"), true);
    assert.equal(frameworks.has("eaa"), true);
  });

  test("it leads with the most severe failure, and attributes it to its real framework", () => {
    const narrative = heuristicNarrative({
      ...input,
      failures: [
        {
          id: "DDG-5-IDENT",
          framework: "ddg",
          severity: "critical",
          title: "Name and postal address of the provider",
          detail: "No postal address was found.",
        },
        {
          id: "NIS-21F",
          framework: "nis2",
          severity: "high",
          title: "Network and information system security",
          detail: "No Content-Security-Policy.",
        },
      ],
    });
    assert.match(narrative.summary, /DDG-5-IDENT/);
    assert.match(
      narrative.summary,
      /DDG § 5/,
      "the framework must be named correctly, not inferred from the id prefix",
    );
    assert.match(narrative.summary, /name and postal address/);
  });

  test("it recommends the consent gate when pre-consent storage is detected", () => {
    const narrative = heuristicNarrative({
      ...input,
      consent: { bannerDetected: false, priorConsent: false },
    });
    const consentAction = narrative.priorityActions.find(
      (a) => a.framework === "eprivacy",
    );
    assert.ok(
      consentAction,
      "a pre-consent finding must produce the consent action",
    );
    assert.match(consentAction?.rationale ?? "", /Planet49|Article 5\(3\)/);
  });

  test("it warns that the territoriality determination is provisional when the region is unknown", () => {
    const narrative = heuristicNarrative({
      ...input,
      hostingRegion: "Undetermined",
      countryCode: null,
    });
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
    "GDPR-A32": {
      verdict: "fail",
      evidence: [],
      detail: "",
      remediation: "",
      confidence: "high",
    },
    "GDPR-A13": {
      verdict: "pass",
      evidence: [],
      detail: "",
      remediation: "",
      confidence: "high",
    },
    "GDPR-A30": {
      verdict: "unknown",
      evidence: [],
      detail: "",
      remediation: "",
      confidence: "low",
    },
  };

  test("excludes untestable controls from the denominator rather than scoring them as failures", () => {
    const assessment = assessFramework("gdpr", evals, true, "binding");
    // Art. 32 is high severity (weight 6) failing, Art. 13 high (6) passing,
    // Art. 30 is a document obligation and must not drag the score. The other
    // eleven GDPR controls have no evaluation here and default to unknown, so
    // they are counted for manual review but contribute nothing to the score.
    assert.equal(
      assessment.score,
      50,
      "an unknown control must not count as a failure",
    );
    assert.equal(assessment.findings.length, 14);
    assert.equal(assessment.needsManualReview, 12);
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
      {
        "DSA-A17": {
          verdict: "unknown",
          evidence: [],
          detail: "",
          remediation: "",
          confidence: "low",
        },
      },
      true,
      "binding",
    );
    assert.equal(assessment.score, 100);
    assert.equal(
      assessment.needsManualReview,
      13,
      "all thirteen DSA controls are untested here",
    );
  });

  test("the scorecard blocks on a high-severity failure", () => {
    const assessments = [
      assessFramework("gdpr", evals, true, "binding"),
      assessFramework("ddg", {}, true, "binding"),
    ];
    const scorecard = buildScorecard(assessments);
    assert.equal(scorecard.verdict, "fail");
    assert.equal(scorecard.blockingFindings, 1);
    assert.ok(
      scorecard.byFamily.some((f) => f.family === "EU" || f.family === "DE"),
    );
  });
});

/**
 * Coverage: what the crawl knew about, rather than what it happened to read.
 *
 * The page budget is the scarcest resource in an audit and the link graph is a
 * poor guide to a site — it lists what the navigation bar shows. These tests
 * pin the three things that widened the sample without widening the budget:
 * the sitemap as a source of candidates, template clustering so a catalogue
 * cannot eat the budget, and a candidate count the dossier can draw a coverage
 * bar against.
 */
describe("crawl coverage", () => {
  test("treats numbered, hashed and uuid paths as one template", () => {
    assert.equal(templateKey("/product/1001"), templateKey("/product/1002"));
    assert.equal(templateKey("/product/1001"), "/product/:n");
    assert.equal(
      templateKey("/orders/8f14e45fceea167a5a36dedd4bea2543"),
      "/orders/:h",
    );
    assert.equal(
      templateKey("/invoice/550e8400-e29b-41d4-a716-446655440000"),
      "/invoice/:uuid",
    );
    // Words are not numbers: two pages whose names differ by a word are two
    // pages that may hold different text.
    assert.notEqual(templateKey("/about"), templateKey("/about-us"));
    assert.equal(templateKey("/"), "/");
  });

  test("reads loc entries, decodes entities, dedupes and respects the limit", () => {
    const xml = [
      "<urlset>",
      "<url><loc>https://a.test/privacy</loc></url>",
      "<url><loc>https://a.test/privacy?a=1&amp;b=2</loc></url>",
      "<url><loc>https://a.test/privacy?a=1&amp;b=2</loc></url>",
      "<url><loc> https://a.test/terms </loc></url>",
      "</urlset>",
    ].join("");
    assert.deepEqual(parseSitemap(xml), [
      "https://a.test/privacy",
      "https://a.test/privacy?a=1&b=2",
      "https://a.test/terms",
    ]);
    assert.equal(parseSitemap(xml, 2).length, 2);
  });

  test("tells a sitemap index from a page list", () => {
    assert.equal(
      isSitemapIndex(
        "<sitemapindex><sitemap><loc>https://a.test/sitemap-1.xml</loc></sitemap></sitemapindex>",
      ),
      true,
    );
    assert.equal(
      isSitemapIndex("<urlset><url><loc>https://a.test/</loc></url></urlset>"),
      false,
    );
  });

  test("seeds a sitemap's pages, skipping robots and clustered templates", () => {
    // The crawl refuses private targets before it makes a request — an auditor
    // must not be pointable at the operator's own network — so the seeding step
    // is exercised directly rather than through a local server.
    const origin = "https://example.com";
    const normalize = (href: string): string | null => {
      try {
        const url = new URL(href, origin);
        // The crawl's own normalizer refuses a host that is not the target's;
        // this stand-in has to, or the test would assert a behaviour the crawl
        // does not have.
        return url.hostname === "example.com" ? url.toString() : null;
      } catch {
        return null;
      }
    };
    const rules = {
      sitemaps: [],
      crawlDelay: null,
      disallow: ["/admin"],
      matchedAgent: null,
      raw: "",
    };
    const state = {
      seen: new Set<string>(),
      discovered: new Set<string>(),
      templateCounts: new Map<string, number>([["/", 1]]),
      queue: [] as { url: string; depth: number }[],
      templateShare: 2,
    };

    const result = seedFromSitemap(
      [
        "/privacy",
        "/privacy",
        "/product/1001",
        "/product/1002",
        "/product/1003",
        "/admin/users",
        "https://other.example/net",
      ],
      normalize,
      rules,
      state,
    );

    assert.deepEqual(
      state.queue.map((item) => item.url),
      [
        "https://example.com/privacy",
        "https://example.com/product/1001",
        "https://example.com/product/1002",
      ],
      "privacy once, two of three catalogue pages, nothing off-site or under /admin",
    );
    assert.equal(result.seeded, 3);
    assert.equal(result.clustered, 1);
    assert.equal(result.disallowed, 1);
    assert.ok(state.queue.every((item) => item.depth === 1));
    // Everything found counts as discovered, including what was not queued:
    // a coverage bar that only counted queue entries would report 100% on a
    // crawl that deliberately skipped a third of the site.
    assert.equal(state.discovered.size, 5);
  });

  test("a thousand-page sitemap may only seed its share of the crawl", () => {
    // The scenario the ceiling exists for: an online catalogue that declares
    // every product in its sitemap. The file costs one request; the queue must
    // not grow by a thousand entries because of it.
    const origin = "https://example.com";
    const normalize = (href: string): string | null => {
      try {
        return new URL(href, origin).toString();
      } catch {
        return null;
      }
    };
    const rules = {
      sitemaps: [],
      crawlDelay: null,
      disallow: [],
      matchedAgent: null,
      raw: "",
    };
    const state = {
      seen: new Set<string>(),
      discovered: new Set<string>(),
      templateCounts: new Map<string, number>(),
      queue: [] as { url: string; depth: number }[],
      // A high template share so the ceiling, not clustering, is what binds.
      templateShare: 100,
      limit: 15,
    };

    const entries = Array.from({ length: 1000 }, (_, i) => `/product/${i + 1}`);
    const result = seedFromSitemap(entries, normalize, rules, state);

    assert.equal(result.seeded, 15, "exactly the sitemap's slice is queued");
    assert.equal(result.capped, 985, "the rest is counted, not crawled");
    assert.equal(state.queue.length, 15);
    assert.equal(
      state.discovered.size,
      1000,
      "coverage still reports 15 of 1000, not 15 of 15",
    );
  });
});

/**
 * The phase table a sealed record carries.
 *
 * A phase that is started and never closed leaves `running` in the record,
 * which the console draws as a spinner over a finished audit and which no
 * reader can tell apart from work still in progress. The regulatory phase
 * shipped in exactly that state — `regulatory: running` beside `seal: done` on
 * every stored audit — so the invariant is asserted against what ships rather
 * than against a second list of phases kept in the test, which would only ever
 * agree with itself.
 */
describe("phase records", () => {
  test("names the phases a finished audit must not still be carrying", () => {
    assert.deepEqual(
      openPhases([
        { id: "crawl", status: "done", progress: 1 },
        { id: "regulatory", status: "running", progress: 0.8 },
        { id: "seal", status: "pending", progress: 0 },
        { id: "robots", status: "skipped", progress: 1 },
        { id: "inspection", status: "failed", progress: 1 },
      ]),
      ["regulatory", "seal"],
      "an outcome — done, skipped, failed — is not an open phase",
    );
  });

  test("starts and closes every phase the engine claims to run", () => {
    const source = readFileSync(
      new URL("./orchestrator.ts", import.meta.url),
      "utf8",
    );
    const started = new Set(
      [...source.matchAll(/startPhase\(\s*"([a-z]+)"/g)].map((m) => m[1]),
    );
    const closed = new Set(
      [...source.matchAll(/finishPhase\(\s*"([a-z]+)"/g)].map((m) => m[1]),
    );

    for (const id of PHASE_ORDER) {
      assert.ok(started.has(id), `phase ${id} is never started`);
      assert.ok(
        closed.has(id),
        `phase ${id} is started and never closed: a sealed record would carry it as running forever`,
      );
    }
  });
});

/**
 * The identity of the rule table.
 *
 * The stamp exists so a comparison can tell "the site changed" from "the table
 * changed". It is therefore only useful if it is stable for one table and
 * different for another, and both directions are asserted here: a stamp that
 * drifted on its own would put a rule-change banner on every comparison, and
 * one that never changed would never put it anywhere.
 */
describe("rule table identity", () => {
  const base = CONTROLS.slice(0, 40);

  test("is stable for the same table, whatever order it is listed in", () => {
    assert.equal(controlTableVersion(base), controlTableVersion(base));
    assert.equal(
      controlTableVersion(base),
      controlTableVersion([...base].reverse()),
      "the table's order is incidental, so it must not move the version",
    );
  });

  test("moves when a field that decides a verdict moves", () => {
    const original = controlTableVersion(base);
    const severity = base.map((c, i) =>
      i === 0 ? { ...c, severity: "info" as const } : c,
    );
    const title = base.map((c, i) =>
      i === 0 ? { ...c, title: `${c.title} (revised)` } : c,
    );
    const manual = base.map((c, i) =>
      i === 0 ? { ...c, manualOnly: true } : c,
    );
    const dropped = base.slice(1);

    for (const [label, table] of [
      ["severity", severity],
      ["title", title],
      ["manual-only", manual],
      ["a removed control", dropped],
    ] as const) {
      assert.notEqual(
        controlTableVersion(table),
        original,
        `${label} changed and the version did not: two audits would compare as site movement`,
      );
    }
  });

  test("stamps the shipping table, and says how many controls it holds", () => {
    assert.equal(RULES_VERSION, controlTableVersion(CONTROLS));
    assert.match(RULES_VERSION, /^[0-9a-f]{12}$/);
    assert.ok(
      CONTROLS.length > 100,
      `only ${CONTROLS.length} controls in the table`,
    );
  });
});
