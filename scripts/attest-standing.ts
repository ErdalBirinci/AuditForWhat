#!/usr/bin/env node
/**
 * Apply the operator's standing declarations to the audit a live check just ran.
 *
 * The engine already keeps a manual annex per record, but a record is born on
 * every crawl: an attestation filed against yesterday's record says nothing
 * about today's, so a live gate that only measures the crawl reports the same
 * "26 controls await a person" every week forever. The declarations in
 * `compliance/attestations.json` are the standing half of that, and this script
 * is what carries them onto each new record.
 *
 * What it does, in order:
 *
 *   1. reads the record the live check produced (a pointer file written by
 *      `scripts/live-audit.ts`, or an explicit id);
 *   2. checks every declared control exists on that record, so a rule-table
 *      rename fails loudly here instead of silently leaving a gap;
 *   3. posts each declaration, which the engine re-validates and seals into the
 *      annex with its own chain;
 *   4. reads the annex back and prints the attested score, which is the measured
 *      score plus what the declarations close;
 *   5. lists what is still undecided, as an annotation rather than a failure:
 *      an undecided control is a fact about the evidence, not a broken deploy.
 *
 * A refusal is a failure. If the engine rejects a declaration — no method, an
 * unknown control, a result it does not accept — the run stops red, because a
 * declaration that silently did not land would make the dossier claim a review
 * that never happened.
 *
 *   npm run audit:attest
 *   npm run audit:attest -- --audit audit_abc --engine http://localhost:5211 --token dev
 *   npm run audit:attest -- --list
 *   npm run audit:attest -- --dry-run --require-pass
 *
 * Exit codes: 0 applied (undecided entries are reported as warnings), 1 a
 * declaration was refused or the registry is malformed, 2 it could not start.
 */
import { readFileSync } from "node:fs";

/** The engine the live check talked to when nothing else is named. */
export const DEFAULT_ENGINE =
  "https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io";

const REGISTRY = "compliance/attestations.json";
const CONTROL = /^[A-Za-z0-9_.:-]{1,120}$/;
const RESULTS = new Set(["pass", "warn", "fail", "na"]);

export interface StandingEvidence {
  name: string;
  text: string;
}

export interface StandingEntry {
  controlId: string;
  /** `null` leaves the control open: the operator has not decided it yet. */
  result: "pass" | "warn" | "fail" | "na" | null;
  method?: string;
  sample?: string;
  note?: string;
  evidence?: StandingEvidence[];
}

export interface StandingFile {
  version: number;
  target: string;
  declaredBy: string;
  rule: string;
  entries: StandingEntry[];
}

export interface ParsedStanding {
  file: StandingFile | null;
  problems: string[];
}

const trimmed = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/**
 * Read the registry, and say precisely what is wrong with it.
 *
 * A declaration without a method or a sample is rejected here rather than at
 * the engine, so the operator reads the problem next to the entry instead of
 * in a 400 from a host they are not looking at.
 */
export function parseStanding(raw: unknown): ParsedStanding {
  const problems: string[] = [];
  if (raw === null || typeof raw !== "object") {
    return { file: null, problems: ["the registry is not a JSON object"] };
  }
  const body = raw as Record<string, unknown>;
  const declaredBy = trimmed(body.declaredBy);
  if (declaredBy === "")
    problems.push("declaredBy is empty: a declaration needs a person");
  const entries: StandingEntry[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(body.entries)) {
    problems.push("entries is not a list");
  } else {
    for (const [index, item] of body.entries.entries()) {
      if (item === null || typeof item !== "object") {
        problems.push(`entry ${index + 1} is not an object`);
        continue;
      }
      const row = item as Record<string, unknown>;
      const controlId = trimmed(row.controlId);
      if (!CONTROL.test(controlId)) {
        problems.push(`entry ${index + 1} has no usable controlId`);
        continue;
      }
      if (seen.has(controlId)) {
        problems.push(`${controlId} is declared twice`);
        continue;
      }
      seen.add(controlId);
      const result = row.result;
      if (
        result !== null &&
        (typeof result !== "string" || !RESULTS.has(result))
      ) {
        problems.push(
          `${controlId} declares "${String(result)}", which is not pass, warn, fail, na or null`,
        );
        continue;
      }
      const entry: StandingEntry = {
        controlId,
        result: (result as StandingEntry["result"]) ?? null,
      };
      const method = trimmed(row.method);
      const sample = trimmed(row.sample);
      const note = trimmed(row.note);
      if (method !== "") entry.method = method;
      if (sample !== "") entry.sample = sample;
      if (note !== "") entry.note = note;
      if (Array.isArray(row.evidence)) {
        const evidence: StandingEvidence[] = [];
        for (const held of row.evidence) {
          if (held === null || typeof held !== "object") continue;
          const file = held as Record<string, unknown>;
          const name = trimmed(file.name);
          const text = trimmed(file.text);
          if (name === "" || text === "") continue;
          evidence.push({ name, text });
        }
        if (evidence.length > 0) entry.evidence = evidence;
      }
      if (entry.result !== null) {
        if (entry.method === undefined) {
          problems.push(
            `${controlId} declares ${entry.result} without the method that produced it`,
          );
        }
        if (entry.sample === undefined) {
          problems.push(
            `${controlId} declares ${entry.result} without the sample it was tested on`,
          );
        }
      }
      entries.push(entry);
    }
  }
  return {
    file: {
      version: typeof body.version === "number" ? body.version : 1,
      target: trimmed(body.target),
      declaredBy,
      rule: trimmed(body.rule),
      entries,
    },
    problems,
  };
}

/** The entries that carry an outcome, ready to be filed. */
export function readyEntries(file: StandingFile): StandingEntry[] {
  return file.entries.filter((entry) => entry.result !== null);
}

/** The entries that are waiting for the operator, in registry order. */
export function undecidedEntries(file: StandingFile): StandingEntry[] {
  return file.entries.filter((entry) => entry.result === null);
}

/**
 * The body the engine expects.
 *
 * Evidence travels as its text: the engine digests it on arrival, so the copy
 * in the annex and the copy in this repository can be compared by hash.
 */
export function attestationBody(
  entry: StandingEntry,
  declaredBy: string,
): Record<string, unknown> {
  return {
    controlId: entry.controlId,
    result: entry.result,
    method: entry.method ?? "",
    sample: entry.sample ?? "",
    ...(entry.note ? { note: entry.note } : {}),
    attestedBy: declaredBy,
    ...(entry.evidence
      ? {
          evidence: entry.evidence.map((item) => ({
            name: item.name,
            content: item.text,
          })),
        }
      : {}),
  };
}

/** A reason to stop, or null. Kept pure so the CI wiring can be tested. */
export function gateProblem(
  attested: { verdict?: unknown; manualReview?: unknown } | null,
  requirePass: boolean,
): string | null {
  if (!requirePass) return null;
  if (!attested) return "the engine returned no attested score";
  if (attested.verdict !== "pass") {
    return `the attested verdict is "${String(attested.verdict)}" with ${String(attested.manualReview)} control(s) undecided`;
  }
  return null;
}

function arg(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  if (at < 0) return undefined;
  const value = process.argv[at + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

const flag = (name: string): boolean => process.argv.includes(`--${name}`);

async function main(): Promise<number> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(arg("registry") ?? REGISTRY, "utf8"));
  } catch (error) {
    process.stderr.write(
      `could not read the registry: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return 2;
  }
  const { file, problems } = parseStanding(raw);
  if (!file) {
    process.stderr.write(`${problems.join("\n")}\n`);
    return 2;
  }
  if (problems.length > 0) {
    process.stderr.write("the registry does not hold together:\n");
    for (const problem of problems) process.stderr.write(`  - ${problem}\n`);
    return 1;
  }

  const engine = (
    arg("engine") ??
    process.env.LIVE_AUDIT_ENGINE ??
    DEFAULT_ENGINE
  ).replace(/\/+$/, "");
  const token =
    arg("token") ?? process.env.SA_API_TOKEN ?? process.env.LIVE_AUDIT_TOKEN;
  if (!token) {
    process.stderr.write(
      "no operator token: set SA_API_TOKEN or pass --token.\n",
    );
    return 2;
  }
  let auditId = arg("audit") ?? process.env.LIVE_AUDIT_ID;
  const pointer = process.env.LIVE_AUDIT_RECORD_OUT ?? arg("record");
  if (!auditId && pointer) {
    try {
      const held = JSON.parse(readFileSync(pointer, "utf8")) as {
        id?: unknown;
      };
      if (typeof held.id === "string") auditId = held.id;
    } catch {
      /* reported below */
    }
  }
  if (!auditId) {
    process.stderr.write(
      "no audit id: run this after the live check, or pass --audit <id> / --record <file>.\n",
    );
    return 2;
  }

  const auth = { authorization: `Bearer ${token}` };
  const recordResponse = await fetch(`${engine}/api/audits/${auditId}`, {
    headers: auth,
  });
  if (!recordResponse.ok) {
    process.stderr.write(
      `the engine answered ${recordResponse.status} for ${auditId}; nothing was filed.\n`,
    );
    return 2;
  }
  const record = (await recordResponse.json()) as {
    id?: string;
    frameworks?: {
      id: string;
      binding?: boolean;
      findings?: {
        id: string;
        title?: string;
        manualOnly?: boolean;
        verdict?: string;
      }[];
    }[];
  };
  const manual = new Map<string, string>();
  for (const framework of record.frameworks ?? []) {
    if (framework.binding === false) continue;
    for (const finding of framework.findings ?? []) {
      if (finding.manualOnly || finding.verdict === "unknown") {
        manual.set(finding.id, finding.title ?? "");
      }
    }
  }
  process.stdout.write(
    `record  ${auditId}: ${manual.size} control(s) need a person, registry has ${file.entries.length} declaration(s)\n`,
  );

  if (flag("list")) {
    for (const entry of file.entries) {
      const title = manual.get(entry.controlId) ?? "(not on this record)";
      process.stdout.write(
        `  ${entry.result ?? "undecided".padEnd(9)}  ${entry.controlId.padEnd(22)} ${title}\n`,
      );
    }
    for (const id of manual.keys()) {
      if (!file.entries.some((entry) => entry.controlId === id)) {
        process.stdout.write(`  ${"undeclared".padEnd(9)}  ${id}\n`);
      }
    }
    return 0;
  }

  const unknown = file.entries.filter((entry) => !manual.has(entry.controlId));
  if (unknown.length > 0) {
    process.stderr.write(
      `these declarations name controls this record does not carry: ${unknown
        .map((entry) => entry.controlId)
        .join(", ")}\n`,
    );
    return 1;
  }

  const ready = readyEntries(file);
  const undecided = undecidedEntries(file);
  if (flag("dry-run")) {
    process.stdout.write(
      `would file ${ready.length}, leave ${undecided.length} undecided${undecided.length > 0 ? `: ${undecided.map((entry) => entry.controlId).join(", ")}` : ""}\n`,
    );
    if (flag("require-pass") && undecided.length > 0) {
      process.stderr.write(
        `--require-pass: ${undecided.length} control(s) are still undecided\n`,
      );
      return 1;
    }
    return 0;
  }

  for (const entry of ready) {
    const response = await fetch(
      `${engine}/api/audits/${auditId}/attestations`,
      {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify(attestationBody(entry, file.declaredBy)),
      },
    );
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      process.stderr.write(
        `::error::${entry.controlId} was refused by the engine (${response.status}): ${detail}\n`,
      );
      return 1;
    }
    const filed = (await response.json()) as { score?: { verdict?: string } };
    process.stdout.write(
      `  filed  ${entry.controlId.padEnd(22)} ${String(entry.result).padEnd(5)} attested verdict now ${filed.score?.verdict ?? "?"}\n`,
    );
  }

  const annexResponse = await fetch(
    `${engine}/api/audits/${auditId}/attestations`,
    {
      headers: auth,
    },
  );
  const annex = annexResponse.ok
    ? ((await annexResponse.json()) as {
        score?: {
          overall?: number;
          verdict?: string;
          manualReview?: number;
          attested?: number;
        };
        seal?: { intact?: boolean };
      })
    : null;
  const score = annex?.score ?? null;
  process.stdout.write(
    `annex   attested ${score?.overall ?? "?"}/100 verdict=${score?.verdict ?? "?"} attested=${score?.attested ?? 0} undecided=${score?.manualReview ?? "?"} seal=${annex?.seal?.intact === true ? "intact" : "unknown"}\n`,
  );
  if (undecided.length > 0) {
    process.stdout.write(
      `::warning::${undecided.length} declaration(s) still await the operator: ${undecided
        .map((entry) => entry.controlId)
        .join(", ")}\n`,
    );
  }
  const problem = gateProblem(score, flag("require-pass"));
  if (problem) {
    process.stderr.write(`${problem}\n`);
    return 1;
  }
  return 0;
}

const invoked =
  process.argv[1] !== undefined &&
  (await import("node:url")).pathToFileURL(process.argv[1]).href ===
    import.meta.url;
if (invoked) process.exit(await main());
