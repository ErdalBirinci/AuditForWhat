import { useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { api, ApiError, type RecheckResponse } from "../api";
import type { T } from "../i18n";
import { Notice, Section } from "./ui";

/**
 * Fix verification: re-read the pages the audit was built from and report
 * which controls moved. The engine saves the re-check as a new sealed record,
 * so the answer is evidence rather than an opinion about a fix.
 */
export function VerifyFixes({
  auditId,
  onOpenAudit,
  t,
}: {
  auditId: string;
  onOpenAudit?: (id: string) => void;
  t: T;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RecheckResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.recheckAudit(auditId));
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : t("fixverify.failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title={t("fixverify.title")}
      description={t("fixverify.description")}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={() => void run()}
        >
          <RefreshCw size={14} aria-hidden />
          {busy ? t("fixverify.running") : t("fixverify.action")}
        </button>
        {error && (
          <span role="status" className="text-[12.5px] text-fail">
            {error}
          </span>
        )}
      </div>

      {result && (
        <div className="mt-4 space-y-3" aria-live="polite">
          <p className="tabular text-[14px] font-semibold">
            {t("fixverify.score")
              .replace("{before}", String(result.previous.score))
              .replace("{after}", String(result.audit.score))}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["resolved", result.comparison.resolved],
                ["persisting", result.comparison.persisting],
                ["introduced", result.comparison.introduced],
              ] as const
            ).map(([key, rows]) => (
              <div
                key={key}
                className="rounded-[var(--r-control)] border border-line-soft p-3"
              >
                <p className="label mb-1.5">
                  {t(`verify.${key}`)} · {rows.length}
                </p>
                {rows.length === 0 ? (
                  <p className="text-[12px] text-ink-3">
                    {t("fixverify.none")}
                  </p>
                ) : (
                  <ul className="space-y-1 text-[12px]">
                    {rows.slice(0, 5).map((row) => (
                      <li key={row.id} className="leading-snug">
                        <span className="font-mono text-[11px] text-ink-3">
                          {row.id}
                        </span>{" "}
                        {row.title}
                      </li>
                    ))}
                    {rows.length > 5 && (
                      <li className="text-ink-3">
                        +{rows.length - 5} {t("fixverify.more")}
                      </li>
                    )}
                  </ul>
                )}
              </div>
            ))}
          </div>
          {result.comparison.unmeasured > 0 && (
            <Notice>
              {t("fixverify.unmeasured").replace(
                "{n}",
                String(result.comparison.unmeasured),
              )}
            </Notice>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-[12.5px] text-pass">
              <CheckCircle2 size={14} aria-hidden />
              {t("fixverify.saved")}
            </span>
            {onOpenAudit && (
              <button
                type="button"
                className="btn btn-quiet !min-h-[32px] !px-3 text-[12.5px]"
                onClick={() => onOpenAudit(result.audit.id)}
              >
                {t("fixverify.openNew")}
              </button>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
