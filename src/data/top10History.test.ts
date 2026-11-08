import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTable,
  deltaOf,
  monthOf,
  renderModule,
  type WorldAuditEntry,
  type WorldSnapshot,
} from "./top10History.js";

const entry = (
  domain: string,
  score: number | null,
  status: "measured" | "blocked" = "measured",
): WorldSnapshot["entries"][number] => ({
  rank: 1,
  domain,
  category: "search",
  status,
  score,
  verdict: status === "measured" ? "fail" : null,
  pages: 1,
  blocking: 0,
  note: status === "blocked" ? "challenged" : null,
  auditId: status === "measured" ? "audit_x" : null,
});

const snapshot = (
  month: string,
  entries: WorldSnapshot["entries"],
): WorldSnapshot => ({
  month,
  measuredAt: `${month}-01`,
  source: "ranking",
  entries,
});

/** The published row, with the compiler told what the test already knows. */
const firstRow = (table: { entries: WorldAuditEntry[] }): WorldAuditEntry => {
  const [row] = table.entries;
  assert.ok(row, "a row was published");
  return row;
};

describe("the monthly comparison", () => {
  it("turns two measured months into a movement", () => {
    const table = buildTable([
      snapshot("2026-10", [entry("a.com", 50)]),
      snapshot("2026-11", [entry("a.com", 57)]),
    ]);
    assert.equal(table.previousMonth, "2026-10");
    const row = firstRow(table);
    assert.equal(row.previousScore, 50);
    assert.equal(deltaOf(row.score, row.previousScore), 7);
  });

  it("says nothing rather than zero when the previous crawl was blocked", () => {
    const table = buildTable([
      snapshot("2026-10", [entry("a.com", null, "blocked")]),
      snapshot("2026-11", [entry("a.com", 57)]),
    ]);
    const row = firstRow(table);
    assert.equal(row.previousScore, null);
    assert.equal(deltaOf(57, row.previousScore), null);
  });

  it("prints no movement for the first month, because there is none", () => {
    const table = buildTable([snapshot("2026-11", [entry("a.com", 57)])]);
    assert.equal(table.previousMonth, null);
    assert.equal(firstRow(table).previousScore, null);
    const module = renderModule([snapshot("2026-11", [entry("a.com", 57)])]);
    assert.match(module, /WORLD_AUDIT_PREVIOUS_MONTH: string \| null = null/);
    assert.match(module, /first month/);
  });

  it("compares against the newest earlier month, not the oldest file", () => {
    const table = buildTable([
      snapshot("2026-09", [entry("a.com", 10)]),
      snapshot("2026-11", [entry("a.com", 30)]),
      snapshot("2026-10", [entry("a.com", 20)]),
    ]);
    assert.equal(table.month, "2026-11");
    assert.equal(table.previousMonth, "2026-10");
    assert.equal(firstRow(table).previousScore, 20);
  });

  it("renders the figures into the module the page imports", () => {
    const module = renderModule([
      snapshot("2026-10", [entry("a.com", 50)]),
      snapshot("2026-11", [entry("a.com", 57)]),
    ]);
    assert.match(module, /export const WORLD_AUDIT_MONTH = "2026-11"/);
    assert.match(module, /"previousScore": 50/);
    assert.match(module, /export const GLOBAL_TOP10: WorldAuditEntry\[\]/);
  });

  it("names the month in UTC, so a run near midnight is not early", () => {
    assert.equal(monthOf(new Date("2026-12-01T00:00:00Z")), "2026-12");
    assert.equal(monthOf(new Date("2026-01-31T23:59:59Z")), "2026-01");
  });
});
