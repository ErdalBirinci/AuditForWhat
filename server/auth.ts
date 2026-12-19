import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config, operatorSecrets } from "./config.js";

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
 * So: one operator token, `SA_API_TOKEN`. When it is set, every API route
 * except health, a download the browser posts as a form, a share link and the
 * public integrity check requires it — the served UI does not, because a
 * browser loading a page cannot send a header and a bundle of public files is
 * not a capability (see `requireOperator`). When it is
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
const OPEN_PATHS = new Set([
  "/api/health",
  "/api/download",
  // The sales page's three anonymous calls. The first makes this process fetch
  // one public page on a caller's behalf and is limited and SSRF-checked for
  // exactly that reason; the other two read counts and write a count.
  "/api/precheck",
  /* The same check as a page, for someone who has just typed their address
     into it. Open for the same reason the check is — it is the free offer — and
     guarded the same way: a rate limit, the target check, and nothing stored
     but the address the caller chose to send. */
  "/api/precheck/report",
  /* The public demo's own audit route.

     The demo screen is not a token prompt and cannot become one: the visitor
     is being shown what the product does. So it gets one open start route and
     one lookup by the unguessable id of a just-finished demo run, so a client
     whose stream detached can still receive its own result. Everything else
     stays behind the operator token and nothing on this route can list the
     store back. */
  "/api/demo/audits",
  /* How many demo runs this caller has left in the current window. Counts
     only, no target and no id, so the demo screen can show the visitor the
     ceiling before they spend a run on it. */
  "/api/demo/quota",
  /* Operational counts for a monitoring scrape: queue depth, store size and
     run outcomes. No target, no audit id and no customer field. */
  "/api/metrics",
  "/api/stats/distribution",
  /* The sales page's case cards. Counts and outcomes, no target and no id: the
     same bytes for every reader, and the page that makes the claim has to be
     able to show the record it makes it from. */
  "/api/stats/cases",
  "/api/funnel",
  // The two order endpoints. A customer has no token and Stripe has no token:
  // what guards them is the rate limit and, for the webhook, the signature.
  "/api/checkout",
  "/api/webhook",
  // The buyer coming back for the credits already paid for. Open because the
  // caller is a customer with no operator token and should never need one: the
  // code proves the mailbox, and the token it returns is the capability. Each
  // route is rate-limited, and none of them names an address the caller did not
  // already prove.
  "/api/credits/request",
  "/api/credits/session",
  "/api/credits/me",
  "/api/credits/order",
]);
/** Read-only, token-addressed routes that exist to be opened by someone who is
 *  not the operator: the customer checking a dossier, and the person a share
 *  link was handed to. Their secret is the id or the token itself. */
const OPEN_PREFIXES = [
  /*
   * The read-only client surface. Open to the operator middleware because the
   * caller is a client with a scoped token and no operator token; each handler
   * checks that token itself and filters by the client id it names. A path
   * that answered 401 to every client would make the token unusable, and a
   * path admitted without that check would be the whole store.
   */
  /^\/api\/client\//,
  /^\/api\/share\//,
  /^\/api\/verify\//,
  // The classification tables. They describe vendors, not customers: the same
  // bytes for every caller, and the reason to publish them is that a client
  // wants to diff them against their own allowlist without holding a token.
  /^\/api\/knowledge(\/|$)/,
  // A finished demo audit, addressed only by the random id minted for that
  // run (kept for 30 minutes in memory, rate-limited like other report reads).
  /^\/api\/demo\/audits\//,
];

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Every token this deployment accepts, from `operatorSecrets()`: the configured
 * `SA_API_TOKEN` first and `SA_API_TOKENS` after it. Each derived token is
 * admitted on the same footing — the question is whether the caller is an
 * operator, not which one.
 */
export function tokenConfigured(): boolean {
  return operatorSecrets().length > 0;
}

/**
 * True when `header` carries one of the accepted tokens, or when none is set.
 *
 * Every candidate is compared, without an early exit, so the response time does
 * not depend on which token matched — or on whether one did.
 */
export function authorized(header: string | string[] | undefined): boolean {
  const accepted = operatorSecrets();
  if (accepted.length === 0) return true;
  const raw = (Array.isArray(header) ? header[0] : header)?.trim() ?? "";
  const presented = /^bearer\s+/i.test(raw)
    ? raw.replace(/^bearer\s+/i, "")
    : "";
  if (!presented) return false;
  const presentedDigest = digest(presented);
  let matched = false;
  for (const token of accepted) {
    if (timingSafeEqual(presentedDigest, digest(token))) matched = true;
  }
  return matched;
}

export function isOpenPath(path: string): boolean {
  return (
    OPEN_PATHS.has(path) || OPEN_PREFIXES.some((pattern) => pattern.test(path))
  );
}

/**
 * Headers a tunnel or a reverse proxy adds on the way in.
 *
 * Their presence is the one reliable statement that this request did not come
 * from this machine: a loopback client sends none of them, and cloudflared,
 * Caddy and nginx each add at least one. Nothing here is trusted for
 * authorisation — a caller can forge all of them — but "somebody forwarded
 * this" is exactly what an operator needs to be told when the API behind it
 * has no token, and it fails closed, so a forged header costs a caller access
 * rather than granting it.
 */
const PROXY_HEADERS = [
  "cf-connecting-ip",
  "cf-ray",
  "x-forwarded-for",
  "x-real-ip",
  "forwarded",
];

function arrivedThroughProxy(req: Request): boolean {
  return PROXY_HEADERS.some((name) => Boolean(req.headers[name]));
}

/** True when the path is part of the API this token protects. */
function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

export function requireOperator(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  /*
   * The token protects the API, not the files beside it.
   *
   * This used to run on every request, which broke the one deployment that
   * serves the UI from the same process: the browser asks for `/` with no
   * `Authorization` header and cannot send one, so the container answered 401
   * to its own index.html. The gate below the page was then unreachable, and
   * the only way to see the interface was to start the service without a
   * token — which is the opposite of the intent. `/api/*` is the surface that
   * reads audits, crawls third parties and sends mail; a hashed JavaScript
   * bundle is not a capability.
   */
  if (!isApiPath(req.path)) {
    next();
    return;
  }

  if (!tokenConfigured()) {
    /*
     * No token, and something in front of this process.
     *
     * `assertSafeBind` refuses to listen on a public interface without a
     * token, and that check is about the listener rather than about reach: a
     * process bound to 127.0.0.1 behind `cloudflared tunnel` is on the public
     * internet while looking perfectly loopback from the inside. So the second
     * lock is here — a forwarded request with no token configured is refused
     * outright, health included: an operator who opens the address and reads
     * the refusal learns what to fix, and a stranger who opens it learns
     * nothing. The escape hatch is the same one that already exists for a
     * genuinely private bind.
     */
    if (arrivedThroughProxy(req) && !config.server.allowInsecureBind) {
      res.status(503).json({
        error:
          "This audit service is reachable through a proxy or tunnel but has no SA_API_TOKEN, so it is refusing every request. Set SA_API_TOKEN on the engine — `npm run token:derive` produces the one the console expects — or set SA_ALLOW_INSECURE_BIND=1 if this instance is genuinely reachable by you alone.",
        code: "token-required",
      });
      return;
    }
    next();
    return;
  }

  if (isOpenPath(req.path)) {
    next();
    return;
  }
  if (authorized(req.headers.authorization)) {
    next();
    return;
  }
  res.setHeader("WWW-Authenticate", 'Bearer realm="auditforwhat"');
  res.status(401).json({
    error:
      "This audit service requires an operator token. Send it as `Authorization: Bearer <token>`; the token is SA_API_TOKEN on the server, or one of the tokens in SA_API_TOKENS.",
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
