import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Pause,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import {
  api,
  ApiError,
  type AuditSummary,
  type DeletionEntry,
  type PortfolioSummary,
} from "../api";
import type { Schedule } from "../types";
import { hostKey } from "../shared/url";
import { seriesSlots } from "../lib/sparkline";
import { verdictLabel, type Locale, type T } from "../i18n";
import { Delta, Sparkline } from "./charts";
import { Empty, Section, VerdictBadge } from "./ui";
import { DeletedRecords } from "./DeletedRecords";
import { ClearStore } from "./ClearStore";
import { CompareAudits } from "./CompareAudits";

/**
 * The portfolio view: one row per target, newest movement first.
 *
 * The report answers "what is wrong with this site"; this screen answers the
 * question an operator asks after the third audit, which is "across everything
 * I watch, what is moving and what is quietly standing still". That is why
 * each row carries its own sparkline rather than one chart per page: the
 * comparison *is* the content, and paging between charts would throw it away.
 *
 * Rows are ordered by last activity, not by score. A failing site that was
 * audited this morning is a more present obligation than a passing one from
 * last week, and sorting by score would bury whichever target the operator
 * has actually been working on.
 */

const INTERVALS: { hours: number; key: string }[] = [
  { hours: 6, key: "trends.interval.6h" },
  { hours: 24, key: "trends.interval.24h" },
  { hours: 168, key: "trends.interval.168h" },
  { hours: 720, key: "trends.interval.720h" },
];

interface TargetRow {
  /** The canonical URL — the key the schedule store uses too, so an armed
   *  run and the audits it produces always land on the same row. */
  key: string;
  host: string;
  audits: AuditSummary[]; // ascending by finishedAt
  latest: AuditSummary | null;
  schedule: Schedule | null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/**
 * Group the flat history by canonical target, then attach each target's
 * schedule.
 *
 * The union runs both ways on purpose: a schedule whose audits have aged out
 * of the store still has to appear here. It is a standing obligation — hiding
 * it because the evidence it produced has been evicted would be the exact
 * quiet failure this screen exists to prevent.
 */
function groupRows(
  history: AuditSummary[],
  schedules: Schedule[],
): TargetRow[] {
  const byTarget = new Map<string, AuditSummary[]>();
  for (const item of history) {
    const list = byTarget.get(item.canonicalUrl);
    if (list) list.push(item);
    else byTarget.set(item.canonicalUrl, [item]);
  }

  const keys = new Set<string>([
    ...byTarget.keys(),
    ...schedules.map((s) => s.target),
  ]);

  return [...keys]
    .map((key) => {
      const audits = [...(byTarget.get(key) ?? [])].sort((a, b) =>
        a.finishedAt < b.finishedAt ? -1 : 1,
      );
      return {
        key,
        host: hostOf(key),
        audits,
        latest: audits[audits.length - 1] ?? null,
        schedule: schedules.find((s) => s.target === key) ?? null,
      };
    })
    .sort((a, b) => {
      const at = a.latest?.finishedAt ?? a.schedule?.lastRunAt ?? "";
      const bt = b.latest?.finishedAt ?? b.schedule?.lastRunAt ?? "";
      return at < bt ? 1 : at > bt ? -1 : 0;
    });
}

export function Trends({
  history,
  locale,
  t,
  onOpenAudit,
  live,
  onStoreCleared,
  onStoreRestored,
}: {
  history: AuditSummary[];
  locale: Locale;
  t: T;
  onOpenAudit: (id: string) => void;
  live: boolean;
  /** Emptying the store removes every row this screen draws, so the caller
   *  drops the history it holds rather than leaving stale rows behind. */
  onStoreCleared?: () => void;
  /** A restore adds rows this screen did not have, so the caller re-reads the
   *  store rather than waiting for a reload. */
  onStoreRestored?: () => void;
}) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  /* The removals, so a row can show the gap they left in its own history.
     Fetched here rather than passed in: the trail outlives the audits it names,
     and the caller's `history` is exactly what a removal has already dropped. */
  const [deletions, setDeletions] = useState<DeletionEntry[]>([]);
  /* Bumped after a wipe so the trail — which is fetched, not passed in — reads
     again; it is the one thing on this screen that outlives what was removed. */
  const [trailKey, setTrailKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [portfolio, setPortfolio] = useState<PortfolioSummary | null>(null);

  useEffect(() => {
    if (!live) {
      setPortfolio(null);
      return;
    }
    let cancelled = false;
    api
      .portfolio()
      .then((value) => {
        if (!cancelled) setPortfolio(value);
      })
      .catch(() => {
        if (!cancelled) setPortfolio(null);
      });
    return () => {
      cancelled = true;
    };
  }, [live, history.length]);

  useEffect(() => {
    if (!live) {
      setSchedules([]);
      return;
    }
    let cancelled = false;
    api
      .listSchedules()
      .then((list) => {
        if (!cancelled) setSchedules(list);
      })
      .catch(() => {
        // Nothing to show is the honest answer for any failure here: an
        // operator must not believe a run is armed because a fetch failed.
        if (!cancelled) setSchedules([]);
      });
    return () => {
      cancelled = true;
    };
  }, [live]);

  useEffect(() => {
    if (!live) {
      setDeletions([]);
      return;
    }
    let cancelled = false;
    api
      .listDeletions()
      .then((trail) => {
        if (!cancelled) setDeletions(trail.deletions);
      })
      .catch(() => {
        /* Failing to read the trail is not the same as an empty one, but the
           row has nothing true to say about it either: no chips are drawn, and
           no row claims a removal did not happen. */
        if (!cancelled) setDeletions([]);
      });
    return () => {
      cancelled = true;
    };
    /* Re-read when the store changes under it: a deletion removes a record, and
       a wipe empties the trail's neighbours — both leave this list stale. */
  }, [live, trailKey, history.length]);

  const rows = useMemo(
    () => groupRows(history, schedules),
    [history, schedules],
  );
  const portfolioByTarget = useMemo(
    () => new Map((portfolio?.sites ?? []).map((site) => [site.target, site])),
    [portfolio],
  );

  /** Removals per site, newest first, keyed the way the rows are. */
  const removedByHost = useMemo(() => {
    const byHost = new Map<string, DeletionEntry[]>();
    for (const entry of deletions) {
      const key = hostKey(entry.target);
      if (!key) continue;
      const list = byHost.get(key);
      if (list) list.push(entry);
      else byHost.set(key, [entry]);
    }
    return byHost;
  }, [deletions]);

  /** The one message shape every mutation below reports through: the
   *  server's own words when it has them, the deployment's explanation
   *  when the absence of a server is what failed. */
  const describe = (error: unknown): string => {
    if (error instanceof ApiError && error.message === "static")
      return t("error.static");
    if (error instanceof ApiError && error.message === "network")
      return t("error.network");
    return error instanceof Error ? error.message : String(error);
  };

  const fail = (key: string, error: unknown) => {
    setRowErrors((current) => ({ ...current, [key]: describe(error) }));
  };

  const arm = async (row: TargetRow) => {
    setBusy(row.key);
    setRowErrors((current) => ({ ...current, [row.key]: "" }));
    try {
      const created = await api.createSchedule({
        url: row.key,
        intervalHours: drafts[row.key] ?? 24,
      });
      setSchedules((current) => [
        ...current.filter((s) => s.id !== created.id),
        created,
      ]);
    } catch (error) {
      fail(row.key, error);
    } finally {
      setBusy(null);
    }
  };

  const patch = async (
    row: TargetRow,
    body: { enabled?: boolean; intervalHours?: number },
  ) => {
    if (!row.schedule) return;
    setBusy(row.key);
    setRowErrors((current) => ({ ...current, [row.key]: "" }));
    try {
      const updated = await api.updateSchedule(row.schedule.id, body);
      setSchedules((current) =>
        current.map((s) => (s.id === updated.id ? updated : s)),
      );
    } catch (error) {
      fail(row.key, error);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (row: TargetRow) => {
    if (!row.schedule) return;
    setBusy(row.key);
    setRowErrors((current) => ({ ...current, [row.key]: "" }));
    try {
      await api.deleteSchedule(row.schedule.id);
      setSchedules((current) =>
        current.filter((s) => s.id !== row.schedule?.id),
      );
    } catch (error) {
      fail(row.key, error);
    } finally {
      setBusy(null);
    }
  };

  const stamp = (iso: string): string =>
    new Date(iso).toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    });

  /** The day alone, for the row where a full timestamp does not fit. */
  const day = (iso: string): string =>
    new Date(iso).toLocaleDateString(locale, { dateStyle: "medium" });

  /** The short date the chart's own points carry, keeping both sides of the
   *  axis — surviving audits and the removals between them — in one format. */
  const chartDay = (iso: string): string =>
    new Date(iso).toLocaleDateString(locale, {
      day: "2-digit",
      month: "short",
    });

  if (rows.length === 0) {
    return (
      <>
        <Empty title={t("trends.title")} body={t("trends.empty")} />
        {/* The trail outlives the audits it names, so it is shown even when
            there is no target left to draw a row for. */}
        <DeletedRecords
          locale={locale}
          t={t}
          live={live}
          refreshToken={trailKey}
        />
        <ClearStore
          count={history.length}
          t={t}
          onCleared={() => {
            setTrailKey((current) => current + 1);
            onStoreCleared?.();
          }}
          onRestored={onStoreRestored}
        />
      </>
    );
  }

  return (
    <>
      {portfolio && (
        <section className="panel mb-5 p-5" aria-labelledby="portfolio-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="portfolio-title"
              className="text-[17px] font-semibold tracking-[-0.02em]"
            >
              {t("portfolio.title")}
            </h2>
            <p className="text-[12px] text-ink-3">{t("portfolio.note")}</p>
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: t("portfolio.sites"),
                value: String(portfolio.totals.sites),
              },
              {
                label: t("portfolio.average"),
                value:
                  portfolio.totals.averageScore === null
                    ? "—"
                    : `${portfolio.totals.averageScore}/100`,
              },
              {
                label: t("portfolio.openCritical"),
                value: String(portfolio.totals.openCritical),
              },
              {
                label: t("portfolio.deadlines"),
                value: `${portfolio.totals.overdue} · ${portfolio.totals.dueSoon}`,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-[var(--r-control)] border border-line-soft bg-surface-2 p-3.5"
              >
                <dt className="label">{item.label}</dt>
                <dd className="tabular mt-1 text-[24px] font-semibold leading-none tracking-[-0.02em]">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
          {portfolio.totals.overdue + portfolio.totals.dueSoon > 0 && (
            <ul className="mt-4 space-y-1.5 border-t border-line-soft pt-3 text-[12.5px]">
              {portfolio.sites
                .filter((site) => site.overdue > 0 || site.dueSoon > 0)
                .slice(0, 5)
                .map((site) => (
                  <li
                    key={site.target}
                    className="flex flex-wrap items-baseline justify-between gap-2"
                  >
                    <button
                      type="button"
                      className="truncate text-left font-medium hover:underline"
                      onClick={() => onOpenAudit(site.latestAuditId)}
                    >
                      {site.host}
                    </button>
                    <span className="text-ink-2">
                      {site.overdue > 0 && (
                        <span className="text-fail">
                          {t("portfolio.overdueCount").replace(
                            "{n}",
                            String(site.overdue),
                          )}
                        </span>
                      )}
                      {site.overdue > 0 && site.dueSoon > 0 ? " · " : ""}
                      {site.dueSoon > 0 &&
                        t("portfolio.dueSoonCount").replace(
                          "{n}",
                          String(site.dueSoon),
                        )}
                      {site.nextDueDate ? ` · ${site.nextDueDate}` : ""}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}
      <Section title={t("trends.title")}>
        <ul className="divide-y divide-line-soft">
          {rows.map((row) => {
            const previous =
              row.audits.length > 1 ? row.audits[row.audits.length - 2] : null;
            const draft = drafts[row.key] ?? row.schedule?.intervalHours ?? 24;
            const error = rowErrors[row.key];
            const removed = removedByHost.get(hostKey(row.key)) ?? [];
            const newest = removed[0];
            /* The removals are columns of this row's chart, not a footnote
               under it: merged here so the gap has a width on the line rather
               than only a sentence beside it. */
            const series = seriesSlots(
              row.audits.map((audit) => ({
                at: audit.finishedAt,
                value: audit.score,
                label: chartDay(audit.finishedAt),
              })),
              removed.map((entry) => ({
                at: entry.finishedAt,
                value: entry.score,
                label: chartDay(entry.finishedAt),
              })),
              t("trends.chartRemoved"),
            );
            const summary = portfolioByTarget.get(row.key) ?? null;

            return (
              <li
                key={row.key}
                className={`grid gap-x-6 gap-y-4 py-4 first:pt-0 ${
                  live
                    ? "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,340px)]"
                    : "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]"
                }`}
              >
                {/* Identity: which site, how it stands, when it was last seen. */}
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => row.latest && onOpenAudit(row.latest.id)}
                    disabled={!row.latest}
                    title={row.latest ? t("trends.open") : undefined}
                    aria-label={
                      row.latest
                        ? `${row.host} — ${t("trends.open")}`
                        : row.host
                    }
                    className="block max-w-full truncate text-left text-[15.5px] font-semibold tracking-[-0.01em] hover:underline disabled:cursor-default disabled:hover:no-underline"
                  >
                    {row.host}
                  </button>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-2">
                    {row.latest ? (
                      <VerdictBadge
                        verdict={row.latest.verdict}
                        label={verdictLabel(locale, row.latest.verdict)}
                      />
                    ) : null}
                    <span className="tabular">
                      {row.audits.length} {t("trends.runs")}
                    </span>
                    {row.latest && (
                      <>
                        <span aria-hidden>·</span>
                        <span>{stamp(row.latest.finishedAt)}</span>
                      </>
                    )}
                  </div>
                  {summary && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-2">
                      <span>
                        {t("portfolio.rowCritical").replace(
                          "{n}",
                          String(summary.openCritical),
                        )}
                      </span>
                      <span aria-hidden>·</span>
                      <span>
                        {summary.nextDueDate
                          ? t("portfolio.rowDue").replace(
                              "{date}",
                              summary.nextDueDate,
                            )
                          : t("portfolio.noDue")}
                      </span>
                    </p>
                  )}
                </div>

                {/* Movement: the number, its direction, and its shape. */}
                <div className="min-w-0">
                  {row.latest ? (
                    <>
                      <p className="flex items-baseline gap-2">
                        <span className="tabular text-[28px] font-semibold leading-none tracking-[-0.03em]">
                          {row.latest.score}
                        </span>
                        {previous && (
                          <Delta from={previous.score} to={row.latest.score} />
                        )}
                      </p>
                      {series.length > 1 && (
                        <div className="mt-3">
                          <Sparkline
                            points={series}
                            label={`${t("trends.title")}: ${row.host}`}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    /* The schedule outlived its evidence: the obligation is
                     still real, so the row stays with the score it cannot
                     show rather than vanishing. */
                    <p className="tabular text-[28px] font-semibold leading-none tracking-[-0.03em] text-ink-3">
                      —
                    </p>
                  )}

                  {/*
                    The gap in this row's own history.

                    A removal takes the record with it, so the chart simply
                    closes up and a site that was audited, dropped and audited
                    again reads as a site that was audited twice. Naming the
                    removals here keeps that false reading off the screen: the
                    score and the day are what the trail still holds, and the
                    latest one is the one a reader comparing against today's
                    number is most likely to remember.
                  */}
                  {newest && (
                    <p
                      className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-ink-3"
                      title={removed
                        .map(
                          (entry) =>
                            `${stamp(entry.finishedAt)} · ${entry.score}`,
                        )
                        .join("\n")}
                    >
                      <Trash2 size={11} className="shrink-0" aria-hidden />
                      <span>
                        {t(
                          removed.length === 1
                            ? "trends.removedOne"
                            : "trends.removedMany",
                        ).replace("{n}", String(removed.length))}
                      </span>
                      <span aria-hidden>·</span>
                      <span className="tabular">{day(newest.finishedAt)}</span>
                      <span aria-hidden>·</span>
                      <span className="tabular">{newest.score}</span>
                      <span className="sr-only">{t("trends.removedHint")}</span>
                    </p>
                  )}
                </div>

                {/* Standing instruction: arm it, retune it, or take it back. */}
                {live && (
                  <div className="min-w-0">
                    <label
                      htmlFor={`interval-${row.key}`}
                      className="label mb-1.5 block"
                    >
                      {t("trends.interval")}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        id={`interval-${row.key}`}
                        className="field !min-h-[36px] !py-1 text-[13px]"
                        value={draft}
                        disabled={busy === row.key}
                        onChange={(event) => {
                          const hours = Number(event.target.value);
                          setDrafts((current) => ({
                            ...current,
                            [row.key]: hours,
                          }));
                          // A retuned schedule takes effect immediately; making
                          // the operator press a second button to confirm a
                          // value they just chose is a formality that only
                          // creates a way to forget it.
                          if (row.schedule)
                            void patch(row, { intervalHours: hours });
                        }}
                      >
                        {INTERVALS.map((option) => (
                          <option key={option.hours} value={option.hours}>
                            {t(option.key)}
                          </option>
                        ))}
                      </select>

                      {row.schedule ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary !min-h-[36px] !px-3 text-[13px]"
                            disabled={busy === row.key}
                            onClick={() =>
                              void patch(row, {
                                enabled: !row.schedule?.enabled,
                              })
                            }
                          >
                            {row.schedule.enabled ? (
                              <Pause size={13} aria-hidden />
                            ) : (
                              <Play size={13} aria-hidden />
                            )}
                            {row.schedule.enabled
                              ? t("trends.pause")
                              : t("trends.resume")}
                          </button>
                          <button
                            type="button"
                            className="btn btn-quiet !min-h-[36px] !px-3"
                            disabled={busy === row.key}
                            onClick={() => void remove(row)}
                            title={t("trends.remove")}
                            aria-label={`${t("trends.remove")}: ${row.host}`}
                          >
                            <Trash2 size={14} aria-hidden />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary !min-h-[36px] !px-3 text-[13px]"
                          disabled={busy === row.key}
                          onClick={() => void arm(row)}
                        >
                          <Plus size={14} aria-hidden />
                          {t("trends.schedule")}
                        </button>
                      )}
                    </div>

                    {row.schedule && (
                      <div className="mt-2 space-y-0.5 text-[12.5px] text-ink-3">
                        <p className="flex items-center gap-1.5">
                          <CalendarClock size={12} aria-hidden />
                          {row.schedule.enabled
                            ? `${t("trends.next")}: ${stamp(row.schedule.nextRunAt)}`
                            : t("trends.paused")}
                        </p>
                        <p className="tabular">
                          {t("trends.last")}:{" "}
                          {row.schedule.lastRunAt
                            ? `${stamp(row.schedule.lastRunAt)}${
                                row.schedule.lastResultId
                                  ? ` · ${row.schedule.lastResultId.slice(6, 14)}`
                                  : ""
                              }`
                            : "—"}
                        </p>
                        <p className="text-[12px] leading-relaxed text-ink-3">
                          {t("trends.alerts")}
                        </p>
                        {row.schedule.lastOutcome === "failed" && (
                          <p
                            className="flex items-start gap-1.5"
                            style={{ color: "var(--color-fail)" }}
                          >
                            <span className="mt-0.5 shrink-0">
                              <AlertCircle size={12} aria-hidden />
                            </span>
                            <span>
                              {t("trends.failed")}
                              {row.schedule.lastError
                                ? `: ${row.schedule.lastError}`
                                : ""}
                            </span>
                          </p>
                        )}
                      </div>
                    )}

                    {error && (
                      <p
                        className="mt-2 text-[12.5px]"
                        style={{ color: "var(--color-fail)" }}
                      >
                        {error}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      {live && history.length >= 2 && (
        <CompareAudits history={history} locale={locale} t={t} />
      )}

      <DeletedRecords
        locale={locale}
        t={t}
        live={live}
        refreshToken={trailKey}
      />

      <ClearStore
        count={history.length}
        t={t}
        onCleared={() => {
          setTrailKey((current) => current + 1);
          onStoreCleared?.();
        }}
        onRestored={onStoreRestored}
      />
    </>
  );
}
