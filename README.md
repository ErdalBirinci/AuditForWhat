# AuditForWhat

A regulatory compliance and web-telemetry platform for data protection officers, cybersecurity auditors and legal teams. Point it at a public target; it crawls the site, resolves where it is actually hosted, and assesses it against the instruments that bind that controller - producing a tamper-evident evidence trail and a set of remediation documents you can deploy.

**Live site:** https://erdalbirinci.github.io/AuditForWhat/ — the sales page. Its
[live demo](https://erdalbirinci.github.io/AuditForWhat/demo/) is a static build carrying a
recorded audit of `example.com`: it browses, verifies its evidence chain and
exports the dossier, but it does not crawl, because a static host runs no
server. [How that works](#preview-deployment).

**What is public, and what is not.** The public site is published from a
separate repository that receives `dist/` and never a file from `src/` or
`server/`. This repository stays private, and so does everything that makes the
finding: the rule tables, the crawl, the audit store, the ledger, the order
functions. The engine is server-side, so no bundle could carry it — and
`scripts/check-public-bundle.mjs` refuses to publish a bundle that carries
source maps, TypeScript, `.env` files, anything under `server/`, or a
secret-shaped string. [Deployment](docs/DEPLOYMENT.md).

**The system, documented.** The code is only half of it: what runs where, what
each phase records, how the seal is checked, which workflow proves which thing
and what to do when one of them is red are in [docs/](docs/README.md). Start
with the [index](docs/README.md); [architecture](docs/ARCHITECTURE.md),
[the engine](docs/ENGINE.md), [the API](docs/API.md),
[configuration](docs/CONFIGURATION.md), [workflows](docs/WORKFLOWS.md),
[testing](docs/TESTING.md), [operations](docs/OPERATIONS.md) and
[security](docs/SECURITY.md) follow it.

```bash
cp .env.example .env      # optional; all defaults work
npm install
npm run dev:server        # API on :5181
npm run dev               # UI on :5180
```

---

## What it assesses

**EU.** GDPR (Reg. (EU) 2016/679), ePrivacy (Dir. 2002/58/EC as construed in C-673/17, _Planet49_), European Accessibility Act (Dir. (EU) 2019/882 with EN 301 549 and WCAG 2.1 AA), Digital Services Act (Reg. (EU) 2022/2065, Art. 25 dark patterns), EU AI Act (Reg. (EU) 2024/1689, Art. 50), NIS 2 (Dir. (EU) 2022/2555), the Cyber Resilience Act (Reg. (EU) 2024/2847, vulnerability handling and support periods), the Unfair Commercial Practices Directive (Dir. 2005/29/EC, Arts. 5-8 and the Annex I blacklist), and German DDG § 5 (Impressum).

**Global.** CCPA/CPRA, ADA Title III, FTC Act § 5, UK GDPR, PECR, LGPD, an APAC baseline (Singapore PDPA, Thailand PDPA, Indonesia PDP Law, Japan APPI), and the national instruments: PIPEDA (Canada), the revised FADP (Switzerland), the Privacy Act 1988 with the Australian Privacy Principles (Australia), POPIA (South Africa), PIPL (China), plus the US state consumer privacy acts (VCDPA, CPA, CTDPA, UCPA), COPPA and the Video Privacy Protection Act.

## Sovereign territoriality

The auditor resolves the target's IP, ASN, operator and country, then gates every instrument on that jurisdiction. A service hosted in Germany is assessed against the full EU set — from GDPR to the Cyber Resilience Act — and _excludes_ CCPA, ADA and FTC Act, but each exclusion records the excluded instrument's own extraterritorial trigger, because a framework nobody tested cannot be reported as inapplicable. The gate reads hosting, TLD and language for the conduct-based statutes too: PIPEDA binds on Canadian activity, the FADP on a Swiss connection, PIPL on PRC-facing services, and COPPA only once a children's surface appears in the crawl.

The gate is deliberately conservative in one direction only: it never excludes an instrument whose trigger it cannot rule out. CCPA turns on revenue and data-volume thresholds that a web page cannot reveal, so a non-US service is marked out of the binding set with that limitation stated, not silently dropped.

## Architecture

```
server/
  config.ts                 environment, bounded crawl and timeout budgets
  types.ts                  the domain contract shared by engine, API and UI
  auth.ts                   operator token, open paths, the safe-bind rule
  queue.ts                  the bounded audit queue every path shares
  ratelimit.ts              per-caller ceilings for the expensive routes
  store.ts                  summary-on-disk audit store, bounded memory
  util/http.ts              resilient HTTP client, DNS, bounded concurrency
  util/target.ts            refuses loopback, private and metadata targets
  util/browser.ts           browser transport: clears managed challenges, renders post-script DOM
  engine/
    orchestrator.ts         phase machine, event stream, evidence recording
    jurisdiction.ts         geo resolution + the applicability matrix
    crawler.ts              BFS crawler, robots.txt parser
    headers.ts              security headers + RFC 9116 security.txt
    trackers.ts             vendor knowledge base, cookie classification
    consent.ts              ePrivacy / Planet49 consent validation
    a11y.ts                 WCAG 2.1 AA static markers
    darkPatterns.ts         DSA Art. 25 heuristics
    aiAct.ts                AI Act Art. 50 surfaces
    impressum.ts            DDG § 5 disclosure extraction
    transparency.ts         privacy notice and rights analysis
    evaluators.ts           observations → control verdicts + remediation
    frameworks.ts           instrument and control registry
    scoring.ts              framework scoring, scorecard, dossier assembly
    intelligence.ts         deterministic analysis narrative engine
    ledger.ts               SHA-256 evidence chain + HMAC seal
    remediation.ts          deployable document generators
  routes.ts                 SSE audit stream, evidence verification
src/
  App.tsx                   audit lifecycle, live state
  components/               HUD, report, findings, evidence, remediation
  i18n.ts                   the strings every screen asks for
  lib/pdf.ts                jsPDF dossier export
```

### The browser transport

When a page is refused by the plain HTTP fetch, it is re-read in a browser already installed on the host — Chrome, Edge or Chromium, whichever is found; nothing is downloaded. A managed challenge is a JavaScript gate, so running the page's own script is how it is meant to be passed, and the render returns the post-script DOM: injected third-party tags and the consent banner are observed rather than inferred from markup.

Three details are worth stating plainly, because each was measured rather than assumed:

- **A persistent profile is worse than a throwaway one.** A `cf_clearance` cookie is bound to the session that minted it. Carried across runs it goes stale, and once stale the target rejects it on every navigation: the tab sat in an endless challenge loop for the full timeout. With a fresh profile the same target returned 200 in about a second. Within one audit the profile is shared, so a clearance minted for the landing page gets the subpages through; across audits it is dropped.
- **A challenge resolves in place.** Reloading restarts the gate and guarantees it never finishes. The transport waits; that is the whole mechanism.
- **Repeated refusal is rate limiting, not a gate.** After two consecutive refusals the remaining pages are recorded as unreachable instead of each costing a challenge timeout. Continuing to knock costs the audit minutes and makes the limiter stricter.

If no browser is found the audit runs fetch-only and says so in its own coverage statement and in `/api/health`.

### The analysis engine

The narrative layer is a deterministic rule engine, not a model. It writes from the same evidence the controls were scored on, in the same order of legal exposure, and it never calls out to anything: there is no key to configure, no network dependency, and no path by which an audit can stall waiting for one.

Every assertion it makes is traceable to an observation the deterministic engine already produced. It does not add findings, and it does not soften them. Priority actions are gated on the territoriality matrix, so an instrument outside the binding set is never recommended as a priority to a controller it does not bind.

### Cryptographic proof

Each observation is appended to a hash chain: `chain_n = SHA-256(chain_{n-1} || digest_n)`, where each digest commits to the canonical JSON of the entry. The root is then sealed with HMAC-SHA-256 under operator key material that never leaves the server, so an attacker who can rewrite stored entries cannot forge a signature over a root they did not compute.

The chain verifies from the entries alone, and `GET /api/audits/:id/evidence/verify`
does exactly that. The signature needs the key, and the endpoint now holds it to
account instead of describing it: the route answers `signatureVerified: true`,
`false`, or `null` — verified under this operator's key, not verified under it,
or no key on this host to check with. The third state is not a finding about
the dossier, and reporting it as one would accuse an intact record.

The same check runs outside the service, which is what a customer with the
dossier in their hand actually needs:

```bash
npm run verify -- auditforwhat-....pdf.json         # chain + seal
npm run verify -- audit_....json --key ./data/operator.key
```

Exit codes are 0 (chain and seal verify), 1 (they do not) and 2 (the file or
the key could not be read). A run without a key exits 2 rather than 0: the
chain is intact, the seal is unchecked, and a verifier that called that
"verified" would be lying about the only part that needs a key.

A rebuilt container without `OPERATOR_HMAC_KEY` inherits a new key and will
report `signatureVerified: false` for dossiers sealed before the rebuild. That
is why the key belongs in the environment, not in the image.

---

## API

| Method                   | Path                                                | Purpose                                                                                                                                                                |
| ------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`                    | `/api/health`                                       | Engine, queue, store, credit ledger (size, cap and trims) and authentication state. Open.                                                                              |
| `POST`                   | `/api/audits`                                       | Run an audit. Returns an SSE stream of phase, timeline and log events.                                                                                                 |
| `GET`                    | `/api/audits`                                       | Session summaries                                                                                                                                                      |
| `GET`                    | `/api/audits/:id`                                   | Full result                                                                                                                                                            |
| `GET`                    | `/api/audits/:id/dossier`                           | Downloadable dossier JSON                                                                                                                                              |
| `GET`                    | `/api/audits/:id/evidence/verify`                   | Recompute and verify the chain                                                                                                                                         |
| `GET`                    | `/api/audits/:id/screenshots/:file`                 | One capture, as evidence                                                                                                                                               |
| `GET`                    | `/api/share/:token/captures/:file`                  | One capture of a shared dossier, under the link's own token. Open.                                                                                                     |
| `GET`                    | `/api/verify/:id`                                   | Public integrity check for a dossier. Open.                                                                                                                            |
| `POST`                   | `/api/audits/:id/share`                             | Mint a revocable read-only link                                                                                                                                        |
| `DELETE`                 | `/api/audits/:id/share`                             | Revoke every link for that audit                                                                                                                                       |
| `GET`                    | `/api/share/:token`                                 | The report behind a link. Open.                                                                                                                                        |
| `DELETE`                 | `/api/audits`                                       | Forget every stored audit and capture — and with them the schedules that would crawl those targets again, every share link, and the addresses the free check collected |
| `POST`                   | `/api/remediation/:id`                              | Generate a remediation document                                                                                                                                        |
| `POST`                   | `/api/deliver`                                      | Mail the finished dossier to an address                                                                                                                                |
| `POST`                   | `/api/download`                                     | Hand a generated file to the browser's download manager. Open (a form cannot send a header).                                                                           |
| `GET`                    | `/api/schedules`                                    | Armed re-audits                                                                                                                                                        |
| `POST`                   | `/api/schedules`                                    | Arm one                                                                                                                                                                |
| `PATCH`                  | `/api/schedules/:id`                                | Pause, resume, change the interval                                                                                                                                     |
| `DELETE`                 | `/api/schedules/:id`                                | Disarm                                                                                                                                                                 |
| `GET`                    | `/api/knowledge`                                    | The engine's vendor and cookie tables, as JSON. Open.                                                                                                                  |
| `GET`                    | `/api/knowledge/trackers` · `.csv`                  | Every vendor the engine recognises, with its purpose, category, establishment country and match patterns. Open.                                                        |
| `GET`                    | `/api/knowledge/cookies` · `.csv`                   | The cookie name-to-purpose table `classifyCookie` uses. Open.                                                                                                          |
| `GET`                    | `/api/audits/:id/changes`                           | What changed since the previous audit of the same target                                                                                                               |
| `GET`                    | `/api/audits/:id/accessibility/vpat` · `/statement` | The Accessibility Conformance Report and the accessibility statement, generated from this audit. `?format=md` for markdown; the default is a printable HTML file.      |
| `DELETE`                 | `/api/audits/:id`                                   | Remove one audit, its captures and the decisions recorded about it                                                                                                     |
| `GET` · `POST`           | `/api/audits/export` · `/api/audits/import`         | The whole store as one file, and back                                                                                                                                  |
| `GET`                    | `/api/audits/deleted`                               | The deletion trail, newest first                                                                                                                                       |
| `GET` · `PUT` · `DELETE` | `/api/audits/:id/triage` · `/:findingId`            | The operator's decisions about this audit's findings                                                                                                                   |
| `POST`                   | `/api/precheck` · `/api/precheck/report`            | The free one-page check the sales page offers, and its PDF. Open and rate-limited.                                                                                     |
| `GET`                    | `/api/stats/distribution` · `/api/stats/cases`      | Score distribution and anonymised case cards. Open.                                                                                                                    |
| `POST`                   | `/api/funnel`                                       | The sales page's own counters, no identifier. Open and rate-limited.                                                                                                   |
| `GET`                    | `/api/leads`                                        | The addresses the free check collected                                                                                                                                 |
| `GET` · `DELETE`         | `/api/subscriptions` · `/:id`                       | Paid monitoring plans, and a local cancellation                                                                                                                        |
| `GET`                    | `/api/credits`                                      | Credit balances per address, summed from the signed ledger, with the newest lines                                                                                      |
| `POST`                   | `/api/credits/request`                              | Mails a six-digit sign-in code to the address a pack was bought with; the same answer whether or not the address has credits                                           |
| `POST`                   | `/api/credits/session`                              | Trades that code for an hour-long signed token naming the address                                                                                                      |
| `GET`                    | `/api/credits/me`                                   | The balance and the lines behind it, for the address inside the token                                                                                                  |
| `POST`                   | `/api/credits/order`                                | Spends one credit on one audit against a named site, with the same approvals the checkout asks for, and mails the work order                                           |
| `GET`                    | `/api/orders/language`                              | The language the newest paid order of a site asked for                                                                                                                 |
| `POST`                   | `/api/orders/state`                                 | Order facts forwarded from a serverless webhook: the language, the credits bought and spent, the subscription                                                          |

### Who may call it

The API is a crawler with a browser attached, running on somebody's network,
holding their client's evidence and able to send mail under their domain. That
is not a public surface.

`SA_API_TOKEN` is the operator token. When it is set, every `/api` route above
except the handful marked _Open_ requires `Authorization: Bearer <token>`; the
browser UI asks for it once, keeps it in local storage and sends it on every
call. The token guards the API and not the interface: a browser loading a page
cannot send a header, so the `dist/` this process can serve is public files and
nothing more — the container deployment answered 401 to its own `index.html`
while the check ran on every path.

When the token is **not** set the service still runs — that is the local
single-user case — under two locks. `assertSafeBind` refuses to listen on
anything but loopback, so a public bind cannot happen by forgetting one
variable, and `requireOperator` refuses any request that a proxy forwarded
(Cloudflare's `cf-*`, `X-Forwarded-For`, `X-Real-IP`, `Forwarded`) because a
loopback-bound process behind `cloudflared tunnel` is on the public internet
while looking perfectly local from the inside. Both refusals are the design: a
warning would be scrolled off the top of the log.

Routes stay open when their whole purpose is to be opened by somebody who is
not the operator: the customer checking a dossier (`/api/verify/:id`),
the person handed a share link, the dossier download (a form POST into a hidden
frame — a form cannot set an Authorization header, and the endpoint only
reflects bytes back to the caller), and the classification tables under
`/api/knowledge`, which describe vendors rather than customers. A table a client
cannot fetch is a table they cannot reconcile against their own CMP, so those
are served as JSON and as CSV, without a token, and without reading a single
audit.

The sales page's own calls are open for the same reason — they are addressed
to a customer, not an operator: the free precheck and its report, the two
counters, the two order endpoints (guarded by Stripe's signature over the raw
body), and the buyer's credit routes (guarded by the six-digit code mailed to
their address, which is what proves the mailbox). The list itself is
`OPEN_PATHS` and `OPEN_PREFIXES` in `server/auth.ts`; [docs/API.md](docs/API.md)
is the map of every route.

Two further routes are additive and worth knowing about: `/api/audits/:id/changes` returns the difference between this audit and the previous one of the same target, and `/api/audits/:id/accessibility/{vpat,statement}` returns the two accessibility documents generated from the record — a VPAT-format conformance table over WCAG 2.2 A/AA and a publishable accessibility statement. Both are operator routes, because both read a customer's audit.

`ALLOWED_ORIGINS` is the browser half of the same question. It used to be
`cors({ origin: true })`, which reflected every caller: any page the operator
had open could read the whole audit store and `DELETE` it. Origins not on the
list get no `Access-Control-Allow-Origin` header, so the browser blocks the
read while the request still appears in the log.

### What it will not crawl

An audit reads public pages. A target that resolves to loopback, RFC 1918,
link-local, CGNAT or a cloud metadata address is refused before the request
leaves the host — at the route, in the orchestrator every path funnels through,
and in the transport, which is the only layer that sees a redirect issued by a
public page. A name that is not public (`localhost`, `*.internal`, `*.local`,
`metadata.google.internal`) is refused without asking DNS.

This is checked, not assumed: before the guard existed, `POST /api/audits` with
`{"url":"http://127.0.0.1:<port>/api/health"}` produced a complete audit of the
service's own health endpoint and a 17 KB PNG of it. `server/security.test.ts`
is that request, kept.

`SA_ALLOW_PRIVATE_TARGETS=1` is the one reason to allow an internal host: the
operator owns it. It is off by default, and the error message says how to turn
it on.

### What it will do at once

Audits go through a queue (`AUDIT_CONCURRENCY`, default 2, and
`AUDIT_MAX_QUEUED`, default 25). A caller past the concurrency limit waits its
turn and is told how many audits are ahead of it; past the queue it gets a 429
with the depth. The scheduler uses the same queue, so an interval firing while
two audits are running queues instead of stacking on top of them.

The store keeps `SA_MAX_AUDITS` finished audits (default 500, previously a hard 25) as `<id>.json` plus a small `<id>.summary.json`, and holds only
`SA_CACHE_AUDITS` full records in memory. The list view reads the summaries; a
report reads its file when it is opened.

## Taking a report away

A record leaves the console in three shapes, because three readers ask for it
differently. The dossier (PDF) is what a client files and forwards; the record
(JSON) is what the engine produced, seals and all; and the findings (CSV) are
what the client's engineer sorts, filters and pastes into a tracker. The table
carries one row per control with its verdict, severity and confidence, plus a
`binding` column, and it is written to RFC 4180 with a byte-order mark so a
spreadsheet opens Turkish and German titles without mojibake. All three are
built from the same record, in the browser: nothing is re-measured on export,
so two exports of one audit cannot disagree.

## What changed since the last time

A verdict diff answers "which controls moved"; it cannot answer "what did the
site start doing". A regression can ship under a green score — a new pixel from a
vendor already failing the same control, a header quietly dropped, a decline
button relabelled — so the engine also diffs the observations themselves:
trackers by name, cookies, the five security headers, the consent interface's
own promises, the Sec-GPC reading and the axe rule set. The result appears on
the report, in `GET /api/audits/:id/changes`, and in the dossier.

`ALERT_WEBHOOK_URL` turns the same diff into a notification, from a requested
audit and from a scheduled re-run alike: the scheduled run is the case the
endpoint exists for, and it used to be that only a manual audit reached it. Only
regressions are sent — a fix is visible in the report, a regression is the reason
a scheduled re-run exists — and a webhook that is down is logged, never allowed
to fail an audit that succeeded. A finding the operator has already marked
`accepted` in the previous audit's triage does not raise its own escalation
again; a score that fell still does.

## Selling an audit

The front page takes a website address and an email, charges €29.99 with all
taxes included, and puts both into the operator's inbox so the audit can be run
by hand and the PDF sent within 24 hours.

The site is static and hosted on GitHub Pages, so the two things a static host
cannot do — take a payment and raise an order — live in `api/` and deploy
separately to Vercel:

| Method | Path            | Purpose                                                                 |
| ------ | --------------- | ----------------------------------------------------------------------- |
| `POST` | `/api/checkout` | Validate the form and the approval, and open a Stripe Checkout session. |
| `POST` | `/api/webhook`  | Verify Stripe's signature and email the order.                          |

The address and the report destination are written into the Checkout session's
`metadata`, not carried in a redirect parameter. That is what makes an order a
single record: whoever opens the payment sees the site it was for and the inbox
it goes to, and nothing on the customer's side can edit metadata after the
session is created. The webhook reads those same fields back, so the mail it
raises already contains both.

Configuration is in `.env.example`. Two variables are needed before the
endpoints will take money. `STRIPE_SECRET_KEY`, and `SITE_BASE` — Stripe
redirects the customer back to a URL that includes the path the site is served
under, and the Origin header does not carry a path, so it cannot be derived
from the request. `RESEND_API_KEY` is optional: without it the order still lands
in the Stripe dashboard with its metadata intact and the webhook logs a warning
instead of mailing.

The same gate is enforced in both places, for the same reason. The report goes
to whatever address the buyer names — it does not have to be on the site's own
domain, and no code is mailed — and the buyer has to tick that they approve the
analysis.
Consent to be written to later is a second, separate box, recorded as
`marketing=yes|no` in the session metadata with the time of the approval beside
it — agreeing to hear about later audits is not a condition of buying one. The
two contract boxes are required: the terms, and the agreement under § 356(5) BGB
that the audit starts at once and that full performance ends the right of
withdrawal. Their timestamps ride in the same metadata.

`legal/` holds the documents those boxes point at: the imprint, the
pre-contractual consumer information, the terms, the withdrawal notice, the
Art. 13 privacy notice, the accessibility statement and the complaints route, in
English at `legal/` and in German at `legal/de/`. Both are static files, because
the one page that must render when the bundle does not is the imprint. Every
bracketed field in them is the operator's own — legal name and postal address, a
VAT identifier or the basis for not having one, the supervisory authority and the
BFSG enforcement body — and each document marks that block with
`data-fill="operator"`. `scripts/legal-pages.test.ts` fails if a section, a
language or that marking disappears. The webhook
verifies Stripe's signature against the raw request body, which is why
`bodyParser` is disabled for that function: a parsed body can never reproduce
the bytes the signature was computed over.

`VITE_API_BASE` is read at build time by both pages: the sales page posts the
checkout there, and the auditor — at `/demo/` or in the console — probes
`<that origin>/api/health` and sends every audit call to it. Left empty both
resolve against the page's own origin, which is what the dev server proxies to
the audit service and what a container serving its own UI already has. Set it to
the deployed engine's origin for the Pages build, and put the Pages origin in
the engine's `ALLOWED_ORIGINS` — a browser will not read a cross-origin reply
without it. If checkout cannot be reached the page offers an email link
prefilled with what was typed, rather than a button that goes nowhere.

`VITE_ENGINE_POINTER` is the second half of that, and it exists because a
build-time address cannot survive an engine behind a quick tunnel: the hostname
changes on every start. It names a small public document holding the engine's
_current_ origin, which the console reads when the page loads and prefers over
the baked one (`src/lib/engineAddress.ts`); `npm run engine:live` rewrites it
after opening the tunnel. Leave it empty and the baked `VITE_API_BASE` is the
only address used — correct for a fixed host, and the reason
`docs/DEPLOYMENT.md` still treats a real host as the deployment.

## No external dependencies to configure

The auditor needs no API key, no account and no outbound integration to produce a complete dossier. Every phase — geolocation, crawling, control scoring, narrative, dossier assembly and sealing — runs locally. The only outbound traffic is the audit itself: the target's pages, its DNS records, and the optional geolocation providers listed in `.env.example` (which can be set to `builtin` to run fully offline against the embedded jurisdiction table).

## Running an audit responsibly

The crawler issues a bounded number of requests, respects `robots.txt` beyond the landing page, seeds its queue from the site's own sitemap so the sample is not just the navigation bar, and degrades rather than failing when a WAF answers. It sends no payload to the target: forms are not submitted, nothing is signed into, and no input is ever typed. When the plain fetch is refused it re-reads the page in a browser already on the host, which does run the target's own JavaScript in that browser — exactly as any visitor's visit does — because that is the only way past a JavaScript gate. The landing page is always inspected: a public audit of a public page serves a legitimate regulatory purpose, and a robots rule that blocks the homepage is itself a finding worth reporting.

---

## What this audit cannot see

Stated in full in every dossier, because a tool that overstates its coverage is worse than one that states its limits:

- It reads served HTML, response headers and DNS, and re-reads refused pages in a local browser, so their markup is post-script. But the browser is never driven — nothing is clicked, typed or scrolled — so anything that appears only after interaction is inferred from source, not observed. With no browser on the host it is fetch-only throughout.
- Contrast and target size need a rendered check; the markup alone cannot compute a colour.
- Document obligations — the Art. 30 record, the DPIA, the transfer impact assessment, NIS 2 risk measures — are invisible from outside and are reported as manual workstream items, never as failures.
- Territoriality rests on hosting infrastructure. It is a strong default, not a substitute for the controller's own establishment analysis.

**An automated audit is evidence, not a legal opinion.** Every finding carries the observation it rests on, so a qualified reviewer can confirm or reject it.

## Gating a pull request

A site can be shipped by a pull request that no test in this repository can see:
the code is unchanged and the deployed surface is not. So the engine runs as a
CI gate of its own (`.github/actions/site-audit`, used by
`.github/workflows/audit-gate.yml`), and it fails the check on two things:

- the overall score is below `min-score` (default 60), or
- a binding control at `fail-on` severity or above is outstanding (default
  `critical`), or
- anything the engine observes moved in the wrong direction since the baseline
  — a tracker that appeared, a header that was dropped, a decline control whose
  parity was lost, a Sec-GPC signal that stopped being honoured.

The third is the useful one and the reason the baseline is a file: a score
threshold alone is a number somebody tunes until the build goes green, while
"this change added a third-party script" is a fact about the change. The first
passing run writes the baseline; every later run compares against the most
recent one from the Actions cache.

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
- uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7
  with: { node-version: 22, cache: npm }
- run: npm ci
- uses: ./.github/actions/site-audit
  with:
    url: https://preview.example.com
    min-score: "70"
    fail-on: high
```

Or by hand, which is the same command the action runs:

```bash
node --import tsx scripts/audit-gate.ts https://example.com \
  --min-score 70 --fail-on high --baseline .audit/baseline.json \
  --write-baseline .audit/baseline.json --markdown .audit/report.md
# exit 0 passed · 1 the gate failed · 2 the audit could not run
```

The report is markdown: score, floor, the outstanding controls by severity and
the change set since the baseline. It is appended to the run summary and
uploaded as an artefact whether the gate passed or failed, because the report of
a failing run is the one somebody opens.

## Deploying it as a service

The container is the whole product: the API and the built UI on one origin, so
there is no CORS allowlist to maintain and the token travels on the same-origin
requests the page already makes.

```bash
cp .env.example .env        # set SA_API_TOKEN
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
docker compose up -d --build
# http://localhost:5181        the auditor
# http://localhost:5181/api/health
```

The image carries Chromium, because the browser transport is what clears a
managed challenge; without it the audit runs fetch-only and every dossier says
so in its own coverage statement. `/data` is a volume: audits, captures, share
links, schedules and the operator key live there. Point `OPERATOR_HMAC_KEY` at
a fixed secret if signatures must stay verifiable across rebuilds.

The service refuses to start on a public interface without `SA_API_TOKEN`.
That is deliberate — an unauthenticated audit API lets anyone crawl from your
network, read every stored audit and send mail under your domain — and
`SA_ALLOW_INSECURE_BIND=1` is the documented way to override it.

One instance per operator. The queue and the store are per process; scaling out
needs a shared store and queue first, which is a different design, not a flag.

## Development

```bash
npm run lint        # strict TypeScript, both projects, then ESLint
npm test            # engine, routes, security and UI unit tests
npm run build       # production bundle, checked against the public-bundle guard
npm start           # run the API without a build step
npm run sample      # re-freeze src/sample/ from this server's own code
npm run build:site  # build + refuse anything that must not be public
npm run verify -- <dossier.json>   # recompute the chain and check the HMAC seal
npm run format      # prettier, on the configured style
```

Node 22.9 or newer (see `.nvmrc` and `engines`). CI runs on every pull request:
type-check and lint, tests, a Prettier check on the files the change touches,
`npm audit --omit=dev --audit-level=high`, the sample freeze and the build — so
a dependency advisory or a broken build is a red check rather than the thing
discovered after a deploy.

ESLint runs the two React bug rules (`rules-of-hooks`, `exhaustive-deps`) and
not the plugin's compiler rules: `set-state-in-effect`, `purity` and
`immutability` describe a refactor of six components that has not happened yet.
Naming that as outstanding is more useful than enabling the rules and silencing
them with blanket disables.

## Preview deployment

The link at the top is the `dist/` build, pushed by
`.github/workflows/site.yml` into a public repository that holds nothing else,
and served by GitHub Pages — which runs no process: there is no `health` to
answer, no audit to run, no ledger to verify against.

It is a second repository because GitHub Pages will not publish from a private
one on this account's plan; `docs/DEPLOYMENT.md` records the exact refusal and
the one-line change that removes the split if the account ever moves to Pro or
Team. The build is the same either way, and the bundle guard runs before
either.

The build emits two HTML shells. The sales page takes the base path and the
auditor takes `/demo/`, because Pages serves no SPA fallback — a request for
`/demo/` has to find a file called `demo/index.html`, and without that second
shell the auditor would 404 on the one deployment that matters. Both load the
same entry; the pathname decides which is on screen, and a `?audit=` parameter
opens the report even from a link minted before the split.

The client probes `/api/health` once and branches on what comes back. A 404, a
non-JSON body and a refused connection all resolve the same way — there is no
service — and it then serves `src/sample/` instead of failing. The start screen
says plainly that no audit service is attached and offers the recorded report;
an unknown audit id still raises 404 rather than resolving to the sample; and
starting an audit refuses with a message naming what is missing, rather than a
network error that would send an operator to check a connection they are
already using to read the page. Nothing here is a second implementation: the
report, the five remediation documents and the evidence-verification answer
were produced by this server's own `generate()` and `verifyChain()`, frozen
once and committed.

The dossier export works there because the PDF is built in the browser. Only
the optional server-side download transport is skipped when there is no server
— a POST to a missing endpoint answers with an HTML page saved under the
PDF's filename, which is a file that exists, has the right name, and is not
the dossier.

`npm run sample` regenerates that directory. It reads `data/audits` when the
directory is present and falls back to the committed record when it is not, so
CI re-checks the frozen answers against the engine as it stands — without
needing the audit data, which is gitignored because an audit of somebody's
site is not this repository's to publish.

The base path comes from `VITE_BASE`. The public repository (`AuditForWhat`) is a
_project_ page, mounted at `https://erdalbirinci.github.io/AuditForWhat/` rather
than at the domain root, so the workflow builds with `/AuditForWhat/` from the
repository variable `SITE_BASE_PATH`. A user page sets that variable back to
`/` and nothing else changes.

The operator's console sits one path over at `/MPR/`, behind a passphrase
instead of a link: the sales page never points at it and its shell is marked
`noindex, nofollow`. That is an unlisted door, not a protected one — GitHub
Pages serves files, so anyone who reads the bundle can step around the check.
Nothing about the analysis depends on it: the crawl, the rule tables and the
ledger are on the engine, which refuses every request without `SA_API_TOKEN`.
`docs/DEPLOYMENT.md` has the gate's design and how to rotate the passphrase.
