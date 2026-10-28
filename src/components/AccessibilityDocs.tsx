import { useState } from "react";
import { Download, FileText } from "lucide-react";
import { endpoint } from "../api";
import type { T } from "../i18n";
import { authorizationHeader } from "../lib/token";
import { Section } from "./ui";

/**
 * The two accessibility documents, fetched from the running engine.
 *
 * They are not generated here, unlike the PDF: the conformance table is the
 * engine's reading of its own measurements, and a second implementation in the
 * browser would eventually disagree with the server about a verdict. The bytes
 * that get published are the bytes the engine produced.
 *
 * Offered only where a server answers — a static demo has an audit record, not
 * an engine, and a button that ends in a 404 is worse than no button at all.
 */

export type AccessibilityDocKind = "vpat" | "statement";
type Format = "html" | "md";

const DOCS: { kind: AccessibilityDocKind; label: string; blurb: string }[] = [
  { kind: "vpat", label: "a11yDocs.vpat", blurb: "a11yDocs.vpatHint" },
  {
    kind: "statement",
    label: "a11yDocs.statement",
    blurb: "a11yDocs.statementHint",
  },
];

/** A filename the operator can recognise a month later. */
function filenameFor(disposition: string | null, fallback: string): string {
  const match = disposition?.match(/filename="([^"]+)"/);
  return match?.[1] ?? fallback;
}

export function AccessibilityDocs({
  auditId,
  slug,
  provider,
  enabled,
  t,
}: {
  auditId: string;
  /** The target, for the filename when the header does not carry one. */
  slug: string;
  /**
   * The organisation the two documents will name, as the record carries it.
   *
   * Shown because it is the one thing the operator cannot check from the
   * download alone: the file is generated on the server, and a statement filed
   * under the wrong party looks exactly like one filed under the right one
   * until somebody reads the header.
   */
  provider: string | null;
  enabled: boolean;
  t: T;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!enabled) return null;

  const download = async (kind: AccessibilityDocKind, format: Format) => {
    const key = `${kind}-${format}`;
    setBusy(key);
    setError(null);
    try {
      const response = await fetch(
        endpoint(
          `/api/audits/${encodeURIComponent(auditId)}/accessibility/${kind}?format=${format}`,
        ),
        { headers: authorizationHeader() },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          payload?.error ?? `The service answered ${response.status}.`,
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filenameFor(
        response.headers.get("content-disposition"),
        `${kind === "vpat" ? "accessibility-conformance-report" : "accessibility-statement"}-${slug}.${format}`,
      );
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      // One tick after the click: revoking synchronously can cancel the save in
      // some browsers, which reads to the operator as an export that vanished.
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      title={t("a11yDocs.title")}
      description={t("a11yDocs.description")}
    >
      <p className="mb-3 text-[12.5px] text-ink-2" data-testid="a11y-provider">
        {provider
          ? t("a11yDocs.filedBy").replace("{name}", provider)
          : t("a11yDocs.filedByDefault")}
      </p>
      <ul className="space-y-3" role="list">
        {DOCS.map((doc) => (
          <li
            key={doc.kind}
            className="flex flex-wrap items-start gap-3 border-t border-line-soft pt-3 first:border-t-0 first:pt-0"
          >
            <FileText
              size={15}
              className="mt-0.5 shrink-0 text-ink-3"
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-ink">{t(doc.label)}</p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">
                {t(doc.blurb)}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy !== null}
                onClick={() => void download(doc.kind, "html")}
              >
                <Download size={14} aria-hidden />
                {busy === `${doc.kind}-html` ? t("a11yDocs.working") : "HTML"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy !== null}
                onClick={() => void download(doc.kind, "md")}
              >
                {busy === `${doc.kind}-md` ? t("a11yDocs.working") : "Markdown"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p className="mt-3 text-[12.5px] text-fail">
          {t("a11yDocs.error")} {error}
        </p>
      )}
    </Section>
  );
}
