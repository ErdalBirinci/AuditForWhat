import { useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { api } from "../api";
import type { T } from "../i18n";
import { Section } from "./ui";

/**
 * Emptying the whole store.
 *
 * The store-wide delete existed only as an API call, which meant the one
 * operation that removes every record at once was also the one with no
 * confirmation in front of it and no visible result. It sits at the bottom of
 * the accounting screen, beside the trail it feeds, and it names the number it
 * is about to remove rather than asking about "all records" in the abstract.
 *
 * Two presses, like the single-record delete, and an armed button disarms
 * itself: the count in the label is the only thing between the operator and a
 * store they meant to keep.
 */
export function ClearStore({
  count,
  t,
  onCleared,
}: {
  /** Records the engine holds right now, as the console knows them. */
  count: number;
  t: T;
  /** Called after the engine confirms; the caller drops the history and the
   *  trail refetches. */
  onCleared: (cleared: number) => void;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<number | null>(null);
  /*
   * The backup sits next to the delete on purpose: the moment an operator
   * decides to empty the store is the moment they should be able to keep it,
   * and finding that control on another screen is how a backup stops existing.
   */
  const [savingBackup, setSavingBackup] = useState(false);
  const [backupSaved, setBackupSaved] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  useEffect(() => {
    if (!armed || busy) return;
    const timer = window.setTimeout(() => setArmed(false), 10_000);
    return () => window.clearTimeout(timer);
  }, [armed, busy]);

  const n = Math.trunc(count);

  const saveBackup = () => {
    setSavingBackup(true);
    setBackupError(null);
    setBackupSaved(null);
    api
      .backupStore()
      .then(({ blob, filename }) => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        // One tick after the click: revoking synchronously can cancel the save
        // in some browsers, which reads as a backup that vanished.
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        setSavingBackup(false);
        setBackupSaved(filename);
      })
      .catch((err: unknown) => {
        setSavingBackup(false);
        setBackupError(err instanceof Error ? err.message : String(err));
      });
  };

  return (
    <div className="mt-5">
      <Section title={t("store.title")} description={t("store.description")}>
        {n > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={savingBackup || busy}
              onClick={saveBackup}
            >
              <Download size={14} aria-hidden />
              {savingBackup
                ? t("store.backupWorking")
                : t("store.backup").replace("{n}", String(n))}
            </button>
            {backupSaved && (
              <span className="text-[12.5px] text-pass break-all">
                {t("store.backupSaved").replace("{file}", backupSaved)}
              </span>
            )}
            {backupError && (
              <span className="text-[12.5px] text-fail">{backupError}</span>
            )}
          </div>
        )}
        {removed !== null ? (
          <p className="text-[12.5px] text-pass">
            {t("store.cleared").replace("{n}", String(removed))}
          </p>
        ) : null}

        {n === 0 ? (
          <p className="text-[13px] text-ink-2">{t("store.empty")}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {!armed ? (
              <button
                type="button"
                className="btn btn-quiet text-fail"
                onClick={() => {
                  setError(null);
                  setRemoved(null);
                  setArmed(true);
                }}
              >
                <Trash2 size={14} aria-hidden />
                {t("store.clear").replace("{n}", String(n))}
              </button>
            ) : (
              <>
                <span className="text-[12.5px] text-ink-2">
                  {t("store.confirm").replace("{n}", String(n))}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    setError(null);
                    api
                      .clearAudits()
                      .then((outcome) => {
                        setBusy(false);
                        setArmed(false);
                        setRemoved(outcome.cleared);
                        onCleared(outcome.cleared);
                      })
                      .catch((err: unknown) => {
                        setBusy(false);
                        setError(
                          err instanceof Error ? err.message : String(err),
                        );
                      });
                  }}
                >
                  <Trash2 size={14} aria-hidden />
                  {busy
                    ? t("store.working")
                    : t("store.action").replace("{n}", String(n))}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  disabled={busy}
                  onClick={() => setArmed(false)}
                >
                  {t("store.cancel")}
                </button>
                {error && (
                  <span className="text-[12.5px] text-fail">{error}</span>
                )}
              </>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}
