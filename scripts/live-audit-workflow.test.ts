import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The weekly audit's floor is a repository variable, and the workflow has two
 * ways to stop that from being true: a dispatch default that is never empty
 * (so `inputs.min_score` is always set and the variable is never read), and a
 * fallback that hides a missing variable instead of failing. Both were real
 * here, so both are pinned.
 */
const workflow = readFileSync(".github/workflows/live-audit.yml", "utf8");

describe("live audit workflow", () => {
  it("reads the floor from the repository variable, not from a dispatch default", () => {
    assert.match(
      workflow,
      /LIVE_AUDIT_MIN_SCORE: \$\{\{ github\.event\.inputs\.min_score \|\| vars\.LIVE_AUDIT_MIN_SCORE \|\| '70' \}\}/,
    );
    // An empty dispatch default is what lets the variable win on a manual run.
    assert.match(workflow, /default: ""/);
    assert.doesNotMatch(workflow, /default: "70"/);
  });

  it("still runs on a schedule, and after every engine deploy", () => {
    assert.match(workflow, /- cron: "40 4 \* \* 1"/);
    assert.match(workflow, /workflows: \["Deploy the engine"\]/);
  });

  it("alerts through the shared path, under its own scope", () => {
    assert.match(workflow, /npm run alert:live/);
    assert.match(workflow, /ALERT_STATE: failed/);
    assert.match(workflow, /ALERT_STATE: recovered/);
    assert.match(workflow, /ALERT_SCOPE: live audit/);
  });

  it("never cancels an audit that is already running", () => {
    // A cancelled run is a check that never reported: the crawl is thrown away
    // and no alarm is raised, which reads exactly like a healthy week.
    assert.match(workflow, /cancel-in-progress: false/);
  });

  it("keeps exactly one weekly trigger, on Monday morning", () => {
    // Monday 04:40 UTC. A cron that names another weekday is a silent gap, and
    // a second cron left behind (a probe, a debugging aid) is a second crawl
    // nobody meant to keep - neither shows up as a red run.
    const crons = workflow
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("- cron:"))
      .map((line) => line.split('"')[1]);
    assert.deepEqual(crons, ["40 4 * * 1"]);
  });
});
