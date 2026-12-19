import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, BellRing, RefreshCw, Send } from "lucide-react";
import {
  api,
  ApiError,
  type AlertEvents,
  type AlertSettingsView,
  type AuditStatusResponse,
  type OperationRun,
} from "../api";
import type { Locale, T } from "../i18n";
import { Empty, Section } from "./ui";

function parseMetrics(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const match =
      /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{[^}]*\})?\s+(-?[\d.eE+-]+)$/.exec(
        line.trim(),
      );
    if (!match) continue;
    const value = Number(match[2]);
    if (match[1] && Number.isFinite(value)) out[match[1]] = value;
  }
  return out;
}

function statusTone(status: string): string {
  if (status === "done") return "badge badge-pass";
  if (status === "failed") return "badge badge-fail";
  if (status === "running") return "badge badge-warn";
  return "badge badge-unknown";
}

function describeError(error: unknown, t: T): string {
  if (error instanceof ApiError && error.message === "static") {
    return t("error.static");
  }
  if (error instanceof ApiError && error.message === "network") {
    return t("error.network");
  }
  return error instanceof Error ? error.message : String(error);
}

export function Operations({ locale, t }: { locale: Locale; t: T }) {
  const [status, setStatus] = useState<AuditStatusResponse | null>(null);
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<AlertSettingsView | null>(null);
  const [webhookInput, setWebhookInput] = useState("");
  const [webhookTouched, setWebhookTouched] = useState(false);
  const [events, setEvents] = useState<AlertEvents>({
    regressions: true,
    newCritical: true,
    scoreDrop: true,
    dueSoon: true,
  });
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState("22:00");
  const [quietEnd, setQuietEnd] = useState("07:00");
  const [alertsBusy, setAlertsBusy] = useState(false);
  const [alertsNotice, setAlertsNotice] = useState<string | null>(null);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [runs, text] = await Promise.all([
        api.auditsStatus(),
        api.metricsText(),
      ]);
      setStatus(runs);
      setMetrics(parseMetrics(text));
      setError(null);
    } catch (err) {
      setError(describeError(err, t));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    let alive = true;
    api
      .alertSettings()
      .then((settings) => {
        if (!alive) return;
        setAlerts(settings);
        setEvents(settings.events);
        setQuietEnabled(settings.quietHours.enabled);
        setQuietStart(settings.quietHours.start);
        setQuietEnd(settings.quietHours.end);
      })
      .catch((err: unknown) => {
        if (alive) setAlertsError(describeError(err, t));
      });
    return () => {
      alive = false;
    };
  }, [t]);

  const runs: OperationRun[] = status?.runs?.slice(0, 30) ?? [];
  const cards = useMemo(
    () => [
      {
        label: t("operations.started"),
        value:
          metrics.auditforwhat_audits_started_total ??
          status?.stats?.started ??
          0,
      },
      {
        label: t("operations.done"),
        value:
          metrics.auditforwhat_audits_done_total ?? status?.stats?.done ?? 0,
      },
      {
        label: t("operations.running"),
        value:
          metrics.auditforwhat_audits_running ??
          metrics.auditforwhat_queue_running ??
          status?.stats?.running ??
          0,
      },
      {
        label: t("operations.queued"),
        value: metrics.auditforwhat_queue_queued ?? status?.stats?.queued ?? 0,
      },
      {
        label: t("operations.store"),
        value: metrics.auditforwhat_store_audits ?? 0,
      },
      {
        label: t("operations.uptime"),
        value: metrics.auditforwhat_uptime_seconds ?? 0,
        seconds: true,
      },
    ],
    [metrics, status, t],
  );

  const saveAlerts = async () => {
    setAlertsBusy(true);
    setAlertsError(null);
    setAlertsNotice(null);
    try {
      const body: Parameters<typeof api.saveAlertSettings>[0] = {
        events,
        quietHours: {
          enabled: quietEnabled,
          start: quietStart,
          end: quietEnd,
        },
      };
      if (webhookInput.trim() || webhookTouched) {
        body.webhookUrl = webhookInput.trim() || null;
      }
      const saved = await api.saveAlertSettings(body);
      setAlerts(saved);
      setEvents(saved.events);
      setQuietEnabled(saved.quietHours.enabled);
      setQuietStart(saved.quietHours.start);
      setQuietEnd(saved.quietHours.end);
      setWebhookInput("");
      setWebhookTouched(false);
      setAlertsNotice(t("alerts.saved"));
    } catch (err) {
      setAlertsError(describeError(err, t));
    } finally {
      setAlertsBusy(false);
    }
  };

  const testWebhook = async () => {
    setAlertsBusy(true);
    setAlertsError(null);
    setAlertsNotice(null);
    try {
      await api.testAlertWebhook(webhookInput.trim() || undefined);
      setAlertsNotice(t("alerts.testSent"));
    } catch (err) {
      setAlertsError(describeError(err, t));
    } finally {
      setAlertsBusy(false);
    }
  };

  const stamp = (iso: string | null): string =>
    iso
      ? new Date(iso).toLocaleString(locale, {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "—";

  const duration = (run: OperationRun): string => {
    if (!run.startedAt) return "—";
    const end = run.finishedAt ? Date.parse(run.finishedAt) : Date.now();
    const started = Date.parse(run.startedAt);
    if (!Number.isFinite(end) || !Number.isFinite(started)) return "—";
    const seconds = Math.max(0, Math.round((end - started) / 1000));
    if (seconds < 60) return `${seconds}s`;
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  };

  return (
    <div className="space-y-5">
      <Section
        title={t("operations.title")}
        description={t("operations.description")}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary !min-h-[36px] !px-3 text-[13px]"
            onClick={() => void refresh()}
          >
            <RefreshCw size={13} aria-hidden />
            {t("operations.refresh")}
          </button>
          <span
            className="text-[12px] text-ink-3"
            role="status"
            aria-live="polite"
          >
            {loading ? t("operations.loading") : t("operations.live")}
          </span>
        </div>

        {error && (
          <p
            className="mt-3 flex items-center gap-2 text-[12.5px] text-fail"
            role="alert"
          >
            <AlertCircle size={14} aria-hidden />
            {error}
          </p>
        )}

        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <div
              key={card.label}
              className="rounded-[var(--r-control)] border border-line-soft bg-surface-2 p-3.5"
            >
              <dt className="label">{card.label}</dt>
              <dd className="tabular mt-1 text-[24px] font-semibold leading-none tracking-[-0.02em]">
                {card.seconds
                  ? (() => {
                      const total = Math.round(card.value);
                      const hours = Math.floor(total / 3600);
                      const minutes = Math.floor((total % 3600) / 60);
                      return hours > 0
                        ? `${hours}h ${minutes}m`
                        : `${minutes}m`;
                    })()
                  : card.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-6 overflow-x-auto" tabIndex={0}>
          <table className="w-full border-collapse text-[12.5px]">
            <caption className="sr-only">{t("operations.runsCaption")}</caption>
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="label py-2 pr-3 font-medium">
                  {t("operations.col.audit")}
                </th>
                <th scope="col" className="label py-2 pr-3 font-medium">
                  {t("operations.col.target")}
                </th>
                <th scope="col" className="label py-2 pr-3 font-medium">
                  {t("operations.col.kind")}
                </th>
                <th scope="col" className="label py-2 pr-3 font-medium">
                  {t("operations.col.status")}
                </th>
                <th scope="col" className="label py-2 pr-3 font-medium">
                  {t("operations.col.started")}
                </th>
                <th scope="col" className="label py-2 pr-3 font-medium">
                  {t("operations.col.duration")}
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr
                  key={run.id}
                  className="border-b border-line-soft align-top"
                >
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-ink-3">
                    {run.id.slice(0, 18)}
                  </td>
                  <td
                    className="max-w-[220px] truncate py-2.5 pr-3"
                    title={run.target}
                  >
                    {run.target}
                  </td>
                  <td className="py-2.5 pr-3 text-ink-2">{run.kind}</td>
                  <td className="py-2.5 pr-3">
                    <span className={statusTone(run.status)}>{run.status}</span>
                    {run.error && (
                      <p className="mt-1 max-w-[240px] text-[11.5px] leading-snug text-fail">
                        {run.error}
                      </p>
                    )}
                  </td>
                  <td className="tabular py-2.5 pr-3 text-ink-2">
                    {stamp(run.startedAt)}
                  </td>
                  <td className="tabular py-2.5 pr-3 text-ink-2">
                    {duration(run)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {runs.length === 0 && !loading && (
            <div className="mt-3">
              <Empty
                title={t("operations.noRuns")}
                body={t("operations.noRunsBody")}
              />
            </div>
          )}
        </div>
      </Section>

      <Section title={t("alerts.title")} description={t("alerts.description")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[13px] font-medium">
              {alerts?.configured
                ? t("alerts.configured").replace("{hint}", alerts.hint ?? "…")
                : t("alerts.notConfigured")}
            </p>
            {alerts?.source === "env" && (
              <p className="mt-1 text-[12px] text-ink-3">
                {t("alerts.envFallback")}
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary !min-h-[36px] !px-3 text-[13px]"
            disabled={alertsBusy}
            onClick={() => void testWebhook()}
          >
            <Send size={13} aria-hidden />
            {t("alerts.test")}
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="label mb-1.5 block">{t("alerts.webhook")}</span>
            <input
              type="url"
              className="field !min-h-[38px] !py-1.5 text-[13px]"
              value={webhookInput}
              onChange={(event) => {
                setWebhookInput(event.target.value);
                setWebhookTouched(true);
              }}
              placeholder={
                alerts?.source === "env"
                  ? t("alerts.webhookEnvPlaceholder")
                  : "https://hooks.slack.com/services/…"
              }
              autoComplete="off"
              spellCheck={false}
              aria-describedby="alerts-webhook-hint"
            />
            <span
              id="alerts-webhook-hint"
              className="mt-1 block text-[12px] text-ink-3"
            >
              {t("alerts.webhookHint")}
            </span>
          </label>

          <fieldset>
            <legend className="label mb-2">{t("alerts.events")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["regressions", "alerts.event.regressions"],
                  ["newCritical", "alerts.event.newCritical"],
                  ["scoreDrop", "alerts.event.scoreDrop"],
                  ["dueSoon", "alerts.event.dueSoon"],
                ] as [keyof AlertEvents, string][]
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-start gap-2 rounded-[var(--r-inner)] border border-line-soft p-2.5 text-[12.5px]"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
                    checked={events[key]}
                    onChange={(event) =>
                      setEvents((current) => ({
                        ...current,
                        [key]: event.target.checked,
                      }))
                    }
                  />
                  <span>{t(label)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="rounded-[var(--r-control)] border border-line-soft p-3">
            <legend className="label px-1">{t("alerts.quietHours")}</legend>
            <label className="flex items-center gap-2 text-[12.5px]">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-accent)]"
                checked={quietEnabled}
                onChange={(event) => setQuietEnabled(event.target.checked)}
              />
              <BellRing size={13} aria-hidden />
              {t("alerts.quietEnable")}
            </label>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label>
                <span className="label mb-1 block">
                  {t("alerts.quietStart")}
                </span>
                <input
                  type="time"
                  className="field !min-h-[34px] !py-1 text-[12.5px]"
                  value={quietStart}
                  onChange={(event) => setQuietStart(event.target.value)}
                  disabled={!quietEnabled}
                />
              </label>
              <label>
                <span className="label mb-1 block">{t("alerts.quietEnd")}</span>
                <input
                  type="time"
                  className="field !min-h-[34px] !py-1 text-[12.5px]"
                  value={quietEnd}
                  onChange={(event) => setQuietEnd(event.target.value)}
                  disabled={!quietEnabled}
                />
              </label>
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
              {t("alerts.quietHint")}
            </p>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn btn-primary !min-h-[36px] !px-3 text-[13px]"
              disabled={alertsBusy}
              onClick={() => void saveAlerts()}
            >
              {alertsBusy ? t("alerts.working") : t("alerts.save")}
            </button>
            {(alertsNotice || alertsError) && (
              <p
                role="status"
                aria-live="polite"
                className={`text-[12.5px] ${alertsError ? "text-fail" : "text-pass"}`}
              >
                {alertsError ?? alertsNotice}
              </p>
            )}
          </div>
        </div>
      </Section>
    </div>
  );
}
