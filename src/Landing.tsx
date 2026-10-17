import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type CSSProperties,
} from "react";
import { translate, type Locale, type T } from "./i18n";
import { FRAMEWORK_COUNT, SHOTS, TOTAL_FRAMEWORKS } from "./landingCounts";
import { summary } from "./api";
import { useLocale } from "./lib/useLocale";
import { LocalePicker, ThemeToggle } from "./components/Chrome";
import { normalizeSite, validEmail } from "./shared/url";
import { bindingPreview } from "./lib/binding-preview";
import type { Region } from "./types";
import { CreditCard, FileDown, FileText, Globe, Scale, X } from "lucide-react";

/* The sales page's typeface pair, self-hosted through @fontsource: the page
   that sells a local-first auditor must not fetch its own fonts from someone
   else's CDN. These rules are the only place the families are named, so the
   app entry never downloads the files. */
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import "@fontsource/sora/latin-600.css";
import "@fontsource/sora/latin-700.css";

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
 * The copy runs through the same four-language dictionary as the auditor.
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
const PRICE = "29,99 €";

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
const DISPLAY = "clamp(38px, 6vw, 68px)";
const H2 = "21px";
const BODY = "15px";
const HINT = "12.5px";

const MICRO = "6px";
const INSET = "14px";

/** 44px rather than the 24px WCAG 2.2 AA floor. These are a text input and a
 *  pay button — the two controls a person has to hit first time, on a phone. */
const TARGET = "44px";

/** Roughly 65 characters. Line length is what makes the copy readable; the
 *  page is 1040px wide so the headings have room, not so the paragraphs do. */
const MEASURE: CSSProperties = { maxWidth: "65ch" };

const SECTION: CSSProperties = { marginTop: "clamp(64px, 10vw, 112px)" };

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
  borderRadius: "var(--r-surface)",
  border: "1px solid var(--color-line-soft)",
  boxShadow: "var(--shadow-float)",
  padding: `clamp(20px, 4vw, 28px)`,
};

const LABEL: CSSProperties = {
  display: "block",
  fontSize: HINT,
  fontWeight: 600,
  color: "var(--color-ink)",
  marginBottom: MICRO,
};

const INPUT: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  minHeight: TARGET,
  borderRadius: "var(--r-control)",
  padding: `10px ${INSET}`,
  fontSize: BODY,
  fontFamily: "inherit",
  color: "var(--color-ink)",
  backgroundColor: "var(--color-surface)",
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
function useT(): { locale: Locale; t: T; setLocale: (next: Locale) => void } {
  const [locale, setLocale] = useLocale();
  return { locale, t: (key: string) => translate(locale, key), setLocale };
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
              <span style={{ fontSize: HINT, color: "var(--color-ink-2)" }}>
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
                style={{ fontSize: HINT, fontWeight: 600, textAlign: "right" }}
              >
                {row.score}
              </span>
            </li>
          ))}
        </ul>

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
function OrderForm({ t }: { t: T }) {
  const [site, setSite] = useState("");
  const [email, setEmail] = useState("");
  const [siteError, setSiteError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (sending) return;

    const nextSite = normalizeSite(site);
    const nextEmail = email.trim();
    const siteProblem = nextSite ? null : t("landing.pay.error.site");
    const emailProblem = validEmail(nextEmail)
      ? null
      : t("landing.pay.error.email");

    setSiteError(siteProblem);
    setEmailError(emailProblem);
    setFailure(null);
    if (siteProblem || emailProblem || !nextSite) return;

    setSending(true);
    try {
      const response = await fetch(`${API_BASE}/api/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site: nextSite, email: nextEmail }),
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
          `Website: ${typedSite}\nReport to: ${email.trim()}\n\nI would like the ${PRICE} audit.`,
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
        <label htmlFor="audit-email" style={LABEL}>
          {t("landing.pay.email")}
        </label>
        <input
          id="audit-email"
          name="email"
          type="email"
          autoComplete="email"
          spellCheck={false}
          placeholder="you@company.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (emailError) setEmailError(null);
          }}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "audit-email-error" : undefined}
          className="landing-field"
          style={INPUT}
        />
        {emailError ? (
          <p id="audit-email-error" style={ERROR_TEXT}>
            {emailError}
          </p>
        ) : null}
      </div>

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
          <div
            style={{
              fontSize: "26px",
              fontWeight: 600,
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {PRICE}
          </div>
          <div
            style={{
              fontSize: HINT,
              color: "var(--color-ink-2)",
              marginTop: 2,
            }}
          >
            {t("landing.pay.note")}
          </div>
        </div>

        <button
          type="submit"
          disabled={sending}
          aria-busy={sending || undefined}
          style={{
            minHeight: TARGET,
            padding: `0 ${INSET}`,
            borderRadius: "var(--r-control)",
            backgroundColor: "var(--color-accent)",
            backgroundImage: "var(--gradient-accent)",
            color: "var(--color-accent-on)",
            border: 0,
            fontSize: BODY,
            fontWeight: 600,
            fontFamily: "inherit",
            cursor: sending ? "progress" : "pointer",
            opacity: sending ? 0.7 : 1,
            boxShadow:
              "0 1px 2px rgb(16 24 40 / 0.12), 0 6px 16px -6px color-mix(in srgb, var(--color-accent) 55%, transparent)",
          }}
        >
          {sending
            ? t("landing.pay.busy")
            : t("landing.pay.button").replace("{price}", PRICE)}
        </button>
      </div>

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

export function Landing() {
  /* Stripe sends the customer back here after paying. Read once on mount:
     this is a redirect target, not a control. */
  const [ordered] = useState(() =>
    new URLSearchParams(window.location.search).has("ordered"),
  );
  const { locale, t, setLocale } = useT();

  /* The sales page wears the same appearance as the auditor: the reader's
     stored choice, or the system's when they have made none. It used to pin
     itself light here — "the palette is designed on white" — but the palette
     is written in the same tokens as the product, and a page that snapped
     back to white while the report beside it stayed dark read as two
     products stitched together rather than one. */
  const [lightbox, setLightbox] = useState<number | null>(null);

  /* Built at render, not at module load: the three claims are language
     dependent, and a module-level constant would be evaluated once — in
     whatever language happened to be current at import — and then never
     follow the switcher. */
  const proof: ReadonlyArray<{ value: string; label: string; hue: number }> = [
    {
      value: t("landing.proof.0.value"),
      label: t("landing.proof.0.label"),
      hue: 1,
    },
    { value: PRICE, label: t("landing.proof.1.label"), hue: 0 },
    {
      value: String(TOTAL_FRAMEWORKS),
      label: t("landing.proof.2.label"),
      hue: 3,
    },
  ];

  return (
    <div
      className="landing"
      style={{
        minHeight: "100dvh",
        backgroundColor: "var(--color-page)",
        color: "var(--color-ink)",
      }}
    >
      {/* The dark band the page opens on: header and hero share one stage so
          the headline, the claims and the demo all stand on the same
          light-streaked dark, and the document turns light exactly where the
          reading starts. */}
      <div className="landing-top">
        <div className="landing-streaks" aria-hidden="true" />

        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: INSET,
            padding: `0 clamp(20px, 5vw, 48px)`,
            minHeight: 64,
            maxWidth: "1040px",
            margin: "0 auto",
            flexWrap: "wrap",
          }}
        >
          <a href={SELF} className="landing-wordmark">
            Codeforwhat<span aria-hidden="true">*</span>
          </a>

          {/* Language before the demo link, because a reader who cannot read the
            page needs the switcher before they need anything else on it. The
            picker is the auditor's own, mounted on the page surface rather
            than the navigation pane. */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: INSET,
              flexWrap: "wrap",
            }}
          >
            <ThemeToggle t={t} tone="page" />
            <LocalePicker
              locale={locale}
              onChange={setLocale}
              t={t}
              tone="page"
            />
            <a href={DEMO_URL} className="landing-demo">
              {t("landing.live.demo")}
            </a>
          </div>
        </header>

        <section
          style={{
            padding: `clamp(40px, 7vw, 80px) clamp(20px, 5vw, 48px) clamp(56px, 9vw, 96px)`,
            maxWidth: "1040px",
            margin: "0 auto",
          }}
        >
          <div className="landing-hero">
            <div style={{ maxWidth: "min(880px, 100%)" }}>
              <h1
                style={{
                  fontSize: DISPLAY,
                  lineHeight: 1.04,
                  letterSpacing: "-0.035em",
                  fontWeight: 600,
                  margin: 0,
                }}
              >
                {t("landing.hero.title")}
              </h1>
              <p
                style={{
                  ...PARA,
                  ...MEASURE,
                  marginTop: INSET,
                  fontSize: "17px",
                  lineHeight: 1.5,
                }}
              >
                {t("landing.hero.lede")}
              </p>
              {/* One call to action on the whole page, and it is an anchor:
                  it does not charge anyone, it walks the reader to the form.
                  A hero that asks for money before the reader has decided to
                  read anything is a paywall on the pitch itself. */}
              <p style={{ margin: `${INSET}px 0 0` }}>
                <a href="#order" className="landing-cta">
                  {t("landing.hero.cta")}
                  <span
                    aria-hidden="true"
                    style={{ fontSize: 17, lineHeight: 1 }}
                  >
                    →
                  </span>
                </a>
              </p>
            </div>

            {/* The three claims that answer the objection before it is raised,
                each on its own tint so the row reads as three separate
                answers rather than as one sentence split into thirds. */}
            <ul
              className="landing-proof"
              style={{
                listStyle: "none",
                padding: 0,
                margin: "clamp(24px, 3.5vw, 36px) 0 0",
              }}
            >
              {proof.map((item) => (
                <li
                  key={item.label}
                  className="tint"
                  style={
                    {
                      "--tint": hueAt(item.hue).tint,
                      padding: "14px 16px",
                      borderLeft: `3px solid ${hueAt(item.hue).rail}`,
                      borderRadius: "12px",
                    } as CSSProperties
                  }
                >
                  <div
                    className="tabular"
                    style={{
                      fontSize: "24px",
                      fontWeight: 600,
                      letterSpacing: "-0.03em",
                      lineHeight: 1.1,
                    }}
                  >
                    {item.value}
                  </div>
                  <div
                    style={{
                      fontSize: HINT,
                      color: "var(--color-ink-2)",
                      lineHeight: 1.45,
                      marginTop: 3,
                    }}
                  >
                    {item.label}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <main
        style={{
          padding: `clamp(28px, 4vw, 44px) clamp(20px, 5vw, 48px) clamp(64px, 10vw, 112px)`,
          maxWidth: "1040px",
          margin: "0 auto",
        }}
      >
        <section
          id="order"
          aria-labelledby="order-heading"
          className="landing-order"
          style={{ marginTop: "clamp(32px, 5vw, 48px)" }}
        >
          <h2 id="order-heading" className="visually-hidden">
            {t("landing.order.heading")}
          </h2>
          {ordered ? <Confirmation t={t} /> : <OrderForm t={t} />}
          <ReportPreview t={t} />
        </section>

        <section aria-labelledby="steps-heading" style={SECTION}>
          <h2 id="steps-heading" style={HEADING}>
            {t("landing.steps.heading")}
          </h2>
          {/* One rail through four icon rings, not a stack of rows: this
              section's whole job is "in this order", and a rail says that in
              one glance where four numbered rows only listed it. The icon
              carries the hue and the claim; the mono number carries the
              sequence; the sentence carries the evidence. The rail is drawn
              behind the rings and turns vertical below the breakpoint. */}
          <ol className="landing-pipe">
            {Array.from({ length: STEP_COUNT }, (_, index) => {
              const stepHue = hueAt(index);
              const StepIcon = STEP_ICONS[index] ?? CreditCard;
              return (
                <li key={index} className="landing-pipe-node">
                  <span
                    aria-hidden="true"
                    className="landing-pipe-ring"
                    style={{ "--hue": stepHue.rail } as CSSProperties}
                  >
                    <StepIcon size={22} strokeWidth={1.8} />
                  </span>
                  <div className="landing-pipe-text">
                    <span aria-hidden="true" className="landing-pipe-no">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h3
                      style={{
                        fontSize: BODY,
                        fontWeight: 600,
                        margin: "2px 0 0",
                      }}
                    >
                      {t(`landing.step.${index}.title`)}
                    </h3>
                    <p style={{ ...PARA, fontSize: 13.5, margin: "4px 0 0" }}>
                      {t(`landing.step.${index}.body`)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* The inspection, drawn: the second step's four minutes as a
            picture — headers as sent, page as seen, five measurement
            points numbered to the legend below. The pipeline claims the
            site is examined; this is what examination means. */}
        <section aria-labelledby="anat-heading" style={SECTION}>
          <h2 id="anat-heading" style={HEADING}>
            {t("landing.anat.heading")}
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            {t("landing.anat.body")}
          </p>
          <InspectionPicture t={t} />
        </section>

        <section aria-labelledby="instruments-heading" style={SECTION}>
          <h2 id="instruments-heading" style={HEADING}>
            {t("landing.examines.heading")}
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            {t("landing.examines.body").replace(
              "{count}",
              String(TOTAL_FRAMEWORKS),
            )}
          </p>

          {/* The gating, drawn: the paragraph above, as a line. Target →
              resolved hosting → the instruments that bind because of it, and
              the ones that do not bound in dashed, struck-through lines.
              aria-hidden because it is a picture of the sentence above it and
              a rehearsal of the register below; both are real text. */}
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
                    style={{ "--hue": hueAt(codeIndex).rail } as CSSProperties}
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
          <p style={{ ...PARA, fontSize: HINT, margin: `${MICRO} 0 0` }}>
            {t("landing.juris.foot")}{" "}
            <code className="landing-jur-exclusion">
              {t("landing.juris.exclusion")}
            </code>
          </p>

          {/* Still a description list, restyled as a register: the pastel
              fills are gone, the short code carries the hue, and hairlines do
              the separating. The code is generated content — decorative only —
              so the term beside it is the single thing read aloud. */}
          <dl
            style={{
              ...MEASURE,
              margin: "clamp(20px, 3vw, 28px) 0 0",
              display: "grid",
              gap: 0,
            }}
          >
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
        </section>

        {/* The register above lists the instruments; this is the same claim
            made personal — two signals in, the binding circle out, with the
            difference between a pre-assessment and a measurement stated
            next to the result rather than in a footnote. */}
        <section aria-labelledby="tool-heading" style={SECTION}>
          <h2 id="tool-heading" style={HEADING}>
            {t("tool.title")}
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            {t("tool.body")}
          </p>
          <BindingTool t={t} />
        </section>

        {/* One row of the report, before the bundle: what a finding is,
            named part by part, so the delivery section below has a unit
            the reader already knows. */}
        <section aria-labelledby="finding-heading" style={SECTION}>
          <h2 id="finding-heading" style={HEADING}>
            {t("landing.finding.heading")}
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            {t("landing.finding.body")}
          </p>
          <FindingCard t={t} />
        </section>

        {/* What arrives, drawn: the stack is a picture of the dossier the
            footer promises, and the five documents beside it are the same
            list the footer names. The verdict hues appear here — inside a
            miniature of the report, which is the one place on this page
            where they mean something rather than decorate. */}
        <section aria-labelledby="deliver-heading" style={SECTION}>
          <div className="landing-deliver">
            <div className="landing-docstack" aria-hidden="true">
              <div className="landing-doc landing-doc-back2" />
              <div className="landing-doc landing-doc-back1" />
              <div className="landing-doc landing-doc-front">
                <span className="landing-doc-pdf">
                  {t("landing.deliver.badge")}
                </span>
                <div className="landing-doc-head">
                  <svg
                    viewBox="0 0 60 60"
                    width="52"
                    height="52"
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
                    <div style={{ fontSize: 12, fontWeight: 700 }}>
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
                {DELIVER_ROWS.map((row) => (
                  <div key={row.find} className="landing-doc-row">
                    <span
                      className="landing-doc-rail"
                      style={{ background: row.rail }}
                    />
                    <span>
                      <b>{t(row.sev)}</b> —{" "}
                      {t(`landing.deliver.find.${row.find}`)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="landing-deliver-kicker">
                {t("landing.deliver.kicker")}
              </p>
              <h2 id="deliver-heading" style={HEADING}>
                {t("landing.deliver.heading")}
              </h2>
              <p style={{ ...PARA, margin: `${MICRO} 0 0` }}>
                {t("landing.deliver.body")}
              </p>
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
          </div>
        </section>

        {/* The dossier, photographed: three screens the engine produced for
            example.com — the verdict, the territoriality reasoning, the
            finding rows — because a page claiming what the report contains
            should show the report rather than describe it. Colour follows
            the miniature's rule and nothing more: verdict hues appear inside
            an image of the report, nowhere in this page's own chrome. The
            files differ in format on purpose — the hero is gradients over a
            dark field, which PNG stores at a megabyte and JPEG at a third,
            while the two text crops stay PNG where lossless edges are worth
            the kilobytes. */}
        <section aria-labelledby="shots-heading" style={SECTION}>
          <h2 id="shots-heading" style={HEADING}>
            {t("landing.shots.heading")}
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            {t("landing.shots.body")}
          </p>
          <div
            style={{
              display: "grid",
              gap: "clamp(30px, 4vw, 44px)",
              marginTop: "clamp(24px, 3vw, 32px)",
            }}
          >
            {SHOTS.map((shot, index) => (
              <figure key={shot.file} style={{ margin: 0 }}>
                <button
                  type="button"
                  onClick={() => setLightbox(index)}
                  aria-label={t("landing.lightbox.expand")}
                  title={t("landing.lightbox.expand")}
                  style={{
                    display: "block",
                    width: "100%",
                    padding: 0,
                    border: 0,
                    background: "none",
                    borderRadius: "var(--r-surface)",
                    cursor: "zoom-in",
                  }}
                >
                  <img
                    src={`${BASE}shots/${shot.file}`}
                    alt={t(shot.alt)}
                    width={shot.width}
                    height={shot.height}
                    loading="lazy"
                    decoding="async"
                    style={{
                      display: "block",
                      boxSizing: "border-box",
                      width: "100%",
                      height: "auto",
                      borderRadius: "var(--r-surface)",
                      border: "1px solid var(--color-line-soft)",
                    }}
                  />
                </button>
                <figcaption
                  style={{
                    fontSize: HINT,
                    lineHeight: 1.5,
                    color: "var(--color-ink-2)",
                    marginTop: 10,
                  }}
                >
                  {t(shot.caption)}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {lightbox !== null && (
          <Lightbox index={lightbox} onClose={() => setLightbox(null)} t={t} />
        )}

        {/* The trust claim, drawn: the chain the evidence section prints —
            four links plus the ledger — then the one sentence that hands
            the verification to the reader. */}
        <section aria-labelledby="chain-heading" style={SECTION}>
          <h2 id="chain-heading" style={HEADING}>
            {t("landing.chain.heading")}
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            {t("landing.chain.body")}
          </p>
          <SealChain t={t} />
        </section>

        {/* No amber, no rail: the caution is the copy's job. Colour on this
            page is spent on verdicts inside the report and on the instrument
            codes above — a decorative warning hue would cheapen both, and a
            reader who skims past the heading would be trusting the colour
            over the sentence. The rows reuse the register's hairlines so
            limits and instruments read as the same kind of list: facts. */}
        <section aria-labelledby="limits-heading" style={SECTION}>
          <h2 id="limits-heading" style={HEADING}>
            {t("landing.limits.heading")}
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            {t("landing.limits.body")}
          </p>

          <ul
            style={{
              ...MEASURE,
              margin: `${MICRO} 0 0`,
              padding: 0,
              listStyle: "none",
              borderBottom: "1px solid var(--color-line)",
            }}
          >
            {Array.from({ length: LIMIT_COUNT }, (_, index) => (
              <li
                key={index}
                style={{
                  ...RULE_TOP,
                  padding: "15px 10px",
                  fontSize: 13.5,
                  lineHeight: 1.5,
                  color: "var(--color-ink-2)",
                }}
              >
                {t(`landing.limit.${index}`)}
              </li>
            ))}
          </ul>

          <p
            style={{
              ...MEASURE,
              marginTop: INSET,
              fontSize: BODY,
              fontWeight: 600,
              lineHeight: 1.5,
            }}
          >
            {t("landing.limits.evidence")}
          </p>

          <p style={{ ...PARA, ...MEASURE, marginTop: MICRO }}>
            {t("landing.limits.claim")}{" "}
            <a
              href={DEMO_URL}
              style={{
                color: "var(--color-accent-ink)",
                borderRadius: "var(--r-inner)",
              }}
            >
              {t("landing.limits.read")}
            </a>
            .
          </p>
        </section>
      </main>

      <footer
        style={{
          ...RULE_TOP,
          padding: `${INSET} clamp(20px, 5vw, 48px)`,
          maxWidth: "1040px",
          margin: "0 auto",
          fontSize: HINT,
          color: "var(--color-ink-2)",
          lineHeight: 1.6,
        }}
      >
        <p style={{ margin: 0 }}>
          {t("landing.footer.price").replace("{price}", PRICE)}{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            style={{
              color: "var(--color-accent-ink)",
              borderRadius: "var(--r-inner)",
            }}
          >
            {CONTACT_EMAIL}
          </a>
        </p>
        <p style={{ margin: `${MICRO} 0 0` }}>{t("landing.footer.note")}</p>
      </footer>
    </div>
  );
}
