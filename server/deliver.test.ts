import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { serve } from "./testkit";

/** Every field valid except the one the test is about to break. */
const VALID = {
  auditId: "audit_not_in_memory",
  email: "ops@example.com",
  pdf: "JVBERi0xLjcK",
};

async function post(
  base: string,
  body: Record<string, unknown>,
): Promise<{ status: number; json: { error?: string } }> {
  const res = await fetch(`${base}/api/deliver`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return {
    status: res.status,
    json: (await res.json().catch(() => ({}))) as { error?: string },
  };
}

describe("POST /api/deliver", () => {
  it("accepts a dossier far past the global body limit", async () => {
    const { base, close } = await serve();
    try {
      // Every other route on this server accepts 256kb, because every other
      // route is a {site, email} shape. This one carries a file. The limit is
      // scoped rather than raised globally for that reason — but if the
      // scoping ever stops applying, the answer becomes 413 before the
      // handler runs, and a client reading 413 concludes "the mail was
      // refused" when nothing was attempted.
      const pdf = "A".repeat(600 * 1024);
      const { status, json } = await post(base, { ...VALID, pdf });

      // 404 rather than 200: the audit genuinely is not in memory here, so
      // reaching it proves the body parsed. A 413 would fail this instead.
      assert.equal(status, 404);
      assert.match(json.error ?? "", /not in this process/);
    } finally {
      await close();
    }
  });

  it("refuses a request that does not name its audit", async () => {
    const { base, close } = await serve();
    try {
      const { status, json } = await post(base, { ...VALID, auditId: "" });
      assert.equal(status, 400);
      assert.match(json.error ?? "", /name the audit/);
    } finally {
      await close();
    }
  });

  it("refuses an address no dossier can be sent to", async () => {
    const { base, close } = await serve();
    try {
      const { status, json } = await post(base, {
        ...VALID,
        email: "not-an-address",
      });
      assert.equal(status, 400);
      assert.match(json.error ?? "", /not an address/);
    } finally {
      await close();
    }
  });

  it("refuses a request with no dossier attached", async () => {
    const { base, close } = await serve();
    try {
      const { status, json } = await post(base, { ...VALID, pdf: "" });
      assert.equal(status, 400);
      assert.match(json.error ?? "", /no dossier attached/);
    } finally {
      await close();
    }
  });

  it("does not send for an audit this process cannot see", async () => {
    const { base, close } = await serve();
    try {
      // The store is in memory, so an id from another machine — or from a
      // process that has since restarted — must not fall through to a mail
      // built from whatever the client claimed about it. Everything the
      // subject line and body say is read from the stored record instead.
      const { status, json } = await post(base, VALID);
      assert.equal(status, 404);
      assert.match(json.error ?? "", /not in this process/);
    } finally {
      await close();
    }
  });
});
