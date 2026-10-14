import type { AuditResult, Severity } from "../types";
import type { T } from "../i18n";
import { BarList, SplitBar, type Tone } from "./charts";
import { Section } from "./ui";

/**
 * The numbers the score was built from, before the prose about them.
 *
 * This panel exists to be read before the Analysis section rather than after
 * it: a reader who has the three shapes below can decide whether the pages of
 * prose that follow are worth the time, which is the argument for putting a
 * chart before a wall of text.
 *
 * One surface with hairline dividers, not three cards. Three cards would have
 * been three boxes doing the work of two lines of border.
 *
 * Note what is deliberately NOT here: the per-instrument scores. They belong
 * to the "Instruments assessed" section further down, and repeating them in a
 * second place would have made this panel taller without telling anyone
 * anything new.
 */

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

const SEVERITY_TONE: Record<Severity, Tone> = {
  critical: "fail",
  high: "fail",
  medium: "warn",
  low: "neutral",
  info: "neutral",
};

/**
 * How the target was read, and how much of it was not.
 *
 * Split by transport rather than by status code, because that is the part a
 * reader cannot guess: whether the DOM they are about to see came from a
 * plain fetch or from a browser render, and how many pages never arrived at
 * all. Status codes live in the evidence ledger where nobody needs to guess
 * them anyway.
 */
const COVERAGE = [
  { key: "outcome.ok", tone: "pass" as Tone, pick: (p: { transport: string }) => p.transport === "http" },
  { key: "overview.viaBrowser", tone: "warn" as Tone, pick: (p: { transport: string }) => p.transport === "browser" },
];

export function Overview({ result, t }: { result: AuditResult; t: T }) {
  const { frameworks, crawl } = result;
  const findings = frameworks.flatMap((f) => f.findings);

  const pass = findings.filter((f) => f.verdict === "pass").length;
  const warn = findings.filter((f) => f.verdict === "warn").length;
  const fail = findings.filter((f) => f.verdict === "fail").length;
  const manual = findings.length - pass - warn - fail;

  const open = findings.filter((f) => f.verdict === "warn" || f.verdict === "fail");

  const outcomes = [
    ...COVERAGE.map((bucket) => ({
      label: t(bucket.key),
      value: crawl.pages.filter(bucket.pick).length,
      tone: bucket.tone,
    })),
    {
      label: t("overview.notRead"),
      value: Math.max(0, crawl.requested - crawl.fetched),
      tone: "fail" as Tone,
    },
  ];

  return (
    <Section title={t("overview.title")} description={t("overview.description")}>
      <div className="grid gap-7 md:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <p className="label mb-3">{t("overview.byVerdict")}</p>
          <SplitBar
            caption={t("overview.byVerdict")}
            segments={[
              { label: t("verdict.pass"), value: pass, tone: "pass" },
              { label: t("verdict.warn"), value: warn, tone: "warn" },
              { label: t("verdict.fail"), value: fail, tone: "fail" },
              { label: t("findings.manual"), value: manual, tone: "neutral" },
            ]}
          />
          <p className="mt-3 text-[12.5px] text-ink-2">
            {findings.length} {t("section.findings").toLowerCase()}
            {crawl.waf ? ` · ${crawl.waf}` : ""}
          </p>
        </div>

        <div className="md:border-l md:border-line md:pl-7">
          <p className="label mb-3">{t("overview.bySeverity")}</p>
          <BarList
            items={SEVERITIES.map((severity) => ({
              label: t(`severity.${severity}`),
              value: open.filter((f) => f.severity === severity).length,
              tone: SEVERITY_TONE[severity],
            }))}
          />
        </div>

        {/* How much of the target was actually read. Kept next to the verdict
            on purpose: a score computed from one page of nine is a different
            claim than the same score from nine, and the reader should be able
            to see which one this is without hunting for it. */}
        <div className="md:border-l md:border-line md:pl-7">
          <p className="label mb-3">{t("overview.coverage")}</p>
          <BarList items={outcomes} />
          <p className="mt-3 text-[12.5px] text-ink-2">
            {crawl.fetched} / {crawl.requested}
          </p>
        </div>
      </div>
    </Section>
  );
}
