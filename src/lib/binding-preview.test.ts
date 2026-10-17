import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bindingPreview } from "./binding-preview.js";

const ids = (preview: {
  binding: { id: string }[];
  excluded: { id: string }[];
}) => [...preview.binding, ...preview.excluded].map((f) => f.id);

describe("bindingPreview", () => {
  it("binds the hosting region's own instruments and the served regions'", () => {
    const preview = bindingPreview({ hosting: "US", served: ["EU"] });
    const bindingIds = preview.binding.map((f) => f.id);
    // Hosting in the US pulls the US family in...
    assert.ok(bindingIds.includes("ccpa"));
    // ...and offering in the Union pulls GDPR in as audience.
    assert.ok(bindingIds.includes("gdpr"));
  });

  it("leaves instruments with no signal in the cross-reference list", () => {
    const preview = bindingPreview({ hosting: "US", served: ["EU"] });
    const excludedIds = preview.excluded.map((f) => f.id);
    assert.ok(excludedIds.includes("kvkk"));
    assert.ok(excludedIds.includes("lgpd"));
    assert.ok(excludedIds.includes("ndpa"));
  });

  it("binds KVKK when the service is hosted in Türkiye, whatever the audience", () => {
    const preview = bindingPreview({ hosting: "TR", served: [] });
    assert.ok(preview.binding.map((f) => f.id).includes("kvkk"));
  });

  it("binds LGPD when Brazil is served, whatever the hosting", () => {
    const preview = bindingPreview({ hosting: "US", served: ["BR"] });
    assert.ok(preview.binding.map((f) => f.id).includes("lgpd"));
  });

  it("accounts for every instrument exactly once", () => {
    const preview = bindingPreview({ hosting: "DE", served: ["EU", "UK"] });
    const all = ids(preview);
    assert.equal(all.length, 35);
    assert.equal(new Set(all).size, 35);
  });

  it("binds nothing beyond the hosting region when nowhere is served", () => {
    const preview = bindingPreview({ hosting: "CH", served: [] });
    const bindingIds = preview.binding.map((f) => f.id);
    assert.ok(bindingIds.includes("fadp"));
    assert.ok(!bindingIds.includes("gdpr"));
    assert.ok(!bindingIds.includes("ccpa"));
  });
});
