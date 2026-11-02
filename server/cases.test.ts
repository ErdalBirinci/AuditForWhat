import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { caseStudies } from "./cases.js";
import type { AuditSummary } from "./store.js";

/**
 * The sales page prints these, so two things have to be true of every card:
 * the numbers are the store's own, and nothing on it could be turned back into
 * a customer.
 */
function audit(input: {
  target: string;
  finishedAt: string;
  score?: number;
}): AuditSummary {
  return {
    id: `audit_${input.finishedAt}`,
    target: input.target,
    canonicalUrl: `https://${input.target}/`,
    finishedAt: input.finishedAt,
    durationMs: 12_000,
    score: input.score ?? 50,
    verdict: "warn",
    hostingRegion: "DE",
    bindingFrameworks: 4,
    engine: "heuristic",
  } as AuditSummary;
}

describe("case studies", () => {
  it("turns two audits of one host into an improvement", () => {
    const cards = caseStudies([
      audit({
        target: "acme.example",
        finishedAt: "2026-01-04T10:00:00.000Z",
        score: 41,
      }),
      audit({
        target: "acme.example",
        finishedAt: "2026-03-04T10:00:00.000Z",
        score: 78,
      }),
    ]);
    assert.equal(cards.length, 1);
    assert.deepEqual(
      {
        kind: cards[0]?.kind,
        previous: cards[0]?.previous,
        score: cards[0]?.score,
      },
      { kind: "improvement", previous: 41, score: 78 },
    );
  });

  it("takes the first and the last audit, not the best pair", () => {
    const cards = caseStudies([
      audit({
        target: "acme.example",
        finishedAt: "2026-03-01T00:00:00.000Z",
        score: 90,
      }),
      audit({
        target: "acme.example",
        finishedAt: "2026-01-01T00:00:00.000Z",
        score: 41,
      }),
      audit({
        target: "acme.example",
        finishedAt: "2026-02-01T00:00:00.000Z",
        score: 55,
      }),
    ]);
    assert.equal(cards[0]?.previous, 41);
    assert.equal(cards[0]?.score, 90);
  });

  it("does not call a worse result an improvement", () => {
    const cards = caseStudies([
      audit({
        target: "acme.example",
        finishedAt: "2026-01-01T00:00:00.000Z",
        score: 80,
      }),
      audit({
        target: "acme.example",
        finishedAt: "2026-02-01T00:00:00.000Z",
        score: 40,
      }),
    ]);
    assert.equal(cards[0]?.kind, "snapshot");
    assert.equal(cards[0]?.previous, null);
  });

  it("fills the rest with one snapshot per host, newest first", () => {
    const cards = caseStudies([
      audit({
        target: "a.example",
        finishedAt: "2026-01-01T00:00:00.000Z",
        score: 61,
      }),
      audit({
        target: "b.example",
        finishedAt: "2026-02-01T00:00:00.000Z",
        score: 72,
      }),
      audit({
        target: "b.example",
        finishedAt: "2026-03-01T00:00:00.000Z",
        score: 73,
      }),
    ]);
    assert.deepEqual(
      cards.map((card) => card.score),
      [73, 61],
    );
  });

  it("publishes no target, url or audit id", () => {
    const cards = caseStudies([
      audit({
        target: "acme.example",
        finishedAt: "2026-01-04T10:00:00.000Z",
        score: 41,
      }),
      audit({
        target: "acme.example",
        finishedAt: "2026-03-04T10:00:00.000Z",
        score: 78,
      }),
      audit({
        target: "beta.example",
        finishedAt: "2026-02-04T10:00:00.000Z",
        score: 66,
      }),
    ]);
    const serialized = JSON.stringify(cards);
    for (const secret of ["acme", "beta", "audit_2026", "https://"]) {
      assert.equal(
        serialized.includes(secret),
        false,
        `${secret} leaked into a case card`,
      );
    }
    // The month is the resolution a card is allowed; a day would narrow the
    // record down to one audit in a small store.
    for (const card of cards) assert.match(card.month, /^\d{4}-\d{2}$/);
  });

  it("returns nothing rather than empty cards when the store is empty", () => {
    assert.deepEqual(caseStudies([]), []);
  });
});
