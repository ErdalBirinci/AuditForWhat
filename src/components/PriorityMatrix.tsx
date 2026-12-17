import type { FrameworkAssessment } from "../types";
import { effortBand, type EffortBand } from "../lib/effort";
import type { T } from "../i18n";

const EFFORTS: { id: EffortBand; key: string }[] = [
  { id: "quick", key: "findings.effort.quick" },
  { id: "hours", key: "findings.effort.hours" },
  { id: "days", key: "findings.effort.days" },
  { id: "review", key: "findings.effort.review" },
];

const IMPACTS = [
  { id: "high", key: "priority.impact.high", tones: ["critical", "high"] },
  { id: "medium", key: "priority.impact.medium", tones: ["medium"] },
  { id: "low", key: "priority.impact.low", tones: ["low", "info"] },
] as const;

/**
 * Effort against impact, as a table.
 *
 * The instrument matrix answers where findings concentrate; this answers what
 * a team can act on today. Effort is the engine's band, and impact follows
 * severity, so the grid shows where open work piles up rather than inventing
 * a second score.
 */
export function PriorityMatrix({
  frameworks,
  t,
}: {
  frameworks: FrameworkAssessment[];
  t: T;
}) {
  const open = frameworks
    .filter((framework) => framework.binding)
    .flatMap((framework) => framework.findings)
    .filter(
      (finding) => finding.verdict === "fail" || finding.verdict === "warn",
    );
  if (open.length === 0) return null;

  const counts = new Map<string, number>();
  for (const finding of open) {
    const impact =
      IMPACTS.find((row) =>
        (row.tones as readonly string[]).includes(finding.severity),
      )?.id ?? "low";
    const effort = effortBand(finding);
    const key = `${impact}:${effort}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const peak = Math.max(1, ...counts.values());

  return (
    <div className="mt-6 border-t border-line pt-5">
      <h3 className="text-[14.5px] font-semibold">{t("priority.title")}</h3>
      <p className="mt-1.5 max-w-[70ch] text-[12.5px] leading-relaxed text-ink-2">
        {t("priority.description")}
      </p>
      <div className="mt-3 overflow-x-auto" tabIndex={0}>
        <table className="w-full border-collapse text-[12.5px]">
          <caption className="sr-only">{t("priority.caption")}</caption>
          <thead>
            <tr>
              <th scope="col" className="label pb-2 pr-3 text-left font-medium">
                {t("priority.impact")}
              </th>
              {EFFORTS.map((effort) => (
                <th
                  key={effort.id}
                  scope="col"
                  className="label px-1 pb-2 text-center font-medium"
                >
                  {t(effort.key).replace("Effort: ", "")}
                </th>
              ))}
              <th
                scope="col"
                className="label pb-2 pl-3 text-right font-medium"
              >
                {t("matrix.total")}
              </th>
            </tr>
          </thead>
          <tbody>
            {IMPACTS.map((impact) => {
              const rowTotal = EFFORTS.reduce(
                (sum, effort) =>
                  sum + (counts.get(`${impact.id}:${effort.id}`) ?? 0),
                0,
              );
              return (
                <tr key={impact.id} className="border-t border-line-soft">
                  <th
                    scope="row"
                    className="py-2 pr-3 text-left font-medium text-ink"
                  >
                    {t(impact.key)}
                  </th>
                  {EFFORTS.map((effort) => {
                    const count = counts.get(`${impact.id}:${effort.id}`) ?? 0;
                    return (
                      <td key={effort.id} className="px-1 py-2 text-center">
                        <span
                          className="tabular inline-flex h-7 min-w-7 items-center justify-center rounded-[var(--r-inner)] px-1.5 font-medium"
                          title={`${t(impact.key)} · ${t(effort.key)}: ${count}`}
                          style={{
                            background:
                              count > 0
                                ? `color-mix(in srgb, var(--color-${impact.id === "high" ? "fail" : impact.id === "medium" ? "warn" : "pass"}) ${8 + (count / peak) * 26}%, transparent)`
                                : "transparent",
                            color:
                              count > 0
                                ? `var(--color-${impact.id === "high" ? "fail" : impact.id === "medium" ? "warn" : "pass"})`
                                : "var(--color-ink-3)",
                          }}
                        >
                          {count > 0 ? count : "·"}
                        </span>
                      </td>
                    );
                  })}
                  <td className="tabular py-2 pl-3 text-right font-semibold text-ink">
                    {rowTotal}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
