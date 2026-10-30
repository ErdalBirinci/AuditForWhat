import type { ReactNode } from "react";
import {
  Coins,
  Monitor,
  Moon,
  Plus,
  ReceiptText,
  Shield,
  Sun,
  TrendingUp,
} from "lucide-react";
import type { Verdict } from "../types";
import type { AuditSummary } from "../api";
import { LOCALES, verdictLabel, type Locale, type T } from "../i18n";
import { useTheme, type ThemeMode } from "../lib/useTheme";
import { SectionRail } from "./SectionRail";

/**
 * Appearance control, Cupertino-style segmented, exposed as a radiogroup so
 * arrow keys move between options.
 *
 * `tone` makes the surface decision explicit rather than inherited: the
 * auditor mounts this on its dark navigation pane, the sales page on the page
 * surface — a light pill dropped onto navy, or a pane-coloured one dropped
 * onto paper, is what happens when this is reused without a decision.
 */
export function ThemeToggle({
  t,
  tone = "nav",
}: {
  t: T;
  tone?: "nav" | "page";
}) {
  const [mode, setMode] = useTheme();
  const options: { id: ThemeMode; label: string; icon: ReactNode }[] = [
    { id: "system", label: t("theme.system"), icon: <Monitor size={14} /> },
    { id: "light", label: t("theme.light"), icon: <Sun size={14} /> },
    { id: "dark", label: t("theme.dark"), icon: <Moon size={14} /> },
  ];

  const step = (delta: number) => {
    const index = options.findIndex((option) => option.id === mode);
    const next = options[(index + delta + options.length) % options.length];
    if (next) setMode(next.id);
  };

  return (
    <div
      className={tone === "nav" ? "seg seg-on-nav" : "seg"}
      role="radiogroup"
      aria-label={t("theme.label")}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={mode === option.id}
          aria-label={option.label}
          tabIndex={mode === option.id ? 0 : -1}
          title={option.label}
          onClick={() => setMode(option.id)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              step(1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              step(-1);
            }
          }}
        >
          <span aria-hidden>{option.icon}</span>
        </button>
      ))}
    </div>
  );
}

/** Language picker, same segmented treatment for the same reason. */
/**
 * The four-language switcher, shared by the auditor and the sales page.
 *
 * Exported rather than copied for the part that is not the markup: the
 * keyboard contract. One tab stop for the group, arrows to move between
 * options, `aria-checked` on the current one. A second implementation of that
 * is a second place to get it wrong, and the two would be maintained on
 * different days — which is how one of them ends up untabbable.
 *
 * `tone` changes only the colour. The auditor mounts this on its dark
 * navigation pane; the sales page sits on the page surface, where the nav
 * variant would be invisible.
 */
export function LocalePicker({
  locale,
  onChange,
  t,
  tone = "nav",
}: {
  locale: Locale;
  onChange: (l: Locale) => void;
  t: T;
  tone?: "nav" | "page";
}) {
  const index = LOCALES.findIndex((l) => l.id === locale);
  return (
    <div
      className={tone === "nav" ? "seg seg-on-nav" : "seg"}
      role="radiogroup"
      aria-label={t("app.language")}
    >
      {LOCALES.map((option, i) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={locale === option.id}
          tabIndex={locale === option.id ? 0 : -1}
          title={option.label}
          onClick={() => onChange(option.id)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              onChange(LOCALES[(i + 1) % LOCALES.length]?.id ?? option.id);
            }
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              onChange(
                LOCALES[(i - 1 + LOCALES.length) % LOCALES.length]?.id ??
                  option.id,
              );
            }
          }}
        >
          {option.id.toUpperCase()}
        </button>
      ))}
      <span className="sr-only">{LOCALES[index]?.label}</span>
    </div>
  );
}

interface SidebarProps {
  t: T;
  locale: Locale;
  onLocaleChange: (l: Locale) => void;
  /** A report is on screen, so there is a document to index and a reason to
   *  start another one. */
  open: boolean;
  /** The host and verdict of that document. Deliberately not the score: the
   *  hero already says the score, and saying it twice turns the one number the
   *  report exists to communicate into wallpaper. */
  subject?: { label: string; verdict: Verdict } | null;
  history: AuditSummary[];
  onOpenAudit: (id: string) => void;
  /** Called when the operator presses the trends destination. */
  onOpenTrends: () => void;
  /** Whether the trends destination is the pane on screen. */
  trendsOpen: boolean;
  /** Present only on the operator console: the invoice desk holds the issuer's
   *  own company details, so the public copies must not have a link to it. */
  onOpenInvoices?: () => void;
  invoicesOpen?: boolean;
  /** The sales register: subscriptions and free-check addresses. Console only,
   *  for the same reason the invoice desk is. */
  onOpenCommerce?: () => void;
  commerceOpen?: boolean;
  onNewAudit: () => void;
}

/**
 * The navigation pane.
 *
 * Dark in both schemes, and fixed on a wide screen, static above it. It is the
 * one part of the interface that does not change when the document does, which
 * is the whole argument for giving it its own surface: the reader is eighty
 * findings deep and still knows where the controls are without re-reading the
 * screen.
 *
 * The recent list is rendered on a wide screen only. Below `lg` the main pane
 * shows it instead, because a 280px column stacked above a phone's content is
 * a scroll the reader has to do before reaching anything.
 */
export function Sidebar({
  t,
  locale,
  onLocaleChange,
  open,
  subject,
  history,
  onOpenAudit,
  onNewAudit,
  onOpenTrends,
  trendsOpen,
  onOpenInvoices,
  invoicesOpen = false,
  onOpenCommerce,
  commerceOpen = false,
}: SidebarProps) {
  // `lg:overflow-y-auto` on the pane because it is taller than a laptop window
  // once a report is open: the contents rail, the new-audit button and the recent
  // list together measure ~1230px, and against a fixed 900px box the recent list
  // sat below the fold with nothing to scroll it into — reachable by the keyboard
  // and by nothing else. The pane scrolls rather than the page, so a reader who is
  // eighty findings deep keeps the navigation where they left it.
  return (
    <aside className="nav-safe bg-nav-bg text-nav-ink z-40 flex w-full flex-col border-b border-nav-line lg:fixed lg:inset-y-0 lg:left-0 lg:w-[280px] lg:overflow-y-auto lg:border-b-0 lg:border-r">
      <div className="flex items-center gap-2.5 px-5 pt-4 lg:px-6 lg:pt-7">
        {/* The mark is neutral on purpose. A filled accent tile would spend the
            product's one accent on decoration, leaving the primary action to
            compete with the logo for the same colour. */}
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[7px] bg-white/10">
          <Shield size={15} aria-hidden />
        </span>
        <span className="min-w-0 truncate text-[14.5px] font-semibold tracking-[-0.01em]">
          {t("app.name")}
        </span>
      </div>

      {open && subject && (
        <div className="mx-5 mt-4 rounded-[10px] border border-nav-line bg-white/[0.04] px-3 py-2.5 lg:mx-6">
          <p
            className="truncate text-[12.5px] text-nav-ink-2"
            title={subject.label}
          >
            {subject.label}
          </p>
          <p className="mt-0.5 truncate text-[11.5px] text-nav-ink-3">
            {verdictLabel(locale, subject.verdict)}
          </p>
        </div>
      )}

      {/* The one destination that exists in every state. Sitting outside the
          `open` gates deliberately: from the start screen as well as the
          report it is how the operator reaches the portfolio, without first
          having to invent an audit in order to leave somewhere. */}
      <nav aria-label={t("nav.trends")} className="mt-4 flex-none px-3">
        <button
          type="button"
          onClick={onOpenTrends}
          aria-current={trendsOpen ? "true" : undefined}
          className="nav-link flex items-center gap-2.5"
        >
          <TrendingUp size={14} aria-hidden />
          {t("nav.trends")}
        </button>
        {/* Billing sits next to the portfolio and works the same way: an
            operator who has just delivered a dossier is one click from the
            invoice for it. Absent on the public copies by construction. */}
        {onOpenInvoices && (
          <button
            type="button"
            onClick={onOpenInvoices}
            aria-current={invoicesOpen ? "true" : undefined}
            className="nav-link mt-1 flex items-center gap-2.5"
          >
            <ReceiptText size={14} aria-hidden />
            {t("nav.invoices")}
          </button>
        )}
        {onOpenCommerce && (
          <button
            type="button"
            onClick={onOpenCommerce}
            aria-current={commerceOpen ? "true" : undefined}
            className="nav-link mt-1 flex items-center gap-2.5"
          >
            <Coins size={14} aria-hidden />
            {t("nav.commerce")}
          </button>
        )}
      </nav>

      {open && (
        // Natural height, never a squeezed `flex-1`. The contents list and the
        // history block below each used to claim an equal share of the leftover
        // space, so on a short-but-not-tiny screen the list was forced to half
        // the height it needed and a scrollbar appeared in the one place the
        // reader did not want to find one. Sizing to content first, and only
        // then to whatever is left over, is what keeps the pane still.
        <nav
          aria-label={t("rail.contents")}
          className="nav-scroll mt-4 max-h-[38vh] min-h-0 flex-1 overflow-y-auto px-3 lg:max-h-none lg:flex-none"
        >
          <SectionRail ready={open} />
        </nav>
      )}

      {(open || trendsOpen) && (
        <div className="flex-none px-5 pt-4 lg:px-6">
          <button
            type="button"
            onClick={onNewAudit}
            className="btn btn-accent w-full justify-center"
          >
            <Plus size={15} aria-hidden />
            {t("action.newAudit")}
          </button>
        </div>
      )}

      {history.length > 0 && (
        <div className="hidden flex-none lg:flex lg:flex-col lg:max-h-[22vh] lg:min-h-0">
          <p className="px-6 pb-1 text-[11.5px] text-nav-ink-3">
            {t("section.history")}
          </p>
          <ul className="nav-scroll min-h-0 overflow-y-auto px-3 pb-1">
            {history.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpenAudit(item.id)}
                  className="nav-link flex items-center gap-2.5"
                  title={item.target}
                >
                  <span className="tabular w-6 shrink-0 text-[13px] font-semibold">
                    {item.score}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px]">
                    {item.target}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-nav-line px-5 py-3 lg:px-6">
        <ThemeToggle t={t} />
        <LocalePicker locale={locale} onChange={onLocaleChange} t={t} />
      </div>
    </aside>
  );
}
