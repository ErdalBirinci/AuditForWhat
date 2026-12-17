import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { T } from "../i18n";

/**
 * A plain-language glossary for the instruments and technical signals the
 * report names.
 *
 * The report is written for a data protection officer or a legal team, not
 * for a developer who already knows what Sec-GPC or EN 301 549 is. Each term
 * opens a short note in place, so a reader never has to leave the finding to
 * look up an acronym. The text is deliberately short and descriptive: it says
 * what the instrument or signal is, not what the audit concluded about it.
 */
interface GlossaryEntry {
  label: string;
  body: string;
}

export const GLOSSARY: Record<string, GlossaryEntry> = {
  gdpr: {
    label: "GDPR",
    body: "General Data Protection Regulation (EU) 2016/679: the EU law on processing personal data, including lawful basis, transparency and data subject rights.",
  },
  eprivacy: {
    label: "ePrivacy Directive",
    body: "Directive 2002/58/EC: EU rules on privacy in electronic communications. Article 5(3) requires consent before non-essential cookies or device access.",
  },
  planet49: {
    label: "Planet49 (C-673/17)",
    body: "Court of Justice ruling holding that consent must be given by an active choice: pre-ticked boxes and consent-by-default do not count.",
  },
  eaa: {
    label: "European Accessibility Act",
    body: "Directive (EU) 2019/882: accessibility requirements for products and services in the EU, with EN 301 549 as the technical standard.",
  },
  en301549: {
    label: "EN 301 549",
    body: "The European accessibility standard. Its web provisions build on WCAG, so a WCAG 2.1 AA failure is also a gap against this standard.",
  },
  wcag: {
    label: "WCAG 2.1 AA",
    body: "Web Content Accessibility Guidelines, level AA: contrast, keyboard access, labels, focus order and other criteria for accessible web pages.",
  },
  dsa: {
    label: "DSA",
    body: "Digital Services Act (EU) 2022/2065: duties for online services, including transparency and bans on manipulative interface design.",
  },
  dsa25: {
    label: "DSA Article 25",
    body: "Prohibits dark patterns on online platforms: interface choices that deceive or manipulate users, or impair their freedom of choice.",
  },
  aiact: {
    label: "EU AI Act",
    body: "Regulation (EU) 2024/1689: risk-based rules for artificial intelligence, including transparency duties for AI systems and generated content.",
  },
  nis2: {
    label: "NIS 2",
    body: "Directive (EU) 2022/2555: cybersecurity risk management and reporting duties for essential and important entities.",
  },
  ddg: {
    label: "DDG § 5",
    body: "German Digital Services Act: the imprint duty. A commercial site must make its provider's name, address and contact details easy to find.",
  },
  ccpa: {
    label: "CCPA/CPRA",
    body: "California Consumer Privacy Act as amended by the California Privacy Rights Act: notice, opt-out and deletion rights for California residents.",
  },
  secgpc: {
    label: "Sec-GPC",
    body: "Global Privacy Control: a browser signal that asks a site not to sell or share personal data. California requires sites to honour it.",
  },
  ukgdpr: {
    label: "UK GDPR",
    body: "The United Kingdom's data protection law, read with the Data Protection Act 2018. It mirrors the EU GDPR with UK-specific regulators.",
  },
  lgpd: {
    label: "LGPD",
    body: "Brazil's General Data Protection Law (Lei 13.709/2018): lawful basis, transparency and rights for personal data processing in Brazil.",
  },
  cra: {
    label: "Cyber Resilience Act",
    body: "Regulation (EU) 2024/2847: cybersecurity requirements for digital products, including vulnerability handling and support periods.",
  },
  ucpd: {
    label: "UCPD",
    body: "Unfair Commercial Practices Directive 2005/29/EC: bans misleading and aggressive commercial practices, with a list of practices unfair in all cases.",
  },
  pipeda: {
    label: "PIPEDA",
    body: "Canada's federal private-sector privacy law: consent, limited collection and access rights for personal information in commercial activity.",
  },
  fadp: {
    label: "Swiss FADP",
    body: "Switzerland's revised Federal Act on Data Protection: transparency, proportionality and data subject rights for Swiss-connected services.",
  },
  popia: {
    label: "POPIA",
    body: "South Africa's Protection of Personal Information Act: lawful processing, security safeguards and rights for data subjects.",
  },
  pipl: {
    label: "PIPL",
    body: "China's Personal Information Protection Law: consent, cross-border transfer and individual rights for personal information processing.",
  },
  coppa: {
    label: "COPPA",
    body: "US Children's Online Privacy Protection Act: parental consent before collecting personal data from children under 13.",
  },
  apac: {
    label: "APAC PDPA",
    body: "A baseline of Asia-Pacific data protection acts, including Singapore PDPA, Thailand PDPA, Indonesia PDP Law and Japan APPI.",
  },
};

/**
 * One glossary term. Falls back to plain text when the key is unknown, so a
 * framework added later is never hidden behind a missing dictionary entry.
 */
export function GlossaryTerm({
  id,
  t,
  children,
}: {
  id: string;
  t: T;
  children?: ReactNode;
}) {
  const entry = GLOSSARY[id];
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popId = useId();

  /* The note is fixed to the viewport rather than positioned inside the
     button: framework tiles live in panels that clip overflow, and a popover
     anchored inside a `truncate` cell was invisible in the one place it was
     most needed. It opens below the term, or above when there is more room
     there, and stays inside the viewport on a phone. */
  const place = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(320, window.innerWidth - 16);
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - width - 8),
    );
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    if (below >= 120 || below >= above) {
      setPosition({
        left,
        width,
        top: rect.bottom + 6,
        maxHeight: Math.max(100, below),
      });
    } else {
      setPosition({
        left,
        width,
        bottom: window.innerHeight - rect.top + 6,
        maxHeight: Math.max(100, above),
      });
    }
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent | TouchEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onViewport = () => setOpen(false);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onViewport, true);
    window.addEventListener("resize", onViewport);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onViewport, true);
      window.removeEventListener("resize", onViewport);
    };
  }, [open]);

  if (!entry) return <>{children ?? id}</>;

  return (
    <span
      ref={wrapRef}
      className="relative inline-flex max-w-full items-center align-baseline"
    >
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex items-center gap-1 rounded-[var(--r-inner)] text-left underline decoration-dotted decoration-ink-3/70 underline-offset-[3px] hover:decoration-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        aria-expanded={open}
        aria-controls={popId}
        aria-label={t("glossary.aria").replace("{term}", entry.label)}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (open) {
            setOpen(false);
            return;
          }
          place();
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        {children ?? entry.label}
        <span
          aria-hidden
          className="grid size-[13px] shrink-0 place-items-center rounded-full border border-line text-[9px] font-semibold leading-none text-ink-3"
        >
          ?
        </span>
      </button>
      {open && position && (
        <span
          id={popId}
          role="note"
          style={{
            position: "fixed",
            left: position.left,
            width: position.width,
            top: position.top,
            bottom: position.bottom,
            maxHeight: position.maxHeight,
          }}
          className="z-[100] block overflow-y-auto whitespace-normal rounded-[var(--r-control)] border border-line bg-surface p-3 text-left text-[12px] font-normal leading-relaxed tracking-normal text-ink-2 shadow-[var(--shadow-float)]"
        >
          <span className="block text-[12.5px] font-semibold text-ink">
            {entry.label}
          </span>
          <span className="mt-1 block">{entry.body}</span>
        </span>
      )}
    </span>
  );
}
