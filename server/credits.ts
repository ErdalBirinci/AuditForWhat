import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * The credit ledger: what each address bought, and what it spent.
 *
 * One credit is one audit — that is the whole catalogue — so this file answers
 * the two questions the shop could not answer before: how many audits a buyer
 * still has, and which order spent the last one.
 *
 * Entries are signed lines rather than a stored balance. A balance is a single
 * number that can drift from the history that produced it; a ledger can be
 * summed, and a mistake in the sum is visible instead of silent. Stripe's
 * session id is the identity of both halves of an order, so a delivery Stripe
 * retries rewrites one line instead of adding a second.
 *
 * Nothing here holds audit content: an address, a site, a number and a date.
 */

export type CreditReason = "purchase" | "spend";

export interface CreditEntry {
  /** `session:<id>:purchase` or `session:<id>:spend` — the idempotency key. */
  id: string;
  at: string;
  /** Lower-cased, because a balance belongs to a mailbox rather than a spelling. */
  email: string;
  /** Positive for a purchase, negative for a spend. */
  delta: number;
  reason: CreditReason;
  /** The site the order named. Empty on a line written without one. */
  site: string;
  sessionId: string;
}

export interface CreditAccount {
  email: string;
  /** What is left: purchases minus spends, summed from every line. */
  balance: number;
  purchased: number;
  spent: number;
  lastAt: string;
}

const auditDirectory =
  process.env.SA_PERSIST_DIR ?? join(process.cwd(), "data", "audits");
const file =
  process.env.SA_CREDITS_FILE ?? join(dirname(auditDirectory), "credits.json");
const persisted = process.env.SA_PERSIST !== "0";
/** Bounded like every other sidecar here: an unbounded file read at boot is a
 *  process that does not start. */
const MAX_ENTRIES = 5000;

const entries = new Map<string, CreditEntry>();

/** Whether the operator has already been told the file is growing. */
let ceilingNoted = false;

/** How many spend lines the cap has removed, carried in the file so that a
 *  restart does not report a trimmed ledger as clean. */
let trimmedEntries = 0;

function write(): void {
  if (!persisted) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(
      temp,
      JSON.stringify(
        { entries: [...entries.values()], trimmed: trimmedEntries },
        null,
        2,
      ),
    );
    renameSync(temp, file);
  } catch {
    // A read-only volume costs the operator the list, not the sale.
  }
}

function load(): void {
  if (!persisted) return;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as {
      entries?: unknown;
      trimmed?: unknown;
    };
    if (!Array.isArray(parsed.entries)) return;
    /* The count travels with the file, because a trim that happened before a
       restart is still a trim: the daily watch reads this number and would
       report a process that has forgotten it as a ledger nothing was ever
       deleted from. An older file has no field and reads as zero, which is
       what a ledger written before the cap ever deleted anything means. */
    trimmedEntries =
      typeof parsed.trimmed === "number" && Number.isFinite(parsed.trimmed)
        ? Math.max(0, Math.trunc(parsed.trimmed))
        : 0;
    for (const entry of parsed.entries) {
      const row = entry as Partial<CreditEntry>;
      if (typeof row.id !== "string" || typeof row.email !== "string") continue;
      if (typeof row.delta !== "number" || !Number.isFinite(row.delta))
        continue;
      if (row.reason !== "purchase" && row.reason !== "spend") continue;
      entries.set(row.id, {
        id: row.id,
        at: typeof row.at === "string" ? row.at : new Date().toISOString(),
        email: row.email,
        delta: row.delta,
        reason: row.reason,
        site: typeof row.site === "string" ? row.site : "",
        sessionId: typeof row.sessionId === "string" ? row.sessionId : "",
      });
    }
  } catch {
    // Nothing saved yet.
  }
}

load();

function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

/**
 * Make one slot in the cap without ever deleting a purchase.
 *
 * A purchase is money that was paid; a spend is the audit that money bought.
 * They are not interchangeable when the file is full, and the previous rule
 * — oldest line wins, whatever kind it is — could drop the purchase and keep
 * the spend. An address whose remaining lines then summed to -1 was shown a
 * negative balance, refused the audit it had already paid for, and left the
 * operator with a ledger that says the buyer owes credits rather than owns
 * them.
 *
 * Spends are therefore the only candidates. Dropping one can only raise a
 * balance, which errs towards handing an audit back rather than charging for
 * one, and it is the oldest line the operator is least likely to be reading.
 * When nothing but purchases is left the map is allowed to grow past the cap
 * and says so once: purchases are bounded by sales, and refusing to record a
 * paid pack to keep a file small is the worse trade of the two.
 */
function makeRoom(): void {
  const oldestSpend = [...entries.values()]
    .filter((entry) => entry.reason === "spend")
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))[0];
  if (oldestSpend) {
    entries.delete(oldestSpend.id);
    trimmedEntries += 1;
    return;
  }
  if (ceilingNoted) return;
  ceilingNoted = true;
  console.warn(
    `[credits] all ${entries.size} lines in ${file} are purchases, so the ledger grows past ${MAX_ENTRIES} rather than delete a paid line.`,
  );
}

/** One line, idempotent by id. Returns null for anything that is not a line
 *  this ledger can sum: an empty address, a zero delta, a missing id. */
export function recordCredit(input: {
  id: string;
  email: string;
  delta: number;
  reason: CreditReason;
  site?: string;
  sessionId?: string;
  at?: string;
}): CreditEntry | null {
  const id = input.id.trim();
  const email = normalizeEmail(input.email);
  if (!id || id.length > 240) return null;
  if (!email || !email.includes("@")) return null;
  if (!Number.isFinite(input.delta) || input.delta === 0) return null;

  const row: CreditEntry = {
    id,
    at: input.at ?? new Date().toISOString(),
    email,
    delta: Math.trunc(input.delta),
    reason: input.reason,
    site: input.site?.trim() ?? "",
    sessionId: input.sessionId?.trim() ?? "",
  };

  if (!entries.has(id) && entries.size >= MAX_ENTRIES) makeRoom();

  entries.set(id, row);
  write();
  return row;
}

/** Every line for one address, summed. Exported for the tests and for the
 *  spend check below; the console reads `listCreditAccounts`. */
export function balanceOf(email: unknown): number {
  const address = normalizeEmail(email);
  if (!address) return 0;
  let balance = 0;
  for (const entry of entries.values()) {
    if (entry.email === address) balance += entry.delta;
  }
  return balance;
}

/**
 * One address's account, or null when it has never bought or spent.
 *
 * The console uses `listCreditAccounts` because its question is "who still has
 * audits owed"; the buyer's own page asks the narrower one, and asking it here
 * means the balance it shows is summed the same way the console sums it.
 */
export function accountFor(email: unknown): CreditAccount | null {
  const address = normalizeEmail(email);
  if (!address) return null;
  let account: CreditAccount | null = null;
  for (const entry of entries.values()) {
    if (entry.email !== address) continue;
    account ??= {
      email: address,
      balance: 0,
      purchased: 0,
      spent: 0,
      lastAt: entry.at,
    };
    account.balance += entry.delta;
    if (entry.delta > 0) account.purchased += entry.delta;
    else account.spent += -entry.delta;
    if (entry.at > account.lastAt) account.lastAt = entry.at;
  }
  return account;
}

/** Spend one credit on one order. Refused when there is nothing to spend, so
 *  a balance can never be driven below zero by a late or duplicated delivery. */
export function spendCredit(input: {
  sessionId: string;
  email: string;
  site?: string;
}): CreditEntry | null {
  const email = normalizeEmail(input.email);
  const sessionId = input.sessionId.trim();
  if (!email || !sessionId) return null;
  const id = `session:${sessionId}:spend`;
  const existing = entries.get(id);
  if (existing) return existing;
  if (balanceOf(email) <= 0) return null;
  return recordCredit({
    id,
    email,
    delta: -1,
    reason: "spend",
    site: input.site,
    sessionId,
  });
}

/**
 * Record a paid pack: its credits arrive, and the audit it bought spends one.
 *
 * Both lines carry the same session id, so Stripe retrying the webhook rewrites
 * the same two lines rather than crediting the pack twice. A purchase of four
 * therefore leaves three, which is the number of audits still owed.
 */
export function purchaseCredits(input: {
  sessionId: string;
  email: string;
  credits: number;
  site?: string;
}): { purchased: CreditEntry; spent: CreditEntry | null } | null {
  const sessionId = input.sessionId.trim();
  const email = normalizeEmail(input.email);
  const credits = Math.trunc(input.credits);
  if (!sessionId || !email) return null;
  if (!Number.isFinite(credits) || credits < 1 || credits > 100) return null;

  const purchased =
    entries.get(`session:${sessionId}:purchase`) ??
    recordCredit({
      id: `session:${sessionId}:purchase`,
      email,
      delta: credits,
      reason: "purchase",
      site: input.site,
      sessionId,
    });
  if (!purchased) return null;

  const spent = spendCredit({
    sessionId,
    email,
    site: input.site,
  });
  return { purchased, spent };
}

/** The line an order already spent, or null.
 *
 *  The credit order asks this before it spends anything: the caller's own
 *  order id is what `spendCredit` files the line under, so a request
 *  delivered twice finds the first attempt's line instead of writing a
 *  second. Looked up under the key `spendCredit` actually writes
 *  (`session:<id>:spend`) rather than the `credit_<id>` the route builds —
 *  the two are not the same string, which is what made an earlier version of
 *  this check never match. */
export function spendForSession(sessionId: string): CreditEntry | null {
  const key = sessionId.trim();
  if (!key) return null;
  return entries.get(`session:${key}:spend`) ?? null;
}

/** One address's own lines, newest first.
 *
 *  The buyer's page asked for the newest 500 lines of the whole ledger and
 *  filtered them afterwards, so once other buyers had written more than that
 *  a buyer's own purchases fell out of the answer while the balance beside
 *  them stayed summed from every line. Filtering first is the fix. */
export function creditEntriesFor(email: unknown, limit = 50): CreditEntry[] {
  const address = normalizeEmail(email);
  if (!address) return [];
  const cap = Number.isFinite(limit) ? Math.max(1, Math.trunc(limit)) : 50;
  return [...entries.values()]
    .filter((entry) => entry.email === address)
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
    .slice(0, cap);
}

/** One row per address, most credits first — the operator's question is
 *  "who still has audits owed", not "what happened on Tuesday". */
export function listCreditAccounts(): CreditAccount[] {
  const byEmail = new Map<string, CreditAccount>();
  for (const entry of entries.values()) {
    const account = byEmail.get(entry.email) ?? {
      email: entry.email,
      balance: 0,
      purchased: 0,
      spent: 0,
      lastAt: entry.at,
    };
    account.balance += entry.delta;
    if (entry.delta > 0) account.purchased += entry.delta;
    else account.spent += -entry.delta;
    if (entry.at > account.lastAt) account.lastAt = entry.at;
    byEmail.set(entry.email, account);
  }
  return [...byEmail.values()].sort(
    (a, b) =>
      b.balance - a.balance ||
      b.lastAt.localeCompare(a.lastAt) ||
      a.email.localeCompare(b.email),
  );
}

/** The newest lines, for a console that has to show its working. */
export function creditEntries(limit = 50): CreditEntry[] {
  const cap = Number.isFinite(limit) ? Math.max(1, Math.trunc(limit)) : 50;
  return [...entries.values()]
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
    .slice(0, cap);
}

/** How many lines exist, purchases and spends together. */
export function creditEntryCount(): number {
  return entries.size;
}

/**
 * How full the ledger is, and whether its cap has started deleting.
 *
 * The cap only ever removes spend lines, so these two numbers are what an
 * operator watching it needs: the file is at its ceiling, and history has
 * stopped being complete. Without the count the only evidence of a trim was a
 * console line in the container log, which is not where anybody looks until a
 * buyer asks why an audit they ran last year is missing.
 *
 * `trimmed` is a lifetime count, read back from the file at boot: a restart
 * that forgot it would make a trimmed ledger look clean, and the watch that
 * reads this number would have nothing to say. It is not a ledger line on
 * purpose — a trim is bookkeeping of ours, not something anybody paid for, and
 * a line for it would spend a slot on a credit nobody bought.
 */
export function creditLedgerStats(): {
  entries: number;
  maxEntries: number;
  trimmed: number;
} {
  return {
    entries: entries.size,
    maxEntries: MAX_ENTRIES,
    trimmed: trimmedEntries,
  };
}

/** Test-only: forget the in-memory ledger between cases in one process. */
export function resetCreditsForTests(): void {
  entries.clear();
  trimmedEntries = 0;
  ceilingNoted = false;
  write();
}
