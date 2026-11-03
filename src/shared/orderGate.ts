/**
 * What the sales form and the checkout endpoint both mean by "this address
 * belongs to this site", and by "this is a code".
 *
 * The form draws a disabled button from these answers and the endpoint refuses
 * a body that fails them, so the two have to be the same function. A copy at
 * each side would drift the moment one of them learned about a subdomain, and
 * the drift would show up as a button a buyer can press and a server that
 * refuses — the one failure this pair exists to prevent.
 *
 * Nothing here reads the environment or touches the network: both callers run
 * it on strings a person typed, and the browser bundle imports this file.
 */

/** Six digits. Long enough that guessing is not a strategy at the endpoint's
 *  rate limit, short enough to retype from a mail on a phone. */
export const CODE_LENGTH = 6;

/**
 * A hostname in the form comparisons use: lower case, no trailing dot, no
 * `www.` prefix.
 *
 * `www.` is folded because a customer's site does not become two sites because
 * one of the two spellings was used — the same reason `hostKey` in ./url folds
 * it for the engine's records.
 */
export function foldHost(host: unknown): string {
  if (typeof host !== "string") return "";
  return host
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");
}

/** The host a site address names, or "" when it does not parse. */
export function siteHost(site: unknown): string {
  if (typeof site !== "string") return "";
  const value = site.trim();
  if (!value) return "";
  try {
    return foldHost(
      new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
        .hostname,
    );
  } catch {
    return "";
  }
}

/** The domain half of an address, or "" when there is no `@`. */
export function emailHost(email: unknown): string {
  if (typeof email !== "string") return "";
  const value = email.trim();
  const at = value.lastIndexOf("@");
  if (at <= 0 || at === value.length - 1) return "";
  return foldHost(value.slice(at + 1));
}

/**
 * Whether `email` is on the domain of `site`.
 *
 * Equal is the common case. The two suffix rules cover the shapes real
 * businesses use: a report to `name@example.com` about `shop.example.com`, and
 * a report to `name@corp.example.com` about `example.com`. Both are the same
 * organisation, and neither is reachable by a stranger, which is what the rule
 * is for — the audit is a measurement of a site the buyer claims, and the
 * inbox is the proof they can receive its result.
 *
 * A bare suffix test would let `notexample.com` through, so the comparisons
 * are made on whole labels.
 */
export function emailMatchesSite(site: unknown, email: unknown): boolean {
  const siteDomain = siteHost(site);
  const mailDomain = emailHost(email);
  if (siteDomain === "" || mailDomain === "") return false;
  return (
    mailDomain === siteDomain ||
    siteDomain.endsWith(`.${mailDomain}`) ||
    mailDomain.endsWith(`.${siteDomain}`)
  );
}

/**
 * A typed code, reduced to the digits it contains.
 *
 * Codes arrive from a mail client with a stray space or a hyphen as often as
 * they arrive clean, and a person who pasted `123 456` has proved exactly what
 * a person who typed `123456` has proved.
 */
export function normalizeCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

/** Whether `raw` could be a whole code. Says nothing about whether it is the
 *  right one — that answer only exists on the server. */
export function codeIsComplete(raw: unknown): boolean {
  return normalizeCode(raw).length === CODE_LENGTH;
}
