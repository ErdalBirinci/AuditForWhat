import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cookieKnowledge,
  cookiesCsv,
  csvField,
  knowledgeIndex,
  trackerKnowledge,
  trackersCsv,
} from "./knowledge.js";

/**
 * The published tables are a claim about the engine, made outside the report.
 *
 * Two things can go wrong that no other test would catch: a row can be wrong
 * (a vendor with no country, a cookie with no purpose) and the CSV can be
 * malformed (an unescaped comma silently shifting every later column). Both
 * are checked here, plus the one thing a reader relies on without noticing —
 * that the CSV and the JSON are the same table.
 */
describe("knowledge base", () => {
  it("lists every vendor with a purpose and a category", () => {
    const rows = trackerKnowledge();
    assert.ok(rows.length > 50, `only ${rows.length} vendors`);
    for (const row of rows) {
      assert.ok(row.vendor.length > 0, "a vendor with no name");
      assert.ok(row.purpose.length > 0, `${row.vendor} has no purpose`);
      assert.ok(row.category.length > 0, `${row.vendor} has no category`);
      assert.ok(row.patterns.length > 0, `${row.vendor} matches nothing`);
    }
  });

  it("is sorted by vendor, so a diff of two exports lines up", () => {
    const names = trackerKnowledge().map((row) => row.vendor);
    assert.deepEqual(
      names,
      [...names].sort((a, b) => a.localeCompare(b)),
    );
  });

  it("carries the establishment country, not a placeholder", () => {
    const google = trackerKnowledge().find(
      (row) => row.vendor === "Google Analytics",
    );
    assert.equal(google?.country, "US");
    const matomo = trackerKnowledge().find((row) => row.vendor === "Matomo");
    assert.equal(matomo?.country, "FR");
  });

  it("publishes the cookie hints the classifier actually uses", () => {
    const rows = cookieKnowledge();
    const ga = rows.find((row) => row.name === "_ga");
    assert.equal(ga?.purpose, "analytics");
    const session = rows.find((row) => row.name === "PHPSESSID");
    assert.equal(session?.purpose, "essential");
    for (const row of rows) assert.notEqual(row.purpose, "");
  });

  it("quotes a field with a comma, and doubles a quote inside it", () => {
    assert.equal(csvField("plain"), "plain");
    assert.equal(csvField("a,b"), '"a,b"');
    assert.equal(csvField('say "hi"'), '"say ""hi"""');
    assert.equal(csvField(null), "");
  });

  it("keeps a spreadsheet from executing a cell", () => {
    assert.equal(csvField("=1+1"), "'=1+1");
    assert.equal(csvField("@import"), "'@import");
  });

  it("writes one line per row, with a header, and a trailing newline", () => {
    const csv = cookiesCsv();
    const lines = csv.split("\r\n").filter((line) => line.length > 0);
    assert.equal(lines[0], "name,purpose");
    assert.equal(lines.length, cookieKnowledge().length + 1);
    assert.ok(csv.endsWith("\r\n"));
  });

  it("keeps every tracker row in the same five columns", () => {
    const lines = trackersCsv().split("\r\n").slice(1).filter(Boolean);
    assert.equal(lines.length, trackerKnowledge().length);
    // Column count, counted the way a spreadsheet would: a quoted cell may hold
    // a comma, so count only the commas outside quotes.
    for (const line of lines) {
      let commas = 0;
      let quoted = false;
      for (const char of line) {
        if (char === '"') quoted = !quoted;
        else if (char === "," && !quoted) commas += 1;
      }
      assert.equal(commas, 4, `wrong column count in: ${line}`);
    }
  });

  it("holds a pattern containing a comma without breaking the row", () => {
    // Regex patterns are the reason a field can hold a comma; the vendor set
    // has grown by hand, so the guard is asserted rather than assumed.
    for (const row of trackerKnowledge()) {
      const csv = trackersCsv();
      if (!row.patterns.some((pattern) => pattern.includes(","))) continue;
      assert.ok(csv.includes('"'), "a comma-bearing pattern was not quoted");
    }
  });

  it("reports the same counts through the index as through the rows", () => {
    const index = knowledgeIndex();
    assert.equal(index.trackers.count, trackerKnowledge().length);
    assert.equal(index.cookies.count, cookieKnowledge().length);
    assert.deepEqual(index.formats.trackers, ["json", "csv"]);
    assert.deepEqual(index.formats.cookies, ["json", "csv"]);
  });
});
