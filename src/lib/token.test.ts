import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  UNAUTHORIZED_EVENT,
  announceUnauthorized,
  isPublicSurface,
} from "./token.js";

/**
 * The operator token prompt listens for `sa:unauthorized`. A shared report or
 * verify page is opened by someone with no operator token, so no request it
 * makes — even a stray operator call — may announce that event and replace
 * the page with a login prompt.
 */
function withWindow(
  pathname: string,
  search: string,
  run: (events: string[]) => void,
) {
  const events: string[] = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: { pathname, search },
      dispatchEvent: (event: Event) => {
        events.push(event.type);
        return true;
      },
    },
  });
  try {
    run(events);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete (globalThis as { window?: unknown }).window;
  }
}

describe("unauthorized announcements on public pages", () => {
  it("stays silent on a direct share link", () => {
    withWindow("/share/abc123", "", (events) => {
      assert.equal(isPublicSurface(), true);
      announceUnauthorized();
      assert.deepEqual(events, []);
    });
  });

  it("stays silent on a share link restored through the 404 fallback", () => {
    withWindow("/demo/", "?p=%2Fshare%2Fabc123", (events) => {
      assert.equal(isPublicSurface(), true);
      announceUnauthorized();
      assert.deepEqual(events, []);
    });
  });

  it("stays silent on the public verify page", () => {
    withWindow("/verify/", "", (events) => {
      assert.equal(isPublicSurface(), true);
      announceUnauthorized();
      assert.deepEqual(events, []);
    });
  });

  it("still tells the operator console when a token is refused", () => {
    withWindow("/MPR/", "", (events) => {
      assert.equal(isPublicSurface(), false);
      announceUnauthorized();
      assert.deepEqual(events, [UNAUTHORIZED_EVENT]);
    });
  });
});
