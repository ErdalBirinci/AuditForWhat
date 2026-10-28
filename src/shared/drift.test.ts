import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { diffObservations, regressions, type DriftSnapshot } from "./drift.js";

/** A quiet, clean site: every header present, nothing tracked. */
function snapshot(overrides: Partial<DriftSnapshot> = {}): DriftSnapshot {
  return {
    scorecard: { overall: 80, verdict: "warn" },
    trackers: [],
    cookies: [],
    headers: {
      csp: {
        present: true,
        value: "default-src 'self'",
        unsafeInline: false,
        unsafeEval: false,
        reportOnly: false,
        thirdPartyOrigins: [],
      },
      hsts: {
        present: true,
        value: "max-age=31536000",
        maxAge: 31536000,
        includeSubDomains: true,
        preload: false,
      },
      xFrameOptions: { present: true, value: "DENY" },
      referrerPolicy: { present: true, value: "no-referrer" },
      xContentTypeOptions: { present: true, value: "nosniff" },
    },
    consent: {
      bannerDetected: true,
      bannerLibrary: "Cookiebot",
      acceptAllLabel: "Accept all",
      rejectAllLabel: "Reject all",
      rejectParity: true,
      gpcSupported: true,
      timing: {
        ran: true,
        reason: null,
        firedBeforeConsent: [],
        releasedAfterConsent: [],
        dismissedWith: "accept",
        gpc: {
          signalSent: true,
          honored: true,
          requests: [],
          cookies: [],
          reason: null,
        },
      },
    },
    accessibility: { axe: { ran: true, violations: [] }, score: 90 },
    ...overrides,
  };
}

describe("observation drift", () => {
  test("an unchanged site produces no rows", () => {
    assert.deepEqual(diffObservations(snapshot(), snapshot()), []);
  });

  test("a tracker that appeared is an addition, not a change", () => {
    const after = snapshot({
      trackers: [{ name: "Meta Pixel", category: "marketing" }],
    });
    const entries = diffObservations(snapshot(), after);
    assert.deepEqual(entries, [
      {
        area: "tracker",
        kind: "added",
        subject: "Meta Pixel",
        before: null,
        after: "marketing",
      },
    ]);
  });

  test("a dropped header is named by the header, in both directions", () => {
    const without = snapshot();
    without.headers.hsts = {
      present: false,
      value: null,
      maxAge: null,
      includeSubDomains: false,
      preload: false,
    };
    const dropped = diffObservations(snapshot(), without);
    assert.equal(dropped.length, 1);
    assert.equal(dropped[0]?.area, "header");
    assert.equal(dropped[0]?.kind, "removed");
    assert.equal(dropped[0]?.subject, "Strict-Transport-Security");

    const restored = diffObservations(without, snapshot());
    assert.equal(restored[0]?.kind, "added");
  });

  test("a relabelled reject control is a consent change", () => {
    const after = snapshot();
    after.consent.rejectAllLabel = "Manage preferences";
    const entries = diffObservations(snapshot(), after);
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.area, "consent");
    assert.equal(entries[0]?.subject, "reject label");
    assert.equal(entries[0]?.before, "Reject all");
    assert.equal(entries[0]?.after, "Manage preferences");
  });

  test("a site that stopped honouring Sec-GPC is reported, and read as a regression", () => {
    const after = snapshot();
    after.consent.timing = {
      ...after.consent.timing!,
      gpc: {
        signalSent: true,
        honored: false,
        requests: ["https://www.google-analytics.com/collect"],
        cookies: ["_ga"],
        reason: null,
      },
    };
    const entries = diffObservations(snapshot(), after);
    const gpc = entries.find((entry) => entry.subject === "Sec-GPC");
    assert.ok(gpc, "the signal change is reported");
    assert.equal(gpc.before, "honoured");
    assert.equal(gpc.after, "ignored");
    assert.ok(
      regressions(entries).some((entry) => entry.subject === "Sec-GPC"),
      "losing the signal is a regression",
    );
  });

  test("a rule that appeared and one that was fixed are told apart", () => {
    const before = snapshot({
      accessibility: {
        axe: { ran: true, violations: [{ rule: "image-alt" }] },
      },
    });
    const after = snapshot({
      accessibility: { axe: { ran: true, violations: [{ rule: "label" }] } },
    });
    const entries = diffObservations(before, after).sort((a, b) =>
      a.subject.localeCompare(b.subject),
    );
    assert.deepEqual(
      entries.map((entry) => `${entry.kind}:${entry.subject}`),
      ["removed:image-alt", "added:label"],
    );
  });

  test("a score that fell is a regression and one that rose is not", () => {
    const worse = diffObservations(
      snapshot(),
      snapshot({ scorecard: { overall: 61, verdict: "fail" } }),
    );
    assert.ok(regressions(worse).some((entry) => entry.subject === "overall"));

    const better = diffObservations(
      snapshot(),
      snapshot({ scorecard: { overall: 92, verdict: "pass" } }),
    );
    assert.equal(regressions(better).length, 0);
  });

  test("a banner that disappeared is a regression; one that appeared is not", () => {
    const gone = snapshot();
    gone.consent = {
      ...gone.consent,
      bannerDetected: false,
      bannerLibrary: null,
      acceptAllLabel: null,
      rejectAllLabel: null,
      rejectParity: false,
    };
    const disappearing = diffObservations(snapshot(), gone);
    assert.ok(
      regressions(disappearing).some((entry) => entry.subject === "banner"),
    );

    const appearing = diffObservations(gone, snapshot());
    assert.equal(
      regressions(appearing).filter((entry) => entry.subject === "banner")
        .length,
      0,
    );
  });
});
