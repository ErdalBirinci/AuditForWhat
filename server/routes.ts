import express, { type Request, type Response } from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Resend } from "resend";
import { MAX_URL_LENGTH, validEmail } from "../src/shared/url.js";
import { dossierFilename } from "../src/shared/dossierName.js";
import { config } from "./config.js";
import { findBrowser } from "./util/browser.js";
import { runAudit } from "./engine/orchestrator.js";
import { EvidenceLedger } from "./engine/ledger.js";
import { generate } from "./engine/remediation.js";
import {
  clearAudits,
  getAudit,
  listAudits,
  persistenceEnabled,
  readScreenshot,
  saveAudit,
} from "./store.js";
import {
  createSchedule,
  deleteSchedule,
  getSchedule,
  listSchedules,
  normalizeInterval,
  updateSchedule,
} from "./schedules.js";
import type { AuditEvent } from "./types.js";

/** The label the mail is addressed to, and the only thing the subject needs
 *  beyond the score — the address the customer typed, not the one on a form. */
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
const shares = new Map<string, { auditId: string; createdAt: string }>();
const SAFE_SHARE = /^[A-Za-z0-9_-]{1,80}$/;

function persistShares(): void {
  if (process.env.SA_PERSIST === "0") return;
  try {
    const temp = `${sharesFile}.tmp`;
    writeFileSync(temp, JSON.stringify({ shares: [...shares] }, null, 2));
    renameSync(temp, sharesFile); // a half-written link list loads as none
  } catch {
    // Disk trouble must not take the API down with it.
  }
}

function loadShares(): void {
  if (process.env.SA_PERSIST === "0") return;
  try {
    const parsed = JSON.parse(readFileSync(sharesFile, "utf8")) as {
      shares?: unknown;
    };
    if (!Array.isArray(parsed.shares)) return;
    for (const entry of parsed.shares) {
      const [token, row] = entry as [
        string,
        { auditId?: unknown; createdAt?: unknown },
      ];
      if (
        typeof token === "string" &&
        SAFE_SHARE.test(token) &&
        row &&
        typeof row.auditId === "string" &&
        typeof row.createdAt === "string"
      ) {
        shares.set(token, { auditId: row.auditId, createdAt: row.createdAt });
      }
    }
  } catch {
    return; // nothing saved yet
  }
}

loadShares();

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
    "— Codeforwhat Sovereign Auditor",
  ].join("\n");
}

export function buildApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: true }));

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
    /* The delivery endpoint carries the finished dossier, which is orders of
       magnitude past the 256kb the rest of this API should accept. A single
       global limit sized for {site, email} would answer 413 to the only
       request here that contains real bytes — and the client would read a
       413 as "the server refused the mail", which is the opposite of what
       happened. Scoped to its own path so nothing else inherits the room. */
    if (req.path === "/api/deliver") {
      express.json({ limit: "64mb" })(req, res, next);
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
      // 64mb rather than 32: base64 inflates the payload by a third, so the
      // limit is sized for the *decoded* file, not for what is on the wire.
      express.urlencoded({ limit: "64mb", extended: false })(req, res, (err) =>
        err ? next(err) : next(),
      );
      return;
    }

    express.raw({ limit: "32mb", type: () => true })(req, res, (err) =>
      err ? next(err) : next(),
    );
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      version: config.version,
      engine: {
        analysis: "local heuristic rule engine",
        remote: false,
      },
      crawl: {
        maxPages: config.crawl.maxPages,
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
   * The audit stream.
   *
   * EventSource cannot POST, and an audit request carries a body, so the
   * client reads the response as a stream rather than opening a named SSE
   * connection. The wire format is identical either way.
   */
  app.post("/api/audits", async (req: Request, res: Response) => {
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

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const write = (event: AuditEvent) => {
      if (res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    // Keep the connection visibly alive during the longer phases.
    const keepAlive = setInterval(() => {
      if (!res.writableEnded) res.write(`: keep-alive\n\n`);
    }, 12_000);

    const controller = new AbortController();
    // `res`, not `req`. The request stream emits 'close' as soon as the body
    // has been consumed, which happens immediately for a small POST - wiring
    // the abort to it kills every audit after its first phase. `res` emits
    // 'close' when the response finishes or the client actually disconnects,
    // and writableEnded distinguishes the two.
    res.on("close", () => {
      clearInterval(keepAlive);
      if (!res.writableEnded) controller.abort();
    });

    try {
      const result = await runAudit({
        url: target,
        operator,
        emit: write,
        signal: controller.signal,
      });
      saveAudit(result);
      clearInterval(keepAlive);
      res.end();
    } catch (err) {
      clearInterval(keepAlive);
      if (!res.writableEnded) {
        const message = err instanceof Error ? err.message : String(err);
        if (message !== "invalid-url" && message !== "no-response") {
          write({
            type: "failed",
            message: `The audit engine stopped: ${message}`,
          });
        }
        res.end();
      }
    }
  });

  app.get("/api/audits", (_req, res) => {
    res.json(listAudits());
  });

  /**
   * Forget every stored audit.
   *
   * Persistence exists so an auditor can compare a re-run against its
   * predecessor, which means the operator's client evidence may now be on
   * disk. This is the switch back off, and it does not require knowing where
   * the files were written.
   */
  app.delete("/api/audits", (_req, res) => {
    res.json({ cleared: clearAudits(), persisted: persistenceEnabled() });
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
    res.json(audit);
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
  app.post("/api/download", (req, res) => {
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
      res
        .status(404)
        .json({ error: "That audit is not in this process's memory." });
      return;
    }
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="sovereign-auditor-${audit.id}.json"`,
    );
    res.json({
      exportedAt: new Date().toISOString(),
      generator: `Codeforwhat Sovereign Auditor ${config.version}`,
      audit,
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
  app.post("/api/deliver", async (req, res) => {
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
        attachments: [
          { filename: attachmentName, content: Buffer.from(pdf, "base64") },
        ],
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

    res.json({
      auditId: audit.id,
      chain,
      rootMatches,
      seal: {
        algorithm: audit.seal.signatureAlgorithm,
        keyId: audit.seal.keyId,
        sealedAt: audit.seal.sealedAt,
        entries: audit.seal.entries,
        root: audit.seal.root,
        signature: audit.seal.signature,
        signatureVerifiableHere: false,
        note: "The chain can be verified from the entries alone and has been. The HMAC signature can only be verified by whoever holds the operator key, which is the point of it: an attacker who can rewrite the stored entries can also rewrite a signature computed from a key they do not hold.",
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
  app.get("/api/verify/:id", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res
        .status(404)
        .json({ error: "That audit is not in this process's memory." });
      return;
    }
    const chain = EvidenceLedger.verifyChain(audit.ledger);
    res.json({
      auditId: audit.id,
      target: audit.target,
      finishedAt: audit.finishedAt,
      overall: audit.scorecard.overall,
      verdict: audit.scorecard.verdict,
      chain: { ok: chain.ok, entries: audit.ledger.length },
      root: audit.seal.root,
      sealedAt: audit.seal.sealedAt,
    });
  });

  /**
   * A share link: read-only access to one audit under a revocable token.
   *
   * The report is the operator's work product and the customer's data, so it
   * is not public by default. Creating a link is the operator choosing to
   * hand one audit to one reader; the token carries nothing the report does
   * not already carry, and revoking it closes the door without touching the
   * audit itself.
   */
  app.post("/api/audits/:id/share", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res
        .status(404)
        .json({ error: "That audit is not in this process's memory." });
      return;
    }
    const token = `share_${randomUUID()}`;
    shares.set(token, {
      auditId: audit.id,
      createdAt: new Date().toISOString(),
    });
    persistShares();
    res.status(201).json({ path: `/share/${token}` });
  });

  /** Close the door on every link that points at this audit. */
  app.delete("/api/audits/:id/share", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res
        .status(404)
        .json({ error: "That audit is not in this process's memory." });
      return;
    }
    let revoked = 0;
    for (const [token, row] of shares) {
      if (row.auditId === audit.id) {
        shares.delete(token);
        revoked += 1;
      }
    }
    persistShares();
    res.json({ revoked });
  });

  app.get("/api/share/:token", (req, res) => {
    const row = shares.get(req.params.token);
    const audit = row ? getAudit(row.auditId) : undefined;
    if (!row || !audit) {
      res
        .status(404)
        .json({ error: "That share link is not valid on this host." });
      return;
    }
    res.json(audit);
  });

  app.post("/api/remediation/:id", (req, res) => {
    const id = req.params.id;
    const auditId =
      typeof req.body?.auditId === "string" ? req.body.auditId : null;
    const audit = auditId ? (getAudit(auditId) ?? null) : null;
    const doc = generate(id, audit, (req.body ?? {}) as Record<string, string>);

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
  });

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

  app.post("/api/schedules", (req: Request, res: Response) => {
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
    if (
      !/^[a-z0-9][a-z0-9.-]*(:\d+)?([/?#].*)?$/i.test(target) &&
      !/^https?:\/\//i.test(target)
    ) {
      res
        .status(400)
        .json({ error: `"${target}" is not a valid host or URL.` });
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
  });

  app.patch("/api/schedules/:id", (req, res) => {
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
  });

  app.delete("/api/schedules/:id", (req, res) => {
    if (!deleteSchedule(req.params.id)) {
      res.status(404).json({ error: "No schedule with that id." });
      return;
    }
    res.json({ deleted: true });
  });

  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      _next: (e?: unknown) => void,
    ) => {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `Internal error: ${message}` });
    },
  );

  return app;
}
