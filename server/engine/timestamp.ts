import crypto from "node:crypto";
import { config } from "../config.js";

/**
 * A trusted time anchor for the seal.
 *
 * The HMAC proves the record has not changed since it was sealed, and proves
 * nothing about *when* it was sealed: `sealedAt` is the engine's own clock, and
 * an operator who controls the host controls that clock. An RFC 3161 timestamp
 * from a third-party authority binds the seal root to a time somebody else
 * attests to, which is the half of "tamper-evident" a signature cannot supply
 * on its own.
 *
 * What this module verifies locally is the binding: the token's messageImprint
 * must be the SHA-256 of our root. That is the part a reader can check without
 * trusting anybody's certificate chain. The TSA's own CMS signature over the
 * token is deliberately not validated here — validating it needs the TSA's
 * certificate and a CMS implementation, and pretending to do it with a partial
 * parser would produce the worst outcome available: a "verified" that means
 * less than the reader thinks. The raw token is stored, base64, with the
 * command that checks it properly (`openssl ts -verify`), and the record says
 * which half was checked.
 */

export interface TrustedTimestamp {
  /** `stamped` = a token came back and its imprint is our root. */
  state: "stamped" | "rejected" | "unavailable";
  /** The TSA the request was sent to, without its query string. */
  authority: string | null;
  /** The time the token asserts, ISO 8601, when it could be read. */
  genTime: string | null;
  /** The root that was sent, hex. */
  imprint: string;
  /** Whether the token's messageImprint equals `imprint`. */
  imprintMatches: boolean;
  /** The DER token, base64, or null when none came back. */
  token: string | null;
  /** Why no usable token exists, when one does not. */
  reason: string | null;
  /** How a reader checks the TSA's signature over the token themselves. */
  verification: string;
}

/** id-sha256, DER-encoded as an OBJECT IDENTIFIER (tag and length included). */
const SHA256_OID = Buffer.from("0609608648016503040201", "hex");
/** The same OID's value, which is what a parsed TLV holds. */
const SHA256_OID_VALUE = Buffer.from("608648016503040201", "hex");

interface Tlv {
  tag: number;
  length: number;
  valueStart: number;
  valueEnd: number;
}

function readTlv(
  buffer: Buffer,
  offset: number,
  end = buffer.length,
): Tlv | null {
  if (offset + 2 > end) return null;
  const tag = buffer[offset] as number;
  const first = buffer[offset + 1] as number;
  let length: number;
  let header = 2;
  if (first < 0x80) {
    length = first;
  } else {
    const bytes = first & 0x7f;
    // Five length bytes is beyond anything a timestamp response needs; refusing
    // it keeps a malformed response from being read as a very large one.
    if (bytes === 0 || bytes > 4 || offset + 2 + bytes > end) return null;
    length = 0;
    for (let i = 0; i < bytes; i += 1) {
      length = length * 256 + (buffer[offset + 2 + i] as number);
    }
    header = 2 + bytes;
  }
  const valueStart = offset + header;
  const valueEnd = valueStart + length;
  if (valueEnd > end) return null;
  return { tag, length, valueStart, valueEnd };
}

function encodeLength(length: number): Buffer {
  if (length < 0x80) return Buffer.from([length]);
  const bytes: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining = Math.floor(remaining / 256);
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function tlv(tag: number, value: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), encodeLength(value.length), value]);
}

function integer(value: number): Buffer {
  if (value === 0) return tlv(0x02, Buffer.from([0]));
  const bytes: number[] = [];
  let remaining = value;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining = Math.floor(remaining / 256);
  }
  // DER integers are signed: a high bit needs a leading zero to stay positive.
  if (((bytes[0] as number) & 0x80) !== 0) bytes.unshift(0);
  return tlv(0x02, Buffer.from(bytes));
}

/**
 * A DER `TimeStampReq` for one SHA-256 digest.
 *
 * `certReq` is true so the response carries the TSA certificate: a reader who
 * wants to check the token's signature needs it, and asking at request time is
 * the only way to get it into the token.
 */
export function encodeTimeStampRequest(rootHex: string, nonce = 1): Buffer {
  const digest = Buffer.from(rootHex, "hex");
  if (digest.length !== 32) {
    throw new Error("A timestamp request needs a 32-byte SHA-256 digest.");
  }
  /* AlgorithmIdentifier with explicit NULL parameters. DER allows the
     parameters to be absent, and several authorities accept that — freetsa
     answers "the data submitted has the wrong format" to it. OpenSSL's own
     `openssl ts -query` writes the NULL, so the wire format every TSA is
     tested against carries it, and this one does too. */
  const algorithm = tlv(
    0x30,
    Buffer.concat([SHA256_OID, Buffer.from([0x05, 0x00])]),
  );
  const messageImprint = tlv(
    0x30,
    Buffer.concat([algorithm, tlv(0x04, digest)]),
  );
  return tlv(
    0x30,
    Buffer.concat([
      integer(1),
      messageImprint,
      integer(nonce >>> 0),
      tlv(0x01, Buffer.from([0xff])),
    ]),
  );
}

/** Every TLV in the document, in order, including the ones nested in an
 *  OCTET STRING that carries DER (TSTInfo inside a CMS eContent). */
function flatten(buffer: Buffer): Tlv[] {
  const out: Tlv[] = [];
  const walk = (start: number, end: number, depth: number): void => {
    let offset = start;
    while (offset < end) {
      const entry = readTlv(buffer, offset, end);
      if (!entry) return;
      out.push(entry);
      if (depth < 12) {
        if (entry.tag === 0x04) {
          const first = buffer[entry.valueStart];
          if (
            entry.length > 2 &&
            (first === 0x30 || first === 0x31 || first === 0x02)
          ) {
            walk(entry.valueStart, entry.valueEnd, depth + 1);
          }
        } else if (
          entry.tag === 0x30 ||
          entry.tag === 0x31 ||
          entry.tag === 0xa0 ||
          entry.tag === 0xa1 ||
          entry.tag === 0xa3
        ) {
          walk(entry.valueStart, entry.valueEnd, depth + 1);
        }
      }
      offset = entry.valueEnd;
    }
  };
  const root = readTlv(buffer, 0);
  if (root) {
    walk(0, buffer.length, 0);
  }
  return out;
}

/**
 * Read a `TimeStampResp`: its status, its asserted time, and whether its
 * messageImprint is the digest we sent.
 *
 * The status is read structurally — the response is a SEQUENCE whose first
 * child is PKIStatusInfo, whose first child is the status INTEGER — because a
 * search for "0" in a binary document finds one everywhere. The imprint is
 * found by locating the SHA-256 OID and taking the 32-byte OCTET STRING beside
 * it, which is stable across the CMS wrappers TSAs actually return.
 */
export function parseTimeStampResponse(
  der: Buffer,
  expectedRootHex: string,
): {
  granted: boolean;
  status: number | null;
  genTime: string | null;
  imprintMatches: boolean;
  token: Buffer | null;
} {
  const outer = readTlv(der, 0);
  if (!outer || outer.tag !== 0x30) {
    return {
      granted: false,
      status: null,
      genTime: null,
      imprintMatches: false,
      token: null,
    };
  }

  const statusInfo = readTlv(der, outer.valueStart, outer.valueEnd);
  let status: number | null = null;
  if (statusInfo && statusInfo.tag === 0x30) {
    const statusValue = readTlv(
      der,
      statusInfo.valueStart,
      statusInfo.valueEnd,
    );
    if (statusValue && statusValue.tag === 0x02) {
      status = 0;
      for (let i = statusValue.valueStart; i < statusValue.valueEnd; i += 1) {
        status = (status as number) * 256 + (der[i] as number);
      }
    }
  }

  const entries = flatten(der);
  let genTime: string | null = null;
  const imprints: string[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i] as Tlv;
    if (entry.tag === 0x18) {
      const text = der
        .subarray(entry.valueStart, entry.valueEnd)
        .toString("ascii");
      if (/^\d{14}Z$/.test(text) && !genTime) {
        genTime = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}T${text.slice(8, 10)}:${text.slice(10, 12)}:${text.slice(12, 14)}Z`;
      }
    }
    if (
      entry.tag === 0x06 &&
      der.subarray(entry.valueStart, entry.valueEnd).equals(SHA256_OID_VALUE)
    ) {
      /* The digest is the next 32-byte OCTET STRING after the algorithm, not
         necessarily the very next TLV: a real AlgorithmIdentifier carries NULL
         parameters (05 00), and every TSA tested writes them. Looking only at
         `entries[i + 1]` read the NULL, found no digest, and reported a token
         that had just been granted as if it bound a different root. */
      for (let j = i + 1; j < Math.min(entries.length, i + 3); j += 1) {
        const candidate = entries[j] as Tlv;
        if (candidate.tag === 0x05) continue;
        if (candidate.tag === 0x04 && candidate.length === 32) {
          imprints.push(
            der
              .subarray(candidate.valueStart, candidate.valueEnd)
              .toString("hex"),
          );
        }
        break;
      }
    }
  }

  const expected = expectedRootHex.toLowerCase();
  return {
    granted: status === 0 || status === 1,
    status,
    genTime,
    imprintMatches: imprints.includes(expected),
    token: status === 0 || status === 1 ? der : null,
  };
}

function verificationCommand(tokenPath: string): string {
  return `openssl ts -verify -data <the seal root bytes> -in ${tokenPath} -CAfile <tsa-chain.pem>`;
}

/**
 * Ask the configured authority to timestamp one root.
 *
 * Never throws and never blocks the audit for longer than `TSA_TIMEOUT_MS`: a
 * timestamp is an enhancement to the evidence, and losing one must cost a line
 * in the record rather than the record itself. When `TSA_URL` is empty this is
 * not called at all.
 */
export async function anchorRoot(
  rootHex: string,
  options: { url?: string; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<TrustedTimestamp> {
  const url = (options.url ?? config.ledger.tsaUrl).trim();
  const authority = url ? safeOrigin(url) : null;
  const base: TrustedTimestamp = {
    state: "unavailable",
    authority,
    genTime: null,
    imprint: rootHex,
    imprintMatches: false,
    token: null,
    reason: null,
    verification: verificationCommand("<token.der>"),
  };
  if (!url) {
    return { ...base, reason: "no TSA_URL is configured on this engine" };
  }
  if (!/^https?:\/\//i.test(url)) {
    return { ...base, reason: "TSA_URL is not an http(s) address" };
  }

  const nonce = crypto.randomBytes(8).readUInt32BE(0);
  let request: Buffer;
  try {
    request = encodeTimeStampRequest(rootHex, nonce);
  } catch (error) {
    return {
      ...base,
      reason: error instanceof Error ? error.message : String(error),
    };
  }

  try {
    const response = await (options.fetchImpl ?? fetch)(url, {
      method: "POST",
      headers: { "content-type": "application/timestamp-query" },
      body: request,
      signal: AbortSignal.timeout(
        options.timeoutMs ?? config.ledger.tsaTimeoutMs,
      ),
    });
    if (!response.ok) {
      return {
        ...base,
        reason: `the timestamp authority answered HTTP ${response.status}`,
      };
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) {
      return { ...base, reason: "the timestamp authority returned no body" };
    }
    const parsed = parseTimeStampResponse(bytes, rootHex);
    if (!parsed.granted) {
      return {
        ...base,
        state: "rejected",
        genTime: parsed.genTime,
        token: parsed.token?.toString("base64") ?? null,
        reason: `the timestamp authority refused the request (status ${parsed.status ?? "unknown"})`,
      };
    }
    return {
      ...base,
      state: parsed.imprintMatches ? "stamped" : "rejected",
      genTime: parsed.genTime,
      imprintMatches: parsed.imprintMatches,
      token: parsed.token?.toString("base64") ?? null,
      reason: parsed.imprintMatches
        ? null
        : "the token came back with a messageImprint that is not this seal root",
    };
  } catch (error) {
    return {
      ...base,
      reason:
        error instanceof Error && error.name === "TimeoutError"
          ? "the timestamp authority did not answer before the timeout"
          : error instanceof Error
            ? error.message
            : String(error),
    };
  }
}

function safeOrigin(url: string): string | null {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}
