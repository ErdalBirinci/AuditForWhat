import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditRecordId, isAuditRecord } from "./recordEntry";

/**
 * `npm run sample` crashed because a store directory was read with
 * `endsWith(".json")`: the summary written beside each record passed that test,
 * matched the sample target, and was handed to `generate` as an audit. The
 * freeze runs inside `predeploy`, so the failure took the deploy with it.
 */
describe("auditRecordId", () => {
  it("names the id of a record", () => {
    assert.equal(
      auditRecordId("audit_132cbc6c-53fd.json"),
      "audit_132cbc6c-53fd",
    );
  });

  it("refuses the summary written beside a record", () => {
    // An id made only of the safe alphabet, so the name is otherwise valid:
    // the suffix is the whole reason this is not a record.
    assert.equal(auditRecordId("audit_132cbc6c-53fd.summary.json"), null);
  });

  it("takes a name as a claim about the file, not about its contents", () => {
    // The store's id alphabet is wider than the "audit_" prefix, so a file
    // called notes.json is a record name. What keeps it out of a report is the
    // shape check, which is the next thing the caller does.
    assert.equal(auditRecordId("notes.json"), "notes");
    assert.equal(isAuditRecord({ id: "notes", body: "..." }), false);
  });

  it("refuses anything that is not a record name", () => {
    for (const entry of [
      "audit_1.tmp",
      "../audit_1.json",
      "audit_1/../../etc/passwd.json",
      "audit_1.json.bak",
      ".json",
      "",
    ]) {
      assert.equal(
        auditRecordId(entry),
        null,
        `${entry} was treated as a record`,
      );
    }
  });

  it("refuses an id longer than the store allows", () => {
    assert.equal(auditRecordId(`${"a".repeat(81)}.json`), null);
  });
});

describe("isAuditRecord", () => {
  const record = {
    id: "audit_1",
    canonicalUrl: "https://example.com/",
    finishedAt: "2026-10-17T00:56:35.743Z",
    scorecard: { overall: 47 },
    seal: { root: "abc" },
    crawl: { pages: [] },
    frameworks: [],
    ledger: [],
    territoriality: { binding: [] },
  };

  it("accepts a whole record", () => {
    assert.equal(isAuditRecord(record), true);
  });

  it("rejects the summary of a record", () => {
    // The exact shape the freeze used to swallow: every field it matched on is
    // present, and every field it then read is absent.
    assert.equal(
      isAuditRecord({
        id: "audit_1",
        target: "https://example.com",
        canonicalUrl: "https://example.com/",
        finishedAt: "2026-10-17T00:56:35.743Z",
        score: 47,
        verdict: "warn",
      }),
      false,
    );
  });

  it("rejects a truncated or partial record", () => {
    const { ledger: _ledger, ...partial } = record;
    assert.equal(isAuditRecord(partial), false);
    assert.equal(isAuditRecord({ ...record, crawl: {} }), false);
    assert.equal(isAuditRecord(null), false);
    assert.equal(isAuditRecord("audit_1"), false);
  });
});
