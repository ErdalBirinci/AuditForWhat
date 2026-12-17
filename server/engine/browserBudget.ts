export const BROWSER_RETRY_FLOOR_MS = 25_000;

export interface BrowserBudget {
  /** Absolute timestamp after which no render may start. */
  readonly until: number;
  /** Milliseconds left at `now`. */
  remaining(now?: number): number;
  /** Whether a new browser render may start. */
  canStart(now?: number): boolean;
  /** Whether discarding the profile and retrying once is still worth it. */
  canRetry(now?: number): boolean;
}

/**
 * Wall-clock ceiling for browser transports in one crawl.
 *
 * A target that refuses the browser transport on every page would otherwise
 * spend a full render (and a profile reset) per page and keep the crawl silent
 * for minutes. A retry is allowed only while enough budget remains for another
 * render attempt.
 */
export function createBrowserBudget(
  budgetMs: number,
  startAt = Date.now(),
): BrowserBudget {
  const until = startAt + Math.max(0, budgetMs);
  const remaining = (now = Date.now()) => until - now;
  return {
    until,
    remaining,
    canStart: (now = Date.now()) => remaining(now) > 0,
    canRetry: (now = Date.now()) => remaining(now) > BROWSER_RETRY_FLOOR_MS,
  };
}
