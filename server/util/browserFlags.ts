/**
 * The flags Chromium is started with.
 *
 * Kept apart from `browser.ts` because that module launches a real browser on
 * import — it pulls in puppeteer and reads the crawl config — while this is a
 * list of strings that a test can check. The flags are the difference between a
 * crawl that renders every page and one that dies on the second page with a
 * message that reads like the target refused us.
 */

/**
 * Escape hatch for a host whose container runtime blocks Chromium's sandbox.
 *
 * Cloady, Docker, and any runtime that drops the capabilities the setuid
 * sandbox needs fail at launch with `No usable sandbox!` — which the transport reports as "no
 * page" and the dossier records as a target that refused. Off by default
 * because the sandbox is real protection when it works: it is the reason a
 * hostile page cannot read the whole container's filesystem through a renderer
 * bug.
 */
export const NO_SANDBOX_ENV = "SA_BROWSER_NO_SANDBOX";

export function launchArgs(width: number, height: number): string[] {
  const args = [
    `--window-size=${width},${height}`,
    "--disable-blink-features=AutomationControlled",
    /*
     * /dev/shm is 64 MB wherever it has not been raised, and Docker's `shm_size`
     * is the only way to raise it — which a runtime that does not speak compose
     * files cannot do. When the renderer fills it, Chromium crashes the tab,
     * and the failure arrives as an empty render rather than as an error about
     * shared memory. Writing that memory to a temp file instead costs a little
     * speed and survives every host.
     */
    "--disable-dev-shm-usage",
  ];

  const raw = (process.env[NO_SANDBOX_ENV] ?? "").trim().toLowerCase();
  if (raw && !["0", "false", "no", "off"].includes(raw)) {
    args.push("--no-sandbox");
  }
  return args;
}
