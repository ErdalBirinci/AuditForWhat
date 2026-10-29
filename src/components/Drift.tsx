import { ArrowRight } from "lucide-react";
import type { T } from "../i18n";
import { DRIFT_LISTED, regressions, type DriftEntry } from "../shared/drift";
import { Section } from "./ui";

/**
 * What the site itself changed between two audits.
 *
 * The comparison above answers which controls moved, and it is right to: a
 * client who fixed one thing wants to see that one thing. But a control can
 * hold its verdict while the site underneath it changes — a new pixel from a
 * vendor already failing the same control, a header quietly dropped, a banner
 * whose decline button was relabelled — and that change would never appear in a
 * findings diff. So this reads the observations and names them.
 *
 * Direction is shown per row rather than by ordering the list into good news
 * and bad news: the reader needs to see a fix and a regression next to each
 * other, because that is what the site actually did.
 *
 * The list is capped at `DRIFT_LISTED`, the same number the dossier prints, so
 * a reader comparing the export with the screen finds the same rows and the
 * same count of the ones neither lists.
 */

export function ObservationDrift({
  entries,
  t,
}: {
  entries: DriftEntry[];
  t: T;
}) {
  const worse = new Set(
    regressions(entries).map(
      (entry) =>
        `${entry.area}|${entry.kind}|${entry.subject}|${entry.before}|${entry.after}`,
    ),
  );

  return (
    <Section title={t("drift.title")} description={t("drift.description")}>
      {entries.length === 0 ? (
        <p className="text-[12.5px] text-ink-2">{t("drift.none")}</p>
      ) : (
        <ul className="text-[12.5px]" role="list" aria-label={t("drift.title")}>
          {entries.slice(0, DRIFT_LISTED).map((entry) => {
            const key = `${entry.area}|${entry.kind}|${entry.subject}|${entry.before}|${entry.after}`;
            const isWorse = worse.has(key);
            return (
              <li
                key={key}
                className="grid grid-cols-[86px_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 border-t border-line-soft py-2 first:border-t-0 first:pt-0"
              >
                <span className="label">{t(`drift.area.${entry.area}`)}</span>
                <span className="min-w-0">
                  <span className="font-medium text-ink">{entry.subject}</span>
                  <span className="tabular ml-2 inline-flex items-center gap-1.5 text-ink-3">
                    {entry.before ?? "—"}
                    <ArrowRight size={10} aria-hidden />
                    {entry.after ?? "—"}
                  </span>
                  {/* The verb is the fact; the colour is the reading of it. */}
                  <span
                    className="ml-2"
                    style={{
                      color: isWorse
                        ? "var(--color-fail)"
                        : "var(--color-pass)",
                    }}
                  >
                    {t(`drift.${entry.kind}`)}
                  </span>
                </span>
              </li>
            );
          })}
          {entries.length > DRIFT_LISTED && (
            <li className="border-t border-line-soft pt-2 text-ink-3">
              {t("drift.more").replace(
                "{n}",
                String(entries.length - DRIFT_LISTED),
              )}
            </li>
          )}
        </ul>
      )}
    </Section>
  );
}
