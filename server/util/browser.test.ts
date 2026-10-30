import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clientHintsFor,
  cookieParams,
  launchArgs,
  realUserAgent,
} from "./browser.js";
import { NO_SANDBOX_ENV } from "./browserFlags.js";

/**
 * The HeadlessChrome token: the one string in a user agent that no real
 * visitor carries, and the single most decisive signal a managed challenge
 * scores against.
 */
test("realUserAgent", async (t) => {
  await t.test("replaces the headless token and keeps everything else", () => {
    assert.equal(
      realUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/155.0.0.0 Safari/537.36",
      ),
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36",
    );
  });

  await t.test("leaves an ordinary agent untouched", () => {
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36";
    assert.equal(realUserAgent(ua), ua);
  });
});

/**
 * The launch flags: one of them is the difference between a browser an edge
 * accepts and one it scores as a bot on sight.
 */
test("launchArgs", async (t) => {
  await t.test("disables the AutomationControlled blink feature", () => {
    assert.ok(
      launchArgs(1440, 900).includes(
        "--disable-blink-features=AutomationControlled",
      ),
    );
  });

  await t.test("sizes the window to the configured viewport", () => {
    assert.ok(launchArgs(1280, 720).includes("--window-size=1280,720"));
  });

  await t.test(
    "keeps the sandbox on — this browser loads hostile pages",
    () => {
      assert.ok(
        !launchArgs(1440, 900).some((arg) => arg.includes("no-sandbox")),
      );
    },
  );

  /*
   * /dev/shm is 64 MB wherever it has not been raised, and compose is the only
   * place that can raise it. A renderer that fills it crashes the tab, and the
   * crawl records an empty page as a target that refused to render.
   */
  await t.test("sends shared memory to disk, not to a 64 MB /dev/shm", () => {
    assert.ok(launchArgs(1440, 900).includes("--disable-dev-shm-usage"));
  });

  await t.test(
    "drops the sandbox only on a host that says its runtime blocks it",
    () => {
      const before = process.env[NO_SANDBOX_ENV];
      try {
        process.env[NO_SANDBOX_ENV] = "1";
        assert.ok(
          launchArgs(1440, 900).includes("--no-sandbox"),
          "a runtime without the capabilities Chromium's sandbox needs fails to launch at all",
        );

        // The off spellings, one of them, because a `.env` says `0` and a
        // shell says `false` and both mean the sandbox stays on.
        process.env[NO_SANDBOX_ENV] = "0";
        assert.ok(!launchArgs(1440, 900).includes("--no-sandbox"));
      } finally {
        if (before === undefined) delete process.env[NO_SANDBOX_ENV];
        else process.env[NO_SANDBOX_ENV] = before;
      }
    },
  );
});

/**
 * Client hints: they exist to agree with the user agent they accompany, and
 * a disagreement is read by the edge as a client that cannot keep its own
 * story straight.
 */
test("clientHintsFor", async (t) => {
  const chrome131 =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  await t.test(
    "derives the major and full version from the agent it is given",
    () => {
      const hints = clientHintsFor(chrome131);
      assert.equal(hints.fullVersion, "131.0.0.0");
      assert.deepEqual(
        hints.brands.map((b) => b.version),
        ["131", "131"],
      );
    },
  );

  await t.test("names Google Chrome for a Chrome agent", () => {
    const hints = clientHintsFor(chrome131);
    assert.ok(hints.brands.some((b) => b.brand === "Google Chrome"));
    assert.ok(!hints.brands.some((b) => b.brand === "Microsoft Edge"));
  });

  await t.test("names Microsoft Edge for an Edg agent", () => {
    const hints = clientHintsFor(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    );
    assert.ok(hints.brands.some((b) => b.brand === "Microsoft Edge"));
  });

  await t.test("maps the platform out of the agent", () => {
    assert.equal(clientHintsFor(chrome131).platform, "Windows");
    assert.equal(
      clientHintsFor(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      ).platform,
      "macOS",
    );
    assert.equal(
      clientHintsFor(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      ).platform,
      "Linux",
    );
  });

  await t.test("flags a mobile agent as mobile", () => {
    const hints = clientHintsFor(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    );
    assert.equal(hints.mobile, true);
    assert.equal(clientHintsFor(chrome131).mobile, false);
  });

  await t.test("never throws on an agent with no recognisable version", () => {
    const hints = clientHintsFor("SomeCustomAgent/2.0");
    assert.equal(hints.brands.length, 2);
    assert.ok(hints.fullVersion.endsWith(".0.0.0"));
  });
});

/**
 * Cookie seeding: the pairs come from CRAWL_EXTRA_COOKIES and from the crawl
 * session, and the one cookie this mechanism exists to carry has `=` padding
 * inside its value.
 */
test("cookieParams", async (t) => {
  await t.test("binds each pair to the url so the browser may set it", () => {
    const params = cookieParams(["a=1", "b=2"], "https://example.com/page");
    assert.deepEqual(params, [
      { name: "a", value: "1", url: "https://example.com/page" },
      { name: "b", value: "2", url: "https://example.com/page" },
    ]);
  });

  await t.test("keeps the value's own = padding intact", () => {
    const [param] = cookieParams(
      ["cf_clearance=abc123==.def456=="],
      "https://example.com/",
    );
    assert.equal(param?.value, "abc123==.def456==");
  });

  await t.test("drops pairs that are not name=value at all", () => {
    assert.deepEqual(
      cookieParams(["", "  ", "novalue", "=emptyname"], "https://example.com/"),
      [],
    );
  });

  await t.test("cuts a raw Set-Cookie string at its attributes", () => {
    const params = cookieParams(
      ["cf_clearance=abc==; path=/; expires=Wed, 21 Oct 2026 07:28:00 GMT"],
      "https://example.com/",
    );
    assert.deepEqual(params, [
      { name: "cf_clearance", value: "abc==", url: "https://example.com/" },
    ]);
  });

  await t.test("an empty list seeds nothing", () => {
    assert.deepEqual(cookieParams([], "https://example.com/"), []);
  });
});
