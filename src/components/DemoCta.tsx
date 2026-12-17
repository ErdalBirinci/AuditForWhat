import { useState } from "react";
import { ArrowUpRight, CheckCircle2, Mail } from "lucide-react";
import { api, ApiError, summary } from "../api";
import type { T } from "../i18n";

/**
 * The step after a live demo run: forward the result, compare it with the full
 * sample dossier, and open the order page. Shown only on the frozen demo build,
 * beneath the report the visitor just ran.
 */
export function DemoCta({
  auditId,
  t,
  allowEmail = true,
}: {
  auditId: string;
  t: T;
  /** False on the frozen sample record, which the demo mailbox does not hold. */
  allowEmail?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !email.trim()) return;
    setBusy(true);
    setError(null);
    setSentTo(null);
    try {
      const outcome = await api.emailDemoAudit(auditId, email.trim());
      setSentTo(outcome.destination ?? email.trim());
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : t("demoCta.failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel mt-5 p-5" aria-labelledby="demo-cta-title">
      <p className="label mb-1">{t("demoCta.kicker")}</p>
      <h2
        id="demo-cta-title"
        className="text-[20px] font-semibold tracking-[-0.02em]"
      >
        {t("demoCta.title")}
      </h2>
      <p className="mt-2 max-w-[68ch] text-[13px] leading-relaxed text-ink-2">
        {t("demoCta.body")}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <a className="btn btn-primary" href="../">
          {t("demoCta.order")}
          <ArrowUpRight size={15} aria-hidden />
        </a>
        <a
          className="btn btn-secondary"
          href={`?audit=${encodeURIComponent(summary.id)}`}
        >
          {t("demoCta.sample")}
        </a>
      </div>

      {allowEmail && (
        <form
          onSubmit={(event) => void submit(event)}
          className="mt-4 flex flex-wrap items-end gap-3 border-t border-line-soft pt-4"
        >
          <div className="min-w-[220px] flex-1">
            <label htmlFor="demo-cta-email" className="label mb-1.5 block">
              {t("demoCta.emailLabel")}
            </label>
            <input
              id="demo-cta-email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              className="field !min-h-[38px] !py-1.5 text-[13.5px]"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError(null);
              }}
              disabled={busy}
            />
          </div>
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={busy || !email.trim()}
          >
            <Mail size={14} aria-hidden />
            {busy ? t("demoCta.sending") : t("demoCta.send")}
          </button>
        </form>
      )}
      {allowEmail && sentTo && (
        <p
          className="mt-2 flex items-center gap-1.5 text-[12.5px] text-pass"
          role="status"
          aria-live="polite"
        >
          <CheckCircle2 size={14} aria-hidden />
          {t("demoCta.sent").replace("{email}", sentTo)}
        </p>
      )}
      {allowEmail && error && (
        <p className="mt-2 text-[12.5px] text-fail" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
