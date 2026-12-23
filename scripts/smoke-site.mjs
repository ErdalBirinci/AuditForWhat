/*
 * Load the bundle that is about to be published, in a real browser, and fail
 * if any of its pages does not become a page.
 *
 * This exists because of an outage that every other check in the pipeline
 * passed. The landing page imported the engine's framework register, a sha256
 * over that register ran while the module was evaluated, and a browser has no
 * `node:crypto` — so the page threw at import and rendered an empty `#root`.
 * The build was green, the type-check was green, and `check-public-bundle.mjs`
 * was green: all three read files, and a file that throws is still a valid
 * file. Loading it as JavaScript is the only check that can see the difference,
 * so this runs before anything leaves the machine.
 *
 * Three pages, because a broken shared chunk takes down whichever of them
 * imports it, and the two behind the sales page are the ones nobody looks at
 * until a customer does: the sales page itself, the recorded demo, and the
 * operator console.
 *
 * The console is checked through its lock rather than at it: a wrong passphrase
 * has to be refused, and the operator passphrase has to open the console behind
 * it. A gate that renders is not a gate that works, and the screen past it is
 * the one an operator sees every day. The passphrase arrives in
 * `SMOKE_MPR_PASSPHRASE` — a repository secret in CI — and is never printed.
 * Without it the console is checked at the gate only; `SMOKE_REQUIRE_UNLOCK=1`
 * (what both workflows set) turns that into a failure instead of a quiet gap.
 *
 * What counts as a failure, per page:
 *   - the document does not answer 200;
 *   - `#root` never fills, or the page carries almost no text — the shape the
 *     outage took;
 *   - a page error (an uncaught exception, exactly what happened);
 *   - a console error that the app logged itself;
 *   - a bundle file that failed or answered 4xx/5xx, except the browser's own
 *     `/favicon.ico` probe, which is not the site's business.
 *
 * The sales page has two structures that carry copy the reader is meant to
 * compare and read, and both fail in a way a text count cannot see: the dossier
 * preview's three tabs can draw one panel three times, and the banner-contrast
 * band can lose a card or a row. So `landing` declares `sections: true` and the
 * run clicks every tab before counting anything: each panel has to be its own
 * text, the tab has to be the one selected, and the panel has to be the one its
 * `aria-labelledby` names. The band has to hold two captioned cards of four
 * rows each with the seam between them. Structure, not wording — the copy is
 * translated into four languages and edited freely, so nothing here reads a
 * sentence.
 *
 * Both structures are then checked again at each screen in `SCREENS`, because
 * the layouts that break them are different ones: the band's two columns
 * collapse to a stack below 900px and its cards keep a fixed padding, and the
 * strip's three flex tabs have to share 390px rather than 1440. A page can pass
 * every desktop check while its fourth row is cut off on a phone, and the two
 * structures are the ones a mobile reader scrolls past. The screens are a
 * narrow phone, the design's own phone, and a phone held sideways — the width
 * where the band has stacked but the scene has not, which neither of the other
 * two produces. Every panel and card is also held to the viewport it was
 * measured in on every pass, so a width that escapes its screen fails wherever
 * it happens rather than only at one size.
 *
 * What is deliberately out of scope: requests to anything but this bundle's own
 * files. The published bundle points at an audit engine whose address is baked
 * in at build time, and a smoke test that fails when somebody's tunnel is down
 * is a test that gets muted: every off-origin request is blocked here, and the
 * app's own `/api/` probe is not counted as a missing file — on a static host a
 * 404 there is the expected answer, not a defect.
 *
 * The one exception is opt-in, and it checks the opposite thing. With
 * `SMOKE_ENGINE_ORIGIN` set to an address the console may call — or
 * `SMOKE_ENGINE_POINTER` set to the document the console reads that address
 * from, which is how a tunnel that was restarted is followed without a rebuild —
 * that origin's `/api/` traffic is let through and the console has to prove it is
 * connected, not merely unlocked: after the passphrase opens it, it must have
 * asked `/api/audits`, been answered 200 — which the engine only does for the
 * token the unlock derives — and drawn what that answer listed in its history
 * rail. A 64-character token in storage says the browser is *ready* to talk to
 * an engine; this says one answered.
 *
 * A list on the screen is still only the index. So one row is then opened, the
 * way an operator opens it: the record the console asks the engine for is read
 * back, and the report on screen has to be that record — its document id, its
 * target, its overall score, a finding from its own body, every binding
 * framework's score in its tile, the cookie table's counts and conflict rows,
 * and every category disagreement the record names — the notice's purposes held
 * against the banner's keys, found on screen under the name the record gave it.
 * A rail that renders and a report that renders are both compatible with an
 * engine that answered nothing; a report whose numbers came out of the answer is
 * not.
 *
 * Without the variable none of that runs and the engine stays blocked, on
 * purpose: a render check that goes red because somebody's tunnel lapsed would
 * be muted within a week, while "the console is published and cannot reach the
 * engine" is a failure worth having when it is asked for explicitly.
 *
 * Usage: node scripts/smoke-site.mjs [dist] [base]
 *   base defaults to SITE_BASE_PATH, then "/" — the same value the build was
 *   given as VITE_BASE, so the pages are mounted where they will really live.
 *
 *   SMOKE_ORIGIN=https://example.github.io runs the same checks against a
 *   deployed site instead of a local directory: no server is started and
 *   `dist` is not read. It is the same test, pointed at the thing that is
 *   actually published — the only way to catch a host that serves the bundle
 *   differently from the disk it came from.
 *
 *   SMOKE_ENGINE_ORIGIN=https://engine.example lets that origin's `/api/`
 *   traffic through and requires the console to list what it holds, then to
 *   open one of those records and show that record's own numbers; see the note
 *   above about why that half is opt-in.
 *
 *   SMOKE_ENGINE_POINTER=https://.../engine.json reads the address from the
 *   pointer first, the way the published console does, and uses that one when
 *   it answers. The pointer request itself is let through, so the run exercises
 *   the same path a reader's browser takes.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createStubEngine } from "./smoke-engine-stub.mjs";

const ROOT = join(
  fileURLToPath(new URL("..", import.meta.url)),
  process.argv[2] ?? "dist",
);
const BASE = (process.argv[3] ?? process.env.SITE_BASE_PATH ?? "/").replace(
  /\/*$/,
  "/",
);

/**
 * The pages that ship, and the least each one has to say.
 *
 * A threshold rather than an exact count on purpose: the copy changes, and a
 * test that has to be edited whenever a sentence is reworded is a test that
 * gets edited without being read. The numbers below are far under what each
 * page renders today (9872, 719 and 335 characters) and far above an empty
 * shell, which is what they are there to catch.
 */
const PAGES = [
  { path: "", name: "landing", minText: 500, sections: true },
  { path: "demo/", name: "demo", minText: 200 },
  {
    path: "MPR/",
    name: "console",
    minText: 150,
    // Past the gate the console mounts the application shell, which says more
    // than the prompt does: 554 characters with an empty session when this was
    // written, against 335 for the gate. The floor sits between the two so the
    // prompt cannot pass for the console.
    unlockedMinText: 400,
    unlock: true,
  },
];

/** The operator passphrase, when this run is allowed to hold it. Never logged. */
const PASSPHRASE = process.env.SMOKE_MPR_PASSPHRASE ?? "";

/** Both workflows set this: a missing secret must fail rather than skip. */
const REQUIRE_UNLOCK = process.env.SMOKE_REQUIRE_UNLOCK === "1";

/**
 * The screens the sales page is also held to, beyond the desktop one.
 *
 * The page's own breakpoints are 620px (the scene behind the preview loses its
 * fan) and 900px (the contrast band stops being two columns), so three sizes
 * cover every side of them:
 *
 * - 390×844, the phone the design was written against. Under both breakpoints,
 *   and the width where three flex tabs have to share 390 rather than 1440.
 * - 320×568, the narrowest screen the page still claims to support: five pixels
 *   under the iPhone SE and the width where a heading, a card's padding or the
 *   language picker runs out of room first. Nothing is expected to be bought on
 *   it; it is the width below which a layout has nowhere left to fold.
 * - 844×390, a phone held sideways. Wider than a phone but still under 900px,
 *   so the band has stacked while the scene has not collapsed — a combination
 *   neither of the other two produces, on a screen only 390px tall.
 *
 * - 160×284, the design's phone at 200% zoom. A browser's zoom does one thing
 *   to layout: it halves the CSS viewport per doubling, so a reader who zooms a
 *   320px screen to 200% lays the page out at 160 CSS px with twice the device
 *   pixels. That is below the width WCAG asks a page to reflow to, so moving
 *   sideways is allowed here and hiding content is not — the pass asks whether
 *   everything the page draws can still be reached, which is the failure it
 *   found: the page clipped 399px of content to 160px at the root.
 *
 * Each is a separately named pass (`landing@320`, `landing@390`,
 * `landing@landscape`, `landing@zoom`) so a failure says which screen saw it.
 */
/**
 * The zoom every page is held to: 200% of a 320px screen is 160 CSS px at twice
 * the device pixels. Named once so the landing page's detailed zoom screen and
 * the whole-page zoom check are the same measurement.
 */
const ZOOM = { width: 160, height: 284, factor: 2 };

const SCREENS = [
  { slug: "320", size: "320×568", width: 320, height: 568 },
  { slug: "390", size: "390×844", width: 390, height: 844 },
  { slug: "landscape", size: "844×390 (landscape)", width: 844, height: 390 },
  {
    slug: "zoom",
    size: `${ZOOM.width}×${ZOOM.height} (320 phone at 200% zoom)`,
    width: ZOOM.width,
    height: ZOOM.height,
    zoom: ZOOM.factor,
  },
];

/**
 * The engine this run is allowed to reach, if any.
 *
 * It is the API origin baked into the bundle at build time (`VITE_API_BASE`),
 * given here rather than read back out of the bundle: a caller that has to name
 * the engine cannot accidentally verify somebody else's.
 */
let ENGINE = (process.env.SMOKE_ENGINE_ORIGIN ?? "").replace(/\/+$/, "");
let ENGINE_ORIGIN = ENGINE ? new URL(ENGINE).origin : "";

/**
 * The document the published console reads for the engine's current address.
 *
 * `SMOKE_ENGINE_POINTER` is the same variable the build bakes in as
 * `VITE_ENGINE_POINTER`. When it is set, the address this run may reach is the
 * one that document names, not the one the bundle was built with — because that
 * is what the console itself will do, and a smoke run that checked anything
 * else would be grading a deployment nobody is using.
 */
const POINTER = (process.env.SMOKE_ENGINE_POINTER ?? "").trim();

/**
 * Serve a stand-in engine from this run's own origin.
 *
 * What this is for: CI has no engine, and pointing it at the production one
 * would make every pull request depend on a process it does not own. With this
 * on, `/api/` is answered from `scripts/smoke-engine-stub.mjs` — the repository's
 * own frozen dossier — and the console's record and report checks run in CI
 * exactly as they do against a real deployment, on every push.
 */
const STUB = process.env.SMOKE_STUB_ENGINE === "1";
const stub = STUB ? createStubEngine() : null;

/** Is this request the pointer, rather than the bundle or the engine? */
function isPointerCall(target) {
  if (!POINTER) return false;
  const want = new URL(POINTER);
  const got = new URL(target);
  return got.origin === want.origin && got.pathname === want.pathname;
}

/**
 * Learn where the engine is, the way the console will.
 *
 * A tunnel is restarted with a new hostname and the pointer is what tells the
 * published page about it; without this the run would block the console's own
 * engine calls (they no longer go to the baked address) and report a working
 * deployment as broken. Unreadable pointer changes nothing: the baked address
 * stands, which is also the console's fallback.
 */
async function adoptEnginePointer() {
  if (!POINTER) return;
  try {
    const response = await fetch(`${POINTER}?v=${Date.now()}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.text()).trim();
    const announced = body.startsWith("{") ? JSON.parse(body).origin : body;
    const url = new URL(String(announced));
    if (url.protocol !== "https:") throw new Error("not HTTPS");
    if (url.pathname !== "/" && url.pathname !== "") {
      throw new Error("not an origin");
    }
    ENGINE = url.origin;
    ENGINE_ORIGIN = url.origin;
    process.stdout.write(`  engine pointer: ${url.origin}\n`);
  } catch (error) {
    process.stdout.write(
      `  engine pointer unreadable (${error.message}); using ${ENGINE || "no engine"}\n`,
    );
  }
}

/** Is this request to the engine's API rather than to the bundle? */
function isEngineCall(target) {
  if (!ENGINE) return false;
  const url = new URL(target);
  return url.origin === ENGINE_ORIGIN && url.pathname.startsWith("/api/");
}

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
  ".mp4": "video/mp4",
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
    // The stub answers `/api/` from the bundle's own origin, so the console's
    // same-origin deployment path is what gets exercised: no baked address, no
    // CORS, and nothing outside this process involved in the run.
    if (STUB && stub.handle(req, res)) return;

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

/* A remote run reads nothing from disk, so the local bundle only has to exist
   when the pages are going to be served from it. */
const remote = (process.env.SMOKE_ORIGIN ?? "").replace(/\/+$/, "");

if (!remote && !existsSync(join(ROOT, "index.html"))) {
  process.stderr.write(`smoke: ${ROOT} has no index.html. Build first.\n`);
  process.exit(1);
}

const chrome = findChrome();
if (!chrome) {
  process.stderr.write(
    "smoke: no Chrome on this machine. Set CHROME_PATH to its executable; candidates tried:\n    " +
      CHROME_CANDIDATES.join("\n    ") +
      "\n",
  );
  process.exit(1);
}

if (PAGES.some((page) => page.unlock) && !PASSPHRASE && REQUIRE_UNLOCK) {
  process.stderr.write(
    "smoke: the console is only half checked without its passphrase, and " +
      "SMOKE_MPR_PASSPHRASE is empty.\n" +
      "  Set the MPR_PASSPHRASE repository secret (or export SMOKE_MPR_PASSPHRASE for a local run),\n" +
      "  or set SMOKE_REQUIRE_UNLOCK=0 to accept a gate-only check.\n",
  );
  process.exit(1);
}

// The stub is the address; a pointer would send the run at somebody else's
// engine and the stub would never be asked anything.
if (!STUB) await adoptEnginePointer();

const server = remote ? null : await serve();
const origin = remote || `http://127.0.0.1:${server.address().port}`;

// A stub run has an engine by definition — the one just mounted at `/api/` on
// this run's own origin — so the console checks below treat it like any other
// engine: it has to list its record, open it, and show that record's numbers.
if (STUB && !ENGINE) {
  ENGINE = origin;
  ENGINE_ORIGIN = origin;
}
const failures = [];
let browser = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A failure is reported with the page it happened on, not just as a message. */
function note(page, message) {
  failures.push(`${page}: ${message}`);
}

/**
 * Is this request one of the bundle's own files?
 *
 * Same origin, inside the mount, and not the app's `/api/` probe. That probe is
 * answered 404 by a static host by design — the console and the demo are built
 * to run without an engine behind them — so counting it would report the
 * deployment's shape as a missing file, and the check would fail for a reason
 * nobody can fix in the bundle.
 */
function isBundleResource(target) {
  if (!target.startsWith(origin)) return false;
  const path = new URL(target).pathname;
  if (!path.startsWith(BASE)) return false;
  if (path.startsWith(`${BASE}api/`)) return false;
  // The browser asks for its own favicon; the site never named that file.
  if (path.endsWith("/favicon.ico")) return false;
  return true;
}

/**
 * Open the console the way an operator does: through the passphrase.
 *
 * A gate that renders is not a gate that works, so this does both halves. First
 * a passphrase that is not the console's, which must be refused and must leave
 * the gate standing. Then the real one, typed rather than injected, and the
 * screen behind it — the application shell an operator uses every day, plus the
 * operator token the unlock derives for the engine.
 *
 * The passphrase is never written to stdout, stderr or an error message here;
 * only whether it was accepted is reported.
 */
async function unlockConsole(tab, spec) {
  if (!(await tab.$("#mpr-passphrase"))) {
    note(
      spec.name,
      "the passphrase gate is missing, so there is nothing to open",
    );
    return null;
  }

  await tab.type("#mpr-passphrase", "smoke-not-the-passphrase", { delay: 2 });
  await tab.keyboard.press("Enter");
  const refused = await tab
    .waitForFunction(
      () =>
        (document.querySelector('[role="alert"]')?.textContent?.trim().length ??
          0) > 0,
      { timeout: 20_000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!refused) note(spec.name, "a wrong passphrase was not refused");
  if (!(await tab.$("#mpr-passphrase"))) {
    note(
      spec.name,
      "the gate opened for a passphrase that is not the console's",
    );
    return null;
  }

  await tab.click("#mpr-passphrase").catch(() => undefined);
  await tab.type("#mpr-passphrase", PASSPHRASE, { delay: 2 });
  await tab.keyboard.press("Enter");

  const opened = await tab
    .waitForFunction(() => !document.querySelector("#mpr-passphrase"), {
      timeout: 30_000,
    })
    .then(() => true)
    .catch(() => false);
  if (!opened) {
    note(spec.name, "the operator passphrase did not open the console");
    return null;
  }

  // The shell mounts before it is filled: it reaches for the engine as it
  // mounts, so the text below the floor for a moment is normal and the text
  // below it after this wait is not. Waiting on the floor rather than sleeping
  // keeps the check honest in both directions.
  await tab
    .waitForFunction(
      (floor) => (document.body?.innerText.trim().length ?? 0) >= floor,
      { timeout: 30_000 },
      spec.unlockedMinText,
    )
    .catch(() => undefined);

  const unlocked = await tab.evaluate(() => ({
    textLength: document.body?.innerText.trim().length ?? 0,
    token: window.localStorage.getItem("sa.operatorToken") ?? "",
  }));
  if (unlocked.textLength < spec.unlockedMinText) {
    note(
      spec.name,
      `the unlocked console carries ${unlocked.textLength} character(s) of text — the gate opened onto nothing`,
    );
  }
  if (!/^[0-9a-f]{64}$/.test(unlocked.token)) {
    note(
      spec.name,
      "unlocking left no derived operator token, so the console cannot authenticate to the engine",
    );
  }
  return unlocked;
}

/**
 * Does the console list what the engine holds?
 *
 * The unlock proves the browser *can* authenticate — it derived the operator
 * token and stored it. That is preparation, not a connection. This reads the
 * traffic the console made once its shell mounted: the list call and the answer
 * to it, and then looks for the audits that answer named in the page itself.
 *
 * The engine requires the operator token on `/api/audits`, so a 200 here also
 * says the derived token is the one the server was configured with. A 401 is the
 * mismatched-halves case: one side was rotated and the other was not.
 *
 * Returns the records it was answered with, so the next check can open one; null
 * when the console is not listing what the engine holds.
 */
async function verifyEngineList(tab, spec, calls) {
  // The list request leaves after the gate closes, and a cross-origin call costs
  // a preflight first, so this waits for the answer rather than looking for one
  // that has already arrived. Reading at a single instant reports "never asked"
  // for a console that was a second away from asking.
  const deadline = Date.now() + 25_000;
  let list = null;
  for (;;) {
    const answered = calls.filter(
      (call) => call.path === "/api/audits" && call.status === 200,
    );
    list = answered[answered.length - 1] ?? null;
    if (list || Date.now() > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  if (!list) {
    const refused = [...calls]
      .reverse()
      .find((call) => call.path === "/api/audits");
    if (!refused) {
      note(
        spec.name,
        `the console never asked ${ENGINE}/api/audits, so nothing is behind it but the interface`,
      );
    } else {
      note(
        spec.name,
        `the engine answered ${refused.status} to /api/audits — the unlock's derived token is not the one this server accepts, or the store is unreachable`,
      );
    }
    return null;
  }

  let audits = null;
  try {
    audits = JSON.parse(await list.response.text());
  } catch {
    audits = null;
  }
  if (!Array.isArray(audits)) {
    note(
      spec.name,
      "/api/audits answered with something that is not a list of audits",
    );
    return null;
  }
  if (audits.length === 0) {
    note(
      spec.name,
      "the engine holds no audits, so there is nothing for the console to list — run one, then ask again",
    );
    return 0;
  }

  // The history rail names each audit by its target, and the label is what an
  // operator clicks. Matching on that is matching on what the engine sent, not
  // on how the rail is styled.
  const targets = audits
    .map((audit) => audit?.target ?? audit?.canonicalUrl)
    .filter((value) => typeof value === "string");

  const countShown = () =>
    tab.evaluate(
      (wanted) =>
        [...document.querySelectorAll("button[title]")]
          .map((button) => button.getAttribute("title"))
          .filter((title) => title && wanted.includes(title)).length,
      targets,
    );
  let shown = await countShown();
  const railDeadline = Date.now() + 15_000;
  while (shown === 0 && Date.now() < railDeadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    shown = await countShown();
  }
  if (shown === 0) {
    note(
      spec.name,
      `the engine listed ${audits.length} audit(s) and the console showed none of them`,
    );
  }
  return audits;
}

/**
 * How many rows one run will open while looking for a comparable cookie table.
 *
 * Sized from the store this publishes against: 47 records over 24 distinct
 * targets, and the first one whose notice published a table sits at row 19. A
 * smaller cap reported "nothing to compare" on a store that had ten records to
 * compare, which is a check that talks itself out of doing its job.
 */
const MAX_ROWS_OPENED = 24;

/** The findings of the instruments that bind, in the record's own order. */
function bindingFindings(payload) {
  return (Array.isArray(payload?.frameworks) ? payload.frameworks : [])
    .filter((framework) => framework?.binding)
    .flatMap((framework) =>
      Array.isArray(framework.findings) ? framework.findings : [],
    );
}

/**
 * Click one row and read back the record the console asked the engine for.
 *
 * The rail lists what the engine sent, but a rail is an index: it says nothing
 * about the screen behind a click. So this clicks the row, waits for that
 * record's own `/api/audits/<id>` answer, and then holds the report against it —
 * the document id on the letterhead, the target, the overall score in the gauge,
 * and a finding from the record's body. Any report at all would match a score of
 * 70; the id is what makes the comparison specific.
 *
 * A baseline load complicates this: opening a record makes the report ask for
 * the previous audit of the same site too, so more than one detail request
 * leaves after the click. Every one of them is read and the one whose id the row
 * stands for is the answer used — taking whichever answered last would compare
 * against a different record on exactly the screens worth checking.
 *
 * Returns the record itself, so the caller can hold the rest of the report
 * against it, or null after writing the note that explains why it could not.
 */
async function openRow(tab, spec, calls, row) {
  const from = calls.length;

  // Tagged rather than clicked by position: two lists on this screen can name
  // the same target — the rail and the start form's own history — and either is
  // a real way in, so the first one found is the one to click.
  // Any tag from the previous row is cleared first: React does not remove an
  // attribute it never set, so a second row would be tagged beside the first and
  // the click would take the earlier one — re-opening the record just left.
  const tagged = await tab.evaluate(
    (targets) => {
      for (const stale of document.querySelectorAll("[data-smoke-row]")) {
        stale.removeAttribute("data-smoke-row");
      }
      const buttons = [...document.querySelectorAll("button[title]")];
      const match = buttons.find((button) =>
        targets.includes(button.getAttribute("title") ?? ""),
      );
      if (!match) return null;
      match.setAttribute("data-smoke-row", "1");
      return match.getAttribute("title");
    },
    [row.target],
  );

  if (!tagged) {
    note(
      spec.name,
      `the engine listed "${row.target}" and the console drew no row for it`,
    );
    return null;
  }

  // The rail sits below the fold in a short window once a report is open, so an
  // operator scrolls before clicking and so does this. Without the scroll the
  // geometric click lands outside the viewport and fails on an element that is
  // perfectly clickable by hand.
  await tab
    .evaluate(() => {
      document
        .querySelector('[data-smoke-row="1"]')
        ?.scrollIntoView({ block: "center" });
    })
    .catch(() => undefined);
  await sleep(150);

  const clicked = await tab
    .click('[data-smoke-row="1"]')
    .then(() => true)
    .catch(() => false);
  if (!clicked) {
    note(spec.name, `the row for "${tagged}" could not be clicked`);
    return null;
  }

  const wanted = (call) =>
    [...row.ids].some(
      (id) => call.path === `/api/audits/${encodeURIComponent(id)}`,
    );

  const deadline = Date.now() + 25_000;
  // Every record this click's answers carried, in the order they arrived. More
  // than one is normal on a store that holds several audits of the same site:
  // the report asks for the previous audit of its target on the way, and that
  // answer sits beside the record the row stands for. Keeping the last one would
  // compare the screen with the baseline it was drawn against — a comparison
  // that fails when a site has history and passes when it has none.
  const matched = new Map();
  // Records that answered for another site. The baseline load answers for the
  // same site and is not one of these, so a wrong row stays distinguishable from
  // a comparison that was simply fetched too.
  const elsewhere = new Set();
  for (;;) {
    for (const call of calls.slice(from)) {
      if (call.status !== 200) continue;
      if (!/^\/api\/audits\/[^/]+$/.test(call.path)) continue;
      let body = null;
      try {
        body = JSON.parse(await call.response.text());
      } catch {
        body = null;
      }
      if (!body || typeof body !== "object") continue;
      if (row.ids.has(String(body.id))) {
        if (!matched.has(String(body.id))) matched.set(String(body.id), body);
      } else if (
        typeof body.target === "string" &&
        body.target !== row.target
      ) {
        elsewhere.add(String(body.id));
      }
    }
    if (matched.size > 0 || Date.now() > deadline) break;
    await sleep(250);
  }

  // The record on the screen decides: the report prints its own id, so an answer
  // carrying an id the page never shows is a record this click did not open.
  // When nothing is on the page yet, the first answer is the one the click asked
  // for — the baseline is requested after that record has loaded.
  let opened = null;
  if (matched.size === 1) {
    opened = [...matched.values()][0];
  } else if (matched.size > 1) {
    const shownId = await tab
      .evaluate(
        (ids) => {
          const text = document.body?.innerText ?? "";
          return ids.find((id) => text.includes(id)) ?? null;
        },
        [...matched.keys()],
      )
      .catch(() => null);
    opened = shownId ? matched.get(shownId) : [...matched.values()][0];
  }

  if (!opened) {
    const refused = calls
      .slice(from)
      .filter((call) => wanted(call))
      .pop();
    // Only a 4xx/5xx is the engine refusing the record; a 304 is the browser's
    // own cache answering for it, which the run disables but does not assume.
    if (refused && refused.status >= 400) {
      note(
        spec.name,
        `opening "${tagged}" was answered ${refused.status} — the record is listed but not readable`,
      );
    } else if (elsewhere.size > 0) {
      note(
        spec.name,
        `the row labelled "${tagged}" opened ${[...elsewhere].join(", ")} instead of ${[...row.ids].join(", ")}`,
      );
    } else {
      note(
        spec.name,
        `clicking "${tagged}" asked the engine for no record, so the report behind the rail is not the engine's`,
      );
    }
    return null;
  }

  const id = String(opened.id);
  const target = typeof opened.target === "string" ? opened.target : "";

  if (target !== tagged) {
    note(
      spec.name,
      `the row labelled "${tagged}" holds the record for "${target}" — the rail opens a different site than it names`,
    );
  }

  // The letterhead is where the report states what it is, and it is the only
  // place the identity is read from: the same id is printed again by the share
  // panel, the seal and the accessibility documents, so a check over the page's
  // whole text finds it after the masthead has stopped naming the record at
  // all. `data-record` marks the letterhead itself, which makes waiting on it
  // waiting for this record's screen rather than for any screen that repeats
  // the id somewhere.
  const drawn = await tab
    .waitForFunction(
      (wantedId) =>
        [...document.querySelectorAll("[data-record]")].some(
          (node) => node.getAttribute("data-record") === wantedId,
        ),
      { timeout: 25_000 },
      id,
    )
    .then(() => true)
    .catch(() => false);

  if (!drawn) {
    const seen = await tab.evaluate(() => ({
      length: document.body?.innerText.trim().length ?? 0,
      heading: document.querySelector("h1")?.textContent?.trim() ?? "",
    }));
    note(
      spec.name,
      `the engine answered with record ${id} and the screen never showed it (${seen.length} character(s), heading "${seen.heading}")`,
    );
    return null;
  }

  // The two things the letterhead prints, read as fields rather than as text:
  // the face line names the host and the meta names the id, and either one
  // printed from another record leaves the document introducing a service that
  // is not the one audited.
  const letterhead = await tab.evaluate((wantedId) => {
    const head = [...document.querySelectorAll("[data-record]")].find(
      (node) => node.getAttribute("data-record") === wantedId,
    );
    const field = (name) =>
      (head?.querySelector(`[${name}]`)?.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim();
    const urlNode = head?.querySelector("[data-record-url]") ?? null;
    return {
      id: field("data-record-id"),
      host: field("data-record-host"),
      url: field("data-record-url"),
      /* Laid out wider than the line it sits in leaves the rest of the address
         outside the clip. An ellipsis is not an address, and half of one cannot
         be held against the record. */
      cut: urlNode ? urlNode.scrollWidth - urlNode.clientWidth : 0,
    };
  }, id);

  /* The same reading the letterhead makes of its own target: a URL answers with
     its host, and a bare string is its own host. */
  let host = target;
  try {
    host = new URL(target).hostname;
  } catch {
    /* Target left as written. */
  }

  if (letterhead.id !== id) {
    note(
      spec.name,
      `the letterhead declares record ${id} and prints ${letterhead.id || "no id"}`,
    );
  }
  if (letterhead.host !== host) {
    note(
      spec.name,
      `record ${id} was audited at ${host} and the letterhead names ${letterhead.host || "no host"}`,
    );
  }

  /* The page the audit ran on, not the site it belongs to: a letterhead that
     prints the origin has dropped the path, so a record opened from the rail is
     introduced by an address nobody audited while the host line still reads
     right. A record that carries no canonical address is not held to one. */
  const address =
    typeof opened.canonicalUrl === "string"
      ? opened.canonicalUrl.replace(/\s+/g, " ").trim()
      : "";
  if (address.length > 0 && letterhead.url !== address) {
    note(
      spec.name,
      `the letterhead prints ${letterhead.url || "no address"} for a record audited at ${address}`,
    );
  }

  if (letterhead.cut > 1) {
    note(
      spec.name,
      `the letterhead cuts the address it prints: ${letterhead.url || "nothing"} needs ${letterhead.cut}px more than the line it sits in`,
    );
  }

  // The score, read off the gauge rather than the text: the same figure appears
  // in bars and tables, while the hero ring is the one number that labels
  // itself as the overall score.
  const score = opened.scorecard?.overall;
  const gauges = await tab.evaluate(() =>
    [...document.querySelectorAll('[role="img"][aria-label]')].map(
      (node) => node.getAttribute("aria-label") ?? "",
    ),
  );
  if (typeof score !== "number") {
    note(spec.name, `record ${id} carries no overall score to compare`);
  } else if (
    !gauges.some((label) => label.trim().endsWith(`: ${score} / 100`))
  ) {
    note(
      spec.name,
      `record ${id} scores ${score} and no gauge on the report reads ${score} / 100 (gauges: ${gauges.join(" | ") || "none"})`,
    );
  }

  // One finding from the record's own body, because a letterhead can be filled
  // from a summary while the body is drawn from somewhere else.
  const probe = bindingFindings(opened).find(
    (finding) =>
      typeof finding?.title === "string" && finding.title.trim().length >= 12,
  );
  if (probe) {
    const shown = await tab
      .waitForFunction(
        (title) => (document.body?.innerText ?? "").includes(title),
        { timeout: 15_000 },
        probe.title,
      )
      .then(() => true)
      .catch(() => false);
    if (!shown) {
      note(
        spec.name,
        `record ${id} carries the finding "${probe.title}" and the report does not show it`,
      );
    }
  }

  return opened;
}

/**
 * Hold the instrument tiles against the record's own scores.
 *
 * Each binding framework is drawn as a tile whose heading is the record's own
 * `short` name and whose first tabular span is its score. Both come back from
 * the same record, so a tile that reads 60 where the record says 62 is the
 * failure this looks for — worse than a missing tile, because it looks right.
 */
async function verifyTiles(tab, spec, record) {
  const id = String(record.id);
  const frameworks = (Array.isArray(record.frameworks) ? record.frameworks : [])
    .filter((framework) => framework?.binding)
    .filter(
      (framework) =>
        typeof framework.short === "string" &&
        framework.short.length > 0 &&
        typeof framework.score === "number",
    );

  const tiles = await tab.evaluate(() =>
    [...document.querySelectorAll("article")]
      .map((article) => ({
        name: article.querySelector("h3")?.textContent?.trim() ?? "",
        score: article.querySelector("span.tabular")?.textContent?.trim() ?? "",
        // Matching text is not the same as a tile a reader can see: a breakpoint
        // that hides the tiles leaves every name and score in the markup. This
        // is the check the zoom pass leans on, where a report can collapse to a
        // summary while still carrying all of its numbers in the DOM.
        drawn: article.getClientRects().length > 0,
      }))
      .filter((tile) => tile.name.length > 0),
  );

  let drawn = 0;
  for (const framework of frameworks) {
    const tile = tiles.find((candidate) => candidate.name === framework.short);
    if (!tile) {
      note(
        spec.name,
        `record ${id} scores ${framework.short} at ${framework.score} and the report has no tile for it`,
      );
      continue;
    }
    if (!tile.drawn) {
      note(
        spec.name,
        `record ${id}'s tile for ${framework.short} carries ${tile.score || "no score"} but is not drawn`,
      );
      continue;
    }
    if (tile.score !== String(framework.score)) {
      note(
        spec.name,
        `record ${id} scores ${framework.short} at ${framework.score} and its tile reads ${tile.score || "nothing"}`,
      );
      continue;
    }
    drawn += 1;
  }

  return { drawn, total: frameworks.length };
}

/**
 * Hold the cookie block against the record's own comparison.
 *
 * A notice's cookie table is a representation about storage, and the report sets
 * the declared counts beside the observed ones and lists where the two
 * disagree. The summary is one sentence of six counts in a fixed order, so it is
 * matched as that order rather than by label: the labels are translated, the
 * sequence is not. Rows are matched by exact cell text, because a cookie name is
 * short enough to appear in prose by accident.
 *
 * Two absences are reported as absences, never as agreement: a record written
 * before the comparison existed carries no table at all, and a notice that
 * published none has nothing to hold the responses against.
 */
async function verifyCookies(tab, spec, record) {
  const id = String(record.id);
  const cookie = record.deepInspection?.cookieTable;

  if (!cookie || typeof cookie.declaredCount !== "number") {
    return { status: "unmeasured", declared: 0, observed: 0, rows: 0 };
  }
  if (cookie.declaredCount === 0) {
    return {
      status: "no-table",
      declared: 0,
      observed: Number(cookie.observedCount ?? 0),
      rows: 0,
    };
  }

  const counts = [
    cookie.declaredCount,
    cookie.observedCount,
    cookie.undeclared,
    cookie.durationMismatches,
    cookie.purposeMismatches,
    cookie.unverified,
  ].map((value) => String(value ?? "?"));

  // The counts in order, with only non-digits allowed between them: a translated
  // label has letters in it, a different figure would have a digit there.
  const sequence = counts.join("[^0-9]*");
  const summary = await tab.evaluate((pattern) => {
    const re = new RegExp(pattern);
    return [...document.querySelectorAll("p")].some((node) =>
      re.test((node.textContent ?? "").replace(/\s+/g, " ").trim()),
    );
  }, sequence);

  if (!summary) {
    note(
      spec.name,
      `record ${id} counts ${counts[0]} declared and ${counts[1]} observed cookie(s) and the report draws no such summary`,
    );
  }

  const issues = Array.isArray(cookie.issues) ? cookie.issues : [];
  if (issues.length > 0) {
    const names = issues.slice(0, 5).map((issue) => issue.name);
    // The name is the cell's own first text node; the kind label sits in a
    // nested span, so the cell's whole text is the name with a category glued on
    // and comparing against it would never match.
    const cells = await tab.evaluate(() =>
      [...document.querySelectorAll("td.font-mono")].map((cell) =>
        (cell.firstChild?.textContent ?? cell.textContent ?? "").trim(),
      ),
    );
    for (const name of names) {
      if (!cells.includes(name)) {
        note(
          spec.name,
          `record ${id} reports a cookie conflict for "${name}" and the table has no row for it`,
        );
      }
    }
  }

  return {
    status: "compared",
    declared: cookie.declaredCount,
    observed: Number(cookie.observedCount ?? 0),
    rows: issues.length,
  };
}

/**
 * Hold the category comparison against the record it was drawn from, row by row.
 *
 * The cookie block asks whether a cookie is described; this one asks whether a
 * purpose can be refused at all, and it is a second document because the two
 * fail separately: a notice can list its cookies exhaustively while the banner
 * offers a single accept button. Its rows are keyed by category rather than by
 * name, so a row is matched on the first cell — the category, which is a plain
 * word in the record's own language of categories and not translated — and its
 * finding cell has to be the sentence the record wrote, verbatim. Matching the
 * sentence is what makes the check per-row instead of per-table: a report that
 * printed the right number of rows, all of them the same one, would pass a count
 * and fails this.
 *
 * The summary is five counts in a fixed order, matched as that order because the
 * labels around them are translated. `compared: false` is reported as one side
 * missing, never as agreement: the report says so too, and a record where the
 * banner was never read must not be held to a clean verdict.
 */
async function verifyCategoryParity(tab, spec, record) {
  const id = String(record.id);
  const cookieTable = record.deepInspection?.cookieTable;
  const categories = cookieTable?.categories;

  if (!categories || !Array.isArray(categories.declared)) {
    return { status: "unmeasured", declared: 0, offered: 0, rows: 0 };
  }

  /* The report draws this comparison inside the section it belongs to, which it
     only draws when the notice published a table with rows in it. A record whose
     notice published none is a record where these rows are absent by design, so
     that absence is reported as unmeasured rather than as a missing row. */
  if (!(Number(cookieTable?.declaredCount) > 0)) {
    return { status: "unmeasured", declared: 0, offered: 0, rows: 0 };
  }

  const declared = categories.declared.length;
  const offered = Array.isArray(categories.offered)
    ? categories.offered.length
    : 0;
  const issues = Array.isArray(categories.issues) ? categories.issues : [];

  /* The report prints the five counts whenever a comparison ran at all
     (`compared !== false`) and a note instead when a side was missing, so the
     summary is expected exactly then. On a record where `compared` is false the
     report draws no counts, and asking for them would report a missing sentence
     the design never promised. */
  if (categories.compared !== false) {
    const counts = [
      declared,
      offered,
      categories.notOffered,
      categories.observedWithoutKey,
      categories.unusedKeys,
    ].map((value) => String(value ?? "?"));
    const sequence = counts.join("[^0-9]*");
    const summary = await tab.evaluate((pattern) => {
      const re = new RegExp(pattern);
      return [...document.querySelectorAll("p")].some((node) =>
        re.test((node.textContent ?? "").replace(/\s+/g, " ").trim()),
      );
    }, sequence);

    if (!summary) {
      note(
        spec.name,
        `record ${id} compares ${counts[0]} declared categor(ies) with ${counts[1]} banner key(s) and the report draws no such summary`,
      );
    }
  }

  if (issues.length === 0) {
    return {
      /* A clean verdict is the report's own sentence, and it prints that only
         when `compared` is explicitly true. An empty issue list on a record
         where one side was missing means nothing was compared, so it is
         reported as missing rather than as agreement — the same reading the
         report makes, and the reason the two cannot disagree silently. */
      status: categories.compared === true ? "clean" : "one-side",
      declared,
      offered,
      rows: 0,
    };
  }

  /* One read of the whole table: each cell's first text node (the row's own
     subject, before the translated kind label) and its full text (where the
     record's sentence lives). Both normalised, because the report wraps a
     sentence across lines in narrow layouts and whitespace is not evidence. */
  const rows = await tab.evaluate(() =>
    [...document.querySelectorAll("tr")].map((row) =>
      [...row.children].map((cell) => ({
        head: (cell.firstChild?.textContent ?? "").trim(),
        text: (cell.textContent ?? "").replace(/\s+/g, " ").trim(),
      })),
    ),
  );
  const table = rows.filter((cells) => cells.length >= 2);

  let verified = 0;
  for (const issue of issues.slice(0, 5)) {
    const wanted = String(issue.category ?? "").toLowerCase();
    const row = table.find(
      (cells) => (cells[0]?.head ?? "").toLowerCase() === wanted,
    );
    if (!row) {
      note(
        spec.name,
        `record ${id} reports a category conflict for "${issue.category}" (${issue.kind}) and the report has no row for it`,
      );
      continue;
    }
    const sentence = String(issue.detail ?? "")
      .replace(/\s+/g, " ")
      .trim();
    if (!row.some((cell) => cell.text.includes(sentence))) {
      note(
        spec.name,
        `record ${id}'s "${issue.category}" row does not carry the finding the record wrote, which reads: ${sentence.slice(0, 90)}`,
      );
      continue;
    }
    verified += 1;
  }

  return { status: "compared", declared, offered, rows: verified };
}

/**
 * How many archived records one run will read while looking for a category
 * conflict to hold the screen against.
 *
 * A conflict needs a notice that describes a purpose and a banner that offers no
 * key for it, which is rarer than a declared cookie table: on the store this
 * publishes against, two records of fifty-three carry one, and both are older
 * runs of a site whose newest record is clean. The newest record of each target
 * is what the rail opens, so a walk that stops there can honestly report "no
 * disagreement to find" on every row and never exercise the table at all.
 *
 * The budget is therefore derived from the store rather than fixed at one
 * store's size. A fixed dozen covered the fifty-three-record store this was
 * written against and would have read a sixth of a store six times its size: an
 * archive walk that stops short of the records it holds is the one failure the
 * number cannot report as a failure, because the tenth record of a truncated
 * walk looks exactly like the last record of a complete one.
 *
 * The depth is per target and follows that target's own history, because a flat
 * allowance per target is the same shape of mistake one level down: the site
 * that has been audited fifty times is exactly the site whose older runs hold
 * the disagreement, and two records of its fifty would read the runs either side
 * of the fix and none of what came before. So a target's strand is read to its
 * end — up to a dozen runs of one site — with a ceiling on the whole walk that a
 * single run can still afford. When the ceiling is reached the surplus is
 * printed, so a bounded walk is described as bounded rather than as complete.
 *
 * A share of a target's runs rather than all of them was tried first, and it
 * lost coverage instead of gaining it: on the store this publishes against it
 * read twenty-one records where the plain budget read thirty-one, and the two
 * records that carry the disagreement were among the ten it left out — a walk
 * that reads deeper into long histories must not buy that by reading less
 * anywhere. So the strand is read whole, and the ceiling is the only thing that
 * ever stops the walk short.
 */
const MAX_PROBES_PER_TARGET = 12;
const MAX_HISTORY_PROBES = 80;

/** How deep to read into a target that holds `count` archived records. */
function probesFor(count) {
  return Math.min(count, MAX_PROBES_PER_TARGET);
}

/**
 * The records the archive walk will read, in the order it reads them.
 *
 * Breadth before depth, because the two failures are not equally expensive: a
 * store of many sites where one site's whole history is read first would spend
 * the ceiling on that site and never reach the others, while a site with a long
 * history that is never read deeper is the case this is for. So every target's
 * newest record is offered before any target's second, and so on, and the
 * targets that published a table come first inside each round — a notice
 * describes a site rather than a page, and a conflict needs a notice that
 * declares a purpose, so a site with no table has nothing to disagree about.
 *
 * `skip` holds the records the rail already opened, which have been read
 * already. A record the store lists without a target cannot be grouped with a
 * history, so it stands alone as a group of one rather than being dropped: it
 * may still carry a conflict, and "we could not file it" is not a reason to
 * read nothing.
 *
 * Each entry carries the strand it belongs to, because the total is not the
 * claim being made: the walk's depth is per target, and "40 of 40 records read"
 * says nothing about whether the site with thirteen runs was read to twelve or
 * to two. The strand travels with the record so the caller can say which one it
 * went deepest into, which is the only place the depth rule is visible.
 */
function historyOrder(listed, skip, withTable) {
  const hostOf = (target) => {
    try {
      return new URL(String(target)).hostname;
    } catch {
      return "";
    }
  };
  const hosting = new Set((withTable ?? []).map(hostOf).filter(Boolean));

  const groups = new Map();
  for (const audit of listed) {
    const id = audit?.id;
    if (typeof id !== "string" || skip.has(id)) continue;
    const target = String(audit?.target ?? "");
    const group = target || `record:${id}`;
    groups.set(group, [...(groups.get(group) ?? []), id]);
  }

  // The store lists newest first, so the runs a shallow read drops are its
  // oldest ones — and each group is cut before the rounds are walked. How many
  // runs the strand held before that cut travels with every entry, because the
  // claim being checked is "read as deep as the rule allows", which needs both
  // numbers side by side.
  const ranked = [...groups]
    .map(([target, ids]) => [target, ids.slice(0, probesFor(ids.length))])
    .sort(
      ([a], [b]) =>
        Number(!hosting.has(hostOf(a))) - Number(!hosting.has(hostOf(b))),
    );

  // The store's own shape, before any walk: every strand with how many runs it
  // holds. The claims below are checked against this rather than against the
  // order the walk produced, or a rule that changed its own depth would move the
  // expectation with it and every check would agree with every bug.
  const strands = [...groups].map(([group, ids]) => ({
    group,
    name: group.startsWith("record:") ? "" : group,
    held: ids.length,
  }));

  const deepest = ranked.reduce(
    (most, [, ids]) => Math.max(most, ids.length),
    0,
  );
  const order = [];
  for (let depth = 0; depth < deepest; depth += 1) {
    for (const [group, ids] of ranked) {
      if (!ids[depth]) continue;
      order.push({ id: ids[depth], group });
    }
  }
  return { order, strands };
}

/**
 * What the archive walk claims about the store, checked in one place.
 *
 * Three numbers are printed and each can be wrong in a way that reads like
 * success: the walk can offer more records than one run may read; it can call
 * something complete because it stopped counting what it skipped; and it can
 * read one run of each target and print the same "N of N" as a walk that read a
 * strand to its end. They are checked together because they are one claim —
 * "this is what the store held, this is how much of it was read, this is what
 * was left" — and because whoever asks why a green run finished an archive it
 * did not read should find all of it in one place rather than three.
 *
 * Depth is checked per strand and against that strand's own history: as many
 * runs as the target holds, never more than the cap, and never fewer while the
 * whole store fits under the ceiling. Past that, a strand short of the cap is
 * the ceiling doing its job, which the surplus beside it already reports.
 *
 * Returns the strand the walk read deepest into, so the caller can print it:
 * that is the number no total can stand in for.
 */
function checkArchiveWalk(spec, { eligible, candidates, beyond, strands }) {
  const label = (strand) => strand.name || "a record with no target";
  // What the rule owes the store, worked out from the store: each strand read to
  // its end, up to the per-target cap. The band below is the walk's share of
  // that, and it is the only expectation the fixture can be wrong about.
  const allowed = strands.map((strand) => ({
    ...strand,
    runs: Math.min(strand.held, MAX_PROBES_PER_TARGET),
  }));
  const capacity = allowed.reduce((total, strand) => total + strand.runs, 0);
  const expected = Math.min(capacity, MAX_HISTORY_PROBES);

  // The walk offered exactly what the store's shape and the ceiling allow: no
  // more (a ceiling that is not enforced), no fewer (a depth rule that reads
  // one run of each target, or half of every strand, offers fewer).
  if (candidates.length !== expected) {
    note(
      spec.name,
      `the archive walk offered ${candidates.length} record(s) where ${capacity} run(s) fit each target's depth and the ${MAX_HISTORY_PROBES} ceiling allows ${expected}`,
    );
  }

  // The arithmetic of the surplus: what the store held minus what was offered.
  // Counted against the walk's own order instead, the records a target's depth
  // left out go unreported, which is how a bounded run prints "0 beyond" over an
  // archive it never finished.
  if (beyond !== eligible - candidates.length) {
    note(
      spec.name,
      `the walk offered ${candidates.length} record(s) and reported ${beyond} beyond its budget, which does not add up to the ${eligible} the store holds`,
    );
  }

  const read = new Map();
  for (const entry of candidates) {
    read.set(entry.group, (read.get(entry.group) ?? 0) + 1);
  }

  // Fair share, because the walk goes breadth first: no strand is read less than
  // its share of the rounds the ceiling paid for, and none past its own depth.
  // A walk that read one strand to completion would fail the first bound even
  // though its total matched.
  const floor = Math.floor(candidates.length / Math.max(1, allowed.length));
  const spare = capacity <= MAX_HISTORY_PROBES;
  for (const strand of allowed) {
    const got = read.get(strand.group) ?? 0;
    if (got > strand.runs) {
      note(
        spec.name,
        `the archive walk read ${got} run(s) of ${label(strand)} where the depth rule allows ${strand.runs} (${strand.held} in the store, cap ${MAX_PROBES_PER_TARGET})`,
      );
      continue;
    }
    if (spare && got < strand.runs) {
      note(
        spec.name,
        `the archive walk read ${got} of the ${strand.runs} run(s) ${label(strand)} holds within its depth, and the whole store fitted the walk, so the rest went unread`,
      );
      continue;
    }
    if (got < Math.min(strand.runs, floor)) {
      note(
        spec.name,
        `the archive walk read ${got} run(s) of ${label(strand)} where breadth first reading owes it at least ${Math.min(strand.runs, floor)} before the ceiling stops the walk`,
      );
    }
  }

  let deepest = null;
  for (const strand of allowed) {
    const got = read.get(strand.group) ?? 0;
    if (!deepest || got > deepest.read) {
      deepest = { strand: label(strand), read: got };
    }
  }
  return deepest;
}

/**
 * Ask the archive which records have a category conflict, before opening one.
 *
 * The records are read through the page's own fetch with the console's own
 * token, so this is the console reading the engine it is already signed in to,
 * not the test holding a credential of its own. Nothing is drawn from the
 * answer: it decides which record is worth opening, which is the choice an
 * operator makes when they go looking for a dossier to read.
 *
 * Every candidate is read rather than stopping at the first hit, because the
 * count is the point as much as the choice: a store that holds a conflict the
 * run never opened is a run that could have been green about nothing, and "0 of
 * the twelve offered" is the only way to tell that apart from "we did not
 * look". What did not fit the budget is printed beside it for the same reason.
 *
 * Returns the first hit, how many of the records read carry a conflict, and how
 * many answered at all. A record that will not answer is neither: it is counted
 * as read only when it was.
 */
async function probeHistory(tab, ids) {
  if (ids.length === 0 || !ENGINE) return null;
  return tab
    .evaluate(
      async (base, wanted) => {
        const token = window.localStorage.getItem("sa.operatorToken") ?? "";
        const headers = token ? { authorization: `Bearer ${token}` } : {};
        let read = 0;
        let conflicts = 0;
        let id = null;
        for (const candidate of wanted) {
          try {
            const response = await fetch(
              `${base}/api/audits/${encodeURIComponent(candidate)}`,
              { headers },
            );
            if (!response.ok) continue;
            const body = await response.json();
            read += 1;
            const issues =
              body?.deepInspection?.cookieTable?.categories?.issues;
            if (Array.isArray(issues) && issues.length > 0) {
              conflicts += 1;
              if (id === null) id = String(body.id ?? candidate);
            }
          } catch {
            // A record that will not answer is not evidence either way, and the
            // next candidate is cheaper to try than to explain.
          }
        }
        return { id, conflicts, read };
      },
      ENGINE,
      ids,
    )
    .catch(() => null);
}

/**
 * Open one record by the address the console gives it.
 *
 * `?audit=<id>` is how the console tells one operator about a record another one
 * is looking at, so it is a real way into the screen rather than a test hook,
 * and it is the only way to reach a record that is not the newest for its
 * target. The record the page reads back is returned, so the caller can hold the
 * report on screen against it exactly as it does after a click.
 */
async function openDeepLinked(tab, spec, calls, id) {
  let address;
  try {
    address = new URL(tab.url());
  } catch {
    note(
      spec.name,
      `the console's address could not be read back: ${tab.url()}`,
    );
    return null;
  }
  address.searchParams.set("audit", id);

  const from = calls.length;
  const document = await tab
    .goto(address.toString(), { waitUntil: "networkidle2", timeout: 30_000 })
    .catch((error) => {
      note(spec.name, `navigation to record ${id}: ${error.message}`);
      return null;
    });
  if (!document) return null;

  const path = `/api/audits/${encodeURIComponent(id)}`;
  const deadline = Date.now() + 25_000;
  for (;;) {
    for (const call of calls.slice(from)) {
      if (call.status !== 200 || call.path !== path) continue;
      let body = null;
      try {
        body = JSON.parse(await call.response.text());
      } catch {
        body = null;
      }
      if (body && String(body.id) === id) {
        // The report is drawn from that answer, so the screen is only read once
        // the record's own target has reached the page.
        if (typeof body.target === "string" && body.target.length > 0) {
          await tab
            .waitForFunction(
              (text) => (document.body?.innerText ?? "").includes(text),
              { timeout: 10_000 },
              body.target,
            )
            .catch(() => undefined);
        }
        return body;
      }
    }
    if (Date.now() > deadline) break;
    await sleep(200);
  }

  note(
    spec.name,
    `the console was asked for record ${id} and never read it back`,
  );
  return null;
}

/**
 * Click every tab in the dossier preview and hold each panel to its own tab.
 *
 * The preview is the page's proof: three views of one real dossier, selected by
 * a tab strip. The ways that breaks are quiet ones — a panel that renders empty,
 * a click that leaves the previous moment standing, `aria-selected` that never
 * moves, or a panel whose `aria-labelledby` points at a tab other than the active
 * one, which is what a screen reader announces. All four pass a text count, so
 * this drives the strip the way a reader does and reads back what changed.
 *
 * Text-only, deliberately: the tab labels and the panel copy are translated, so
 * the check is that each panel says something substantial, that no two panels
 * say the same thing, and that the accessible wiring is intact — not what any of
 * them says.
 */
async function verifyTabs(tab, spec, scrollable = false) {
  const strip = await tab.evaluate(() => {
    const list = document.querySelector('[role="tablist"]');
    if (!list) return null;
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const box = list.getBoundingClientRect();
    return {
      count: tabs.length,
      ids: tabs.map((node) => node.id),
      labels: tabs.map((node) => node.textContent?.trim() ?? ""),
      // A tab that a breakpoint hides is still in the strip's markup; the count
      // that matters is the one a reader can press.
      shown: tabs.filter((node) => node.getClientRects().length > 0).length,
      width: Math.round(box.width),
      right: Math.round(box.right),
      viewport: document.documentElement.clientWidth,
    };
  });

  if (!strip) {
    note(spec.name, "the dossier preview has no tab strip");
    return null;
  }
  // Inside its viewport, not merely present: a strip wider than the screen it
  // is on scrolls the whole page sideways, which is the mobile failure a text
  // count and an element count both miss. `scrollable` is true only on the
  // zoomed screen, where the caller has already scrolled the page to its right
  // end: there the strip may be wider than the screen, and `right` is the answer
  // to whether a reader can pan to the last tab.
  const stripOff = scrollable
    ? strip.right > strip.viewport + 1
    : strip.width > strip.viewport + 1 || strip.right > strip.viewport + 1;
  if (stripOff) {
    note(
      spec.name,
      scrollable
        ? `the tab strip still ends at ${strip.right}px after scrolling, in a ${strip.viewport}px viewport, so its right-hand side cannot be reached`
        : `the tab strip is ${strip.width}px wide ending at ${strip.right} in a ${strip.viewport}px viewport, so it runs off the screen`,
    );
  }
  if (strip.count < 2) {
    note(
      spec.name,
      `the dossier preview has ${strip.count} tab(s), so there is nothing to switch between`,
    );
  }
  if (strip.ids.some((id) => id.length === 0)) {
    note(
      spec.name,
      "a tab in the dossier preview has no id, so its panel cannot name it",
    );
  }
  if (strip.labels.some((label) => label.length === 0)) {
    note(spec.name, "a tab in the dossier preview is labelled with nothing");
  }
  if (strip.shown < strip.count) {
    note(
      spec.name,
      `the strip holds ${strip.count} tab(s) but draws ${strip.shown}, so ${strip.count - strip.shown} cannot be pressed`,
    );
  }

  const seen = new Map();
  let read = 0;
  for (let index = 0; index < strip.count; index += 1) {
    const clicked = await tab
      .evaluate((wanted) => {
        const tabs = [...document.querySelectorAll('[role="tab"]')];
        const node = tabs[wanted];
        if (!node) return false;
        node.click();
        return true;
      }, index)
      .catch(() => false);
    if (!clicked) {
      note(spec.name, `tab ${index + 1} could not be clicked`);
      continue;
    }

    // The panel is re-rendered on selection rather than hidden and shown, so the
    // wait is for this tab to be the selected one and a panel to be there.
    const state = await tab
      .waitForFunction(
        (wanted) => {
          const tabs = [...document.querySelectorAll('[role="tab"]')];
          const node = tabs[wanted];
          if (!node || node.getAttribute("aria-selected") !== "true") {
            return false;
          }
          const panel = document.querySelector('[role="tabpanel"]');
          if (!panel) return false;
          return (panel.innerText ?? "").trim().length > 0;
        },
        { timeout: 8_000 },
        index,
      )
      .then(() => true)
      .catch(() => false);

    if (!state) {
      note(
        spec.name,
        `clicking tab ${index + 1} left no panel with text, or did not select the tab`,
      );
      continue;
    }

    const panel = await tab.evaluate(() => {
      const node = document.querySelector('[role="tabpanel"]');
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return {
        labelledby: node.getAttribute("aria-labelledby") ?? "",
        text: (node.innerText ?? "").replace(/\s+/g, " ").trim(),
        height: Math.round(box.height),
        width: Math.round(box.width),
        right: Math.round(box.right),
        viewport: document.documentElement.clientWidth,
      };
    });

    if (!panel) {
      note(spec.name, `tab ${index + 1} selected but drew no tabpanel`);
      continue;
    }
    if (panel.labelledby !== strip.ids[index]) {
      note(
        spec.name,
        `tab ${index + 1} (${strip.ids[index] || "no id"}) draws the panel labelled by "${panel.labelledby || "nothing"}"`,
      );
    }
    if (panel.text.length < 40) {
      note(
        spec.name,
        `tab ${index + 1} draws ${panel.text.length} character(s) — an empty panel, not a moment`,
      );
    }
    if (panel.height < 40) {
      note(
        spec.name,
        `tab ${index + 1} draws a panel ${panel.height}px tall, so nothing is visible in it`,
      );
    }
    const panelOff = scrollable
      ? panel.right > panel.viewport + 1
      : panel.width > panel.viewport + 1 || panel.right > panel.viewport + 1;
    if (panelOff) {
      note(
        spec.name,
        scrollable
          ? `tab ${index + 1}'s panel still ends at ${panel.right}px after scrolling, in a ${panel.viewport}px viewport, so the rest of it cannot be reached`
          : `tab ${index + 1}'s panel is ${panel.width}px wide ending at ${panel.right} in a ${panel.viewport}px viewport, so its right edge is off the screen`,
      );
    }

    const twin = [...seen.entries()].find(([, text]) => text === panel.text);
    if (twin) {
      note(
        spec.name,
        `tab ${index + 1} shows the same panel as tab ${twin[0] + 1}, so the strip does not switch what it names`,
      );
    }
    seen.set(index, panel.text);
    read += 1;
  }

  return { tabs: strip.count, read, ids: strip.ids };
}

/**
 * Hold the banner-contrast band to two captioned cards of four rows.
 *
 * The band is the page's argument that a cookie banner is not an audit: four
 * things a banner reports on the left, four things a dossier reports on the
 * right, between them the seam that says they are different. A card that loses
 * its heading, a row that empties, or a whole side that did not render turns the
 * argument into a list of two things, and the page still carries thousands of
 * characters while it does it — so it is counted, not read.
 */
async function verifyContrast(tab, spec, scrollable = false) {
  const band = await tab.evaluate(() => {
    const heading = document.getElementById("contrast-heading");
    const section = heading?.closest("section") ?? null;
    if (!section) return null;
    // `shown` rather than presence: a breakpoint that hides a row on small
    // screens leaves the row in the DOM with its text intact, which is why the
    // count is taken from geometry and not from `querySelectorAll`.
    const drawn = (node) => (node?.getClientRects().length ?? 0) > 0;
    const cards = [...section.querySelectorAll("article")].map((card) => ({
      title: card.querySelector("h3")?.textContent?.trim() ?? "",
      titleShown: drawn(card.querySelector("h3")),
      rows: [...card.querySelectorAll("ul > li")].map((row) => ({
        text: (row.textContent ?? "").replace(/\s+/g, " ").trim(),
        shown: drawn(row),
      })),
      width: Math.round(card.getBoundingClientRect().width),
      right: Math.round(card.getBoundingClientRect().right),
    }));
    const seam = section.querySelector(".pl-compare-seam");
    const box = section.getBoundingClientRect();
    return {
      cards,
      seam: (seam?.textContent ?? "").trim(),
      seamShown: drawn(seam),
      height: Math.round(box.height),
      viewport: document.documentElement.clientWidth,
    };
  });

  if (!band) {
    note(spec.name, "the banner-contrast band is missing");
    return null;
  }
  if (band.height < 80) {
    note(
      spec.name,
      `the banner-contrast band renders ${band.height}px tall, so nothing in it is visible`,
    );
  }
  if (band.cards.length !== 2) {
    note(
      spec.name,
      `the banner-contrast band has ${band.cards.length} card(s), not the two it compares`,
    );
  }

  let rows = 0;
  for (const [index, card] of band.cards.entries()) {
    if (card.title.length === 0) {
      note(spec.name, `contrast card ${index + 1} has no heading`);
    }
    if (card.title.length > 0 && !card.titleShown) {
      note(
        spec.name,
        `contrast card ${index + 1} has the heading "${card.title}" in its markup but does not show it`,
      );
    }
    if (card.rows.length !== 4) {
      note(
        spec.name,
        `contrast card ${index + 1} carries ${card.rows.length} row(s), not the four it claims`,
      );
    }
    const hidden = card.rows.filter((row) => !row.shown);
    if (hidden.length > 0) {
      note(
        spec.name,
        `contrast card ${index + 1} keeps ${hidden.length} of its ${card.rows.length} row(s) in the markup but does not draw them, e.g. "${hidden[0].text.slice(0, 60)}"`,
      );
    }
    const blank = card.rows.findIndex((row) => row.text.length < 4);
    if (blank >= 0) {
      note(
        spec.name,
        `contrast card ${index + 1} row ${blank + 1} reads "${card.rows[blank].text}"`,
      );
    }
    // The band stacks below 900px, so a card that keeps a desktop width shows
    // up here rather than in the desktop pass: on the phone the card has to be
    // the width of the screen, not of the column it used to sit in. On the
    // zoomed screen the card may be wider than the screen; what it may not be
    // is wider than the page can be scrolled to.
    const cardOff = scrollable
      ? card.right > band.viewport + 1
      : card.width > band.viewport + 1 || card.right > band.viewport + 1;
    if (cardOff) {
      note(
        spec.name,
        scrollable
          ? `contrast card ${index + 1} still ends at ${card.right}px after scrolling, in a ${band.viewport}px viewport, so the rest of it cannot be reached`
          : `contrast card ${index + 1} is ${card.width}px wide ending at ${card.right} in a ${band.viewport}px viewport, so its right edge is off the screen`,
      );
    }
    rows += card.rows.filter((row) => row.shown && row.text.length >= 4).length;
  }

  if (band.seam !== "≠") {
    note(
      spec.name,
      `the seam between the two contrast cards reads "${band.seam}" rather than the claim they differ`,
    );
  }
  if (band.seam === "≠" && !band.seamShown) {
    note(spec.name, "the seam between the contrast cards is not drawn");
  }

  return { cards: band.cards.length, rows };
}

/**
 * Play the film, and hold it to the nine scenes it says it played.
 *
 * The sales page's argument is a sequence: the address resolving, the walk, the
 * render, the banner being refused, the headers, the binding, the score, the
 * dossier, the seal. It is DOM rather than a video file, so it breaks in ways a
 * text count cannot see — a tenth scene appended to the script that the rail
 * never counted, a clock that no longer agrees with the chapters it sums, a
 * chapter click that redraws nothing, a film that never leaves its first frame —
 * and each of those still leaves thousands of characters on the page.
 *
 * So this presses it the way a reader does. The rail has to hold one chapter per
 * scene and the step counter has to agree with it; the total timecode has to be
 * the sum of the chapters' own dwell times; the film has to advance a chapter on
 * its own while it is on screen; pausing has to stop the clock and say so; and
 * every chapter, pressed in turn, has to land on its own start timecode and draw
 * a picture no other chapter draws.
 *
 * Nothing here reads a sentence: the captions are translated into four
 * languages, so the claim is that each chapter has one, not what it says.
 */
const FILM_CHAPTERS = 9;
const FILM_CLOCK_WAIT = 4_000;
const FILM_STEP_WAIT = 9_000;
/**
 * The narrowest a rail segment may be measured at and still be pressable.
 *
 * The rail is one flex row of nine segments sharing the screen's width, so they
 * scale with the dwell time of the scene they stand for; at 320px the shortest
 * is about nineteen pixels wide. What this catches is not a small target but a
 * collapsed one — a segment that has kept its height and lost its width, which
 * is what a layout that has nowhere left to fold produces.
 */
const RAIL_SEGMENT_FLOOR = 2;

/** mm:ss, the way the film's own clock writes it. */
function mmss(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60,
  ).padStart(2, "0")}`;
}

/** Everything the film says about itself, read in one pass. */
function filmState(tab) {
  return tab.evaluate(() => {
    const root = document.querySelector(".pl-film");
    if (!root) return null;
    const step = root.querySelector(".pl-film-step");
    const now = step?.querySelector("span")?.textContent?.trim() ?? "";
    const total = (step?.textContent ?? "").trim().slice(now.length).trim();
    const picture = root.querySelector(".pl-film-visual > *");
    const control = root.querySelector(".pl-film-controls button");
    const rail = root.querySelector(".pl-film-track");
    const railBox = rail ? rail.getBoundingClientRect() : null;
    const box = root.getBoundingClientRect();
    const time = root.querySelector(".pl-film-time");
    return {
      // Under 700px the counter and the timecode are hidden on purpose — the rail
      // is what says where the film is — so which of the two a screen shows
      // decides which claims can be read on it.
      visible: root.getClientRects().length > 0,
      shown: {
        step: Boolean(step?.getClientRects().length),
        time: Boolean(time?.getClientRects().length),
      },
      // The rail's segments carry their scene's dwell time as `--grow`, so the
      // clock can be checked against the rail rather than against a number
      // written a second time in this file.
      chapters: [...root.querySelectorAll(".pl-film-track button")].map(
        (node) => ({
          weight: Number(node.style.getPropertyValue("--grow")) || 0,
          label: (node.getAttribute("aria-label") ?? "").trim(),
          width: Math.round(node.getBoundingClientRect().width),
          current: node.getAttribute("aria-current") === "true",
          drawn: node.getClientRects().length > 0,
        }),
      ),
      now,
      total,
      time: (time?.textContent ?? "").trim(),
      // The timecode's own box: the reading can be the rail's sum and still be
      // unreadable where a narrow column clips it. Hidden windows read zero.
      clock: time
        ? {
            client: time.clientWidth,
            scroll: time.scrollWidth,
          }
        : null,
      caption: {
        title: (
          root.querySelector(".pl-film-caption h3")?.textContent ?? ""
        ).trim(),
        body: (
          root.querySelector(".pl-film-caption p")?.textContent ?? ""
        ).trim(),
      },
      picture: picture
        ? {
            height: Math.round(picture.getBoundingClientRect().height),
            text: (picture.textContent ?? "").replace(/\s+/g, " ").trim(),
          }
        : null,
      control: (control?.getAttribute("aria-label") ?? "").trim(),
      height: Math.round(box.height),
      rail: railBox
        ? { width: Math.round(railBox.width), right: Math.round(railBox.right) }
        : null,
      viewport: document.documentElement.clientWidth,
    };
  });
}

/**
 * Wait for two animation frames.
 *
 * Layout applies with the frame, not with the call that changed it, so geometry
 * read before the frame comes back is the previous layout's — measured under the
 * new screen's name.
 */
function settle(tab) {
  return tab
    .evaluate(
      () =>
        new Promise((done) => {
          requestAnimationFrame(() => requestAnimationFrame(() => done(null)));
        }),
    )
    .catch(() => undefined);
}

/** Press the nth button matching `selector`; false when there is none. */
function press(tab, selector, at) {
  return tab
    .evaluate(
      (wanted, index) => {
        const node = [...document.querySelectorAll(wanted)][index];
        if (!node) return false;
        node.click();
        return true;
      },
      selector,
      at,
    )
    .catch(() => false);
}

/** Wait until the film satisfies `check`, up to `timeout`; null if it never does. */
async function untilFilm(tab, check, timeout) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const state = await filmState(tab);
    if (state && check(state)) return state;
    if (Date.now() > deadline) return null;
    await sleep(200);
  }
}

async function verifyFilm(tab, spec) {
  const present = await tab
    .evaluate(() => Boolean(document.querySelector(".pl-film")))
    .catch(() => false);
  if (!present) {
    note(spec.name, "the landing page has no system film to play");
    return null;
  }

  // The film runs only while it is on screen — a reader who has not scrolled to
  // it is looking at a poster, by design — so it is brought into view before
  // anything here is judged as playing.
  await tab
    .evaluate(() =>
      document.querySelector(".pl-film")?.scrollIntoView({ block: "center" }),
    )
    .catch(() => undefined);
  await settle(tab);
  // The observer that starts the clock is delivered after layout, not with it.
  await sleep(400);

  // Chapter one, playing, clock at zero: every claim below is about one run.
  if (!(await press(tab, ".pl-film-controls button", 1))) {
    note(spec.name, "the film has no restart button");
    return null;
  }
  await sleep(200);

  const state = await filmState(tab);
  if (!state) {
    note(spec.name, "the system film disappeared once it was scrolled to");
    return null;
  }

  const count = state.chapters.length;
  if (count !== FILM_CHAPTERS) {
    note(
      spec.name,
      `the film's rail holds ${count} chapter(s), not the nine scenes it plays`,
    );
  }
  const undrawn = state.chapters.filter((chapter) => !chapter.drawn).length;
  if (undrawn > 0) {
    note(
      spec.name,
      `the film's rail draws ${count - undrawn} of its ${count} chapter(s), so ${undrawn} cannot be pressed`,
    );
  }
  const unnamed = state.chapters.findIndex(
    (chapter) => chapter.label.length === 0,
  );
  if (unnamed >= 0) {
    note(spec.name, `chapter ${unnamed + 1} in the film's rail has no name`);
  }
  const timeless = state.chapters.findIndex((chapter) => !(chapter.weight > 0));
  if (timeless >= 0) {
    note(
      spec.name,
      `chapter ${timeless + 1} carries no dwell time, so the clock cannot be the sum of the rail`,
    );
  }
  if (state.rail && state.rail.right > state.viewport + 1) {
    note(
      spec.name,
      `the film's rail is ${state.rail.width}px wide ending at ${state.rail.right} in a ${state.viewport}px viewport, so its last chapters are off the screen`,
    );
  }
  if (state.height < 160) {
    note(
      spec.name,
      `the film renders ${state.height}px tall, so its picture is not on the page`,
    );
  }

  // The clock is a position and a length, and the length has to be what the rail
  // adds up to: a total pasted in would keep saying fifty-one seconds after a
  // scene was added.
  const spelled = /^(\d\d):(\d\d) \/ (\d\d):(\d\d)$/.exec(state.time);
  const summed = Math.floor(
    state.chapters.reduce((sum, chapter) => sum + chapter.weight, 0) / 1000,
  );
  if (!spelled) {
    note(
      spec.name,
      `the film's clock reads "${state.time}", not a position and a length`,
    );
  } else if (Number(spelled[3]) * 60 + Number(spelled[4]) !== summed) {
    note(
      spec.name,
      `the film's clock ends at ${spelled[3]}:${spelled[4]} while its chapters add up to ${mmss(summed)}`,
    );
  }

  if (state.total !== String(count).padStart(2, "0")) {
    note(
      spec.name,
      `the film's step counter reads "${state.now} of ${state.total}" over ${count} chapter(s)`,
    );
  }
  const here = Number(state.now) - 1;
  if (!(here >= 0 && here < count)) {
    note(
      spec.name,
      `the film says it is on chapter "${state.now}", which is none of ${count}`,
    );
  } else if (!state.chapters[here].current) {
    const marked = state.chapters.findIndex((chapter) => chapter.current);
    note(
      spec.name,
      `the film says it is on chapter ${state.now} while its rail marks chapter ${marked < 0 ? "none" : marked + 1} as current`,
    );
  }
  if (state.caption.title.length === 0 || state.caption.body.length === 0) {
    note(spec.name, `chapter ${state.now} has a caption with nothing in it`);
  }
  if (!state.picture) {
    note(spec.name, `chapter ${state.now} draws no picture`);
  } else if (state.picture.height < 40) {
    note(
      spec.name,
      `chapter ${state.now}'s picture is ${state.picture.height}px tall, so nothing is drawn in it`,
    );
  }
  if (state.control.length === 0) {
    note(spec.name, "the film's play button has no accessible name");
  }

  // Reading one frame is not playing. The clock has to move while the film is in
  // front of the reader, and the chapter has to end when its own time is up.
  const moved = await untilFilm(
    tab,
    (next) => next.time !== state.time,
    FILM_CLOCK_WAIT,
  );
  if (!moved) {
    note(
      spec.name,
      `the film is on screen but its clock stayed at ${state.time} for ${FILM_CLOCK_WAIT / 1000}s, so it is not playing`,
    );
  }
  const first = (moved ?? state).now;
  const advanced = await untilFilm(
    tab,
    (next) => next.now !== first,
    FILM_STEP_WAIT,
  );
  if (!advanced) {
    note(
      spec.name,
      `the film stayed on chapter ${first} for ${FILM_STEP_WAIT / 1000}s while it was on screen, so its scenes never advance`,
    );
  }

  // Pausing is a claim about the clock, and about the button that reports it.
  const before = await filmState(tab);
  if (!(await press(tab, ".pl-film-controls button", 0))) {
    note(spec.name, "the film's play button could not be pressed");
  } else {
    await sleep(250);
    const paused = await filmState(tab);
    if (paused && paused.control === before.control) {
      note(
        spec.name,
        `the film's play button still reads "${before.control}" after being pressed, so it does not report whether it is playing`,
      );
    }
    await sleep(2_400);
    const after = await filmState(tab);
    if (paused && after && after.time !== paused.time) {
      note(
        spec.name,
        `the film's clock kept running while it was paused (${paused.time} → ${after.time})`,
      );
    }
  }

  // One chapter per scene, each drawn and each its own: a rail of nine buttons
  // that all show the first picture passes every count above.
  const pictures = new Map();
  for (let index = 0; index < count; index += 1) {
    if (!(await press(tab, ".pl-film-track button", index))) {
      note(spec.name, `chapter ${index + 1} could not be pressed`);
      continue;
    }
    await sleep(120);
    const jumped = await filmState(tab);
    if (!jumped) {
      note(spec.name, `chapter ${index + 1} left no film behind`);
      continue;
    }
    const wanted = String(index + 1).padStart(2, "0");
    if (jumped.now !== wanted) {
      note(
        spec.name,
        `pressing chapter ${index + 1} left the film on chapter ${jumped.now}`,
      );
      continue;
    }
    const starts = Math.floor(
      jumped.chapters
        .slice(0, index)
        .reduce((sum, chapter) => sum + chapter.weight, 0) / 1000,
    );
    const shown = jumped.time.split("/")[0].trim();
    if (!/^\d\d:\d\d$/.test(shown) || shown !== mmss(starts)) {
      note(
        spec.name,
        `chapter ${index + 1} starts at ${mmss(starts)} and the clock reads "${shown}"`,
      );
    }
    if (!jumped.picture || jumped.picture.text.length === 0) {
      note(spec.name, `chapter ${index + 1} draws an empty picture`);
      continue;
    }
    const twin = [...pictures.entries()].find(
      ([, text]) => text === jumped.picture.text,
    );
    if (twin) {
      note(
        spec.name,
        `chapter ${index + 1} draws the same picture as chapter ${twin[0] + 1}, so the film does not change scene`,
      );
    }
    pictures.set(index, jumped.picture.text);
  }

  // Left where a reader would find it — chapter one, from the top of the page —
  // because the screen passes that follow measure the whole document.
  await press(tab, ".pl-film-controls button", 1);
  await tab.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);

  return {
    chapters: count,
    pictures: pictures.size,
    total: state.time.split("/")[1]?.trim() ?? "",
  };
}

/**
 * Put every horizontal scroll container at one end, and the window with them.
 *
 * At 200% zoom the page is allowed to be wider than the screen, so a box that
 * ends past it is only out of reach if nothing can scroll to it. Scrolling
 * everything to its right end turns the geometry the checks read into what a
 * reader can actually pan to.
 */
async function scrollSideways(tab, right) {
  await tab
    .evaluate((toRight) => {
      const containers = [
        document.documentElement,
        ...document.querySelectorAll("body *"),
      ];
      for (const node of containers) {
        const style = getComputedStyle(node);
        if (style.overflowX === "auto" || style.overflowX === "scroll") {
          node.scrollLeft = toRight ? node.scrollWidth : 0;
        }
      }
      window.scrollTo(
        toRight ? document.documentElement.scrollWidth : 0,
        window.scrollY,
      );
    }, right)
    .catch(() => undefined);
}

/**
 * The film, held to each screen the page is laid out on.
 *
 * The passes above play it on a desktop: a clock that moves, a pause button that
 * reports itself, a scene that advances on its own. None of those is on a phone.
 * Under 700px the counter and the timecode are hidden outright and the rail is
 * the only thing that says where the film is, so the question this pass asks is
 * the one that survives the reflow — does the rail still hold nine pressable
 * chapters, and does each one still draw its own scene?
 *
 * What only a screen can catch: a flex row of nine segments whose narrowest
 * chapter collapses below the width of the gap between them at 320px, a rail
 * that stops responding once the readout beside it is hidden, a stage that keeps
 * its height while drawing nothing, and, at 200% zoom, a rail clipped by an
 * ancestor that does not scroll — its last chapters then have no way of being
 * reached at all.
 *
 * The chapters are pressed the way the desktop pass presses them and read back
 * off the rail's own `aria-current`, not off the counter: on these screens the
 * counter is not there to read.
 */
async function verifyFilmAtScreen(tab, spec, screen, scrollable) {
  const name = `${spec.name}@${screen.slug}`;

  const framed = await tab
    .evaluate(() => {
      const root = document.querySelector(".pl-film");
      if (!root) return null;
      return {
        visible: root.getClientRects().length > 0,
        height: Math.round(root.getBoundingClientRect().height),
      };
    })
    .catch(() => null);
  if (!framed) {
    note(name, "the film is gone at this screen");
    return null;
  }
  if (!framed.visible) {
    note(
      name,
      `the film is in the markup but draws nothing at this screen (${framed.height}px tall)`,
    );
    return null;
  }

  await tab
    .evaluate(() =>
      document.querySelector(".pl-film")?.scrollIntoView({ block: "center" }),
    )
    .catch(() => undefined);
  await settle(tab);
  await sleep(400);

  // Chapter one, from the rail's own control: every press below resets the
  // chapter's dwell time with the index, so no scene can advance under a read.
  if (!(await press(tab, ".pl-film-controls button", 1))) {
    note(name, "the film has no restart button at this screen");
    return null;
  }
  await sleep(200);

  const state = await filmState(tab);
  if (!state) {
    note(name, "the film disappeared once this screen scrolled to it");
    return null;
  }

  const count = state.chapters.length;
  if (count !== FILM_CHAPTERS) {
    note(
      name,
      `the film's rail holds ${count} chapter(s) at this screen, not the nine scenes it plays`,
    );
  }
  const undrawn = state.chapters.filter((chapter) => !chapter.drawn).length;
  if (undrawn > 0) {
    note(
      name,
      `the film's rail draws ${count - undrawn} of its ${count} chapter(s) at this screen, so ${undrawn} cannot be pressed`,
    );
  }
  const nameless = state.chapters.findIndex(
    (chapter) => chapter.label.length === 0,
  );
  if (nameless >= 0) {
    note(
      name,
      `chapter ${nameless + 1} in the film's rail has no name at this screen`,
    );
  }

  // The rail is one row of nine segments sharing whatever width the screen has,
  // so at 320px a segment can end up narrower than the gap it is separated by.
  const crushed = state.chapters.findIndex(
    (chapter) => chapter.drawn && chapter.width < RAIL_SEGMENT_FLOOR,
  );
  if (crushed >= 0) {
    note(
      name,
      `chapter ${crushed + 1} in the film's rail is ${state.chapters[crushed].width}px wide at this screen, so it has no width left to be pressed in`,
    );
  }

  // A rail that ends past the screen counts as lost only where nothing scrolls:
  // at 200% zoom the page is allowed to be wider than the screen, so the same
  // measurement is taken again from the right-hand end of everything that pans.
  let rail = state.rail;
  if (rail && rail.right > state.viewport + 1 && scrollable) {
    await scrollSideways(tab, true);
    await settle(tab);
    const reached = await filmState(tab);
    if (reached?.rail) rail = reached.rail;
  }
  if (rail && rail.right > state.viewport + 1) {
    note(
      name,
      scrollable
        ? `the film's rail still ends at ${rail.right}px after scrolling, in a ${state.viewport}px viewport, so its last chapters cannot be reached`
        : `the film's rail is ${rail.width}px wide ending at ${rail.right} in a ${state.viewport}px viewport, so its last chapters are off the screen`,
    );
  }
  if (state.height < 160) {
    note(
      name,
      `the film renders ${state.height}px tall at this screen, so its picture is not on the page`,
    );
  }

  // Whatever the readout chooses to show has to agree with the rail. At 844px
  // the clock is still on screen — above the 700px rule that hides it — and a
  // total that stops being the sum of the segments is the same lie the desktop
  // pass catches, on the only other screen that can read it.
  const summed = Math.floor(
    state.chapters.reduce((sum, chapter) => sum + chapter.weight, 0) / 1000,
  );
  if (state.shown.time) {
    const spelled = /^(\d\d):(\d\d) \/ (\d\d):(\d\d)$/.exec(state.time);
    if (!spelled) {
      note(
        name,
        `the film's clock is shown at this screen but reads "${state.time}", not a position and a length`,
      );
    } else if (Number(spelled[3]) * 60 + Number(spelled[4]) !== summed) {
      note(
        name,
        `the film's clock ends at ${spelled[3]}:${spelled[4]} at this screen while its chapters add up to ${mmss(summed)}`,
      );
    }
    // A clock the reader cannot finish reading is not a clock, whatever it says.
    if (state.clock && state.clock.scroll > state.clock.client + 1) {
      note(
        name,
        `the film's clock is cut off at this screen: ${state.clock.scroll}px of timecode in a ${state.clock.client}px box`,
      );
    }
  }
  if (state.shown.step) {
    if (state.total !== String(count).padStart(2, "0")) {
      note(
        name,
        `the film's step counter reads "${state.now} of ${state.total}" over ${count} chapter(s) at this screen`,
      );
    }
  } else if (!state.chapters.some((chapter) => chapter.current)) {
    note(
      name,
      "the counter is hidden at this screen and the rail marks no chapter as current, so nothing says where the film is",
    );
  }
  if (state.caption.title.length === 0) {
    note(name, "the film's caption has no title at this screen");
  }
  if (!state.picture) {
    note(name, "the film draws no picture at this screen");
  } else if (state.picture.height < 40) {
    note(
      name,
      `the film's picture is ${state.picture.height}px tall at this screen, so nothing is drawn in it`,
    );
  }

  // One press per chapter: a segment that exists is not a segment that works,
  // and the rail is the whole of this screen's chapter list.
  const pictures = new Map();
  for (let index = 0; index < count; index += 1) {
    if (!(await press(tab, ".pl-film-track button", index))) {
      note(name, `chapter ${index + 1} could not be pressed at this screen`);
      continue;
    }
    await sleep(120);
    const jumped = await filmState(tab);
    if (!jumped) {
      note(name, `chapter ${index + 1} left no film behind at this screen`);
      continue;
    }
    const marked = jumped.chapters.findIndex((chapter) => chapter.current);
    if (marked !== index) {
      note(
        name,
        `pressing chapter ${index + 1} left the rail marking ${marked < 0 ? "no chapter" : `chapter ${marked + 1}`} at this screen`,
      );
      continue;
    }
    if (!jumped.picture || jumped.picture.text.length === 0) {
      note(name, `chapter ${index + 1} draws an empty picture at this screen`);
      continue;
    }
    const twin = [...pictures.entries()].find(
      ([, text]) => text === jumped.picture.text,
    );
    if (twin) {
      note(
        name,
        `chapter ${index + 1} draws the same picture as chapter ${twin[0] + 1} at this screen, so the film does not change scene`,
      );
    }
    pictures.set(index, jumped.picture.text);
  }

  // Left where the next screen expects to find it: chapter one, panned back to
  // the left, from the top of the page.
  await press(tab, ".pl-film-controls button", 1);
  if (scrollable) await scrollSideways(tab, false);
  await tab.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
  await settle(tab);

  return { chapters: count, pictures: pictures.size };
}

/**
 * Run the structure checks again with the page laid out at each screen size.
 *
 * The desktop pass proves the strip, the band and the film render and work where
 * there is room for them. None of those is the layout a phone gets: the band's two columns stop
 * being columns below 900px and stack, the strip's three flex tabs split 390px
 * instead of 1440, and the scene behind the preview loses its fan. Each of those
 * is a CSS breakpoint, and a breakpoint that is edited or removed leaves the
 * desktop pass green while the phone gets a card whose fourth row is off the
 * screen.
 *
 * So every screen in `SCREENS` is laid out in turn and the same checks run
 * against it — the strip, the band, and the film's rail — reporting under
 * `landing@390` and friends so a failure names the screen it was seen on. Nothing about the assertions changes — that is the
 * point: the structures have to survive the reflow, not just exist at one size.
 * The document is also checked for sideways scroll, which is what a card wider
 * than its screen actually does to a reader — except on the zoomed screen,
 * where a page wider than the screen is expected and the question becomes
 * whether the overhang can be scrolled to.
 *
 * Two animation frames rather than a sleep: the media queries apply with the
 * layout, and reading geometry before the new viewport has been laid out would
 * measure the previous screen's boxes under this screen's name.
 *
 * The desktop box is put back afterwards, because the console behind the gate
 * is measured next and it has always been measured at 1440px. Leaving the tab at
 * the last screen would quietly change that measurement rather than the one
 * this loop is about.
 */
async function verifyScreenLayouts(tab, spec) {
  const passes = [];
  for (const screen of SCREENS) {
    passes.push(await verifyScreenLayout(tab, spec, screen));
  }

  await tab
    .setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
    .catch(() => undefined);

  return passes;
}

/** One screen: lay it out, hold the strip and the band to it, and report. */
async function verifyScreenLayout(tab, spec, screen) {
  const here = { ...spec, name: `${spec.name}@${screen.slug}` };

  await tab.setViewport({
    width: screen.width,
    height: screen.height,
    // 200% zoom is the same CSS viewport at twice the device pixels: a zoomed
    // browser halves the layout width and doubles the ratio. Emulating only the
    // width would run the 320px layout a second time under a second name.
    deviceScaleFactor: screen.zoom ?? 1,
  });

  await settle(tab);

  const doc = await tab.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    dpr: window.devicePixelRatio,
  }));

  // A browser that quietly refuses the width (a minimum set by a stylesheet, a
  // page zoomed in) would run the whole screen against boxes it never applied,
  // and pass or fail for the wrong reason.
  if (Math.abs(doc.width - screen.width) > 1) {
    note(
      here.name,
      `the viewport would not lay out to ${screen.width}px (it reports ${doc.width}px), so this screen went unchecked`,
    );
  }
  if (screen.zoom && Math.abs(doc.dpr - screen.zoom) > 0.01) {
    note(
      here.name,
      `the screen rendered at ${doc.dpr}× rather than ${screen.zoom}×, so the zoom was not emulated and this pass repeats another one`,
    );
  }

  const sideways = doc.scrollWidth > doc.width + 1;
  // On the zoomed screen a page wider than the screen is expected — 160 CSS px
  // is below the width the page reflows to — so scrolling is not the failure
  // there. Losing content is. Scrolling every container to its right end turns
  // the geometry the checks read into "what a reader can pan to": an element an
  // ancestor clips without scrolling stays out of the viewport and fails, one
  // that is merely wider than the screen comes back into view and passes.
  const scrollable = Boolean(screen.zoom);
  if (sideways && !scrollable) {
    note(
      here.name,
      `the page scrolls sideways: ${doc.scrollWidth}px of content in a ${doc.width}px viewport`,
    );
  }

  if (scrollable) await scrollSideways(tab, true);

  const tabs = await verifyTabs(tab, here, scrollable);
  const band = await verifyContrast(tab, here, scrollable);

  if (scrollable) await scrollSideways(tab, false);

  // The film last, because pressing nine chapters leaves the page scrolled to
  // the film and the two above measure the document.
  const film = await verifyFilmAtScreen(tab, spec, screen, scrollable);

  return {
    ...screen,
    actualWidth: doc.width,
    sideways,
    scrollable,
    tabs,
    band,
    film,
  };
}

/**
 * Lay any page out at 200% zoom and ask whether anything is cut off.
 *
 * The landing page's own zoom screen checks the tab strip and the band in
 * detail; this is the pass the other pages get, since they have no such
 * structures to count but do have content that can be hidden. A reader who
 * zooms a 320px screen to 200% is given 160 CSS px, which is below the width
 * WCAG asks a page to reflow to, so a page that scrolls sideways is fine here.
 * A page whose root clips its overflow is not: that content is not narrow, it is
 * gone, with no scrollbar to find it by.
 *
 * Every scroll container is scrolled to its right end before measuring, so the
 * question the check answers is the one a reader asks — can I reach this? —
 * rather than whether it happened to fit. `aria-hidden` scenery is skipped: it
 * overhangs by design and nobody is meant to read it.
 */
async function verifyZoom(tab, spec, atZoom = null) {
  const here = { ...spec, name: `${spec.name}@zoom` };

  await tab.setViewport({
    width: ZOOM.width,
    height: ZOOM.height,
    deviceScaleFactor: ZOOM.factor,
  });

  await tab
    .evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(null)),
          );
        }),
    )
    .catch(() => undefined);

  const measured = await tab.evaluate(() => {
    const containers = [
      document.documentElement,
      ...document.querySelectorAll("body *"),
    ];
    const scrollable = containers.filter((node) => {
      const style = getComputedStyle(node);
      return style.overflowX === "auto" || style.overflowX === "scroll";
    });
    for (const node of scrollable) node.scrollLeft = node.scrollWidth;
    // Nothing between some elements and the root clips at all, so the page
    // itself scrolls — that is a scrollbar the reader has, and measuring before
    // using it would report reachable content as unreachable.
    window.scrollTo(document.documentElement.scrollWidth, window.scrollY);

    const viewport = document.documentElement.clientWidth;
    const cut = [];
    for (const node of document.querySelectorAll("#root *")) {
      if (node.closest('[aria-hidden="true"]')) continue;
      const box = node.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      if (box.right <= viewport + 1) continue;
      cut.push({
        tag: node.tagName.toLowerCase(),
        cls:
          typeof node.className === "string"
            ? (node.className.trim().split(/\s+/)[0] ?? "")
            : "",
        right: Math.round(box.right),
        text: (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 32),
      });
    }

    // Back to the left edge: the checks that follow read a page the way a reader
    // first meets it.
    for (const node of scrollable) node.scrollLeft = 0;
    window.scrollTo(0, window.scrollY);

    return { viewport, dpr: window.devicePixelRatio, cut };
  });

  if (Math.abs(measured.dpr - ZOOM.factor) > 0.01) {
    note(
      here.name,
      `the screen rendered at ${measured.dpr}× rather than ${ZOOM.factor}×, so the zoom was not emulated`,
    );
  }

  const first = measured.cut[0];
  if (first) {
    note(
      here.name,
      `${measured.cut.length} element(s) still end past the ${measured.viewport}px screen after scrolling, so they cannot be reached — the first is <${first.tag}${first.cls ? ` class="${first.cls}"` : ""}> ending at ${first.right}px ("${first.text}")`,
    );
  }

  // Whatever the page was showing when it was zoomed stays the subject: the
  // console's opened report is measured here rather than at the width it was
  // opened at, so a layout that drops a column under zoom is caught.
  const inner = atZoom ? await atZoom(here) : null;

  return { viewport: measured.viewport, cut: measured.cut.length, inner };
}

/**
 * Open listed records until one of them carries something to compare.
 *
 * Every record opened is checked the same way — its report against its own
 * answer — but the cookie block only exists on records whose notice published a
 * table, and only one in five of a real store does. Stopping at the first row
 * would leave that block unproven, so rows are opened in turn until one reaches
 * the comparison, bounded so a store without a single declared table cannot turn
 * one run into forty.
 *
 * Targets that name exactly one record come first: those are the rows whose
 * click means one thing.
 */
async function verifyEngineRecord(tab, spec, calls, audits) {
  const byTarget = new Map();
  for (const audit of audits) {
    if (typeof audit?.id !== "string" || audit.id.length === 0) continue;
    if (typeof audit?.target !== "string" || audit.target.length === 0)
      continue;
    if (!byTarget.has(audit.target)) byTarget.set(audit.target, new Set());
    byTarget.get(audit.target).add(audit.id);
  }
  const rows = [...byTarget.entries()].map(([target, ids]) => ({
    target,
    ids,
  }));

  if (rows.length === 0) {
    note(
      spec.name,
      "the engine listed no record with both an id and a target, so nothing can be opened",
    );
    return null;
  }

  const ordered = [
    ...rows.filter((row) => row.ids.size === 1),
    ...rows.filter((row) => row.ids.size > 1),
  ].slice(0, MAX_ROWS_OPENED);

  let head = null;
  let tiles = null;
  let cookies = null;
  let categories = null;
  let attempts = 0;
  // The record the screen is showing when the rail walk ends, which is the last
  // one opened rather than the first: the walk stops on a record with a declared
  // cookie table, and that is the report a reader would be looking at.
  let shown = null;
  // What the walk already read, so the archive is not asked about a record that
  // was just opened, and which targets published a table at all: a record whose
  // notice declared none has no categories to compare.
  const opened = new Set();
  const withTable = new Set();

  for (const row of ordered) {
    attempts += 1;
    const record = await openRow(tab, spec, calls, row);
    // Whatever went wrong has already been written down; opening the next row
    // would only add to a pile the reader has to sort out.
    if (!record) break;
    shown = record;
    opened.add(String(record.id));
    if (Number(record.deepInspection?.cookieTable?.declaredCount) > 0) {
      withTable.add(row.target);
    }
    if (!head) {
      head = record;
      tiles = await verifyTiles(tab, spec, record);
    }
    const check = await verifyCookies(tab, spec, record);
    if (!cookies) cookies = { ...check, recordId: String(record.id) };
    const parity = await verifyCategoryParity(tab, spec, record);
    if (!categories) categories = { ...parity, recordId: String(record.id) };
    if (check.status === "compared") {
      cookies = { ...check, recordId: String(record.id) };
      categories = { ...parity, recordId: String(record.id) };
      break;
    }
  }

  if (!head) return null;

  /* The rail opens the newest record of each target, and a category conflict is
     often older than that: a site audited again after it fixed its banner has a
     clean newest record and the disagreement still in its history. A walk that
     stopped there would report "no disagreement to find" over every row of a
     store that holds some, so the archive is asked which record is worth
     opening, and that one is opened the way a shared link opens it. */
  let probed = 0;
  let archivedRead = 0;
  let archivedConflicts = 0;
  let archivedBeyond = 0;
  let deepestStrand = null;
  let viaHistory = false;
  if (categories && categories.rows === 0) {
    /* A notice describes a site rather than a page, so the records of hosts that
       published a table are asked first — the disagreement is usually the same
       site's other pages and its own earlier runs. The rest of the archive
       follows, because a conflict can also live on a target the walk never
       opened, and stopping at the host would miss it. */
    // Everything the store holds that the rail has not already opened, which is
    // what the walk could have read — a record a target's depth left out counts
    // here too, because it went unread for the same kind of reason.
    const eligible = audits.filter(
      (audit) => typeof audit?.id === "string" && !opened.has(audit.id),
    ).length;
    const walk = historyOrder(audits, opened, [...withTable]);
    const candidates = walk.order.slice(0, MAX_HISTORY_PROBES);
    probed = candidates.length;
    // What the budget left unread. A store bigger than the ceiling keeps this
    // above zero, and a conflict sitting in the surplus would go unseen — so it
    // is reported rather than left as an inference from two equal numbers.
    archivedBeyond = Math.max(0, eligible - candidates.length);
    // Every claim the line makes about the store, held against the walk that
    // made it: the ceiling, the surplus, and the depth of each strand. How deep
    // the walk went is the one reading no total can stand in for, so it comes
    // back for the line.
    deepestStrand = checkArchiveWalk(spec, {
      eligible,
      candidates,
      beyond: archivedBeyond,
      strands: walk.strands,
    });
    const found = await probeHistory(
      tab,
      candidates.map((entry) => entry.id),
    );
    archivedRead = found?.read ?? 0;
    archivedConflicts = found?.conflicts ?? 0;
    if (found?.id) {
      const record = await openDeepLinked(tab, spec, calls, found.id);
      if (record) {
        const parity = await verifyCategoryParity(tab, spec, record);
        categories = { ...parity, recordId: String(record.id) };
        // The report on screen is that record, so the zoom pass reads the
        // dossier the rows were just checked in rather than the one before it.
        shown = record;
        viaHistory = true;
      }
    }
  }

  /* The fixture is the one store whose contents this run knows before it looks:
     it holds two records for one target, and the older one carries the conflict.
     So a run against it that verifies no such row did not merely find nothing to
     check — it failed to reach the record, which is the failure this fixture
     exists to make loud. Without this, a broken archive route would report "no
     disagreement to find" and pass, which is the shape of the bug it was written
     for. The production store is not held to this: it is nobody's fixture, and a
     store with no conflict in it is a store with nothing to verify. */
  if (STUB && probed > 0 && !(categories && categories.rows > 0)) {
    note(
      spec.name,
      `the fixture holds a conflicting record for this target and the run verified no such row (${attempts} record(s) opened from the rail, ${probed} archived record(s) offered, ${viaHistory ? "the one opened carried none" : "none opened"})`,
    );
  }

  /* The same reading without the fixture: a store that answered with a conflict
     and a screen where no such row was verified is a failure whether or not the
     store was written for this run. It is the difference between "there was
     nothing to check" and "there was and it went unread", which is the one thing
     a green run over an archive cannot otherwise tell apart. */
  if (archivedConflicts > 0 && !(categories && categories.rows > 0)) {
    note(
      spec.name,
      `the store answered with ${archivedConflicts} archived record(s) carrying a category conflict and the run verified no such row in ${viaHistory ? "the record it opened" : "any record"}`,
    );
  }

  return {
    id: String(head.id),
    score: head.scorecard?.overall,
    findings: bindingFindings(head).length,
    tiles,
    cookies,
    categories,
    attempts,
    // How many archived records were read while looking for a conflict, how
    // many of them carried one, and whether the one on screen is one of them.
    probed,
    archivedRead,
    archivedConflicts,
    // Records the run's budget did not reach; zero on every store that fits.
    archivedBeyond,
    // The strand the walk read deepest into, and how many of its runs it read.
    deepestStrand,
    viaHistory,
    // The record behind the report on screen, so a later pass (the zoom one) can
    // hold that report against it again without re-opening the row.
    shown: shown ?? head,
  };
}

try {
  browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    // A CI container has no user namespaces to sandbox in, and `/dev/shm` is
    // small enough there that Chrome crashes mid-render without this.
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1440, height: 900 },
  });

  const reports = [];
  const zooms = [];
  let engineRecords = 0;
  let engineOpened = null;
  let engineRecord = null;
  let engineSections = null;
  let landingSections = null;
  for (const spec of PAGES) {
    const url = `${origin}${BASE}${spec.path}`;
    const tab = await browser.newPage();
    // Off, because the console revisits a record it opened earlier in the run
    // (the rail is walked until a record with a cookie table turns up). A
    // conditional request answered 304 is a cache hit, not a refusal, but the
    // body it stands for is not on the wire, so the record could not be read
    // back and the check would report a readable record as unreadable.
    await tab.setCacheEnabled(false);
    // A resource that answers 404 and then ends as `ERR_ABORTED` is one broken
    // file, and reporting it twice makes a one-line problem look systemic.
    const reported = new Set();

    // Engine traffic, kept for the post-unlock check: the console's list call and
    // the answer to it are the evidence that an engine — not just a token in
    // storage — is behind this screen.
    const engineCalls = [];

    // Everything outside this origin is blocked before it leaves: see the note
    // at the top. `pageerror` and the app's own console output still surface,
    // so a page that cannot cope with a missing engine is still caught.
    await tab.setRequestInterception(true);
    tab.on("request", (request) => {
      const target = request.url();
      if (
        target.startsWith(origin) ||
        isEngineCall(target) ||
        isPointerCall(target) ||
        target.startsWith("data:")
      ) {
        request.continue().catch(() => undefined);
      } else {
        request.abort("blockedbyclient").catch(() => undefined);
      }
    });

    tab.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      // The URL is only in the response listener, which reports the same
      // failure with the resource named; counting it here as well would report
      // one missing file twice and make the favicon exemption impossible.
      if (/^Failed to load resource/i.test(text)) return;
      note(spec.name, `console: ${text}`);
    });
    tab.on("pageerror", (error) => {
      note(spec.name, `page error: ${error.message}`);
    });
    tab.on("requestfailed", (request) => {
      const target = request.url();
      if (!isBundleResource(target)) return;
      if (reported.has(target)) return;
      reported.add(target);
      note(
        spec.name,
        `request failed: ${target} (${request.failure()?.errorText ?? "unknown"})`,
      );
    });
    tab.on("response", (response) => {
      const target = response.url();
      if (isEngineCall(target)) {
        engineCalls.push({
          path: new URL(target).pathname,
          status: response.status(),
          response,
        });
        return;
      }
      if (response.status() < 400) return;
      if (!isBundleResource(target)) return;
      reported.add(target);
      note(spec.name, `${response.status()} ${target}`);
    });

    const document = await tab
      .goto(url, { waitUntil: "networkidle2", timeout: 30_000 })
      .catch((error) => {
        note(spec.name, `navigation: ${error.message}`);
        return null;
      });

    if (document) {
      if (document.status() !== 200) {
        note(spec.name, `document answered ${document.status()}, not 200`);
      }

      const rendered = await tab
        .waitForFunction(
          () => (document.querySelector("#root")?.childElementCount ?? 0) > 0,
          { timeout: 15_000 },
        )
        .then(() => true)
        .catch(() => false);

      // The floor again, this time as a wait: a page that is still fetching
      // before its first paint looks exactly like a page that will never paint,
      // and one of those is a race in this script while the other is the outage.
      // The numbers below are read after this wait either way, so a genuinely
      // empty page is still reported with what it actually contained.
      await tab
        .waitForFunction(
          (floor) => (document.body?.innerText.trim().length ?? 0) >= floor,
          { timeout: 15_000 },
          spec.minText,
        )
        .catch(() => undefined);

      const shape = await tab.evaluate(() => ({
        rootChildren: document.querySelector("#root")?.childElementCount ?? 0,
        heading: document.querySelector("h1")?.textContent?.trim() ?? "",
        textLength: document.body?.innerText.trim().length ?? 0,
        title: document.title,
      }));

      // The outage left `#root` empty with a working document behind it, so
      // the shell is checked separately from the errors: a page can render
      // nothing without logging anything a listener hears.
      if (!rendered) {
        note(
          spec.name,
          `#root never filled (${shape.rootChildren} child element(s), ${shape.textLength} character(s) of text)`,
        );
      }
      if (shape.heading.length === 0) {
        note(spec.name, "the page renders without a heading");
      }
      if (shape.textLength < spec.minText) {
        note(
          spec.name,
          `the page carries ${shape.textLength} character(s) of text — an empty shell, not a page`,
        );
      }

      let suffix = "";
      if (spec.sections) {
        const tabs = await verifyTabs(tab, spec);
        if (tabs) suffix += `, ${tabs.read}/${tabs.tabs} tab panel(s) drawn`;
        const band = await verifyContrast(tab, spec);
        if (band) suffix += `, contrast ${band.cards}×${band.rows}`;

        const film = await verifyFilm(tab, spec);
        if (film) suffix += `, film ${film.chapters} chapter(s)`;

        const screens = await verifyScreenLayouts(tab, spec);
        for (const screen of screens) {
          if (screen.tabs) {
            suffix += `; at ${screen.size} ${screen.tabs.read}/${screen.tabs.tabs} tab panel(s)`;
          }
          if (screen.band) {
            suffix += `, contrast ${screen.band.cards}×${screen.band.rows}`;
          }
          if (screen.film) {
            suffix += `, film ${screen.film.pictures}/${screen.film.chapters} scene(s) from the rail`;
          }
        }

        landingSections = { tabs, band, film, screens };
      }
      if (spec.unlock) {
        const unlocked = PASSPHRASE ? await unlockConsole(tab, spec) : null;
        suffix = unlocked
          ? `, ${String(unlocked.textLength).padStart(5)} unlocked`
          : ", unlock not verified";
        if (unlocked && ENGINE) {
          const listed = await verifyEngineList(tab, spec, engineCalls);
          if (listed !== null) {
            suffix += `, ${listed.length} audit(s) from the engine`;
            engineRecords += listed.length;
            const opened = await verifyEngineRecord(
              tab,
              spec,
              engineCalls,
              listed,
            );
            if (opened) {
              suffix += `, opened ${opened.id.slice(0, 14)}… at ${opened.score ?? "?"}/100 (${opened.findings} finding(s))`;
              engineOpened = opened.id;
              engineRecord = opened.shown;
              engineSections = opened;
            }
          }
        }
      }

      // The console is measured after its record has been opened, and that is
      // the screen the zoom belongs to as well: the report is the thing a reader
      // zooms in to read, and a report that loses its tiles or its cookie table
      // at 160 CSS px is a report they cannot read.
      const report = engineRecord;
      const zoom = await verifyZoom(
        tab,
        spec,
        report
          ? async (here) => ({
              tiles: await verifyTiles(tab, here, report),
              cookies: await verifyCookies(tab, here, report),
              categories: await verifyCategoryParity(tab, here, report),
            })
          : null,
      );
      suffix += zoom.cut
        ? `; at 200% zoom ${zoom.cut} element(s) out of reach`
        : ", at 200% zoom nothing cut off";
      if (zoom.inner) {
        suffix += `, report redrawn at 200% zoom (${zoom.inner.tiles.drawn}/${zoom.inner.tiles.total} score(s), cookie table ${zoom.inner.cookies.status}, categories ${zoom.inner.categories.status})`;
      }
      zooms.push({ name: spec.name, ...zoom });

      reports.push(
        `  ${spec.name.padEnd(8)} ${String(shape.textLength).padStart(5)} characters${suffix}  ${shape.heading}`,
      );
    }

    await tab.close().catch(() => undefined);
  }

  if (failures.length > 0) {
    process.stderr.write(
      `smoke: ${remote ? remote + BASE : `the bundle at ${ROOT}`} failed.\n`,
    );
    for (const failure of failures) process.stderr.write(`  - ${failure}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`smoke OK: ${origin}${BASE}\n`);
    for (const report of reports) process.stdout.write(`${report}\n`);
    process.stdout.write("  console errors: 0, failed bundle requests: 0\n");
    if (landingSections) {
      const { tabs, band, film, screens } = landingSections;
      process.stdout.write(
        `  landing: ${tabs ? `${tabs.read} of ${tabs.tabs} tab panel(s) clicked and drawn from their own tab` : "tab strip not checked"}` +
          (band
            ? `, ${band.cards} contrast card(s) × ${band.rows} row(s)\n`
            : ", contrast band not checked\n"),
      );
      if (film) {
        process.stdout.write(
          `  film: ${film.chapters} chapter(s), ${film.pictures} distinct picture(s), clock ${film.total}, paused and resumed\n`,
        );
      }
      for (const screen of screens ?? []) {
        process.stdout.write(
          `  at ${screen.size}: ${screen.tabs ? `${screen.tabs.read} of ${screen.tabs.tabs} tab panel(s)` : "strip not checked"}` +
            (screen.band
              ? `, ${screen.band.cards} contrast card(s) × ${screen.band.rows} row(s)`
              : ", band not checked") +
            (screen.film
              ? `, film rail ${screen.film.chapters} chapter(s) pressed, ${screen.film.pictures} picture(s)`
              : ", film not checked") +
            (screen.scrollable
              ? ", scrolls sideways; every panel and card can be scrolled to\n"
              : screen.sideways
                ? ", scrolls sideways\n"
                : ", nothing overflows the screen\n"),
        );
      }
    }
    if (!PASSPHRASE && PAGES.some((page) => page.unlock)) {
      process.stdout.write(
        "  console unlock not checked: SMOKE_MPR_PASSPHRASE is empty\n",
      );
    }
    if (ENGINE) {
      process.stdout.write(
        `  engine: ${engineRecords} audit(s) listed from ${ENGINE}` +
          (engineOpened
            ? `, opened ${engineOpened} and matched its report against the answer\n`
            : ", no record opened\n"),
      );
      if (engineSections) {
        const { drawn, total } = engineSections.tiles;
        process.stdout.write(
          `  sections: ${drawn} of ${total} framework score(s) drawn from the record\n`,
        );
        const { status, declared, observed, rows, recordId } =
          engineSections.cookies;
        const where =
          recordId === engineSections.id
            ? ""
            : ` in ${recordId} (row ${engineSections.attempts} of the rail)`;
        process.stdout.write(
          status === "compared"
            ? `  cookie table: ${declared} declared / ${observed} observed, ${rows} conflict row(s) verified${where}\n`
            : status === "no-table"
              ? `  cookie table: none of the ${engineSections.attempts} record(s) opened carries a declared table to compare\n`
              : "  cookie table: not measured in the record opened\n",
        );

        const parity = engineSections.categories;
        // Where the rows were read, and how the screen got to that record: a
        // record opened from the store's archive is not the newest one for its
        // target, and saying so is the difference between "the rail's record was
        // checked" and "a record of this store was checked".
        const inRecord =
          parity.recordId === undefined ? "" : ` in ${parity.recordId}`;
        const fromArchive = engineSections.viaHistory
          ? " (opened from the store's archive)"
          : "";
        process.stdout.write(
          parity.status === "compared"
            ? `  categories: ${parity.declared} declared / ${parity.offered} key(s) offered, ${parity.rows} conflict row(s) verified by name${inRecord}${fromArchive}\n`
            : parity.status === "clean"
              ? `  categories: ${parity.declared} declared / ${parity.offered} key(s) offered, no disagreement to find${inRecord}${fromArchive}\n`
              : parity.status === "one-side"
                ? `  categories: one side of the comparison missing, so nothing is claimed either way${inRecord}${fromArchive}\n`
                : `  categories: not measured in the record opened${fromArchive}\n`,
        );
        // Printed whichever way the comparison went, not only when it fails: the
        // number is what says the archive was read at all. A store that holds a
        // conflict and a run that verified no row for it is exactly the silent
        // stop this line exists to make visible, and "0 of 12" beside a green
        // comparison is the reading that distinguishes it from "not looked at".
        // The surplus is named too, because a bounded walk and a complete one
        // print the same two numbers otherwise.
        if (engineSections.probed > 0) {
          const beyond =
            engineSections.archivedBeyond > 0
              ? `, ${engineSections.archivedBeyond} beyond this run's budget so a conflict among them would go unseen`
              : "";
          const deepest = engineSections.deepestStrand;
          const strand = deepest
            ? ` (deepest strand ${deepest.strand || "a record with no target"}, ${deepest.read} run(s))`
            : "";
          process.stdout.write(
            `  archive: ${engineSections.archivedRead} of ${engineSections.probed} archived record(s) read, ${engineSections.archivedConflicts} carry a category conflict${beyond}${strand}\n`,
          );
        }
      }
    } else if (PASSPHRASE) {
      process.stdout.write(
        "  engine not checked: neither SMOKE_ENGINE_ORIGIN nor SMOKE_ENGINE_POINTER named one, so off-origin calls stay blocked\n",
      );
    }
  }
} finally {
  await browser?.close().catch(() => undefined);
  if (server) await new Promise((resolve) => server.close(resolve));
}
