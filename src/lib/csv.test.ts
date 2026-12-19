import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { FINDINGS_COLUMNS, findingsCsv, findingsFilename } from "./csv";
import type { AuditResult } from "../types";

/**
 * The spreadsheet the console hands over.
 *
 * Nothing here is drawn, so unlike the PDF these assertions can read the file
 * they are about — which is the point: a CSV whose columns shift because a
 * finding title carried a comma is discovered by the client, in Excel, after
 * the report has been sent.
 */
const sample = JSON.parse(
  readFileSync(new URL("../sample/audit.json", import.meta.url), "utf8"),
) as AuditResult;

const rowsOf = (text: string) => text.replace(/^\uFEFF/, "").split("\r\n");

describe("findingsCsv", () => {
  it("starts with a byte-order mark and the header row", () => {
    const text = findingsCsv(sample);
    // The BOM is what makes a spreadsheet on a Turkish or German machine read
    // the titles instead of printing mojibake.
    assert.ok(text.startsWith("\uFEFF"), "no BOM: the file opens as mojibake");
    assert.equal(rowsOf(text)[0], FINDINGS_COLUMNS.join(","));
  });

  it("uses CRLF line endings and nothing else", () => {
    const text = findingsCsv(sample);
    assert.equal(
      text.replace(/\r\n/g, "").includes("\n"),
      false,
      "a bare newline inside the file breaks a strict RFC 4180 reader",
    );
    assert.ok(text.endsWith("\r\n"));
  });

  it("carries every finding of every instrument, with its binding status", () => {
    const total = sample.frameworks.reduce(
      (sum, framework) => sum + framework.findings.length,
      0,
    );
    const rows = rowsOf(findingsCsv(sample)).filter((row) => row !== "");
    assert.equal(rows.length, total + 1);
    assert.match(findingsCsv(sample), /binding/);
  });

  it("quotes and doubles a title that carries a comma and a quote", () => {
    const record = structuredClone(sample);
    const first = record.frameworks[0]?.findings[0];
    assert.ok(first);
    first.title = 'He said "no", twice';

    const text = findingsCsv(record);
    assert.ok(
      text.includes('"He said ""no"", twice"'),
      "the quote and the comma were not escaped, so the row's columns shift",
    );
    // And the record still has one row for that finding, not two: the newline
    // this file writes is the only one in it.
    const line = rowsOf(text).find((row) => row.includes("He said"));
    assert.ok(line);
    assert.ok(line.includes('"He said ""no"", twice"'));
  });

  it("names the file after the domain, the product and the audit day", () => {
    const name = findingsFilename(sample);
    assert.match(
      name,
      /^example\.com_AuditForWhat_Findings_\d{4}-\d{2}-\d{2}\.csv$/,
    );
  });
});
