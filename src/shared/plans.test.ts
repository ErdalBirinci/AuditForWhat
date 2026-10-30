import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLANS, PLAN_IDS, formatPrice, planById } from "./plans";

/**
 * The price list is read by three surfaces that must not disagree: the page,
 * the checkout session and the receipt. These are the rules that keep them
 * pointing at the same object.
 */
describe("the price list", () => {
  it("has one entry per id, and the ids agree with the map", () => {
    assert.deepEqual(Object.keys(PLANS).sort(), [...PLAN_IDS].sort());
    for (const id of PLAN_IDS) assert.equal(PLANS[id].id, id);
  });

  it("sells one thing once and two things monthly", () => {
    assert.equal(PLANS.single.interval, null);
    assert.equal(PLANS.monitoring.interval, "month");
    assert.equal(PLANS.agency.interval, "month");
  });

  it("prices the agency plan for ten sites", () => {
    assert.equal(PLANS.agency.sites, 10);
    assert.equal(PLANS.agency.whiteLabel, true);
  });

  it("falls back to the single audit for a missing or unknown plan", () => {
    // A cached page in front of a newer deployment posts no plan at all, and a
    // refused purchase is worse than a defaulted one.
    assert.equal(planById(undefined).id, "single");
    assert.equal(planById("").id, "single");
    assert.equal(planById("gold").id, "single");
    assert.equal(planById(42).id, "single");
    assert.equal(planById("agency").id, "agency");
  });

  it("formats cents the way the page prints them", () => {
    assert.equal(formatPrice(2999), "29,99");
    assert.equal(formatPrice(19900), "199,00");
    assert.equal(formatPrice(3900), "39,00");
  });
});
