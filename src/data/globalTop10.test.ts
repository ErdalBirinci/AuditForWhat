import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GLOBAL_TOP10,
  WORLD_AUDIT_MEASURED_AT,
  WORLD_AUDIT_MONTH,
  WORLD_AUDIT_PREVIOUS_MONTH,
  WORLD_AUDIT_SOURCE,
} from "./globalTop10";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deltaOf } from "./top10History";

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
      entry.verdict === "pass" ||
        entry.verdict === "warn" ||
        entry.verdict === "fail",
      `${entry.domain} has an engine verdict`,
    );
    assert.ok(entry.pages >= 1, `${entry.domain} read at least one page`);
    assert.ok(entry.blocking >= 0);
    assert.ok(
      entry.auditId === null || /^audit_[0-9a-f-]{36}$/.test(entry.auditId),
    );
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

test("every row ships the icon the page draws beside it", () => {
  for (const entry of GLOBAL_TOP10) {
    const file = join("public", "logos", `${entry.domain}.png`);
    assert.ok(existsSync(file), `${entry.domain} is missing ${file}`);
    const bytes = readFileSync(file);
    assert.equal(
      bytes.subarray(0, 8).toString("hex"),
      "89504e470d0a1a0a",
      `${entry.domain}'s icon is a PNG`,
    );
    assert.ok(
      bytes.byteLength > 200,
      `${entry.domain}'s icon is not an empty file`,
    );
  }
});

test("the month is a real month, and the comparison is the one before it", () => {
  assert.match(WORLD_AUDIT_MONTH, /^\d{4}-\d{2}$/);
  /* An early run is allowed — a dispatch can measure a month before it starts —
     but a snapshot filed under a month earlier than the day it was crawled
     would be back-dated, which is the one thing this table cannot do. */
  assert.ok(
    WORLD_AUDIT_MEASURED_AT.slice(0, 7) <= WORLD_AUDIT_MONTH,
    "a crawl is never filed under a month earlier than the day it ran",
  );
  if (WORLD_AUDIT_PREVIOUS_MONTH === null) {
    for (const entry of GLOBAL_TOP10) {
      assert.equal(
        entry.previousScore,
        null,
        `${entry.domain} has no movement to claim without an earlier month`,
      );
    }
    return;
  }
  assert.ok(
    WORLD_AUDIT_PREVIOUS_MONTH < WORLD_AUDIT_MONTH,
    "the compared month is earlier than the published one",
  );
  for (const entry of GLOBAL_TOP10) {
    if (entry.previousScore === null) continue;
    assert.ok(
      Number.isInteger(entry.previousScore) &&
        entry.previousScore! >= 0 &&
        entry.previousScore! <= 100,
      `${entry.domain} has a usable previous score`,
    );
    /* A blocked month keeps last month's figure for reference, but there is no
       movement to claim from a crawl that did not finish: the delta needs two
       numbers, not one and a memory. */
    if (entry.status !== "measured") continue;
    assert.notEqual(
      deltaOf(entry.score, entry.previousScore),
      null,
      `${entry.domain} can show its movement`,
    );
  }
});
