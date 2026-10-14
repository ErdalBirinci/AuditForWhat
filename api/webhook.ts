import { Resend } from "resend";
import type Stripe from "stripe";
import { ApiRequest, ApiResponse, header, orderInbox, stripe } from "./_lib";

/**
 * `POST /api/webhook` — raises the order in the operator's inbox.
 *
 * Stripe signs the body, and the signature only verifies against the exact
 * bytes that were sent, so the framework's parsed body cannot be used here;
 * `bodyParser` is off below and the raw Buffer is what gets verified.
 *
 * Everything the operator needs to run the audit is in one message: the
 * address to crawl and the inbox to deliver to, taken from the session's
 * metadata rather than from anything the customer could rewrite after paying.
 */
export const config = { api: { bodyParser: false } };

/** Kept on the Stripe session rather than recomputed here, so the email says
 *  what was actually charged and not what the code believes the price to be. */
function formatAmount(amount: number | null): string {
  if (amount === null) return "unknown";
  return `€${(amount / 100).toFixed(2).replace(".", ",")}`;
}

/** Stripe types `currency` as nullable even though a completed payment always
 *  carries one. Falling back keeps the email readable instead of crashing on a
 *  field the dashboard displays without ceremony. */
function currencyCode(session: Stripe.Checkout.Session): string {
  return session.currency?.toUpperCase() ?? "EUR";
}

function textBody(session: Stripe.Checkout.Session, paidAt: string): string {
  const site = session.metadata?.site ?? "(no address recorded)";
  const customer = session.metadata?.email ?? session.customer_details?.email ?? "(no email recorded)";
  const amount = formatAmount(session.amount_total);

  return [
    "A paid audit order has arrived.",
    "",
    `Website to audit: ${site}`,
    `Report goes to:   ${customer}`,
    `Paid:             ${amount} (${currencyCode(session)}, all taxes included)`,
    `When:             ${paidAt}`,
    `Stripe session:   ${session.id}`,
    `Dashboard:        https://dashboard.payments.stripe.com/payments/${session.payment_intent ?? ""}`,
    "",
    "Run the audit and send the PDF to the address above within two hours.",
  ].join("\n");
}

async function notify(session: Stripe.Checkout.Session): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  /* No key, no mail — and no crash either. The order is already recorded in
     Stripe with the address and the inbox in its metadata, so a missing
     provider costs the operator a dashboard lookup, not a customer. */
  if (!apiKey) {
    console.warn(`[order] ${session.id} paid but RESEND_API_KEY is unset; falling back to the Stripe dashboard.`);
    return;
  }

  const site = session.metadata?.site ?? "(no address recorded)";
  const hostname = (() => {
    try {
      return new URL(site).hostname;
    } catch {
      return site;
    }
  })();

  await new Resend(apiKey).emails.send({
    /* `onboarding@resend.dev` reaches the account's own address before any
       domain is verified, which is exactly where this mail is going. Point
       ORDER_FROM at a verified domain once there is one. */
    from: process.env.ORDER_FROM?.trim() || "onboarding@resend.dev",
    to: orderInbox(),
    subject: `Audit order — ${hostname} — ${formatAmount(session.amount_total)} paid`,
    text: textBody(session, session.created ? new Date(session.created * 1000).toISOString() : "unknown"),
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).end();
    return;
  }

  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const signature = header(req, "stripe-signature");
  const raw = req.body;

  if (!secret || !signature || !(Buffer.isBuffer(raw) || typeof raw === "string")) {
    res.status(400).end();
    return;
  }

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(
      Buffer.isBuffer(raw) ? raw : Buffer.from(raw, "utf8"),
      signature,
      secret,
    );
  } catch {
    res.status(400).end();
    return;
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      /* Completed without payment means the session was completed by a flow
         that did not move money — an accelerated checkout, not a charge. */
      if (session.payment_status === "paid") {
        await notify(session);
      }
    }
    res.status(200).json({ received: true });
  } catch (error) {
    /* Stripe retries a 5xx for days, so failing loudly here is what gets the
       order delivered if the mail provider was briefly down. */
    console.error("[order] notification failed", error);
    res.status(500).json({ error: "Notification failed." });
  }
}
