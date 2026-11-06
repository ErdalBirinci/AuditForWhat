import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The deploy workflow is the one place where a broken audit is allowed to fail
 * a deploy — and, through the rollback step, to undo one. Nothing type-checks
 * it, and the way it goes wrong is silent: an audit step that runs but is not
 * wired to the rollback turns a broken deploy green, and a rollback that fires
 * on the wrong failure replaces a working release for no reason. So the wiring
 * is asserted here rather than trusted.
 */
const workflow = readFileSync(".github/workflows/engine-deploy.yml", "utf8");

function at(needle: string): number {
  const index = workflow.indexOf(needle);
  assert.notEqual(
    index,
    -1,
    `the workflow no longer contains ${JSON.stringify(needle)}`,
  );
  return index;
}

describe("engine deploy workflow", () => {
  it("runs a real audit after the deploy, not only the health check", () => {
    assert.match(workflow, /^\s+id: audit$/m);
    assert.match(workflow, /npm run audit:live/);
    assert.ok(
      at("      - name: Deploy\n") < at("npm run verify:live"),
      "the deploy must run before the live check",
    );
    assert.ok(
      at("npm run verify:live") < at("npm run audit:live"),
      "the audit must run after the host has confirmed what it is running",
    );
  });

  it("authenticates that audit with a derived, masked token", () => {
    assert.match(
      workflow,
      /MPR_PASSPHRASE: \$\{\{ secrets\.MPR_PASSPHRASE \}\}/,
    );
    assert.match(workflow, /npm run --silent token:derive/);
    assert.match(workflow, /echo "::add-mask::\$\{token\}"/);
    assert.match(workflow, /SA_API_TOKEN=\$\{token\}.*GITHUB_ENV/);
  });

  it("takes the score floor from a variable, with a fallback of its own", () => {
    assert.match(
      workflow,
      /LIVE_AUDIT_MIN_SCORE: \$\{\{ vars\.LIVE_AUDIT_MIN_SCORE \|\| '70' \}\}/,
    );
  });

  it("fails the deploy on a broken audit, and rolls back on either check", () => {
    assert.match(
      workflow,
      /if: failure\(\) && \(steps\.verify\.outcome == 'failure' \|\| steps\.audit\.outcome == 'failure'\)/,
    );
    assert.ok(
      at("npm run audit:live") <
        at(
          "      - name: Put the previous release back when a live check is red",
        ),
      "the rollback must follow the audit it answers",
    );
  });

  it("gives the alert something to quote when it refuses to deploy", () => {
    // The queue guard opened an issue with an empty body once: the reason it
    // refused was printed to the job log and never into the file the alert
    // quotes, so the notification said "failed" and nothing else.
    assert.match(
      workflow,
      /::error::${busy}[sS]{0,160}tee -a "${RUNNER_TEMP}/engine.log"/,
    );
  });

  it("keeps the rollback target resolved before the deploy replaces it", () => {
    assert.match(workflow, /^\s+id: previous$/m);
    assert.ok(
      at("      - name: Remember the release that is serving now") <
        at("      - name: Deploy\n"),
      "the previous release must be recorded before the deploy",
    );
  });
});
