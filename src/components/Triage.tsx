import { useState } from "react";
import { Check, CircleSlash, CircleX, Loader2, Wrench } from "lucide-react";
import { api, ApiError } from "../api";
import type { TriageEntry, TriageRecord, TriageState } from "../types";
import type { T } from "../i18n";
import { Notice } from "./ui";

/**
 * The decision an operator made about one finding.
 *
 * The audit says what is wrong; it cannot say what has been agreed, deferred or
 * dismissed, because those are facts about the organisation rather than about
 * the site. Without them every re-run presents the same findings as news and a
 * regression alert fires for something everybody already accepted — which is
 * why the state is recorded on the engine and read back here.
 *
 * The states that close a finding require a reason. A client handed a list of
 * findings somebody silently closed has no way to argue with it, and the reason
 * is the only part of the record a later reader can check.
 */

const CHOICES: { id: TriageState; labelKey: string; icon: React.ReactNode }[] =
  [
    {
      id: "open",
      labelKey: "triage.open",
      icon: <CircleSlash size={12} aria-hidden />,
    },
    {
      id: "accepted",
      labelKey: "triage.accepted",
      icon: <Check size={12} aria-hidden />,
    },
    {
      id: "fixed",
      labelKey: "triage.fixed",
      icon: <Wrench size={12} aria-hidden />,
    },
    {
      id: "false-positive",
      labelKey: "triage.dismissed",
      icon: <CircleX size={12} aria-hidden />,
    },
  ];

/** The chip a decided finding carries in the list, so a reader can see state
 *  without opening the row. */
export function TriageChip({ entry, t }: { entry: TriageEntry; t: T }) {
  const choice = CHOICES.find((c) => c.id === entry.state);
  const tone =
    entry.state === "accepted"
      ? "border-warn/30 bg-warn/5 text-warn"
      : entry.state === "fixed"
        ? "border-pass/30 bg-pass/5 text-pass"
        : "border-line bg-surface-2 text-ink-2";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.06em] ${tone}`}
    >
      {choice?.icon}
      {choice ? t(choice.labelKey) : entry.state}
      {entry.owner ? ` · ${entry.owner}` : ""}
      {entry.dueDate ? ` · ${entry.dueDate}` : ""}
    </span>
  );
}

export function TriageControl({
  auditId,
  findingId,
  entry,
  onChange,
  t,
}: {
  auditId: string;
  findingId: string;
  entry: TriageEntry | null;
  onChange: (record: TriageRecord) => void;
  t: T;
}) {
  const [draft, setDraft] = useState<TriageState | null>(null);
  const [note, setNote] = useState("");
  const [owner, setOwner] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = (state: TriageState) => {
    setError(null);
    if (state === "open") {
      void save("open");
      return;
    }
    setDraft(state);
    setNote(entry?.note ?? "");
    setOwner(entry?.owner ?? "");
    setDueDate(entry?.dueDate ?? "");
  };

  const save = async (state: TriageState) => {
    setBusy(true);
    setError(null);
    try {
      const record =
        state === "open"
          ? await api.clearTriage(auditId, findingId)
          : await api.setTriage(auditId, findingId, {
              state,
              note,
              owner,
              dueDate,
            });
      onChange(record);
      setDraft(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : t("triage.failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 border-t border-line-soft pt-3">
      <p className="label mb-1.5">{t("triage.label")}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {CHOICES.map((choice) => {
          const active = (entry?.state ?? "open") === choice.id;
          return (
            <button
              key={choice.id}
              type="button"
              aria-pressed={active}
              disabled={busy}
              onClick={() => start(choice.id)}
              className={`inline-flex items-center gap-1.5 rounded-[var(--r-control)] border px-2.5 py-1 text-[12px] transition-colors ${
                active
                  ? "border-ink-3 bg-surface-2 font-medium text-ink"
                  : "border-line-soft text-ink-2 hover:border-ink-3"
              }`}
            >
              {choice.icon}
              {t(choice.labelKey)}
            </button>
          );
        })}
        {busy && (
          <Loader2 size={13} className="animate-spin text-ink-3" aria-hidden />
        )}
      </div>

      {draft && (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-[2fr_1fr_1fr]">
          <label className="block">
            <span className="label">{t("triage.reason")}</span>
            <input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={600}
              className="field mt-1 w-full !min-h-[34px] !py-1.5 text-[13px]"
            />
          </label>
          <label className="block">
            <span className="label">{t("triage.owner")}</span>
            <input
              type="text"
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
              maxLength={120}
              className="field mt-1 w-full !min-h-[34px] !py-1.5 text-[13px]"
            />
          </label>
          <label className="block">
            <span className="label">{t("triage.due")}</span>
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className="field mt-1 w-full !min-h-[34px] !py-1.5 text-[13px]"
            />
          </label>
          <div className="flex items-center gap-2 sm:col-span-3">
            <button
              type="button"
              disabled={busy || note.trim() === ""}
              onClick={() => void save(draft)}
              className="btn btn-primary !min-h-[32px] !px-3 !py-1 text-[12.5px]"
            >
              {t("triage.save")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDraft(null)}
              className="btn btn-quiet !min-h-[32px] !px-3 !py-1 text-[12.5px]"
            >
              {t("triage.cancel")}
            </button>
          </div>
        </div>
      )}

      {entry?.note && !draft && (
        <p className="mt-2 text-[12.5px] text-ink-2">
          {entry.note}
          {entry.owner ? ` · ${entry.owner}` : ""}
        </p>
      )}

      {error && (
        <div className="mt-2.5">
          <Notice tone="warn">{error}</Notice>
        </div>
      )}
    </div>
  );
}
