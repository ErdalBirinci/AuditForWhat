import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Credentials for one authorised audit, without a second code path.
 *
 * `CRAWL_EXTRA_HEADERS` and `CRAWL_EXTRA_COOKIES` already exist, but they are
 * process-wide: an engine auditing two clients cannot give one of them a
 * session and the other none, and a staging review needs exactly that. Adding
 * an argument to every transport function would have touched every phase; an
 * async context does not, and it keeps the value out of the record — nothing
 * here is serialised, logged or filed.
 *
 * The transport merges these after its own browser-shaped defaults and before
 * the call site's explicit headers, so a per-request credential behaves exactly
 * like the operator's standing one. It is a *credential*, not a bypass: the
 * target guard has already refused a private address before an audit starts,
 * and the reserved names below keep a header from rewriting the request itself.
 */

export interface AuditCredentials {
  headers: Record<string, string>;
  cookies: string[];
}

const storage = new AsyncLocalStorage<AuditCredentials>();

/**
 * Names that decide *how* the request is addressed rather than who is asking.
 *
 * `host` would let a caller reach a virtual host the target guard never saw;
 * `content-length` and `transfer-encoding` would desynchronise the body; and
 * the connection-level names belong to the client. `authorization` is allowed
 * on purpose — HTTP Basic over a staging site is the ordinary case.
 */
const RESERVED = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "proxy-authorization",
  "proxy-connection",
]);

const HEADER_NAME = /^[a-z0-9!#$%&'*+.^_`|~-]{1,64}$/i;

export function auditCredentials(): AuditCredentials | null {
  return storage.getStore() ?? null;
}

export function withAuditCredentials<T>(
  credentials: AuditCredentials | null,
  fn: () => T,
): T {
  if (!credentials) return fn();
  return storage.run(credentials, fn);
}

/**
 * Read `credentials` from a request body.
 *
 * Refused rather than filtered when malformed: an operator who typed a header
 * wrong should learn at the request, not from a 403 six phases later. The
 * message names the field and never echoes the value.
 */
export function parseCredentials(input: unknown): {
  credentials: AuditCredentials | null;
  error?: string;
} {
  if (input === undefined || input === null) {
    return { credentials: null };
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    return {
      credentials: null,
      error: "`credentials` must be an object with `headers` and/or `cookies`.",
    };
  }
  const raw = input as { headers?: unknown; cookies?: unknown };
  const headers: Record<string, string> = {};

  if (raw.headers !== undefined) {
    if (
      !raw.headers ||
      typeof raw.headers !== "object" ||
      Array.isArray(raw.headers)
    ) {
      return {
        credentials: null,
        error: "`credentials.headers` must be an object.",
      };
    }
    const entries = Object.entries(raw.headers as Record<string, unknown>);
    if (entries.length > 20) {
      return {
        credentials: null,
        error: "`credentials.headers` accepts at most 20 headers.",
      };
    }
    for (const [name, value] of entries) {
      const lower = name.trim().toLowerCase();
      if (!HEADER_NAME.test(lower)) {
        return {
          credentials: null,
          error: `\`${name}\` is not a valid header name.`,
        };
      }
      if (RESERVED.has(lower)) {
        return {
          credentials: null,
          error: `\`${name}\` cannot be supplied as an audit credential: it changes how the request is routed rather than who is asking.`,
        };
      }
      if (
        typeof value !== "string" ||
        value.length === 0 ||
        value.length > 2048
      ) {
        return {
          credentials: null,
          error: `The value of \`${name}\` must be a non-empty string under 2048 characters.`,
        };
      }
      if (/[\r\n]/.test(value)) {
        return {
          credentials: null,
          error: `The value of \`${name}\` must not contain a line break.`,
        };
      }
      headers[lower] = value;
    }
  }

  const cookies: string[] = [];
  if (raw.cookies !== undefined) {
    if (!Array.isArray(raw.cookies)) {
      return {
        credentials: null,
        error: "`credentials.cookies` must be a list of `name=value` strings.",
      };
    }
    if (raw.cookies.length > 20) {
      return {
        credentials: null,
        error: "`credentials.cookies` accepts at most 20 cookies.",
      };
    }
    for (const cookie of raw.cookies) {
      if (
        typeof cookie !== "string" ||
        cookie.length > 4096 ||
        !/^[^=;,\s]+=[^;]*$/.test(cookie.trim()) ||
        /[\r\n]/.test(cookie)
      ) {
        return {
          credentials: null,
          error:
            "Every entry in `credentials.cookies` must be a `name=value` pair.",
        };
      }
      cookies.push(cookie.trim());
    }
  }

  if (Object.keys(headers).length === 0 && cookies.length === 0) {
    return {
      credentials: null,
      error: "`credentials` was supplied but carries no header or cookie.",
    };
  }
  return { credentials: { headers, cookies } };
}
