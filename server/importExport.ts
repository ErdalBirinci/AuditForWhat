import { EvidenceLedger, sha256 } from "./engine/ledger.js";
import { capturesOf } from "../src/shared/captures.js";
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
 *
 * A record is not the whole dossier. Every page can carry one or more rendered
 * captures, and those are files on the host rather than fields in the record —
 * so a backup that restored only the records restored a dossier whose pictures
 * were gone. Version 2 of the document therefore writes a second list beside the
 * records, each entry carrying one picture's bytes, and the reader hands both
 * lists to its caller in the same pass.
 */

export const MAX_IMPORT_RECORDS = 1000;
/** Same ceiling, applied to the pictures: a full store holds roughly two per
 *  record, and a file past this is not one this engine wrote. */
export const MAX_IMPORT_CAPTURES = 2000;
/**
 * The largest backup this endpoint will read.
 *
 * The arithmetic, so the number is not a guess: 500 records at ~350 kB — the
 * measured size of a stored dossier — is ~175 MB, and the captures run to
 * roughly 220 kB each at about 1.7 per record, which base64 inflates by a
 * third: ~250 MB. A full store's backup is therefore around 425 MB, and this
 * ceiling leaves headroom above it while still bounding what one request can
 * keep a host reading.
 */
export const MAX_IMPORT_BYTES = 512 * 1024 * 1024;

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
export interface ExportStreamOptions {
  maxRecords?: number;
  maxBytes?: number;
  maxCaptures?: number;
  /** Called for every entry of the document's `captures` list, after the
   *  records, with one picture and its bytes in base64. */
  onCapture?: (capture: unknown) => void;
}

export function streamExportRecords(
  source: AsyncIterable<Buffer | string>,
  onRecord: (record: unknown) => void,
  options: ExportStreamOptions = {},
): Promise<{ seen: number; captures: number; bytes: number }> {
  const max = options.maxRecords ?? MAX_IMPORT_RECORDS;
  const maxCaptures = options.maxCaptures ?? MAX_IMPORT_CAPTURES;
  const maxBytes = options.maxBytes ?? MAX_IMPORT_BYTES;
  let bytes = 0;

  return (async () => {
    const decoder = new TextDecoder("utf-8");
    /* `key` is between tokens, `colon` has read a key this reader cares about,
       `open` is waiting for that key's value to start, `elements` is between the
       entries of one list, `element` is inside one entry. */
    type Mode = "key" | "colon" | "open" | "elements" | "element";
    let mode: Mode = "key";
    let key = "";
    let inKey = false;
    let inElementString = false;
    let escaped = false;
    let depth = 0;
    let element: string[] = [];
    /* Which list the reader is inside. Both are read in one pass, so the
       document's own order decides when the pictures arrive; the export writes
       records first, which is why a picture can look its record up in the store
       by the time it is handed over. */
    let list: "records" | "captures" = "records";
    /* The key whose value the reader is waiting for. Kept because `key` is
       cleared as soon as its closing quote is read, and the colon that follows
       arrives a character later. */
    let pendingKey = "";
    let sawRecords = false;
    /* The root object's own braces, so a file cut after its lists is still a
       truncated file rather than a complete one. */
    let rootDepth = 0;
    let seen = 0;
    let captures = 0;

    const finishElement = () => {
      const raw = element.join("");
      element = [];
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error(
          `A ${list === "records" ? "record" : "picture"} in the file is not valid JSON; the backup is truncated or was edited by hand.`,
        );
      }
      if (list === "records") {
        seen += 1;
        if (seen > max) {
          throw new Error(
            `The file carries more than ${max} records. That is not a store export this engine produced.`,
          );
        }
        onRecord(parsed);
        return;
      }
      captures += 1;
      if (captures > maxCaptures) {
        throw new Error(
          `The file carries more than ${maxCaptures} pictures. That is not a store export this engine produced.`,
        );
      }
      options.onCapture?.(parsed);
    };

    const consume = (ch: string) => {
      if (mode === "element") {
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
        return;
      }

      if (mode === "elements") {
        if (/\s/.test(ch) || ch === ",") return;
        if (ch === "]") {
          // Back to the document, not the end of it: a version 2 file goes on
          // to its pictures, and a version 1 file simply has nothing else the
          // reader wants.
          mode = "key";
          return;
        }
        if (ch === "{") {
          mode = "element";
          element = ["{"];
          depth = 1;
          inElementString = false;
          escaped = false;
          return;
        }
        throw new Error(
          `The file is not an export: the ${list} list holds ${ch} where an entry should start.`,
        );
      }

      if (mode === "key") {
        if (inKey) {
          if (escaped) {
            key += ch;
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inKey = false;
            pendingKey = key;
            if (key === "records" || key === "captures") mode = "colon";
            key = "";
          } else {
            key += ch;
          }
          return;
        }
        if (ch === '"') {
          inKey = true;
          key = "";
          return;
        }
        if (ch === "{") rootDepth += 1;
        else if (ch === "}") rootDepth -= 1;
        return;
      }

      if (mode === "colon") {
        if (ch === ":") mode = "open";
        else if (!/\s/.test(ch))
          throw new Error(
            `The file is not an export: \`${pendingKey}\` is not a key.`,
          );
        return;
      }

      // `open`: the value of a key this reader reads has to be a list.
      if (ch === "[") {
        list = pendingKey === "captures" ? "captures" : "records";
        if (list === "captures" && !sawRecords)
          throw new Error(
            "The file lists pictures before its records; this reader needs the records first.",
          );
        if (list === "records") sawRecords = true;
        mode = "elements";
        return;
      }
      if (/\s/.test(ch)) return;
      throw new Error(
        `The file is not an export: \`${pendingKey}\` is not a list.`,
      );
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
    const stopped: string = mode;
    if (stopped === "elements" || stopped === "element") {
      throw new Error(
        `The file ended before the ${list} list did; it is not a complete export.`,
      );
    }
    if (rootDepth !== 0) {
      throw new Error(
        "The file ended inside its document; it is not a complete export.",
      );
    }
    if (!sawRecords) {
      throw new Error("The file is not an export: `records` is not a key.");
    }
    return { seen, captures, bytes };
  })();
}

/**
 * One picture out of a version 2 backup, checked against the record that names
 * it.
 *
 * The seal covers the record, and the record says which files its pages carry
 * and what each file hashes to — so a picture can be held to the same standard
 * as a record without the seal having to cover image bytes: recompute the hash
 * and compare it with the one the sealed record declares. That is why a restored
 * dossier with a doctored screenshot is refused here rather than filed, and why
 * an image the record does not name is refused too: a file in an audit's capture
 * directory that no page mentions is a picture presented as evidence of
 * something the dossier never claimed.
 */
export interface CaptureCheck {
  ok: boolean;
  audit: string;
  file: string;
  bytes: Buffer | null;
  reason: string | null;
}

/** Mirrors the store's own filename rule (server/store.ts); a picture has to be
 *  addressable by the read path or it is not evidence anybody can open. */
const SAFE_CAPTURE_FILE = /^[a-z0-9-]{1,48}\.png$/;

export function checkRestoredCapture(
  value: unknown,
  record: AuditResult | undefined,
): CaptureCheck {
  const entry = value as {
    audit?: unknown;
    file?: unknown;
    data?: unknown;
    sha256?: unknown;
  } | null;
  const audit = typeof entry?.audit === "string" ? entry.audit : "";
  const file = typeof entry?.file === "string" ? entry.file : "";
  const refuse = (reason: string): CaptureCheck => ({
    ok: false,
    audit: audit || "(no audit)",
    file: file || "(no file)",
    bytes: null,
    reason: sentence(reason),
  });

  if (!entry || typeof entry !== "object")
    return refuse("The picture is not an object.");
  if (!SAFE_ID.test(audit))
    return refuse("The picture names no audit, so it cannot be filed.");
  if (!SAFE_CAPTURE_FILE.test(file))
    return refuse("The picture's file name is not one this store writes.");
  if (!record)
    return refuse(
      "Its audit is not in this store, so the picture has nothing to belong to.",
    );

  const declared = record.crawl?.pages
    ?.flatMap((page) => capturesOf(page))
    .find((capture) => capture.file === file);
  if (!declared)
    return refuse(
      "The record does not name this picture; only the captures its pages declare are part of a dossier.",
    );

  if (typeof entry.data !== "string" || entry.data.length === 0)
    return refuse("The picture carries no bytes.");
  const bytes = Buffer.from(entry.data, "base64");
  // Node's decoder drops anything that is not base64 rather than failing, so an
  // empty result is how a corrupt payload announces itself here.
  if (bytes.length === 0)
    return refuse(
      "The picture does not decode; the file was edited or truncated.",
    );

  const actual = sha256(bytes);
  if (typeof entry.sha256 === "string" && entry.sha256 !== actual)
    return refuse(
      `The picture's bytes hash to ${actual.slice(0, 12)}… and the file claims ${entry.sha256.slice(0, 12)}…; it was altered in transit.`,
    );
  if (declared.sha256 && declared.sha256 !== actual)
    return refuse(
      `The sealed record names ${declared.sha256.slice(0, 12)}… for this picture and its bytes hash to ${actual.slice(0, 12)}…; the image was altered after it was captured.`,
    );

  return { ok: true, audit, file, bytes, reason: null };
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
  return EvidenceLedger.verifySignature(
    seal.root,
    seal.signature,
    keyMaterial,
    typeof seal.recordDigest === "string" ? seal.recordDigest : null,
  )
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

  /*
   * The record's own fields, checked against the digest the seal carries.
   *
   * Only for a version-2 seal: a version-1 seal commits to the chain and not to
   * the record, so refusing an old record for not having a digest would turn
   * every dossier written before this existed into un-restorable evidence. The
   * digest is inside the signature, so a record edited together with its digest
   * still fails below.
   */
  if (typeof seal.recordDigest === "string") {
    const actual = EvidenceLedger.recordDigestOf(value);
    if (actual !== seal.recordDigest)
      return refuse(
        `The record does not hash to the digest in its seal (${actual.slice(0, 12)}… against ${seal.recordDigest.slice(0, 12)}…); a field was edited after it was sealed`,
      );
  }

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
