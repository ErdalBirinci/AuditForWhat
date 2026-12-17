import { ArrowRight, Check, CirclePlus, RefreshCw, Timer } from "lucide-react";
import type { Comparison as Diff } from "../lib/compare";
import {
  FRAMEWORK_SHORT,
  severityLabel,
  verdictLabel,
  type Locale,
  type T,
} from "../i18n";
import { Delta, Sparkline } from "./charts";
import { Notice, Section, SeverityMark, VerdictBadge } from "./ui";

/**
 * Two audits side by side.
 *
 * The number at the top is the headline, but the lanes below it are the
 * answer: a score that moved four points could be four fixed controls or one
 * severe regression plus five minor wins, and those are not the same report.
 * Every group is therefore listed by name, not just counted.
 */

interface Lane {
  key: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  items: Diff["resolved"];
}

const CAP = 6;

function LaneRow({ lane, locale }: { lane: Lane; locale: Locale }) {
  return (
    <li className="border-t border-line-soft pt-3 first:border-t-0 first:pt-0">
      <p className="flex items-center gap-2 text-[13px] font-semibold">
        <span style={{ color: lane.color }} aria-hidden>
          {lane.icon}
        </span>
        {lane.label}
        <span className="tabular ml-auto text-ink-3">{lane.items.length}</span>
      </p>
      {lane.items.length === 0 ? (
        <p className="mt-1 text-[12.5px] text-ink-3">—</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {lane.items.slice(0, CAP).map((item) => (
            <li
              key={`${lane.key}-${item.id}`}
              className="flex items-start gap-2 text-[12.5px]"
            >
              <span className="mt-0.5 shrink-0">
                <SeverityMark
                  severity={item.severity}
                  label={severityLabel(locale, item.severity)}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-ink">{item.title}</span>
                <span className="tabular ml-1.5 text-ink-3">
                  {FRAMEWORK_SHORT[item.framework]}
                </span>
              </span>
              {/* A row whose verdict did not move is named by the lane, not by
                  two identical badges side by side. */}
              {item.before && item.after && item.before !== item.after && (
                <span className="flex shrink-0 items-center gap-1 text-ink-3">
                  <VerdictBadge
                    verdict={item.before}
                    label={verdictLabel(locale, item.before)}
                  />
                  <ArrowRight size={11} aria-hidden />
                  <VerdictBadge
                    verdict={item.after}
                    label={verdictLabel(locale, item.after)}
                  />
                </span>
              )}
            </li>
          ))}
          {lane.items.length > CAP && (
            <li className="text-[12px] text-ink-3">
              + {lane.items.length - CAP}
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

export function Comparison({
  diff,
  series,
  baselineLabel,
  locale,
  t,
}: {
  diff: Diff;
  series: { label: string; value: number }[];
  baselineLabel: string;
  locale: Locale;
  t: T;
}) {
  const lanes: Lane[] = [
    {
      key: "resolved",
      label: t("compare.resolved"),
      icon: <Check size={13} strokeWidth={2.6} />,
      color: "var(--color-pass)",
      items: diff.resolved,
    },
    {
      key: "introduced",
      label: t("compare.introduced"),
      icon: <CirclePlus size={13} strokeWidth={2.2} />,
      color: "var(--color-fail)",
      items: diff.introduced,
    },
    {
      key: "changed",
      label: t("compare.changed"),
      icon: <RefreshCw size={12} strokeWidth={2.2} />,
      color: "var(--color-warn)",
      items: diff.changed,
    },
    {
      key: "persisting",
      label: t("compare.persisting"),
      icon: <Timer size={13} strokeWidth={2.2} />,
      color: "var(--color-unknown)",
      items: diff.persisting,
    },
  ];
  const moved = lanes.reduce((sum, lane) => sum + lane.items.length, 0);

  return (
    <Section
      id="comparison"
      title={t("compare.title")}
      description={`${t("compare.baseline")}: ${baselineLabel}`}
    >
      {/* Two reports decided by different rule tables are not a measurement
          of the site. Saying so is the difference between a diff a client can
          act on and one that sends them hunting for a regression that exists
          only in the engine. */}
      {diff.ruleDrift.changed && (
        <div className="mb-5">
          <Notice tone="warn">
            {t("compare.ruleDrift")} {diff.ruleDrift.before} →{" "}
            {diff.ruleDrift.after}
          </Notice>
        </div>
      )}
      <div className="grid gap-7 sm:grid-cols-[minmax(0,200px)_1fr] sm:items-start">
        <div>
          <p className="label">{t("compare.score")}</p>
          <p className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular text-[30px] font-semibold leading-none tracking-[-0.03em]">
              {diff.scoreBefore}
            </span>
            <ArrowRight size={15} className="text-ink-3" aria-hidden />
            <span className="tabular text-[30px] font-semibold leading-none tracking-[-0.03em]">
              {diff.scoreAfter}
            </span>
            <Delta from={diff.scoreBefore} to={diff.scoreAfter} />
          </p>
          {series.length > 1 && (
            <div className="mt-4">
              <p className="label mb-1">{t("compare.history")}</p>
              <Sparkline points={series} label={t("compare.history")} />
            </div>
          )}
          <p className="mt-3 text-[12.5px] text-ink-2">
            {moved === 0
              ? t("compare.noChange")
              : `${moved} ${t("compare.controlsChanged")}`}
          </p>
        </div>

        <ul className="space-y-3" role="list" aria-label={t("compare.title")}>
          {lanes.map((lane) => (
            <LaneRow key={lane.key} lane={lane} locale={locale} />
          ))}
        </ul>
      </div>
    </Section>
  );
}
