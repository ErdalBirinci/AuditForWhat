import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_WINDOW_DAYS,
  evaluateSchedule,
  fromApiRun,
  workflowId,
} from "./schedule-watchdog.js";

const now = new Date("2026-11-07T13:00:00.000Z");

function run(createdAt: string, event = "schedule") {
  return { databaseId: 42, event, createdAt, conclusion: "success" };
}

describe("weekly audit watchdog", () => {
  it("passes when a scheduled run lands inside the window", () => {
    const verdict = evaluateSchedule([run("2026-11-02T11:54:52Z")], { now });
    assert.equal(verdict.ok, true);
    assert.equal(verdict.newest?.databaseId, 42);
    assert.match(
      verdict.said.at(-1) ?? "",
      /^RESULT: the scheduled trigger fired/,
    );
  });

  it("fails when the last scheduled run is older than the window", () => {
    const verdict = evaluateSchedule([run("2026-10-20T05:00:00Z")], { now });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.newest, null);
    assert.match(verdict.said.at(-1) ?? "", /not run on schedule in 8 days/);
  });

  it("fails when the scheduler has never fired it", () => {
    // The state this repository was actually in: the audit had never run on
    // schedule, and nothing said so.
    const verdict = evaluateSchedule([], { now });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.ageHours, null);
  });

  it("does not count a manual or deploy-triggered run as evidence", () => {
    // Those prove the workflow runs when pushed, which was never in doubt.
    // Counting one would let a person's dispatch cover a dead cron for a week.
    const verdict = evaluateSchedule(
      [
        run("2026-11-07T09:00:00Z", "workflow_dispatch"),
        run("2026-11-07T10:00:00Z", "workflow_run"),
        run("2026-11-07T11:00:00Z", "push"),
      ],
      { now },
    );
    assert.equal(verdict.ok, false);
    assert.equal(verdict.newest, null);
  });

  it("ignores a run it cannot date instead of reading it as evidence", () => {
    const verdict = evaluateSchedule(
      [{ databaseId: 1, event: "schedule", createdAt: "not a date" }],
      { now },
    );
    assert.equal(verdict.ok, false);
  });

  it("forgives a late Monday run and not a missed week", () => {
    // 7.5 days is a run that happened (late); 8.5 days is a week that did not.
    const late = evaluateSchedule([run("2026-10-31T01:00:00Z")], { now });
    assert.equal(
      late.ok,
      true,
      "a run 7.5 days old is still inside the window",
    );
    const missed = evaluateSchedule([run("2026-10-30T01:00:00Z")], { now });
    assert.equal(missed.ok, false, "a run 8.5 days old is not");
  });

  it("defaults the window to eight days", () => {
    assert.equal(DEFAULT_WINDOW_DAYS, 8);
    assert.equal(evaluateSchedule([], { now }).windowDays, 8);
  });

  it("takes the newest scheduled run, not the first one listed", () => {
    const verdict = evaluateSchedule(
      [run("2026-10-25T05:00:00Z"), run("2026-11-06T05:00:00Z")],
      { now },
    );
    assert.equal(verdict.said[2].includes("2026-11-06"), true);
  });

  it("reads the field names the API actually sends", () => {
    // The API says created_at; this script said createdAt, which made every run
    // unreadable and every schedule look dead. The red result it produced was
    // right by accident, so the mapping is pinned rather than assumed.
    const raw = {
      id: 42361814110,
      event: "schedule",
      created_at: "2026-11-07T09:56:26Z",
      conclusion: "success",
      html_url: "https://example.invalid/run",
    };
    const verdict = evaluateSchedule([fromApiRun(raw)], { now });
    assert.equal(verdict.ok, true);
    assert.equal(verdict.newest?.databaseId, 42361814110);
    assert.match(verdict.said.at(-1) ?? "", /fired/);
  });
  it("refuses a workflow name it would have to paste into a URL path", () => {
    assert.equal(workflowId("live-audit.yml"), "live-audit.yml");
    assert.equal(workflowId("audit-gate.yml"), "audit-gate.yml");
    assert.equal(workflowId("../../etc"), "");
    assert.equal(workflowId("a b"), "");
  });
});
