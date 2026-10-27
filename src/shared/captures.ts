import type { CrawlPage, PageCapture } from "../../server/types.js";
import type { Locale, T } from "../i18n";

/**
 * Every picture of a page, whichever shape the record was written in.
 *
 * `captures` is the current field, but two older shapes exist and both are still
 * reachable: a stored audit written before a page could hold more than one
 * picture names its single capture in `screenshot` (with the pass in
 * `captureSource`, which is itself optional), and the committed sample names
 * none at all. Every reader goes through here rather than deciding for itself,
 * because the two failures are both silent — a page with a picture rendered as
 * if it had none, or the same picture printed twice.
 *
 * The fallback source is the crawl's transport: it is the only pass that filed
 * a capture before this field existed.
 */
export function capturesOf(page: CrawlPage): PageCapture[] {
  if (page.captures && page.captures.length > 0) return page.captures;
  if (!page.screenshot) return [];
  return [{ file: page.screenshot, source: page.captureSource ?? "crawl" }];
}

/**
 * When a picture was taken and what it can be checked against, in one line.
 *
 * One function for both places that print it — the console beside the image and
 * the dossier under it — because the two saying different things about the same
 * bytes is the failure mode that matters here: a reader comparing the screen to
 * the paper would find two stories and trust neither.
 *
 * `null` when the record carries no digest, which is every capture filed before
 * this provenance existed and no capture filed after it. The line is not printed
 * short or empty in that case: an absent digest printed as a blank would read as
 * a digest, and "not recorded" is a fact about the record rather than about the
 * picture.
 *
 * The hash is printed truncated. A full sha256 is eight lines of hex on paper,
 * and the reader who wants to verify the file hashes the file — the line is an
 * address, not a proof.
 */
export function captureProvenanceLine(
  capture: Pick<PageCapture, "capturedAt" | "viewport" | "sha256">,
  locale: Locale,
  t: T,
): string | null {
  if (!capture.sha256) return null;
  return t("captures.provenance")
    .replace(
      "{when}",
      capture.capturedAt
        ? new Date(capture.capturedAt).toLocaleString(locale)
        : t("captures.undated"),
    )
    .replace(
      "{size}",
      capture.viewport
        ? `${capture.viewport.width}×${capture.viewport.height}`
        : t("captures.unmeasured"),
    )
    .replace("{hash}", capture.sha256.slice(0, 16));
}

/**
 * The note under a capture whose personal data was blurred out.
 *
 * Said out loud rather than left to be inferred from the picture: a blurred
 * screenshot a reader does not know was blurred is read as a page that failed to
 * render, which is a claim about the site that this audit never made.
 */
export function captureRedactionLine(
  capture: Pick<PageCapture, "redacted" | "redactions">,
  t: T,
): string | null {
  if (!capture.redacted) return null;
  return t("captures.redacted").replace(
    "{count}",
    String(capture.redactions ?? 0),
  );
}
