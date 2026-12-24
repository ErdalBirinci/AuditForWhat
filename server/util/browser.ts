import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { config } from "../config.js";
import { shoot } from "./capture.js";
import type { CaptureShot } from "./capture.js";
import type { Observer } from "./http.js";
import { inspectTarget, peerVerdict, privateTargetsAllowed } from "./target.js";
import { launchArgs } from "./browserFlags.js";
import { browserEnv } from "./browserEnv.js";
import { auditCredentials } from "./auditCredentials.js";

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
  /**
   * The user agent the render actually ran under — the de-headed identity of
   * this browser, or the operator's override.
   *
   * Carried out so the fetch transport can present the same identity. An
   * edge binds its clearance cookie to the user agent that minted it, so a
   * clearance earned here is refused by a fetch still claiming a different
   * browser version, and every later request to the origin pays the whole
   * challenge ladder for a session it is already holding.
   */
  userAgent: string;
  attempts: number;
  error: string | null;
  /**
   * Every URL the page itself asked for, as the browser recorded it.
   *
   * Empty on the fetch transport and on a failed render, so an absent list
   * means "not observed", never "nothing was requested".
   */
  requests: string[];
  /**
   * The page as the browser actually painted it, with the provenance that makes
   * it checkable. Null when no capture was filed.
   */
  screenshot: CaptureShot | null;
}

const CHALLENGE =
  /just a moment|challenge-platform|cf-chl|checking your browser|enable javascript and cookies|_incap_ses|px-captcha|please wait while we verify/i;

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

/**
 * The flags are in `browserFlags.ts`, re-exported here so a reader of this
 * transport still meets them as part of one module.
 *
 * They moved for one reason: this file launches a real browser when imported,
 * so a test that only wants to look at a list of strings would start Chromium.
 * The behaviour is unchanged — including the sandbox staying ON — except for
 * the shared-memory flag, which is what a runtime without `shm_size` needs.
 */
export { launchArgs };

/**
 * Client hints that agree with the user agent they accompany.
 *
 * A user agent override without matching client hints is the loudest
 * automation tell there is: the UA string claims one Chrome version while the
 * `sec-ch-ua` headers keep reporting the real browser's, and the edge reads a
 * client that cannot keep its own story straight. This rebuilds the hint set
 * from the UA it is paired with so the two always agree.
 *
 * Reached only when an operator has set an explicit user agent; the default
 * path leaves the browser's own consistent pair untouched.
 */
export interface ClientHints {
  brands: { brand: string; version: string }[];
  fullVersion: string;
  platform: string;
  platformVersion: string;
  architecture: string;
  model: string;
  mobile: boolean;
}

export function clientHintsFor(userAgent: string): ClientHints {
  const version = /(?:Chrome|Chromium)\/(\d+)\.(\d+)\.(\d+)\.(\d+)/.exec(
    userAgent,
  );
  const major = version?.[1] ?? "131";
  const fullVersion = version
    ? `${version[1]}.${version[2]}.${version[3]}.${version[4]}`
    : `${major}.0.0.0`;
  const edge = /Edg\//.test(userAgent);
  const mobile = /Mobile|Android|iPhone|iPad/.test(userAgent);
  const platform = /Windows/.test(userAgent)
    ? "Windows"
    : /Macintosh|Mac OS X/.test(userAgent)
      ? "macOS"
      : /Android/.test(userAgent)
        ? "Android"
        : "Linux";
  // The marketing versions current Chrome reports for each platform. A
  // mismatch here is a second-order tell next to the UA/CH agreement, so the
  // mapping is fixed rather than probed.
  const platformVersion =
    platform === "Windows"
      ? "15.0.0"
      : platform === "macOS"
        ? "13.6.0"
        : platform === "Android"
          ? "10.0.0"
          : "6.2.0";
  return {
    brands: [
      { brand: "Chromium", version: major },
      { brand: edge ? "Microsoft Edge" : "Google Chrome", version: major },
    ],
    fullVersion,
    platform,
    platformVersion,
    architecture: "x86",
    model: "",
    mobile,
  };
}

/**
 * Turn cookie pairs into cookies a browser tab can be seeded with.
 *
 * The pairs arrive in two shapes: clean `name=value` from a crawl session or
 * an operator's `CRAWL_EXTRA_COOKIES`, and raw `Set-Cookie` strings from a
 * recorded page response, attributes and all. Each pair is cut at the first
 * `;`, which drops the attributes a Cookie header must never carry — without
 * the cut, `cf_clearance=abc; path=/; expires=…` was seeded as a value
 * containing `path=/`, and an edge validating the clearance rejected it, so
 * the seeded session was worthless. The cut is at the semicolon and never at
 * an equals sign: `cf_clearance` values carry their own `=` padding, and
 * splitting on the last one truncates the very cookie this mechanism exists
 * to carry. The url binding is what makes the result legal to set.
 */
export function cookieParams(
  pairs: string[],
  url: string,
): { name: string; value: string; url: string }[] {
  const out: { name: string; value: string; url: string }[] = [];
  for (const pair of pairs) {
    const bare = pair.split(";")[0] ?? "";
    const eq = bare.indexOf("=");
    if (eq <= 0) continue;
    const name = bare.slice(0, eq).trim();
    if (!name) continue;
    out.push({ name, value: bare.slice(eq + 1).trim(), url });
  }
  return out;
}

/**
 * Strip the one token no real visitor's browser carries.
 *
 * Chrome's new headless mode reports `HeadlessChrome/<version>` in
 * navigator.userAgent. Measured against a managed-challenge host
 * (algoritma.az), that single token was decisive: the challenge minted its
 * clearance cookie and then sat on its interactive Turnstile indefinitely —
 * `cf_chl_rc_ni` recorded "interaction required" — while the same page with
 * a de-headed user agent clears on its own. Replacing the token and nothing
 * else keeps the version, platform and client hints exactly as the real
 * browser reports them, so the user agent and the sec-ch-ua headers stay in
 * agreement; that agreement is the score.
 */
export function realUserAgent(raw: string): string {
  return raw.replace("HeadlessChrome/", "Chrome/");
}

/**
 * Give a tab the de-headed identity of the browser it runs in, and report
 * that identity so the session can carry it.
 *
 * Shared by the crawl render and the isolated contexts: a measurement taken
 * through a tab still carrying the HeadlessChrome token measures nothing on
 * a gated host, because the gate never opens. The returned agent is what the
 * edge will bind its clearance to, and the fetch transport needs to present
 * the same one for that clearance to mean anything outside this tab.
 */
async function applyRealUserAgent(
  tab: Page,
  override?: string,
): Promise<string> {
  let raw = "";
  try {
    raw = await tab.evaluate(() => navigator.userAgent);
  } catch {
    /* no navigator on this document — leave the browser's own default */
  }
  const ua = override ?? (raw ? realUserAgent(raw) : "");
  if (!ua) return "";
  // Client-hints metadata is rebuilt ONLY for an operator's explicit override,
  // where the browser's own hints no longer describe the stated agent. On the
  // default path the metadata is deliberately left untouched: it already
  // reports the real version, which the de-headed user agent also reports.
  await tab.setUserAgent(ua, override ? clientHintsFor(ua) : undefined);
  return ua;
}

/**
 * The options a browser process is launched with.
 *
 * Pulled out of `launch` so a test can read the object that actually reaches
 * puppeteer. The scrubbing in `browserEnv` is only a guarantee if it is the
 * environment this object carries; a test of `browserEnv` on its own would keep
 * passing after somebody removed the `env` line below, which is precisely the
 * regression that matters.
 */
export function launchOptionsFor(executablePath: string, profile: string) {
  const env = browserEnv();
  // A host that runs the engine as an unprivileged user often leaves HOME
  // pointing at the superuser's directory, which the child cannot write. The
  // throwaway profile beside this launch is writable by construction, so it is
  // the honest answer when there is no usable home of its own. Only a missing
  // HOME is filled in; a real one is never overridden.
  if (!Object.keys(env).some((name) => name.toUpperCase() === "HOME")) {
    env.HOME = profile;
  }
  return {
    executablePath,
    headless: true as const,
    userDataDir: profile,
    // A realistic viewport matters: some challenges refuse a default headless
    // size, and a rendered page measured at 800x600 gives a misleading
    // reflow reading anyway. The blink feature flag is load-bearing — see
    // launchArgs.
    args: launchArgs(config.crawl.viewportWidth, config.crawl.viewportHeight),
    defaultViewport: {
      width: config.crawl.viewportWidth,
      height: config.crawl.viewportHeight,
      deviceScaleFactor: 1,
    },
    protocolTimeout: config.crawl.browserTimeoutMs + 10_000,
    /**
     * An allow-listed environment, never the engine's own.
     *
     * This browser runs pages the customer chose, so it must not be able to
     * read the token, the sealing key or the payment keys that sit in the
     * engine's environment. See `browserEnv` for why the list is an allow-list.
     */
    env,
  };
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
  profileDir = path.join(
    os.tmpdir(),
    `cwsa-browser-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  browserPromise = puppeteer.launch(
    launchOptionsFor(executablePath, profileDir),
  );
  return browserPromise;
}

async function browser(): Promise<Browser> {
  return browserPromise ?? launch();
}

/**
 * Start the shared browser before a phase needs it.
 *
 * Chromium's cold start on a small container is tens of seconds, and the
 * accessibility scan used to pay all of it after the crawl had already spent
 * its wall clock — which is how a heavy target pushed the scan past its
 * ceiling and into "not measured". Launching at the start of the audit overlaps
 * that start with the crawl, so the scan meets a browser that is already up.
 *
 * Failure is left to the next real call: nothing here is a promise that the
 * browser will work, only that it is starting. A rejected launch is cleared so
 * the accessibility scan retries it rather than inheriting a dead promise.
 */
export function warmBrowser(): void {
  if (!browserEnabled() || browserPromise) return;
  const pending = browser();
  void pending.catch(() => {
    if (browserPromise === pending) browserPromise = null;
  });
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
    await fs.promises
      .rm(dir, { recursive: true, force: true })
      .catch(() => undefined);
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
  opts: {
    observer?: Observer;
    signal?: AbortSignal;
    userAgent?: string;
    cookies?: string[];
    /** Wall-clock timestamp after which a queued render is skipped. */
    deadlineAt?: number;
  } = {},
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
  opts: {
    observer?: Observer;
    signal?: AbortSignal;
    userAgent?: string;
    cookies?: string[];
    deadlineAt?: number;
  },
): Promise<BrowserPageResult | null> {
  // Checked when the queued render's turn arrives, so pages waiting behind a
  // refused render cannot each start their own full attempt after the crawl's
  // browser budget is spent.
  if (opts.signal?.aborted) return null;
  if (opts.deadlineAt !== undefined && Date.now() >= opts.deadlineAt)
    return null;
  const started = performance.now();
  let tab: Awaited<ReturnType<Browser["newPage"]>> | null = null;
  let closeOnAbort: (() => void) | null = null;

  // Up front as well as on landing: a refused target should not cost a browser
  // launch, and this is the cheapest place to say why.
  const target = await inspectTarget(url);
  if (!target.allowed) {
    opts.observer?.({
      url,
      method: "GET",
      status: null,
      ms: 0,
      bytes: 0,
      outcome: "blocked",
      detail: `refused before launch: ${target.reason}`,
      finalUrl: url,
    });
    return null;
  }

  /** Where the document was actually fetched from, per the protocol. */
  const peers: string[] = [];

  try {
    const instance = await browser();
    tab = await instance.newPage();
    // A cancelled audit must not wait for goto() or a challenge poll to time
    // out: closing the tab rejects the pending protocol calls at once.
    closeOnAbort = () => {
      void tab?.close().catch(() => undefined);
    };
    opts.signal?.addEventListener("abort", closeOnAbort, { once: true });
    if (opts.signal?.aborted) {
      closeOnAbort();
      return null;
    }

    // A second devtools session, for one event. It enables no interception and
    // changes nothing about how the page loads — the note on the landing check
    // below explains why nothing here may touch subresource handling.
    const devtools = await tab.createCDPSession().catch(() => null);
    if (devtools) {
      devtools.on("Network.responseReceived", (event) => {
        const record = event as {
          type?: string;
          response?: { remoteIPAddress?: string };
        };
        // Documents only: the question is where the page itself came from, and
        // a subresource on a CDN says nothing about the target.
        const peer = record.response?.remoteIPAddress;
        if (record.type === "Document" && peer) peers.push(peer);
      });
      await devtools.send("Network.enable").catch(() => undefined);
    }

    await tab.setExtraHTTPHeaders({
      ...config.crawl.extraHeaders,
      ...(auditCredentials()?.headers ?? {}),
    });

    // The de-headed identity of this browser, or the operator's explicit
    // override — see applyRealUserAgent for why the HeadlessChrome token has
    // to go and the client-hints metadata has to stay.
    const sessionUserAgent = await applyRealUserAgent(tab, opts.userAgent);

    // The session, carried in: the operator's own credentials — and whatever
    // clearance the crawl has already earned — seeded before the first
    // navigation. A browser starting cold on a gated host meets the gate
    // again on every render, which is how CRAWL_EXTRA_COOKIES reached the
    // fetch path while the one transport that could clear the gate never
    // saw it. Last pair wins per name, so an operator's explicit value
    // overrides anything the session accumulated.
    const seeded = new Map<
      string,
      { name: string; value: string; url: string }
    >();
    for (const param of [
      ...cookieParams(opts.cookies ?? [], url),
      ...cookieParams(config.crawl.extraCookies, url),
      ...cookieParams(auditCredentials()?.cookies ?? [], url),
    ]) {
      seeded.set(param.name, param);
    }
    if (seeded.size > 0)
      await tab.setCookie(...seeded.values()).catch(() => undefined);

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    let response = await tab.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: config.crawl.browserTimeoutMs,
    });
    let attempts = 1;
    let challengeCleared = false;

    const stillChallenged = async (): Promise<boolean> => {
      const title = await tab?.title().catch(() => "");
      if (
        /^just a moment|^attention required|^checking your browser/i.test(
          title ?? "",
        )
      )
        return true;
      const head =
        (await tab
          ?.content()
          .catch(() => "")
          .then((c) => (c ?? "").slice(0, 40_000))) ?? "";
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
      const budget =
        Date.now() + Math.min(config.crawl.browserTimeoutMs, 8_000);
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
        response =
          (await tab
            .goto(url, {
              waitUntil: "domcontentloaded",
              timeout: Math.min(config.crawl.browserTimeoutMs, 8_000),
            })
            .catch(() => null)) ?? response;
        const budget2 = Date.now() + 3_000;
        while (Date.now() < budget2 && !controller.signal.aborted) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          if (!(await stillChallenged())) {
            challengeCleared = true;
            break;
          }
        }
      }
    }

    // A cleared challenge navigates to the requested page on its own; give
    // that navigation its moment, or the content read below can catch the
    // interstitial mid-flight and report the gate as still standing.
    if (challengeCleared)
      await new Promise((resolve) => setTimeout(resolve, 600));

    opts.signal?.removeEventListener("abort", onAbort);

    /**
     * Where the browser actually ended up, before anything is read from it.
     *
     * The fetch side refuses a private address before the request is made,
     * but a browser follows whatever the page tells it to: a public target
     * that answers 302 to `http://127.0.0.1:8080` would have had its admin
     * page rendered into the report and captured as a screenshot. The check
     * happens here, before `content()` and before the capture, so nothing on
     * the private side is read at all.
     *
     * Request interception is deliberately not used for this: running a
     * handler on every subresource is the one change most likely to break the
     * challenge clearance this transport exists to obtain.
     */
    // Before anything is read: the address the connection actually used. This
    // is the half of rebinding the resolver cannot see, and it is checked here
    // rather than after the capture so nothing private is ever on disk.
    // The operator's explicit allowance covers this too: somebody who audits a
    // host on their own network has already said that a private peer is the
    // point, and a second gate here would refuse the audit they asked for.
    const connected = privateTargetsAllowed() ? "unknown" : peerVerdict(peers);
    if (connected === "private") {
      opts.observer?.({
        url,
        method: "GET",
        status: response?.status() ?? null,
        ms: Math.round(performance.now() - started),
        bytes: 0,
        outcome: "blocked",
        detail: `browser transport connected to ${peers.join(", ")}, which is not a public address — the name resolved publicly and answered privately, so nothing was read from it`,
        finalUrl: tab.url(),
      });
      return null;
    }

    const landedUrl = tab.url();
    const landed = await inspectTarget(landedUrl);
    if (!landed.allowed) {
      opts.observer?.({
        url,
        method: "GET",
        status: response?.status() ?? null,
        ms: Math.round(performance.now() - started),
        bytes: 0,
        outcome: "blocked",
        detail: `browser transport landed on a non-public address (${landed.reason}); nothing was read from it`,
        finalUrl: landedUrl,
      });
      return null;
    }

    const html = await tab.content().catch(() => "");
    const finalUrl = landedUrl;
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
    // settle above, so it is the rendered page and not an empty shell. The
    // taking itself lives in util/capture.ts, with the time, the viewport, the
    // agent string and the digest that let a reader check the file later.
    const screenshot: CaptureShot | null = passed ? await shoot(tab) : null;

    const result: BrowserPageResult = {
      ok: passed && html.length > 0,
      url,
      finalUrl,
      status,
      headers: rawHeaders,
      html,
      ms,
      cookies: cookies.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path,
      })),
      challengeCleared,
      userAgent: sessionUserAgent,
      attempts,
      error: passed
        ? null
        : "the browser was re-challenged and did not clear it within the polling budget",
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
    if (!opts.signal?.aborted) refusedInARow++;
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
    if (closeOnAbort) opts.signal?.removeEventListener("abort", closeOnAbort);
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
export async function withIsolatedPage<T>(
  fn: (tab: Page) => Promise<T>,
  opts: {
    cookies?: string[];
    url?: string;
    /**
     * The window the page is measured in.
     *
     * A consent interface is a layout, and a layout can be different on a
     * phone: a decline control that sits beside the accept control at 1440px
     * can be pushed off screen, collapsed, or hidden outright at 375px. Without
     * this the probe answers the desktop question and the report generalises it
     * to every visitor.
     */
    viewport?: { width: number; height: number };
    /**
     * Cancels the measurement when its ceiling is reached. Closing the page
     * makes every pending protocol call reject, so a renderer that stopped
     * answering cannot keep holding CPU and delaying the next phase.
     */
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const abortError = () => {
    const error = new Error("aborted");
    error.name = "AbortError";
    return error;
  };
  if (opts.signal?.aborted) throw abortError();
  const instance = await browser();
  if (opts.signal?.aborted) throw abortError();
  const context = await instance.createBrowserContext();
  const page = await context.newPage();
  let closing: Promise<void> | null = null;
  const close = (): Promise<void> =>
    (closing ??= (async () => {
      await page.close().catch(() => undefined);
      await context.close().catch(() => undefined);
    })());
  const onAbort = () => {
    void close();
  };
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    if (opts.signal?.aborted) throw abortError();
    if (opts.viewport) {
      await page.setViewport(opts.viewport).catch(() => undefined);
    }
    // Edge clearance only, and only when the caller passes it: a context with
    // no clearance measures the challenge page instead of the site, which is
    // what happened to the consent probe on every gated host. The cookies are
    // session machinery, never a consent choice, so the visitor the probe
    // measures is still one who has made no decision.
    if (opts.cookies?.length && opts.url) {
      await page
        .setCookie(...cookieParams(opts.cookies, opts.url))
        .catch(() => undefined);
    }
    // Same identity as the crawl renders: an isolated tab that still carries
    // the HeadlessChrome token meets the gate the clearance cannot open.
    await applyRealUserAgent(page);
    if (opts.signal?.aborted) throw abortError();
    return await fn(page);
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
    await close();
  }
}

export async function closeBrowser(): Promise<void> {
  await resetBrowser();
}
