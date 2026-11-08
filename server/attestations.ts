import crypto from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type {
  Attestation,
  AttestationAnnex,
  AttestationEvidence,
  AttestationResult,
  AuditResult,
} from "./types.js";

/**
 * What an auditor checked by hand, kept beside the record it belongs to.
 *
 * The register carries twenty-three controls a crawl cannot decide, and a
 * record that has nowhere to put their outcome reports them as "not evaluated"
 * forever: the score's denominator quietly drops them, and the client receives
 * a number that is honest about what a machine measured and silent about what a
 * person did. That is the gap this annex closes.
 *
 * It is not written into the record. The record's seal covers every field it
 * has, so appending a verdict decided a month later would change the hash that
 * makes the evidence checkable, and a reader comparing two dossiers of the
 * same site would find the older one failing verification for no reason. The
 * annex therefore has its own chain, commits to the digest of the sealed
 * record it speaks about, and travels with the dossier as a second document.
 *
 * The outcome is reported twice rather than merged: `scorecard.overall` is what
 * the engine measured, and the attested view is that plus what a person proved.
 * Merging them would put a human assertion inside a number the machine signs.
 *
 *   SA_PERSIST=0           attestations live in memory only
 *   SA_ATTESTATION_DIR     override the directory outright
 *   DATA_DIR               where the deployment keeps its data (default <cwd>/data)
 *
 * The annex lives inside the same volume as the records it speaks about. A
 * container image is read-only, so a default of <cwd>/data put the annex in a
 * directory the running process could not create: the deploy's first
 * declaration came back EACCES while the store beside it wrote to /data fine.
 */

const persisted = process.env.SA_PERSIST !== "0";

/** Where the annex lives: inside the data volume when the deployment has one. */
export function attestationDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.SA_ATTESTATION_DIR?.trim();
  if (override) return override;
  const base = env.DATA_DIR?.trim() || join(process.cwd(), "data");
  return join(base, "attestations");
}

const directory = attestationDir();

/** The id becomes a file name, so it is the same shape the store accepts. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const SAFE_CONTROL = /^[A-Za-z0-9_.:-]{1,120}$/;
const DIGEST = /^[a-f0-9]{64}$/;

const MAX_METHOD = 240;
const MAX_SAMPLE = 400;
const MAX_NOTE = 1000;
const MAX_PERSON = 120;
const MAX_EVIDENCE = 5;
const MAX_EVIDENCE_TEXT = 4000;

export const ATTESTATION_RESULTS: readonly AttestationResult[] = [
  "pass",
  "warn",
  "fail",
  "na",
];

const cache = new Map<string, AttestationAnnex>();

const fileOf = (auditId: string) => join(directory, `${auditId}.json`);

function digest(input: string | Buffer): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/** Trim to null: a stored empty string reads as something that was written and
 *  came out blank, which is a different claim from nothing written at all. */
function text(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed.slice(0, limit);
}

/** The digest of the sealed record this annex speaks about. */
export function recordDigestOf(audit: AuditResult): string {
  return audit.seal.recordDigest ?? audit.seal.root;
}

/**
 * The annex's own chain.
 *
 * A root over the whole list would let one entry be rewritten as long as the
 * root was recomputed, and the annex is a person's word rather than a machine
 * measurement — so each entry is chained to the one before it and the root is
 * the last link. Editing entry three breaks every link after it.
 */
export function chainRoot(entries: readonly Attestation[]): string {
  let root = digest("codeforwhat.attestations.v1");
  for (const entry of entries) {
    root = digest(`${root}\n${JSON.stringify(entry)}`);
  }
  return root;
}

/** True when the stored entries are the ones the stored seal covers. */
export function annexIntact(annex: AttestationAnnex): boolean {
  return annex.seal.root === chainRoot(annex.entries);
}

function parseEvidence(raw: unknown): AttestationEvidence[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error("Evidence must be a list.");
  if (raw.length > MAX_EVIDENCE) {
    throw new Error(
      `At most ${MAX_EVIDENCE} evidence items fit one attestation.`,
    );
  }
  return raw.map((item) => {
    if (item === null || typeof item !== "object") {
      throw new Error(
        "Each evidence item must be an object with a name and its text.",
      );
    }
    const row = item as Record<string, unknown>;
    const name = text(row.name, MAX_PERSON);
    if (name === null) throw new Error("Each evidence item needs a name.");
    const content = typeof row.content === "string" ? row.content : "";
    if (content.trim() === "") {
      throw new Error(`The evidence "${name}" is empty, so it proves nothing.`);
    }
    if (content.length > MAX_EVIDENCE_TEXT) {
      throw new Error(
        `The evidence "${name}" is longer than ${MAX_EVIDENCE_TEXT} characters; attach the relevant part, not the whole document.`,
      );
    }
    return {
      name,
      sha256: digest(content),
      bytes: Buffer.byteLength(content, "utf8"),
      text: content,
    };
  });
}

function parseEntry(raw: unknown): Attestation | null {
  if (raw === null || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const controlId = typeof row.controlId === "string" ? row.controlId : "";
  if (!SAFE_CONTROL.test(controlId)) return null;
  if (
    row.result !== "pass" &&
    row.result !== "warn" &&
    row.result !== "fail" &&
    row.result !== "na"
  ) {
    return null;
  }
  const method = text(row.method, MAX_METHOD);
  const sample = text(row.sample, MAX_SAMPLE);
  const attestedBy = text(row.attestedBy, MAX_PERSON);
  if (method === null || sample === null || attestedBy === null) return null;
  const attestedAt =
    typeof row.attestedAt === "string" && row.attestedAt !== ""
      ? row.attestedAt
      : new Date(0).toISOString();
  const evidence: AttestationEvidence[] = [];
  if (Array.isArray(row.evidence)) {
    for (const item of row.evidence) {
      if (item === null || typeof item !== "object") continue;
      const held = item as Record<string, unknown>;
      const name = text(held.name, MAX_PERSON);
      if (name === null) continue;
      const sha = typeof held.sha256 === "string" ? held.sha256 : "";
      if (!DIGEST.test(sha)) continue;
      evidence.push({
        name,
        sha256: sha,
        bytes: typeof held.bytes === "number" ? held.bytes : 0,
        text: typeof held.text === "string" ? held.text : "",
      });
    }
  }
  return {
    controlId,
    result: row.result,
    method,
    sample,
    note: text(row.note, MAX_NOTE),
    evidence,
    attestedBy,
    attestedAt,
  };
}

function parseAnnex(raw: unknown, auditId: string): AttestationAnnex | null {
  if (raw === null || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (row.version !== 1 || row.auditId !== auditId) return null;
  if (!Array.isArray(row.entries)) return null;
  const seal = row.seal;
  if (seal === null || typeof seal !== "object") return null;
  const sealRow = seal as Record<string, unknown>;
  const root = typeof sealRow.root === "string" ? sealRow.root : "";
  if (!DIGEST.test(root)) return null;
  const entries: Attestation[] = [];
  for (const item of row.entries) {
    const entry = parseEntry(item);
    if (entry) entries.push(entry);
  }
  return {
    version: 1,
    auditId,
    recordDigest:
      typeof row.recordDigest === "string" && DIGEST.test(row.recordDigest)
        ? row.recordDigest
        : "",
    entries,
    seal: {
      algorithm: "sha256",
      root,
      sealedAt:
        typeof sealRow.sealedAt === "string"
          ? sealRow.sealedAt
          : new Date(0).toISOString(),
    },
  };
}

function persist(annex: AttestationAnnex): void {
  cache.set(annex.auditId, annex);
  if (!persisted || !SAFE_ID.test(annex.auditId)) return;
  mkdirSync(dirname(fileOf(annex.auditId)), { recursive: true });
  const file = fileOf(annex.auditId);
  const temp = `${file}.tmp`;
  writeFileSync(temp, JSON.stringify(annex, null, 2));
  renameSync(temp, file);
}

export function readAttestations(auditId: string): AttestationAnnex | null {
  if (!SAFE_ID.test(auditId)) return null;
  const held = cache.get(auditId);
  if (held) return held;
  if (!persisted || !existsSync(fileOf(auditId))) return null;
  try {
    const raw: unknown = JSON.parse(readFileSync(fileOf(auditId), "utf8"));
    const annex = parseAnnex(raw, auditId);
    if (!annex) return null;
    cache.set(auditId, annex);
    return annex;
  } catch {
    // A corrupt annex costs its entries and nothing else: the sealed record is
    // the evidence, and an engine that will not start is worse than a note lost.
    return null;
  }
}

/**
 * Record one control's outcome, or replace the one already recorded.
 *
 * Replacing rather than appending is deliberate: two rows for the same control
 * would let a report count the same obligation twice and score the better of
 * the pair. The history of a changed decision lives in the operator's own
 * trail, not in a file whose purpose is to say what is true now.
 */
export function recordAttestation(
  audit: AuditResult,
  input: unknown,
  now = new Date(),
): AttestationAnnex {
  const body = (input ?? {}) as Record<string, unknown>;
  const controlId =
    typeof body.controlId === "string" ? body.controlId.trim() : "";
  if (!SAFE_CONTROL.test(controlId)) {
    throw new Error("An attestation must name the control it closes.");
  }
  const known = audit.frameworks.some((framework) =>
    framework.findings.some((finding) => finding.id === controlId),
  );
  if (!known) {
    throw new Error(`This audit has no control "${controlId}".`);
  }
  const result = body.result;
  if (
    result !== "pass" &&
    result !== "warn" &&
    result !== "fail" &&
    result !== "na"
  ) {
    throw new Error("An attestation must be pass, warn, fail or na.");
  }
  const method = text(body.method, MAX_METHOD);
  if (method === null) {
    throw new Error(
      "An attestation needs the method that produced it, so a later reader can repeat it.",
    );
  }
  const sample = text(body.sample, MAX_SAMPLE);
  if (sample === null) {
    throw new Error("An attestation needs the sample it was tested on.");
  }
  const attestedBy = text(body.attestedBy, MAX_PERSON);
  if (attestedBy === null) {
    throw new Error("An attestation needs the person who made it.");
  }

  const entries = [...(readAttestations(audit.id)?.entries ?? [])];
  const entry: Attestation = {
    controlId,
    result,
    method,
    sample,
    note: text(body.note, MAX_NOTE),
    evidence: parseEvidence(body.evidence),
    attestedBy,
    attestedAt: now.toISOString(),
  };
  const at = entries.findIndex((held) => held.controlId === controlId);
  if (at >= 0) entries[at] = entry;
  else entries.push(entry);

  const annex: AttestationAnnex = {
    version: 1,
    auditId: audit.id,
    recordDigest: recordDigestOf(audit),
    entries,
    seal: {
      algorithm: "sha256",
      root: chainRoot(entries),
      sealedAt: now.toISOString(),
    },
  };
  persist(annex);
  return annex;
}

export function removeAttestation(auditId: string, controlId: string): boolean {
  if (!SAFE_ID.test(auditId) || !SAFE_CONTROL.test(controlId)) return false;
  const annex = readAttestations(auditId);
  if (!annex) return false;
  const entries = annex.entries.filter(
    (entry) => entry.controlId !== controlId,
  );
  if (entries.length === annex.entries.length) return false;
  persist({
    ...annex,
    entries,
    seal: {
      algorithm: "sha256",
      root: chainRoot(entries),
      sealedAt: new Date().toISOString(),
    },
  });
  return true;
}

/** Drop one audit's annex. Used by the wipe and by a single-record delete, for
 *  the reason the triage decisions go with them: a note about a record this
 *  host no longer holds is not evidence of anything. */
export function forgetAttestations(auditId: string): void {
  cache.delete(auditId);
  if (!persisted || !SAFE_ID.test(auditId)) return;
  rmSync(fileOf(auditId), { force: true });
}

export function clearAllAttestations(): number {
  const cleared = cache.size;
  cache.clear();
  if (!persisted) return cleared;
  if (!existsSync(directory)) return cleared;
  let removed = 0;
  for (const name of readdirSync(directory)) {
    if (!name.endsWith(".json")) continue;
    rmSync(join(directory, name), { force: true });
    removed++;
  }
  return Math.max(cleared, removed);
}
