import type * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type { A11yObservation } from "../types.js";
import type { PageArtifact } from "./crawler.js";

const AMBIGUOUS = /^(click here|here|read more|learn more|more|see more|details|link|continue|go|devamı|daha fazla|plus d'infos|en savoir plus|mehr erfahren|hier klicken|weiter)$/i;
const SKIP = /(skip to|skip navigation|skip to content|zum inhalt|aller au contenu|içeriğe geç|contents? skip)/i;
const PERSONAL_AUTOCOMPLETE = /\b(name|email|tel|phone|street-address|postal-code|country|bday|organization|cc-)\b/i;

const WcagClaims = /(WCAG\s*2\.[012]\s*(A{1,3})?|EN\s*301\s*549|BITV|RGAA|Section\s*508|Barrierefreiheitsstärkungsgesetz|BFSG)/gi;

function escapeCssIdent(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `);
}

function isLabelled($: cheerio.CheerioAPI, el: Element): boolean {
  const node = $(el);
  if (node.attr("aria-label")?.trim()) return true;
  const labelledBy = node.attr("aria-labelledby");
  if (labelledBy && labelledBy.split(/\s+/).some((id) => $(`#${escapeCssIdent(id)}`).length)) return true;
  if (node.attr("title")?.trim()) return true;
  const id = node.attr("id");
  if (id && $(`label[for="${id.replace(/"/g, '\\"')}"]`).length) return true;
  if (node.closest("label").length) return true;
  if (node.attr("type") === "hidden") return true;
  const wrapped = node.parent("label").length > 0;
  return wrapped;
}

export function analyseAccessibility(pages: PageArtifact[]): A11yObservation {
  const primary = pages[0];
  const $ = primary?.$;
  const html = primary?.body ?? "";

  const markers: A11yObservation["markers"] = {
    hasLang: false, langValue: null,
    hasTitle: false, titleValue: null,
    hasMainLandmark: false, hasNavLandmark: false, hasSkipLink: false,
    imagesWithoutAlt: 0, imagesTotal: 0,
    formControls: 0, unlabelledControls: 0,
    headingsSkips: 0, headingOutline: [],
    zoomDisabled: false, focusOutlineRemoved: false, positiveTabindex: 0,
    ambiguousLinkText: 0, tablesWithoutHeaderScope: 0, videosWithoutCaptions: 0,
    iframeTitles: 0, iframesTotal: 0,
    autocompleteAttributes: 0, ariaLiveRegions: 0, errorIdentification: 0,
    reducedMotionAware: false, targetSizeRisky: 0,
  };

  const wcagClaims = new Set<string>();
  const statement = { present: false, url: null as string | null, mentionsWcag: false };

  if (!$) {
    return { markers, wcagClaims: [], accessibilityStatement: statement, score: 0 };
  }

  const lang = $("html").attr("lang")?.trim() ?? null;
  markers.hasLang = Boolean(lang && lang.length >= 2);
  markers.langValue = lang;

  const title = $("title").first().text().trim();
  markers.hasTitle = title.length > 0;
  markers.titleValue = title || null;

  markers.hasMainLandmark = $("main, [role=main]").length > 0;
  markers.hasNavLandmark = $("nav, [role=navigation]").length > 0;

  $("a").each((_, el) => {
    const t = $(el).text().replace(/\s+/g, " ").trim();
    const href = $(el).attr("href") ?? "";
    if (SKIP.test(t) || (/^#/.test(href) && /content|main|hauptinhalt|contenu|icerik/i.test(href))) {
      markers.hasSkipLink = true;
    }
    if (AMBIGUOUS.test(t)) markers.ambiguousLinkText++;
  });

  $("img").each((_, el) => {
    markers.imagesTotal++;
    const node = $(el);
    const alt = node.attr("alt");
    const role = node.attr("role");
    const presentation = role === "presentation" || role === "none" || node.attr("aria-hidden") === "true";
    if (alt === undefined && !presentation) markers.imagesWithoutAlt++;
    if ((node.attr("usemap")?.length ?? 0) > 0 || node.attr("ismap") !== undefined) markers.imagesWithoutAlt++;
  });

  const controls = $("input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]), select, textarea");
  markers.formControls = controls.length;
  controls.each((_, el) => {
    if (!isLabelled($, el as unknown as Element)) markers.unlabelledControls++;
    const autocomplete = $(el).attr("autocomplete");
    if (autocomplete && PERSONAL_AUTOCOMPLETE.test(autocomplete)) markers.autocompleteAttributes++;
  });

  const headings: { level: number; text: string }[] = [];
  $("h1,h2,h3,h4,h5,h6").each((_, el) => {
    const level = Number.parseInt(el.name.slice(1), 10);
    const text = $(el).text().replace(/\s+/g, " ").trim();
    headings.push({ level, text });
    if (text) markers.headingOutline.push(`${level}. ${text.slice(0, 72)}`);
  });
  let previous = 0;
  for (const heading of headings) {
    if (previous && heading.level > previous + 1) markers.headingsSkips++;
    previous = heading.level;
  }

  const viewport = $('meta[name="viewport"]').attr("content") ?? "";
  markers.zoomDisabled =
    /user-scalable\s*=\s*(no|0)/i.test(viewport) || /maximum-scale\s*=\s*(1(\.0+)?|0?\.\d+)/i.test(viewport);

  // Author CSS that suppresses the focus ring. Scoped to inline stylesheets
  // because an external stylesheet cannot be fetched for every page without
  // materially changing the crawl budget.
  const styles = $("style").toArray().map((el) => $(el).html() ?? "").join("\n");
  const inlineFocusRules = [...html.matchAll(/:focus[^{]*\{[^}]*outline\s*:\s*(none|0)/gi)];
  const styleFocusRules = [...styles.matchAll(/:focus[^{]*\{[^}]*outline\s*:\s*(none|0)/gi)];
  markers.focusOutlineRemoved = inlineFocusRules.length + styleFocusRules.length > 0;

  $("[tabindex]").each((_, el) => {
    const value = Number.parseInt($(el).attr("tabindex") ?? "0", 10);
    if (Number.isFinite(value) && value > 0) markers.positiveTabindex++;
  });

  $("table").each((_, el) => {
    const headers = $(el).find("th");
    if (headers.length && !headers.toArray().some((th) => $(th).attr("scope"))) markers.tablesWithoutHeaderScope++;
  });

  $("video").each((_, el) => {
    const hasCaptions = $(el).find('track[kind="captions"], track[kind="subtitles"], track[kind="descriptions"]').length > 0;
    const hasSrc = $(el).attr("src");
    if (!hasCaptions && (hasSrc || $(el).find("source").length)) markers.videosWithoutCaptions++;
  });

  $("iframe").each((_, el) => {
    markers.iframesTotal++;
    if ($(el).attr("title")?.trim()) markers.iframeTitles++;
  });

  markers.ariaLiveRegions = $("[aria-live], [role=status], [role=alert], [role=log]").length;
  markers.errorIdentification =
    $("[aria-invalid], [aria-errormessage], [role=alert], .error, .field-error, .invalid-feedback").length;

  markers.reducedMotionAware = /prefers-reduced-motion/i.test(styles + html);

  // Buttons and links whose explicit inline box is smaller than the 24 by 24
  // CSS pixel minimum of WCAG 2.2 SC 2.5.8. Reported as a candidate, because
  // padding outside the declared box is invisible to static analysis.
  $("button, a").each((_, el) => {
    const style = $(el).attr("style") ?? "";
    const w = /width\s*:\s*(\d{1,3})px/i.exec(style);
    const h = /height\s*:\s*(\d{1,3})px/i.exec(style);
    if (w && h) {
      const width = Number.parseInt(w[1] as string, 10);
      const height = Number.parseInt(h[1] as string, 10);
      if (width < 24 || height < 24) markers.targetSizeRisky++;
    }
  });

  // Conformance claims and the accessibility statement, across the crawl.
  const combinedText = pages.map((p) => (p.$ ? p.$("body").text() : "")).join("\n");
  for (const match of combinedText.matchAll(WcagClaims)) {
    if (match[0]) wcagClaims.add(match[0].replace(/\s+/g, " ").trim());
  }
  markers.ariaLiveRegions = markers.ariaLiveRegions;

  for (const page of pages) {
    const $p = page.$;
    if (!$p) continue;
    $p("a").each((_, el) => {
      const text = $p(el).text().replace(/\s+/g, " ").trim();
      const href = $p(el).attr("href") ?? "";
      if (/accessibilit/i.test(text) || /accessibilit/i.test(href)) {
        statement.present = true;
        statement.url = href;
        statement.mentionsWcag = /WCAG|301\s*549|BFSG/i.test(text) || /accessibilit/i.test(href);
      }
    });
    if (/accessibilit/i.test($p("body").text())) statement.mentionsWcag ||= /WCAG|301\s*549/i.test($p("body").text());
  }

  const checks: [number, boolean][] = [
    [10, markers.hasLang],
    [6, markers.hasTitle],
    [10, markers.imagesTotal === 0 || markers.imagesWithoutAlt === 0],
    [12, markers.formControls === 0 || markers.unlabelledControls === 0],
    [8, markers.hasMainLandmark],
    [6, markers.hasSkipLink],
    [8, !markers.zoomDisabled],
    [10, !markers.focusOutlineRemoved],
    [4, markers.positiveTabindex === 0],
    [6, markers.headingsSkips === 0],
    [4, markers.iframesTotal === 0 || markers.iframeTitles === markers.iframesTotal],
    [6, markers.videosWithoutCaptions === 0],
    [5, markers.autocompleteAttributes > 0 || markers.formControls === 0],
    [5, statement.present],
  ];
  const total = checks.reduce((sum, [weight]) => sum + weight, 0);
  const earned = checks.reduce((sum, [weight, ok]) => sum + (ok ? weight : 0), 0);
  const score = Math.round((earned / total) * 100);

  return { markers, wcagClaims: [...wcagClaims].slice(0, 10), accessibilityStatement: statement, score };
}
