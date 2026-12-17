/**
 * Which public page a URL names, if any.
 *
 * Two routes exist outside the auditor — a share link and the verify form —
 * and on a static host neither has a file, so they arrive either directly as a
 * pathname or through the 404 fallback with the path in `?p=`. Both spellings
 * have to resolve to the same route, and so does every reasonable spelling of
 * the route itself: `/verify`, `/verify/` and `/AuditForWhat/verify/` all mean
 * the same page, and only the last one is what the footer actually links to.
 *
 * This lives apart from `App` because the rule is a promise to the outside
 * world — a link somebody saved — and a promise that can only be exercised by
 * rendering the whole application is one that breaks quietly.
 */
export interface PublicRoute {
  /** The path below the site's base, without a trailing slash: "/verify". */
  path: string;
  /** Set when the path arrived in `?p=`, so the address bar can be repaired. */
  restored: string | null;
}

export function resolvePublicRoute(
  pathname: string,
  search: string,
  base: string,
): PublicRoute {
  const fallback = new URLSearchParams(search).get("p");
  const raw = fallback ?? pathname;
  const trimmedBase = base.replace(/\/+$/, "");
  const withoutBase =
    trimmedBase && raw.startsWith(trimmedBase)
      ? raw.slice(trimmedBase.length)
      : raw;
  const path = withoutBase.replace(/\/+$/, "") || "/";
  return { path, restored: fallback };
}
