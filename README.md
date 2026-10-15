# Codeforwhat Sovereign Auditor

A regulatory compliance and web-telemetry platform for data protection officers, cybersecurity auditors and legal teams. Point it at a public target; it crawls the site, resolves where it is actually hosted, and assesses it against the instruments that bind that controller - producing a tamper-evident evidence trail and a set of remediation documents you can deploy.

**Live site:** https://erdalbirinci.github.io/Codeforwhat-Audit/ — the sales page. Its [live demo](https://erdalbirinci.github.io/Codeforwhat-Audit/demo/?audit=audit_b168f9a4-d84c-4c33-a663-7a41635eaafd) is a static build carrying a recorded audit of `example.com`: it browses, verifies its evidence chain and exports the dossier, but it does not crawl, because a static host runs no server. [How that works](#preview-deployment).

```bash
cp .env.example .env      # optional; all defaults work
npm install
npm run dev:server        # API on :5181
npm run dev               # UI on :5180
```

---

## What it assesses

**EU.** GDPR (Reg. (EU) 2016/679), ePrivacy (Dir. 2002/58/EC as construed in C-673/17, *Planet49*), European Accessibility Act (Dir. (EU) 2019/882 with EN 301 549 and WCAG 2.1 AA), Digital Services Act (Reg. (EU) 2022/2065, Art. 25 dark patterns), EU AI Act (Reg. (EU) 2024/1689, Art. 50), NIS 2 (Dir. (EU) 2022/2555), the Cyber Resilience Act (Reg. (EU) 2024/2847, vulnerability handling and support periods), the Unfair Commercial Practices Directive (Dir. 2005/29/EC, Arts. 5-8 and the Annex I blacklist), and German DDG § 5 (Impressum).

**Global.** CCPA/CPRA, ADA Title III, FTC Act § 5, UK GDPR, PECR, LGPD, an APAC baseline (Singapore PDPA, Thailand PDPA, Indonesia PDP Law, Japan APPI), and the national instruments: PIPEDA (Canada), the revised FADP (Switzerland), the Privacy Act 1988 with the Australian Privacy Principles (Australia), POPIA (South Africa), PIPL (China), plus the US state consumer privacy acts (VCDPA, CPA, CTDPA, UCPA), COPPA and the Video Privacy Protection Act.

## Sovereign territoriality

The auditor resolves the target's IP, ASN, operator and country, then gates every instrument on that jurisdiction. A service hosted in Germany is assessed against the full EU set — from GDPR to the Cyber Resilience Act — and *excludes* CCPA, ADA and FTC Act, but each exclusion records the excluded instrument's own extraterritorial trigger, because a framework nobody tested cannot be reported as inapplicable. The gate reads hosting, TLD and language for the conduct-based statutes too: PIPEDA binds on Canadian activity, the FADP on a Swiss connection, PIPL on PRC-facing services, and COPPA only once a children's surface appears in the crawl.

The gate is deliberately conservative in one direction only: it never excludes an instrument whose trigger it cannot rule out. CCPA turns on revenue and data-volume thresholds that a web page cannot reveal, so a non-US service is marked out of the binding set with that limitation stated, not silently dropped.

## Architecture

```
server/
  config.ts                 environment, bounded crawl and timeout budgets
  types.ts                  the domain contract shared by engine, API and UI
  util/http.ts              resilient HTTP client, DNS, bounded concurrency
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
  i18n.ts                   EN / TR / DE / FR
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

The chain verifies from the entries alone, and `GET /api/audits/:id/evidence/verify` does exactly that. The signature does not — that asymmetry is the point.

---

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/audits` | Run an audit. Returns an SSE stream of phase, timeline and log events. |
| `GET` | `/api/audits` | Session summaries |
| `GET` | `/api/audits/:id` | Full result |
| `GET` | `/api/audits/:id/dossier` | Downloadable dossier JSON |
| `GET` | `/api/audits/:id/evidence/verify` | Recompute and verify the chain |
| `POST` | `/api/remediation/:id` | Generate a remediation document |
| `GET` | `/api/health` | Engine and configuration status |

## Selling an audit

The front page takes a website address and an email, charges €29.99 with all
taxes included, and puts both into the operator's inbox so the audit can be run
by hand and the PDF sent within two hours.

The site is static and hosted on GitHub Pages, so the two things a static host
cannot do — take a payment and raise an order — live in `api/` and deploy
separately to Vercel:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/checkout` | Validate the form and open a Stripe Checkout session. |
| `POST` | `/api/webhook` | Verify Stripe's signature and email the order. |

The address and the report destination are written into the Checkout session's
`metadata`, not carried in a redirect parameter. That is what makes an order a
single record: whoever opens the payment sees the site it was for and the inbox
it goes to, and nothing on the customer's side can edit metadata after the
session is created. The webhook reads those same fields back, so the mail it
raises already contains both.

Configuration is in `.env.example`. Two variables are required before the
endpoint will take money: `STRIPE_SECRET_KEY`, and `SITE_BASE` — Stripe
redirects the customer back to a URL that includes the path the site is served
under, and the Origin header does not carry a path, so it cannot be derived
from the request. The endpoint refuses rather than guessing. `RESEND_API_KEY`
is optional — without it the order still lands in the Stripe dashboard with its
metadata intact and the webhook logs a warning instead of mailing. The webhook
verifies Stripe's signature against the raw request body, which is why
`bodyParser` is disabled for that function: a parsed body can never reproduce
the bytes the signature was computed over.

`VITE_API_BASE` is read by the sales page at build time. Left empty the browser
posts same-origin, which is what the dev server proxies to the audit service;
set it to the deployed API origin for the Pages build. If checkout cannot be
reached the page offers an email link prefilled with what was typed, rather than
a button that goes nowhere.

## No external dependencies to configure

The auditor needs no API key, no account and no outbound integration to produce a complete dossier. Every phase — geolocation, crawling, control scoring, narrative, dossier assembly and sealing — runs locally. The only outbound traffic is the audit itself: the target's pages, its DNS records, and the optional geolocation providers listed in `.env.example` (which can be set to `builtin` to run fully offline against the embedded jurisdiction table).

## Running an audit responsibly

The crawler issues a bounded number of requests, respects `robots.txt` beyond the landing page, and degrades rather than failing when a WAF answers. It sends no payload to the target: forms are not submitted, nothing is signed into, and no input is ever typed. When the plain fetch is refused it re-reads the page in a browser already on the host, which does run the target's own JavaScript in that browser — exactly as any visitor's visit does — because that is the only way past a JavaScript gate. The landing page is always inspected: a public audit of a public page serves a legitimate regulatory purpose, and a robots rule that blocks the homepage is itself a finding worth reporting.

---

## What this audit cannot see

Stated in full in every dossier, because a tool that overstates its coverage is worse than one that states its limits:

- It reads served HTML, response headers and DNS, and re-reads refused pages in a local browser, so their markup is post-script. But the browser is never driven — nothing is clicked, typed or scrolled — so anything that appears only after interaction is inferred from source, not observed. With no browser on the host it is fetch-only throughout.
- Contrast and target size need a rendered check; the markup alone cannot compute a colour.
- Document obligations — the Art. 30 record, the DPIA, the transfer impact assessment, NIS 2 risk measures — are invisible from outside and are reported as manual workstream items, never as failures.
- Territoriality rests on hosting infrastructure. It is a strong default, not a substitute for the controller's own establishment analysis.

**An automated audit is evidence, not a legal opinion.** Every finding carries the observation it rests on, so a qualified reviewer can confirm or reject it.

## Development

```bash
npm run lint        # strict TypeScript, both projects
npm test            # engine unit tests
npm run build       # production bundle
npm start           # run the API without a build step
npm run sample      # re-freeze src/sample/ from this server's own code
```

## Preview deployment

The link at the top is this repository built by `.github/workflows/pages.yml`
and served by GitHub Pages, which runs no process: there is no `health` to
answer, no audit to run, no ledger to verify against.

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

The base path comes from `VITE_BASE`, set by the workflow from the repository
name, so renaming or forking the repository needs no code change.
