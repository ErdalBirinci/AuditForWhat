#!/usr/bin/env node
/**
 * Prove the live deployment is the one this commit describes.
 *
 * Two failures this exists for, and neither shows up in a local run:
 *
 * 1. **The engine that answers is an older image.** Deploying is a separate
 *    step from merging, and the container keeps serving happily from a rule
 *    table that no longer matches the repository. Every check inside CI passes,
 *    because CI builds the code rather than asking the host what it is running.
 *    The rule stamp on `/api/health` is what makes the difference visible: same
 *    hash means the same table decided the verdicts, a different one means the
 *    dossiers this host hands out were decided by rules this commit does not
 *    have.
 *
 * 2. **The host is serving something other than this build.** A published page
 *    is a 200 either way, and a stale bundle, a Pages fallback or a CDN error
 *    page can all answer 200 with HTML. So every page is checked against a
 *    marker it is supposed to contain — the register's own heading, the auditor
 *    shell's mount point — because a status alone would pass while the text a
 *    reader sees is the wrong document.
 *
 * What it deliberately does not do: crawl, order, or write anything. It reads
 * `/api/health` (open by design) and seven public pages, so it can run on a
 * schedule from a machine with no credentials at all.
 *
 *   npm run verify:live
 *   VERIFY_ENGINE_ORIGIN=https://engine.example npm run verify:live
 *   VERIFY_SHARE_TOKEN=share_v1_... npm run verify:live
 *
 * `VERIFY_SHARE_TOKEN` adds one check a deploy needs: a share link minted
 * before the deploy must still open afterwards. The token is not printed, and
 * the check is skipped only when the variable is empty.
 *
 * The two defaults below are the deployments this repository publishes to. A
 * copy hosted elsewhere overrides them with the environment rather than with an
 * edit, so the file keeps naming the real addresses.
 */
import { pathToFileURL } from "node:url";
import { RULES_VERSION } from "../server/engine/rule-version.js";

/** The published site, including the path it is mounted at. */
export const DEFAULT_SITE_ORIGIN =
  "https://erdalbirinci.github.io/AuditForWhat";

/**
 * The engine the console calls. A cutover to a domain of the operator's own
 * moves this line; nothing else here depends on which host it is.
 */
export const DEFAULT_ENGINE_ORIGIN =
  "https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io";

/**
 * The pages a reader or an authority is expected to reach, each with a string
 * only that page carries.
 *
 * `source` is the file the marker comes from, and a test holds the two
 * together: the build inputs change, a heading gets rewritten, and a marker
 * that no longer matches its own source would turn this check into a red light
 * about the deployment that is really about the marker. The test fails first.
 */
export interface CriticalPage {
  path: string;
  marker: string;
  source: string;
}

export const CRITICAL_PAGES: CriticalPage[] = [
  { path: "/", marker: 'id="root"', source: "index.html" },
  { path: "/demo/", marker: 'id="root"', source: "demo/index.html" },
  {
    path: "/compliance/",
    marker: "<h1>Compliance register",
    source: "compliance/index.html",
  },
  {
    path: "/privacy/",
    marker: "<h1>Privacy notice",
    source: "privacy/index.html",
  },
  {
    path: "/cookies/",
    marker: "<h1>Cookie policy",
    source: "cookies/index.html",
  },
  {
    path: "/accessibility/",
    marker: "<h1>Accessibility statement",
    source: "accessibility/index.html",
  },
  { path: "/legal/", marker: "<h1>Legal", source: "legal/index.html" },
];

/**
 * The address a page is served at, given an origin that already carries the
 * mount path.
 *
 * The site is a project page: the origin ends in `/AuditForWhat` and the pages
 * hang below it, so joining the two naively produces `/AuditForWhatcompliance/`
 * — a 404 that reads like a missing page rather than a missing slash.
 */
export function pageUrl(origin: string, path: string): string {
  const base = origin.replace(/\/+$/, "");
  const suffix = path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}/`;
  return `${base}${suffix}`;
}

/**
 * Why a page is not the document it should be, or `null` when it is.
 *
 * The status is checked first and the marker second, because the two answers
 * mean different things: a non-200 is the host's problem, while a 200 without
 * the marker is the *wrong content* behind a working address — the stale bundle
 * this check exists to catch.
 */
export function pageProblem(
  status: number,
  body: string,
  marker: string,
): string | null {
  if (status !== 200) return `answered ${status}, not 200`;
  if (!body.includes(marker)) {
    return `answered 200 but does not contain ${JSON.stringify(
      marker,
    )} — the address is up and serving another document`;
  }
  return null;
}

/**
 * Everything wrong with what `/api/health` said, as sentences.
 *
 * A missing `rules` field is called out separately from a wrong one, because
 * the two need different fixes: an image too old to have the field is a deploy
 * that never happened, and a hash that differs is a deploy of a different
 * commit. Collapsing them into "mismatch" would send the reader looking for a
 * rule change that is not there.
 *
 * `requireToken` is on by default and off only for a run against a loopback
 * engine, where no token is configured. It is not decoration: a host that
 * answers `/api/health` without one is a host where `SA_API_TOKEN` is missing,
 * and the same guard that lets `/api/health` through would let an unauthenticated
 * caller aim the crawler.
 */
export function healthProblems(
  payload: unknown,
  expectedRules: string,
  requireToken: boolean,
): string[] {
  if (!payload || typeof payload !== "object") {
    return ["did not answer a JSON document"];
  }
  const health = payload as {
    ok?: unknown;
    rules?: unknown;
    auth?: { required?: unknown };
    shares?: { persisted?: unknown; error?: unknown };
  };
  const problems: string[] = [];

  if (health.ok !== true) problems.push("does not report ok: true");

  if (typeof health.rules !== "string" || health.rules.trim() === "") {
    problems.push(
      "carries no rules stamp, so this image predates the control-table hash — the deploy did not happen",
    );
  } else if (health.rules !== expectedRules) {
    problems.push(
      `runs control table ${health.rules} while this commit ships ${expectedRules} — the host is an older deploy`,
    );
  }

  if (requireToken && health.auth?.required !== true) {
    problems.push(
      "answers without requiring a token: SA_API_TOKEN is not set on this host",
    );
  }

  if (health.shares) {
    if (health.shares.persisted === false) {
      problems.push(
        "does not persist share links: SA_PERSIST=0 turns durability off",
      );
    }
    if (typeof health.shares.error === "string" && health.shares.error.trim()) {
      problems.push(`share store: ${health.shares.error.trim()}`);
    }
  }

  return problems;
}

/**
 * Why an existing share link did not survive the deploy, or `[]`.
 *
 * `/meta` proves the token still resolves and has not expired. The report
 * route proves the audit behind it is still served. Both are read without the
 * operator token, the way the reader of the link does.
 */
export function shareLinkProblems(
  metaStatus: number,
  metaBody: string,
  reportStatus: number,
  reportBody: string,
  nowMs = Date.now(),
): string[] {
  const problems: string[] = [];
  if (metaStatus !== 200) {
    problems.push(`/api/share/<token>/meta answered ${metaStatus}, not 200`);
  } else {
    try {
      const meta = JSON.parse(metaBody) as { expiresAt?: unknown };
      if (typeof meta.expiresAt !== "string") {
        problems.push("/meta carries no expiresAt");
      } else if (Date.parse(meta.expiresAt) <= nowMs) {
        problems.push(
          `the existing share link expired at ${meta.expiresAt}; it was not preserved`,
        );
      }
    } catch {
      problems.push("/meta answered 200 with something that is not JSON");
    }
  }
  if (reportStatus !== 200) {
    problems.push(`/api/share/<token> answered ${reportStatus}, not 200`);
  } else {
    try {
      const report = JSON.parse(reportBody) as { id?: unknown };
      if (typeof report.id !== "string" || !report.id) {
        problems.push("/api/share/<token> answered no audit id");
      }
    } catch {
      problems.push(
        "/api/share/<token> answered 200 with something that is not JSON",
      );
    }
  }
  return problems;
}

const SITE_ORIGIN =
  (process.env.VERIFY_SITE_ORIGIN ?? "").trim() || DEFAULT_SITE_ORIGIN;
const ENGINE_ORIGIN =
  (process.env.VERIFY_ENGINE_ORIGIN ?? "").trim() || DEFAULT_ENGINE_ORIGIN;
const REQUIRE_TOKEN = (process.env.VERIFY_REQUIRE_TOKEN ?? "1") !== "0";
const SHARE_TOKEN = (process.env.VERIFY_SHARE_TOKEN ?? "").trim();
const ATTEMPTS = Number(process.env.VERIFY_ATTEMPTS ?? "4") || 4;
const RETRY_MS = 5_000;
const TIMEOUT_MS = 20_000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * One page or one document, read once.
 *
 * The cache-busting query string is not decoration. Pages and the CDN in front
 * of it will answer with the HTML they cached before the publish, and a URL
 * nobody has asked for yet is the only one they have to go and read — the same
 * reason `site.yml` waits for its asset names behind a fresh query.
 */
async function read(url: string): Promise<{ status: number; body: string }> {
  const separator = url.includes("?") ? "&" : "?";
  const response = await fetch(`${url}${separator}cb=${Date.now()}`, {
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "cache-control": "no-cache",
      "user-agent": "auditforwhat-live-verifier/1.0",
    },
  });
  return { status: response.status, body: await response.text() };
}

/**
 * Retry, because a deploy is not instantaneous.
 *
 * Cloady replaces a deployment by starting the next one beside it, and Pages
 * moves a tree through its own build queue, so the honest answer for a few
 * seconds after either is "not yet". A check that gave up on the first read would go
 * red on every successful deploy and be muted within a week. A check that
 * retried forever would never tell anybody anything, so the attempts are
 * bounded and the last answer is the one reported.
 */
async function retrying(
  label: string,
  check: () => Promise<string[]>,
): Promise<boolean> {
  let last = ["did not answer"];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const problems = await check();
      if (problems.length === 0) {
        process.stdout.write(`ok    ${label}\n`);
        return true;
      }
      last = problems;
    } catch (error) {
      last = [error instanceof Error ? error.message : String(error)];
    }
    if (attempt < ATTEMPTS) await sleep(RETRY_MS);
  }
  process.stdout.write(`FAIL  ${label}\n`);
  for (const problem of last) process.stdout.write(`        ${problem}\n`);
  return false;
}

async function main(): Promise<number> {
  process.stdout.write(
    `Verifying the live deployment: site ${SITE_ORIGIN}, engine ${ENGINE_ORIGIN}, rules ${RULES_VERSION}\n`,
  );

  const pageResults = await Promise.all(
    CRITICAL_PAGES.map((page) =>
      retrying(pageUrl(SITE_ORIGIN, page.path), async () => {
        const url = pageUrl(SITE_ORIGIN, page.path);
        const { status, body } = await read(url);
        const problem = pageProblem(status, body, page.marker);
        return problem === null ? [] : [problem];
      }),
    ),
  );

  const engineResult = await retrying(
    `${ENGINE_ORIGIN}/api/health`,
    async () => {
      const { status, body } = await read(`${ENGINE_ORIGIN}/api/health`);
      if (status !== 200) return [`answered ${status}, not 200`];
      let payload: unknown;
      try {
        payload = JSON.parse(body);
      } catch {
        return ["answered 200 with something that is not JSON"];
      }
      return healthProblems(payload, RULES_VERSION, REQUIRE_TOKEN);
    },
  );

  let shareResult: boolean | null = null;
  if (SHARE_TOKEN) {
    shareResult = await retrying("existing share link", async () => {
      const share = `${ENGINE_ORIGIN}/api/share/${encodeURIComponent(SHARE_TOKEN)}`;
      const meta = await read(`${share}/meta`);
      const report = await read(share);
      return shareLinkProblems(
        meta.status,
        meta.body,
        report.status,
        report.body,
      );
    });
  } else {
    process.stdout.write(
      "skip  existing share link check (VERIFY_SHARE_TOKEN is not set)\n",
    );
  }

  const checked = [
    ...pageResults,
    engineResult,
    ...(shareResult === null ? [] : [shareResult]),
  ];
  const failures = checked.filter((passed) => !passed).length;
  const total = checked.length;

  process.stdout.write(
    `\n${total - failures}/${total} live check(s) passed.\n`,
  );
  return failures === 0 ? 0 : 1;
}

/* Only when run as a script: the tests import the helpers above, and a main
   that fired on import would make `npm test` depend on the network. */
const invoked =
  process.argv[1] !== undefined &&
  pathToFileURL(process.argv[1]).href === import.meta.url;
if (invoked) {
  main()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      process.stderr.write(
        `${error instanceof Error ? error.stack : String(error)}\n`,
      );
      process.exit(1);
    });
}
