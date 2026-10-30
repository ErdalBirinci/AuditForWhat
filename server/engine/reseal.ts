import { EvidenceLedger } from "./ledger.js";
import type { AuditResult } from "../types.js";

/**
 * Moving an existing dossier onto a seal that covers the record.
 *
 * A version-1 seal commits to the chain root and nothing else: the entries'
 * digests are of payloads that were thrown away, so `subject`, `type`, a score
 * or a finding could be edited after sealing and verification would still pass.
 * That was measured, not suspected — changing a sealed entry's `subject` and
 * leaving its digest alone verified clean.
 *
 * A version-2 seal adds one field, `recordDigest`: the hash of the record
 * without its seal, ledger included. The digest is signed together with the
 * root, so editing a record and recomputing the digest fails the HMAC. Records
 * written from now on get that at seal time; this is how the ones written
 * before it get it.
 *
 * What the migration cannot do is bind the past. The payloads behind the old
 * entries are gone, and no amount of re-hashing brings them back, so `migratedAt`
 * is written down and `previousSignature` is kept: a reader can see that the
 * root is the one sealed earlier, and that the record's fields were committed to
 * later than that root. Claiming otherwise would be the strongest possible
 * misstatement in a file whose job is to be trusted.
 */
export type ResealStatus = "bound" | "migrated" | "foreign-key" | "unsealed";

export interface ResealOutcome {
  status: ResealStatus;
  record: AuditResult;
  recordDigest: string | null;
}

export function resealIfLegacy(
  record: AuditResult,
  keyMaterial: string,
  keyId: string,
  now: Date = new Date(),
): ResealOutcome {
  const seal = record.seal;
  if (
    !seal ||
    typeof seal.root !== "string" ||
    typeof seal.signature !== "string"
  )
    return { status: "unsealed", record, recordDigest: null };

  if (typeof seal.recordDigest === "string")
    return { status: "bound", record, recordDigest: seal.recordDigest };

  /*
   * A record sealed under a key this host does not hold is left exactly as it
   * is. Re-signing it here would replace an honest "sealed elsewhere" with this
   * host's signature over content it cannot vouch for.
   */
  if (seal.keyId !== keyId)
    return { status: "foreign-key", record, recordDigest: null };

  const recordDigest = EvidenceLedger.recordDigestOf(record);
  return {
    status: "migrated",
    recordDigest,
    record: {
      ...record,
      seal: {
        ...seal,
        ledgerVersion: 2,
        recordDigest,
        migratedAt: now.toISOString(),
        previousSignature: seal.signature,
        signature: EvidenceLedger.sign(seal.root, recordDigest, keyMaterial),
        verificationInstructions: EvidenceLedger.instructions(recordDigest),
      },
    },
  };
}
