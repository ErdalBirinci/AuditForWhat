/**
 * The address a printed dossier sends a reader to.
 *
 * It used to be the engine's JSON endpoint — `/api/verify/<id>` — so the QR
 * code on the page opened a wall of JSON on a phone, and the address printed
 * beside it was a machine's answer to a question the reader had not been able
 * to ask yet. The page a person wants is the verification form with the audit
 * id already filled in; the endpoint is what that form calls.
 *
 * Two rules keep this honest:
 *
 *  - the route is the public page, never the API (`/verify/`, under whatever
 *    base the build is mounted at), so the link works for a reader with no
 *    operator token and no knowledge of the API;
 *  - the audit id travels as `audit=`, which is the parameter the page reads,
 *    rather than a bare path segment that a wrong guess could edit into
 *    another dossier's id.
 */
export function verifyPageBase(origin?: string): string {
  const env = import.meta.env as { BASE_URL?: string } | undefined;
  const mounted = String(env?.BASE_URL ?? "/").replace(/\/*$/, "/");
  if (!origin) return mounted;
  return `${origin.replace(/\/+$/, "")}${mounted}`;
}

/** The readable verification page for one audit, with its id pre-filled. */
export function verifyPageUrl(auditId: string, base: string): string {
  const root = base.replace(/\/+$/, "");
  const query = new URLSearchParams({ audit: auditId }).toString();
  return `${root}/verify/?${query}`;
}
