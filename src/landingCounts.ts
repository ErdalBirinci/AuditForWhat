/**
 * The landing's framework counts, in one module that both the page and the
 * drift test read.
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
export const TOTAL_FRAMEWORKS = 35;

export const FRAMEWORK_COUNT = 11;
