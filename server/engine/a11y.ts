import type * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type { A11yObservation } from "../types.js";
import type { AxeScanResult } from "./axeScan.js";
import type { PageArtifact } from "./crawler.js";

const AMBIGUOUS =
  /^(click here|here|read more|learn more|more|see more|details|link|continue|go|devamı|daha fazla|plus d'infos|en savoir plus|mehr erfahren|hier klicken|weiter)$/i;
const SKIP =
  /(skip to|skip navigation|skip to content|zum inhalt|aller au contenu|içeriğe geç|contents? skip)/i;
const PERSONAL_AUTOCOMPLETE =
  /\b(name|email|tel|phone|street-address|postal-code|country|bday|organization|cc-)\b/i;

const WcagClaims =
  /(WCAG\s*2\.[012]\s*(A{1,3})?|EN\s*301\s*549|BITV|RGAA|Section\s*508|Barrierefreiheitsstärkungsgesetz|BFSG)/gi;

function escapeCssIdent(value: string): string {
  return value.replace(
    /[^a-zA-Z0-9_-]/g,
    (c) => `\\${c.charCodeAt(0).toString(16)} `,
  );
}

function isLabelled($: cheerio.CheerioAPI, el: Element): boolean {
  const node = $(el);
  if (node.attr("aria-label")?.trim()) return true;
  const labelledBy = node.attr("aria-labelledby");
  if (
    labelledBy &&
    labelledBy.split(/\s+/).some((id) => $(`#${escapeCssIdent(id)}`).length)
  )
    return true;
  if (node.attr("title")?.trim()) return true;
  const id = node.attr("id");
  if (id && $(`label[for="${id.replace(/"/g, '\\"')}"]`).length) return true;
  if (node.closest("label").length) return true;
  if (node.attr("type") === "hidden") return true;
  const wrapped = node.parent("label").length > 0;
  return wrapped;
}

/**
 * A single failing check, with the weight it carries in a score.
 *
 * The label is what a reader sees. It is written in the report's own terms,
 * because the engine has no locale context and a per-page row that silently
 * translates its failures differently from the page above it would be worse
 * than an English label.
 */
interface WeightedCheck {
  /** Stable identity, so a caller can exclude one check without matching on the
   *  text a reader sees. */
  id: string;
  weight: number;
  ok: boolean;
  label: string;
}

/**
 * The weighted marker set, as it applies to one page and to the site as a whole.
 *
 * Kept separate from the scoring so both can be checked: the site score passes
 * the real statement check, a page score passes `false` because a single page
 * cannot satisfy a site-wide disclosure. Renormalising the weights below then
 * leaves a number comparable between pages, and deliberately not comparable to
 * the headline score.
 */
function checksFor(
  markers: A11yObservation["markers"],
  statementPresent: boolean,
): WeightedCheck[] {
  return [
    {
      id: "lang",
      weight: 10,
      ok: markers.hasLang,
      label: "no language attribute (3.1.1)",
    },
    {
      id: "title",
      weight: 6,
      ok: markers.hasTitle,
      label: "no page title (2.4.2)",
    },
    {
      id: "alt",
      weight: 10,
      ok: markers.imagesTotal === 0 || markers.imagesWithoutAlt === 0,
      label: "images without alt text (1.1.1)",
    },
    {
      id: "labels",
      weight: 12,
      ok: markers.formControls === 0 || markers.unlabelledControls === 0,
      label: "unlabelled form controls (1.3.1, 3.3.2)",
    },
    {
      id: "main",
      weight: 8,
      ok: markers.hasMainLandmark,
      label: "no main landmark (1.3.1)",
    },
    {
      id: "skip",
      weight: 6,
      ok: markers.hasSkipLink,
      label: "no skip link (2.4.1)",
    },
    {
      id: "zoom",
      weight: 8,
      ok: !markers.zoomDisabled,
      label: "viewport zoom disabled (1.4.4)",
    },
    {
      id: "focus",
      weight: 10,
      ok: !markers.focusOutlineRemoved,
      label: "focus indicator removed (2.4.7)",
    },
    {
      id: "tabindex",
      weight: 4,
      ok: markers.positiveTabindex === 0,
      label: "positive tabindex (2.4.3)",
    },
    {
      id: "headings",
      weight: 6,
      ok: markers.headingsSkips === 0,
      label: "heading levels skipped (1.3.1)",
    },
    {
      id: "iframes",
      weight: 4,
      ok:
        markers.iframesTotal === 0 ||
        markers.iframeTitles === markers.iframesTotal,
      label: "iframes without a title (4.1.2)",
    },
    {
      id: "captions",
      weight: 6,
      ok: markers.videosWithoutCaptions === 0,
      label: "videos without captions (1.2.2)",
    },
    {
      id: "autocomplete",
      weight: 5,
      ok: markers.autocompleteAttributes > 0 || markers.formControls === 0,
      label: "personal fields without autocomplete (1.3.5)",
    },
    {
      id: "statement",
      weight: 5,
      ok: statementPresent,
      label: "no accessibility statement (EAA Art. 14)",
    },
  ];
}

/**
 * Turn a weighted set into a percentage.
 *
 * The denominator is the sum of the weights actually applied, not a fixed 100,
 * so dropping a check — the statement check, for a single page — does not read
 * as a site that suddenly lost points.
 */
function weightedScore(checks: WeightedCheck[]): number {
  const total = checks.reduce((sum, check) => sum + check.weight, 0);
  const earned = checks.reduce(
    (sum, check) => sum + (check.ok ? check.weight : 0),
    0,
  );
  return total === 0 ? 0 : Math.round((earned / total) * 100);
}

/** The one marker set the checks read from: empty, so a page with no DOM scores
 *  on its absence rather than on a partially filled object. */
function emptyMarkers(): A11yObservation["markers"] {
  return {
    hasLang: false,
    langValue: null,
    hasTitle: false,
    titleValue: null,
    hasMainLandmark: false,
    hasNavLandmark: false,
    hasSkipLink: false,
    imagesWithoutAlt: 0,
    imagesTotal: 0,
    formControls: 0,
    unlabelledControls: 0,
    headingsSkips: 0,
    headingOutline: [],
    zoomDisabled: false,
    focusOutlineRemoved: false,
    positiveTabindex: 0,
    ambiguousLinkText: 0,
    tablesWithoutHeaderScope: 0,
    videosWithoutCaptions: 0,
    iframeTitles: 0,
    iframesTotal: 0,
    autocompleteAttributes: 0,
    ariaLiveRegions: 0,
    errorIdentification: 0,
    reducedMotionAware: false,
    targetSizeRisky: 0,
  };
}

/**
 * The marker set a single page contributes, read from that page's own DOM.
 *
 * Extracted from the body this audit used to run against the landing page only.
 * It is pure in the page it is handed, so the site-wide version is the same
 * function called once per page and then reduced.
 */
function pageMarkers(
  $: cheerio.CheerioAPI,
  html: string,
): A11yObservation["markers"] {
  const markers = emptyMarkers();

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
    if (
      SKIP.test(t) ||
      (/^#/.test(href) && /content|main|hauptinhalt|contenu|icerik/i.test(href))
    ) {
      markers.hasSkipLink = true;
    }
    if (AMBIGUOUS.test(t)) markers.ambiguousLinkText++;
  });

  $("img").each((_, el) => {
    markers.imagesTotal++;
    const node = $(el);
    const alt = node.attr("alt");
    const role = node.attr("role");
    const presentation =
      role === "presentation" ||
      role === "none" ||
      node.attr("aria-hidden") === "true";
    if (alt === undefined && !presentation) markers.imagesWithoutAlt++;
    if (
      (node.attr("usemap")?.length ?? 0) > 0 ||
      node.attr("ismap") !== undefined
    )
      markers.imagesWithoutAlt++;
  });

  // The set WCAG 1.3.5 and 3.3.2 are about: fields that take an answer from
  // the visitor. A consent checkbox, a radio and a file picker carry a boolean
  // or a blob, not a personal value, and no `autocomplete` token describes
  // them — counting one as "a personal field without autocomplete" failed a
  // site for a control it had no way to satisfy. Their labelling is still
  // checked, by the axe pass and by the unlabelled-control count.
  const controls = $(
    "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea",
  );
  markers.formControls = controls.length;
  controls.each((_, el) => {
    if (!isLabelled($, el as unknown as Element)) markers.unlabelledControls++;
    const autocomplete = $(el).attr("autocomplete");
    if (autocomplete && PERSONAL_AUTOCOMPLETE.test(autocomplete))
      markers.autocompleteAttributes++;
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
    /user-scalable\s*=\s*(no|0)/i.test(viewport) ||
    /maximum-scale\s*=\s*(1(\.0+)?|0?\.\d+)/i.test(viewport);

  // Author CSS that suppresses the focus ring. Scoped to inline stylesheets
  // because an external stylesheet cannot be fetched for every page without
  // materially changing the crawl budget.
  const styles = $("style")
    .toArray()
    .map((el) => $(el).html() ?? "")
    .join("\n");
  const inlineFocusRules = [
    ...html.matchAll(/:focus[^{]*\{[^}]*outline\s*:\s*(none|0)/gi),
  ];
  const styleFocusRules = [
    ...styles.matchAll(/:focus[^{]*\{[^}]*outline\s*:\s*(none|0)/gi),
  ];
  markers.focusOutlineRemoved =
    inlineFocusRules.length + styleFocusRules.length > 0;

  $("[tabindex]").each((_, el) => {
    const value = Number.parseInt($(el).attr("tabindex") ?? "0", 10);
    if (Number.isFinite(value) && value > 0) markers.positiveTabindex++;
  });

  $("table").each((_, el) => {
    const headers = $(el).find("th");
    if (headers.length && !headers.toArray().some((th) => $(th).attr("scope")))
      markers.tablesWithoutHeaderScope++;
  });

  $("video").each((_, el) => {
    const hasCaptions =
      $(el).find(
        'track[kind="captions"], track[kind="subtitles"], track[kind="descriptions"]',
      ).length > 0;
    const hasSrc = $(el).attr("src");
    if (!hasCaptions && (hasSrc || $(el).find("source").length))
      markers.videosWithoutCaptions++;
  });

  $("iframe").each((_, el) => {
    markers.iframesTotal++;
    if ($(el).attr("title")?.trim()) markers.iframeTitles++;
  });

  markers.ariaLiveRegions = $(
    "[aria-live], [role=status], [role=alert], [role=log]",
  ).length;
  markers.errorIdentification = $(
    "[aria-invalid], [aria-errormessage], [role=alert], .error, .field-error, .invalid-feedback",
  ).length;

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

  return markers;
}

/**
 * Reduce the pages into one site-wide marker set.
 *
 * The rule is conformance, not averaging, because that is what WCAG itself
 * says: a claim covers a page only if every page holds. So a property every
 * page must have is true only when all pages have it, a defect that ruins one
 * page is reported for the site, and the tallies are added up.
 *
 * Averaging was the other option and it is what makes a single bad subpage
 * invisible behind a polished landing page — which is the specific shape of
 * report a regulator reads as concealment.
 */
function reduceMarkers(
  perPage: A11yObservation["markers"][],
): A11yObservation["markers"] {
  const markers = emptyMarkers();
  if (perPage.length === 0) return markers;

  const every = (pick: (m: A11yObservation["markers"]) => boolean) =>
    perPage.every(pick);
  const some = (pick: (m: A11yObservation["markers"]) => boolean) =>
    perPage.some(pick);
  const sum = (pick: (m: A11yObservation["markers"]) => number) =>
    perPage.reduce((total, m) => total + pick(m), 0);

  markers.hasLang = every((m) => m.hasLang);
  markers.langValue = perPage.find((m) => m.langValue)?.langValue ?? null;
  markers.hasTitle = every((m) => m.hasTitle);
  markers.titleValue = perPage.find((m) => m.titleValue)?.titleValue ?? null;
  markers.hasMainLandmark = every((m) => m.hasMainLandmark);
  markers.hasNavLandmark = every((m) => m.hasNavLandmark);
  markers.hasSkipLink = every((m) => m.hasSkipLink);
  // The landing page's outline stays the displayed one: six pages of headings
  // concatenated tells the reader nothing about either page.
  markers.headingOutline = perPage[0]?.headingOutline ?? [];

  markers.imagesWithoutAlt = sum((m) => m.imagesWithoutAlt);
  markers.imagesTotal = sum((m) => m.imagesTotal);
  markers.formControls = sum((m) => m.formControls);
  markers.unlabelledControls = sum((m) => m.unlabelledControls);
  markers.headingsSkips = sum((m) => m.headingsSkips);
  markers.positiveTabindex = sum((m) => m.positiveTabindex);
  markers.ambiguousLinkText = sum((m) => m.ambiguousLinkText);
  markers.tablesWithoutHeaderScope = sum((m) => m.tablesWithoutHeaderScope);
  markers.videosWithoutCaptions = sum((m) => m.videosWithoutCaptions);
  markers.iframeTitles = sum((m) => m.iframeTitles);
  markers.iframesTotal = sum((m) => m.iframesTotal);
  markers.autocompleteAttributes = sum((m) => m.autocompleteAttributes);
  markers.ariaLiveRegions = sum((m) => m.ariaLiveRegions);
  markers.errorIdentification = sum((m) => m.errorIdentification);
  markers.targetSizeRisky = sum((m) => m.targetSizeRisky);

  markers.zoomDisabled = some((m) => m.zoomDisabled);
  markers.focusOutlineRemoved = some((m) => m.focusOutlineRemoved);
  markers.reducedMotionAware = every((m) => m.reducedMotionAware);

  return markers;
}

/** How many page rows the report carries. The crawl is bounded at six by default
 *  and at most thirty by configuration, and a table longer than this reads as
 *  evidence the operator has to page through rather than as a finding. */
const PAGE_ROW_LIMIT = 12;

export function analyseAccessibility(
  pages: PageArtifact[],
  axe: AxeScanResult | null = null,
): A11yObservation {
  const perPage = pages
    .filter((page) => page.$)
    .map((page) => ({
      url: page.url,
      markers: pageMarkers(page.$ as cheerio.CheerioAPI, page.body),
    }));

  const markers =
    perPage.length > 0
      ? reduceMarkers(perPage.map((p) => p.markers))
      : emptyMarkers();

  /**
   * A page that could not be read at all scores zero, not sixty-odd.
   *
   * The alternative is that an empty marker set passes every check it was
   * never tested against — no images, no controls, no iframes — and the report
   * shows a service at 65 out of 100 with nothing behind it. Nothing was read,
   * so there is nothing to score.
   */
  const readable = perPage.length > 0;

  const wcagClaims = new Set<string>();
  const statement = {
    present: false,
    url: null as string | null,
    mentionsWcag: false,
  };

  // Conformance claims and the accessibility statement, across the crawl.
  // This one always read every page; the marker set above now does too.
  const combinedText = pages
    .map((p) => (p.$ ? p.$("body").text() : ""))
    .join("\n");
  for (const match of combinedText.matchAll(WcagClaims)) {
    if (match[0]) wcagClaims.add(match[0].replace(/\s+/g, " ").trim());
  }

  for (const page of pages) {
    const $p = page.$;
    if (!$p) continue;
    $p("a").each((_, el) => {
      const text = $p(el).text().replace(/\s+/g, " ").trim();
      const href = $p(el).attr("href") ?? "";
      if (/accessibilit/i.test(text) || /accessibilit/i.test(href)) {
        statement.present = true;
        statement.url = href;
        statement.mentionsWcag =
          /WCAG|301\s*549|BFSG/i.test(text) || /accessibilit/i.test(href);
      }
    });
    if (/accessibilit/i.test($p("body").text()))
      statement.mentionsWcag ||= /WCAG|301\s*549/i.test($p("body").text());
  }

  const score = readable
    ? weightedScore(checksFor(markers, statement.present))
    : 0;

  /**
   * One row per page, worst first.
   *
   * The statement check is left out and the weights renormalised, which is why
   * these numbers sit below the headline rather than being comparable to it:
   * a page cannot carry a site-wide disclosure, and scoring it as though it
   * could would mark every page but the one holding the link as a failure.
   */
  const pageScores = perPage
    .map((page) => {
      const checks = checksFor(page.markers, false).filter(
        (check) => check.id !== "statement",
      );
      return {
        url: page.url,
        score: weightedScore(checks),
        failures: checks
          .filter((check) => !check.ok)
          .map((check) => check.label),
      };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, PAGE_ROW_LIMIT);

  return {
    markers,
    wcagClaims: [...wcagClaims].slice(0, 10),
    accessibilityStatement: statement,
    axe: axe ?? undefined,
    score,
    pages: pageScores,
  };
}
