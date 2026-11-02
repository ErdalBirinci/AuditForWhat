import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { hostKey } from "../src/shared/url.js";
import {
  isReportLanguage,
  type ReportLanguage,
} from "../src/shared/reportLanguage.js";

/**
 * The language each paid order asked for.
 *
 * Stripe owns the money, and the checkout session carries the buyer's choice in
 * its metadata — but a dossier is printed in this console, weeks after the
 * payment and by somebody who was not on the sales page. Leaving the language
 * only in the payment session means it is one dashboard away from the document
 * it governs, and the failure mode is a German client receiving an English
 * report, which is a document they have to pay somebody to redo.
 *
 * So the webhook writes it here, against the site, and the console reads it back
 * when a dossier is opened. `sessionId` is the identity as well as the
 * idempotency key: Stripe retries a delivery, and two lines for one order would
 * make the newest-order read ambiguous.
 *
 * The record holds nothing the sale does not: which site, which language, which
 * address it goes to, and when. No audit content, no findings, no price.
 */
export interface OrderedLanguage {
  /** Stripe's checkout session id — idempotent by construction. */
  sessionId: string;
  /** The site as it was ordered, kept verbatim for the operator's benefit. */
  target: string;
  email: string;
  language: ReportLanguage;
  orderedAt: string;
}

const persisted = process.env.SA_PERSIST !== "0";
const auditDirectory =
  process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");
const file =
  process.env.SA_ORDER_LANGUAGES_FILE ??
  join(dirname(auditDirectory), "orders.json");

/** Bounded like every other sidecar here: an unbounded file read at boot is a
 *  process that does not start. */
const MAX_ORDERS = 500;

const orders = new Map<string, OrderedLanguage>();

function write(): void {
  if (!persisted) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(
      temp,
      JSON.stringify({ orders: [...orders.values()] }, null, 2),
    );
    renameSync(temp, file);
  } catch {
    // A read-only volume costs the operator this shortcut, not the sale.
  }
}

function load(): void {
  if (!persisted) return;
  let parsed: { orders?: unknown };
  try {
    parsed = JSON.parse(readFileSync(file, "utf8")) as { orders?: unknown };
  } catch {
    return; // nothing ordered yet
  }
  if (!Array.isArray(parsed.orders)) return;
  for (const entry of parsed.orders) {
    const row = entry as Partial<OrderedLanguage>;
    if (typeof row.sessionId !== "string" || typeof row.target !== "string") {
      continue;
    }
    // A language this build cannot print is not an order worth remembering: it
    // would only be offered back as a choice nothing can honour.
    if (!isReportLanguage(row.language)) continue;
    orders.set(row.sessionId, {
      sessionId: row.sessionId,
      target: row.target,
      email: typeof row.email === "string" ? row.email : "",
      language: row.language,
      orderedAt:
        typeof row.orderedAt === "string"
          ? row.orderedAt
          : new Date().toISOString(),
    });
  }
}

load();

/**
 * Record what one paid order asked for. Returns null when the session carried
 * no usable language — an order placed before this field existed, which is a
 * real state and not an error to invent a default for.
 */
export function recordOrderedLanguage(input: {
  sessionId: string;
  target: string;
  email?: string;
  language: unknown;
  orderedAt?: string;
}): OrderedLanguage | null {
  const sessionId = input.sessionId.trim();
  const target = input.target.trim();
  if (!sessionId || !target) return null;
  if (!isReportLanguage(input.language)) return null;

  if (!orders.has(sessionId) && orders.size >= MAX_ORDERS) {
    // Oldest first, by the order's own date: the oldest order is the one least
    // likely to still be waiting for its dossier.
    const oldest = [...orders.values()].sort((a, b) =>
      a.orderedAt.localeCompare(b.orderedAt),
    )[0];
    if (oldest) orders.delete(oldest.sessionId);
  }

  const row: OrderedLanguage = {
    sessionId,
    target,
    email: (input.email ?? "").trim(),
    language: input.language,
    orderedAt: input.orderedAt ?? new Date().toISOString(),
  };
  orders.set(sessionId, row);
  write();
  return row;
}

/**
 * The language the newest order of this site asked for.
 *
 * Matched on the folded host, like the deletion trail, because the two sides
 * write the site differently: Stripe carries the address the buyer typed, the
 * audit carries the canonical URL the crawl resolved, and a report that ignored
 * its own order because one had `www.` and the other did not would be a rule
 * with no upside.
 */
export function orderedLanguageFor(target: string): OrderedLanguage | null {
  const want = hostKey(target);
  if (!want) return null;
  let newest: OrderedLanguage | null = null;
  for (const row of orders.values()) {
    if (hostKey(row.target) !== want) continue;
    if (!newest || row.orderedAt > newest.orderedAt) newest = row;
  }
  return newest;
}

/** How many orders this engine remembers. */
export function orderedLanguageCount(): number {
  return orders.size;
}
