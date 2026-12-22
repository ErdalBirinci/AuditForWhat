# Operations

What to run, in what order, when something is live. First-time setup —
repositories, the deploy key, Pages, the Cloady engine, the self-hosted option,
the tunnel — is in [`DEPLOYMENT.md`](DEPLOYMENT.md); this is the runbook for
after that.

## The two publishes, and why they are separate

| What | Changes when | Goes live via | Takes |
| --- | --- | --- | --- |
| The public site | `src/`, `index.html`, `legal/` and the other shells | `Publish the public site` workflow, or the local build in the next section | ~1 min build, ~40–50 s for Pages to serve it |
| The engine | `server/`, `server/engine/`, rules, scoring | `npm run engine:deploy:cloady` | minutes, plus a live audit |

A change to `src/lib/pdf.ts` is a site publish. A change to
`server/engine/frameworks.ts` is an engine deploy. A change to both is two
publishes, and the site will be ahead of the engine until the second one
finishes — which is exactly why `verify-live.yml` compares the rule stamp.

## Publishing the site

The live site is served from the public repository's `gh-pages` branch. With
Actions billing off, the working path is local; when billing is restored,
dispatching **Publish the public site** runs the same build and pushes `dist/`
to `gh-pages`, then smokes the live result.

Locally, build with the live engine and pointer values:

```bash
VITE_BASE=/AuditForWhat/ \
VITE_API_BASE=https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io \
VITE_ENGINE_POINTER=https://gist.githubusercontent.com/ErdalBirinci/4dfc63f845cfe3daff6c2a04129dfc6f/raw/engine.json \
  npm run build:site     # build + the public-bundle guard
node scripts/smoke-site.mjs dist
```

then copy `dist/` into a `gh-pages` checkout of
`https://github.com/ErdalBirinci/AuditForWhat.git` (keeping its `.git`), add
`.nojekyll`, commit and push `gh-pages`.

**Windows/Git Bash note.** MSYS rewrites a leading-slash argument into a
Windows path, so `VITE_BASE=/AuditForWhat/` becomes `C:/Program Files/Git/…` and
every asset 404s while the page itself loads. Export the exclusions first:

```bash
export MSYS2_ARG_CONV_EXCL='*' MSYS2_ENV_CONV_EXCL='VITE_BASE' MSYS_NO_PATHCONV=1
```

Verify the publish by asking for the bundle name, not by opening the page:

```bash
curl -s https://erdalbirinci.github.io/AuditForWhat/ | grep -o 'assets/main-[^"]*\.js'
```

If that file answers 200 and contains the change you shipped, the publish took.

## Deploying the engine

The live engine is the Cloady app `erdal-birinci/auditforwhat-engine` in
`production` at
`https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io`. The retired
workflow in `.github/workflows/engine-deploy.yml` is not the live path and must
not be dispatched for live changes.

From the repository root, with the Cloady token in a local file and
`SA_API_TOKEN` in `.env`:

```bash
CLOADY_TOKEN_FILE="$HOME/Desktop/cloady-token.txt" npm run engine:deploy:cloady
npm run verify:live
npm run audit:live -- --min-score 70
```

The Cloady deploy script mints a share link before the restart, waits until the
production deploy reports `live` (about 15–20 minutes; 20-minute default polling
timeout), then runs `verify:live` with that link. A broken share link or a share
store error fails the command. Set `VERIFY_ENGINE_ORIGIN` or `VERIFY_SITE_ORIGIN`
only to check a different origin.

`SA_API_TOKEN`, `OPERATOR_HMAC_KEY` and `ALLOWED_ORIGINS` live in the Cloady
app's production environment — see `DEPLOYMENT.md`.

## Reading health

`GET /api/health` is open and answers with: the engine version and rule stamp,
queue depth and concurrency, store size and cache, credit-ledger size and trim
count, whether a browser was found, and the auth mode. Three readings that
matter:

- **the rule stamp** changing after a deploy is the proof the new table is
  serving; a deploy that "finished" but did not change it deployed nothing;
- **browser: false** means fetch-only — every dossier produced will say so, and
  a challenge-protected target will fail differently;
- **ledger trims > 0** means the credit ledger's cap has deleted history. That
  fact is what `credit-ledger-watch.yml` files an issue about.

## Backup, restore, rollback

| Need | Command |
| --- | --- |
| Take a verified copy | `npm run engine:backup -- --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io --out backups` or dispatch **Back up the engine's store** |
| Prove the copy rebuilds a store | the workflow's `drill` job |
| Restore onto a running engine | `npm run engine:restore -- --bundle <file.json> --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io` |
| Roll back the engine | Redeploy the previous commit with `npm run engine:deploy:cloady` (or use the Cloady dashboard's rollback if offered) |
| Re-bind a migrated store to its seal | `npm run ledger:migrate` |

Backups verify every record's seal before the copy is called good. A restore is
the one operation where losing a record is silent, which is why it has its own
tests: `scripts/engine-restore.test.ts`, `scripts/engine-rollback.test.ts`,
`server/backupRestore.test.ts`.

## Keys and rotation

- `OPERATOR_HMAC_KEY` is the seal key. Rotating it makes every earlier dossier
  report `signatureVerified: false` — which is true, and is the reason it
  belongs in the environment and not in the image. Decide before rotating
  whether the old key should be kept for verification; this engine verifies
  under one key.
- `SA_API_TOKEN` / `SA_API_TOKENS`: adding a token admits it immediately on
  restart; TLS is the transport's business, the token is the gate.
- `MPR_PASSPHRASE` derives the operator token in the console and is also a
  repository secret for the smoke and audit workflows. Rotating one without the
  other breaks the workflows, not the site.
- `ORDER_CODE_SECRET` rotation only invalidates verification codes in flight.
- Stripe keys: `sk_test_…` until the store is live; the webhook secret belongs to
  the endpoint, not the account.

## Verifying a dossier without the engine

`/verify/` asks the running engine. A reader who holds the JSON and no engine —
a client whose deployment was retired, a reviewer who will not fetch a page from
the party being audited — uses `/offline/`: it recomputes the chain, the record
digest and the HMAC in their own browser, uploads nothing, and reports the HMAC
as "not checked" when no key is supplied rather than as valid.

`npm run verify -- dossier.json --key ./data/operator.key` is the same check
from a terminal. When `TSA_URL` produced an RFC 3161 token, the token's
messageImprint is checked against the root locally; the authority's own
signature over the token is checked with `openssl ts -verify` and the record
states which half ran.

## Deletion and data subject requests

`DELETE /api/audits/:id` removes one audit, its captures and the decisions about
it, and writes to the deletion trail (`GET /api/audits/deleted`). `DELETE
/api/audits` forgets every audit, capture, share link, schedule and collected
address. Both are operator routes and both are the console's own buttons; there is no filesystem-only path required, and no restore of a deleted record other
than from a backup taken before it.

`SA_RETENTION_DAYS` is the policy that runs without anybody asking: on boot and
after every save, records finished longer ago than the window are removed with
their captures, and `/api/health` reports the count. Zero keeps a record until
`SA_MAX_AUDITS` evicts it. Set it to the period the operator's own notice
promises — 730 days for the current 24-month retention — because a compliance
product that keeps evidence indefinitely is arguing against itself.

## Triage: a red check means one specific thing

| Failing workflow | It means | First move |
| --- | --- | --- |
| CI | The change does not type-check, test, format, build, or the bundle guard refused it | Read the failing step; the guard names the file it objected to |
| Audit gate | The deployed surface got worse, or fell under the floor | Read `.audit/report.md`: it lists the observations that moved |
| Prove the smoke's claims | The smoke can no longer fail for a claim it makes | Fix the claim or the check; do not widen the claim |
| Publish the public site | The bundle is not static, or the public repo push failed | Rerun after checking the deploy key and `SITE_REPO` |
| Verify the live deployment | Pages serves an older tree, or the engine runs an older rule table | Publish or deploy — this check is the signal that one of them is behind |
| Cloady engine deploy (`engine:deploy:cloady`) | The deploy failed, the share link or share store check failed, or live verification is red | Read which check failed; fix forward or redeploy the previous commit |
| Audit the live engine | The product is broken end to end — crawl, score, seal, dossier, PDF or download | Run `npm run audit:live -- --verbose` against the engine and read the phase that failed |
| Back up the engine's store | The copy did not verify, or the drill could not rebuild a store | Do not delete the previous artefact |
| Watch the credit ledger | The ledger cap has deleted history | File the fact against the buyer who asks; the trim count is the evidence |
| Watch the weekly audit | The scheduled audit did not run in the window | Check whether Actions is running at all before blaming the cron |

Alerts are issues, opened once and closed when the check passes again. The issue
body carries the failing command's output on purpose: it is the artefact the
next reader has.

## When Actions cannot start

Since 2026-11-10 the account's Actions billing is off. A triggered run dies at
step 0, which looks like a workflow bug and is not one. Until it is restored:
publish and deploy by hand with the commands above, and treat every red check
that says "job was not started" as "not run", never as "passed".
`dependabot.yml` is paused for the same reason (`open-pull-requests-limit: 0`);
restore it to 5 when billing is back.
