import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALERT_TITLE,
  alertTitle,
  clip,
  issueBody,
  recoveryComment,
  repeatIsQuiet,
  webhookPayload,
  type AlertInput,
} from "./live-alert.js";

/**
 * The alert is the last thing between a red check and a week of silence, and it
 * runs in a workflow nobody watches: a bug here fails quietly in exactly the
 * situation it exists for. So the parts that can be checked without a network
 * are checked here — the shape every webhook expects, the mention that turns an
 * issue into an email, and the truncation that keeps a 400-line log from
 * becoming an unreadable notification.
 */

const failed: AlertInput = {
  state: "failed",
  subject: "Live site or engine check failed",
  details: "FAIL  https://example/legal/\n        answered 404, not 200",
  runUrl: "https://github.com/owner/repo/actions/runs/42",
  mention: "@owner",
};

describe("webhookPayload", () => {
  it("carries the keys Slack, Discord and ntfy each read", () => {
    const payload = webhookPayload(failed);
    for (const key of ["text", "content", "message"]) {
      assert.match(String(payload[key]), /Live site or engine check failed/);
      assert.match(String(payload[key]), /answered 404/);
      assert.match(String(payload[key]), /actions\/runs\/42/);
    }
  });

  it("keeps the structured fields a router might branch on", () => {
    const payload = webhookPayload(failed);
    assert.equal(payload.state, "failed");
    assert.equal(payload.runUrl, failed.runUrl);
  });

  it("still sends something when there is no run to link to", () => {
    const payload = webhookPayload({ ...failed, runUrl: null });
    assert.match(String(payload.text), /answered 404/);
    assert.doesNotMatch(String(payload.text), /undefined/);
  });
});

describe("clip", () => {
  it("leaves short output alone", () => {
    assert.equal(clip("  two lines  "), "two lines");
  });

  it("cuts long output and says so", () => {
    const clipped = clip("x".repeat(7000), 6000);
    assert.equal(clipped.length, 6000 + "\n… (truncated)".length);
    assert.match(clipped, /truncated/);
  });
});

describe("issueBody", () => {
  it("mentions the owner, which is the email path", () => {
    assert.match(issueBody(failed), /@owner/);
  });

  it("quotes the failing lines and links the run", () => {
    const body = issueBody(failed);
    assert.match(body, /```text[\s\S]*answered 404/);
    assert.match(body, /actions\/runs\/42/);
  });

  it("says which state it describes", () => {
    assert.match(issueBody(failed), /State: \*\*failed\*\*/);
    assert.match(
      issueBody({ ...failed, state: "recovered" }),
      /State: \*\*recovered\*\*/,
    );
  });

  it("truncates a log too long to read on a phone", () => {
    const body = issueBody({ ...failed, details: "line\n".repeat(5000) });
    assert.ok(body.length < 8000, `body was ${body.length} characters`);
    assert.match(body, /truncated/);
  });
});

describe("recoveryComment", () => {
  it("names the run that proved it", () => {
    const comment = recoveryComment({ ...failed, state: "recovered" });
    assert.match(comment, /Recovered at/);
    assert.match(comment, /actions\/runs\/42/);
  });

  it("does not print an empty code block when there is nothing to quote", () => {
    const comment = recoveryComment({
      ...failed,
      state: "recovered",
      details: " ",
    });
    assert.doesNotMatch(comment, /```/);
  });
});

describe("repeatIsQuiet", () => {
  it("files a standing fact once, and repeats a repeated outage", () => {
    assert.equal(repeatIsQuiet("failed", true, true), true);
    assert.equal(
      repeatIsQuiet("failed", false, true),
      false,
      "an outage without ALERT_ONCE must keep commenting",
    );
    assert.equal(
      repeatIsQuiet("failed", true, false),
      false,
      "the first sighting is not a repeat",
    );
    assert.equal(
      repeatIsQuiet("recovered", true, true),
      false,
      "a recovery must always close the issue",
    );
  });
});

describe("alertTitle", () => {
  it("scopes the issue to the check that owns it", () => {
    assert.equal(alertTitle("live audit"), `${ALERT_TITLE} (live audit)`);
    assert.notEqual(alertTitle("live audit"), alertTitle("site and engine"));
  });

  it("falls back to the plain title when there is no scope", () => {
    assert.equal(alertTitle(""), ALERT_TITLE);
    assert.equal(alertTitle("   "), ALERT_TITLE);
  });
});

describe("the alert issue", () => {
  it("has one stable title, because that is the dedupe key", () => {
    assert.equal(ALERT_TITLE, "Live deployment check is failing");
  });
});
