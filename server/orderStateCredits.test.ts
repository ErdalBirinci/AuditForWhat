import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The credit fact as it arrives from a webhook.
 *
 * A serverless webhook in front of the engine has to describe the order in a
 * payload the engine can check, so this follows the same rule as the other two
 * order facts: anything that is not a complete, plausible credit record is
 * refused rather than trusted. The apply path is then checked end to end, since
 * a parser that accepts a shape the ledger cannot record is a paid pack with no
 * balance.
 *
 * Environment and file are set before the dynamic import, because both modules
 * read them at load: the same order the order-language tests use.
 */

const root = mkdtempSync(join(tmpdir(), "order-credits-"));
process.env.SA_PERSIST = "1";
process.env.SA_CREDITS_FILE = join(root, "credits.json");
process.env.SA_ORDER_LANGUAGES_FILE = join(root, "orders.json");
process.env.SA_SCHEDULES_FILE = join(root, "schedules.json");
const { applyOrderStateLocally, parseOrderState } =
  await import("./orderState.js");
const { balanceOf } = await import("./credits.js");

describe("a credit record from the webhook", () => {
  it("accepts a complete record and refuses a partial one", () => {
    const good = parseOrderState({
      kind: "credits",
      sessionId: "cs_live_1",
      email: "buyer@example.com",
      credits: 5,
      site: "https://shop.example.com/",
    });
    assert.deepEqual(good, {
      kind: "credits",
      sessionId: "cs_live_1",
      email: "buyer@example.com",
      credits: 5,
      site: "https://shop.example.com/",
    });

    assert.equal(
      parseOrderState({
        kind: "credits",
        sessionId: "",
        email: "a@b.co",
        credits: 5,
        site: "",
      }),
      null,
      "a record with no session id cannot be made idempotent",
    );
    assert.equal(
      parseOrderState({
        kind: "credits",
        sessionId: "cs",
        email: "not-an-address",
        credits: 5,
        site: "",
      }),
      null,
    );
    assert.equal(
      parseOrderState({
        kind: "credits",
        sessionId: "cs",
        email: "a@b.co",
        credits: 0,
        site: "",
      }),
      null,
    );
    assert.equal(
      parseOrderState({
        kind: "credits",
        sessionId: "cs",
        email: "a@b.co",
        credits: 2.5,
        site: "",
      }),
      null,
    );
    assert.equal(
      parseOrderState({
        kind: "credits",
        sessionId: "cs",
        email: "a@b.co",
        credits: 5,
      }),
      null,
    );
  });

  it("moves the balance when the record is applied here", async () => {
    applyOrderStateLocally({
      kind: "credits",
      sessionId: "cs_live_2",
      email: "buyer@example.com",
      credits: 10,
      site: "https://shop.example.com/",
    });
    await Promise.resolve();
    assert.equal(balanceOf("buyer@example.com"), 9);
  });
});
