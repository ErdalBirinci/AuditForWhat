import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The watchdog is only worth having if it cannot go quiet in the ways a check
 * goes quiet: no schedule of its own, no permission to look, an alarm filed
 * under somebody else's scope, or an alarm that names no evidence.
 */
const workflow = readFileSync(".github/workflows/watchdog.yml", "utf8")
  .split(String.fromCharCode(13, 10))
  .join(String.fromCharCode(10));

describe("weekly audit watchdog workflow", () => {
  it("records why it no longer asks on its own, and still runs by hand", () => {
    // The daily 06:10 slot is one commit back in history: a watchdog cannot ask
    // anything while a job cannot start. The file states the removal, so
    // restoring the cron is a deliberate step rather than a forgotten one.
    assert.match(workflow, /workflow_dispatch:/);
    assert.doesNotMatch(workflow, /^s{2}schedule:/m);
    assert.match(workflow, /Cron removed on 2026-11-10/);
  });

  it("can read the actions API it questions", () => {
    // Without `actions: read` the run list answers 403, and a 403 read as
    // silence would be the watchdog failing to look while reporting calm.
    assert.match(workflow, /actions: read/);
  });

  it("files under its own scope, so the audit's alarm cannot close this one", () => {
    assert.match(workflow, /ALERT_SCOPE: weekly audit/);
    assert.match(workflow, /ALERT_STATE: failed/);
    assert.match(workflow, /ALERT_STATE: recovered/);
    assert.match(workflow, /npm run alert:live/);
  });

  it("asks about the weekly audit, eight days back, by default", () => {
    assert.match(workflow, /WATCHDOG_WORKFLOW: .*live-audit\.yml/);
    assert.match(workflow, /WATCHDOG_WINDOW_DAYS: .*'8'/);
  });

  it("hands the alarm the line that says which week is missing", () => {
    // The empty alarm body in issue #19 was this exact gap: the reason lived
    // only in a job log the issue did not link to.
    assert.match(workflow, /tee "\$\{RUNNER_TEMP\}\/watchdog\.log"/);
    assert.match(
      workflow,
      /ALERT_DETAIL_FILE: \$\{\{ runner\.temp \}\}\/watchdog\.log/,
    );
  });

  it("never cancels a watchdog run that is already asking", () => {
    // A cancelled run reports nothing; the next day's run is a day away.
    assert.match(workflow, /cancel-in-progress: false/);
  });
});
