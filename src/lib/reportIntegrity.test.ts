import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { checkReportIntegrity } from "./reportIntegrity.js";

/**
 * A shared report is read by someone with no operator token. Its integrity
 * check must be answerable from the public route alone, or the 401 it would
 * get from the operator route can put a login prompt over the dossier.
 */
describe("report integrity in a shared dossier", () => {
  it("asks only the public route when the report is shared", async () => {
    let operatorCalls = 0;
    let publicCalls = 0;
    const result = await checkReportIntegrity("audit_shared", true, {
      verifyEvidence: async () => {
        operatorCalls += 1;
        throw new Error("operator route must not be called");
      },
      verifyAudit: async () => {
        publicCalls += 1;
        return { chain: { ok: true } };
      },
    });
    assert.equal(operatorCalls, 0);
    assert.equal(publicCalls, 1);
    assert.deepEqual(result, { ok: true, recordCovered: false });
  });

  it("reports a broken chain from the public route in a shared dossier", async () => {
    const result = await checkReportIntegrity("audit_shared", true, {
      verifyEvidence: async () => {
        throw new Error("operator route must not be called");
      },
      verifyAudit: async () => ({ chain: { ok: false } }),
    });
    assert.deepEqual(result, { ok: false, recordCovered: false });
  });

  it("keeps the richer operator check in the console", async () => {
    let publicCalls = 0;
    const result = await checkReportIntegrity("audit_console", false, {
      verifyEvidence: async () => ({
        chain: { ok: true },
        rootMatches: true,
        recordMatches: true,
      }),
      verifyAudit: async () => {
        publicCalls += 1;
        return { chain: { ok: true } };
      },
    });
    assert.equal(publicCalls, 0);
    assert.deepEqual(result, { ok: true, recordCovered: true });
  });

  it("falls back to the public route when the operator check fails", async () => {
    const result = await checkReportIntegrity("audit_console", false, {
      verifyEvidence: async () => {
        throw new Error("no token");
      },
      verifyAudit: async () => ({ chain: { ok: true } }),
    });
    assert.deepEqual(result, { ok: true, recordCovered: false });
  });
});

describe("shared report wiring", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8");

  it("passes the share token to the integrity panels", () => {
    const report = read("../components/Report.tsx");
    assert.match(report, /<IntegrityBadge[^>]*shareToken=\{shareToken\}/);
    assert.match(report, /<Evidence[^>]*shareToken=\{shareToken\}/);
    const badge = read("../components/IntegrityBadge.tsx");
    assert.ok(!badge.includes("api.verifyEvidence"));
  });

  it("does not probe the runtime or the store in a shared report", () => {
    const report = read("../components/Report.tsx");
    assert.match(
      report,
      /useState\(\s*\(\) => !shareToken && knownRuntime\(\) === "live",/,
    );
    assert.match(report, /if \(shareToken \|\| canDeliver\) return;/);
    assert.match(
      report,
      /shareToken \? Promise\.resolve\(null\) : storeBenchmark\(\)/,
    );
  });

  it("hides the operator-only attestation and remediation panels", () => {
    const report = read("../components/Report.tsx");
    assert.match(
      report,
      /\{!shareToken && \([\s\S]{0,160}title=\{t\("section\.attestation"\)\}/,
    );
    assert.match(
      report,
      /\{!shareToken && \([\s\S]{0,160}title=\{t\("section\.remediation"\)\}/,
    );
  });
});
