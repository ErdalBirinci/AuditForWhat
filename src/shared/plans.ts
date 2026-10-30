/**
 * What is for sale, in one place.
 *
 * The price appears in three surfaces that must never disagree: the sales page,
 * the Stripe session and the receipt. It used to live in each of them — a
 * string in the page, an integer in the checkout handler, and whatever Stripe
 * was told at the moment of the sale — so a price change was three edits and a
 * silent failure whenever one of them was missed.
 *
 * `single` is the audit the product was built around. The two recurring plans
 * are the same engine on a calendar: a monitoring plan re-audits one site and
 * sends the diff, and the agency plan is the same thing across the ten sites a
 * studio keeps for its clients. The difference between them is the number of
 * targets and the name on the document, not the depth of the audit.
 */
export type PlanId = "single" | "monitoring" | "agency";

export interface Plan {
  id: PlanId;
  /** Charged in euro cents, tax included, exactly as advertised. */
  priceCents: number;
  /** `null` is a one-off payment; `"month"` is a Stripe recurring price. */
  interval: "month" | null;
  /** How many targets one purchase covers. */
  sites: number;
  /**
   * Whether the dossier carries the buyer's name instead of the engine's.
   *
   * White-label is not a cosmetic flag: the client of an agency should not have
   * to learn which tool the agency uses, and the audit record already carries
   * the provider it was filed by, so the PDF can print that.
   */
  whiteLabel: boolean;
}

export const PLANS: Record<PlanId, Plan> = {
  single: {
    id: "single",
    priceCents: 2999,
    interval: null,
    sites: 1,
    whiteLabel: false,
  },
  monitoring: {
    id: "monitoring",
    priceCents: 3900,
    interval: "month",
    sites: 1,
    whiteLabel: false,
  },
  agency: {
    id: "agency",
    priceCents: 19900,
    interval: "month",
    sites: 10,
    whiteLabel: true,
  },
};

export const PLAN_IDS: readonly PlanId[] = ["single", "monitoring", "agency"];

/**
 * The plan a request names, or the one-off audit.
 *
 * Deliberately forgiving about a missing or unrecognised value and strict about
 * nothing else: an old page in a cached bundle posts no `plan` at all, and
 * refusing it would break the only purchase that existed before this catalogue
 * did. An unknown string is not an error either — it is a client that is newer
 * than this deployment, and it buys the default rather than nothing.
 */
export function planById(input: unknown): Plan {
  if (typeof input !== "string") return PLANS.single;
  return PLANS[input as PlanId] ?? PLANS.single;
}

/** `29,99` — the sales page's format, comma decimal, no trailing zero padding. */
export function formatPrice(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
