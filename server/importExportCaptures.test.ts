import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuditResult, CrawlPage } from "./types.js";

/**
 * A dossier is its record *and* its pictures.
 *
 * The export used to carry only the records, which meant a restore produced a
 * report that named its captures and could not show them — the one thing a
 * backup is kept for. These cases hold the whole circle to that: the file leaves
 * with the bytes, the record and its file are deleted, and importing the file
 * back puts both where the report looks.
 *
 * Persistence is on here, because a capture that is not written is exactly what
 * these tests are asking about; every other suite runs with it off. The store
 * takes its directory from `SA_PERSIST_DIR` (not from `DATA_DIR`, which only
 * places the operator key), so both point into one temporary directory and no
 * record of the operator's is touched — a suite that forgot the first one filed
 * its fixtures into the real store, which is how this comment came to exist.
 * Everything is set before the dynamic imports: `./config` and `./store` read
 * their environment once, when they load.
 */
const dataDir = mkdtempSync(join(tmpdir(), "c4w-captures-"));
process.env.SA_PERSIST = "1";
process.env.DATA_DIR = dataDir;
process.env.SA_PERSIST_DIR = join(dataDir, "audits");
// The refusal notes are a second sidecar with its own directory; without this
// the suite would file them beside the operator's, which is the same mistake
// the comment above records for the store.
process.env.SA_RESTORE_NOTES_DIR = join(dataDir, "restore-notes");
process.env.SA_API_TOKEN = "test-operator-token";
process.env.OPERATOR_HMAC_KEY = "test-operator-key";

const { EvidenceLedger, sha256 } = await import("./engine/ledger.js");
const {
  saveAudit,
  saveScreenshot,
  readScreenshot,
  restoreScreenshot,
  clearAudits,
} = await import("./store.js");
const { serve } = await import("./testkit");
const { readRestoreRefusals } = await import("./restoreNotes.js");

const TOKEN = "Bearer test-operator-token";

/** A PNG header and some filler. The checks are about digests and files, and a
 *  real screenshot would only make the suite heavier. */
const PAGE = Buffer.concat([
  Buffer.from("89504e470d0a1a0a", "hex"),
  Buffer.from("a rendered page, as bytes"),
]);

function page(file: string): CrawlPage {
  return {
    url: "https://example.eu/",
    depth: 0,
    status: 200,
    contentType: "text/html",
    title: "Example",
    lang: "en",
    bytes: 1024,
    ms: 210,
    waf: null,
    transport: "browser",
    challengeCleared: false,
    signature: "<title>Example</title>",
    captures: [
      {
        file,
        source: "crawl",
        capturedAt: "2026-10-28T10:00:00.000Z",
        sha256: sha256(PAGE),
      },
    ],
  };
}

/** Store one audit whose page names one capture, and return what the file is. */
function seed(id: string): { id: string; file: string } {
  const file = saveScreenshot(id, 0, PAGE);
  assert.ok(file, "the capture should have been written");
  const ledger = new EvidenceLedger();
  ledger.add("audit.started", "https://example.eu/", { target: "example.eu" });
  ledger.add("audit.finished", "https://example.eu/", { score: 71 });
  const record = {
    id,
    version: "1.0.0",
    target: "example.eu",
    canonicalUrl: "https://example.eu/",
    operator: null,
    startedAt: "2026-10-28T10:00:00.000Z",
    finishedAt: "2026-10-28T10:00:02.000Z",
    durationMs: 2000,
    ledger: ledger.list,
    seal: ledger.seal(),
    scorecard: { overall: 71, verdict: "partial" },
    territoriality: { hostingRegion: "EU", binding: [] },
    engine: { primary: "heuristic" },
    crawl: { pages: [page(file)] },
  } as unknown as AuditResult;
  saveAudit(record);
  return { id, file };
}

/** The real export, as the console's backup button fetches it. */
async function exportText(base: string): Promise<string> {
  const res = await fetch(`${base}/api/audits/export`, {
    headers: { authorization: TOKEN },
  });
  assert.equal(res.status, 200);
  return res.text();
}

async function importFile(base: string, body: string) {
  const res = await fetch(`${base}/api/audits/import`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: TOKEN },
    body,
  });
  return {
    status: res.status,
    json: (await res.json()) as {
      imported: number;
      skipped: number;
      captures: {
        written: number;
        skipped: number;
        refused: number;
        refusedRows: { reason: string }[];
      };
    },
  };
}

/* Each case starts from an empty store, so the counts in a response are the
   counts of the file that case wrote and nothing left over from the one before. */
beforeEach(() => clearAudits());

after(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

describe("a backup carries the pictures", () => {
  it("writes each capture into the file, with the digest of its bytes", async () => {
    const { file } = seed("audit_pictures_export");
    const { base, close } = await serve();
    try {
      const text = await exportText(base);
      assert.match(text, /"version":2/);
      assert.match(text, /"captureCount":1/);
      assert.match(text, new RegExp(`"file":"${file}"`));
      // The bytes themselves, base64, so the file can be read on a host that
      // never had this audit.
      assert.ok(text.includes(PAGE.toString("base64")));
      assert.ok(text.includes(`"sha256":"${sha256(PAGE)}"`));
    } finally {
      await close();
    }
  });

  it("puts the dossier back with its picture after a deletion", async () => {
    const { id, file } = seed("audit_pictures_restore");
    const { base, close } = await serve();
    try {
      const backup = await exportText(base);

      // The operator deletes the record, which takes its captures with it —
      // the case a backup exists for.
      const removed = await fetch(`${base}/api/audits/${id}`, {
        method: "DELETE",
        headers: { authorization: TOKEN },
      });
      assert.equal(removed.status, 200);
      assert.equal(readScreenshot(id, file), null);

      const { status, json } = await importFile(base, backup);
      assert.equal(status, 200);
      assert.equal(json.imported, 1);
      assert.equal(json.captures.written, 1);
      assert.equal(json.captures.refused, 0);

      // The report reads that file by name; the bytes have to be there, and
      // unchanged.
      const restored = readScreenshot(id, file);
      assert.ok(restored);
      assert.equal(sha256(restored), sha256(PAGE));
    } finally {
      await close();
    }
  });

  it("files the same picture once and reports the repeat as already held", async () => {
    const { id } = seed("audit_pictures_twice");
    const { base, close } = await serve();
    try {
      const backup = await exportText(base);
      const again = await importFile(base, backup);
      assert.equal(again.status, 200);
      assert.equal(again.json.imported, 0);
      assert.equal(again.json.skipped, 1);
      assert.equal(again.json.captures.written, 0);
      assert.equal(again.json.captures.skipped, 1);
      assert.equal(again.json.captures.refused, 0);
      assert.ok(id);
    } finally {
      await close();
    }
  });

  it("refuses to replace a stored picture with different bytes", async () => {
    const { id, file } = seed("audit_pictures_kept");
    const { base, close } = await serve();
    try {
      const backup = await exportText(base);

      // What the store holds is changed underneath the file: the stored copy is
      // the evidence this engine produced, and a backup must not rewrite it.
      const other = Buffer.from("a different render altogether");
      assert.equal(restoreScreenshot(id, file, other), true);

      const { json } = await importFile(base, backup);
      assert.equal(json.captures.written, 0);
      assert.equal(json.captures.refused, 1);
      assert.match(
        json.captures.refusedRows[0]?.reason ?? "",
        /different picture is already filed/,
      );
      const held = readScreenshot(id, file);
      assert.ok(held);
      assert.equal(sha256(held), sha256(other));
    } finally {
      await close();
    }
  });

  it("records a refused picture on the dossier it was aimed at", async () => {
    const { id, file } = seed("audit_pictures_doctored");
    const { base, close } = await serve();
    try {
      const backup = JSON.parse(await exportText(base)) as {
        captures: {
          audit: string;
          file: string;
          sha256: string;
          data: string;
        }[];
      };
      const entry = backup.captures[0];
      assert.ok(entry, "the backup should carry the picture");

      /* A substituted screenshot whose file-level digest was rewritten to match
         it: everything this file says about itself is true, and only the sealed
         record still knows what was captured. */
      const doctored = Buffer.from("a doctored render of the page");
      entry.data = doctored.toString("base64");
      entry.sha256 = sha256(doctored);

      const { status, json } = await importFile(base, JSON.stringify(backup));
      assert.equal(status, 200);
      assert.equal(json.captures.written, 0);
      assert.equal(json.captures.refused, 1);

      // The refusal is now a fact about the dossier, not a line in a reply
      // somebody has already closed.
      const dossier = await fetch(`${base}/api/audits/${id}`, {
        headers: { authorization: TOKEN },
      });
      const body = (await dossier.json()) as {
        restoreRefusals?: { at: string; file: string; reason: string }[];
      };
      assert.equal(body.restoreRefusals?.length, 1);
      assert.equal(body.restoreRefusals?.[0]?.file, file);
      assert.match(
        body.restoreRefusals?.[0]?.reason ?? "",
        /altered after it was captured/,
      );

      // Beside the record, not inside it: the seal covers the file, and a field
      // written into it afterwards would be data the seal never vetted — the
      // reason the pictures are exported in a list of their own.
      const stored = JSON.parse(
        readFileSync(join(dataDir, "audits", `${id}.json`), "utf8"),
      ) as Record<string, unknown>;
      assert.equal("restoreRefusals" in stored, false);

      // And the stored picture is still the one the engine captured.
      const held = readScreenshot(id, file);
      assert.ok(held);
      assert.equal(sha256(held), sha256(PAGE));

      // A note about a record this host no longer holds is not evidence of
      // anything, so it leaves with the record.
      const removed = await fetch(`${base}/api/audits/${id}`, {
        method: "DELETE",
        headers: { authorization: TOKEN },
      });
      assert.equal(removed.status, 200);
      assert.equal(readRestoreRefusals(id).length, 0);
    } finally {
      await close();
    }
  });

  it("skips a picture whose audit is not in the store", async () => {
    const { base, close } = await serve();
    try {
      const orphan = JSON.stringify({
        version: 2,
        records: [],
        captures: [
          {
            audit: "audit_never_stored",
            file: "000-aaaaaaaa.png",
            data: PAGE.toString("base64"),
          },
        ],
        count: 0,
        captureCount: 1,
      });
      const { status, json } = await importFile(base, orphan);
      assert.equal(status, 200);
      assert.equal(json.captures.written, 0);
      assert.equal(json.captures.refused, 1);
      assert.match(
        json.captures.refusedRows[0]?.reason ?? "",
        /nothing to belong to/,
      );
    } finally {
      await close();
    }
  });
});
