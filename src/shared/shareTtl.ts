/**
 * How long a share link lives.
 *
 * A share link is read access to one dossier, granted to one reader. It was
 * revocable but not expiring, which is the shape of a link that ends up in a
 * mail thread two years later, on a laptop somebody sold, opening a customer's
 * compliance evidence. Ninety days is longer than any review cycle for which a
 * reader needs the document and shorter than the retention period the privacy
 * page states.
 *
 * The rule is shared between the engine, which enforces it, and the console,
 * which has to say when a link stops working. Two implementations of "when does
 * this expire" would disagree on the day one of them was edited.
 */
export const DEFAULT_SHARE_TTL_DAYS = 90;

/**
 * The instant a link created at `createdAt` stops opening its dossier.
 *
 * `nowMs` is only ever supplied by a test: a token whose creation date cannot
 * be read is dated from the moment it is asked about, and pinning that moment
 * is the difference between a deterministic assertion and a race.
 */
export function shareExpiry(
  createdAt: string,
  ttlDays: number,
  nowMs: number = Date.now(),
): string {
  const started = Date.parse(createdAt);
  const base = Number.isFinite(started) ? started : nowMs;
  const days =
    Number.isFinite(ttlDays) && ttlDays > 0 ? ttlDays : DEFAULT_SHARE_TTL_DAYS;
  return new Date(base + days * 86_400_000).toISOString();
}

/** True once the link is past its date. An unparsable date is treated as
 *  expired: a token whose lifetime cannot be established is not one to honour. */
export function shareExpired(
  expiresAt: string | null,
  now: number = Date.now(),
): boolean {
  if (!expiresAt) return true;
  const at = Date.parse(expiresAt);
  return !Number.isFinite(at) || at <= now;
}

/** Whole days left, rounded up, for the console's "expires in N days". */
export function shareDaysLeft(
  expiresAt: string,
  now: number = Date.now(),
): number {
  const at = Date.parse(expiresAt);
  if (!Number.isFinite(at)) return 0;
  return Math.max(0, Math.ceil((at - now) / 86_400_000));
}
