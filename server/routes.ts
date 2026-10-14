import express, { type Request, type Response } from "express";
import cors from "cors";
import { config } from "./config.js";
import { findBrowser } from "./util/browser.js";
import { runAudit } from "./engine/orchestrator.js";
import { EvidenceLedger } from "./engine/ledger.js";
import { generate } from "./engine/remediation.js";
import { clearAudits, getAudit, listAudits, persistenceEnabled, readScreenshot, saveAudit } from "./store.js";
import type { AuditEvent } from "./types.js";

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
    const operator = typeof req.body?.operator === "string" ? req.body.operator.trim().slice(0, 120) : null;

    if (!target) {
      res.status(400).json({ error: "A target URL is required." });
      return;
    }
    if (target.length > 2048) {
      res.status(400).json({ error: "The target URL is too long." });
      return;
    }
    // Reject anything that is not obviously a host or an http(s) URL. The
    // crawler itself only speaks http and https, but failing here gives the
    // operator a readable message instead of a DNS error three phases later.
    if (!/^[a-z0-9][a-z0-9.-]*(:\d+)?([/?#].*)?$/i.test(target) && !/^https?:\/\//i.test(target)) {
      res.status(400).json({ error: `"${target}" is not a valid host or URL.` });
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
      const result = await runAudit({ url: target, operator, emit: write, signal: controller.signal });
      saveAudit(result);
      clearInterval(keepAlive);
      res.end();
    } catch (err) {
      clearInterval(keepAlive);
      if (!res.writableEnded) {
        const message = err instanceof Error ? err.message : String(err);
        if (message !== "invalid-url" && message !== "no-response") {
          write({ type: "failed", message: `The audit engine stopped: ${message}` });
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
      res.status(400).json({ error: "Expected the file bytes as the request body." });
      return;
    }

    // Untrusted by construction — these are bytes generated in a browser. The
    // header is where a filename can escape, so it is stripped of quotes,
    // backslashes, control characters and path separators rather than trusted
    // to be well-formed.
    const requested = String(req.query.filename ?? "export");
    const filename = requested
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
      res.status(404).json({ error: "That audit is not in this process's memory." });
      return;
    }
    res.setHeader("Content-Disposition", `attachment; filename="sovereign-auditor-${audit.id}.json"`);
    res.json({
      exportedAt: new Date().toISOString(),
      generator: `Codeforwhat Sovereign Auditor ${config.version}`,
      audit,
    });
  });

  /**
   * Verify a stored ledger independently of the running engine. The chain is
   * self-describing, so this recomputes it from the entries alone.
   */
  app.get("/api/audits/:id/evidence/verify", (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({ error: "That audit is not in this process's memory." });
      return;
    }
    const chain = EvidenceLedger.verifyChain(audit.ledger);
    const rootMatches = chain.ok && audit.ledger.length > 0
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

  app.post("/api/remediation/:id", (req, res) => {
    const id = req.params.id;
    const auditId = typeof req.body?.auditId === "string" ? req.body.auditId : null;
    const audit = auditId ? getAudit(auditId) ?? null : null;
    const doc = generate(id, audit, (req.body ?? {}) as Record<string, string>);

    if (!doc) {
      res.status(404).json({
        error: `Unknown remediation document "${id}".`,
        available: ["privacy-policy", "cookie-banner", "security-txt", "accessibility-statement", "ai-disclosure"],
      });
      return;
    }
    res.json({ doc, sourceAudit: audit?.id ?? null, personalised: Boolean(audit) });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: (e?: unknown) => void) => {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: `Internal error: ${message}` });
  });

  return app;
}
