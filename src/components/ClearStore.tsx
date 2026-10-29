import { useEffect, useState } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { api, type StoreImportResult } from "../api";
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
  onRestored,
}: {
  /** Records the engine holds right now, as the console knows them. */
  count: number;
  t: T;
  /** Called after the engine confirms; the caller drops the history and the
   *  trail refetches. */
  onCleared: (cleared: number) => void;
  /** Called after a restore, so the rail can list what came back. */
  onRestored?: () => void;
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
  /* Restoring sits beside the backup: a file kept from this screen is read back
     on this screen, and the answer says what the engine actually accepted. */
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<StoreImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (!armed || busy) return;
    const timer = window.setTimeout(() => setArmed(false), 10_000);
    return () => window.clearTimeout(timer);
  }, [armed, busy]);

  const n = Math.trunc(count);
  const uncheckable =
    imported?.records.filter(
      (row) => row.status === "imported" && row.signature === "not-checkable",
    ).length ?? 0;

  const restore = (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setImportError(null);
    setImported(null);
    api
      .importStore(file)
      .then((outcome) => {
        setImporting(false);
        setImported(outcome);
        onRestored?.();
      })
      .catch((err: unknown) => {
        setImporting(false);
        setImportError(err instanceof Error ? err.message : String(err));
      });
  };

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

        {/* Always offered, and especially when the store is empty: a file kept
            from here is read back here, and the engine verifies each seal
            before a record enters. */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label
            className={`btn btn-quiet${importing ? " pointer-events-none opacity-60" : " cursor-pointer"}`}
          >
            <Upload size={14} aria-hidden />
            {importing ? t("store.restoreWorking") : t("store.restore")}
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              disabled={importing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Cleared so choosing the same file twice still fires.
                event.target.value = "";
                restore(file);
              }}
            />
          </label>
          <span className="text-[12px] text-ink-3">
            {t("store.restoreHint")}
          </span>
          {importError && (
            <span className="text-[12.5px] text-fail">{importError}</span>
          )}
        </div>

        {imported && (
          <div className="mb-3">
            <p className="text-[12.5px] text-pass">
              {t("store.restored")
                .replace("{imported}", String(imported.imported))
                .replace("{skipped}", String(imported.skipped))}
            </p>
            {imported.records.filter((row) => row.status === "skipped").length >
              0 && (
              <ul className="mt-1.5 space-y-0.5 text-[12px] text-ink-2">
                {imported.records
                  .filter((row) => row.status === "skipped")
                  .slice(0, 5)
                  .map((row) => (
                    <li key={row.id}>
                      <span className="font-medium">{row.id}</span>
                      {row.reason ? ` — ${row.reason}` : null}
                    </li>
                  ))}
              </ul>
            )}
            {/* Only records that actually entered the store: a record refused
                for a broken chain is already listed with its reason, and
                counting it here would blame the operator key for something
                the seal had nothing to do with. */}
            {uncheckable > 0 && (
              <p className="mt-1.5 text-[12px] text-ink-2">
                {t("store.restoreUncheckable").replace(
                  "{n}",
                  String(uncheckable),
                )}
              </p>
            )}
            {/* The pictures travel with the records from version 2 on, and a
                restore that filed none of them is worth saying out loud: a
                dossier that lists its captures and cannot show them looks
                identical to one whose captures were never taken. */}
            {(imported.captures.written > 0 ||
              imported.captures.refused > 0) && (
              <p className="mt-1.5 text-[12px] text-ink-2">
                {t(
                  imported.captures.written === 1
                    ? "store.restoreCaptures.one"
                    : "store.restoreCaptures",
                ).replace("{n}", String(imported.captures.written))}
              </p>
            )}
            {imported.captures.refused > 0 && (
              <div className="mt-1">
                <p className="text-[12px] text-fail">
                  {t(
                    imported.captures.refused === 1
                      ? "store.restoreCapturesRefused.one"
                      : "store.restoreCapturesRefused",
                  ).replace("{n}", String(imported.captures.refused))}
                </p>
                <ul className="mt-1 space-y-0.5 text-[12px] text-ink-2">
                  {imported.captures.refusedRows.slice(0, 5).map((row) => (
                    <li key={`${row.audit}/${row.file}`}>
                      <span className="font-medium break-all">{row.file}</span>
                      {` — ${row.reason}`}
                    </li>
                  ))}
                </ul>
              </div>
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
