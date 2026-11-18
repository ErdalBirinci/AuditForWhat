# Testing

The suites run on Node's own runner (`node --import tsx --test`), across four
directories, and they are the reason a rule change is a code change rather than
a console edit.

```bash
npm test                                  # everything
node --import tsx --test src/lib/pdf.test.ts       # one file
node --import tsx --test server/engine/*.test.ts   # one area
```

At the time of writing `npm test` runs 1,055 tests across `server/`, `src/`,
`api/` and `scripts/`. The number is not a target; the coverage below is what it
buys.

## What each layer holds

### `src/` — the browser side, without a browser

Pure functions only, which is why they can be tested at all:

- `lib/pdf.test.ts` — the dossier's geometry: column anchors, wrapped key/value
  rows, row height against measured text, the crawl-path wrap that broke a path
  into a row of its own, the annex and the short instrument line. The PDF is a
  drawing library; these tests hold the arithmetic, not the pixels.
- `lib/jurisdiction.test.ts` and `lib/jurisdictionCorpus.test.ts` — the split
  between an instrument's trigger line and its full reason, held against a
  committed corpus of four real records
  (`lib/fixtures/jurisdiction-reasoning.json`). The corpus exists so the
  shortening is not a one-off script: a change that leaves a restatement tail on
  a row fails here.
- `lib/csv.test.ts`, `lib/compare.test.ts`, `lib/annexFor.test.ts`,
  `lib/scriptJson.test.ts`, `lib/verifyLink.test.ts`, `lib/publicRoute.test.ts`,
  `lib/mpr.test.ts`, `lib/engineAddress.test.ts` — exports, diffs, routes and the
  console's derived token are promised to the outside world (a saved link, a
  printed URL), so they are tested away from rendering.
- `i18n.test.ts`, `landingCounts.test.ts`, `pixelTrailer.test.ts` — every key a
  screen asks for exists, and every number the landing page prints came from the
  function that measured it.

### `server/` — the engine's rules

- `engine/engine.test.ts`, `engine/inspection.test.ts`,
  `engine/extraCoverage.test.ts` — the phases and evaluators against fixtures.
- `engine/jurisdiction.test.ts`, `engine/sectorProfile.test.ts` — the gate and
  the sector questions.
- `engine/calibration.test.ts`, `engine/attestedScore.test.ts`,
  `engine/rule-version.test.ts` — how a score is decided and which rule table
  decided it.
- `engine/ledgerRecord.test.ts`, `engine/consentRequests.test.ts`,
  `engine/leakedKeys.test.ts`, `engine/cookieTable.test.ts`,
  `engine/transport.test.ts` — the chain, the consent probe, the credential
  scan, classification and the transport's refusal rules.
- `security.test.ts` — the request that audited the service's own health
  endpoint before the target guard existed, kept as the regression.
- `proxyGuard.test.ts`, `testkit.ts` — the proxy refusal, and the harness the
  route tests share.
- Route and store tests per feature: `orders`, `credits*`, `deletions`,
  `importExport*`, `buyerAccess`, `share`, `schedules`, `triage`,
  `reportKey`, `restoreNotes`, `multiToken`, `tokenListOnly`, `orderState`,
  `provider`, `accessibilityDocs`, `publicInsights`, `knowledge`, `regression`,
  `backupRestore`, `backupSchedule`, `creditsEviction`, `creditsOrder`,
  `creditsTrimPersistence`, `deliver`, `download`, `evidence`.

### `api/` — the order functions

`checkout.test.ts` covers validation, the two contract approvals, the metadata
that makes an order a single record, and the refusal paths when Stripe is not
configured.

### `scripts/` — the operators' tools

Each script that runs unattended has a test, because it runs where nobody is
watching: `audit-gate`, `live-audit`, `live-alert`, `verify-live`,
`engine-backup`, `engine-restore`, `engine-rollback`,
`engine-deploy-workflow`, `engine-deploy-install`, `schedule-watchdog`,
`schedule-watchdog-age`, `watchdog-workflow`, `credit-ledger-watch`,
`attest-standing`, `legal-pages`, `pay-consents`.

The workflow tests are the interesting ones: they read the YAML and hold it to
what the script needs — the operator token is derived before the audit step, the
floor comes from the variable with the documented default, the rollback runs
after the live check and not instead of it.

## The guards that are not unit tests

| Guard | Command | What it refuses |
| --- | --- | --- |
| Public bundle | `node scripts/check-public-bundle.mjs dist` | source maps, TypeScript, `.env` files, anything under `server/`, a secret-shaped string, a file that should not be public |
| Browser smoke | `node scripts/smoke-site.mjs dist` | a bundle that loads but does not render — written after an outage every other check missed |
| Claims mutation | `node scripts/check-smoke-claims.mjs` | a smoke claim that can no longer fail: each is broken on purpose and the run must catch it |
| Sample freeze | `npm run sample` | a rule change that silently changes the frozen demo record |
| Seal | `npm run verify -- <file.json>` | a chain that does not replay, or a seal that does not verify under the key |
| Docs coverage | `npm test` → `scripts/docs.test.ts` | a workflow, setting or document that nobody wrote down |

## What a change needs

| Change | Add or update |
| --- | --- |
| A control, an evaluator, a threshold | The engine test that covers the fixture, and `build-sample` if the frozen demo record moves |
| A rule the narrative prints | The engine test, plus the corpus fixture if the reason text changes shape |
| A UI string | `src/i18n.ts` and `src/i18n.test.ts` |
| An export shape | The relevant `src/lib/*.test.ts`; the PDF's structure is asserted, not eyeballed |
| A route | The route test in `server/`, and `docs/API.md` |
| A workflow | Its own `scripts/*-workflow.test.ts` and `docs/WORKFLOWS.md` |
| A setting | `.env.example`, `docs/CONFIGURATION.md` |

## What the suites do not do

- No browser automation beyond the smoke run: clicking through the report is a
  human check, and a UI change that was compiled but not opened is unverified.
- The PDF is not rendered to an image in tests; the geometry and the text
  content are asserted, so a layout regression that keeps the arithmetic can
  still be visible only to a reader.
- Nothing in `npm test` reaches the network. The live checks are separate
  commands (`verify:live`, `audit:live`) precisely because they depend on a
  deployment and on somebody else's site.
