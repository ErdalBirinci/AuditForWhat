import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  MARGIN,
  columnAnchor,
  coverageOf,
  dossierAttachment,
  exportDossier,
  instrumentLine,
  reasoningAnnex,
  isAbort,
  kvColumns,
  measureRow,
  namesPage,
  pngSize,
  rejectVerdict,
  tableWidth,
  wrapTextOnBreaks,
} from "./pdf";
import { LOCALES, translate } from "../i18n";
import type { AuditResult, CategoryParity } from "../types";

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
/** A document stand-in: 4.6pt per character, and the hard mid-token split
 *  jsPDF performs when a single word outgrows the column. */
const stubMeasure = {
  getTextWidth: (text: string) => text.length * 4.6,
  splitTextToSize: (text: string, width: number) => {
    const lines: string[] = [];
    let line = "";
    for (const character of text) {
      if (line.length * 4.6 + 4.6 > width) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
    if (line) lines.push(line);
    return lines;
  },
};

describe("table wrapping", () => {
  const PATH = "/terms-conditions/squish-coco-testcenter/exhibit-1-2024-02";
  const COLUMN = { width: 214 };

  it("breaks a long path after a separator instead of inside a number", () => {
    const lines = wrapTextOnBreaks(stubMeasure, PATH, COLUMN.width - 8);
    assert.ok(lines.length > 1, "the path should wrap");
    // The failure this locks: jsPDF split "…-1-2024-02" into "…-1-202" and
    // "4-02", so the second line began mid-number and printed like a row of
    // its own. Every continuation now begins a whole segment.
    // A path breaks after its slashes, so every continuation reads as the
    // beginning of a segment rather than the tail of a number.
    assert.ok(
      lines.slice(0, -1).every((line) => line.endsWith("/")),
      `breaks should fall after a slash, got ${JSON.stringify(lines)}`,
    );
    assert.equal(lines.join(""), PATH, "wrapping must not drop a character");
  });

  it("keeps every line inside the column", () => {
    for (const line of wrapTextOnBreaks(stubMeasure, PATH, COLUMN.width - 8)) {
      assert.ok(
        stubMeasure.getTextWidth(line) <= COLUMN.width - 8,
        `"${line}" overflows the column`,
      );
    }
  });

  it("still splits a token that has no separator to break on", () => {
    const token = "a".repeat(120);
    const lines = wrapTextOnBreaks(stubMeasure, token, 60);
    assert.ok(lines.length > 1);
    for (const line of lines) assert.ok(stubMeasure.getTextWidth(line) <= 60);
    assert.equal(lines.join(""), token);
  });

  it("gives a two-line row twice the band of a one-line row", () => {
    const columns = [COLUMN, { width: 42 }, { width: 58 }];
    const short = measureRow(
      stubMeasure,
      ["/terms-conditions-2024-02", "200", "171 kB"],
      columns,
      8.5,
    );
    const long = measureRow(stubMeasure, [PATH, "200", "171 kB"], columns, 8.5);
    assert.equal(short.count, 1);
    assert.ok(long.count > 1, "the long path should need more than one line");
    assert.ok(
      long.height > short.height,
      "a wrapped row must be given a taller band, or its second line prints over the next row",
    );
    assert.ok(
      long.height >= long.count * (8.5 + 3.2),
      "the band must cover every line it carries",
    );
  });
});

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

/* A4 at 72dpi, as pdf.ts sets it. Stated here so the assertion below is about
   the printed page rather than about the module's own constant. */
const PAGE_WIDTH = 595.28;

/**
 * Column geometry, which the printed crawl table got wrong in a way no test
 * could see: the header was drawn at each column's edge and the cells four
 * points in from it, so every left-aligned label printed outside the values it
 * named. The table is the part of the dossier a reader scans rather than reads,
 * and a header that does not sit over its column makes the scan land on the
 * wrong number.
 */
describe("columnAnchor", () => {
  const crawl = [
    { width: 214 },
    { width: 42 },
    { width: 66 },
    { width: 58, align: "right" as const },
    { width: 52, align: "right" as const },
    { width: 42, align: "right" as const },
  ];

  it("insets a left-aligned column the same on both sides of the rule", () => {
    assert.equal(columnAnchor(crawl, 0).x, MARGIN + 4);
    assert.equal(columnAnchor(crawl, 1).x, MARGIN + 214 + 4);
    assert.equal(columnAnchor(crawl, 0).align, "left");
  });

  it("ends a right-aligned column four points inside its own edge", () => {
    const last = columnAnchor(crawl, crawl.length - 1);
    assert.equal(last.align, "right");
    assert.equal(last.x, MARGIN + tableWidth(crawl) - 4);
  });

  it("keeps a table inside the printed column", () => {
    // A seventh column added without taking width from another would run past
    // the right margin, and the cell that gets clipped is the one carrying the
    // number a reader came for.
    const column = PAGE_WIDTH - MARGIN * 2;
    assert.ok(
      tableWidth(crawl) <= column,
      "the crawl table is " +
        tableWidth(crawl) +
        "pt wide, past the " +
        column +
        "pt column",
    );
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
      `example.com_AuditForWhat_Audit_Result_${day}.pdf`,
      "the dossier's file name no longer carries the domain, the product and the audit day in that order",
    );
    assert.match(
      filename,
      /^example\.com_AuditForWhat_Audit_Result_\d{4}-\d{2}-\d{2}\.pdf$/,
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

  /**
   * What changed since the previous audit, on paper.
   *
   * The content of that block is asserted where it is built, in
   * `compare.test.ts`: the embedded fonts turn printed words into glyph codes,
   * so a byte count here would only measure compression. What this holds is the
   * contract the caller has — a baseline can be handed in, and the document is
   * still a whole dossier rather than a throw or a page of nothing.
   */
  it("builds a whole dossier when a previous audit is handed in", async () => {
    const baseline = structuredClone(audit);
    baseline.id = "audit_previous";
    baseline.finishedAt = "2026-01-01T09:00:00.000Z";
    baseline.scorecard.overall = 88;

    const { base64 } = await dossierAttachment(audit, "en", [], baseline);
    const bytes = Buffer.from(base64, "base64");
    assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
    const pages = (bytes.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? [])
      .length;
    assert.ok(
      pages >= 2,
      `the comparison cost the document its pages (${pages})`,
    );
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

  /**
   * This site's earlier dossiers that the engine removed.
   *
   * Measured in bytes for the same reason as the refusals: the subset fonts
   * turn printed words into glyph codes, so searching for the sentence would
   * pass on a document that never printed it. What the three-way comparison
   * holds is the condition itself — nothing handed in draws no block, one entry
   * costs a section, and the second entry is printed rather than dropped.
   */
  it("prints this site's removed dossiers, and only when there are any", async () => {
    const gone = {
      id: "audit_gone_1",
      target: "https://example.com/",
      finishedAt: "2026-09-01T10:00:00.000Z",
      score: 41,
      operator: null,
      deletedAt: "2026-09-02T11:00:00.000Z",
    };
    const clean = await dossierAttachment(audit, "en");
    const one = await dossierAttachment(audit, "en", [], null, null, [gone]);
    const two = await dossierAttachment(audit, "en", [], null, null, [
      gone,
      { ...gone, id: "audit_gone_2", deletedAt: "2026-09-03T11:00:00.000Z" },
    ]);

    assert.ok(
      one.base64.length > clean.base64.length + 100,
      "a dossier of this site was removed and the report said nothing about it",
    );
    assert.ok(
      two.base64.length > one.base64.length + 40,
      "only the first removal was printed; the rest of the history was dropped",
    );
  });

  /*
   * The manual annex, printed for the reason the deletions are: it is a second
   * document travelling with the first, and a customer reading paper would
   * otherwise hold a report that omits every control no crawl can decide.
   * Measured in bytes rather than searched for, because the subset fonts turn
   * printed words into glyph codes; what the comparison holds is the
   * condition — no annex prints nothing, one entry costs a section, and the
   * remaining entries are printed rather than dropped.
   */
  it("prints the manual annex, and only when a person filed one", async () => {
    const filed = {
      controlId: "GDPR-A30",
      result: "pass" as const,
      method: "Read the Art. 30 register and traced three activities to it.",
      sample: "Register export dated 2026-09-01",
      note: "Kept in the shared compliance drive.",
      evidence: [],
      attestedBy: "D. Yilmaz",
      attestedAt: "2026-09-02T09:00:00.000Z",
    };
    const annex = {
      entries: [filed],
      seal: {
        root: "a".repeat(64),
        sealedAt: "2026-09-02T09:00:00.000Z",
        intact: true,
      },
      score: {
        overall: 52,
        verdict: "warn" as const,
        attested: 1,
        manualReview: 22,
        byFramework: [],
      },
    };
    const clean = await dossierAttachment(audit, "en");
    const one = await dossierAttachment(audit, "en", [], null, null, [], annex);
    const two = await dossierAttachment(audit, "en", [], null, null, [], {
      ...annex,
      entries: [filed, { ...filed, controlId: "GDPR-A35" }],
    });

    assert.ok(
      one.base64.length > clean.base64.length + 100,
      "an attested control was filed and the dossier printed nothing about it",
    );
    assert.ok(
      two.base64.length > one.base64.length + 40,
      "only the first attestation was printed; the rest of the annex was dropped",
    );

    const withEvidence = await dossierAttachment(
      audit,
      "en",
      [],
      null,
      null,
      [],
      {
        ...annex,
        entries: [
          {
            ...filed,
            evidence: [
              {
                name: "consent-reject-har.txt",
                sha256: "b".repeat(64),
                bytes: 24310,
                text: "",
              },
            ],
          },
        ],
      },
    );
    /* The case that produced "The PDF could not be exported: HTTP 404": the
       annex read failed, so there is no annex to print and the page has to say
       that rather than leave the reader to conclude nobody tested anything. */
    const unreadable = await dossierAttachment(
      audit,
      "en",
      [],
      null,
      null,
      [],
      null,
      true,
    );
    assert.ok(
      unreadable.base64.length > clean.base64.length + 60,
      "the annex could not be read and the dossier said nothing about it",
    );

    assert.ok(
      withEvidence.base64.length > one.base64.length + 30,
      "the evidence an attestation holds was not printed with it",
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
/**
 * The capture section — the only part of the dossier that carries pixels.
 *
 * It cannot be exercised against the frozen sample, which holds no capture,
 * so the two halves that can break independently are tested separately: the
 * measurement of the bytes, the reading of a control's own words, and then the
 * whole path against a stubbed engine — fetched, decoded, drawn, with the
 * failure of that fetch handled instead of thrown.
 */
describe("dossier captures", () => {
  /** A real 8x5 PNG. Small enough to inline, and decodable by the generator. */
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAFCAIAAAD38zoCAAAAEUlEQVR42mPQCDiBFTHQQQIAHTEyAda84UoAAAAASUVORK5CYII=",
    "base64",
  );
  /** The picture after the refusal: a different image, as a second visit is. */
  const PNG_AFTER = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEUlEQVR42mO49OwrVsQwkBIAnQGAcc7uh7IAAAAASUVORK5CYII=",
    "base64",
  );
  const FILE = "000-abcdef12.png";
  const FILE_AFTER = "001-abcdef34.png";

  const captured = (): AuditResult => {
    const audit = JSON.parse(
      readFileSync(new URL("../sample/audit.json", import.meta.url), "utf8"),
    ) as AuditResult;
    const page = audit.crawl.pages[0];
    if (!page) throw new Error("the sample audit has no page to capture");
    page.screenshot = FILE;
    page.captureSource = "consent";
    return audit;
  };

  /** The engine, as far as the export is concerned: health, and one capture. */
  const stubEngine = (serveCapture: boolean) => {
    const calls: string[] = [];
    const headers: (Record<string, string> | undefined)[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      calls.push(url);
      headers.push(init?.headers as Record<string, string> | undefined);
      if (url.endsWith("/api/health"))
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      if (
        serveCapture &&
        (url.includes("/screenshots/") || url.includes("/captures/"))
      )
        return new Response(url.includes(FILE_AFTER) ? PNG_AFTER : PNG, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      return new Response("", { status: 404 });
    }) as typeof fetch;
    return {
      calls,
      headers,
      restore: () => {
        globalThis.fetch = original;
      },
    };
  };

  it("embeds the capture the audit took", async () => {
    const engine = stubEngine(true);
    try {
      const { base64 } = await dossierAttachment(captured(), "en");
      const text = Buffer.from(base64, "base64").toString("latin1");
      assert.match(
        text,
        /\/Subtype\s*\/Image/,
        "the capture was not embedded: the dossier prints the findings with no picture of the page they came from",
      );
      assert.ok(
        engine.calls.some((url) => url.includes(`/screenshots/${FILE}`)),
        "the export never asked the engine for the capture it recorded",
      );
    } finally {
      engine.restore();
    }
  });

  /**
   * The token has to ride along, and this is the failure that proved it.
   *
   * A deployed engine answers 401 without `Authorization: Bearer <token>`, and
   * the first version of this fetch sent none: every capture came back refused
   * and the section reported the lot as unreadable on the one deployment where
   * captures exist. The screen had the same defect for a different reason — an
   * `<img>` cannot carry a header at all — which is why both now fetch the bytes
   * instead of pointing at them.
   */
  it("asks for a capture with the operator token", async () => {
    const host = globalThis as { window?: unknown };
    const originalWindow = host.window;
    host.window = {
      localStorage: {
        getItem: (key: string) =>
          key === "sa.operatorToken" ? "test-token" : null,
        setItem: () => {},
        removeItem: () => {},
      },
    };
    const engine = stubEngine(true);
    try {
      await dossierAttachment(captured(), "en");
      const at = engine.calls.findIndex((url) =>
        url.includes(`/screenshots/${FILE}`),
      );
      assert.ok(at >= 0, "the export never asked for the capture");
      assert.equal(
        engine.headers[at]?.authorization,
        "Bearer test-token",
        "the capture was requested without the operator token: a deployed engine refuses it",
      );
    } finally {
      engine.restore();
      host.window = originalWindow;
    }
  });

  /**
   * Two pictures of one page, and they are two different states.
   *
   * The consent probe files the visit as met and then the page after the decline
   * control was pressed. The engine already reports the refusal as a measurement
   * — which requests still fired — and the picture is what a reader checks it
   * against: a banner still standing there is the finding, not a rendering
   * fault. Printing one of the pair would leave the claim half-evidenced, which
   * is why this asserts both images, not just that the section exists.
   */
  it("prints both the visit and the page after a refusal", async () => {
    const audit = captured();
    const landing = audit.crawl.pages[0];
    if (!landing) throw new Error("the sample audit has no page to capture");
    landing.captures = [
      { file: FILE, source: "consent" },
      { file: FILE_AFTER, source: "consent-reject" },
    ];
    const engine = stubEngine(true);
    try {
      const { base64 } = await dossierAttachment(audit, "tr");
      const text = Buffer.from(base64, "base64").toString("latin1");
      assert.equal(
        (text.match(/\/Subtype\s*\/Image/g) ?? []).length,
        2,
        "the refusal is only evidenced by the pair: the visit, and the page the refusal left behind",
      );
      assert.ok(
        engine.calls.some((url) => url.includes(FILE_AFTER)),
        "the export never asked for the post-refusal capture",
      );
    } finally {
      engine.restore();
    }
  });

  it("exports a shared dossier without probing the runtime", async () => {
    const audit = captured();
    const page = audit.crawl.pages[0];
    if (!page) throw new Error("the sample audit has no page to capture");
    page.captures = [{ file: FILE, source: "consent" }];
    const engine = stubEngine(true);
    const host = globalThis as {
      window?: unknown;
      document?: unknown;
    };
    const originalWindow = host.window;
    const originalDocument = host.document;
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    host.window = {
      location: { pathname: "/share/share_test", search: "" },
    };
    host.document = {
      createElement: () => ({
        style: {},
        setAttribute: () => {},
        click: () => {},
        remove: () => {},
      }),
      body: { append: () => {} },
    };
    URL.createObjectURL = () => "blob:shared";
    URL.revokeObjectURL = () => {};
    try {
      const outcome = await exportDossier(
        audit,
        "en",
        [],
        null,
        null,
        [],
        "share_test",
        null,
        false,
        null,
      );
      assert.equal(outcome.kind, "offered");
      assert.ok(
        engine.calls.some((url) =>
          url.includes(`/api/share/share_test/captures/${FILE}`),
        ),
        "the shared export never fetched the capture through the public share route",
      );
      assert.ok(
        !engine.calls.some((url) => url.endsWith("/api/health")),
        "the shared export probed the runtime",
      );
      assert.ok(
        !engine.calls.some((url) => url.includes("/api/download")),
        "the shared export used the operator download route",
      );
    } finally {
      engine.restore();
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      if (originalWindow === undefined) delete host.window;
      else host.window = originalWindow;
      if (originalDocument === undefined) delete host.document;
      else host.document = originalDocument;
    }
  });

  it("prints the dossier anyway when a capture cannot be read back", async () => {
    // The store is cleared, the record was evicted, or the deployment has no
    // engine behind it. Losing the export over a missing picture would lose the
    // findings as well, and the section says a capture is missing rather than
    // closing the gap silently.
    const engine = stubEngine(false);
    try {
      const { base64 } = await dossierAttachment(captured(), "en");
      const text = Buffer.from(base64, "base64").toString("latin1");
      assert.ok(base64.length > 5000, "the document came out empty");
      assert.doesNotMatch(
        text,
        /\/Subtype\s*\/Image/,
        "an image was embedded for a capture the engine refused to serve",
      );
    } finally {
      engine.restore();
    }
  });

  /**
   * The picture's provenance, on the page under the picture.
   *
   * Asserted by the size of the finished document rather than by searching its
   * text, and that is not laziness: the fonts are subset-embedded, so the words
   * a reader sees are glyph codes and a search for "sha256" would pass on a
   * document that never printed it. Two runs of the same record, one with
   * provenance and one without, differ by exactly those lines — so the growth is
   * the print, and a line dropped is a line's worth of bytes missing.
   *
   * What the line *says* is tested where it is built, in captures.test.ts, by
   * the same function the console uses. The two surfaces disagreeing about one
   * file is the failure this pair of tests is aimed at.
   */
  it("prints the provenance of a capture under it", async () => {
    const provenance = {
      capturedAt: "2026-04-01T09:30:00.000Z",
      viewport: { width: 1440, height: 900 },
      userAgent: "Example/1.0",
      sha256: "a".repeat(64),
      redacted: true,
      redactions: 3,
    };
    const bare = captured();
    const barePage = bare.crawl.pages[0];
    if (!barePage) throw new Error("the sample audit has no page to capture");
    barePage.captures = [{ file: FILE, source: "consent" }];

    const evidenced = captured();
    const evidencedPage = evidenced.crawl.pages[0];
    if (!evidencedPage)
      throw new Error("the sample audit has no page to capture");
    evidencedPage.captures = [{ file: FILE, source: "consent", ...provenance }];

    const engine = stubEngine(true);
    try {
      const without = await dossierAttachment(bare, "en");
      const withProvenance = await dossierAttachment(evidenced, "en");
      assert.ok(
        withProvenance.base64.length > without.base64.length + 100,
        "the capture was printed with no word about when it was taken, in what viewport, or what a reader can check it against",
      );
    } finally {
      engine.restore();
    }
  });

  /**
   * The part of the page the pass could not read, under the picture.
   *
   * Measured the same way and for the same reason as the provenance above: the
   * embedded fonts make the words glyph codes, so a search for "frame" would
   * pass on a document that never printed the line. A page whose only personal
   * data sits in a frame from another origin is the case this line exists for,
   * and it is the case with no blur count beside it — so the two records here
   * differ by that one line and nothing else.
   */
  it("prints the frames the pass could not read under the capture", async () => {
    const read = (unseenFrames: number) => {
      const audit = captured();
      const page = audit.crawl.pages[0];
      if (!page) throw new Error("the sample audit has no page to capture");
      page.captures = [
        {
          file: FILE,
          source: "consent",
          capturedAt: "2026-04-01T09:30:00.000Z",
          viewport: { width: 1440, height: 900 },
          sha256: "a".repeat(64),
          redacted: false,
          redactions: 0,
          unseenFrames,
        },
      ];
      return audit;
    };

    const engine = stubEngine(true);
    try {
      const clean = await dossierAttachment(read(0), "en");
      const withFrame = await dossierAttachment(read(1), "en");
      assert.ok(
        withFrame.base64.length > clean.base64.length + 40,
        "a picture holding a frame nothing could be blurred in was printed with no word about it",
      );
    } finally {
      engine.restore();
    }
  });

  /**
   * The pictures a restore was not allowed to file.
   *
   * Measured in bytes for the same reason as the two above: the subset fonts
   * turn words into glyph codes, so a search for the sentence would pass on a
   * document that never printed it. What the pair holds is the condition — a
   * dossier nothing was aimed at prints no such block, and one an attempt was
   * made on prints every entry it holds, not just the first.
   */
  it("prints the pictures a restore was not allowed to file", async () => {
    const refusal = {
      at: "2026-10-29T09:41:00.000Z",
      file: "000-196deb65.png",
      reason:
        "The sealed record names 9ccfddd089c1… for this picture and its bytes hash to b16d994d54db…; the image was altered after it was captured.",
    };
    const engine = stubEngine(true);
    try {
      // The sample audit, unchanged: the block this test is about is drawn from
      // the notes handed in, not from anything the record carries.
      const record = captured();
      const clean = await dossierAttachment(record, "en");
      const one = await dossierAttachment(record, "en", [refusal]);
      const two = await dossierAttachment(record, "en", [
        refusal,
        { ...refusal, file: "001-11111111.png" },
      ]);
      assert.ok(
        one.base64.length > clean.base64.length + 100,
        "a doctored picture was refused and the dossier said nothing about it",
      );
      assert.ok(
        two.base64.length > one.base64.length + 40,
        "only the first refusal was printed; the rest of the record's entries were dropped",
      );
    } finally {
      engine.restore();
    }
  });
});

/**
 * Whether a refusal was applied, decided from the two visibility readings.
 *
 * This is the claim the second capture exists to support, so it is tested on
 * its own rather than only through a document whose text is drawn in glyph
 * codes. The case that matters most is `unseen`: a consent manager that paints
 * nothing in the viewport yields two identical photographs, and reading that as
 * `applied` would credit a site with honouring a refusal the audit never saw it
 * honour.
 */
describe("rejectVerdict", () => {
  const timing = (
    bannerVisibleBefore: boolean | null | undefined,
    bannerStillVisible: boolean | null | undefined,
  ) =>
    ({
      ran: true,
      reason: null,
      firedBeforeConsent: [],
      releasedAfterConsent: [],
      dismissedWith: "accept" as const,
      bannerVisibleBefore,
      reject: {
        clicked: true,
        label: "Reject all",
        firedAfterReject: [],
        bannerStillVisible,
        reason: null,
      },
    }) as Parameters<typeof rejectVerdict>[0];

  it("calls a refusal applied when the interface was there and is gone", () => {
    assert.equal(rejectVerdict(timing(true, false)), "applied");
  });

  it("calls it unapplied when the interface is still on screen", () => {
    assert.equal(rejectVerdict(timing(true, true)), "stillThere");
  });

  it("refuses to credit a site whose interface never painted", () => {
    assert.equal(rejectVerdict(timing(false, false)), "unseen");
    // A reading that could not be taken before the refusal is not evidence that
    // the interface was ever visible.
    assert.equal(rejectVerdict(timing(null, false)), "unseen");
    assert.equal(rejectVerdict(timing(undefined, false)), "unseen");
  });

  it("says nothing when the refusal was never measured", () => {
    assert.equal(rejectVerdict(timing(true, null)), null);
    assert.equal(rejectVerdict(undefined), null);
  });
});

describe("pngSize", () => {
  it("reads the dimensions out of the header", () => {
    const bytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAFCAIAAAD38zoCAAAAEUlEQVR42mPQCDiBFTHQQQIAHTEyAda84UoAAAAASUVORK5CYII=",
      "base64",
    );
    assert.deepEqual(pngSize(bytes), { width: 8, height: 5 });
    // Offset, not a fresh copy: a capture read from a fetch buffer starts a
    // few bytes into a larger ArrayBuffer, and reading from index 0 there
    // would size the wrong bytes.
    const padded = Buffer.concat([Buffer.from([1, 2, 3]), bytes]);
    assert.deepEqual(pngSize(padded.subarray(3)), { width: 8, height: 5 });
  });

  it("refuses anything that is not a PNG", () => {
    // A 404 page arriving as image bytes must not be sized and drawn as a
    // grey rectangle in the middle of a customer's report.
    assert.equal(pngSize(Buffer.alloc(0)), null);
    assert.equal(pngSize(Buffer.from("<!doctype html>", "utf8")), null);
    assert.equal(
      pngSize(
        Buffer.concat([
          Buffer.from([0x89, 0x50, 0x4e, 0x47]),
          Buffer.alloc(40),
        ]),
      ),
      null,
    );
  });
});

describe("namesPage", () => {
  it("matches the page's own address", () => {
    assert.equal(
      namesPage(
        "Pre-consent request to https://example.com/ before interaction.",
        "https://example.com/",
      ),
      true,
    );
  });

  it("matches a deeper path without its trailing slash", () => {
    assert.equal(
      namesPage(
        "The notice at /privacy-policy was read.",
        "https://example.com/privacy-policy/",
      ),
      true,
    );
  });

  it("never matches the root path on its own", () => {
    // Every page's path starts at `/`. Matching that would file every control
    // under every capture, which is the invented link this refuses to make.
    assert.equal(
      namesPage(
        "The scan found 3 unlabelled controls.",
        "https://example.com/",
      ),
      false,
    );
    assert.equal(
      namesPage(
        "A different host: https://other.example.org/",
        "https://example.com/",
      ),
      false,
    );
  });
});

/**
 * The category block, which no other surface in the suite builds.
 *
 * The frozen sample predates the deep-inspection layer entirely, so every
 * line of that section is exercised only by constructing it here. What is
 * worth asserting is not that some string appears — the streams are compressed
 * — but that the block *draws*: a parity with findings must put more on the
 * page than the same record with none, and the largest list it will ever be
 * handed must still fit a document rather than wrapping forever.
 */
describe("declared categories in the dossier", () => {
  const sample = (): AuditResult =>
    JSON.parse(
      readFileSync(new URL("../sample/audit.json", import.meta.url), "utf8"),
    ) as AuditResult;

  const withInspection = (
    categories?: Omit<CategoryParity, "issues">,
    issues = 3,
  ): AuditResult => {
    const audit = sample();
    audit.deepInspection = {
      claims: [],
      forms: [],
      cookieTable: {
        tablesRead: 2,
        declaredCount: 12,
        observedCount: 3,
        issues: [],
        undeclared: 1,
        durationMismatches: 0,
        purposeMismatches: 0,
        unverified: 9,
        notes: [],
        categories: categories
          ? {
              ...categories,
              issues: Array.from({ length: issues }, (_, index) => ({
                category: "advertising" as const,
                kind: "not-offered" as const,
                declared: "2 cookie(s)",
                offered: "no key",
                detail: `Finding ${index}: the table puts 2 cookie(s) in the advertising category, but the banner offers no key for that purpose, and the cookies the notice itself describes cannot be refused on their own.`,
              })),
              notOffered: issues,
            }
          : undefined,
      },
      csp: {
        present: false,
        enforced: false,
        reportOnly: false,
        grade: "F",
        score: 0,
        directives: [],
        defects: [],
        nonceOrHash: false,
        strictDynamic: false,
      },
      integrity: {
        externalScripts: 0,
        scriptsWithSri: 0,
        externalStyles: 0,
        stylesWithSri: 0,
        unprotectedHosts: [],
      },
      mixedContent: [],
      certificate: null,
      certificateError: null,
      summary: {
        claimsChecked: 0,
        contradicted: 0,
        forms: 0,
        sensitiveForms: 0,
        cookieDiscrepancies: 1,
        cspGrade: "F",
      },
    };
    return audit;
  };

  const measured: Omit<CategoryParity, "issues"> = {
    declared: ["analytics", "advertising"],
    offered: ["essential", "analytics"],
    labels: ["Strictly necessary", "Analytics"],
    source: "rendered",
    compared: true,
    notOffered: 1,
    unusedKeys: 0,
    observedWithoutKey: 0,
    notes: [],
  };

  const bytesOf = async (audit: AuditResult) => {
    const { base64 } = await dossierAttachment(audit, "en");
    const buffer = Buffer.from(base64, "base64");
    const text = buffer.toString("latin1");
    return {
      bytes: buffer.length,
      pages: (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length,
    };
  };

  it("draws the comparison when both sides were read", async () => {
    const unmeasured = await bytesOf(withInspection(undefined));
    const compared = await bytesOf(withInspection({ ...measured }, 0));
    const withFindings = await bytesOf(withInspection({ ...measured }, 3));

    assert.ok(
      compared.bytes > unmeasured.bytes,
      "the category block drew nothing: a record that carries the comparison is no longer than one that does not",
    );
    assert.ok(
      withFindings.bytes > compared.bytes,
      "the findings drew nothing: three disagreements came out the length of none",
    );
    assert.ok(withFindings.pages >= compared.pages);
  });

  it("claims nothing when a side was never read", async () => {
    // The banner's keys could not be read, so the record carries a note and no
    // verdict: the clean sentence must not be printed for a comparison that
    // never ran.
    const notCompared = await bytesOf(
      withInspection(
        {
          ...measured,
          offered: [],
          labels: [],
          source: null,
          compared: false,
          notOffered: 0,
          notes: [
            "The banner's category keys could not be read, so the notice's categories are not compared with the interface.",
          ],
        },
        0,
      ),
    );
    const clean = await bytesOf(withInspection({ ...measured }, 0));

    assert.ok(
      notCompared.bytes < clean.bytes,
      "a record whose comparison never ran was drawn as long as one that passed: the verdict is still being printed",
    );
  });

  it("fits the longest list it can be handed", async () => {
    // The engine caps the comparison, and this is the cap: a wrap that never
    // stops would ship a dossier that is nothing but this table.
    const { pages } = await bytesOf(withInspection({ ...measured }, 40));
    assert.ok(pages <= 60, `PDF reports ${pages} pages for one block`);
  });
});

/**
 * The key/value block used to draw its key on one unwrapped line at the left
 * margin while the value started 150pt in. Any key wider than that column —
 * "Plain-HTTP subresources on an HTTPS page" is one, and the German copy is
 * longer — printed straight through its value, and the two were unreadable on
 * the page. The geometry is asserted here rather than on the drawn PDF because
 * the dossier's text is subset-encoded and cannot be read back out.
 */
describe("key/value rows", () => {
  /** A stand-in for jsPDF's measurer: greedy wrapping at ~4pt per glyph, which
   *  is what 9pt Lato averages, so the widths mean something. */
  const measure = {
    splitTextToSize: (text: string, width: number): string[] => {
      const perLine = Math.max(1, Math.floor(width / 4));
      return text.length <= perLine
        ? [text]
        : (text.match(/.{1,5}/g) ?? [text]);
    },
  };

  it("wraps a long key inside its own column", () => {
    const key = "Plain-HTTP subresources on an HTTPS page";
    const columns = kvColumns(measure, key, "None");

    assert.ok(
      columns.keys.length > 1,
      `the key stayed on one line (${columns.keys.join(" | ")}): it will print over the value`,
    );
    assert.deepEqual(columns.values, ["None"]);
    for (const line of columns.keys) {
      assert.ok(
        line.length * 4 <= columns.keyWidth,
        `"${line}" is wider than the ${columns.keyWidth}pt key column`,
      );
    }
  });

  it("keeps a short row on one line and leaves room for the value", () => {
    const columns = kvColumns(measure, "TLS version", "TLSv1.3");
    assert.deepEqual(columns.keys, ["TLS version"]);
    assert.deepEqual(columns.values, ["TLSv1.3"]);
    assert.ok(columns.keyWidth + 12 <= 595.28 - 48 * 2);
  });

  it("wraps a long value rather than running off the page", () => {
    const long = "x".repeat(400);
    const columns = kvColumns(measure, "Policy", long);
    const total = columns.values.reduce((sum, line) => sum + line.length, 0);
    assert.equal(total, long.length);
    assert.ok(columns.values.length > 1);
    for (const line of columns.values) {
      assert.ok(line.length * 4 <= columns.valueWidth + 4);
    }
  });
});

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

/**
 * Jurisdiction reasoning, split the way the screen splits it.
 *
 * The dossier prints one line per instrument and keeps the engine's
 * untrimmed reason in an annex. Both halves are pure functions, so they can
 * be asserted here: the embedded subset fonts turn printed words into glyph
 * codes, and a byte search of the PDF would pass on a document that printed
 * nothing at all.
 */
describe("jurisdiction reasoning on paper", () => {
  const reason =
    "The Advertising Law is territorial to the PRC. Without a PRC establishment on this evidence it is reported as a cross-reference, not as binding law.";

  it("prints the trigger, not the closing restatement", () => {
    assert.equal(
      instrumentLine("not-a-framework", reason, "PRC Advertising Law"),
      "PRC Advertising Law - The Advertising Law is territorial to the PRC.",
    );
  });

  it("prefers the short name the rest of the report uses", () => {
    assert.match(instrumentLine("gdpr", reason), /^GDPR - /);
  });

  it("keeps the full reason verbatim for the annex", () => {
    const rows = reasoningAnnex([
      { id: "not-a-framework", name: "PRC Advertising Law", reason },
    ]);
    assert.deepEqual(rows, [{ name: "PRC Advertising Law", text: reason }]);
  });
});
