import { useId, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  CircleHelp,
  Minus,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Severity, Verdict } from "../types";

/** A status is carried by a glyph and a word, never by colour alone (SC 1.4.1). */
export const VERDICT_GLYPH: Record<Verdict, ReactNode> = {
  pass: <Check size={13} strokeWidth={2.6} aria-hidden />,
  warn: <AlertTriangle size={13} strokeWidth={2.4} aria-hidden />,
  fail: <X size={13} strokeWidth={2.6} aria-hidden />,
  unknown: <CircleHelp size={13} strokeWidth={2.2} aria-hidden />,
  na: <Minus size={13} strokeWidth={2.4} aria-hidden />,
};

export function VerdictBadge({
  verdict,
  label,
}: {
  verdict: Verdict;
  label: string;
}) {
  return (
    <span className={`badge badge-${verdict}`}>
      {VERDICT_GLYPH[verdict]}
      {label}
    </span>
  );
}

/**
 * A yes/no control rendered as icon plus words.
 *
 * The report used bare "✓" and "✕" here. A sighted reader has to infer that
 * a green tick means the control is present, and a screen reader announces
 * "check mark" and "multiplication sign", which carry no meaning at all —
 * ironic in an accessibility report. Icon and label are both explicit, and
 * colour is never the only difference between the two states.
 */
export function StatusChip({
  ok,
  yes,
  no,
}: {
  ok: boolean;
  yes: string;
  no: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
        ok ? "bg-pass-soft text-pass" : "bg-fail-soft text-fail"
      }`}
    >
      {ok ? (
        <Check size={13} strokeWidth={2.5} aria-hidden />
      ) : (
        <X size={13} strokeWidth={2.5} aria-hidden />
      )}
      {ok ? yes : no}
    </span>
  );
}

export function SeverityMark({
  severity,
  label,
}: {
  severity: Severity;
  label: string;
}) {
  const weight: Record<Severity, string> = {
    critical: "text-fail font-semibold",
    high: "text-fail",
    medium: "text-warn",
    low: "text-ink-2",
    info: "text-ink-3",
  };
  return (
    <span
      className={`text-[11px] font-medium tracking-[0.02em] ${weight[severity]}`}
    >
      {label}
    </span>
  );
}

export function Section({
  id,
  title,
  description,
  action,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  // Every section owns an id so the contents rail can link to it. The
  // generated form is stripped to alphanumerics because useId() returns
  // colons, which are legal in an id but awkward in a fragment.
  const generated = useId();
  const sectionId = id ?? generated.replace(/[^a-zA-Z0-9]/g, "");
  return (
    <section
      id={sectionId}
      aria-labelledby={`${sectionId}-h`}
      className="panel rise overflow-hidden"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
        <div className="min-w-0">
          <h2 id={`${sectionId}-h`} className="text-[17px] font-semibold">
            {title}
          </h2>
          {description && (
            <p className="mt-1 max-w-[68ch] text-[13.5px] text-ink-2">
              {description}
            </p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </header>
      <div className="px-4 pb-5 sm:px-6 sm:pb-6">{children}</div>
    </section>
  );
}

/** Key/value rows divided by a rule. Deliberately not a grid of equal cards:
 *  these values are not peers of equal weight, they are an attribute list. */
export function KeyValue({
  items,
}: {
  items: { key: string; value: ReactNode; mono?: boolean }[];
}) {
  return (
    <dl className="divide-y divide-line-soft">
      {items.map((item) => (
        <div
          key={item.key}
          className="grid gap-1 py-2.5 sm:grid-cols-[minmax(140px,200px)_1fr] sm:gap-6"
        >
          <dt className="label pt-0.5">{item.key}</dt>
          <dd
            className={`min-w-0 break-words text-[13.5px] ${item.mono ? "font-mono text-[12px]" : ""}`}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A horizontal measure. The number is always stated in text beside it, so the
 *  bar is redundant rather than load-bearing. */
export function Meter({
  value,
  tone,
}: {
  value: number;
  tone: "pass" | "warn" | "fail" | "neutral";
}) {
  const colour =
    tone === "pass"
      ? "bg-pass"
      : tone === "warn"
        ? "bg-warn"
        : tone === "fail"
          ? "bg-fail"
          : "bg-ink-2";
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-line-soft"
      role="presentation"
    >
      <div
        className={`h-full rounded-full ${colour} transition-[width] duration-500 ease-out`}
        style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Tone({ verdict }: { verdict: Verdict }) {
  if (verdict === "pass") return "pass" as const;
  if (verdict === "warn") return "warn" as const;
  if (verdict === "fail") return "fail" as const;
  return "neutral" as const;
}

export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel flex flex-col items-center gap-3 px-8 py-14 text-center">
      <ShieldCheck size={26} className="text-ink-3" aria-hidden />
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="max-w-[52ch] text-[13.5px] text-ink-2">{body}</p>
      {action}
    </div>
  );
}

export function Notice({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "warn";
}) {
  return (
    <p
      className={`flex gap-2.5 rounded-[var(--r-control)] border px-3.5 py-3 text-[12.5px] leading-relaxed ${
        tone === "warn"
          ? "border-warn/30 bg-warn/5 text-warn"
          : "border-line bg-surface-2 text-ink-2"
      }`}
    >
      {tone === "warn" ? (
        <ShieldAlert size={15} className="mt-px shrink-0" aria-hidden />
      ) : (
        <CircleHelp size={15} className="mt-px shrink-0" aria-hidden />
      )}
      <span>{children}</span>
    </p>
  );
}

export function LinkOut({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex items-center gap-1 text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
    >
      {children}
      <ChevronRight size={13} aria-hidden />
    </a>
  );
}
