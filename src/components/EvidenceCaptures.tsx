import { useEffect, useState } from "react";
import type { AuditResult } from "../types";
import type { Locale, T } from "../i18n";
import { endpoint, isFrozen } from "../api";
import { authorizationHeader } from "../lib/token";
import {
  capturesOf,
  captureProvenanceLine,
  captureRedactionLine,
  captureUnseenLine,
} from "../shared/captures";

/**
 * The crawled pages as the browser actually painted them.
 *
 * The rest of the evidence is textual — headers, signatures, a ledger entry —
 * and every part of it has to be argued for. A picture settles the argument
 * the text cannot: whether the consent banner was above the fold, whether the
 * page rendered at all, whether the "challenge cleared" claim looks like a
 * website or like a gate.
 *
 * Captures only exist for pages read through the real browser, and only when
 * persistence is on, so both absences are stated rather than left to look like
 * a defect.
 *
 * The bytes are fetched here rather than pointed at by an `<img src>`, and that
 * is not a style choice. A deployed engine requires `Authorization: Bearer
 * <token>` on this route — captures are a customer's pages — and an image
 * element cannot send a header. The first attempt used a plain `src`, first
 * relative and then through `endpoint`, and the result on the live console was
 * an empty section: every capture present, every one of them 401, and the error
 * handler below was the only thing that ran. A fetch carries the token, and the
 * object URL it hands back is local to the page and revoked when the report
 * closes.
 *
 * Under each picture: when it was taken, in what viewport, what the digest of
 * the bytes is — and, when the engine was configured to blur personal data out,
 * that it did. Provenance is printed by the same helpers the dossier uses, so
 * the screen and the paper cannot end up telling two stories about one file.
 */
export function EvidenceCaptures({
  result,
  locale,
  t,
  shareToken,
  sharePassword,
}: {
  result: AuditResult;
  locale: Locale;
  t: T;
  /** The link this report was opened under, when it was opened from one. A
   *  share link is opened by somebody with no operator token, so the link's own
   *  token is the credential on the capture route (see /api/share/:token/
   *  captures/:file). Without it, a shared report showed every picture as a
   *  failed tile. */
  shareToken?: string;
  /** Password for a protected share link; sent on the capture request. */
  sharePassword?: string;
}) {
  const [sources, setSources] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    // Every picture, not one per page: the consent probe files two — the visit
    // as met and the page after the refusal — and the pair is the evidence.
    const files = result.crawl.pages.flatMap((page) =>
      capturesOf(page).map((capture) => capture.file),
    );

    /*
     * The public demo has no store to read captures from.
     *
     * Its record comes from the demo route's stream, and the capture route is
     * behind the operator token — so fetching each picture produced a 401 in the
     * console and a section that reads as a broken report rather than as a
     * boundary the visitor was told about. Skipped outright: what the demo
     * cannot show is absent, not failed.
     */
    if (isFrozen()) {
      setFailed(new Set(files));
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      for (const file of files) {
        try {
          const baseUrl = shareToken
            ? endpoint(
                `/api/share/${encodeURIComponent(shareToken)}/captures/${encodeURIComponent(file)}`,
              )
            : endpoint(
                `/api/audits/${result.id}/screenshots/${encodeURIComponent(file)}`,
              );
          const captureUrl =
            shareToken && sharePassword
              ? `${baseUrl}?password=${encodeURIComponent(sharePassword)}`
              : baseUrl;
          const response = await fetch(captureUrl, {
            headers: shareToken ? undefined : authorizationHeader(),
            cache: "no-store",
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const objectUrl = URL.createObjectURL(await response.blob());
          if (cancelled) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          created.push(objectUrl);
          setSources((current) => ({ ...current, [file]: objectUrl }));
        } catch {
          if (!cancelled) setFailed((current) => new Set(current).add(file));
        }
      }
    })();

    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [result, shareToken, sharePassword]);

  const captures = result.crawl.pages.flatMap((page) =>
    capturesOf(page)
      .filter((capture) => !failed.has(capture.file))
      .map((capture) => ({
        capture,
        file: capture.file,
        source: capture.source,
        url: page.url,
        status: page.status,
        title: page.title,
      })),
  );

  return (
    <ul className="grid gap-4 sm:grid-cols-2" role="list">
      {captures.map((capture) => {
        const provenance = captureProvenanceLine(capture.capture, locale, t);
        const blurred = captureRedactionLine(capture.capture, t);
        const unread = captureUnseenLine(capture.capture, t);
        return (
          <li
            key={capture.file}
            className="overflow-hidden rounded-[var(--r-control)] border border-line-soft bg-surface"
          >
            {sources[capture.file] ? (
              <img
                src={sources[capture.file]}
                alt={`${t("captures.alt")}: ${capture.url}`}
                className="block w-full bg-surface-2"
              />
            ) : (
              <div
                className="h-40 w-full animate-pulse bg-surface-2"
                aria-hidden="true"
              />
            )}
            <div className="px-3.5 py-3">
              <p className="truncate text-[12.5px] font-medium text-ink">
                {capture.title ?? capture.url}
              </p>
              <p className="tabular mt-0.5 truncate text-[11.5px] text-ink-3">
                {capture.status} · {capture.url}
                {/* Two cards share a page when the probe filed a refusal, so the
                  one that shows the state after it says which it is. */}
                {capture.source === "consent-reject"
                  ? ` · ${t("consent.reject")}`
                  : ""}
              </p>
              {provenance && (
                <p
                  className="tabular mt-1 break-all text-[11px] text-ink-4"
                  title={capture.capture.sha256}
                >
                  {provenance}
                </p>
              )}
              {blurred && (
                <p className="mt-1 text-[11px] font-medium text-ink-2">
                  {blurred}
                </p>
              )}
              {unread && (
                <p className="mt-1 text-[11px] font-medium text-ink-2">
                  {unread}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
