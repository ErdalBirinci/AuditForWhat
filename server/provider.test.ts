import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_PROVIDER_NAME, parseProvider } from "./provider.js";

/**
 * The field decides whose document gets published, so the tests are about the
 * cases that would silently file a statement under the wrong party: an empty
 * name, a name that is only whitespace, and a request that sends the wrong
 * shape entirely.
 */

describe("parseProvider", () => {
  it("takes a bare string as the name", () => {
    const { provider, error } = parseProvider("Acme GmbH");
    assert.equal(error, null);
    assert.deepEqual(provider, { name: "Acme GmbH", contactEmail: null });
  });

  it("takes a name and an address", () => {
    const { provider } = parseProvider({
      name: "  Acme GmbH ",
      contactEmail: " privacy@acme.example ",
    });
    assert.deepEqual(provider, {
      name: "Acme GmbH",
      contactEmail: "privacy@acme.example",
    });
  });

  it("treats an absent provider as none, not as an error", () => {
    for (const value of [undefined, null, "", "   "]) {
      const { provider, error } = parseProvider(value);
      assert.equal(provider, null);
      assert.equal(error, null);
    }
  });

  it("refuses an object with no name instead of falling back", () => {
    // The fallback is the engine's own name, so accepting this would publish
    // a document about the auditor in place of the customer.
    const { provider, error } = parseProvider({ name: "  " });
    assert.equal(provider, null);
    assert.match(String(error), /provider\.name is required/);
  });

  it("refuses an address that is not one", () => {
    const { error } = parseProvider({
      name: "Acme GmbH",
      contactEmail: "not an address",
    });
    assert.match(String(error), /provider\.contactEmail/);
  });

  it("bounds the name rather than truncating it", () => {
    const long = "A".repeat(MAX_PROVIDER_NAME + 1);
    const { provider, error } = parseProvider(long);
    assert.equal(provider, null);
    assert.match(String(error), /at most/);
    // A truncated company name on a legal document is a different company.
    assert.equal(
      parseProvider("A".repeat(MAX_PROVIDER_NAME)).provider?.name.length,
      MAX_PROVIDER_NAME,
    );
  });

  it("refuses a shape it did not expect", () => {
    for (const value of [42, true, ["Acme"], () => "Acme"]) {
      const { provider, error } = parseProvider(value);
      assert.equal(provider, null);
      assert.ok(error);
    }
  });
});
