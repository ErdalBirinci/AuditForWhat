import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BROWSER_RETRY_FLOOR_MS,
  createBrowserBudget,
} from "./browserBudget.js";

describe("crawl browser budget", () => {
  it("counts down from its start and stops new renders at the ceiling", () => {
    const budget = createBrowserBudget(45_000, 1_000);

    assert.equal(budget.until, 46_000);
    assert.equal(budget.remaining(1_000), 45_000);
    assert.equal(budget.canStart(1_000), true);
    assert.equal(budget.canStart(45_999), true);
    assert.equal(budget.canStart(46_000), false);
  });

  it("allows the profile retry only while enough budget remains for a render", () => {
    const budget = createBrowserBudget(45_000, 1_000);
    const ceiling = 46_000;

    assert.equal(budget.canRetry(1_000), true);
    assert.equal(budget.canRetry(ceiling - BROWSER_RETRY_FLOOR_MS - 1), true);
    assert.equal(budget.canRetry(ceiling - BROWSER_RETRY_FLOOR_MS), false);
  });

  it("does not start or retry when the budget is too small", () => {
    const small = createBrowserBudget(10_000, 5_000);
    assert.equal(small.canStart(5_000), true);
    assert.equal(small.canRetry(5_000), false);
    assert.equal(createBrowserBudget(0, 5_000).canStart(5_000), false);
  });
});
