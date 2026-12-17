import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, CircleStop, Globe, Info, ServerCog } from "lucide-react";
import type { PhaseId, PhaseRecord, TimelineEntry } from "../types";
import type { T } from "../i18n";
import { Meter } from "./ui";

const PHASES: PhaseId[] = [
  "resolve",
  "robots",
  "headers",
  "crawl",
  "scripts",
  "consent",
  "accessibility",
  "services",
  "inspection",
  "regulatory",
  "intelligence",
  "seal",
];

const PHASE_GLYPH: Record<PhaseRecord["status"], string> = {
  pending: "○",
  running: "◐",
  done: "●",
  skipped: "⊘",
  failed: "✕",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function outcomeTone(outcome: TimelineEntry["outcome"]): string {
  if (outcome === "ok") return "text-pass";
  if (outcome === "blocked") return "text-warn";
  if (outcome === "error" || outcome === "timeout") return "text-fail";
  return "text-ink-3";
}

/**
 * The scanning HUD.
 *
 * It reports live progress rather than decorating idle space, which is why it
 * is the only continuously animated surface in the product: the sweep line and
 * the pulse both stop under prefers-reduced-motion, and the phase text carries
 * the same information either way (SC 2.2.2 is satisfied by the pause control
 * in the header, and the content never depends on the motion).
 */
export function Hud({
  phases,
  timeline,
  target,
  startedAt,
  logs,
  onCancel,
  recovering = false,
  t,
}: {
  phases: PhaseRecord[];
  timeline: TimelineEntry[];
  target: string;
  startedAt: number;
  logs: { level: string; message: string }[];
  onCancel: () => void;
  /** True when the live stream detached and the engine is still working. */
  recovering?: boolean;
  t: T;
}) {
  const [elapsed, setElapsed] = useState(0);
  const timelineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(
      () => setElapsed(Date.now() - startedAt),
      200,
    );
    return () => window.clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    const node = timelineRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [timeline.length]);

  const overall = useMemo(() => {
    if (!phases.length) return 0;
    // The engine announces a phase when it starts, so `phases` only ever holds
    // the ones already reached. Dividing by that count made the meter jump to
    // 95% while six of the twelve phases were still queued — the screen read as
    // finished for the minute of work that remained. The denominator is the
    // full list above, and a failure or a skip is a phase that is over.
    const settled = phases.filter(
      (p) =>
        p.status === "done" || p.status === "skipped" || p.status === "failed",
    ).length;
    const running = phases.find((p) => p.status === "running");
    return Math.min(
      100,
      Math.round(((settled + (running?.progress ?? 0)) / PHASES.length) * 100),
    );
  }, [phases]);

  const totals = useMemo(
    () => ({
      requests: timeline.length,
      bytes: timeline.reduce((sum, e) => sum + e.bytes, 0),
      blocked: timeline.filter((e) => e.outcome === "blocked").length,
      pages: timeline.filter((e) => e.url.startsWith("page · ")).length,
    }),
    [timeline],
  );

  /* One browser session is opened per audit when the host has a browser. The
     HUD cannot see the host directly, so it reports the session as active
     once a browser-bound phase has started. */
  const browsers = useMemo(
    () =>
      phases.some(
        (phase) =>
          (phase.id === "crawl" ||
            phase.id === "consent" ||
            phase.id === "accessibility") &&
          phase.status !== "pending",
      )
        ? 1
        : 0,
    [phases],
  );

  const lastLog = logs[logs.length - 1];

  /* A rough estimate from the phase meter and the clock. Shown only after the
     meter has moved and a few seconds have passed, so a first request that is
     still connecting never prints a wild number. */
  const remainingLabel = useMemo(() => {
    if (overall >= 100 || overall < 4 || elapsed < 8000) return null;
    const estimate = (elapsed * (100 - overall)) / overall;
    if (estimate <= 8000) return t("hud.remainingSoon");
    const seconds = Math.min(900, Math.max(5, Math.round(estimate / 5000) * 5));
    const time =
      seconds >= 60
        ? `${Math.floor(seconds / 60)}m ${seconds % 60}s`
        : `${seconds}s`;
    return t("hud.remaining").replace("{time}", time);
  }, [overall, elapsed, t]);

  return (
    <div className="panel overflow-hidden" aria-busy="true">
      {/* Header rail: target, elapsed, pause control. */}
      <div className="glass-rail relative flex flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3.5">
        <div
          className="scan-sweep pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-accent/12 to-transparent"
          aria-hidden
        />
        <span className="flex items-center gap-2 text-[13px] font-medium">
          <span
            className="pulse-dot inline-block h-1.5 w-1.5 rounded-full bg-accent"
            aria-hidden
          />
          {t("action.running")}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-ink-2">
          <Globe size={13} aria-hidden />
          <span className="truncate font-mono text-[12px]">{target}</span>
        </span>
        <span className="tabular text-[12.5px] text-ink-2">
          {totals.pages} {t("hud.pages")}
        </span>
        <span className="tabular text-[12.5px] text-ink-2">
          {browsers} {t("hud.browsers")}
        </span>
        <span className="tabular ml-auto text-[13px] text-ink-2">
          {(elapsed / 1000).toFixed(1)}s {t("hud.elapsed")}
        </span>
        {remainingLabel && (
          <span className="tabular text-[12.5px] text-ink-3">
            {remainingLabel}
          </span>
        )}
        {recovering && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11.5px] font-medium text-accent">
            <span
              className="pulse-dot inline-block h-1.5 w-1.5 rounded-full bg-accent"
              aria-hidden
            />
            {t("hud.serverContinues")}
          </span>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="btn btn-quiet !min-h-[32px] !px-3 text-[13px]"
        >
          <CircleStop size={14} aria-hidden />
          {t("action.cancel")}
        </button>
      </div>

      <p className="flex items-center gap-2 border-b border-line-soft bg-surface-2 px-6 py-2 text-[12px] text-ink-2">
        <Info size={13} aria-hidden className="shrink-0" />
        {recovering ? t("hud.serverContinuesNote") : t("hud.keepOpen")}
      </p>

      <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        {/* Phase progression */}
        <div>
          <div className="mb-3 flex items-baseline justify-between">
            <span className="label">{t("hud.title")}</span>
            <span className="tabular text-[13px] font-medium">{overall}%</span>
          </div>
          <Meter value={overall} tone="neutral" />

          <ol
            className="mt-4 space-y-0.5"
            aria-live="polite"
            aria-atomic="false"
          >
            {PHASES.map((id) => {
              const phase = phases.find((p) => p.id === id);
              const status = phase?.status ?? "pending";
              const isCurrent = status === "running";
              return (
                <li
                  key={id}
                  className={`flex items-center gap-2.5 rounded-[var(--r-inner)] px-2 py-1.5 text-[13px] ${
                    isCurrent
                      ? "bg-surface-2 font-medium"
                      : status === "pending"
                        ? "text-ink-3"
                        : ""
                  }`}
                >
                  <span
                    className={`w-3 text-center ${
                      status === "done"
                        ? "text-pass"
                        : status === "running"
                          ? "text-accent"
                          : status === "failed"
                            ? "text-fail"
                            : "text-ink-3"
                    }`}
                    aria-hidden
                  >
                    {PHASE_GLYPH[status]}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {t(`phase.${id}`)}
                  </span>
                  <span className="shrink-0 text-[11px] text-ink-3">
                    {status === "running"
                      ? `${Math.round((phase?.progress ?? 0) * 100)}%`
                      : t(`phase.${status}`)}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="mt-4 flex items-center gap-4 border-t border-line-soft pt-3 text-[12px] text-ink-2">
            <span className="flex items-center gap-1.5">
              <Activity size={12} aria-hidden />
              <span className="tabular">{totals.requests}</span>{" "}
              {t("hud.blocks")}
            </span>
            <span className="tabular">{formatBytes(totals.bytes)}</span>
            {totals.blocked > 0 && (
              <span className="text-warn">{totals.blocked} blocked</span>
            )}
          </div>

          {lastLog && (
            <p
              className="mt-2 truncate text-[12px] text-ink-3"
              aria-live="polite"
            >
              {lastLog.message}
            </p>
          )}
        </div>

        {/* Request diagnostic timeline */}
        <div className="min-w-0">
          <div className="mb-3 flex items-center gap-2">
            <ServerCog size={13} className="text-ink-2" aria-hidden />
            <span className="label">{t("hud.requestLog")}</span>
          </div>
          <div
            ref={timelineRef}
            className="scroll-fade h-[320px] overflow-y-auto rounded-[var(--r-control)] border border-line-soft bg-surface-2"
          >
            {timeline.length === 0 ? (
              <p className="p-4 text-[12.5px] text-ink-3">
                {t("hud.noRequests")}
              </p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {timeline.map((entry) => (
                  <li
                    key={entry.seq}
                    className="flex items-center gap-3 px-3 py-1.5 font-mono text-[11.5px]"
                  >
                    <span className="tabular w-8 shrink-0 text-ink-3">
                      {entry.ms}ms
                    </span>
                    <span
                      className={`tabular w-9 shrink-0 ${entry.status && entry.status >= 400 ? "text-fail" : "text-ink-2"}`}
                    >
                      {entry.status ?? "—"}
                    </span>
                    <span
                      className="min-w-0 flex-1 truncate text-ink-2"
                      title={entry.url}
                    >
                      {entry.url}
                    </span>
                    <span className={`shrink-0 ${outcomeTone(entry.outcome)}`}>
                      {entry.outcome}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
