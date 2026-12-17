import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bounded } from "./orchestrator.js";

/*
 * The ceiling on a browser-bound measurement.
 *
 * glia.com was the failure this exists for: on the deployed engine the audit
 * went silent after the scripts phase and the response proxy closed the stream
 * ~200 seconds later, which the screen could only report as "network error".
 * Every protocol call inside the consent probe has its own timeout; a renderer
 * that stops answering spends them one after another, and the phase as a whole
 * had none.
 *
 * The contract is narrow on purpose: a value when the measurement finished, and
 * null — with a line saying so — when it did not. Never a throw, because an
 * audit that cannot measure one thing must still produce a report.
 */
describe("bounded", () => {
  it("passes a measurement through untouched", async () => {
    const value = await bounded(
      Promise.resolve(41),
      5_000,
      "The consent probe",
      () => undefined,
    );
    assert.equal(value, 41);
  });

  it("gives up on a step that never settles, inside its ceiling", async () => {
    const notes: string[] = [];
    const started = Date.now();
    const value = await bounded(
      new Promise<never>(() => undefined),
      40,
      "The consent probe",
      (level, message) => notes.push(`${level}: ${message}`),
    );
    assert.equal(value, null);
    assert.ok(Date.now() - started < 1_000, "the ceiling is the ceiling");
    assert.match(notes[0] ?? "", /consent probe/i);
    assert.match(notes[0] ?? "", /not measured/i);
  });

  it("tells the step to stop when its ceiling is reached", async () => {
    let stopped = false;
    const value = await bounded(
      new Promise<never>(() => undefined),
      30,
      "The consent probe",
      () => undefined,
      () => {
        stopped = true;
      },
    );
    assert.equal(value, null);
    assert.equal(stopped, true);
  });

  it("turns a failed step into an absence instead of a dead audit", async () => {
    const notes: string[] = [];
    const value = await bounded(
      Promise.reject(new Error("browser died")),
      5_000,
      "The accessibility scan",
      (_level, message) => notes.push(message),
    );
    assert.equal(value, null);
    assert.match(notes[0] ?? "", /browser died/);
    assert.match(notes[0] ?? "", /not measured/i);
  });
});
