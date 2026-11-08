import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GLOBAL_TOP10,
  WORLD_AUDIT_MEASURED_AT,
  WORLD_AUDIT_SOURCE,
} from "./globalTop10";

test("the published table is exactly the ten ranked domains", () => {
  assert.equal(GLOBAL_TOP10.length, 10);
  assert.deepEqual(
    GLOBAL_TOP10.map((entry) => entry.rank),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.equal(
    new Set(GLOBAL_TOP10.map((entry) => entry.domain)).size,
    10,
    "one row per domain",
  );
});

test("a measured row carries a real score and the crawl behind it", () => {
  const measured = GLOBAL_TOP10.filter((entry) => entry.status === "measured");
  assert.ok(measured.length > 0, "at least one site was actually read");
  for (const entry of measured) {
    assert.ok(
      Number.isInteger(entry.score) && entry.score! >= 0 && entry.score! <= 100,
      `${entry.domain} has a usable score`,
    );
    assert.ok(
      entry.verdict === "pass" || entry.verdict === "warn" || entry.verdict === "fail",
      `${entry.domain} has an engine verdict`,
    );
    assert.ok(entry.pages >= 1, `${entry.domain} read at least one page`);
    assert.ok(entry.blocking >= 0);
    assert.ok(entry.auditId === null || /^audit_[0-9a-f-]{36}$/.test(entry.auditId));
  }
});

test("a blocked row prints no number, and says why", () => {
  for (const entry of GLOBAL_TOP10.filter((row) => row.status === "blocked")) {
    assert.equal(entry.score, null, `${entry.domain} carries no invented score`);
    assert.equal(entry.verdict, null);
    assert.ok((entry.note ?? "").length > 0, `${entry.domain} explains the gap`);
  }
});

test("the footnote names the date and the ranking it was measured against", () => {
  assert.match(WORLD_AUDIT_MEASURED_AT, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(WORLD_AUDIT_SOURCE.length > 0);
});
