import type {
  Attestation,
  AttestationResult,
  AttestedScore,
  AuditEvent,
  AuditResult,
  DossierSection,
  RestoreRefusal,
  Schedule,
  TriageRecord,
  TriageState,
} from "./types";
import type { Locale } from "./i18n";
import type { ReportLanguage } from "./shared/reportLanguage";
import sampleAudit from "./sample/audit.json";
import summaryJson from "./sample/summary.json";
import { announceUnauthorized, authorizationHeader } from "./lib/token";
import { resolveEngineAddress } from "./lib/engineAddress";

/**
 * The one record this build carries.
 *
 * Exported because the start screen links to it: a reader arriving without a
 * server needs a target for "open the sample", and that target has to be the
 * same id the router will accept — not a second copy typed into a component.
 */
export const summary = summaryJson as AuditSummary;
import verify from "./sample/verify.json";
import remediation from "./sample/remediation.json";
import healthJson from "./sample/health.json";

export interface AuditSummary {
  id: string;
  target: string;
  canonicalUrl: string;
  finishedAt: string;
  durationMs: number;
  score: number;
  verdict: AuditResult["scorecard"]["verdict"];
  hostingRegion: AuditResult["territoriality"]["hostingRegion"];
  bindingFrameworks: number;
  engine: AuditResult["engine"]["primary"];
}

/**
 * One removal, as the trail on the engine records it.
 *
 * The record it names is gone, so this is all the console can show: what it was
 * about, when it was taken, its score, and when it went. Deliberately not the
 * findings — an operator deleting a customer's audit is usually doing it so
 * those stop existing.
 */
export interface DeletionEntry {
  id: string;
  target: string;
  finishedAt: string;
  score: number;
  operator: string | null;
  deletedAt: string;
}

/** What the store's scores look like, as counts. */
export interface ScoreDistribution {
  count: number;
  median: number;
  buckets: { from: number; count: number }[];
}

/** One anonymised record from the store, as the sales page shows it. */
export interface CaseCardView {
  kind: "improvement" | "snapshot";
  score: number;
  previous: number | null;
  verdict: AuditSummary["verdict"];
  binding: number;
  region: string;
  month: string;
}

/** An address the free check collected. */
export interface LeadView {
  at: string;
  email: string;
  host: string;
  url: string;
  locale: string;
  passed: number;
  total: number;
}

/** A plan Stripe says is being paid for. */
export interface CreditAccountView {
  email: string;
  balance: number;
  purchased: number;
  spent: number;
  lastAt: string;
}

/** One signed line in the credit ledger: a pack bought, or a credit spent. */
export interface CreditEntryView {
  id: string;
  at: string;
  email: string;
  delta: number;
  reason: "purchase" | "spend";
  site: string;
}

/** How full the credit ledger is, and whether its cap has started deleting. */
export interface CreditLedgerView {
  entries: number;
  maxEntries: number;
  trimmed: number;
}

export interface SubscriptionView {
  id: string;
  site: string;
  email: string;
  plan: "credit1" | "credit5" | "credit10";
  status: "active" | "past_due" | "paused" | "canceled";
  createdAt: string;
  updatedAt: string;
}

/**
 * What one paid order asked of the dossier it bought.
 *
 * Read by the console when a record is opened, so the PDF it builds is in the
 * language the buyer chose. `null` means nothing was ever ordered for this site
 * — or it was ordered before the sales page asked — and then the console's own
 * language stands, which is what happened for every dossier before this.
 */
export interface OrderedLanguageView {
  sessionId: string;
  target: string;
  email: string;
  language: ReportLanguage;
  orderedAt: string;
}

/** A picture the engine would not file, and why it would not. */
export interface RestoredCaptureRefusal {
  audit: string;
  file: string;
  reason: string;
}

/** What the engine made of a restored file, record by record. */
export interface StoreImportResult {
  imported: number;
  skipped: number;
  signature: { verified: number; notCheckable: number; mismatch: number };
  records: {
    id: string;
    status: "imported" | "skipped";
    reason: string | null;
    signature: "verified" | "not-checkable" | "mismatch";
  }[];
  /** The dossier's pictures, which travel with the records from version 2 on.
   *  A file that carries none reports zeros rather than nothing, so the console
   *  can say "no images in this file" instead of implying they came back. */
  captures: {
    written: number;
    skipped: number;
    refused: number;
    refusedRows: RestoredCaptureRefusal[];
  };
}

/**
 * A dossier as the console reads it: the sealed record, plus what happened to it.
 *
 * `restoreRefusals` is attached by the engine at read time from the notes kept
 * beside the record — a picture the store would not file, and why. It is
 * deliberately absent from `AuditResult`, which is the shape of the sealed file:
 * a field written into that file after sealing would be data the seal does not
 * cover, inside a document that presents itself as covered.
 */
export interface AuditRecord extends AuditResult {
  restoreRefusals?: RestoreRefusal[];
  /**
   * Earlier dossiers of this same site that the engine has removed, newest
   * first. Beside the record, never inside it — same reasoning as
   * `restoreRefusals`: the seal covers the audit file, and this is a statement
   * about what happened to the store around it.
   *
   * Scoped to this target on the engine side, because a customer's dossier is
   * not the place to disclose what else the operator has deleted.
   */
  priorDeletions?: DeletionEntry[];
}

export interface RemediationSection {
  heading: string;
  body: string[];
  code?: string;
  language?: string;
}

export interface RemediationDoc {
  id: string;
  title: string;
  subtitle: string;
  sections: RemediationSection[];
  notices: string[];
}

/** How many demo runs this caller has left in the current window. */
export interface DemoQuota {
  limit: number;
  remaining: number;
  resetAt: string;
  windowSeconds: number;
}

/** One control's movement in a fix verification. */
export interface RecheckMove {
  id: string;
  framework: string;
  title: string;
  severity: string;
  before: string;
  after: string;
}

/** What `POST /api/audits/:id/recheck` answers. */
export interface RecheckResponse {
  previous: {
    id: string;
    finishedAt: string;
    score: number;
    verdict: AuditResult["scorecard"]["verdict"];
  };
  audit: {
    id: string;
    finishedAt: string;
    score: number;
    verdict: AuditResult["scorecard"]["verdict"];
  };
  pages: string[];
  comparison: {
    resolved: RecheckMove[];
    persisting: RecheckMove[];
    introduced: RecheckMove[];
    unmeasured: number;
    compared: number;
  };
}

/** Operator alert configuration as the settings screen reads it. */
export interface AlertEvents {
  regressions: boolean;
  newCritical: boolean;
  scoreDrop: boolean;
  dueSoon: boolean;
}

export interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
}

export interface AlertSettingsView {
  configured: boolean;
  source: "settings" | "env" | null;
  hint: string | null;
  events: AlertEvents;
  quietHours: QuietHours;
}

export interface OperationRun {
  id: string;
  target: string;
  kind: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
}

export interface AuditStatusResponse {
  stats: Record<string, number>;
  runs: OperationRun[];
}

/** One site's executive summary in the portfolio header. */
export interface PortfolioSite {
  target: string;
  host: string;
  latestAuditId: string;
  finishedAt: string;
  score: number;
  verdict: string;
  trend: number[];
  openCritical: number;
  openHigh: number;
  overdue: number;
  dueSoon: number;
  nextDueDate: string | null;
}

export interface PortfolioSummary {
  generatedAt: string;
  sites: PortfolioSite[];
  totals: {
    sites: number;
    averageScore: number | null;
    openCritical: number;
    openHigh: number;
    overdue: number;
    dueSoon: number;
  };
}

/** One finding's movement across stored audits of the same site. */
export interface FindingHistoryPoint {
  auditId: string;
  finishedAt: string;
  verdict: string | null;
}

export interface FindingHistoryRow {
  id: string;
  title: string;
  framework: string;
  severity: string;
  points: FindingHistoryPoint[];
}

export interface FindingHistoryResponse {
  auditId: string;
  target: string;
  audits: {
    id: string;
    finishedAt: string;
    score: number;
    verdict: AuditResult["scorecard"]["verdict"];
  }[];
  findings: FindingHistoryRow[];
}

/** Extra controls a share link can carry. */
export interface ShareOptions {
  ttlDays?: number;
  password?: string;
  allowDownload?: boolean;
  watermark?: string;
}

export interface ShareCreateResponse {
  path: string;
  expiresAt?: string;
  options?: {
    passwordProtected: boolean;
    allowDownload: boolean;
    watermark: string | null;
  };
}

export interface ShareMeta {
  passwordProtected: boolean;
  allowDownload: boolean;
  watermark: string | null;
  expiresAt: string;
}

/** What an integration call returns: a sent summary or a tracker CSV. */
export interface IntegrationResponse {
  channel: string;
  sent?: boolean;
  destination?: string;
  filename?: string;
  contentType?: string;
  content?: string;
}

export interface HealthInfo {
  ok: boolean;
  version: string;
  engine: { analysis: string; remote: boolean };
  crawl: {
    maxPages: number;
    sitemapPages?: number;
    maxDepth: number;
    userAgent: string;
  };
}

/** What `evidence/verify` answers: the chain check, the root comparison, the
 *  record's own coverage, and the seal all three were checked against. */
export interface EvidenceVerificationResponse {
  auditId: string;
  chain: { ok: boolean; brokenAt: number | null; reason: string | null };
  rootMatches: boolean;
  /** Whether the record's fields still hash to the digest the seal signs.
   *  `null` for a version-1 seal, which commits to the chain and not to the
   *  record — an absence of coverage, not an accusation of alteration. */
  recordMatches: boolean | null;
  /** 2 when the seal signs the record as well as the chain. */
  ledgerVersion: number;
  signatureVerified: boolean | null;
  seal: Record<string, unknown>;
  instructions: string;
}

/** What the public verify endpoint answers: the integrity facts and nothing
 *  the dossier does not already carry. */
export interface VerifyAuditResponse {
  auditId: string;
  target: string;
  finishedAt: string;
  overall: number;
  verdict: string;
  chain: { ok: boolean; entries: number };
  root: string;
  sealedAt: string;
  /** The manual annex, on its own chain: null when nobody filed one. Reported
   *  rather than folded in, because a record that verifies can still travel
   *  with attestations that were edited after they were filed. */
  annex: {
    root: string;
    sealedAt: string;
    entries: number;
    intact: boolean;
  } | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Whether there is a process behind this bundle.
 *
 * A static host serves files and nothing else: there is no `health` to answer,
 * no audit to run, no ledger to verify against. That is not a failure state to
 * be reported as an error — it is a different deployment — so it is resolved
 * once here and every call below branches on it.
 *
 * Probing `/api/health` rather than reading a build flag is deliberate: the
 * same bundle then works against a server whenever one is in front of it and
 * against the frozen sample whenever one is not, with no second build and no
 * flag to get wrong. A 404, a non-JSON body (a SPA fallback page answering for
 * an API path) and a network refusal all resolve the same way.
 */
export type Runtime = "live" | "static";

let runtime: Runtime | null = null;
let probing: Promise<Runtime> | null = null;
let frozen = false;

/**
 * Pin this page to the frozen sample, whatever is on the other end of
 * `VITE_API_BASE`.
 *
 * The demo shell is a sales surface: a visitor who opens it is being shown what
 * a dossier looks like, not asking to run a crawl against the operator's
 * engine. Once the console has a live engine configured, the shared build-time
 * origin would otherwise turn the public demo into a token prompt — a login box
 * in the middle of the marketing page, asking for a credential the visitor has
 * never heard of.
 *
 * Called by the entry before the first request, so the probe never runs twice.
 * Share and verify links are deliberately not frozen: they name a record that
 * only the engine can answer for.
 */
export function freezeRuntime(): void {
  frozen = true;
  runtime = "static";
}

export function isFrozen(): boolean {
  return frozen;
}

/**
 * Whether this page may start a real audit although nothing is behind it.
 *
 * The published demo is frozen for everything that reads the store — history,
 * exports, a share link — because a static host has none of those. It is not
 * frozen out of the one thing a visitor came for: the engine offers a single
 * open route that runs a bounded audit (`/api/demo/audits`, three pages, a
 * per-caller ceiling), and this is the question the screen asks before it
 * draws a form.
 *
 * False without an engine address: a build made with no `VITE_API_BASE` and no
 * pointer has nowhere to send the request, and a form that cannot work is the
 * failure this whole branch exists to avoid.
 */
export function demoCanScan(): boolean {
  return frozen && Boolean(BAKED_ORIGIN || POINTER);
}

/**
 * Where an audit stream is requested.
 *
 * A console with a server asks that server, as it always has. The frozen demo
 * asks the engine's open route — the only audit an unauthenticated page may
 * start — and has to adopt the engine's current address first, because the
 * pointer may have moved since this bundle was built. When neither a baked
 * origin nor a readable pointer exists there is nowhere to scan, and the
 * caller is told exactly that rather than being sent at the Pages host.
 */
async function auditEndpoint(): Promise<string> {
  if (!frozen) {
    if ((await probeRuntime()) === "static") throw new ApiError("static");
    return endpoint("/api/audits");
  }
  await adoptEngineAddress();
  if (!engineOrigin) throw new ApiError("static");
  return `${engineOrigin}/api/demo/audits`;
}

/**
 * Where the API lives, when it is not this origin.
 *
 * The page is served by a static host and the engine is a container on another
 * host, so "the API" is an absolute origin here. `VITE_API_BASE` carries it at
 * build time — the deploy workflow fills it from the `ORDER_API_ORIGIN`
 * repository variable — and that is exactly what made a tunnel restart cost a
 * republish. `VITE_ENGINE_POINTER` names a document the operator's own script
 * rewrites with the current address; it is read at load time and wins over the
 * baked value (`lib/engineAddress`). Empty means same-origin, which is the
 * container's own deployment: one process serving the UI and the API it calls.
 *
 * Without this the deployed console could never have run an audit: every call
 * resolved against the Pages host, which answers 404 for `/api/*`, and the
 * probe correctly concluded "no server" on a deployment that had one. The
 * console then had nothing to offer but the frozen sample — a preview dressed
 * as a product.
 */
/**
 * Vite replaces `import.meta.env` at build time; node's test runner has no such
 * thing, and reading it unguarded at module scope turns every test file that
 * imports this module into a crash rather than a failure it can report. Read
 * once, defensively, as a value that may simply be absent.
 */
const env = import.meta.env as
  | { BASE_URL?: string; VITE_API_BASE?: string; VITE_ENGINE_POINTER?: string }
  | undefined;

/** The origin this build was made with. A fallback, not the answer. */
const BAKED_ORIGIN = String(env?.VITE_API_BASE ?? "").replace(/\/+$/, "");

/** Where the operator's script records the engine's current address. */
const POINTER = String(env?.VITE_ENGINE_POINTER ?? "").trim();

/**
 * The origin calls are actually sent to.
 *
 * Starts at the baked one so anything that reads `endpoint` before the probe
 * has run still gets a usable URL, and is replaced once per page load by
 * whatever the pointer names. `let`, not `const`: a tunnel gets a new hostname
 * every time it starts, and the point of the pointer is that the published
 * bundle no longer has to be rebuilt to learn it.
 */
let engineOrigin = BAKED_ORIGIN;

/** The origin in force. Exported for the diagnostics that name it. */
export function currentEngineOrigin(): string {
  return engineOrigin;
}

let adopting: Promise<void> | null = null;

/**
 * Adopt the engine's current address, once per page load.
 *
 * Every caller of `endpoint` that matters runs after a probe — the console's
 * calls, the dossier's, the gate's — so the probe is where this belongs: one
 * awaited read, before the first request, instead of a rewrite of every fetch
 * site into an async one. The demo is exempt because it never probes: a visitor
 * reading the sales page has no reason to ask GitHub where somebody's engine is.
 */
export function adoptEngineAddress(): Promise<void> {
  adopting ??= (async () => {
    const resolved = await resolveEngineAddress({
      pointer: POINTER,
      baked: BAKED_ORIGIN,
    });
    if (resolved.source === "pointer") engineOrigin = resolved.origin;
  })();
  return adopting;
}

/**
 * Resolve an API path against the engine, or against wherever this build is
 * mounted when no engine was configured.
 *
 * A project page is served one level below the domain root, so `/api/health`
 * would ask the wrong host entirely and answer with a 404 page — which the
 * probe reads as "no server", and which would then silently route a live
 * deployment onto the frozen sample. `BASE_URL` is `/` locally, so this is the
 * same string the proxy already expects.
 */
function endpoint(path: string): string {
  const clean = path.replace(/^\//, "");
  return engineOrigin
    ? `${engineOrigin}/${clean}`
    : `${env?.BASE_URL ?? "/"}${clean}`;
}
export { endpoint };

export function probeRuntime(): Promise<Runtime> {
  if (frozen) return Promise.resolve("static");
  probing ??= (async (): Promise<Runtime> => {
    // Before the first question: whose engine is this console talking to today.
    await adoptEngineAddress();
    let resolved: Runtime = "static";
    try {
      const response = await fetch(endpoint("/api/health"), {
        cache: "no-store",
      });
      if (
        response.ok &&
        (response.headers.get("content-type") ?? "").includes(
          "application/json",
        )
      ) {
        const body = (await response.json()) as { ok?: boolean };
        if (body?.ok === true) resolved = "live";
      }
    } catch {
      // refused, offline, or blocked — a server is not there to be reached
    }
    runtime = resolved;
    return resolved;
  })();
  return probing;
}

/** The resolved runtime, if the probe has already run. Never blocks. */
export function knownRuntime(): Runtime | null {
  return runtime;
}

/** One uncached health check, with its round-trip time. */
export interface EngineProbe {
  ok: boolean;
  latencyMs: number;
}

/**
 * Ask the engine whether it is awake, now.
 *
 * `probeRuntime` caches its first answer for the life of the page, which is
 * right for deciding what this build is but wrong for a sleep-prone engine on
 * the free plan: a first hit can land while the container is still waking and
 * would pin the screen to "offline" until a reload. This probe is deliberately
 * uncached and bounded, so the start screen can report the engine's state and
 * let the reader check again without reloading the page.
 */
export async function probeEngineNow(timeoutMs = 12_000): Promise<EngineProbe> {
  await adoptEngineAddress();
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint("/api/health"), {
      cache: "no-store",
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (!response.ok) return { ok: false, latencyMs };
    if (
      !(response.headers.get("content-type") ?? "").includes("application/json")
    ) {
      return { ok: false, latencyMs };
    }
    const body = (await response.json()) as { ok?: boolean };
    return { ok: body?.ok === true, latencyMs };
  } catch {
    return { ok: false, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Branch once per call instead of at each site, so a new endpoint cannot be
 * added against a static host without somebody remembering this rule.
 */
async function serve<T>(
  sample: T | (() => T),
  live: () => Promise<T>,
): Promise<T> {
  if ((await probeRuntime()) === "static")
    return typeof sample === "function" ? (sample as () => T)() : sample;
  return live();
}

async function json<T>(
  path: string,
  init?: RequestInit,
  options?: { silentUnauthorized?: boolean },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(endpoint(path), {
      ...init,
      headers: {
        ...((init?.headers as Record<string, string> | undefined) ?? {}),
        ...authorizationHeader(),
      },
    });
  } catch {
    throw new ApiError("network");
  }
  if (response.status === 401) {
    // The prompt is what can fix this, so it is told rather than left to
    // discover the failure on the next click. A public demo call opts out:
    // an older engine that does not know the route answers 401, and that
    // must not turn the demo into an operator login box.
    if (!options?.silentUnauthorized) announceUnauthorized();
    throw new ApiError("unauthorized", 401);
  }
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* the response was not JSON */
    }
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

/**
 * Calls that exist only where a process does.
 *
 * `serve` answers a static build from a frozen record; these have no such
 * record to answer from. A schedule is an instruction to do future work, and
 * a static host cannot carry it out — so the refusal says exactly that,
 * the same way `runAudit` does, rather than arriving as a network error
 * that sends the operator to check a cable.
 */
async function serverOnly<T>(path: string, init?: RequestInit): Promise<T> {
  if ((await probeRuntime()) === "static") throw new ApiError("static");
  return json<T>(path, init);
}

/**
 * The frozen answers.
 *
 * These are the same objects the server would return, produced once by
 * `scripts/build-sample.ts` calling this server's own `generate` and
 * `verifyChain`, then committed. Nothing here recomputes a result — a preview
 * that derived its own verdict would be a second implementation quietly
 * disagreeing with the first.
 *
 * `sampleOrMiss` keeps the router's rule that an id names one record: an
 * unknown id still raises 404 rather than resolving to the sample, so a stale
 * deep link into the preview behaves as it does against a server.
 */
const sampleHealthBody: HealthInfo = healthJson as HealthInfo;

function sampleOrMiss<T>(auditId: unknown, resolve: () => T): () => T {
  return () => {
    if (auditId !== summary.id) throw new ApiError("not found", 404);
    return resolve();
  };
}

/**
 * Remediation is addressed by document id, so the sample is a keyed map and
 * the route still answers 404 for an id it does not hold — matching a server
 * whose generators are looked up by name.
 */
function sampleDocument(
  docId: string,
  auditId: unknown,
): { doc: RemediationDoc; sourceAudit: string | null; personalised: boolean } {
  const docs = remediation as Record<
    string,
    { doc: RemediationDoc; sourceAudit: string | null; personalised: boolean }
  >;
  const found = docs[docId];
  if (!found || auditId !== summary.id) throw new ApiError("not found", 404);
  return found;
}

/** What the annex endpoint answers, and what the panel renders. */
export interface AttestationView {
  auditId: string;
  recordDigest: string;
  entries: Attestation[];
  seal: {
    algorithm: "sha256";
    root: string;
    sealedAt: string;
    intact: boolean;
  } | null;
  score: AttestedScore;
}

export const api = {
  health: () => serve(sampleHealthBody, () => json<HealthInfo>("/api/health")),

  listAudits: () =>
    serve(
      () => [summary] as AuditSummary[],
      () => json<AuditSummary[]>("/api/audits"),
    ),

  getAudit: (id: string) =>
    serve(
      sampleOrMiss(id, () => sampleAudit as unknown as AuditRecord),
      () => json<AuditRecord>(`/api/audits/${encodeURIComponent(id)}`),
    ),

  /**
   * The finished record of a live demo run. Used when the SSE stream detaches
   * before `done`: the audit keeps running on the engine and this returns the
   * saved record by the random id announced at the start of the run.
   */
  getDemoAudit: async (id: string): Promise<AuditRecord> => {
    await adoptEngineAddress();
    return json<AuditRecord>(`/api/demo/audits/${encodeURIComponent(id)}`);
  },

  /** How many demo runs this visitor has left in the current window. */
  demoQuota: async (): Promise<DemoQuota> => {
    await adoptEngineAddress();
    return json<DemoQuota>("/api/demo/quota", undefined, {
      silentUnauthorized: true,
    });
  },

  /** Email a demo visitor the short summary of the run they watched. */
  emailDemoAudit: async (id: string, email: string) => {
    await adoptEngineAddress();
    return json<{ sent: boolean; destination?: string }>(
      `/api/demo/audits/${encodeURIComponent(id)}/email`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      },
      { silentUnauthorized: true },
    );
  },

  /** Run status and queue metrics for the operations panel. */
  auditsStatus: () => serverOnly<AuditStatusResponse>("/api/audits/status"),

  /** Prometheus text exposition, read as text rather than JSON. */
  metricsText: async (): Promise<string> => {
    if ((await probeRuntime()) === "static") throw new ApiError("static");
    let response: Response;
    try {
      response = await fetch(endpoint("/api/metrics"), {
        headers: authorizationHeader(),
        cache: "no-store",
      });
    } catch {
      throw new ApiError("network");
    }
    if (response.status === 401) {
      announceUnauthorized();
      throw new ApiError("unauthorized", 401);
    }
    if (!response.ok)
      throw new ApiError(`HTTP ${response.status}`, response.status);
    return response.text();
  },

  /** Alert webhook, event switches and quiet hours. */
  alertSettings: () => serverOnly<AlertSettingsView>("/api/settings/alerts"),

  saveAlertSettings: (body: {
    webhookUrl?: string | null;
    events?: Partial<AlertEvents>;
    quietHours?: Partial<QuietHours>;
  }) =>
    serverOnly<AlertSettingsView>("/api/settings/alerts", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),

  testAlertWebhook: (webhookUrl?: string) =>
    serverOnly<{ sent: boolean; reason: string | null }>(
      "/api/settings/alerts/test",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(webhookUrl === undefined ? {} : { webhookUrl }),
      },
    ),

  /** Cross-site portfolio summary for the Trends header. */
  portfolio: () => serverOnly<PortfolioSummary>("/api/portfolio"),

  /** Finding-level history across stored audits of the same site. */
  findingHistory: (id: string) =>
    serverOnly<FindingHistoryResponse>(
      `/api/audits/${encodeURIComponent(id)}/finding-history`,
    ),

  /** Re-read the pages of a finished audit and report which controls moved. */
  recheckAudit: (id: string) =>
    serverOnly<RecheckResponse>(
      `/api/audits/${encodeURIComponent(id)}/recheck`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      },
    ),

  /** Send one audit summary to Slack or email, or get a tracker CSV. */
  integration: (
    id: string,
    channel: "slack" | "email" | "jira" | "linear" | "asana",
    destination?: string,
  ) =>
    serverOnly<IntegrationResponse>(
      `/api/audits/${encodeURIComponent(id)}/integrations`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel, destination }),
      },
    ),

  /** Stop a running operator audit on the engine, not only in this tab. */
  cancelAudit: (id: string) =>
    serverOnly<{ cancelled: boolean }>(
      `/api/audits/${encodeURIComponent(id)}/cancel`,
      { method: "POST" },
    ),

  /** Stop a running demo audit on the engine, not only in this tab. */
  cancelDemoAudit: async (id: string): Promise<{ cancelled: boolean }> => {
    await adoptEngineAddress();
    return json<{ cancelled: boolean }>(
      `/api/demo/audits/${encodeURIComponent(id)}/cancel`,
      { method: "POST" },
    );
  },

  /**
   * The store's median and buckets.
   *
   * Asked for at export time so the dossier can print where its score sits
   * among the ones this engine produced. A frozen answer would put a number
   * from a different store under the same sentence, so the static build
   * answers with a count of zero and the line is simply absent.
   */
  distribution: () =>
    serve(
      () => ({ count: 0, median: 0, buckets: [] }) as ScoreDistribution,
      () => json<ScoreDistribution>("/api/stats/distribution"),
    ),

  leads: () => serverOnly<{ count: number; leads: LeadView[] }>("/api/leads"),

  subscriptions: () =>
    serverOnly<{ count: number; subscriptions: SubscriptionView[] }>(
      "/api/subscriptions",
    ),

  cancelSubscription: (id: string) =>
    serverOnly<{ subscription: SubscriptionView }>(
      `/api/subscriptions/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),

  credits: () =>
    serverOnly<{
      accounts: CreditAccountView[];
      entries: CreditEntryView[];
      ledger: CreditLedgerView;
    }>("/api/credits"),

  /**
   * Remove one audit, and keep the engine's entry saying it happened.
   *
   * Not frozen for the demo: a static host has no store to remove a record
   * from, and the frozen sample is the only record it has.
   */
  deleteAudit: (id: string) =>
    serverOnly<{ deleted: boolean; id: string; entry: DeletionEntry }>(
      `/api/audits/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),

  /**
   * Empty the store.
   *
   * The engine writes one trail line per record before removing anything, so the
   * count that comes back is also the number of lines the trail gained.
   */
  clearAudits: () =>
    serverOnly<{ cleared: number; recorded: number; persisted: boolean }>(
      "/api/audits",
      { method: "DELETE" },
    ),

  /**
   * The whole store as one JSON file.
   *
   * Fetched rather than linked: the endpoint wants the operator token, and an
   * `<a href>` cannot send a header. The reply is read as a blob and handed to
   * the browser's own save path, so a 16 MB store is never held as a string in
   * this page.
   */
  backupStore: async (): Promise<{ blob: Blob; filename: string }> => {
    if ((await probeRuntime()) === "static") throw new ApiError("static");
    let response: Response;
    try {
      response = await fetch(endpoint("/api/audits/export"), {
        headers: authorizationHeader(),
      });
    } catch {
      throw new ApiError("network");
    }
    if (response.status === 401) {
      announceUnauthorized();
      throw new ApiError("unauthorized", 401);
    }
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        /* not JSON */
      }
      throw new ApiError(message, response.status);
    }
    const disposition = response.headers.get("content-disposition") ?? "";
    const filename =
      /filename="([^"]+)"/.exec(disposition)?.[1] ?? "auditforwhat-store.json";
    return { blob: await response.blob(), filename };
  },

  /**
   * Restore records from a backup file.
   *
   * The file itself is the body, streamed as the browser reads it, so the store
   * is not held in this page on the way back in. The engine verifies every seal
   * before storing a record and reports what it skipped and why.
   */
  importStore: async (file: File): Promise<StoreImportResult> => {
    if ((await probeRuntime()) === "static") throw new ApiError("static");
    let response: Response;
    try {
      response = await fetch(endpoint("/api/audits/import"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...authorizationHeader(),
        },
        body: file,
      });
    } catch {
      throw new ApiError("network");
    }
    if (response.status === 401) {
      announceUnauthorized();
      throw new ApiError("unauthorized", 401);
    }
    const payload = (await response.json().catch(() => null)) as
      (Partial<StoreImportResult> & { error?: string }) | null;
    if (!response.ok) {
      throw new ApiError(
        payload?.error ?? `HTTP ${response.status}`,
        response.status,
      );
    }
    return {
      imported: payload?.imported ?? 0,
      skipped: payload?.skipped ?? 0,
      signature: payload?.signature ?? {
        verified: 0,
        notCheckable: 0,
        mismatch: 0,
      },
      records: payload?.records ?? [],
      captures: payload?.captures ?? {
        written: 0,
        skipped: 0,
        refused: 0,
        refusedRows: [],
      },
    };
  },

  listDeletions: () =>
    serverOnly<{ count: number; deletions: DeletionEntry[] }>(
      "/api/audits/deleted",
    ),

  /** The language the newest paid order of this site asked for, or nothing. */
  orderedLanguage: async (target: string) => {
    const payload = await serverOnly<{ ordered: OrderedLanguageView | null }>(
      `/api/orders/language?site=${encodeURIComponent(target)}`,
    );
    return payload.ordered;
  },

  verifyEvidence: (id: string) =>
    serve(
      sampleOrMiss(id, () => verify as EvidenceVerificationResponse),
      () =>
        json<EvidenceVerificationResponse>(
          `/api/audits/${encodeURIComponent(id)}/evidence/verify`,
        ),
    ),

  verifyAudit: (id: string) =>
    json<VerifyAuditResponse>(`/api/verify/${encodeURIComponent(id)}`),

  createShare: (id: string, options?: ShareOptions) =>
    json<ShareCreateResponse>(`/api/audits/${encodeURIComponent(id)}/share`, {
      method: "POST",
      ...(options
        ? {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(options),
          }
        : {}),
    }),

  revokeShare: (id: string) =>
    json<{ revoked: number }>(`/api/audits/${encodeURIComponent(id)}/share`, {
      method: "DELETE",
    }),

  getShareMeta: (token: string) =>
    json<ShareMeta>(`/api/share/${encodeURIComponent(token)}/meta`),

  getShareAudit: (token: string, password?: string) =>
    json<AuditResult>(
      `/api/share/${encodeURIComponent(token)}`,
      password ? { headers: { "x-share-password": password } } : undefined,
    ),

  remediation: (id: string, body: Record<string, unknown>) =>
    serve(
      () => sampleDocument(id, body.auditId),
      () =>
        json<{
          doc: RemediationDoc;
          sourceAudit: string | null;
          personalised: boolean;
        }>(`/api/remediation/${encodeURIComponent(id)}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
    ),

  /**
   * Run an audit, consuming the server's event stream.
   *
   * The server speaks SSE over a POST response because the request carries a
   * body, so this reads the stream directly rather than using EventSource.
   *
   * There is no static answer for this one, and the distinction in the message
   * matters. Every other call here has a frozen reply because it asks about a
   * record that already exists; starting an audit asks for work nobody has done
   * yet. So the refusal names the missing server. Reporting it as a network
   * failure instead — the other option, since that is where the fetch lands —
   * would tell an operator their connection is down and send them to check a
   * cable, when the truth is that the file they are looking at cannot run
   * crawls at all.
   */
  async runAudit(
    url: string,
    operator: string | null,
    /**
     * Whose accessibility documents this audit will produce.
     *
     * Sent with the request rather than entered afterwards because it is a fact
     * about the audit: the record carries it, the sealed dossier is built from
     * the record, and a statement generated a month later reads it from there.
     */
    provider: { name: string; contactEmail: string | null } | null,
    /**
     * The jurisdiction the report should be written against, or `null` to let
     * the crawl decide. Sent with the request because it changes what the
     * engine assesses, not how the result is rendered.
     */
    region: string | null,
    /**
     * The sector the report should be written for, or `null` for "not stated".
     * Sent with the request for the same reason the jurisdiction is: it decides
     * what the dossier has to cover, not how the result is drawn.
     */
    sector: string | null,
    handlers: {
      onEvent: (event: AuditEvent) => void;
      signal?: AbortSignal;
      locale: Locale;
    },
  ): Promise<void> {
    const scanUrl = await auditEndpoint();

    let response: Response;
    try {
      response = await fetch(scanUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "accept-language": handlers.locale,
          ...authorizationHeader(),
        },
        body: JSON.stringify({ url, operator, provider, region, sector }),
        signal: handlers.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      throw new ApiError("network");
    }

    if (response.status === 401) {
      announceUnauthorized();
      throw new ApiError("unauthorized", 401);
    }
    if (!response.ok || !response.body) {
      let message = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        /* not JSON */
      }
      throw new ApiError(message, response.status);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Frames are separated by a blank line; anything before it that is not a
      // comment is one JSON event.
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            handlers.onEvent(JSON.parse(payload) as AuditEvent);
          } catch {
            /* a malformed frame should not stop the stream */
          }
        }
      }
    }
  },

  /* ---------------------------------------------------------- schedules */

  listSchedules: () => serverOnly<Schedule[]>("/api/schedules"),

  createSchedule: (body: {
    url: string;
    intervalHours: number;
    operator?: string | null;
  }) =>
    serverOnly<Schedule>("/api/schedules", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),

  updateSchedule: (
    id: string,
    body: { enabled?: boolean; intervalHours?: number },
  ) =>
    serverOnly<Schedule>(`/api/schedules/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),

  deleteSchedule: (id: string) =>
    serverOnly<{ deleted: boolean }>(
      `/api/schedules/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),

  /* -------------------------------------------------------------- triage */

  listTriage: (auditId: string) =>
    serverOnly<TriageRecord>(
      `/api/audits/${encodeURIComponent(auditId)}/triage`,
    ),

  setTriage: (
    auditId: string,
    findingId: string,
    body: {
      state: TriageState;
      owner?: string;
      dueDate?: string;
      note?: string;
    },
  ) =>
    serverOnly<TriageRecord>(
      `/api/audits/${encodeURIComponent(auditId)}/triage/${encodeURIComponent(findingId)}`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    ),

  /* -------------------------------------------------------- attestation */

  /**
   * The manual annex, as the engine holds it.
   *
   * Read rather than derived: the announcer's seal is over its own chain, so a
   * client that recomputed the entries locally would show a number nobody can
   * verify against the record it claims to speak about.
   */
  listAttestations: (auditId: string) =>
    serverOnly<AttestationView>(
      `/api/audits/${encodeURIComponent(auditId)}/attestations`,
    ),

  setAttestation: async (
    auditId: string,
    body: {
      controlId: string;
      result: AttestationResult;
      method: string;
      sample: string;
      attestedBy: string;
      note?: string;
    },
  ) => {
    const written = await serverOnly<{
      annex: { entries: Attestation[] };
      intact: boolean;
      score: AttestedScore;
    }>(`/api/audits/${encodeURIComponent(auditId)}/attestations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return {
      entries: written.annex.entries,
      score: written.score,
      intact: written.intact,
    };
  },

  clearAttestation: (auditId: string, controlId: string) =>
    serverOnly<{
      removed: boolean;
      entries: Attestation[];
      score: AttestedScore;
    }>(
      `/api/audits/${encodeURIComponent(auditId)}/attestations/${encodeURIComponent(controlId)}`,
      { method: "DELETE" },
    ),

  clearTriage: (auditId: string, findingId: string) =>
    serverOnly<TriageRecord>(
      `/api/audits/${encodeURIComponent(auditId)}/triage/${encodeURIComponent(findingId)}`,
      { method: "DELETE" },
    ),

  bulkTriage: (
    auditId: string,
    body: {
      findingIds: string[];
      state: TriageState;
      owner?: string;
      dueDate?: string;
      note?: string;
    },
  ) =>
    serverOnly<TriageRecord>(
      `/api/audits/${encodeURIComponent(auditId)}/triage/bulk`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
};

export type { DossierSection };
