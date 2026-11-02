import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AttestationAnnex, AuditResult } from "./types.js";

/*
 * The manual annex, end to end.
 *
 * The point of the feature is that a person's verdict can close a control the
 * crawl cannot decide without touching the sealed record — so the tests assert
 * both halves: the attested number moves, and the record's own scorecard does
 * not. Every module reads its directory at import time, which is why the
 * environment is set before the first dynamic import and why the directory is a
 * temporary one.
 */
const root = mkdtempSync(join(tmpdir(), "sa-attest-"));
process.env.SA_PERSIST = "1";
process.env.SA_PERSIST_DIR = join(root, "audits");
const attestDir = join(root, "attestations");
process.env.SA_ATTESTATION_DIR = attestDir;
process.env.SA_TRIAGE_DIR = join(root, "triage");
process.env.SA_RESTORE_NOTES_DIR = join(root, "restore-notes");
process.env.SA_DELETIONS_FILE = join(root, "deletions.jsonl");
process.env.DATA_DIR = root;

const { saveAudit } = await import("./store.js");
const { annexIntact, chainRoot } = await import("./attestations.js");
const { serve } = await import("./testkit.js");

const AT = "2026-01-01T00:00:00.000Z";

interface ScoreBody {
  overall: number;
  verdict: string;
  attested: number;
  manualReview: number;
}

interface EntryBody {
  controlId: string;
  result: string;
  evidence: { name: string; sha256: string; bytes: number; text: string }[];
}

interface AnnexBody {
  version: number;
  auditId: string;
  recordDigest: string;
  entries: EntryBody[];
}

interface ListBody {
  auditId: string;
  recordDigest: string;
  entries: EntryBody[];
  seal: { root: string; sealedAt: string; intact: boolean } | null;
  score: ScoreBody;
}

interface PostBody {
  annex: AnnexBody;
  intact: boolean;
  score: ScoreBody;
}

interface DeleteBody {
  removed: boolean;
  entries: EntryBody[];
  score: ScoreBody;
}

interface AuditBody {
  attestations: AnnexBody;
  scorecard: { overall: number };
}

interface WipeBody {
  attestations: number;
}

interface ErrorBody {
  error: string;
}

interface VerifyBody {
  auditId: string;
  chain: { ok: boolean; entries: number };
  annex: {
    root: string;
    sealedAt: string;
    entries: number;
    intact: boolean;
  } | null;
}

async function body<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

/** Only the fields the annex, the scoring and the store actually read. */
function record(id: string): AuditResult {
  const findings = [
    {
      id: "GDPR-A13",
      framework: "gdpr",
      article: "Art. 13",
      title: "Information provided where personal data are collected",
      verdict: "fail",
      severity: "high",
      confidence: "high",
      evidence: ["no notice"],
      detail: "",
      remediation: "",
    },
    {
      id: "GDPR-A30",
      framework: "gdpr",
      article: "Art. 30",
      title: "Records of processing activities",
      verdict: "unknown",
      severity: "low",
      confidence: "low",
      evidence: [],
      detail: "",
      remediation: "",
      manualOnly: true,
    },
  ];
  return {
    id,
    version: "1.0.0",
    target: "https://attested.example/",
    canonicalUrl: "https://attested.example/",
    operator: null,
    startedAt: AT,
    finishedAt: AT,
    durationMs: 1,
    engine: { primary: "rule" },
    territoriality: { hostingRegion: "eu", binding: [] },
    crawl: {
      pages: [],
      robots: {},
      blocked: false,
      waf: null,
      requested: 0,
      fetched: 0,
    },
    headers: {},
    trackers: [],
    cookies: [],
    consent: {},
    accessibility: {},
    darkPatterns: {},
    aiAct: {},
    impressum: {},
    transparency: {},
    frameworks: [
      {
        id: "gdpr",
        short: "GDPR",
        citation: "",
        family: "EU",
        regulator: "",
        maxPenalty: "",
        binding: true,
        applicability: "",
        score: 0,
        verdict: "fail",
        needsManualReview: 1,
        findings,
      },
    ],
    scorecard: {
      overall: 0,
      verdict: "fail",
      byFamily: [],
      blockingFindings: 1,
      manualReview: 1,
    },
    ledger: [],
    seal: {
      root: "0".repeat(64),
      signature: "",
      keyId: "k",
      sealedAt: AT,
      recordDigest: "d".repeat(64),
    },
  } as unknown as AuditResult;
}

const base = {
  controlId: "GDPR-A13",
  result: "pass",
  method: "Read the published notice against Art. 13(1)-(2), item by item.",
  sample: "https://attested.example/privacy",
  attestedBy: "A. Auditor",
};

function attest(origin: string, id: string, input: Record<string, unknown>) {
  return fetch(`${origin}/api/audits/${id}/attestations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

describe("attestations", () => {
  it("refuses a control the record does not carry, and a bare verdict", async () => {
    const { base: origin, close } = await serve();
    try {
      saveAudit(record("attest-refused"));

      const unknown = await attest(origin, "attest-refused", {
        ...base,
        controlId: "GDPR-A99",
      });
      assert.equal(unknown.status, 400);
      assert.match((await body<ErrorBody>(unknown)).error, /no control/);

      const bare = await attest(origin, "attest-refused", {
        controlId: "GDPR-A13",
        result: "pass",
        attestedBy: "A. Auditor",
      });
      assert.equal(bare.status, 400);

      const anonymous = await attest(origin, "attest-refused", {
        ...base,
        attestedBy: "   ",
      });
      assert.equal(anonymous.status, 400);
    } finally {
      await close();
    }
  });

  it("counts an attested control, and stops excluding the manual one", async () => {
    const { base: origin, close } = await serve();
    try {
      saveAudit(record("attest-score"));

      const before = await body<ListBody>(
        await fetch(`${origin}/api/audits/attest-score/attestations`),
      );
      assert.equal(before.score.overall, 0);
      assert.equal(before.score.manualReview, 1);
      assert.equal(before.seal, null);

      const first = await attest(origin, "attest-score", {
        ...base,
        evidence: [{ name: "notice.txt", content: "Controller: example" }],
      });
      assert.equal(first.status, 200);
      const firstBody = await body<PostBody>(first);
      assert.equal(firstBody.intact, true);
      assert.equal(firstBody.annex.entries.length, 1);
      assert.equal(firstBody.annex.entries[0]?.evidence[0]?.sha256.length, 64);
      // The record's own number is untouched; the attested one is not.
      assert.equal(firstBody.score.overall, 100);
      assert.equal(firstBody.score.manualReview, 1);

      const second = await attest(origin, "attest-score", {
        ...base,
        controlId: "GDPR-A30",
        method:
          "Read the register the client supplied, and sampled ten entries.",
        sample: "Processing register v4",
      });
      const secondBody = await body<PostBody>(second);
      assert.equal(secondBody.score.manualReview, 0);
      assert.equal(secondBody.score.verdict, "pass");
      assert.equal(secondBody.annex.recordDigest, "d".repeat(64));

      const stored = await body<AuditBody>(
        await fetch(`${origin}/api/audits/attest-score`),
      );
      assert.equal(stored.attestations.entries.length, 2);
      assert.equal(stored.scorecard.overall, 0);
    } finally {
      await close();
    }
  });

  it("replaces the entry for a control instead of appending a second one", async () => {
    const { base: origin, close } = await serve();
    try {
      saveAudit(record("attest-replace"));
      await attest(origin, "attest-replace", base);
      const response = await attest(origin, "attest-replace", {
        ...base,
        result: "fail",
        note: "The notice was withdrawn after the first read.",
      });
      const result = await body<PostBody>(response);
      assert.equal(result.annex.entries.length, 1);
      assert.equal(result.annex.entries[0]?.result, "fail");
      assert.equal(result.score.overall, 0);
    } finally {
      await close();
    }
  });

  it("reports an edited annex as broken rather than intact", () => {
    const entry = {
      controlId: "GDPR-A13",
      result: "pass" as const,
      method: "Read the notice.",
      sample: "notice",
      note: null,
      evidence: [],
      attestedBy: "A. Auditor",
      attestedAt: AT,
    };
    const honest: AttestationAnnex = {
      version: 1,
      auditId: "a",
      recordDigest: "d".repeat(64),
      entries: [entry],
      seal: {
        algorithm: "sha256",
        root: chainRoot([entry]),
        sealedAt: AT,
      },
    };
    assert.equal(annexIntact(honest), true);
    const edited: AttestationAnnex = {
      ...honest,
      entries: [{ ...entry, result: "fail" }],
    };
    assert.equal(annexIntact(edited), false);
  });

  it("removes an attestation, and the wipe takes the annex with it", async () => {
    const { base: origin, close } = await serve();
    try {
      saveAudit(record("attest-remove"));
      await attest(origin, "attest-remove", base);
      const removed = await fetch(
        `${origin}/api/audits/attest-remove/attestations/GDPR-A13`,
        { method: "DELETE" },
      );
      const removedBody = await body<DeleteBody>(removed);
      assert.equal(removedBody.removed, true);
      assert.equal(removedBody.entries.length, 0);
      assert.equal(removedBody.score.overall, 0);

      saveAudit(record("attest-wiped"));
      await attest(origin, "attest-wiped", base);
      const wipe = await fetch(`${origin}/api/audits`, { method: "DELETE" });
      const wiped = await body<WipeBody>(wipe);
      assert.ok(wiped.attestations >= 1);

      const gone = await fetch(
        `${origin}/api/audits/attest-wiped/attestations`,
      );
      assert.equal(gone.status, 404);
    } finally {
      await close();
    }
  });

  it("answers for the annex on the public check, intact or not", async () => {
    const { base: origin, close } = await serve();
    try {
      saveAudit(record("attest-verify"));
      await attest(origin, "attest-verify", base);
      const listed = await body<ListBody>(
        await fetch(`${origin}/api/audits/attest-verify/attestations`),
      );

      const honest = await body<VerifyBody>(
        await fetch(`${origin}/api/verify/attest-verify`),
      );
      assert.equal(honest.chain.ok, true);
      assert.equal(honest.annex?.entries, 1);
      assert.equal(honest.annex?.intact, true);
      assert.equal(honest.annex?.root, listed.seal?.root);
      assert.equal(honest.annex?.sealedAt, listed.seal?.sealedAt);

      saveAudit(record("attest-noannex"));
      const none = await body<VerifyBody>(
        await fetch(`${origin}/api/verify/attest-noannex`),
      );
      assert.equal(none.annex, null, "an audit with no annex claimed one");

      /* Written straight into the annex directory under an id nothing has read
         yet: the public check has to judge a file a later hand edited, and the
         module only re-reads what it has not cached. */
      saveAudit(record("attest-tampered"));
      mkdirSync(attestDir, { recursive: true });
      writeFileSync(
        join(attestDir, "attest-tampered.json"),
        JSON.stringify({
          ...listed,
          version: 1,
          auditId: "attest-tampered",
          entries: [{ ...listed.entries[0], result: "fail" }],
        }),
      );
      const tampered = await body<VerifyBody>(
        await fetch(`${origin}/api/verify/attest-tampered`),
      );
      assert.equal(tampered.chain.ok, true);
      assert.equal(tampered.annex?.entries, 1);
      assert.equal(
        tampered.annex?.intact,
        false,
        "a rewritten attestation still passed the public check",
      );
    } finally {
      await close();
    }
  });
});
