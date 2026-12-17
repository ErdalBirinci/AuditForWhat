import type { AuditResult } from "../types";
import type { Locale, T } from "../i18n";
import { verdictLabel } from "../i18n";
import { VerdictBadge } from "./ui";

/**
 * The report's sticky summary bar.
 *
 * A dossier is long enough that the score and the verdict scroll out of view
 * within the first screen. This bar keeps the three facts a reader checks
 * while reading — score, verdict, open/blocking counts — and the jump links to
 * the sections they act on, without taking a permanent row of the document.
 */
export function StickySummary({
  result,
  baseline,
  locale,
  t,
}: {
  result: AuditResult;
  baseline?: AuditResult | null;
  locale: Locale;
  t: T;
}) {
  const binding = result.frameworks.filter((framework) => framework.binding);
  const findings = binding.flatMap((framework) => framework.findings);
  const open = findings.filter(
    (finding) => finding.verdict === "fail" || finding.verdict === "warn",
  ).length;
  const blocking = findings.filter(
    (finding) => finding.verdict === "fail",
  ).length;
  const delta = baseline
    ? result.scorecard.overall - baseline.scorecard.overall
    : null;
  let host = result.target;
  try {
    host = new URL(result.target).hostname;
  } catch {
    /* keep the raw target */
  }

  return (
    <div
      className="sticky top-0 z-30 -mx-1 mb-4 rounded-[var(--r-control)] border border-line bg-surface/95 px-4 py-2.5 shadow-[var(--shadow-card)] backdrop-blur print:hidden"
      role="region"
      aria-label={t("sticky.label")}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-0 max-w-[220px] truncate text-[13px] font-semibold">
          {host}
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="tabular text-[20px] font-semibold leading-none">
            {result.scorecard.overall}
          </span>
          <span className="text-[11px] text-ink-3">/100</span>
          {delta !== null && (
            <span
              className={`tabular text-[12px] font-medium ${
                delta > 0 ? "text-pass" : delta < 0 ? "text-fail" : "text-ink-3"
              }`}
            >
              {delta > 0 ? "+" : ""}
              {delta}
            </span>
          )}
        </span>
        <VerdictBadge
          verdict={result.scorecard.verdict}
          label={verdictLabel(locale, result.scorecard.verdict)}
        />
        <span className="hidden text-[12px] text-ink-2 sm:inline">
          {open} {t("sticky.open")} · {blocking} {t("sticky.blocking")}
        </span>
        <nav
          className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]"
          aria-label={t("sticky.label")}
        >
          <a className="link" href="#findings">
            {t("sticky.findings")}
          </a>
          <a className="link" href="#comparison">
            {t("sticky.compare")}
          </a>
          <a className="link" href="#actions">
            {t("sticky.actions")}
          </a>
        </nav>
      </div>
    </div>
  );
}
