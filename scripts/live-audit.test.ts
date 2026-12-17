import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_MIN_SCORE,
  DEFAULT_TARGET,
  pdfProblems,
  scoreProblems,
  sealProblems,
} from "./live-audit.js";

/**
 * The live audit is the only check that exercises the product end to end, and it
 * runs where nobody is watching. Its judgement — is this score a passing one, is
 * this dossier verified — is the part that decides whether a red run means
 * anything, so it is pinned here rather than left to a run against production.
 */

describe("scoreProblems", () => {
  it("passes a clean result", () => {
    assert.deepEqual(
      scoreProblems({
        score: 100,
        blockingFindings: 0,
        minScore: DEFAULT_MIN_SCORE,
      }),
      [],
    );
  });

  it("lets a small, honest drop through", () => {
    assert.deepEqual(
      scoreProblems({
        score: 88,
        blockingFindings: 0,
        minScore: DEFAULT_MIN_SCORE,
      }),
      [],
    );
  });

  it("refuses a score under the floor", () => {
    const problems = scoreProblems({
      score: 41,
      blockingFindings: 0,
      minScore: DEFAULT_MIN_SCORE,
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /41\/100/);
  });

  it("refuses a blocking finding whatever the score", () => {
    const problems = scoreProblems({
      score: 100,
      blockingFindings: 1,
      minScore: DEFAULT_MIN_SCORE,
    });
    assert.match(problems[0] ?? "", /blocking/);
  });

  it("refuses a result that carries no score at all", () => {
    assert.match(
      scoreProblems({
        score: Number.NaN,
        blockingFindings: 0,
        minScore: 70,
      })[0] ?? "",
      /no numeric score/,
    );
  });
});

describe("sealProblems", () => {
  const verified = {
    chainOk: true,
    rootMatches: true,
    recordMatches: true,
    signatureVerified: true,
  };

  it("passes a dossier that verifies everywhere", () => {
    assert.deepEqual(sealProblems(verified), []);
  });

  it("names each broken link separately", () => {
    assert.match(
      sealProblems({ ...verified, chainOk: false })[0] ?? "",
      /chain/,
    );
    assert.match(
      sealProblems({ ...verified, rootMatches: false })[0] ?? "",
      /root/,
    );
    assert.match(
      sealProblems({ ...verified, recordMatches: false })[0] ?? "",
      /digest/,
    );
  });

  it("treats an unverifiable seal as a failure, not a pass", () => {
    /* This host stamps its own dossiers, so "not checkable here" on a dossier it
       just produced means the key halves disagree. */
    const problems = sealProblems({ ...verified, signatureVerified: null });
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /operator key/);
  });
});

describe("pdfProblems", () => {
  it("passes a complete file", () => {
    assert.deepEqual(pdfProblems("%PDF-", "…startxref 123%%EOF"), []);
  });

  it("refuses a file that is not a PDF", () => {
    assert.match(pdfProblems("<html", "%%EOF")[0] ?? "", /%PDF-/);
  });

  it("refuses a truncated one", () => {
    assert.match(pdfProblems("%PDF-", "…trailing")[0] ?? "", /truncated/);
  });
});

describe("the target", () => {
  it("is the published site, so the audit sees real pages", () => {
    assert.equal(
      DEFAULT_TARGET,
      "https://erdalbirinci.github.io/AuditForWhat/",
    );
  });
});
