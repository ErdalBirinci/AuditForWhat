# Workflows

Eleven workflows and one composite action live in `.github/`. Each one exists
because something could be green locally and wrong once deployed; the header
comment of every file says which failure it was written after, and this document
is the map across them.

## The current constraint, stated first

On **2026-11-10** the account's Actions billing stopped, so a triggered run
could not start a job. Every scheduled run then died at step 0 and mailed a
failure for a check that never ran. The `schedule:` blocks, the `push:` trigger
on the site workflow and Dependabot's `open-pull-requests-limit` were removed
rather than left to keep mailing; each file says so at the top and the cron is
one commit back in history.

What that means today:

- **Still wired:** `pull_request` (CI, the audit gate, the claims mutation) —
  they will run again the moment a job can start.
- **Manual only:** publishing, deploying, live audit, live verification,
  backup, ledger watch, top ten, watchdog — all through `workflow_dispatch`.
- **Not scheduled:** anything that was on a cron.

Restoring a schedule is `git log -p -- .github/workflows/<file>.yml`, copying the
`on:` block back, and removing the note. `docs/DEPLOYMENT.md` has the rest of
the setup; the repository variables and secrets below are the whole of what the
workflows read.

## Inventory

| File | Workflow name | Trigger today | Jobs | Proves |
| --- | --- | --- | --- | --- |
| `ci.yml` | CI | `pull_request`, `workflow_dispatch` | `check` | The change type-checks, lints, tests, formats, audits dependencies, validates the deployment files, freezes the sample, builds and passes the bundle guard and the browser smoke |
| `audit-gate.yml` | Audit gate | `pull_request`, `workflow_dispatch` | `audit` | The **deployed** surface did not get worse: score floor, blocking finding, or an observation moving the wrong way |
| `claims.yml` | Prove the smoke's claims | `pull_request`, `workflow_dispatch` | `claims` | The smoke run can fail — each claim is broken on purpose and the run must go red for that claim |
| `site.yml` | Publish the public site | `workflow_dispatch` | `publish` | `dist/` is a static bundle that carries nothing private, works in a browser, and lands in the public repository |
| `verify-live.yml` | Verify the live deployment | `workflow_run` (after publish), `workflow_dispatch` | `verify` | The deployed pages answer with their own documents and the engine reports the rule table this commit ships |
| `engine-deploy.yml` | Deploy the engine | `workflow_dispatch` | `deploy` | The image built from this commit is live, and the product still works against it — or it is rolled back |
| `live-audit.yml` | Audit the live engine | `workflow_run` (after deploy), `workflow_dispatch` | `audit` | A real audit of the project's own site end to end: crawl, score, seal, dossier, chain, PDF, download |
| `engine-backup.yml` | Back up the engine's store | `workflow_dispatch` | `backup`, `drill` | A verified copy exists somewhere else, and a store can be rebuilt from it |
| `credit-ledger-watch.yml` | Watch the credit ledger | `workflow_dispatch` | `watch` | The credit ledger's cap has not silently deleted history |
| `global-top10.yml` | Refresh the top ten | `workflow_dispatch` | `refresh` | The landing page's table is measured, not handwritten |
| `watchdog.yml` | Watch the weekly audit | `workflow_dispatch` | `watch` | The scheduled audit actually ran — a missing cron looks like a healthy week |
| `.github/actions/site-audit/action.yml` | — (composite action) | used by `audit-gate.yml` | — | Wraps `scripts/audit-gate.ts` as `uses: ./.github/actions/site-audit` |

All workflows pin every `uses:` to a commit SHA with the release as a trailing
comment, because a tag is a pointer somebody can move.

## CI — `ci.yml`

Steps, in order: `npm ci`; type-check and lint; `npm test`; a Prettier check on
the files the change touches; `npm audit --omit=dev --audit-level=high`; the
engine deployment files validated; `npm run sample` (re-freezes `src/sample/`
from the engine as it stands); `npm run build`; `scripts/check-public-bundle.mjs`;
and `scripts/smoke-site.mjs` against the built bundle in a real browser.

The sample step is what keeps the demo honest: the frozen answers are re-derived
from the current engine on every change, so a rule edit that changes the record
fails here rather than appearing on the published demo.

Reproduce locally:

```bash
npm run lint && npm test && npm run sample && npm run build
node scripts/check-public-bundle.mjs dist
node scripts/smoke-site.mjs dist
```

## Audit gate — `audit-gate.yml`

Runs `scripts/audit-gate.ts` through the composite action, with a baseline kept
in the Actions cache. Fails on a score under `min-score` (default 60), on a
binding control at `fail-on` severity or above (default `critical`), or on any
observation that moved the wrong way since the baseline — a new tracker, a
dropped header, a lost decline parity, a Sec-GPC signal that stopped being
honoured. The first passing run writes the baseline; the report is appended to
the run summary and uploaded whether the gate passed or failed.

By hand:

```bash
node --import tsx scripts/audit-gate.ts https://example.com \
  --min-score 70 --fail-on high --baseline .audit/baseline.json \
  --write-baseline .audit/baseline.json --markdown .audit/report.md
# 0 passed · 1 the gate failed · 2 the audit could not run
```

## Claims — `claims.yml`

Builds the bundle the smoke runs against, then `scripts/check-smoke-claims.mjs`
breaks each claim in turn — in a copy of the smoke script for archive claims,
in the page itself for page claims — and requires the run to fail for that
claim and not for something else. A check that cannot fail is
indistinguishable from one that passes.

## Publish — `site.yml`

`npm ci`; type-check and lint; test; `npm run build:site` with `VITE_BASE` from
`SITE_BASE_PATH`, `VITE_API_BASE` from `ORDER_API_ORIGIN` and
`VITE_ENGINE_POINTER` from `ENGINE_POINTER`; refuse anything that is not a
static bundle; smoke the bundle in a browser; push `dist/` to the public
repository; then smoke the live site once Pages serves the build.

Needs, once:

| Name | Kind | Purpose |
| --- | --- | --- |
| `SITE_DEPLOY_KEY` | secret | SSH key registered as a write deploy key on the public repo (preferred: scoped to one repository) |
| `SITE_PUBLISH_TOKEN` | secret | Alternative: a fine-grained PAT with `Contents: write` on the public repo |
| `SITE_REPO` | variable | The public repository, e.g. `ErdalBirinci/AuditForWhat` |
| `SITE_BASE_PATH` | variable | Where the site is mounted: `/AuditForWhat/` for a project page, `/` for a user page |
| `MPR_PASSPHRASE` | secret | Opens the console for the smoke steps |
| `ORDER_API_ORIGIN` | variable | The deployed order endpoints' origin, baked as `VITE_API_BASE` |
| `ENGINE_POINTER` | variable | The pointer document holding the engine's current origin |

## Deploy the engine — `engine-deploy.yml`

Order matters and is the design: the same checks every pull request gets, then a
queue check (a Fly volume is attached to one machine, so a rolling deploy kills
an audit mid-crawl), a share link minted before the restart and reopened by
`verify:live` after it, then `flyctl deploy --remote-only`, then `verify:live`,
then `audit:live`, then — if either live check is red — a rollback to the image
that was serving before the job started. `scripts/engine-rollback.ts` makes the
two decisions the rollback depends on and is tested.

| Name | Kind | Purpose |
| --- | --- | --- |
| `FLY_API_TOKEN` | secret | App-scoped deploy token: deploys this one app and nothing else |
| `MPR_PASSPHRASE` | secret | Derives the operator token for the live audit |
| `LIVE_AUDIT_MIN_SCORE` | variable | Score floor for the post-deploy audit (default 70) |

## Audit the live engine — `live-audit.yml`

Does what a customer does: starts an audit against the project's own published
site, downloads the dossier, verifies the chain in the runner, asks the host to
verify its own HMAC, renders the PDF with the console's builder, and posts those
bytes back through the download route. It has already caught two failures that
no health check could see.

`min_score` can be passed on dispatch; a value above 100 always fails, which is
how the red path is tested.

## Verify the live deployment — `verify-live.yml`

Reads the public pages and `/api/health` and needs no secret. It proves the
addresses answer with their own documents and that the engine reports the
control-table hash this commit ships — the difference between "CI is green" and
"the engine was deployed". `VERIFY_SHARE_TOKEN` is optional: when set, the check
also reopens that existing share link and fails if the link or its audit is gone.

| Name | Kind | Purpose |
| --- | --- | --- |
| `SITE_ORIGIN` | variable | The published site |
| `ENGINE_ORIGIN` | variable | The engine's origin |
| `VERIFY_SHARE_TOKEN` | environment | Optional share token reopened after a deploy |

## Back up the engine's store — `engine-backup.yml`

`backup` derives the operator token, takes a copy through `npm run
engine:backup` and verifies every record's seal before calling the copy good;
`drill` rebuilds a store from that artefact on a fresh runner. Needs
`MPR_PASSPHRASE` and `ORDER_API_ORIGIN` (the engine to copy).

## Watch the credit ledger — `credit-ledger-watch.yml`

Asks `/api/credits` whether the cap has ever deleted a line, and files one issue
the first time it has — kept open and quiet while the fact holds, closed again
when the ledger is untouched. Delivery is the owner's mention: no SMTP
credential, no third party holding a copy.

## Refresh the top ten — `global-top10.yml`

Re-audits the ten domains, writes the month's snapshot into `data/globalTop10/`
and commits the regenerated module the landing page imports. A run that
measured nothing writes nothing and fails. `month` is an optional dispatch input
(`YYYY-MM`).

## Watch the weekly audit — `watchdog.yml`

Asks GitHub whether `live-audit.yml` produced a scheduled run within the window
(default 8 days), through the same alarm path as the other checks but under its
own scope, so closing one issue cannot close the other. Dispatch inputs:
`workflow` (default `live-audit.yml`) and `window_days`.

## What every alert has in common

`scripts/live-alert.ts` is the one path: open an issue on the first red, keep it
open while the condition holds, close it when the check passes again. The issue
body carries the failing command's own output, because the report of a failing
run is the one somebody opens. No service to sign up for, and no credential
beyond the runner's own `GITHUB_TOKEN`.

## Adding a workflow

Follow the shape the others use: a header comment that names the failure it was
written after, a `concurrency` group that prevents two runs of the same check,
least-privilege `permissions`, actions pinned to SHAs, and no secret that is not
listed in the table above. Then add it to this document — `scripts/docs.test.ts`
fails if a workflow file or its `name:` is missing here.
