/**
 * The operator token, when the API wants one.
 *
 * A deployed audit service answers 401 without `Authorization: Bearer <token>`
 * (see server/auth.ts). The token is entered once by the person using the
 * browser and kept in local storage — not in the bundle, where it would be
 * public, and not in a cookie, where it would be sent to every origin the page
 * talks to.
 *
 * Local development needs none of this: a service started on loopback without
 * `SA_API_TOKEN` accepts everything, and this module then contributes nothing
 * to a request.
 */

import { publicRouteKind, resolvePublicRoute } from "./publicRoute";

const KEY = "sa.operatorToken";

/** Announced when a request comes back 401, so the prompt can reappear. */
export const UNAUTHORIZED_EVENT = "sa:unauthorized";

export function readToken(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    // Private mode, or storage disabled: the request goes out unauthenticated
    // and the server's 401 is what the operator sees.
    return "";
  }
}

export function writeToken(value: string): void {
  try {
    const token = value.trim();
    if (token) window.localStorage.setItem(KEY, token);
    else window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to do; the next request will simply be refused again */
  }
}

export function clearToken(): void {
  writeToken("");
}

/** The header a request needs, or nothing when no token is stored. */
export function authorizationHeader(): Record<string, string> {
  const token = readToken();
  return token ? { authorization: `Bearer ${token}` } : {};
}

/** True on the routes an outside reader opens with no operator token. */
export function isPublicSurface(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const env = import.meta.env as { BASE_URL?: string } | undefined;
    const route = resolvePublicRoute(
      window.location.pathname,
      window.location.search,
      String(env?.BASE_URL ?? "/"),
    );
    return publicRouteKind(route.path) !== null;
  } catch {
    return false;
  }
}

export function announceUnauthorized(): void {
  // A shared dossier is read by a customer, not an operator: a 401 from any
  // request it makes must not replace the report with a token prompt.
  if (isPublicSurface()) return;
  try {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  } catch {
    /* a host with no window (a test) has nothing to announce to */
  }
}
