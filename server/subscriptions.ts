import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { planById, type PlanId } from "../src/shared/plans.js";

/**
 * The subscriptions the operator is being paid for.
 *
 * Stripe owns the money and the billing cycle; this file owns the answer to the
 * only question the console has to answer — which site is this customer paying
 * to have watched, and is the watch still on. Keeping that in Stripe alone would
 * mean the operator has to open a second dashboard to decide whether a dossier
 * is owed this month.
 *
 * Written from the webhook, which is the one place that learns about a
 * subscription before anybody asks. Recording is idempotent by subscription id
 * because Stripe retries a delivery for days on a 5xx.
 */
export type SubscriptionStatus = "active" | "past_due" | "paused" | "canceled";

export interface Subscription {
  /** Stripe's subscription id — the idempotency key as well as the identity. */
  id: string;
  site: string;
  email: string;
  plan: PlanId;
  status: SubscriptionStatus;
  createdAt: string;
  updatedAt: string;
}

const auditsDir =
  process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");
const storeFile = join(dirname(auditsDir), "subscriptions.json");
const persisted = process.env.SA_PERSIST !== "0";
/** A list of paying customers is bounded for the same reason the audit store is:
 *  an unbounded file read at boot is a process that does not start. */
const MAX_SUBSCRIPTIONS = 500;

const STATUSES: readonly SubscriptionStatus[] = [
  "active",
  "past_due",
  "paused",
  "canceled",
];

/** A status read back from disk. An unknown value loads as `active` rather than
 *  hiding a paying customer from the list the console reads. */
function statusOf(value: unknown): SubscriptionStatus {
  return typeof value === "string" &&
    (STATUSES as readonly string[]).includes(value)
    ? (value as SubscriptionStatus)
    : "active";
}

const subscriptions = new Map<string, Subscription>();

function write(): void {
  if (!persisted) return;
  try {
    mkdirSync(dirname(storeFile), { recursive: true });
    const temp = `${storeFile}.tmp`;
    writeFileSync(
      temp,
      JSON.stringify({ subscriptions: [...subscriptions.values()] }, null, 2),
    );
    renameSync(temp, storeFile);
  } catch {
    // A read-only volume costs the operator the list, not the sale.
  }
}

function load(): void {
  if (!persisted) return;
  try {
    const parsed = JSON.parse(readFileSync(storeFile, "utf8")) as {
      subscriptions?: unknown;
    };
    if (!Array.isArray(parsed.subscriptions)) return;
    for (const entry of parsed.subscriptions) {
      const row = entry as Partial<Subscription>;
      if (typeof row.id !== "string" || typeof row.site !== "string") continue;
      subscriptions.set(row.id, {
        id: row.id,
        site: row.site,
        email: typeof row.email === "string" ? row.email : "",
        plan: planById(row.plan).id,
        status: statusOf(row.status),
        createdAt:
          typeof row.createdAt === "string"
            ? row.createdAt
            : new Date().toISOString(),
        updatedAt:
          typeof row.updatedAt === "string"
            ? row.updatedAt
            : new Date().toISOString(),
      });
    }
  } catch {
    // Nothing saved yet.
  }
}

load();

/**
 * Record or update one subscription.
 *
 * `canceled` is one-way: Stripe can send `active` again for a subscription that
 * was resumed, and a resumption is a real state, so the caller is trusted to
 * send what happened rather than this function inferring it.
 */
export function recordSubscription(input: {
  id: string;
  site: string;
  email?: string;
  plan?: unknown;
  status?: SubscriptionStatus;
}): Subscription | null {
  const id = input.id.trim();
  if (!id || id.length > 120) return null;
  const site = input.site.trim();
  if (!site) return null;

  const now = new Date().toISOString();
  const existing = subscriptions.get(id);
  const plan =
    input.plan === undefined
      ? (existing?.plan ?? planById(undefined).id)
      : planById(input.plan).id;
  const row: Subscription = {
    id,
    site,
    email: (input.email ?? existing?.email ?? "").trim(),
    plan,
    status: input.status ?? existing?.status ?? "active",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  if (!existing && subscriptions.size >= MAX_SUBSCRIPTIONS) {
    // Oldest first: the oldest subscription is the one most likely to have been
    // cancelled already, and losing an active one would hide money owed.
    const oldest = [...subscriptions.values()].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    )[0];
    if (oldest) subscriptions.delete(oldest.id);
  }

  subscriptions.set(id, row);
  write();
  return row;
}

/** Newest first. */
export function listSubscriptions(): Subscription[] {
  return [...subscriptions.values()].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

/** One subscription, or nothing. Used by a webhook event that names only the
 *  subscription — an invoice, a status change — and has no session metadata on
 *  it to say which site the plan is for. */
export function getSubscription(id: string): Subscription | null {
  return subscriptions.get(id.trim()) ?? null;
}

/**
 * Mark one cancelled, locally.
 *
 * Not a cancel button on Stripe: cancelling a payment is an action on somebody's
 * money, and it belongs where the money is. The console uses this for the case
 * that actually happens — Stripe says the subscription ended and the local list
 * has not caught up — and the label says so.
 */
export function cancelSubscription(id: string): Subscription | null {
  const row = subscriptions.get(id);
  if (!row) return null;
  const next: Subscription = {
    ...row,
    status: "canceled",
    updatedAt: new Date().toISOString(),
  };
  subscriptions.set(id, next);
  write();
  return next;
}
