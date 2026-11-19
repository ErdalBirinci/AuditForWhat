import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientIdFor, clientTokensConfigured } from "./clientAccess.js";
import type { Request } from "express";

/*
 * The client token, checked without a server.
 *
 * The security property is that a token names exactly one client and an absent
 * or unknown token names none. The mapping is read from the environment on each
 * call, so these tests set it rather than importing anything twice.
 */

function request(authorization?: string): Request {
  return {
    headers: authorization === undefined ? {} : { authorization },
  } as Request;
}

describe("clientIdFor", () => {
  it("maps each token to its own client, and only its own", () => {
    process.env.SA_CLIENT_TOKENS = "alpha-token:acme,beta-token:globex";
    assert.equal(clientIdFor(request("Bearer alpha-token")), "acme");
    assert.equal(clientIdFor(request("Bearer beta-token")), "globex");
    assert.equal(clientIdFor(request("Bearer gamma-token")), null);
    assert.equal(clientIdFor(request()), null);
  });

  it("drops a pair without a client id instead of widening access", () => {
    process.env.SA_CLIENT_TOKENS = "alpha-token:acme,loose-token";
    assert.equal(clientTokensConfigured(), true);
    assert.equal(clientIdFor(request("Bearer loose-token")), null);
  });

  it("is case-sensitive about the token and the id", () => {
    process.env.SA_CLIENT_TOKENS = "alpha-token:acme";
    assert.equal(clientIdFor(request("Bearer Alpha-Token")), null);
  });
});
