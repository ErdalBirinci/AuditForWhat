import { createHash } from "node:crypto";
import type { Page } from "puppeteer-core";
import { config } from "../config.js";
import type { PageCapture } from "../types.js";

/*
 * The evaluate() callbacks below are serialised and executed inside the
 * browser tab, not in Node. The DOM globals they touch are therefore declared
 * here structurally, instead of pulling the whole DOM lib into the server
 * build.
 */
interface BlurTarget {
  textContent: string | null;
  value?: string;
  contains(other: BlurTarget): boolean;
  style: { filter: string; removeProperty(name: string): void };
  /** The open shadow root this element hosts, when it hosts one. */
  shadowRoot?: BlurRoot | null;
  /** The document inside a frame, when the browser will hand it over. */
  contentDocument?: BlurRoot | null;
  /** The tree this element lives in: the document or a shadow root. */
  getRootNode(): BlurRoot;
}

/**
 * Somewhere text can be found.
 *
 * The page a visitor reads is three kinds of tree at once: the document, the
 * shadow roots components attach to it, and the documents of its frames. A
 * consent interface that draws itself inside a shadow root, or a policy
 * embedded in a frame, is text in the photograph and text this pass has to
 * reach — the top document alone both misses it and then reports a page with
 * nothing to blur.
 */
interface BlurRoot {
  querySelectorAll<E>(selector: string): ArrayLike<E> & Iterable<E>;
  /** Present on a shadow root, naming the element it hangs off. */
  host?: BlurTarget;
  /** Present on a document, which is where a `body` scoped selector works. */
  body?: unknown;
}

declare const document: BlurRoot;
declare const window: {
  __cfwhatBlurred?: Array<{ el: BlurTarget; previous: string }>;
};
declare const navigator: { userAgent: string };
declare const innerWidth: number;
declare const innerHeight: number;

/**
 * One photograph, and everything a reader needs to check it.
 *
 * The bytes alone were the whole capture until now, and that left the strongest
 * question about a picture unanswerable: when was it taken, in what viewport,
 * as what, and is this copy on my screen the same copy the audit filed? An
 * audit is evidence, and evidence whose provenance is a filename is an
 * assertion. The digest answers the copy question without trusting the host
 * that stores the bytes: re-hash the file and compare.
 */
export interface CaptureShot {
  bytes: Uint8Array;
  /** When the browser took it, ISO 8601, to the millisecond. */
  capturedAt: string;
  /** The layout the page was painted in, in CSS pixels; null when unmeasured. */
  viewport: { width: number; height: number } | null;
  /** What the page was told it was — the agent string the site saw. */
  userAgent: string | null;
  /** sha256 of the PNG bytes, lowercase hex. */
  sha256: string;
  /** True when personal data was blurred out before the bytes were taken. */
  redacted: boolean;
  /** Marks blurred, or null when the redaction pass did not run. */
  redactions: number | null;
  /**
   * Frames whose text the pass could not read, or null when it did not run.
   *
   * Zero is a statement, not a blank: the picture was taken with the pass
   * looking and every frame in it handed its document over. A number above zero
   * is the area the pass photographed without being able to read, and nothing
   * in it is blurred — which is a different fact about a page from carrying no
   * personal data at all.
   */
  unseenFrames: number | null;
}

/**
 * The personal data a capture must not carry onto paper.
 *
 * Sources rather than compiled expressions, because the same list has to run in
 * two places: here, and inside the page where the blur is applied. Two lists
 * would drift, and the drift would be invisible — the page would blur less than
 * the report claims it blurred.
 *
 * The set is deliberately narrow. It matches what a page *publishes*: an address
 * someone can be written to, a phone number, an account number, a card-shaped
 * run of digits, and an identifier that is only personal because a label says so
 * ("Steuer-ID 12 345 678 901"). It does not match every long number on a page,
 * because a screenshot in which the statistics, the version strings and the
 * prices are all blurred carries no evidence at all.
 */
export const PERSONAL_PATTERNS = [
  // An address a person can be reached at.
  "[A-Z0-9._%+-]+@(?:[A-Z0-9-]+\\.)+[A-Z]{2,}",
  // An account number in the international IBAN form.
  "\\b[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){2,7} ?[A-Z0-9]{1,4}\\b",
  // A card-shaped run of digits, with the separators people write them with.
  "\\b\\d{4}[ -]?\\d{4}[ -]?\\d{4}[ -]?\\d{1,4}\\b",
  // A number written the international way: +49 30 901820, +1 (555) 123-4567.
  "\\+\\d{1,3}[ .-]?\\(?\\d{1,4}\\)?(?:[ .-]?\\d{2,4}){2,4}",
  // A number written the national way, in the groups an imprint uses.
  "\\b0\\d{2,4}[ .-]\\d{3,4}[ .-]\\d{2,4}(?:[ .-]\\d{2,4})?\\b",
  /*
   * An identifier that is personal because of the word in front of it. The
   * label is required, and it is bounded: an eleven-digit number in a table is a
   * statistic, and the same eleven digits after "TC Kimlik" is a citizen. The
   * bounds are what keep "private" from being read as "VAT" followed by a
   * number, which is the sort of match that blurs a paragraph to no purpose.
   */
  "\\b(?:ssn|social security|tax ?id|vat|steuer(?:-?id|nummer)?|national ?id|tckn|tc ?kimlik|kimlik|passport|ausweis)\\b[^\\n]{0,24}?\\d[\\d ./\\-]{4,}\\d",
  // A card or account number named in words, whose digits carry no separator.
  "\\b(?:card ?number|kart ?no|account ?number|konto(?:nummer)?|iban)\\b[^\\n]{0,24}?\\d[\\d ]{5,}\\d",
];

/**
 * Where in the document the pass looks.
 *
 * Descendants of `body`, and never `body` or `html` themselves: an element is
 * blurred whole, so a matching root would blur the page and file a grey
 * rectangle as evidence. Script and style text is skipped because source code
 * full of numbers is not a person's data, and blurring it would change nothing
 * a reader can see while inflating the count.
 */
const BLUR_SELECTOR =
  "body :not(script):not(style):not(noscript):not(template):not(link):not(meta)";

/** Strong enough that the characters underneath cannot be read back. */
const REDACT_BLUR = "blur(7px)";

/** Ceilings on the pass: a page cannot make an audit hang inside its own blur. */
const REDACT_MAX = 120;
const REDACT_MAX_TEXT = 200_000;

interface CaptureSpec {
  redact: boolean;
  patterns: string[];
  selector: string;
  blur: string;
  max: number;
  maxText: number;
}

/**
 * Take one photograph of a rendered page, with its provenance.
 *
 * Everything the picture is evidence *of* happens in the order it happened: the
 * page is measured and — when the operator asked for it — the personal data in
 * it is blurred, then the bytes are taken, then the blur is lifted. The blur is
 * a real style on real elements rather than a filter over the finished image,
 * because the screenshot is taken by the browser and this process never sees
 * the pixels it is about to file.
 *
 * The undo is not tidiness. A reference shot is taken at the start of the
 * refusal pass and a second one after the decline control was pressed, and the
 * consent probe reads that same page between them; leaving the blur in place
 * would hand the probe a document whose text had been styled away, and the pair
 * of pictures would then differ for a reason the audit never intended.
 *
 * Returns null when there is no picture to file — the screenshot itself failed,
 * the page was mid-navigation, or a blur that was asked for could not be
 * applied. That last one is deliberate: with redaction switched on, an
 * unblurred photograph of a customer's page is the one outcome this function
 * must not produce, and an unreadable capture is reported as a missing one
 * rather than passed off as a safe one.
 */
export async function shoot(
  tab: Page,
  options: { redact?: boolean } = {},
): Promise<CaptureShot | null> {
  const redact = options.redact ?? config.evidence.redactCaptures;
  const spec: CaptureSpec = {
    redact,
    patterns: PERSONAL_PATTERNS,
    selector: BLUR_SELECTOR,
    blur: REDACT_BLUR,
    max: REDACT_MAX,
    maxText: REDACT_MAX_TEXT,
  };

  const info = await tab
    .evaluate((s: CaptureSpec) => {
      const out = {
        width: innerWidth,
        height: innerHeight,
        userAgent: navigator.userAgent,
        marks: 0,
        unseen: 0,
      };
      if (!s.redact) return out;

      /*
       * Every tree the page is made of, walked in the order it is discovered,
       * with the elements found in each kept in that order.
       *
       * Breadth first, so a frame or a shadow root is reached before the pass
       * starts blurring, and deepest-last: the reverse walk below then meets the
       * content of a nested tree before the element that carries it.
       */
      const roots: BlurRoot[] = [document];
      const walked: BlurRoot[] = [document];
      const targets: BlurTarget[] = [];
      let unseen = 0;

      for (let r = 0; r < roots.length; r++) {
        const root = roots[r];
        if (!root) continue;
        /*
         * A shadow root has no `body` to descend from, so the selector that
         * keeps this off the page's own `<html>` would match nothing at all
         * inside one. Everywhere a body exists the body-scoped form is used,
         * which is the whole point of it: blurring the body blurs the page and
         * files a grey rectangle as evidence.
         */
        const selector = root.body
          ? s.selector
          : s.selector.replace(/^body\s+/, "");
        const found = Array.from(
          root.querySelectorAll<BlurTarget>(selector),
        ).concat(
          Array.from(root.querySelectorAll<BlurTarget>("input, textarea")),
        );
        for (let f = 0; f < found.length; f++) {
          const element = found[f];
          if (element) targets.push(element);
        }

        /*
         * A frame the browser did not hand over: another origin, a sandbox
         * without `allow-same-origin`, or one that has not finished loading.
         * Its text is painted into the photograph like any other, and no script
         * on this page can read it, let alone blur it — so it is counted, and
         * the record says how many such areas the picture has.
         */
        const frames = Array.from(
          root.querySelectorAll<BlurTarget>("iframe, frame"),
        );
        for (let f = 0; f < frames.length; f++) {
          const frame = frames[f];
          if (!frame) continue;
          const inside = frame.contentDocument ?? null;
          if (!inside) {
            unseen += 1;
            continue;
          }
          if (walked.indexOf(inside) === -1) {
            walked.push(inside);
            roots.push(inside);
          }
        }

        for (let f = 0; f < found.length; f++) {
          const element = found[f];
          const shadow = element ? (element.shadowRoot ?? null) : null;
          if (shadow && walked.indexOf(shadow) === -1) {
            walked.push(shadow);
            roots.push(shadow);
          }
        }
      }

      const blurred: Array<{ el: BlurTarget; previous: string }> = [];

      /*
       * Backwards, and that is the whole of the "innermost" rule. In document
       * order an ancestor is seen before its descendants, so blurring the first
       * match would take the section that contains the address rather than the
       * line the address is on — and the last ancestor is `body`. Walked in
       * reverse, a child is already blurred by the time its parent is looked at,
       * and a parent holding a blurred child is skipped.
       */
      for (let i = targets.length - 1; i >= 0 && blurred.length < s.max; i--) {
        const element = targets[i];
        if (!element) continue;
        const text = element.textContent || element.value || "";
        if (text.length === 0 || text.length > s.maxText) continue;
        let carries = false;
        for (let p = 0; p < s.patterns.length && !carries; p++) {
          const source = s.patterns[p];
          if (source) carries = new RegExp(source, "i").test(text);
        }
        if (!carries) continue;
        /*
         * Whether a blur already covers this element: blurring it again would
         * be a second grey area where the page has one piece of data.
         *
         * Inside one tree this is `contains`. The walk out through the hosts is
         * for an element that lives in a shadow root, because `contains` is
         * specified over the node tree and browsers do not agree on whether a
         * shadow descendant counts as inside its host — asking the question the
         * same way in both worlds is what makes the answer independent of that.
         *
         * A frame's document has no host, so a blur inside a frame is not
         * matched against an ancestor of the frame. That can cost a redundant
         * mark when a section *and* a frame inside it carry the same datum, and
         * never a missed one, which is the direction this pass may be wrong in.
         *
         * Written out here rather than as a helper for a reason that is not
         * style: this whole callback is serialised into the page, and a
         * function defined inside it is emitted with a name-preserving wrapper
         * — `__name(...)` — that exists in this process and not in the browser,
         * so the pass would throw on its first line and be read as a page with
         * nothing to blur. Found by running it against a real browser, which is
         * the only place it can be found.
         */
        let covered = false;
        for (let b = 0; b < blurred.length && !covered; b++) {
          const blur = blurred[b];
          if (!blur) continue;
          const other = blur.el;
          if (element === other || element.contains(other)) {
            covered = true;
            break;
          }
          let node: BlurRoot | undefined = other.getRootNode();
          while (node) {
            const owner: BlurTarget | undefined = node.host;
            if (!owner) break;
            if (owner === element || element.contains(owner)) {
              covered = true;
              break;
            }
            node = owner.getRootNode();
          }
        }
        if (covered) continue;
        blurred.push({ el: element, previous: element.style.filter || "" });
        element.style.filter = s.blur;
      }

      window.__cfwhatBlurred = blurred;
      return { ...out, marks: blurred.length, unseen };
    }, spec)
    .catch(() => null);

  if (redact && info === null) return null;

  const bytes = await tab
    .screenshot({ type: "png", encoding: "binary" })
    .catch(() => null);

  if (redact) await undoRedaction(tab);
  if (!bytes || bytes.length === 0) return null;

  const sized =
    info && info.width > 0 && info.height > 0
      ? { width: Math.round(info.width), height: Math.round(info.height) }
      : null;

  /*
   * What the pass itself reported, or null when it never ran. One local rather
   * than the same `redact && info` test written twice, because the three fields
   * below are one statement about one pass: a capture that says how many marks
   * it blurred while saying nothing about the frames it could not read would be
   * the same half-truth this field exists to stop.
   */
  const counts = redact ? info : null;

  return {
    bytes,
    capturedAt: new Date().toISOString(),
    viewport: sized,
    userAgent: info?.userAgent ? info.userAgent : null,
    sha256: digestOf(bytes),
    redacted: counts !== null && counts.marks > 0,
    redactions: counts ? counts.marks : null,
    unseenFrames: counts ? counts.unseen : null,
  };
}

/**
 * Lift the blur `shoot` applied, leaving the page as the probe found it.
 *
 * The filter goes back to whatever it was — usually nothing — and that is as
 * close to untouched as this can get: an element that had no `style` attribute
 * before the blur keeps an empty one afterwards. Named here rather than left as
 * a surprise, because the difference is real and it is invisible: an empty
 * attribute changes no selector, no layout and no measurement any later pass
 * makes, and the alternative is carrying every element's original attribute
 * string into this process to write back.
 */
async function undoRedaction(tab: Page): Promise<void> {
  await tab
    .evaluate(() => {
      const blurred = window.__cfwhatBlurred;
      if (blurred) {
        for (let i = 0; i < blurred.length; i++) {
          const entry = blurred[i];
          if (!entry) continue;
          // The filter that was there before, or none at all — a page that had
          // its own inline filter must not come back from a screenshot with it
          // removed.
          if (entry.previous) entry.el.style.filter = entry.previous;
          else entry.el.style.removeProperty("filter");
        }
      }
      window.__cfwhatBlurred = [];
    })
    .catch(() => undefined);
}

/**
 * The digest a reader can check a file against.
 *
 * sha256 rather than a shorter checksum because the point is to survive a
 * hostile host as much as a careless one: an audit that says "this is the file I
 * filed" has to be checkable with a tool the reader already has, and
 * `sha256sum capture.png` is that tool.
 */
export function digestOf(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * The captured provenance, in the shape the stored record keeps.
 *
 * One function rather than the same spread written at four call sites, so a
 * record cannot end up carrying a digest from one capture beside a viewport from
 * another. Every field is conditional because every field can be genuinely
 * unknown: an unmeasured viewport is not a 0×0 one, and a capture taken with
 * redaction switched off makes no claim about redaction at all.
 */
export function captureRecord(
  shot: CaptureShot,
): Omit<PageCapture, "file" | "source"> {
  return {
    capturedAt: shot.capturedAt,
    sha256: shot.sha256,
    ...(shot.viewport ? { viewport: shot.viewport } : {}),
    ...(shot.userAgent ? { userAgent: shot.userAgent } : {}),
    ...(shot.redactions === null
      ? {}
      : {
          redacted: shot.redacted,
          redactions: shot.redactions,
          unseenFrames: shot.unseenFrames ?? 0,
        }),
  };
}
