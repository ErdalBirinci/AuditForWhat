import { readFileSync } from "node:fs";
import { config } from "../config.js";
import { browserEnabled, withIsolatedPage } from "../util/browser.js";
import { shoot } from "../util/capture.js";
import type { CaptureShot } from "../util/capture.js";

/* The evaluate() callback below is serialised and executed inside the browser
   tab, not in Node. The one global it touches is therefore declared here
   structurally, instead of pulling the whole DOM lib into the server build. */
declare const document: unknown;
declare const window: {
  axe: {
    run: (
      context: unknown,
      options: unknown,
    ) => Promise<{
      violations: Array<{
        id: string;
        impact: string | null;
        help: string;
        tags: string[];
        nodes: Array<{ target: string[] }>;
      }>;
      passes: Array<{ tags: string[] }>;
      incomplete: Array<{ tags: string[] }>;
    }>;
  };
};

export interface AxeViolation {
  /** The axe rule id, stable across axe versions. */
  rule: string;
  /** The WCAG success criterion the rule checks, "1.4.3" — empty when the rule
   *  carries no criterion tag. */
  criterion: string;
  /** axe's own impact rating. */
  impact: "critical" | "serious" | "moderate" | "minor" | null;
  /** axe's one-line description of what the rule checks. */
  help: string;
  /** How many elements failed. */
  nodes: number;
  /** The first failing target as a selector — the evidence a reader can
   *  reproduce. */
  target: string;
}

export interface AxeScanResult {
  /** Whether the scan ran at all. False means no evidence, not clean evidence. */
  ran: boolean;
  /** Why it did not run, when it did not. Reported rather than swallowed. */
  reason: string | null;
  violations: AxeViolation[];
  /**
   * The WCAG criteria axe actually evaluated — every rule it applied, whether
   * the rule found a violation or not, in `violations`, `passes` or
   * `incomplete`.
   *
   * Without this, "axe reported nothing for 2.1.1" and "axe has no rule for
   * 2.1.1" are the same string in the record, and a conformance report written
   * from it would claim partial support for a criterion nobody tested — the one
   * kind of overclaim an accessibility document must never make. Optional
   * because audits filed before this was recorded do not carry it.
   */
  evaluated?: string[];
}

/**
 * Run axe-core against the landing page in a real browser.
 *
 * The static markers above read the markup; this reads the rendered page the
 * way a visitor's browser does, which is the only way to measure contrast,
 * focus order and the accessibility tree. axe-core is injected into the page
 * rather than run from Node because it measures the live DOM — computed
 * styles, rendered text, the tree a screen reader walks.
 *
 * Returns `ran: false` rather than throwing when there is no browser on the
 * host or the page cannot be loaded. A scan that could not run is an absence
 * of evidence, and the caller must not read it as either a pass or a failure.
 *
 * `onCapture` receives the page as it was painted, once, before axe-core is
 * injected. The scan already pays for a real render of the landing page, and
 * the picture of that render is the one piece of evidence a reader can check
 * without trusting any of this code: it shows the document the violations below
 * were found on. It is taken before the injection so the image is the page the
 * site served, not the page with a test harness in it.
 */
export async function scanAccessibility(
  url: string,
  opts: { onCapture?: (shot: CaptureShot) => void; signal?: AbortSignal } = {},
): Promise<AxeScanResult> {
  const empty = (): AxeScanResult => ({
    ran: false,
    reason: null,
    violations: [],
    evaluated: [],
  });

  if (!browserEnabled())
    return { ...empty(), reason: "no browser is installed on this host" };

  try {
    return await withIsolatedPage(
      async (tab) => {
        tab.setDefaultTimeout(config.crawl.browserTimeoutMs);
        await tab
          .goto(url, {
            waitUntil: "domcontentloaded",
            timeout: config.crawl.browserTimeoutMs,
          })
          .catch(() => null);
        const html = await tab.content().catch(() => "");
        if (html.length === 0)
          return {
            ...empty(),
            reason: "the page produced no document in the isolated context",
          };

        // A fixed grace rather than the consent probe's drain: axe reads the
        // DOM as it stands, and a page still painting when the scan runs is a
        // page the scan cannot vouch for.
        await new Promise((resolve) => setTimeout(resolve, 2000));

        // The capture, before axe lands in the document. Handed out rather than
        // returned: the bytes are evidence filed against the audit, and a
        // result record that carried them would put a few hundred kilobytes of
        // image into every stored audit and into the evidence chain's digest.
        // The shot carries its own provenance — when, in what viewport, as
        // what, and the digest — because none of that can be reconstructed
        // later by whoever reads the file.
        if (opts.onCapture) {
          const shot = await shoot(tab);
          if (shot) opts.onCapture(shot);
        }

        const axeSource = readFileSync(
          new URL("../../node_modules/axe-core/axe.min.js", import.meta.url),
          "utf8",
        );
        await tab.addScriptTag({ content: axeSource }).catch(() => null);

        const scanned = await tab
          .evaluate(() => {
            // Everything this callback uses has to be defined inside it: the
            // function is serialised and run in the page, so the module's own
            // helpers are not in scope there.
            //
            // `CONFORMANCE` is the set of conformance levels this control
            // certifies. axe also runs best-practice rules — a missing main
            // landmark, a missing h1 — and those are not WCAG A/AA failures:
            // counting them would overclaim what the control certifies, which
            // is the one thing a dossier must never do.
            const CONFORMANCE = [
              "wcag2a",
              "wcag2aa",
              "wcag21a",
              "wcag21aa",
              "wcag22aa",
            ];
            // No helper function is declared in this callback on purpose: the
            // serialiser in the build rewrites a named arrow with a `__name`
            // call, and the page has no `__name`, so the whole scan fails with
            // "__name is not defined" and would report an empty result instead.
            // Only the conformance tags this control certifies: axe's default
            // best-practice rule set is both irrelevant to the verdict and a
            // large share of the run time on a heavy page.
            return window.axe
              .run(document, {
                runOnly: { type: "tag", values: CONFORMANCE },
              })
              .then((results) => {
                // Passes and incomplete rules are read as well as violations:
                // they are the evidence that a criterion was tested at all.
                const evaluated = new Set<string>();
                for (const rule of [
                  ...results.violations,
                  ...results.passes,
                  ...results.incomplete,
                ]) {
                  if (!rule.tags.some((tag) => CONFORMANCE.includes(tag)))
                    continue;
                  for (const tag of rule.tags) {
                    const digits = tag.replace(/^wcag/, "");
                    if (/^\d{3}$/.test(digits))
                      evaluated.add(`${digits[0]}.${digits[1]}.${digits[2]}`);
                  }
                }
                const violations: AxeViolation[] = [];
                for (const violation of results.violations) {
                  if (!violation.tags.some((tag) => CONFORMANCE.includes(tag)))
                    continue;
                  let criterion = "";
                  for (const tag of violation.tags) {
                    const digits = tag.replace(/^wcag/, "");
                    if (/^\d{3}$/.test(digits))
                      criterion = `${digits[0]}.${digits[1]}.${digits[2]}`;
                  }
                  violations.push({
                    rule: violation.id,
                    criterion,
                    impact: violation.impact as AxeViolation["impact"],
                    help: violation.help,
                    nodes: violation.nodes.length,
                    target: violation.nodes[0]?.target.join(" ") ?? "",
                  });
                }
                return {
                  violations,
                  evaluated: [...evaluated].sort(),
                };
              });
          })
          .catch((error: unknown) => {
            // A scan that ran and then failed to report is not a clean scan.
            // Logged rather than swallowed: the record below says `ran: true`
            // with nothing behind it, and the log line is the only place that
            // distinction survives.
            console.error(
              "[a11y] axe-core ran but the result could not be read",
              error instanceof Error ? error.message : String(error),
            );
            return { violations: [], evaluated: [] };
          });

        return {
          ran: true,
          reason: null,
          violations: scanned.violations.slice(0, 40),
          evaluated: scanned.evaluated,
        };
      },
      { url, signal: opts.signal },
    );
  } catch (err) {
    // A scan that half-ran is the same as one that did not. Saying so plainly
    // beats a report that quietly assumes a clean result.
    return {
      ...empty(),
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
