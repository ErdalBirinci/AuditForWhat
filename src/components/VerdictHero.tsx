import { Landmark, ShieldAlert, ClipboardCheck } from "lucide-react";
import type { AuditResult } from "../types";
import { FRAMEWORK_SHORT, verdictLabel, type Locale, type T } from "../i18n";
import { Ring } from "./charts";
import { Notice, VerdictBadge } from "./ui";
import { GlossaryTerm } from "./Glossary";

/**
 * The first thing a reader sees.
 *
 * The score is a ring rather than a line because a line has to be read
 * against its endpoints while a ring is read at once. This is also the one
 * place the report is allowed to be purely visual, which is what lets the
 * rest of it stay a dense, scannable document.
 *
 * Every number here appears as text as well as shape, and the ring carries
 * its own `aria-label`, so nothing about the verdict depends on seeing it.
 */
export function VerdictHero({
  result,
  locale,
  t,
}: {
  result: AuditResult;
  locale: Locale;
  t: T;
}) {
  const { scorecard, territoriality, infrastructure, frameworks } = result;
  const bindingCount = frameworks.filter((f) => f.binding).length;
  const tone =
    scorecard.overall >= 80
      ? "pass"
      : scorecard.overall >= 50
        ? "warn"
        : "fail";

  /* Each stat gets a tint that says what kind of number it is, not just that
     it is a number. Green and red mean what they mean everywhere else in the
     report; blue and violet are the two "this is information, not a verdict"
     colours, kept distinct from each other so the three cards do not read as
     one card split into thirds. The number itself stays ink, because a figure
     someone has to quote should not depend on a hue to be legible. */
  const TONE = {
    info: {
      tint: "var(--color-tint-blue)",
      edge: "var(--color-vivid-blue)",
      text: "text-accent",
    },
    todo: {
      tint: "var(--color-tint-violet)",
      edge: "var(--color-vivid-violet)",
      text: "text-ink-2",
    },
    pass: {
      tint: "var(--color-tint-green)",
      edge: "var(--color-vivid-green)",
      text: "text-pass",
    },
    fail: {
      tint: "var(--color-tint-red)",
      edge: "var(--color-vivid-red)",
      text: "text-fail",
    },
  } as const;

  const stats = [
    {
      icon: Landmark,
      label: t("score.binding"),
      value: bindingCount,
      tone: "info",
    },
    {
      icon: ShieldAlert,
      label: t("score.blocking"),
      value: scorecard.blockingFindings,
      tone:
        scorecard.blockingFindings > 0 ? ("fail" as const) : ("pass" as const),
    },
    {
      icon: ClipboardCheck,
      label: t("score.manual"),
      value: scorecard.manualReview,
      tone: "todo",
    },
  ] as const;

  const place = [infrastructure.organization, infrastructure.country]
    .filter(Boolean)
    .join(" · ");

  // The overall score is blended across the binding instruments, so a single
  // number hides which one dragged it down. A strip is the only picture of
  // that which does not invite a second reading.
  const instruments = frameworks
    .filter((f) => f.binding)
    .map((f) => ({ id: f.id, name: FRAMEWORK_SHORT[f.id], score: f.score }))
    .sort((a, b) => a.score - b.score);

  return (
    <div className="panel hero p-6 sm:p-8">
      <div className="flex flex-col gap-7 lg:flex-row lg:items-start lg:gap-10">
        {/* The score, as a gauge. */}
        <div className="flex shrink-0 flex-col items-center lg:w-[212px]">
          <Ring
            value={scorecard.overall}
            tone={tone}
            valueText={String(scorecard.overall)}
            label={t("score.overall")}
          />
          <p className="mt-1 text-[12px] text-ink-3">{t("score.outOf")}</p>
          <div className="mt-3.5">
            <VerdictBadge
              verdict={scorecard.verdict}
              label={verdictLabel(locale, scorecard.verdict)}
            />
          </div>
        </div>

        {/* What the number means. */}
        <div className="min-w-0 flex-1">
          <div className="break-all text-[13px] font-medium text-ink">
            {result.target}
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
            {territoriality.principle}
          </p>

          <dl className="mt-6 grid gap-3 sm:grid-cols-3">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="tint rail px-4 py-3.5"
                style={
                  {
                    "--tint": TONE[stat.tone].tint,
                    "--rail": TONE[stat.tone].edge,
                  } as React.CSSProperties
                }
              >
                <stat.icon
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden
                  className={TONE[stat.tone].text}
                />
                <dd className="tabular mt-1.5 text-[30px] font-semibold leading-none tracking-[-0.03em] text-ink">
                  {stat.value}
                </dd>
                <dt className="mt-1.5 text-[12.5px] text-ink-2">
                  {stat.label}
                </dt>
              </div>
            ))}
          </dl>
        </div>

        {/* Hosting, kept separate because it decides which instruments bind. */}
        <div className="lg:w-[286px] lg:shrink-0 lg:border-l lg:border-line lg:pl-10">
          <Notice>
            <strong className="block text-ink">
              {t("territoriality.hosting")}
            </strong>
            <span className="mt-1 block text-[12.5px] leading-relaxed text-ink-2">
              {place || "—"} · AS{infrastructure.asn ?? "—"}
            </span>
            <span className="mt-0.5 block text-[11.5px] text-ink-3">
              {t("territoriality.confidence")}: {infrastructure.confidence}
            </span>
          </Notice>
        </div>
      </div>

      {instruments.length > 0 && (
        <div className="mt-7 border-t border-line pt-5">
          <p className="label mb-3">{t("score.byInstrument")}</p>
          <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2" role="list">
            {instruments.map((instrument) => (
              <li
                key={instrument.id}
                className="grid grid-cols-[minmax(0,72px)_1fr_34px] items-center gap-x-3 py-0.5"
              >
                <span className="truncate text-[12.5px] text-ink-2">
                  <GlossaryTerm id={instrument.id} t={t}>
                    {instrument.name}
                  </GlossaryTerm>
                </span>
                {/* The score sits beside the bar as a number, so the bar's
                    hue is reinforcement and never the carrier of the value:
                    someone who cannot separate the hues reads the same figure
                    in the same row. */}
                <span className="relative block h-2 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{
                      width: `${instrument.score}%`,
                      background:
                        instrument.score >= 80
                          ? "var(--color-vivid-green)"
                          : instrument.score >= 50
                            ? "var(--color-vivid-amber)"
                            : "var(--color-vivid-red)",
                    }}
                  />
                </span>
                <span className="tabular text-right text-[12.5px] font-medium text-ink">
                  {instrument.score}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
