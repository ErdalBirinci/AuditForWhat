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
const workflow = readFileSync(".github/workflows/live-audit.yml", "utf8")
  .split(String.fromCharCode(13, 10))
  .join(String.fromCharCode(10));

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

  it("still runs after every engine deploy, and says why its cron is gone", () => {
    // The Monday 04:40 slot is one commit back in history: until Actions can
    // start a job, the file states the removal instead of leaving a check that
    // never ran looking like one that passed. The chain after a deploy stays,
    // because a manual deploy can still succeed.
    assert.match(workflow, /workflows: \["Deploy the engine"\]/);
    assert.match(workflow, /workflow_dispatch:/);
    assert.doesNotMatch(workflow, /^s{2}schedule:/m);
    assert.match(workflow, /Cron removed on 2026-11-10/);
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

  it("keeps exactly one automatic chain, and no second crawl path", () => {
    // With the cron removed, the deploy chain is the only automatic trigger
    // left. A second "workflows:" entry (a probe, a debugging aid) would be a
    // second crawl nobody meant to keep, and it would not show up as a red run.
    const chains = workflow
      .split(String.fromCharCode(10))
      .map((line) => line.trim())
      .filter((line) => line.startsWith("workflows:"))
      .map((line) => line.replace(/^workflows:\s*/, ""));
    assert.deepEqual(chains, ['["Deploy the engine"]']);
  });
});
