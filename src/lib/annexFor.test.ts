import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readAnnexForExport } from "./annexFor";

/*
 * The export is a client's document, and these four cases are the rule that it
 * still gets printed: a record the engine answers for, a static build with no
 * engine at all, and a read that fails — which is a note on the paper rather
 * than an error on the screen.
 */
describe("readAnnexForExport", () => {
  it("asks the engine when there is one", async () => {
    let asked = 0;
    const annex = { entries: [] };
    const result = await readAnnexForExport(true, async () => {
      asked += 1;
      return annex;
    });

    assert.equal(asked, 1);
    assert.deepEqual(result, { annex, unreadable: false });
  });

  it("does not ask a static build, and does not call it a failure", async () => {
    let asked = 0;
    const result = await readAnnexForExport(false, async () => {
      asked += 1;
      throw new Error("HTTP 404");
    });

    assert.equal(asked, 0);
    assert.deepEqual(result, { annex: null, unreadable: false });
  });

  it("hands the export an unreadable note instead of an error", async () => {
    const result = await readAnnexForExport(true, async () => {
      throw new Error("HTTP 404");
    });

    assert.deepEqual(result, { annex: null, unreadable: true });
  });

  it("keeps the annex it did read", async () => {
    const annex = { entries: [{ controlId: "GDPR-A30" }] };
    const result = await readAnnexForExport(true, async () => annex);

    assert.deepEqual(result, { annex, unreadable: false });
  });
});
