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
   15px body at 1.5, a 12.5px hint, and the same -0.032em display tracking the
   app's own headings use. */
const DISPLAY = "clamp(34px, 5vw, 52px)";
const H2 = "20px";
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

const HEADING: CSSProperties = { fontSize: H2, fontWeight: 600, margin: 0 };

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
  color: "var(--color-accent-ink)",
};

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
 * What Stripe redirects to after a successful payment.
 *
 * The order is already in the operator's inbox by the time this renders, so
 * the page explains what happens next rather than offering the sales form a
 * second time to someone who has just completed it.
 */
function Confirmation() {
  return (
    <div style={PANEL} role="status">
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
          <div style={{ fontSize: H2, fontWeight: 600, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>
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
            color: "var(--color-accent-on)",
            border: 0,
            fontSize: BODY,
            fontWeight: 600,
            fontFamily: "inherit",
            cursor: sending ? "progress" : "pointer",
            opacity: sending ? 0.7 : 1,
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
            borderRadius: "var(--r-inner)",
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
        <section style={{ paddingTop: "clamp(40px, 8vw, 88px)", maxWidth: "min(780px, 100%)" }}>
          <h1
            style={{
              fontSize: DISPLAY,
              lineHeight: 1.08,
              letterSpacing: "-0.032em",
              fontWeight: 600,
              margin: 0,
            }}
          >
            Find out what a regulator would find on your website.
          </h1>
          <p style={{ ...PARA, ...MEASURE, marginTop: INSET, fontSize: "17px", lineHeight: 1.5 }}>
            Give us a URL. Two hours later a PDF arrives: where your site is actually served from, which privacy and
            accessibility laws that hosting makes apply to it, every third party it contacts, and a hash-chained ledger
            proving the findings were not edited afterwards.
          </p>
        </section>

        <section aria-labelledby="order-heading" style={{ marginTop: "clamp(32px, 5vw, 48px)", maxWidth: "520px" }}>
          <h2 id="order-heading" className="visually-hidden">
            Order an audit
          </h2>
          {ordered ? <Confirmation /> : <OrderForm />}
        </section>

        <section aria-labelledby="steps-heading" style={SECTION}>
          <h2 id="steps-heading" style={HEADING}>
            How it works
          </h2>
          <ol style={{ listStyle: "none", padding: 0, margin: `${MICRO} 0 0`, ...MEASURE }}>
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                style={{
                  ...RULE_TOP,
                  display: "grid",
                  gridTemplateColumns: "28px 1fr",
                  gap: INSET,
                  padding: `${INSET} 0`,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    fontVariantNumeric: "tabular-nums",
                    color: "var(--color-accent-ink)",
                    fontSize: BODY,
                    fontWeight: 600,
                    paddingTop: "0.1em",
                  }}
                >
                  {index + 1}
                </span>
                <div>
                  <h3 style={{ fontSize: BODY, fontWeight: 600, margin: 0 }}>{step.title}</h3>
                  <p style={{ ...PARA, margin: "0.3em 0 0" }}>{step.body}</p>
                </div>
              </li>
            ))}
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

          <dl style={{ ...MEASURE, margin: `${MICRO} 0 0` }}>
            {FRAMEWORKS.map((framework) => (
              <div key={framework.name} style={{ ...RULE_TOP, padding: `${INSET} 0` }}>
                <dt style={{ fontSize: BODY, fontWeight: 600 }}>{framework.name}</dt>
                <dd style={{ ...PARA, margin: "0.3em 0 0" }}>{framework.note}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="limits-heading" style={SECTION}>
          <h2 id="limits-heading" style={HEADING}>
            What this audit cannot see
          </h2>
          <p style={{ ...PARA, ...MEASURE, margin: `${MICRO} 0 0` }}>
            Stated here and in every dossier, because a tool that overstates its coverage is worse than one that states
            its limits.
          </p>

          <ul style={{ ...MEASURE, margin: `${MICRO} 0 0`, padding: 0, listStyle: "none" }}>
            {LIMITS.map((limit) => (
              <li key={limit} style={{ ...RULE_TOP, ...PARA, padding: `${INSET} 0` }}>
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
