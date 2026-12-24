# Configuration

Every variable this repository reads, what it defaults to, and which process
reads it. `.env.example` is the annotated version of this list; the engine loads
`.env` only when it is started through the npm scripts, which pass
`--env-file-if-exists=.env`. A container gets its environment from the platform
(`docker-compose.yml`, the Cloady production environment, or `docker run -e`),
not from a file inside the image.

Four readers exist: the **engine** (`server/`), the **Vite build**
(`vite.config.ts` / `import.meta.env`), the **order functions** (`api/`, Vercel),
and the **scripts** under `scripts/` that an operator runs by hand.

## The service

| Variable                 | Default                                       | Read by | Meaning                                                                                                           |
| ------------------------ | --------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `HOST`                   | `127.0.0.1`                                   | engine  | Bind address. Anything non-loopback requires `SA_API_TOKEN`                                                       |
| `PORT`                   | `5181`                                        | engine  | Listen port                                                                                                       |
| `SA_API_TOKEN`           | empty                                         | engine  | Operator token for every non-open `/api` route                                                                    |
| `SA_API_TOKENS`          | empty                                         | engine  | Additional operator tokens, comma-separated, admitted on the same footing                                         |
| `SA_ALLOW_INSECURE_BIND` | `0`                                           | engine  | Permit a public bind without a token. Only for an instance reachable by you alone                                 |
| `ALLOWED_ORIGINS`        | `http://127.0.0.1:5180,http://localhost:5180` | engine  | Browser origins allowed to call across origins, comma-separated, no trailing slash. The Pages origin belongs here |
| `SERVE_UI`               | `./dist` if present; `0` disables             | engine  | Serve the built UI from this process as well as the API                                                           |
| `SA_BODY_LIMIT`          | `12mb`                                        | engine  | Largest accepted request body                                                                                     |

## Where state lives

| Variable                  | Default                                  | Meaning                                                                                                                      |
| ------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `DATA_DIR`                | `./data` (`/data` in the container)      | Audits, captures, keys, shares, schedules                                                                                    |
| `SA_PERSIST`              | `1`                                      | `0` keeps everything in memory and writes nothing                                                                            |
| `SA_PERSIST_DIR`          | `<DATA_DIR>/audits`                      | Overrides the audit directory specifically                                                                                   |
| `SA_MAX_AUDITS`           | `500`                                    | Finished audits kept before the oldest is dropped                                                                            |
| `SA_CACHE_AUDITS`         | `8`                                      | Full records held in memory; the rest are read on demand                                                                     |
| `SA_RETENTION_DAYS`       | `0` (keep)                               | Drop records finished longer ago than this, on boot and after each save. The count is reported by `/api/health`              |
| `SA_CLIENT_TOKENS`        | empty                                    | Read-only client tokens as `token:clientId`, comma-separated. Each may read only the audits assigned to its client id        |
| `DIGEST_EMAIL_TO`         | empty                                    | Weekly summary address. Needs `RESEND_API_KEY`; empty disables it                                                            |
| `DIGEST_INTERVAL_HOURS`   | `168`                                    | How often the digest is sent, and the window it covers                                                                       |
| `SA_TRIAGE_DIR`           | beside the store                         | Operator decisions                                                                                                           |
| `SA_DELETIONS_FILE`       | beside the store                         | The deletion trail                                                                                                           |
| `SA_RESTORE_NOTES_DIR`    | beside the store                         | Notes attached to a restored record                                                                                          |
| `SA_ORDER_LANGUAGES_FILE` | beside the store                         | The language a paid order asked for                                                                                          |
| `OPERATOR_HMAC_KEY`       | generated into `<DATA_DIR>/operator.key` | The key the evidence seal is computed under. Set it in the environment to keep signatures verifiable across rebuilds         |
| `TSA_URL`                 | empty                                    | An RFC 3161 authority to timestamp the seal root. Empty means no outbound call; the record then says no anchor was requested |
| `TSA_TIMEOUT_MS`          | `5000`                                   | How long the timestamp request may take before the audit records an unavailable anchor and finishes                          |

## Crawl and capture

| Variable                                         | Default                                                    | Meaning                                                                                                                             |
| ------------------------------------------------ | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `CRAWL_MAX_PAGES`                                | `25`                                                       | Pages the crawl may read                                                                                                            |
| `DEMO_AUDIT_MAX_PAGES`                           | `3`                                                        | Pages the public demo's audit may read                                                                                              |
| `CRAWL_MAX_DEPTH`                                | `3`                                                        | Link depth from the landing page                                                                                                    |
| `CRAWL_TIMEOUT_MS`                               | `12000`                                                    | Per-request timeout                                                                                                                 |
| `CRAWL_CONCURRENCY`                              | `3`                                                        | Parallel requests                                                                                                                   |
| `CRAWL_REQUEST_RETRIES`                          | `3`                                                        | Extra attempts for a page whose connection timed out or failed                                                                      |
| `CRAWL_REQUEST_RETRY_DELAY_MS`                   | `400`                                                      | Base backoff between those retries; doubles each attempt                                                                            |
| `CRAWL_BUDGET_MS`                                | `120000`                                                   | Wall-clock ceiling for the crawl phase; pages left over are reported as uncrawled                                                   |
| `A11Y_SCAN_TIMEOUT_MS`                           | `95000`                                                    | Ceiling for the automated axe-core scan; a scan past it is reported as not measured                                                 |
| `CRAWL_BROWSER`                                  | `1`                                                        | Use a browser already on the host as the transport                                                                                  |
| `BROWSER_PATH`                                   | discovered                                                 | Explicit Chrome/Edge/Chromium binary                                                                                                |
| `BROWSER_TIMEOUT_MS`                             | `25000`                                                    | How long a challenge may take                                                                                                       |
| `BROWSER_MOBILE_WIDTH` · `BROWSER_MOBILE_HEIGHT` | `375` · `812`                                              | The second viewport the consent probe measures the banner in; a decline control that exists only on the desktop layout is a finding |
| `SA_BROWSER_NO_SANDBOX`                          | `0` (`1` where the host cannot provide Chromium's sandbox) | Disable Chromium's sandbox where the host cannot provide it                                                                         |
| `REQUEST_USER_AGENT`                             | browser-shaped                                             | Agent used when a site refuses the first request                                                                                    |
| `CRAWL_EXTRA_HEADERS`                            | empty                                                      | `Header: value` pairs for an authorised audit of a protected target                                                                 |
| `CRAWL_EXTRA_COOKIES`                            | empty                                                      | `name=value` cookies for the same; values never reach the ledger                                                                    |
| `REDACT_CAPTURES`                                | `0`                                                        | Blur personal data out of captures before the bytes are taken; unreadable frames are counted, not ignored                           |
| `SA_ALLOW_PRIVATE_TARGETS`                       | `0`                                                        | Allow loopback, RFC 1918, link-local and metadata targets. Only for a host you own                                                  |

## Geo resolution

| Variable         | Default                           | Meaning                                                                                             |
| ---------------- | --------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GEO_PROVIDERS`  | `ipapi.co,ipwho.is,freeipapi.com` | Where the target's IP and ASN are resolved; `builtin` runs fully offline against the embedded table |
| `GEO_TIMEOUT_MS` | `4000`                            | Per-provider timeout                                                                                |

## Queue and rate limits

| Variable                  | Default | Meaning                                             |
| ------------------------- | ------- | --------------------------------------------------- |
| `AUDIT_CONCURRENCY`       | `2`     | Audits running at once                              |
| `AUDIT_MAX_QUEUED`        | `25`    | Callers allowed to wait                             |
| `RATE_LIMIT_AUDITS`       | `12`    | `POST /api/audits`, per minute, per caller          |
| `RATE_LIMIT_DELIVER`      | `10`    | Mail delivery                                       |
| `RATE_LIMIT_DOWNLOADS`    | `30`    | The download route                                  |
| `RATE_LIMIT_WRITES`       | `60`    | Store-mutating routes                               |
| `RATE_LIMIT_REPORT_READS` | `60`    | Share links and integrity checks                    |
| `RATE_LIMIT_PRECHECK`     | `6`     | The free check                                      |
| `RATE_LIMIT_DEMO_AUDITS`  | `3`     | `POST /api/demo/audits`, per caller per ten minutes |
| `RATE_LIMIT_CHECKOUT`     | `8`     | Checkout                                            |
| `RATE_LIMIT_FUNNEL`       | `120`   | The landing page's counters                         |

`0` disables a limit.

## Documents, mail and alerts

| Variable                | Default | Meaning                                                                                   |
| ----------------------- | ------- | ----------------------------------------------------------------------------------------- |
| `RESEND_API_KEY`        | empty   | Mail key for delivery and order notifications; without it the dossier is exported by hand |
| `ORDER_FROM`            | empty   | Sender address, on a domain the provider has verified                                     |
| `ORDER_INBOX`           | empty   | Where an order and a finished dossier land                                                |
| `ALERT_WEBHOOK_URL`     | empty   | Slack-shaped POST for regressions from scheduled runs                                     |
| `ALERT_TIMEOUT_SECONDS` | `8`     | Webhook timeout                                                                           |
| `A11Y_ORGANISATION`     | empty   | Falls back for records that name no provider                                              |
| `A11Y_CONTACT_EMAIL`    | empty   | Where a reader of a statement complains                                                   |
| `A11Y_ENFORCEMENT_BODY` | empty   | The national body for that jurisdiction; never generated, reported as missing when unset  |
| `SHARE_TTL_DAYS`        | `90`    | Lifetime of a share link; `0` or a non-number falls back to the default                   |

## The order functions (`api/`, Vercel)

| Variable                | Required for      | Meaning                                                                                                                               |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `STRIPE_SECRET_KEY`     | checkout          | `sk_live_…` once live, `sk_test_…` while not. Without it `/api/checkout` answers 500 with a message saying so                         |
| `STRIPE_WEBHOOK_SECRET` | webhook           | Signature secret from the endpoint page. Without it every payload is refused                                                          |
| `ORDER_CODE_SECRET`     | code verification | At least 16 characters; seals the verification code so neither side can forge the other. Rotating it only invalidates codes in flight |
| `SA_ENGINE_ORIGIN`      | order state       | Where the serverless function forwards what it learns, because Vercel has no disk and no scheduler                                    |
| `SITE_BASE`             | checkout          | The sales page origin **including its path**; Stripe returns to an absolute URL that cannot be derived from the request               |

A Vercel deployment also needs `RESEND_API_KEY` and `ORDER_FROM` from the
service block, since `/api/verify` mails the code.

## Build-time values

| Variable              | Default                 | Read by         | Meaning                                                                                          |
| --------------------- | ----------------------- | --------------- | ------------------------------------------------------------------------------------------------ |
| `VITE_BASE`           | `/`                     | Vite            | Mount path the bundle is served from (`/AuditForWhat/` on the project page)                      |
| `VITE_API_BASE`       | empty (same origin)     | Vite            | The engine origin the page calls, including the health probe                                     |
| `VITE_ENGINE_POINTER` | empty                   | Vite            | Public document holding the engine's _current_ origin; preferred over the baked one when present |
| `BUILD_SOURCEMAPS`    | unset                   | Vite            | `1` emits source maps — an opt-in, because `dist/` is published                                  |
| `API_TARGET`          | `http://127.0.0.1:5181` | Vite dev server | Where `/api` is proxied in development                                                           |

`VITE_*` values are baked into the bundle at build time. Changing one requires a
rebuild and a republish; changing `ALLOWED_ORIGINS` requires a restart of the
engine. Both halves are needed before the Pages build can call a deployed
engine, which is the most common way a publish looks live but cannot audit.

## Repository variables and secrets

The GitHub side is documented in [`WORKFLOWS.md`](WORKFLOWS.md): `SITE_REPO`,
`SITE_BASE_PATH`, `ORDER_API_ORIGIN`, `ENGINE_POINTER`, `SITE_ORIGIN`,
`ENGINE_ORIGIN`, `LIVE_AUDIT_MIN_SCORE`, `AUDIT_TARGET_URL`,
`AUDIT_MIN_SCORE`, `AUDIT_FAIL_ON` as variables; `SITE_DEPLOY_KEY`,
`SITE_PUBLISH_TOKEN`, `MPR_PASSPHRASE` as secrets. The live engine deploy
token is not an Actions secret: put it in a local file outside the repository and
name it with `CLOADY_TOKEN_FILE` (or set `CLOADY_TOKEN`) for
`npm run engine:deploy:cloady`.

## Rules that are not variables

- No variable turns the analysis into a model call: the narrative engine has no
  key to configure and no network dependency.
- No variable relaxes the target guard except `SA_ALLOW_PRIVATE_TARGETS`, and
  its error message says so.
- No variable makes `VITE_*` runtime-configurable: the build is static, which is
  why `VITE_ENGINE_POINTER` exists instead of a runtime setting.
