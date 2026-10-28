import { useEffect, useState } from "react";
import { api, type DeletionEntry } from "../api";
import type { Locale, T } from "../i18n";
import { Section } from "./ui";

/**
 * What this engine has removed.
 *
 * A deleted audit takes its record, its captures and its seal with it, which is
 * the point of deleting one — and the reason a trace has to exist somewhere
 * else. Without it, "there was never an audit of that site" and "we removed it
 * on the twelfth" look identical to whoever reads the store next, and the
 * operator cannot answer a customer who asks what happened to their audit.
 *
 * Shown on the trends screen rather than beside the rail: it is read when
 * somebody is accounting for the store, which is the same moment they are
 * looking at everything they watch. Only what the trail keeps is shown — the
 * target, the score, when it was taken and when it went. The findings are the
 * reason it was deleted and are not kept.
 */
export function DeletedRecords({
  locale,
  t,
  live,
  refreshToken = 0,
}: {
  locale: Locale;
  t: T;
  live: boolean;
  /** Bumped by the caller when something was deleted while this screen was
   *  open, so the list is not a snapshot of the moment it mounted. */
  refreshToken?: number;
}) {
  const [entries, setEntries] = useState<DeletionEntry[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!live) {
      setEntries([]);
      return;
    }
    let cancelled = false;
    api
      .listDeletions()
      .then((trail) => {
        if (cancelled) return;
        setEntries(trail.deletions);
        setFailed(false);
      })
      .catch(() => {
        // An empty list would read as "nothing was deleted", which is a claim
        // this page cannot make when the request failed.
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [live, refreshToken]);

  if (!live) return null;

  const stamp = (iso: string): string => {
    const parsed = Date.parse(iso);
    if (Number.isNaN(parsed)) return iso.slice(0, 10);
    return new Date(parsed).toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  return (
    <div className="mt-5">
      <Section
        title={t("deleted.title")}
        description={t("deleted.description")}
      >
        {failed ? (
          <p className="text-[13px] text-fail">{t("deleted.unavailable")}</p>
        ) : entries.length === 0 ? (
          <p className="text-[13px] text-ink-2">{t("deleted.empty")}</p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="text-[12px] text-ink-3">
                <th scope="col" className="pb-2 font-medium">
                  {t("deleted.target")}
                </th>
                <th scope="col" className="pb-2 font-medium">
                  {t("deleted.score")}
                </th>
                <th scope="col" className="pb-2 font-medium">
                  {t("deleted.taken")}
                </th>
                <th scope="col" className="pb-2 font-medium">
                  {t("deleted.when")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="max-w-[280px] truncate py-2 pr-3">
                    {entry.target}
                  </td>
                  <td className="tabular py-2 pr-3">{entry.score}</td>
                  <td className="py-2 pr-3 text-ink-2">
                    {stamp(entry.finishedAt)}
                  </td>
                  <td className="py-2 text-ink-2">{stamp(entry.deletedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}
