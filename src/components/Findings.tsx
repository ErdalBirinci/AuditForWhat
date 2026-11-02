import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, FileWarning, Wrench } from "lucide-react";
import { api } from "../api";
import type {
  Finding,
  FrameworkAssessment,
  Severity,
  TriageEntry,
  TriageRecord,
} from "../types";
import {
  FRAMEWORK_SHORT,
  severityLabel,
  verdictLabel,
  type Locale,
  type T,
} from "../i18n";
import { dropUnparsableSpam, isUnparsableSpam } from "../shared/unparsable";
import { TriageChip, TriageControl } from "./Triage";
import { SeverityMark, VERDICT_GLYPH } from "./ui";

type Filter = "all" | "fail" | "warn" | "manual";

const FILTERS: { id: Filter; labelKey: string }[] = [
  { id: "all", labelKey: "findings.all" },
  { id: "fail", labelKey: "verdict.fail" },
  { id: "warn", labelKey: "verdict.warn" },
  { id: "manual", labelKey: "findings.manual" },
];

/** Worst first — the order a reviewer reads in, and the order of the control. */
const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

/** Read a filter from the URL, falling back when the value is not one this
 *  control understands — a hand-edited link must never break the report. */
function readFilter(key: string, allowed: string[], fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const value = new URLSearchParams(window.location.search).get(key);
  return value && allowed.includes(value) ? value : fallback;
}

function matches(finding: Finding, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "manual")
    return Boolean(finding.manualOnly) || finding.verdict === "unknown";
  return finding.verdict === filter;
}

/** A Cupertino-style segmented control implemented as a radiogroup, so the
 *  arrow keys move between options and each button reports its checked state. */
function Segmented({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          tabIndex={value === option.id ? 0 : -1}
          onClick={() => onChange(option.id)}
          onKeyDown={(event) => {
            const index = options.findIndex((o) => o.id === value);
            if (event.key === "ArrowRight" || event.key === "ArrowDown") {
              event.preventDefault();
              onChange(options[(index + 1) % options.length]?.id ?? option.id);
            }
            if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
              event.preventDefault();
              onChange(
                options[(index - 1 + options.length) % options.length]?.id ??
                  option.id,
              );
            }
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function FindingRow({
  finding,
  locale,
  t,
  auditId,
  entry,
  onDecided,
}: {
  finding: Finding;
  locale: Locale;
  t: T;
  auditId?: string | null;
  entry?: TriageEntry | null;
  onDecided?: (record: TriageRecord) => void;
}) {
  const [open, setOpen] = useState(
    finding.verdict === "fail" && finding.severity === "critical",
  );

  /* Bounded at the render: records made before the engine capped the flood
     carry an assessment and an evidence list poisoned with one entry per
     separator-less line — the prose is cut at the first flood entry with an
     exact count beside it, evidence shows eight real lines at a time. The
     flood stays in the record itself; only the display drops it. */
  const detail = dropUnparsableSpam(finding.detail);
  const evidenceReal = finding.evidence.filter(
    (item) => !isUnparsableSpam(item),
  );
  const evidenceSpam = finding.evidence.length - evidenceReal.length;
  const evidenceShown = evidenceReal.slice(0, 8);
  const evidenceOverflow = evidenceReal.length - evidenceShown.length;

  return (
    <li className="border-t border-line-soft first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-6 py-3.5 text-left hover:bg-surface-2"
      >
        <ChevronDown
          size={15}
          className={`mt-1 shrink-0 text-ink-3 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="font-mono text-[11.5px] text-ink-3">
              {finding.id}
            </span>
            <span className="text-[14px] font-medium">{finding.title}</span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-2">
            {FRAMEWORK_SHORT[finding.framework]} · {finding.article}
            {finding.manualOnly ? ` · ${t("findings.manualOnly")}` : ""}
            {entry ? <TriageChip entry={entry} t={t} /> : null}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <SeverityMark
            severity={finding.severity}
            label={severityLabel(locale, finding.severity)}
          />
          <span className={`badge badge-${finding.verdict}`}>
            {VERDICT_GLYPH[finding.verdict]}
            {verdictLabel(locale, finding.verdict)}
          </span>
        </span>
      </button>

      {open && (
        <div className="grid gap-5 bg-surface-2 px-6 pb-5 pl-[52px] sm:grid-cols-2">
          <div className="min-w-0">
            <p className="label mb-1.5">{t("evidence.assessment")}</p>
            {detail.text.trim() ? (
              <p className="text-[13px] leading-relaxed text-ink">
                {detail.text}
              </p>
            ) : null}
            {detail.dropped > 0 ? (
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-3">
                {t("findings.spamOmitted").replace(
                  "{n}",
                  String(detail.dropped),
                )}
              </p>
            ) : null}
            <p className="mt-2 text-[12px] text-ink-3">
              {t("evidence.confidence")}: {finding.confidence}
            </p>
          </div>
          <div className="min-w-0">
            <p className="label mb-1.5 flex items-center gap-1.5">
              <Wrench size={12} aria-hidden />
              {t("findings.remediation")}
            </p>
            <p className="text-[13px] leading-relaxed text-ink">
              {finding.remediation}
            </p>
            <p className="label mt-3 mb-1.5 flex items-center gap-1.5">
              <FileWarning size={12} aria-hidden />
              {t("findings.evidence")}
            </p>
            <ul className="space-y-1">
              {evidenceShown.map((item, index) => (
                <li key={index} className="flex gap-2 text-[12.5px] text-ink-2">
                  <span
                    className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-3"
                    aria-hidden
                  />
                  <span className="min-w-0 break-words">{item}</span>
                </li>
              ))}
            </ul>
            {evidenceOverflow > 0 ? (
              <p className="mt-1.5 text-[12px] text-ink-3">
                {t("common.more").replace("{n}", String(evidenceOverflow))}
              </p>
            ) : null}
            {evidenceSpam > 0 ? (
              <p className="mt-1.5 text-[12px] text-ink-3">
                {t("findings.spamOmitted").replace("{n}", String(evidenceSpam))}
              </p>
            ) : null}
          </div>
          {/* The decision spans both columns: it is about the finding as a
              whole, not about the assessment or the remedy beside it. */}
          {auditId && onDecided ? (
            <div className="sm:col-span-2">
              <TriageControl
                auditId={auditId}
                findingId={finding.id}
                entry={entry ?? null}
                onChange={onDecided}
                t={t}
              />
            </div>
          ) : null}
        </div>
      )}
    </li>
  );
}

export function Findings({
  frameworks,
  locale,
  t,
  auditId,
}: {
  frameworks: FrameworkAssessment[];
  locale: Locale;
  t: T;
  /** The audit these findings belong to. Decisions are recorded against it on
   *  the engine, so without an id — and without an engine — there is nothing to
   *  record against and the control is not drawn at all. */
  auditId?: string | null;
}) {
  const [triage, setTriage] = useState<TriageRecord | null>(null);

  /* Read once per audit. A failure is silence rather than an error banner: on
     the static demo, and on a console with no engine behind it, there is no
     store to record a decision in, and a red box on every finding for a
     feature this deployment does not have would be noise. */
  useEffect(() => {
    if (!auditId) {
      setTriage(null);
      return;
    }
    let live = true;
    api
      .listTriage(auditId)
      .then((record) => {
        if (live) setTriage(record);
      })
      .catch(() => {
        if (live) setTriage(null);
      });
    return () => {
      live = false;
    };
  }, [auditId]);

  const decided = useMemo(
    () => new Map((triage?.entries ?? []).map((e) => [e.findingId, e])),
    [triage],
  );

  const onDecided = useCallback(
    (record: TriageRecord) => setTriage(record),
    [],
  );
  const [filter, setFilter] = useState<Filter>(
    () =>
      readFilter("verdict", ["all", "fail", "warn", "manual"], "all") as Filter,
  );
  // A second axis. 82 findings narrowed by verdict alone still leaves a list
  // too long to read; severity is the other question a reviewer asks first
  // ("show me only what is blocking"), and it is a different question from
  // verdict, so it gets its own control rather than being folded in.
  const [severity, setSeverity] = useState<Severity | "all">(
    () =>
      readFilter(
        "severity",
        ["all", "critical", "high", "medium", "low", "info"],
        "all",
      ) as Severity | "all",
  );

  // The filters live in the URL so a reviewer can send someone the exact view
  // they are looking at — "the three critical GDPR failures" as a link, not as
  // a set of instructions. replaceState keeps this off the history stack,
  // because narrowing a filter is not a navigation the reader asked for.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (filter === "all") params.delete("verdict");
    else params.set("verdict", filter);
    if (severity === "all") params.delete("severity");
    else params.set("severity", severity);
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      query
        ? `${window.location.pathname}?${query}${window.location.hash}`
        : `${window.location.pathname}${window.location.hash}`,
    );
  }, [filter, severity]);

  const all = useMemo(
    () => frameworks.filter((f) => f.binding).flatMap((f) => f.findings),
    [frameworks],
  );
  const counts = useMemo(
    () => ({
      all: all.length,
      fail: all.filter((f) => f.verdict === "fail").length,
      warn: all.filter((f) => f.verdict === "warn").length,
      manual: all.filter((f) => f.manualOnly || f.verdict === "unknown").length,
    }),
    [all],
  );
  const severityCounts = useMemo(
    () => ({
      all: all.length,
      critical: all.filter((f) => f.severity === "critical").length,
      high: all.filter((f) => f.severity === "high").length,
      medium: all.filter((f) => f.severity === "medium").length,
      low: all.filter((f) => f.severity === "low").length,
      info: all.filter((f) => f.severity === "info").length,
    }),
    [all],
  );

  const shown = all
    .filter((f) => matches(f, filter))
    .filter((f) => severity === "all" || f.severity === severity)
    .sort((a, b) => {
      const rank = {
        critical: 5,
        high: 4,
        medium: 3,
        low: 2,
        info: 1,
      } as const;
      if (a.verdict === "fail" && b.verdict !== "fail") return -1;
      if (b.verdict === "fail" && a.verdict !== "fail") return 1;
      return rank[b.severity] - rank[a.severity];
    });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="label hidden self-center sm:block">
            {t("findings.byVerdict")}
          </span>
          <Segmented
            label={t("section.findings")}
            options={FILTERS.map((f) => ({
              id: f.id,
              label: `${t(f.labelKey)} (${counts[f.id]})`,
            }))}
            value={filter}
            onChange={(id) => setFilter(id as Filter)}
          />
          <span className="label hidden self-center sm:block">
            {t("findings.bySeverity")}
          </span>
          <Segmented
            label={t("findings.bySeverity")}
            options={[
              {
                id: "all",
                label: `${t("findings.all")} (${severityCounts.all})`,
              },
              ...SEVERITIES.map((s) => ({
                id: s,
                label: `${t(`severity.${s}`)} (${severityCounts[s]})`,
              })),
            ]}
            value={severity}
            onChange={(id) => setSeverity(id as Severity | "all")}
          />
        </div>
        <p className="text-[12.5px] text-ink-2">
          {shown.length} {t("section.findings").toLowerCase()}
          {triage &&
          triage.counts.accepted +
            triage.counts.fixed +
            triage.counts.falsePositive >
            0
            ? ` · ${triage.counts.accepted} ${t("triage.accepted").toLowerCase()} · ${triage.counts.fixed} ${t("triage.fixed").toLowerCase()} · ${triage.counts.falsePositive} ${t("triage.dismissed").toLowerCase()}`
            : ""}
        </p>
      </div>

      <ul className="mt-4 rounded-[var(--r-control)] border border-line-soft">
        {shown.length === 0 ? (
          <li className="px-6 py-8 text-center text-[13px] text-ink-2">
            {t("findings.empty")}
          </li>
        ) : (
          shown.map((finding) => (
            <FindingRow
              key={finding.id}
              finding={finding}
              locale={locale}
              t={t}
              auditId={triage ? auditId : null}
              entry={decided.get(finding.id) ?? null}
              onDecided={onDecided}
            />
          ))
        )}
      </ul>
    </div>
  );
}
