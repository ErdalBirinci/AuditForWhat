import Stripe from "stripe";
import {
  ApiRequest,
  ApiResponse,
  ConfigError,
  PRICE_EUR_CENTS,
  applyCors,
  normalizeSite,
  siteBase,
  stripe,
  validEmail,
} from "./_lib";

/**
 * `POST /api/checkout` — turns a filled-in sales form into a hosted Stripe
 * Checkout session.
 *
 * The address and the report destination are written into the session's
 * metadata rather than carried in a redirect parameter. That is what makes
 * the order one record instead of two: whoever looks at the payment sees the
 * site it was for and the inbox it goes to, and the webhook can raise an
 * email that already contains both. Nothing on the customer's side can edit
 * metadata after the session is created, so the pairing cannot drift.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applyCors(req, res);

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST." });
    return;
  }

  const body = (req.body ?? {}) as {
    site?: unknown;
    email?: unknown;
    company?: unknown;
    vatId?: unknown;
  };
  const site = normalizeSite(body.site);
  const email = validEmail(body.email) ? body.email.trim() : null;
  /*
   * Optional, because the buyer who needs them is a minority and a required
   * field a private customer cannot fill is a lost sale. They ride in the same
   * metadata as the site and the address: the invoice is written from this
   * session, and a company name typed into a second form afterwards is how the
   * receipt ends up addressed to the wrong party.
   */
  const company =
    typeof body.company === "string" ? body.company.trim().slice(0, 120) : "";
  const vatId =
    typeof body.vatId === "string" ? body.vatId.trim().slice(0, 20) : "";

  if (!site) {
    res.status(400).json({ error: "Enter a valid website address." });
    return;
  }
  if (!email) {
    res.status(400).json({ error: "Enter a valid email address." });
    return;
  }

  try {
    /*
     * Inside the try, because `siteBase()` throws a ConfigError when
     * SITE_BASE is unset. Outside it, the throw skipped this handler's only
     * catch and surfaced as the framework's "Internal error." — a message that
     * names nothing and cannot be acted on.
     */
    const base = siteBase();
    const session = await stripe().checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: PRICE_EUR_CENTS,
            /* The advertised price is the price paid. Stripe Tax is what turns
               this declaration into a per-country split; without it the
               operator carries the VAT question, which the README states
               rather than hides. */
            tax_behavior: "inclusive",
            product_data: {
              name: "Website compliance audit",
              description: `Regulatory audit of ${new URL(site).hostname}, delivered as a PDF within two hours.`,
            },
          },
        },
      ],
      metadata: {
        site,
        email,
        ...(company ? { company } : {}),
        ...(vatId ? { vatId } : {}),
      },
      success_url: `${base}/?ordered=1`,
      cancel_url: `${base}/`,
    });

    if (!session.url) {
      throw new Error("Stripe returned no checkout URL.");
    }

    res.status(200).json({ url: session.url });
  } catch (error) {
    if (error instanceof ConfigError) {
      res.status(500).json({ error: error.message });
      return;
    }
    const message = error instanceof Stripe.errors.StripeError ? error.message : "The order could not be started.";
    res.status(502).json({ error: message });
  }
}
