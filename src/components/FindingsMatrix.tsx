import type { FrameworkAssessment } from "../types";
import { FRAMEWORK_SHORT, severityLabel, type Locale, type T } from "../i18n";

/**
 * Non-conforming findings, as a grid of instrument against severity.
 *
 * A list answers "what is wrong"; it cannot answer "where is it concentrated",
 * which is the question that decides what gets fixed first when there is time
 * for one thing. A grid is also the rare case where the honest shape and the
 * readable one are the same thing: this is tabular data, so it is a `<table>`
 * with real headers rather than a div grid wearing the costume of one.
 *
 * Cells count only findings that need work — `fail` and `warn`. A `pass` cell
 * would be a zero everywhere on a report that is already filtered for
 * problems, and a `manual` count belongs to the reviewer's workload, not to
 * the compliance picture.
 */
const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

export function FindingsMatrix({
  frameworks,
  locale,
  t,
}: {
  frameworks: FrameworkAssessment[];
  locale: Locale;
  t: T;
}) {
  const rows = frameworks
    .filter((f) => f.binding)
    .map((f) => {
      const counts = SEVERITIES.map(
        (severity) =>
          f.findings.filter(
            (finding) =>
              finding.severity === severity &&
              (finding.verdict === "fail" || finding.verdict === "warn"),
          ).length,
      );
      return {
        id: f.id,
        name: FRAMEWORK_SHORT[f.id],
        counts,
        total: counts.reduce((sum, count) => sum + count, 0),
      };
    })
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total);

  if (rows.length === 0) return null;

  // One instrument with nine findings must not set the tint for every other
  // cell to near-invisible. The scale is by the largest cell in this grid, so
  // the heat is relative to what the reader is actually comparing.
  const peak = Math.max(1, ...rows.flatMap((row) => row.counts));
  const columnTotals = SEVERITIES.map((_, index) =>
    rows.reduce((sum, row) => sum + (row.counts[index] ?? 0), 0),
  );
  const grandTotal = columnTotals.reduce((sum, count) => sum + count, 0);

  return (
    <div tabIndex={0} className="overflow-x-auto">
      <table className="w-full border-collapse text-[12.5px]">
        <caption className="sr-only">{t("matrix.caption")}</caption>
        <thead>
          <tr>
            <th scope="col" className="label pb-2 pr-3 text-left font-medium">
              {t("matrix.instrument")}
            </th>
            {SEVERITIES.map((severity) => (
              <th
                key={severity}
                scope="col"
                className="label px-1 pb-2 text-center font-medium"
              >
                {severityLabel(locale, severity)}
              </th>
            ))}
            <th scope="col" className="label pb-2 pl-3 text-right font-medium">
              {t("matrix.total")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-line-soft">
              <th
                scope="row"
                className="py-2 pr-3 text-left font-medium text-ink"
              >
                {row.name}
              </th>
              {row.counts.map((count, index) => (
                <td
                  key={`${row.id}-${index}`}
                  className="px-1 py-2 text-center"
                >
                  <span
                    className="tabular inline-flex h-7 min-w-7 items-center justify-center rounded-[var(--r-inner)] px-1.5 font-medium"
                    title={`${row.name} · ${
                      SEVERITIES[index]
                        ? severityLabel(locale, SEVERITIES[index])
                        : ""
                    }: ${count}`}
                    style={{
                      background:
                        count > 0
                          ? `color-mix(in srgb, var(--color-fail) ${8 + (count / peak) * 26}%, transparent)`
                          : "transparent",
                      color:
                        count > 0 ? "var(--color-fail)" : "var(--color-ink-3)",
                    }}
                  >
                    {count > 0 ? count : "·"}
                  </span>
                </td>
              ))}
              <td className="tabular py-2 pl-3 text-right font-semibold text-ink">
                {row.total}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line">
            <th
              scope="row"
              className="py-2 pr-3 text-left font-semibold text-ink"
            >
              {t("matrix.total")}
            </th>
            {columnTotals.map((count, index) => (
              <td
                key={`total-${index}`}
                className="tabular px-1 py-2 text-center font-semibold text-ink"
              >
                {count > 0 ? count : "·"}
              </td>
            ))}
            <td className="tabular py-2 pl-3 text-right font-semibold text-ink">
              {grandTotal}
            </td>
          </tr>
        </tfoot>
      </table>
      {/* A legend the cells themselves cannot carry: the tint is continuous,
          so its range is stated in words rather than left to be guessed. */}
      <p className="mt-2.5 text-[11.5px] text-ink-3">{t("matrix.legend")}</p>
    </div>
  );
}
