import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Image as ImageIcon, RefreshCw } from "lucide-react";
import {
  api,
  ApiError,
  endpoint,
  type AuditRecord,
  type RecheckResponse,
} from "../api";
import type { T } from "../i18n";
import { capturesOf } from "../shared/captures";
import { authorizationHeader } from "../lib/token";
import { Notice, Section } from "./ui";

function CompareCapture({
  auditId,
  file,
  url,
  t,
}: {
  auditId: string;
  file: string | null;
  url: string;
  t: T;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!file) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setSource(null);
    setFailed(false);
    void fetch(
      endpoint(
        `/api/audits/${encodeURIComponent(auditId)}/screenshots/${encodeURIComponent(file)}`,
      ),
      { headers: authorizationHeader(), cache: "no-store" },
    )
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [auditId, file]);

  if (failed) {
    return (
      <div className="flex h-28 items-center justify-center rounded-[var(--r-inner)] border border-dashed border-line-soft text-[12px] text-ink-3">
        {t("fixverify.noCapture")}
      </div>
    );
  }
  return source ? (
    <img
      src={source}
      alt={`${t("fixverify.captureAlt")}: ${url}`}
      className="h-28 w-full rounded-[var(--r-inner)] border border-line-soft object-cover object-top"
    />
  ) : (
    <div
      className="h-28 w-full animate-pulse rounded-[var(--r-inner)] bg-surface"
      aria-hidden="true"
    />
  );
}

/**
 * Fix verification: re-read the pages the audit was built from and report
 * which controls moved. The engine saves the re-check as a new sealed record,
 * so the answer is evidence rather than an opinion about a fix.
 *
 * The stored before and after records are loaded when both exist, so the
 * updated report can place the two captures side by side for each re-read
 * page instead of describing the change only as counts.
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
  const [evidence, setEvidence] = useState<{
    before: AuditRecord;
    after: AuditRecord;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    setEvidence(null);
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

  useEffect(() => {
    if (!result) {
      setEvidence(null);
      return;
    }
    let cancelled = false;
    void Promise.all([
      api.getAudit(result.previous.id),
      api.getAudit(result.audit.id),
    ])
      .then(([before, after]) => {
        if (!cancelled) setEvidence({ before, after });
      })
      .catch(() => {
        if (!cancelled) setEvidence(null);
      });
    return () => {
      cancelled = true;
    };
  }, [result]);

  const pairs = useMemo(() => {
    if (!evidence || !result) return [];
    return result.pages
      .map((url) => {
        const beforePage = evidence.before.crawl.pages.find(
          (page) => page.url === url,
        );
        const afterPage = evidence.after.crawl.pages.find(
          (page) => page.url === url,
        );
        return {
          url,
          beforeFile: beforePage
            ? (capturesOf(beforePage)[0]?.file ?? null)
            : null,
          beforeAudit: evidence.before,
          afterFile: afterPage
            ? (capturesOf(afterPage)[0]?.file ?? null)
            : null,
          afterAudit: evidence.after,
        };
      })
      .filter((pair) => pair.beforeFile !== null || pair.afterFile !== null)
      .slice(0, 4);
  }, [evidence, result]);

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
        <div className="mt-4 space-y-4" aria-live="polite">
          <p className="tabular text-[14px] font-semibold">
            {t("fixverify.score")
              .replace("{before}", String(result.previous.score))
              .replace("{after}", String(result.audit.score))}
          </p>

          {pairs.length > 0 && (
            <div>
              <p className="label mb-2 flex items-center gap-1.5">
                <ImageIcon size={12} aria-hidden />
                {t("fixverify.evidence")}
              </p>
              <div className="grid gap-3 lg:grid-cols-2">
                {pairs.map((pair) => (
                  <div
                    key={pair.url}
                    className="rounded-[var(--r-control)] border border-line-soft p-3"
                  >
                    <p
                      className="truncate text-[12px] font-medium text-ink"
                      title={pair.url}
                    >
                      {pair.url}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <figure>
                        <figcaption className="label mb-1">
                          {t("fixverify.before")}
                        </figcaption>
                        <CompareCapture
                          auditId={pair.beforeAudit.id}
                          file={pair.beforeFile}
                          url={pair.url}
                          t={t}
                        />
                      </figure>
                      <figure>
                        <figcaption className="label mb-1">
                          {t("fixverify.after")}
                        </figcaption>
                        <CompareCapture
                          auditId={pair.afterAudit.id}
                          file={pair.afterFile}
                          url={pair.url}
                          t={t}
                        />
                      </figure>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-[11.5px] text-ink-3">
                {t("fixverify.evidenceNote")}
              </p>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["resolved", result.comparison.resolved, "var(--color-pass)"],
                [
                  "persisting",
                  result.comparison.persisting,
                  "var(--color-warn)",
                ],
                [
                  "introduced",
                  result.comparison.introduced,
                  "var(--color-fail)",
                ],
              ] as const
            ).map(([key, rows, tone]) => (
              <div
                key={key}
                className="rounded-[var(--r-control)] border border-line-soft border-t-[3px] p-3"
                style={{ borderTopColor: tone }}
              >
                <p className="label mb-1.5">
                  {t(`fixverify.${key}`)} · {rows.length}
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
