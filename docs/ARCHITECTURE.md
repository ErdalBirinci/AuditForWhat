# Architecture

## The shape of it

```
                        ┌──────────────────────────────┐
  browser ── HTTPS ───▶ │  GitHub Pages (public dist/) │
                        │  /  /demo/  /MPR/  /verify/  │
                        └──────────────┬───────────────┘
                                       │ fetch, CORS-checked
                                       ▼
                        ┌──────────────────────────────┐
                        │  engine  (server/)           │
                        │  express :5181               │
                        │  /api/*  + optional dist/    │
                        └───┬──────────┬───────────┬───┘
                            │          │           │
                   data/ (volume)  network     Resend (mail)
                   audits, keys    target DNS
                            │
                        ┌───▼──────────────────────────┐
                        │  Vercel  (api/)              │
                        │  /api/checkout /api/webhook  │──▶ Stripe
                        └──────────────────────────────┘
```

Four deployments, one codebase:

| Deployment | What runs | What it can do |
| --- | --- | --- |
| GitHub Pages | static files only | render the sales page, the auditor against a frozen sample, the console's UI (which then needs the engine), static legal pages |
| Engine container (Cloady, Docker, or `npm start`) | Node 22 + Chromium | everything: crawl, score, seal, store, mail, schedule, serve the UI if asked |
| Vercel | two serverless functions | create a Stripe Checkout session, verify the webhook, mail the order |
| Actions | CI and operators' scripts | type-check, test, publish, deploy, audit, verify, back up, alert |

The browser never holds a rule table it could be argued out of, and the engine
never trusts a number the browser computed. Exports are the exception that
proves the rule: `src/lib/pdf.ts`, `src/lib/csv.ts` and the remediation
documents are built **in the browser, from the record the engine returned**, so
two exports of one audit cannot disagree and no export re-measures anything.

## An audit, end to end

1. **The page decides what it is.** `src/App.tsx` resolves the public route
   (`resolvePublicRoute`), then probes `<api base>/api/health` once. A refusal,
   a 404 or a non-JSON body all mean "no engine"; the auditor then serves
   `src/sample/` and says so. `/MPR/` additionally gates on the operator
   passphrase, from which `src/lib/mpr.ts` derives the same token the engine
   expects (`npm run token:derive` prints it).
2. **`POST /api/audits`** with the target, an optional declared region, sector
   and provider. `server/routes.ts` validates, `server/util/target.ts` refuses
   loopback/RFC 1918/link-local/CGNAT/metadata targets, and `server/queue.ts`
   admits the run or answers 429 with the queue depth.
3. **The orchestrator runs twelve phases** in `PHASE_ORDER`
   (`server/engine/orchestrator.ts`) and streams each one as Server-Sent
   Events: `phase`, `progress`, `page`, `log`, `timeline`.
4. **Evidence is appended as it is produced.** `server/engine/ledger.ts` chains
   every entry; pages, captures and documents are written through
   `server/store.ts`.
5. **Scoring** (`server/engine/scoring.ts`) turns observations into control
   verdicts, framework assessments and a scorecard, gated by
   `server/engine/jurisdiction.ts`.
6. **The record is sealed** and streamed as a final `done` event carrying the
   whole `AuditResult`; `store.write` persists `<id>.json` and a small
   `<id>.summary.json` atomically.
7. **The report renders** from that object. The PDF, CSV and remediation
   documents are generated locally from it, and the PDF is warmed while the
   report is on screen so the download happens inside the click that asked for
   it.

## Module ownership

### `server/`

| File | Owns |
| --- | --- |
| `index.ts` | process start-up, express wiring, static `SERVE_UI`, `assertSafeBind`, shutdown |
| `routes.ts` | every `/api` route, SSE stream, download/deliver, share links, triage, schedules, commerce |
| `auth.ts` | operator token comparison, the open-path list, the "arrived through a proxy" refusal |
| `queue.ts` | one bounded queue for manual audits and scheduled re-runs |
| `ratelimit.ts` | per-caller, per-route windows |
| `store.ts` | disk layout, summary cache, retention, deletion trail, captures |
| `config.ts` | environment reading, crawl and time budgets, limits, key location |
| `types.ts` | the domain contract the engine, the routes and the UI share |
| `alerts.ts` | the one webhook shape every alert uses |
| `schedules.ts` | armed re-audits and their interval bookkeeping |
| `credits.ts`, `subscriptions.ts`, `orderState.ts`, `orderLanguages.ts` | the paid path's own state |
| `triage.ts`, `deletions.ts`, `attestations.ts`, `restoreNotes.ts` | operator decisions and their audit trail |
| `importExport.ts` | store export/import, with the checks that make it safe to run |
| `buyerAccess.ts`, `reportKey.ts`, `share.ts` | share links, expiry, buyer sessions |
| `evidence.ts`, `download.ts`, `deliver.ts` | verification, file hand-off, mail |
| `publicInsights.ts`, `cases.ts`, `leads.ts` | the anonymous counters the sales page prints |
| `preReport.ts`, `accessibilityDocs.ts`, `knowledge.ts` | generated documents and the public classification tables |

### `server/engine/`

| File | Owns |
| --- | --- |
| `orchestrator.ts` | the phase machine, event emission, evidence recording |
| `transport.ts`, `crawler.ts` | fetch/patchy-WAF handling, BFS crawl, sitemap seeding, robots parsing |
| `jurisdiction.ts`, `sectorProfile.ts` | geo resolution, the applicability matrix, sector questions |
| `headers.ts`, `trackers.ts`, `cookieTable.ts` | security headers, security.txt, vendor and cookie classification |
| `consent.ts`, `consentProbe.ts`, `darkPatterns.ts` | ePrivacy/Planet49 interface checks, DSA Art. 25 heuristics |
| `a11y.ts`, `axeScan.ts` | WCAG markers and the axe run |
| `aiAct.ts`, `impressum.ts`, `transparency.ts` | AI Act Art. 50 surfaces, DDG § 5 disclosure, privacy notice and rights |
| `inspection.ts`, `serviceSurface.ts`, `leakedKeys.ts` | claim/collection/transport layers, machine surface, credential material found in delivered bytes |
| `frameworks.ts`, `extraFrameworks*.ts`, `extraControls*.ts` | the instrument and control registry |
| `evaluators.ts`, `extraEvaluators.ts`, `unassessed.ts` | observations → verdicts, and what could not be judged |
| `scoring.ts` | framework assessment, scorecard, dossier assembly |
| `intelligence.ts` | the deterministic narrative |
| `ledger.ts`, `reseal.ts`, `rule-version.ts` | chain and seal, re-sealing a migrated store, the rule stamp `/api/health` reports |
| `coverage.ts`, `calibration.ts`, `attestedScore.ts` | what was read, how verdicts were calibrated, operator attestations |

### `src/`

| File | Owns |
| --- | --- |
| `App.tsx` | stage machine (`idle` / `scanning` / `done` / `restoring`), SSE consumption, error surfaces |
| `Landing.tsx`, `landingCounts.ts` | the sales page and the measured counters it prints |
| `components/Report.tsx` | the report: masthead, verdict hero, jurisdiction, findings, evidence, remediation, exports |
| `components/Hud`, `Chrome`, `SectionRail` | the console frame and navigation |
| `components/Evidence*`, `Triage`, `Drift`, `Trends`, `Comparison` | evidence, operator decisions, change sets and history |
| `components/AccessibilityDocs`, `Attestation`, `Share`, `Verify` | generated documents, manual annex, public reads |
| `components/Commerce`, `InvoiceDesk` | credits, subscriptions and invoices in the console |
| `lib/pdf.ts`, `lib/csv.ts`, `lib/annexFor.ts` | exports, all built from the record |
| `lib/jurisdiction.ts` | the one place the short reason and the full reason are separated (`gistOf`, `sentences`, `readJurisdiction`) |
| `lib/engineAddress.ts` | which engine origin to call: pointer document first, baked base second |
| `lib/mpr.ts`, `lib/token.ts` | console gate and token handling |

## State on disk

```
$DATA_DIR/                     DATA_DIR=./data (container: /data)
  audits/
    <id>.json                  the full record, read when a report opens
    <id>.summary.json          the list view's fields, read once at boot
    <id>/<shot>.png            captures, one per page or state
  operator.key                 the HMAC key, generated on first use
  triage/  deletions.json  restore-notes/  order-languages.json
  shares, schedules, credits ledger, deletion trail   (beside the audits)
```

`SA_PERSIST=0` keeps the store in memory and writes nothing. Files are written
atomically — a half-written audit would fail chain verification, which is worse
than a missing one. Retention is `SA_MAX_AUDITS` (default 500) with
`SA_CACHE_AUDITS` (default 8) full records resident; everything else is parsed
on demand. `SA_PERSIST_DIR`, `SA_TRIAGE_DIR`, `SA_DELETIONS_FILE`,
`SA_RESTORE_NOTES_DIR` and `SA_ORDER_LANGUAGES_FILE` relocate the pieces.

## The static build

One Vite build, several HTML inputs (`vite.config.ts`): `index.html` (sales
page), `demo/` (auditor), `MPR/` (console), `legal/`, `verify/`, `compliance/`,
`privacy/`, `accessibility/`, `cookies/`. Pages has no SPA fallback, so each
address needs a real file.

`VITE_BASE` sets the mount path (`/AuditForWhat/` for the project page, `/` for
a user page or a container). `VITE_API_BASE` bakes the engine origin;
`VITE_ENGINE_POINTER` names a small public document with the *current* origin so
a tunnel that changed hostname does not require a republish. Source maps are
opt-in (`BUILD_SOURCEMAPS=1`) because `dist/` is published.

## Degraded modes, stated rather than hidden

| Condition | Behaviour |
| --- | --- |
| No engine reachable | The auditor opens the frozen sample, says no service is attached, and refuses to start an audit with a message naming what is missing |
| No browser on the host | Fetch-only crawl; coverage statement and `/api/health` both say so |
| Target refuses repeatedly | Remaining pages are recorded as unreachable instead of each costing a challenge timeout |
| No `OPERATOR_HMAC_KEY` | A key is generated into `DATA_DIR/operator.key`; dossiers sealed under a previous ephemeral key verify as `signatureVerified: false`, not as "intact" |
| Ledger full | The oldest spend is deleted to make room; the fact is counted and reported by `/api/credits` and watched by a workflow |
| Store over `SA_MAX_AUDITS` | The oldest audit is dropped, and the deletion trail records deliberate deletions only |

## Where to extend

- **A control or an instrument**: `frameworks.ts` plus an evaluator map in
  `evaluators.ts` / `extraEvaluators.ts`; the citation, regulator, penalty and
  territorial trigger are registry fields, not prose.
- **A phase**: add the id to `PhaseId`, to `PHASE_ORDER`, and to whatever the
  sealed-record check requires not to survive — then the timeline, the dossier
  and the evidence chain pick it up.
- **A public route**: `server/routes.ts` plus, if it is meant to be reachable
  without a token, the open-path list in `auth.ts` — and then
  `docs/API.md` and `docs/SECURITY.md`, which `scripts/docs.test.ts` does not
  read for routes but a reviewer will.
- **A setting**: `.env.example`, `server/config.ts`, and
  [`CONFIGURATION.md`](CONFIGURATION.md). The docs test fails if the third one
  is skipped.
