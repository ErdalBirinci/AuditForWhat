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
const workflow = readFileSync(".github/workflows/engine-deploy.yml", "utf8")
  .split(String.fromCharCode(13, 10))
  .join(String.fromCharCode(10));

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
    // refused went to the job log and never into the file the alert quotes.
    const guard = workflow.slice(
      workflow.indexOf('echo "audits running or queued:'),
      workflow.indexOf("      - name: Install flyctl"),
    );
    assert.ok(guard.includes("audits running or queued: ${busy}"));
    assert.ok(
      guard.split("tee -a").length - 1 >= 2,
      "both guard lines must reach the alert log",
    );
  });

  it("mints a share link before the deploy and reopens it after", () => {
    assert.match(workflow, /^\s+id: share$/m);
    assert.ok(
      at("      - name: Mint a share link before the deploy") <
        at("      - name: Deploy\n"),
      "the share link must exist before the deploy restarts the engine",
    );
    assert.ok(
      at("      - name: Deploy\n") <
        at("VERIFY_SHARE_TOKEN: ${{ steps.share.outputs.token }}"),
      "the post-deploy live check must test the link minted before the deploy",
    );
    assert.match(workflow, /\/api\/audits\/\$\{audit_id\}\/share/);
    assert.match(workflow, /::add-mask::\$\{token\}/);
  });

  it("keeps the rollback target resolved before the deploy replaces it", () => {
    assert.match(workflow, /^\s+id: previous$/m);
    assert.ok(
      at("      - name: Remember the release that is serving now") <
        at("      - name: Deploy\n"),
      "the previous release must be recorded before the deploy",
    );
  });

  it("never touches the app's secrets, so an extra token survives a deploy", () => {
    // SA_API_TOKENS holds the tokens of the console's extra passphrases. A
    // deploy that also wrote or unset secrets would revoke a passphrase as a
    // side effect of shipping code, and the first sign of it would be an
    // operator locked out of the API. This workflow only runs flyctl deploy.
    assert.equal(
      workflow.includes("flyctl secrets"),
      false,
      "the deploy workflow must not set or unset app secrets",
    );
  });
});
