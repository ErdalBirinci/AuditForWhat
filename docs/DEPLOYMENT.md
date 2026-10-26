# Two surfaces: a public page and a private engine

The product is one repository and two deployments, and the boundary between
them is the point of this document.

|             | Public                                                                                          | Private                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **What**    | The marketing page, and the recorded demo at `/demo/`                                           | The audit API, its rule tables, the audit store, the evidence ledger, the order functions |
| **Where**   | GitHub Pages (`https://erdalbirinci.github.io/codeforwhat/`), from a public repository that holds build output only | A container you control (`docker compose up`), or any host that runs Node                 |
| **Source**  | Nothing. The public repository receives `dist/` and never a file from `src/` or `server/`       | This repository, private                                                                  |
| **Secrets** | None. The publish credential (`SITE_DEPLOY_KEY`) lives in Actions, `SA_API_TOKEN` on the server | `SA_API_TOKEN`, `OPERATOR_HMAC_KEY`, `RESEND_API_KEY`, the order keys                     |

Nothing about the engine ships in the public bundle, because the engine is
server-side: the browser receives a report, never the rules that produced it.
`scripts/check-public-bundle.mjs` is what keeps that true — it runs as part of
`npm run build` and refuses a bundle containing source maps, TypeScript, `.env`
files, anything under `server/`, or a secret-shaped string.

## Why it is two repositories

GitHub Pages will not publish from a private repository on the current plan:

```
$ gh api -X POST repos/ERDAL/Codeforwhat-Audit/pages -f build_type=workflow
{"message":"Your current plan does not support GitHub Pages for this repository.","status":422}
```

Options were: upgrade to Pro/Team (Pages then works from this private
repository), publish the landing page from a host that accepts private
repositories (Cloudflare Pages, Netlify, Vercel), or keep the source private and
publish only the build output to a public repository. This is the third, because
it keeps every source file and every secret in one private place and publishes
nothing that was not already going to a browser.

If the account moves to Pro or Team later, the public repository can be dropped:
enable Pages on this repository with GitHub Actions as the source, and point
`.github/workflows/site.yml`'s publish step at `actions/upload-pages-artifact`
instead of a second clone. Nothing else changes — the guard and the build are
the same either way.

## One-time setup

1. **Create the public site repository** (once):

   ```bash
   gh repo create ErdalBirinci/codeforwhat --public \
     --description "Codeforwhat — website compliance audit"
   ```

   `codeforwhat` is a _project_ page: it is served from
   `https://erdalbirinci.github.io/codeforwhat/`, one level below the domain
   root, so the publish step also needs `SITE_BASE_PATH=/codeforwhat/` (step 3).
   A repository named `<owner>.github.io` is a _user_ page instead — served
   from `https://<owner>.github.io/` with `SITE_BASE_PATH=/` — and nothing else
   differs between the two.

2. **Turn on Pages** in that repository, publishing from the `main` branch at
   `/`:

   ```bash
   gh api -X POST repos/ErdalBirinci/codeforwhat/pages \
     -f 'source[branch]=main' -f 'source[path]=/'
   ```

   The path here is `/` even though the site is served under `/codeforwhat/`:
   the repository holds the bundle at its root, and the prefix comes from the
   repository's own name. Pointing this at `/codeforwhat/` would publish
   nothing — Pages would look for a directory inside the repository that does
   not exist.

3. **Give this repository permission to push there.** Two ways, and the
   deploy key is the one to take. It is scoped to the public repository alone:
   it cannot read this repository, it cannot touch any other, and revoking it
   is deleting one key on one page.

   ```bash
   ssh-keygen -t ed25519 -C "codeforwhat site publisher" \
     -f /tmp/site_deploy -N ""
   gh repo deploy-key add /tmp/site_deploy.pub \
     --repo ErdalBirinci/codeforwhat --allow-write --title "site publisher"
   gh secret set SITE_DEPLOY_KEY --repo ErdalBirinci/Codeforwhat-Audit \
     < /tmp/site_deploy
   rm -f /tmp/site_deploy /tmp/site_deploy.pub

   gh variable set SITE_REPO --repo ErdalBirinci/Codeforwhat-Audit \
     --body ErdalBirinci/codeforwhat
   gh variable set SITE_BASE_PATH --repo ErdalBirinci/Codeforwhat-Audit \
     --body /codeforwhat/
   # optional: where api/checkout is deployed
   gh variable set ORDER_API_ORIGIN --repo ErdalBirinci/Codeforwhat-Audit \
     --body https://<order-api-host>
   ```

   `SITE_BASE_PATH` becomes `VITE_BASE` at build time, so the bundle requests
   `/codeforwhat/assets/...`. It has to match the repository name, or every
   asset 404s with a page that looks like a blank screen.

   The order API needs the same fact in a different form: its `SITE_BASE` is
   the absolute site URL *including the path* —
   `https://erdalbirinci.github.io/codeforwhat` — because Stripe returns the
   customer there after paying and the Origin header carries no path. Origin,
   without the path, is what `ALLOWED_ORIGINS` names.

   `SITE_REPO` takes either `owner/repo` or the repository name alone, in
   which case the owner is the account the workflow runs under. A bare name is
   not a git URL: `git@github.com:ErdalBirinci.github.io.git` is a repository
   called `ErdalBirinci.github.io` that does not exist, and GitHub answers
   "Repository not found" — which looks like a credential problem and is not
   one. The workflow fills the owner in rather than leaving the trap open.

   The alternative is a fine-grained personal access token scoped to the
   public repository with **Contents: read and write**, added as
   `SITE_PUBLISH_TOKEN`. The workflow accepts either, and prefers the deploy
   key when both exist. A PAT is a credential on the whole account with a scope
   attached; the key is a credential on one repository.

4. **Deploy the engine.** It is not reachable from the public page, and it must
   not be:

   ```bash
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # SA_API_TOKEN
   docker compose up -d --build
   ```

   `SA_API_TOKEN` is mandatory off loopback — the container refuses to start
   without it. `OPERATOR_HMAC_KEY` should be set to a fixed value, or every
   rebuild seals under a new key and the dossiers it signed become
   unverifiable. `ALLOWED_ORIGINS` only matters if you add a browser surface
   that talks to the API across origins; the container serves its own UI, so
   that list is normally empty.

## Publishing

Push to `main`, or run the workflow by hand:

```bash
gh workflow run site.yml
```

It installs, type-checks, lints, tests, builds, runs the bundle guard, and then
replaces the contents of the public repository with `dist/`. The step that
fails, fails loudly: a missing token, a bundle that contains a map file, or a
missing `404.html` stops the publish rather than shipping it.

## What the public repository holds

```
index.html           the sales page
demo/index.html      the auditor shell, static: it probes /api/health, finds no
                     service, and serves the recorded example.com dossier
404.html             the fallback the two read-only routes (share, verify) need
assets/*             hashed JS, CSS and fonts
icons, manifest      installability for the auditor shell
shots/*              the screenshots the sales page shows
.nojekyll            written at publish time
```

No `server/`, no `data/`, no source maps, no `.env`, and no engine rule table —
the guard enforces each of those by name.

## What the demo does and does not do

`/demo/` is the real auditor bundle with a frozen record, and it is public on
purpose: it is how a buyer sees what they get. It does not crawl, because a
static host runs no process, and it says so on the start screen rather than
failing with a network error. It carries no credential and reaches no endpoint
other than its own origin, which serves no `/api` at all.

If the demo should ever stop being public, remove `demo/index.html` from the
build inputs in `vite.config.ts`; the guard will then require only the sales
page and will publish a smaller bundle.
