/**
 * A stand-in audit engine, for the smoke run that has none.
 *
 * The console is only worth checking past its door, and the screen behind that
 * door is filled from an engine: the rail, the record it opens, the report's
 * tiles and its cookie table all come from `/api/`. CI has no engine to point
 * at, and pointing it at the production one would make every pull request fail
 * when that process is restarting — a test that breaks for a reason nobody's
 * change caused is a test that gets muted rather than fixed. So this serves a
 * record from inside the repository instead: `src/sample/`, the same frozen
 * dossier the landing page previews, which means the shapes are the real ones
 * and not a hand-rolled approximation.
 *
 * It answers the handful of endpoints the console's first two screens call.
 * Everything else gets a 404, deliberately: a stub that inventing plausible
 * answers for endpoints nobody implemented would hide exactly the breakage this
 * is meant to find.
 *
 * The sample itself predates the deep-inspection layer and says so on the page
 * ("this record predates the cookie-table comparison"), which is a true
 * statement about a 2026-10 dossier and the reason the landing page previews
 * it. But a check that reports "unmeasured" every time is a check that never
 * measured anything, and the cookie block is the part of the report most likely
 * to break silently: its summary is six counts in a fixed order and its rows are
 * matched cell by cell. So the record served here carries a comparison composed
 * in this file — see `withCookieComparison`. The numbers are invented; the
 * shape, and the coherence between them (two issues, one undeclared and one
 * purpose, counted once each), are not.
 */
import { readFileSync } from "node:fs";

const SAMPLE = (name) =>
  JSON.parse(
    readFileSync(new URL(`../src/sample/${name}`, import.meta.url), "utf8"),
  );

/**
 * The sample record, plus the one layer it was written before.
 *
 * Every count below is derived from the issue list beside it rather than typed
 * twice: a fixture whose summary says "2 undeclared" while its table lists one
 * undeclared row tests nothing, because the console would then be held against
 * a record no engine could have produced. `tablesRead` is 1, and the counts are
 * those of a single notice page: four declared names, three cookies set by the
 * responses, two of them disagreeing with the table.
 */
function withCookieComparison(audit) {
  const issues = [
    {
      name: "ad_session",
      kind: "undeclared",
      // The record's own words, not the interface's: these cells are evidence a
      // reader checks, and a translated fixture would prove the renderer only
      // against itself.
      declared: "not declared",
      observed: "1 year",
      detail:
        "A first-party response sets this cookie, and the notice's table lists no such name.",
    },
    {
      name: "_ga",
      kind: "purpose",
      declared: "analytics",
      observed: "advertising",
      detail:
        "The table describes this cookie as analytics; the page loads it from a tag the audit recognises as advertising.",
    },
  ];

  const count = (kind) => issues.filter((issue) => issue.kind === kind).length;

  // Two disagreements of different kinds, so a screen check has to find each of
  // them by name rather than be satisfied by any row at all: `functional` has
  // storage described and no key to refuse it, `advertising` has a key for a
  // purpose the notice never describes. The counts beside them are derived from
  // this list below, for the reason the cookie counts are.
  const categoryIssues = [
    {
      category: "functional",
      kind: "not-offered",
      declared: "1 cookie(s)",
      offered: "no key",
      detail:
        "The table puts 1 cookie(s) in the functional category, but the banner offers no key for that purpose.",
    },
    {
      category: "advertising",
      kind: "unused-key",
      declared: "not described",
      offered: "Advertising",
      detail:
        "The banner offers a key for advertising, a purpose the notice's table never describes.",
    },
  ];
  const categoryCount = (kind) =>
    categoryIssues.filter((issue) => issue.kind === kind).length;

  const cookieTable = {
    tablesRead: 1,
    declaredCount: 4,
    observedCount: 3,
    issues,
    undeclared: count("undeclared"),
    durationMismatches: count("duration"),
    purposeMismatches: count("purpose"),
    // Nothing was left unchecked: a lifetime the table states is a lifetime the
    // header was compared with, so the remaining column is zero rather than "we
    // did not look".
    unverified: 0,
    notes: [],
    categories: {
      declared: ["essential", "analytics", "functional"],
      offered: ["essential", "analytics", "advertising"],
      labels: ["Strictly necessary", "Analytics", "Advertising"],
      // `rendered`, because the two absences below only become findings when the
      // banner was actually looked at. A markup-only read cannot tell a key the
      // page never served from one its consent platform builds on demand
      // (`server/engine/cookieTable.ts` says so at length), so a fixture claiming
      // `not-offered` from markup would be a record the engine refuses to write.
      source: "rendered",
      compared: true,
      issues: categoryIssues,
      notOffered: categoryCount("not-offered"),
      unusedKeys: categoryCount("unused-key"),
      observedWithoutKey: categoryCount("observed-without-key"),
      notes: [],
    },
  };

  return {
    ...audit,
    deepInspection: {
      claims: [],
      forms: [],
      cookieTable,
      csp: {
        present: false,
        enforced: false,
        reportOnly: false,
        grade: "F",
        score: 0,
        directives: [],
        defects: [],
        nonceOrHash: false,
        strictDynamic: false,
      },
      integrity: {
        externalScripts: 0,
        scriptsWithSri: 0,
        externalStyles: 0,
        stylesWithSri: 0,
        unprotectedHosts: [],
      },
      mixedContent: [],
      // Said plainly rather than filled in: a certificate reading is evidence,
      // and the smoke record has none to show.
      certificate: null,
      certificateError: "The smoke record carries no certificate reading.",
      summary: {
        claimsChecked: 0,
        contradicted: 0,
        forms: 0,
        sensitiveForms: 0,
        cookieDiscrepancies: issues.length,
        cspGrade: "F",
      },
    },
  };
}

/**
 * The same target audited again, after its banner was repaired.
 *
 * A store that holds one record per target cannot show what a repaired site
 * looks like: the newest record is the only one, so it is either clean or
 * conflicted. A site fixed in a later run has both — the conflict in the record
 * before, and nothing in the one the rail opens. That shape is why the run looks
 * into the archive at all, so the fixture has to have it: with a single record,
 * the archive route is never entered and a change that broke it would stay
 * green on every push.
 *
 * Nothing else about the record differs. It is the same dossier with the
 * comparison counted down to zero, so the screen it draws is one the report
 * already knows how to fill, and the only thing the check can learn from it is
 * whether the run went looking for the older one.
 */
function repairedRerun(base, id) {
  const record = { ...base };
  record.id = id;
  record.startedAt = "2026-10-18T09:11:58.402Z";
  record.finishedAt = "2026-10-18T09:12:04.512Z";
  record.deepInspection = {
    ...base.deepInspection,
    cookieTable: {
      ...base.deepInspection.cookieTable,
      // The banner now offers a key for every purpose the notice describes, so
      // the counts are zero because nothing disagrees — not because nothing was
      // compared. `compared: true` is what tells the two apart on screen.
      categories: {
        ...base.deepInspection.cookieTable.categories,
        compared: true,
        issues: [],
        notOffered: 0,
        unusedKeys: 0,
        observedWithoutKey: 0,
        notes: [],
      },
    },
  };
  return record;
}

/**
 * A site audited many times over.
 *
 * The archive walk reads a target's strand to its end, up to a dozen runs, and a
 * store with two records of one target cannot tell that rule from a walk that
 * reads a single run of each: both read "1 of 1". So the fixture holds one site
 * with fourteen runs, two more than the depth cap, which makes the run show both
 * halves of the rule at once — twelve read, and the surplus counted instead of
 * silently dropped. A change that collapsed the strand to its newest run, or
 * that lifted the cap, moves a number this file's assertions read.
 *
 * The runs are the repaired record with a different identity, because the shape
 * being exercised is depth rather than disagreement: a second conflicted site
 * would change what the category check counts, and the fixture already holds the
 * one conflict it needs.
 */
const HISTORY_TARGET = "https://history.example/";
const HISTORY_RUNS = 14;

/**
 * Enough further sites, each with enough runs, that the store no longer fits
 * under the walk's ceiling.
 *
 * The depth cap is what makes this arithmetic worth stating: a strand is read to
 * twelve runs at most, so the ceiling of eighty is only reached with seven such
 * strands in the store — six beside the fourteen-run one. Without them the
 * ceiling is a number no run could ever test: the walk would always fit, and a
 * change that deleted the slice would read the whole store and print "N of N",
 * indistinguishable from a complete walk of a small store.
 */
const CROWDED_STRANDS = 6;
const CROWDED_RUNS = 12;

function historyRuns(base, target, count, newest, seed) {
  return Array.from({ length: count }, (_, index) => {
    const run = { ...base };
    run.id = `audit_${seed}${String(index).padStart(2, "0")}-2222-4000-8000-${String(index).padStart(12, "0")}`;
    run.target = target;
    // Oldest first in the listing, and the store lists newest first: the runs the
    // depth cap drops have to be the ones at the far end of the strand, or the
    // check would be reading a record the console would never have reached.
    run.finishedAt = new Date(
      Date.parse(newest) - index * 7 * 60_000,
    ).toISOString();
    run.startedAt = new Date(Date.parse(run.finishedAt) - 6_000).toISOString();
    return run;
  });
}

export function createStubEngine() {
  const audit = withCookieComparison(SAMPLE("audit.json"));
  const summary = SAMPLE("summary.json");
  const health = SAMPLE("health.json");
  const verification = SAMPLE("verify.json");

  const rerunId = "audit_0c7b5e51-8a4d-4f36-b2d2-6f9a1e4c8d70";
  const rerun = repairedRerun(audit, rerunId);
  const history = historyRuns(
    rerun,
    HISTORY_TARGET,
    HISTORY_RUNS,
    "2026-10-10T08:00:00.000Z",
    "5e1f0a",
  );
  const crowded = Array.from({ length: CROWDED_STRANDS }, (_, strand) =>
    historyRuns(
      rerun,
      `https://strand${strand + 2}.example/`,
      CROWDED_RUNS,
      new Date(
        Date.parse("2026-10-09T08:00:00.000Z") - strand * 60 * 60_000,
      ).toISOString(),
      `5e1f${String(strand + 1).padStart(2, "0")}`,
    ),
  ).flat();
  /* The page the audit ran on, with a path long enough to test the line it is
     printed on: the sample's canonical address is the site root, where losing
     the path and losing a trailing slash look the same, and a short path fits
     any line, so an address cut short would look complete. */
  rerun.canonicalUrl =
    "https://example.com/pricing/enterprise/compliance/audit-trail";
  const strands = [...history, ...crowded];
  // Newest first: the rail draws the list in the order the engine sends it, and
  // the row a reader clicks is the newest record of its target. The long strand
  // goes last so the rail still reaches the target with the cookie table on its
  // first row, which is what the report checks are written against.
  const summaries = [
    { ...summary, id: rerunId, finishedAt: rerun.finishedAt },
    summary,
    ...strands.map((run) => ({
      ...summary,
      id: run.id,
      target: run.target,
      finishedAt: run.finishedAt,
    })),
  ];

  return {
    /** The record this stub lists and serves; used by the run's own reporting. */
    audit,
    /** The later run of the same target, which the rail opens first. */
    rerun,

    /**
     * Answer one request. Returns false when the path is not the API's, so the
     * caller can fall through to serving the bundle.
     */
    handle(request, response) {
      const path = new URL(request.url ?? "/", "http://stub").pathname;
      if (!path.startsWith("/api/")) return false;

      const send = (status, body) => {
        const payload = JSON.stringify(body);
        response.writeHead(status, {
          "content-type": "application/json; charset=utf-8",
          "content-length": String(Buffer.byteLength(payload)),
          "cache-control": "no-store",
        });
        response.end(request.method === "HEAD" ? undefined : payload);
      };

      if (request.method === "OPTIONS") {
        response.writeHead(204, {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "authorization, content-type",
          "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
        });
        response.end();
        return true;
      }

      const routes = {
        "/api/health": health,
        "/api/audits": summaries,
        [`/api/audits/${rerun.id}`]: rerun,
        [`/api/audits/${audit.id}`]: audit,
        ...Object.fromEntries(
          strands.map((run) => [`/api/audits/${run.id}`, run]),
        ),
        "/api/audits/deleted": { count: 0, deletions: [] },
        "/api/orders/language": { ordered: null },
        // The sales page's own counters. Answered rather than refused because a
        // 404 is a page that does not read the body, and a response nobody reads
        // is a request Chrome keeps open — which turns "wait for the page to
        // settle" into a 30-second timeout that has nothing to do with layout.
        "/api/stats/cases": { cases: [] },
        "/api/stats/distribution": { count: 0, buckets: [] },
        "/api/funnel": { ok: true, count: 0 },
      };
      if (path in routes) {
        send(200, routes[path]);
        return true;
      }

      // The evidence panel asks for its verification the moment its record is
      // opened, so an answer here keeps the report's own screen (which the zoom
      // pass measures) free of a 404 that has nothing to do with the layout.
      if (/^\/api\/audits\/[^/]+\/evidence\/verify$/.test(path)) {
        send(200, verification);
        return true;
      }

      send(404, { error: `the smoke stub does not implement ${path}` });
      return true;
    },
  };
}
