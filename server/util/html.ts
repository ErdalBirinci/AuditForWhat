import * as cheerio from "cheerio";

/**
 * Parse an HTML document with htmlparser2 rather than parse5.
 *
 * Cheerio's default HTML parser is spec-accurate and slow: on a 1.2 MB
 * JavaScript-rendered page it spends several times longer building the tree
 * than reading the response spent on the network. Audits of such pages run on
 * a small worker, where that parse blocks the event loop — request timeouts fire
 * late, concurrent pages stall behind one parse, and a crawl that should take a
 * minute stretches past the stream's lifetime.
 *
 * htmlparser2 in HTML mode (not XML mode) builds the same queryable tree — the
 * element and attribute names, the body, the scripts and links — roughly six
 * times faster on the same document. It is Cheerio's own bundled parser; the
 * option is marked internal only because the default changed to parse5.
 */
export function loadHtml(html: string): cheerio.CheerioAPI {
  return cheerio.load(html, {
    xmlMode: false,
    _useHtmlParser2: true,
  } as cheerio.CheerioOptions & { _useHtmlParser2?: boolean });
}
