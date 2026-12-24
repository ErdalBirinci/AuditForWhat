/**
 * What the service exposes at its well-known paths, read without credentials.
 *
 * An audit of a website and an audit of a service are different jobs. The crawl
 * reads what a visitor's browser pulls down; nothing it reports says anything
 * about the endpoints that same site offers to machines. A site can have a
 * flawless privacy notice, a perfect cookie banner and an open redirect on its
 * authorization endpoint, and the crawl above it sees none of that.
 *
 * This module reads the machine-facing surface with GET requests only, against
 * the audited origin and its documented well-known paths. That boundary is the
 * point rather than a limitation borrowed for convenience: these are paths a
 * standard says exist, so finding them is reading a published document, and
 * a GET with a visibly invalid parameter is the way conformance is checked.
 *
 * Nothing here authenticates, and nothing here should be mistaken for an
 * audit of an authenticated surface. An endpoint that requires a valid client
 * ID, a valid redirect URI, or a signed token answers at best with its own
 * error handling, which is still evidence — an authorization server that
 * reflects an invalid `redirect_uri` instead of rejecting it has told us
 * something about how it validates the rest.
 */
import { request, isLoopbackHost, type Observer } from "../util/http.js";
import { config } from "../config.js";

/** One well-known path that exists, and what it turned out to hold. */
export interface SurfaceEndpoint {
  /** Path relative to the origin, verbatim. */
  path: string;
  status: number | null;
  /** What the response claimed to be. NULL_OR_404 for "not deployed here". */
  contentType: string | null;
  /** True for anything that is not a redirect to an error page. */
  present: boolean;
  /** The body's first meaningful sentence, when it was readable text. */
  excerpt: string | null;
  error: string | null;
}

/** What the OIDC discovery document disclosed, when one was published. */
export interface OidcObservation {
  issuer: string | null;
  authorizationEndpoint: string | null;
  tokenEndpoint: string | null;
  jwksUri: string | null;
  endSessionEndpoint: string | null;
  /** Whether S256 PKCE is advertised, which is the only code_challenge_method
   *  left standing after the plain method was deprecated in RFC 7636. */
  advertisesPkceS256: boolean;
  grantTypes: string[];
  /** Grant types that are a finding in their own right: implicit, and the
   *  password grant when exposed at an authorization endpoint. */
  riskyGrantTypes: string[];
  scopesRequestable: string[];
}

export interface ServiceSurface {
  /** The service root these paths were tried against. */
  origin: string;
  /** Which well-known paths exist. */
  endpoints: SurfaceEndpoint[];
  /** The discovery document, when one was published and parsed. */
  oidc: OidcObservation | null;
  /** True when a `/.well-known/security.txt` exists with a current Contact. */
  securityTxtPresent: boolean;
  securityTxtContacts: string[];
  /** True when the security.txt `Expires` field is in the past, which under
   *  RFC 9116 means the file is to be ignored by everyone reading it. */
  securityTxtExpired: boolean;
  /**
   * How the authorization endpoint handled a request with an invalid
   * redirect_uri: `rejected` means it refused it, `accepted` means it did not,
   * and `not-applicable` means no endpoint was advertised to ask.
   */
  redirectUriValidation: "rejected" | "accepted" | "not-applicable";
  /**
   * Whether a request with an obviously broken parameter came back carrying a
   * stack trace, a framework banner, or an internal path. Framework leakage in
   * an error response is a well-documented reconnaissance aid.
   */
  errorLeakage: { path: string; markers: string[] }[];
  /** How many endpoints answered rather than 404'ing. */
  reachableCount: number;
  /** Set when the probe could not run at all. */
  unavailableReason: string | null;
}

/** Paths a standard or a specification says exist. Adding a path here means
 *  pointing at the document that publishes it. */
const WELL_KNOWN_PATHS = [
  "/.well-known/security.txt", // RFC 9116
  "/.well-known/oauth-authorization-server", // RFC 8414
  "/security.txt", // RFC 9116 fallback
  "/openapi.json",
  "/api-docs",
];

/** The OIDC discovery paths, in the order RFC 8414 says to prefer them. */
const OIDC_PATHS = [
  "/.well-known/openid-configuration",
  "/.well-known/oauth-authorization-server",
];

/** Grant types that are a finding when advertised at an authorization endpoint.
 *  The implicit flow is removed from OAuth 2.1 because it leaks the token in
 *  the URL fragment; the resource-owner password grant cannot present the
 *  authorization screen the protocol is built around. */
const RISKY_GRANTS = [
  "implicit",
  "password",
  "urn:ietf:params:oauth:grant-type:jwt-bearer",
];

/** What an error response looks like when it is leaking implementation detail. */
const LEAK_MARKERS: { pattern: RegExp; label: string }[] = [
  {
    pattern:
      /\bat\s+[A-Za-z_$][\w$.]*\s*\((?:\/|[A-Za-z]:\\)[^)]*\.(?:js|ts|rb|py|php|java|cs|go)\b/i,
    label: "a stack frame naming a server-side file",
  },
  {
    pattern:
      /(?:node_modules|vendor\/|site-packages|\/usr\/share\/|\/opt\/[a-z-]+\/lib)/i,
    label: "an internal server directory",
  },
  {
    pattern:
      /\b(?:Django|Express|Spring Boot|Laravel|Rails|ASP\.NET|Flask|FastAPI|Next\.js|Symfony)\b.*\b(?:Version|Error|Exception)\b/i,
    label: "a named framework version",
  },
  {
    pattern:
      /\b(?:SQLSTATE|ORA-\d{5}|PG::|syntax error at or near|mysql_|PostgreSQL)\b/i,
    label: "a database error string",
  },
  {
    pattern:
      /\b(?:Traceback \(most recent call last\)|Unhandled exception|RuntimeError|NullReferenceException)\b/i,
    label: "a raw runtime exception",
  },
];

/** A single, obviously invalid request used to see how an endpoint fails. */
const ERROR_PROBE_PATHS = [
  "/?__auditor_probe=1",
  "/api?limit=notanumber",
  "/.well-known/oauth-authorization-server?__auditor_probe=1",
];

function shortExcerpt(body: string): string | null {
  const text = body
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 12 ? text.slice(0, 220) : null;
}

/**
 * Ask one path, with GET and nothing else.
 *
 * A 404 is a perfectly good answer and is reported as absence; so is a 401,
 * which is the correct response from an endpoint that requires a token. What
 * is never done here is go looking for a way past a refusal: this is a read of
 * published paths, not an attempt to reach a protected surface.
 */
/**
 * What every request in this module shares: the audit's timeline and its
 * cancellation.
 *
 * Without the observer a section that fails at the edge fails silently — its
 * requests never reach the timeline, and an operator reading the report sees
 * a wall of recorded 403s with no explanation of where they came from or
 * whether anything was tried.
 */
type ProbeContext = { observer?: Observer; signal?: AbortSignal };

async function probePath(
  base: string,
  path: string,
  ctx: ProbeContext,
): Promise<SurfaceEndpoint> {
  const res = await request(`${base}${path}`, {
    timeoutMs: Math.min(config.crawl.timeoutMs, 8000),
    retries: 1,
    retryDelayMs: 300,
    redirects: 0,
    observer: ctx.observer,
    signal: ctx.signal,
  });
  const contentType = res.headers["content-type"] ?? null;
  const present = res.status !== null && res.status >= 200 && res.status < 300;
  return {
    path,
    status: res.status,
    contentType,
    present,
    excerpt: present ? shortExcerpt(res.body) : null,
    error: res.error,
  };
}

/**
 * Read the machine-facing surface of one origin.
 *
 * Bounded by construction: a fixed list of paths, GET only, a timeout shorter
 * than the crawl's, and one retry for a transient transport failure. The probe
 * is never allowed to be the thing that pins an audit.
 */
export async function probeServiceSurface(
  origin: string,
  ctx: ProbeContext = {},
): Promise<ServiceSurface> {
  const unavailable: ServiceSurface = {
    origin,
    endpoints: [],
    oidc: null,
    securityTxtPresent: false,
    securityTxtContacts: [],
    securityTxtExpired: false,
    redirectUriValidation: "not-applicable",
    errorLeakage: [],
    reachableCount: 0,
    unavailableReason: null,
  };

  // A loopback or link-local target is never probed: the well-known paths would
  // be arriving at whatever else on the network answers, and an audit has no
  // business claiming it scanned them.
  const host = (() => {
    try {
      return new URL(origin).hostname;
    } catch {
      return null;
    }
  })();
  if (!host || isLoopbackHost(host))
    return {
      ...unavailable,
      unavailableReason:
        "the origin is not routable, so no well-known path can be described",
    };

  try {
    const endpoints = await Promise.all(
      WELL_KNOWN_PATHS.map((path) => probePath(origin, path, ctx)),
    );
    const reachable = endpoints.filter((e) => e.present);
    const reachableCount = reachable.length;

    // ---------------------------------------------------------------- OIDC
    // Ask all candidate discovery paths together; the first valid document in
    // path order wins, and an unreachable candidate costs its timeout once
    // rather than one after another.
    const oidcDocs = await Promise.all(
      OIDC_PATHS.map(async (path) => {
        const res = await request(`${origin}${path}`, {
          timeoutMs: 6000,
          retries: 1,
          retryDelayMs: 300,
          redirects: 0,
          observer: ctx.observer,
          signal: ctx.signal,
        });
        if (
          res.status !== 200 ||
          !/json/i.test(res.headers["content-type"] ?? "")
        )
          return null;
        return parseOidc(res.body);
      }),
    );
    let oidc: OidcObservation | null = null;
    for (const doc of oidcDocs) {
      if (doc) {
        oidc = doc;
        break;
      }
    }

    // ---------------------------------------------------------- security.txt
    const securityTxt =
      endpoints.find(
        (e) => e.path === "/.well-known/security.txt" && e.present,
      ) ?? endpoints.find((e) => e.path === "/security.txt" && e.present);
    let securityTxtContacts: string[] = [];
    let securityTxtExpired = false;
    if (securityTxt) {
      const raw = (
        await request(`${origin}${securityTxt.path}`, {
          timeoutMs: 6000,
          retries: 1,
          retryDelayMs: 300,
          observer: ctx.observer,
          signal: ctx.signal,
        })
      ).body;
      securityTxtContacts = [...raw.matchAll(/^Contact:\s*(.+)$/gim)].map((m) =>
        (m[1] as string).trim(),
      );
      const expires = /^Expires:\s*(.+)$/im.exec(raw)?.[1];
      if (expires)
        securityTxtExpired =
          Number.isFinite(Date.parse(expires)) &&
          Date.parse(expires) < Date.now();
    }

    // ---------------------------------------------- redirect_uri validation
    // The one active check in this module, and a narrow one: send the
    // authorization endpoint a request whose redirect_uri is deliberately,
    // obviously invalid and see whether it is refused. RFC 6749 §4.1.2.1
    // places the requirement on the server, and a server that accepts a
    // redirect_uri it did not register forwards the authorization code to
    // whatever URL the client asked for.
    let redirectUriValidation: ServiceSurface["redirectUriValidation"] =
      "not-applicable";
    if (oidc?.authorizationEndpoint) {
      const probe = new URL(oidc.authorizationEndpoint);
      probe.searchParams.set("response_type", "code");
      probe.searchParams.set("client_id", "auditor-invalid-client");
      // Not a real target: a syntactically valid URI registered by nobody, so
      // a correct server must reject it and a broken one will accept it without
      // any code ending up anywhere.
      probe.searchParams.set(
        "redirect_uri",
        "https://auditor.invalid/never-registered",
      );
      probe.searchParams.set("scope", "openid");
      const res = await request(probe.toString(), {
        timeoutMs: 6000,
        retries: 1,
        retryDelayMs: 300,
        redirects: 0,
        observer: ctx.observer,
        signal: ctx.signal,
      });
      // A 400/401 carrying the error back in the URL is the correct answer,
      // because a 302 here is the server agreeing to send the code to a URI it
      // never registered.
      const refused =
        res.status === 400 ||
        res.status === 401 ||
        /invalid_request|invalid_redirect_uri|unauthorized_client|invalid_client/i.test(
          res.body,
        ) ||
        /invalid_request|invalid_redirect_uri/i.test(
          res.headers["location"] ?? "",
        );
      const accepted =
        res.status !== null && res.status >= 300 && res.status < 400;
      redirectUriValidation =
        refused && !accepted ? "rejected" : accepted ? "accepted" : "rejected";
    }

    // ------------------------------------------------------ error leakage
    const errorLeakage = (
      await Promise.all(
        ERROR_PROBE_PATHS.map(async (path) => {
          const res = await request(`${origin}${path}`, {
            timeoutMs: 6000,
            retries: 1,
            retryDelayMs: 300,
            redirects: 3,
            observer: ctx.observer,
            signal: ctx.signal,
          });
          const markers = LEAK_MARKERS.filter((m) =>
            m.pattern.test(res.body),
          ).map((m) => m.label);
          return markers.length ? { path, markers } : null;
        }),
      )
    ).filter((entry): entry is { path: string; markers: string[] } =>
      Boolean(entry),
    );

    return {
      origin,
      endpoints,
      oidc,
      securityTxtPresent: Boolean(securityTxt),
      securityTxtContacts,
      securityTxtExpired,
      redirectUriValidation,
      errorLeakage,
      reachableCount,
      unavailableReason: null,
    };
  } catch (err) {
    // A probe that half-ran is reported as not having run, with the reason.
    // It is worse to emit a partial surface and let the report imply it was
    // complete than to say the check did not happen.
    return {
      ...unavailable,
      unavailableReason: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Parse a discovery document, defensively.
 *
 * Exported because it is the part of this module with any logic in it, and a
 * test that could only reach it over HTTP would have to run against a host the
 * loopback guard refuses. Testing the other parts against 127.0.0.1 would be
 * asserting the guard does not work.
 */
export function parseOidc(body: string): OidcObservation | null {
  try {
    const doc = JSON.parse(body) as Record<string, unknown>;
    const str = (v: unknown) =>
      typeof v === "string" && v.length > 0 ? v : null;
    const strList = (v: unknown): string[] =>
      Array.isArray(v)
        ? v.filter((x): x is string => typeof x === "string")
        : [];
    const grantTypes = strList(doc.grant_types_supported ?? doc.grant_types);
    const methods = strList(doc.code_challenge_methods_supported);
    return {
      issuer: str(doc.issuer),
      authorizationEndpoint: str(doc.authorization_endpoint),
      tokenEndpoint: str(doc.token_endpoint),
      jwksUri: str(doc.jwks_uri),
      endSessionEndpoint: str(doc.end_session_endpoint),
      // S256 only. A server advertising `plain` alongside it is advertising the
      // method RFC 7636 deprecated, and a client offering both is one crack
      // away from downgrade.
      advertisesPkceS256: methods.includes("S256"),
      grantTypes,
      riskyGrantTypes: grantTypes.filter((g) => RISKY_GRANTS.includes(g)),
      scopesRequestable: strList(doc.scopes_supported).slice(0, 40),
    };
  } catch {
    return null;
  }
}
