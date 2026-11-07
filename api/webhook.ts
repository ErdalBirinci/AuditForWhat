import { Resend } from "resend";
import type Stripe from "stripe";
import { ApiRequest, ApiResponse, header, orderInbox, stripe } from "./_lib";
import {
  getSubscription,
  type SubscriptionStatus,
} from "../server/subscriptions";
import { applyOrderState, type OrderState } from "../server/orderState";
import {
  isReportLanguage,
  reportLanguageName,
} from "../src/shared/reportLanguage";
import { sectorName } from "../src/shared/sectors";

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
function creditCount(raw: unknown): number {
  const parsed =
    typeof raw === "string" ? Number.parseInt(raw, 10) : Number(raw);
  if (!Number.isFinite(parsed)) return 1;
  const credits = Math.trunc(parsed);
  return credits >= 1 && credits <= 100 ? credits : 1;
}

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
/**
 * The plan's state, read from Stripe's vocabulary.
 *
 * `cancel_at_period_end` is deliberately not a state of its own: the customer
 * has paid to the end of the period, so the audit runs to the end of it and the
 * `deleted` event that arrives then is what stops the crawl. What does stop it
 * is a subscription nobody is paying for any more.
 */
function statusOf(subscription: Stripe.Subscription): SubscriptionStatus {
  if (
    subscription.status === "canceled" ||
    subscription.status === "incomplete_expired"
  ) {
    return "canceled";
  }
  if (subscription.pause_collection || subscription.status === "paused") {
    return "paused";
  }
  if (subscription.status === "past_due" || subscription.status === "unpaid") {
    return "past_due";
  }
  return "active";
}

/** The subscription an invoice belongs to, across the two shapes a subscription
 *  invoice has carried: `invoice.subscription` and, since the billing rewrite,
 *  `invoice.parent.subscription_details.subscription`. Both are read because a
 *  webhook endpoint can be sent either, and an id read as undefined would mean
 *  a failed payment that changes nothing. */
function subscriptionIdOfInvoice(invoice: Stripe.Invoice): string | null {
  const legacy = (invoice as unknown as { subscription?: unknown })
    .subscription;
  if (typeof legacy === "string") return legacy;
  if (legacy && typeof legacy === "object" && "id" in legacy) {
    const id = (legacy as { id?: unknown }).id;
    if (typeof id === "string") return id;
  }
  const parent = (
    invoice as unknown as {
      parent?: { subscription_details?: { subscription?: unknown } };
    }
  ).parent?.subscription_details?.subscription;
  if (typeof parent === "string") return parent;
  if (parent && typeof parent === "object" && "id" in parent) {
    const id = (parent as { id?: unknown }).id;
    if (typeof id === "string") return id;
  }
  return null;
}

/**
 * Store a fact, and let Stripe retry when the failure was transport.
 *
 * `server/orderState.ts` decides whether this host can keep it or has to forward
 * it to the engine. A transient failure is thrown so Stripe redelivers — that
 * retry is what delivers a schedule the engine missed during a restart. A
 * permanent one (no disk, no engine to forward to) is logged and answered 200:
 * the same delivery would fail forever, and a webhook endpoint stuck in a retry
 * loop is noise on top of the misconfiguration.
 */
async function keep(state: OrderState): Promise<void> {
  const outcome = await applyOrderState(state);
  if (outcome.error && !outcome.permanent) throw new Error(outcome.error);
}

function textBody(session: Stripe.Checkout.Session, paidAt: string): string {
  const site = session.metadata?.site ?? "(no address recorded)";
  const customer =
    session.metadata?.email ??
    session.customer_details?.email ??
    "(no email recorded)";
  const amount = formatAmount(session.amount_total);
  const credits = creditCount(session.metadata?.credits);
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
    `Sector:           ${sectorName(session.metadata?.sector)}`,
    `Analysis consent: ${session.metadata?.consentAt ?? "not recorded"}`,
    `Terms accepted:   ${session.metadata?.termsAt ?? "not recorded"}`,
    `Withdrawal:       ${session.metadata?.withdrawal === "immediate-performance" ? "immediate start agreed, right of withdrawal ends with performance" : "not recorded"}`,
    `Marketing:        ${session.metadata?.marketing === "yes" ? "yes — may be written to about later audits and offers" : "no"}`,
    `Paid:             ${amount} (${currencyCode(session)}, all taxes included)`,
    `Credits:          ${credits} bought, 1 spent on this audit, ${credits - 1} left for this address`,
    `When:             ${paidAt}`,
    `Stripe session:   ${session.id}`,
    `Dashboard:        https://dashboard.payments.stripe.com/payments/${session.payment_intent ?? ""}`,
    "",
    "Run the audit and send the PDF to the address above within 24 hours.",
  ].join("\n");
}

async function notify(session: Stripe.Checkout.Session): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  /* No key, no mail — and no crash either. The order is already recorded in
     Stripe with the address and the inbox in its metadata, so a missing
     provider costs the operator a dashboard lookup, not a customer. */
  if (!apiKey) {
    console.warn(
      `[order] ${session.id} paid but RESEND_API_KEY is unset; falling back to the Stripe dashboard.`,
    );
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
    text: textBody(
      session,
      session.created
        ? new Date(session.created * 1000).toISOString()
        : "unknown",
    ),
  });
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).end();
    return;
  }

  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const signature = header(req, "stripe-signature");
  const raw = req.body;

  if (
    !secret ||
    !signature ||
    !(Buffer.isBuffer(raw) || typeof raw === "string")
  ) {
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
          await keep({
            kind: "language",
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
        /* The pack arrives and the audit spends one credit, in that order, so a
           balance can never be driven below zero by the same order. Both lines
           carry the session id, which is what makes a retried delivery rewrite
           them rather than credit the pack a second time. */
        await keep({
          kind: "credits",
          sessionId: session.id,
          email:
            session.metadata?.email ?? session.customer_details?.email ?? "",
          credits: creditCount(session.metadata?.credits),
          site: session.metadata?.site ?? "",
        });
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
        await keep({
          kind: "subscription",
          id: subscriptionId,
          site: session.metadata?.site ?? "",
          email:
            session.metadata?.email ?? session.customer_details?.email ?? "",
          plan: session.metadata?.plan,
          status: "active",
        });
      }
    } else if (event.type === "invoice.payment_failed") {
      /* A card that stops working used to change nothing here: the local list
         said "active" and the schedule kept crawling a site nobody was paying
         for. The plan is disarmed and marked, and the `updated` event that
         follows a successful retry arms it again — so a declined card costs the
         customer a pause rather than the plan. */
      const subscriptionId = subscriptionIdOfInvoice(event.data.object);
      const known = subscriptionId ? getSubscription(subscriptionId) : null;
      if (known) {
        await keep({
          kind: "subscription",
          id: known.id,
          site: known.site,
          status: "past_due",
        });
      } else {
        console.warn(
          `[order] payment failed for a subscription this host does not hold (${subscriptionId ?? "no id"})`,
        );
      }
    } else if (event.type === "customer.subscription.updated") {
      /* Every state a plan can be in arrives here — a resumed subscription, a
         pause, a cancellation scheduled for the end of the period. Reading only
         the event this endpoint was written for left the local list and the
         schedule out of step with what Stripe was actually billing. */
      const subscription = event.data.object;
      const site =
        subscription.metadata?.site ??
        getSubscription(subscription.id)?.site ??
        "";
      if (site) {
        await keep({
          kind: "subscription",
          id: subscription.id,
          site,
          email: subscription.metadata?.email,
          plan: subscription.metadata?.plan,
          status: statusOf(subscription),
        });
      }
    } else if (event.type === "customer.subscription.deleted") {
      /* The end of a plan arrives as its own event, with no session attached —
         which is why the site and the address were copied onto the subscription
         when it was created. A deletion for a subscription this host never saw
         is ignored rather than stored blank. */
      const subscription = event.data.object;
      if (subscription.metadata?.site) {
        await keep({
          kind: "subscription",
          id: subscription.id,
          site: subscription.metadata.site,
          email: subscription.metadata.email,
          plan: subscription.metadata.plan,
          status: "canceled",
        });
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
