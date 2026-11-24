# API

The engine is an Express app in `server/routes.ts`. Every route is under
`/api`; everything else the process serves is static (see `SERVE_UI`).

## Who may call it

`SA_API_TOKEN` is the operator token. When it is set, every route below except
those marked **open** requires:

```
Authorization: Bearer <token>
```

`SA_API_TOKENS` (comma-separated) admits additional tokens on the same footing —
the question is whether the caller is an operator, not which operator. The UI
asks once, keeps the token in local storage and sends it on every call. The
console derives the same value from its passphrase (`src/lib/mpr.ts`), which is
why `npm run token:derive` exists.

With no token configured the service still runs for the local single-user case
under two locks: `assertSafeBind` refuses a non-loopback bind, and
`requireOperator` refuses any request a proxy forwarded (`cf-*`,
`X-Forwarded-For`, `X-Real-IP`, `Forwarded`) — a loopback process behind a
tunnel is on the public internet while looking local from inside.

Refusals answer `401` with a JSON body carrying `code: "unauthorized"`; a
public bind without a token is `503` with the reason. Cross-origin callers need
their origin in `ALLOWED_ORIGINS` (comma-separated, no trailing slash) or the
browser discards the reply.

Open paths are enumerated in `server/auth.ts` — `OPEN_PATHS` and
`OPEN_PREFIXES` are the source of truth; the table below is a map of it.

## Sessions and health

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | open | Engine version, rule stamp, queue depth, store size, credit ledger state, browser availability, auth mode |

`/api/health` is the probe the static build makes once on load. A 404, a
non-JSON body or a refused connection all resolve to "no engine" and the
auditor serves `src/sample/`.

## Audits

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/audits` | operator | Run an audit; the response is `text/event-stream` |
| `GET` | `/api/audits` | operator | Session summaries for the console list |
| `GET` | `/api/audits/:id` | operator | The full record |
| `DELETE` | `/api/audits/:id` | operator | Remove one audit, its captures and the decisions about it |
| `GET` | `/api/audits/:id/dossier` | operator | The record as a downloadable dossier JSON |
| `GET` | `/api/audits/:id/evidence/verify` | operator | Replay the chain and check the seal |
| `GET` | `/api/audits/:id/screenshots/:file` | operator | One capture, as evidence |
| `GET` | `/api/audits/:id/changes` | operator | What moved since the previous audit of the same target |
| `GET` | `/api/audits/:id/accessibility/:doc` | operator | `vpat` or `statement`, HTML by default, `?format=md` for markdown |
| `POST` | `/api/audits/:id/recheck` | operator | Re-read the pages this record was built from and report what moved, control by control |
| `GET` | `/api/audits/:id/bundle` | operator | One ZIP: the record, its captures, and a manifest carrying each member's SHA-256 |

### `POST /api/audits`

```jsonc
{
  "url": "example.com",          // host or http(s) URL, required
  "operator": "Acme GmbH",       // optional, free text, 120 chars
  "provider": { "name": "…", "contactEmail": "…", "address": "…" },  // optional, files the accessibility docs
  "region": "DE",                // optional; "auto" or absent means decide from the crawl
  "sector": "ecommerce",         // optional; adds the sector's disclosure questions
  "client": "acme",              // optional; lets that client token read the result
  "credentials": {               // optional; a staging site or a captured session
    "headers": { "Authorization": "Basic …" },
    "cookies": ["session=…"]
  }
}
```

`credentials` are per audit, held in an async context for the run and never
written to the record, the ledger or a log. The parser refuses `Host` and the
connection-level headers, because those change how a request is routed rather
than who is asking; `Authorization` is allowed on purpose.

Validation failures are `400 { "error": "…" }` and name the field. A refused
target (loopback, RFC 1918, link-local, CGNAT, metadata) is a `400` before any
request leaves the host. A full queue is `429` with the depth.

The stream carries one JSON object per `data:` frame:

```ts
{ type: "phase";    phase: PhaseRecord }        // one per phase, updated as it runs
{ type: "progress"; phase: PhaseId; progress: number; note?: string }
{ type: "page";     page: CrawlPage }           // per page read
{ type: "log";      level: "info" | "warn" | "error"; message: string; at: string }
{ type: "timeline"; entry: TimelineEntry }
{ type: "done";     result: AuditResult }       // terminal
{ type: "failed";   message: string }           // terminal
```

Exactly one of `done` or `failed` terminates a stream. The UI keeps the stream
open on a `fetch` reader rather than `EventSource`, because the request needs an
`Authorization` header.

## Store operations

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/audits/export` | operator | The whole store as one document |
| `POST` | `/api/audits/import` | operator | Restore that document, with the checks that make it safe |
| `POST` | `/api/backup` | operator | Hand the store to the backup tool |
| `DELETE` | `/api/audits` | operator | Forget every audit, capture, share link, schedule and collected address |
| `GET` | `/api/audits/deleted` | operator | The deletion trail, newest first |
| `GET` | `/api/audits/:id/triage` | operator | The operator's decisions about this audit's findings |
| `PUT` | `/api/audits/:id/triage/:findingId` | operator | Record a decision (`accepted`, `false-positive`, …) |
| `DELETE` | `/api/audits/:id/triage/:findingId` | operator | Withdraw it |

## Sharing and public reads

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/audits/:id/share` | operator | Mint a revocable, expiring read-only link |
| `DELETE` | `/api/audits/:id/share` | operator | Revoke every link for that audit |
| `GET` | `/api/share/:token` | open | The report behind a link |
| `GET` | `/api/share/:token/captures/:file` | open | One capture of a shared dossier, under the link's own token |
| `GET` | `/api/verify/:id` | open | Public integrity check for a dossier id printed on its cover |

Share links expire (`SHARE_TTL_DAYS`, default 90). The token is the secret; it
addresses one dossier and nothing else.

## Client access

A second, narrower credential for the client whose site was audited. Each token
in `SA_CLIENT_TOKENS` is `token:clientId`, and it can read only the records the
operator assigned that id to (`"client": "acme"` on the audit, or inherited on
a re-check). Every handler derives the id from the token and filters by it; an
id in the path is never trusted.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/client/audits` | client token | The summaries assigned to this client |
| `GET` | `/api/client/audits/:id` | client token | One record, if it belongs to this client; 404 otherwise |
| `GET` | `/api/client/audits/:id/dossier` | client token | The same record as a downloadable JSON |

These paths are outside the operator middleware because their caller has no
operator token; the client check is in the handler, and every response is
`cache-control: no-store`.

## Schedules

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/schedules` | operator | Armed re-audits |
| `POST` | `/api/schedules` | operator | Arm one |
| `PATCH` | `/api/schedules/:id` | operator | Pause, resume, change the interval |
| `DELETE` | `/api/schedules/:id` | operator | Disarm |

A scheduled re-run goes through the same queue as a manual audit, and its
regressions — not its fixes — reach `ALERT_WEBHOOK_URL`.

## Documents and delivery

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/remediation/:id` | operator | Generate one remediation document |
| `POST` | `/api/deliver` | operator | Mail the finished dossier to an address |
| `POST` | `/api/download` | open | Hand bytes back to the browser's download manager |
| `GET` | `/api/audits/:id/accessibility/vpat` · `/statement` | operator | The two accessibility documents from this record |

`/api/download` is open because it is posted by a hidden form — a form cannot
set an `Authorization` header — and it only reflects bytes back to the caller:
it reads no stored audit and reaches no network. It is rate-limited.

## Classification tables

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/knowledge` | open | The engine's vendor and cookie tables as JSON |
| `GET` | `/api/knowledge/trackers` · `.csv` | open | Every vendor recognised, with purpose, category, establishment and match patterns |
| `GET` | `/api/knowledge/cookies` · `.csv` | open | The cookie name-to-purpose table `classifyCookie` uses |

Open on purpose: a client diffing these against their own CMP allowlist cannot
do it with a token they do not have, and the tables describe vendors rather than
customers.

## The commercial surface

The sales page is static, so the calls a static page cannot make live here or in
`api/` (Vercel).

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/precheck` | open | The free one-page check |
| `POST` | `/api/precheck/report` | open | That check as a PDF |
| `POST` | `/api/demo/audits` | open | The public demo's audit: the real pipeline, `DEMO_AUDIT_MAX_PAGES` pages, per-caller ceiling |
| `GET` | `/api/stats/distribution` | open | Score distribution for the landing page |
| `GET` | `/api/stats/cases` | open | Anonymised case cards |
| `POST` | `/api/funnel` | open | The page's own counters, no identifier |
| `GET` | `/api/leads` | operator | The addresses the free check collected |
| `GET` | `/api/subscriptions` | operator | Paid monitoring plans |
| `DELETE` | `/api/subscriptions/:id` | operator | Local cancellation |
| `GET` | `/api/credits` | operator | Balances per address, summed from the signed ledger |
| `POST` | `/api/credits/request` | open | Mail a six-digit sign-in code |
| `POST` | `/api/credits/session` | open | Trade that code for an hour-long signed token |
| `GET` | `/api/credits/me` | open | Balance and lines for the address inside the token |
| `POST` | `/api/credits/order` | open | Spend one credit on one named site, with the same approvals checkout asks for |
| `GET` | `/api/orders/language` | operator | The language the newest paid order asked for |
| `POST` | `/api/orders/state` | operator | Order facts forwarded from the serverless webhook |

`/api/credits/*` are open because the caller is a buyer with no operator token;
the mailed code proves the mailbox and the token it returns is the capability.
None of them names an address the caller did not already prove.

The two Vercel functions are separate deployments with their own guards:

| Method | Path (Vercel) | Guard |
| --- | --- | --- |
| `POST` | `/api/checkout` | form validation, the two contract approvals, `ORDER_CODE_SECRET` for the verification code, rate limit |
| `POST` | `/api/webhook` | Stripe signature over the raw body (`bodyParser` disabled), `STRIPE_WEBHOOK_SECRET` |

## Limits

| Setting | Default | Applies to |
| --- | --- | --- |
| `AUDIT_CONCURRENCY` | 2 | audits running at once |
| `AUDIT_MAX_QUEUED` | 25 | callers waiting behind them |
| `RATE_LIMIT_AUDITS` | 12/min | `POST /api/audits` |
| `RATE_LIMIT_DELIVER` | 10/min | `/api/deliver` |
| `RATE_LIMIT_DOWNLOADS` | 30/min | `/api/download` |
| `RATE_LIMIT_WRITES` | 60/min | store-mutating routes |
| `RATE_LIMIT_REPORT_READS` | 60/min | share links and integrity checks |
| `RATE_LIMIT_PRECHECK` | 6/min | `/api/precheck*` |
| `RATE_LIMIT_CHECKOUT` | 8/min | `/api/checkout` |
| `RATE_LIMIT_FUNNEL` | 120/min | `/api/funnel` |
| `SA_BODY_LIMIT` | `12mb` | request bodies |

`0` disables a limit. Rate-limit refusals are `429`; a queue refusal carries the
depth so a caller is told how long the wait is, not just that it is long.

## Errors

Validation and refused targets answer `400 { "error": "…" }` with a sentence a
human can act on — "A target URL is required.", "`…` is not a valid host or
URL.", the region or provider that this engine cannot assess. Unknown ids are
`404`; a revoked or expired share token is `404` rather than a different shape,
because whether a token ever existed is not a fact to leak. Audit failures
inside the stream arrive as `{ "type": "failed", "message": "…" }` and the HTTP
response has already begun, which is why the client treats a stream that ends
without `done` as a failure rather than as an empty result.
