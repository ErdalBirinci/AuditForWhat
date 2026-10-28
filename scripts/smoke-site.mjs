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
 * What is deliberately out of scope: requests to anything but this bundle's own
 * files. The published bundle points at an audit engine whose address is baked
 * in at build time, and a smoke test that fails when somebody's tunnel is down
 * is a test that gets muted: every off-origin request is blocked here, and the
 * app's own `/api/` probe is not counted as a missing file — on a static host a
 * 404 there is the expected answer, not a defect.
 *
 * The one exception is opt-in, and it checks the opposite thing. With
 * `SMOKE_ENGINE_ORIGIN` set to the address the bundle was built to call, that
 * origin's `/api/` traffic is let through and the console has to prove it is
 * connected, not merely unlocked: after the passphrase opens it, it must have
 * asked `/api/audits`, been answered 200 — which the engine only does for the
 * token the unlock derives — and drawn what that answer listed in its history
 * rail. A 64-character token in storage says the browser is *ready* to talk to
 * an engine; this says one answered.
 *
 * A list on the screen is still only the index. So one row is then opened, the
 * way an operator opens it: the record the console asks the engine for is read
 * back, and the report on screen has to be that record — its document id, its
 * target, its overall score, and a finding from its own body. A rail that
 * renders and a report that renders are both compatible with an engine that
 * answered nothing; a report whose numbers came out of the answer is not.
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
  { path: "", name: "landing", minText: 500 },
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
 * The engine this run is allowed to reach, if any.
 *
 * It is the API origin baked into the bundle at build time (`VITE_API_BASE`),
 * given here rather than read back out of the bundle: a caller that has to name
 * the engine cannot accidentally verify somebody else's.
 */
const ENGINE = (process.env.SMOKE_ENGINE_ORIGIN ?? "").replace(/\/+$/, "");
const ENGINE_ORIGIN = ENGINE ? new URL(ENGINE).origin : "";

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

const server = remote ? null : await serve();
const origin = remote || `http://127.0.0.1:${server.address().port}`;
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
 * Open one listed record and check the report is drawn from the engine's answer.
 *
 * The rail lists what the engine sent, but a rail is an index: it says nothing
 * about the screen behind a click. So this clicks a row and then compares the
 * report against the record the console asked for.
 *
 * The record is identified by the request itself rather than by a second fetch
 * of this script's own: `/api/audits/<id>` answered 200 on the wire is the
 * engine's own copy, and the page has to agree with it in four places — the
 * document id on the letterhead, the target, the overall score in the gauge,
 * and at least one finding title from the record's body. The id is what makes
 * the check specific: any report at all would match a score of 70.
 *
 * The row is chosen from targets that name exactly one record, because the rail
 * only carries a target — a target listed twice would leave it open which of the
 * two a click opened, and an ambiguity is not evidence.
 *
 * A baseline load complicates this: opening a record makes the report ask for
 * the previous audit of the same site too, so more than one `/api/audits/<id>`
 * leaves after the click. Every one of them is read, and the check looks for the
 * id the clicked row stands for instead of taking whichever answered last.
 */
async function verifyEngineRecord(tab, spec, calls, audits) {
  const rows = audits
    .filter((audit) => typeof audit?.id === "string" && audit.id.length > 0)
    .filter(
      (audit) => typeof audit?.target === "string" && audit.target.length > 0,
    );
  if (rows.length === 0) {
    note(
      spec.name,
      "the engine listed no record with both an id and a target, so nothing can be opened",
    );
    return null;
  }

  // Counted over every row, not just the usable ones: a duplicate target is a
  // duplicate whether or not both records are complete.
  const occurrences = new Map();
  for (const audit of audits) {
    if (typeof audit?.target !== "string") continue;
    occurrences.set(audit.target, (occurrences.get(audit.target) ?? 0) + 1);
  }
  const unique = rows.filter((audit) => occurrences.get(audit.target) === 1);
  const chosen = (unique.length > 0 ? unique : rows)[0];
  const wanted =
    unique.length > 0 ? [chosen.target] : rows.map((a) => a.target);

  const from = calls.length;

  // Tagged rather than clicked by position: two lists on this screen can name
  // the same target — the rail and the start form's own history — and either is
  // a real way in, so the first one found is the one to click.
  const tagged = await tab.evaluate((targets) => {
    const buttons = [...document.querySelectorAll("button[title]")];
    const match = buttons.find((button) =>
      targets.includes(button.getAttribute("title") ?? ""),
    );
    if (!match) return null;
    match.setAttribute("data-smoke-row", "1");
    return match.getAttribute("title");
  }, wanted);

  if (!tagged) {
    note(
      spec.name,
      `the engine listed "${chosen.target}" and the console drew no row for it`,
    );
    return null;
  }

  const clicked = await tab
    .click('[data-smoke-row="1"]')
    .then(() => true)
    .catch(() => false);
  if (!clicked) {
    note(spec.name, `the row for "${tagged}" could not be clicked`);
    return null;
  }

  // The record's own id, so a wrong row is diagnosed as a wrong row rather than
  // as a console that never asked.
  const expected = rows.find((audit) => audit.target === tagged)?.id ?? null;
  const detailPath = expected
    ? `/api/audits/${encodeURIComponent(expected)}`
    : null;

  const deadline = Date.now() + 25_000;
  let opened = null;
  const others = new Set();
  for (;;) {
    const asked = calls
      .slice(from)
      .filter((call) => /^\/api\/audits\/[^/]+$/.test(call.path));
    for (const call of asked) {
      if (call.status !== 200) continue;
      let body = null;
      try {
        body = JSON.parse(await call.response.text());
      } catch {
        body = null;
      }
      if (!body || typeof body !== "object") continue;
      if (expected && body.id === expected) opened = body;
      else others.add(String(body.id ?? call.path));
    }
    if (opened || Date.now() > deadline) break;
    await sleep(250);
  }

  if (!opened) {
    const refused = calls
      .slice(from)
      .filter((call) => call.path === detailPath)
      .pop();
    if (refused && refused.status !== 200) {
      note(
        spec.name,
        `opening "${tagged}" was answered ${refused.status} for ${detailPath} — the record is listed but not readable`,
      );
    } else if (others.size > 0) {
      note(
        spec.name,
        `the row labelled "${tagged}" opened ${[...others].join(", ")} instead of ${expected}`,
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
  const score = opened.scorecard?.overall;

  if (target !== tagged) {
    note(
      spec.name,
      `the row labelled "${tagged}" holds the record for "${target}" — the rail opens a different site than it names`,
    );
  }

  // The report is what has to agree with the record, and it mounts before it is
  // filled: it asks the engine for a baseline on the way. Waiting for the id and
  // the target to appear is waiting for that record's screen specifically.
  const drawn = await tab
    .waitForFunction(
      (wantedId, wantedTarget) => {
        const text = document.body?.innerText ?? "";
        return text.includes(wantedId) && text.includes(wantedTarget);
      },
      { timeout: 25_000 },
      id,
      target,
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
    return opened;
  }

  // The score, read off the gauge rather than the text: the same figure appears
  // in bars and tables, while the hero ring is the one number that labels
  // itself as the overall score.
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
  const findings = (Array.isArray(opened.frameworks) ? opened.frameworks : [])
    .filter((framework) => framework?.binding)
    .flatMap((framework) =>
      Array.isArray(framework.findings) ? framework.findings : [],
    );
  const probe = findings.find(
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

  return { id, target, score, findings: findings.length };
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
  let engineRecords = 0;
  let engineOpened = null;
  for (const spec of PAGES) {
    const url = `${origin}${BASE}${spec.path}`;
    const tab = await browser.newPage();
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
            }
          }
        }
      }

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
    } else if (PASSPHRASE) {
      process.stdout.write(
        "  engine not checked: SMOKE_ENGINE_ORIGIN is empty, so off-origin calls stay blocked\n",
      );
    }
  }
} finally {
  await browser?.close().catch(() => undefined);
  if (server) await new Promise((resolve) => server.close(resolve));
}
