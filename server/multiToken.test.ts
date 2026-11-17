import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * More than one operator token on the same engine.
 *
 * Two operator passphrases each derive their own token — the derivation is
 * seeded with the passphrase — so a deployment that admits a second passphrase
 * has to admit the second token as well, or that operator unlocks the console
 * and is refused by every route behind it. `SA_API_TOKENS` is that list.
 *
 * `./config` reads the environment once at import, so the variables are set
 * before the dynamic import; a static one would be hoisted above them.
 */
process.env.SA_API_TOKEN = "primary-operator-token";
process.env.SA_API_TOKENS =
  "second-operator-token, third-operator-token\nfourth-operator-token";

const { authorized, tokenConfigured } = await import("./auth.js");

describe("accepted operator tokens", () => {
  it("says a token is configured when only the list carries them", () => {
    assert.equal(tokenConfigured(), true);
  });

  it("admits the token in SA_API_TOKEN", () => {
    assert.equal(authorized("Bearer primary-operator-token"), true);
  });

  it("admits every token in SA_API_TOKENS, however the list is written", () => {
    for (const token of [
      "second-operator-token",
      "third-operator-token",
      "fourth-operator-token",
    ]) {
      assert.equal(authorized(`Bearer ${token}`), true, token);
      assert.equal(authorized(`bearer ${token}`), true, token);
    }
  });

  it("refuses a token that is in neither", () => {
    assert.equal(authorized("Bearer some-other-token"), false);
    assert.equal(authorized("Bearer second-operator-toke"), false);
    assert.equal(authorized("Bearer "), false);
    assert.equal(authorized(undefined), false);
    assert.equal(authorized("Basic primary-operator-token"), false);
  });
});
