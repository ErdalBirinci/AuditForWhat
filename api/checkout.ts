import Stripe from "stripe";
import {
  ApiRequest,
  ApiResponse,
  ConfigError,
  applyCors,
  normalizeSite,
  siteBase,
  stripe,
  validEmail,
} from "./_lib";
import { planById } from "../src/shared/plans";
import { isDeclarableRegion } from "../src/shared/regions";
import { isSector } from "../src/shared/sectors";
import {
  isReportLanguage,
  reportLanguageName,
} from "../src/shared/reportLanguage";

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

  const body = (req.body ?? {}) as {
    site?: unknown;
    email?: unknown;
    company?: unknown;
    vatId?: unknown;
    plan?: unknown;
    language?: unknown;
    region?: unknown;
    sector?: unknown;
    consent?: unknown;
    marketing?: unknown;
    terms?: unknown;
    withdrawal?: unknown;
  };
  const site = normalizeSite(body.site);
  /* Which of the three things on the price list this is. An unknown or absent
     value buys the one-off audit, which is what every cached page in front of
     this deployment still posts. */
  const plan = planById(body.plan);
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
  /*
   * The language the buyer wants the dossier in — their choice, not their
   * browser's, and therefore not derived from `Accept-Language` here. It is a
   * term of the sale: it decides what the operator prints and what the client
   * files. Anything this shop cannot write falls back to English, which is
   * also what a page cached before the field existed sends.
   */
  const language = isReportLanguage(body.language) ? body.language : "en";
  /*
   * The jurisdiction the dossier is written against. Optional: `auto` and an
   * absent field both mean the audit decides from the crawl, which is what a
   * page cached before this field existed still sends. An unrecognised value
   * is dropped rather than printed, because a token in the metadata that names
   * no jurisdiction would be read as one by the operator.
   */
  const region = isDeclarableRegion(body.region) ? body.region : null;
  /*
   * The sector the dossier is written for. Required by the form, optional on
   * the wire: a page cached before the field existed still orders the audit it
   * was quoted, and the operator sees "not stated" instead of a refusal. An
   * unrecognised value is dropped for the same reason an unrecognised region
   * is — a token in the metadata that names no sector would be read as one.
   */
  const sector = isSector(body.sector) ? body.sector : null;

  if (!site) {
    res.status(400).json({ error: "Enter a valid website address." });
    return;
  }
  if (!email) {
    res.status(400).json({ error: "Enter a valid email address." });
    return;
  }
  /*
   * The buyer's approval of the analysis. This is the operator's record of a
   * basis for crawling the site, so an order without it is refused rather than
   * completed with a consent nobody gave.
   */
  if (body.consent !== true) {
    res.status(400).json({
      error: "The audit needs your approval before it can be ordered.",
    });
    return;
  }
  /*
   * The terms, and the agreement that the audit starts at once.
   *
   * § 356(5) BGB lets a digital product escape the fourteen-day right of
   * withdrawal only where the consumer asked for immediate performance *and*
   * confirmed that full performance ends that right. A sentence in a footer is
   * not that agreement, so both are required, both are recorded, and an order
   * without them is refused however the page looks.
   */
  if (body.terms !== true) {
    res.status(400).json({
      error:
        "The terms of service have to be accepted before the order can be placed.",
    });
    return;
  }
  if (body.withdrawal !== true) {
    res.status(400).json({
      error:
        "The order needs your agreement that the audit starts immediately and that this ends the right of withdrawal.",
    });
    return;
  }
  const marketing = body.marketing === true;

  try {
    /*
     * Inside the try, because `siteBase()` throws a ConfigError when
     * SITE_BASE is unset. Outside it, the throw skipped this handler's only
     * catch and surfaced as the framework's "Internal error." — a message that
     * names nothing and cannot be acted on.
     */
    const base = siteBase();
    /* Named on the payment page as well as in the metadata: the buyer chose it
       two fields earlier and this is the last screen before the money, so the
       one place it must not be silently different is here. */
    const description =
      plan.interval === "month"
        ? `Monthly re-audit of ${new URL(site).hostname} with the change report, for up to ${plan.sites} ${plan.sites === 1 ? "site" : "sites"}.`
        : `Regulatory audit of ${new URL(site).hostname}, delivered as a PDF within 24 hours.`;
    /* The facts the operator cannot reconstruct afterwards: the address the
       report goes to, that the buyer approved the analysis and when, and
       whether they agreed to hear about later audits. The last one is recorded
       as given or not given, never inferred from silence. The address is not
       proved beyond its shape — a buyer may have the dossier sent anywhere,
       and the payment is what stands behind the order. */
    const metadata: Record<string, string> = {
      site,
      email,
      consent: "analysis",
      consentAt: new Date().toISOString(),
      terms: "accepted",
      termsAt: new Date().toISOString(),
      withdrawal: "immediate-performance",
      withdrawalAt: new Date().toISOString(),
      marketing: marketing ? "yes" : "no",
      plan: plan.id,
      language,
      ...(region ? { region } : {}),
      ...(sector ? { sector } : {}),
      ...(company ? { company } : {}),
      ...(vatId ? { vatId } : {}),
    };
    const session = await stripe().checkout.sessions.create({
      /* A recurring price is a different kind of object in Stripe, not a flag:
         `payment` charges once and the subscription never exists, which would
         leave the monitoring plans sold but unwatched. */
      mode: plan.interval ? "subscription" : "payment",
      customer_email: email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: plan.priceCents,
            /* The advertised price is the price paid. Stripe Tax is what turns
               this declaration into a per-country split; without it the
               operator carries the VAT question, which the README states
               rather than hides. */
            tax_behavior: "inclusive",
            ...(plan.interval
              ? { recurring: { interval: plan.interval } }
              : {}),
            product_data: {
              name:
                plan.id === "single"
                  ? "Website compliance audit"
                  : plan.id === "monitoring"
                    ? "Website compliance monitoring"
                    : "Agency monitoring — ten sites",
              description: `${description} Report language: ${reportLanguageName(language)}.`,
            },
          },
        },
      ],
      metadata,
      /* The session's metadata does not follow the subscription: a renewal or a
         cancellation arrives as a `customer.subscription.*` event that has no
         session to read, so the site and the address are copied onto the
         subscription itself. */
      ...(plan.interval ? { subscription_data: { metadata } } : {}),
      success_url: `${base}/?ordered=1&plan=${plan.id}`,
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
    const message =
      error instanceof Stripe.errors.StripeError
        ? error.message
        : "The order could not be started.";
    res.status(502).json({ error: message });
  }
}
