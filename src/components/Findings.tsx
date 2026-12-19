import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  ChevronDown,
  FileWarning,
  History,
  Image as ImageIcon,
  Wrench,
} from "lucide-react";
import {
  api,
  endpoint,
  isFrozen,
  type FindingHistoryResponse,
  type FindingHistoryRow,
} from "../api";
import type {
  CrawlPage,
  Finding,
  FrameworkAssessment,
  Severity,
  TriageEntry,
  TriageRecord,
  TriageState,
} from "../types";
import {
  FRAMEWORK_SHORT,
  severityLabel,
  verdictLabel,
  type Locale,
  type T,
} from "../i18n";
import { dropUnparsableSpam, isUnparsableSpam } from "../shared/unparsable";
import { capturesOf } from "../shared/captures";
import { authorizationHeader } from "../lib/token";
import { lawLinkFor } from "../lib/lawLinks";
import { effortBand } from "../lib/effort";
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

const TRIAGE_FILTERS: { id: "all" | TriageState; labelKey: string }[] = [
  { id: "all", labelKey: "findings.all" },
  { id: "open", labelKey: "triage.open" },
  { id: "accepted", labelKey: "triage.accepted" },
  { id: "fixed", labelKey: "triage.fixed" },
  { id: "false-positive", labelKey: "triage.dismissed" },
];

const BULK_STATES: TriageState[] = [
  "open",
  "accepted",
  "fixed",
  "false-positive",
];

interface SavedView {
  id: string;
  name: string;
  verdict: Filter;
  severity: Severity | "all";
  triage: "all" | TriageState;
  overdueOnly: boolean;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function isOverdue(entry?: TriageEntry | null): boolean {
  return Boolean(
    entry &&
    entry.state === "accepted" &&
    entry.dueDate &&
    entry.dueDate < todayIso(),
  );
}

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

/** The capture that best supports a finding: the page its evidence names,
 *  or the first captured page when the evidence does not name one. */
function captureForFinding(
  finding: Finding,
  pages: CrawlPage[],
): { file: string; pageUrl: string } | null {
  const captured = pages.flatMap((page) =>
    capturesOf(page).map((capture) => ({
      file: capture.file,
      pageUrl: page.url,
    })),
  );
  if (captured.length === 0) return null;
  const haystack = [finding.detail, finding.title, ...finding.evidence].join(
    " ",
  );
  const match = captured.find(({ pageUrl }) => {
    if (haystack.includes(pageUrl)) return true;
    try {
      const path = new URL(pageUrl).pathname;
      return path !== "/" && haystack.includes(path);
    } catch {
      return false;
    }
  });
  return match ?? captured[0] ?? null;
}

function FindingCapture({
  auditId,
  file,
  pageUrl,
  shareToken,
  sharePassword,
  t,
}: {
  auditId: string;
  file: string;
  pageUrl: string;
  shareToken?: string;
  sharePassword?: string;
  t: T;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (isFrozen()) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    const baseUrl = shareToken
      ? endpoint(
          `/api/share/${encodeURIComponent(shareToken)}/captures/${encodeURIComponent(file)}`,
        )
      : endpoint(
          `/api/audits/${encodeURIComponent(auditId)}/screenshots/${encodeURIComponent(file)}`,
        );
    const url =
      shareToken && sharePassword
        ? `${baseUrl}?password=${encodeURIComponent(sharePassword)}`
        : baseUrl;
    void fetch(url, {
      headers: shareToken ? undefined : authorizationHeader(),
      cache: "no-store",
    })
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
  }, [auditId, file, shareToken, sharePassword]);

  if (failed) return null;
  return (
    <div className="mt-3">
      <p className="label mb-1.5 flex items-center gap-1.5">
        <ImageIcon size={12} aria-hidden />
        {t("findings.screenshot")}
      </p>
      {source ? (
        <img
          src={source}
          alt={`${t("findings.screenshot")}: ${pageUrl}`}
          className="max-h-40 w-full rounded-[var(--r-inner)] border border-line-soft object-cover object-top"
        />
      ) : (
        <div
          className="h-24 w-full animate-pulse rounded-[var(--r-inner)] bg-surface"
          aria-hidden
        />
      )}
      <p className="mt-1 truncate text-[11px] text-ink-3">{pageUrl}</p>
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
  pages,
  shareToken,
  sharePassword,
  selectable,
  selected,
  onToggle,
  historyRow,
}: {
  finding: Finding;
  locale: Locale;
  t: T;
  auditId?: string | null;
  entry?: TriageEntry | null;
  onDecided?: (record: TriageRecord) => void;
  pages?: CrawlPage[];
  shareToken?: string;
  sharePassword?: string;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: (id: string) => void;
  historyRow?: FindingHistoryRow | null;
}) {
  const [open, setOpen] = useState(
    finding.verdict === "fail" && finding.severity === "critical",
  );
  const capture = open ? captureForFinding(finding, pages ?? []) : null;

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
      <div className="flex items-start gap-2 px-6 py-3.5 hover:bg-surface-2">
        {selectable && onToggle && (
          <input
            type="checkbox"
            className="mt-1.5 size-4 shrink-0 accent-[var(--color-accent)]"
            checked={Boolean(selected)}
            onChange={() => onToggle(finding.id)}
            aria-label={`${t("findings.select")}: ${finding.title}`}
          />
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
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
              {" · "}
              {t(`findings.effort.${effortBand(finding)}`)}
              {entry ? (
                <TriageChip entry={entry} t={t} />
              ) : (
                <span className="inline-flex items-center rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-ink-2">
                  {t("triage.open")}
                </span>
              )}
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
      </div>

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
            <p className="mt-2 text-[12px]">
              <a
                href={lawLinkFor(
                  finding.framework,
                  FRAMEWORK_SHORT[finding.framework],
                )}
                target="_blank"
                rel="noreferrer noopener"
                className="link"
              >
                {t("findings.lawSource").replace("{article}", finding.article)}
              </a>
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
            {capture && auditId ? (
              <FindingCapture
                auditId={auditId}
                file={capture.file}
                pageUrl={capture.pageUrl}
                shareToken={shareToken}
                sharePassword={sharePassword}
                t={t}
              />
            ) : null}
          </div>
          {historyRow && historyRow.points.length > 1 ? (
            <div className="sm:col-span-2">
              <p className="label mb-2 flex items-center gap-1.5">
                <History size={12} aria-hidden />
                {t("findings.history")}
              </p>
              <ol className="flex flex-wrap gap-2">
                {historyRow.points.map((point) => (
                  <li
                    key={point.auditId}
                    className="flex items-center gap-1.5 text-[11.5px] text-ink-2"
                    title={new Date(point.finishedAt).toLocaleString(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  >
                    <span
                      className={`badge ${
                        point.verdict ? `badge-${point.verdict}` : "badge-na"
                      } !px-2 !py-0.5 !text-[10.5px]`}
                    >
                      {point.verdict
                        ? verdictLabel(
                            locale,
                            point.verdict as Parameters<typeof verdictLabel>[1],
                          )
                        : "—"}
                    </span>
                    <span className="tabular text-ink-3">
                      {new Date(point.finishedAt).toLocaleDateString(locale, {
                        day: "2-digit",
                        month: "short",
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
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
  pages,
  shareToken,
  sharePassword,
}: {
  frameworks: FrameworkAssessment[];
  locale: Locale;
  t: T;
  /** The audit these findings belong to. Decisions are recorded against it on
   *  the engine, so without an id — and without an engine — there is nothing to
   *  record against and the control is not drawn at all. */
  auditId?: string | null;
  /** Crawled pages, so an expanded finding can show the capture that supports
   *  it. Absent on records with no crawl or no captures. */
  pages?: CrawlPage[];
  shareToken?: string;
  sharePassword?: string;
}) {
  const [triage, setTriage] = useState<TriageRecord | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [viewMode, setViewMode] = useState<"list" | "board">(
    () => readFilter("layout", ["list", "board"], "list") as "list" | "board",
  );
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [findingHistory, setFindingHistory] =
    useState<FindingHistoryResponse | null>(null);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [viewName, setViewName] = useState("");
  const [bulkState, setBulkState] = useState<TriageState>("accepted");
  const [bulkNote, setBulkNote] = useState("");
  const [bulkOwner, setBulkOwner] = useState("");
  const [bulkDue, setBulkDue] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  /* Read once per audit. A failure is silence rather than an error banner: on
     the static demo, and on a console with no engine behind it, there is no
     store to record a decision in, and a red box on every finding for a
     feature this deployment does not have would be noise. */
  useEffect(() => {
    if (!auditId || shareToken) {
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
  }, [auditId, shareToken]);

  useEffect(() => {
    if (!auditId || shareToken) {
      setFindingHistory(null);
      return;
    }
    let alive = true;
    api
      .findingHistory(auditId)
      .then((record) => {
        if (alive) setFindingHistory(record);
      })
      .catch(() => {
        if (alive) setFindingHistory(null);
      });
    return () => {
      alive = false;
    };
  }, [auditId, shareToken]);

  useEffect(() => {
    if (!auditId || shareToken || typeof window === "undefined") {
      setSavedViews([]);
      return;
    }
    try {
      const raw = JSON.parse(
        window.localStorage.getItem(`auditforwhat:triage-views:${auditId}`) ??
          "[]",
      );
      setSavedViews(Array.isArray(raw) ? (raw as SavedView[]) : []);
    } catch {
      setSavedViews([]);
    }
  }, [auditId, shareToken]);

  const persistViews = useCallback(
    (next: SavedView[]) => {
      setSavedViews(next);
      if (!auditId || typeof window === "undefined") return;
      try {
        window.localStorage.setItem(
          `auditforwhat:triage-views:${auditId}`,
          JSON.stringify(next),
        );
      } catch {
        // A full quota leaves the views in memory for this report.
      }
    },
    [auditId],
  );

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
  const [triageFilter, setTriageFilter] = useState<"all" | TriageState>(
    () =>
      readFilter(
        "triage",
        ["all", "open", "accepted", "fixed", "false-positive"],
        "all",
      ) as "all" | TriageState,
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
    if (triageFilter === "all") params.delete("triage");
    else params.set("triage", triageFilter);
    if (viewMode === "list") params.delete("layout");
    else params.set("layout", viewMode);
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      query
        ? `${window.location.pathname}?${query}${window.location.hash}`
        : `${window.location.pathname}${window.location.hash}`,
    );
  }, [filter, severity, triageFilter, viewMode]);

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

  const triageCounts = useMemo(() => {
    const counts: Record<"open" | TriageState, number> = {
      open: 0,
      accepted: 0,
      fixed: 0,
      "false-positive": 0,
    };
    for (const finding of all) {
      const state = decided.get(finding.id)?.state ?? "open";
      counts[state] += 1;
    }
    return counts;
  }, [all, decided]);

  const toggleSelected = useCallback((id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const applyBulk = async () => {
    if (!auditId || selected.size === 0) return;
    if (bulkState !== "open" && bulkNote.trim() === "") {
      setBulkError(t("findings.bulkReason"));
      return;
    }
    setBulkBusy(true);
    setBulkError(null);
    try {
      const record = await api.bulkTriage(auditId, {
        findingIds: [...selected],
        state: bulkState,
        note: bulkNote,
        owner: bulkOwner,
        dueDate: bulkDue,
      });
      setTriage(record);
      setSelected(new Set());
      setBulkNote("");
      setBulkOwner("");
      setBulkDue("");
    } catch (err) {
      setBulkError(
        err instanceof Error && err.message
          ? err.message
          : t("findings.bulkFailed"),
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const showView = (view: SavedView) => {
    setFilter(view.verdict);
    setSeverity(view.severity);
    setTriageFilter(view.triage);
    setOverdueOnly(Boolean(view.overdueOnly));
  };

  const saveCurrentView = () => {
    const name = viewName.trim();
    if (!name) return;
    persistViews([
      ...savedViews,
      {
        id: `view_${Date.now()}`,
        name: name.slice(0, 40),
        verdict: filter,
        severity,
        triage: triageFilter,
        overdueOnly,
      },
    ]);
    setViewName("");
  };

  const shown = all
    .filter((f) => matches(f, filter))
    .filter((f) => severity === "all" || f.severity === severity)
    .filter(
      (f) =>
        triageFilter === "all" ||
        (decided.get(f.id)?.state ?? "open") === triageFilter,
    )
    .filter((f) => !overdueOnly || isOverdue(decided.get(f.id)))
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
          {triage && (
            <>
              <span className="label hidden self-center sm:block">
                {t("findings.byTriage")}
              </span>
              <Segmented
                label={t("findings.byTriage")}
                options={TRIAGE_FILTERS.map((option) => ({
                  id: option.id,
                  label: `${t(option.labelKey)} (${option.id === "all" ? all.length : triageCounts[option.id]})`,
                }))}
                value={triageFilter}
                onChange={(id) => setTriageFilter(id as "all" | TriageState)}
              />
            </>
          )}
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

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="label hidden self-center sm:block">
            {t("findings.view")}
          </span>
          <Segmented
            label={t("findings.view")}
            options={[
              { id: "list", label: t("findings.viewList") },
              { id: "board", label: t("findings.viewBoard") },
            ]}
            value={viewMode}
            onChange={(id) => setViewMode(id as "list" | "board")}
          />
          <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-accent)]"
              checked={overdueOnly}
              onChange={(event) => setOverdueOnly(event.target.checked)}
            />
            {t("findings.overdueOnly")}
          </label>
        </div>
        {auditId && !shareToken && (
          <details className="relative">
            <summary className="btn btn-secondary !min-h-[32px] !px-3 text-[12.5px] list-none">
              <Bookmark size={13} aria-hidden />
              {t("findings.savedViews")}
            </summary>
            <div className="mt-2 w-[280px] rounded-[var(--r-control)] border border-line bg-surface p-3 shadow-[var(--shadow-float)]">
              {savedViews.length > 0 ? (
                <ul className="mb-3 space-y-1.5">
                  {savedViews.map((view) => (
                    <li key={view.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        className="link min-w-0 flex-1 truncate text-left text-[12.5px]"
                        onClick={() => showView(view)}
                      >
                        {view.name}
                      </button>
                      <button
                        type="button"
                        className="px-1 text-[14px] leading-none text-ink-3 hover:text-fail"
                        onClick={() =>
                          persistViews(
                            savedViews.filter((v) => v.id !== view.id),
                          )
                        }
                        aria-label={`${t("findings.deleteView")}: ${view.name}`}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-3 text-[12px] text-ink-3">
                  {t("findings.noSavedViews")}
                </p>
              )}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  className="field !min-h-[32px] !py-1 text-[12px]"
                  value={viewName}
                  maxLength={40}
                  onChange={(event) => setViewName(event.target.value)}
                  placeholder={t("findings.viewName")}
                  aria-label={t("findings.viewName")}
                />
                <button
                  type="button"
                  className="btn btn-secondary !min-h-[32px] !px-2.5 text-[12px]"
                  disabled={!viewName.trim()}
                  onClick={saveCurrentView}
                >
                  {t("findings.saveView")}
                </button>
              </div>
            </div>
          </details>
        )}
      </div>

      {triage && auditId && selected.size > 0 && (
        <div className="mt-4 rounded-[var(--r-control)] border border-line bg-surface-2 p-3">
          <p className="label mb-2">
            {t("findings.selected").replace("{n}", String(selected.size))}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <label>
              <span className="label mb-1 block">{t("triage.label")}</span>
              <select
                className="field !min-h-[34px] !py-1.5 text-[12.5px]"
                value={bulkState}
                onChange={(event) =>
                  setBulkState(event.target.value as TriageState)
                }
                disabled={bulkBusy}
              >
                {BULK_STATES.map((state) => (
                  <option key={state} value={state}>
                    {t(
                      state === "false-positive"
                        ? "triage.dismissed"
                        : `triage.${state}`,
                    )}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-[180px] flex-1">
              <span className="label mb-1 block">{t("triage.reason")}</span>
              <input
                type="text"
                className="field !min-h-[34px] !py-1.5 text-[12.5px]"
                value={bulkNote}
                onChange={(event) => setBulkNote(event.target.value)}
                maxLength={600}
                disabled={bulkBusy}
              />
            </label>
            <label>
              <span className="label mb-1 block">{t("triage.owner")}</span>
              <input
                type="text"
                className="field !min-h-[34px] !w-32 !py-1.5 text-[12.5px]"
                value={bulkOwner}
                onChange={(event) => setBulkOwner(event.target.value)}
                maxLength={120}
                disabled={bulkBusy}
              />
            </label>
            <label>
              <span className="label mb-1 block">{t("triage.due")}</span>
              <input
                type="date"
                className="field !min-h-[34px] !py-1.5 text-[12.5px]"
                value={bulkDue}
                onChange={(event) => setBulkDue(event.target.value)}
                disabled={bulkBusy}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary !min-h-[34px] !px-3 text-[12.5px]"
              disabled={bulkBusy}
              onClick={() => void applyBulk()}
            >
              {t("findings.apply")}
            </button>
            <button
              type="button"
              className="btn btn-quiet !min-h-[34px] !px-3 text-[12.5px]"
              disabled={bulkBusy}
              onClick={() => setSelected(new Set())}
            >
              {t("findings.clearSelection")}
            </button>
          </div>
          {bulkError && (
            <p className="mt-2 text-[12.5px] text-fail" role="status">
              {bulkError}
            </p>
          )}
        </div>
      )}

      {viewMode === "board" ? (
        <div
          className="mt-4 overflow-x-auto rounded-[var(--r-control)] border border-line-soft"
          tabIndex={0}
        >
          <table className="w-full border-collapse text-[12.5px]">
            <caption className="sr-only">{t("findings.boardCaption")}</caption>
            <thead>
              <tr className="border-b border-line bg-surface-2 text-left">
                {triage && auditId && (
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">{t("findings.select")}</span>
                  </th>
                )}
                <th scope="col" className="label px-3 py-2 font-medium">
                  {t("findings.col.finding")}
                </th>
                <th scope="col" className="label px-3 py-2 font-medium">
                  {t("severity.label")}
                </th>
                <th scope="col" className="label px-3 py-2 font-medium">
                  {t("findings.byVerdict")}
                </th>
                <th scope="col" className="label px-3 py-2 font-medium">
                  {t("triage.label")}
                </th>
                <th scope="col" className="label px-3 py-2 font-medium">
                  {t("triage.owner")}
                </th>
                <th scope="col" className="label px-3 py-2 font-medium">
                  {t("triage.due")}
                </th>
                <th scope="col" className="label px-3 py-2 font-medium">
                  {t("findings.updated")}
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td
                    colSpan={triage && auditId ? 8 : 7}
                    className="px-6 py-8 text-center text-[13px] text-ink-2"
                  >
                    {t("findings.empty")}
                  </td>
                </tr>
              ) : (
                shown.map((finding) => {
                  const entry = decided.get(finding.id) ?? null;
                  const overdue = isOverdue(entry);
                  return (
                    <tr
                      key={finding.id}
                      className="border-b border-line-soft align-top last:border-b-0"
                    >
                      {triage && auditId && (
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            className="size-4 accent-[var(--color-accent)]"
                            checked={selected.has(finding.id)}
                            onChange={() => toggleSelected(finding.id)}
                            aria-label={`${t("findings.select")}: ${finding.title}`}
                          />
                        </td>
                      )}
                      <td className="max-w-[300px] px-3 py-2.5">
                        <p className="font-mono text-[11px] text-ink-3">
                          {finding.id} · {FRAMEWORK_SHORT[finding.framework]}
                        </p>
                        <p className="font-medium text-ink">{finding.title}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <SeverityMark
                          severity={finding.severity}
                          label={severityLabel(locale, finding.severity)}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`badge badge-${finding.verdict}`}>
                          {VERDICT_GLYPH[finding.verdict]}
                          {verdictLabel(locale, finding.verdict)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {entry ? (
                          <TriageChip entry={entry} t={t} />
                        ) : (
                          <span className="badge badge-unknown">
                            {t("triage.open")}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-ink-2">
                        {entry?.owner ?? "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        {entry?.dueDate ? (
                          <span
                            className={
                              overdue
                                ? "font-medium text-fail"
                                : "tabular text-ink-2"
                            }
                          >
                            {entry.dueDate}
                            {overdue ? ` · ${t("findings.overdue")}` : ""}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="tabular px-3 py-2.5 text-ink-3">
                        {entry
                          ? new Date(entry.updatedAt).toLocaleDateString(locale)
                          : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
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
                pages={pages}
                shareToken={shareToken}
                sharePassword={sharePassword}
                selectable={Boolean(triage && auditId)}
                selected={selected.has(finding.id)}
                onToggle={toggleSelected}
                historyRow={
                  findingHistory?.findings.find(
                    (row) => row.id === finding.id,
                  ) ?? null
                }
              />
            ))
          )}
        </ul>
      )}
    </div>
  );
}
