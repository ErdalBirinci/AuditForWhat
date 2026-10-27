import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuditResult, Finding } from "./types.js";

/**
 * What was decided about a finding, and why it is not part of the audit.
 *
 * The decision outlives the run it was made about — that is the whole reason it
 * is stored separately — so these cases hold three things: that an audit file
 * is never written to when a decision is recorded, that a decision without a
 * reason is refused, and that the counts the console shows are measured from
 * the audit rather than from the decisions file.
 *
 * The store is pointed at a temporary directory so the test can read back what
 * was written. `SA_PERSIST` is left at its default, because a test of
 * persistence that runs with persistence off tests nothing.
 */
const root = mkdtempSync(join(tmpdir(), "triage-"));
process.env.SA_PERSIST_DIR = join(root, "audits");
process.env.SA_TRIAGE_DIR = join(root, "triage");
process.env.OPERATOR_HMAC_KEY = "test-operator-key";

const { clearTriage, countTriage, readTriage, setTriage } = await import(
  "./triage.js"
);
const { saveAudit, getAudit } = await import("./store.js");
const { serve } = await import("./testkit");

const FIXED = new Date("2026-08-01T10:00:00.000Z");

/** This project types a response body rather than trusting it, so every read
 *  here names the shape it expects. */
async function readJson<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

type Counts = {
  total: number;
  open: number;
  accepted: number;
  fixed: number;
  falsePositive: number;
};

function finding(id: string, manual = false): Finding {
  return {
    id,
    framework: "gdpr",
    article: "Art. 5",
    title: `Control ${id}`,
    verdict: "fail",
    severity: "high",
    confidence: "high",
    evidence: [],
    detail: "",
    remediation: "",
    ...(manual ? { manualOnly: true } : {}),
  };
}

function auditWith(id: string, findings: Finding[]): AuditResult {
  return {
    id,
    version: "1.0.0",
    target: "https://example.eu",
    canonicalUrl: "https://example.eu/",
    finishedAt: FIXED.toISOString(),
    durationMs: 1200,
    scorecard: { overall: 41, verdict: "fail" },
    territoriality: { hostingRegion: "EU", binding: [] },
    engine: { primary: "heuristic" },
    frameworks: [
      { id: "GDPR", binding: true, findings },
      { id: "DSA", binding: false, findings: [finding("DSA-A17")] },
    ],
  } as unknown as AuditResult;
}

describe("decisions about findings", () => {
  it("keeps a decision out of the audit it is about", () => {
    const audit = auditWith("audit_triage_isolated", [finding("GDPR-A5C")]);
    saveAudit(audit);
    const before = JSON.stringify(getAudit(audit.id));

    setTriage(
      audit.id,
      "GDPR-A5C",
      { state: "accepted", note: "Carried until the tag manager is replaced." },
      FIXED,
    );

    assert.equal(
      JSON.stringify(getAudit(audit.id)),
      before,
      "recording a decision rewrote the audit, which is the file the seal hashes",
    );
    assert.deepEqual(
      readTriage(audit.id).map((entry) => entry.findingId),
      ["GDPR-A5C"],
    );
  });

  it("writes the decision to its own file, where a restart will find it", () => {
    const auditId = "audit_triage_persisted";
    setTriage(
      auditId,
      "GDPR-A5C",
      {
        state: "accepted",
        note: "Accepted for the quarter.",
        owner: "Platform",
        dueDate: "2026-09-30",
      },
      FIXED,
    );

    const written = JSON.parse(
      readFileSync(join(root, "triage", `${auditId}.json`), "utf8"),
    ) as { findingId: string; state: string; owner: string; dueDate: string }[];
    assert.equal(written.length, 1);
    assert.equal(written[0]?.findingId, "GDPR-A5C");
    assert.equal(written[0]?.state, "accepted");
    assert.equal(written[0]?.owner, "Platform");
    assert.equal(written[0]?.dueDate, "2026-09-30");
  });

  it("refuses a decision without a reason", () => {
    assert.throws(
      () => setTriage("audit_triage_reason", "GDPR-A5C", { state: "accepted" }),
      /needs a reason/,
      "a finding closed without a reason cannot be argued with later",
    );
    assert.throws(
      () =>
        setTriage("audit_triage_reason", "GDPR-A5C", {
          state: "fixed",
          note: "   ",
        }),
      /needs a reason/,
      "whitespace is not a reason",
    );
  });

  it("refuses a due date nobody can read", () => {
    assert.throws(() =>
      setTriage("audit_triage_date", "GDPR-A5C", {
        state: "accepted",
        note: "Later.",
        dueDate: "30/09/2026",
      }),
    );
  });

  it("withdraws the decision when the state goes back to open", () => {
    const auditId = "audit_triage_reopen";
    setTriage(auditId, "GDPR-A5C", { state: "fixed", note: "Patched." }, FIXED);
    assert.equal(readTriage(auditId).length, 1);

    const entry = setTriage(auditId, "GDPR-A5C", { state: "open" }, FIXED);
    assert.equal(entry, null);
    assert.deepEqual(readTriage(auditId), []);
    assert.equal(clearTriage(auditId, "GDPR-A5C"), 0, "nothing left to clear");
  });

  it("counts from the audit, so a removed control cannot be counted", () => {
    const ids = ["GDPR-A5C", "GDPR-A6", "GDPR-A7"];
    const entries = [
      { findingId: "GDPR-A5C", state: "accepted" as const },
      { findingId: "GDPR-A6", state: "false-positive" as const },
      { findingId: "GDPR-GONE", state: "fixed" as const },
    ].map((entry) => ({
      ...entry,
      owner: null,
      dueDate: null,
      note: "note",
      updatedAt: FIXED.toISOString(),
    }));

    assert.deepEqual(countTriage(ids, entries), {
      total: 3,
      open: 1,
      accepted: 1,
      fixed: 0,
      falsePositive: 1,
    });
  });
});

describe("the triage routes", () => {
  // One finding under the binding instrument. DSA-A17 exists only under the
  // non-binding one, which is the case the refusal below is about.
  const audit = auditWith("audit_triage_routes", [finding("GDPR-A5C")]);

  it("records, reads back and clears a decision", async () => {
    saveAudit(audit);
    const { base, close } = await serve();
    try {
      const empty = await fetch(`${base}/api/audits/${audit.id}/triage`);
      assert.equal(empty.status, 200);
      assert.deepEqual((await readJson<{ counts: Counts }>(empty)).counts, {
        total: 1,
        open: 1,
        accepted: 0,
        fixed: 0,
        falsePositive: 0,
      });

      const put = await fetch(
        `${base}/api/audits/${audit.id}/triage/GDPR-A5C`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            state: "accepted",
            note: "Tracked in the platform backlog.",
            owner: "Platform",
          }),
        },
      );
      assert.equal(put.status, 200);
      const recorded = await readJson<{
        entry: { state: string };
        counts: Counts;
      }>(put);
      assert.equal(recorded.entry.state, "accepted");
      assert.deepEqual(recorded.counts, {
        total: 1,
        open: 0,
        accepted: 1,
        fixed: 0,
        falsePositive: 0,
      });

      const remove = await fetch(
        `${base}/api/audits/${audit.id}/triage/GDPR-A5C`,
        { method: "DELETE" },
      );
      assert.equal(remove.status, 200);
      assert.equal((await readJson<{ counts: Counts }>(remove)).counts.open, 1);
    } finally {
      await close();
    }
  });

  it("refuses a decision about a finding this audit does not have", async () => {
    saveAudit(audit);
    const { base, close } = await serve();
    try {
      // DSA-A17 exists, but under an instrument that does not bind this target,
      // so there is nothing outstanding to accept or dismiss.
      const res = await fetch(
        `${base}/api/audits/${audit.id}/triage/DSA-A17`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ state: "accepted", note: "Not ours." }),
        },
      );
      assert.equal(res.status, 404);
    } finally {
      await close();
    }
  });

  it("answers a reasonless decision with the refusal, not a 500", async () => {
    saveAudit(audit);
    const { base, close } = await serve();
    try {
      const res = await fetch(
        `${base}/api/audits/${audit.id}/triage/GDPR-A5C`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ state: "fixed" }),
        },
      );
      assert.equal(res.status, 400);
      assert.match((await readJson<{ error: string }>(res)).error, /reason/);
    } finally {
      await close();
    }
  });

  it("has no decisions to offer for an audit it does not hold", async () => {
    const { base, close } = await serve();
    try {
      const res = await fetch(`${base}/api/audits/audit_not_here/triage`);
      assert.equal(res.status, 404);
    } finally {
      await close();
    }
  });
});
