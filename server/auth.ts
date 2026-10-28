import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";

/**
 * Who may use this API.
 *
 * Everything the API does is expensive and personal: it crawls a third party's
 * site from this host's network, it reads back the customer's audit, and it
 * mails a dossier under the operator's domain. None of that had a caller
 * check — the only thing standing between the API and the world was that it
 * listened on loopback, and that is a default, not a control: the moment it is
 * deployed the whole surface is public, and even on loopback any page the
 * operator visits can reach it (the CORS note in routes.ts is the other half
 * of that bug).
 *
 * So: one operator token, `SA_API_TOKEN`. When it is set, every route except
 * health, a share link and the public integrity check requires it. When it is
 * not set the service still works — that is the local single-user case, and it
 * is what the dev server and the tests run — but `assertSafeBind` refuses to
 * listen on anything but loopback without a token, so an unauthenticated
 * deployment cannot happen by forgetting one variable.
 *
 * The comparison is on SHA-256 digests rather than the raw strings so that
 * `timingSafeEqual` gets two buffers of the same length whatever was sent;
 * comparing unequal lengths throws, which would itself leak the length.
 */

/**
 * Routes that do not need the token.
 *
 * `/api/download` is here for a mechanical reason: the dossier export is a
 * form POST into a hidden frame, because that is the only way to hand a file
 * to the browser's download manager without depending on a live user gesture.
 * A form cannot set an Authorization header. The endpoint only reflects bytes
 * back to the caller — it reads no stored audit, reaches no network — so the
 * exposure is a bounded echo of what was posted, rate-limited like the rest.
 */
const OPEN_PATHS = new Set(["/api/health", "/api/download"]);
/** Read-only, token-addressed routes that exist to be opened by someone who is
 *  not the operator: the customer checking a dossier, and the person a share
 *  link was handed to. Their secret is the id or the token itself. */
const OPEN_PREFIXES = [
  /^\/api\/share\//,
  /^\/api\/verify\//,
  // The classification tables. They describe vendors, not customers: the same
  // bytes for every caller, and the reason to publish them is that a client
  // wants to diff them against their own allowlist without holding a token.
  /^\/api\/knowledge(\/|$)/,
];

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function tokenConfigured(): boolean {
  return config.server.apiToken.length > 0;
}

/** True when `header` carries the configured token, or when none is set. */
export function authorized(header: string | string[] | undefined): boolean {
  const expected = config.server.apiToken;
  if (!expected) return true;
  const raw = (Array.isArray(header) ? header[0] : header)?.trim() ?? "";
  const presented = /^bearer\s+/i.test(raw)
    ? raw.replace(/^bearer\s+/i, "")
    : "";
  if (!presented) return false;
  return timingSafeEqual(digest(presented), digest(expected));
}

export function isOpenPath(path: string): boolean {
  return (
    OPEN_PATHS.has(path) || OPEN_PREFIXES.some((pattern) => pattern.test(path))
  );
}

export function requireOperator(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!tokenConfigured() || isOpenPath(req.path)) {
    next();
    return;
  }
  if (authorized(req.headers.authorization)) {
    next();
    return;
  }
  res.setHeader("WWW-Authenticate", 'Bearer realm="sovereign-auditor"');
  res.status(401).json({
    error:
      "This audit service requires an operator token. Send it as `Authorization: Bearer <token>`; the token is SA_API_TOKEN on the server.",
    code: "unauthorized",
  });
}

/**
 * Whether a bind address is reachable from beyond this machine.
 *
 * `0.0.0.0` and `::` are the wildcard binds, and both mean "every interface",
 * so they count as public however local they look in a config file.
 */
export function isLoopbackBind(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return (
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]" ||
    host === "localhost"
  );
}

/**
 * Refuse to start an unauthenticated service on a public interface.
 *
 * Called before `listen`, because the alternative — starting anyway and
 * printing a warning — is the failure mode where a deployment is wide open and
 * nobody reads stdout.
 */
export function assertSafeBind(hostname: string): void {
  if (tokenConfigured() || config.server.allowInsecureBind) return;
  if (isLoopbackBind(hostname)) return;
  throw new Error(
    [
      `Refusing to listen on ${hostname} without SA_API_TOKEN.`,
      "An unauthenticated audit API on a public interface lets anyone crawl from this host's network, read every stored audit and send mail under this operator's domain.",
      "Set SA_API_TOKEN to a long random value (the browser UI prompts for it), or set SA_ALLOW_INSECURE_BIND=1 if this instance is genuinely reachable by you alone.",
    ].join(" "),
  );
}
