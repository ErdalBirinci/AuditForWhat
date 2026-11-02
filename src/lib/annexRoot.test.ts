import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { printedRootMatches } from "./annexRoot.js";

const ROOT = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2";

/*
 * The comparison a reader makes between paper and screen. Three answers, and
 * the difference between the last two matters: "does not match" is a finding
 * about the dossier, "could not compare" is a note about the input, and a page
 * that conflates them accuses a record over a typo.
 */
describe("printedRootMatches", () => {
  it("matches the full root, a printed prefix, and either letter case", () => {
    assert.equal(printedRootMatches(ROOT, ROOT), true);
    assert.equal(printedRootMatches(ROOT.slice(0, 16), ROOT), true);
    assert.equal(
      printedRootMatches(ROOT.slice(0, 16).toUpperCase(), ROOT),
      true,
    );
  });

  it("ignores what copying the root off a page brings with it", () => {
    assert.equal(printedRootMatches("  a1b2c3d4e5f6a7b8…  ", ROOT), true);
    assert.equal(printedRootMatches("a1b2c3d4 e5f6a7b8", ROOT), true);
  });

  it("says so when the printed root is a different one", () => {
    assert.equal(printedRootMatches("f".repeat(16), ROOT), false);
    assert.equal(printedRootMatches("a1b2c3d4e5f6a7b9", ROOT), false);
  });

  it("refuses to compare a fragment too short, or nothing at all", () => {
    assert.equal(printedRootMatches("a1b2", ROOT), null);
    assert.equal(printedRootMatches("", ROOT), null);
    assert.equal(printedRootMatches(null, ROOT), null);
    assert.equal(printedRootMatches(ROOT, null), null);
  });

  it("does not blame the record for a paste that is not a root", () => {
    assert.equal(printedRootMatches(`${ROOT}${ROOT}`, ROOT), null);
    assert.equal(printedRootMatches("audit_a3352fbf", ROOT), null);
    assert.equal(printedRootMatches("a1b2c3d4e5f6a7b8", "not-a-root"), null);
  });
});
