import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * On a deployed container the writable volume is DATA_DIR (/data), not the
 * image's /app directory. With SA_TRIAGE_DIR unset, decisions must still land
 * on the data volume beside the audit store.
 */
const root = mkdtempSync(join(tmpdir(), "triage-dir-"));
process.env.DATA_DIR = root;
process.env.SA_PERSIST_DIR = join(root, "audits");
delete process.env.SA_TRIAGE_DIR;

const { setTriage, readTriage } = await import("./triage.js");

describe("triage storage directory", () => {
  it("falls back to DATA_DIR when SA_TRIAGE_DIR is unset", () => {
    setTriage(
      "audit_triage_dir",
      "GDPR-A13",
      { state: "accepted", note: "Stored on the data volume." },
      new Date("2026-08-01T10:00:00.000Z"),
    );
    const file = join(root, "triage", "audit_triage_dir.json");
    assert.equal(existsSync(file), true);
    const written = JSON.parse(readFileSync(file, "utf8")) as {
      findingId: string;
      state: string;
    }[];
    assert.equal(written[0]?.findingId, "GDPR-A13");
    assert.equal(written[0]?.state, "accepted");
    assert.equal(readTriage("audit_triage_dir").length, 1);
  });
});
