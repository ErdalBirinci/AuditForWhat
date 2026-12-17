import type { NextFunction, Request, Response } from "express";

/**
 * A per-caller ceiling for the routes that cost something.
 *
 * The expensive routes are not equally expensive: starting an audit spends a
 * crawl, a browser and a few minutes of a CPU; delivering a dossier sends mail
 * under the operator's domain; downloading one moves a file. And every route
 * parsed a 64mb body before any of this existed, which is a memory spike
 * anybody could ask for repeatedly.
 *
 * This is deliberately a fixed window in process memory, not a distributed
 * limiter. It is the boundary of one process — the same scope the queue and
 * the store have — and it is honest about that: behind a proxy that fronts
 * several of these, the limit is per instance. Anything stronger belongs with
 * whatever runs in front of the service.
 */
export interface RateLimitOptions {
  windowMs?: number;
  /** Requests allowed per window per caller. `0` disables the limit. */
  max: number;
  /** Distinguishes two limiters that share an address. */
  name?: string;
}

interface Window {
  count: number;
  resetAt: number;
}

export function clientKey(req: Request, name: string): string {
  // `req.ip` is the socket address unless `trust proxy` is set, which this app
  // does not set: an X-Forwarded-For header is caller-controlled and must not
  // be able to mint a fresh quota per request.
  return `${name}|${req.ip ?? "unknown"}`;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: number;
  windowMs: number;
}

export type RateLimiter = ((
  req: Request,
  res: Response,
  next: NextFunction,
) => void) & {
  /** Read the caller's remaining budget without spending any of it. */
  peek: (req: Request) => RateLimitInfo;
};

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const windowMs = options.windowMs ?? 60_000;
  const name = options.name ?? "default";
  const windows = new Map<string, Window>();
  let lastSweep = Date.now();

  const rateLimit = (req: Request, res: Response, next: NextFunction): void => {
    if (options.max <= 0) {
      next();
      return;
    }

    const now = Date.now();
    // Bounded memory: expired windows are dropped once a minute rather than
    // accumulating one entry per address that ever knocked.
    if (now - lastSweep > windowMs) {
      for (const [key, window] of windows) {
        if (window.resetAt <= now) windows.delete(key);
      }
      lastSweep = now;
    }

    const key = clientKey(req, name);
    const current = windows.get(key);
    const window =
      current && current.resetAt > now
        ? current
        : { count: 0, resetAt: now + windowMs };

    window.count += 1;
    windows.set(key, window);

    const remaining = Math.max(0, options.max - window.count);
    res.setHeader("X-RateLimit-Limit", String(options.max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader(
      "X-RateLimit-Reset",
      String(Math.ceil(window.resetAt / 1000)),
    );

    if (window.count > options.max) {
      const retryAfter = Math.max(1, Math.ceil((window.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      res.status(429).json({
        error: `Too many requests to this route. Try again in ${retryAfter}s, or raise the matching RATE_LIMIT_* variable if this caller is meant to do more.`,
        code: "rate-limited",
      });
      return;
    }

    next();
  };

  rateLimit.peek = (req: Request): RateLimitInfo => {
    const now = Date.now();
    if (options.max <= 0) {
      return { limit: 0, remaining: 0, resetAt: now + windowMs, windowMs };
    }
    const current = windows.get(clientKey(req, name));
    if (current && current.resetAt > now) {
      return {
        limit: options.max,
        remaining: Math.max(0, options.max - current.count),
        resetAt: current.resetAt,
        windowMs,
      };
    }
    return {
      limit: options.max,
      remaining: options.max,
      resetAt: now + windowMs,
      windowMs,
    };
  };

  return rateLimit;
}
