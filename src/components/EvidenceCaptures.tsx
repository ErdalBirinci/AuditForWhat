import { useState } from "react";
import type { AuditResult } from "../types";
import type { T } from "../i18n";
import { endpoint } from "../api";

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
 * The image is fetched through `endpoint`, which is what makes the section work
 * on the deployment it actually runs on. The console's own bundle can be served
 * from a different origin than the engine — the Pages build is, with
 * `VITE_API_BASE` naming the engine — and a relative `/api/...` src would then
 * be resolved against the static host, answer 404, and be dropped by the error
 * handler below. Every capture existed and none of them appeared, with nothing
 * on screen to say why.
 */
export function EvidenceCaptures({ result, t }: { result: AuditResult; t: T }) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());

  const captures = result.crawl.pages
    .filter((page) => page.screenshot && !failed.has(page.screenshot))
    .map((page) => ({
      file: page.screenshot as string,
      url: page.url,
      status: page.status,
      title: page.title,
      browser: page.transport === "browser" || page.challengeCleared,
    }));

  return (
    <ul className="grid gap-4 sm:grid-cols-2" role="list">
      {captures.map((capture) => (
        <li
          key={capture.file}
          className="overflow-hidden rounded-[var(--r-control)] border border-line-soft bg-surface"
        >
          <img
            src={endpoint(
              `/api/audits/${result.id}/screenshots/${capture.file}`,
            )}
            alt={`${t("captures.alt")}: ${capture.url}`}
            loading="lazy"
            onError={() =>
              setFailed((current) => {
                const next = new Set(current);
                next.add(capture.file);
                return next;
              })
            }
            className="block w-full bg-surface-2"
          />
          <div className="px-3.5 py-3">
            <p className="truncate text-[12.5px] font-medium text-ink">
              {capture.title ?? capture.url}
            </p>
            <p className="tabular mt-0.5 truncate text-[11.5px] text-ink-3">
              {capture.status} · {capture.url}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
