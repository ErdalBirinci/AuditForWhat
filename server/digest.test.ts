import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDigest } from "./digest.js";
import type { AuditSummary } from "./store.js";
import type { Schedule } from "./types.js";

function run(
  id: string,
  host: string,
  score: number,
  daysAgo: number,
): AuditSummary {
  return {
    id,
    target: `https://${host}`,
    canonicalUrl: `https://${host}/`,
    finishedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    durationMs: 1_000,
    score,
    verdict: score >= 80 ? "pass" : "warn",
    hostingRegion: "DE",
    bindingFrameworks: 3,
    engine: "heuristic",
  } as AuditSummary;
}

const schedule = { id: "s1" } as Schedule;

describe("buildDigest", () => {
  it("says nothing when the window holds no audit", () => {
    assert.equal(
      buildDigest([run("a", "example.com", 80, 30)], [], new Date(), 7),
      null,
    );
  });

  it("summarises the window, per target, with the movement", () => {
    const digest = buildDigest(
      [
        run("a1", "alpha.test", 60, 6),
        run("a2", "alpha.test", 72, 1),
        run("b1", "beta.test", 91, 2),
      ],
      [schedule],
      new Date(),
      7,
    );
    assert.ok(digest);
    assert.equal(digest.audits, 3);
    assert.equal(digest.targets, 2);
    assert.equal(digest.average, 74);
    assert.match(digest.text, /alpha\.test: 72\/100 .*\+12/);
    assert.match(digest.text, /beta\.test: 91\/100 .*first run/);
    assert.match(digest.subject, /3 audit\(s\), average 74\/100/);
    assert.match(digest.text, /1 scheduled target/);
  });

  it("orders the worst target first, because that is the one to open", () => {
    const digest = buildDigest(
      [run("a", "good.test", 95, 1), run("b", "bad.test", 40, 1)],
      [],
      new Date(),
      7,
    );
    assert.ok(digest);
    const lines = digest.text.split("\n");
    const bad = lines.findIndex((line) => line.includes("bad.test"));
    const good = lines.findIndex((line) => line.includes("good.test"));
    assert.ok(bad > 0 && good > bad);
  });
});
