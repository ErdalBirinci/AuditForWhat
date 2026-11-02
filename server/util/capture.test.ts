import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createHash } from "node:crypto";
import type { Page } from "puppeteer-core";
import {
  PERSONAL_PATTERNS,
  captureRecord,
  digestOf,
  shoot,
} from "./capture.js";

/**
 * A picture of a page is the strongest evidence an audit files and, until this
 * module, the least accountable: the bytes were kept, the filename was recorded,
 * and nothing said when they were taken or whether the copy a reader holds is
 * the copy the audit took. Everything here is about closing that gap without
 * closing it *wrongly* — a provenance field that is filled in with a plausible
 * default is worse than one that is absent, because it is a claim.
 */
const matches = (text: string) =>
  PERSONAL_PATTERNS.some((source) => new RegExp(source, "i").test(text));

describe("personal data patterns", () => {
  /**
   * Compiled before anything is matched, in both places they run: here, and
   * inside the page. A pattern that throws on construction would be swallowed by
   * the capture's own error handling and read as a page carrying no personal
   * data — the one failure mode of a redaction pass that leaves no trace.
   */
  it("compiles every pattern", () => {
    for (const source of PERSONAL_PATTERNS) {
      assert.doesNotThrow(
        () => new RegExp(source, "i"),
        `pattern does not compile: ${source}`,
      );
    }
  });

  for (const sample of [
    "write to anna.schmidt@example.de",
    "Please contact: info@firma.de.",
    "IBAN DE89 3704 0044 0532 0130 00",
    "call +49 30 901820",
    "+1 (555) 123-4567",
    "0171 234 5678",
    "4111 1111 1111 1111",
    "Kart No: 4111111111111111",
    "Steuer-ID 12 345 678 901",
    "TC Kimlik No: 12345678901",
  ]) {
    it(`matches ${sample}`, () => {
      assert.ok(
        matches(sample),
        "a page capture would carry this personal datum onto paper",
      );
    });
  }

  /**
   * The other half of the pass, and the half that decides whether it is usable.
   * A pattern set that blurs every number blurs the audit's own findings: the
   * statistics, the version strings, the scores and the prices are what the
   * operator reads a capture *for*.
   */
  for (const sample of [
    "Version 1.0.0 (build 4021)",
    "Release date 2026-04-01",
    "WCAG 2.2 AA, score 82/100",
    "Preis 1.234,56 EUR für 25 Lizenzen",
    "Seite 12 von 25",
    "ISO 27001:2022",
    "TLS 1.3, HTTP/2",
    "Unsere Statistik: 1,204,332 Besucher",
    // The reason the labels are word-bounded: "private" is a word, not a "VAT".
    "Private Daten werden 123456789 mal gelesen",
  ]) {
    it(`leaves ${sample} readable`, () => {
      assert.ok(
        !matches(sample),
        "blurring this takes evidence off the page rather than personal data",
      );
    });
  }
});

describe("digestOf", () => {
  it("is the sha256 of the bytes, as a reader can check with sha256sum", () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 250]);
    assert.equal(
      digestOf(bytes),
      createHash("sha256").update(bytes).digest("hex"),
      "a digest that is not the file's own hash verifies nothing",
    );
    assert.match(digestOf(bytes), /^[0-9a-f]{64}$/);
  });

  it("changes when a byte changes", () => {
    assert.notEqual(
      digestOf(new Uint8Array([1, 2, 3])),
      digestOf(new Uint8Array([1, 2, 4])),
    );
  });
});

describe("captureRecord", () => {
  const shot = (over: Partial<Parameters<typeof captureRecord>[0]> = {}) => ({
    bytes: new Uint8Array([1]),
    capturedAt: "2026-04-01T09:30:00.000Z",
    viewport: { width: 1440, height: 900 },
    userAgent: "Example/1.0",
    sha256: "a".repeat(64),
    redacted: false,
    redactions: null,
    unseenFrames: null,
    ...over,
  });

  it("carries the time and the digest", () => {
    const record = captureRecord(shot());
    assert.equal(record.capturedAt, "2026-04-01T09:30:00.000Z");
    assert.equal(record.sha256, "a".repeat(64));
    assert.deepEqual(record.viewport, { width: 1440, height: 900 });
    assert.equal(record.userAgent, "Example/1.0");
  });

  it("says an unmeasured viewport is unknown rather than zero", () => {
    const record = captureRecord(shot({ viewport: null, userAgent: null }));
    assert.ok(
      !("viewport" in record),
      "a 0x0 viewport is a claim about the page; silence is not",
    );
    assert.ok(!("userAgent" in record));
  });

  it("makes no claim about redaction when the pass did not run", () => {
    const record = captureRecord(shot());
    assert.ok(!("redacted" in record));
    assert.ok(!("redactions" in record));
    assert.ok(
      !("unseenFrames" in record),
      "a pass that never ran cannot say how much of the page it could not read",
    );
  });

  it("states a cleared pass differently from an unrun one", () => {
    const record = captureRecord(shot({ redacted: false, redactions: 0 }));
    assert.equal(record.redacted, false);
    assert.equal(record.redactions, 0);
    assert.ok(
      "redactions" in record,
      "looked and found none is not the same statement as never having looked",
    );
  });

  /**
   * The half of the pass that is about what it could not do. A page whose only
   * personal data sits in a frame from another origin yields no marks at all,
   * and the record would then read exactly like a page that carried no personal
   * data — the one confusion that makes a redaction pass worse than none, because
   * it is the report itself that vouches for the picture.
   */
  it("carries how many frames the pass could not read", () => {
    const record = captureRecord(
      shot({ redacted: false, redactions: 0, unseenFrames: 2 }),
    );
    assert.equal(record.unseenFrames, 2);
    assert.equal(
      record.redacted,
      false,
      "nothing was blurred, and that is not a frame count",
    );
  });

  it("says zero rather than nothing when every frame was readable", () => {
    const record = captureRecord(
      shot({ redacted: true, redactions: 1, unseenFrames: 0 }),
    );
    assert.equal(
      record.unseenFrames,
      0,
      "the pass looked and every frame handed its document over",
    );
  });
});

/**
 * The taking itself, against a stand-in for a page.
 *
 * The order is the whole of it: the blur has to be on the page when the bytes
 * are taken and off it when the pass that took them is finished, because the
 * consent probe reads that same document between the two pictures it files. A
 * stand-in that records what it was asked to do, and in which order, is the only
 * way to assert that without a browser.
 */
describe("shoot", () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

  const fakeTab = (options: {
    bytes?: Uint8Array;
    info?: unknown;
    measureThrows?: boolean;
  }) => {
    const calls: string[] = [];
    const tab = {
      evaluate: async (_fn: unknown, ...args: unknown[]) => {
        if (args.length > 0) {
          calls.push("measure");
          if (options.measureThrows) throw new Error("the page navigated");
          return (
            options.info ?? {
              width: 1440,
              height: 900,
              userAgent: "Example/1.0",
              marks: 2,
            }
          );
        }
        calls.push("undo");
        return undefined;
      },
      screenshot: async () => {
        calls.push("screenshot");
        return options.bytes ?? PNG;
      },
    };
    return { calls, tab: tab as unknown as Page };
  };

  it("takes the picture between the blur and the undo", async () => {
    const { calls, tab } = fakeTab({});
    const shot = await shoot(tab, { redact: true });
    assert.ok(shot);
    assert.deepEqual(
      calls,
      ["measure", "screenshot", "undo"],
      "the blur must be applied before the bytes are taken and lifted after",
    );
  });

  it("measures the page even when nothing is redacted", async () => {
    const { calls, tab } = fakeTab({});
    const shot = await shoot(tab, { redact: false });
    assert.ok(shot);
    assert.deepEqual(calls, ["measure", "screenshot"]);
    assert.equal(shot.redactions, null);
    assert.equal(shot.redacted, false);
    assert.equal(shot.viewport?.width, 1440);
  });

  it("files the time, the viewport, the agent string and the bytes' digest", async () => {
    const { tab } = fakeTab({});
    const shot = await shoot(tab, { redact: true });
    assert.ok(shot);
    assert.ok(!Number.isNaN(Date.parse(shot.capturedAt)));
    assert.equal(shot.sha256, digestOf(PNG));
    assert.equal(shot.userAgent, "Example/1.0");
    assert.equal(shot.redacted, true);
    assert.equal(shot.redactions, 2);
  });

  /**
   * The one outcome a redacting capture must not produce. A blur that could not
   * be applied leaves the page as it was, and filing those bytes would put an
   * unsanitised photograph of a customer's page into a report that says it was
   * sanitised — so the capture is reported as missing instead, which the dossier
   * already counts and says out loud.
   */
  it("refuses to file a picture it could not blur", async () => {
    const { calls, tab } = fakeTab({ measureThrows: true });
    assert.equal(await shoot(tab, { redact: true }), null);
    assert.ok(
      !calls.includes("screenshot"),
      "the screenshot was taken before the blur was known to have failed",
    );
  });

  it("still files an unblurred picture when no blur was asked for", async () => {
    const { tab } = fakeTab({ measureThrows: true });
    const shot = await shoot(tab, { redact: false });
    assert.ok(shot, "an unmeasured page is still a photograph of it");
    assert.equal(shot.viewport, null);
    assert.equal(shot.userAgent, null);
    assert.equal(shot.sha256, digestOf(PNG));
  });

  it("does not file empty bytes as a capture", async () => {
    const { tab } = fakeTab({ bytes: new Uint8Array(0) });
    assert.equal(await shoot(tab, { redact: false }), null);
  });
});
