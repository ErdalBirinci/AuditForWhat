import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAbort } from "./pdf";

/**
 * Regression tests for the outcome the export reports, which used to be the
 * whole problem: a blob was handed to a download attribute and the interface
 * printed "if your browser blocked the download, take it here" whether or not
 * anything had arrived.
 *
 * These cover the decision function rather than the download itself, because
 * that is where the logic lives. `saveBlob` needs a real browser (an anchor,
 * a File System Access API, user activation) and the guard is the only part of
 * it that can be wrong on its own.
 */
describe("isAbort", () => {
  it("recognises the DOMException a real browser throws on cancel", () => {
    const err = new DOMException("The user aborted a request.", "AbortError");
    assert.equal(isAbort(err), true);
  });

  it("accepts an abort wrapped as a plain Error", () => {
    // A polyfilled File System Access API, or a wrapper library, hands back a
    // plain object. Requiring DOMException here would let a cancellation
    // through as a genuine failure — and that failure path falls back to an
    // anchor download, i.e. the operator backs out and downloads anyway.
    const err = new Error("cancelled");
    err.name = "AbortError";
    assert.equal(isAbort(err), true);
  });

  it("rejects unrelated failures so they still reach the fallback", () => {
    // A real failure — permission denied, quota, an unmounted filesystem —
    // must fall through to the anchor path, or the operator loses the file
    // they asked for. Only the abort is silent.
    assert.equal(isAbort(new Error("NotAllowedError: permission denied")), false);
    assert.equal(isAbort(new DOMException("denied", "NotAllowedError")), false);
    assert.equal(isAbort(new TypeError("undefined is not a function")), false);
  });

  it("does not treat a non-error as an abort", () => {
    assert.equal(isAbort(undefined), false);
    assert.equal(isAbort(null), false);
    assert.equal(isAbort("AbortError"), false);
  });
});
