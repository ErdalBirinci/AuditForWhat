import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEMO_RESULT_SWEEP_MS,
  DEMO_RESULT_TTL_MS,
  DemoResultRegistry,
} from "./demoResults.js";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("DemoResultRegistry", () => {
  it("serves an id within the ttl and removes it once expired", () => {
    const registry = new DemoResultRegistry();
    registry.set("audit_a", 1_000);

    assert.equal(
      registry.has("audit_a", 1_000 + DEMO_RESULT_TTL_MS),
      true,
      "the boundary timestamp is still inside the ttl",
    );
    assert.equal(registry.has("audit_a", 1_001 + DEMO_RESULT_TTL_MS), false);
    assert.equal(registry.size, 0, "an expired lookup removes the entry");
    assert.equal(registry.has("audit_unknown", 1_000), false);
  });

  it("prunes every expired entry and keeps live ones", () => {
    const registry = new DemoResultRegistry({ ttlMs: 100 });
    registry.set("live", 1_150);
    registry.set("edge", 1_100);
    registry.set("old", 1_000);

    assert.equal(registry.size, 3);
    assert.equal(registry.prune(1_201), 2);
    assert.equal(registry.size, 1);
    assert.equal(registry.has("live", 1_201), true);
    assert.ok(DEMO_RESULT_SWEEP_MS > 0);
  });

  it("drops expired entries when a new id is added", () => {
    const registry = new DemoResultRegistry({ ttlMs: 100 });
    registry.set("old", 1_000);
    registry.set("new", 1_150);

    assert.equal(registry.size, 1);
    assert.equal(registry.has("new", 1_150), true);
  });

  it("removes expired ids on its timer without a lookup or save", async () => {
    const registry = new DemoResultRegistry({ ttlMs: 20, sweepIntervalMs: 5 });
    const stop = registry.startSweeping();
    try {
      registry.set("audit_abandoned");
      await delay(60);
      assert.equal(registry.size, 0);
    } finally {
      stop();
    }
  });
});
