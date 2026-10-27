import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as cheerio from "cheerio";

import {
  bucketOfLabel,
  checkCookieTable,
  compareCategories,
  compareCookieTable,
  extractDeclaredCookies,
  parseDurationDays,
  readMarkupCategoryLabels,
} from "./cookieTable.js";
import type { PageArtifact } from "./crawler.js";
import type { ObservedCookie } from "../types.js";

function page(url: string, body: string): PageArtifact {
  const $ = cheerio.load(body);
  return {
    url,
    finalUrl: url,
    depth: 1,
    status: 200,
    headers: {},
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

function cookie(
  name: string,
  purposeHint: ObservedCookie["purposeHint"],
  maxAgeSeconds: number | null,
): ObservedCookie {
  return {
    name,
    firstParty: true,
    secure: true,
    httpOnly: false,
    sameSite: "Lax",
    session: maxAgeSeconds === null,
    maxAgeSeconds,
    source: "header",
    purposeHint,
  };
}

const table = (headers: string[], rows: string[][]) =>
  `<html><body><table><thead><tr>${headers
    .map((header) => `<th>${header}</th>`)
    .join("")}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></body></html>`;

describe("declared cookie lifetimes", () => {
  test("reads years, months, days and sessions", () => {
    assert.equal(parseDurationDays("2 years").days, 730);
    assert.equal(parseDurationDays("13 months").days, 390);
    assert.equal(parseDurationDays("7 days").days, 7);
    assert.equal(parseDurationDays("Session").session, true);
    assert.equal(
      Math.round((parseDurationDays("30 minutes").days ?? 0) * 1000) / 1000,
      0.021,
    );
    assert.equal(parseDurationDays("1y").days, 365);
    assert.equal(parseDurationDays("3h").days, 0.125);
    assert.equal(parseDurationDays("30d").days, 30);
    assert.equal(Math.round((parseDurationDays("1min").days ?? 0) * 1440), 1);
    assert.equal(parseDurationDays("for a while").days, null);
  });
});

describe("reading the notice's cookie table", () => {
  test("maps the four columns of an English inventory", () => {
    const { declared, tables, notes } = extractDeclaredCookies([
      page(
        "https://example.eu/cookies",
        table(
          ["Cookie name", "Provider", "Purpose", "Expiry"],
          [
            ["_ga", "Google", "Analytics", "2 years"],
            ["session_id", "example.eu", "Strictly necessary", "Session"],
          ],
        ),
      ),
    ]);
    assert.equal(tables, 1);
    assert.equal(declared.length, 2);
    assert.deepEqual(notes, []);
    assert.equal(declared[0]?.name, "_ga");
    assert.equal(declared[0]?.durationDays, 730);
    assert.equal(declared[1]?.session, true);
  });

  test("reads a Turkish table by its own headers", () => {
    const { declared } = extractDeclaredCookies([
      page(
        "https://example.eu/cerez",
        table(
          ["Çerez Adı", "Sağlayıcı", "Amaç", "Süre"],
          [["_gid", "Google", "İstatistik", "1 gün"]],
        ),
      ),
    ]);
    assert.equal(declared[0]?.name, "_gid");
    assert.equal(declared[0]?.durationDays, 1);
  });

  test("a prose-only notice publishes no table and is not scraped for names", () => {
    const { declared, tables, notes } = extractDeclaredCookies([
      page(
        "https://example.eu/privacy",
        "<html><body><p>We use _ga and _gid to understand traffic.</p></body></html>",
      ),
    ]);
    assert.equal(declared.length, 0);
    assert.equal(tables, 0);
    assert.equal(notes.length, 1);
  });

  test("a table without a name column is not an inventory", () => {
    const { tables } = extractDeclaredCookies([
      page(
        "https://example.eu/pricing",
        table(
          ["Plan", "Price", "Expiry"],
          [
            ["Pro", "10", "1 year"],
            ["Team", "20", "2 years"],
          ],
        ),
      ),
    ]);
    assert.equal(tables, 0);
  });
});

describe("declared table against observed cookies", () => {
  const declared = [
    {
      name: "_ga",
      provider: "Google",
      purpose: "Analytics",
      durationText: "13 months",
      durationDays: 390,
      session: false,
      sourceUrl: "https://example.eu/cookies",
    },
    {
      name: "session_id",
      provider: null,
      purpose: "Strictly necessary",
      durationText: "Session",
      durationDays: 0,
      session: true,
      sourceUrl: "https://example.eu/cookies",
    },
    {
      name: "retired_cookie",
      provider: null,
      purpose: "Analytics",
      durationText: "1 year",
      durationDays: 365,
      session: false,
      sourceUrl: "https://example.eu/cookies",
    },
  ];

  test("names the cookie set but absent from the table", () => {
    const result = compareCookieTable(
      declared,
      [cookie("_fbp", "advertising", 7_776_000)],
      1,
    );
    assert.equal(result.undeclared, 1);
    assert.equal(result.issues[0]?.name, "_fbp");
    assert.equal(result.issues[0]?.kind, "undeclared");
    assert.match(result.issues[0]?.detail ?? "", /does not name it/);
  });

  test("a longer lifetime than declared is a mismatch", () => {
    const result = compareCookieTable(
      declared,
      [cookie("_ga", "analytics", 730 * 86_400)],
      1,
    );
    assert.equal(result.durationMismatches, 1);
    assert.equal(result.issues[0]?.kind, "duration");
    assert.match(result.issues[0]?.detail ?? "", /730 days/);
  });

  test("a session declared but persisted is a mismatch", () => {
    const result = compareCookieTable(
      declared,
      [cookie("session_id", "essential", 86_400)],
      1,
    );
    assert.equal(result.durationMismatches, 1);
  });

  test("a cookie declared necessary but classified as analytics is a purpose mismatch", () => {
    const result = compareCookieTable(
      declared,
      [cookie("_ga", "analytics", 30 * 86_400)],
      1,
    );
    assert.equal(
      result.purposeMismatches,
      0,
      "analytics is what the table says",
    );
    const flipped = compareCookieTable(
      declared.map((entry) =>
        entry.name === "_ga"
          ? { ...entry, purpose: "Strictly necessary" }
          : entry,
      ),
      [cookie("_ga", "analytics", 30 * 86_400)],
      1,
    );
    assert.equal(flipped.purposeMismatches, 1);
    assert.equal(flipped.issues[0]?.kind, "purpose");
  });

  test("a wildcard declaration covers the vendor's suffixed family", () => {
    const result = compareCookieTable(
      [{ ...declared[0]!, name: "_ga*" }],
      [cookie("_ga_ABC123", "analytics", 30 * 86_400)],
      1,
    );
    assert.equal(result.undeclared, 0);
  });

  test("a declared row the audit never saw is counted, not called a failure", () => {
    const result = compareCookieTable(
      declared,
      [
        cookie("_ga", "analytics", 30 * 86_400),
        cookie("session_id", "essential", null),
      ],
      1,
    );
    assert.equal(result.unverified, 1);
    assert.equal(result.issues.length, 0);
    assert.match(result.notes.join(" "), /counted but not listed/);
  });

  test("declared-but-unseen rows are counted but not printed as disagreements", () => {
    const many = Array.from({ length: 7 }, (_, index) => ({
      ...declared[0]!,
      name: `retired_${index}`,
    }));
    const result = compareCookieTable(
      many,
      [cookie("_ga", "analytics", 30 * 86_400)],
      1,
    );
    assert.equal(result.unverified, 7);
    assert.equal(result.issues.length, 1);
    assert.equal(result.issues[0]?.kind, "undeclared");
    assert.match(result.notes.join(" "), /counted but not listed/);
  });

  test("no declared table means no comparison is claimed", () => {
    const result = compareCookieTable(
      [],
      [cookie("_ga", "analytics", 86_400)],
      0,
      ["no table"],
    );
    assert.equal(result.declaredCount, 0);
    assert.equal(result.issues.length, 0);
    assert.equal(result.notes[0], "no table");
  });
});

describe("the banner's category keys", () => {
  test("reads a key's purpose from the word the interface uses", () => {
    assert.equal(bucketOfLabel("Analytics"), "analytics");
    assert.equal(bucketOfLabel("Performance cookies"), "analytics");
    assert.equal(bucketOfLabel("İstatistik"), "analytics");
    assert.equal(bucketOfLabel("Marketing"), "advertising");
    assert.equal(bucketOfLabel("Targeting / Advertising"), "advertising");
    assert.equal(bucketOfLabel("Strictly Necessary"), "essential");
    assert.equal(bucketOfLabel("Funktionale Cookies"), "other");
    // Personalisation is filed under both functional and advertising storage by
    // different vendors, so the audit refuses to guess and treats it as no key.
    assert.equal(bucketOfLabel("Personalisation"), null);
    assert.equal(bucketOfLabel("Manage options"), null);
  });

  test("reads keys out of a banner the markup already carries", () => {
    const labels = readMarkupCategoryLabels([
      page(
        "https://example.eu/",
        `<html><body><div id="cookie-panel">
           <p>We use cookies to run this site.</p>
           <input type="checkbox" id="c-analytics" data-cookiecategory="analytics">
           <label for="c-analytics">Analytics</label>
           <input type="checkbox" id="c-perf">
           <label for="c-perf">Performance</label>
           <label><input type="checkbox" id="c-ads"> Marketing</label>
           <span class="cookie-category">Strictly necessary</span>
         </div></body></html>`,
      ),
    ]);
    assert.ok(labels.includes("analytics"), "the attribute is a key");
    assert.ok(
      labels.includes("Performance"),
      "the label a toggle points at is a key",
    );
    assert.ok(labels.includes("Marketing"), "a wrapping label is read too");
    assert.ok(labels.includes("Strictly necessary"));
  });

  test("a nav wrapper whose class only looks like a vendor prefix is not a panel", () => {
    // The live defect: `[class*=cky]` matched Tailwind's `sticky`, so a site's
    // header was read as a cookie panel and its menu labels became "keys".
    const labels = readMarkupCategoryLabels([
      page(
        "https://example.eu/",
        `<html><body><header class="md:sticky bk-header top-0">
           <label><input type="checkbox"> Produits</label>
         </header></body></html>`,
      ),
    ]);
    assert.deepEqual(labels, []);
  });

  test("the document itself is never read as a panel", () => {
    // The live defect: mozilla.org carries a consent class on its own `<html>`
    // element, and reading controls out of the document turned the page's
    // newsletter opt-in into one of the banner's keys.
    const labels = readMarkupCategoryLabels([
      page(
        "https://example.eu/",
        `<html class="has-consent-banner"><body>
           <div id="cookie-banner">
             <p>We use cookies.</p>
             <button>Accept all</button>
             <button>Reject all</button>
           </div>
           <form><label><input type="checkbox"> I agree to marketing emails</label></form>
         </body></html>`,
      ),
    ]);
    assert.deepEqual(labels, []);
  });

  test("a marketing opt-in in a consent form is not a banner key", () => {
    const labels = readMarkupCategoryLabels([
      page(
        "https://example.eu/",
        `<html><body><form class="consent-form">
           <label><input type="checkbox" checked> I consent to receive marketing emails</label>
           <p>See our privacy policy.</p>
         </form></body></html>`,
      ),
    ]);
    assert.deepEqual(labels, []);
  });
});

describe("declared categories against the banner's keys", () => {
  const inventory = (
    purpose: string,
    name = "_ga",
  ): Parameters<typeof compareCategories>[0] => [
    {
      name,
      provider: null,
      purpose,
      durationText: "2 years",
      durationDays: 730,
      session: false,
      sourceUrl: "https://example.eu/cookies",
    },
  ];

  test("a declared category the banner offers no key for is the finding", () => {
    const parity = compareCategories(
      [...inventory("Analytics", "_ga"), ...inventory("Advertising", "_fbp")],
      [],
      {
        labels: ["Strictly necessary", "Analytics"],
        source: "rendered",
        detected: true,
      },
    );
    assert.equal(parity.notOffered, 1);
    assert.equal(parity.issues[0]?.category, "advertising");
    assert.equal(parity.issues[0]?.kind, "not-offered");
    assert.match(parity.issues[0]?.detail ?? "", /no key for that purpose/);
    assert.deepEqual(parity.declared, ["analytics", "advertising"]);
  });

  test("a comparison that could not run is not reported as a clean one", () => {
    // The banner was found but its panel was built in script, so no key could
    // be read. An empty issue list here means "not compared", and the record
    // has to say so instead of letting the renderer print a verdict.
    const unread = compareCategories(inventory("Analytics"), [], {
      labels: [],
      source: null,
      detected: true,
    });
    assert.equal(unread.compared, false);
    assert.equal(unread.issues.length, 0);
    assert.match(unread.notes[0] ?? "", /could not be read/);

    const noBanner = compareCategories(inventory("Analytics"), [], {
      labels: [],
      source: null,
      detected: false,
    });
    assert.equal(noBanner.compared, false);

    const noTable = compareCategories([], [], {
      labels: ["Analytics"],
      source: "rendered",
      detected: true,
    });
    assert.equal(noTable.compared, false);

    const ran = compareCategories(inventory("Analytics"), [], {
      labels: ["Analytics"],
      source: "rendered",
      detected: true,
    });
    assert.equal(ran.compared, true);
    assert.equal(ran.issues.length, 0);
  });

  test("necessary storage needs no key and is not reported missing", () => {
    const parity = compareCategories(
      inventory("Strictly necessary", "session_id"),
      [],
      { labels: ["Analytics"], source: "rendered", detected: true },
    );
    assert.equal(parity.notOffered, 0);
    assert.equal(
      parity.unusedKeys,
      1,
      "the analytics key is the side the table does not describe",
    );
  });

  test("a banner key no declared cookie uses is reported the other way round", () => {
    const parity = compareCategories(inventory("Analytics"), [], {
      labels: ["Analytics", "Marketing"],
      source: "rendered",
      detected: true,
    });
    assert.equal(parity.unusedKeys, 1);
    assert.equal(parity.issues[0]?.kind, "unused-key");
    assert.equal(parity.issues[0]?.category, "advertising");
    assert.match(
      parity.issues[0]?.detail ?? "",
      /no cookie in the published table/,
    );
  });

  test("storage observed in a category neither document names has no key to refuse", () => {
    const parity = compareCategories(
      inventory("Analytics"),
      [cookie("_fbp", "advertising", 7_776_000)],
      { labels: ["Analytics"], source: "rendered", detected: true },
    );
    assert.equal(parity.observedWithoutKey, 1);
    assert.equal(parity.issues[0]?.kind, "observed-without-key");
    assert.match(
      parity.issues[0]?.detail ?? "",
      /neither disclosed nor refusable/,
    );
  });

  test("no readable key is not measured rather than clean", () => {
    const parity = compareCategories(inventory("Analytics"), [], {
      labels: [],
      source: null,
      detected: true,
    });
    assert.equal(parity.issues.length, 0);
    assert.match(parity.notes.join(" "), /could not be read/);
  });

  test("no banner means no interface side to compare", () => {
    const parity = compareCategories(inventory("Analytics"), [], {
      labels: [],
      source: null,
      detected: false,
    });
    assert.equal(parity.issues.length, 0);
    assert.match(parity.notes.join(" "), /No consent interface was detected/);
  });

  test("a table with no purpose column compares nothing and says so", () => {
    const declared = extractDeclaredCookies([
      page(
        "https://example.eu/cookies",
        table(["Cookie name", "Expiry"], [["_ga", "2 years"]]),
      ),
    ]).declared;
    const parity = compareCategories(declared, [], {
      labels: ["Analytics"],
      source: "rendered",
      detected: true,
    });
    assert.equal(parity.issues.length, 0);
    assert.match(parity.notes.join(" "), /no purpose column/);
  });

  test("the table comparison carries the category reading with it", () => {
    const pages = [
      page(
        "https://example.eu/cookies",
        `${table(
          ["Cookie name", "Purpose", "Expiry"],
          [
            ["_ga", "Analytics", "2 years"],
            ["_fbp", "Advertising", "3 months"],
          ],
        )}<div class="cookie-banner">
           <p>We use cookies.</p>
           <span class="cookie-category">Analytics</span>
           <span class="cookie-category">Necessary</span>
         </div>`,
      ),
    ];
    const labels = readMarkupCategoryLabels(pages);
    assert.deepEqual(labels, ["Analytics", "Necessary"]);
    const observed = [cookie("_ga", "analytics", 730 * 86_400)];

    // Rendered: the keys the interface offers were seen, so a declared category
    // with no key beside it is the finding.
    const rendered = checkCookieTable(pages, observed, {
      labels,
      source: "rendered",
      detected: true,
    });
    assert.equal(rendered.declaredCount, 2);
    assert.equal(rendered.categories?.notOffered, 1);
    assert.equal(rendered.categories?.issues[0]?.category, "advertising");
    assert.equal(rendered.categories?.source, "rendered");

    // Markup only: the same absence is not evidence, because the panel that
    // would carry an advertising key may not exist until it is opened.
    const markup = checkCookieTable(pages, observed, {
      labels,
      source: "markup",
      detected: true,
    });
    assert.equal(markup.categories?.notOffered, 0);
    assert.deepEqual(markup.categories?.issues, []);
    assert.match(
      markup.categories?.notes.join(" ") ?? "",
      /not reported as missing/,
    );
  });
});
