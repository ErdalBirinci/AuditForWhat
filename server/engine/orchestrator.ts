import crypto from "node:crypto";
import type {
  AuditEvent,
  AuditResult,
  EngineInfo,
  FrameworkId,
  Infrastructure,
  PhaseId,
  PhaseRecord,
  ProviderIdentity,
  Region,
  Territoriality,
  TimelineEntry,
} from "../types.js";
import { config } from "../config.js";
import {
  request,
  isLoopbackHost,
  seedOriginSession,
  originSessionPairs,
} from "../util/http.js";
import { resetBrowser, warmBrowser } from "../util/browser.js";
import { loadHtml } from "../util/html.js";
import { BlockedTargetError, inspectTarget } from "../util/target.js";
import { crawl, collectResources, type PageArtifact } from "./crawler.js";
import {
  resolveInfrastructure,
  applicability,
  regionLabel,
  EU_EEA,
} from "./jurisdiction.js";
import { applyDeclaredRegion } from "../../src/shared/regions.js";
import { gatherSectorEvidence, reviewSector } from "./sectorProfile.js";
import type { Sector } from "../../src/shared/sectors.js";
import { analyseSecurityHeaders, analyseSecurityTxt } from "./headers.js";
import { buildTrackerInventory, parseSetCookie } from "./trackers.js";
import { buildCoverage } from "./coverage.js";
import { analyseConsent } from "./consent.js";
import { probeConsent, type ConsentProbeResult } from "./consentProbe.js";
import { anchorRoot } from "./timestamp.js";
import { probeServiceSurface, type ServiceSurface } from "./serviceSurface.js";
import { browserEnabled } from "../util/browser.js";
import { analyseAccessibility } from "./a11y.js";
import { scanAccessibility, type AxeScanResult } from "./axeScan.js";
import { analyseDarkPatterns } from "./darkPatterns.js";
import { analyseAiAct } from "./aiAct.js";
import { analyseImpressum, IMPRESSUM_LINK } from "./impressum.js";
import { analyseTransparency, PRIVACY_LINK } from "./transparency.js";
import { inspectDeep } from "./inspection.js";
import {
  evalSecurity,
  evalConsent,
  evalTrackers,
  evalTransparency,
  evalA11y,
  evalDarkPatterns,
  evalAiAct,
  evalImpressum,
  evalDsaExtras,
  evalInternational,
  manualControls,
  type EvalMap,
} from "./evaluators.js";
import { assessFramework, buildScorecard, buildDossier } from "./scoring.js";
import { heuristicNarrative } from "./intelligence.js";
import { EvidenceLedger } from "./ledger.js";
import { saveScreenshot } from "../store.js";
import { captureRecord } from "../util/capture.js";
import type { CaptureShot } from "../util/capture.js";
import { FRAMEWORKS, CONTROLS, CONTROLS_BY_ID } from "./frameworks.js";
import { evaluateExtras, manualExtraReasons } from "./extraEvaluators.js";
import { scanForSecrets } from "./leakedKeys.js";
import { UNASSESSED, UNASSESSED_NOTE } from "./unassessed.js";
import { RULES_VERSION } from "./rule-version.js";

export const PHASE_ORDER: PhaseId[] = [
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

/**
 * The phases a sealed record must not still be carrying.
 *
 * `running` and `pending` are the two states that misreport a finished audit:
 * one draws a spinner over a report that is done, the other says a phase was
 * attempted and never began. `done`, `skipped` and `failed` all describe an
 * outcome, which is what a filed record is for. The rule lives here rather than
 * in the test so that the test asserts what ships: a second copy of it would
 * agree with itself.
 */
export function openPhases(phases: PhaseRecord[]): PhaseId[] {
  return phases
    .filter((phase) => phase.status === "running" || phase.status === "pending")
    .map((phase) => phase.id);
}

function abortError(): Error {
  const error = new Error("cancelled");
  error.name = "AbortError";
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/**
 * A phase controller that follows both the run's signal and its own deadline.
 * Without the link, a Stop press would only be noticed at the next phase
 * boundary, after the browser-bound phase had spent its full budget.
 */
function linkedController(signal?: AbortSignal): {
  controller: AbortController;
  dispose: () => void;
} {
  const controller = new AbortController();
  if (!signal) return { controller, dispose: () => undefined };
  const onAbort = () => controller.abort();
  if (signal.aborted) controller.abort();
  else signal.addEventListener("abort", onAbort, { once: true });
  return {
    controller,
    dispose: () => signal.removeEventListener("abort", onAbort),
  };
}

export interface AuditOptions {
  url: string;
  /** Pre-minted id so a route can register a run for cancellation at once. */
  auditId?: string;
  operator?: string | null;
  /**
   * The sector the operator said the business is in, when they said one.
   *
   * Stored rather than used to filter the crawl: which instruments bind is the
   * jurisdictional matrix's question, and a sector does not add a statute by
   * itself. It decides the annexes the person writing the report opens, and a
   * record that does not carry the answer makes them ask again or guess.
   */
  sector?: Sector | null;
  /**
   * The jurisdiction the operator asked the report to be written against.
   *
   * Absent means "decide from the crawl", which is what every caller did before
   * this field existed. Present means the operator has told us where the
   * business is established, and the binding set follows that answer instead of
   * the address a CDN happened to answer from.
   */
  region?: Region | null;
  /** Who the accessibility documents are filed by; the engine default when absent. */
  provider?: ProviderIdentity | null;
  /**
   * The client a read-only token will be able to open this record with.
   *
   * An operator assignment, not a token: the audit runs under the operator's
   * authority and the client only gains a read path to the result.
   */
  clientId?: string | null;
  /**
   * Pages to re-read instead of discovering them.
   *
   * A re-check reads the pages its predecessor read, so the second record is
   * comparable to the first and costs a handful of requests rather than a full
   * crawl. Everything else — scoring, sealing, captures — is the same run, so
   * the two records can be diffed by control id.
   */
  seeds?: string[] | null;
  /**
   * A page budget smaller than the deployment's, for the public demo.
   *
   * The audit that runs from `/demo/` is anonymous and unpaying, so it reads
   * the landing page and the documents it links to rather than the fifteen a
   * paid audit is allowed — and it never spends a slice of that budget on a
   * sitemap, which on a large site could name a thousand URLs.
   */
  maxPages?: number | null;
  emit: (event: AuditEvent) => void;
  signal?: AbortSignal;
}

/**
 * The one-line summary of a surface, for the progress rail.
 *
 * Written as prose rather than a count because the count alone reads as a
 * score: an audit that found three well-known paths has not found three
 * defects, and one that found none has not found nothing.
 */
function describeSurface(s: ServiceSurface): string {
  if (s.unavailableReason)
    return `Well-known surface not measured: ${s.unavailableReason}`;
  if (s.reachableCount === 0)
    return "No well-known machine-facing path was published";
  const parts = [`${s.reachableCount} well-known path(s)`];
  if (s.oidc) parts.push("OIDC discovery published");
  if (!s.securityTxtPresent) parts.push("no security.txt");
  if (s.redirectUriValidation === "accepted")
    parts.push("redirect_uri not validated");
  return parts.join(", ");
}

/**
 * Run a browser-bound step with a wall-clock ceiling.
 *
 * A container's Chromium can stop answering — a crashed renderer, a page that
 * holds the main thread, a protocol call that never resolves — and every call
 * inside a measurement carries its own timeout, which a doomed phase then
 * spends one after another. That is what happened to glia.com: the audit went
 * silent after the scripts phase, the proxy in front of the engine closed the
 * stream, and the screen could only say "network error". The ceiling belongs on
 * the measurement.
 *
 * Null means the measurement did not happen, and the phase says so. It is never
 * read as a clean result, and a failure inside the step is an absence too
 * rather than an audit that dies at minute four.
 */
export async function bounded<T>(
  work: Promise<T>,
  ms: number,
  label: string,
  log: (level: "info" | "warn" | "error", message: string) => void,
  onTimeout?: () => void,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const settled = work.catch((error: unknown) => {
    if (!timedOut) {
      log(
        "warn",
        `${label} failed (${error instanceof Error ? error.message : String(error)}); the report says it was not measured.`,
      );
    }
    return null;
  });
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      log(
        "warn",
        `${label} did not finish within ${Math.max(1, Math.round(ms / 1000))}s and was skipped; the report says it was not measured.`,
      );
      try {
        onTimeout?.();
      } catch {
        /* cancellation is best-effort; the ceiling still holds */
      }
      resolve(null);
    }, ms);
  });
  try {
    return await Promise.race([settled, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runAudit(options: AuditOptions): Promise<AuditResult> {
  const { emit, signal } = options;
  throwIfAborted(signal);
  const startedAt = new Date();
  const t0 = performance.now();
  // Routes pre-mint the id so they can register the run for cancellation
  // before a queue slot opens; other callers get one minted here.
  const auditId = options.auditId ?? `audit_${crypto.randomUUID()}`;
  // Early id so a client whose stream detaches can fetch the finished record
  // instead of being thrown back to the form.
  if (!options.auditId) emit({ type: "started", auditId });
  const ledger = new EvidenceLedger();
  const timeline: TimelineEntry[] = [];
  let seq = 0;

  const phases: PhaseRecord[] = PHASE_ORDER.map((id) => ({
    id,
    status: "pending",
    progress: 0,
  }));
  const emitPhase = (id: PhaseId, patch: Partial<PhaseRecord>) => {
    const phase = phases.find((p) => p.id === id);
    if (!phase) return;
    Object.assign(phase, patch);
    emit({ type: "phase", phase: { ...phase } });
  };
  const startPhase = (id: PhaseId) =>
    emitPhase(id, {
      status: "running",
      startedAt: new Date().toISOString(),
      progress: 0.02,
    });
  const finishPhase = (id: PhaseId, note?: string) =>
    emitPhase(id, {
      status: "done",
      finishedAt: new Date().toISOString(),
      progress: 1,
      ...(note ? { note } : {}),
    });
  const progress = (id: PhaseId, value: number, note?: string) =>
    emitPhase(id, {
      progress: Math.min(0.99, Math.max(0.02, value)),
      ...(note ? { note } : {}),
    });
  const log = (level: "info" | "warn" | "error", message: string) =>
    emit({ type: "log", level, message, at: new Date().toISOString() });

  const observer = (o: {
    url: string;
    method: string;
    status: number | null;
    ms: number;
    bytes: number;
    outcome: TimelineEntry["outcome"];
    detail?: string;
  }) => {
    timeline.push({
      at: new Date().toISOString(),
      seq: seq++,
      method: o.method,
      url: o.url,
      status: o.status,
      ms: o.ms,
      bytes: o.bytes,
      outcome: o.outcome,
      detail: o.detail,
    });
    emit({
      type: "timeline",
      entry: timeline[timeline.length - 1] as TimelineEntry,
    });
  };

  const limitations: string[] = [
    "Pages are read as served HTML plus response headers and DNS records, and pages the plain fetch is refused are re-fetched through a browser installed on this host, so the DOM examined for those pages is the post-script document. Even then the browser is not driven: nothing is clicked, typed or scrolled, so behaviour that only appears after interaction - tag manager releases, consent callbacks, single-page-application routes - is inferred from source rather than observed. The pages fetched are a bounded sample, not a map of the site: a link no fetched page carried is a page the audit has not seen, and an unseen page is silence here, not compliance. Where no browser is available the audit runs fetch-only and states that in its scope statement.",
    "Third-party resources are read two ways. The markup says what a page declares; where a browser is installed on this host, a second load in a fresh isolated context and its resource timing say what the page actually asks for. A vendor in that second list and not the first is one no static read could have found, and it is reported as seen live. Where the audit ran fetch-only no request was observed and none is claimed to have been, which is a limit of the evidence rather than an absence of traffic.",
    "Consent timing is the sharper use of the same isolation. The page is loaded twice: once untouched, and once again after the banner's accept control has been pressed and the document reloaded. A non-essential request seen on the first load is storage before consent, measured rather than inferred from source order, and the panel reporting it below says which of the two passes each URL came from. Without a browser on the host the audit runs fetch-only and reports consent from markup alone, without the live pre-consent baseline.",
    "Accessibility markers are read against every page fetched rather than the landing page alone, and reduced to one site-wide set: a marker every page must have holds only where every page holds it, a defect on any page is carried for the site, and tallies are summed. That is conformance rather than an average, and it means a single badly marked-up subpage lowers a score an average would have hidden.",
    "The privacy notice is checked item by item against the Article 13 and 14 disclosure list, and the matched sentence is carried as evidence. The check runs against the notice itself rather than every page the crawl reached, because a footer repeated site-wide is not a disclosure in the notice. Where no notice page was reachable the record is empty, which means untested rather than non-compliant.",
    "The machine-facing surface is read unauthenticated: a fixed list of well-known paths on the audited origin, with GET requests only. This is deliberately not an attempted audit of an authenticated service - no credentials are held, and an endpoint that requires a valid client identifier or token answers with its own error handling. A server that accepts an unregistered redirect_uri is reported as having accepted it; one that refuses is reported as refusing. Neither is evidence about the authenticated behaviour behind that check.",
    "Verdicts are calibrated against the rule rather than against the code. A corpus of truth cases states the verdict each control must reach on an observation where the regulatory answer is knowable, and the engine is required to agree. The corpus is maintained by hand and a disagreement is either a real false assurance - a control passing a site it should have caught - or a real false positive; both are reported as such. Two defects were found this way and fixed: a report-only Content-Security-Policy was satisfying the control about an enforced defence, and a consent transfer measured by the two-pass probe never reached the control verdict it existed to decide.",
    "Static analysis does not compute rendered colour contrast or the realised size of an interactive target, including when the markup came from a browser render. Those controls are reported as requiring a rendered check.",
    "A rendered capture is one instant of one page. It shows what a visitor met - the banner as it sat above the fold, the page a refusal left behind - and it proves nothing about what the server stored or what a script did after the picture was taken, which is why the controls that turn on those facts are decided by the request and cookie record and not by the image. Captures exist for the pages this run read through a browser, and only while the operator's store still holds them, so a dossier can carry fewer of them than pages read, or none, without the audit having seen any less than it reports.",
    "Document obligations, including the Art. 30 record, the DPIA, the transfer impact assessment and the NIS 2 risk management measures, are not observable from outside the organisation and are reported as manual workstream items.",
    "The territoriality determination rests on hosting infrastructure. It is a strong default, not a substitute for the controller's own establishment and targeting analysis under each instrument's own scope provision.",
  ];

  // The register is part of the dossier, not an appendix to this file: a
  // reader of the PDF has to be able to tell an instrument that does not
  // apply from one the auditor never examined.
  limitations.push(
    "Deliberately outside the scored set (" +
      UNASSESSED.length +
      "): " +
      UNASSESSED.map((r) => r.name).join("; ") +
      ". " +
      UNASSESSED_NOTE,
  );

  // ---------------------------------------------------------------- resolve
  startPhase("resolve");
  let target: URL;
  try {
    target = new URL(
      /^https?:\/\//i.test(options.url)
        ? options.url
        : `https://${options.url}`,
    );
    if (!target.hostname) throw new Error("no hostname");
  } catch {
    finishPhase("resolve", "Target could not be parsed as a URL.");
    emit({
      type: "failed",
      message: `"${options.url}" is not a valid URL. Enter a host such as example.eu or a full https:// address.`,
    });
    throw new Error("invalid-url");
  }
  /**
   * Refuse a target that lives inside this network.
   *
   * The route checks too, but this is the function every path funnels
   * through — including the scheduler, which has no route in front of it — and
   * an audit of a loopback address is not a compliance finding, it is a proxy
   * for whatever else the resolver can reach.
   */
  const reachable = await inspectTarget(target);
  if (!reachable.allowed) {
    const error = new BlockedTargetError(
      reachable.reason ?? "the target is not public",
    );
    finishPhase("resolve", "Target refused: it is not a public address.");
    log("error", error.message);
    emit({ type: "failed", message: error.message });
    throw new Error("private-target");
  }

  progress("resolve", 0.2, `Resolving ${target.hostname}`);
  log("info", `Audit started against ${target.toString()}`);
  // Start Chromium now so its cold start overlaps the crawl instead of
  // delaying the accessibility scan past its ceiling at the end of the run.
  warmBrowser();
  // The operator's standing credentials (CRAWL_EXTRA_COOKIES) belong to this
  // origin from the very first request — robots.txt included — rather than
  // reaching only whichever retry rung happened to remember them.
  seedOriginSession(target.toString(), config.crawl.extraCookies);

  const infra = await resolveInfrastructure(target.hostname);
  throwIfAborted(signal);
  progress(
    "resolve",
    0.8,
    `${infra.hostingRegion} jurisdiction, ${infra.confidence} confidence`,
  );

  // TLS posture: whether plain HTTP upgrades, which is the only transport
  // question a passive audit can answer without breaking anything.
  const tls = {
    https: target.protocol === "https:",
    redirectFromHttp: false,
    hstsPreloadListed: null as boolean | null,
  };
  if (target.protocol === "http:") {
    const probe = await request(target.toString(), {
      timeoutMs: 8000,
      observer,
      signal,
      redirects: 1,
    });
    tls.redirectFromHttp =
      probe.finalUrl.startsWith("https://") ||
      Boolean(probe.headers["location"]?.startsWith("https://"));
  }
  const infrastructure: Infrastructure = {
    hostname: target.hostname,
    addresses: infra.addresses,
    primaryIp: infra.primaryIp,
    isPrivate: infra.isPrivate,
    reverseDns: infra.reverseDns,
    asn: infra.asn,
    organization: infra.organization,
    isp: infra.isp,
    country: infra.country,
    countryCode: infra.countryCode,
    region: infra.region,
    city: infra.city,
    hostingRegion: infra.hostingRegion,
    confidence: infra.confidence,
    resolverSource: infra.resolverSource,
    nameservers: infra.nameservers.map((h) => ({ host: h })),
    mailPolicy: infra.mailPolicy,
    tls,
    notes: infra.notes,
  };
  ledger.add("infrastructure", target.hostname, infrastructure);
  finishPhase(
    "resolve",
    `${regionLabel(infra.hostingRegion)}, ${infra.confidence} confidence via ${infra.resolverSource}`,
  );

  // ------------------------------------------------------- territoriality
  /* A declared jurisdiction replaces the hosting-derived one. The operator
     knows where the business is established; an IP address only knows where an
     edge answered. Without a declaration the crawl decides, so an audit that
     was never asked the question is assessed exactly as before. */
  const declaredRegion = options.region ?? null;
  const basis = applyDeclaredRegion(
    declaredRegion,
    infra.hostingRegion,
    infrastructure.countryCode ?? null,
  );
  const hosting = basis.region;
  const tld = target.hostname.split(".").pop()?.toLowerCase() ?? "";
  const observationsForScope = {
    declaredRegion,
    hasEuLanguageHint: false,
    tracksEuUsers: false,
    hostingCountry: basis.country,
    childDirected: false,
    zhHint: false,
    trHint: false,
    jaHint: false,
    koHint: false,
    heHint: false,
    arHint: false,
    indicHint: false,
  };
  const territory = {
    hosting,
    euish: hosting === "EU" || hosting === "DE",
  };

  // ---------------------------------------------------------------- robots
  startPhase("robots");
  const canonicalOrigin = `${target.protocol}//${target.hostname}${target.port ? `:${target.port}` : ""}`;
  progress("robots", 0.5, "Fetching robots.txt");

  // ----------------------------------------------------------------- crawl
  startPhase("crawl");
  finishPhase(
    "robots",
    "Policy recorded; the landing page is always inspected.",
  );

  const seeded = options.seeds?.filter(Boolean) ?? [];
  const crawlOutcome = await crawl(target.toString(), {
    // A re-check spends its budget on the pages that produced the evidence and
    // does not let the sitemap spend it again: the extra pages would only make
    // the two records harder to compare.
    maxPages: seeded.length
      ? Math.min(config.crawl.maxPages, seeded.length + 1)
      : (options.maxPages ?? config.crawl.maxPages),
    /* A run given an explicit budget is the public demo: it reads what the
       landing page links to and does not spend the same budget again on a
       sitemap. */
    sitemapPages:
      seeded.length || options.maxPages !== undefined
        ? 0
        : config.crawl.sitemapPages,
    seedUrls: seeded,
    maxDepth: config.crawl.maxDepth,
    concurrency: config.crawl.concurrency,
    timeoutMs: config.crawl.timeoutMs,
    retries: config.crawl.requestRetries,
    crawlBudgetMs: config.crawl.crawlBudgetMs,
    auditId,
    observer,
    signal,
    onProgress: (done, total, url) =>
      progress("crawl", 0.1 + (done / Math.max(1, total)) * 0.8, url),
    onLog: (level, message) => log(level, message),
  });
  throwIfAborted(signal);

  const pages = crawlOutcome.pages;
  const landing = pages[0];
  // The session the landing page earned — clearance above all — is offered to
  // every section that follows: security.txt, the legal pages, the consent
  // probe, the service surface. A gated target then answers them on the
  // first attempt instead of refusing each one in turn, which is how whole
  // sections used to come back as 403 on a site the crawl had already read.
  if (landing) seedOriginSession(landing.url, landing.cookies);
  if (!landing) {
    finishPhase("crawl", "No page could be retrieved.");
    // A refusal is an audit fact, not a crash. Record it, then say precisely
    // what happened and what the operator can do - a message that only names
    // the vendor leaves the reader with nothing to act on.
    const challenge = crawlOutcome.challenge;
    ledger.add("crawl-refused", target.toString(), {
      status: challenge?.status ?? null,
      vendor: challenge?.vendor ?? crawlOutcome.waf ?? "unknown",
      kind: challenge?.kind ?? "unknown",
      requestedPages: crawlOutcome.requested,
      robots: crawlOutcome.robots,
    });
    const headline = challenge
      ? `${target.toString()} refused the audit with HTTP ${challenge.status}. ${challenge.vendor} presented a ${challenge.kind.replace(/-/g, " ")}.`
      : `No HTML response could be retrieved from ${target.toString()}.`;
    const detail = challenge
      ? `${challenge.advice} No finding was produced, so this must not be read as a clean result - the site was not assessed at all.`
      : "The host may be unreachable from this network. No finding was produced.";
    log("warn", headline);
    emit({ type: "failed", message: `${headline} ${detail}` });
    throw new Error("no-response");
  }
  for (const record of crawlOutcome.records)
    emit({ type: "page", page: record });
  ledger.add("crawl", target.hostname, {
    pages: crawlOutcome.records.map((p) => ({
      url: p.url,
      status: p.status,
      bytes: p.bytes,
    })),
    waf: crawlOutcome.waf,
    robots: crawlOutcome.robots,
  });
  const unreachable = Math.max(
    0,
    crawlOutcome.requested - crawlOutcome.fetched,
  );
  finishPhase(
    "crawl",
    `${pages.length} page(s) retrieved${unreachable > 0 ? `, ${unreachable} unreachable` : ""}${crawlOutcome.waf ? ` behind ${crawlOutcome.waf}` : ""}`,
  );

  /**
   * File a capture taken by a browser pass against the page it is of.
   *
   * The crawl files its own captures as it takes them, because the transport
   * that read a page is the transport that painted it. The consent probe and
   * the accessibility scan render the landing page for reasons of their own,
   * and those renders are the only pictures an audit of an ordinary site ever
   * gets: a page the plain fetch served is never opened in a browser, so
   * without this a report of a site that never challenged us would carry no
   * capture at all, and the critical findings - the consent banner, the rendered
   * document the violations were found on - would go unillustrated.
   *
   * A page can hold more than one picture, and only the refusal earns that.
   * Three of the four passes photograph the page as it was served, so a second
   * picture of that one state is the same evidence twice rather than more of
   * it; the first pass wins. The refusal is a different state of the same
   * page - what the visitor who declined was left with - and the pair is the
   * finding, so it is filed beside the first.
   */
  const attachCapture = (
    pageUrl: string,
    source: "consent" | "consent-reject" | "a11y",
    shot: CaptureShot,
  ) => {
    const index = crawlOutcome.records.findIndex((p) => p.url === pageUrl);
    const record = crawlOutcome.records[index];
    if (!record) return;
    const captures = record.captures ?? [];
    const asServed = (from: string) => from !== "consent-reject";
    if (captures.some((capture) => capture.source === source)) return;
    if (asServed(source) && captures.some((c) => asServed(c.source))) return;
    const file = saveScreenshot(
      auditId,
      index * 10 + captures.length,
      shot.bytes,
    );
    if (!file) return;
    // Filed with the provenance that came out of the browser with the bytes:
    // the moment, the viewport, the agent string and the digest. Recorded here
    // rather than at the capture sites because this is where the picture is
    // named, and a name without its provenance is a filename.
    record.captures = [...captures, { file, source, ...captureRecord(shot) }];
    if (!record.screenshot) {
      record.screenshot = file;
      record.captureSource = source;
    }
  };

  // Start the rendered accessibility scan now and let it run while the
  // remaining phases do their work. Its browser cold start is already hidden
  // by warmBrowser(); this hides the render and axe-core run as well, so a
  // heavy page is measured without pushing the audit past the stream window.
  let axePhase: ReturnType<typeof linkedController> | null = null;
  let axePromise: Promise<AxeScanResult | null> | null = null;
  if (browserEnabled()) {
    axePhase = linkedController(signal);
    axePromise = bounded(
      scanAccessibility(landing.url, {
        onCapture: (shot) => attachCapture(landing.url, "a11y", shot),
        signal: axePhase.controller.signal,
      }),
      config.crawl.accessibilityScanTimeoutMs,
      "The accessibility scan",
      log,
      () => axePhase?.controller.abort(),
    ).catch(() => null);
  }

  // ------------------------------------------------- headers + security.txt
  startPhase("headers");
  progress("headers", 0.3, "Parsing response headers");
  const securityHeaders = analyseSecurityHeaders(landing);
  const origin = isLoopbackHost(target.hostname)
    ? `${target.protocol}//${target.host}`
    : canonicalOrigin;
  securityHeaders.securityTxt = await analyseSecurityTxt(
    origin,
    async (url) => {
      const res = await request(url, {
        timeoutMs: 8000,
        retries: 1,
        retryDelayMs: 300,
        userAgent: config.crawl.userAgent,
        observer,
        signal,
      });
      return { status: res.status, body: res.body, ok: res.ok };
    },
  );
  throwIfAborted(signal);
  securityHeaders.score = Math.min(
    100,
    securityHeaders.score + (securityHeaders.securityTxt.valid ? 8 : 0),
  );
  infrastructure.tls.https = securityHeaders.https || tls.https;
  ledger.add("headers", landing.url, securityHeaders);
  finishPhase(
    "headers",
    `Security header score ${securityHeaders.score}/100${securityHeaders.securityTxt.valid ? "; security.txt valid" : "; no security.txt"}`,
  );

  // ------------------------------------------ legal and policy page fetches
  progress("headers", 0.9, "Locating legal pages");
  const legalPages: PageArtifact[] = [];
  const seenLegal = new Set<string>([landing.url]);
  const $landing = landing.$;
  if ($landing) {
    const candidates: string[] = [];
    $landing("a[href]").each((_, el) => {
      const href = $landing(el).attr("href") ?? "";
      const text = $landing(el).text();
      if (
        PRIVACY_LINK.test(href) ||
        PRIVACY_LINK.test(text) ||
        IMPRESSUM_LINK.test(href) ||
        IMPRESSUM_LINK.test(text)
      ) {
        try {
          const resolved = new URL(href, landing.url).toString();
          if (!seenLegal.has(resolved)) candidates.push(resolved);
        } catch {
          /* unresolvable href */
        }
      }
    });
    // The session the landing page earned. A target that gatekeeps behind a
    // clearance cookie refuses a cold probe at the edge, and the audit then
    // reports "no consent banner anywhere" for a site whose banner it was
    // never allowed to see. Raw set-cookie strings are cut to their name and
    // value: attributes are for the response that sets a cookie, never for
    // the header that carries one.
    const legalCookies = landing.cookies.map((c) => c.split(";")[0] ?? "");
    const sessionHeaders: Record<string, string> =
      legalCookies.length > 0 ? { cookie: legalCookies.join("; ") } : {};
    for (const candidate of candidates.slice(0, 3)) {
      if (legalPages.length >= 2) break;
      const res = await request(candidate, {
        timeoutMs: Math.min(config.crawl.timeoutMs, 5_000),
        retries: 1,
        retryDelayMs: 300,
        userAgent: config.crawl.userAgent,
        observer,
        signal,
        headers: sessionHeaders,
      });
      if (!res.ok || !/html/i.test(res.headers["content-type"] ?? "html"))
        continue;
      const $ = res.body ? loadHtml(res.body) : null;
      if (!$) continue;
      seenLegal.add(candidate);
      legalPages.push({
        url: candidate,
        finalUrl: res.finalUrl,
        depth: 1,
        status: res.status ?? 0,
        headers: res.headers,
        body: res.body,
        $,
        title: $("title").first().text().trim() || null,
        lang: $("html").attr("lang") ?? null,
        bytes: res.bytes,
        ms: res.ms,
        waf: res.waf,
        transport: "http",
        challengeCleared: false,
        contentType: res.headers["content-type"] ?? null,
        cookies: (res.headers["set-cookie"] ?? "")
          .split(/,(?=\s*[a-zA-Z0-9_-]+=)/)
          .filter(Boolean),
      });
    }
  }

  throwIfAborted(signal);

  // ---------------------------------------------------------------- scripts
  startPhase("scripts");
  progress("scripts", 0.3, "Tracing DOM resources");
  const ownHostnames = new Set<string>([
    target.hostname.toLowerCase(),
    ...crawlOutcome.records.map((p) => new URL(p.url).hostname.toLowerCase()),
  ]);
  // The declarative list and the observed list are deliberately kept apart here.
  // The markup tells the audit what a page *declares*; the browser's resource
  // buffer tells it what the page *asked for*. A vendor in the second and not
  // the first is one a static read could not have found, and that difference
  // is the finding - so neither list is collapsed into the other before the
  // inventory sees them.
  const pageResources = pages.map((page) => ({
    url: page.url,
    resources: collectResources(page.$ ?? (undefined as never), page.url),
    requests: page.requests,
  }));
  const euEstablished = territory.euish;
  const trackers = buildTrackerInventory(
    pageResources,
    ownHostnames,
    euEstablished,
  );
  const allCookies = parseSetCookie([
    ...landing.cookies,
    ...legalPages.flatMap((p) => p.cookies),
  ]);
  ledger.add("trackers", target.hostname, {
    trackers: trackers.map((t) => ({
      name: t.name,
      domain: t.domain,
      count: t.count,
      category: t.category,
    })),
  });
  finishPhase("scripts", `${trackers.length} third-party resource(s) traced`);

  // --------------------------------------------------------------- consent
  startPhase("consent");
  progress("consent", 0.5, "Validating consent artefacts");
  // The two-pass probe, on the landing page only. It loads the page in an
  // isolated context, records what runs with no interaction, dismisses the
  // banner, reloads, and records again. This is what turns "a banner exists
  // and cookies exist, so the timing cannot be proven" into a measurement.
  //
  // Gated on a banner being detected by the static read, and on a browser
  // existing, because neither a consent-free page nor a fetch-only run has
  // anything to press.
  const consentInput = {
    pages,
    cookiesFromHeaders: allCookies,
    resourcesByPage: pageResources,
    ownHostnames,
  };
  const consentStatic = analyseConsent({ ...consentInput, probe: null });
  let consentProbe: ConsentProbeResult | null = null;
  if (browserEnabled() && consentStatic.bannerDetected) {
    progress(
      "consent",
      0.7,
      "Recording pre-consent and post-consent behaviour",
    );
    // The page the operator named, not the first page the crawl happened to
    // read. `pages[0]` is a crawl artefact — a legal notice linked from the
    // entry, or a redirect target, can be read first — and its banner is not
    // the one a visitor meets. Measuring there reported "no consent interface"
    // for sites that show one on every entry page, while the pictures taken
    // for the dossier were of a privacy notice nobody lands on.
    const entry =
      pages.find((page) => {
        try {
          return new URL(page.url).href === new URL(target.toString()).href;
        } catch {
          return false;
        }
      }) ?? landing;
    // The whole origin session, not one response's share of it. An isolated
    // context seeded with only the landing response's cookies meets the
    // challenge page again on a gated host and reports "no banner" for a site
    // whose banner it was never allowed to see — edge clearance is session
    // machinery, never a consent choice, so carrying it changes what the
    // probe measures, not what decision the visitor has made.
    const consentPhase = linkedController(signal);
    try {
      consentProbe = await bounded(
        probeConsent(entry.url, {
          cookies: [...entry.cookies, ...originSessionPairs(entry.url)],
          signal: consentPhase.controller.signal,
          onCapture: (shot, state) =>
            attachCapture(
              entry.url,
              state === "before" ? "consent" : "consent-reject",
              shot,
            ),
        }),
        config.crawl.consentProbeTimeoutMs,
        "The consent probe",
        log,
        () => consentPhase.controller.abort(),
      );
    } finally {
      consentPhase.dispose();
    }
    throwIfAborted(signal);
    if (consentProbe) ledger.add("consent-probe", entry.url, consentProbe);
  }
  const consent = consentProbe
    ? analyseConsent({ ...consentInput, probe: consentProbe })
    : consentStatic;
  ledger.add("consent", landing.url, consent);
  finishPhase(
    "consent",
    consent.bannerDetected
      ? `${consent.bannerLibrary ?? "Custom"} consent interface, score ${consent.score}/100${consentProbe ? "" : "; behaviour not measured"}`
      : "No consent interface detected",
  );

  // The machine-facing probes do not depend on the rendered page; run them
  // alongside the accessibility scan so their sequential waves overlap it.
  const surfacePromise = probeServiceSurface(origin, { observer, signal });

  // --------------------------------------------------------- accessibility
  startPhase("accessibility");
  // The measured scan runs before the static markers are reduced, in the same
  // phase and against the same landing page: the markers read the markup,
  // this reads the rendered DOM, and both answer to the same score. Gated on
  // a browser existing, like the probe — a fetch-only run has no rendered
  // page to measure.
  let axeScan: AxeScanResult | null = null;
  if (axePromise) {
    progress("accessibility", 0.4, "Running automated WCAG 2.2 AA checks");
    try {
      axeScan = await axePromise;
    } finally {
      axePhase?.dispose();
    }
    throwIfAborted(signal);
  }
  const accessibility = analyseAccessibility(pages, axeScan);
  ledger.add("accessibility", landing.url, accessibility.markers);
  finishPhase("accessibility", `WCAG marker score ${accessibility.score}/100`);
  const darkPatterns = analyseDarkPatterns(pages);
  const aiAct = analyseAiAct(pages, trackers);
  const impressum = analyseImpressum({ pages: [...pages, ...legalPages] });
  const transparency = analyseTransparency({
    pages,
    fetchedLegalPages: legalPages,
  });

  // ------------------------------------------------------- service surface
  // The machine-facing half of the service. Everything above reads what a
  // visitor's browser pulls down; nothing above says anything about the
  // endpoints the same site offers to machines, and a site can have a flawless
  // notice, a perfect banner and an open redirect on its authorization
  // endpoint at the same time.
  //
  // Unauthenticated, GET-only, against documented well-known paths on the same
  // origin the crawl is already reading. Not an attempt to reach a protected
  // surface: an authorization server that requires a valid client id answers
  // with its own error handling, which is still evidence.
  startPhase("services");
  const surface = await surfacePromise;
  throwIfAborted(signal);
  ledger.add("service-surface", origin, {
    reachable: surface.reachableCount,
    oidc: surface.oidc
      ? {
          issuer: surface.oidc.issuer,
          pkce: surface.oidc.advertisesPkceS256,
          riskyGrants: surface.oidc.riskyGrantTypes,
        }
      : null,
    securityTxt: {
      present: surface.securityTxtPresent,
      expired: surface.securityTxtExpired,
    },
    redirectUriValidation: surface.redirectUriValidation,
    errorLeakage: surface.errorLeakage.map((e) => e.path),
    unavailable: surface.unavailableReason,
  });
  finishPhase("services", describeSurface(surface));

  // ------------------------------------------------------------ inspection
  // The comparison layer: what the notice promised, what the forms ask for,
  // and what the transport would protect. Everything here is derived from
  // artefacts already in hand — the rendered markup, the response headers, the
  // tracker inventory and one TLS handshake — so the phase adds depth without
  // adding a crawl.
  startPhase("inspection");
  progress("inspection", 0.4, "Comparing the notice with observed behaviour");
  const deepInspection = await inspectDeep({
    target,
    pages,
    legalPages,
    trackers,
    cookies: allCookies,
    consent,
    frameOptionsPresent: securityHeaders.xFrameOptions.present,
  });
  throwIfAborted(signal);
  ledger.add("deep-inspection", target.hostname, {
    claims: deepInspection.claims.map((claim) => ({
      id: claim.id,
      status: claim.status,
    })),
    forms: deepInspection.forms.length,
    cspGrade: deepInspection.csp.grade,
    cookieTable: deepInspection.cookieTable
      ? {
          declared: deepInspection.cookieTable.declaredCount,
          observed: deepInspection.cookieTable.observedCount,
          undeclared: deepInspection.cookieTable.undeclared,
          duration: deepInspection.cookieTable.durationMismatches,
          purpose: deepInspection.cookieTable.purposeMismatches,
        }
      : null,
    certificate: deepInspection.certificate
      ? {
          issuer: deepInspection.certificate.issuer,
          validTo: deepInspection.certificate.validTo,
        }
      : null,
    certificateError: deepInspection.certificateError,
  });
  finishPhase(
    "inspection",
    `${deepInspection.claims.length} notice claim(s) checked, ${deepInspection.summary.contradicted} contradicted, ${deepInspection.summary.cookieDiscrepancies} cookie discrepanc(ies), CSP ${deepInspection.csp.grade}, ${deepInspection.forms.length} form(s)`,
  );

  // ------------------------------------------------------------ regulatory
  startPhase("regulatory");
  progress("regulatory", 0.2, "Applying the territoriality matrix");

  const euLanguageSignals =
    /(\b(und|der|die|das|datenschutz|impressum|agb)\b)|(\b(le|la|les|confidentialit|mentions légales|conditions générales)\b)|(\b(ve|ile|bir|ve|gizlilik|çerez|kvkk)\b)/i;
  const landingSample = landing.body.slice(0, 200_000);
  observationsForScope.hasEuLanguageHint =
    euLanguageSignals.test(landingSample) ||
    Boolean(
      landing.lang &&
      /^(de|fr|nl|it|es|pl|pt|sv|da|fi|el|cs|ro|hu|sk|sl|hr|et|lv|lt|mt|cy)$/i.test(
        landing.lang,
      ),
    );
  observationsForScope.tracksEuUsers = trackers.some(
    (t) => t.countryHint && EU_EEA.has(t.countryHint),
  );
  // A children's surface is what brings an operator inside COPPA (16 C.F.R. /
  // 15 U.S.C. § 6501(1)), and PRC-language signals bring a site inside PIPL's
  // Art. 3 hooks. Both are read from the crawl here, before the territoriality
  // loop runs, so the decision sees them.
  const childSurfaceSignals =
    /(^|\/)kids?(\/|[-_])|children'?s\s*(privacy|policy|zone|club|section|game)|directed\s*to\s*children|for\s*children|under\s*(the\s*age\s*of\s*)?(13|fourteen)/i;
  observationsForScope.childDirected = pages.some((p) =>
    childSurfaceSignals.test(p.body.slice(0, 100_000)),
  );
  observationsForScope.zhHint =
    /^zh\b|^(zh|yue)-/i.test(landing.lang ?? "") || tld === "cn";
  // Script and vocabulary signals for the national statutes whose territorial
  // hook is offering services to residents of the country. A script range is
  // used rather than a word list where the script is unambiguous, because a
  // word list in a language the page uses only in its footer would bind a law
  // to a site that merely quotes it; where the script is shared (Han), the
  // unambiguous unit is used instead - kana for Japanese, Hangul for Korean.
  observationsForScope.trHint =
    /gizlilik|çerez|aydınlatma|kişisel\s*veri|verilerinizin|kvkk/i.test(
      landingSample,
    ) || /[çğıöşüÇĞİÖŞÜ]/.test(landingSample);
  observationsForScope.jaHint = /[\u3040-\u30FF]/.test(landingSample);
  observationsForScope.koHint = /[\uAC00-\uD7AF]/.test(landingSample);
  observationsForScope.heHint = /[\u0590-\u05FF]/.test(landingSample);
  observationsForScope.arHint = /[\u0600-\u06FF]/.test(landingSample);
  observationsForScope.indicHint = /[\u0900-\u097F]/.test(landingSample);

  const allIds: FrameworkId[] = Object.keys(FRAMEWORKS) as FrameworkId[];
  const decisions = new Map<
    FrameworkId,
    { binding: boolean; reason: string }
  >();
  // No early exit here. This loop is pure in-memory computation, so there is
  // nothing to abandon - and a break would silently produce a territoriality
  // matrix covering only part of the instruments, which reads as a complete
  // answer and is the worst failure mode this product has.
  for (const id of allIds) {
    decisions.set(id, applicability(id, hosting, tld, observationsForScope));
  }
  const undecided = allIds.filter((id) => !decisions.has(id));
  if (undecided.length > 0) {
    // Fail loudly rather than report a matrix with holes in it. An instrument
    // with no decision is indistinguishable from one that was excluded, and
    // the two mean opposite things to the reader.
    throw new Error(
      `Territoriality matrix is incomplete for: ${undecided.join(", ")}`,
    );
  }
  progress("regulatory", 0.4, "Scoring controls");

  const euHosted = territory.euish;
  // Signals for the second coverage wave, read once from the crawl that has
  // already been paid for. Each is a narrow question with a yes/no answer, and
  // the evaluator states which one it asked.
  const bodyText = pages.map((p) => p.body.slice(0, 120_000)).join("\n");
  const termsMentioned =
    /(terms of (service|use)|terms and conditions|kullan[ıi]m ko[şs]ullar[ıi]|nutzungsbedingungen|conditions g[ée]n[ée]rales|t[ée]rminos y condiciones)/i.test(
      bodyText,
    );
  const paymentSurface =
    /(stripe\.com|js\.stripe|paypal\.com|braintree|adyen\.com|checkout\.shopify|iyzico|paytr)/i.test(
      bodyText,
    );
  const assuranceMentions =
    /(iso[/\s-]?27001|soc\s?2|nist\s?(csf|ai\s?rmf)|owasp)/i.test(bodyText);
  const registryMention =
    /(verb[İi]s|veri sorumlular[ıi] sicili|data controllers registry)/i.test(
      bodyText,
    );

  const evals: EvalMap = {
    ...evalSecurity(
      securityHeaders,
      infrastructure,
      deepInspection.certificate,
    ),
    ...evalConsent(consent, hosting),
    ...evalTrackers(trackers, euHosted, hosting),
    ...evalTransparency(transparency),
    ...evalA11y(accessibility),
    ...evalDarkPatterns(darkPatterns),
    ...evalAiAct(aiAct),
    ...evalImpressum(impressum),
    ...evalDsaExtras(transparency),
    // The international set - CRA, UCPD, PIPEDA, FADP, the APPs, POPIA, PIPL,
    // the state consumer privacy acts, COPPA and the VPPA - is derived from
    // signals the crawl already holds. Video embeds, support-period language
    // and the tracker inventory are counted once here instead of re-inspecting
    // the pages inside every evaluator.
    ...evalInternational(transparency, consent, securityHeaders, darkPatterns, {
      childDirected: observationsForScope.childDirected,
      videoEmbeds: pages.filter((p) =>
        /youtube(-nocookie)?\.com\/embed\/|player\.vimeo\.com|vimeo\.com\/video|brightcove\.com|wistia|vidyard|jwplatform/i.test(
          p.body,
        ),
      ).length,
      supportDisclosure: pages.some((p) =>
        /end[-\s]of[-\s](support|life)|support\s*(period|until|ends|ending)|sunset\s*(date|notice)|maintained\s*until/i.test(
          p.body.slice(0, 120_000),
        ),
      ),
      trackerCount: trackers.length,
    }),
    ...evaluateExtras({
      notice: transparency,
      consent,
      headers: securityHeaders,
      a11y: accessibility,
      ai: aiAct,
      termsMentioned,
      paymentSurface,
      assuranceMentions,
      registryMention,
      childDirected: observationsForScope.childDirected === true,
      trackerCount: trackers.length,
    }),
    ...manualControls({
      ...manualExtraReasons(),
      "EAA-CONTRAST":
        "Contrast ratios depend on computed styles in a rendered document.",
      "EAA-TARGET":
        "Target size depends on the rendered box, including padding that a static fetch does not expose.",
      "EAA-MARK":
        "Whether the service falls within EAA scope, and any disproportionate-burden assessment, is a controller-side determination.",
      "AI-A14": "Human oversight arrangements exist inside the organisation.",
      "AI-A13": "Deployer instructions are contractual documents.",
      "NIS-21A":
        "Risk management and governance policies are internal documents.",
      "DDG-5-REPR":
        "Whether a Union representative is required depends on the provider's establishment.",
      "PECR-22":
        "Direct marketing consent records are held in the controller's systems.",
      "FTC-ENDORSE":
        "Material connections depend on commercial relationships that the page does not disclose.",
      "DSA-A17": "The complaint flow must be exercised to be evaluated.",
      "DSA-A30":
        "Trader information depends on the platform's commercial model.",
      "DSA-A39":
        "The advertisement repository obligation attaches only on VLOP designation.",
      "CA-QC-LANG":
        "The French-language duty of the Charte de la langue française turns on serving Quebec; whether a French notice exists must be read by a person in both language versions.",
      "US-SP-MINORS":
        "Whether the audience includes consumers aged 13 to 17 is a fact about the audience, not about the markup.",
      "NG-AUDIT":
        "The GAID 2025 audit cycle is an internal compliance obligation whose evidence sits with the auditor engaged, not on the website.",
    }),
  };
  progress("regulatory", 0.8, "Assembling framework assessments");
  // The regulatory phase used to end without closing itself, so every sealed
  // record carried `regulatory: running` next to `seal: done` — a record that
  // contradicts itself, and a spinner the console had no way to clear.
  finishPhase(
    "regulatory",
    `${allIds.length} instrument(s) assessed, ${Object.values(evals).filter((e) => e.verdict === "fail").length} control failure(s)`,
  );

  // ------------------------------------------------------------ intelligence
  startPhase("intelligence");
  progress("intelligence", 0.3, "Composing the analysis");
  // Map each failing control back to its real framework and title, and order
  // by severity. Deriving the framework from the control id's prefix would
  // misattribute NIS 2 and DDG findings to GDPR, which is exactly the kind of
  // error that makes a dossier unusable in front of a regulator.
  const SEVERITY_RANK: Record<string, number> = {
    critical: 5,
    high: 4,
    medium: 3,
    low: 2,
    info: 1,
  };
  const failures = Object.entries(evals)
    .filter(([, e]) => e.verdict === "fail")
    .map(([id, e]) => {
      const def = CONTROLS_BY_ID[id];
      return {
        id,
        framework: def?.framework ?? "gdpr",
        severity: def?.severity ?? "high",
        title: def?.title ?? id,
        detail: e.detail,
      };
    })
    .sort(
      (a, b) =>
        (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0),
    );

  const intelligenceStarted = performance.now();
  const intelligence = heuristicNarrative({
    canonicalUrl: landing.url,
    hostingRegion: regionLabel(infra.hostingRegion),
    assessedRegion: regionLabel(hosting),
    declaredRegion: declaredRegion ? regionLabel(declaredRegion) : null,
    countryCode: infrastructure.countryCode,
    organization: infrastructure.organization,
    bindingFrameworks: allIds.filter((id) => decisions.get(id)?.binding),
    excluded: allIds
      .filter((id) => !decisions.get(id)?.binding)
      .map((id) => ({
        short: FRAMEWORKS[id].short,
        reason: decisions.get(id)?.reason ?? "",
      })),
    trackers: trackers
      .slice(0, 25)
      .map((t) => ({ name: t.name, countryHint: t.countryHint })),
    consent: {
      bannerDetected: consent.bannerDetected,
      priorConsent: consent.priorConsent,
      timing: consent.timing
        ? { firedBeforeConsent: consent.timing.firedBeforeConsent }
        : undefined,
    },
    headers: {
      https: securityHeaders.https,
      hsts: securityHeaders.hsts.present,
      csp: securityHeaders.csp.present,
      securityTxt: securityHeaders.securityTxt.valid,
    },
    accessibility: {
      score: accessibility.score,
      worstMarkers: ([] as string[]).concat(
        accessibility.markers.zoomDisabled
          ? ["viewport zoom disabled (1.4.4)"]
          : [],
        accessibility.markers.unlabelledControls
          ? [
              `${accessibility.markers.unlabelledControls} unlabelled form controls (1.3.1, 3.3.2)`,
            ]
          : [],
        accessibility.markers.imagesWithoutAlt
          ? [
              `${accessibility.markers.imagesWithoutAlt} images without alt text (1.1.1)`,
            ]
          : [],
        accessibility.markers.focusOutlineRemoved
          ? ["focus indicator removed (2.4.7)"]
          : [],
        accessibility.markers.hasSkipLink ? [] : ["no skip link (2.4.1)"],
      ),
    },
    darkPatterns: {
      examples: [
        ...darkPatterns.confirmshaming,
        ...darkPatterns.preselection,
        ...darkPatterns.misleadingHierarchy,
      ].slice(0, 6),
    },
    aiSurfaces: aiAct.aiSurfaces.map((s) => `${s.kind}: ${s.evidence}`),
    failures,
  });

  const engine: EngineInfo = {
    primary: "heuristic",
    note: "Written by the local heuristic rule engine from the engine's own observations. No remote model is involved, so the analysis is reproducible from the evidence chain alone.",
    latencyMs: Math.round(performance.now() - intelligenceStarted),
    intelligence,
    // Which table decided these verdicts. Two audits of one target are only
    // comparable as site movement when both carry the same stamp, so it is
    // recorded with the result rather than left to the release notes.
    rules: { version: RULES_VERSION, controls: CONTROLS.length },
  };
  finishPhase(
    "intelligence",
    `Local heuristic engine, ${engine.latencyMs}ms, ${intelligence.priorityActions.length} prioritised action(s)`,
  );

  // ------------------------------------------------------------------ seal
  startPhase("seal");
  const territoriality: Territoriality = {
    hostingRegion: infra.hostingRegion,
    declaredRegion,
    basis: hosting,
    principle:
      "Sovereign territoriality: an instrument is treated as binding where the service is established in, or subject to the jurisdiction of, the enacting authority. Instruments outside that circle are reported as cross-references with an explicit note on their own extraterritorial trigger, because excluding a framework the auditor has not tested is itself a defect in the audit.",
    binding: allIds.filter((id) => decisions.get(id)?.binding),
    excluded: allIds
      .filter((id) => !decisions.get(id)?.binding)
      .map((id) => ({
        id,
        name: FRAMEWORKS[id].name,
        reason: decisions.get(id)?.reason ?? "",
      })),
    reasoning: allIds
      .filter((id) => decisions.get(id)?.binding)
      .map(
        (id) => `${FRAMEWORKS[id].short}: ${decisions.get(id)?.reason ?? ""}`,
      ),
  };

  progress("seal", 0.4, "Assembling framework assessments");
  const frameworks = allIds.map((id) =>
    assessFramework(
      id,
      evals,
      territoriality.binding.includes(id),
      decisions.get(id)?.reason ?? "",
    ),
  );
  const scorecard = buildScorecard(frameworks);

  const finishedAt = new Date();
  /*
   * The sector review, built from the pages that were read rather than from the
   * sector alone: the table says what to look for, the crawl says whether it is
   * there. Deterministic over the same evidence, so the review can be sealed
   * into the record and still mean the same thing when it is read back.
   */
  const sectorReview = options.sector
    ? reviewSector(
        options.sector,
        gatherSectorEvidence(
          crawlOutcome.pages.map((page) => ({
            url: page.finalUrl || page.url,
            body: page.body,
          })),
          infrastructure.hostname,
        ),
      )
    : undefined;

  /* The served bytes are already in hand: searching them costs no request, and
     a key published in the bundle is exactly the kind of fact a crawl can
     establish and a questionnaire cannot. */
  const secrets = scanForSecrets(
    pages.map((page) => ({ url: page.finalUrl || page.url, body: page.body })),
  );

  const partial: Omit<AuditResult, "dossier"> = {
    id: auditId,
    version: config.version,
    target: options.url,
    canonicalUrl: landing.url,
    operator: options.operator ?? null,
    ...(options.clientId ? { clientId: options.clientId } : {}),
    sector: options.sector ?? null,
    ...(sectorReview ? { sectorReview } : {}),
    provider: options.provider ?? null,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: Math.round(performance.now() - t0),
    engine,
    infrastructure,
    territoriality,
    crawl: {
      pages: crawlOutcome.records,
      robots: crawlOutcome.robots,
      blocked: crawlOutcome.blocked,
      waf: crawlOutcome.waf,
      requested: crawlOutcome.requested,
      fetched: crawlOutcome.fetched,
      discovered: crawlOutcome.discovered,
      coverage: buildCoverage(crawlOutcome.records, crawlOutcome.discovered),
    },
    headers: securityHeaders,
    trackers,
    cookies: allCookies,
    consent,
    accessibility,
    darkPatterns,
    aiAct,
    impressum,
    transparency,
    serviceSurface: surface,
    deepInspection,
    secrets,
    frameworks,
    scorecard,
    ledger: ledger.list,
    seal: ledger.seal(),
    phases,
    timeline,
    limitations,
    scope: {
      assessed: allIds.length,
      unassessed: UNASSESSED,
      note: UNASSESSED_NOTE,
    },
  };

  const dossier = buildDossier(partial);
  const result: AuditResult = { ...partial, dossier };

  progress("seal", 0.9, "Recording evidence chain");
  ledger.add("scorecard", landing.url, scorecard);
  finishPhase(
    "seal",
    `${result.ledger.length + 1} evidence entries, root ${result.seal.root.slice(0, 16)}...`,
  );

  // Every phase has now been through the machine, so this is the last moment
  // at which a phase left open can still be caught. Throwing loses the run and
  // is meant to: the alternative is filing a record whose phase table says a
  // step is still working when the audit is over, which is worse than no
  // record at all. Nothing is stored on this path.
  const unfinished = openPhases(result.phases);
  if (unfinished.length > 0) {
    throw new Error(
      `Phase(s) never closed before the seal: ${unfinished.join(", ")}`,
    );
  }

  result.ledger = ledger.list;
  /*
   * The seal now covers the record, not only the chain.
   *
   * Computed from the record as it will be stored, with the seal left out — the
   * seal is what is being written, so it cannot be part of its own digest — and
   * signed together with the root. This is the value that makes an edit to a
   * score, a finding or a ledger entry's subject a verification failure instead
   * of an undetectable one.
   */
  result.seal = ledger.seal({
    recordDigest: EvidenceLedger.recordDigestOf({ ...result, seal: undefined }),
  });

  /*
   * The trusted time, when one is configured.
   *
   * Attached after the record digest is computed, and that is deliberate: the
   * digest hashes the record with its `seal` field removed, so an anchor cannot
   * change what the HMAC covers. Nothing is added to the ledger here either —
   * the chain is already sealed, and appending to it would leave a root that no
   * longer matches the signature.
   *
   * A failure is recorded, never thrown: a TSA that is down costs the anchor,
   * not the audit.
   */
  if (config.ledger.tsaUrl) {
    const trustedTimestamp = await anchorRoot(result.seal.root);
    result.seal = { ...result.seal, trustedTimestamp };
  }

  log(
    "info",
    `Audit complete in ${result.durationMs}ms. Overall ${scorecard.overall}/100, verdict ${scorecard.verdict.toUpperCase()}.`,
  );

  // Hand the next audit a clean browser. A profile carried across audits grows
  // without bound and, measured here, each successive audit against the same
  // target took longer than the last (67s, then 155s, then 270s). Within one
  // audit the shared profile is doing useful work - a clearance minted for the
  // landing page gets the subpages through - and across audits it is only
  // rot, so it is dropped here rather than accumulating. The reset nulls its
  // own state synchronously, so a slow browser shutdown must not hold the
  // finished result back from the caller.
  void resetBrowser();

  emit({ type: "done", result });
  return result;
}
