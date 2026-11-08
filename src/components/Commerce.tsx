import { useCallback, useEffect, useState } from "react";
import { Mail, RefreshCw, ReceiptText } from "lucide-react";
import {
  api,
  type CreditAccountView,
  type CreditLedgerView,
  type LeadView,
  type SubscriptionView,
} from "../api";
import type { Locale, T } from "../i18n";
import { Notice } from "./ui";

/**
 * What was sold, and who asked.
 *
 * Two lists that only meet here. A subscription arrives from Stripe's webhook
 * the moment a monitoring plan is paid for; an address arrives from the free
 * check the moment somebody asks for the one-page report. Neither belongs in
 * the audit list — neither is a dossier — but both are the reason a dossier
 * gets ordered, and an operator who has to open two other dashboards to see
 * them does not look.
 *
 * The console shows the front door and the register; it does not try to be the
 * billing system. Cancelling marks the row, and the label says so, because a
 * button that looks like it stops a payment and does not is the worst kind of
 * button to put next to somebody's money.
 */
export function Commerce({ t, locale }: { t: T; locale: Locale }) {
  const [subscriptions, setSubscriptions] = useState<SubscriptionView[] | null>(
    null,
  );
  const [leads, setLeads] = useState<LeadView[] | null>(null);
  const [credits, setCredits] = useState<CreditAccountView[] | null>(null);
  const [ledger, setLedger] = useState<CreditLedgerView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [plans, addresses, book] = await Promise.all([
        api.subscriptions(),
        api.leads(),
        api.credits(),
      ]);
      setSubscriptions(plans.subscriptions);
      setLeads(addresses.leads);
      setCredits(book.accounts);
      setLedger(book.ledger ?? null);
    } catch (failure) {
      // A console that cannot reach the engine must say so; an empty list would
      // be read as "nobody bought anything", which is a different fact.
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function cancel(id: string): Promise<void> {
    setCancelling(id);
    try {
      const { subscription } = await api.cancelSubscription(id);
      setSubscriptions((current) =>
        (current ?? []).map((row) => (row.id === id ? subscription : row)),
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setCancelling(null);
    }
  }

  const when = (iso: string) => new Date(iso).toLocaleDateString(locale);

  return (
    <div className="pt-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="hero-title">{t("commerce.heading")}</h1>
          <p className="mt-3 max-w-[70ch] text-[14.5px] leading-relaxed text-ink-2">
            {t("commerce.body")}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => void load()}
          disabled={busy}
        >
          <RefreshCw
            size={14}
            aria-hidden
            className={busy ? "animate-spin" : ""}
          />
          {t("action.regenerate")}
        </button>
      </div>

      {error && (
        <div className="mt-5">
          <Notice tone="warn">{error}</Notice>
        </div>
      )}

      {/* ── Credits ──────────────────────────────────────────────────── */}
      <section className="mt-8" aria-labelledby="commerce-credits">
        <h2 id="commerce-credits" className="label mb-2 block">
          {t("commerce.credits")}
        </h2>
        <p className="mb-2 max-w-[70ch] text-[12.5px] leading-relaxed text-ink-3">
          {t("commerce.credits.body")}
        </p>
        {/* The cap only deletes spend lines. Saying how full the file is turns
            "a credit is missing" into "the ledger trim reached this line". */}
        {ledger && (
          <p className="mb-2 text-[12px] text-ink-3">
            {t("commerce.credits.ledger")
              .replace("{entries}", String(ledger.entries))
              .replace("{max}", String(ledger.maxEntries))
              .replace("{trimmed}", String(ledger.trimmed))}
          </p>
        )}
        <div className="panel overflow-hidden">
          {credits === null ? null : credits.length === 0 ? (
            <p className="p-5 text-[13.5px] text-ink-2">
              {t("commerce.empty.credits")}
            </p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {credits.map((row) => (
                <li
                  key={row.email}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 p-4"
                >
                  <a
                    className="link truncate text-[13px]"
                    href={"mailto:" + row.email}
                  >
                    {row.email}
                  </a>
                  <span className="flex flex-wrap items-baseline gap-2">
                    <span
                      className={
                        "badge " + (row.balance > 0 ? "badge-pass" : "badge-na")
                      }
                    >
                      {t("commerce.credits.balance").replace(
                        "{count}",
                        String(row.balance),
                      )}
                    </span>
                    <span className="text-[12.5px] text-ink-2">
                      {t("commerce.credits.spent").replace(
                        "{count}",
                        String(row.spent),
                      )}
                    </span>
                    <span className="text-[12px] text-ink-3">
                      {when(row.lastAt)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* ── Monitoring plans ─────────────────────────────────────────── */}
      <section className="mt-8" aria-labelledby="commerce-plans">
        <h2 id="commerce-plans" className="label mb-2 block">
          {t("commerce.subscriptions")}
        </h2>
        <div className="panel overflow-hidden">
          {subscriptions === null ? null : subscriptions.length === 0 ? (
            <p className="p-5 text-[13.5px] text-ink-2">
              {t("commerce.empty.subscriptions")}
            </p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {subscriptions.map((row) => (
                <li key={row.id} className="p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="flex min-w-0 items-center gap-2 font-mono text-[13px] text-ink">
                      <ReceiptText size={14} aria-hidden className="shrink-0" />
                      <span className="truncate">{row.site}</span>
                    </span>
                    <span
                      className={`badge ${row.status === "active" ? "badge-pass" : "badge-na"}`}
                    >
                      {t(`commerce.status.${row.status}`)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-2">
                    <span className="font-medium">
                      {t(`plan.${row.plan}.name`)}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{when(row.createdAt)}</span>
                    {row.email ? (
                      <>
                        <span aria-hidden>·</span>
                        <a className="link" href={`mailto:${row.email}`}>
                          {row.email}
                        </a>
                      </>
                    ) : null}
                  </div>
                  {row.status === "active" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn btn-quiet"
                        disabled={cancelling === row.id}
                        onClick={() => void cancel(row.id)}
                      >
                        {t("commerce.cancel")}
                      </button>
                      <span className="text-[11.5px] text-ink-3">
                        {t("commerce.cancelNote")}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* ── Free-check addresses ─────────────────────────────────────── */}
      <section className="mt-8" aria-labelledby="commerce-leads">
        <h2 id="commerce-leads" className="label mb-2 block">
          {t("commerce.leads")}
        </h2>
        <div className="panel overflow-hidden">
          {leads === null ? null : leads.length === 0 ? (
            <p className="p-5 text-[13.5px] text-ink-2">
              {t("commerce.empty.leads")}
            </p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {leads.map((lead, index) => (
                <li
                  key={`${lead.at}-${index}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 p-4"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Mail
                      size={14}
                      aria-hidden
                      className="shrink-0 text-ink-3"
                    />
                    <a
                      className="link truncate text-[13px]"
                      href={`mailto:${lead.email}`}
                    >
                      {lead.email}
                    </a>
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink-2">
                    {lead.host}
                  </span>
                  <span className="text-[12px] text-ink-3">
                    {t("commerce.checked")
                      .replace("{passed}", String(lead.passed))
                      .replace("{total}", String(lead.total))}
                    {" · "}
                    {when(lead.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
