import type { SecurityHeadersReport } from "../types.js";
import type { PageArtifact } from "./crawler.js";

function parseCsp(value: string): {
  directives: Record<string, string[]>;
  unsafeInline: boolean;
  unsafeEval: boolean;
  reportOnly: boolean;
  origins: string[];
} {
  const directives: Record<string, string[]> = {};
  for (const part of value.split(";")) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const name = (tokens.shift() as string).toLowerCase();
    directives[name] = [...(directives[name] ?? []), ...tokens];
  }
  const blob = JSON.stringify(directives);
  const origins = [
    ...new Set(
      Object.values(directives)
        .flat()
        .filter((v) => /^https?:\/\//.test(v)),
    ),
  ];
  return {
    directives,
    unsafeInline: /'unsafe-inline'/i.test(blob),
    unsafeEval: /'unsafe-eval'/i.test(blob),
    reportOnly: false,
    origins,
  };
}

const HSTS = /^max-age=(\d+)(\s*;\s*includeSubDomains)?(\s*;\s*preload)?$/i;

export function analyseSecurityHeaders(
  page: PageArtifact,
): SecurityHeadersReport {
  const h = page.headers;
  const get = (name: string) => h[name.toLowerCase()] ?? null;

  const hstsRaw = get("strict-transport-security");
  let maxAge: number | null = null;
  let includeSubDomains = false;
  let preload = false;
  if (hstsRaw) {
    const match = hstsRaw.match(HSTS);
    if (match) {
      maxAge = Number.parseInt(match[1] as string, 10);
      includeSubDomains = Boolean(match[2]);
      preload = Boolean(match[3]);
    }
  }

  const cspRaw = get("content-security-policy");
  const csp = cspRaw ? parseCsp(cspRaw) : null;
  const reportOnly = get("content-security-policy-report-only") !== null;

  const cookieHeaders = h["set-cookie"] ?? "";
  const cookieStrings = cookieHeaders.split(/,(?=\s*[a-zA-Z0-9_-]+=)/);
  const cookieNames = cookieStrings
    .map((c) => c.split("=")[0]?.trim())
    .filter((n): n is string => Boolean(n));

  // Per-cookie lifetime, from Max-Age or Expires. Only persistent cookies
  // appear: a cookie with neither attribute dies with the session, and a
  // negative Max-Age deletes the cookie rather than storing it. The CNIL
  // guidance the ePrivacy lifetime control is judged against caps consent-based
  // storage at 13 months, so the parsed days are kept per name rather than
  // reduced to a boolean here.
  const lifetimes: { name: string; days: number }[] = [];
  for (const cookie of cookieStrings) {
    const name = cookie.split("=")[0]?.trim();
    if (!name) continue;
    const maxAgeMatch = cookie.match(/max-age=(\d+)/i);
    let days: number | null = null;
    if (maxAgeMatch) {
      days = Math.round(Number.parseInt(maxAgeMatch[1] as string, 10) / 86_400);
    } else {
      const expiresMatch = cookie.match(/expires=([^;]+)/i);
      if (expiresMatch) {
        const expiry = Date.parse((expiresMatch[1] as string).trim());
        if (!Number.isNaN(expiry)) {
          days = Math.round((expiry - Date.now()) / 86_400);
        }
      }
    }
    if (days !== null && days > 0) lifetimes.push({ name, days });
  }

  const allCookiesSecure =
    cookieNames.length > 0 &&
    !cookieHeaders.toLowerCase().includes("samesite=unspecified")
      ? !/(?<!secure)\s*$/i.test("")
      : cookieNames.length > 0;
  const secureFlagPresent =
    /;\s*secure/i.test(cookieHeaders) && cookieNames.length > 0;
  const httpOnlyPresent = /;\s*httponly/i.test(cookieHeaders);
  const sameSiteMatch = cookieHeaders.match(/samesite=([^;,]+)/i);

  const xfoRaw = get("x-frame-options");
  const referrerRaw = get("referrer-policy");
  const xctoRaw = get("x-content-type-options");
  const ppRaw = get("permissions-policy") ?? get("feature-policy");
  const coopRaw = get("cross-origin-opener-policy");
  const corpRaw = get("cross-origin-resource-policy");

  const serverDisclosure: string[] = [];
  if (get("server")) serverDisclosure.push(`Server: ${get("server")}`);
  if (get("x-powered-by"))
    serverDisclosure.push(`X-Powered-By: ${get("x-powered-by")}`);
  if (get("x-aspnet-version"))
    serverDisclosure.push(`X-AspNet-Version: ${get("x-aspnet-version")}`);

  // A weighted score over the controls that actually reduce exploitability.
  let score = 0;
  const https =
    page.url.startsWith("https://") ||
    Boolean(get("strict-transport-security"));
  if (https) score += 12;
  if (maxAge !== null)
    score += maxAge >= 15_552_000 ? 14 : maxAge >= 3_153_600 ? 10 : 5;
  if (includeSubDomains) score += 3;
  if (preload) score += 3;
  if (csp) {
    score += 8;
    if (!csp.unsafeInline) score += 8;
    if (!csp.unsafeEval) score += 4;
    if (csp.directives["default-src"]) score += 5;
    if (csp.directives["object-src"]) score += 2;
    if (csp.directives["frame-ancestors"]) score += 4;
  }
  if (xfoRaw) score += 4;
  if (referrerRaw) score += 4;
  if (xctoRaw) score += 4;
  if (ppRaw) score += 3;
  if (coopRaw) score += 2;
  if (corpRaw) score += 1;
  if (secureFlagPresent) score += 3;
  if (httpOnlyPresent) score += 3;
  if (sameSiteMatch) score += 3;
  if (!serverDisclosure.length) score += 4;

  const secure = secureFlagPresent || cookieNames.length === 0;
  void allCookiesSecure;

  return {
    https,
    redirectFromHttp:
      page.finalUrl.startsWith("https://") && page.url.startsWith("http://"),
    hsts: {
      present: Boolean(hstsRaw),
      value: hstsRaw,
      maxAge,
      includeSubDomains,
      preload,
    },
    csp: {
      present: Boolean(cspRaw),
      value: cspRaw,
      unsafeInline: csp?.unsafeInline ?? false,
      unsafeEval: csp?.unsafeEval ?? false,
      reportOnly,
      thirdPartyOrigins: csp?.origins.slice(0, 40) ?? [],
    },
    xFrameOptions: { present: Boolean(xfoRaw), value: xfoRaw },
    referrerPolicy: { present: Boolean(referrerRaw), value: referrerRaw },
    xContentTypeOptions: { present: Boolean(xctoRaw), value: xctoRaw },
    permissionsPolicy: { present: Boolean(ppRaw), value: ppRaw },
    crossOriginPolicy: {
      present: Boolean(coopRaw || corpRaw),
      value: coopRaw ?? corpRaw,
    },
    setCookie: {
      count: cookieNames.length,
      secure,
      httpOnly: httpOnlyPresent,
      sameSite: sameSiteMatch ? (sameSiteMatch[1] as string) : null,
      names: cookieNames.slice(0, 40),
      lifetimes: lifetimes.slice(0, 40),
    },
    serverInfo: {
      disclosure: serverDisclosure,
      poweredBy: get("x-powered-by"),
    },
    securityTxt: {
      foundAt: null,
      status: null,
      contact: [],
      expires: null,
      policy: [],
      ack: [],
      hiring: null,
      canonical: null,
      valid: false,
      issues: [],
    },
    score: Math.min(100, score),
  };
}

/**
 * RFC 9116 evaluation.
 *
 * The RFC fixes the well-known location and allows both the HTTP and HTTPS
 * origins; the historical /.well-known/security.txt and /security.txt paths
 * are still probed because a large installed base never migrated.
 */
export async function analyseSecurityTxt(
  origin: string,
  fetcher: (
    url: string,
  ) => Promise<{ status: number | null; body: string; ok: boolean }>,
): Promise<SecurityHeadersReport["securityTxt"]> {
  const candidates = [
    `${origin}/.well-known/security.txt`,
    `${origin}/security.txt`,
  ];

  for (const candidate of candidates) {
    const res = await fetcher(candidate);
    if (!res.ok || !res.body.trim()) continue;

    const fields: Record<string, string[]> = {};
    const issues: string[] = [];
    let canonical: string | null = null;
    // One issue per separator-less line is right for a file that has one and
    // catastrophic for an endpoint that answers with markup: an HTML page
    // has thousands, and every consumer — the report row, the assessment
    // prose, the evidence list — inherits the whole document as one string.
    // Count them, keep the first three as samples, say the rest by number.
    let unparsable = 0;
    const unparsableSamples: string[] = [];

    for (const rawLine of res.body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const idx = line.indexOf(":");
      if (idx === -1) {
        unparsable += 1;
        if (unparsableSamples.length < 3)
          unparsableSamples.push(line.slice(0, 60));
        continue;
      }
      const key = line.slice(0, idx).trim().toLowerCase();
      const value = line.slice(idx + 1).trim();
      fields[key] = [...(fields[key] ?? []), value];
      if (key === "canonical") canonical = value;
    }

    if (unparsable > 0) {
      if (unparsable <= 3) {
        for (const sample of unparsableSamples)
          issues.push(`Unparsable line: ${sample}`);
      } else {
        issues.push(
          `${unparsable} lines carry no "field:" separator, so the file did not parse as plain text. First three: ${unparsableSamples.join(" | ")}`,
        );
      }
    }

    const contact = fields["contact"] ?? [];
    const expires = fields["expires"]?.[0] ?? null;
    const validContact = contact.some(
      (c) => /^mailto:/i.test(c) || /^https:\/\//i.test(c),
    );

    if (!contact.length)
      issues.push(
        "No Contact field. RFC 9116 section 2.3 requires at least one.",
      );
    else if (!validContact)
      issues.push("Contact field is neither a mailto: nor an https: URI.");
    if (!expires)
      issues.push(
        "No Expires field. RFC 9116 section 2.3 requires it, and consumers treat an undated file as invalid.",
      );
    else {
      const expiry = Date.parse(expires);
      if (!Number.isFinite(expiry))
        issues.push("Expires field is not a valid RFC 3339 timestamp.");
      else if (expiry < Date.now())
        issues.push(`Expires ${expires} is in the past, so the file is void.`);
    }
    if (!canonical)
      issues.push(
        "No Canonical field, so the file's authoritative location is not declared.",
      );

    return {
      foundAt: candidate,
      status: res.status,
      contact: contact.slice(0, 10),
      expires,
      policy: (fields["policy"] ?? []).slice(0, 5),
      ack: (fields["ack"] ?? []).slice(0, 5),
      hiring: fields["hiring"]?.[0] ?? null,
      canonical,
      valid: issues.length === 0,
      issues,
    };
  }

  return {
    foundAt: null,
    status: null,
    contact: [],
    expires: null,
    policy: [],
    ack: [],
    hiring: null,
    canonical: null,
    valid: false,
    issues: [
      "No RFC 9116 security.txt at /.well-known/security.txt or /security.txt. There is no published route for security researchers to report a vulnerability, which is both a NIS 2 incident-handling gap and an obstacle to the breach-reporting timelines in GDPR Art. 33.",
    ],
  };
}
