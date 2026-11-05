/**
 * The landing's shipped constants — the framework counts and the screenshot
 * strip — in one module that both the page and the drift tests read.
 *
 * Two numbers, deliberately different.
 *
 * `TOTAL_FRAMEWORKS` is every instrument the engine holds in its binding set:
 * the figure the proof strip promises and the value the `{count}`
 * placeholder in `landing.examines.body` renders. It must equal the engine's
 * own count — what the test asserts — because the claim this page makes is
 * about the audit a customer will run, not about a snapshot taken when the
 * page was written. When an instrument is added to
 * `server/engine/frameworks.ts`, this number is the line the suite makes you
 * touch.
 *
 * `FRAMEWORK_COUNT` is narrower: the rows of the showcase register, a curated
 * set of grouped entries where "National and consumer instruments" alone
 * covers a dozen laws — so it is not, and never was, the instrument total.
 * That one is asserted against the dictionaries instead: every row needs a
 * name and a note in all four locales before the grid may render that far.
 */
export const TOTAL_FRAMEWORKS = 82;

/**
 * Every control those instruments are scored on — the rows of
 * `server/engine/frameworks.ts`'s CONTROLS table, which the landing's closing
 * film prints. The suite asserts it against the engine's own length for the
 * same reason TOTAL_FRAMEWORKS is asserted: a number printed on the page must
 * be the number the engine runs.
 */
export const TOTAL_CONTROLS = 403;

export const FRAMEWORK_COUNT = 11;

/**
 * The screenshots of a finished dossier that ship with the page, in `public/
 * shots`. Same reason as the counts: the drift test reads this list without
 * importing the page's CSS, and asserts each file exists — a picture the
 * landing references but the repository no longer carries must fail the gate
 * rather than the reader, who would otherwise get a torn image on a page
 * selling the very artefact it fails to show.
 *
 * `caption` and `alt` are i18n keys: both strings travel in all four locales.
 * Width and height are the files' own pixels, declared on the `<img>` so the
 * layout reserves the space before the bytes arrive.
 */
export const SHOTS: readonly {
  file: string;
  width: number;
  height: number;
  caption: string;
  alt: string;
}[] = [
  {
    file: "report-verdict.jpg",
    width: 2560,
    height: 1640,
    caption: "landing.shots.0.caption",
    alt: "landing.shots.0.alt",
  },
  {
    file: "report-territoriality.png",
    width: 1984,
    height: 1294,
    caption: "landing.shots.1.caption",
    alt: "landing.shots.1.alt",
  },
  {
    file: "report-findings.png",
    width: 1984,
    height: 1660,
    caption: "landing.shots.2.caption",
    alt: "landing.shots.2.alt",
  },
  {
    file: "report-page1.jpg",
    width: 1400,
    height: 1982,
    caption: "landing.shots.3.caption",
    alt: "landing.shots.3.alt",
  },
];
