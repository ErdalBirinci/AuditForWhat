# Two surfaces: a public page and a private engine

The product is one repository and two deployments, and the boundary between
them is the point of this document.

|             | Public                                                                                                              | Private                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **What**    | The marketing page, and the recorded demo at `/demo/`                                                               | The audit API, its rule tables, the audit store, the evidence ledger, the order functions |
| **Where**   | GitHub Pages (`https://erdalbirinci.github.io/AuditForWhat/`), from the public repository's `gh-pages` branch, which holds build output only | Cloady (`https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io`), or a self-hosted container (`deploy/engine/docker-compose.yml`) |
| **Source**  | Nothing. The public repository receives `dist/` and never a file from `src/` or `server/`                           | This repository, private                                                                  |
| **Secrets** | None. The publish credential (`SITE_DEPLOY_KEY`) lives in Actions, `SA_API_TOKEN` on the server                     | `SA_API_TOKEN`, `OPERATOR_HMAC_KEY`, `RESEND_API_KEY`, the order keys                     |

Nothing about the engine ships in the public bundle, because the engine is
server-side: the browser receives a report, never the rules that produced it.
`scripts/check-public-bundle.mjs` is what keeps that true — it runs as part of
`npm run build` and refuses a bundle containing source maps, TypeScript, `.env`
files, anything under `server/`, or a secret-shaped string. It reads files,
though, and a file that throws is still a valid file: that is how a landing page
which died at import reached the public repository with every check green. The
publish workflow also runs `scripts/smoke-site.mjs`, which serves `dist/` at the
path the site is mounted at and opens each page that ships — the sales page,
the demo and the console — in Chrome, failing on a page error, a console error,
a missing bundle file or an empty `#root`. The console is checked through its
lock, not at it: a wrong passphrase has to be refused, then the screen behind
the gate has to open. That passphrase is the `MPR_PASSPHRASE` repository
secret; the workflow sets `SMOKE_REQUIRE_UNLOCK=1` so a missing secret fails
the step instead of quietly checking only the door.

After the push, the same script runs again against the live address, because
publishing is not pushing: the public repository's Pages build is a separate
step on GitHub's clock, and until it lands the address answers 200 with the
_previous_ bundle. So the step does not sleep for a guessed minute. It reads
the asset names out of `dist/index.html` and waits — up to five minutes — until
the published page references exactly those files and the host answers all of
them 200. A publish that changed nothing matches at once, since the site
already serves those hashes; a page still serving the old bundle cannot match,
because its hashes are the old ones. Only then are the three pages loaded from
Pages itself, which is the one thing the pre-push run could not see: the host's
content types, its CDN, and the path the site is really mounted at. A failure
there names the Pages side rather than the bundle, since the bundle was loaded
from `dist/` minutes earlier with every check green.

That live run also asks the console to prove its engine is there, because
"unlocked" and "connected" are different states and only one of them is
visible on the screen. `SMOKE_ENGINE_ORIGIN` is set to `ORDER_API_ORIGIN` — the
same value the build baked in as `VITE_API_BASE` — and with it the smoke lets
that origin's `/api/` traffic through, then requires three things after the
passphrase opens the console: a request to `/api/audits`, a 200 answer (the
engine only serves that route to the token the unlock derives, so a 401 here
means one half of the shared secret was rotated and the other was not), and the
audits that answer listed rendered in the history rail. Without the variable
the engine stays blocked as before: a render check that goes red whenever a
tunnel lapses would be muted, so this half runs only when it is asked for.

## Why it is two repositories

GitHub Pages will not publish from a private repository on the current plan:

```
$ gh api -X POST repos/ERDAL/AuditForWhat/pages -f build_type=workflow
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
   gh repo create ErdalBirinci/AuditForWhat --public \
     --description "AuditForWhat — website compliance audit"
   ```

   `AuditForWhat` is a _project_ page: it is served from
   `https://erdalbirinci.github.io/AuditForWhat/`, one level below the domain
   root, so the publish step also needs `SITE_BASE_PATH=/AuditForWhat/` (step 3).
   A repository named `<owner>.github.io` is a _user_ page instead — served
   from `https://<owner>.github.io/` with `SITE_BASE_PATH=/` — and nothing else
   differs between the two.

2. **Turn on Pages** in that repository, publishing from the `gh-pages` branch at
   `/`:

   ```bash
   gh api -X POST repos/ErdalBirinci/AuditForWhat/pages \
     -f 'source[branch]=gh-pages' -f 'source[path]=/'
   ```

   The path here is `/` even though the site is served under `/AuditForWhat/`:
   the repository holds the bundle at its root, and the prefix comes from the
   repository's own name. Pointing this at `/AuditForWhat/` would publish
   nothing — Pages would look for a directory inside the repository that does
   not exist.

3. **Give this repository permission to push there.** Two ways, and the
   deploy key is the one to take. It is scoped to the public repository alone:
   it cannot read this repository, it cannot touch any other, and revoking it
   is deleting one key on one page.

   ```bash
   ssh-keygen -t ed25519 -C "AuditForWhat site publisher" \
     -f /tmp/site_deploy -N ""
   gh repo deploy-key add /tmp/site_deploy.pub \
     --repo ErdalBirinci/AuditForWhat --allow-write --title "site publisher"
   gh secret set SITE_DEPLOY_KEY --repo ErdalBirinci/AuditForWhat \
     < /tmp/site_deploy
   rm -f /tmp/site_deploy /tmp/site_deploy.pub

   gh variable set SITE_REPO --repo ErdalBirinci/AuditForWhat \
     --body ErdalBirinci/AuditForWhat
   gh variable set SITE_BASE_PATH --repo ErdalBirinci/AuditForWhat \
     --body /AuditForWhat/
   gh variable set ORDER_API_ORIGIN --repo ErdalBirinci/AuditForWhat \
     --body https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
   gh variable set ENGINE_POINTER --repo ErdalBirinci/AuditForWhat \
     --body https://gist.githubusercontent.com/ErdalBirinci/4dfc63f845cfe3daff6c2a04129dfc6f/raw/engine.json
   ```

   `SITE_BASE_PATH` becomes `VITE_BASE` at build time, so the bundle requests
   `/AuditForWhat/assets/...`. It has to match the repository name, or every
   asset 404s with a page that looks like a blank screen.

   The order API needs the same fact in a different form: its `SITE_BASE` is
   the absolute site URL _including the path_ —
   `https://erdalbirinci.github.io/AuditForWhat` — because Stripe returns the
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

4. **Deploy the engine through Cloady.** The live engine is the Cloady app
   `erdal-birinci/auditforwhat-engine` in `production`, served at
   `https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io`. It is not
   reachable from the public page, and it must not be. In the Cloady app's
   production environment set at least:

   ```
   SA_API_TOKEN=<32 random bytes or the token derived from the console passphrase>
   OPERATOR_HMAC_KEY=<fixed value>
   ALLOWED_ORIGINS=https://erdalbirinci.github.io
   ```

   Put the same `SA_API_TOKEN` in this repository's `.env` so the deploy script
   can mint the pre-deploy share link. Keep the Cloady account token in a file
   outside the repository (for example `~/Desktop/cloady-token.txt`) and deploy:

   ```bash
   CLOADY_TOKEN_FILE="$HOME/Desktop/cloady-token.txt" npm run engine:deploy:cloady
   ```

   `SA_API_TOKEN` is mandatory off loopback — the engine refuses to start
   without it. `OPERATOR_HMAC_KEY` should be set to a fixed value, or every
   rebuild seals under a new key and the dossiers it signed become unverifiable.
   `ALLOWED_ORIGINS` takes the Pages origin only — scheme and host, never the
   `/AuditForWhat` path.

   For a local or self-hosted engine instead, copy `.env.example` to `.env`, set
   the same values, and run `docker compose up -d --build`; see “Deploying the
   engine on a server you control” below.

## Publishing

The live Pages site is served from the `gh-pages` branch of the public
repository. With Actions billing off, publish from a local checkout:

```bash
export MSYS2_ARG_CONV_EXCL='*' MSYS2_ENV_CONV_EXCL='VITE_BASE' MSYS_NO_PATHCONV=1  # Git Bash on Windows
VITE_BASE=/AuditForWhat/ \
VITE_API_BASE=https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io \
VITE_ENGINE_POINTER=https://gist.githubusercontent.com/ErdalBirinci/4dfc63f845cfe3daff6c2a04129dfc6f/raw/engine.json \
  npm run build:site

git clone --branch gh-pages --depth 1 https://github.com/ErdalBirinci/AuditForWhat.git /tmp/auditforwhat-site
find /tmp/auditforwhat-site -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R dist/. /tmp/auditforwhat-site/
touch /tmp/auditforwhat-site/.nojekyll
git -C /tmp/auditforwhat-site add -A
git -C /tmp/auditforwhat-site commit -m "site: publish $(date -u +%Y-%m-%dT%H:%MZ)"
git -C /tmp/auditforwhat-site push origin gh-pages
```

`npm run build:site` runs the bundle guard, and `node scripts/smoke-site.mjs dist`
opens the bundle in a real browser. A missing token, a bundle that contains a
map file, a missing `404.html`, or a page that renders nothing stops the publish
rather than shipping it. When Actions billing is restored, `gh workflow run
site.yml` does the same build and pushes `dist/` to `gh-pages`; after the push,
wait for the live page to reference the new asset hashes before calling the
publish done.

## Deploying the engine through Cloady

The live engine is built and deployed by Cloady; the workflow in
`.github/workflows/engine-deploy.yml` is retired and must not be dispatched for
live changes. The live coordinates are fixed in `scripts/cloady-deploy.ts`:

| Setting | Live value |
| --- | --- |
| Workspace / app | `erdal-birinci` / `auditforwhat-engine` |
| Environment | `production` |
| Engine origin | `https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io` |
| Site origin | `https://erdalbirinci.github.io/AuditForWhat` |

One command starts the production deploy and runs the same share check
afterwards: it mints a share link on the running engine, starts the deploy, waits
until Cloady reports `live`, and then runs `verify:live` with the token minted
before the restart. A deploy that forgets saved share links, or a share store
with a saved error, fails the command.

```bash
CLOADY_TOKEN_FILE=/path/to/cloady-token.txt npm run engine:deploy:cloady
# or reuse a known link instead of minting one:
CLOADY_TOKEN=... VERIFY_SHARE_TOKEN=share_v1_... npm run engine:deploy:cloady
```

`SA_API_TOKEN` comes from `.env` for minting the link. A deploy can take roughly
15–20 minutes; the script polls for 20 minutes by default
(`CLOADY_TIMEOUT_MS` overrides the timeout). Set `VERIFY_ENGINE_ORIGIN` to
override the default Cloady engine origin, and `VERIFY_SITE_ORIGIN` to override
the published site checked by `verify:live`.

## What the public repository holds

```
index.html           the sales page
demo/index.html      the auditor shell: frozen for reads, and able to start a
                     bounded audit on the engine's open /api/demo/audits route
MPR/index.html       the operator console: the same auditor behind a passphrase
404.html             the fallback the two read-only routes (share, verify) need
assets/*             hashed JS, CSS and fonts
icons, manifest      installability for the auditor shell
shots/*              the screenshots the sales page shows
.nojekyll            written at publish time
```

No `server/`, no `data/`, no source maps, no `.env`, and no engine rule table —
the guard enforces each of those by name.

## What the demo does and does not do

`/demo/` is the real auditor bundle, and it is public on purpose: it is how a
buyer sees what they get. It does crawl, on the engine's one open route —
`POST /api/demo/audits` — which runs the same orchestrator as a paid audit with
a page budget of `DEMO_AUDIT_MAX_PAGES` (three by default), no sitemap, no
operator field and no change notification, behind `RATE_LIMIT_DEMO_AUDITS` per
caller per ten minutes. The screen says that before the form: a visitor is told
the run is real and small.

The route is open because a demo is not a token prompt. What the visitor cannot
do is read the store: the record is saved like any other, but every read stays
behind the operator token, so the stream they watched is the copy they get and
its id never appears in their URL. A build made with no `VITE_API_BASE` and no
readable pointer has no engine to ask, and falls back to the frozen sample in
`src/sample/` with the old notice.

If the demo should ever stop being public, remove `demo/index.html` from the
build inputs in `vite.config.ts`; the guard will then require only the sales
page and will publish a smaller bundle.

## The operator console at `/MPR/`

The console is the auditor behind a passphrase, served one directory over at
`https://erdalbirinci.github.io/AuditForWhat/MPR/`. Nothing on the sales page
links to it, its shell carries `noindex, nofollow, noarchive` and
`no-referrer`, and there is no sitemap to list it. Reaching it means typing the
path.

**What the gate is.** A PBKDF2-HMAC-SHA-256 verifier compiled into the bundle:
a random salt, 600,000 iterations (OWASP's current floor for this digest) and a
32-byte derived key. The passphrase itself is written down nowhere — not in the
source, not in the bundle, not in this document — so what a reader of the
JavaScript can find cannot be turned back into it. An unlocked tab is remembered
in `sessionStorage` and locks again when the tab closes. The derivation and
the list of admitted passphrases — the operator's own and a second authorised
one, each with its own salt and verifier — live in `src/lib/mpr.ts` as
`GATE_KEYS`.

**What it is not.** A static host serves files: the whole bundle is public, the
check runs in the visitor's browser, and nothing here can refuse a request or
rate-limit a guess. Someone who reads the JavaScript can skip the gate. Treat
the console as unlisted rather than protected, and put nothing on it that would
matter if the path leaked. The work does not depend on it either way — the
crawl, the rule tables, the audit store and the ledger run on the engine, which
refuses every request without `SA_API_TOKEN`.

**One secret, not two.** The gate and the API normally answer different
questions — who may see the console, and who may drive the engine — and a
single operator then has to keep two credentials, one of which they have to go
and find in a `.env` file before they can work. So the operator token is
derived from the console passphrase:

```bash
read -rsp "console passphrase: " MPR_PASSPHRASE; echo; export MPR_PASSPHRASE
npm run token:derive -- --write      # writes SA_API_TOKEN into .env
npm run token:derive                 # or print it, for a deployment elsewhere
```

Unlocking the console now derives the same value in the browser and keeps it
for the API calls behind it — no second prompt, nothing to paste. The derivation
is PBKDF2-HMAC-SHA-256 with its own salt (`src/lib/mpr.ts`), so the token is
deterministic across restarts, rebuilds and hostnames. A server configured with
an unrelated token still works: the console keeps an existing token rather than
overwriting it, and asks once if it has to.

**Pointing it at the engine.** The console is a static page and the engine is a
separate process, so the build has to be told where to send its calls — this is
the variable that decides whether the console can analyse anything at all:

```bash
gh variable set ORDER_API_ORIGIN --repo ErdalBirinci/AuditForWhat \
  --body https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
```

`VITE_API_BASE` carries it into the bundle, and every audit call — including
the `/api/health` probe that decides whether a server exists — resolves against
it instead of against Pages. In the Cloady production environment, these variables make the door open:

```bash
SA_API_TOKEN=<32 random bytes>      # required as soon as HOST is not loopback
SA_API_TOKENS=<more tokens>         # optional: one per extra console passphrase
OPERATOR_HMAC_KEY=<fixed value>     # or every restart re-seals under a new key
ALLOWED_ORIGINS=https://erdalbirinci.github.io
```

`ALLOWED_ORIGINS` takes the origin only — scheme and host, never the
`/AuditForWhat` path — because that is all a browser sends. The console then asks
for `SA_API_TOKEN` once and keeps it in this browser; with no engine reachable it
does not ask, because there would be nobody to check it against, and the screen
says so instead of offering a form that cannot work.

**Rotating the passphrase.** From the repository root:

```bash
read -rsp "new passphrase: " PW; echo
PW="$PW" node -e 'const c=require("node:crypto");const salt=c.randomBytes(16);const it=600000;const v=c.pbkdf2Sync(process.env.PW,salt,it,32,"sha256");console.log("SALT_B64     =",JSON.stringify(salt.toString("base64")));console.log("VERIFIER_B64 =",JSON.stringify(v.toString("base64")));console.log("ITERATIONS   =",it);'
unset PW
```

Copy the pair into `GATE_KEYS` in `src/lib/mpr.ts` as `saltB64`/`verifierB64`,
keep `ITERATIONS` in step with whatever the snippet printed, run `npm test`
(it pins the derivation against node's own `pbkdf2Sync`), and publish. An
entry replaces the passphrase it is paired with; a new entry adds one — the
gate admits every verifier in the list, and an unlocked tab stays unlocked
until it is closed.

**Two passphrases, one engine.** The engine credential is derived from
whichever passphrase was typed, so a second passphrase produces a second
token. For both to drive the engine, add that token to `SA_API_TOKENS` next
to the first one:

```bash
MPR_PASSPHRASE='the second passphrase' npm run token:derive
# Add the printed value to SA_API_TOKENS in the Cloady production environment,
# then publish the engine:
CLOADY_TOKEN_FILE="$HOME/Desktop/cloady-token.txt" npm run engine:deploy:cloady
```

`SA_API_TOKEN` goes on working untouched, and `SA_API_TOKENS` is a list, so a
third passphrase is a third entry rather than a migration. Without it the
second passphrase still opens the console, which then asks for the operator
token in place — no reload, no second visit to the gate.

**Removing a passphrase.** Two places hold it, and both have to go — the
gate admits a verifier, the engine admits the token that verifier's passphrase
derives. Revoke the engine token first: it is the credential that drives the
crawler, and the passphrase on its own then opens the console and stops at the
operator-token prompt, which is harmless. The other order leaves a working API
token behind for anyone who already had it.

1. Find the entry in `GATE_KEYS` that belongs to that passphrase. The entries
   carry no labels on purpose — a label would say which passphrase is the
   operator's — so match them by deriving from each salt:

   ```bash
   read -rsp "passphrase being removed: " PW; echo
   PW="$PW" node -e 'const c=require("node:crypto"),fs=require("fs");
   const src=fs.readFileSync("src/lib/mpr.ts","utf8");
   const it=/const ITERATIONS = ([\d_]+)/.exec(src)[1].replace(/_/g,"");
   const re=/saltB64: "([^"]+)",\s*verifierB64: "([^"]+)"/g;
   for(let m;(m=re.exec(src));){
     const v=c.pbkdf2Sync(process.env.PW,Buffer.from(m[1],"base64"),Number(it),32,"sha256").toString("base64");
     console.log((v===m[2]?"REMOVE":"keep  "),m[1]);
   }'
   unset PW
   ```

   Exactly one line says `REMOVE`; delete that `{ saltB64, verifierB64 }` pair
   from `src/lib/mpr.ts`. Nothing else in the file changes: `ITERATIONS` and the
   operator-token salt stay as they are.

2. Run `npm test` (it asserts the `GATE_KEYS` invariants — unique salts and
   verifiers, 16 and 32 bytes), then publish. The passphrase now fails at the
   gate.

3. Drop its token from the engine. In the Cloady app's production environment,
   set `SA_API_TOKENS` to every token that stays (comma-separated), or clear it
   when none remain, then publish the engine so the restart reads the new list:

   ```bash
   CLOADY_TOKEN_FILE="$HOME/Desktop/cloady-token.txt" npm run engine:deploy:cloady
   ```

   `SA_API_TOKEN` is never part of this and is not touched.

4. Prove it, with the removed token and with one that stays:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' \
     -H "Authorization: Bearer <removed token>" https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io/api/schedules
   # 401
   curl -s -o /dev/null -w '%{http_code}\n' \
     -H "Authorization: Bearer <remaining token>" https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io/api/schedules
   # 200
   ```

   Then open `/MPR/` and try the removed passphrase: it is refused at the gate,
   as `That passphrase is not the one for this console.`

**If it needs real access control.** Put it behind something that can say no:
the engine serves its own UI and already requires `SA_API_TOKEN`, or a
Cloudflare Access policy in front of a Pages/Worker deployment. A static bundle
cannot provide that, and pretending otherwise is how a gate becomes a
liability.

## Deploying the engine on a server you control

The console is static; the engine is the process that does the work. This is the
deployment that makes the console analyse anything at all, and
`deploy/engine/` is the whole of it: the repository's own image, plus Caddy for
TLS, because the console is served over HTTPS and a browser will not call an
HTTP API from it.

**On the host** — Docker with the compose plugin is the only requirement:

```bash
sudo mkdir -p /srv && cd /srv
git clone https://github.com/ErdalBirinci/AuditForWhat.git auditforwhat
cd auditforwhat/deploy/engine
cp .env.example .env
$EDITOR .env          # ENGINE_DOMAIN, SA_API_TOKEN, OPERATOR_HMAC_KEY
```

`ENGINE_DOMAIN` needs a DNS record pointing at this host **before** the next
command: Caddy requests a certificate the moment it starts, and a name that does
not resolve yet means a retry loop instead of a working API. The two secrets are
generated once with the one-liner in each template comment.

```bash
docker compose up -d --build
docker compose logs -f edge    # "certificate obtained" is the line to wait for
```

Only 80 and 443 are published. The auditor container has no host port, so the
only way to the API is through Caddy.

**Then, from this repository**, the cutover — one command, which checks the
engine before it touches anything:

```bash
npm run engine:cutover -- --origin https://<domain>
```

It asks six questions of the running engine and refuses to go on if any of them
fails, because each failure is one that a healthy-looking `/api/health` hides:

| Check                              | What a pass means                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| the engine answers                 | something that returns this engine's JSON is on that host, not a CDN error page |
| a token is required                | `SA_API_TOKEN` is set, so a stranger cannot aim the crawler                     |
| the store is on a volume           | `SA_PERSIST_DIR` is under a mount, so dossiers survive the next deploy          |
| the browser is in the image        | Chromium is present: managed challenges clear and the post-script DOM is read   |
| an unauthenticated list is refused | `/api/audits` answers 401 without a token                                       |
| the console's origin is allowed    | `ALLOWED_ORIGINS` echoes `https://erdalbirinci.github.io`                       |

A failure changes nothing and says which of the six it was; `--check-only` runs
the six and stops there, which is the form to use before DNS is even pointed.

When they pass it sets `ORDER_API_ORIGIN`, **repoints the console's pointer
document at the new origin**, and publishes `site.yml`. The pointer step is the
one that is easy to miss: the pointer wins over the baked origin in
`src/lib/engineAddress.ts`, so a document still naming a tunnel keeps every
open console calling a hostname that was deleted with the machine. Repointing it
means the baked origin and the pointer agree, and a console that reads either
one lands on the engine that stays up. Once it has passed, stop using
`engine:live` — that script's whole job is to point the console back at a
tunnel.

The publish is not optional: `VITE_API_BASE` is baked into the bundle at build
time, so a console published before the engine existed keeps pointing at Pages.

Then the console itself: unlock it, run an audit, and watch the events arrive
while it crawls. A dossier produced there is sealed under
`OPERATOR_HMAC_KEY` and stored on the data volume, so back that volume up
before you rotate anything — the key and the dossiers it signed belong
together.

### The live Cloady deployment

The production engine runs on Cloady as `erdal-birinci/auditforwhat-engine`
(`production`) at
`https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io`. The deployment
command and its pre/post checks are in “Deploying the engine through Cloady”
above.

Set these variables in the Cloady app's production environment:

```
SA_API_TOKEN=<operator token>
OPERATOR_HMAC_KEY=<fixed seal key>
ALLOWED_ORIGINS=https://erdalbirinci.github.io
SA_RETENTION_DAYS=730
```

`SA_RETENTION_DAYS=730` enforces the 24-month audit retention stated in the
privacy notice; without it the store keeps records until the count cap evicts
them.

The order form adds `STRIPE_SECRET_KEY`; order mail adds `RESEND_API_KEY` and a
verified `ORDER_FROM`. Mail is separate and never gates a sale — an order that
arrives without those still lands in the Stripe dashboard with its metadata
intact, and the webhook logs a warning instead of mailing. The report address is
taken as typed: the buyer may have the dossier sent to any inbox, on any domain,
so nothing pairs it with the site and no code is mailed.

`SERVE_UI=0` keeps the API from serving the UI because the console is served by
Pages. Set `SA_BROWSER_NO_SANDBOX=1` if the Cloady runtime cannot give Chromium
the capabilities its sandbox needs; `--disable-dev-shm-usage` is already in the
launch flags for a host that cannot raise `/dev/shm`.

A store that already exists elsewhere moves by restoring its verified backup
bundle after the Cloady deploy is live:

```bash
npm run engine:restore -- --bundle backups/…json \
  --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
```

Do not run `engine:cutover` for the live Cloady deployment: `ORDER_API_ORIGIN`
and the pointer document already name the Cloady origin.

## Backup and restore

A volume is one device attached to one deployment in one region. Cloady
manages the live service and its storage, but a platform volume still does not
cover the account, the region, or a volume that has to be built again from
nothing. So a second copy is kept somewhere else, by the route the engine
already has for it, and the copy is **verified before it is called good**.

### The copy the engine takes itself

The engine writes its own copy into `DATA_DIR/backups`: every
`BACKUP_INTERVAL_HOURS` (default 24, `0` disables the timer). A minute after boot
(`BACKUP_FIRST_DELAY_MINUTES`) it checks the copies already on disk and takes one
only if the newest is older than the interval, so a host that restarts still gets
its daily copy and a restart loop gets none. The newest
`BACKUP_KEEP` copies (default 7) are kept, each with its `.sha256` sidecar, and
every copy is verified before the log line calls it good. Copies are not the size
of the store — captures are base64 in the export, so a 61 MB store wrote a
214 MB file — so `BACKUP_MAX_BYTES` (default 1 GB) caps the total and the newest
copy is always kept.

It used to be a scheduled GitHub Actions job. That job stopped starting entirely
when the account's billing lapsed, which is the failure this move is about: a
backup whose schedule lives in a second service stops without anybody touching
the engine. `engine-backup.yml` remains only for taking a copy from a host that
does not hold the store — it is no longer the schedule.

The check runs on boot as well as on the interval timer, comparing against the
copies already on disk. A restart or short-lived deployment therefore still
produces one copy a day on whichever boot finds it due, whatever the platform
does to the instance in between.

Take one now, without waiting for the timer:

```bash
curl -fsS -X POST -H "Authorization: Bearer $SA_API_TOKEN" \
  https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io/api/backup   # 503 when persistence is off
```

By hand, from the repository root:

```bash
npm run engine:backup -- --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io   # writes backups/…json
npm run engine:backup -- --verify backups/…json                                                   # check an old file
```

`backups/` is gitignored: those files are customer dossiers with their exhibits.
Copying one to a disk you control is the step that makes it an archive.

**What "verified" means here.** Every record's hash chain is recomputed from
genesis, the root is compared with the last chain value, and the HMAC is checked
under the operator key when the key id matches — the same three checks the
importer applies. Every capture's bytes are hashed and compared with both the
digest in the file and the digest the sealed record names. The copy is taken
inside the engine, which holds `OPERATOR_HMAC_KEY`, so the signatures are
checked rather than reported as _not checkable_.

**A restore is proved by restoring.** `server/backupRestore.test.ts` seals two
records with the real ledger, imports them through `/api/audits/import`, takes a
copy with the same function the timer calls, wipes the store, imports the file
back, and asserts that the chain, root and HMAC still verify. It also flips one
character of a copy's root and requires the import to refuse it without touching
the store. `npm test` runs both.

**What this is not.** An off-site copy. A file beside the store shares the
volume's fate — one device, one region, deleted with the app — so it covers a
bad delete, a bad import and a corrupted record, and it does not cover losing
the volume. An off-site copy needs a destination the operator owns (an object
bucket and its credentials); until one is configured, downloading `backups/` to
a machine you control is the off-site step.

**What it does not mean.** The ledger stores each entry's digest, not the data
the digest was computed from, so `verifyChain` can prove the digest sequence is
intact and cannot recompute it from a record's own fields. Editing a display
field such as an entry's `subject` therefore survives verification; editing a
`digest`, `prev` or `chain` does not. Closing that would mean storing the
sealed payload (or its canonical form) alongside the digest — a change to the
ledger format and a migration for every existing dossier, and not something to
do by the way.

### If the store is still there but its contents are wrong

If the Cloady dashboard offers a data-volume snapshot restore, that is the fast
path; after restoring it, redeploy and check `/api/health`. Otherwise restore the
newest verified bundle over the broken store:

```bash
npm run engine:restore -- --bundle backups/…json \
  --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
```

Then `curl /api/health` and check the count.

### If the store is gone

Attach persistent storage to the Cloady app again and deploy:

```bash
CLOADY_TOKEN_FILE="$HOME/Desktop/cloady-token.txt" npm run engine:deploy:cloady
npm run engine:restore -- --bundle backups/…json \
  --origin https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io
```

The restore is chunked because the engine's body limit is 12 MB and a real store
is larger than that (18 MB for 53 dossiers). Each batch is a complete export
document; records are independent, and a picture travels with the record that
names it. Re-running a restore is safe: records already held are reported as
`already held` and captures already filed are not rewritten.

Afterwards, the count is the check that matters:

```bash
curl -s https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io/api/health | jq '.store.audits'
curl -s https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io/api/health | jq '.credits'
curl -s -H "Authorization: Bearer $SA_API_TOKEN" \
  https://auditforwhat-engine-kj4fbwhe-erdal-birinci.cloady.io/api/audits/<id>/evidence/verify | jq '{chain, rootMatches, signatureVerified}'
```

## The temporary deployment, and why it needs a script

The engine can also run on the operator's own machine behind a tunnel
(`cloudflared tunnel --url`), and `npm run engine:live` does the whole of it:
start the engine if it is not already up, open the tunnel, read the hostname it
was given, and rewrite the pointer the console reads. One command, because the
alternative is three steps of which two are easy to get wrong.

What it cannot do is keep the hostname: a quick tunnel is a new subdomain on
every start. So the hostname is no longer something the published site has to
know.

**The pointer.** `VITE_ENGINE_POINTER` names a small document —
`https://gist.githubusercontent.com/<owner>/<id>/raw/engine.json` — holding
`{"origin": "https://<current tunnel>", "updatedAt": "…"}`. The console reads it
when the page loads (`src/lib/engineAddress.ts`), and calls that origin; the
tunnel the build was made with stays as the fallback. A restart therefore costs
one file update, not a rebuild and a redeploy. The script creates the document
on its first run, remembers its id in `.tools/engine-pointer.json`, and verifies
that the published URL serves the new origin before it says it is done — reading
it with a fresh query string, because GitHub's raw host caches for five minutes
keyed on the whole URL.

`ORDER_API_ORIGIN` is still set on each run, with no publish after it. That
variable is what a build bakes in as the fallback, so the next publish — for any
other reason — comes out correct without anyone remembering this paragraph.

To move the pointer somewhere else, set `ENGINE_POINTER` when running the
script: it then leaves that document alone, and whatever owns it must update it.

Both halves still die with the machine, so after a reboot the console correctly
reports that no engine is reachable until that command runs again. That is a
development convenience, not a deployment: the live Cloady deployment and
`deploy/engine` above have stable addresses, and the pointer document already
names the Cloady origin.

Do not run this script against a live deployment: its whole job is to point the
console back at a tunnel, which is exactly what the cutover undid.
