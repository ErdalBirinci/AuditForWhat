import { test } from "node:test";
import assert from "node:assert/strict";
import {
  attestationBody,
  gateProblem,
  parseStanding,
  readyEntries,
  undecidedEntries,
} from "./attest-standing.js";

const registry = {
  version: 1,
  target: "https://example.test/",
  declaredBy: "Test Operator",
  rule: "a declaration needs a method and a sample",
  entries: [
    {
      controlId: "GDPR-A30",
      result: "warn",
      method: "read the notice and searched the repository",
      sample: "privacy page; repository tree",
    },
    {
      controlId: "US-VPPA-CONSENT",
      result: "na",
      method: "no video is offered",
      sample: "product pages",
      evidence: [{ name: "privacy page", text: "no viewing records are kept" }],
    },
    { controlId: "GDPR-A35", result: null },
  ],
};

test("a registry with a method and a sample for every outcome parses clean", () => {
  const { file, problems } = parseStanding(registry);
  assert.deepEqual(problems, []);
  assert.equal(file?.entries.length, 3);
  assert.equal(readyEntries(file!).length, 2);
  assert.deepEqual(
    undecidedEntries(file!).map((entry) => entry.controlId),
    ["GDPR-A35"],
  );
});

test("an outcome without the method that produced it is refused", () => {
  const broken = structuredClone(registry);
  delete broken.entries[0].method;
  const { problems } = parseStanding(broken);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /GDPR-A30 declares warn without the method/);
});

test("an outcome without its sample is refused", () => {
  const broken = structuredClone(registry);
  delete broken.entries[1].sample;
  const { problems } = parseStanding(broken);
  assert.match(problems[0], /US-VPPA-CONSENT declares na without the sample/);
});

test("a result outside the vocabulary is refused", () => {
  const broken = structuredClone(registry);
  broken.entries[0].result = "maybe";
  const { problems } = parseStanding(broken);
  assert.match(problems[0], /not pass, warn, fail, na or null/);
});

test("a control declared twice is refused", () => {
  const broken = structuredClone(registry);
  broken.entries[2].controlId = "GDPR-A30";
  broken.entries[2].result = null;
  const { problems } = parseStanding(broken);
  assert.match(problems[0], /declared twice/);
});

test("the body carries the person, and evidence travels as its text", () => {
  const held = attestationBody(
    {
      controlId: "US-VPPA-CONSENT",
      result: "na",
      method: "no video",
      sample: "product pages",
      evidence: [{ name: "privacy page", text: "no viewing records" }],
    },
    "Test Operator",
  );
  assert.equal(held.attestedBy, "Test Operator");
  assert.equal(held.result, "na");
  const evidence = held.evidence as { name: string; content: string }[];
  assert.equal(evidence[0].name, "privacy page");
  assert.equal(evidence[0].content, "no viewing records");
});

test("--require-pass is the only thing that turns an undecided control red", () => {
  assert.equal(gateProblem({ verdict: "warn", manualReview: 3 }, false), null);
  assert.match(
    String(gateProblem({ verdict: "warn", manualReview: 3 }, true)),
    /attested verdict is "warn"/,
  );
  assert.equal(gateProblem({ verdict: "pass", manualReview: 0 }, true), null);
});
