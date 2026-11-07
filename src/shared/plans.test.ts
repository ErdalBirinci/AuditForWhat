import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLANS, PLAN_IDS, formatPrice, planById } from "./plans";

/**
 * The price list is read by three surfaces that must not disagree: the page,
 * the checkout session and the receipt. These are the rules that keep them
 * pointing at the same object — and the fact that what they sell is credits.
 */
describe("the credit catalogue", () => {
  it("has one entry per id, and the ids agree with the map", () => {
    assert.deepEqual(Object.keys(PLANS).sort(), [...PLAN_IDS].sort());
    for (const id of PLAN_IDS) assert.equal(PLANS[id].id, id);
  });

  it("prices the three packs as advertised: 29.99, 125 and 240 euro", () => {
    assert.equal(PLANS.credit1.priceCents, 2999);
    assert.equal(PLANS.credit5.priceCents, 12500);
    assert.equal(PLANS.credit10.priceCents, 24000);
    assert.equal(formatPrice(PLANS.credit5.priceCents), "125,00");
    assert.equal(formatPrice(PLANS.credit10.priceCents), "240,00");
  });

  it("sells one audit per credit", () => {
    assert.equal(PLANS.credit1.credits, 1);
    assert.equal(PLANS.credit5.credits, 5);
    assert.equal(PLANS.credit10.credits, 10);
  });

  it("sells no subscription at all", () => {
    for (const id of PLAN_IDS) {
      assert.equal("interval" in PLANS[id], false);
      assert.equal("sites" in PLANS[id], false);
    }
  });

  it("falls back to one credit for a missing, unknown or retired pack", () => {
    // A cached page posts no plan at all, or the name of a plan this shop no
    // longer sells, and a refused purchase is worse than a defaulted one.
    assert.equal(planById(undefined).id, "credit1");
    assert.equal(planById("").id, "credit1");
    assert.equal(planById("gold").id, "credit1");
    assert.equal(planById(42).id, "credit1");
    assert.equal(planById("single").id, "credit1");
    assert.equal(planById("monitoring").id, "credit1");
    assert.equal(planById("credit10").id, "credit10");
  });

  it("formats cents the way the page prints them", () => {
    assert.equal(formatPrice(2999), "29,99");
    assert.equal(formatPrice(12500), "125,00");
    assert.equal(formatPrice(24000), "240,00");
  });
});
