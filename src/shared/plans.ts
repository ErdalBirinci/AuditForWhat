/**
 * What is for sale, in one place.
 *
 * The price appears in three surfaces that must never disagree: the sales page,
 * the Stripe session and the receipt. It used to live in each of them — a
 * string in the page, an integer in the checkout handler, and whatever Stripe
 * was told at the moment of the sale — so a price change was three edits and a
 * silent failure whenever one of them was missed.
 *
 * One credit is one audit. There are no plans and no subscriptions: a buyer
 * buys a pack of credits once and spends a credit on each site they want
 * measured, which is the whole catalogue. The three packs differ only in how
 * many audits they carry and what that makes each one cost.
 */
export type PlanId = "credit1" | "credit5" | "credit10";

export interface Plan {
  id: PlanId;
  /** Audits this pack pays for. One credit is one audit. */
  credits: number;
  /** Charged in euro cents, tax included, exactly as advertised. */
  priceCents: number;
}

export const PLANS: Record<PlanId, Plan> = {
  credit1: {
    id: "credit1",
    credits: 1,
    priceCents: 2999,
  },
  credit5: {
    id: "credit5",
    credits: 5,
    priceCents: 12500,
  },
  credit10: {
    id: "credit10",
    credits: 10,
    priceCents: 24000,
  },
};

export const PLAN_IDS: readonly PlanId[] = ["credit1", "credit5", "credit10"];

/**
 * The pack a request names, or one credit.
 *
 * Deliberately forgiving about a missing or unrecognised value and strict about
 * nothing else: a page cached before this catalogue existed posts `single`, or
 * `monitoring`, or nothing at all, and refusing it would break the only purchase
 * that page knows how to make. It buys one credit, which is what it was priced
 * at. An unknown string is not an error either — it is a client newer than this
 * deployment, and it buys the smallest pack rather than nothing.
 */
export function planById(input: unknown): Plan {
  if (typeof input !== "string") return PLANS.credit1;
  return PLANS[input as PlanId] ?? PLANS.credit1;
}

/** `29,99` — the sales page's format, comma decimal, no trailing zero padding. */
export function formatPrice(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
