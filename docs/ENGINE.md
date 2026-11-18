# The engine

Everything in this document happens inside `server/engine/` and `server/util/`,
inside the process that owns the audit. The browser receives a record; it never
produces one.

## The phase machine

`PHASE_ORDER` in `server/engine/orchestrator.ts` is the spine. Each phase emits
`phase` and `progress` events as it runs, appends what it measured to the
ledger, and hands its observations to the next one.

| Phase | Does | Produces |
| --- | --- | --- |
| `resolve` | Resolves the target: DNS, IP, ASN, operator, hosting country, TLS; refuses non-public addresses | `infrastructure` |
| `robots` | Reads `robots.txt`, parses allow/disallow and the sitemap | `crawl.robots`, the seed queue |
| `headers` | Response headers, HSTS/CSP/frame/referrer/permissions policy, `security.txt` | `headers` |
| `crawl` | BFS over the seed queue, budgeted and template-clustered, with captures | `crawl.pages`, captures, `coverage` |
| `scripts` | Every third-party resource and `Set-Cookie` seen in the delivered bytes | `trackers`, `cookies` |
| `consent` | The interface as served and, where the browser can, as rendered: banner, reject parity, pre-consent tags | `consent` |
| `accessibility` | WCAG 2.1/2.2 markers in markup plus an axe run when a browser exists | `accessibility` |
| `services` | The unauthenticated machine surface (API roots, well-known documents, robots of subpaths) | `serviceSurface` |
| `inspection` | Claim, collection and transport layers; credential material in delivered bytes, masked | `deepInspection`, `secrets` |
| `regulatory` | DDG § 5 disclosure, privacy notice and rights, DSA Art. 25, AI Act Art. 50, sector questions | `impressum`, `transparency`, `darkPatterns`, `aiAct`, `sectorReview` |
| `intelligence` | The deterministic narrative, priority actions gated on the binding set | `dossier` narrative sections |
| `seal` | Chain root, HMAC seal, final scorecard and coverage statement | `ledger`, `seal`, `scorecard`, `limitations` |

Records written before a phase existed carry the field absent rather than
zeroed, and the report renders that as "not measured". `scripts/docs.test.ts`
does not police this, but `server/engine/coverage.test.ts` and the sample
regressions do — a field that an old record cannot have must stay optional.

## Transport

Two transports, one interface (`server/engine/transport.ts`,
`server/util/http.ts`, `server/util/browser.ts`):

1. **Plain HTTP** first, with a browser-shaped request for targets that refuse
   anything else. Redirects are re-checked against the target guard, because a
   public page can redirect to a private one.
2. **A browser already on the host** — Chrome, Edge or Chromium found by
   `browserEnv`/`browserFlags`, nothing downloaded. It exists for managed
   challenges: a JavaScript gate is meant to be passed by running the page's
   own script, and the render returns the post-script DOM.

Three rules in the browser transport were measured, not assumed:

- The profile is **fresh per audit** and shared **within** one audit. A
  `cf_clearance` cookie is bound to the session that minted it; carried across
  runs it goes stale and every navigation loops. Within one audit the clearance
  minted for the landing page carries the subpages.
- A challenge resolves **in place**. Reloading restarts the gate.
- **Two consecutive refusals are rate limiting**, not a gate: the remaining
  pages are recorded unreachable instead of each paying a challenge timeout.

`CRAWL_BROWSER=0`, or a host with no browser, means fetch-only along the whole
run — and the coverage statement, the dossier and `/api/health` say so.

## Jurisdiction, and why exclusion is not innocence

`resolveInfrastructure` produces the facts; `applicability` decides which
instruments bind this service. The gate reads hosting country, TLD, language,
and the conduct-based triggers where they apply (PIPEDA on Canadian activity,
FADP on a Swiss connection, PIPL on PRC-facing services, COPPA only once a
children's surface appears, and so on).

- **Excluding** an instrument records that instrument's own extraterritorial
  trigger in `applicability`. The report and the dossier print it.
- **A declared region** (the operator's own establishment analysis) overrides
  the hosting default; hosting is still recorded as a fact about infrastructure
  (`src/shared/regions.ts` drives the declaration list).
- **The gate is conservative in one direction only**: it never excludes what it
  cannot rule out. CCPA turns on revenue and data-volume thresholds a web page
  cannot reveal, so a non-US service is excluded *with that limitation stated*.

The jurisdiction panel in the UI and the annex in the PDF both print the trigger line
for a cross-reference and keep the full reason behind a disclosure or in the
annex — one implementation, `src/lib/jurisdiction.ts`, shared by both.

## Observations, verdicts, and what is not judged

- `Verdict` is `pass | fail | warn | unknown | na`. `unknown` means "could not
  be measured"; `na` means "outside territorial scope". They are not the same
  finding and never render the same.
- `Severity` is `critical | high | medium | low | info`; confidence is
  `high | medium | low`.
- `unassessed.ts` records the obligations that cannot be seen from outside — the
  Art. 30 record, a DPIA, a transfer impact assessment, NIS 2 risk measures —
  as manual workstreams, never as failures.
- A control whose evaluator had no observation is `unknown`, not `pass`. The
  scorecard counts manual review separately from blocking findings.

## Scoring

`scoring.ts` assesses each framework, then builds the scorecard: an overall
score, a verdict, per-family scores with the count of binding instruments in
each, blocking findings and the manual-review count. `attestedScore.ts` folds
in the operator's standing declarations; `calibration.ts` holds how verdicts
were calibrated, with its own corpus (`calibration-corpus.ts`) so a threshold
change is a test change rather than a feeling.

## The narrative

`intelligence.ts` is a deterministic rule engine, not a model. It writes from
the same observations the controls were scored on, in order of legal exposure,
and never calls out to anything: no key, no network dependency, no path by
which an audit stalls waiting for one. It adds no findings and softens none,
and priority actions are gated on the binding set — an excluded instrument is
never recommended as a priority to a controller it does not bind.

## The evidence chain

```
digest_n = SHA-256(canonical JSON of entry_n)
chain_n  = SHA-256(chain_{n-1} || digest_n)
seal     = HMAC-SHA-256(root, operator key)
```

- The chain verifies from the entries alone. `GET
  /api/audits/:id/evidence/verify` replays it and answers
  `signatureVerified: true | false | null` — verified under this operator's
  key, not verified under it, or no key on this host to check with. The third
  state is not a finding about the dossier.
- `npm run verify -- <file.json> [--key ./data/operator.key]` does the same
  outside the service. Exit codes: `0` chain and seal verify, `1` they do not,
  `2` the file or key could not be read. A run without a key exits `2`, because
  calling an unchecked seal "verified" would be a lie about the only part that
  needs a key.
- `OPERATOR_HMAC_KEY` belongs in the environment, not the image: a rebuild with
  a fresh ephemeral key reports `signatureVerified: false` for dossiers sealed
  before it.
- `reseal.ts` exists for migration: it re-binds stored records to their seal
  after a key move, and `scripts/ledger-migrate.ts` is its command line.

## What leaves the engine

The record (`AuditResult` in `server/types.ts`) carries the crawl, headers,
trackers, cookies, consent, accessibility, dark patterns, AI Act, impressum,
transparency, service surface, deep inspection, secret scan, the framework
assessments, scorecard, ledger, seal, phases, timeline, dossier sections,
limitations and scope register. Most measurement fields are optional, because a
frozen record from before the measurement must read "not measured" rather than
"nothing found".

Three readers, three shapes, all built from that one record:

- **PDF** (`src/lib/pdf.ts`): cover, verdict, jurisdiction, coverage, findings
  by severity, evidence, remediation, the manual annex, and the annex of full
  cross-reference reasons. Print has no disclosure, so the body prints the
  trigger line and the untrimmed reasons appear once, in the annex.
- **JSON**: the record as sealed, for the client's own records and for
  `npm run verify`.
- **CSV** (`src/lib/csv.ts`): one row per control, with `binding`, verdict,
  severity and confidence, written RFC 4180 with a BOM.

Remediation documents (`server/engine/remediation.ts`) are generated per
finding family and are deployable — a policy paragraph, a banner change, a
header configuration — never a restatement of the finding.

## Coverage and its limits

Stated in every dossier, because a tool that overstates its coverage is worse
than one that states its limits:

- The crawl is a bounded sample (`CRAWL_MAX_PAGES`, `CRAWL_MAX_DEPTH`), seeded
  from the sitemap and ordered so statutory pages come first.
- The browser is never driven: nothing is clicked, typed or scrolled, so
  anything that appears only after interaction is inferred from source.
- Contrast and target size need a rendered check; markup alone cannot compute a
  colour.
- Document obligations are invisible from outside and are manual workstreams.
- Territoriality rests on hosting infrastructure: a strong default, not a
  substitute for the controller's own establishment analysis.

An automated audit is evidence, not a legal opinion. Every finding carries the
observation it rests on so a qualified reviewer can confirm or reject it.
