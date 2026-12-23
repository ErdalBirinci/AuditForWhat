import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type CSSProperties,
} from "react";
import { scriptJson } from "./lib/scriptJson";
import { LOCALES, translate, type Locale, type T } from "./i18n";
import { FRAMEWORK_COUNT, SHOTS, TOTAL_FRAMEWORKS } from "./landingCounts";
import {
  GLOBAL_TOP10,
  WORLD_AUDIT_PREVIOUS_MONTH,
  WORLD_AUDIT_MEASURED_AT,
  WORLD_AUDIT_SOURCE,
} from "./data/globalTop10";
import { summary } from "./api";
import { ThemeToggle } from "./components/Chrome";
import { LaunchFilm } from "./components/LaunchFilm";
import { SystemFilm } from "./components/SystemFilm";
import { PixelTrailer } from "./components/PixelTrailer";
import { normalizeSite, validEmail } from "./shared/url";
import { PLANS, formatPrice, type PlanId } from "./shared/plans";
import { DECLARABLE_REGIONS } from "./shared/regions";
import { SECTORS, isSector, sectorLabel, type Sector } from "./shared/sectors";
import { type ReportLanguage } from "./shared/reportLanguage";
import { bindingPreview } from "./lib/binding-preview";
import type { Region } from "./types";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Cpu,
  CreditCard,
  FileDown,
  FileText,
  Globe,
  Link2,
  Scale,
  ShieldCheck,
  X,
} from "lucide-react";

/* The sales page's typeface pair, self-hosted through @fontsource: the page
   that sells a local-first auditor must not fetch its own fonts from someone
   else's CDN. These rules are the only place the families are named, so the
   app entry never downloads the files. */
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import "@fontsource/sora/latin-600.css";
import "@fontsource/sora/latin-700.css";

/* The page's own visual system: the obsidian stage, the glass, and the CSS 3D
   the hero is built from. Scoped to `.pl`, so the auditor never inherits a
   perspective it did not ask for. */
import "./landing-premium.css";

/**
 * The sales page. It is the site's front door, so it renders at the base path
 * and hands the auditor itself over to `/demo/`.
 *
 * Everything on this page is a claim a reader could disagree with: a price, a
 * delivery window, a list of instruments, an explicit statement of what the
 * audit cannot see. The last of those is not modesty — a tool that overstates
 * its coverage is worse than one that states its limits, and saying so on the
 * sales page is what makes the rest of the page worth believing.
 *
 * Colour here is spent the same way it is spent in the report: on meaning.
 * The hues that carry a verdict — green, amber, red — never decorate
 * anything, so a reader who learns them on this page meets the same
 * assignment in the dossier. Everything decorative runs on blue, violet,
 * teal and indigo, which carry no verdict anywhere in the product.
 *
 * The copy runs through the same English dictionary as the auditor.
 * This page and the product must agree on what a finding is called before a
 * reader reaches it, and they were written a month apart — so the landing
 * takes the dictionary rather than keeping a private English one.
 */
const BASE = String(import.meta.env.BASE_URL);
const API_BASE = String(import.meta.env.VITE_API_BASE ?? "");

/** Where this page itself sits: the base path in production; `/landing` in
 *  development, where `/` belongs to the auditor — a wordmark that led a
 *  reader into the product instead of to the top of the page they are on
 *  would be wrong in the one moment they are deciding whether to buy. */
const SELF = import.meta.env.DEV ? `${BASE}landing` : BASE;

/** The id `npm run sample` froze, taken from the record itself rather than
 *  retyped here: the second copy is what drifts when the sample is re-taken. */
const DEMO_URL = `${BASE}demo/?audit=${summary.id}`;

const CONTACT_EMAIL = "erdalbirinci@gmail.com";
/** What one purchase of `plan` costs, formatted the way the page prints it. */
function priceOf(plan: PlanId): string {
  return `${formatPrice(PLANS[plan].priceCents)} €`;
}
/** One credit, which is the price the sticky bar and the hero quote. */
const PRICE = priceOf("credit1");

/**
 * The Stripe Payment Link for one audit (€29.99), made in the Stripe dashboard.
 *
 * The single credit is paid through this link, which needs no payment key on
 * the engine and prefills the report inbox. It charges the price it was made
 * for, so only `credit1` goes there: sending a five- or ten-credit pack to it
 * would collect €29.99 for a €125 or €240 order. The packs still ask the
 * engine for a Checkout session priced from the catalogue.
 */
const PAYMENT_LINK_SINGLE = "https://buy.stripe.com/aFa8wQ4EncHs5p9bCJ1ZS03";

/**
 * What a Payment Link can record about the order in the one field it accepts:
 * `client_reference_id` (letters, digits, `-`, `_`; up to 200 characters).
 *
 * The site, the sector, the jurisdiction and which boxes were ticked ride along
 * so the payment in the Stripe dashboard still names the site to audit and the
 * agreements given before it. Plain text cannot travel there, hence the slugs
 * and the one-letter flags: `c1t1w1m0` is analysis consent, terms, immediate
 * start, and no marketing.
 */
function paymentReference(input: {
  site: string;
  sector: string;
  region: string;
  consent: boolean;
  terms: boolean;
  withdrawal: boolean;
  marketing: boolean;
}): string {
  let host = input.site;
  try {
    host = new URL(input.site).hostname.replace(/^www\./, "");
  } catch {
    /* keep the typed value */
  }
  const slug = (value: string) =>
    value
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100);
  const flag = (on: boolean) => (on ? "1" : "0");
  return [
    "credit1",
    slug(host),
    slug(input.sector),
    slug(input.region),
    `c${flag(input.consent)}t${flag(input.terms)}w${flag(input.withdrawal)}m${flag(input.marketing)}`,
  ]
    .filter(Boolean)
    .join("_")
    .slice(0, 200);
}

/*
 * The four facts a buyer checks before reading the argument, drawn as chips
 * under the button: what scores, how the evidence is kept, how many
 * instruments stand behind the number, and what is actually delivered.
 *
 * Each chip is a sentence further down the page rather than a claim of its
 * own, and none of them carries a verdict hue — the row is an index, and the
 * page would read as decoration if it borrowed the report's colour for it.
 */
const CHIP_ICONS = [Cpu, Link2, Scale, FileText] as const;

/** The three moments the order preview steps through. A constant rather than a
 *  prop because the tab strip and its keyboard handler have to agree on it. */
const MOMENTS = 3;

/** Hash prefixes on the ledger moment — the same shape the report prints, so
 *  the mini and the dossier read as one document at two scales. */
const SEAL_HASHES = ["3f9c…a1", "b69f…3a", "0d47…f2"] as const;

/*
 * The two things this page asks the engine for, and one it only tells it.
 *
 * The free check and the score strip are reads of the same engine that writes
 * the dossier — no second implementation, no numbers retyped into the copy. The
 * counter is the page's own funnel: one event name, no identifier, no cookie.
 * All three are allowed to fail silently, because a sales page whose price is
 * hidden behind a reachable API is a page that earns nothing while the engine
 * restarts.
 */
const PRECHECK_URL = `${API_BASE}/api/precheck`;
const PRECHECK_REPORT_URL = `${API_BASE}/api/precheck/report`;
const DISTRIBUTION_URL = `${API_BASE}/api/stats/distribution`;
const CASES_URL = `${API_BASE}/api/stats/cases`;
const FUNNEL_URL = `${API_BASE}/api/funnel`;

/** One event, no payload beyond its name. `keepalive` so the one that fires
 *  just before the Stripe redirect survives the page going away. */
function count(event: string): void {
  try {
    void fetch(FUNNEL_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* A counter must never cost a sale. */
  }
}

/* Counts of the things that are enumerated in the dictionary rather than
   held here. The strings moved to i18n.ts, so these lists no longer exist
   as data — a framework's name and its note are two keys looked up at render
   time, which is also the only way the list can follow a language change.

   The two framework counts sit in landingCounts.ts rather than here: the
   suite reads them there to fail when the engine gains an instrument and
   this page does not. */
const STEP_COUNT = 4;

/** One icon per step, so the ring can say what happens before the sentence
 *  under it does. Order matches the prose; `FileDown` is the PDF arriving. */
const STEP_ICONS = [CreditCard, Globe, Scale, FileDown];

/** The five documents the dossier ships alongside the report — the count
 *  the footer promises, kept next to the list it describes. */
const DELIVER_DOCS = 5;

/** The miniature's four findings: two criticals, a conditional and a pass —
 *  the spread a real dossier shows. The rails carry verdict hues, which on
 *  this page appear nowhere except inside a picture of the report. */
const DELIVER_ROWS: readonly { sev: string; rail: string; find: number }[] = [
  { sev: "severity.critical", rail: "var(--color-vivid-red)", find: 0 },
  { sev: "severity.critical", rail: "var(--color-vivid-red)", find: 1 },
  { sev: "severity.medium", rail: "var(--color-vivid-amber)", find: 2 },
  { sev: "verdict.pass", rail: "var(--color-vivid-green)", find: 3 },
];
const LIMIT_COUNT = 4;

/* Type and spacing, written out rather than tokenised because they belong to
   this page alone and the auditor has its own scale. The values follow it: a
   15px body at 1.5, a 12.5px hint, and the tighter display tracking the
   app's own headings use. */
const H2 = "21px";
const BODY = "15px";
const HINT = "12.5px";

const MICRO = "6px";
const INSET = "14px";

/** 44px rather than the 24px WCAG 2.2 AA floor. These are a text input and a
 *  pay button — the two controls a person has to hit first time, on a phone. */
const TARGET = "44px";

const HEADING: CSSProperties = {
  fontSize: H2,
  fontWeight: 600,
  margin: 0,
  letterSpacing: "-0.02em",
};

const PARA: CSSProperties = {
  color: "var(--color-ink-2)",
  lineHeight: 1.5,
  fontSize: BODY,
};

const RULE_TOP: CSSProperties = { borderTop: "1px solid var(--color-line)" };

/**
 * One elevated object per page. Everything else sits directly on the page
 * surface, which is what makes this one read as the thing to do.
 */
const PANEL: CSSProperties = {
  backgroundColor: "var(--color-surface)",
  borderRadius: "22px",
  border: "1px solid var(--color-line-soft)",
  boxShadow:
    "0 1px 2px rgb(16 24 40 / 0.05), 0 30px 60px -34px rgb(16 24 40 / 0.45)",
  padding: `clamp(22px, 3.4vw, 30px)`,
};

/* Field labels as eyebrows rather than sentences: the placeholder already says
   `example.com`, so a label at full body size is the same information twice at
   twice the weight. */
const LABEL: CSSProperties = {
  display: "block",
  fontSize: 10.5,
  fontWeight: 600,
  letterSpacing: "0.12em",
  textTransform: "uppercase",
  color: "var(--color-ink-3)",
  marginBottom: 7,
};

const INPUT: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  minHeight: 48,
  borderRadius: "12px",
  padding: "12px 14px",
  fontSize: BODY,
  fontFamily: "inherit",
  color: "var(--color-ink)",
  backgroundColor: "var(--color-surface-2)",
};

const ERROR_TEXT: CSSProperties = {
  marginTop: MICRO,
  fontSize: HINT,
  lineHeight: 1.5,
  color: "var(--color-fail)",
};

/**
 * The four decorative hues, paired with their surface tint.
 *
 * Green, amber and red are deliberately absent from this list. They are the
 * verdict colours — a passing control, a warning, a failure — and spending
 * them on a step number here would mean the same three hues say two different
 * things by the time a reader reaches the report.
 */
const HUES: ReadonlyArray<{ rail: string; tint: string }> = [
  { rail: "var(--color-vivid-blue)", tint: "var(--color-tint-blue)" },
  { rail: "var(--color-vivid-violet)", tint: "var(--color-tint-violet)" },
  { rail: "var(--color-vivid-teal)", tint: "var(--color-tint-teal)" },
  { rail: "var(--color-vivid-indigo)", tint: "var(--color-tint-indigo)" },
];

/** `noUncheckedIndexedAccess` is on, and a hue is never worth an assertion —
 *  an out-of-range index falls back to the first one rather than painting
 *  `undefined` into a border. */
const FALLBACK_HUE = HUES[0] ?? {
  rail: "var(--color-vivid-blue)",
  tint: "var(--color-tint-blue)",
};
const hueAt = (index: number): { rail: string; tint: string } =>
  HUES[index % HUES.length] ?? FALLBACK_HUE;

/**
 * The register's short codes — the abbreviations a compliance reader types
 * into a search box anyway. Fixed and never translated; "MIXED" marks the
 * catch-all bucket of national and consumer instruments that each carry
 * their own territorial trigger.
 */
const FRAMEWORK_CODES: readonly string[] = [
  "GDPR",
  "ePRIV",
  "EN 301 549",
  "DSA",
  "AI ACT",
  "NIS 2",
  "DDG §5",
  "CCPA",
  "LGPD",
  "APAC",
  "MIXED",
];

/** The gating diagram's worked example — the German-hosted site the prose
 *  above already describes. Same code list, same order as the register below:
 *  these bind because the hosting is in the EU, and the struck ones are the
 *  written-down exclusion. `MIXED` stays out on purpose: each of its
 *  instruments carries its own trigger, so a single chip row cannot say
 *  whether it binds — that is what the register's notes are for. */
const JURIS_BINDING: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
const JURIS_EXCLUDED: readonly number[] = [7, 8, 9];

/** `normalizeSite` and `validEmail` moved to ./shared/url — see the note there. */

/** The dictionary lookups in one place: a component takes `t`, the page
 *  derives it from locale, and nothing reads a language other than through
 *  this — so switching a control re-renders every string on screen. */
function useT(): { locale: Locale; t: T } {
  const locale: Locale = "en";
  return { locale, t: (key: string) => translate(locale, key) };
}

/** The countries a hosting question can name, each mapped to the region the
 *  engine's territoriality data files it under. Proper nouns, never
 *  translated — a country name is the same word in every dictionary. */
const HOSTING_COUNTRIES: readonly { code: string; region: Region }[] = [
  { code: "US", region: "US" },
  { code: "DE", region: "DE" },
  { code: "FR", region: "EU" },
  { code: "NL", region: "EU" },
  { code: "IE", region: "EU" },
  { code: "ES", region: "EU" },
  { code: "IT", region: "EU" },
  { code: "PL", region: "EU" },
  { code: "FI", region: "EU" },
  { code: "SE", region: "EU" },
  { code: "UK", region: "UK" },
  { code: "CH", region: "CH" },
  { code: "CA", region: "CA" },
  { code: "BR", region: "BR" },
  { code: "MX", region: "LATAM" },
  { code: "TR", region: "TR" },
  { code: "IN", region: "APAC" },
  { code: "SG", region: "APAC" },
  { code: "JP", region: "APAC" },
  { code: "KR", region: "APAC" },
  { code: "AU", region: "AU" },
  { code: "AE", region: "MEA" },
  { code: "ZA", region: "ZA" },
  { code: "CN", region: "CN" },
];

/** The regions a reader can offer service to, in the engine's own order. */
const SERVED_REGIONS: readonly Region[] = [
  "EU",
  "UK",
  "DE",
  "US",
  "CA",
  "CH",
  "AU",
  "ZA",
  "CN",
  "APAC",
  "TR",
  "MEA",
  "BR",
  "LATAM",
];

/**
 * The register, made personal.
 *
 * The section above lists the instruments; this one answers the question a
 * reader actually has — which of them bind *my* site. Two signals go in,
 * the engine's own territoriality data does the rest, and the same rule
 * every dossier states decides: establishment, or jurisdiction.
 *
 * The disclaimer is part of the result, not a footnote. A dropdown cannot
 * measure CCPA's revenue threshold or LGPD's offer rule, and the reader
 * deciding whether to buy has to be able to tell a pre-assessment from the
 * measurement they are about to pay for.
 */
function BindingTool({ t }: { t: T }) {
  const [hosting, setHosting] = useState("US");
  const [served, setServed] = useState<Region[]>(["EU"]);
  const region =
    HOSTING_COUNTRIES.find((country) => country.code === hosting)?.region ??
    "US";
  const preview = bindingPreview({ hosting: region, served });
  const toggle = (value: Region) =>
    setServed((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );

  return (
    <div style={{ marginTop: "clamp(24px, 3vw, 32px)" }}>
      <div
        style={{
          display: "grid",
          gap: INSET,
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
        }}
      >
        <label>
          <span style={LABEL}>{t("tool.hosting")}</span>
          <select
            value={hosting}
            onChange={(event) => setHosting(event.target.value)}
            style={INPUT}
          >
            {HOSTING_COUNTRIES.map((country) => (
              <option key={country.code} value={country.code}>
                {country.code}
              </option>
            ))}
          </select>
        </label>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={LABEL}>{t("tool.served")}</legend>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SERVED_REGIONS.map((value) => {
              const active = served.includes(value);
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(value)}
                  style={{
                    minHeight: 36,
                    padding: "6px 12px",
                    borderRadius: 999,
                    border: `1px solid ${active ? "var(--color-accent)" : "var(--color-line-soft)"}`,
                    background: active
                      ? "var(--color-tint-blue)"
                      : "transparent",
                    color: active
                      ? "var(--color-accent-ink)"
                      : "var(--color-ink-2)",
                    fontSize: HINT,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {t(`region.${value}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>

      <div
        style={{
          display: "grid",
          gap: INSET,
          marginTop: INSET,
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(300px, 100%), 1fr))",
        }}
      >
        <div
          style={{
            border: "1px solid var(--color-line-soft)",
            borderRadius: "var(--r-control)",
            padding: INSET,
          }}
        >
          <div
            className="tabular"
            style={{
              fontSize: 26,
              fontWeight: 700,
              color: "var(--color-accent-ink)",
            }}
          >
            {preview.binding.length}
          </div>
          <div
            style={{
              fontSize: HINT,
              color: "var(--color-ink-2)",
              marginTop: 2,
            }}
          >
            {t("tool.binding")}
          </div>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: `${INSET} 0 0`,
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
            }}
          >
            {preview.binding.map((framework) => (
              <li
                key={framework.id}
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: "var(--color-ink-2)",
                  border: "1px solid var(--color-line-soft)",
                  borderRadius: 999,
                  padding: "3px 9px",
                }}
              >
                {framework.short}
              </li>
            ))}
          </ul>
        </div>
        <div
          style={{
            border: "1px solid var(--color-line-soft)",
            borderRadius: "var(--r-control)",
            padding: INSET,
          }}
        >
          <div
            className="tabular"
            style={{
              fontSize: 26,
              fontWeight: 700,
              color: "var(--color-ink-3)",
            }}
          >
            {preview.excluded.length}
          </div>
          <div
            style={{
              fontSize: HINT,
              color: "var(--color-ink-2)",
              marginTop: 2,
            }}
          >
            {t("tool.excluded")}
          </div>
          <p
            style={{
              fontSize: 12,
              lineHeight: 1.6,
              color: "var(--color-ink-3)",
              margin: `${INSET} 0 0`,
            }}
          >
            {preview.excluded.map((framework) => framework.short).join(", ")}
          </p>
        </div>
      </div>

      <p style={{ ...PARA, fontSize: HINT, margin: `${INSET} 0 0` }}>
        {t("tool.disclaimer")}
      </p>
      <div style={{ marginTop: INSET }}>
        <a href="#order" className="landing-demo">
          {t("tool.cta")}
        </a>
      </div>
    </div>
  );
}

/**
 * A screenshot, enlarged.
 *
 * The strip shows the report's screens at the width of the column; the text
 * inside them is real but small. This is how that text becomes readable
 * without the page carrying a second, larger copy of every image: one
 * dialog, the same cached files, no carousel to trap a reader inside.
 *
 * Focus lands on the close button and the Tab key keeps it there — a
 * single-control dialog has nowhere else for focus to go, and letting it
 * wander behind the scrim is how a keyboard reader ends up typing into a
 * form they cannot see.
 */
function Lightbox({
  index,
  onClose,
  t,
}: {
  index: number;
  onClose: () => void;
  t: T;
}) {
  const shot = SHOTS[index];
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "Tab") {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    // The page behind a modal is not somewhere a reader can go; locking the
    // scroll is what stops a wheel they cannot see from moving it.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  if (!shot) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lightbox-caption"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgb(6 9 15 / 0.92)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        padding: "clamp(12px, 3vw, 28px)",
        cursor: "zoom-out",
      }}
    >
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label={t("landing.lightbox.close")}
        title={t("landing.lightbox.close")}
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          width: TARGET,
          height: TARGET,
          display: "grid",
          placeItems: "center",
          borderRadius: "var(--r-control)",
          border: "1px solid var(--color-line)",
          background: "var(--color-surface)",
          color: "var(--color-ink)",
          cursor: "pointer",
        }}
      >
        <X size={18} aria-hidden="true" />
      </button>
      {/* `alt=""`: the dialog is already named by its caption below, and an
          image announcement on top of that would say the same thing twice. */}
      <img
        src={`${BASE}shots/${shot.file}`}
        alt=""
        style={{
          maxWidth: "min(96vw, 1280px)",
          maxHeight: "80vh",
          width: "auto",
          height: "auto",
          borderRadius: "var(--r-inner)",
          border: "1px solid var(--color-line)",
          boxShadow: "var(--shadow-modal)",
          cursor: "auto",
        }}
      />
      <p
        id="lightbox-caption"
        style={{
          fontSize: HINT,
          lineHeight: 1.5,
          color: "var(--color-ink-2)",
          maxWidth: "70ch",
          textAlign: "center",
          margin: 0,
          cursor: "auto",
        }}
      >
        {t(shot.caption)}
      </p>
    </div>
  );
}

/**
 * A miniature of the thing being sold.
 *
 * It is drawn, not screenshotted, so it stays sharp and stays in the current
 * scheme. Everything in it is also text — the score, the verdict, each bar's
 * figure — because a product shot whose only content is colour would be the
 * one part of this page that fails the audit the page is selling.
 */
function ReportPreview({ t }: { t: T }) {
  const overall = 48;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const rows = [
    { name: "GDPR", score: 41 },
    { name: "EAA", score: 52 },
    { name: "DSA", score: 38 },
    { name: "NIS 2", score: 61 },
  ];
  /*
   * The same finished dossier, in three moments: the score it earned, one
   * finding with the observation behind it, and the ledger that seals both.
   *
   * The tabs are chosen, never advanced on a timer — a panel that slides while
   * somebody is reading it is a panel they have to chase, and the reader is
   * one step from paying. Arrow keys move between tabs because the strip is a
   * tablist to a keyboard, not three buttons that happen to sit in a row.
   */
  const [moment, setMoment] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const moveTab = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (moment + step + MOMENTS) % MOMENTS;
    setMoment(next);
    tabRefs.current[next]?.focus();
  };

  const barColor = (score: number) =>
    score >= 80
      ? "var(--color-vivid-green)"
      : score >= 50
        ? "var(--color-vivid-amber)"
        : "var(--color-vivid-red)";

  const figureRef = useRef<HTMLElement>(null);
  const arcRef = useRef<SVGCircleElement>(null);
  const scoreRef = useRef<SVGTextElement>(null);

  /* The ring draws itself once, when the miniature first comes into view,
     and the number counts with it. Laid out before paint at zero so the
     final frame never flashes first; the reduced-motion reader keeps the
     finished ring, which is what the markup already shows — the animation
     is decoration on top of a complete static state, never the state
     itself. */
  useLayoutEffect(() => {
    const arc = arcRef.current;
    const score = scoreRef.current;
    if (!arc || !score) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    const shown = (overall / 100) * circumference;
    arc.setAttribute("stroke-dasharray", `0 ${circumference}`);
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const start = performance.now();
        const DURATION = 900;
        const tick = (now: number) => {
          const raw = Math.min((now - start) / DURATION, 1);
          const eased = 1 - (1 - raw) ** 3;
          arc.setAttribute(
            "stroke-dasharray",
            `${(shown * eased).toFixed(2)} ${circumference}`,
          );
          score.textContent = String(Math.round(overall * eased));
          if (raw < 1) frame = requestAnimationFrame(tick);
          else {
            arc.setAttribute("stroke-dasharray", `${shown} ${circumference}`);
            score.textContent = String(overall);
          }
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.35 },
    );
    const figure = figureRef.current;
    if (figure) observer.observe(figure);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [overall, circumference]);

  return (
    <figure
      ref={figureRef}
      className="panel landing-preview"
      style={{
        margin: 0,
        padding: "clamp(18px, 3vw, 24px)",
        position: "relative",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          /* Inherit rather than clip the parent: the wash has square corners
             and would otherwise visibly fill the panel's rounded ones. */
          borderRadius: "inherit",
          background:
            "radial-gradient(90% 70% at 100% 0%, color-mix(in srgb, var(--color-vivid-violet) 16%, transparent), transparent 62%), radial-gradient(70% 60% at 0% 100%, color-mix(in srgb, var(--color-vivid-blue) 14%, transparent), transparent 60%)",
          pointerEvents: "none",
        }}
      />
      <div style={{ position: "relative" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: INSET,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontSize: HINT,
              fontWeight: 600,
              color: "var(--color-ink-2)",
            }}
          >
            example.com
          </span>
          <span
            className="badge badge-fail"
            style={{ fontSize: HINT, padding: "3px 9px", borderRadius: 999 }}
          >
            {t("landing.preview.badge")}
          </span>
        </div>

        <div
          className="pl-moment-tabs"
          role="tablist"
          aria-label={t("landing.preview.tabs.aria")}
        >
          {Array.from({ length: MOMENTS }, (_, index) => (
            <button
              key={index}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`dossier-tab-${index}`}
              aria-selected={moment === index}
              aria-controls="dossier-moment"
              tabIndex={moment === index ? 0 : -1}
              className="pl-moment-tab"
              onKeyDown={moveTab}
              onClick={() => setMoment(index)}
            >
              {t(`landing.preview.tab.${index}`)}
            </button>
          ))}
        </div>

        <div
          id="dossier-moment"
          role="tabpanel"
          aria-labelledby={`dossier-tab-${moment}`}
          tabIndex={0}
          className="pl-moment-body"
        >
          {moment === 0 && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 18,
                  marginTop: INSET,
                }}
              >
                {/* The accessible name is the same sentence as the caption below:
              `role="img"` hides the `<text>` glyph from a screen reader, so
              if the label were the bare number the reader would hear "48"
              with nothing to say 48 out of what. */}
                <svg
                  viewBox="0 0 120 120"
                  width="104"
                  height="104"
                  role="img"
                  aria-label={t("landing.preview.aria").replace(
                    "{score}",
                    String(overall),
                  )}
                >
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke="var(--color-surface-2)"
                    strokeWidth="11"
                  />
                  <circle
                    ref={arcRef}
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke="var(--color-vivid-red)"
                    strokeWidth="11"
                    strokeLinecap="round"
                    strokeDasharray={`${(overall / 100) * circumference} ${circumference}`}
                    transform="rotate(-90 60 60)"
                  />
                  <text
                    ref={scoreRef}
                    x="60"
                    y="60"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="var(--color-ink)"
                    style={{
                      fontSize: 34,
                      fontWeight: 600,
                      letterSpacing: "-0.03em",
                    }}
                  >
                    {overall}
                  </text>
                </svg>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <p style={{ ...PARA, margin: 0, fontSize: HINT }}>
                    {t("landing.preview.score")}
                  </p>
                </div>
              </div>

              <ul
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: `${INSET} 0 0`,
                  display: "grid",
                  gap: 9,
                }}
              >
                {rows.map((row) => (
                  <li
                    key={row.name}
                    className="grid"
                    style={{
                      gridTemplateColumns: "54px 1fr 30px",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <span
                      style={{ fontSize: HINT, color: "var(--color-ink-2)" }}
                    >
                      {row.name}
                    </span>
                    <span
                      style={{
                        display: "block",
                        height: 8,
                        borderRadius: 999,
                        background: "var(--color-surface-2)",
                        overflow: "hidden",
                      }}
                    >
                      <span
                        style={{
                          display: "block",
                          height: "100%",
                          width: `${row.score}%`,
                          borderRadius: 999,
                          background: barColor(row.score),
                        }}
                      />
                    </span>
                    <span
                      className="tabular"
                      style={{
                        fontSize: HINT,
                        fontWeight: 600,
                        textAlign: "right",
                      }}
                    >
                      {row.score}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {moment === 1 && (
            <div className="pl-moment-find">
              <div className="pl-moment-find-head">
                <span className="badge badge-fail pl-moment-sev">
                  {t("landing.preview.finding.severity")}
                </span>
                <span className="pl-moment-fw">ePrivacy · Art. 5(3)</span>
              </div>
              <p className="pl-moment-title">
                {t("landing.preview.finding.title")}
              </p>
              <p className="pl-moment-copy">
                {t("landing.preview.finding.body")}
              </p>
              <p className="pl-moment-evidence">
                <span>{t("landing.preview.finding.label")}</span>
                <code>{t("landing.preview.finding.evidence")}</code>
              </p>
              <p className="pl-moment-cite">
                {t("landing.preview.finding.cite")}
              </p>
            </div>
          )}

          {moment === 2 && (
            <div className="pl-moment-seal">
              <ol className="pl-moment-chain">
                {[0, 1, 2].map((index) => (
                  <li key={index}>
                    <span className="pl-moment-bond" aria-hidden="true" />
                    <span className="pl-moment-link">
                      {t(`landing.preview.seal.${index}`)}
                    </span>
                    <code>{SEAL_HASHES[index]}</code>
                  </li>
                ))}
              </ol>
              <p className="pl-moment-note">
                <ShieldCheck size={13} aria-hidden="true" />
                {t("landing.preview.seal.note")}
              </p>
            </div>
          )}
        </div>

        <figcaption
          style={{
            ...RULE_TOP,
            marginTop: INSET,
            paddingTop: INSET,
            fontSize: HINT,
            lineHeight: 1.5,
            color: "var(--color-ink-2)",
          }}
        >
          {t("landing.preview.caption")}{" "}
          <a
            href={DEMO_URL}
            style={{
              color: "var(--color-accent-ink)",
              borderRadius: "var(--r-inner)",
            }}
          >
            {t("landing.preview.open")}
          </a>
          .
        </figcaption>
      </div>
    </figure>
  );
}

/** The five measurement points' dot hues. Verdict colours are spent here
    the way the report spends them — only inside a picture of it. */
const ANAT_TONES = [
  "var(--color-vivid-red)",
  "var(--color-vivid-green)",
  "var(--color-vivid-amber)",
  "var(--color-vivid-red)",
  "var(--color-vivid-red)",
] as const;

/**
 * The inspection, drawn: the four minutes of step two, as a picture.
 *
 * The pipeline says the site is "examined"; this shows what that means —
 * the response headers on the left, the page a visitor would see on the
 * right, and the five places a measurement lands, numbered to the legend
 * beneath. The picture itself is `aria-hidden` because every label in it
 * is repeated as real text in the legend; the legend is what a screen
 * reader gets, and it says the same five things.
 */
function InspectionPicture({ t }: { t: T }) {
  return (
    <figure style={{ margin: "clamp(20px, 3vw, 28px) 0 0" }}>
      <div className="landing-anat" aria-hidden="true">
        <div className="landing-anat-http">
          <p className="landing-anat-kick">GET / → 200 OK</p>
          <ul>
            <li>
              <b>content-security-policy</b>
              default-src 'self' https: …
            </li>
            <li>
              <b>x-frame-options</b>
              DENY
            </li>
            <li>
              <b>strict-transport-security</b>
              <span className="landing-bad">{t("landing.anat.missing")}</span>
            </li>
            <li>
              <b>set-cookie</b>
              <span className="landing-ok">{t("landing.anat.cookies")}</span>
            </li>
          </ul>
        </div>
        <div className="landing-anat-page">
          <div className="landing-anat-chrome">
            <i />
            <i />
            <i />
            <code>https://example.com/</code>
          </div>
          <div className="landing-anat-stage">
            <span className="landing-sk landing-sk-nav" />
            <span className="landing-sk landing-sk-hero" />
            <div className="landing-anat-row">
              <span className="landing-sk landing-sk-lines" />
              <span className="landing-sk landing-sk-img" />
            </div>
            <span className="landing-sk landing-sk-line" />
            <span className="landing-sk landing-sk-line landing-sk-line-short" />
            {ANAT_TONES.map((tone, index) => (
              <span
                key={index}
                className={`landing-tag landing-tag-${index}`}
                style={{ "--dot": tone } as CSSProperties}
              >
                {String(index + 1).padStart(2, "0")} ·{" "}
                {t(`landing.anat.tag.${index}`)}
              </span>
            ))}
            <div className="landing-anat-cookie">
              <span className="landing-sk landing-sk-line" />
              <span className="landing-sk landing-sk-line landing-sk-line-short" />
              <div className="landing-anat-btns">
                <span className="landing-anat-btn landing-anat-btn-pri">
                  {t("landing.anat.accept")}
                </span>
                <span className="landing-anat-btn">
                  {t("landing.anat.reject")}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <ul className="landing-legend">
        {ANAT_TONES.map((_, index) => (
          <li key={index}>
            <span aria-hidden="true" className="landing-legend-no">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span>
              <b>{t(`landing.anat.lead.${index}`)}</b>{" "}
              {t(`landing.anat.detail.${index}`)}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/**
 * One finding, printed the way the report prints it — and annotated.
 *
 * The card is real text rather than a picture: a reader who reaches this
 * section is deciding whether the product's output is serious, and the
 * fastest way to answer that is to show one row of it, unabridged — the
 * article it stands on, the sentence the engine saw, the line that says
 * what to do, the addresses it saw them at. The four notes below name what
 * each part is for, so the vocabulary of the dossier is settled before a
 * reader meets it in a real report.
 */
function FindingCard({ t }: { t: T }) {
  return (
    <figure style={{ margin: 0 }}>
      <div className="landing-finding">
        <div className="landing-f-meta">
          <code>GDPR-14</code>
          <span className="landing-chip landing-chip-art">
            {t("landing.finding.article")}
          </span>
          <span className="landing-chip landing-chip-sev">
            {t("landing.finding.severity")}
          </span>
          <span className="landing-chip landing-chip-verdict">
            {t("landing.finding.verdict")}
          </span>
        </div>
        <div className="landing-f-body">
          <h3>{t("landing.finding.title")}</h3>
          <p>{t("landing.finding.detail")}</p>
          <p className="landing-f-rem">
            <b>{t("landing.finding.remedLabel")}:</b>
            <span>{t("landing.finding.remed")}</span>
          </p>
          <ul className="landing-f-ev">
            {[0, 1, 2].map((index) => (
              <li key={index}>{t(`landing.finding.ev.${index}`)}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* The same page after the fix. A reader deciding whether 29,99 € buys a
          document or an errand needs to see the second state, and this is what
          the remediation suite actually writes: the missing Art. 13 items are
          named, the observation that found them stays in the ledger, and the
          next audit measures the change against it rather than declaring the
          matter closed. */}
      <div className="landing-after">
        <span className="landing-after-tag">
          <Check size={13} strokeWidth={2.6} aria-hidden />
          {t("landing.finding.afterLabel")}
        </span>
        <div>
          <h3>{t("landing.finding.afterTitle")}</h3>
          <p>{t("landing.finding.afterBody")}</p>
        </div>
      </div>

      <ul className="landing-anno">
        {[0, 1, 2, 3].map((index) => (
          <li key={index}>
            <span aria-hidden="true" className="landing-anno-no">
              →
            </span>
            <span>
              <b>{t(`landing.finding.noteLead.${index}`)}</b>{" "}
              {t(`landing.finding.note.${index}`)}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/**
 * The seal, drawn: why a delivered report cannot be edited afterwards.
 *
 * Four links — an observation, the finding it became, the report that
 * collects them, the seal over the root — and beneath them the ledger the
 * evidence section actually prints: each row bound to the one before it by
 * a hash. The chain and ledger are `aria-hidden` as pictures; the foot
 * line is the real sentence, and it tells the reader they can recompute
 * the root themselves.
 */
function SealChain({ t }: { t: T }) {
  return (
    <figure style={{ margin: 0 }}>
      <ol className="landing-chain" aria-hidden="true">
        <li className="landing-node">
          <span className="landing-node-kick">{t("landing.chain.k.0")}</span>
          <span className="landing-node-mono">
            GET /privacy
            <br />
            <b>200 OK</b> · 41 kB
          </span>
        </li>
        <li className="landing-node">
          <span className="landing-node-kick">{t("landing.chain.k.1")}</span>
          <span className="landing-node-mono">
            <b>GDPR-14</b>
            <br />
            fail · high
          </span>
        </li>
        <li className="landing-node">
          <span className="landing-node-kick">{t("landing.chain.k.2")}</span>
          <span className="landing-node-mono">
            {t("landing.chain.findings")}
            <br />
            root: <b>9f2c4a…</b>
          </span>
        </li>
        <li className="landing-node landing-node-seal">
          <span className="landing-node-kick">{t("landing.chain.k.3")}</span>
          <span className="landing-node-mono">
            ed25519
            <br />
            <b>{t("landing.chain.timestamped")}</b>
          </span>
        </li>
      </ol>
      <div className="landing-ledger" aria-hidden="true">
        <div>
          <span>#</span>
          <span>{t("landing.chain.ledgerStep")}</span>
          <span>{t("landing.chain.ledgerBond")}</span>
        </div>
        <div>
          <span>0011</span>
          <span>observation</span>
          <span>sha256:3b71… → #0010</span>
        </div>
        <div>
          <span>0012</span>
          <span>finding GDPR-14</span>
          <span>sha256:c05e… → #0011</span>
        </div>
        <div>
          <span>0013</span>
          <span>report sealed</span>
          <span>
            <b>sha256:9f2c… → #0012</b>
          </span>
        </div>
      </div>
      <p className="landing-chain-foot">{t("landing.chain.foot")}</p>
    </figure>
  );
}

/**
 * What Stripe redirects to after a successful payment.
 *
 * The order is already in the operator's inbox by the time this renders, so
 * the page explains what happens next rather than offering the sales form a
 * second time to someone who has just completed it.
 */
function Confirmation({ t }: { t: T }) {
  return (
    <div
      className="tint"
      role="status"
      style={
        {
          "--tint": "var(--color-tint-green)",
          padding: `clamp(20px, 4vw, 28px)`,
        } as CSSProperties
      }
    >
      <h2 style={HEADING}>{t("landing.confirm.title")}</h2>
      <p style={{ ...PARA, marginTop: MICRO }}>{t("landing.confirm.body")}</p>
      <p style={{ ...PARA, marginTop: INSET, fontSize: HINT }}>
        {t("landing.confirm.missing")}{" "}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          style={{ color: "var(--color-accent-ink)" }}
        >
          {CONTACT_EMAIL}
        </a>
        {t("landing.confirm.quote")}
      </p>
      <p
        style={{
          ...RULE_TOP,
          marginTop: INSET,
          paddingTop: INSET,
          fontSize: BODY,
        }}
      >
        <a href={SELF} style={{ color: "var(--color-accent-ink)" }}>
          {t("landing.confirm.again")}
        </a>
      </p>
    </div>
  );
}

/** The order form. Its own component because the fields, their validation and
 *  the checkout call form one unit of state that nothing else reads. */
function OrderForm({
  t,
  plan,
  locale,
  onChoose,
}: {
  t: T;
  plan: PlanId;
  locale: Locale;
  onChoose: (next: PlanId) => void;
}) {
  const [site, setSite] = useState("");
  const [email, setEmail] = useState("");
  /* The jurisdiction the dossier is written against. Asked here rather than
     during the audit because it is a term of the sale: the buyer is quoted one
     set of instruments, and the report has to apply the same set. `auto`
     keeps the crawl's answer for a buyer who does not know or does not care. */
  const [region, setRegion] = useState<Region | "auto">("auto");
  /* The sector, asked beside the jurisdiction because it answers the same kind
     of question: which instruments the dossier has to speak, and in which
     annexes. A fixed list rather than free text, so the operator reads a sector
     instead of a hundred spellings of one. */
  const [sector, setSector] = useState<Sector | "">("");
  const [sectorError, setSectorError] = useState<string | null>(null);
  const [siteError, setSiteError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /* Two approvals, deliberately separate. The first is a term of the sale: the
     audit reads a site the buyer must be entitled to have read. The second is
     leave to write to them later, so it is optional, unchecked by default and
     never a condition of the order. */
  const [consent, setConsent] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  /* The two contract boxes. Separate from the approval above because they
     answer different questions: the approval is the operator's record of a
     basis for crawling the site; these are the consumer's agreement to the
     terms and — Chapter 6 of the Finnish Consumer Protection Act — to the
     audit starting at once and ending the right of withdrawal with it. */
  const [terms, setTerms] = useState(false);
  const [withdrawal, setWithdrawal] = useState(false);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [withdrawalError, setWithdrawalError] = useState<string | null>(null);
  /* Optional, and asked for last: a private buyer checks out without ever
     seeing them, and the one who needs a receipt carrying the company and its
     VAT number does not have to write to support afterwards. Both ride in the
     payment session's metadata, so the pairing cannot drift. */
  const [company, setCompany] = useState("");
  const [vatId, setVatId] = useState("");
  /* The dossier is written in English. The shop no longer sells another
     language, so this is a constant rather than a choice a buyer makes. */
  const language: ReportLanguage = "en";

  /* What the gate wants, derived from the fields on every keystroke instead of
     stored beside them: answers kept in state are answers that can disagree
     with the inputs they describe. */
  const canOrder = sector !== "" && consent && terms && withdrawal;

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (sending) return;

    const nextSite = normalizeSite(site);
    const nextEmail = email.trim();
    const siteProblem = nextSite ? null : t("landing.pay.error.site");
    const sectorProblem = sector ? null : t("landing.pay.sector.error");
    /* Two refusals, because they send the buyer to two different places: the
       site field, or the address. The address itself is not judged: the report
       goes wherever the buyer says, and the payment is the gate. */
    const emailProblem = validEmail(nextEmail)
      ? null
      : t("landing.pay.error.email");
    const approvalProblem = consent ? null : t("landing.pay.consent.error");
    const termsProblem = terms ? null : t("landing.pay.terms.error");
    const withdrawalProblem = withdrawal
      ? null
      : t("landing.pay.withdrawal.error");

    setSectorError(sectorProblem);
    setSiteError(siteProblem);
    setEmailError(emailProblem);
    setConsentError(approvalProblem);
    setTermsError(termsProblem);
    setWithdrawalError(withdrawalProblem);
    setFailure(null);
    if (
      siteProblem ||
      sectorProblem ||
      emailProblem ||
      approvalProblem ||
      termsProblem ||
      withdrawalProblem ||
      !nextSite
    )
      return;

    setSending(true);
    count("order.submit");
    /* The single audit pays through its Payment Link, prefilled with the
       report inbox and carrying the site, sector and ticked boxes as the
       reference. The packs keep the engine's Checkout session: they are not
       what this link was priced for. */
    if (plan === "credit1") {
      const target = new URL(PAYMENT_LINK_SINGLE);
      target.searchParams.set("prefilled_email", nextEmail);
      target.searchParams.set(
        "client_reference_id",
        paymentReference({
          site: nextSite,
          sector,
          region,
          consent,
          terms,
          withdrawal,
          marketing,
        }),
      );
      window.location.assign(target.toString());
      return;
    }
    try {
      const response = await fetch(`${API_BASE}/api/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          site: nextSite,
          email: nextEmail,
          // Rides in the session metadata, so the operator prints against the
          // jurisdiction the buyer was quoted and cannot pick another by
          // accident.
          region,
          // The sector the dossier is written for. The form refuses to submit
          // without one; the handler records an unknown value as nothing rather
          // than refusing a page cached before the field existed.
          sector,
          // Optional, and empty strings rather than absent keys so the
          // checkout handler can tell "not given" from "not sent".
          company: company.trim(),
          vatId: vatId.trim(),
          /* Sent as well as enforced by the button, because the button is a
             courtesy and this is the record the operator keeps. */
          consent,
          marketing,
          /* The contract boxes travel with the order for the same reason the
             others do: the button refuses without them, and the record is the
             only proof that the agreement was given before the payment. */
          terms,
          withdrawal,
          // Which row of the price list this is. The handler refuses an
          // unknown one by falling back to the single audit, which is what a
          // cached page in front of a newer deployment still means.
          plan,
          // The language the dossier should be written in, which is a term of
          // the sale rather than a rendering detail: it rides in the payment
          // session's metadata so the operator cannot print the wrong one.
          language,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        url?: string;
        error?: string;
      } | null;
      if (!response.ok || !payload?.url) {
        /* The status is interpolated rather than translated from a table of
           codes: there are four of them and every one of them means the same
           thing to the person reading it — the payment service did not
           answer — while its number is what the operator needs to report. */
        throw new Error(
          payload?.error ??
            t("landing.pay.answered").replace(
              "{status}",
              String(response.status),
            ),
        );
      }

      window.location.assign(payload.url);
    } catch (error) {
      setFailure(
        error instanceof Error ? error.message : t("landing.pay.unreachable"),
      );
      setSending(false);
    }
  }

  /* A working fallback rather than a dead button: when checkout is
     unreachable the request still lands somewhere a person reads it. */
  const typedSite = normalizeSite(site) ?? site.trim();
  const fallbackHref =
    typedSite !== ""
      ? `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
          `Website audit — ${typedSite}`,
        )}&body=${encodeURIComponent(
          `Website: ${typedSite}\nReport to: ${email.trim()}\nReport language: ${
            LOCALES.find((entry) => entry.id === language)?.native ?? language
          }${region === "auto" ? "" : `\nJurisdiction: ${t(`region.${region}`)}`}\n\nI would like the ${PRICE} audit.`,
        )}`
      : `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Website audit")}`;

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      style={{ ...PANEL, position: "relative" }}
    >
      {/* The one gradient on the page, spent on the one object that converts.
          It runs the full length of the panel so the card reads as a single
          designed thing rather than a form with a coloured header pasted on. */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: "0 0 auto",
          height: 4,
          borderRadius: "var(--r-surface) var(--r-surface) 0 0",
          background: "var(--gradient-accent)",
        }}
      />

      <div>
        <label htmlFor="audit-site" style={LABEL}>
          {t("landing.pay.site")}
        </label>
        <input
          id="audit-site"
          name="site"
          type="text"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="example.com"
          value={site}
          onChange={(event) => {
            setSite(event.target.value);
            if (siteError) setSiteError(null);
          }}
          aria-invalid={siteError ? true : undefined}
          aria-describedby={siteError ? "audit-site-error" : undefined}
          className="landing-field"
          style={INPUT}
        />
        {siteError ? (
          <p id="audit-site-error" style={ERROR_TEXT}>
            {siteError}
          </p>
        ) : null}
      </div>

      <div style={{ marginTop: INSET }}>
        <label htmlFor="audit-region" style={LABEL}>
          {t("landing.pay.region")}
        </label>
        <select
          id="audit-region"
          name="region"
          value={region}
          onChange={(event) => setRegion(event.target.value as Region | "auto")}
          className="landing-field"
          style={INPUT}
          aria-describedby="audit-region-hint"
        >
          <option value="auto">{t("field.region.auto")}</option>
          {DECLARABLE_REGIONS.map((value) => (
            <option key={value} value={value}>
              {t(`region.${value}`)}
            </option>
          ))}
        </select>
        <p
          id="audit-region-hint"
          style={{ fontSize: HINT, color: "var(--color-ink-3)", marginTop: 6 }}
        >
          {t("landing.pay.region.hint")}
        </p>
      </div>

      {/* Under the jurisdiction, because the two are read together: where the
          business is established decides the country's statutes, what it does
          decides the sectoral ones that sit on top of them. */}
      <div style={{ marginTop: INSET }}>
        <label htmlFor="audit-sector" style={LABEL}>
          {t("landing.pay.sector")}
        </label>
        <select
          id="audit-sector"
          name="sector"
          value={sector}
          onChange={(event) => {
            const next = event.target.value;
            setSector(isSector(next) ? next : "");
            if (sectorError) setSectorError(null);
          }}
          aria-invalid={sectorError ? true : undefined}
          aria-describedby={
            sectorError ? "audit-sector-error" : "audit-sector-hint"
          }
          className="landing-field"
          style={INPUT}
        >
          <option value="">{t("landing.pay.sector.placeholder")}</option>
          {SECTORS.map((id) => (
            <option key={id} value={id}>
              {sectorLabel(id, locale)}
            </option>
          ))}
        </select>
        {sectorError ? (
          <p id="audit-sector-error" style={ERROR_TEXT}>
            {sectorError}
          </p>
        ) : (
          <p
            id="audit-sector-hint"
            style={{
              fontSize: HINT,
              color: "var(--color-ink-3)",
              marginTop: 6,
            }}
          >
            {t("landing.pay.sector.hint")}
          </p>
        )}
      </div>

      <div style={{ marginTop: INSET }}>
        <label htmlFor="audit-email" style={LABEL}>
          {t("landing.pay.email")}
        </label>
        <input
          id="audit-email"
          name="email"
          type="email"
          autoComplete="email"
          spellCheck={false}
          placeholder="Your email address"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (emailError) setEmailError(null);
          }}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={
            emailError ? "audit-email-error" : "audit-email-hint"
          }
          className="landing-field"
          style={INPUT}
        />
        {emailError ? (
          <p id="audit-email-error" style={ERROR_TEXT}>
            {emailError}
          </p>
        ) : (
          <p
            id="audit-email-hint"
            style={{
              fontSize: HINT,
              color: "var(--color-ink-3)",
              marginTop: 6,
            }}
          >
            {t("landing.pay.email.hint")}
          </p>
        )}
      </div>

      <div className="pl-pay-extra">
        <div>
          <label htmlFor="audit-company" style={LABEL}>
            {t("landing.pay.company")}
          </label>
          <input
            id="audit-company"
            name="company"
            type="text"
            autoComplete="organization"
            maxLength={120}
            value={company}
            onChange={(event) => setCompany(event.target.value)}
            className="landing-field"
            style={INPUT}
          />
        </div>
        <div>
          <label htmlFor="audit-vat" style={LABEL}>
            {t("landing.pay.vat")}
          </label>
          <input
            id="audit-vat"
            name="vatId"
            type="text"
            inputMode="text"
            spellCheck={false}
            maxLength={20}
            placeholder="FI12345678"
            value={vatId}
            onChange={(event) => setVatId(event.target.value)}
            className="landing-field"
            style={INPUT}
          />
        </div>
      </div>

      {/* The approvals sit above the price rather than under the button: what
          is being agreed to is read before the amount, not after it. */}
      <div style={{ marginTop: INSET, display: "grid", gap: 12 }}>
        <label className="pl-consent" htmlFor="audit-consent">
          <input
            id="audit-consent"
            name="consent"
            type="checkbox"
            checked={consent}
            onChange={(event) => {
              setConsent(event.target.checked);
              if (consentError) setConsentError(null);
            }}
          />
          <span>{t("landing.pay.consent")}</span>
        </label>
        <label className="pl-consent" htmlFor="audit-terms">
          <input
            id="audit-terms"
            name="terms"
            type="checkbox"
            checked={terms}
            onChange={(event) => {
              setTerms(event.target.checked);
              if (termsError) setTermsError(null);
            }}
          />
          <span>
            {t("landing.pay.terms")}{" "}
            <a href={`${BASE}legal/#terms`}>{t("legal.terms")}</a> ·{" "}
            <a href={`${BASE}legal/#privacy`}>{t("legal.privacy")}</a>
          </span>
        </label>
        <label className="pl-consent" htmlFor="audit-withdrawal">
          <input
            id="audit-withdrawal"
            name="withdrawal"
            type="checkbox"
            checked={withdrawal}
            onChange={(event) => {
              setWithdrawal(event.target.checked);
              if (withdrawalError) setWithdrawalError(null);
            }}
          />
          <span>
            {t("landing.pay.withdrawal")}{" "}
            <a href={`${BASE}legal/#withdrawal`}>{t("legal.withdrawal")}</a>
          </span>
        </label>
        {termsError ? (
          <p role="alert" style={{ ...ERROR_TEXT, marginTop: 0 }}>
            {termsError}
          </p>
        ) : null}
        {withdrawalError ? (
          <p role="alert" style={{ ...ERROR_TEXT, marginTop: 0 }}>
            {withdrawalError}
          </p>
        ) : null}
        <label className="pl-consent" htmlFor="audit-marketing">
          <input
            id="audit-marketing"
            name="marketing"
            type="checkbox"
            checked={marketing}
            onChange={(event) => setMarketing(event.target.checked)}
          />
          <span>
            {t("landing.pay.marketing")}
            <small>{t("landing.pay.marketing.hint")}</small>
          </span>
        </label>
        {consentError ? (
          <p role="alert" style={{ ...ERROR_TEXT, marginTop: 0 }}>
            {consentError}
          </p>
        ) : null}
      </div>

      {/* The pack is chosen here as well as in the price list below: the amount
          on the button is the purchase decision, and a buyer who has filled the
          form in should not have to scroll back up to change what it costs. */}
      <fieldset
        style={{ margin: `${INSET} 0 0`, padding: 0, border: 0, minWidth: 0 }}
      >
        <legend style={{ ...LABEL, padding: 0 }}>
          {t("landing.pay.pack")}
        </legend>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {PLAN_ORDER.map((id) => {
            const chosen = plan === id;
            return (
              <label
                key={id}
                htmlFor={`plan-${id}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 11px",
                  borderRadius: 12,
                  border: `1px solid ${chosen ? "var(--color-accent)" : "var(--color-line-soft)"}`,
                  backgroundColor: chosen
                    ? "var(--color-surface-2)"
                    : "transparent",
                  cursor: "pointer",
                  minWidth: 0,
                }}
              >
                <input
                  id={`plan-${id}`}
                  type="radio"
                  name="plan"
                  value={id}
                  checked={chosen}
                  onChange={() => onChoose(id)}
                  style={{ accentColor: "var(--color-accent)", margin: 0 }}
                />
                <span style={{ display: "grid", gap: 1, minWidth: 0 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {t(`plan.${id}.name`)}
                  </span>
                  <span style={{ fontSize: HINT, color: "var(--color-ink-2)" }}>
                    {priceOf(id)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <p
          style={{
            margin: "6px 0 0",
            fontSize: HINT,
            lineHeight: 1.5,
            color: "var(--color-ink-3)",
          }}
        >
          {t("landing.pay.pack.hint")}
        </p>
      </fieldset>

      <div
        style={{
          ...RULE_TOP,
          marginTop: INSET,
          paddingTop: INSET,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: INSET,
          flexWrap: "wrap",
        }}
      >
        <div>
          {/* The pack's own name above its price: a form that says 240,00 €
              without saying how many audits that is would be a form a buyer
              has to remember the answer to. */}
          <div
            style={{
              fontSize: HINT,
              fontWeight: 600,
              letterSpacing: "0.02em",
              color: "var(--color-ink-2)",
            }}
          >
            {t(`plan.${plan}.name`)}
          </div>
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "32px",
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.045em",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {priceOf(plan)}
          </div>
          <div
            style={{
              fontSize: HINT,
              color: "var(--color-ink-2)",
              marginTop: 2,
            }}
          >
            {t("pricing.vat")}
          </div>
        </div>

        <button
          type="submit"
          disabled={sending || !canOrder}
          aria-busy={sending || undefined}
          aria-describedby="audit-gate"
          style={{
            width: "100%",
            minHeight: 52,
            padding: `0 20px`,
            borderRadius: "14px",
            backgroundColor: "var(--color-accent)",
            backgroundImage:
              "linear-gradient(135deg, #4f7cff, #8a5cf6 62%, #6a52ff)",
            color: "#ffffff",
            border: 0,
            fontSize: 15,
            fontWeight: 600,
            fontFamily: "inherit",
            cursor: sending ? "progress" : canOrder ? "pointer" : "not-allowed",
            opacity: sending ? 0.7 : canOrder ? 1 : 0.55,
            boxShadow:
              "0 1px 0 rgb(255 255 255 / 0.22) inset, 0 14px 30px -14px rgb(104 124 255 / 0.9)",
          }}
        >
          {sending
            ? t("landing.pay.busy")
            : t("landing.pay.button").replace("{price}", priceOf(plan))}
        </button>
      </div>

      {/* Art. 8(2) of the EU Consumer Rights Directive: the button says the
          order carries a payment obligation, and this line says it again in a
          sentence, beside the total price the consumer will actually pay. */}
      <p
        style={{
          margin: `${INSET} 0 0`,
          fontSize: HINT,
          lineHeight: 1.5,
          color: "var(--color-ink-2)",
        }}
      >
        {t("landing.pay.binding").replace("{price}", priceOf(plan))}{" "}
        <a
          href={`${BASE}legal/#information`}
          style={{ color: "var(--color-accent-ink)" }}
        >
          {t("legal.terms")}
        </a>
        {" · "}
        <a
          href={`${BASE}legal/#withdrawal`}
          style={{ color: "var(--color-accent-ink)" }}
        >
          {t("legal.withdrawal")}
        </a>
      </p>

      {/* Why the button is not working, in one sentence, in the state the form
          is actually in. A disabled control with no explanation is a form that
          looks broken to the person filling it in. */}
      <p
        id="audit-gate"
        style={{
          marginTop: MICRO,
          fontSize: HINT,
          lineHeight: 1.5,
          color: "var(--color-ink-3)",
        }}
      >
        {sector === ""
          ? t("landing.pay.gate.sector")
          : !consent
            ? t("landing.pay.gate.consent")
            : !terms || !withdrawal
              ? t("landing.pay.gate.terms")
              : t("landing.pay.note")}
      </p>

      <p
        role="status"
        aria-live="polite"
        style={{ marginTop: INSET, fontSize: HINT, lineHeight: 1.5 }}
      >
        {failure ? (
          <>
            {failure} {t("landing.pay.still.order")}{" "}
            <a href={fallbackHref} style={{ color: "var(--color-accent-ink)" }}>
              {t("landing.pay.still.email")}
            </a>
            .
          </>
        ) : (
          t("landing.pay.status")
        )}
      </p>
    </form>
  );
}

/* ── Credits already bought ────────────────────────────────────────────────
 *
 * The order form sells a pack and the ledger remembers the address that paid,
 * but nothing let that buyer come back: the credits sat behind an order they
 * could not reopen. This panel is the way back in — an address, a six-digit
 * code mailed to it, then the balance with one button to spend a credit on
 * another audit.
 *
 * A code rather than a password because there is no account to keep: the only
 * credential this shop has is the mailbox the credits belong to, and mail is
 * what proves it. The token the engine returns lives in this tab's session
 * storage, so closing it signs the buyer out — a bearer token left behind in a
 * shared browser is the one thing this flow could leak.
 */

interface CreditLineView {
  id: string;
  at: string;
  delta: number;
  site: string;
}

interface CreditAccountBody {
  email?: string;
  balance?: number;
  entries?: CreditLineView[];
}

const CREDIT_TOKEN_KEY = "auditforwhat.credits.token";

function hostLabel(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

function readCreditToken(): string | null {
  try {
    return window.sessionStorage.getItem(CREDIT_TOKEN_KEY);
  } catch {
    // A browser that refuses storage still works for this visit; it just
    // forgets the buyer when the tab closes.
    return null;
  }
}

function keepCreditToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(CREDIT_TOKEN_KEY, token);
    else window.sessionStorage.removeItem(CREDIT_TOKEN_KEY);
  } catch {
    // nothing to do: the session in memory is what this page is using
  }
}

/** The name one order is filed under.
 *
 *  Sent with the request so the engine can tell a retry from a second
 *  purchase: without it a form delivered twice spends two credits, and the
 *  buyer sees one audit ordered and one credit missing. `randomUUID` is the
 *  browser's own, with a fallback for a page served over plain HTTP on a
 *  host that does not expose it. */
function newOrderKey(): string {
  const api = globalThis.crypto;
  if (api && typeof api.randomUUID === "function") return api.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function CreditAccess({ t }: { t: T }) {
  const [step, setStep] = useState<"email" | "code" | "account">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [entries, setEntries] = useState<CreditLineView[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* The order this panel places, kept apart from the pack form above: one is a
     purchase, the other spends what was already bought, and mixing their state
     would let a half-filled purchase leak into a credit order. */
  const [site, setSite] = useState("");
  const [sector, setSector] = useState<Sector | "">("");
  const [consent, setConsent] = useState(false);
  const [terms, setTerms] = useState(false);
  const [withdrawal, setWithdrawal] = useState(false);
  const [placed, setPlaced] = useState<{ site: string; left: number } | null>(
    null,
  );
  /* The key the order being placed is filed under. Held across retries so a
     submit delivered twice is answered with the line the first one wrote,
     and replaced once it lands, because the next audit is a new order. */
  const [orderKey, setOrderKey] = useState(newOrderKey);
  /* The shop sells one report language, so a credit order asks for the same
     one the pack does rather than offering a choice nothing can honour. */
  const language: ReportLanguage = "en";

  /* A token from an earlier visit in this tab. Read once, and silently dropped
     when the engine no longer accepts it: an expired session is not an error
     the buyer needs to read, it is the form they were about to see anyway. */
  useEffect(() => {
    const saved = readCreditToken();
    if (!saved) return;
    let alive = true;
    fetch(`${API_BASE}/api/credits/me`, {
      headers: { authorization: `Bearer ${saved}` },
    })
      .then(async (response) => ({
        ok: response.ok,
        body: (await response
          .json()
          .catch(() => null)) as CreditAccountBody | null,
      }))
      .then(({ ok, body }) => {
        if (!alive) return;
        if (!ok || !body) {
          keepCreditToken(null);
          return;
        }
        setToken(saved);
        setEmail(String(body.email ?? ""));
        setBalance(Number(body.balance ?? 0));
        setEntries(Array.isArray(body.entries) ? body.entries : []);
        setStep("account");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  async function requestCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const address = email.trim();
    if (!validEmail(address)) {
      setError(t("landing.credits.error.email"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/api/credits/request`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: address }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? t("landing.credits.unreachable"));
      }
      setStep("code");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("landing.credits.unreachable"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/api/credits/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code }),
      });
      const payload = (await response.json().catch(() => null)) as
        (CreditAccountBody & { token?: string; error?: string }) | null;
      if (!response.ok || !payload?.token) {
        throw new Error(payload?.error ?? t("landing.credits.badCode"));
      }
      keepCreditToken(payload.token);
      setToken(payload.token);
      setEmail(String(payload.email ?? email.trim()));
      setBalance(Number(payload.balance ?? 0));
      setEntries(Array.isArray(payload.entries) ? payload.entries : []);
      setCode("");
      setStep("account");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("landing.credits.unreachable"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function place(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || !token) return;
    const target = normalizeSite(site);
    if (!target) {
      setError(t("landing.pay.error.site"));
      return;
    }
    if (!sector) {
      setError(t("landing.pay.sector.error"));
      return;
    }
    if (!consent) {
      setError(t("landing.pay.consent.error"));
      return;
    }
    if (!terms) {
      setError(t("landing.pay.terms.error"));
      return;
    }
    if (!withdrawal) {
      setError(t("landing.pay.withdrawal.error"));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/api/credits/order`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          site: target,
          sector,
          language,
          consent,
          terms,
          withdrawal,
          idempotencyKey: orderKey,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        order?: { id: string };
        balance?: number;
        error?: string;
        code?: string;
      } | null;
      if (response.status === 401) {
        signOut();
        throw new Error(t("landing.credits.expired"));
      }
      if (!response.ok || !payload?.order) {
        throw new Error(
          payload?.code === "no-credits"
            ? t("landing.credits.noCredits")
            : (payload?.error ?? t("landing.credits.unreachable")),
        );
      }
      const left = Number(payload.balance ?? 0);
      setBalance(left);
      setPlaced({ site: target, left });
      setOrderKey(newOrderKey());
      setEntries((current) => [
        {
          id: payload.order?.id ?? "",
          at: new Date().toISOString(),
          delta: -1,
          site: target,
        },
        ...current,
      ]);
      setSite("");
      setSector("");
      setConsent(false);
      setTerms(false);
      setWithdrawal(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("landing.credits.unreachable"),
      );
    } finally {
      setBusy(false);
    }
  }

  function signOut(): void {
    keepCreditToken(null);
    setToken(null);
    setBalance(0);
    setEntries([]);
    setCode("");
    setPlaced(null);
    setError(null);
    setStep("email");
  }

  return (
    <div
      className="pl-panel"
      style={{ marginTop: INSET }}
      aria-labelledby="credits-heading"
    >
      <p className="pl-kicker">{t("landing.credits.kicker")}</p>
      <h3
        id="credits-heading"
        style={{ ...HEADING, fontSize: 19, marginTop: MICRO }}
      >
        {t("landing.credits.heading")}
      </h3>
      <p style={{ ...PARA, marginTop: 8 }}>{t("landing.credits.body")}</p>

      {step === "email" ? (
        <form
          onSubmit={(event) => void requestCode(event)}
          noValidate
          style={{ marginTop: INSET, display: "grid", gap: 10 }}
        >
          <div>
            <label htmlFor="credit-email" style={LABEL}>
              {t("landing.credits.email")}
            </label>
            <input
              id="credit-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              spellCheck={false}
              placeholder="you@company.eu"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError(null);
              }}
              className="landing-field"
              style={INPUT}
            />
          </div>
          <button
            type="submit"
            className="pl-cta"
            disabled={busy}
            aria-busy={busy || undefined}
          >
            {busy ? t("landing.credits.sending") : t("landing.credits.send")}
          </button>
        </form>
      ) : null}

      {step === "code" ? (
        <form
          onSubmit={(event) => void signIn(event)}
          noValidate
          style={{ marginTop: INSET, display: "grid", gap: 10 }}
        >
          <p style={{ margin: 0, fontSize: HINT, color: "var(--color-ink-2)" }}>
            {t("landing.credits.code.sent").replace("{email}", email.trim())}
          </p>
          <div>
            <label htmlFor="credit-code" style={LABEL}>
              {t("landing.credits.code")}
            </label>
            <input
              id="credit-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                if (error) setError(null);
              }}
              className="landing-field"
              style={INPUT}
            />
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="submit"
              className="pl-cta"
              disabled={busy || code.length !== 6}
              aria-busy={busy || undefined}
            >
              {busy
                ? t("landing.credits.sending")
                : t("landing.credits.signIn")}
            </button>
            <button
              type="button"
              className="pl-ghost"
              onClick={() => {
                setStep("email");
                setCode("");
                setError(null);
              }}
            >
              {t("landing.credits.again")}
            </button>
          </div>
        </form>
      ) : null}

      {step === "account" ? (
        <div style={{ marginTop: INSET }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: INSET,
              flexWrap: "wrap",
            }}
          >
            <div>
              <p
                style={{
                  margin: 0,
                  fontSize: HINT,
                  color: "var(--color-ink-3)",
                }}
              >
                {t("landing.credits.signedIn").replace("{email}", email)}
              </p>
              <p
                style={{
                  margin: "2px 0 0",
                  fontFamily: "var(--font-display)",
                  fontSize: 26,
                  fontWeight: 700,
                  letterSpacing: "-0.04em",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {t("landing.credits.balance").replace(
                  "{count}",
                  String(balance),
                )}
              </p>
            </div>
            <button type="button" className="pl-linkbtn" onClick={signOut}>
              {t("landing.credits.signOut")}
            </button>
          </div>

          {entries.length > 0 ? (
            <ul
              style={{
                margin: `${INSET} 0 0`,
                padding: 0,
                listStyle: "none",
                display: "grid",
                gap: 6,
              }}
            >
              {entries.slice(0, 5).map((entry) => (
                <li
                  key={entry.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "var(--color-surface-2)",
                    border: "1px solid var(--color-line-soft)",
                    fontSize: 13,
                  }}
                >
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {entry.site
                      ? hostLabel(entry.site)
                      : t("landing.credits.line")}
                  </span>
                  <b
                    style={{
                      fontVariantNumeric: "tabular-nums",
                      color:
                        entry.delta > 0
                          ? "var(--color-pass)"
                          : "var(--color-ink-2)",
                    }}
                  >
                    {entry.delta > 0 ? `+${entry.delta}` : String(entry.delta)}
                  </b>
                </li>
              ))}
            </ul>
          ) : null}

          {placed ? (
            <>
              <p
                role="status"
                style={{
                  marginTop: INSET,
                  fontSize: HINT,
                  lineHeight: 1.5,
                  color: "var(--color-ink-2)",
                }}
              >
                {t("landing.credits.placed")
                  .replace("{site}", hostLabel(placed.site))
                  .replace("{email}", email)
                  .replace("{count}", String(placed.left))}
              </p>
              <button
                type="button"
                className="pl-ghost"
                style={{ marginTop: 10 }}
                onClick={() => setPlaced(null)}
              >
                {t("landing.credits.again.order")}
              </button>
            </>
          ) : balance > 0 ? (
            <form
              onSubmit={(event) => void place(event)}
              noValidate
              style={{ marginTop: INSET, display: "grid", gap: 10 }}
            >
              <div>
                <label htmlFor="credit-site" style={LABEL}>
                  {t("landing.credits.site")}
                </label>
                <input
                  id="credit-site"
                  name="site"
                  type="text"
                  inputMode="url"
                  autoComplete="url"
                  spellCheck={false}
                  placeholder="example.com"
                  value={site}
                  onChange={(event) => {
                    setSite(event.target.value);
                    if (error) setError(null);
                  }}
                  className="landing-field"
                  style={INPUT}
                />
              </div>
              <div>
                <label htmlFor="credit-sector" style={LABEL}>
                  {t("landing.credits.sector")}
                </label>
                <select
                  id="credit-sector"
                  name="sector"
                  value={sector}
                  onChange={(event) => {
                    const next = event.target.value;
                    setSector(isSector(next) ? next : "");
                  }}
                  className="landing-field"
                  style={INPUT}
                >
                  <option value="">
                    {t("landing.pay.sector.placeholder")}
                  </option>
                  {SECTORS.map((id) => (
                    <option key={id} value={id}>
                      {sectorLabel(id, "en")}
                    </option>
                  ))}
                </select>
              </div>

              {/* The same three agreements the pack asks for, because a credit
                  pays for an audit of one site and not for a standing right to
                  crawl whatever is typed here later. */}
              <label className="pl-consent" htmlFor="credit-consent">
                <input
                  id="credit-consent"
                  name="consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <span>{t("landing.pay.consent")}</span>
              </label>
              <label className="pl-consent" htmlFor="credit-terms">
                <input
                  id="credit-terms"
                  name="terms"
                  type="checkbox"
                  checked={terms}
                  onChange={(event) => setTerms(event.target.checked)}
                />
                <span>
                  {t("landing.pay.terms")}{" "}
                  <a href={`${BASE}legal/#terms`}>{t("legal.terms")}</a> ·{" "}
                  <a href={`${BASE}legal/#privacy`}>{t("legal.privacy")}</a>
                </span>
              </label>
              <label className="pl-consent" htmlFor="credit-withdrawal">
                <input
                  id="credit-withdrawal"
                  name="withdrawal"
                  type="checkbox"
                  checked={withdrawal}
                  onChange={(event) => setWithdrawal(event.target.checked)}
                />
                <span>
                  {t("landing.pay.withdrawal")}{" "}
                  <a href={`${BASE}legal/#withdrawal`}>
                    {t("legal.withdrawal")}
                  </a>
                </span>
              </label>

              <button
                type="submit"
                className="pl-cta"
                disabled={busy}
                aria-busy={busy || undefined}
              >
                {busy
                  ? t("landing.credits.ordering")
                  : t("landing.credits.order")}
              </button>
              <p
                style={{
                  margin: 0,
                  fontSize: HINT,
                  lineHeight: 1.5,
                  color: "var(--color-ink-3)",
                }}
              >
                {t("landing.credits.note")}
              </p>
            </form>
          ) : (
            <p
              style={{
                marginTop: INSET,
                fontSize: HINT,
                lineHeight: 1.5,
                color: "var(--color-ink-2)",
              }}
            >
              {t("landing.credits.empty")}
            </p>
          )}
        </div>
      ) : null}

      {error ? (
        <p role="alert" style={{ ...ERROR_TEXT, marginTop: INSET }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* ── The free check ────────────────────────────────────────────────────────
 *
 * The order form asks for a site and an email and then for money, which means
 * the first question a visitor has — "is anything actually wrong with my site?"
 * — is answered after payment. This answers it first: one request, the same
 * engine that writes the dossier, three things it can prove from that one
 * response (the security headers sent, the cookies set before any consent, and
 * whether a privacy notice is linked at all). Findings rather than a score,
 * because a number with no sentence under it is a horoscope.
 */
interface PrecheckCheck {
  id: string;
  ok: boolean;
  detail: string;
}

interface PrecheckResult {
  host: string;
  checks: PrecheckCheck[];
}

function Precheck({ t, locale }: { t: T; locale: Locale }) {
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PrecheckResult | null>(null);
  /* The one-page report: an address, a file, and the state of both. Kept in
     this component because the report is about the check above it — an address
     asked for before the measurement would be a form, not a result. */
  const [email, setEmail] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSaved, setReportSaved] = useState<string | null>(null);

  const self = `${window.location.origin}${BASE}`;

  async function run(raw: string): Promise<void> {
    if (busy) return;
    const target = normalizeSite(raw);
    if (!target) {
      setError(t("precheck.error"));
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch(PRECHECK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site: target }),
      });
      const payload = (await response.json().catch(() => null)) as
        (PrecheckResult & { error?: string }) | null;
      if (!response.ok || !payload?.checks) {
        setError(payload?.error ?? t("precheck.unavailable"));
        return;
      }
      setResult(payload);
      setReportSaved(null);
      setReportError(null);
      count("precheck.run");
    } catch {
      setError(t("precheck.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Ask the engine for the same check as a page, once there is somewhere to
   * send it.
   *
   * The PDF is built by the engine, not here: it is the operator's document and
   * the engine is where the measurement happened. The save path comes from the
   * dossier's own exporter, imported on demand so a reader who never asks for a
   * report never downloads a PDF library. */
  async function sendReport(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (reportBusy || !result) return;
    const address = email.trim();
    if (!validEmail(address)) {
      setReportError(t("precheck.report.error"));
      return;
    }

    setReportBusy(true);
    setReportError(null);
    setReportSaved(null);
    try {
      const response = await fetch(PRECHECK_REPORT_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site: result.host, email: address, locale }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? t("precheck.report.error"));
      }
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename =
        /filename="([^"]+)"/.exec(disposition)?.[1] ?? `${result.host}.pdf`;
      const blob = await response.blob();
      const { saveBlob } = await import("./lib/pdf");
      const outcome = await saveBlob(blob, filename);
      if (outcome.kind !== "cancelled") setReportSaved(filename);
    } catch (failure) {
      setReportError(
        failure instanceof Error ? failure.message : t("precheck.report.error"),
      );
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <div className="pl-check">
      <form
        className="pl-check-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(site);
        }}
        noValidate
      >
        <div className="pl-check-field">
          <label htmlFor="check-site" style={LABEL}>
            {t("precheck.label")}
          </label>
          <input
            id="check-site"
            name="site"
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="example.com"
            value={site}
            onChange={(event) => {
              setSite(event.target.value);
              if (error) setError(null);
            }}
            className="landing-field"
            style={INPUT}
          />
        </div>
        <button
          type="submit"
          className="pl-cta pl-check-go"
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? t("precheck.running") : t("precheck.button")}
          {!busy && <ArrowRight size={16} aria-hidden />}
        </button>
      </form>

      <p className="pl-check-note">
        {t("precheck.limit")}{" "}
        <button
          type="button"
          className="pl-linkbtn"
          onClick={() => void run(self)}
        >
          {t("precheck.self")}
        </button>
      </p>

      {error ? (
        <p role="alert" style={ERROR_TEXT}>
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="pl-check-out">
          <p className="pl-check-host">
            {t("precheck.result.heading").replace("{host}", result.host)}
          </p>
          <ul className="pl-check-list">
            {result.checks.map((check) => (
              <li key={check.id} data-ok={check.ok}>
                <span className="pl-check-mark" aria-hidden="true">
                  {check.ok ? (
                    <Check size={13} strokeWidth={2.8} />
                  ) : (
                    <X size={13} strokeWidth={2.8} />
                  )}
                </span>
                <b>
                  {t(`precheck.check.${check.id}`)}
                  <span className="visually-hidden">
                    {" — "}
                    {check.ok ? t("precheck.pass") : t("precheck.fail")}
                  </span>
                </b>
                <span className="pl-check-detail">{check.detail}</span>
              </li>
            ))}
          </ul>

          <form className="pl-report" onSubmit={sendReport} noValidate>
            <label htmlFor="check-email" style={LABEL}>
              {t("precheck.report.label")}
            </label>
            <div className="pl-report-row">
              <input
                id="check-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                spellCheck={false}
                placeholder="you@company.eu"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (reportError) setReportError(null);
                }}
                className="landing-field"
                style={INPUT}
              />
              <button
                type="submit"
                className="pl-cta"
                disabled={reportBusy}
                aria-busy={reportBusy || undefined}
              >
                {reportBusy
                  ? t("precheck.report.busy")
                  : t("precheck.report.button")}
                {!reportBusy && <FileDown size={16} aria-hidden />}
              </button>
            </div>
            <p className="pl-check-note">{t("precheck.report.note")}</p>
            {reportError ? (
              <p role="alert" style={ERROR_TEXT}>
                {reportError}
              </p>
            ) : null}
            {reportSaved ? (
              <p role="status" className="pl-report-saved">
                <Check size={13} aria-hidden /> {reportSaved}
              </p>
            ) : null}
          </form>

          <div className="pl-actions">
            <a href="#order" className="pl-cta">
              {t("landing.hero.cta")}
              <ArrowRight size={16} aria-hidden />
            </a>
            <a
              href={DEMO_URL}
              className="pl-ghost"
              onClick={() => count("demo.click")}
            >
              {t("precheck.result.cta")}
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ── The price list ───────────────────────────────────────────────────────
 *
 * Three plans, one engine. The cards are a chooser, not a checkout: a visitor
 * who picks one is taken to the order form with that pack already selected,
 * because a second copy of the site-and-email form per card would be three
 * places for the same order to be written differently.
 *
 * Prices come from `shared/plans`, which is also what the checkout handler and
 * Stripe read. A price typed into this file would be the fourth copy.
 */
function Pricing({
  t,
  plan,
  onChoose,
}: {
  t: T;
  plan: PlanId;
  onChoose: (next: PlanId) => void;
}) {
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="pl-section"
    >
      <p className="pl-kicker">{t("pricing.kicker")}</p>
      <h2 id="pricing-heading" className="pl-h2">
        {t("pricing.heading")}
      </h2>
      <p className="pl-sub">{t("pricing.body")}</p>

      <div className="pl-plans">
        {PLAN_ORDER.map((id) => {
          const chosen = plan === id;
          return (
            <article key={id} className="pl-plan" data-chosen={chosen}>
              <h3>{t(`plan.${id}.name`)}</h3>
              <p className="pl-plan-price">
                {priceOf(id)}
                <span>{t("pricing.vat")}</span>
              </p>
              <p className="pl-plan-body">{t(`plan.${id}.body`)}</p>
              <button
                type="button"
                aria-pressed={chosen}
                className={chosen ? "pl-cta" : "pl-ghost"}
                onClick={() => onChoose(id)}
              >
                {chosen ? t("pricing.chosen") : t("pricing.choose")}
              </button>
            </article>
          );
        })}
      </div>

      <p className="pl-check-note">{t("pricing.note")}</p>
    </section>
  );
}

/** The order the cards are shown in: the smallest pack first. */
const PLAN_ORDER: readonly PlanId[] = ["credit1", "credit5", "credit10"];

/* ── Cases, from the store ────────────────────────────────────────────────
 *
 * Not testimonials: these are the engine's own records, anonymised. A card is
 * either the same host measured twice with a better score the second time, or
 * one dossier's outcome when there is no pair to show. Nothing that could point
 * at a customer is in the payload, and a section with nothing to say renders
 * nothing rather than a row of empty frames.
 */
interface CaseCardData {
  kind: "improvement" | "snapshot";
  score: number;
  previous: number | null;
  verdict: string;
  binding: number;
  region: string;
  month: string;
}

/* ── The world's ten busiest sites, measured ───────────────────────────────
 *
 * A buyer's real question is not "does this work" but "what does it say about
 * a site I already know". The ten domains below are the ones the public traffic
 * rankings agree on, and every score beside them came out of this engine
 * against the public pages, on the date printed under the list. Nothing here is
 * illustrative: a site that answers a crawler with a challenge says so instead
 * of showing a number, because a score invented for a page nobody read would be
 * the one lie a compliance product cannot afford.
 */
/**
 * The site's own icon beside its name.
 *
 * Shipped with the page (`public/logos/<domain>.png`) rather than fetched from
 * a favicon service while the reader watches: ten third-party calls would hand
 * ten hosts the visitor's address to draw a table about what those hosts do
 * with one. If a file is missing the row falls back to the domain's initial,
 * which is still a mark somebody can match, not a torn-image glyph.
 */
function SiteMark({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={"pl-world-mark" + (failed ? " pl-world-monogram" : "")}
      aria-hidden="true"
    >
      {failed ? (
        domain.charAt(0).toUpperCase()
      ) : (
        <img
          src={`${BASE}logos/${domain}.png`}
          alt=""
          width={20}
          height={20}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

function GlobalTop10({ t }: { t: T }) {
  return (
    <section id="world" aria-labelledby="world-heading" className="pl-section">
      <p className="pl-kicker">{t("world.kicker")}</p>
      <h2 id="world-heading" className="pl-h2">
        {t("world.heading")}
      </h2>
      <p className="pl-sub">{t("world.body")}</p>

      <ol className="pl-world">
        {GLOBAL_TOP10.map((site) => {
          /* Movement is printed only where both months measured the same
             domain; a blocked crawl on either side leaves it blank rather
             than turning an absent reading into a zero. */
          const delta =
            site.previousScore === null
              ? null
              : (site.score ?? 0) - site.previousScore;
          return (
            <li key={site.domain} className="pl-world-row">
              <span aria-hidden="true" className="pl-world-rank">
                {String(site.rank).padStart(2, "0")}
              </span>
              <span className="pl-world-name">
                <SiteMark domain={site.domain} />
                <b>{site.domain}</b>
                <span className="pl-world-cat">
                  {t("world.category." + site.category)}
                </span>
              </span>
              {site.status === "measured" ? (
                <>
                  <span className="pl-world-score">
                    <b>{site.score}</b>
                    <span>/100</span>
                    {delta !== null ? (
                      <span
                        className={
                          "pl-world-delta pl-world-delta-" +
                          (delta > 0 ? "up" : delta < 0 ? "down" : "flat")
                        }
                        aria-label={t(
                          delta > 0
                            ? "world.delta.up"
                            : delta < 0
                              ? "world.delta.down"
                              : "world.delta.flat",
                        )
                          .replace("{n}", String(Math.abs(delta)))
                          .replace("{month}", WORLD_AUDIT_PREVIOUS_MONTH ?? "")}
                      >
                        {delta > 0 ? "+" : delta < 0 ? "−" : "±"}
                        {Math.abs(delta)}
                      </span>
                    ) : null}
                  </span>
                  <span className="pl-world-meta">
                    <span
                      className={"pl-world-verdict pl-world-" + site.verdict}
                    >
                      {t("world.verdict." + site.verdict)}
                    </span>
                    {t("world.pages").replace("{pages}", String(site.pages))}
                    {" · "}
                    {t("world.blocking").replace(
                      "{blocking}",
                      String(site.blocking),
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span className="pl-world-score pl-world-blind">
                    {t("world.notMeasured")}
                  </span>
                  <span className="pl-world-meta">
                    {site.note ?? t("world.challenge")}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ol>

      <p className="pl-world-note">
        {t("world.note")
          .replace("{date}", WORLD_AUDIT_MEASURED_AT)
          .replace("{source}", WORLD_AUDIT_SOURCE)}
      </p>

      {/* A comparison the page cannot make yet says so, instead of printing
          the first month as if it were a baseline. */}
      <p className="pl-world-note">
        {WORLD_AUDIT_PREVIOUS_MONTH
          ? t("world.compare").replace("{month}", WORLD_AUDIT_PREVIOUS_MONTH)
          : t("world.first")}
      </p>
    </section>
  );
}

function CaseStudies({ t }: { t: T }) {
  const [cases, setCases] = useState<CaseCardData[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(CASES_URL, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { cases?: CaseCardData[] } | null) => {
        if (Array.isArray(payload?.cases)) setCases(payload.cases);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (cases.length === 0) return null;

  return (
    <section aria-labelledby="cases-heading" className="pl-section">
      <p className="pl-kicker">{t("cases.kicker")}</p>
      <h2 id="cases-heading" className="pl-h2">
        {t("cases.heading")}
      </h2>
      <p className="pl-sub">{t("cases.body")}</p>

      <div className="pl-cases">
        {cases.map((entry, index) => (
          <article key={`${entry.month}-${index}`} className="pl-case">
            <p className="pl-case-score">
              {entry.kind === "improvement" && entry.previous !== null ? (
                <>
                  <span className="pl-case-from">{entry.previous}</span>
                  <ArrowRight size={16} aria-hidden />
                  <b>{entry.score}</b>
                </>
              ) : (
                <b>{entry.score}</b>
              )}
              <span className="pl-case-outof">/100</span>
            </p>
            <p className="pl-case-label">
              {entry.kind === "improvement" && entry.previous !== null
                ? t("cases.improved")
                    .replace("{from}", String(entry.previous))
                    .replace("{to}", String(entry.score))
                : t("cases.snapshot").replace("{month}", entry.month)}
            </p>
            <p className="pl-case-meta">
              {entry.region}
              {" · "}
              {t("cases.binding").replace("{count}", String(entry.binding))}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ── What real dossiers scored ────────────────────────────────────────────
 *
 * Social proof without a testimonial: the engine's own records, bucketed. No
 * names, no logos, nothing that could be invented — if the store is empty or
 * the engine is down the whole strip disappears rather than showing a number
 * nobody measured.
 */
interface Distribution {
  count: number;
  median: number;
  buckets: { from: number; count: number }[];
}

function ScoreStrip({ t }: { t: T }) {
  const [data, setData] = useState<Distribution | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(DISTRIBUTION_URL, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: Distribution | null) => {
        if (alive && body && body.count > 0 && Array.isArray(body.buckets))
          setData(body);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!data) return null;
  const peak = Math.max(1, ...data.buckets.map((bucket) => bucket.count));

  return (
    <figure className="pl-scores">
      <div>
        <h3>{t("stats.heading")}</h3>
        <p className="pl-scores-body">{t("stats.body")}</p>
      </div>
      <div className="pl-scores-bars" aria-hidden="true">
        {data.buckets.map((bucket) => (
          <span key={bucket.from}>
            {/* A bucket with nothing in it draws no bar: a minimum height that
                applied to zero as well would put a mark under 80 on a chart
                that has never had a dossier there. */}
            <i
              style={{
                height:
                  bucket.count === 0
                    ? 0
                    : `${Math.max(5, (bucket.count / peak) * 100)}%`,
              }}
            />
            <em>{bucket.from}</em>
          </span>
        ))}
      </div>
      <figcaption>
        {t("stats.median")
          .replace("{score}", String(data.median))
          .replace("{count}", String(data.count))}
      </figcaption>
      <ul className="visually-hidden">
        {data.buckets.map((bucket) => (
          <li key={bucket.from}>
            {bucket.from}–{bucket.from + 19}: {bucket.count}
          </li>
        ))}
      </ul>
    </figure>
  );
}

/**
 * A cookie banner is not an audit — the comparison the buyer is actually
 * making, drawn as two ledgers with the seam between them.
 *
 * Every competitor in this category sells a banner, so the page argues the
 * one thing a banner cannot do rather than naming anybody: it records a
 * click, while this measures what happened before the click. Both columns are
 * limited to facts the product can show in a dossier — the left column is not
 * a straw man, it is what a consent tool genuinely reports, and the last line
 * says the two are not rivals, because a page that has to insult the cheaper
 * option reads as the one with less to say.
 */
function BannerContrast({ t }: { t: T }) {
  return (
    <section aria-labelledby="contrast-heading" className="pl-contrast">
      <p className="pl-kicker">{t("landing.contrast.kicker")}</p>
      <h2 id="contrast-heading" className="pl-h2">
        {t("landing.contrast.heading")}
      </h2>
      <p className="pl-sub">{t("landing.contrast.body")}</p>

      <div className="pl-compare">
        <article className="pl-compare-card pl-compare-a">
          <h3>{t("landing.contrast.a.title")}</h3>
          <ul>
            {[0, 1, 2, 3].map((index) => (
              <li key={index}>
                <span className="pl-compare-dot" aria-hidden="true" />
                {t(`landing.contrast.a.${index}`)}
              </li>
            ))}
          </ul>
          <p className="pl-compare-foot">{t("landing.contrast.a.foot")}</p>
        </article>

        <span className="pl-compare-seam" aria-hidden="true">
          <b>≠</b>
        </span>

        <article className="pl-compare-card pl-compare-b">
          <h3>{t("landing.contrast.b.title")}</h3>
          <ul>
            {[0, 1, 2, 3].map((index) => (
              <li key={index}>
                <Check size={13} strokeWidth={2.6} aria-hidden="true" />
                {t(`landing.contrast.b.${index}`)}
              </li>
            ))}
          </ul>
          <p className="pl-compare-foot">{t("landing.contrast.b.foot")}</p>
        </article>
      </div>

      <p className="pl-contrast-note">{t("landing.contrast.note")}</p>
    </section>
  );
}

/* ── Questions ────────────────────────────────────────────────────────────
 *
 * Six answers to the six objections that actually stop a payment: a clean
 * result, legal weight, side effects on the site, data retention, the invoice,
 * and what happens when nothing arrives. Written as `<details>` rather than a
 * scripted accordion so they open with JavaScript disabled, and mirrored into
 * FAQPage markup so a search result can show them before the click.
 */
const FAQ_COUNT = 6;

function Faq({ t }: { t: T }) {
  const items = Array.from({ length: FAQ_COUNT }, (_, index) => ({
    q: t(`landing.faq.${index}.q`),
    a: t(`landing.faq.${index}.a`),
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  return (
    <section id="faq" aria-labelledby="faq-heading" className="pl-section">
      <h2 id="faq-heading" className="pl-h2">
        {t("landing.faq.heading")}
      </h2>
      <p className="pl-sub">{t("landing.faq.body")}</p>
      <div className="pl-faq">
        {items.map((item, index) => (
          <details key={item.q} className="pl-faq-item" open={index === 0}>
            <summary>
              <span>{item.q}</span>
              <ChevronDown size={17} aria-hidden />
            </summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: scriptJson(jsonLd) }}
      />
    </section>
  );
}

/* ── Two small chrome pieces ───────────────────────────────────────────────
 *
 * A hairline that says how far down a long page the reader is, and a bar that
 * keeps the price and the button within thumb reach once the hero has scrolled
 * away. Both are decorative or duplicated: the progress hairline is
 * `aria-hidden`, and the sticky bar repeats a control that exists in the nav
 * and beside the form — so it is hidden from assistive tech rather than
 * announced three times.
 */
function ReadingProgress() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const read = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(
        height > 0 ? Math.min(1, Math.max(0, window.scrollY / height)) : 0,
      );
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, []);

  return (
    <div className="pl-progress" aria-hidden="true">
      <span style={{ transform: `scaleX(${progress.toFixed(4)})` }} />
    </div>
  );
}

function StickyCta({ t, plan }: { t: T; plan: PlanId }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const read = () => {
      const order = document.getElementById("order")?.getBoundingClientRect();
      const orderInView = order
        ? order.top < window.innerHeight * 0.85 && order.bottom > 0
        : false;
      setVisible(window.scrollY > 520 && !orderInView);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, []);

  return (
    <div className={`pl-sticky${visible ? " is-on" : ""}`} aria-hidden="true">
      <span className="pl-sticky-price">{priceOf(plan)}</span>
      {/* The bar quotes the pack the form is selling, so a reader who chose
          ten credits does not see the one-credit price beside the button. */}
      <a href="#order" className="pl-cta" tabIndex={visible ? 0 : -1}>
        {t("landing.hero.cta")}
        <ArrowRight size={16} aria-hidden />
      </a>
    </div>
  );
}

export function Landing() {
  /* Stripe sends the customer back here after paying. Read once on mount:
     this is a redirect target, not a control. */
  const [ordered] = useState(() =>
    new URLSearchParams(window.location.search).has("ordered"),
  );
  const { locale, t } = useT();
  const [lightbox, setLightbox] = useState<number | null>(null);
  /* Which credit pack the order form is selling. Chosen in the price list and
     read by the form, both of which live on this page — the state belongs here,
     or the two would each hold half of the answer. */
  const [plan, setPlan] = useState<PlanId>("credit1");

  /* The hero scene turns with the pointer — about ten degrees, no more. The
     page has already made its argument by the time a reader moves the mouse;
     this is the object in their hand, not a game.

     Three things it deliberately does not do: it does not run when the reader
     asked for reduced motion, it does not run on a coarse pointer where there
     is no hover to follow, and it does not animate on a timer — every degree
     is the reader's own movement. A scene that drifts on its own competes
     with the sentence beside it. */
  const scene = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = scene.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;

    const onMove = (event: PointerEvent) => {
      const rect = node.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      node.style.setProperty("--ry", `${(x * 13).toFixed(2)}deg`);
      node.style.setProperty("--rx", `${(-y * 9).toFixed(2)}deg`);
    };
    const onLeave = () => {
      node.style.setProperty("--ry", "0deg");
      node.style.setProperty("--rx", "0deg");
    };

    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerleave", onLeave);
    return () => {
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  /* Built at render, not at module load: the three claims are language
     dependent, and a module-level constant would be evaluated once — in
     whatever language happened to be current at import — and then never
     follow the switcher. */
  const proof: ReadonlyArray<{ value: string; label: string; hue: number }> = [
    {
      value: t("landing.proof.0.value"),
      label: t("landing.proof.0.label"),
      hue: 0,
    },
    { value: PRICE, label: t("landing.proof.1.label"), hue: 2 },
    {
      value: String(TOTAL_FRAMEWORKS),
      label: t("landing.proof.2.label"),
      hue: 1,
    },
  ];

  /*
   * The funnel, counted at two points and nowhere else: the page opened, and
   * the order form reached. No cookie, no identifier, no address — so these are
   * counts rather than a journey, which is the most this page may collect
   * while it argues that its customers should collect less.
   */
  useEffect(() => {
    count("landing.view");
    const order = document.getElementById("order");
    if (!order || typeof IntersectionObserver === "undefined") return;
    let counted = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (counted || !entries.some((entry) => entry.isIntersecting)) return;
        counted = true;
        count("order.view");
        observer.disconnect();
      },
      { threshold: 0.15 },
    );
    observer.observe(order);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="landing pl">
      <ReadingProgress />
      {/* One dark room for the pitch, the reader's own palette for the
          document. The stage is dark in both appearances on purpose: glass,
          depth and a single light source need a floor to sit on, and a white
          hero could only fake them with shadows. */}
      {/* The bar lives outside the stage on purpose: inside it, `position:
          sticky` ends where the dark room ends, and the one control that
          starts an order scrolls away after the first screen. Out here it
          rides the whole document, dark against the light pages below it. */}
      <header className="pl-nav">
        <a href={SELF} className="pl-mark">
          AuditForWhat<span aria-hidden="true">*</span>
        </a>

        {/* The section links are the page's table of contents, and a phone needs
              them as much as a desktop does: below the desktop breakpoint the
              bar wraps and they take a row of their own rather than vanishing.
              The name says what the list is, not what its first item is. */}
        <nav className="pl-nav-links" aria-label={t("rail.contents")}>
          <a href="#how">{t("landing.nav.how")}</a>
          <a href="#instruments">{t("landing.nav.instruments")}</a>
          <a href="#evidence">{t("landing.nav.evidence")}</a>
        </nav>

        <div className="pl-nav-tools">
          <ThemeToggle t={t} tone="page" />
          <a href="#order" className="pl-nav-cta">
            {t("landing.hero.cta")}
            <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>
      </header>

      <main>
        <div className="pl-stage">
          <section className="pl-hero">
            <div>
              <span className="pl-eyebrow">
                <i aria-hidden="true" />
                {PRICE}
                <span aria-hidden="true">·</span>
                {t("landing.proof.0.value")}
              </span>

              <h1 className="pl-h1">{t("landing.hero.title")}</h1>
              <p className="pl-lede">{t("landing.hero.lede")}</p>

              {/* One call to action that costs nothing and one that shows the
                product. The anchor walks the reader to the form rather than
                charging them at the door. */}
              <div className="pl-actions">
                <a href="#order" className="pl-cta">
                  {t("landing.hero.cta")}
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <a
                  href={DEMO_URL}
                  className="pl-ghost"
                  onClick={() => count("demo.click")}
                >
                  {t("landing.live.demo")}
                </a>
              </div>
              <p className="pl-fineprint">{t("landing.pay.note")}</p>

              {/* What the price buys, four confirmations deep, before the reader
                has to scroll for any of it. */}
              <ul className="pl-chips">
                {CHIP_ICONS.map((ChipIcon, index) => (
                  <li key={index} className="pl-chip">
                    <ChipIcon size={13} strokeWidth={1.7} aria-hidden="true" />
                    {t(`landing.chip.${index}`).replace(
                      "{count}",
                      String(TOTAL_FRAMEWORKS),
                    )}
                  </li>
                ))}
              </ul>

              <ul className="pl-stats">
                {proof.map((item) => (
                  <li key={item.label} className="pl-stat">
                    <b>{item.value}</b>
                    <span>{item.label}</span>
                    <span
                      aria-hidden="true"
                      style={{
                        display: "block",
                        width: 26,
                        height: 2,
                        marginTop: 10,
                        borderRadius: 2,
                        background: hueAt(item.hue).rail,
                      }}
                    />
                  </li>
                ))}
              </ul>
            </div>

            {/* A picture of the dossier the page is selling: the sheet in front,
              the ledger pages behind it, the seal lifted off the surface. The
              numbers on it are the recorded example.com audit's, so the mock
              and the demo linked above are the same document. */}
            <div className="pl-scene" ref={scene} aria-hidden="true">
              <div className="pl-scene-inner">
                <div className="pl-float">
                  <div className="pl-floor" />

                  {[3, 2, 1].map((depth) => (
                    <div
                      key={depth}
                      className="pl-plane"
                      style={{ "--i": depth } as CSSProperties}
                    />
                  ))}

                  <article className="pl-dossier">
                    <div className="pl-doc-head">
                      <span>audit · example.com</span>
                      <span>17 Oct 2026</span>
                    </div>

                    <div className="pl-doc-score">
                      <b>47</b>
                      <small>/ 100</small>
                    </div>
                    <span className="pl-doc-verdict">{t("verdict.fail")}</span>

                    <div className="pl-doc-rows">
                      {DELIVER_ROWS.map((row) => (
                        <div key={row.find} className="pl-doc-row">
                          <i style={{ background: row.rail }} />
                          <span>{t(`landing.deliver.find.${row.find}`)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pl-doc-foot">
                      <span>9 entries · sealed</span>
                      <span>b69f…3a</span>
                    </div>

                    <span className="pl-sheen" />
                  </article>

                  <div className="pl-hostchip">
                    <b>DE</b>
                    <span>AS24940 · HETZNER</span>
                  </div>

                  <div className="pl-seal">
                    <ShieldCheck size={13} aria-hidden="true" />
                    HMAC-SHA-256
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="pl-codes" aria-hidden="true">
            {FRAMEWORK_CODES.map((code) => (
              <span key={code}>{code}</span>
            ))}
          </div>
        </div>

        <div className="pl-main">
          {/* The launch film, first under the hero: the two-minute picture of
            the product, on its own dark stage. Only the poster loads until a
            reader presses play; nothing here autoplays. */}
          <section
            id="launch-film"
            aria-labelledby="launch-film-heading"
            className="pl-section pl-film-section"
          >
            <p className="pl-kicker">{t("landing.launch.kicker")}</p>
            <h2 id="launch-film-heading" className="pl-h2">
              {t("landing.launch.heading")}
            </h2>
            <p className="pl-sub">{t("landing.launch.body")}</p>
            <LaunchFilm t={t} />
          </section>

          {/* A trailer before the diagram: the same audit told as a picture
            rather than as a layout. It is drawn on a canvas, so it costs no
            bytes of its own and becomes still frames when motion is
            unwelcome — the sentence under it carries the claim either way. */}
          <section
            id="trailer"
            aria-labelledby="trailer-heading"
            className="pl-section pl-pixel-section"
          >
            <p className="pl-kicker">{t("landing.pixel.kicker")}</p>
            <h2 id="trailer-heading" className="pl-h2">
              {t("landing.pixel.heading")}
            </h2>
            <p className="pl-sub">{t("landing.pixel.body")}</p>
            <PixelTrailer t={t} />
          </section>

          {/* Before the money and before the method: the whole machine, played
            back in six scenes. A reader who has read the headline knows what
            the audit finds; this is the first place the page shows how. */}
          <section
            id="film"
            aria-labelledby="film-heading"
            className="pl-section pl-film-section"
          >
            <p className="pl-kicker">{t("landing.film.kicker")}</p>
            <h2 id="film-heading" className="pl-h2">
              {t("landing.film.heading")}
            </h2>
            <p className="pl-sub">{t("landing.film.body")}</p>
            <SystemFilm t={t} />
          </section>

          <section
            id="order"
            aria-labelledby="order-heading"
            className="pl-order"
          >
            <h2 id="order-heading" className="visually-hidden">
              {t("landing.order.heading")}
            </h2>
            {ordered ? (
              <Confirmation t={t} />
            ) : (
              <OrderForm t={t} plan={plan} locale={locale} onChoose={setPlan} />
            )}
            {/* Beside the form rather than below the whole page: a buyer who
              already has credits is the reader the pack above does not serve,
              and the two belong in one place. The credit panel and the
              dossier it pays for share this column, so the preview follows
              the panel instead of being pushed down by the taller form. */}
            <div className="pl-order-side">
              <CreditAccess t={t} />
              <div className="pl-frame">
                <ReportPreview t={t} />
              </div>
            </div>
          </section>

          {/* Before the money: the same engine, one request, three findings. The
            order form above is what a decided reader uses; this is for the one
            who is not decided yet, and it costs them nothing but a hostname. */}
          <section
            id="check"
            aria-labelledby="check-heading"
            className="pl-section pl-check-section"
          >
            <p className="pl-kicker">{t("precheck.kicker")}</p>
            <h2 id="check-heading" className="pl-h2">
              {t("precheck.heading")}
            </h2>
            <p className="pl-sub">{t("precheck.body")}</p>
            <div className="pl-panel pl-check-panel">
              <Precheck t={t} locale={locale} />
            </div>
            <ScoreStrip t={t} />
          </section>

          <Pricing
            t={t}
            plan={plan}
            onChoose={(next) => {
              setPlan(next);
              // The form is above the price list, so a choice that only changed
              // a word out of sight would look like a button that did nothing.
              document
                .getElementById("order")
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />

          <CaseStudies t={t} />

          {/* Directly under the dossiers this engine produced for clients: the
            same measurement, applied to sites the reader already visits. */}
          <GlobalTop10 t={t} />

          <section
            id="how"
            aria-labelledby="steps-heading"
            className="pl-section"
          >
            <p className="pl-kicker" aria-hidden="true">
              01
            </p>
            <h2 id="steps-heading" className="pl-h2">
              {t("landing.steps.heading")}
            </h2>

            <ol className="pl-steps">
              {Array.from({ length: STEP_COUNT }, (_, index) => {
                const stepHue = hueAt(index);
                const StepIcon = STEP_ICONS[index] ?? CreditCard;
                return (
                  <li key={index} className="pl-step">
                    <span aria-hidden="true" className="pl-step-no">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span
                      aria-hidden="true"
                      className="pl-step-icon"
                      style={{ "--hue": stepHue.rail } as CSSProperties}
                    >
                      <StepIcon size={19} strokeWidth={1.8} />
                    </span>
                    <h3>{t(`landing.step.${index}.title`)}</h3>
                    <p>{t(`landing.step.${index}.body`)}</p>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* The inspection, drawn: headers as sent, page as seen, five
            measurement points numbered to the legend below. The pipeline
            claims the site is examined; this is what examination means. */}
          <section aria-labelledby="anat-heading" className="pl-section">
            <p className="pl-kicker" aria-hidden="true">
              02
            </p>
            <h2 id="anat-heading" className="pl-h2">
              {t("landing.anat.heading")}
            </h2>
            <p className="pl-sub">{t("landing.anat.body")}</p>
            <div className="pl-panel">
              <InspectionPicture t={t} />
            </div>
          </section>

          <BannerContrast t={t} />

          <section
            id="instruments"
            aria-labelledby="instruments-heading"
            className="pl-section"
          >
            <p className="pl-kicker" aria-hidden="true">
              03
            </p>
            <h2 id="instruments-heading" className="pl-h2">
              {t("landing.examines.heading")}
            </h2>
            <p className="pl-sub">
              {t("landing.examines.body").replace(
                "{count}",
                String(TOTAL_FRAMEWORKS),
              )}
            </p>

            {/* The gating, drawn: target → resolved hosting → the instruments
              that bind because of it, and the ones that do not bound in
              dashed, struck-through lines. aria-hidden because it is a picture
              of the sentence above it and a rehearsal of the register below. */}
            <div className="landing-jur" aria-hidden="true">
              <span className="landing-jur-target">
                <Globe size={16} strokeWidth={1.8} />
                example.com
              </span>
              <span className="landing-jur-wire" />
              <div className="landing-jur-gates">
                <span className="landing-jur-host">
                  <b>DE</b>
                  <small>AS24940 · HETZNER · EU</small>
                </span>
                <span className="landing-jur-chips">
                  {JURIS_BINDING.map((codeIndex) => (
                    <span
                      key={codeIndex}
                      className="landing-jur-chip"
                      style={
                        { "--hue": hueAt(codeIndex).rail } as CSSProperties
                      }
                    >
                      {FRAMEWORK_CODES[codeIndex] ?? ""}
                    </span>
                  ))}
                  {JURIS_EXCLUDED.map((codeIndex) => (
                    <span
                      key={codeIndex}
                      className="landing-jur-chip landing-jur-chip-off"
                    >
                      {FRAMEWORK_CODES[codeIndex] ?? ""}
                    </span>
                  ))}
                </span>
              </div>
            </div>
            <p className="pl-sub" style={{ fontSize: 12.5 }}>
              {t("landing.juris.foot")}{" "}
              <code className="landing-jur-exclusion">
                {t("landing.juris.exclusion")}
              </code>
            </p>

            {/* Still a description list, restyled as a register: the short code
              carries the hue, and hairlines do the separating. The code is
              generated content — decorative only — so the term beside it is
              the single thing read aloud. */}
            <div className="pl-panel">
              <dl style={{ margin: 0, display: "grid", gap: 0 }}>
                {Array.from({ length: FRAMEWORK_COUNT }, (_, index) => {
                  const frameworkHue = hueAt(index);
                  return (
                    <div
                      key={index}
                      className="landing-reg-row"
                      style={
                        {
                          "--code": `"${FRAMEWORK_CODES[index] ?? ""}"`,
                          "--hue": frameworkHue.rail,
                        } as CSSProperties
                      }
                    >
                      <dt>{t(`landing.fw.${index}.name`)}</dt>
                      <dd>{t(`landing.fw.${index}.note`)}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          </section>

          {/* The register above lists the instruments; this is the same claim
            made personal — two signals in, the binding circle out, with the
            difference between a pre-assessment and a measurement stated next
            to the result rather than in a footnote. */}
          <section aria-labelledby="tool-heading" className="pl-section">
            <p className="pl-kicker" aria-hidden="true">
              04
            </p>
            <h2 id="tool-heading" className="pl-h2">
              {t("tool.title")}
            </h2>
            <p className="pl-sub">{t("tool.body")}</p>
            <div className="pl-tool">
              <BindingTool t={t} />
            </div>
          </section>

          {/* One row of the report, before the bundle: what a finding is, named
            part by part, so the delivery section below has a unit the reader
            already knows. */}
          <section aria-labelledby="finding-heading" className="pl-section">
            <p className="pl-kicker" aria-hidden="true">
              05
            </p>
            <h2 id="finding-heading" className="pl-h2">
              {t("landing.finding.heading")}
            </h2>
            <p className="pl-sub">{t("landing.finding.body")}</p>
            <div className="pl-panel">
              <FindingCard t={t} />
            </div>
          </section>

          {/* What arrives, drawn: the sheets are a picture of the dossier the
            footer promises, and the five documents beside it are the same
            list the footer names. The verdict hues appear here — inside a
            miniature of the report — which is the one place on this page where
            they mean something rather than decorate. */}
          <section
            id="deliver"
            aria-labelledby="deliver-heading"
            className="pl-section pl-deliver"
          >
            <div className="pl-stack" aria-hidden="true">
              <div className="pl-stack-inner">
                <div className="pl-sheet pl-sheet-3" />
                <div className="pl-sheet pl-sheet-2" />
                <div className="pl-sheet pl-sheet-1">
                  <div
                    className="pl-doc-head"
                    style={{ color: "var(--color-ink-3)" }}
                  >
                    <span>dossier · example.com</span>
                    <span>{t("landing.deliver.badge")}</span>
                  </div>

                  <div className="pl-doc-score" style={{ marginTop: 16 }}>
                    <svg
                      viewBox="0 0 60 60"
                      width="54"
                      height="54"
                      aria-hidden="true"
                    >
                      <circle
                        cx="30"
                        cy="30"
                        r="24"
                        fill="none"
                        stroke="var(--color-line-soft)"
                        strokeWidth="7"
                      />
                      <circle
                        cx="30"
                        cy="30"
                        r="24"
                        fill="none"
                        stroke="var(--color-vivid-red)"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray="72 151"
                        transform="rotate(-90 30 30)"
                      />
                      <text
                        x="30"
                        y="31"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="17"
                        fontWeight="700"
                        fill="var(--color-ink)"
                      >
                        48
                      </text>
                    </svg>
                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "var(--color-ink)",
                        }}
                      >
                        {t("landing.deliver.score").replace("{score}", "48")}
                      </div>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: "var(--color-ink-3)",
                          marginTop: 2,
                        }}
                      >
                        {t("landing.deliver.ledger")}
                      </div>
                    </div>
                  </div>

                  <div className="pl-doc-rows" style={{ marginTop: 16 }}>
                    {DELIVER_ROWS.map((row) => (
                      <div
                        key={row.find}
                        className="pl-doc-row"
                        style={{ color: "var(--color-ink-2)", fontSize: 11.5 }}
                      >
                        <i style={{ background: row.rail }} />
                        <span>
                          <b style={{ color: "var(--color-ink)" }}>
                            {t(row.sev)}
                          </b>
                          {" — "}
                          {t(`landing.deliver.find.${row.find}`)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div>
              <p className="pl-kicker">
                <span aria-hidden="true">06 · </span>
                {t("landing.deliver.kicker")}
              </p>
              <h2 id="deliver-heading" className="pl-h2">
                {t("landing.deliver.heading")}
              </h2>
              <p className="pl-sub">{t("landing.deliver.body")}</p>

              <ul className="landing-doclist">
                {Array.from({ length: DELIVER_DOCS }, (_, index) => (
                  <li key={index}>
                    <FileText size={15} strokeWidth={1.8} aria-hidden="true" />
                    {t(`landing.deliver.doc.${index}`)}
                  </li>
                ))}
              </ul>

              <div className="landing-timeline" aria-hidden="true">
                {[0, 1, 2, 3].map((index) => (
                  <Fragment key={index}>
                    {index > 0 ? (
                      <span className="landing-timeline-seg" />
                    ) : null}
                    <span className="landing-timeline-node">
                      <span
                        className={
                          index === 1 || index === 2
                            ? "landing-timeline-dot landing-timeline-dot-hollow"
                            : "landing-timeline-dot"
                        }
                      />
                      <span>{t(`landing.deliver.tl.${index}`)}</span>
                    </span>
                  </Fragment>
                ))}
              </div>
            </div>
          </section>

          {/* The dossier, photographed: three screens the engine produced for
            example.com — the verdict, the territoriality reasoning, the
            finding rows — because a page claiming what the report contains
            should show the report rather than describe it. */}
          <section aria-labelledby="shots-heading" className="pl-section">
            <p className="pl-kicker" aria-hidden="true">
              07
            </p>
            <h2 id="shots-heading" className="pl-h2">
              {t("landing.shots.heading")}
            </h2>
            <p className="pl-sub">{t("landing.shots.body")}</p>

            <div className="pl-shots">
              {SHOTS.map((shot, index) => (
                <figure key={shot.file} className="pl-shot">
                  <button
                    type="button"
                    onClick={() => setLightbox(index)}
                    aria-label={t("landing.lightbox.expand")}
                    title={t("landing.lightbox.expand")}
                  >
                    <img
                      src={`${BASE}shots/${shot.file}`}
                      alt={t(shot.alt)}
                      width={shot.width}
                      height={shot.height}
                      loading="lazy"
                      decoding="async"
                    />
                  </button>
                  <figcaption>{t(shot.caption)}</figcaption>
                </figure>
              ))}
            </div>
          </section>

          {lightbox !== null && (
            <Lightbox
              index={lightbox}
              onClose={() => setLightbox(null)}
              t={t}
            />
          )}

          {/* The trust claim, drawn: the chain the evidence section prints —
            four links plus the ledger — then the one sentence that hands the
            verification to the reader. */}
          <section
            id="evidence"
            aria-labelledby="chain-heading"
            className="pl-section"
          >
            <p className="pl-kicker" aria-hidden="true">
              08
            </p>
            <h2 id="chain-heading" className="pl-h2">
              {t("landing.chain.heading")}
            </h2>
            <p className="pl-sub">{t("landing.chain.body")}</p>
            <div className="pl-panel">
              <SealChain t={t} />
            </div>
          </section>

          {/* No amber, no rail: the caution is the copy's job. Colour on this
            page is spent on verdicts inside the report and on the instrument
            codes above — a decorative warning hue would cheapen both. */}
          <section aria-labelledby="limits-heading" className="pl-section">
            <p className="pl-kicker" aria-hidden="true">
              09
            </p>
            <h2 id="limits-heading" className="pl-h2">
              {t("landing.limits.heading")}
            </h2>
            <p className="pl-sub">{t("landing.limits.body")}</p>

            <ul className="pl-limits">
              {Array.from({ length: LIMIT_COUNT }, (_, index) => (
                <li key={index}>{t(`landing.limit.${index}`)}</li>
              ))}
            </ul>

            <p
              style={{
                marginTop: INSET,
                maxWidth: "66ch",
                fontSize: BODY,
                fontWeight: 600,
                lineHeight: 1.5,
              }}
            >
              {t("landing.limits.evidence")}
            </p>
            <p className="pl-sub">
              {t("landing.limits.claim")}{" "}
              <a
                href={DEMO_URL}
                style={{ color: "var(--color-accent-ink)" }}
                onClick={() => count("demo.click")}
              >
                {t("landing.limits.read")}
              </a>
              .
            </p>
          </section>

          <Faq t={t} />
        </div>
      </main>

      <footer className="pl-footer">
        <div className="pl-footer-in">
          <div className="pl-footer-top">
            <div className="pl-footer-brand">
              <div className="pl-footer-mark">
                AuditForWhat<span aria-hidden="true">*</span>
              </div>
              <p className="pl-footer-note">{t("landing.footer.note")}</p>
              <p className="pl-footer-badge">
                <ShieldCheck size={13} aria-hidden />
                {t("landing.footer.status")}
              </p>
            </div>

            {/* Three columns rather than one dense row: the footer is the part
                of the page a returning reader comes back to, and a reader who
                knows what they want should not have to read six links in a line
                to find the one they came for. */}
            <nav
              className="pl-footer-cols"
              aria-label={t("landing.footer.product")}
            >
              <div className="pl-footer-col">
                <p className="pl-footer-h">{t("landing.footer.product")}</p>
                <a href="#how">{t("landing.nav.how")}</a>
                <a href="#instruments">{t("landing.nav.instruments")}</a>
                <a href="#evidence">{t("landing.nav.evidence")}</a>
                <a href={`${BASE}demo/`}>{t("landing.live.demo")}</a>
              </div>
              <div className="pl-footer-col">
                <p className="pl-footer-h">
                  {t("landing.footer.legalHeading")}
                </p>
                <a href={`${BASE}legal/`}>{t("legal.imprint")}</a>
                <a href={`${BASE}legal/#terms`}>{t("legal.terms")}</a>
                <a href={`${BASE}legal/#withdrawal`}>{t("legal.withdrawal")}</a>
                <a href={`${BASE}privacy/`}>{t("legal.privacy")}</a>
                <a href={`${BASE}accessibility/`}>{t("legal.accessibility")}</a>
                <a href={`${BASE}cookies/`}>{t("landing.footer.cookies")}</a>
                <a href={`${BASE}compliance/`}>
                  {t("landing.footer.compliance")}
                </a>
                <a href={`${BASE}privacy/#do-not-sell`}>
                  {t("landing.footer.optout")}
                </a>
              </div>
              <div className="pl-footer-col">
                <p className="pl-footer-h">{t("landing.footer.contact")}</p>
                <a className="pl-footer-mail" href={`mailto:${CONTACT_EMAIL}`}>
                  {CONTACT_EMAIL}
                </a>
                <a href={`${BASE}verify/`}>{t("legal.verify")}</a>
                <span className="pl-footer-price">
                  {t("landing.footer.price").replace("{price}", PRICE)}
                </span>
              </div>
            </nav>
          </div>

          <div className="pl-footer-base">
            <p>
              {t("landing.footer.rights").replace(
                "{year}",
                String(new Date().getFullYear()),
              )}
            </p>
            <p>{t("landing.footer.place")}</p>
          </div>
        </div>

        {/*
         * The legal line, and the one link that proves the product is not a
         * claim: the public verification page. It is deliberately here rather
         * than in the nav — a reader who needs an imprint scrolls to the
         * bottom, and a reader who wants to check somebody else's dossier is
         * exactly the reader who is already looking for it.
         *
         * `/verify/` is a client route with no file behind it on this host;
         * the 404 shell hands it back to the router (see public/404.html), so
         * the URL is written relative to the site rather than to this page.
         */}
      </footer>

      <StickyCta t={t} plan={plan} />
    </div>
  );
}
