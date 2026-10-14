import Stripe from "stripe";

/**
 * Shared plumbing for the two order endpoints.
 *
 * These run on a host that is not the one serving the site, so two things that
 * a same-origin deployment gets for free have to be written down here: the
 * CORS grant, because the sales page on GitHub Pages posts JSON across
 * origins and JSON is not a simple request; and the origin the customer is
 * sent back to after paying, which the Origin header alone cannot supply
 * because it carries no path.
 */

export type ApiRequest = {
  method?: string;
  body: unknown;
  headers: Record<string, string | string[] | undefined>;
};

export type ApiResponse = {
  status(code: number): ApiResponse;
  json(payload: unknown): void;
  setHeader(name: string, value: string): void;
  end(): void;
};

/** Raised for a deployment that is missing configuration, which is a 500 the
 *  caller can act on rather than a stack trace. */
export class ConfigError extends Error {}

export const PRICE_EUR_CENTS = 2999;

export function header(req: ApiRequest, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Comma-separated list of origins allowed to call the checkout endpoint.
 * The default is the sales page's own host, so a fresh deployment works
 * without configuration and any other caller is refused by the browser.
 */
export function allowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (!raw) return ["https://erdalbirinci.github.io"];
  return raw
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

/**
 * Answers the preflight and grants the origin only when it is on the list.
 * Granting the first configured origin to an unlisted caller would look like
 * it worked and then fail at the response, which is a worse thing to debug
 * than a request that is simply blocked.
 */
export function applyCors(req: ApiRequest, res: ApiResponse): void {
  const origin = header(req, "origin")?.replace(/\/+$/, "");
  if (!origin || !allowedOrigins().includes(origin)) return;

  res.setHeader("access-control-allow-origin", origin);
  res.setHeader("vary", "origin");
  res.setHeader("access-control-allow-methods", "POST, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
}

/**
 * Where the customer lands after paying, including the path.
 *
 * `SITE_BASE` is the whole answer, not a hint. The sales page sits below the
 * host root on a GitHub project page, and the Origin header carries no path —
 * so falling back to it sends someone who has just paid to a 404 on the one
 * page they were promised. Refusing to build the session is a better failure
 * than a redirect into nothing: the sales page turns the 500 into its email
 * fallback, and the operator sees a message naming what is missing.
 */
export function siteBase(): string {
  const configured = process.env.SITE_BASE?.trim().replace(/\/+$/, "");
  if (!configured) {
    throw new ConfigError(
      "SITE_BASE is not set. Stripe needs an absolute URL to return the customer to, including the path the site is served under — for a GitHub project page that is https://<user>.github.io/<repo>, not the host alone.",
    );
  }
  return configured;
}

let stripeClient: Stripe | null = null;

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new ConfigError(
      "STRIPE_SECRET_KEY is not set. Create an order API deployment and give it a secret key from the Stripe dashboard.",
    );
  }
  if (!stripeClient) stripeClient = new Stripe(key);
  return stripeClient;
}

/** Accepts `example.com` or a full URL. Mirrors the check the browser makes,
 *  but the browser's is advisory — this one is the one that matters. */
export function normalizeSite(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > 2048) return null;

  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname.includes(".")) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function validEmail(raw: unknown): raw is string {
  return typeof raw === "string" && /^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(raw.trim()) && raw.trim().length <= 320;
}

/** The operator's inbox. Deliberately an environment variable rather than a
 *  constant in the client bundle, where it would be readable by anyone. */
export function orderInbox(): string {
  const value = process.env.ORDER_INBOX?.trim();
  return value && validEmail(value) ? value : "erdalbirinci@gmail.com";
}
