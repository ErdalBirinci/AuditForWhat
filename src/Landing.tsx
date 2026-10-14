import { useEffect, useState, type FormEvent, type CSSProperties } from "react";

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
 */
const BASE = String(import.meta.env.BASE_URL);
const API_BASE = String(import.meta.env.VITE_API_BASE ?? "");

/** Frozen by `npm run sample`; the preview build serves it for any id. */
const SAMPLE_AUDIT_ID = "audit_b168f9a4-d84c-4c33-a663-7a41635eaafd";
const DEMO_URL = `${BASE}demo/?audit=${SAMPLE_AUDIT_ID}`;

const CONTACT_EMAIL = "erdalbirinci@gmail.com";
const PRICE = "29,99 €";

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

const HEADING: CSSProperties = { fontSize: H2, fontWeight: 600, margin: 0, letterSpacing: "-0.02em" };

const PARA: CSSProperties = { color: "var(--color-ink-2)", lineHeight: 1.5, fontSize: BODY };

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
const FALLBACK_HUE = HUES[0] ?? { rail: "var(--color-vivid-blue)", tint: "var(--color-tint-blue)" };
const hueAt = (index: number): { rail: string; tint: string } => HUES[index % HUES.length] ?? FALLBACK_HUE;

const FRAMEWORKS: ReadonlyArray<{ name: string; note: string }> = [
  {
    name: "GDPR and UK GDPR",
    note: "Consent, lawful basis, processor disclosure, retention and data-subject rights.",
  },
  {
    name: "ePrivacy and PECR",
    note: "Whether tracking technology is set before it has been consented to — the Planet49 question.",
  },
  {
    name: "European Accessibility Act",
    note: "EN 301 549 and WCAG 2.1 AA: semantics, names, focus order, live regions.",
  },
  {
    name: "Digital Services Act",
    note: "Dark patterns, recommender transparency, notice and action mechanisms.",
  },
  {
    name: "EU AI Act",
    note: "AI systems, chatbots and profiling — disclosure duties and prohibited practices.",
  },
  { name: "NIS 2", note: "Security measures and incident reporting for entities in scope." },
  { name: "German DDG § 5", note: "Impressum obligations for services available in Germany." },
  {
    name: "CCPA / CPRA",
    note: "California notice, opt-out and sensitive-data rules. The thresholds a page cannot reveal are stated as a limitation, never assumed away.",
  },
  { name: "LGPD", note: "Brazilian legal bases and data-subject rights." },
  {
    name: "APAC baseline",
    note: "Singapore PDPA, Thailand PDPA, Indonesia PDP Law and Japan APPI, gated on the same hosting evidence.",
  },
];

const STEPS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "You pay.",
    body: "The address and your email are attached to the payment itself, so an order cannot come apart from the person it belongs to.",
  },
  {
    title: "The crawl runs.",
    body: "A bounded crawl reads the public HTML, the response headers and DNS. Where a plain fetch is refused it re-reads the page in a browser, but nothing is clicked, typed or scrolled.",
  },
  {
    title: "Jurisdiction is settled first.",
    body: "Hosting IP, ASN and operator are resolved, and every instrument is gated on that country before a single finding is graded.",
  },
  {
    title: "The PDF arrives.",
    body: "Within two hours, at the address you gave. Five remediation documents are generated from your own findings.",
  },
];

const LIMITS: ReadonlyArray<string> = [
  "Anything behind a login. Anything that appears only after someone interacts — that is inferred from source, not observed.",
  "Colour contrast and target size need a rendered check. Markup alone cannot compute a colour.",
  "Document obligations — the Article 30 record, the DPIA, the transfer impact assessment, NIS 2 risk measures — are invisible from outside. They are reported as manual work, never as failures.",
  "Territoriality rests on hosting infrastructure. It is a strong default, not a substitute for your own establishment analysis.",
];

/** The three claims that answer the objections before they are raised. */
const PROOF: ReadonlyArray<{ value: string; label: string; hue: number }> = [
  { value: "2 hours", label: "From payment to PDF in your inbox.", hue: 1 },
  { value: PRICE, label: "One price, all taxes included.", hue: 0 },
  { value: "10", label: "Frameworks, each gated on your own hosting.", hue: 3 },
];

/** Accepts `example.com` or a full URL; returns an absolute URL or null. */
function normalizeSite(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname.includes(".")) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function validEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(raw.trim());
}

/**
 * A miniature of the thing being sold.
 *
 * It is drawn, not screenshotted, so it stays sharp and stays in the current
 * scheme. Everything in it is also text — the score, the verdict, each bar's
 * figure — because a product shot whose only content is colour would be the
 * one part of this page that fails the audit the page is selling.
 */
function ReportPreview() {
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

  return (
    <figure
      className="panel"
      style={{ margin: 0, padding: "clamp(18px, 3vw, 24px)", position: "relative", overflow: "hidden" }}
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
          <span style={{ fontSize: HINT, fontWeight: 600, color: "var(--color-ink-2)" }}>example.com</span>
          <span
            className="badge badge-fail"
            style={{ fontSize: HINT, padding: "3px 9px", borderRadius: 999 }}
          >
            Non-conforming
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: INSET }}>
          <svg viewBox="0 0 120 120" width="104" height="104" role="img" aria-label={`Overall score 48 out of 100`}>
            <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--color-surface-2)" strokeWidth="11" />
            <circle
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
              x="60"
              y="60"
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--color-ink)"
              style={{ fontSize: 34, fontWeight: 600, letterSpacing: "-0.03em" }}
            >
              {overall}
            </text>
          </svg>

          <div style={{ minWidth: 0, flex: 1 }}>
            <p style={{ ...PARA, margin: 0, fontSize: HINT }}>
              Overall score across the instruments your hosting makes binding.
            </p>
          </div>
        </div>

        <ul style={{ listStyle: "none", padding: 0, margin: `${INSET} 0 0`, display: "grid", gap: 9 }}>
          {rows.map((row) => (
            <li key={row.name} className="grid" style={{ gridTemplateColumns: "54px 1fr 30px", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: HINT, color: "var(--color-ink-2)" }}>{row.name}</span>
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
              <span className="tabular" style={{ fontSize: HINT, fontWeight: 600, textAlign: "right" }}>
                {row.score}
              </span>
            </li>
          ))}
        </ul>

        <figcaption style={{ ...RULE_TOP, marginTop: INSET, paddingTop: INSET, fontSize: HINT, lineHeight: 1.5, color: "var(--color-ink-2)" }}>
          A real finished dossier.{" "}
          <a href={DEMO_URL} style={{ color: "var(--color-accent-ink)", borderRadius: "var(--r-inner)" }}>
            Open the full report
          </a>
          .
        </figcaption>
      </div>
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
function Confirmation() {
  return (
    <div
      className="tint"
      role="status"
      style={{ "--tint": "var(--color-tint-green)", padding: `clamp(20px, 4vw, 28px)` } as CSSProperties}
    >
      <h2 style={HEADING}>Payment received.</h2>
      <p style={{ ...PARA, marginTop: MICRO }}>
        Your order is in. The audit runs against your public pages and the PDF reaches the address you gave within two
        hours. Nothing further is required from you.
      </p>
      <p style={{ ...PARA, marginTop: INSET, fontSize: HINT }}>
        If it has not arrived, check the spam folder first and then write to{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: "var(--color-accent-ink)" }}>
          {CONTACT_EMAIL}
        </a>
        , quoting the address you ordered with.
      </p>
      <p style={{ ...RULE_TOP, marginTop: INSET, paddingTop: INSET, fontSize: BODY }}>
        <a href={BASE} style={{ color: "var(--color-accent-ink)" }}>
          Order another audit
        </a>
      </p>
    </div>
  );
}

/** The order form. Its own component because the fields, their validation and
 *  the checkout call form one unit of state that nothing else reads. */
function OrderForm() {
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
    const siteProblem = nextSite
      ? null
      : "Enter a web address, for example example.com or https://example.com.";
    const emailProblem = validEmail(nextEmail) ? null : "Enter the address the report should go to.";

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

      const payload = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!response.ok || !payload?.url) {
        throw new Error(payload?.error ?? `The payment service answered ${response.status}.`);
      }

      window.location.assign(payload.url);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "The payment service could not be reached.");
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
          `Website: ${typedSite}\nReport to: ${email.trim()}\n\nI would like the €29,99 audit.`,
        )}`
      : `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Website audit")}`;

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate style={PANEL}>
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
          Website address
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
          Email for the report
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
          <div style={{ fontSize: HINT, color: "var(--color-ink-2)", marginTop: 2 }}>
            All taxes included. Two-hour delivery.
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
            boxShadow: "0 1px 2px rgb(16 24 40 / 0.12), 0 6px 16px -6px color-mix(in srgb, var(--color-accent) 55%, transparent)",
          }}
        >
          {sending ? "Opening secure checkout…" : `Pay ${PRICE} and start`}
        </button>
      </div>

      <p role="status" aria-live="polite" style={{ marginTop: INSET, fontSize: HINT, lineHeight: 1.5 }}>
        {failure ? (
          <>
            {failure} You can still order by{" "}
            <a href={fallbackHref} style={{ color: "var(--color-accent-ink)" }}>
              email
            </a>
            .
          </>
        ) : (
          "The audit reads your public pages only. Nothing is submitted, typed or signed into, and no account is created."
        )}
      </p>
    </form>
  );
}

export function Landing() {
  /* Stripe sends the customer back here after paying. Read once on mount:
     this is a redirect target, not a control. */
  const [ordered] = useState(() => new URLSearchParams(window.location.search).has("ordered"));

  /* Always light. This is a sales page and its palette is designed on white;
     following the system preference here would put the one page a prospective
     customer sees into whichever scheme they happen to have set. The attribute
     is removed again on unmount so the auditor keeps its own behaviour. */
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "light");
    return () => {
      if (previous === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", previous);
    };
  }, []);

  return (
    <div style={{ minHeight: "100dvh", backgroundColor: "var(--color-page)", color: "var(--color-ink)" }}>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: INSET,
          padding: `${INSET} clamp(20px, 5vw, 48px)`,
          maxWidth: "1040px",
          margin: "0 auto",
        }}
      >
        <a
          href={BASE}
          style={{
            color: "var(--color-ink)",
            textDecoration: "none",
            fontSize: HINT,
            fontWeight: 600,
            borderRadius: "var(--r-inner)",
          }}
        >
          Codeforwhat
        </a>
        <a
          href={DEMO_URL}
          style={{
            color: "var(--color-accent-ink)",
            textDecoration: "none",
            fontSize: HINT,
            fontWeight: 600,
            padding: "7px 14px",
            borderRadius: 999,
            background: "var(--color-tint-blue)",
            border: "1px solid color-mix(in srgb, var(--color-vivid-blue) 34%, var(--color-tint-blue))",
          }}
        >
          Live demo
        </a>
      </header>

      <main
        style={{
          padding: `0 clamp(20px, 5vw, 48px) clamp(64px, 10vw, 112px)`,
          maxWidth: "1040px",
          margin: "0 auto",
        }}
      >
        <section style={{ paddingTop: "clamp(40px, 8vw, 88px)" }}>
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
                Find out what a regulator would find on your website.
              </h1>
              <p style={{ ...PARA, ...MEASURE, marginTop: INSET, fontSize: "17px", lineHeight: 1.5 }}>
                Give us a URL. Two hours later a PDF arrives: where your site is actually served from, which privacy and
                accessibility laws that hosting makes apply to it, every third party it contacts, and a hash-chained
                ledger proving the findings were not edited afterwards.
              </p>
            </div>

            {/* The three claims that answer the objection before it is raised,
                each on its own tint so the row reads as three separate
                answers rather than as one sentence split into thirds. */}
            <ul
              className="landing-proof"
              style={{ listStyle: "none", padding: 0, margin: "clamp(24px, 3.5vw, 36px) 0 0" }}
            >
              {PROOF.map((item) => (
                <li
                  key={item.label}
                  className="tint"
                  style={{
                    "--tint": hueAt(item.hue).tint,
                    padding: "14px 16px",
                    borderLeft: `3px solid ${hueAt(item.hue).rail}`,
                    borderRadius: "12px",
                  } as CSSProperties}
                >
                  <div
                    className="tabular"
                    style={{ fontSize: "24px", fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.1 }}
                  >
                    {item.value}
                  </div>
                  <div style={{ fontSize: HINT, color: "var(--color-ink-2)", lineHeight: 1.45, marginTop: 3 }}>
                    {item.label}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          aria-labelledby="order-heading"
          className="landing-order"
          style={{ marginTop: "clamp(32px, 5vw, 48px)" }}
        >
          <h2 id="order-heading" className="visually-hidden">
            Order an audit
          </h2>
          {ordered ? <Confirmation /> : <OrderForm />}
          <ReportPreview />
        </section>

        <section aria-labelledby="steps-heading" style={SECTION}>
          <h2 id="steps-heading" style={HEADING}>
            How it works
          </h2>
          <ol style={{ listStyle: "none", padding: 0, margin: `${MICRO} 0 0`, ...MEASURE }}>
            {STEPS.map((step, index) => {
              /* A pale field inside a vivid ring: the vivid hue alone could
                 not carry a numeral at this size, and the numeral is the
                 only thing here that is not repeated in the prose. */
              const stepHue = hueAt(index);
              return (
                <li
                  key={step.title}
                  style={{
                    ...RULE_TOP,
                    display: "grid",
                    gridTemplateColumns: "34px 1fr",
                    gap: INSET,
                    padding: `${INSET} 0`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      display: "grid",
                      placeItems: "center",
                      width: 30,
                      height: 30,
                      borderRadius: 999,
                      background: stepHue.tint,
                      border: `2px solid ${stepHue.rail}`,
                      fontVariantNumeric: "tabular-nums",
                      color: "var(--color-ink)",
                      fontSize: HINT,
                      fontWeight: 600,
                    }}
                  >
                    {index + 1}
                  </span>
                  <div>
                    <h3 style={{ fontSize: BODY, fontWeight: 600, margin: 0 }}>{step.title}</h3>
                    <p style={{ ...PARA, margin: "0.3em 0 0" }}>{step.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="instruments-heading" style={SECTION}>
          <h2 id="instruments-heading" style={HEADING}>
            What it examines
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            Ten frameworks, applied only where the target&rsquo;s own hosting makes them binding. A service hosted in
            Germany is measured against the EU instruments and excludes CCPA — with the exclusion&rsquo;s trigger
            written down, because a framework nobody tested cannot be reported as inapplicable.
          </p>

          {/* Kept as a description list because that is what it is: a set of
              names with definitions. The tint and the rail carry which hue
              belongs to which row; nothing about the pairing means anything,
              which is exactly why only verdict-free hues are used for it. */}
          <dl style={{ ...MEASURE, margin: "clamp(20px, 3vw, 28px) 0 0", display: "grid", gap: 8 }}>
            {FRAMEWORKS.map((framework, index) => {
              const frameworkHue = hueAt(index);
              return (
                <div
                  key={framework.name}
                  className="tint"
                  style={{
                    "--tint": frameworkHue.tint,
                    padding: `${INSET}px ${INSET}px ${INSET}px 16px`,
                    borderLeft: `3px solid ${frameworkHue.rail}`,
                    borderRadius: 12,
                  } as CSSProperties}
                >
                  <dt style={{ fontSize: BODY, fontWeight: 600 }}>{framework.name}</dt>
                  <dd style={{ ...PARA, margin: "0.3em 0 0" }}>{framework.note}</dd>
                </div>
              );
            })}
          </dl>
        </section>

        {/* Amber, and amber only. This section is a caution, so it is the one
            place outside the report where the warning hue is allowed to
            decorate — the reader is being told to hold something back, and
            the colour says that before the heading does. */}
        <section
          aria-labelledby="limits-heading"
          className="tint"
          style={
            {
              ...SECTION,
              "--tint": "var(--color-tint-amber)",
              borderLeft: "3px solid var(--color-vivid-amber)",
              padding: `clamp(20px, 4vw, 30px)`,
              borderRadius: 14,
            } as CSSProperties
          }
        >
          <h2 id="limits-heading" style={HEADING}>
            What this audit cannot see
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            Stated here and in every dossier, because a tool that overstates its coverage is worse than one that states
            its limits.
          </p>

          <ul style={{ ...MEASURE, margin: `${MICRO} 0 0`, padding: 0, listStyle: "none" }}>
            {LIMITS.map((limit) => (
              <li key={limit} style={{ ...RULE_TOP, ...PARA, padding: `${INSET} 0`, color: "var(--color-ink-2)" }}>
                {limit}
              </li>
            ))}
          </ul>

          <p style={{ ...MEASURE, marginTop: INSET, fontSize: BODY, fontWeight: 600, lineHeight: 1.5 }}>
            An automated audit is evidence, not a legal opinion.
          </p>

          <p style={{ ...PARA, ...MEASURE, marginTop: MICRO }}>
            Every automated claim in the report carries the observation it rests on, so a qualified reviewer can confirm
            or reject it.{" "}
            <a href={DEMO_URL} style={{ color: "var(--color-accent-ink)", borderRadius: "var(--r-inner)" }}>
              Read a finished one — a full audit of example.com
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
          {PRICE} all taxes included. Two-hour delivery to the address you give. Questions before you order:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: "var(--color-accent-ink)", borderRadius: "var(--r-inner)" }}>
            {CONTACT_EMAIL}
          </a>
        </p>
        <p style={{ margin: `${MICRO} 0 0` }}>
          Codeforwhat. The audit reads public pages only and never submits a form, signs in, or types into a field.
        </p>
      </footer>
    </div>
  );
}
