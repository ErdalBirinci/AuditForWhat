import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { bindingPreview } from "./binding-preview.js";
import { FRAMEWORKS } from "../../server/engine/frameworks.js";

/**
 * The register this module reads is the engine's own, which means the engine's
 * module is also part of the sales page's bundle — and a browser has no
 * `node:crypto`, no `process` and no filesystem.
 *
 * This is not a style rule, it is the post-mortem of an outage: a sha256 over
 * the control table, computed while that module loaded, ran in the browser too,
 * threw `createHash is not a function`, and the published landing page rendered
 * nothing at all. The build stayed green, the type-check stayed green, and the
 * bundle check stayed green, because none of them loads the shipped JavaScript
 * as JavaScript. A static reading of the module is cheap, runs in CI, and is
 * aimed at the one thing that broke: a node builtin in the browser's graph.
 *
 * Anything in that graph which genuinely needs node belongs in a module beside
 * it, reachable only from the server — `server/engine/rule-version.ts` is the
 * worked example.
 */
it("keeps the framework register importable in a browser", () => {
  const source = readFileSync(
    new URL("../../server/engine/frameworks.ts", import.meta.url),
    "utf8",
  );
  const builtins = [...source.matchAll(/from\s+["'](node:[^"']+)["']/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(
    builtins,
    [],
    "the sales page imports this file, so a node builtin here is a blank page on the published site",
  );
});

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
    const total = Object.keys(FRAMEWORKS).length;
    assert.equal(all.length, total);
    assert.equal(new Set(all).size, total);
  });

  it("binds nothing beyond the hosting region when nowhere is served", () => {
    const preview = bindingPreview({ hosting: "CH", served: [] });
    const bindingIds = preview.binding.map((f) => f.id);
    assert.ok(bindingIds.includes("fadp"));
    assert.ok(!bindingIds.includes("gdpr"));
    assert.ok(!bindingIds.includes("ccpa"));
  });
});
