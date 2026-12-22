# AuditForWhat, documented

This is the map. It exists so that a question about the system has one place to
land in, rather than being answered half from `README.md`, half from a code
comment and half from whoever deployed last.

The top-level [`README.md`](../README.md) is the product description and the
public argument — what is assessed, what the API promises, why the evidence
chain is shaped the way it is. The documents below are the operating manual:
what runs where, what each module does, how a record is produced, how the
deployment is kept honest, and which check fails when it stops being.

## What the system is

One audit engine, four ways to reach it.

| Surface | Code | Served by | Can it audit? |
| --- | --- | --- | --- |
| Sales page at `/` | `src/Landing.tsx`, `index.html`, `legal/` | GitHub Pages from the public `dist/` mirror | No — it posts the order form and reads counters |
| Auditor at `/demo/` | `src/App.tsx`, `src/components/` | The same static build | No server is attached; it opens the frozen sample in `src/sample/` and says so |
| Operator console at `/MPR/` | `src/App.tsx` behind `src/lib/mpr.ts`, `MPR/index.html` | The same static build | Yes, by calling the engine — the passphrase derives the operator token in the browser |
| The engine | `server/`, `server/engine/` | Cloady (`https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io`), Docker, or `npm start` on loopback | Yes — this is the only place a crawl, a score or a seal is produced |
| The order functions | `api/checkout.ts`, `api/webhook.ts` | Vercel (serverless) | No — Stripe session and order mail only |

Nothing in `dist/` can audit. That is the load-bearing design decision: the
rule tables, the crawler, the audit store, the ledger and the order state all
live on the engine, and the published bundle only knows how to ask it.

## Read this for that

| Document | Answers | Read it when |
| --- | --- | --- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | What the processes are, how an audit flows end to end, where state lives, which module owns what | Before changing a subsystem, or when a request behaves differently in dev, in the container and on Pages |
| [`ENGINE.md`](ENGINE.md) | The twelve phases, the transport's rules, the jurisdiction gate, scoring, the hash chain and seal, narrative and remediation | Changing a rule, a control, a phase or an evidence field |
| [`API.md`](API.md) | Every route, which are open, the SSE event stream, error shapes, rate limits | Building against the engine, or debugging a 401/429 |
| [`CONFIGURATION.md`](CONFIGURATION.md) | Every environment variable, its default, and the process that reads it | Deploying anywhere, or wondering why a setting had no effect |
| [`WORKFLOWS.md`](WORKFLOWS.md) | The eleven GitHub Actions workflows, the composite audit action, the variables and secrets they need, what each one proves, and the current billing-constrained state | Touching `.github/`, publishing, deploying, or asking "why did CI not run?" |
| [`TESTING.md`](TESTING.md) | The suites, what they hold, the bundle guard, the smoke run and the mutation run that proves the smoke can fail | Before a release, or when deciding whether a change needs a new test |
| [`OPERATIONS.md`](OPERATIONS.md) | Runbook: publish, deploy, roll back, back up, restore, rotate, triage an alert | Something is live and something needs doing to it |
| [`SECURITY.md`](SECURITY.md) | The auth model, SSRF and CORS guards, secret handling, evidence sealing, share links, deletion | Reviewing exposure, or handling a report about it |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | The long-form setup: two repositories, Pages from `gh-pages`, the deploy key, the Cloady engine, the self-hosted option, the tunnel, backups | First-time setup of the public site or the engine |

## Five minutes locally

```bash
npm install
npm run dev:server      # engine on http://127.0.0.1:5181
npm run dev             # UI on http://127.0.0.1:5180, /api proxied to 5181
```

No `.env` is required: the engine binds loopback, generates an operator key in
`data/`, and audits public sites. `SA_API_TOKEN` becomes mandatory the moment
the bind is not loopback — see [`SECURITY.md`](SECURITY.md).

Checks:

```bash
npm run lint            # tsc on both projects, eslint --max-warnings 0, prettier --check
npm test                # node:test across server/, src/, api/, scripts/
npm run build           # production bundle + the public-bundle guard
npm run verify -- <dossier.json>   # recompute the chain and check the seal
```

## The repository at a glance

```
server/                 the engine and its HTTP surface
  index.ts              express app, static UI, start-up assertions
  routes.ts             every /api route
  auth.ts               operator token, the open-path list, proxy refusal
  queue.ts              bounded audit queue shared by every entry point
  store.ts              summary-on-disk audit store
  config.ts             environment reading, budgets, limits
  types.ts              the domain contract shared with the browser
  engine/               phases, rules, evaluators, scoring, ledger
  util/                 HTTP client, target guard, browser transport, captures
src/                    the React application (landing, auditor, console)
  App.tsx               audit lifecycle, SSE consumption, stage machine
  Landing.tsx           the sales page
  components/           report, findings, evidence, remediation, commerce
  lib/                  PDF, CSV, jurisdiction rendering, routes, tokens
  sample/               a frozen record so the static build has something to show
api/                    the two serverless order endpoints (Vercel)
scripts/                runnable checks and operators' tools
.github/                CI, publish, deploy, alerts, the audit gate action
docs/                   this set
legal/ privacy/ accessibility/ cookies/ compliance/ verify/   static shells
```

## Vocabulary

| Term | Means |
| --- | --- |
| **Instrument** (framework) | A law, regulation or standard the engine can assess — GDPR, ePrivacy, EAA, DSA, AI Act, NIS 2, CRA, UCPD, DDG, CCPA, UK GDPR, PECR, LGPD, PIPEDA, FADP, APPI and the rest of the registry in `server/engine/frameworks.ts` |
| **Binding** | The instrument's trigger reaches this service under the territoriality gate. Excluded is not the same as inapplicable — each exclusion records its own extraterritorial trigger |
| **Control** | One assessable obligation inside a framework, with an id, an article and an evaluator |
| **Observation** | A measured fact: a header, a cookie, a tracker, a consent interface state, an axe result, a captured page |
| **Verdict** | `pass`, `fail`, `warn`, `unknown` (could not be measured) or `na` (outside territorial scope) |
| **Finding** | A control's verdict plus severity, confidence and the evidence it rests on |
| **Dossier** | The PDF a client files: narrative, scorecard, jurisdiction, findings, evidence, annexes |
| **Ledger** | The append-only hash chain over every recorded observation |
| **Seal** | HMAC-SHA-256 over the chain root, under the operator's key |
| **Sample** | The record in `src/sample/` that the static site serves when no engine answers |

## Keeping these documents true

`scripts/docs.test.ts` runs with `npm test` and holds four things:

1. every workflow file in `.github/workflows/` is named in
   [`WORKFLOWS.md`](WORKFLOWS.md), together with its `name:`;
2. every variable in `.env.example` appears in
   [`CONFIGURATION.md`](CONFIGURATION.md);
3. every document in this directory is linked from this index;
4. every relative link between documents resolves to a file that exists.

A new workflow, a new setting or a new document that nobody wrote down fails
the test rather than growing into a gap.
