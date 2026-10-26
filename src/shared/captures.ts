import type { CrawlPage, PageCapture } from "../../server/types.js";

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
