import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  auditCredentials,
  parseCredentials,
  withAuditCredentials,
} from "./auditCredentials.js";

describe("parseCredentials", () => {
  it("accepts basic auth and a session cookie", () => {
    const { credentials, error } = parseCredentials({
      headers: { Authorization: "Basic c3RhZ2luZzpwYXNz" },
      cookies: ["session=abc123"],
    });
    assert.equal(error, undefined);
    assert.equal(credentials?.headers.authorization, "Basic c3RhZ2luZzpwYXNz");
    assert.deepEqual(credentials?.cookies, ["session=abc123"]);
  });

  it("refuses a header that changes routing", () => {
    const { credentials, error } = parseCredentials({
      headers: { Host: "internal.example" },
    });
    assert.equal(credentials, null);
    assert.match(String(error), /Host/i);
  });

  it("refuses a header value with a line break", () => {
    const { credentials, error } = parseCredentials({
      headers: { "x-token": "abc\r\nx-evil: 1" },
    });
    assert.equal(credentials, null);
    assert.match(String(error), /line break/);
  });

  it("refuses a malformed cookie", () => {
    const { error } = parseCredentials({ cookies: ["not a cookie"] });
    assert.match(String(error), /name=value/);
  });

  it("refuses an empty credential object rather than pretending", () => {
    const { credentials, error } = parseCredentials({});
    assert.equal(credentials, null);
    assert.match(String(error), /no header or cookie/);
  });

  it("treats an absent field as no credentials", () => {
    assert.deepEqual(parseCredentials(undefined), { credentials: null });
  });
});

describe("withAuditCredentials", () => {
  it("scopes a credential to the run that supplied it", () => {
    const value = withAuditCredentials(
      { headers: { "x-staging-key": "one" }, cookies: [] },
      () => auditCredentials()?.headers["x-staging-key"],
    );
    assert.equal(value, "one");
    assert.equal(auditCredentials(), null, "nothing leaks past the run");
  });

  it("runs without a context when none was supplied", () => {
    assert.equal(
      withAuditCredentials(null, () => auditCredentials()),
      null,
    );
  });
});
