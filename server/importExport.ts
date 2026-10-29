import { EvidenceLedger } from "./engine/ledger.js";
import type { AuditResult } from "./types.js";

/**
 * Reading a backup back in, without trusting it.
 *
 * A restored audit is evidence, and evidence that arrives over the wire is only
 * worth what its seal says. So every record is checked before it is stored: the
 * hash chain must recompute from genesis, the root must be the last chain value,
 * the entry count must match the seal, and — when this host holds the key that
 * sealed it — the HMAC must verify. A record that fails any of those is skipped
 * and reported, never stored: an imported dossier that does not verify would be
 * indistinguishable from one this engine produced.
 *
 * The seal's key id is what makes the last check honest. A backup restored onto
 * a rebuilt host was sealed under a key that host no longer has, and refusing it
 * would make restoring onto a fresh deployment impossible; reporting it as
 * verified would be a lie. It is imported as "signature not checkable here",
 * which is the truth, and the chain check still holds.
 *
 * The file is read as it arrives rather than buffered whole: a full store is far
 * more than one JSON.parse should hold, and the export writes it record by
 * record precisely so a reader can consume it the same way.
 */

export const MAX_IMPORT_RECORDS = 1000;
/** The largest backup this endpoint will read: a full 500-record store, with
 *  room to spare, and still far short of anything that would exhaust a host. */
export const MAX_IMPORT_BYTES = 256 * 1024 * 1024;

/** What became of one record in the file. */
export interface ImportVerdict {
  id: string;
  status: "imported" | "skipped";
  reason: string | null;
  signature: "verified" | "not-checkable" | "mismatch";
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * Pull the elements of the `records` array out of an export document.
 *
 * A hand-written scanner rather than a JSON parser, because the point is to see
 * each record before the next one is read. Strings are tracked properly — a
 * record is full of braces and escaped quotes — and the decoder is kept in
 * streaming mode so a multi-byte character split across two chunks does not
 * arrive as a replacement character in the middle of somebody's Turkish.
 */
export function streamExportRecords(
  source: AsyncIterable<Buffer | string>,
  onRecord: (record: unknown) => void,
  options: { maxRecords?: number; maxBytes?: number } = {},
): Promise<{ seen: number; bytes: number }> {
  const max = options.maxRecords ?? MAX_IMPORT_RECORDS;
  const maxBytes = options.maxBytes ?? MAX_IMPORT_BYTES;
  let bytes = 0;

  return (async () => {
    const decoder = new TextDecoder("utf-8");
    type Mode = "key" | "colon" | "open" | "elements" | "capture" | "done";
    let mode: Mode = "key";
    let key = "";
    let inKey = false;
    let inElementString = false;
    let escaped = false;
    let depth = 0;
    let element: string[] = [];
    let seen = 0;

    const finishElement = () => {
      const raw = element.join("");
      element = [];
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error(
          "A record in the file is not valid JSON; the backup is truncated or was edited by hand.",
        );
      }
      seen += 1;
      if (seen > max) {
        throw new Error(
          `The file carries more than ${max} records. That is not a store export this engine produced.`,
        );
      }
      onRecord(parsed);
    };

    const consume = (ch: string) => {
      if (mode === "key") {
        if (inKey) {
          if (escaped) {
            key += ch;
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inKey = false;
            if (key === "records") mode = "colon";
            key = "";
          } else {
            key += ch;
          }
          return;
        }
        if (ch === '"') {
          inKey = true;
          key = "";
        }
        return;
      }

      if (mode === "colon") {
        if (ch === ":") mode = "open";
        else if (!/\s/.test(ch))
          throw new Error("The file is not an export: `records` is not a key.");
        return;
      }

      if (mode === "open") {
        if (ch === "[") mode = "elements";
        else if (!/\s/.test(ch))
          throw new Error(
            "The file is not an export: `records` is not a list.",
          );
        return;
      }

      if (mode === "elements") {
        if (/\s/.test(ch) || ch === ",") return;
        if (ch === "]") {
          mode = "done";
          return;
        }
        if (ch === "{") {
          mode = "capture";
          element = ["{"];
          depth = 1;
          inElementString = false;
          escaped = false;
          return;
        }
        throw new Error(
          `The file is not an export: the records list holds ${ch} where a record should start.`,
        );
      }

      if (mode === "capture") {
        element.push(ch);
        if (inElementString) {
          if (escaped) escaped = false;
          else if (ch === "\\") escaped = true;
          else if (ch === '"') inElementString = false;
          return;
        }
        if (ch === '"') {
          inElementString = true;
          return;
        }
        if (ch === "{" || ch === "[") depth += 1;
        else if (ch === "}" || ch === "]") {
          depth -= 1;
          if (depth === 0) {
            finishElement();
            mode = "elements";
          }
        }
      }
    };

    for await (const chunk of source) {
      bytes +=
        typeof chunk === "string" ? Buffer.byteLength(chunk) : chunk.length;
      // A stream has no body limit of its own; without this a caller can keep
      // an import open for as long as they like.
      if (bytes > maxBytes) {
        throw new Error(
          `The upload stopped at ${Math.round(maxBytes / (1024 * 1024))} MB. That is past any store this engine can hold.`,
        );
      }
      const text =
        typeof chunk === "string"
          ? chunk
          : decoder.decode(chunk as Buffer, { stream: true });
      for (const ch of text) consume(ch);
    }
    // A trailing partial code point at the end of the stream.
    for (const ch of decoder.decode()) consume(ch);

    // Cast: the assignments happen inside `consume`, so control-flow analysis
    // would otherwise hold the declared "key" and call this comparison dead.
    if ((mode as string) !== "done") {
      throw new Error(
        "The file ended before the records list did; it is not a complete export.",
      );
    }
    return { seen, bytes };
  })();
}

/**
 * Decide whether one record may enter the store.
 *
 * The reasons are written for the operator reading them at three in the
 * morning: what failed, not which check failed. `signature` is reported
 * separately from `ok` because "sealed under a key this host does not hold" is
 * not a failure — see the header.
 */
/**
 * What this host can say about a record's signature, on its own.
 *
 * Kept separate from the rest of the verification because a record can be
 * refused for a reason that has nothing to do with its signature — a broken
 * chain, a bad id — and reporting those as "not checkable" would tell the
 * operator this host does not hold the key, which is a different fact and the
 * wrong one to act on.
 */
function signatureState(
  value: unknown,
  keyMaterial: string | null,
  keyId: string | null,
): ImportVerdict["signature"] {
  const seal = (value as Partial<AuditResult> | null)?.seal;
  if (
    !seal ||
    typeof seal.root !== "string" ||
    typeof seal.signature !== "string"
  )
    return "not-checkable";
  if (!keyMaterial || !keyId || seal.keyId !== keyId) return "not-checkable";
  return EvidenceLedger.verifySignature(seal.root, seal.signature, keyMaterial)
    ? "verified"
    : "mismatch";
}

/** One sentence, whatever the reason already ended with. */
function sentence(reason: string): string {
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

export function checkRestoredRecord(
  value: unknown,
  keyMaterial: string | null,
  keyId: string | null,
): {
  ok: boolean;
  id: string;
  reason: string | null;
  signature: ImportVerdict["signature"];
} {
  const record = value as Partial<AuditResult> | null;
  const id = typeof record?.id === "string" ? record.id : "";
  const refuse = (reason: string) =>
    ({
      ok: false,
      id: id || "(no id)",
      reason: sentence(reason),
      signature: signatureState(value, keyMaterial, keyId),
    }) as const;

  if (!record || typeof record !== "object")
    return refuse("The record is not an object.");
  if (!SAFE_ID.test(id))
    return refuse("The record carries no usable id, so it cannot be stored.");
  if (
    typeof record.finishedAt !== "string" ||
    Number.isNaN(Date.parse(record.finishedAt))
  )
    return refuse("The record carries no usable finish time.");
  if (!Array.isArray(record.ledger) || record.ledger.length === 0)
    return refuse(
      "The record carries no evidence ledger, so there is nothing to verify.",
    );
  const seal = record.seal;
  if (
    !seal ||
    typeof seal.root !== "string" ||
    typeof seal.signature !== "string"
  )
    return refuse("The record carries no seal.");

  const chain = EvidenceLedger.verifyChain(record.ledger);
  if (!chain.ok)
    // No full stop here: `refuse` adds one unless the reason already ends in
    // punctuation, and the chain reasons do.
    return refuse(
      `The evidence chain does not verify: ${chain.reason ?? "unknown mismatch"}`,
    );

  const last = record.ledger[record.ledger.length - 1];
  if (last?.chain !== seal.root)
    return refuse(
      "The seal does not match the chain: the root is not the last entry's hash, so an entry was altered or removed.",
    );
  if (typeof seal.entries === "number" && seal.entries !== record.ledger.length)
    return refuse(
      `The seal counts ${seal.entries} entries and the record holds ${record.ledger.length}; entries were added or removed after sealing.`,
    );

  const signature = signatureState(value, keyMaterial, keyId);

  if (signature === "mismatch")
    return {
      ok: false,
      id,
      reason:
        "The signature does not verify under this engine's operator key: the seal was altered after it was written.",
      signature,
    };

  return { ok: true, id, reason: null, signature };
}
