/*
 * Load the bundle that is about to be published, in a real browser, and fail
 * if it does not become a page.
 *
 * This exists because of an outage that every other check in the pipeline
 * passed. The landing page imported the engine's framework register, a sha256
 * over that register ran while the module was evaluated, and a browser has no
 * `node:crypto` — so the page threw at import and rendered an empty `#root`.
 * The build was green, the type-check was green, and `check-public-bundle.mjs`
 * was green: all three read files, and a file that throws is still a valid
 * file. Loading it as JavaScript is the only check that can see the difference,
 * so the publish workflow does that here, before anything leaves the machine.
 *
 * What counts as a failure:
 *   - the document does not answer 200;
 *   - `#root` never fills, or the heading is empty — the shape the outage took;
 *   - a page error (an uncaught exception, exactly what happened);
 *   - a console error that the app logged itself;
 *   - a request that failed or answered 4xx/5xx, except the browser's own
 *     `/favicon.ico` probe, which is not the site's business.
 *
 * Usage: node scripts/smoke-site.mjs [dist] [base]
 *   base defaults to SITE_BASE_PATH, then "/" — the same value the build was
 *   given as VITE_BASE, so the page is mounted where it will really live.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const ROOT = join(
  fileURLToPath(new URL("..", import.meta.url)),
  process.argv[2] ?? "dist",
);
const BASE = (process.argv[3] ?? process.env.SITE_BASE_PATH ?? "/").replace(
  /\/*$/,
  "/",
);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

/**
 * Chrome already on the machine, in the order worth trying.
 *
 * The auditor's own browser discovery is in `server/util/browser.ts`, and it is
 * not reused here on purpose: that module is the crawler's, it reads the
 * engine's configuration, and a smoke test for a static bundle should not need
 * a server config to start. The runner image ships `google-chrome`, and the
 * paths below cover the three platforms this project is built on.
 */
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH ?? "",
  process.env.BROWSER_PATH ?? "",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  `${process.env.LOCALAPPDATA ?? ""}\\Google\\Chrome\\Application\\chrome.exe`,
].filter(Boolean);

function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    try {
      if (existsSync(candidate)) return candidate;
    } catch {
      /* unreadable path, keep looking */
    }
  }
  return null;
}

/** The browser's own `/favicon.ico` probe is not a page failure. */
function isBrowserNoise(url) {
  try {
    return new URL(url).pathname.endsWith("/favicon.ico");
  } catch {
    return false;
  }
}

/** Where a request for `pathname` reads from on disk, or null outside the mount. */
function fileFor(pathname) {
  if (!pathname.startsWith(BASE)) return null;
  let rel = decodeURIComponent(pathname.slice(BASE.length));
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  const file = normalize(join(ROOT, rel));
  // A served path is a file inside the bundle or it is nothing: the smoke test
  // must not be able to read a neighbouring directory through `..`.
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return null;
  return file;
}

function serve() {
  const server = createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const file = fileFor(pathname);
    if (!file) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end(`outside the bundle: ${pathname}\n`);
      return;
    }
    try {
      if (!statSync(file).isFile()) throw new Error("not a file");
      const body = readFileSync(file);
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "content-length": String(body.length),
      });
      res.end(body);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end(`no such file: ${pathname}\n`);
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function fail(message, failures) {
  process.stderr.write(`smoke: ${message}\n`);
  for (const failure of failures) process.stderr.write(`  - ${failure}\n`);
  process.exit(1);
}

if (!existsSync(join(ROOT, "index.html"))) {
  fail(`${ROOT} has no index.html. Build first.`, []);
}

const chrome = findChrome();
if (!chrome) {
  fail(
    "no Chrome on this machine. Set CHROME_PATH to its executable; candidates tried:\n    " +
      CHROME_CANDIDATES.join("\n    "),
    [],
  );
}

const server = await serve();
const { port } = server.address();
const origin = `http://127.0.0.1:${port}`;
const url = `${origin}${BASE}`;

const failures = [];
let browser = null;

try {
  browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    // A CI container has no user namespaces to sandbox in, and `/dev/shm` is
    // small enough there that Chrome crashes mid-render without this.
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1440, height: 900 },
  });
  const page = await browser.newPage();

  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    // The URL is only in the response listener, which reports the same failure
    // with the resource named; counting it here as well would report one
    // missing file twice and, worse, make the favicon exemption impossible.
    if (/^Failed to load resource/i.test(text)) return;
    failures.push(`console: ${text}`);
  });
  page.on("pageerror", (error) => {
    failures.push(`page error: ${error.message}`);
  });
  page.on("requestfailed", (request) => {
    if (isBrowserNoise(request.url())) return;
    failures.push(
      `request failed: ${request.url()} (${request.failure()?.errorText ?? "unknown"})`,
    );
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    if (isBrowserNoise(response.url())) return;
    failures.push(`${response.status()} ${response.url()}`);
  });

  const document = await page
    .goto(url, { waitUntil: "networkidle2", timeout: 30_000 })
    .catch((error) => {
      failures.push(`navigation: ${error.message}`);
      return null;
    });

  if (!document)
    fail(`the landing page at ${url} could not be loaded.`, failures);
  if (document.status() !== 200) {
    failures.push(`document answered ${document.status()}, not 200`);
  }

  const rendered = await page
    .waitForFunction(
      () => (document.querySelector("#root")?.childElementCount ?? 0) > 0,
      { timeout: 15_000 },
    )
    .then(() => true)
    .catch(() => false);

  const shape = await page.evaluate(() => ({
    rootChildren: document.querySelector("#root")?.childElementCount ?? 0,
    heading: document.querySelector("h1")?.textContent?.trim() ?? "",
    textLength: document.body?.innerText.trim().length ?? 0,
    title: document.title,
  }));

  // The outage this test was written for left `#root` empty with a working
  // document behind it, so the shell is checked separately from the errors:
  // a page can render nothing without logging anything a listener hears.
  if (!rendered) {
    failures.push(
      `#root never filled (${shape.rootChildren} child element(s), ${shape.textLength} character(s) of text)`,
    );
  }
  if (shape.heading.length === 0) {
    failures.push("the page renders without a heading");
  }
  if (shape.textLength < 500) {
    failures.push(
      `the page carries ${shape.textLength} character(s) of text — an empty shell, not a sales page`,
    );
  }

  if (failures.length > 0) {
    fail(`the bundle at ${ROOT} does not render as a page.`, failures);
  }

  process.stdout.write(
    `smoke OK: ${url}\n  heading: ${shape.heading}\n  title: ${shape.title}\n  text: ${shape.textLength} characters\n  console errors: 0, failed requests: 0\n`,
  );
} finally {
  await browser?.close().catch(() => undefined);
  await new Promise((resolve) => server.close(resolve));
}
