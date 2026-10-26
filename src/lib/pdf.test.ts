import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { coverageOf, dossierAttachment, isAbort } from "./pdf";
import { LOCALES, translate } from "../i18n";
import type { AuditResult } from "../types";

/**
 * Regression tests for the outcome the export reports, which used to be the
 * whole problem: a blob was handed to a download attribute and the interface
 * printed "if your browser blocked the download, take it here" whether or not
 * anything had arrived.
 *
 * These cover the decision function rather than the download itself, because
 * that is where the logic lives. `saveBlob` needs a real browser (an anchor,
 * a File System Access API, user activation) and the guard is the only part of
 * it that can be wrong on its own.
 */
describe("isAbort", () => {
  it("recognises the DOMException a real browser throws on cancel", () => {
    const err = new DOMException("The user aborted a request.", "AbortError");
    assert.equal(isAbort(err), true);
  });

  it("accepts an abort wrapped as a plain Error", () => {
    // A polyfilled File System Access API, or a wrapper library, hands back a
    // plain object. Requiring DOMException here would let a cancellation
    // through as a genuine failure — and that failure path falls back to an
    // anchor download, i.e. the operator backs out and downloads anyway.
    const err = new Error("cancelled");
    err.name = "AbortError";
    assert.equal(isAbort(err), true);
  });

  it("rejects unrelated failures so they still reach the fallback", () => {
    // A real failure — permission denied, quota, an unmounted filesystem —
    // must fall through to the anchor path, or the operator loses the file
    // they asked for. Only the abort is silent.
    assert.equal(
      isAbort(new Error("NotAllowedError: permission denied")),
      false,
    );
    assert.equal(isAbort(new DOMException("denied", "NotAllowedError")), false);
    assert.equal(isAbort(new TypeError("undefined is not a function")), false);
  });

  it("does not treat a non-error as an abort", () => {
    assert.equal(isAbort(undefined), false);
    assert.equal(isAbort(null), false);
    assert.equal(isAbort("AbortError"), false);
  });
});

/**
 * The dossier itself, which nothing else in the suite builds.
 *
 * Everything asserted about `isAbort` above is about how a failure is
 * reported. Nothing asserted what is being reported *on*: the layout engine
 * that wraps every line at the page width and opens a new page when the
 * current one runs out is the paid deliverable, and it had no test at all —
 * a regression there ships a document with the findings cut off, to a
 * customer, as a PDF, and the failure is only visible weeks later when
 * someone reads it.
 *
 * It runs against the frozen sample rather than a fixture so the document
 * grows when the sample grows: a change that adds a section exercises the
 * pagination here instead of quietly not being covered.
 */
describe("dossierAttachment", () => {
  const audit = JSON.parse(
    readFileSync(new URL("../sample/audit.json", import.meta.url), "utf8"),
  ) as AuditResult;

  it("builds a real PDF from the sample audit", async () => {
    const { base64, filename } = await dossierAttachment(audit, "en");
    const bytes = Buffer.from(base64, "base64");

    // The name is part of the spec, not a by-product: domain, report, the
    // UTC day the audit finished. Stated against the sample's own timestamp
    // rather than a literal date, because a frozen day breaks the first time
    // the sample is re-run — and asserted again as a shape, so a format
    // change paired with a test edit still has to match the pattern.
    const day = String(audit.finishedAt ?? "").slice(0, 10);
    assert.equal(
      filename,
      `example.com_Sovereign_Audit_Result_${day}.pdf`,
      "the dossier's file name no longer carries the domain, the product and the audit day in that order",
    );
    assert.match(
      filename,
      /^example\.com_Sovereign_Audit_Result_\d{4}-\d{2}-\d{2}\.pdf$/,
    );
    assert.equal(
      bytes.subarray(0, 5).toString("latin1"),
      "%PDF-",
      "not a PDF at all",
    );
    // base64 inflates by a third, so the round trip must not silently lose
    // the file it was handed.
    assert.ok(base64.length > 5000, "the document came out empty");
    assert.ok(bytes.length > 5000, "the document came out empty");
  });

  it("paginates a full audit instead of drawing past the last page", async () => {
    const { base64 } = await dossierAttachment(audit, "en");
    const text = Buffer.from(base64, "base64").toString("latin1");

    // `/Type /Page` but not the `/Type /Pages` tree node that groups them.
    const pages = (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length;

    assert.ok(
      pages >= 2,
      `expected the sample audit to span pages, PDF reports ${pages}`,
    );
    // A report this size fitting on one page means the content is missing
    // rather than that the layout got better.
    assert.ok(
      pages <= 40,
      `PDF reports ${pages} pages, which points at a wrap that never stops`,
    );
  });

  it("carries a contents page and an outline a reader can navigate", async () => {
    const { base64 } = await dossierAttachment(audit, "en");
    const text = Buffer.from(base64, "base64").toString("latin1");

    // The two reserved pages are drawn after the body and can only be right if
    // the section marks were recorded. A reservation that was never painted
    // leaves two blank sheets in the middle of a paid document, which is why
    // the structure — not the pixels — is what this asserts.
    assert.match(
      text,
      /\/Outlines\b/,
      "the dossier has no PDF outline: its sections are not bookmarks",
    );
    const pages = (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    assert.ok(
      pages >= 6,
      `expected cover, contents, summary and body, PDF reports ${pages} pages`,
    );
  });
});

/**
 * Coverage is the number the whole "does this audit mean anything" question
 * rests on, and it is computed from three fields that can disagree: a page that
 * redirected away, a request that answered twice, a sample frozen before the
 * crawler counted candidates at all.
 */
describe("coverageOf", () => {
  const page = { url: "https://example.com/", depth: 0 }; // shape only
  const crawl = (over: Partial<AuditResult["crawl"]>): AuditResult["crawl"] =>
    ({
      pages: [page, page, page],
      requested: 3,
      fetched: 3,
      ...over,
    }) as AuditResult["crawl"];

  it("uses the crawler's own candidate count as the denominator", () => {
    const result = coverageOf(crawl({ discovered: 12 }));
    assert.equal(result.discovered, 12);
    assert.equal(result.read, 3);
    assert.equal(result.coverage, 0.25);
  });

  it("falls back to the request count for a sample frozen before it existed", () => {
    const result = coverageOf(crawl({ discovered: undefined, requested: 6 }));
    assert.equal(result.discovered, 6);
    assert.equal(result.coverage, 0.5);
  });

  it("never reports more than the site it found", () => {
    // A candidate count below the pages actually kept is possible when a
    // redirect collapses two URLs into one, and a 150% bar reads as a bug.
    const result = coverageOf(crawl({ discovered: 2, requested: 2 }));
    assert.equal(result.coverage, 1);
  });

  it("does not divide by zero on a crawl that read nothing", () => {
    const result = coverageOf(
      crawl({ pages: [], requested: 0, fetched: 0, discovered: 0 }),
    );
    assert.equal(result.coverage, 1);
    assert.equal(result.discovered, 0);
  });
});

/**
 * The dossier draws its copy from the same dictionary the app does, and a key
 * the dictionary does not hold comes back as itself — which once printed the
 * literal string "territoriality.heading" onto page one of a customer's PDF.
 *
 * The keys are read out of the generator's own source rather than restated
 * here, so a new `t()` call in pdf.ts is covered by this test the day it is
 * written, and a renamed dictionary key cannot slip past either. Both failure
 * modes land in front of a paying reader, which is why the scan is worth its
 * small brittleness.
 */
describe("dossier copy", () => {
  const source = readFileSync(new URL("./pdf.ts", import.meta.url), "utf8");
  const keys = [
    ...new Set(
      [...source.matchAll(/\bt\("([^"]+)"\)/g)]
        .map((match) => match[1])
        .filter((key): key is string => key !== undefined),
    ),
  ];

  it("asks only for keys the dictionary holds, in every locale", () => {
    assert.ok(
      keys.length > 20,
      `the scan found ${keys.length} keys — the extractor regex no longer matches how pdf.ts calls translate`,
    );
    for (const locale of LOCALES) {
      for (const key of keys) {
        assert.notEqual(
          translate(locale.id, key),
          key,
          `${locale.id}: pdf.ts asks for "${key}", which the dictionary does not hold — the dossier would print the raw key on the page`,
        );
      }
    }
  });
});
