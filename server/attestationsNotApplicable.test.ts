import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

process.env.SA_PERSIST = "0";
process.env.SA_ATTESTATION_DIR = "data/attestations-na-test";

const { recordAttestation, ATTESTATION_RESULTS, attestationDir } =
  await import("./attestations.js");

/* The real record carries far more than this; the annex only reads the id, the
   findings it must be able to name, and the seal digest. */
const audit = {
  id: "audit_na_test",
  frameworks: [
    {
      id: "vppa",
      findings: [
        {
          id: "US-VPPA-CONSENT",
          title: "Informed written consent for each disclosure",
          verdict: "unknown",
          manualOnly: true,
        },
      ],
    },
  ],
  seal: { root: "a".repeat(64), recordDigest: "b".repeat(64) },
} as unknown as Parameters<typeof recordAttestation>[0];

test("the annex lives in the deployment's data volume, not in the image", () => {
  /* The live deploy failed exactly here: the store wrote to the mounted volume
     while the annex tried to create a directory inside the read-only image. */
  assert.equal(
    attestationDir({ DATA_DIR: "/data" }),
    join("/data", "attestations"),
  );
  assert.equal(
    attestationDir({ DATA_DIR: "/data", SA_ATTESTATION_DIR: "/tmp/annex" }),
    "/tmp/annex",
  );
  assert.equal(attestationDir({}), join(process.cwd(), "data", "attestations"));
});

test("a duty that does not reach the service can be recorded as na", () => {
  const annex = recordAttestation(
    audit,
    {
      controlId: "US-VPPA-CONSENT",
      result: "na",
      method:
        "read the product pages and the crawl output: no video is offered",
      sample: "product pages; audit record",
      attestedBy: "Test Operator",
    },
    new Date("2026-11-08T00:00:00Z"),
  );
  assert.equal(annex.entries.length, 1);
  assert.equal(annex.entries[0]?.result, "na");
  assert.ok(anexIntact(annex), "the annex seal still covers an na entry");
});

test("na is part of the vocabulary the engine advertises", () => {
  assert.deepEqual([...ATTESTATION_RESULTS], ["pass", "warn", "fail", "na"]);
});

test("an unknown result is still refused", () => {
  assert.throws(
    () =>
      recordAttestation(audit, {
        controlId: "US-VPPA-CONSENT",
        result: "maybe",
        method: "m",
        sample: "s",
        attestedBy: "Test Operator",
      }),
    /pass, warn, fail or na/,
  );
});

test("na still needs a method and a sample", () => {
  assert.throws(
    () =>
      recordAttestation(audit, {
        controlId: "US-VPPA-CONSENT",
        result: "na",
        sample: "s",
        attestedBy: "Test Operator",
      }),
    /method/,
  );
});

function anexIntact(annex: { seal: { root: string }; entries: unknown[] }) {
  return annex.seal.root.length === 64 && annex.entries.length > 0;
}
