import { useState } from "react";
import type { AuditResult } from "../types";
import type { Locale, T } from "../i18n";

/**
 * The report's letterhead: whose site this is, and which document this is.
 *
 * The audited service appears as its own face — the favicon it serves, over
 * a monogram derived from its hostname for the case where it serves none.
 * A record carries no legal name for the controller (the impressum and
 * notice checks record *what* they found, never who was found), so the
 * hostname is the honest identity and the full URL stays visible beneath it,
 * wrapped rather than ellipsised: an address that ends in an ellipsis names the
 * page only up to where it was cut, and nobody can check half of it against the
 * record.
 *
 * `result.operator` is the party that RAN the audit — the name carried on
 * the evidence seal — so it reads here as the issuer of this document, not
 * as the subject of it. Swapping the two would misattribute the report.
 *
 * This is a letterhead, not a card: one hairline over the top of the page,
 * flat, with the meta set as a definition list whose small labels name
 * fields a reader would otherwise have to guess at.
 *
 * `data-record` marks this element as the place the record's identity is
 * stated, and the fields under it carry the id, the host and the address the
 * audit ran on. The
 * same id is printed again by the share panel, the evidence seal and the
 * accessibility documents, so a check that read the page's whole text would
 * still find it after this line had stopped naming the record at all. Marking
 * it is what lets the identity be held as a claim about the letterhead.
 */
export function Masthead({
  result,
  locale,
  t,
}: {
  result: AuditResult;
  locale: Locale;
  t: T;
}) {
  // A favicon that 404s is the normal case, not an error worth reporting:
  // the monogram below is already the company's face, and the image simply
  // stops covering it.
  const [iconFailed, setIconFailed] = useState(false);

  let hostname = result.target;
  let origin: string | null = null;
  try {
    const url = new URL(result.target);
    hostname = url.hostname;
    origin = url.origin;
  } catch {
    /* The engine normalises targets to URLs; a bare string still reads as a name. */
  }
  const initial = hostname
    .replace(/^www\./, "")
    .charAt(0)
    .toUpperCase();

  const finished = new Date(result.finishedAt);
  const date = Number.isNaN(finished.getTime())
    ? "—"
    : new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(finished);
  const seconds = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(result.durationMs / 1000);

  /* Two hues, both from the "this is information, not a verdict" side of the
      palette: a stand-in logo must not borrow the colours the report uses to
      mean pass or fail. The pair is picked from the hostname so the same site
      always wears the same face. */
  const hue = [...hostname].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 2;
  const monogramStyle = (
    hue === 0
      ? {
          background: "var(--color-tint-blue)",
          color: "var(--color-vivid-blue)",
        }
      : {
          background: "var(--color-tint-violet)",
          color: "var(--color-vivid-violet)",
        }
  ) as React.CSSProperties;

  return (
    <header
      data-record={result.id}
      className="flex flex-wrap items-center gap-x-5 gap-y-4 border-b border-line pb-5"
    >
      {/* The face. The monogram is the fallback that is always there; the
          favicon, when the site serves one, covers it. Decorative per
          SC 1.1.1: the hostname beside it carries the same identity in text. */}
      <div
        aria-hidden
        className="relative size-12 shrink-0 overflow-hidden rounded-[var(--r-inner)] border border-line-soft"
      >
        <span
          className="absolute inset-0 flex items-center justify-center text-[21px] font-semibold"
          style={monogramStyle}
        >
          {initial}
        </span>
        {origin && !iconFailed && (
          <img
            src={`${origin}/favicon.ico`}
            alt=""
            width={48}
            height={48}
            referrerPolicy="no-referrer"
            className="absolute inset-0 size-full bg-surface object-contain p-1"
            onError={() => setIconFailed(true)}
          />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p
          data-record-host
          className="truncate text-[17px] font-semibold leading-tight text-ink"
        >
          {hostname}
        </p>
        <p data-record-url className="mt-1 break-all text-[12.5px] text-ink-2">
          {result.canonicalUrl}
        </p>
      </div>

      <dl className="flex flex-wrap gap-x-7 gap-y-2.5">
        <div>
          <dt className="label">{t("masthead.auditId")}</dt>
          <dd
            data-record-id
            className="tabular mt-1 max-w-[230px] break-all text-[12px] text-ink-2"
          >
            {result.id}
          </dd>
        </div>
        <div>
          <dt className="label">{t("masthead.finished")}</dt>
          <dd className="tabular mt-1 text-[12px] text-ink-2">{date}</dd>
        </div>
        <div>
          <dt className="label">{t("masthead.duration")}</dt>
          <dd className="tabular mt-1 text-[12px] text-ink-2">{seconds} s</dd>
        </div>
        {result.operator && (
          <div>
            <dt className="label">{t("masthead.issuedBy")}</dt>
            <dd className="mt-1 text-[12px] text-ink-2">{result.operator}</dd>
          </div>
        )}
      </dl>
    </header>
  );
}
