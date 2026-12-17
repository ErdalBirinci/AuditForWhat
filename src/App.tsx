import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, History, RefreshCw } from "lucide-react";
import type {
  AuditEvent,
  AuditResult,
  PhaseRecord,
  Region,
  TimelineEntry,
} from "./types";
import { publicRouteKind, resolvePublicRoute } from "./lib/publicRoute";
import { awaitFinishedAudit } from "./lib/auditRecovery";
import {
  api,
  ApiError,
  demoCanScan,
  probeEngineNow,
  probeRuntime,
  summary,
  type AuditRecord,
  type AuditSummary,
  type DemoQuota,
  type Runtime,
} from "./api";
import { translate, verdictLabel, type T } from "./i18n";
import { Hud } from "./components/Hud";
import { Report } from "./components/Report";
import { ShareView } from "./components/Share";
import { VerifyView } from "./components/Verify";
import { Trends } from "./components/Trends";
import { Sidebar } from "./components/Chrome";
import { Operations } from "./components/Operations";
import { DemoCta } from "./components/DemoCta";
import { InvoiceDesk } from "./components/InvoiceDesk";
import { Commerce } from "./components/Commerce";
import { Empty, Notice } from "./components/ui";
import { isConsolePath } from "./lib/mpr";
import { DECLARABLE_REGIONS } from "./shared/regions";
import { SECTORS, isSector, sectorLabel, type Sector } from "./shared/sectors";

/** `restoring` exists so a shared link does not flash the start form for a
 *  frame before its report arrives — the reader would see the page decide
 *  what it is. */
type Stage = "idle" | "scanning" | "done" | "restoring";

export function App() {
  const locale = "en" as const;
  const t: T = useCallback((key) => translate(locale, key), [locale]);

  const [stage, setStage] = useState<Stage>(() => {
    if (typeof window === "undefined") return "idle";
    return new URLSearchParams(window.location.search).get("audit")
      ? "restoring"
      : "idle";
  });
  /** The one alternate destination. `?view=trends` opens it on a cold load
   *  the same way `?audit=` opens a report — a URL in this app names a view,
   *  and the dashboard is worth sharing even when no single document is. */
  const [view, setView] = useState<
    "trends" | "operations" | "invoices" | "commerce" | null
  >(() => {
    if (typeof window === "undefined") return null;
    const requested = new URLSearchParams(window.location.search).get("view");
    return requested === "trends" ||
      requested === "operations" ||
      requested === "invoices" ||
      requested === "commerce"
      ? requested
      : null;
  });
  /* The invoice desk belongs to the operator console and to nothing else: it
     holds the issuer's own company details, so the demo and the sales page
     must not offer a route to it even by query string. */
  const consoleMode = isConsolePath();
  // The site's base path: "/" at a domain root, "/<repo>/" on a project page.
  // The public routes below are matched against the path with this stripped.
  const BASE_PATH = String(import.meta.env.BASE_URL);
  // Two public routes, resolved once before anything renders. On a static
  // host they arrive through the 404 fallback, which lands on the app entry
  // with the path in ?p= — the only way to reach a client-side route from
  // a host that has no files for it. The path is restored into the URL, so
  // the reader's address bar shows the link they actually opened rather
  // than the app entry the fallback used. Resolved before the operator
  // effects below so a shared dossier never asks the engine for the store.
  const [publicPath] = useState(() => {
    /*
     * The trailing slash is dropped before anything is matched, in the module
     * that owns the rule: `/verify/` — which is the sales page's footer links
     * to, and which is what the 404 fallback hands back — used to fall straight
     * through to the auditor. A public route that only works without its slash
     * is a route that does not work.
     */
    const route = resolvePublicRoute(
      window.location.pathname,
      window.location.search,
      BASE_PATH,
    );
    if (route.restored) window.history.replaceState(null, "", route.restored);
    return route.path;
  });
  const publicPage = publicRouteKind(publicPath) !== null;
  const [target, setTarget] = useState("");
  const [operator, setOperator] = useState("");
  /* Whose statement this audit will file. Empty means "the engine's own", which
     is right when the operator audits its own site and wrong for a customer's. */
  const [providerName, setProviderName] = useState("");
  const [providerContact, setProviderContact] = useState("");
  /* The jurisdiction the report should be written against. `auto` keeps the
     old behaviour — decide from the crawled hosting — and is the default,
     because most audits are of the operator's own site and the crawl is right
     about it. A customer's site is the case the declaration exists for. */
  const [region, setRegion] = useState<Region | "auto">("auto");
  /* The sector, asked beside the jurisdiction because the two together decide
     what the dossier has to speak. Optional here, unlike at the sales counter:
     an operator who does not know yet can still start the crawl, and the report
     says the sector was not stated rather than pretending one was chosen. */
  const [sector, setSector] = useState<Sector | "">("");
  const [phases, setPhases] = useState<PhaseRecord[]>([]);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [logs, setLogs] = useState<{ level: string; message: string }[]>([]);
  /* `AuditRecord` rather than `AuditResult`: the record the engine hands back
     also carries what was refused for it, which the report has to be able to
     print. A fresh run's result is the plain record and fits the same type. */
  const [result, setResult] = useState<AuditRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [history, setHistory] = useState<AuditSummary[]>([]);
  const [baseline, setBaseline] = useState<AuditResult | null>(null);
  const [series, setSeries] = useState<{ label: string; value: number }[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const auditIdRef = useRef<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  // Hoisted so the JSX below does not narrow `stage`. The explicit `boolean`
  // is load-bearing: an inferred boolean is treated as an alias for the
  // condition, so inside `{showStart && …}` TypeScript would narrow `stage`
  // to "idle" and reject the form's own `disabled={stage === "scanning"}`.
  /** Trends replaces the start screen rather than stacking with it: two
   *  competing entry points on one pane is how a reader stops knowing which
   *  one they are in. */
  const showStart: boolean = stage === "idle" && view === null;
  /** The report is on screen, so its sections exist to be indexed. Leaving
   *  for trends hides it rather than discarding the result, so coming back
   *  is instant — but the rail goes with it, or it links to sections that
   *  are not drawn. */
  const showReport: boolean = stage === "done" && view === null;

  const refreshHistory = useCallback(() => {
    api
      .listAudits()
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  /**
   * Is this build in front of a server?
   *
   * Resolved once for the start screen only, and it now decides what renders
   * rather than what a rendered control says. This build is also the public
   * copy: a form that appears and then refuses is an advertisement for
   * something the visitor cannot have, and it costs them a submit to find out.
   * So the form is shown only where the probe found a server, and the notice
   * above it is what carries the explanation on a static host — it names the
   * copy's state and hands the reader the sample instead of a dead box.
   */
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  /* The demo's remaining runs in the current window, shown before a visitor
     spends one. Absent on the operator console, which has no such ceiling. */
  const [demoQuota, setDemoQuota] = useState<DemoQuota | null>(null);

  /* The form is drawn where an audit can actually run: a server behind this
     page, or — on the published preview — the engine's open, bounded demo
     route. On a static host with no engine configured neither is true, and the
     notice below is the whole answer rather than a box that refuses. */
  const canScan = runtime === "live" || demoCanScan();

  /* The engine's own liveness, checked without the probe cache: on the free
     plan the container sleeps when idle, so the first request can arrive while
     it is still waking up and the start screen should say so and offer a retry
     rather than look broken. */
  const [engineProbe, setEngineProbe] = useState<{
    state: "checking" | "online" | "offline";
    latencyMs: number;
  }>({ state: "checking", latencyMs: 0 });

  const checkEngine = useCallback(() => {
    setEngineProbe({ state: "checking", latencyMs: 0 });
    void probeEngineNow().then((probe) =>
      setEngineProbe({
        state: probe.ok ? "online" : "offline",
        latencyMs: probe.latencyMs,
      }),
    );
  }, []);

  useEffect(() => {
    if (canScan && !publicPage) checkEngine();
  }, [canScan, checkEngine, publicPage]);

  useEffect(() => {
    if (publicPage) return;
    let cancelled = false;
    probeRuntime().then((value) => {
      if (!cancelled) setRuntime(value);
    });
    return () => {
      cancelled = true;
    };
  }, [publicPage]);

  useEffect(() => {
    // A shared dossier and the verify page need no store list, and `/api/audits`
    // is an operator route: asking for it here would answer 401 on the engine.
    if (publicPage) return;
    refreshHistory();
  }, [refreshHistory, publicPage]);

  useEffect(() => {
    if (publicPage || !demoCanScan()) {
      setDemoQuota(null);
      return;
    }
    let alive = true;
    api
      .demoQuota()
      .then((quota) => {
        if (alive) setDemoQuota(quota);
      })
      .catch(() => {
        if (alive) setDemoQuota(null);
      });
    return () => {
      alive = false;
    };
  }, [stage, publicPage]);

  /**
   * Find what to compare the open report against.
   *
   * Comparison is only meaningful against an earlier audit of the same
   * canonical target, so peers are matched on that rather than on the string
   * the operator typed — a redirect to the www host must not split the
   * history into two unrelated runs.
   */
  useEffect(() => {
    if (!result) {
      setBaseline(null);
      setSeries([]);
      return;
    }

    const seen = new Set<string>();
    const timeline = [
      ...history
        .filter((h) => h.canonicalUrl === result.canonicalUrl)
        .map((h) => ({ id: h.id, at: h.finishedAt, score: h.score })),
      { id: result.id, at: result.finishedAt, score: result.scorecard.overall },
    ]
      .filter((entry) =>
        seen.has(entry.id) ? false : (seen.add(entry.id), true),
      )
      .sort((a, b) => (a.at < b.at ? -1 : 1));

    setSeries(
      timeline.map((entry) => ({
        label: new Date(entry.at).toLocaleDateString(locale, {
          day: "2-digit",
          month: "short",
        }),
        value: entry.score,
      })),
    );

    const previous = [...timeline]
      .reverse()
      .find((entry) => entry.id !== result.id && entry.at < result.finishedAt);

    if (!previous) {
      setBaseline(null);
      return;
    }
    let cancelled = false;
    api
      .getAudit(previous.id)
      .then((audit) => {
        if (!cancelled) setBaseline(audit);
      })
      .catch(() => {
        if (!cancelled) setBaseline(null);
      });
    return () => {
      cancelled = true;
    };
  }, [result, history, locale]);

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = target.trim();
    if (!value) {
      setError(t("error.invalid"));
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let finished = false;
    auditIdRef.current = null;
    setRecovering(false);
    setError(null);
    setResult(null);
    setPhases([]);
    setTimeline([]);
    setLogs([]);
    setStartedAt(Date.now());
    setStage("scanning");
    const finishAudit = (audit: AuditRecord) => {
      finished = true;
      auditIdRef.current = null;
      setResult(audit);
      setStage("done");
      /* Both the operator console and the demo put the id in the URL: the
         demo route serves the finished record for 30 minutes by its random
         id, so the link reopens the same report and can be shared. */
      markAudit(audit.id);
      if (demoCanScan()) {
        api
          .demoQuota()
          .then(setDemoQuota)
          .catch(() => undefined);
      }
      refreshHistory();
      window.setTimeout(
        () =>
          resultRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          }),
        80,
      );
    };

    try {
      const provider = providerName.trim()
        ? {
            name: providerName.trim(),
            contactEmail: providerContact.trim() || null,
          }
        : null;
      await api.runAudit(
        value,
        operator.trim() || null,
        provider,
        region === "auto" ? null : region,
        sector || null,
        {
          locale,
          signal: controller.signal,
          onEvent: (event: AuditEvent) => {
            if (event.type === "started") {
              auditIdRef.current = event.auditId;
            } else if (event.type === "phase") {
              setPhases((current) => {
                const next = current.filter((p) => p.id !== event.phase.id);
                next.push(event.phase);
                return next;
              });
            } else if (event.type === "timeline") {
              setTimeline((current) => [...current.slice(-400), event.entry]);
            } else if (event.type === "log") {
              setLogs((current) => [
                ...current.slice(-60),
                { level: event.level, message: event.message },
              ]);
            } else if (event.type === "page") {
              setTimeline((current) => [
                ...current.slice(-400),
                {
                  at: new Date().toISOString(),
                  seq: -Math.random(),
                  method: "GET",
                  url: `page · ${event.page.title ?? event.page.url}`,
                  status: event.page.status,
                  ms: event.page.ms,
                  bytes: event.page.bytes,
                  outcome: "ok",
                },
              ]);
            } else if (event.type === "done") {
              finishAudit(event.result);
            } else if (event.type === "failed") {
              finished = true;
              setError(event.message);
              setStage("idle");
            }
          },
        },
      );
      if (finished || controller.signal.aborted) return;
      // The stream ended without a `done` frame: the server detached it at its
      // ceiling, or the connection dropped. The audit keeps running and is
      // saved, so stay on the analysis screen and collect the finished record.
      const pendingId = auditIdRef.current;
      if (pendingId) {
        setRecovering(true);
        const recovered = await awaitFinishedAudit(
          pendingId,
          controller.signal,
          {
            fetchAudit: (id) =>
              demoCanScan() ? api.getDemoAudit(id) : api.getAudit(id),
          },
        );
        setRecovering(false);
        if (controller.signal.aborted) return;
        if (recovered) {
          finishAudit(recovered);
          return;
        }
      }
      setStage((current) => {
        if (current === "scanning") {
          setError((e) => e ?? t("error.incomplete"));
          return "idle";
        }
        return current;
      });
    } catch (err) {
      if (
        (err instanceof Error && err.name === "AbortError") ||
        controller.signal.aborted
      )
        return;
      if (!finished && auditIdRef.current) {
        setRecovering(true);
        const recovered = await awaitFinishedAudit(
          auditIdRef.current,
          controller.signal,
          {
            fetchAudit: (id) =>
              demoCanScan() ? api.getDemoAudit(id) : api.getAudit(id),
          },
        );
        setRecovering(false);
        if (controller.signal.aborted) return;
        if (recovered) {
          finishAudit(recovered);
          return;
        }
      }
      // "static" is not a network condition. It names the absence of the
      // service this deployment was never given, and printing it verbatim
      // would show the operator the word "static" where a reason belongs —
      // while the generic network message below would send them to check a
      // connection they are already using to read this page.
      const message =
        err instanceof ApiError && err.message === "static"
          ? t("error.static")
          : err instanceof Error && err.message === "network"
            ? t("error.network")
            : err instanceof Error
              ? err.message
              : String(err);
      setError(message);
      setStage("idle");
      if (err instanceof Error && err.message === "network") checkEngine();
    }
  };

  const cancel = () => {
    const id = auditIdRef.current;
    if (id) {
      // Stop is cancellation, not just leaving: tell the engine to abort the
      // run, then detach this screen from it.
      const request = demoCanScan()
        ? api.cancelDemoAudit(id)
        : api.cancelAudit(id);
      request.catch(() => undefined);
    }
    auditIdRef.current = null;
    abortRef.current?.abort();
    setRecovering(false);
    setStage("idle");
  };

  /**
   * Put the open audit in the URL.
   *
   * The findings filters already live in the query string, and they are only
   * meaningful next to the audit they came from — a link saying "the critical
   * GDPR failures" is useless if the reader lands on a different report. So
   * the id travels with them, which is also what makes the link in the first
   * place restorable.
   */
  const markAudit = useCallback((id: string) => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    params.set("audit", id);
    params.delete("view");
    window.history.replaceState(
      null,
      "",
      `?${params.toString()}${window.location.hash}`,
    );
    setView(null);
  }, []);

  /**
   * Back to the start form, and take the audit out of the URL with it.
   *
   * Installed as a standalone app there is no browser back button to reach
   * this state with, so the header's mark is the only way out — and if the id
   * stayed in the query string, refreshing right after leaving would silently
   * reopen the report the operator just walked away from. Filters go too: they
   * only mean anything next to the audit they belong to.
   *
   * `replaceState`, not a history entry, for the same reason the filters use
   * it — going home is a change of view, not a step the operator needs to
   * backtrack through.
   */
  const goHome = useCallback(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      for (const key of ["audit", "verdict", "severity", "view"])
        params.delete(key);
      const query = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
      );
    }
    setResult(null);
    setStage("idle");
    setView(null);
  }, []);

  /**
   * The record is gone from the engine, so it goes from this session too.
   *
   * Leaving the report open would keep offering exports, a share link and a
   * dossier for an id that now answers 404 — and the rail would list a row that
   * opens onto nothing. The engine's own trail is where the fact lives now.
   */
  const handleDeleted = useCallback(
    (id: string) => {
      setHistory((current) => current.filter((item) => item.id !== id));
      goHome();
    },
    [goHome],
  );

  /**
   * Every record is gone, so every row and the open report go with them.
   *
   * The view stays on the trends screen: the operator just emptied the store
   * from there, and the trail beneath it is what they are about to read.
   */
  const handleStoreCleared = useCallback(() => {
    setHistory([]);
    setResult(null);
    setStage("idle");
  }, []);

  /**
   * A restore adds rows this screen has never seen, so the list is re-read from
   * the engine rather than merged from whatever the file claimed: the store is
   * the authority on which records actually got in, and it skipped some.
   */
  const handleStoreRestored = useCallback(() => {
    refreshHistory();
  }, [refreshHistory]);

  /**
   * The trends destination: every target's score movement, and the standing
   * instructions armed against them.
   *
   * `replaceState` for the same reason `goHome` uses it — a change of view,
   * not a step to backtrack through — and the document leaves the query
   * string entirely: a link saying "the trends" must not still point at the
   * report the operator just walked away from.
   */
  const openTrends = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?view=trends${window.location.hash}`,
      );
    }
    setView("trends");
  }, []);

  /** Operations: run status, queue metrics and alert settings. */
  const openOperations = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?view=operations${window.location.hash}`,
      );
    }
    setView("operations");
  }, []);

  /** The invoice desk, reached the same way trends is: one query parameter,
   *  one destination, so a reload lands on the desk instead of the start form. */
  const openInvoices = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?view=invoices${window.location.hash}`,
      );
    }
    setView("invoices");
  }, []);

  /** The sales register, reached like the other two: one query parameter, one
   *  destination. */
  const openCommerce = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?view=commerce${window.location.hash}`,
      );
    }
    setView("commerce");
  }, []);

  const loadFromHistory = async (
    id: string,
    options: { scroll?: boolean; quiet?: boolean } = {},
  ) => {
    try {
      let audit: AuditRecord;
      if (demoCanScan()) {
        try {
          audit = await api.getDemoAudit(id);
        } catch {
          // A link to the bundled sample still opens on the demo page.
          audit = await api.getAudit(id);
        }
      } else {
        audit = await api.getAudit(id);
      }
      setResult(audit);
      setStage("done");
      markAudit(audit.id);
      if (options.scroll !== false) {
        window.setTimeout(
          () =>
            resultRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            }),
          60,
        );
      }
    } catch (err) {
      // A restored link can point at an audit this store no longer holds. That
      // is not an error the reader caused, so an auto-restore stays silent and
      // leaves the start form ready.
      if (!options.quiet)
        setError(err instanceof Error ? err.message : String(err));
      setStage("idle");
    }
  };

  // Open whatever the link points at, once, before anything else is drawn.
  useEffect(() => {
    if (publicPage || typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("audit");
    if (id) void loadFromHistory(id, { scroll: false, quiet: true });
    // Deliberately mount-only: re-running this on every state change would
    // re-open the report each time a fresh audit finished.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Both routes are read-only by construction: neither can start a crawl,
  // export a file or reach an audit the token does not name.
  const shareMatch = /^\/share\/([A-Za-z0-9_.-]+)/.exec(publicPath);
  if (shareMatch) {
    return <ShareView token={shareMatch[1] ?? ""} locale={locale} t={t} />;
  }
  if (publicPath === "/verify") {
    return <VerifyView t={t} />;
  }

  return (
    <div className="min-h-screen lg:pl-[280px]">
      <a className="skip-link" href="#main">
        {t("a11y.skip")}
      </a>
      <Sidebar
        t={t}
        open={showReport}
        subject={
          result
            ? { label: result.target, verdict: result.scorecard.verdict }
            : null
        }
        history={history}
        onOpenAudit={loadFromHistory}
        onNewAudit={goHome}
        onOpenTrends={openTrends}
        trendsOpen={view === "trends"}
        onOpenOperations={consoleMode ? openOperations : undefined}
        operationsOpen={view === "operations"}
        onOpenInvoices={consoleMode ? openInvoices : undefined}
        invoicesOpen={view === "invoices"}
        onOpenCommerce={consoleMode ? openCommerce : undefined}
        commerceOpen={view === "commerce"}
      />

      {/* Left-aligned again rather than centred in the remaining width. The
          stack now has a destination — the pane at the left edge — and a ragged
          left edge that lines up with it reads as one document instead of two
          floating columns that happen to be adjacent. */}
      <main
        id="main"
        tabIndex={-1}
        className="gutter-x pb-safe mx-auto max-w-[1180px] pt-10 lg:pt-14"
      >
        {view === "trends" && (
          <div className="pt-2">
            <Trends
              history={history}
              locale={locale}
              t={t}
              onOpenAudit={loadFromHistory}
              live={runtime === "live"}
              onStoreCleared={handleStoreCleared}
              onStoreRestored={handleStoreRestored}
            />
          </div>
        )}

        {view === "operations" && consoleMode && (
          <div className="pt-2">
            <Operations locale={locale} t={t} />
          </div>
        )}

        {view === "invoices" && consoleMode && (
          <InvoiceDesk t={t} locale={locale} />
        )}

        {view === "commerce" && consoleMode && (
          <Commerce t={t} locale={locale} />
        )}

        {showStart && (
          /* Centred, and the only thing on the screen that is. The report it
             leads into is a left-aligned reading surface; making the entry
             point look like a page of the report would promise a reading order
             this screen does not have. */
          <section className="mx-auto max-w-[760px] pt-2 text-center">
            <h1 className="hero-title">{t("app.tagline")}</h1>
            <p className="mx-auto mt-4 max-w-[58ch] text-[15.5px] leading-relaxed text-ink-2">
              {t("app.description")}
            </p>

            {runtime === "static" && (
              <div className="mt-5 text-left">
                <Notice tone="info">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <AlertCircle size={14} aria-hidden />
                    <span>
                      {demoCanScan() ? t("demo.notice") : t("static.notice")}{" "}
                      <a className="link" href={`?audit=${summary.id}`}>
                        {t("static.open")}
                      </a>
                    </span>
                  </span>
                </Notice>
                {demoCanScan() && demoQuota && (
                  <p className="mt-2 text-[12.5px] text-ink-2" role="status">
                    {demoQuota.remaining > 0
                      ? t("demo.quota")
                          .replace("{remaining}", String(demoQuota.remaining))
                          .replace("{limit}", String(demoQuota.limit))
                      : t("demo.quotaNone")}
                  </p>
                )}
              </div>
            )}

            {canScan && (
              <div
                className="mx-auto mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[12.5px] text-ink-2"
                role="status"
                aria-live="polite"
              >
                <span
                  className={`inline-block size-1.5 shrink-0 rounded-full ${
                    engineProbe.state === "online"
                      ? "bg-pass"
                      : engineProbe.state === "offline"
                        ? "bg-warn"
                        : "bg-ink-3"
                  }`}
                  aria-hidden
                />
                <span>
                  {engineProbe.state === "checking"
                    ? t("engine.checking")
                    : engineProbe.state === "online"
                      ? `${t("engine.online")} · ${engineProbe.latencyMs} ms`
                      : t("engine.offline")}
                </span>
                {engineProbe.state === "offline" && (
                  <button
                    type="button"
                    className="btn btn-quiet !min-h-[30px] !px-2.5 text-[12.5px]"
                    onClick={checkEngine}
                  >
                    <RefreshCw size={13} aria-hidden />
                    {t("engine.retry")}
                  </button>
                )}
              </div>
            )}

            {/* Only where a server will answer. The probe starts unresolved, so
                this renders as `null` first: the form appearing a beat late
                locally is invisible, whereas the other polarity — showing it to
                everyone and pulling it away once the probe returns "static" —
                would advertise a control on the public copy that was never going
                to work. The notice above still explains what that copy is. */}
            {canScan && (
              <form onSubmit={start} className="panel mt-8 p-5 text-left">
                {/* Asked before the target, because it changes what the audit
                    is: an operator auditing a client's site needs the report
                    written against the client's jurisdiction, and a report
                    that silently used the CDN's country would be wrong in a
                    way the cover does not show. */}
                <div className="mb-4 border-b border-line-soft pb-4">
                  <label htmlFor="region" className="label mb-1.5 block">
                    {t("field.region")}
                  </label>
                  <select
                    id="region"
                    name="region"
                    className="field !min-h-[38px] !py-1.5 text-[14px]"
                    value={region}
                    onChange={(event) =>
                      setRegion(event.target.value as Region | "auto")
                    }
                    disabled={stage === "scanning"}
                    aria-describedby="region-hint"
                  >
                    <option value="auto">{t("field.region.auto")}</option>
                    {DECLARABLE_REGIONS.map((value) => (
                      <option key={value} value={value}>
                        {t(`region.${value}`)}
                      </option>
                    ))}
                  </select>
                  <p
                    id="region-hint"
                    className="mt-1.5 text-[12.5px] text-ink-3"
                  >
                    {t("field.region.hint")}
                  </p>
                </div>

                {/* Under the jurisdiction, for the same reason the sales page
                    puts it there: the region picks the country's instruments,
                    the sector picks the annexes that sit on top of them. */}
                <div className="mb-4 border-b border-line-soft pb-4">
                  <label htmlFor="sector" className="label mb-1.5 block">
                    {t("field.sector")}
                  </label>
                  <select
                    id="sector"
                    name="sector"
                    className="field !min-h-[38px] !py-1.5 text-[14px]"
                    value={sector}
                    onChange={(event) => {
                      const next = event.target.value;
                      setSector(isSector(next) ? next : "");
                    }}
                    disabled={stage === "scanning"}
                    aria-describedby="sector-hint"
                  >
                    <option value="">{t("field.sector.auto")}</option>
                    {SECTORS.map((id) => (
                      <option key={id} value={id}>
                        {sectorLabel(id, locale)}
                      </option>
                    ))}
                  </select>
                  <p
                    id="sector-hint"
                    className="mt-1.5 text-[12.5px] text-ink-3"
                  >
                    {t("field.sector.hint")}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div className="min-w-0">
                    <label htmlFor="target" className="label mb-1.5 block">
                      {t("field.target")}
                    </label>
                    <input
                      id="target"
                      name="target"
                      className="field"
                      placeholder={t("field.placeholder")}
                      value={target}
                      onChange={(event) => setTarget(event.target.value)}
                      autoComplete="url"
                      autoCapitalize="none"
                      spellCheck={false}
                      disabled={stage === "scanning"}
                      aria-describedby="target-hint"
                    />
                    <p
                      id="target-hint"
                      className="mt-1.5 text-[12.5px] text-ink-3"
                    >
                      {t("field.target.hint")}
                    </p>
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary sm:mb-[26px]"
                    disabled={stage === "scanning" || !target.trim()}
                  >
                    {stage === "scanning"
                      ? t("action.running")
                      : t("action.audit")}
                  </button>
                </div>

                <div className="mt-4 border-t border-line-soft pt-4">
                  <label htmlFor="operator" className="label mb-1.5 block">
                    {t("field.operator")}
                  </label>
                  <input
                    id="operator"
                    name="operator"
                    className="field !min-h-[38px] !py-1.5 text-[14px]"
                    value={operator}
                    onChange={(event) => setOperator(event.target.value)}
                    disabled={stage === "scanning"}
                    aria-describedby="operator-hint"
                  />
                  <p
                    id="operator-hint"
                    className="mt-1.5 text-[12.5px] text-ink-3"
                  >
                    {t("field.operator.hint")}
                  </p>
                </div>

                <div className="mt-4 border-t border-line-soft pt-4">
                  <label htmlFor="provider" className="label mb-1.5 block">
                    {t("field.provider")}
                  </label>
                  <input
                    id="provider"
                    name="provider"
                    className="field !min-h-[38px] !py-1.5 text-[14px]"
                    value={providerName}
                    onChange={(event) => setProviderName(event.target.value)}
                    disabled={stage === "scanning"}
                    aria-describedby="provider-hint"
                  />
                  <p
                    id="provider-hint"
                    className="mt-1.5 text-[12.5px] text-ink-3"
                  >
                    {t("field.provider.hint")}
                  </p>
                  <label
                    htmlFor="provider-contact"
                    className="label mt-3 mb-1.5 block"
                  >
                    {t("field.providerContact")}
                  </label>
                  <input
                    id="provider-contact"
                    name="provider-contact"
                    type="email"
                    className="field !min-h-[38px] !py-1.5 text-[14px]"
                    value={providerContact}
                    onChange={(event) => setProviderContact(event.target.value)}
                    disabled={stage === "scanning"}
                    aria-describedby="provider-contact-hint"
                  />
                  <p
                    id="provider-contact-hint"
                    className="mt-1.5 text-[12.5px] text-ink-3"
                  >
                    {t("field.providerContact.hint")}
                  </p>
                </div>
              </form>
            )}

            {error && (
              <div className="mt-4">
                <Notice tone="warn">
                  <span className="flex items-center gap-2">
                    <AlertCircle size={14} aria-hidden />
                    {error}
                  </span>
                </Notice>
              </div>
            )}
          </section>
        )}

        {stage === "scanning" && view === null && (
          <div className="mt-6">
            {recovering && (
              <div className="mb-3">
                <Notice>{t("hud.recovering")}</Notice>
              </div>
            )}
            <Hud
              phases={phases}
              timeline={timeline}
              target={target}
              startedAt={startedAt}
              logs={logs}
              onCancel={cancel}
              recovering={recovering}
              t={t}
            />
          </div>
        )}

        <div ref={resultRef} className={stage === "done" ? "mt-8" : "mt-8"}>
          {showReport && result && (
            <Report
              result={result}
              restoreRefusals={result.restoreRefusals ?? []}
              priorDeletions={result.priorDeletions ?? []}
              locale={locale}
              t={t}
              onNewAudit={goHome}
              onDeleted={handleDeleted}
              onOpenAudit={loadFromHistory}
              baseline={baseline}
              series={series}
              history={history}
            />
          )}

          {showReport && result && demoCanScan() && (
            <DemoCta
              auditId={result.id}
              t={t}
              allowEmail={result.id !== summary.id}
            />
          )}

          {/* The sector's own findings, beside the report rather than inside it:
              the frameworks above are the jurisdictional set, and mixing in
              checks that answer a different question would make the score read
              as one number for two things. */}
          {showReport && result?.sectorReview && (
            <section className="panel mt-4 p-5">
              <p className="label mb-2">{t("sector.review.title")}</p>
              <p className="mb-3 text-[12.5px] leading-relaxed text-ink-3">
                {t("sector.review.intro").replace(
                  "{sector}",
                  result.sectorReview.sectorLabel,
                )}
              </p>
              <ul className="space-y-2.5">
                {result.sectorReview.checks.map((check) => (
                  <li
                    key={check.id}
                    className="border-t border-line-soft pt-2.5"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="text-[11px] uppercase tracking-wide text-ink-3">
                        {check.instrument}
                      </span>
                      <span className="text-[11.5px] font-semibold text-ink-2">
                        {t(`sector.review.${check.status}`)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                      {check.requirement}
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-ink-3">
                      {check.note}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* The recent list lives in the pane above `lg`; below it the pane is
            a strip, so the list comes back down here where it can take the
            full width. One rendering, two owners by width — the pane owns the
            wide case, the page the narrow one. */}
        {/* Gated with the form rather than only on stage: this block is the
            console's empty state, and on a static host it now points at a
            control that is not rendered — "Enter a public target above"
            would address nothing, over an empty local history. The notice
            above is what speaks there instead. */}
        {runtime === "live" && showStart && !error && (
          <div className="mt-6 grid gap-5 lg:grid-cols-1">
            <Empty title={t("empty.title")} body={t("empty.body")} />
            <aside className="panel p-5 lg:hidden">
              <p className="label mb-3 flex items-center gap-1.5">
                <History size={12} aria-hidden />
                {t("section.history")}
              </p>
              {history.length === 0 ? (
                <p className="text-[13px] text-ink-3">—</p>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {history.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => loadFromHistory(item.id)}
                        className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-surface-2"
                      >
                        <span className="tabular w-8 shrink-0 text-[15px] font-semibold">
                          {item.score}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">
                            {item.target}
                          </span>
                          <span className="block text-[12px] text-ink-2">
                            {item.hostingRegion} ·{" "}
                            {verdictLabel(locale, item.verdict)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        )}

        <footer className="mt-16 border-t border-line-soft pt-6 text-[12.5px] text-ink-3">
          <p className="max-w-[78ch]">{t("disclaimer")}</p>
        </footer>
      </main>
    </div>
  );
}
