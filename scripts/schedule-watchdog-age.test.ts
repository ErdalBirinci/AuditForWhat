import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateSchedule, type ScheduleRun } from "./schedule-watchdog.js";

/**
 * An alarm about a cron that is not due yet.
 *
 * Issue #21 was that alarm: the weekly audit was added on a Friday, its first
 * scheduled firing was the following Monday, and the watchdog — which demands a
 * `schedule` run inside the last eight days — asked on the Saturday and found
 * none. The workflow was 1.4 days old at that point. An alarm that fires on a
 * healthy schedule is the way the next real silence gets ignored, so the window
 * now starts no earlier than the workflow file itself, and a file younger than
 * the window is not overdue.
 */

const now = new Date("2026-11-07T18:39:00Z");
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

const scheduled = (createdAt: string): ScheduleRun => ({
  databaseId: 1,
  event: "schedule",
  createdAt,
  conclusion: "success",
});

describe("a workflow younger than the window", () => {
  it("is not overdue, and says why", () => {
    const verdict = evaluateSchedule([], {
      now,
      workflow: "live-audit.yml",
      workflowSince: daysAgo(1.4),
    });
    assert.equal(verdict.ok, true);
    assert.ok(
      verdict.said.some((line) => /no scheduled run is overdue yet/.test(line)),
      verdict.said.join("\n"),
    );
    assert.ok(
      verdict.said.some((line) =>
        /the workflow file is 33.6 hours old/.test(line),
      ),
      verdict.said.join("\n"),
    );
  });

  it("does not count a run that predates the file as evidence", () => {
    const verdict = evaluateSchedule([scheduled(daysAgo(6))], {
      now,
      workflow: "live-audit.yml",
      workflowSince: daysAgo(1.4),
    });
    assert.equal(
      verdict.newest,
      null,
      "a run from before the workflow existed was read as its firing",
    );
    assert.equal(verdict.ok, true);
  });

  it("counts a run that landed after the file appeared", () => {
    const verdict = evaluateSchedule([scheduled(daysAgo(0.5))], {
      now,
      workflow: "live-audit.yml",
      workflowSince: daysAgo(1.4),
    });
    assert.equal(verdict.ok, true);
    assert.ok(
      verdict.said.some((line) => /fired, last 12\.0 hours ago/.test(line)),
    );
  });
});

describe("a workflow older than the window", () => {
  it("still fails when nothing has fired", () => {
    const verdict = evaluateSchedule([], {
      now,
      workflow: "live-audit.yml",
      workflowSince: daysAgo(20),
    });
    assert.equal(verdict.ok, false);
    assert.ok(
      verdict.said.some((line) =>
        /has not run on schedule in 8 days/.test(line),
      ),
    );
  });

  it("keeps the old behaviour when the age is unknown", () => {
    const verdict = evaluateSchedule([], { now });
    assert.equal(verdict.ok, false);
  });
});
