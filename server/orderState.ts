import { operatorSecrets } from "./config.js";
import { purchaseCredits } from "./credits.js";
import { createSchedule, listSchedules, updateSchedule } from "./schedules.js";
import { recordOrderedLanguage } from "./orderLanguages.js";
import {
  recordSubscription,
  type Subscription,
  type SubscriptionStatus,
} from "./subscriptions.js";

/**
 * What an order taught this system, and where it has to be kept.
 *
 * `api/webhook.ts` runs wherever the order endpoints are deployed, and every
 * fact it learns — the language an order was placed in, the subscription being
 * paid for, the schedule a monitoring plan arms — lives in files beside the
 * audit store. On the engine that is the right place, and it is where the
 * scheduler that acts on a schedule is running.
 *
 * On a serverless host it is the wrong place twice over: the write lands in a
 * temporary directory the next invocation cannot see, and the scheduler that
 * would act on it is not there at all. A monitoring plan bought through that
 * deployment used to arm nothing, silently, while the money moved.
 *
 * So each fact is named once here and then either applied locally or forwarded
 * to the engine's own `/api/orders/state`. A host that can do neither says so
 * in the log, and says whether a retry would help — because a payment that
 * quietly buys no monitoring is the failure this module exists to make loud.
 */

export type OrderState =
  | {
      kind: "language";
      sessionId: string;
      target: string;
      email: string;
      language?: unknown;
      orderedAt?: string;
    }
  | {
      kind: "credits";
      sessionId: string;
      email: string;
      credits: number;
      site: string;
    }
  | {
      kind: "subscription";
      id: string;
      site: string;
      email?: string;
      plan?: unknown;
      status: SubscriptionStatus;
    };

export interface OrderStateOutcome {
  /** Who applied it, or `null` when nobody could. */
  via: "local" | "engine" | null;
  /** True when no retry can help: this host has nowhere to put the fact. */
  permanent: boolean;
  error: string | null;
}

const STATUSES: readonly SubscriptionStatus[] = [
  "active",
  "past_due",
  "paused",
  "canceled",
];

export function isSubscriptionStatus(
  value: unknown,
): value is SubscriptionStatus {
  return (
    typeof value === "string" && (STATUSES as readonly string[]).includes(value)
  );
}

/**
 * The shape a forwarded state arrives in.
 *
 * Written as a validator rather than a type assertion because the engine's
 * endpoint is reachable with a token, and a token is a credential rather than a
 * promise about the body. Anything that is not one of the two facts is refused
 * before it reaches a store.
 */
export function parseOrderState(value: unknown): OrderState | null {
  if (value === null || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;

  if (row.kind === "language") {
    if (typeof row.sessionId !== "string" || row.sessionId.trim() === "")
      return null;
    if (row.sessionId.length > 200) return null;
    if (typeof row.target !== "string" || row.target.trim() === "") return null;
    if (typeof row.email !== "string") return null;
    if (row.orderedAt !== undefined && typeof row.orderedAt !== "string")
      return null;
    return {
      kind: "language",
      sessionId: row.sessionId.trim(),
      target: row.target.trim(),
      email: row.email,
      language: row.language,
      orderedAt: row.orderedAt,
    };
  }

  if (row.kind === "credits") {
    if (typeof row.sessionId !== "string" || row.sessionId.trim() === "")
      return null;
    if (row.sessionId.length > 200) return null;
    if (typeof row.email !== "string" || !row.email.includes("@")) return null;
    if (
      typeof row.credits !== "number" ||
      !Number.isInteger(row.credits) ||
      row.credits < 1 ||
      row.credits > 100
    )
      return null;
    if (typeof row.site !== "string") return null;
    return {
      kind: "credits",
      sessionId: row.sessionId.trim(),
      email: row.email.trim(),
      credits: row.credits,
      site: row.site,
    };
  }

  if (row.kind === "subscription") {
    if (typeof row.id !== "string" || row.id.trim() === "") return null;
    if (row.id.length > 120) return null;
    if (typeof row.site !== "string" || row.site.trim() === "") return null;
    if (!isSubscriptionStatus(row.status)) return null;
    if (row.email !== undefined && typeof row.email !== "string") return null;
    return {
      kind: "subscription",
      id: row.id.trim(),
      site: row.site.trim(),
      email: row.email as string | undefined,
      plan: row.plan,
      status: row.status,
    };
  }

  return null;
}

/** Only an http(s) address is ever armed: the scheduler would otherwise be a
 *  standing instruction to crawl `file://` or worse. */
function armable(site: string): boolean {
  try {
    return /^https?:$/.test(new URL(site).protocol);
  } catch {
    return false;
  }
}

/** The scheduler's longest interval is a month, and a new schedule is due
 *  immediately — so the paid audit runs now rather than in thirty days. */
const MONTH_HOURS = 720;

function arm(site: string): void {
  if (!armable(site)) return;
  const outcome = createSchedule({
    url: site,
    intervalHours: MONTH_HOURS,
    operator: null,
  });
  if (outcome.error) {
    console.error(
      `[order] could not arm a schedule for ${site}: ${outcome.error}`,
    );
  }
}

function disarm(site: string): void {
  for (const schedule of listSchedules()) {
    if (schedule.target === site && schedule.enabled) {
      updateSchedule(schedule.id, { enabled: false });
    }
  }
}

/**
 * Apply a fact in this process.
 *
 * `past_due` and `paused` disarm as well as `canceled`: a subscription that is
 * not being paid for is not being watched. A successful retry arrives as
 * `customer.subscription.updated` with `active`, and that arms the schedule
 * again — so a declined card costs the customer a pause rather than the plan.
 */
export function applyOrderStateLocally(state: OrderState): void {
  if (state.kind === "language") {
    recordOrderedLanguage({
      sessionId: state.sessionId,
      target: state.target,
      email: state.email,
      language: state.language,
      orderedAt: state.orderedAt,
    });
    return;
  }

  if (state.kind === "credits") {
    const outcome = purchaseCredits({
      sessionId: state.sessionId,
      email: state.email,
      credits: state.credits,
      site: state.site,
    });
    if (!outcome) {
      console.error(
        "[order] could not record " +
          state.credits +
          " credits for " +
          (state.email || "an address"),
      );
    }
    return;
  }

  if (!armable(state.site)) return;
  const recorded: Subscription | null = recordSubscription({
    id: state.id,
    site: state.site,
    email: state.email,
    plan: state.plan,
    status: state.status,
  });
  if (!recorded) return;
  if (recorded.status === "active") arm(recorded.site);
  else disarm(recorded.site);
}

/** Whether this process keeps state between requests. A serverless function
 *  reports VERCEL and gets a fresh temporary directory per invocation; anything
 *  else with persistence on has a directory that outlives the call. */
export function stateIsDurable(): boolean {
  return process.env.SA_PERSIST !== "0" && !process.env.VERCEL;
}

/** How long a forward may take. The webhook has to answer Stripe, and a slow
 *  engine must not turn into a Stripe timeout that looks like a failed order. */
function timeoutMs(): number {
  const parsed = Number.parseInt(process.env.ORDER_STATE_TIMEOUT_MS ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 8_000;
}

/**
 * Keep a fact, here or on the engine.
 *
 * A forward that fails is reported as retryable, because Stripe retries a 5xx
 * for days and that retry is exactly what delivers a schedule the engine missed
 * during a restart. A host with no destination is not retryable: the same
 * delivery would fail forever, so the log names the two variables instead.
 */
export async function applyOrderState(
  state: OrderState,
): Promise<OrderStateOutcome> {
  if (stateIsDurable()) {
    applyOrderStateLocally(state);
    return { via: "local", permanent: false, error: null };
  }

  const origin = (process.env.SA_ENGINE_ORIGIN ?? "")
    .trim()
    .replace(/\/+$/, "");
  // Same list the gate uses: a host that configures its tokens only in
  // SA_API_TOKENS still has to be able to forward an order, or a paid plan
  // arrives on a machine that cannot tell the engine about it.
  const token = operatorSecrets()[0] ?? "";
  const label =
    state.kind === "subscription" ? state.id : `order ${state.sessionId}`;

  if (!origin || !token) {
    const error =
      `this host keeps no state between requests and SA_ENGINE_ORIGIN or an operator token (SA_API_TOKEN or SA_API_TOKENS) is unset, ` +
      `so the engine will not learn about ${label}`;
    console.error(`[order] ${error}`);
    return { via: null, permanent: true, error };
  }

  try {
    const response = await fetch(`${origin}/api/orders/state`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(state),
      signal: AbortSignal.timeout(timeoutMs()),
    });
    if (!response.ok) {
      const error = `${origin}/api/orders/state answered ${response.status} for ${label}`;
      console.error(`[order] ${error}`);
      return { via: null, permanent: false, error };
    }
    return { via: "engine", permanent: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[order] could not forward ${label} to the engine: ${message}`,
    );
    return { via: null, permanent: false, error: message };
  }
}
