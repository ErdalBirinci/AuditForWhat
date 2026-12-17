import { useEffect, useState } from "react";
import {
  BadgeCheck,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldX,
} from "lucide-react";
import type { AuditResult } from "../types";
import { api } from "../api";
import type { T } from "../i18n";
import { verifyPageBase } from "../lib/verifyLink";

type VerificationState =
  | { status: "checking" }
  | { status: "verified"; recordCovered: boolean }
  | { status: "broken" }
  | { status: "failed" };

/**
 * The integrity line at the top of a report: one place that answers "is this
 * record intact?" before the reader scrolls to the evidence section.
 *
 * The check itself is not re-implemented here. The console calls the
 * operator's evidence endpoint; the published demo falls back to the open
 * verification endpoint because its live audits are not in the sample and the
 * operator endpoint stays behind the token. If neither answers, the line says
 * so and still names the seal the record carries rather than claiming a pass.
 */
export function IntegrityBadge({ result, t }: { result: AuditResult; t: T }) {
  const [state, setState] = useState<VerificationState>({
    status: "checking",
  });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "checking" });
    const run = async () => {
      try {
        const response = await api.verifyEvidence(result.id);
        if (cancelled) return;
        const ok =
          response.chain.ok &&
          response.rootMatches &&
          response.recordMatches !== false;
        setState(
          ok
            ? {
                status: "verified",
                recordCovered: response.recordMatches === true,
              }
            : { status: "broken" },
        );
        return;
      } catch {
        /* The open endpoint below serves the published demo's live audits. */
      }
      try {
        const response = await api.verifyAudit(result.id);
        if (cancelled) return;
        setState(
          response.chain.ok
            ? { status: "verified", recordCovered: false }
            : { status: "broken" },
        );
      } catch {
        if (!cancelled) setState({ status: "failed" });
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [result.id]);

  const verifyHref = `${verifyPageBase()}verify/?audit=${encodeURIComponent(result.id)}`;
  const view =
    state.status === "checking"
      ? {
          tone: "badge-warn",
          icon: <Loader2 size={13} className="animate-spin" aria-hidden />,
          label: t("evidence.checkingNow"),
        }
      : state.status === "verified"
        ? {
            tone: "badge-pass",
            icon: <BadgeCheck size={13} aria-hidden />,
            label: state.recordCovered
              ? t("evidence.verifiedRecord")
              : t("evidence.chainInto"),
          }
        : state.status === "broken"
          ? {
              tone: "badge-fail",
              icon: <ShieldX size={13} aria-hidden />,
              label: t("evidence.broken"),
            }
          : {
              tone: "badge-warn",
              icon: <ShieldAlert size={13} aria-hidden />,
              label: t("evidence.unavailable"),
            };

  return (
    <section
      aria-label={t("evidence.summary")}
      className="panel flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-[12.5px] sm:px-5"
    >
      <span className="label">{t("evidence.summary")}</span>
      <span
        className={`badge ${view.tone}`}
        title={
          state.status === "failed" ? t("evidence.checkFailed") : undefined
        }
      >
        {view.icon}
        {view.label}
      </span>
      <span
        className="min-w-0 max-w-full truncate font-mono text-[11.5px] text-ink-3"
        title={result.seal.root}
      >
        {t("evidence.sealRoot")}: {result.seal.root.slice(0, 16)}…
      </span>
      <span className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-3">
        <span className="tabular">
          {result.ledger.length} {t("evidence.entries")}
        </span>
        <a className="link inline-flex items-center gap-1" href={verifyHref}>
          {t("evidence.openVerify")}
          <ExternalLink size={12} aria-hidden />
        </a>
      </span>
    </section>
  );
}
