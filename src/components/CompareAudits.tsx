import { useMemo, useState } from "react";
import { GitCompare } from "lucide-react";
import { api, type AuditSummary } from "../api";
import {
  FRAMEWORK_SHORT,
  severityLabel,
  verdictLabel,
  type Locale,
  type T,
} from "../i18n";
import { compareAudits, type Comparison } from "../lib/compare";
import { Section } from "./ui";

/**
 * Two audits, side by side: the question an operator asks after a client has
 * fixed something. The per-report Comparison answers it against the previous
 * audit of the same target; this screen lets the operator pick any two records
 * in the store, including one that predates the current engine rules — which
 * is why the rule-drift note is shown before the change lists.
 */
export function CompareAudits({
  history,
  locale,
  t,
}: {
  history: AuditSummary[];
  locale: Locale;
  t: T;
}) {
  const sorted = useMemo(
    () =>
      [...history].sort((a, b) =>
        a.finishedAt < b.finishedAt ? 1 : a.finishedAt > b.finishedAt ? -1 : 0,
      ),
    [history],
  );
  const defaultAfter = sorted[0]?.id ?? "";
  const defaultBefore = useMemo(() => {
    const newest = sorted[0];
    if (!newest) return "";
    return (
      sorted.find(
        (item) =>
          item.id !== newest.id && item.canonicalUrl === newest.canonicalUrl,
      ) ??
      sorted.find((item) => item.id !== newest.id) ??
      newest
    ).id;
  }, [sorted]);

  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");
  const before = beforeId || defaultBefore;
  const after = afterId || defaultAfter;
  const [diff, setDiff] = useState<Comparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const labelOf = (item: AuditSummary) =>
    `${item.target} · ${new Date(item.finishedAt).toLocaleDateString(locale)} · ${item.score}/100`;

  const run = async () => {
    if (!before || !after || before === after) {
      setError(t("pair.same"));
      setDiff(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const [first, second] = await Promise.all([
        api.getAudit(before),
        api.getAudit(after),
      ]);
      const [baseline, current] =
        first.finishedAt <= second.finishedAt
          ? [first, second]
          : [second, first];
      setDiff(compareAudits(baseline, current));
    } catch {
      setDiff(null);
      setError(t("pair.failed"));
    } finally {
      setBusy(false);
    }
  };

  const groups = diff
    ? [
        { key: "resolved", label: t("pair.resolved"), items: diff.resolved },
        {
          key: "introduced",
          label: t("pair.introduced"),
          items: diff.introduced,
        },
        { key: "changed", label: t("pair.changed"), items: diff.changed },
      ]
    : [];

  return (
    <Section title={t("pair.title")} description={t("pair.hint")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[12.5px] text-ink-2">
          <span className="label mb-1.5 block">{t("pair.first")}</span>
          <select
            className="field !min-h-[38px] !py-1.5 text-[13px]"
            value={before || ""}
            onChange={(event) => setBeforeId(event.target.value)}
            disabled={busy}
          >
            {sorted.map((item) => (
              <option key={item.id} value={item.id}>
                {labelOf(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-[12.5px] text-ink-2">
          <span className="label mb-1.5 block">{t("pair.second")}</span>
          <select
            className="field !min-h-[38px] !py-1.5 text-[13px]"
            value={after || ""}
            onChange={(event) => setAfterId(event.target.value)}
            disabled={busy}
          >
            {sorted.map((item) => (
              <option key={item.id} value={item.id}>
                {labelOf(item)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-secondary !min-h-[38px] !px-4 text-[13px]"
          onClick={() => void run()}
          disabled={busy}
        >
          <GitCompare size={14} aria-hidden />
          {busy ? t("pair.loading") : t("pair.load")}
        </button>
        {error && (
          <span role="status" className="text-[12.5px] text-fail">
            {error}
          </span>
        )}
      </div>

      {diff && (
        <div className="mt-5" aria-live="polite">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line-soft pb-3">
            <p className="tabular text-[15px] font-semibold">
              {t("pair.score")
                .replace("{before}", String(diff.scoreBefore))
                .replace("{after}", String(diff.scoreAfter))
                .replace(
                  "{delta}",
                  `${diff.scoreDelta > 0 ? "+" : ""}${diff.scoreDelta}`,
                )}
            </p>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
              <span>
                {t("pair.persisting")}: {diff.persisting.length}
              </span>
              <span>
                {t("pair.added")}: {diff.added.length}
              </span>
              <span>
                {t("pair.removed")}: {diff.removed.length}
              </span>
            </p>
          </div>

          {diff.ruleDrift.changed && (
            <p
              className="mt-3 rounded-[var(--r-control)] border border-warn/30 bg-warn/5 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-warn"
              role="note"
            >
              {t("pair.ruleDrift")
                .replace("{before}", diff.ruleDrift.before ?? "—")
                .replace("{after}", diff.ruleDrift.after ?? "—")}
            </p>
          )}

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {groups.map((group) => (
              <div key={group.key} className="min-w-0">
                <p className="label mb-1.5">
                  {group.label} · {group.items.length}
                </p>
                {group.items.length === 0 ? (
                  <p className="text-[12.5px] text-ink-3">{t("pair.none")}</p>
                ) : (
                  <ul className="divide-y divide-line-soft">
                    {group.items.map((change) => (
                      <li key={change.id} className="py-2 text-[12.5px]">
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-semibold">
                            {FRAMEWORK_SHORT[change.framework]}
                          </span>
                          <span className="text-[11px] text-ink-3">
                            {severityLabel(locale, change.severity)}
                          </span>
                        </p>
                        <p className="mt-0.5 leading-snug text-ink-2">
                          {change.title}
                        </p>
                        <p className="tabular mt-0.5 text-[11.5px] text-ink-3">
                          {change.before
                            ? verdictLabel(locale, change.before)
                            : "—"}{" "}
                          →{" "}
                          {change.after
                            ? verdictLabel(locale, change.after)
                            : "—"}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}
