import express, { type Request, type Response } from "express";
import cors from "cors";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Resend } from "resend";
import {
  MAX_URL_LENGTH,
  normalizeSite,
  validEmail,
} from "../src/shared/url.js";
import { dossierFilename } from "../src/shared/dossierName.js";
import { config, ROOT } from "./config.js";
import { findBrowser } from "./util/browser.js";
import { requireOperator, tokenConfigured } from "./auth.js";
import { clientIdFor } from "./clientAccess.js";
import {
  driftBetween,
  notifyDrift,
  previousAudit,
  testAlertWebhook,
} from "./alerts.js";
import { publicAlertSettings, updateAlertSettings } from "./alertSettings.js";
import { findingHistoryFor } from "./findingHistory.js";
import { portfolioSummary } from "./portfolio.js";
import { ACCESSIBILITY_DOCS } from "./accessibilityDocs.js";
import { parseProvider } from "./provider.js";
import { isDeclarableRegion } from "../src/shared/regions.js";
import { isSector, sectorName } from "../src/shared/sectors.js";
import {
  isReportLanguage,
  reportLanguageName,
} from "../src/shared/reportLanguage.js";
import {
  deletionCount,
  deletionsForHost,
  listDeletions,
  recordDeletion,
  recordDeletions,
} from "./deletions.js";
import {
  cookieKnowledge,
  cookiesCsv,
  knowledgeIndex,
  trackerKnowledge,
  trackersCsv,
} from "./knowledge.js";
import { createRateLimiter } from "./ratelimit.js";
import { DemoResultRegistry } from "./demoResults.js";
import {
  isLegacyShareToken,
  mintReportKey,
  readReportKey,
} from "./reportKey.js";
import {
  issueCode,
  issueSession,
  readSession,
  sendSignInCode,
  verifyCode,
} from "./buyerAccess.js";
import {
  recordFunnelEvent,
  runPrecheck,
  scoreDistribution,
} from "./publicInsights.js";
import { buildPreReport } from "./preReport.js";
import { clearLeads, countLeads, listLeads, recordLead } from "./leads.js";
import { liveCaseStudies } from "./cases.js";
import { cancelSubscription, listSubscriptions } from "./subscriptions.js";
import { orderedLanguageFor, recordOrderedLanguage } from "./orderLanguages.js";
import {
  DEFAULT_SHARE_TTL_DAYS,
  shareExpiry,
  shareExpired,
} from "../src/shared/shareTtl.js";
import { auditQueue } from "./queue.js";
import { BlockedTargetError, inspectTarget } from "./util/target.js";
import {
  parseCredentials,
  withAuditCredentials,
} from "./util/auditCredentials.js";
import { runAudit } from "./engine/orchestrator.js";
import { compareFindings } from "./engine/recheck.js";
import { createZip, type ZipEntry } from "./util/zip.js";
import { RULES_VERSION } from "./engine/rule-version.js";
import {
  EvidenceLedger,
  operatorKeyId,
  operatorKeyMaterial,
  sha256,
} from "./engine/ledger.js";
import { capturesOf } from "../src/shared/captures.js";
import { writeBackup } from "./backupSchedule.js";
import {
  checkRestoredCapture,
  checkRestoredRecord,
  streamExportRecords,
  type ImportVerdict,
} from "./importExport.js";
import { generate } from "./engine/remediation.js";
import { orderInbox } from "../api/_lib.js";
import checkoutHandler from "../api/checkout.js";
import webhookHandler from "../api/webhook.js";
import {
  accountFor,
  creditEntries,
  creditEntriesFor,
  creditLedgerStats,
  listCreditAccounts,
  spendCredit,
  spendForSession,
} from "./credits.js";
import { applyOrderStateLocally, parseOrderState } from "./orderState.js";
import {
  clearAudits,
  deleteAudit,
  getAudit,
  listAudits,
  listAuditsFor,
  persistenceEnabled,
  readScreenshot,
  restoreScreenshot,
  saveAudit,
  storeStats,
} from "./store.js";
import {
  clearSchedules,
  createSchedule,
  deleteSchedule,
  getSchedule,
  listSchedules,
  normalizeInterval,
  updateSchedule,
} from "./schedules.js";
import {
  annexIntact,
  clearAllAttestations,
  forgetAttestations,
  readAttestations,
  recordAttestation,
  recordDigestOf,
  removeAttestation,
} from "./attestations.js";
import { attestedScore } from "./engine/scoring.js";
import {
  clearTriage,
  countTriage,
  forgetAudit,
  isTriageState,
  readTriage,
  setTriage,
  setTriageMany,
  triageRefusal,
} from "./triage.js";
import {
  getRun,
  listRuns,
  markCancelled,
  markDone,
  markFailed,
  markRunning,
  statusStats,
} from "./auditStatus.js";
import { renderMetrics } from "./metrics.js";
import {
  isIntegrationChannel,
  issueExport,
  sendEmailSummary,
  sendSlackSummary,
} from "./integrations.js";
import {
  forgetRestoreNotes,
  readRestoreRefusals,
  recordRestoreRefusal,
} from "./restoreNotes.js";
import type { AuditEvent, AuditResult, Region } from "./types.js";

/** The label the mail is addressed to, and the only thing the subject needs
 *  beyond the score — the address the customer typed, not the one on a form. */
/**
 * The findings a decision can be about.
 *
 * Binding frameworks only, matching what the report lists and what the
 * comparison reports progress against: a control under an instrument that does
 * not bind this target was never outstanding work, so there is nothing to
 * accept, fix or dismiss.
 */
function bindingFindingIds(audit: AuditResult): string[] {
  return audit.frameworks
    .filter((framework) => framework.binding)
    .flatMap((framework) => framework.findings.map((finding) => finding.id));
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/* ------------------------------------------------------------- share links
 *
 * A share link is the operator handing one audit to one reader: a random
 * token, revocable, carrying nothing the report does not already carry. The
 * store mirrors the schedule persistence deliberately — a pointer the
 * operator controls is the same kind of fact whether it fires a crawl or
 * opens a report, and the two would drift if only one were durable.
 */
const sharesFile = join(
  dirname(process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits")),
  "shares.json",
);
/**
 * A link now carries the day it stops working.
 *
 * Revocable but not expiring was the old shape, and it is the shape of a link
 * that outlives the engagement: mailed to a client, forwarded twice, still
 * opening a dossier two years later. `SHARE_TTL_DAYS` is the lifetime; ninety
 * is long enough for any review cycle and shorter than the retention the
 * privacy page states. Links created before this field existed get the same
 * ninety days counted from their creation, so the change does not silently
 * expire the links already in customers' inboxes the moment it ships.
 */
const shareTtlDays = Number.parseInt(process.env.SHARE_TTL_DAYS ?? "", 10);
const shareLifetime =
  Number.isFinite(shareTtlDays) && shareTtlDays > 0
    ? shareTtlDays
    : DEFAULT_SHARE_TTL_DAYS;
interface SharePassword {
  salt: string;
  hash: string;
}

interface ShareRow {
  auditId: string;
  createdAt: string;
  expiresAt: string;
  password: SharePassword | null;
  allowDownload: boolean;
  watermark: string | null;
}

const shares = new Map<string, ShareRow>();
/** Public-safe reason when the share list could not be loaded or saved. */
let shareStoreError: string | null = null;

function hashSharePassword(password: string): SharePassword {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return { salt, hash };
}

function passwordMatches(row: ShareRow, presented: unknown): boolean {
  if (!row.password) return true;
  if (typeof presented !== "string" || !presented) return false;
  try {
    const expected = Buffer.from(row.password.hash, "hex");
    const actual = scryptSync(presented, row.password.salt, 32);
    return (
      expected.length === actual.length && timingSafeEqual(expected, actual)
    );
  } catch {
    return false;
  }
}

function sharePasswordFrom(req: Request): string | undefined {
  const header = req.headers["x-share-password"];
  if (typeof header === "string") return header;
  if (Array.isArray(header)) return header[0];
  if (typeof req.query?.password === "string") return req.query.password;
  return undefined;
}

function persistShares(): boolean {
  if (process.env.SA_PERSIST === "0") return true;
  try {
    mkdirSync(dirname(sharesFile), { recursive: true });
    const temp = `${sharesFile}.tmp`;
    writeFileSync(temp, JSON.stringify({ shares: [...shares] }, null, 2));
    renameSync(temp, sharesFile); // a half-written link list loads as none
    shareStoreError = null;
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    shareStoreError = "shares.json could not be saved";
    console.error(`[shares] could not save ${sharesFile}: ${reason}`);
    return false;
  }
}

function loadShares(): void {
  if (process.env.SA_PERSIST === "0") return;
  let raw: string;
  try {
    raw = readFileSync(sharesFile, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    const reason = error instanceof Error ? error.message : String(error);
    shareStoreError = "shares.json could not be read";
    console.error(`[shares] could not read ${sharesFile}: ${reason}`);
    return;
  }
  let parsed: { shares?: unknown };
  try {
    parsed = JSON.parse(raw) as { shares?: unknown };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    shareStoreError = "shares.json is corrupt";
    console.error(
      `[shares] ${sharesFile} is corrupt; no share links were loaded: ${reason}`,
    );
    return;
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.shares)) {
    shareStoreError = "shares.json has an invalid shape";
    console.error(
      `[shares] ${sharesFile} has an invalid shape; no share links were loaded`,
    );
    return;
  }
  for (const entry of parsed.shares) {
    const [token, row] = entry as [
      string,
      {
        auditId?: unknown;
        createdAt?: unknown;
        expiresAt?: unknown;
        password?: unknown;
        allowDownload?: unknown;
        watermark?: unknown;
      },
    ];
    if (
      typeof token === "string" &&
      (readReportKey(token) !== null || isLegacyShareToken(token)) &&
      row &&
      typeof row.auditId === "string" &&
      typeof row.createdAt === "string"
    ) {
      const rawPassword = row.password as Record<string, unknown> | undefined;
      const password =
        rawPassword &&
        typeof rawPassword.salt === "string" &&
        typeof rawPassword.hash === "string"
          ? { salt: rawPassword.salt, hash: rawPassword.hash }
          : null;
      shares.set(token, {
        auditId: row.auditId,
        createdAt: row.createdAt,
        expiresAt:
          typeof row.expiresAt === "string"
            ? row.expiresAt
            : shareExpiry(row.createdAt, shareLifetime),
        password,
        allowDownload: row.allowDownload !== false,
        watermark:
          typeof row.watermark === "string" && row.watermark.trim()
            ? row.watermark.trim()
            : null,
      });
    }
  }
}

loadShares();

/**
 * How many live links one host keeps.
 *
 * A link is a pointer to a record that already exists, and five hundred of them
 * is a list nobody is reading while every one is still a door. Past its day a
 * link answers 410 and can never answer anything else, so it is removed rather
 * than remembered: the file used to grow by one entry per link for the life of
 * the deployment.
 */
const MAX_SHARES = 500;

function pruneShares(): void {
  let removed = 0;
  for (const [token, row] of shares) {
    if (shareExpired(row.expiresAt)) {
      shares.delete(token);
      removed += 1;
    }
  }
  if (shares.size > MAX_SHARES) {
    const oldest = [...shares].sort((a, b) =>
      a[1].createdAt.localeCompare(b[1].createdAt),
    );
    for (const [token] of oldest.slice(0, shares.size - MAX_SHARES)) {
      shares.delete(token);
      removed += 1;
    }
  }
  if (removed > 0) persistShares();
}

/** Every link this host holds, dropped. Used by the store wipe, which leaves no
 *  record for a link to open. */
function revokeAllShares(): number {
  const count = shares.size;
  if (count === 0) return 0;
  shares.clear();
  persistShares();
  return count;
}

pruneShares();

/**
 * The customer's copy of the result.
 *
 * Deliberately short, and deliberately includes what the audit did not do.
 * The dossier states its limits at length; a mail that mentions only the
 * score would set the reader up to over-read it, and the report would then
 * be correcting its own cover letter. The limits are one sentence here and a
 * full section in the attachment, which is where a customer will look when
 * they start to wonder what the number means.
 */
function deliveryBody(
  hostname: string,
  score: number,
  verdict: string,
): string {
  return [
    "Your website audit is finished.",
    "",
    `  Website:  ${hostname}`,
    `  Score:    ${score} / 100`,
    `  Verdict:  ${verdict.toUpperCase()}`,
    "",
    "The dossier is attached as a PDF. Every finding in it carries the",
    "observation it rests on, so a qualified reviewer can confirm or",
    "reject each one rather than taking it on trust.",
    "",
    "It reads your public pages only. Anything behind a login, and",
    "anything that appears only after someone interacts, is not",
    "observed — the report says so in its own limits section rather",
    "than leaving it to be inferred.",
    "",
    "— AuditForWhat",
  ].join("\n");
}

/**
 * The verbs a browser is told it may use across origins.
 *
 * This list is a second route table, and the two drift: an endpoint using a
 * verb no route had used before answers every same-origin test and every curl,
 * then fails in a browser after a preflight that never named it. PUT was in
 * exactly that state — registered for the triage endpoint, absent here — so the
 * list is exported and a test holds it against what the routes actually
 * register rather than against itself.
 */
export const CORS_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
];

/**
 * Read the requested jurisdiction off a request body.
 *
 * `auto`, `null`, an empty string and an absent key all mean "no declaration".
 * Anything else must be a region the matrix knows, because a typo that fell
 * back to the hosting region would produce a plausible report for the wrong
 * jurisdiction and no error to notice it by.
 */
export function parseRequestedRegion(value: unknown): {
  region: Region | null;
  error?: string;
} {
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    value === "auto"
  ) {
    return { region: null };
  }
  if (!isDeclarableRegion(value)) {
    return {
      region: null,
      error: `"${String(value)}" is not a jurisdiction this auditor assesses.`,
    };
  }
  return { region: value };
}

export interface AppDeps {
  /** Test seam: the real orchestrator in production, a controllable run in tests. */
  runAudit?: typeof runAudit;
}

export function buildApp(deps: AppDeps = {}): express.Express {
  const runAuditFor = deps.runAudit ?? runAudit;
  const app = express();
  app.disable("x-powered-by");

  /**
   * CORS: an allowlist, not a mirror.
   *
   * `origin: true` reflected whatever the caller sent, so any page the
   * operator visited could read every stored audit, start crawls from this
   * host, and — with a DELETE — wipe the store. A page in another tab is not a
   * hypothetical attacker: it is the ordinary way a browser is used. The
   * allowlist is `ALLOWED_ORIGINS`, defaulting to the dev server's own origin;
   * a request with no Origin at all is a same-origin fetch, curl or a native
   * client, and those are not subject to CORS in the first place.
   *
   * A refused origin gets no `Access-Control-Allow-Origin` header rather than
   * an error, which is what makes the browser block the read while the request
   * itself stays visible in the logs.
   */
  const allowedOrigins = new Set(config.server.allowedOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        callback(null, allowedOrigins.has(origin.replace(/\/$/, "")));
      },
      methods: CORS_METHODS,
      allowedHeaders: [
        "content-type",
        "authorization",
        "accept-language",
        "x-share-password",
      ],
      exposedHeaders: ["content-disposition", "retry-after"],
      maxAge: 600,
    }),
  );

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    /*
     * Nothing this API answers is cacheable unless the route says otherwise.
     *
     * Most of these responses are one customer's dossier or one customer's
     * store, reached with a bearer token, and a response that is merely
     * "not obviously cacheable" is stored by a shared proxy more often than
     * anyone expects — including the ones operators put in front of a tunnel.
     * `private, no-store` is the correct default, and the three routes that
     * want the opposite (the knowledge tables, the change stream, the static
     * bundle) set their own header afterwards.
     */
    if (req.path === "/api" || req.path.startsWith("/api/")) {
      res.setHeader("Cache-Control", "private, no-store");
    }
    next();
  });

  /**
   * Who may call this.
   *
   * Registered before the body parsers on purpose: an unauthenticated caller
   * should not be able to make this process allocate a 12mb buffer, let alone
   * start a crawl. Health, a share link and the public integrity check stay
   * open — that is what they are for — and everything else wants the operator
   * token when one is configured.
   */
  app.use(requireOperator);

  const auditLimiter = createRateLimiter({
    name: "audits",
    max: config.server.rateLimit.audits,
  });
  const deliverLimiter = createRateLimiter({
    name: "deliver",
    max: config.server.rateLimit.deliver,
  });
  const downloadLimiter = createRateLimiter({
    name: "downloads",
    max: config.server.rateLimit.downloads,
  });
  const writeLimiter = createRateLimiter({
    name: "writes",
    max: config.server.rateLimit.writes,
  });
  /* The two routes a stranger legitimately reaches — a forwarded report and the
     integrity check printed on it — share one budget per caller. A reader
     refreshing a dossier never notices it; a script trying identifiers in
     sequence runs out of them. */
  const reportReadLimiter = createRateLimiter({
    name: "report-reads",
    max: config.server.rateLimit.reportReads,
  });
  /* The free check is the one route an anonymous caller may use to make this
     process reach out to a third party, so it is the one that most needs a
     ceiling. Six a minute is enough for a person who mistypes their own
     hostname twice and useless to anything scripted. */
  const precheckLimiter = createRateLimiter({
    name: "precheck",
    max: config.server.rateLimit.precheck,
  });
  /* The public demo's scan: the one open route that runs a crawl. A paid audit
     is bounded by the operator token; this one has nothing in front of it, so
     the ceiling is per caller and over a longer window than the free check —
     one audit is dozens of requests, and three of them in ten minutes is a
     visitor being curious rather than a crawl farm. */
  const demoAuditLimiter = createRateLimiter({
    name: "demo-audits",
    max: config.server.rateLimit.demoAudits,
    windowMs: 10 * 60_000,
  });
  const demoEmailLimiter = createRateLimiter({
    name: "demo-emails",
    max: 3,
    windowMs: 10 * 60_000,
  });
  /* Finished demo records, kept in memory for a short window so a visitor whose
     stream detached can collect the result by the unguessable id of that run.
     Nothing else is readable without the operator token. The registry prunes
     expired ids on lookup, on insert and on a periodic sweep. */
  const demoResults = new DemoResultRegistry();
  demoResults.startSweeping();
  /** Running streams by pre-minted id, so Stop cancels the server-side work. */
  const activeOperatorAudits = new Map<string, AbortController>();
  const activeDemoAudits = new Map<string, AbortController>();
  /* Checkout is open by necessity — a customer has no token — so the only
     thing between this process and a Stripe session farm is this ceiling. */
  const checkoutLimiter = createRateLimiter({
    name: "checkout",
    max: config.server.rateLimit.checkout,
  });
  /* The funnel counter is a disk write on every page view, and it is open. The
     ceiling is what keeps a crawler from turning the page's own analytics into
     a write loop; a person reading the page, even in twenty tabs, stays inside
     it. */
  const funnelLimiter = createRateLimiter({
    name: "funnel",
    max: config.server.rateLimit.funnel,
  });

  /**
   * Global JSON body, except for the download endpoint.
   *
   * This is not tidiness. Express runs middleware in order, so a global
   * `express.json` parses every request body before the route ever sees it —
   * including the download endpoint, which needs those bytes untouched. Left
   * as it was, `Buffer.isBuffer(req.body)` was false there for every request
   * and the endpoint answered 400, which the client could only read as "the
   * server refused the file" and fall back to a blob download that does not
   * itself work. Skipping the one path that carries binary is what makes the
   * rest of the ordering safe.
   */
  app.use((req, res, next) => {
    if (req.path === "/api/download") {
      next();
      return;
    }
    /* An import is a whole store on the wire, so it is read as a stream and
       never buffered: a parser with a limit would either refuse a real backup
       or hold it all in memory, and this route does neither. It caps its own
       bytes while reading. */
    if (req.path === "/api/audits/import") {
      next();
      return;
    }
    /* The delivery endpoint carries the finished dossier, which is orders of
       magnitude past the 256kb the rest of this API should accept. A single
       global limit sized for {site, email} would answer 413 to the only
       request here that contains real bytes — and the client would read a
       413 as "the server refused the mail", which is the opposite of what
       happened. Scoped to its own path so nothing else inherits the room. */
    if (req.path === "/api/deliver") {
      express.json({ limit: config.server.bodyLimit })(req, res, next);
      return;
    }
    /* Stripe signs the bytes it sends, so a parsed body can never reproduce
       what the signature was computed over. Kept raw — a Buffer — for the one
       route that verifies it. */
    if (req.path === "/api/webhook") {
      express.raw({ type: "application/json", limit: "1mb" })(req, res, next);
      return;
    }
    express.json({ limit: "256kb" })(req, res, next);
  });

  /**
   * The download endpoint's own body handling.
   *
   * Two accepted shapes, chosen by what the client can actually send. A form
   * POST is what a browser treats as a download, so that is the shape the
   * primary client uses; its payload is base64 in a single field. A raw body
   * is accepted too, because it is the smaller request and a fetch caller
   * (a script, a test) has no reason to pay the 33% base64 tax.
   */
  app.post("/api/download", (req, res, next) => {
    const contentType = String(req.headers["content-type"] ?? "");

    if (contentType.startsWith("application/x-www-form-urlencoded")) {
      // The base64 form inflates the payload by a third, so the limit is sized
      // for the decoded file rather than for what is on the wire.
      express.urlencoded({
        limit: config.server.bodyLimit,
        extended: false,
      })(req, res, (err) => (err ? next(err) : next()));
      return;
    }

    express.raw({ limit: config.server.bodyLimit, type: () => true })(
      req,
      res,
      (err) => (err ? next(err) : next()),
    );
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      version: config.version,
      /* Which control table decided the audits this host serves. A deploy that
         did not move this hash did not change a verdict, and a reader comparing
         two dossiers can tell a rule change from a fix. */
      rules: RULES_VERSION,
      // What an operator needs to answer "why was that refused": is a token
      // required, is the queue backed up, and how much is stored.
      auth: { required: tokenConfigured() },
      queue: auditQueue.snapshot,
      store: storeStats(),
      shares: {
        persisted: persistenceEnabled(),
        loaded: shares.size,
        error: shareStoreError,
      },
      /* The credit ledger's size and how often its cap has had to delete a
         spend. A ledger at its ceiling is not broken, but it is the moment the
         history it holds stops being complete, and the operator should be able
         to see that before a buyer asks why an old line is gone. */
      credits: creditLedgerStats(),
      /* Durable run status: what is running now and what a restart left
         unfinished. Counts only; the rows are on /api/audits/status. */
      runs: statusStats(),
      /* Whether this host can sign a dossier at all. A chain that verifies and a
         signature nobody can check are different promises, and this is the field
         that says which one a dossier from this host carries. */
      seal: {
        keyConfigured:
          config.ledger.operatorKey.trim() !== "" ||
          existsSync(config.ledger.keyFile),
      },
      engine: {
        analysis: "local heuristic rule engine",
        remote: false,
      },
      crawl: {
        maxPages: config.crawl.maxPages,
        sitemapPages: config.crawl.sitemapPages,
        maxDepth: config.crawl.maxDepth,
        userAgent: config.crawl.userAgent,
      },
      // Stated plainly: an operator looking at a low-coverage audit needs to
      // be able to tell "the target refused us" from "we had no browser".
      browserTransport: {
        enabled: config.crawl.browser,
        installed: findBrowser(),
      },
    });
  });

  /**
   * Prometheus text exposition for monitoring.
   *
   * Counts only: queue depth, store size, schedule count, run outcomes and
   * process memory. No target, no audit id and no customer field, so a scrape
   * does not need the operator token.
   */
  app.get("/api/metrics", (_req, res) => {
    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.send(renderMetrics({ demoResults: demoResults.size }));
  });

  /** Alert settings: webhook address, event switches and quiet hours. */
  app.get("/api/settings/alerts", (_req, res) => {
    res.json(publicAlertSettings());
  });

  app.put("/api/settings/alerts", writeLimiter, (req, res) => {
    try {
      res.json(updateAlertSettings(req.body));
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : "Alert settings could not be saved.",
      });
    }
  });

  app.post("/api/settings/alerts/test", writeLimiter, async (req, res) => {
    const override =
      req.body && Object.prototype.hasOwnProperty.call(req.body, "webhookUrl")
        ? req.body.webhookUrl
        : undefined;
    const outcome = await testAlertWebhook(override);
    if (!outcome.sent) {
      res.status(400).json({
        sent: false,
        error: outcome.reason ?? "The test alert was not sent.",
      });
      return;
    }
    res.json({ sent: true, reason: null });
  });

  /** Portfolio summary across every watched target. */
  app.get("/api/portfolio", (_req, res) => {
    res.json(portfolioSummary());
  });

  /**
   * The engine's classification tables, read-only and open.
   *
   * Every audit says a request was "Meta Pixel, US"; these are the tables that
   * decided it, served as data so a customer can reconcile our reading of their
   * cookie inventory against their CMP's list, and an engineer can diff the
   * vendor set against an allowlist in CI. No audit is read, no crawl starts and
   * nothing here is personal, so the operator token is not asked for: a table a
   * customer cannot fetch is a table they cannot verify.
   */
  const knowledgeTables = [
    {
      path: "/api/knowledge/trackers",
      csv: "/api/knowledge/trackers.csv",
      file: "auditforwhat-trackers.csv",
      rows: trackerKnowledge,
      csvBody: trackersCsv,
      key: "trackers" as const,
    },
    {
      path: "/api/knowledge/cookies",
      csv: "/api/knowledge/cookies.csv",
      file: "auditforwhat-cookies.csv",
      rows: cookieKnowledge,
      csvBody: cookiesCsv,
      key: "cookies" as const,
    },
  ];

  app.get("/api/knowledge", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(knowledgeIndex());
  });

  for (const table of knowledgeTables) {
    app.get(table.path, (_req, res) => {
      const items = table.rows();
      res.setHeader("Cache-Control", "public, max-age=300");
      res.json({ count: items.length, items });
    });
    app.get(table.csv, (_req, res) => {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${table.file}"`,
      );
      res.setHeader("Cache-Control", "public, max-age=300");
      res.send(table.csvBody());
    });
  }

  /**
   * The audit stream.
   *
   * EventSource cannot POST, and an audit request carries a body, so the
   * client reads the response as a stream rather than opening a named SSE
   * connection. The wire format is identical either way.
   */
  app.post("/api/audits", auditLimiter, async (req: Request, res: Response) => {
    const target = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    const operator =
      typeof req.body?.operator === "string"
        ? req.body.operator.trim().slice(0, 120)
        : null;
    if (!target) {
      res.status(400).json({ error: "A target URL is required." });
      return;
    }
    if (target.length > MAX_URL_LENGTH) {
      res.status(400).json({ error: "The target URL is too long." });
      return;
    }
    // Reject anything that is not obviously a host or an http(s) URL. The
    // crawler itself only speaks http and https, but failing here gives the
    // operator a readable message instead of a DNS error three phases later.
    if (
      !/^[a-z0-9][a-z0-9.-]*(:\d+)?([/?#].*)?$/i.test(target) &&
      !/^https?:\/\//i.test(target)
    ) {
      res
        .status(400)
        .json({ error: `"${target}" is not a valid host or URL.` });
      return;
    }

    /*
     * Whose documents this audit will produce.
     *
     * Refused rather than dropped when it is malformed: an audit that silently
     * filed under the engine's own name would publish a statement about the
     * wrong party, and the operator would only find out after sending it.
     */
    const parsedProvider = parseProvider(req.body?.provider);
    if (parsedProvider.error) {
      res.status(400).json({ error: parsedProvider.error });
      return;
    }
    const provider = parsedProvider.provider;

    /**
     * The jurisdiction the operator asked the report to be written against.
     *
     * Refused rather than ignored when it is a value this engine cannot
     * assess: silently falling back to the crawled hosting region would hand
     * the operator a report about a jurisdiction they did not ask for, and the
     * difference is invisible on the cover. `auto` and an absent field both
     * mean "decide from the crawl", which is what every older client sends.
     */
    const parsedRegion = parseRequestedRegion(req.body?.region);
    if (parsedRegion.error) {
      res.status(400).json({ error: parsedRegion.error });
      return;
    }
    const region = parsedRegion.region;

    /**
     * The sector the report is written for.
     *
     * Never a refusal, and deliberately unlike the region above: an unrecognised
     * jurisdiction changes what the report says and is worth refusing, while an
     * unrecognised sector only means the annexes are chosen by hand — and a
     * client that predates the field sends nothing at all. An id this shop does
     * not sell is dropped rather than stored, so the record cannot end up
     * claiming a sector nobody can write a report for.
     */
    const sector = isSector(req.body?.sector) ? req.body.sector : null;

    /*
     * Per-audit credentials for a staging site, a password-protected preview or
     * a login session captured from the operator's own browser.
     *
     * Never stored: they travel in an async context to the transport and are
     * gone when the run ends. The parser refuses the headers that change how a
     * request is routed rather than who is asking, and the target guard has
     * already run before any of this reaches a socket.
     */
    const parsedCredentials = parseCredentials(req.body?.credentials);
    if (parsedCredentials.error) {
      res.status(400).json({ error: parsedCredentials.error });
      return;
    }
    const credentials = parsedCredentials.credentials;

    /*
     * Whose read path this record belongs on.
     *
     * An operator assignment: the audit still runs under the operator token,
     * and the id only decides which client token can open the finished record.
     * A malformed value is refused rather than dropped, because a typo that
     * silently unfiled the dossier would be found by the client who cannot see
     * it, not by the person who typed it.
     */
    const assignedClient =
      typeof req.body?.client === "string" &&
      /^[A-Za-z0-9_-]{1,64}$/.test(req.body.client.trim())
        ? req.body.client.trim()
        : null;
    if (req.body?.client !== undefined && !assignedClient) {
      res.status(400).json({
        error:
          "`client` must be 1-64 characters of letters, digits, hyphens or underscores.",
      });
      return;
    }

    /**
     * Before any stream is opened: is this address something an audit may
     * read, and is there a slot to run it in?
     *
     * Both answers used to be "yes" unconditionally. A private address is
     * refused here so the caller gets a 400 naming the reason instead of a
     * report about this host's own services, and a full queue is refused with
     * the depth so the operator knows whether to wait or to come back.
     */
    const reachable = await inspectTarget(
      /^https?:\/\//i.test(target) ? target : `https://${target}`,
    );
    if (!reachable.allowed) {
      res.status(400).json({
        error: new BlockedTargetError(
          reachable.reason ?? "the target is not a public address",
        ).message,
        code: "private-target",
      });
      return;
    }
    if (!auditQueue.hasRoom()) {
      res.status(429).json({
        error:
          "Every audit slot is busy and the queue is full. Try again once a running audit finishes.",
        code: "queue-full",
        queue: auditQueue.snapshot,
      });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const controller = new AbortController();
    const auditId = `audit_${randomUUID()}`;
    activeOperatorAudits.set(auditId, controller);
    markRunning(auditId, target, "operator");
    const write = (event: AuditEvent) => {
      if (res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    // Sent before the queue is joined, so Stop can cancel a queued or running
    // audit from its very first moment.
    write({ type: "started", auditId });

    // Keep the connection visibly alive during the longer phases.
    const keepAlive = setInterval(() => {
      if (!res.writableEnded) res.write(`: keep-alive\n\n`);
    }, 12_000);

    /* The stream is a delivery channel, not the audit. At the ceiling the
       caller is detached; the audit keeps running and the client polls for the
       finished record by id. Stop is the explicit cancellation path. */
    const streamDeadline = setTimeout(() => {
      clearInterval(keepAlive);
      if (!res.writableEnded) res.end();
    }, config.queue.streamDeadlineMs);
    // A dropped connection ends the stream, never the audit behind it.
    res.on("close", () => {
      clearInterval(keepAlive);
      clearTimeout(streamDeadline);
    });

    try {
      /**
       * The crawl runs inside a slot, not on arrival.
       *
       * `AUDIT_CONCURRENCY` is the ceiling. A caller who has to wait is told
       * how many audits are ahead of it on its own stream, so a slow start is
       * visible as a queue rather than as a crawl that appears to hang — and a
       * caller that disconnects while waiting is pulled out of the line by the
       * abort signal instead of starting minutes later into a closed socket.
       */
      const result = await withAuditCredentials(credentials, () =>
        auditQueue.run(async (ticket) => {
          if (ticket.waited) {
            write({
              type: "log",
              level: "info",
              message: `Queued behind ${ticket.position} audit(s); ${auditQueue.snapshot.running} running, ${auditQueue.snapshot.queued} waiting.`,
              at: new Date().toISOString(),
            });
          }
          return runAuditFor({
            auditId,
            region,
            sector,
            url: target,
            operator,
            provider,
            clientId: assignedClient,
            emit: write,
            signal: controller.signal,
          });
        }, controller.signal),
      );
      // A cancelled run is not a result: no record is saved for a Stop.
      if (controller.signal.aborted) {
        clearInterval(keepAlive);
        clearTimeout(streamDeadline);
        if (!res.writableEnded) res.end();
        return;
      }
      // Read the predecessor before the new record joins the store: after the
      // save, "the audit before this one" would have to exclude itself by id,
      // which works today and breaks the day two audits share an id.
      const previous = previousAudit(result);
      saveAudit(result);
      markDone(result.id);
      // Fire and forget. The notification is a courtesy to the operator, not a
      // step of the audit: the record is saved, the stream is about to close,
      // and a webhook that is down must not turn a finished audit into a failed
      // one.
      /* Awaited rather than fired and forgotten: the line that says the
         notification went out is written on this stream, and a stream that has
         already ended cannot carry it — so the operator never saw the one
         confirmation the feature produces. The call has its own ceiling
         (ALERT_TIMEOUT_SECONDS), so a dead webhook delays the close by that and
         not by the network's idea of forever. */
      const notified = await notifyDrift(result, previous);
      if (notified.sent) {
        write({
          type: "log",
          level: "info",
          message: `Change notification sent to the configured webhook.`,
          at: new Date().toISOString(),
        });
      }
      clearInterval(keepAlive);
      clearTimeout(streamDeadline);
      res.end();
    } catch (err) {
      clearInterval(keepAlive);
      clearTimeout(streamDeadline);
      const cancelled =
        controller.signal.aborted ||
        (err instanceof Error && err.name === "AbortError");
      const message = err instanceof Error ? err.message : String(err);
      if (cancelled) markCancelled(auditId);
      else markFailed(auditId, message);
      if (!res.writableEnded) {
        if (
          !cancelled &&
          message !== "invalid-url" &&
          message !== "no-response" &&
          message !== "private-target"
        ) {
          write({
            type: "failed",
            message: `The audit engine stopped: ${message}`,
          });
        }
        res.end();
      }
    } finally {
      activeOperatorAudits.delete(auditId);
    }
  });

  /**
   * Stop a running operator audit. The token guards the route and the audit id
   * names the one run to abort; the route ends without saving a record.
   */
  app.post("/api/audits/:id/cancel", writeLimiter, (req, res) => {
    const id = req.params.id ?? "";
    const controller = activeOperatorAudits.get(id);
    if (!controller) {
      res.status(404).json({ error: "No running audit with that id." });
      return;
    }
    controller.abort();
    activeOperatorAudits.delete(id);
    markCancelled(id);
    res.json({ cancelled: true });
  });

  /**
   * The order endpoints, on the engine rather than on a second host.
   *
   * They were written for a serverless deployment (`api/`), and for a while the
   * published bundle pointed at that host. When the engine's address became the
   * one the sales page is built with, the buy button started answering 401 here
   * — the global operator guard rejected a customer — so the primary call to
   * action on a page that sells an audit could not take money.
   *
   * Mounting the same handlers instead of reimplementing them keeps one
   * implementation of the price, the metadata and the webhook signature. They
   * still need STRIPE_SECRET_KEY and SITE_BASE in this process's environment;
   * without them the answer is a 500 that names the missing variable, which is
   * the truth, rather than a 401 that blames the customer.
   */
  app.post("/api/checkout", checkoutLimiter, (req, res, next) => {
    Promise.resolve(checkoutHandler(req, res)).catch(next);
  });

  app.post("/api/webhook", (req, res, next) => {
    Promise.resolve(webhookHandler(req, res)).catch(next);
  });

  /**
   * The free check the sales page offers, before the order form.
   *
   * Open, so it is rate-limited by address and refused for anything that is not
   * a public target — the same two gates the paid audit passes through, in the
   * same order, because a free endpoint that fetches whatever it is told is an
   * SSRF with a marketing budget.
   */
  app.post("/api/precheck", precheckLimiter, async (req, res) => {
    const raw = typeof req.body?.site === "string" ? req.body.site.trim() : "";
    if (!raw || raw.length > MAX_URL_LENGTH) {
      res.status(400).json({ error: "A website address is required." });
      return;
    }
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const reachable = await inspectTarget(url);
    if (!reachable.allowed) {
      res.status(400).json({
        error: new BlockedTargetError(
          reachable.reason ?? "the target is not a public address",
        ).message,
        code: "private-target",
      });
      return;
    }
    try {
      res.json(await runPrecheck(url));
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error ? error.message : "The site did not answer.",
      });
    }
  });

  /**
   * How many demo runs this caller has left in the current window.
   *
   * The demo screen shows the ceiling before a visitor spends a run on it, so
   * a 429 is not the first time they learn there was a limit.
   */
  app.get("/api/demo/quota", (req, res) => {
    const quota = demoAuditLimiter.peek(req);
    res.json({
      limit: quota.limit,
      remaining: quota.remaining,
      resetAt: new Date(quota.resetAt).toISOString(),
      windowSeconds: Math.round(quota.windowMs / 1000),
    });
  });

  /**
   * Stop a running demo audit. The random id from the `started` frame is the
   * capability, and the work stops on the server instead of only on screen.
   */
  app.post("/api/demo/audits/:id/cancel", reportReadLimiter, (req, res) => {
    const id = req.params.id ?? "";
    const controller = activeDemoAudits.get(id);
    if (!controller) {
      res.status(404).json({ error: "That demo audit is not running." });
      return;
    }
    controller.abort();
    activeDemoAudits.delete(id);
    markCancelled(id);
    res.json({ cancelled: true });
  });

  /**
   * The finished record of a demo run just made, addressed by its random id.
   * Open so a demo visitor whose stream detached can still receive the report;
   * bounded by the in-memory id set, a 30-minute TTL and the report limiter.
   */
  app.get("/api/demo/audits/:id", reportReadLimiter, (req, res) => {
    const id = req.params.id ?? "";
    if (!demoResults.has(id)) {
      res.status(404).json({ error: "That demo audit is not available." });
      return;
    }
    const record = getAudit(id);
    if (!record) {
      res.status(404).json({ error: "That demo audit is not ready." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(record);
  });

  /** Mail a demo visitor the short summary of the run they just watched. */
  app.post("/api/demo/audits/:id/email", demoEmailLimiter, async (req, res) => {
    const id = req.params.id ?? "";
    if (!demoResults.has(id)) {
      res.status(404).json({ error: "That demo audit is not available." });
      return;
    }
    const record = getAudit(id);
    if (!record) {
      res.status(404).json({ error: "That demo audit is not ready." });
      return;
    }
    const email =
      typeof req.body?.email === "string" ? req.body.email.trim() : "";
    if (!validEmail(email)) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    const outcome = await sendEmailSummary(record, email);
    if (!outcome.sent) {
      res
        .status(outcome.reason?.includes("not configured") ? 400 : 502)
        .json({ error: outcome.reason ?? "The summary was not sent." });
      return;
    }
    res.json({ sent: true, destination: email });
  });

  /**
   * The public demo's audit: the product's real pipeline, unauthenticated.
   *
   * The published `/demo/` is the sales surface, and it used to answer a
   * visitor who typed a target with "this deployment is a preview with no audit
   * service attached" — a demo that demonstrated the sample and nothing else.
   * This is what changes that, and it changes it narrowly: one target, a page
   * budget of `DEMO_AUDIT_MAX_PAGES` (three by default), no sitemap, no
   * operator field, no change notification, and a per-caller ceiling. The rest
   * is the same orchestrator that runs a paid audit, so what a visitor watches
   * is what a customer buys rather than a second, prettier code path.
   *
   * The record is saved like any other — the dossier handed to the visitor has
   * to be a real one — but reads stay behind the operator token, so a visitor
   * cannot list the store back. The stream they watched is the copy they get.
   */
  app.post("/api/demo/audits", demoAuditLimiter, async (req, res) => {
    const target = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!target) {
      res.status(400).json({ error: "A target URL is required." });
      return;
    }
    if (target.length > MAX_URL_LENGTH) {
      res.status(400).json({ error: "The target URL is too long." });
      return;
    }
    // The same shape check the operator's route makes, for the same reason: a
    // readable refusal now instead of a DNS error three phases later.
    if (
      !/^[a-z0-9][a-z0-9.-]*(:\d+)?([/?#].*)?$/i.test(target) &&
      !/^https?:\/\//i.test(target)
    ) {
      res
        .status(400)
        .json({ error: `"${target}" is not a valid host or URL.` });
      return;
    }
    const url = /^https?:\/\//i.test(target) ? target : `https://${target}`;
    const reachable = await inspectTarget(url);
    if (!reachable.allowed) {
      res.status(400).json({
        error: new BlockedTargetError(
          reachable.reason ?? "the target is not a public address",
        ).message,
        code: "private-target",
      });
      return;
    }
    if (!auditQueue.hasRoom()) {
      res.status(429).json({
        error:
          "Every audit slot is busy and the queue is full. Try again once a running audit finishes.",
        code: "queue-full",
        queue: auditQueue.snapshot,
      });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const controller = new AbortController();
    const auditId = `audit_${randomUUID()}`;
    activeDemoAudits.set(auditId, controller);
    markRunning(auditId, url, "demo");
    const write = (event: AuditEvent) => {
      if (res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    write({ type: "started", auditId });
    const keepAlive = setInterval(() => {
      if (!res.writableEnded) res.write(`: keep-alive\n\n`);
    }, 12_000);
    /* The stream is a delivery channel, not the audit. At the ceiling the
       caller is detached; the audit keeps running and the client polls for the
       finished record by id. Stop is the explicit cancellation path. */
    const streamDeadline = setTimeout(() => {
      clearInterval(keepAlive);
      if (!res.writableEnded) res.end();
    }, config.queue.streamDeadlineMs);
    res.on("close", () => {
      clearInterval(keepAlive);
      clearTimeout(streamDeadline);
    });

    try {
      const result = await auditQueue.run(async (ticket) => {
        if (ticket.waited) {
          write({
            type: "log",
            level: "info",
            message: `Queued behind ${ticket.position} audit(s); ${auditQueue.snapshot.running} running, ${auditQueue.snapshot.queued} waiting.`,
            at: new Date().toISOString(),
          });
        }
        return runAuditFor({
          auditId,
          url,
          operator: null,
          provider: null,
          region: null,
          sector: null,
          maxPages: config.crawl.demoMaxPages,
          emit: write,
          signal: controller.signal,
        });
      }, controller.signal);
      // A cancelled run is not a result: no record is saved for a Stop.
      if (controller.signal.aborted) {
        clearInterval(keepAlive);
        clearTimeout(streamDeadline);
        if (!res.writableEnded) res.end();
        return;
      }
      saveAudit(result);
      markDone(result.id);
      demoResults.set(result.id);
      clearInterval(keepAlive);
      clearTimeout(streamDeadline);
      res.end();
    } catch (err) {
      clearInterval(keepAlive);
      clearTimeout(streamDeadline);
      const cancelled =
        controller.signal.aborted ||
        (err instanceof Error && err.name === "AbortError");
      const message = err instanceof Error ? err.message : String(err);
      if (cancelled) markCancelled(auditId);
      else markFailed(auditId, message);
      if (!res.writableEnded) {
        if (
          !cancelled &&
          message !== "invalid-url" &&
          message !== "no-response" &&
          message !== "private-target"
        ) {
          write({
            type: "failed",
            message: `The audit engine stopped: ${message}`,
          });
        }
        res.end();
      }
    } finally {
      activeDemoAudits.delete(auditId);
    }
  });

  /**
   * The same check, as a one-page PDF, for an address.
   *
   * The free check answered a visitor and forgot them: a stranger learned
   * something real about their site and left no way to be written to. This
   * endpoint is the same measurement with a destination attached — the visitor
   * gets a document they can forward internally, and the operator gets the
   * address that asked.
   *
   * Why the PDF is built here rather than in the browser: it is the operator's
   * document, on the operator's letterhead, and a client-side builder is a
   * builder an agency can edit before sending it on. It also means the only copy
   * that exists is the one the engine produced.
   */
  app.post("/api/precheck/report", precheckLimiter, async (req, res) => {
    const raw = typeof req.body?.site === "string" ? req.body.site.trim() : "";
    const email =
      typeof req.body?.email === "string" ? req.body.email.trim() : "";
    const locale =
      typeof req.body?.locale === "string" ? req.body.locale.slice(0, 5) : "en";

    if (!raw || raw.length > MAX_URL_LENGTH) {
      res.status(400).json({ error: "A website address is required." });
      return;
    }
    if (!validEmail(email)) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }

    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const reachable = await inspectTarget(url);
    if (!reachable.allowed) {
      res.status(400).json({
        error: new BlockedTargetError(
          reachable.reason ?? "the target is not a public address",
        ).message,
        code: "private-target",
      });
      return;
    }

    let report;
    try {
      report = await runPrecheck(url);
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error ? error.message : "The site did not answer.",
      });
      return;
    }

    /* Recorded before the file is drawn, and recorded best-effort: the visitor
       asked for a report, and a read-only data directory must not take it away
       from them after the measurement already happened. */
    recordLead({
      at: new Date().toISOString(),
      email,
      host: report.host,
      url: report.url,
      locale,
      passed: report.checks.filter((check) => check.ok).length,
      total: report.checks.length,
    });

    const { bytes, filename } = buildPreReport(report, locale);
    res.setHeader("content-type", "application/pdf");
    res.setHeader("content-disposition", `attachment; filename="${filename}"`);
    res.setHeader("content-length", String(bytes.byteLength));
    res.setHeader("cache-control", "no-store");
    res.end(Buffer.from(bytes));
  });

  /**
   * What the last dossiers scored, as counts.
   *
   * Public and cacheable for five minutes: it is the sales page's only proof
   * that is not a sentence somebody wrote, and it contains nothing that could
   * be turned back into a customer — no target, no id, no date.
   */
  app.get("/api/stats/distribution", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(scoreDistribution());
  });

  /**
   * The sales page's case cards, from real dossiers.
   *
   * Public for the same reason the distribution is: it is proof the operator
   * already owns, it contains no target, id or date, and a page that argues
   * about compliance should be able to show its work without an account.
   */
  app.get("/api/stats/cases", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ cases: liveCaseStudies(3) });
  });

  /**
   * Who asked for the free report.
   *
   * Operator only, because it is a list of addresses. There is deliberately no
   * delete and no export here: a lead is not customer evidence, and the page
   * that collects it promises what happens to it, which is a retention decision
   * rather than an endpoint.
   */
  app.get("/api/leads", (_req, res) => {
    res.json({ count: countLeads(), leads: listLeads(50) });
  });

  /**
   * What the operator is being paid for.
   *
   * Stripe owns the money; this is the local view the console reads so it can
   * answer "which sites am I watching this month" without a second dashboard.
   * Cancelling here is a local correction, not a refund — the label in the
   * console says so, because a button that looks like it stops billing and does
   * not is the worst kind of button.
   */
  app.get("/api/subscriptions", (_req, res) => {
    const subscriptions = listSubscriptions();
    res.json({ count: subscriptions.length, subscriptions });
  });

  /**
   * The credit ledger, summed per address.
   *
   * One credit is one audit, so this answers "how many reports does this buyer
   * still have" without opening Stripe. The lines travel with the balances,
   * because a balance the console cannot check against its own history is a
   * number the operator has to take on trust.
   */
  app.get("/api/credits", (_req, res) => {
    const accounts = listCreditAccounts();
    res.json({
      accounts,
      entries: creditEntries(50),
      ledger: creditLedgerStats(),
    });
  });

  /**
   * The buyer who already has credits, and the way back to them.
   *
   * A pack is bought once and spent over months, so the address that paid is
   * the only identity this shop has. The code proves the mailbox; the token it
   * returns carries that proof for an hour; and every read below is scoped to
   * the address inside the token rather than to anything the caller sends.
   * That is the whole reason the code exists: an endpoint that took an address
   * and answered with a balance would let anyone type a stranger's address and
   * spend their audits.
   */
  const creditsAuthLimiter = createRateLimiter({
    name: "credits-auth",
    max: config.server.rateLimit.credits,
  });
  const creditsLimiter = createRateLimiter({
    name: "credits",
    max: config.server.rateLimit.creditOrders,
  });

  /** The address a buyer's own token names, or null when it names nothing. */
  function buyerFor(req: Request): string | null {
    const raw = String(req.headers.authorization ?? "").trim();
    const token = /^bearer\s+/i.test(raw) ? raw.replace(/^bearer\s+/i, "") : "";
    return token ? (readSession(token)?.email ?? null) : null;
  }

  /**
   * Tell the operator there is an audit to run, with everything the sale says.
   *
   * A credit order is a paid order: the money moved when the pack was bought.
   * The mail is therefore the work order, and a host with no mail key is a host
   * where this order would sit unseen — so the whole message goes to the log in
   * that case, which is where an operator looks when a customer writes.
   */
  async function notifyCreditOrder(order: {
    id: string;
    email: string;
    site: string;
    language: string;
    sector: string | null;
    region: string | null;
    at: string;
    left: number;
  }): Promise<boolean> {
    const body = [
      "A credit order has arrived — the pack was paid earlier, one credit is spent.",
      "",
      `Website to audit: ${order.site}`,
      `Report goes to:   ${order.email}`,
      `Report language:  ${reportLanguageName(
        isReportLanguage(order.language) ? order.language : "en",
      )} (${order.language})`,
      `Sector:           ${sectorName(order.sector)}`,
      `Jurisdiction:     ${order.region ?? "decided by the crawl"}`,
      `Approvals:        site approval, terms and immediate start recorded with this order`,
      `Credits left:     ${order.left}`,
      `When:             ${order.at}`,
      `Order:            ${order.id}`,
      "",
      "Run the audit and send the PDF to the address above within 24 hours.",
    ].join("\n");

    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      console.warn(
        `[credits] ${order.id} recorded but RESEND_API_KEY is unset, so nothing was mailed. The order:\n${body}`,
      );
      return false;
    }

    try {
      const outcome = await new Resend(apiKey).emails.send({
        from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
        to: orderInbox(),
        subject: `Credit order — ${new URL(order.site).hostname} — 1 audit`,
        text: body,
      });
      if (outcome.error) {
        console.error("[credits] order mail rejected", outcome.error);
        return false;
      }
      return true;
    } catch (error) {
      console.error("[credits] order mail failed", error);
      return false;
    }
  }

  /**
   * Ask for a sign-in code.
   *
   * The answer does not depend on whether the address has credits — the same
   * 202 for a buyer with four audits left and for an address that has never
   * been seen. Checking the ledger first is what keeps this from becoming a
   * free way to ask who bought what, and it also means no message is sent to
   * an address that has no account here.
   */
  app.post("/api/credits/request", creditsAuthLimiter, async (req, res) => {
    const email = validEmail(req.body?.email) ? req.body.email.trim() : "";
    if (!email) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    if (accountFor(email)) {
      const issued = issueCode(email);
      if (issued) await sendSignInCode(email, issued.code);
    }
    res.status(202).json({ sent: true });
  });

  /** Check the code, and trade it for a token that names the address. */
  app.post("/api/credits/session", creditsAuthLimiter, (req, res) => {
    const email = validEmail(req.body?.email) ? req.body.email.trim() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!email) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    const proved = verifyCode(email, code);
    if (!proved) {
      res.status(401).json({
        error: "That code is not valid any more. Ask for a new one.",
        code: "bad-code",
      });
      return;
    }
    const session = issueSession(proved);
    if (!session) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    const account = accountFor(proved);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      email: proved,
      token: session.token,
      expiresAt: new Date(session.expiresAt).toISOString(),
      balance: account?.balance ?? 0,
      purchased: account?.purchased ?? 0,
      spent: account?.spent ?? 0,
      /* The panel draws this list the moment the buyer is signed in. Answering
         with a balance and no lines left it empty until a reload asked /me. */
      entries: creditEntriesFor(proved, 200),
    });
  });

  /** The balance and the lines behind it, for the address the token names. */
  app.get("/api/credits/me", creditsLimiter, (req, res) => {
    const email = buyerFor(req);
    if (!email) {
      res.status(401).json({
        error: "Sign in again with a code from this address.",
        code: "unauthorized",
      });
      return;
    }
    const account = accountFor(email);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      email,
      balance: account?.balance ?? 0,
      purchased: account?.purchased ?? 0,
      spent: account?.spent ?? 0,
      entries: creditEntriesFor(email, 200),
    });
  });

  /**
   * Spend one credit on one audit.
   *
   * The approvals are required here for the same reason the checkout requires
   * them: the credit paid for an audit, not for the right to crawl any site
   * the holder names later. Nothing about the site is trusted from the buyer's
   * side beyond what they typed — the request is refused, not queued, when the
   * site is not a site or the balance is not there.
   *
   * The line is written before the mail is attempted and carries the order id,
   * so a retry of the same request cannot spend a second credit and a mail that
   * fails costs the operator a log line rather than the buyer an audit.
   */
  app.post("/api/credits/order", creditsLimiter, async (req, res) => {
    const email = buyerFor(req);
    if (!email) {
      res.status(401).json({
        error: "Sign in again with a code from this address.",
        code: "unauthorized",
      });
      return;
    }

    const site = normalizeSite(req.body?.site);
    if (!site) {
      res.status(400).json({ error: "Enter a valid website address." });
      return;
    }
    /* Same three approvals, same refusals as the checkout: they are the basis
       for crawling the site, and a credit does not arrive with one attached. */
    if (req.body?.consent !== true) {
      res.status(400).json({
        error: "The audit needs your approval before it can be ordered.",
      });
      return;
    }
    if (req.body?.terms !== true) {
      res.status(400).json({
        error:
          "The terms of service have to be accepted before the order can be placed.",
      });
      return;
    }
    if (req.body?.withdrawal !== true) {
      res.status(400).json({
        error:
          "The order needs your agreement that the audit starts immediately and that this ends the right of withdrawal.",
      });
      return;
    }

    const language = isReportLanguage(req.body?.language)
      ? req.body.language
      : "en";
    const sector = isSector(req.body?.sector) ? req.body.sector : null;
    const region = isDeclarableRegion(req.body?.region)
      ? req.body.region
      : null;

    /* A request that arrives twice must buy one audit.
     *
     * The caller names the order it is placing, and the line that name
     * produces is the idempotency key the ledger already keeps — so a double
     * click, a re-sent form or a fetch retried by the browser finds the first
     * attempt's line instead of spending a second credit. This used to mint a
     * fresh id on every delivery, which made the comment above the spend the
     * one thing in the file that was wrong about itself.
     *
     * The check comes before the balance check on purpose: a retry of an order
     * that spent the last credit must be answered with that order, not with
     * "no credits left". A key naming somebody else's line is ignored rather
     * than answered — this caller gets an order of its own. */
    const requestedKey =
      typeof req.body?.idempotencyKey === "string"
        ? req.body.idempotencyKey.trim()
        : "";
    const requestedId = /^[A-Za-z0-9_-]{8,64}$/.test(requestedKey)
      ? `credit_${requestedKey}`
      : "";
    const already = requestedId ? spendForSession(requestedId) : null;
    if (already && already.email === email) {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        order: {
          /* The id the first delivery answered with, not the ledger's own
             `session:<id>:spend` key: a caller holding the order id has to
             see the same one when it asks twice. */
          id: requestedId,
          site: already.site,
          language,
          sector,
          region,
          at: already.at,
        },
        balance: accountFor(email)?.balance ?? 0,
        notified: false,
        repeated: true,
      });
      return;
    }

    const account = accountFor(email);
    if (!account || account.balance < 1) {
      res.status(402).json({
        error:
          "This address has no credits left. Buy a pack and it appears here as soon as the payment clears.",
        code: "no-credits",
      });
      return;
    }

    const at = new Date().toISOString();
    const id = requestedId && !already ? requestedId : `credit_${randomUUID()}`;
    /* Refused rather than forced when the spend cannot be written: the balance
       is summed from these lines, so an order that exists without one would be
       an audit nobody paid for. */
    const spent = spendCredit({ sessionId: id, email, site });
    if (!spent) {
      res.status(402).json({
        error:
          "This address has no credits left. Buy a pack and it appears here as soon as the payment clears.",
        code: "no-credits",
      });
      return;
    }

    /* The dossier is printed weeks later, from a console that has never heard of
       this request — so the language the buyer chose is written against the
       site, exactly as the webhook does for a Stripe order. */
    recordOrderedLanguage({
      sessionId: id,
      target: site,
      email,
      language,
      orderedAt: at,
    });

    const left = accountFor(email)?.balance ?? 0;
    const notified = await notifyCreditOrder({
      id,
      email,
      site,
      language,
      sector,
      region,
      at,
      left,
    });

    res.status(201).json({
      order: { id, site, language, sector, region, at },
      balance: left,
      notified,
    });
  });

  /**
   * The language the newest paid order of one site asked for.
   *
   * The webhook writes it when the money moves; this is how the console learns
   * it when a dossier is opened, so the PDF it builds is the language the buyer
   * bought rather than the language the operator's interface happens to be in.
   * Operator-only by the global guard, and it carries no audit content — a site,
   * a language, an address and a date.
   *
   * `ordered: null` is a real answer: the site was never sold, or was sold
   * before the sales page asked, and both mean "print in the console's own".
   */
  app.get("/api/orders/language", (req, res) => {
    const site = typeof req.query.site === "string" ? req.query.site : "";
    if (!site.trim()) {
      res.status(400).json({ error: "A site is required." });
      return;
    }
    res.json({ ordered: orderedLanguageFor(site) });
  });

  /**
   * Order state the engine has to own.
   *
   * The order endpoints are written for a serverless host, where the facts a
   * webhook learns — a bought language, a paying subscription, the schedule a
   * monitoring plan arms — would otherwise be written into a temporary
   * directory nothing reads. This is the door `server/orderState.ts` forwards
   * them through when it runs somewhere that cannot keep them. Same module as a
   * local webhook: one implementation, two hosts.
   */
  app.post("/api/orders/state", writeLimiter, (req, res) => {
    const state = parseOrderState(req.body);
    if (!state) {
      res.status(400).json({
        error: "That is not an order state this engine knows how to apply.",
      });
      return;
    }
    applyOrderStateLocally(state);
    res.json({ applied: true, kind: state.kind });
  });

  app.delete("/api/subscriptions/:id", writeLimiter, (req, res) => {
    const updated = cancelSubscription(req.params.id ?? "");
    if (!updated) {
      res
        .status(404)
        .json({ error: "That subscription is not in this store." });
      return;
    }
    res.json({ subscription: updated });
  });

  /**
   * The page's own funnel: five event names, no identifier.
   *
   * 204 whatever happens, including an event that is not on the list — a
   * counter that can fail a page load is worse than no counter, and a rejected
   * name must not tell a caller which names exist.
   */
  app.post("/api/funnel", funnelLimiter, (req, res) => {
    recordFunnelEvent(req.body?.event);
    res.status(204).end();
  });

  app.get("/api/audits", (_req, res) => {
    res.json(listAudits());
  });

  /**
   * The whole store as one file, before it is emptied or moved.
   *
   * A store that can be wiped from one button needs a way to keep what is in
   * it, and the alternative — copying `data/audits` out of a container nobody
   * can shell into — is not a way. The file is the records themselves, sealed
   * as they were stored, so a later reader can verify a dossier against its
   * own ledger without this engine.
   *
   * Written record by record rather than assembled first: the store is bounded
   * at 500 audits and a full one is far more than a single Node string should
   * hold, so each record is serialised, flushed, and released. `count` comes
   * last for the same reason it can be trusted — it is the number of records
   * actually written, not the number the list promised.
   *
   * Registered before `/api/audits/:id` so "export" is not read as an id.
   */
  app.get("/api/audits/export", (_req, res) => {
    const summaries = listAudits();
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader(
      "content-disposition",
      `attachment; filename="auditforwhat-store-${day}.json"`,
    );
    res.setHeader("cache-control", "no-store");

    let closed = false;
    res.on("close", () => {
      closed = true;
    });

    res.write(
      `{"version":2,"exportedAt":${JSON.stringify(new Date().toISOString())},` +
        `"engine":${JSON.stringify(config.version)},"records":[`,
    );
    let written = 0;
    for (const summary of summaries) {
      if (closed) return; // the operator cancelled the download
      const record = getAudit(summary.id);
      // A record that left the store mid-export is simply not in the file; the
      // count at the end says how many were, so the file never overstates it.
      if (!record) continue;
      res.write(`${written === 0 ? "" : ","}${JSON.stringify(record)}`);
      written += 1;
    }
    /*
     * Then the pictures, in a list of their own.
     *
     * A record names its captures by filename; the bytes are files on this host.
     * An export that carried only the records therefore restored a dossier that
     * listed its exhibits and could not show them, which is exactly what a
     * restore is for. They are written after the records and not inside them,
     * because the record is sealed as stored and rewriting it to carry its own
     * images would put data in the file that the seal never covered.
     *
     * One picture at a time, base64, streamed — a full store's captures are
     * hundreds of megabytes and none of it needs to be in one string here.
     */
    res.write(`],"captures":[`);
    const filed = new Set<string>();
    let capturesWritten = 0;
    for (const summary of summaries) {
      if (closed) return;
      const record = getAudit(summary.id);
      if (!record) continue;
      for (const page of record.crawl?.pages ?? []) {
        for (const capture of capturesOf(page)) {
          const key = `${record.id}/${capture.file}`;
          if (filed.has(key)) continue;
          filed.add(key);
          const bytes = readScreenshot(record.id, capture.file);
          // A record can name a picture the disk no longer has — a restore from
          // an older backup leaves exactly that. It is left out rather than
          // exported as an empty entry, and `captureCount` says how many were.
          if (!bytes) continue;
          res.write(
            `${capturesWritten === 0 ? "" : ","}{"audit":${JSON.stringify(record.id)},` +
              `"file":${JSON.stringify(capture.file)},"sha256":"${sha256(bytes)}",` +
              `"data":"${bytes.toString("base64")}"}`,
          );
          capturesWritten += 1;
        }
      }
    }
    res.end(`],"count":${written},"captureCount":${capturesWritten}}`);
  });

  /**
   * Take the store's own copy now.
   *
   * The timer in `backupSchedule` calls the same function; this route exists so
   * an operator can take one before a migration, and so a deployment can prove
   * the schedule works without waiting a day for it. The copy is verified before
   * it is reported as good, and the problems are in the reply.
   */
  app.post("/api/backup", writeLimiter, async (_req, res) => {
    try {
      const result = await writeBackup();
      res.json(result);
    } catch (error) {
      res.status(503).json({
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  /**
   * Forget every stored audit.
   *
   * Persistence exists so an auditor can compare a re-run against its
   * predecessor, which means the operator's client evidence may now be on
   * disk. This is the switch back off, and it does not require knowing where
   * the files were written.
   */
  app.delete("/api/audits", writeLimiter, (_req, res) => {
    /*
     * One trail entry per record, written before anything is unlinked.
     *
     * This is the most destructive route the API has, and it used to leave no
     * account at all: after a wipe, "we never audited that site" and "the store
     * was cleared on the twelfth" were the same answer. The summaries carry what
     * the trail needs except the operator, which is read from the record itself
     * while it can still be read — for a sealed record that was evicted from
     * the cache, the operator is the one field that is lost, and it is lost as
     * null rather than guessed.
     */
    const doomed = listAudits();
    recordDeletions(
      doomed.map((summary) => ({
        id: summary.id,
        target: summary.target,
        finishedAt: summary.finishedAt,
        score: summary.score,
        operator: getAudit(summary.id)?.operator ?? null,
      })),
    );
    // The decisions about those audits go with them. A note about an audit this
    // host no longer holds is not evidence of anything, and leaving it behind
    // would keep the client's name and the operator's remarks on disk after the
    // operator asked for the store to be cleared.
    const cleared = doomed.map((audit) => audit.id);
    const removed = clearAudits();
    for (const id of cleared) {
      forgetAudit(id);
      forgetRestoreNotes(id);
    }
    /* A schedule outlives the record on purpose; the wipe is the one moment it
       must not. "Forget every stored audit" that leaves the schedules armed is a
       store that refills itself on the next tick — the operator asked for the
       client's evidence to be gone, and a crawl of their site is the loudest
       remaining copy of that request being ignored. The links point at records
       that no longer exist, and the addresses the free check collected are
       personal data with no audit attached to them any more. */
    const schedules = clearSchedules();
    const shareLinks = revokeAllShares();
    const leads = clearLeads();
    const attestations = clearAllAttestations();
    res.json({
      cleared: removed,
      recorded: doomed.length,
      persisted: persistenceEnabled(),
      attestations,
      schedules,
      shares: shareLinks,
      leads,
    });
  });

  /**
   * Restore records from a backup file.
   *
   * The body is the file `/api/audits/export` produced, read as it arrives. Each
   * record is verified against its own seal before it is stored — the chain must
   * recompute, the root must be the last chain value, the entry count must match,
   * and the signature must verify when this host holds the sealing key — because
   * a restored audit is evidence, and an imported one that does not verify would
   * be indistinguishable from one this engine produced.
   *
   * A record already in the store is left alone rather than overwritten: the
   * stored copy is the one the engine has been treating as evidence, and a
   * restore that silently replaced it would rewrite history from a file.
   *
   * Partial success is reported honestly. A file that breaks halfway leaves the
   * records before the break in the store, and the response says how many, so
   * the operator can decide whether to keep them.
   */
  app.post("/api/audits/import", writeLimiter, async (req, res) => {
    const keyMaterial = operatorKeyMaterial();
    const keyId = operatorKeyId();
    const records: ImportVerdict[] = [];
    const captures = { written: 0, skipped: 0, refused: 0 };
    const refusedCaptures: { audit: string; file: string; reason: string }[] =
      [];

    /*
     * Filing one picture, after the record it belongs to has been dealt with.
     *
     * The record decides what may be written here: it names each capture and the
     * digest it should have, so `checkRestoredCapture` can refuse a doctored
     * image, an image no page mentions, and an image whose audit is not in the
     * store at all. What is left is a file operation and an honest count —
     * written, already held, or refused with the reason somebody would need to
     * understand why a dossier came back without its pictures.
     */
    const fileCapture = (value: unknown) => {
      const auditId = (value as { audit?: unknown } | null)?.audit;
      const known = typeof auditId === "string" ? getAudit(auditId) : undefined;
      const check = checkRestoredCapture(value, known);
      const refuse = (reason: string) => {
        captures.refused += 1;
        /*
         * The refusal outlives this response.
         *
         * It is written against the dossier it was aimed at, and only when that
         * dossier is here: a file naming an audit this host does not hold has
         * nothing to attach a note to, and creating the record by importing a
         * picture of it is not this endpoint's job. `checkRestoredCapture`
         * already refused that case, and it stays a line in the reply.
         */
        if (known) recordRestoreRefusal(known.id, check.file, reason);
        // A full store is thousands of pictures; the first twenty reasons are
        // the ones this response can carry without becoming a log.
        if (refusedCaptures.length < 20)
          refusedCaptures.push({
            audit: check.audit,
            file: check.file,
            reason,
          });
      };

      if (!check.ok) return refuse(check.reason ?? "The picture was refused.");
      if (!persistenceEnabled())
        return refuse(
          "This engine keeps no captures (persistence is off), so the picture was not written.",
        );

      const held = readScreenshot(check.audit, check.file);
      if (held) {
        if (check.bytes && held.equals(check.bytes)) {
          captures.skipped += 1;
          return;
        }
        /* Same name, different bytes, and the stored record names this file: the
           store's own copy is the one it has been treating as evidence, so it
           stays, and the operator is told rather than left guessing. */
        return refuse(
          "A different picture is already filed under this name; the stored one was kept.",
        );
      }

      if (
        check.bytes &&
        restoreScreenshot(check.audit, check.file, check.bytes)
      )
        captures.written += 1;
      else refuse("The picture could not be written to this host's store.");
    };

    try {
      await streamExportRecords(
        req,
        (value) => {
          const check = checkRestoredRecord(value, keyMaterial, keyId);
          if (!check.ok) {
            records.push({
              id: check.id,
              status: "skipped",
              reason: check.reason,
              signature: check.signature,
            });
            return;
          }
          if (getAudit(check.id)) {
            records.push({
              id: check.id,
              status: "skipped",
              reason:
                "Already in the store; the stored copy was kept rather than replaced.",
              signature: check.signature,
            });
            return;
          }
          saveAudit(value as AuditResult);
          records.push({
            id: check.id,
            status: "imported",
            reason: null,
            signature: check.signature,
          });
        },
        { onCapture: fileCapture },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(400).json({
        error: message,
        imported: records.filter((row) => row.status === "imported").length,
        records,
        captures: { ...captures, refusedRows: refusedCaptures },
      });
      return;
    }

    res.json({
      imported: records.filter((row) => row.status === "imported").length,
      skipped: records.filter((row) => row.status === "skipped").length,
      signature: {
        verified: records.filter((row) => row.signature === "verified").length,
        notCheckable: records.filter((row) => row.signature === "not-checkable")
          .length,
        mismatch: records.filter((row) => row.signature === "mismatch").length,
      },
      records,
      captures: { ...captures, refusedRows: refusedCaptures },
    });
  });

  /**
   * What this engine has deleted, newest first.
   *
   * Registered before `/api/audits/:id`, because "deleted" is a word the router
   * would otherwise read as an id and answer 404 for. The trail is the only
   * account of a removal that survives it: the record, its captures and its
   * seal are gone by design, and "we never had it" and "it was deleted on the
   * 12th" would otherwise look the same to the next reader.
   */
  app.get("/api/audits/status", (_req, res) => {
    res.json({ stats: statusStats(), runs: listRuns(100) });
  });

  app.get("/api/audits/deleted", (_req, res) => {
    res.json({ count: deletionCount(), deletions: listDeletions(100) });
  });

  /**
   * Remove one audit, and write down that it was removed.
   *
   * The entry is appended before the record is unlinked: if the process dies
   * between the two, a trail entry for a record that still exists is correctable
   * by hand, while a record gone with no entry is a hole in the account nobody
   * can reconstruct. The operator's decisions about its findings go with it, for
   * the same reason the bulk clear drops them.
   */
  app.delete(
    "/api/audits/:id",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      const entry = recordDeletion({
        id: audit.id,
        target: audit.target,
        finishedAt: audit.finishedAt,
        score: audit.scorecard.overall,
        operator: audit.operator,
      });
      const removed = deleteAudit(audit.id);
      forgetAudit(audit.id);
      // The refusals aimed at it go with the findings' decisions: a note about
      // a dossier this host no longer holds is not evidence of anything.
      forgetRestoreNotes(audit.id);
      forgetAttestations(audit.id);
      res.json({ deleted: removed, id: audit.id, entry });
    },
  );

  /**
   * What was decided about each finding of one audit.
   *
   * Stored beside the audit, not inside it: the audit file is the evidence
   * chain the seal hashes, and a decision is the operator's own note rather
   * than a fact about the site. Nothing here reaches a share link or a dossier.
   */
  app.get("/api/audits/:id/status", (req, res) => {
    const run = getRun(req.params.id ?? "");
    if (!run) {
      res.status(404).json({ error: "No run status for that audit." });
      return;
    }
    res.json(run);
  });

  app.get("/api/audits/:id/triage", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({ error: "That audit is not in this process." });
      return;
    }
    const entries = readTriage(audit.id);
    res.json({
      auditId: audit.id,
      entries,
      counts: countTriage(bindingFindingIds(audit), entries),
    });
  });

  app.put(
    "/api/audits/:id/triage/:findingId",
    writeLimiter,
    (req: Request<{ id: string; findingId: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      // A decision has to be about a control this audit actually assessed. An
      // id invented by a caller — a typo in a script, a stale client — would
      // otherwise sit in the file forever, uncountable and unopenable.
      if (!bindingFindingIds(audit).includes(req.params.findingId)) {
        res.status(404).json({
          error: `This audit has no finding "${req.params.findingId}".`,
        });
        return;
      }
      const state = req.body?.state;
      if (!isTriageState(state)) {
        res.status(400).json({
          error:
            "A triage state must be open, accepted, fixed or false-positive.",
        });
        return;
      }
      try {
        const entry = setTriage(audit.id, req.params.findingId, {
          state,
          owner: req.body?.owner,
          dueDate: req.body?.dueDate,
          note: req.body?.note,
        });
        const entries = readTriage(audit.id);
        res.json({
          entry,
          entries,
          counts: countTriage(bindingFindingIds(audit), entries),
        });
      } catch (error) {
        res.status(400).json({ error: triageRefusal(error) });
      }
    },
  );

  app.post(
    "/api/audits/:id/triage/bulk",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      const raw: unknown[] = Array.isArray(req.body?.findingIds)
        ? (req.body.findingIds as unknown[])
        : [];
      const findingIds: string[] = [
        ...new Set(raw.filter((id): id is string => typeof id === "string")),
      ];
      if (findingIds.length === 0 || findingIds.length > 500) {
        res.status(400).json({
          error: "`findingIds` must list between 1 and 500 control ids.",
        });
        return;
      }
      const known = new Set(bindingFindingIds(audit));
      const unknown = findingIds.filter((id) => !known.has(id));
      if (unknown.length > 0) {
        res.status(404).json({
          error: `This audit has no finding "${unknown[0]}".`,
        });
        return;
      }
      const state = req.body?.state;
      if (!isTriageState(state)) {
        res.status(400).json({
          error:
            "A triage state must be open, accepted, fixed or false-positive.",
        });
        return;
      }
      try {
        const entries = setTriageMany(audit.id, findingIds, {
          state,
          owner: req.body?.owner,
          dueDate: req.body?.dueDate,
          note: req.body?.note,
        });
        res.json({
          entries,
          counts: countTriage(bindingFindingIds(audit), entries),
        });
      } catch (error) {
        res.status(400).json({ error: triageRefusal(error) });
      }
    },
  );

  app.delete(
    "/api/audits/:id/triage/:findingId",
    writeLimiter,
    (req: Request<{ id: string; findingId: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      const cleared = clearTriage(audit.id, req.params.findingId);
      const entries = readTriage(audit.id);
      res.json({
        cleared: cleared > 0,
        entries,
        counts: countTriage(bindingFindingIds(audit), entries),
      });
    },
  );

  /**
   * What an auditor tested by hand, kept beside the sealed record.
   *
   * Twenty-three controls in the register cannot be decided from a crawl, and a
   * record that has nowhere to put their outcome reports them as untested
   * forever: the score's denominator silently drops them and the client gets a
   * number that is honest about the machine and silent about the person.
   *
   * The annex is sealed on its own chain and bound to the digest of the record
   * it speaks about. It is never written into the record, because the record's
   * seal covers every field it has — appending a verdict decided later would
   * change the hash that makes the evidence checkable. The dossier therefore
   * carries both documents, and the score is reported twice: measured, and
   * measured plus attested.
   */
  app.get(
    "/api/audits/:id/attestations",
    (req: Request<{ id: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      const annex = readAttestations(audit.id);
      const entries = annex?.entries ?? [];
      res.json({
        auditId: audit.id,
        recordDigest: recordDigestOf(audit),
        entries,
        seal: annex ? { ...annex.seal, intact: annexIntact(annex) } : null,
        score: attestedScore(
          audit.frameworks,
          new Map(entries.map((entry) => [entry.controlId, entry.result])),
        ),
      });
    },
  );

  app.post(
    "/api/audits/:id/attestations",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      try {
        const annex = recordAttestation(audit, req.body);
        res.json({
          annex,
          intact: annexIntact(annex),
          score: attestedScore(
            audit.frameworks,
            new Map(
              annex.entries.map((entry) => [entry.controlId, entry.result]),
            ),
          ),
        });
      } catch (error) {
        res.status(400).json({
          error:
            error instanceof Error
              ? error.message
              : "That attestation was refused.",
        });
      }
    },
  );

  app.delete(
    "/api/audits/:id/attestations/:controlId",
    writeLimiter,
    (req: Request<{ id: string; controlId: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      const controlId = req.params.controlId ?? "";
      const removed = removeAttestation(audit.id, controlId);
      const entries = readAttestations(audit.id)?.entries ?? [];
      res.json({
        removed,
        entries,
        score: attestedScore(
          audit.frameworks,
          new Map(entries.map((entry) => [entry.controlId, entry.result])),
        ),
      });
    },
  );

  /**
   * What changed since the previous audit of the same site.
   *
   * Separate from the record because the record is sealed: its bytes are hashed
   * into the evidence chain and every stored audit is a document, not a row
   * that can grow a column. The diff is a reading of two documents, so it is
   * computed on request from the pair that is already on disk.
   */
  app.get("/api/audits/:id/changes", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({ error: "That audit is not in this process." });
      return;
    }
    const previous = previousAudit(audit);
    const { changes, regressions: worse } = driftBetween(previous, audit);
    res.json({
      auditId: audit.id,
      previous: previous
        ? {
            id: previous.id,
            finishedAt: previous.finishedAt,
            score: previous.scorecard.overall,
          }
        : null,
      changes,
      regressions: worse,
    });
  });

  /** One finding's pass/fail movement across every stored audit of this site. */
  app.get("/api/audits/:id/finding-history", (req, res) => {
    const audit = getAudit(String(req.params.id ?? ""));
    if (!audit) {
      res.status(404).json({ error: "That audit is not in this process." });
      return;
    }
    res.json(findingHistoryFor(audit));
  });

  /**
   * Re-read the pages a record was built from and report what moved.
   *
   * A full audit answers "is this site compliant"; this answers "did the fix
   * land", against the same controls and only the pages that carried their
   * evidence. It is still a real audit — new record, new chain, new seal, saved
   * to the same store — because a re-check whose second reading is not itself
   * evidence would be an opinion about a fix rather than a measurement of it.
   */
  app.post("/api/audits/:id/recheck", auditLimiter, async (req, res) => {
    const prior = getAudit(String(req.params.id ?? ""));
    if (!prior) {
      res.status(404).json({ error: "That audit is not in this process." });
      return;
    }

    const requested = Array.isArray(req.body?.paths)
      ? (req.body.paths as unknown[])
          .filter((path): path is string => typeof path === "string")
          .map((path) => path.trim())
          .filter(Boolean)
          .slice(0, 12)
      : [];
    if (req.body?.paths !== undefined && requested.length === 0) {
      res.status(400).json({ error: "`paths` must be a list of URLs." });
      return;
    }

    const seeds = [
      ...new Set(
        requested.length
          ? requested
          : (prior.crawl?.pages ?? []).map((page) => page.url),
      ),
    ].slice(0, 12);
    const target = prior.canonicalUrl || prior.target;
    const reachable = await inspectTarget(target);
    if (!reachable.allowed) {
      res.status(400).json({
        error: new BlockedTargetError(
          reachable.reason ?? "the target is not a public address",
        ).message,
        code: "private-target",
      });
      return;
    }
    if (!auditQueue.hasRoom()) {
      res.status(429).json({
        error:
          "Every audit slot is busy and the queue is full. Try again once a running audit finishes.",
        code: "queue-full",
        queue: auditQueue.snapshot,
      });
      return;
    }

    const controller = new AbortController();
    const recheckId = `audit_${randomUUID()}`;
    markRunning(recheckId, target, "recheck");
    try {
      const result = await auditQueue.run(
        () =>
          runAuditFor({
            auditId: recheckId,
            url: target,
            operator: prior.operator ?? null,
            provider: prior.provider ?? null,
            clientId: prior.clientId ?? null,
            region: prior.territoriality?.declaredRegion ?? null,
            sector: prior.sector ?? null,
            seeds,
            // A re-check is read from the response, not watched: there is no
            // stream to carry phase events, and dropping them keeps the run
            // from buffering events nobody reads.
            emit: () => undefined,
            signal: controller.signal,
          }),
        controller.signal,
      );
      saveAudit(result);
      markDone(result.id);
      const comparison = compareFindings(
        prior.frameworks.flatMap((framework) => framework.findings),
        result.frameworks.flatMap((framework) => framework.findings),
      );
      res.json({
        previous: {
          id: prior.id,
          finishedAt: prior.finishedAt,
          score: prior.scorecard.overall,
          verdict: prior.scorecard.verdict,
        },
        audit: {
          id: result.id,
          finishedAt: result.finishedAt,
          score: result.scorecard.overall,
          verdict: result.scorecard.verdict,
        },
        pages: seeds,
        comparison,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      markFailed(recheckId, message);
      res.status(500).json({
        error: `The re-check could not complete: ${message}`,
      });
    }
  });

  /**
   * Hand one audit's summary to a tool the team already uses.
   *
   * Slack and email send the short summary. Jira, Linear and Asana return a
   * CSV of the open findings for their own importers, so no vendor token has
   * to live on this engine.
   */
  app.post(
    "/api/audits/:id/integrations",
    writeLimiter,
    async (req: Request<{ id: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res.status(404).json({ error: "That audit is not in this process." });
        return;
      }
      const channel = req.body?.channel;
      if (!isIntegrationChannel(channel)) {
        res.status(400).json({
          error: "`channel` must be slack, email, jira, linear or asana.",
        });
        return;
      }
      if (channel === "jira" || channel === "linear" || channel === "asana") {
        res.json({ channel, ...issueExport(audit, channel) });
        return;
      }
      if (channel === "slack") {
        const outcome = await sendSlackSummary(audit);
        if (!outcome.sent) {
          res
            .status(outcome.reason?.includes("not configured") ? 400 : 502)
            .json({ error: outcome.reason ?? "The summary was not sent." });
          return;
        }
        res.json({ channel, sent: true });
        return;
      }
      const destination =
        typeof req.body?.destination === "string"
          ? req.body.destination.trim()
          : "";
      if (!validEmail(destination)) {
        res.status(400).json({ error: "Enter a valid email address." });
        return;
      }
      const outcome = await sendEmailSummary(audit, destination);
      if (!outcome.sent) {
        res
          .status(outcome.reason?.includes("not configured") ? 400 : 502)
          .json({ error: outcome.reason ?? "The summary was not sent." });
        return;
      }
      res.json({ channel, sent: true, destination });
    },
  );

  /*
   * The read-only client surface.
   *
   * A client token names exactly one client id, and every handler filters by
   * that id rather than by anything in the path. A dossier that belongs to
   * another client answers 404, not 403: whether an id exists is not a fact to
   * hand a stranger, and the two answers would let one client enumerate
   * another's records.
   */
  app.get("/api/client/audits", (req, res) => {
    const clientId = clientIdFor(req);
    if (!clientId) {
      res.status(401).json({
        error:
          "This route requires a client token. Send it as `Authorization: Bearer <token>`; tokens are configured in SA_CLIENT_TOKENS on the engine.",
        code: "unauthorized",
      });
      return;
    }
    res.setHeader("cache-control", "no-store");
    res.json({ clientId, audits: listAuditsFor(clientId) });
  });

  const clientAudit = (
    req: Request,
    res: Response,
  ): {
    clientId: string;
    audit: NonNullable<ReturnType<typeof getAudit>>;
  } | null => {
    const clientId = clientIdFor(req);
    if (!clientId) {
      res.status(401).json({
        error:
          "This route requires a client token. Send it as `Authorization: Bearer <token>`.",
        code: "unauthorized",
      });
      return null;
    }
    const audit = getAudit(String(req.params.id ?? ""));
    if (!audit || audit.clientId !== clientId) {
      res.status(404).json({ error: "That audit is not in this process." });
      return null;
    }
    return { clientId, audit };
  };

  app.get("/api/client/audits/:id", (req, res) => {
    const found = clientAudit(req, res);
    if (!found) return;
    res.setHeader("cache-control", "no-store");
    res.json(found.audit);
  });

  app.get("/api/client/audits/:id/dossier", (req, res) => {
    const found = clientAudit(req, res);
    if (!found) return;
    res.setHeader("cache-control", "no-store");
    res.setHeader(
      "content-disposition",
      `attachment; filename="${dossierFilename(found.audit.target, found.audit.finishedAt)}"`,
    );
    res.json(found.audit);
  });

  /**
   * One archive: the record, its captures, and a manifest that hashes them.
   *
   * The three exports and the capture folder are the same evidence in four
   * places, and a client forwarding them one at a time is how a dossier arrives
   * incomplete. The manifest is what makes the archive checkable after the
   * fact: every member but the manifest itself is named with its SHA-256 and
   * size, so a missing or altered capture is visible without trusting the
   * archive.
   *
   * The manifest is not sealed. Sealing it would change the record it
   * describes, and the record's own seal already covers everything the archive
   * carries — the hashes are a convenience, not a second authority.
   */
  app.get("/api/audits/:id/bundle", (req, res) => {
    const audit = getAudit(String(req.params.id ?? ""));
    if (!audit) {
      res.status(404).json({ error: "That audit is not in this process." });
      return;
    }

    const sha256 = (bytes: Buffer): string =>
      createHash("sha256").update(bytes).digest("hex");
    const files: ZipEntry[] = [];
    const members: { name: string; sha256: string; bytes: number }[] = [];
    const add = (name: string, data: Buffer): void => {
      files.push({ name, data });
      members.push({ name, sha256: sha256(data), bytes: data.length });
    };

    add("dossier.json", Buffer.from(JSON.stringify(audit), "utf8"));
    for (const page of audit.crawl.pages) {
      for (const capture of capturesOf(page)) {
        const bytes = readScreenshot(audit.id, capture.file);
        // A capture the record lists but this host no longer holds is left out
        // and stays listed in the record: the archive says what it contains,
        // and the dossier says what the audit saw.
        if (bytes) add(`captures/${capture.file}`, bytes);
      }
    }

    const manifest = {
      auditId: audit.id,
      target: audit.target,
      finishedAt: audit.finishedAt,
      generatedAt: new Date().toISOString(),
      seal: {
        root: audit.seal.root,
        keyId: audit.seal.keyId,
        ledgerVersion: audit.seal.ledgerVersion ?? null,
        entries: audit.ledger.length,
      },
      members,
    };
    files.push({
      name: "manifest.json",
      data: JSON.stringify(manifest, null, 2),
    });
    files.push({
      name: "README.txt",
      data: [
        "AuditForWhat evidence bundle",
        "",
        "dossier.json  the sealed record: ledger, seal and findings.",
        "captures/     the rendered pages the record refers to.",
        "manifest.json SHA-256 and size of every member above.",
        "",
        "Check the record without this engine:",
        "  npm run verify -- dossier.json --key ./data/operator.key",
        "or drop dossier.json on the dossier verification page",
        "(/offline/ on the public site) — no upload, no server.",
        "",
        "The manifest's hashes are a convenience, not a signature.",
        "The seal over the record is the signature.",
      ].join("\n"),
    });

    const zip = createZip(files);
    const stem = dossierFilename(audit.target, audit.finishedAt).replace(
      /\.[a-z0-9]+$/i,
      "",
    );
    res.setHeader("content-type", "application/zip");
    res.setHeader("content-disposition", `attachment; filename="${stem}.zip"`);
    res.setHeader("cache-control", "no-store");
    res.send(zip);
  });

  /**
   * The two accessibility documents a customer publishes.
   *
   * Generated on request from the stored record rather than saved beside it,
   * for the same reason the change set is: the record is sealed, and a document
   * derived from it must be derived from the bytes that were signed. `format`
   * selects markdown (for a repository, a wiki, a ticket) or HTML (one file that
   * prints to PDF and can be published as a page).
   */
  app.get("/api/audits/:id/accessibility/:doc", (req, res) => {
    const docId = req.params.doc;
    if (docId !== "vpat" && docId !== "statement") {
      res.status(404).json({
        error:
          "Unknown document. Ask for `vpat` (the Accessibility Conformance Report) or `statement` (the accessibility statement).",
      });
      return;
    }
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({
        error: persistenceEnabled()
          ? "That audit is not in this process. It may have been evicted, or the store was cleared."
          : "That audit is not in this process's memory. Persistence is disabled (SA_PERSIST=0), so it is gone; export the dossier to keep it.",
      });
      return;
    }
    const format = req.query.format === "md" ? "markdown" : "html";
    const doc = ACCESSIBILITY_DOCS[docId];
    const body = doc[format](audit);
    const extension = format === "markdown" ? "md" : "html";
    res.setHeader(
      "Content-Type",
      format === "markdown"
        ? "text/markdown; charset=utf-8"
        : "text/html; charset=utf-8",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${doc.filename}-${audit.canonicalUrl
        .replace(/^https?:\/\//, "")
        .replace(/[^a-z0-9.-]+/gi, "-")
        .replace(/-+$/, "")}-${audit.finishedAt.slice(0, 10)}.${extension}"`,
    );
    // The document names a person's site and its defects: private, every time.
    res.setHeader("Cache-Control", "private, no-store");
    res.send(body);
  });

  app.get("/api/audits/:id", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({
        error: persistenceEnabled()
          ? "That audit is not in this process. It may have been evicted, or the store was cleared."
          : "That audit is not in this process's memory. Persistence is disabled (SA_PERSIST=0), so it is gone; export the dossier to keep it.",
      });
      return;
    }
    /*
     * The dossier's own account, plus what happened to it.
     *
     * `restoreRefusals` is attached at read time from the sidecar, never from
     * the record file: a field written into the record after sealing would be
     * data the seal does not cover, sitting in a file that claims everything in
     * it is evidence. Absent when there is nothing to say, so a pristine dossier
     * keeps the shape it always had.
     */
    const restoreRefusals = readRestoreRefusals(audit.id);
    /*
     * Earlier dossiers of *this* site that no longer exist.
     *
     * Scoped to the audit's own host, not the whole trail: the trail is the
     * operator's account of the store, and pasting it into a customer's file
     * would disclose other customers' targets. What a reader of this dossier
     * can act on is the gap in their own history — a report they were sent last
     * month that the engine no longer answers for. Attached at read time for
     * the same reason as the refusals: a field written into the sealed file
     * would be data the seal does not cover, inside a document that claims
     * everything in it is covered. Absent when there is nothing to say.
     */
    const priorDeletions = deletionsForHost(hostnameOf(audit.canonicalUrl));
    const attestations = readAttestations(audit.id);
    const extras = {
      ...(attestations && attestations.entries.length > 0
        ? { attestations }
        : {}),
      ...(restoreRefusals.length > 0 ? { restoreRefusals } : {}),
      ...(priorDeletions.length > 0 ? { priorDeletions } : {}),
    };
    res.json(Object.keys(extras).length > 0 ? { ...audit, ...extras } : audit);
  });

  app.get("/api/audits/:id/screenshots/:file", (req, res) => {
    // Existence is checked first, so an unknown audit and an unknown capture
    // are indistinguishable from outside — the route does not become an
    // enumeration of which audits this host is holding.
    if (!getAudit(req.params.id)) {
      res.status(404).end();
      return;
    }
    const bytes = readScreenshot(req.params.id, req.params.file);
    if (!bytes) {
      res.status(404).end();
      return;
    }
    res.setHeader("Content-Type", "image/png");
    // Captures are evidence of a third party's page. Not caching them keeps a
    // shared machine from holding a copy in a browser cache after the audit
    // has been cleared.
    res.setHeader("Cache-Control", "private, no-store");
    res.send(bytes);
  });

  /**
   * Deliver an already-generated file as a real attachment.
   *
   * Why this exists: the report is composed in the browser, because rendering
   * it needs the DOM the audit describes, but handing that browser blob to the
   * filesystem is the one step the browser is unreliable about. An object URL
   * plus a synthetic `<a download>` click depends on transient user activation
   * and on the URL staying alive for as long as the download takes — and when
   * either is missing the file is simply gone, with no error, no event, and no
   * way for the page to tell.
   *
   * A response with `Content-Disposition: attachment` is handled by the
   * browser's own download manager instead. Nothing has to stay alive, no
   * gesture has to be current, and the file arrives or the request fails
   * loudly. The bytes are generated once, client-side, and only their delivery
   * moves.
   *
   * The raw body is capped by the parser below. A rendered dossier is tens of
   * kilobytes; 32mb leaves room for a report full of captures without opening
   * an unbounded upload into this process.
   */
  app.post("/api/download", downloadLimiter, (req, res) => {
    const contentType = String(req.headers["content-type"] ?? "");

    // Base64 from the form path, raw bytes from a direct caller. Both are
    // accepted because both are sent: a form POST is what a browser treats as
    // a download, but a fetch caller should not pay the 33% base64 tax.
    let bytes: Buffer | null = null;
    if (contentType.startsWith("application/x-www-form-urlencoded")) {
      const payload = (req.body as { data?: unknown } | undefined)?.data;
      if (typeof payload === "string" && payload.length > 0) {
        const decoded = Buffer.from(payload, "base64");
        if (decoded.length > 0) bytes = decoded;
      }
    } else if (Buffer.isBuffer(req.body) && req.body.byteLength > 0) {
      bytes = req.body;
    }

    if (bytes === null) {
      res
        .status(400)
        .json({ error: "Expected the file bytes as the request body." });
      return;
    }

    // Untrusted by construction — these are bytes generated in a browser. The
    // header is where a filename can escape, so it is stripped of quotes,
    // backslashes, control characters and path separators rather than trusted
    // to be well-formed.
    const requested = String(req.query.filename ?? "export");
    const filename =
      requested
        .replace(/[\\/\r\n\t]/g, "")
        .replace(/["]/g, "")
        // Control characters are the point here: a filename with a newline in
        // it splits a response header. eslint flags the range as accidental,
        // which it is not.
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, 120) || "export";

    // `attachment` rather than `inline` for both: the operator asked for a
    // file, and a browser that opens it in a viewer tab has still not given
    // them a file they can keep.
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", String(bytes.byteLength));
    res.setHeader("Cache-Control", "private, no-store");
    res.send(bytes);
  });

  app.get("/api/audits/:id/dossier", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({
        error:
          "That audit is not in this store. It may have been removed, or this host never held it.",
      });
      return;
    }
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="auditforwhat-${audit.id}.json"`,
    );
    const attestations = readAttestations(audit.id);
    res.json({
      exportedAt: new Date().toISOString(),
      generator: `AuditForWhat ${config.version}`,
      audit,
      ...(attestations && attestations.entries.length > 0
        ? { attestations }
        : {}),
    });
  });

  /**
   * `POST /api/deliver` — email the finished dossier to the customer.
   *
   * Two hours is a promise kept by a person, and starting the audit was always
   * going to stay that way. What this removes is the clerical half: rebuilding
   * the file, opening a mail client, attaching it, reading the address back off
   * an order form. That is where a wrong address or a missing attachment would
   * come from, and neither is detectable after the message has gone.
   *
   * The document is rendered by the browser for the same reason `/api/download`
   * takes bytes rather than a URL: jsPDF is already loaded there and the
   * operator has just produced that exact file for themselves. Sending those
   * bytes guarantees the attachment and their download are one dossier;
   * regenerating it here would let the two differ.
   *
   * It never degrades silently. A mail that lands without its attachment still
   * reads as delivered, and the customer has no way to discover they are
   * holding a broken copy — so every failure path answers with a status the
   * client can put in front of the operator instead of a 200 that means
   * nothing went wrong.
   */
  app.post("/api/deliver", deliverLimiter, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const auditId = typeof body.auditId === "string" ? body.auditId.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const pdf = typeof body.pdf === "string" ? body.pdf : "";

    if (!auditId) {
      res.status(400).json({
        error: "The request must name the audit whose dossier is being sent.",
      });
      return;
    }
    if (!validEmail(email)) {
      res
        .status(400)
        .json({ error: "That is not an address a dossier can be sent to." });
      return;
    }
    if (!pdf) {
      res
        .status(400)
        .json({ error: "The request arrived with no dossier attached." });
      return;
    }
    const audit = getAudit(auditId);
    if (!audit) {
      res
        .status(404)
        .json({ error: "That audit is not in this process's memory." });
      return;
    }

    /**
     * The attachment must be the dossier, not whatever bytes were posted.
     *
     * This endpoint sends mail from the operator's verified domain, and it
     * used to accept any base64 blob into `attachments`. Combined with an open
     * CORS policy that made it a mail relay: anyone who could reach the API
     * could post a PDF of their choosing to an address of their choosing,
     * under a domain that has a reputation to lose. The token requirement is
     * the real fix; this is the second lock, and it is the one that holds if a
     * token is ever leaked into a page.
     */
    const attachment = Buffer.from(pdf, "base64");
    if (
      attachment.length === 0 ||
      attachment.subarray(0, 5).toString("latin1") !== "%PDF-"
    ) {
      res.status(400).json({
        error:
          "The attachment is not a PDF, so it was not sent. Rebuild the dossier and try again.",
      });
      return;
    }

    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          "RESEND_API_KEY is not set on this machine, so the dossier cannot be mailed from here. Export the PDF and attach it yourself — the address on the order is the one to use.",
      });
      return;
    }

    const hostname = hostnameOf(audit.canonicalUrl);
    /* Same name as the export the operator downloads — the shared helper,
       not the audit id: a customer files the mail under the domain. */
    const attachmentName = dossierFilename(audit.target, audit.finishedAt);

    try {
      const outcome = await new Resend(apiKey).emails.send({
        /* Same fallback as the order mail: reaches the account's own address
           before a domain is verified, which is where a first send goes. */
        from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
        to: email,
        subject: `Your website audit — ${hostname} — ${audit.scorecard.overall}/100`,
        text: deliveryBody(
          hostname,
          audit.scorecard.overall,
          audit.scorecard.verdict,
        ),
        attachments: [{ filename: attachmentName, content: attachment }],
      });

      // Resend answers with `{ error }` rather than throwing. Left unchecked a
      // rejected message and a delivered one are the same code path here, and
      // the operator would be told the customer had been served.
      if (outcome.error) {
        console.error("[deliver] mail rejected", outcome.error);
        res.status(502).json({
          error: `The mail provider refused the message: ${outcome.error.message}`,
        });
        return;
      }

      console.log(
        `[deliver] ${hostname} dossier sent to ${email} as ${attachmentName}`,
      );
      res.json({
        sent: true,
        to: email,
        attachment: attachmentName,
        auditId: audit.id,
      });
    } catch (error) {
      console.error("[deliver] failed", error);
      res.status(502).json({
        error:
          "The dossier could not be sent and has not gone out. Export it and attach it by hand.",
      });
    }
  });

  /**
   * Verify a stored ledger independently of the running engine. The chain is
   * self-describing, so this recomputes it from the entries alone.
   */
  app.get("/api/audits/:id/evidence/verify", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res
        .status(404)
        .json({ error: "That audit is not in this process's memory." });
      return;
    }
    const chain = EvidenceLedger.verifyChain(audit.ledger);
    const rootMatches =
      chain.ok && audit.ledger.length > 0
        ? audit.ledger[audit.ledger.length - 1]?.chain === audit.seal.root
        : audit.ledger.length === 0;

    /**
     * The seal is checked, not just described.
     *
     * This endpoint used to answer `signatureVerifiableHere: false` and leave
     * the signature to whoever held the key — which, in practice, meant nobody,
     * because there was no way to present the key to anything. A dossier's
     * headline claim was therefore an assertion the tool itself never
     * discharged. This host has the key or it does not: when it does, the HMAC
     * is recomputed here over the stored root and the answer is a boolean.
     *
     * `null` is the third state and it means what it says — this process holds
     * no operator key, so the signature is unverifiable *here*. It is not an
     * invalid signature, and reporting it as one would be a false accusation
     * against an intact dossier.
     */
    const keyMaterial = operatorKeyMaterial();

    /*
     * The record's own fields, against the digest the seal carries.
     *
     * `null` for a version-1 seal, which commits to the chain and not to the
     * record: reporting `false` there would accuse every dossier written before
     * this existed of being altered.
     */
    const recordMatches =
      typeof audit.seal.recordDigest === "string"
        ? EvidenceLedger.recordDigestOf(audit) === audit.seal.recordDigest
        : null;

    /*
     * Only a key that matches the seal's key id can check it.
     *
     * Verifying a seal under the wrong key answers "false", and "false" here is
     * printed as alteration. A dossier sealed by an earlier key — or on another
     * host, before this one had any — would then be reported as forged when it
     * is merely older. `null` is the honest third answer: not checkable *here*.
     */
    const keyId = operatorKeyId();
    const signatureVerified =
      keyMaterial && keyId && audit.seal.keyId === keyId
        ? EvidenceLedger.verifySignature(
            audit.seal.root,
            audit.seal.signature,
            keyMaterial,
            typeof audit.seal.recordDigest === "string"
              ? audit.seal.recordDigest
              : null,
          )
        : null;

    res.json({
      auditId: audit.id,
      chain,
      rootMatches,
      recordMatches,
      ledgerVersion: audit.seal.ledgerVersion ?? 1,
      signatureVerified,
      seal: {
        algorithm: audit.seal.signatureAlgorithm,
        keyId: audit.seal.keyId,
        sealedAt: audit.seal.sealedAt,
        entries: audit.seal.entries,
        root: audit.seal.root,
        signature: audit.seal.signature,
        signatureVerifiableHere: keyMaterial !== null,
        signatureVerified,
        recordDigest: audit.seal.recordDigest ?? null,
        migratedAt: audit.seal.migratedAt ?? null,
        note:
          keyMaterial === null || signatureVerified === null
            ? `The chain has been verified from the entries alone. This process ${keyMaterial === null ? "holds no operator key" : `holds a key that is not the one this seal names (${audit.seal.keyId.slice(0, 8)}…)`}, so the HMAC signature could not be checked here — that is a limit of this host, not a finding about the dossier. Run \`npm run verify -- <dossier.json> --key <key>\` where the key that sealed it is available.`
            : signatureVerified
              ? "The chain recomputed from the entries, the stored root matches its last entry, and the HMAC signature verified under this operator's key. The seal was produced by whoever holds that key, and nothing in the stored entries has changed since."
              : "The chain and the root are intact, but the HMAC signature did not verify under this operator's key. Either this host is not the one that sealed the dossier — a rebuilt container without OPERATOR_HMAC_KEY does exactly this — or the signature was rewritten. Treat the dossier as unsealed until the key that sealed it verifies it.",
      },
      instructions: audit.seal.verificationInstructions,
    });
  });

  /**
   * The public integrity check: is this dossier the one that was sealed?
   *
   * Deliberately smaller than the evidence endpoint above, which serves the
   * operator the whole chain. A customer confirming a PDF in the mail needs
   * the answer — valid or not, and the facts that identify the dossier — not
   * the findings, which the dossier itself already carries.
   */
  app.get(
    "/api/verify/:id",
    reportReadLimiter,
    (req: Request<{ id: string }>, res) => {
      /* An identifier that is only digits is not one this engine mints — audit
       ids are `audit_<uuid>` — and it is exactly what a reader walking the
       address one number at a time would try. Refused before the store. */
      if (/^\d+$/.test(req.params.id)) {
        res
          .status(404)
          .json({ error: "That audit is not in this process's memory." });
        return;
      }
      const audit = getAudit(req.params.id);
      if (!audit) {
        res
          .status(404)
          .json({ error: "That audit is not in this process's memory." });
        return;
      }
      const chain = EvidenceLedger.verifyChain(audit.ledger);
      /* The annex is a second chain and is answered as one. A record can verify
       while the manual outcomes travelling beside it were edited after they
       were filed, and the reader holding the PDF has no other way to see that:
       the annex root printed on the page is the fact they can compare. */
      const annex = readAttestations(audit.id);
      res.json({
        auditId: audit.id,
        target: audit.target,
        finishedAt: audit.finishedAt,
        overall: audit.scorecard.overall,
        verdict: audit.scorecard.verdict,
        chain: { ok: chain.ok, entries: audit.ledger.length },
        root: audit.seal.root,
        sealedAt: audit.seal.sealedAt,
        annex: annex
          ? {
              root: annex.seal.root,
              sealedAt: annex.seal.sealedAt,
              entries: annex.entries.length,
              intact: annexIntact(annex),
            }
          : null,
      });
    },
  );

  /**
   * A share link: read-only access to one audit under a revocable token.
   *
   * The report is the operator's work product and the customer's data, so it
   * is not public by default. Creating a link is the operator choosing to
   * hand one audit to one reader; the token carries nothing the report does
   * not already carry, and revoking it closes the door without touching the
   * audit itself.
   */
  app.post(
    "/api/audits/:id/share",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res
          .status(404)
          .json({ error: "That audit is not in this process's memory." });
        return;
      }
      /*
       * The link carries its own proof.
       *
       * mintReportKey signs the audit id and the expiry, so the token cannot
       * be edited into a link for a neighbouring report and cannot be guessed
       * from the one the reader already holds: the signature is over the whole
       * payload, not over an identifier that increments.
       */
      const createdAt = new Date().toISOString();
      let ttl = shareLifetime;
      if (req.body?.ttlDays !== undefined) {
        const requested =
          typeof req.body.ttlDays === "number"
            ? req.body.ttlDays
            : Number(req.body.ttlDays);
        if (!Number.isInteger(requested) || requested < 1 || requested > 365) {
          res.status(400).json({
            error: "`ttlDays` must be a whole number between 1 and 365.",
          });
          return;
        }
        ttl = requested;
      }
      let password: SharePassword | null = null;
      if (req.body?.password !== undefined && req.body.password !== null) {
        if (typeof req.body.password !== "string") {
          res.status(400).json({ error: "`password` must be text." });
          return;
        }
        if (req.body.password.length > 0) {
          if (req.body.password.length < 4 || req.body.password.length > 100) {
            res.status(400).json({
              error: "The share password must be 4 to 100 characters.",
            });
            return;
          }
          password = hashSharePassword(req.body.password);
        }
      }
      if (
        req.body?.allowDownload !== undefined &&
        typeof req.body.allowDownload !== "boolean"
      ) {
        res
          .status(400)
          .json({ error: "`allowDownload` must be true or false." });
        return;
      }
      const allowDownload = req.body?.allowDownload !== false;
      let watermark: string | null = null;
      if (req.body?.watermark !== undefined && req.body.watermark !== null) {
        if (typeof req.body.watermark !== "string") {
          res.status(400).json({ error: "`watermark` must be text." });
          return;
        }
        const cleaned = req.body.watermark.trim().slice(0, 120);
        watermark = cleaned || null;
      }
      const expiresAt = shareExpiry(createdAt, ttl);
      const token = mintReportKey(audit.id, expiresAt);
      pruneShares();
      shares.set(token, {
        auditId: audit.id,
        createdAt,
        expiresAt,
        password,
        allowDownload,
        watermark,
      });
      if (!persistShares()) {
        shares.delete(token);
        res.status(500).json({
          error: "The share link could not be saved, so it was not created.",
        });
        return;
      }
      /* The expiry is returned, not just stored: the console has to tell the
         reader when the link they are about to send stops working, and a number
         the client computes for itself is a second implementation of the rule. */
      res.status(201).json({
        path: `/share/${token}`,
        expiresAt,
        options: {
          passwordProtected: Boolean(password),
          allowDownload,
          watermark,
        },
      });
    },
  );

  /** Close the door on every link that points at this audit. */
  app.delete(
    "/api/audits/:id/share",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      const audit = getAudit(req.params.id);
      if (!audit) {
        res
          .status(404)
          .json({ error: "That audit is not in this process's memory." });
        return;
      }
      const removed = [...shares].filter(([, row]) => row.auditId === audit.id);
      for (const [token] of removed) shares.delete(token);
      if (!persistShares()) {
        for (const [token, row] of removed) shares.set(token, row);
        res.status(500).json({
          error:
            "The share links could not be saved, so they were not revoked.",
        });
        return;
      }
      res.json({ revoked: removed.length });
    },
  );

  /**
   * Open a share link: the signature first, then the store.
   *
   * A token this host did not mint — a real key with one character changed, an
   * invented key, a numeric id where a key belongs — is refused before the map
   * is consulted. The map is then asked for the exact string, and the audit the
   * signature names must be the audit the map recorded: a future bug that
   * collided two map keys still could not hand one reader another's dossier.
   * Legacy random tokens have no signature to check, so they keep the old
   * shape check and the map lookup.
   */
  const openShare = (
    token: string,
  ): { auditId: string; row: ShareRow } | { expired: string } | null => {
    const signed = readReportKey(token);
    if (!signed && !isLegacyShareToken(token)) return null;
    const row = shares.get(token);
    if (!row) return null;
    if (
      signed &&
      (signed.auditId !== row.auditId || signed.expiresAt !== row.expiresAt)
    ) {
      return null;
    }
    if (shareExpired(row.expiresAt)) return { expired: row.expiresAt };
    return { auditId: row.auditId, row };
  };

  /** Policy without the dossier: enough to draw a password prompt. */
  app.get(
    "/api/share/:token/meta",
    reportReadLimiter,
    (req: Request<{ token: string }>, res) => {
      const opened = openShare(req.params.token);
      if (!opened) {
        res
          .status(404)
          .json({ error: "That share link is not valid on this host." });
        return;
      }
      if ("expired" in opened) {
        res.status(410).json({
          error: `That share link expired on ${opened.expired.slice(0, 10)}.`,
          expiredAt: opened.expired,
        });
        return;
      }
      res.json({
        passwordProtected: Boolean(opened.row.password),
        allowDownload: opened.row.allowDownload,
        watermark: opened.row.watermark,
        expiresAt: opened.row.expiresAt,
      });
    },
  );

  app.get(
    "/api/share/:token",
    reportReadLimiter,
    (req: Request<{ token: string }>, res) => {
      const opened = openShare(req.params.token);
      if (!opened) {
        res
          .status(404)
          .json({ error: "That share link is not valid on this host." });
        return;
      }
      /* 410 rather than 404: the reader was given this link by somebody, and
         "never existed" sends them back to ask for a new one while "expired"
         tells them why. The date is in the message because that is the fact the
         person forwarding it needs. */
      if ("expired" in opened) {
        res.status(410).json({
          error: `That share link expired on ${opened.expired.slice(0, 10)}.`,
          expiredAt: opened.expired,
        });
        return;
      }
      if (!passwordMatches(opened.row, sharePasswordFrom(req))) {
        res.status(403).json({
          error: "This share link is password protected.",
          code: "share-password",
        });
        return;
      }
      const audit = getAudit(opened.auditId);
      if (!audit) {
        res
          .status(404)
          .json({ error: "That share link is not valid on this host." });
        return;
      }
      res.json(audit);
    },
  );

  /**
   * One capture of a shared dossier.
   *
   * A share link is opened by somebody who has no operator token, and the
   * console fetches captures by script rather than through an `<img src>` — so a
   * shared report used to draw every picture as a failed tile: the section was
   * there and each capture answered 401. The link is the whole authentication
   * on this route exactly as it is for the record: the token must exist, must
   * not have run out, and its record must still be in the store. Nothing else
   * is addressable through it.
   */
  app.get(
    "/api/share/:token/captures/:file",
    reportReadLimiter,
    (req: Request<{ token: string; file: string }>, res) => {
      const opened = openShare(req.params.token);
      if (!opened || "expired" in opened) {
        res.status(404).end();
        return;
      }
      if (!passwordMatches(opened.row, sharePasswordFrom(req))) {
        res.status(403).end();
        return;
      }
      /* The file is looked up under the audit the link names, never under a
         second identifier supplied by the caller: a picture from another dossier
         is not reachable through this link even if its name is known. */
      const bytes = readScreenshot(opened.auditId, req.params.file);
      if (!bytes) {
        res.status(404).end();
        return;
      }
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "private, no-store");
      res.send(bytes);
    },
  );

  app.post(
    "/api/remediation/:id",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      const id = req.params.id;
      const auditId =
        typeof req.body?.auditId === "string" ? req.body.auditId : null;
      const audit = auditId ? (getAudit(auditId) ?? null) : null;
      const doc = generate(
        id,
        audit,
        (req.body ?? {}) as Record<string, string>,
      );

      if (!doc) {
        res.status(404).json({
          error: `Unknown remediation document "${id}".`,
          available: [
            "privacy-policy",
            "cookie-banner",
            "security-txt",
            "accessibility-statement",
            "ai-disclosure",
          ],
        });
        return;
      }
      res.json({
        doc,
        sourceAudit: audit?.id ?? null,
        personalised: Boolean(audit),
      });
    },
  );

  /**
   * Scheduled re-audits.
   *
   * A schedule points at a target the same way an audit does, so it takes
   * the same three checks: present, short, and plausibly a host or an
   * http(s) URL. Failing here keeps the operator on the form instead of
   * discovering the typo in next morning's log.
   */
  app.get("/api/schedules", (_req, res) => {
    res.json(listSchedules());
  });

  app.post(
    "/api/schedules",
    writeLimiter,
    async (req: Request, res: Response) => {
      const target =
        typeof req.body?.url === "string" ? req.body.url.trim() : "";
      const operator =
        typeof req.body?.operator === "string"
          ? req.body.operator.trim().slice(0, 120)
          : null;

      if (!target) {
        res.status(400).json({ error: "A target URL is required." });
        return;
      }
      if (target.length > MAX_URL_LENGTH) {
        res.status(400).json({ error: "The target URL is too long." });
        return;
      }
      if (
        !/^[a-z0-9][a-z0-9.-]*(:\d+)?([/?#].*)?$/i.test(target) &&
        !/^https?:\/\//i.test(target)
      ) {
        res
          .status(400)
          .json({ error: `"${target}" is not a valid host or URL.` });
        return;
      }

      // A schedule is a standing instruction to crawl something every hour, so
      // it takes the same target check an audit does — and it takes it now,
      // while the person who typed the address is still on the form.
      const reachable = await inspectTarget(
        /^https?:\/\//i.test(target) ? target : `https://${target}`,
      );
      if (!reachable.allowed) {
        res.status(400).json({
          error: new BlockedTargetError(
            reachable.reason ?? "the target is not a public address",
          ).message,
          code: "private-target",
        });
        return;
      }

      const { schedule, error } = createSchedule({
        url: target,
        intervalHours: req.body?.intervalHours ?? 24,
        operator,
      });
      if (!schedule) {
        res.status(400).json({ error });
        return;
      }
      res.status(201).json(schedule);
    },
  );

  app.patch(
    "/api/schedules/:id",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      if (!getSchedule(req.params.id)) {
        res.status(404).json({ error: "No schedule with that id." });
        return;
      }
      if (
        req.body?.intervalHours !== undefined &&
        normalizeInterval(req.body.intervalHours) === null
      ) {
        res.status(400).json({
          error:
            "The interval must be a whole number of hours between 1 and 720.",
        });
        return;
      }
      const schedule = updateSchedule(req.params.id, {
        enabled:
          typeof req.body?.enabled === "boolean" ? req.body.enabled : undefined,
        intervalHours: req.body?.intervalHours,
      });
      res.json(schedule);
    },
  );

  app.delete(
    "/api/schedules/:id",
    writeLimiter,
    (req: Request<{ id: string }>, res) => {
      if (!deleteSchedule(req.params.id)) {
        res.status(404).json({ error: "No schedule with that id." });
        return;
      }
      res.json({ deleted: true });
    },
  );

  /**
   * The built UI, when this process is the deployment.
   *
   * The sales page and the auditor have always been a static bundle on GitHub
   * Pages with the API somewhere else, which is why the API needed a CORS
   * allowlist and the browser needed a token prompt. A container can be both at
   * once: one origin, no CORS at all, and the token travels on the same-origin
   * requests the page already makes. Serving `dist/` here is what makes
   * `docker compose up` a complete product rather than half of one.
   *
   * Off when there is no build (`SERVE_UI=0`, or no `dist/index.html`), so the
   * API-only deployment and the test suite are unchanged.
   */
  const uiDir = resolve(ROOT, process.env.SERVE_UI || "dist");
  const servesUi =
    process.env.SERVE_UI !== "0" && existsSync(join(uiDir, "index.html"));
  if (servesUi) {
    app.use(
      express.static(uiDir, {
        index: "index.html",
        // Hashed assets are immutable; the two HTML shells are not, so they
        // are revalidated every time.
        setHeaders(res, filePath) {
          if (/\.(?:js|css|woff2?|png|svg)$/.test(filePath)) {
            res.setHeader(
              "Cache-Control",
              "public, max-age=31536000, immutable",
            );
          } else {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      }),
    );

    // The two routes the bundle renders read-only have no file on disk, and
    // neither does a report at `/share/<token>`. They get the shell; anything
    // that looks like an asset and is missing still 404s, and `/api/*` is left
    // for the JSON 404 it would otherwise get.
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || /\.[a-z0-9]+$/i.test(req.path)) {
        next();
        return;
      }
      res.sendFile(join(uiDir, "index.html"));
    });
  }

  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      _next: (e?: unknown) => void,
    ) => {
      const message = err instanceof Error ? err.message : String(err);
      /* Body-parser and payload errors carry their own status, and reporting a
         413 as a 500 sends the caller looking for a server bug instead of the
         oversized file they actually sent. */
      const declared = (
        err as { status?: unknown; statusCode?: unknown } | null
      )?.status;
      const fallback = (err as { statusCode?: unknown } | null)?.statusCode;
      const status =
        typeof declared === "number"
          ? declared
          : typeof fallback === "number"
            ? fallback
            : 500;
      if (status >= 500) {
        console.error("[api] unhandled", err);
        res.status(status).json({ error: "Internal error." });
        return;
      }
      res.status(status).json({
        error:
          status === 413
            ? `That request body is larger than this service accepts (${config.server.bodyLimit}). A dossier export is far smaller than that.`
            : message,
      });
    },
  );

  return app;
}
