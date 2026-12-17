import { useState } from "react";
import {
  BadgeCheck,
  Fingerprint,
  Loader2,
  ShieldAlert,
  ShieldX,
} from "lucide-react";
import type { AuditResult } from "../types";
import { api } from "../api";
import type { T } from "../i18n";
import type { VerifyAuditResponse } from "../api";
import { KeyValue, Notice } from "./ui";

interface Verification {
  chain: { ok: boolean; brokenAt: number | null; reason: string | null };
  rootMatches: boolean;
  recordMatches?: boolean | null;
  ledgerVersion?: number;
  seal: Record<string, unknown>;
  instructions: string;
}

export function Evidence({
  result,
  t,
  shareToken,
}: {
  result: AuditResult;
  t: T;
  /** Present when the report was opened from a share link. */
  shareToken?: string;
}) {
  const shared = Boolean(shareToken);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [publicVerification, setPublicVerification] =
    useState<VerifyAuditResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      if (shared) {
        setPublicVerification(await api.verifyAudit(result.id));
      } else {
        setVerification(await api.verifyEvidence(result.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /*
   * Three answers, not two.
   *
   * The badge used to be `chain.ok && rootMatches`, which was the whole claim
   * while a seal committed only to the hash chain. Now that a seal can also sign
   * the record's fields, that boolean cannot tell "the dossier is intact" from
   * "the chain is intact and the record was never covered" — and a version-1
   * seal would have kept the green badge while proving less than it appears to.
   * `recordMatches === null` is the version-1 case: not covered, not altered.
   */
  const chainVerified = verification
    ? verification.chain.ok && verification.rootMatches
    : false;
  const recordCovered = verification?.recordMatches === true;
  const recordAltered = verification?.recordMatches === false;
  const recordDigest =
    typeof verification?.seal.recordDigest === "string"
      ? verification.seal.recordDigest
      : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0">
        <KeyValue
          items={[
            { key: t("evidence.entries"), value: `${result.ledger.length}` },
            { key: t("evidence.root"), value: result.seal.root, mono: true },
            {
              key: t("evidence.seal"),
              value: `${result.seal.signatureAlgorithm} · ${result.seal.signature.slice(0, 32)}…`,
              mono: true,
            },
            { key: t("evidence.key"), value: result.seal.keyId, mono: true },
            {
              key: t("evidence.sealedAt"),
              value: new Date(result.seal.sealedAt).toLocaleString(),
            },
          ]}
        />

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={verify}
            disabled={busy}
            className="btn btn-secondary"
          >
            {busy ? (
              <Loader2 size={15} className="animate-spin" aria-hidden />
            ) : (
              <Fingerprint size={15} aria-hidden />
            )}
            {busy ? t("evidence.verifyRunning") : t("action.verify")}
          </button>
          {publicVerification && (
            <span
              className={`badge ${
                publicVerification.chain.ok ? "badge-pass" : "badge-fail"
              }`}
            >
              {publicVerification.chain.ok ? (
                <BadgeCheck size={13} aria-hidden />
              ) : (
                <ShieldX size={13} aria-hidden />
              )}
              {publicVerification.chain.ok
                ? t("evidence.chainInto")
                : t("evidence.broken")}
            </span>
          )}
          {verification && (
            <span
              className={`badge ${
                recordAltered || !chainVerified
                  ? "badge-fail"
                  : recordCovered
                    ? "badge-pass"
                    : "badge-warn"
              }`}
            >
              {recordAltered || !chainVerified ? (
                <ShieldX size={13} aria-hidden />
              ) : recordCovered ? (
                <BadgeCheck size={13} aria-hidden />
              ) : (
                <ShieldAlert size={13} aria-hidden />
              )}
              {recordAltered
                ? t("evidence.alteredBadge")
                : !chainVerified
                  ? t("evidence.broken")
                  : recordCovered
                    ? t("evidence.verifiedRecord")
                    : t("evidence.notCoveredBadge")}
            </span>
          )}
          {error && <span className="text-[13px] text-fail">{error}</span>}
        </div>

        {verification && (
          <div className="mt-4">
            <KeyValue
              items={[
                {
                  key: t("evidence.ledgerVersion"),
                  value: `v${verification.ledgerVersion ?? 1}`,
                  mono: true,
                },
                {
                  key: t("evidence.recordDigest"),
                  value: recordDigest
                    ? `${recordDigest.slice(0, 32)}…`
                    : t("evidence.notInSeal"),
                  mono: recordDigest !== null,
                },
                {
                  key: t("evidence.cover"),
                  value: recordCovered
                    ? t("evidence.covered")
                    : recordAltered
                      ? t("evidence.altered")
                      : t("evidence.notCovered"),
                },
              ]}
            />
          </div>
        )}

        {verification && (
          <div className="mt-4">
            {!chainVerified ? (
              <Notice tone="warn">
                {verification.chain.reason ??
                  `The stored chain root does not match the last entry (${verification.rootMatches ? "match" : "mismatch"}). The evidence must not be relied on.`}
              </Notice>
            ) : recordAltered ? (
              <Notice tone="warn">{t("evidence.alteredNote")}</Notice>
            ) : recordCovered ? (
              <Notice>{verification.instructions}</Notice>
            ) : (
              <Notice tone="warn">{t("evidence.notCoveredNote")}</Notice>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0">
        <p className="label mb-2">{t("evidence.chainEntries")}</p>
        <div
          tabIndex={0}
          role="region"
          aria-label={t("evidence.chainEntries")}
          className="max-h-[260px] overflow-y-auto rounded-[var(--r-control)] border border-line-soft"
        >
          <ul className="divide-y divide-line-soft">
            {result.ledger.map((entry) => (
              <li
                key={entry.seq}
                className="flex items-center gap-3 px-3 py-2 font-mono text-[11.5px]"
              >
                <span className="tabular w-6 shrink-0 text-ink-3">
                  {entry.seq}
                </span>
                <span className="w-[150px] shrink-0 truncate text-ink-2">
                  {entry.type}
                </span>
                <span className="min-w-0 flex-1 truncate" title={entry.subject}>
                  {entry.subject}
                </span>
                <span className="shrink-0 text-ink-3">
                  {entry.chain.slice(0, 12)}…
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
