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
 */
import { readFileSync } from "node:fs";

const SAMPLE = (name) =>
  JSON.parse(
    readFileSync(new URL(`../src/sample/${name}`, import.meta.url), "utf8"),
  );

export function createStubEngine() {
  const audit = SAMPLE("audit.json");
  const summary = SAMPLE("summary.json");
  const health = SAMPLE("health.json");
  const verification = SAMPLE("verify.json");

  return {
    /** The record this stub lists and serves; used by the run's own reporting. */
    audit,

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
        "/api/audits": [summary],
        [`/api/audits/${audit.id}`]: audit,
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
