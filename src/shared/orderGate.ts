/**
 * What the sales form and the checkout endpoint both mean by "the site's host".
 *
 * The form prints the hostname a buyer typed and the endpoint records the site
 * it was quoted for; both read the same function, so the two cannot disagree
 * about what `www.example.com` or a trailing dot names.
 *
 * There is no address rule here any more. A report goes to whatever inbox the
 * buyer names, on whatever domain, so nothing pairs the site with the address.
 *
 * Nothing here reads the environment or touches the network: both callers run
 * it on strings a person typed, and the browser bundle imports this file.
 */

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
