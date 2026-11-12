import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The trim alert is the only thing that says the ledger's history has started
 * shrinking, and nothing type-checks a workflow: a step wired to the wrong
 * state, a missing output or a lost `ALERT_ONCE` fails by staying silent, which
 * is indistinguishable from a ledger that has never needed a trim. So the wiring
 * is asserted here rather than trusted, the way the deploy workflow's is.
 */
/* Read without its line endings: the file is checked out with CRLF on Windows
   and LF in CI, and every assertion below is about what the workflow says, not
   about which newline the checkout happened to produce. */
const workflow = readFileSync(
  ".github/workflows/credit-ledger-watch.yml",
  "utf8",
)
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

describe("credit ledger watch workflow", () => {
  it("asks the engine the one question the ledger can answer", () => {
    assert.match(workflow, /\/api\/health/);
    assert.match(workflow, /credits\.trimmed/);
    assert.match(workflow, /credits\.entries/);
  });

  it("files the alert once, not every night the fact holds", () => {
    assert.match(workflow, /ALERT_ONCE: "1"/);
    assert.match(workflow, /ALERT_STATE: failed/);
    assert.match(workflow, /ALERT_SCOPE: credit ledger\n/);
    assert.ok(
      at("ALERT_ONCE") < at("run: npm run alert:live"),
      "the once-only flag must reach the step that files the issue",
    );
  });

  it("closes the alert when the cap has never deleted", () => {
    assert.match(workflow, /ALERT_STATE: recovered/);
    assert.match(workflow, /trimmed == '0'/);
  });

  it("does not read a missing number as zero", () => {
    assert.match(
      workflow,
      /answered without a credit ledger/,
      "an engine without the ledger block must not pass as a clean ledger",
    );
  });

  it("records why it no longer runs daily, and still runs by hand", () => {
    // The 05:35 slot sat after the check that owns a dead host; both are one
    // commit back in history until Actions can start a job. The file says so,
    // rather than leaving a check that never ran looking like a clean night.
    assert.match(workflow, /workflow_dispatch:/);
    assert.doesNotMatch(workflow, /^s{2}schedule:/m);
    assert.match(workflow, /Cron removed on 2026-11-10/);
  });
});
