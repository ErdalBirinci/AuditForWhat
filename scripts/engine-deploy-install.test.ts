import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The deploy's own tools are the one part of a release nobody tests, and they
 * fail the way this workflow failed on 2026-11-08: GitHub's release CDN answered
 * 504 four times, `curl --fail --retry 3` ran out, and the job went red before
 * `flyctl` had deployed anything. A release that never started is not a broken
 * release, so the download retries with backoff and the alert only fires when
 * the CDN has been given a minute to answer.
 */
const workflow = readFileSync(".github/workflows/engine-deploy.yml", "utf8");

describe("the deploy's tool install", () => {
  it("retries the flyctl download instead of giving up on a 504", () => {
    assert.match(
      workflow,
      /until curl -sSL --fail --retry 2 --retry-all-errors/,
      "the flyctl download is a single attempt again",
    );
    assert.match(workflow, /attempt=1/);
    assert.match(workflow, /sleep "\$\{wait_seconds\}"/);
  });

  it("proves the binary before the deploy uses it", () => {
    assert.match(workflow, /"\$\{HOME\}\/bin\/flyctl" version/);
  });

  it("says plainly that nothing was deployed when the CDN never answers", () => {
    assert.match(workflow, /The release was not attempted/);
  });
});
