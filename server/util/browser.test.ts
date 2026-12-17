import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clientHintsFor,
  cookieParams,
  launchArgs,
  launchOptionsFor,
  realUserAgent,
  renderPage,
} from "./browser.js";
import { NO_SANDBOX_ENV } from "./browserFlags.js";
import { FORBIDDEN_NAMES, browserEnv } from "./browserEnv.js";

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

/**
 * The environment the audit browser is given.
 *
 * This browser renders pages chosen by whoever asks for an audit — anonymous
 * callers included, through the free precheck — so a renderer bug plus the
 * engine's environment is every dossier, the sealing key and the payment
 * account. These tests are what keeps the child on an allow-list.
 */
test("browserEnv", async (t) => {
  /** The shape of the engine's own environment, secrets and all. */
  const engineLike = {
    PATH: "/usr/local/bin:/usr/bin",
    HOME: "/root",
    LANG: "en_US.UTF-8",
    SA_API_TOKEN: "engine-token-value",
    OPERATOR_HMAC_KEY: "sealing-key-value",
    STRIPE_SECRET_KEY: "sk_live_value",
    STRIPE_WEBHOOK_SECRET: "whsec_value",
    RESEND_API_KEY: "re_value",
    ADMIN_PASSPHRASE: "passphrase-value",
  };
  const secrets = Object.values(engineLike).filter((value) =>
    /-value|_value/.test(value),
  );

  await t.test("hands the child only what a browser needs", () => {
    assert.deepEqual(browserEnv(engineLike), {
      PATH: "/usr/local/bin:/usr/bin",
      HOME: "/root",
      LANG: "en_US.UTF-8",
    });
  });

  await t.test("passes no known secret under any spelling", () => {
    const child = browserEnv({
      ...engineLike,
      sa_api_token: "lowercase-engine-token",
      Stripe_Secret_Key: "mixed-case-stripe",
    });
    for (const name of FORBIDDEN_NAMES) {
      assert.equal(child[name], undefined, name);
      assert.equal(child[name.toLowerCase()], undefined, name.toLowerCase());
    }
    const values = Object.values(child);
    for (const secret of secrets) {
      assert.ok(!values.includes(secret), `value of ${secret} leaked`);
    }
    assert.ok(!values.includes("lowercase-engine-token"));
    assert.ok(!values.includes("mixed-case-stripe"));
  });

  await t.test(
    "matches names case-insensitively, as Windows spells them",
    () => {
      assert.deepEqual(
        browserEnv({
          SystemRoot: "C:\\Windows",
          Path: "C:\\bin",
          TEMP: "C:\\tmp",
        }),
        { SystemRoot: "C:\\Windows", Path: "C:\\bin", TEMP: "C:\\tmp" },
      );
    },
  );

  await t.test(
    "drops undefined and empty values instead of passing them on",
    () => {
      assert.deepEqual(
        browserEnv({ PATH: undefined, HOME: "", TMPDIR: "/tmp" }),
        { TMPDIR: "/tmp" },
      );
    },
  );

  await t.test("carries no proxy variable, which can hold credentials", () => {
    const proxy = "http://user:pass@proxy.internal:8080";
    assert.deepEqual(
      browserEnv({ HOME: "/root", HTTPS_PROXY: proxy, https_proxy: proxy }),
      { HOME: "/root" },
    );
  });

  await t.test(
    "nothing secret in this machine's own environment reaches the child",
    () => {
      // The real environment, not a fixture: whatever the developer or CI
      // exported is exactly what a launch on this host would have passed on.
      const planted = "planted-by-the-test";
      process.env.SA_API_TOKEN = planted;
      try {
        const child = browserEnv();
        assert.equal(child.SA_API_TOKEN, undefined);
        for (const [name, value] of Object.entries(child)) {
          assert.ok(
            !/SECRET|TOKEN|PASS|API_KEY|PRIVATE/i.test(name),
            `${name} reached the browser`,
          );
          assert.notEqual(value, planted);
        }
      } finally {
        delete process.env.SA_API_TOKEN;
      }
    },
  );
});

/**
 * The seam itself: the options object puppeteer receives.
 *
 * A test of `browserEnv` alone would keep passing after somebody deleted the
 * `env` line from the launch options, and that deletion is the whole bug.
 */
test("launchOptionsFor", async (t) => {
  await t.test("passes the scrubbed environment on to puppeteer", () => {
    const planted = "planted-by-the-test";
    process.env.SA_API_TOKEN = planted;
    try {
      const options = launchOptionsFor("/usr/bin/chromium", "/tmp/profile");
      assert.equal(options.executablePath, "/usr/bin/chromium");
      assert.equal(options.userDataDir, "/tmp/profile");
      assert.ok(options.args.length > 0);
      assert.equal(options.env.PATH, process.env.PATH);
      assert.equal(options.env.SA_API_TOKEN, undefined);
    } finally {
      delete process.env.SA_API_TOKEN;
    }
  });

  await t.test("keeps the profile and viewport it was asked for", () => {
    const options = launchOptionsFor("/usr/bin/chromium", "/tmp/other");
    assert.equal(options.userDataDir, "/tmp/other");
    assert.ok(options.defaultViewport.width > 0);
    assert.ok(options.protocolTimeout > 0);
  });

  await t.test("gives the child a writable home when the host has none", () => {
    const saved = process.env.HOME;
    delete process.env.HOME;
    try {
      const options = launchOptionsFor("/usr/bin/chromium", "/tmp/profile");
      assert.equal(options.env.HOME, "/tmp/profile");
    } finally {
      if (saved === undefined) delete process.env.HOME;
      else process.env.HOME = saved;
    }
  });

  await t.test("never overrides a home the host did provide", () => {
    const saved = process.env.HOME;
    process.env.HOME = "/home/operator";
    try {
      const options = launchOptionsFor("/usr/bin/chromium", "/tmp/profile");
      assert.equal(options.env.HOME, "/home/operator");
    } finally {
      if (saved === undefined) delete process.env.HOME;
      else process.env.HOME = saved;
    }
  });
});

test("renderPage budget guards", async (t) => {
  await t.test(
    "skips a queued render whose deadline has already passed without touching the browser",
    async () => {
      const events: unknown[] = [];
      const result = await renderPage("https://example.com/", {
        deadlineAt: Date.now() - 1,
        observer: (event) => events.push(event),
      });
      assert.equal(result, null);
      assert.equal(events.length, 0);
    },
  );

  await t.test("skips a render whose signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await renderPage("https://example.com/", {
      signal: controller.signal,
    });
    assert.equal(result, null);
  });
});
