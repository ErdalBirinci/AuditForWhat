import { Resend } from "resend";
import type Stripe from "stripe";
import { ApiRequest, ApiResponse, header, orderInbox, stripe } from "./_lib";
import { recordSubscription } from "../server/subscriptions";
import { createSchedule, listSchedules, updateSchedule } from "../server/schedules";
import { recordOrderedLanguage } from "../server/orderLanguages";
import {
  isReportLanguage,
  reportLanguageName,
} from "../src/shared/reportLanguage";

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

/**
 * A monitoring plan is a promise to audit the site again, so paying for one
 * arms the schedule that keeps it.
 *
 * Without this the plan would be a receipt: Stripe would bill every month and
 * nothing would be measured, which is the version of this feature a customer
 * discovers a month later. The scheduler's longest interval is a month, and a
 * new schedule is due immediately — so the paid audit runs within the minute
 * rather than in thirty days.
 *
 * Failure is logged rather than thrown: the money has already moved, and a
 * 500 here would make Stripe retry a webhook that has nothing left to do.
 */
function armMonthlyAudit(site: string): void {
  try {
    const url = new URL(site);
    if (!/^https?:$/.test(url.protocol)) return;
  } catch {
    return;
  }
  const outcome = createSchedule({ url: site, intervalHours: 720, operator: null });
  if (outcome.error) {
    console.error(`[order] could not arm a schedule for ${site}: ${outcome.error}`);
  }
}

/** The end of a plan stops the crawl. The record stays — it is a fact about
 *  what was sold — but nothing is measured for a site nobody is paying for. */
function disarmMonthlyAudit(site: string): void {
  for (const schedule of listSchedules()) {
    if (schedule.target === site && schedule.enabled) {
      updateSchedule(schedule.id, { enabled: false });
    }
  }
}

function textBody(session: Stripe.Checkout.Session, paidAt: string): string {
  const site = session.metadata?.site ?? "(no address recorded)";
  const customer = session.metadata?.email ?? session.customer_details?.email ?? "(no email recorded)";
  const amount = formatAmount(session.amount_total);
  /* The language the buyer asked for, printed as a line of its own rather than
     left inside the metadata: the dossier is printed by hand, and a term of the
     sale that only exists in a dashboard field is a term nobody reads at the
     moment they are producing the document. A session from before the field
     existed says so instead of guessing an English default silently. */
  const requested = session.metadata?.language;
  const language = isReportLanguage(requested)
    ? `${reportLanguageName(requested)} (${requested})`
    : "English (none requested)";

  return [
    "A paid audit order has arrived.",
    "",
    `Website to audit: ${site}`,
    `Report goes to:   ${customer}`,
    `Report language:  ${language}`,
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
        /*
         * The language the buyer chose, kept where the dossier is printed.
         *
         * The metadata on the session is the record of the sale, but the
         * console is what builds the PDF — and it does so weeks later, from a
         * page that has never heard of Stripe. Writing it here, against the
         * site, is what lets the print language follow the order instead of
         * depending on somebody remembering which language was bought.
         *
         * Failures are swallowed for the same reason the mail's are: the money
         * has moved, and a 500 here makes Stripe retry a webhook that has
         * nothing left to do. An order with no stored language simply prints in
         * the console's own, which is the behaviour that existed before this.
         */
        try {
          recordOrderedLanguage({
            sessionId: session.id,
            target: session.metadata?.site ?? "",
            email:
              session.metadata?.email ?? session.customer_details?.email ?? "",
            language: session.metadata?.language,
            orderedAt: session.created
              ? new Date(session.created * 1000).toISOString()
              : undefined,
          });
        } catch (error) {
          console.error("[order] could not record the report language", error);
        }
      }
      /* A monitoring plan is a subscription, and the console has to be able to
         say which sites are being watched without opening Stripe. Recording it
         here rather than polling Stripe keeps the list to one read, and it is
         idempotent by subscription id because Stripe retries deliveries. */
      if (session.mode === "subscription" && session.subscription) {
        const subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription.id;
        const recorded = recordSubscription({
          id: subscriptionId,
          site: session.metadata?.site ?? "",
          email:
            session.metadata?.email ?? session.customer_details?.email ?? "",
          plan: session.metadata?.plan,
          status: "active",
        });
        if (recorded) armMonthlyAudit(recorded.site);
      }
    } else if (event.type === "customer.subscription.deleted") {
      /* The end of a plan arrives as its own event, with no session attached —
         which is why the site and the address were copied onto the subscription
         when it was created. A deletion for a subscription this host never saw
         is ignored rather than stored blank. */
      const subscription = event.data.object;
      if (subscription.metadata?.site) {
        recordSubscription({
          id: subscription.id,
          site: subscription.metadata.site,
          email: subscription.metadata.email,
          plan: subscription.metadata.plan,
          status: "canceled",
        });
        disarmMonthlyAudit(subscription.metadata.site);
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
