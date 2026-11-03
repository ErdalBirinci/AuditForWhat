import { Resend } from "resend";
import {
  ApiRequest,
  ApiResponse,
  ConfigError,
  applyCors,
  header,
  normalizeSite,
  validEmail,
} from "./_lib";
import { emailMatchesSite, siteHost } from "../src/shared/orderGate";
import { CODE_TTL_MS, mintOrderCode, sealOrderCode } from "../server/orderCode";

/**
 * `POST /api/verify` — mails a six-digit code to the address the report is
 * going to, and hands the page a sealed envelope to bring back at checkout.
 *
 * Two things are being proved here, and they are not the same. The code proves
 * the buyer can receive mail at the address the dossier would be delivered to,
 * which is what stops an order being placed against somebody else's site with a
 * stranger's inbox attached. The domain rule proves the address is on the site
 * being audited at all, so the first proof is about the right organisation.
 *
 * Nothing is stored. The envelope carries the code, the address and the host
 * under a secret this deployment holds, and `/api/checkout` opens it.
 */

/** Three codes per address per window; a person who mistyped their address
 *  twice is not the case this limit exists for. In-memory, so it is per warm
 *  instance — enough to make the endpoint not worth hammering. */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 3;
const recent = new Map<string, number[]>();

function rateLimited(key: string, now: number): boolean {
  const hits = (recent.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    recent.set(key, hits);
    return true;
  }
  hits.push(now);
  recent.set(key, hits);
  /* The map would otherwise grow for the life of the instance, one key per
     address somebody typed. */
  if (recent.size > 500) {
    for (const [entry, times] of recent) {
      if (times.every((at) => now - at >= WINDOW_MS)) recent.delete(entry);
    }
  }
  return false;
}

/** The sealing secret. Required: without it a code could not be checked, and
 *  issuing one would be a promise the deployment cannot keep. */
function codeSecret(): string {
  const secret = process.env.ORDER_CODE_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new ConfigError(
      "ORDER_CODE_SECRET is not set. The order form's code check needs a secret of at least 16 characters to seal the code it mails; without it every order would be unverifiable.",
    );
  }
  return secret;
}

function mailBody(host: string, code: string): string {
  return [
    `Your verification code for the audit of ${host} is:`,
    "",
    `    ${code}`,
    "",
    `Type it into the order form to unlock payment. It expires in ${
      CODE_TTL_MS / 60000
    } minutes.`,
    "",
    "If you did not ask for this, ignore this message — no order was placed and nothing was measured.",
  ].join("\n");
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  applyCors(req, res);

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST." });
    return;
  }

  const body = (req.body ?? {}) as { site?: unknown; email?: unknown };
  const site = normalizeSite(body.site);
  const email = validEmail(body.email) ? body.email.trim() : null;

  if (!site) {
    res.status(400).json({ error: "Enter a valid website address." });
    return;
  }
  if (!email) {
    res.status(400).json({ error: "Enter a valid email address." });
    return;
  }
  /* The same rule the form draws its disabled button from, applied again where
     it can actually be enforced: a page cached before this check existed, or a
     caller that skipped the page entirely, still cannot get a code mailed to an
     unrelated domain. */
  if (!emailMatchesSite(site, email)) {
    res.status(400).json({
      error: `The report address must be on the domain of the site being audited (${siteHost(site)}).`,
    });
    return;
  }

  const now = Date.now();
  const caller =
    header(req, "x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(`${caller}|${email.toLowerCase()}`, now)) {
    res.status(429).json({
      error:
        "A code was requested for this address a moment ago. Try again in a few minutes.",
    });
    return;
  }

  try {
    const secret = codeSecret();
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      /* Refused rather than answered with a code nobody receives: a buyer told
         "check your inbox" for a mail that was never sent has no way to tell
         the difference between an outage and their own spelling. */
      res.status(503).json({
        error:
          "Mail is not configured on this deployment, so the code cannot be sent. Set RESEND_API_KEY and ORDER_FROM.",
      });
      return;
    }

    const code = mintOrderCode();
    const expiresAt = now + CODE_TTL_MS;
    const host = siteHost(site);

    const outcome = await new Resend(apiKey).emails.send({
      /* `onboarding@resend.dev` only reaches the account owner's own address;
         a shop that wants to verify strangers has to point ORDER_FROM at a
         verified domain. Said out loud in the failure below, because the
         provider's answer is a 403 that names neither variable. */
      from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
      to: email,
      subject: `Your audit code — ${host}`,
      text: mailBody(host, code),
    });

    if (outcome.error) {
      res.status(502).json({
        error: `The code could not be mailed: ${outcome.error.message}. ORDER_FROM must be an address on a domain verified with the mail provider.`,
      });
      return;
    }

    res.status(200).json({
      challenge: sealOrderCode({ email, site, code, expiresAt }, secret),
      expiresAt,
      sentTo: email,
    });
  } catch (error) {
    if (error instanceof ConfigError) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.status(502).json({ error: "The code could not be sent." });
  }
}
