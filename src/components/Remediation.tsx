import { useCallback, useEffect, useState } from "react";
import { ClipboardCopy, Code2, FileText, Loader2 } from "lucide-react";
import type { AuditResult } from "../types";
import { api, type RemediationDoc } from "../api";
import type { T } from "../i18n";
import { Notice } from "./ui";

const DOCUMENTS: { id: string; labelKey: string }[] = [
  { id: "privacy-policy", labelKey: "remediation.privacyPolicy" },
  { id: "cookie-banner", labelKey: "remediation.cookieBanner" },
  { id: "security-txt", labelKey: "remediation.securityTxt" },
  {
    id: "accessibility-statement",
    labelKey: "remediation.accessibilityStatement",
  },
  { id: "ai-disclosure", labelKey: "remediation.aiDisclosure" },
];

export function Remediation({
  result,
  t,
}: {
  result: AuditResult | null;
  t: T;
}) {
  const [active, setActive] = useState(DOCUMENTS[0]?.id ?? "privacy-policy");
  const [doc, setDoc] = useState<RemediationDoc | null>(null);
  const [personalised, setPersonalised] = useState(false);
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);

  const load = useCallback(
    async (id: string) => {
      setBusy(true);
      try {
        const response = await api.remediation(id, {
          auditId: result?.id ?? null,
        });
        setDoc(response.doc);
        setPersonalised(response.personalised);
      } catch {
        setDoc(null);
      } finally {
        setBusy(false);
      }
    },
    [result?.id],
  );

  useEffect(() => {
    void load(active);
  }, [active, load]);

  const copy = async () => {
    if (!doc) return;
    const text = doc.sections
      .map((s) => [s.heading, ...s.body, s.code ?? ""].join("\n\n"))
      .join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      return;
    } catch {
      // Fall through rather than swallow it. See the fallback below for why
      // this is not the same as "the text remains selectable on screen".
    }

    // The clipboard API is unavailable or refused — an insecure origin, a
    // denied permission, a browser without the API at all. The button used to
    // show "Copied" regardless, which is worse than a visible failure: the
    // operator pastes into their editor and finds nothing, and there is no way
    // to tell that apart from their paste being lost.
    //
    // `document.execCommand("copy")` still works everywhere the API does not,
    // including on a non-secure origin, and needs no permission prompt.
    const scratch = document.createElement("textarea");
    scratch.value = text;
    scratch.setAttribute("readonly", "");
    // Off-screen rather than `display: none`: a hidden element cannot be
    // selected, and an unselectable one cannot be copied.
    scratch.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(scratch);
    scratch.select();
    const ok = document.execCommand("copy");
    scratch.remove();

    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="seg"
          role="tablist"
          aria-label={t("section.remediation")}
        >
          {DOCUMENTS.map((document) => (
            <button
              key={document.id}
              type="button"
              role="tab"
              aria-selected={active === document.id}
              aria-checked={active === document.id}
              onClick={() => setActive(document.id)}
            >
              {t(document.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {busy || !doc ? (
        <div className="mt-4 flex items-center gap-2 rounded-[var(--r-control)] border border-line-soft px-4 py-8 text-[13px] text-ink-2">
          <Loader2 size={15} className="animate-spin" aria-hidden />
          {t("action.generating")}
        </div>
      ) : (
        <div className="mt-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-[16px] font-semibold">
                <FileText size={15} className="text-ink-2" aria-hidden />
                {doc.title}
              </h3>
              <p className="mt-0.5 text-[13px] text-ink-2">{doc.subtitle}</p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`badge ${personalised ? "badge-pass" : "badge-unknown"}`}
              >
                {personalised
                  ? t("remediation.personalised")
                  : t("remediation.generic")}
              </span>
              <button
                type="button"
                onClick={copy}
                className="btn btn-quiet !min-h-[34px] !px-3 text-[13px]"
              >
                <ClipboardCopy size={14} aria-hidden />
                {copied ? t("action.copied") : t("action.copy")}
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <Notice>{t("remediation.languageNote")}</Notice>
            <Notice tone="warn">
              <strong className="font-semibold">
                {t("remediation.notices")}.{" "}
              </strong>
              {doc.notices.join(" ")}
            </Notice>
          </div>

          <div className="mt-5 space-y-6">
            {doc.sections.map((section) => (
              <section key={section.heading} className="min-w-0">
                <h4 className="text-[14px] font-semibold">{section.heading}</h4>
                <div className="mt-2 space-y-2">
                  {section.body.map((paragraph, index) => (
                    <p
                      key={index}
                      className="max-w-[76ch] text-[13.5px] leading-relaxed text-ink-2"
                    >
                      {paragraph}
                    </p>
                  ))}
                </div>
                {section.code && (
                  <div className="mt-3 overflow-hidden rounded-[var(--r-control)] border border-line">
                    <div className="flex items-center gap-2 border-b border-line-soft bg-surface-2 px-3 py-1.5">
                      <Code2 size={12} className="text-ink-3" aria-hidden />
                      <span className="label">
                        {section.language ?? "text"}
                      </span>
                    </div>
                    <pre className="max-h-[420px] overflow-auto bg-surface-2 p-4 text-[12px] leading-relaxed">
                      <code>{section.code}</code>
                    </pre>
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
