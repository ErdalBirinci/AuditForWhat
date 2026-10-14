import { useState } from "react";
import { BadgeCheck, Fingerprint, Loader2, ShieldX } from "lucide-react";
import type { AuditResult } from "../types";
import { api } from "../api";
import type { T } from "../i18n";
import { KeyValue, Notice } from "./ui";

interface Verification {
  chain: { ok: boolean; brokenAt: number | null; reason: string | null };
  rootMatches: boolean;
  seal: Record<string, unknown>;
  instructions: string;
}

export function Evidence({ result, t }: { result: AuditResult; t: T }) {
  const [verification, setVerification] = useState<Verification | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await api.verifyEvidence(result.id);
      setVerification(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0">
        <KeyValue
          items={[
            { key: t("evidence.entries"), value: `${result.ledger.length}` },
            { key: t("evidence.root"), value: result.seal.root, mono: true },
            { key: t("evidence.seal"), value: `${result.seal.signatureAlgorithm} · ${result.seal.signature.slice(0, 32)}…`, mono: true },
            { key: t("evidence.key"), value: result.seal.keyId, mono: true },
            { key: t("evidence.sealedAt"), value: new Date(result.seal.sealedAt).toLocaleString() },
          ]}
        />

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={verify} disabled={busy} className="btn btn-secondary">
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Fingerprint size={15} aria-hidden />}
            {busy ? t("evidence.verifyRunning") : t("action.verify")}
          </button>
          {verification && (
            <span className={`badge ${verification.chain.ok && verification.rootMatches ? "badge-pass" : "badge-fail"}`}>
              {verification.chain.ok && verification.rootMatches ? <BadgeCheck size={13} aria-hidden /> : <ShieldX size={13} aria-hidden />}
              {verification.chain.ok && verification.rootMatches ? t("evidence.verified") : t("evidence.broken")}
            </span>
          )}
          {error && <span className="text-[13px] text-fail">{error}</span>}
        </div>

        {verification && (
          <div className="mt-4">
            {verification.chain.ok && verification.rootMatches ? (
              <Notice>
                {verification.instructions}
              </Notice>
            ) : (
              <Notice tone="warn">
                {verification.chain.reason ??
                  `The stored chain root does not match the last entry (${verification.rootMatches ? "match" : "mismatch"}). The evidence must not be relied on.`}
              </Notice>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0">
        <p className="label mb-2">{t("evidence.chainEntries")}</p>
        <div className="max-h-[260px] overflow-y-auto rounded-[var(--r-control)] border border-line-soft">
          <ul className="divide-y divide-line-soft">
            {result.ledger.map((entry) => (
              <li key={entry.seq} className="flex items-center gap-3 px-3 py-2 font-mono text-[11.5px]">
                <span className="tabular w-6 shrink-0 text-ink-3">{entry.seq}</span>
                <span className="w-[150px] shrink-0 truncate text-ink-2">{entry.type}</span>
                <span className="min-w-0 flex-1 truncate" title={entry.subject}>
                  {entry.subject}
                </span>
                <span className="shrink-0 text-ink-3">{entry.chain.slice(0, 12)}…</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
