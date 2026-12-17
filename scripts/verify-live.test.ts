import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CRITICAL_PAGES,
  healthProblems,
  pageProblem,
  pageUrl,
  shareLinkProblems,
} from "./verify-live.js";

/**
 * The live check is only as good as the two things it compares against: the
 * address it builds and the marker it expects. Both are decided here, in the
 * repository, and both are wrong in ways nobody notices until the check has
 * been trusted for a while — a joined URL that points at nothing looks like an
 * outage, and a marker the page no longer carries looks like a bad deploy.
 *
 * So the markers are held against their own source files below. That is the
 * half a network-free test can do, and it is the half that would otherwise rot
 * silently: the deployment check itself runs in CI against the real hosts.
 */

describe("pageUrl", () => {
  it("keeps the mount path and appends one slash", () => {
    assert.equal(
      pageUrl("https://example.github.io/codeforwhat", "/compliance/"),
      "https://example.github.io/codeforwhat/compliance/",
    );
  });

  it("does not produce a doubled slash for the site root", () => {
    assert.equal(
      pageUrl("https://example.github.io/codeforwhat/", "/"),
      "https://example.github.io/codeforwhat/",
    );
  });

  it("accepts a path written without its trailing slash", () => {
    assert.equal(
      pageUrl("https://example.github.io/codeforwhat", "legal"),
      "https://example.github.io/codeforwhat/legal/",
    );
  });
});

describe("pageProblem", () => {
  it("passes a page that carries its own marker", () => {
    assert.equal(pageProblem(200, "<h1>Legal</h1>", "<h1>Legal"), null);
  });

  it("names the status when the host refuses", () => {
    const problem = pageProblem(404, "Not Found", "<h1>Legal");
    assert.match(problem ?? "", /404/);
  });

  it("refuses a 200 that is serving another document", () => {
    /* The distinction that matters: the address works and the content is not
       this build — a Pages fallback or a stale bundle, never a dead host. */
    const problem = pageProblem(200, "<html>Not Found</html>", "Compliance");
    assert.match(problem ?? "", /200/);
    assert.match(problem ?? "", /Compliance/);
  });
});

describe("healthProblems", () => {
  const health = {
    ok: true,
    rules: "41d720b2e76a",
    auth: { required: true },
  };

  it("passes a host running this commit's table behind a token", () => {
    assert.deepEqual(healthProblems(health, "41d720b2e76a", true), []);
  });

  it("separates an image without a stamp from one with a different stamp", () => {
    /* A host with no stamp also has no token field: the real answer is two
       problems, and asserting one would hide the second behind a fixture that
       never occurs. */
    const missing = healthProblems(
      { ok: true, auth: { required: true } },
      "41d720b2e76a",
      true,
    );
    assert.equal(missing.length, 1);
    assert.match(missing[0] ?? "", /predates the control-table hash/);

    const different = healthProblems(
      { ...health, rules: "000000000000" },
      "41d720b2e76a",
      true,
    );
    assert.equal(different.length, 1);
    assert.match(different[0] ?? "", /000000000000/);
    assert.match(different[0] ?? "", /41d720b2e76a/);
  });

  it("refuses a host that answers without a token", () => {
    const problems = healthProblems(
      { ...health, auth: { required: false } },
      "41d720b2e76a",
      true,
    );
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /SA_API_TOKEN/);
  });

  it("allows it when the run says the host is loopback", () => {
    assert.deepEqual(
      healthProblems(
        { ...health, auth: { required: false } },
        "41d720b2e76a",
        false,
      ),
      [],
    );
  });

  it("reports an unhealthy or disabled share store", () => {
    const corrupt = healthProblems(
      {
        ...health,
        shares: {
          persisted: true,
          loaded: 0,
          error: "shares.json is corrupt",
        },
      },
      "41d720b2e76a",
      true,
    );
    assert.equal(corrupt.length, 1);
    assert.match(corrupt[0] ?? "", /shares\.json is corrupt/);

    const disabled = healthProblems(
      { ...health, shares: { persisted: false, loaded: 0, error: null } },
      "41d720b2e76a",
      true,
    );
    assert.equal(disabled.length, 1);
    assert.match(disabled[0] ?? "", /SA_PERSIST=0/);
  });

  it("refuses anything that is not the health document", () => {
    assert.deepEqual(healthProblems("not json", "41d720b2e76a", true), [
      "did not answer a JSON document",
    ]);
    assert.match(
      healthProblems(
        { ok: false, rules: "41d720b2e76a" },
        "41d720b2e76a",
        true,
      )[0] ?? "",
      /ok: true/,
    );
  });
});

describe("shareLinkProblems", () => {
  const now = Date.parse("2029-01-01T00:00:00.000Z");
  const meta = JSON.stringify({ expiresAt: "2030-01-01T00:00:00.000Z" });
  const report = JSON.stringify({ id: "audit_existing" });

  it("passes an existing link that still opens after the deploy", () => {
    assert.deepEqual(shareLinkProblems(200, meta, 200, report, now), []);
  });

  it("names a link that disappeared, expired, or lost its audit", () => {
    const gone = shareLinkProblems(404, "{}", 404, "{}", now);
    assert.match(gone.join("\n"), /meta answered 404/);
    assert.match(gone.join("\n"), /\/api\/share\/<token> answered 404/);

    const expired = shareLinkProblems(
      200,
      JSON.stringify({ expiresAt: "2020-01-01T00:00:00.000Z" }),
      200,
      report,
      now,
    );
    assert.match(expired.join("\n"), /expired/);

    const empty = shareLinkProblems(200, meta, 200, JSON.stringify({}), now);
    assert.match(empty.join("\n"), /no audit id/);
  });
});

describe("critical page markers", () => {
  for (const page of CRITICAL_PAGES) {
    it(`${page.path} is identified by text ${page.source} still carries`, () => {
      const html = readFileSync(page.source, "utf8");
      assert.ok(
        html.includes(page.marker),
        `${page.source} no longer contains ${JSON.stringify(
          page.marker,
        )} — the live check would fail on a page that is fine`,
      );
    });
  }
});
