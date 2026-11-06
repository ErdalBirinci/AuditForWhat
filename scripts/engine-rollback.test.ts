import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  healthVerdict,
  parseReleases,
  rollbackTarget,
  type FlyRelease,
} from "./engine-rollback.js";

/**
 * The rollback runs in the one minute nobody is watching: a deploy has just
 * gone red in production and the job is deciding what to put back. A mistake
 * here is not a failed check, it is the wrong image on the live engine — so the
 * two decisions are pinned down here rather than checked by reading the YAML.
 */

/** What `flyctl releases --json` actually answers, trimmed to four entries. */
const fromFlyctl = [
  {
    Version: 19,
    Status: "failed",
    Description: "Deploy image",
    ImageRef: "registry.fly.io/codeforwhat-engine:deployment-bad",
    CreatedAt: "2026-11-06T12:00:00Z",
  },
  {
    Version: 18,
    Status: "complete",
    Description: "Deploy image",
    ImageRef: "registry.fly.io/codeforwhat-engine:deployment-good",
    CreatedAt: "2026-11-06T10:30:04Z",
  },
  {
    Version: 17,
    Status: "complete",
    Description: "Deploy image",
    ImageRef: "registry.fly.io/codeforwhat-engine:deployment-older",
    CreatedAt: "2026-11-05T21:10:00Z",
  },
  {
    Version: 16,
    Status: "complete",
    Description: "Scale",
    ImageRef: "",
    CreatedAt: "2026-11-05T09:00:00Z",
  },
];

describe("parseReleases", () => {
  it("keeps flyctl's capitalised fields and orders newest first", () => {
    const releases = parseReleases(fromFlyctl);
    assert.deepEqual(
      releases.map((release) => release.version),
      [19, 18, 17, 16],
    );
    assert.equal(releases[1].status, "complete");
    assert.equal(
      releases[1].image,
      "registry.fly.io/codeforwhat-engine:deployment-good",
    );
  });

  it("answers an empty list for a document that is not a list", () => {
    for (const payload of [null, undefined, {}, "releases", 42]) {
      assert.deepEqual(parseReleases(payload), []);
    }
  });

  it("drops entries no deploy could put back", () => {
    const releases = parseReleases([
      null,
      "17",
      { Status: "complete", ImageRef: "x" }, // no version
      { Version: 0, Status: "complete", ImageRef: "x" },
      { Version: "not a number", Status: "complete", ImageRef: "x" },
      { Version: 12, Status: "complete", ImageRef: "kept" },
    ]);
    assert.deepEqual(
      releases.map((release) => release.version),
      [12],
    );
  });
});

describe("rollbackTarget", () => {
  const releases = parseReleases(fromFlyctl);

  it("picks the newest complete release that has an image", () => {
    const target = rollbackTarget(releases);
    assert.ok(target);
    assert.equal(target.version, 18);
    assert.match(target.image, /deployment-good$/);
  });

  it("skips a release that never completed, however recent", () => {
    // Release 19 is the deploy that just went red. Rolling "back" to it would
    // put the failing image straight back on the machine.
    const target = rollbackTarget(releases, 19);
    assert.ok(target);
    assert.equal(target.version, 18);
  });

  it("is null when nothing can be put back", () => {
    assert.equal(rollbackTarget([]), null);
    assert.equal(
      rollbackTarget([
        { version: 19, status: "failed", image: "bad", description: "" },
        { version: 18, status: "complete", image: "", description: "scale" },
      ]),
      null,
    );
  });

  it("does not depend on the order it was handed", () => {
    const shuffled: FlyRelease[] = [...releases].reverse();
    assert.equal(rollbackTarget(shuffled)?.version, 18);
  });
});

describe("healthVerdict", () => {
  it("accepts a host that answers the stamp the previous release shipped", () => {
    assert.equal(
      healthVerdict({ ok: true, rules: "41d720b2e76a" }, "41d720b2e76a"),
      null,
    );
  });

  it("refuses a host still answering with the bad release's stamp", () => {
    const problem = healthVerdict(
      { ok: true, rules: "ffffffffffff" },
      "41d720b2e76a",
    );
    assert.ok(problem);
    assert.match(problem, /ffffffffffff/);
    assert.match(problem, /41d720b2e76a/);
  });

  it("refuses a host that is not ok, whatever it stamps", () => {
    const problem = healthVerdict(
      { ok: false, rules: "41d720b2e76a" },
      "41d720b2e76a",
    );
    assert.ok(problem);
    assert.match(problem, /ok: true/);
  });

  it("refuses an answer that is not a JSON object", () => {
    for (const payload of [null, "Cannot GET /", []]) {
      assert.ok(healthVerdict(payload, "41d720b2e76a"));
    }
  });

  it("does not demand a stamp the previous release never wrote", () => {
    // The engine only recently started reporting `rules`. A rollback to an
    // image from before that field exists is still a successful rollback, so
    // an empty expectation asks only that the host is answering.
    assert.equal(healthVerdict({ ok: true }, ""), null);
    assert.equal(healthVerdict({ ok: true, rules: "41d720b2e76a" }, ""), null);
    // ...and it is still not a free pass for a host that is not answering.
    assert.ok(healthVerdict({ ok: false }, ""));
  });
});
