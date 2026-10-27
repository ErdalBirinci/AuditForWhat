import { useEffect, useMemo, useState } from "react";
import { Plus, ReceiptText, Trash2 } from "lucide-react";
import type { Locale, T } from "../i18n";
import {
  CURRENCIES,
  addDaysIso,
  blankInvoice,
  blankLine,
  formatMoney,
  invoiceNumberFor,
  invoiceTotals,
  loadStoredInvoice,
  missingFields,
  saveStoredInvoice,
  sequenceOf,
  todayIso,
  type Buyer,
  type Currency,
  type Invoice,
  type Seller,
  type StoredInvoice,
} from "../lib/invoice";
import { exportInvoice } from "../lib/invoicePdf";
import { Notice } from "./ui";

/**
 * The invoice desk: the one screen in the console that is not about an audit.
 *
 * It exists because the audit is sold, not given: whoever paid for one needs a
 * document that says so, and the operator should not have to leave the console
 * and open a word processor for it. The seller block is the part typed once;
 * everything below it is per invoice.
 *
 * The draft, including the running number, is kept in this browser rather than
 * on the engine: it holds the operator's own company details and a half-typed
 * invoice, which the audit store has no business holding, and a console that
 * forgets the seller's tax number on every reload is a form nobody fills twice.
 *
 * The PDF is built here too — the same Lato faces and the same save path as the
 * dossier — so the invoice works on the static console as well as on one with
 * an engine behind it.
 */
export function InvoiceDesk({ t, locale }: { t: T; locale: Locale }) {
  const [state, setState] = useState<StoredInvoice>(() => {
    const stored = loadStoredInvoice();
    if (stored) return stored;
    return { invoice: blankInvoice(1), sequence: 1 };
  });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{
    tone: "ok" | "warn";
    text: string;
  } | null>(null);

  const invoice = state.invoice;
  const totals = useMemo(() => invoiceTotals(invoice), [invoice]);
  const missing = missingFields(invoice);
  const ready = !missing.seller && !missing.buyer && !missing.lines;

  useEffect(() => {
    saveStoredInvoice(state);
  }, [state]);

  const patch = (next: Partial<Invoice>) => {
    setState((current) => ({
      ...current,
      invoice: { ...current.invoice, ...next },
    }));
    setStatus(null);
  };

  const patchSeller = (key: keyof Seller, value: string) =>
    patch({ seller: { ...invoice.seller, [key]: value } });

  const patchBuyer = (key: keyof Buyer, value: string) =>
    patch({ buyer: { ...invoice.buyer, [key]: value } });

  const patchLine = (
    id: string,
    key: "description" | "quantity" | "unitPrice",
    value: string,
  ) =>
    patch({
      lines: invoice.lines.map((line) =>
        line.id === id
          ? {
              ...line,
              [key]:
                key === "description" ? value : Number.parseFloat(value) || 0,
            }
          : line,
      ),
    });

  const issue = async () => {
    if (!ready) {
      setStatus({ tone: "warn", text: t("invoice.missing") });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const outcome = await exportInvoice(invoice, locale);
      if (outcome.kind === "cancelled") return;
      setStatus({
        tone: "ok",
        text: t("invoice.saved").replace("{file}", outcome.filename),
      });
    } catch (error) {
      setStatus({
        tone: "warn",
        text: `${t("invoice.failed")} ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    } finally {
      setBusy(false);
    }
  };

  /**
   * Start the next invoice without losing the seller block.
   *
   * The number advances from whatever the operator last issued, read back from
   * the field itself: an operator who typed over the number must not be handed
   * a sequence that ignores the correction.
   */
  const newDraft = () => {
    const issued = todayIso();
    const nextSequence = (sequenceOf(invoice.number) ?? state.sequence) + 1;
    setState({
      sequence: nextSequence,
      invoice: {
        ...invoice,
        number: invoiceNumberFor(nextSequence, issued.slice(0, 4)),
        issued,
        due: addDaysIso(issued, 14),
        buyer: { name: "", address: "", email: "", taxId: "" },
        lines: [blankLine()],
        notes: "",
      },
    });
    setStatus(null);
  };

  const textField = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: { textarea?: boolean; type?: string; placeholder?: string } = {},
  ) => (
    <div className="min-w-0">
      <label htmlFor={id} className="label mb-1.5 block">
        {label}
      </label>
      {options.textarea ? (
        <textarea
          id={id}
          className="field min-h-[70px] resize-y py-2.5 text-[14px]"
          value={value}
          placeholder={options.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={id}
          type={options.type ?? "text"}
          className="field !min-h-[40px] !py-2 text-[14px]"
          value={value}
          placeholder={options.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );

  return (
    <section className="pt-2">
      <p className="label flex items-center gap-1.5">
        <ReceiptText size={12} aria-hidden />
        MPR · {t("nav.invoices")}
      </p>
      <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.02em]">
        {t("invoice.title")}
      </h1>
      <p className="mt-2 max-w-[72ch] text-[14px] leading-relaxed text-ink-2">
        {t("invoice.intro")}
      </p>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {/* The seller block: typed once, printed on every invoice. */}
        <div className="panel p-5">
          <p className="label mb-1">{t("invoice.seller")}</p>
          <p className="mb-4 text-[12.5px] text-ink-3">
            {t("invoice.sellerHint")}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {textField(
                "seller-name",
                t("invoice.sellerName"),
                invoice.seller.name,
                (value) => patchSeller("name", value),
              )}
            </div>
            <div className="sm:col-span-2">
              {textField(
                "seller-address",
                t("invoice.sellerAddress"),
                invoice.seller.address,
                (value) => patchSeller("address", value),
                { textarea: true },
              )}
            </div>
            {textField(
              "seller-tax",
              t("invoice.sellerTaxId"),
              invoice.seller.taxId,
              (value) => patchSeller("taxId", value),
            )}
            {textField(
              "seller-email",
              t("invoice.sellerEmail"),
              invoice.seller.email,
              (value) => patchSeller("email", value),
            )}
            {textField(
              "seller-phone",
              t("invoice.sellerPhone"),
              invoice.seller.phone,
              (value) => patchSeller("phone", value),
            )}
            {textField(
              "seller-web",
              t("invoice.sellerWebsite"),
              invoice.seller.website,
              (value) => patchSeller("website", value),
            )}
            {textField(
              "seller-bank",
              t("invoice.sellerBank"),
              invoice.seller.bank,
              (value) => patchSeller("bank", value),
            )}
            {textField(
              "seller-iban",
              t("invoice.sellerIban"),
              invoice.seller.iban,
              (value) => patchSeller("iban", value),
            )}
          </div>
        </div>

        {/* The customer block: per invoice, because the next one is somebody else. */}
        <div className="panel p-5">
          <p className="label mb-1">{t("invoice.buyer")}</p>
          <p className="mb-4 text-[12.5px] text-ink-3">
            {t("invoice.buyerHint")}
          </p>
          <div className="grid gap-3">
            {textField(
              "buyer-name",
              t("invoice.buyerName"),
              invoice.buyer.name,
              (value) => patchBuyer("name", value),
            )}
            {textField(
              "buyer-address",
              t("invoice.buyerAddress"),
              invoice.buyer.address,
              (value) => patchBuyer("address", value),
              { textarea: true },
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {textField(
                "buyer-email",
                t("invoice.buyerEmail"),
                invoice.buyer.email,
                (value) => patchBuyer("email", value),
              )}
              {textField(
                "buyer-tax",
                t("invoice.buyerTaxId"),
                invoice.buyer.taxId,
                (value) => patchBuyer("taxId", value),
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="panel mt-4 p-5">
        <p className="label mb-4">{t("invoice.details")}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {textField(
            "invoice-number",
            t("invoice.number"),
            invoice.number,
            (value) => patch({ number: value }),
          )}
          {textField(
            "invoice-issued",
            t("invoice.issued"),
            invoice.issued,
            (value) => patch({ issued: value }),
            { type: "date" },
          )}
          {textField(
            "invoice-due",
            t("invoice.due"),
            invoice.due,
            (value) => patch({ due: value }),
            { type: "date" },
          )}
          <div className="min-w-0">
            <label htmlFor="invoice-currency" className="label mb-1.5 block">
              {t("invoice.currency")}
            </label>
            <select
              id="invoice-currency"
              className="field !min-h-[40px] !py-2 text-[14px]"
              value={invoice.currency}
              onChange={(event) =>
                patch({ currency: event.target.value as Currency })
              }
            >
              {CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="invoice-vat" className="label mb-1.5 block">
              {t("invoice.vatRate")}
            </label>
            <input
              id="invoice-vat"
              type="number"
              min="0"
              step="0.1"
              className="field tabular !min-h-[40px] !py-2 text-[14px]"
              value={Number.isFinite(invoice.vatRate) ? invoice.vatRate : 0}
              onChange={(event) =>
                patch({ vatRate: Number.parseFloat(event.target.value) || 0 })
              }
            />
          </div>
        </div>
      </div>

      <div className="panel mt-4 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="label">{t("invoice.items")}</p>
          <button
            type="button"
            className="btn btn-quiet flex items-center gap-1.5 !min-h-[32px] !px-2.5 !py-1 text-[12.5px]"
            onClick={() => patch({ lines: [...invoice.lines, blankLine()] })}
          >
            <Plus size={13} aria-hidden />
            {t("invoice.addLine")}
          </button>
        </div>

        <div className="grid grid-cols-[1fr_74px_120px_34px] items-center gap-2 pb-2">
          <span className="label">{t("invoice.itemDescription")}</span>
          <span className="label text-right">{t("invoice.itemQuantity")}</span>
          <span className="label text-right">{t("invoice.unitPrice")}</span>
          <span className="sr-only">{t("invoice.removeLine")}</span>
        </div>

        <ul className="divide-y divide-line-soft">
          {invoice.lines.map((line, index) => (
            <li
              key={line.id}
              className="grid grid-cols-[1fr_74px_120px_34px] items-center gap-2 py-2"
            >
              <input
                aria-label={`${t("invoice.itemDescription")} ${index + 1}`}
                className="field !min-h-[38px] !py-1.5 text-[13.5px]"
                value={line.description}
                onChange={(event) =>
                  patchLine(line.id, "description", event.target.value)
                }
              />
              <input
                aria-label={`${t("invoice.itemQuantity")} ${index + 1}`}
                type="number"
                min="0"
                step="0.5"
                className="field tabular !min-h-[38px] !py-1.5 text-right text-[13.5px]"
                value={Number.isFinite(line.quantity) ? line.quantity : 0}
                onChange={(event) =>
                  patchLine(line.id, "quantity", event.target.value)
                }
              />
              <input
                aria-label={`${t("invoice.unitPrice")} ${index + 1}`}
                type="number"
                min="0"
                step="0.01"
                className="field tabular !min-h-[38px] !py-1.5 text-right text-[13.5px]"
                value={Number.isFinite(line.unitPrice) ? line.unitPrice : 0}
                onChange={(event) =>
                  patchLine(line.id, "unitPrice", event.target.value)
                }
              />
              <button
                type="button"
                aria-label={`${t("invoice.removeLine")} ${index + 1}`}
                className="grid h-8 w-8 place-items-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-40"
                disabled={invoice.lines.length === 1}
                onClick={() =>
                  patch({
                    lines: invoice.lines.filter(
                      (entry) => entry.id !== line.id,
                    ),
                  })
                }
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="panel p-5">
          <p className="label mb-1">{t("invoice.notes")}</p>
          <p className="mb-3 text-[12.5px] text-ink-3">
            {t("invoice.notesHint")}
          </p>
          <textarea
            id="invoice-notes"
            aria-label={t("invoice.notes")}
            className="field min-h-[92px] resize-y py-2.5 text-[13.5px]"
            value={invoice.notes}
            onChange={(event) => patch({ notes: event.target.value })}
          />
        </div>

        <div className="panel flex flex-col p-5">
          <dl className="space-y-2 text-[13.5px]">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-2">{t("invoice.subtotal")}</dt>
              <dd className="tabular font-medium">
                {formatMoney(totals.subtotal, invoice.currency, locale)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-2">
                {t("invoice.vat")} · {invoice.vatRate}%
              </dt>
              <dd className="tabular font-medium">
                {formatMoney(totals.vat, invoice.currency, locale)}
              </dd>
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line-soft pt-3">
              <dt className="text-[13px] font-semibold">
                {t("invoice.total")}
              </dt>
              <dd className="tabular text-[19px] font-semibold">
                {formatMoney(totals.total, invoice.currency, locale)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 grid gap-2">
            <button
              type="button"
              className="btn btn-primary w-full"
              onClick={issue}
              disabled={busy}
            >
              {busy ? t("invoice.preparing") : t("invoice.download")}
            </button>
            <button
              type="button"
              className="btn btn-quiet w-full"
              onClick={newDraft}
              disabled={busy}
            >
              {t("invoice.newDraft")}
            </button>
          </div>

          <div aria-live="polite" className="mt-3">
            {status && (
              <Notice tone={status.tone === "ok" ? "info" : "warn"}>
                {status.text}
              </Notice>
            )}
          </div>
        </div>
      </div>

      <p className="mt-4 text-[12.5px] text-ink-3">{t("invoice.persisted")}</p>
    </section>
  );
}
