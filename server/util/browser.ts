import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { config } from "../config.js";
import type { Observer } from "./http.js";

export interface BrowserPageResult {
  ok: boolean;
  url: string;
  finalUrl: string;
  status: number | null;
  headers: Record<string, string>;
  html: string;
  ms: number;
  cookies: { name: string; value: string; domain: string; path: string }[];
  /** True when the first navigation landed on a challenge and a later poll got past it. */
  challengeCleared: boolean;
  attempts: number;
  error: string | null;
  /**
   * Every URL the page itself asked for, as the browser recorded it.
   *
   * Empty on the fetch transport and on a failed render, so an absent list
   * means "not observed", never "nothing was requested".
   */
  requests: string[];
  /** The page as the browser actually painted it. Null when capture failed. */
  screenshot: Uint8Array | null;
}

const CHALLENGE = /just a moment|challenge-platform|cf-chl|checking your browser|enable javascript and cookies|_incap_ses|px-captcha|please wait while we verify/i;

const CANDIDATE_PATHS = [
  process.env.BROWSER_PATH ?? "",
  "C:\\Program Files\\Google\\Chrome Application\\chrome.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  `${process.env.LOCALAPPDATA ?? ""}\\Google\\Chrome\\Application\\chrome.exe`,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/microsoft-edge",
].filter(Boolean);

let cachedPath: string | null | undefined;

/**
 * Locate a browser already installed on this machine.
 *
 * The auditor deliberately does not download a browser bundle: it uses the one
 * the operator already trusts and patches. A missing browser is not an error,
 * it just means the fetch transport is used instead.
 */
export function findBrowser(): string | null {
  if (cachedPath !== undefined) return cachedPath;
  for (const candidate of CANDIDATE_PATHS) {
    try {
      if (fs.existsSync(candidate)) {
        cachedPath = candidate;
        return cachedPath;
      }
    } catch {
      /* unreadable path, keep looking */
    }
  }
  cachedPath = null;
  return null;
}

export function browserEnabled(): boolean {
  return config.crawl.browser && findBrowser() !== null;
}

let browserPromise: Promise<Browser> | null = null;
let profileDir: string | null = null;
/**
 * True once this browser has rendered anything successfully.
 *
 * It is the difference between "this profile is poisoned" and "this host
 * refuses us". Discarding a working profile because one unrelated subdomain
 * said no would throw away the clearance that is getting the rest of the
 * crawl through, so the discard is reserved for the case where nothing has
 * cleared yet and there is no working state to lose.
 */
let clearedOnce = false;

/**
 * Consecutive renders that the edge refused to clear.
 *
 * A managed challenge that declines several times in a row is not a gate that
 * needs more patience, it is a rate limiter asking us to stop. Continuing to
 * knock costs the audit a full challenge timeout on every remaining page and
 * makes the limiter angrier. Four in a row is the point where backing off beats
 * retrying.
 *
 * Not two, which is where this sat. Two read as "the edge declined twice" and
 * a target with per-page gating does exactly that by accident: the landing page
 * clears, and a page deeper in the site is refused on its own merits rather
 * than as a signal about the session. At two, one such page tripped the guard
 * and switched the browser off for the *entire* rest of the crawl, so a single
 * unlucky URL silently cost every page after it. Four keeps the rate-limiter
 * detection — a limiter still trips it — while letting an uneven target finish
 * rather than aborting mid-audit.
 */
let refusedInARow = 0;

const REFUSAL_LIMIT = 4;

export function browserHasCleared(): boolean {
  return clearedOnce;
}

export function browserIsBeingRefused(): boolean {
  return refusedInARow >= REFUSAL_LIMIT;
}

export function browserRefusedRecently(): boolean {
  return refusedInARow > 0;
}

async function launch(): Promise<Browser> {
  const executablePath = findBrowser();
  if (!executablePath) throw new Error("no browser installed on this host");

  // A throwaway profile, not a persistent one. This was measured rather than
  // assumed: with a profile carried across runs the target's edge clearance
  // cookie went stale, and once stale it was rejected on every navigation, so
  // the tab sat in an endless challenge loop for the whole polling budget.
  // With a fresh profile the same target returned 200 in about a second.
  //
  // Persistence is still useful WITHIN a run - pages opened from this browser
  // share cookies, so a clearance minted for the landing page gets the
  // subpages through without a second challenge. What is deliberately not
  // carried is state across runs, because there it can only rot.
  profileDir = path.join(os.tmpdir(), `cwsa-browser-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  browserPromise = puppeteer.launch({
    executablePath,
    headless: true,
    userDataDir: profileDir,
    // A realistic viewport matters: some challenges refuse a default headless
    // size, and a rendered page measured at 800x600 gives a misleading
    // reflow reading anyway.
    args: [`--window-size=${config.crawl.viewportWidth},${config.crawl.viewportHeight}`],
    defaultViewport: {
      width: config.crawl.viewportWidth,
      height: config.crawl.viewportHeight,
      deviceScaleFactor: 1,
    },
    protocolTimeout: config.crawl.browserTimeoutMs + 10_000,
  });
  return browserPromise;
}

async function browser(): Promise<Browser> {
  return browserPromise ?? launch();
}

/**
 * Discard the browser and its profile entirely.
 *
 * Called when a challenge did not clear: the profile now holds a clearance the
 * target refuses, so keeping it would poison every later attempt too. The next
 * page render starts from nothing, which is the state that actually works.
 */
export async function resetBrowser(): Promise<void> {
  const pending = browserPromise;
  const dir = profileDir;
  browserPromise = null;
  profileDir = null;
  clearedOnce = false;
  refusedInARow = 0;
  if (pending) {
    try {
      await (await pending).close();
    } catch {
      /* already gone */
    }
  }
  if (dir) {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Render a page in a real browser.
 *
 * This is the transport that gets past a managed challenge, and it is worth
 * being precise about why that is legitimate. The browser does exactly what
 * any visitor's browser does: it runs the page's own JavaScript, which is how
 * the challenge is meant to be passed. Nothing is solved, brute-forced or
 * automated around the gate - the gate is simply a JavaScript program and we
 * have brought a JavaScript engine.
 *
 * It also removes the auditor's largest structural blind spot: the DOM it
 * returns is the one after scripts have run, so third-party injection, the
 * consent banner and the rendered accessibility tree are observed rather than
 * inferred.
 */
/**
 * The URLs the page asked for, read out of the browser's own record.
 *
 * The Resource Timing API is where a request made at runtime is visible at all:
 * a tag manager releasing a pixel on scroll, a fetch posting a form field to an
 * analytics endpoint, a beacon firing on pagehide. None of those exist as a tag
 * in the markup a static read parses, which is why a declarative list on its
 * own under-reports what a visitor's browser actually sends out.
 *
 * Read from the page rather than from a CDP session on purpose: a session log
 * also holds the navigations this auditor made itself, and this is meant to be
 * what the *page* requested. A page that issued nothing has an empty list, and
 * that is the answer.
 */
async function observedRequests(tab: Page): Promise<string[]> {
  try {
    const names = await tab.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => /^https?:/i.test(name)),
    );
    // The API buffers a bounded number of entries per document type. A cap here
    // keeps a pathological page from turning the audit into a URL dump.
    // The cast is the evaluate round trip: the page's string[] arrives typed as
    // unknown[] because serialisation cannot carry the element type.
    return [...new Set(names as string[])].slice(0, MAX_OBSERVED_REQUESTS);
  } catch {
    return [];
  }
}

/**
 * Serialise renders. Two tabs can share a profile, but a profile that has to
 * be discarded mid-flight would otherwise be pulled out from under a tab that
 * is still using it. Rendering is not the bottleneck here - the challenge is.
 */
let renderQueue: Promise<unknown> = Promise.resolve();

/** Cap on the URLs captured from one page, see observedRequests. */
const MAX_OBSERVED_REQUESTS = 400;

export async function renderPage(
  url: string,
  opts: { observer?: Observer; signal?: AbortSignal; userAgent?: string } = {},
): Promise<BrowserPageResult | null> {
  if (!browserEnabled()) return null;
  const run = renderQueue.then(
    () => renderLocked(url, opts),
    () => renderLocked(url, opts),
  );
  renderQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function renderLocked(
  url: string,
  opts: { observer?: Observer; signal?: AbortSignal; userAgent?: string },
): Promise<BrowserPageResult | null> {
  const started = performance.now();
  let tab: Awaited<ReturnType<Browser["newPage"]>> | null = null;

  try {
    const instance = await browser();
    tab = await instance.newPage();

    await tab.setUserAgent(
      opts.userAgent ??
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    );
    await tab.setExtraHTTPHeaders(config.crawl.extraHeaders);

    // Do not advertise the automation flags. This is not evasion of the gate -
    // the gate is passed by executing its own JavaScript - but a page that
    // reports navigator.webdriver=true will refuse to finish initialising for
    // reasons that have nothing to do with consent.
    await tab.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    let response = await tab.goto(url, { waitUntil: "domcontentloaded", timeout: config.crawl.browserTimeoutMs });
    let attempts = 1;
    let challengeCleared = false;

    const stillChallenged = async (): Promise<boolean> => {
      const title = await tab?.title().catch(() => "");
      if (/^just a moment|^attention required|^checking your browser/i.test(title ?? "")) return true;
      const head = (await tab?.content().catch(() => "").then((c) => (c ?? "").slice(0, 40_000))) ?? "";
      return CHALLENGE.test(head);
    };

    // Wait for the challenge to resolve IN PLACE. A managed challenge is a
    // JavaScript program that runs in the current document and then navigates
    // itself; reloading restarts the whole gate and guarantees it never
    // finishes. Sitting still is the entire mechanism.
    if (await stillChallenged()) {
      // A managed challenge that is going to resolve usually does so in a few
      // seconds - measured here, every page that cleared did so inside three.
      // One still stuck after this is not going to clear, and letting it run
      // to a long timeout is what made a rate-limited crawl cost minutes.
      const budget = Date.now() + Math.min(config.crawl.browserTimeoutMs, 8_000);
      while (Date.now() < budget && !controller.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (!(await stillChallenged())) {
          challengeCleared = true;
          break;
        }
      }

      // Only if it never resolved in place, try one fresh navigation. Some
      // deployments issue the clearance on the second hit.
      if (!challengeCleared && !controller.signal.aborted) {
        attempts = 2;
        response = (await tab.goto(url, { waitUntil: "domcontentloaded", timeout: config.crawl.browserTimeoutMs }).catch(() => null)) ?? response;
        const budget2 = Date.now() + 5_000;
        while (Date.now() < budget2 && !controller.signal.aborted) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          if (!(await stillChallenged())) {
            challengeCleared = true;
            break;
          }
        }
      }
    }

    opts.signal?.removeEventListener("abort", onAbort);

    const html = await tab.content().catch(() => "");
    const finalUrl = tab.url();
    const status = response?.status() ?? null;
    const rawHeaders = response?.headers() ?? {};
    const cookies = await tab.cookies().catch(() => []);
    const ms = Math.round(performance.now() - started);

    const passed = !CHALLENGE.test(html.slice(0, 40_000));

    // What the page asked for, before the screenshot. Read after the settle so
    // the late injections are in the buffer, and before content() is parsed by
    // anyone, so the two describe the same moment in the page's life.
    const requests = await observedRequests(tab);

    // Evidence, not decoration. Viewport-sized rather than full page: the
    // question a capture answers is "what did a visitor actually meet", and a
    // full-height image of a long page is a file nobody opens. Taken after the
    // settle above, so it is the rendered page and not an empty shell.
    const screenshot = passed
      ? await tab.screenshot({ type: "png", encoding: "binary" }).catch(() => null)
      : null;

    const result: BrowserPageResult = {
      ok: passed && html.length > 0,
      url,
      finalUrl,
      status,
      headers: rawHeaders,
      html,
      ms,
      cookies: cookies.map((c) => ({ name: c.name, value: c.value, domain: c.domain, path: c.path })),
      challengeCleared,
      attempts,
      error: passed ? null : "the browser was re-challenged and did not clear it within the polling budget",
      requests,
      screenshot,
    };

    if (result.ok) {
      clearedOnce = true;
      refusedInARow = 0;
    } else {
      refusedInARow++;
    }

    opts.observer?.({
      url,
      method: "GET",
      status,
      ms,
      bytes: Buffer.byteLength(html, "utf8"),
      outcome: result.ok ? "ok" : "blocked",
      detail: result.ok
        ? challengeCleared
          ? `browser transport, challenge cleared on attempt ${attempts}`
          : "browser transport"
        : `browser transport, challenge not cleared (${attempts} attempts)`,
      finalUrl,
    });

    return result;
  } catch (err) {
    const ms = Math.round(performance.now() - started);
    const message = err instanceof Error ? err.message : String(err);
    opts.observer?.({
      url,
      method: "GET",
      status: null,
      ms,
      bytes: 0,
      outcome: "error",
      detail: `browser transport failed: ${message}`,
      finalUrl: url,
    });
    return null;
  } finally {
    await tab?.close().catch(() => undefined);
  }
}

/**
 * Run a callback against a page in a brand-new isolated browser context.
 *
 * An isolated context is not the shared crawl profile, and that is the whole
 * point of the function. The crawl profile is deliberately persistent so an
 * edge clearance carries between pages; any measurement that needs to know what
 * a page does to a *first-time* visitor must not see cookies a previous page
 * left behind.
 *
 * The context is closed on every exit, including a throw, so nothing leaks into
 * the next measurement. An isolated page has no clearance cookie, so a target
 * behind a challenge will hand back its challenge rather than the page, and the
 * caller must treat that as "not measured" rather than as the site's behaviour.
 */
export async function withIsolatedPage<T>(fn: (tab: Page) => Promise<T>): Promise<T> {
  const instance = await browser();
  const context = await instance.createBrowserContext();
  const page = await context.newPage();
  try {
    return await fn(page);
  } finally {
    await page.close().catch(() => undefined);
    await context.close().catch(() => undefined);
  }
}

export async function closeBrowser(): Promise<void> {
  await resetBrowser();
}
