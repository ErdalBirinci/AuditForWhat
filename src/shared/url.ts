/**
 * What counts as a site, and what counts as an address.
 *
 * Three places asked these two questions on their own: the sales form, the
 * Vercel order functions, and the audit service. Two of them had already
 * drifted — the browser's copy had no length limit at all, so a 3000-character
 * URL or a 5000-character email passed the form and was rejected later by a
 * server with a status the person reading the form could not act on.
 *
 * The `unknown`-shaped pair from the order functions is the one kept, because
 * those were the limits actually being enforced. The two callers sit at
 * different distances from trust — the browser's check is advisory, the
 * server's is the one that matters — but that is not a reason for two
 * definitions: disagreement about what a valid address even *is* is a bug
 * wherever it happens, and it is only visible from one of the two sides.
 *
 * It lives under `src/` rather than in a directory of its own because
 * `tsconfig.json` already includes `src`, and `tsconfig.server.json` pulls in
 * whatever its roots import — so both programs type-check this file without a
 * third configuration that would itself have to keep in step. The test glob
 * picks up the test beside it for the same reason.
 *
 * The glob cannot be named in the comment above: its path contains a star
 * immediately followed by a slash, and a block comment has no way to escape
 * that sequence — it closes the comment wherever it appears. Writing it out
 * there ended this comment mid-sentence and turned the rest of the file into
 * a syntax error, which the type-checker reported three lines down as
 * "Expression expected". Hence the wording.
 */

/**
 * The longest string that may be offered as a site.
 *
 * Exported because the audit service enforces the same ceiling before
 * starting a crawl, and two literals of the same number in two files is one
 * number too many: if one of them is ever raised, the other becomes a
 * rejection of something the first one just built.
 */
export const MAX_URL_LENGTH = 2048;

/** RFC 5321's path limit. The address works up to it and no further. */
export const MAX_EMAIL_LENGTH = 320;

/** Accepts `example.com` or a full URL. Returns an absolute URL, or null. */
export function normalizeSite(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > MAX_URL_LENGTH) return null;

  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    if (!parsed.hostname.includes(".")) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * The site a target names, folded so two spellings of one host compare equal.
 *
 * Three places need this answer and they must give the same one: the engine
 * decides which removals belong to the dossier it is reading, the console
 * decides which removals belong under a trend row, and both are looking at
 * strings written at different times — a canonical URL on one side, the target
 * as somebody typed it on the other. `www.` is folded because a customer's
 * site does not become two sites because one record was opened with the prefix.
 *
 * A value that will not parse folds to nothing and therefore matches nothing,
 * which is the safe direction: a removal shown under the wrong site would be a
 * false statement about somebody else's audit.
 */
export function hostKey(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    return new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    ).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Whether `raw` is a string that looks like a deliverable address.
 *
 * A type predicate rather than a boolean because the server narrows with it:
 * `if (!validEmail(email))` both rejects the request and proves to the
 * compiler that the branch it continues past holds a string. Returning plain
 * `boolean` here would push `typeof` checks back onto every caller.
 */
export function validEmail(raw: unknown): raw is string {
  return (
    typeof raw === "string" &&
    /^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(raw.trim()) &&
    raw.trim().length <= MAX_EMAIL_LENGTH
  );
}
