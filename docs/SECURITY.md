# Security

The engine crawls somebody else's site from your network, holds their evidence,
and can send mail under your domain. Treat every decision here as part of that
sentence.

## The auth model

| Caller | Credential | Reaches |
| --- | --- | --- |
| Operator (console, scripts, workflows) | `SA_API_TOKEN` as a bearer token, sent on every call | every `/api` route not listed as open |
| Customer with a share link | the link's own token, in the path | one dossier, read-only, expiring |
| Anyone checking a dossier | the audit id printed on its cover | `/api/verify/:id` only |
| Public tables | none | `/api/knowledge*` |
| Buyer | a mailed six-digit code, then an hour-long signed token | their own balance, their own order |
| Stripe | the webhook signature | the webhook route only |

Open routes are enumerated in `server/auth.ts` (`OPEN_PATHS`, `OPEN_PREFIXES`)
and each carries a reason in a comment there. The short version: they either
address one document by a secret the caller already holds, describe vendors, or
are the anonymous commercial path — and every one of them is rate-limited.

**No token, single-user case.** With `SA_API_TOKEN` unset the service still runs
under two locks: `assertSafeBind` refuses any bind that is not loopback, and
`requireOperator` refuses a request a proxy forwarded (`cf-*`,
`X-Forwarded-For`, `X-Real-IP`, `Forwarded`). The second exists because a
loopback process behind `cloudflared` looks local from inside while being on the
public internet. `SA_ALLOW_INSECURE_BIND=1` is the documented override, and it
is the only one.

**The console gate is a door, not a wall.** GitHub Pages serves files, so
`/MPR/`'s passphrase can be stepped around by anyone who reads the bundle. It
is an unlisted entrance. Nothing about the analysis depends on it: every route
that crawls, reads a dossier or mails something needs the token, which is not in
the bundle.

## The network position

The crawler must not be usable as a probe into the network it runs on. The
target guard (`server/util/target.ts`) refuses loopback, RFC 1918, link-local,
CGNAT and cloud metadata addresses, and refuses non-public names (`localhost`,
`*.internal`, `*.local`, `metadata.google.internal`) without asking DNS. It runs
in three places, because each sees something the others cannot:

1. the route, so the caller gets a readable refusal;
2. the orchestrator every path funnels through;
3. the transport, which is the only layer that sees a redirect issued by a
   public page.

`server/security.test.ts` is the request that audited the service's own
`/api/health` before this existed — kept as the regression, not as
documentation. `SA_ALLOW_PRIVATE_TARGETS=1` is the one way past it, and its
error message says how.

The crawler sends no payload: forms are not submitted, nothing is signed into,
nothing is typed. The browser transport runs the target's own JavaScript, as any
visitor's browser does, which is the only way past a JavaScript gate; it never
clicks, scrolls or navigates by itself.

## CORS

`ALLOWED_ORIGINS` is an explicit list, comma-separated, no trailing slash.
Origins not on it receive no `Access-Control-Allow-Origin`, so the browser
discards the reply. It used to reflect every caller (`cors({ origin: true })`),
which meant any page the operator had open could read the whole store and
`DELETE` it.

The Pages origin and the engine origin are separate deployments: a publish that
forgets `ALLOWED_ORIGINS` on the engine produces a page that loads and cannot
audit. That is a configuration failure, not an auth failure, and the console
says which.

## Secrets

- Everything sensitive is read from the environment. Nothing is committed:
  `.env` is ignored, `.env.example` holds names and defaults only.
- `scripts/check-public-bundle.mjs` refuses to publish a bundle containing
  source maps, TypeScript, `.env` files, anything under `server/`, or a
  secret-shaped string. It runs in CI and again in the publish workflow.
- Stripe's webhook verifies the signature over the **raw** body, which is why
  `bodyParser` is disabled for that function: a parsed body cannot reproduce the
  bytes the signature was computed over.
- Credential material found in the audited site's delivered bytes is masked
  before it enters the record (`server/engine/leakedKeys.ts`): the dossier is
  downloadable and forwarded, so storing a live key in it would make the auditor
  the leak.
- Cookie values never reach the evidence ledger. `REDACT_CAPTURES=1` blurs
  personal data out of captures before the bytes are taken, and a capture whose
  blur could not be applied is not filed; a frame the browser will not hand over
  is counted and reported as unread.
- GitHub Actions read three secrets at most (`SITE_DEPLOY_KEY` or
  `SITE_PUBLISH_TOKEN`, `MPR_PASSPHRASE`); the live engine deploy token is not
  stored in Actions. The Cloady token stays in a local file named by
  `CLOADY_TOKEN_FILE` (or in `CLOADY_TOKEN`) outside the repository.

## Evidence integrity

The chain is `chain_n = SHA-256(chain_{n-1} || SHA-256(entry_n))`, and the root
is sealed with HMAC-SHA-256 under the operator key. The chain verifies from the
record alone; the seal needs the key. `/api/audits/:id/evidence/verify` and
`npm run verify` answer three states — verified, not verified, no key to check
with — and the third is not a finding about the dossier.

What this defends against: rewriting stored entries and presenting a recomputed
chain as the original, or forging a seal over a root that was never signed.
What it does not defend against: an operator who holds the key and re-seals a
record. The key's location (`OPERATOR_HMAC_KEY` or `DATA_DIR/operator.key`) is
the boundary, which is why it belongs in the environment on a deployed engine.

## Share links and deletion

- A share link is a bearer secret for one dossier, expiring after
  `SHARE_TTL_DAYS` (default 90), revocable for all links of that audit at once.
  Captures of a shared dossier are served under the same token, never by id.
- `DELETE /api/audits/:id` removes one audit, its captures and the decisions
  about it; `DELETE /api/audits` forgets everything, including schedules, share
  links and collected addresses. The deletion trail keeps the fact of a deletion
  — not the content.
- Retention is a cap, not a promise of permanence: past `SA_MAX_AUDITS` the
  oldest record is dropped. A client engagement that must survive that is a
  backup question, not a store setting.

## Supply chain and the host

- Every Action is pinned to a commit SHA with the release in a trailing comment;
  a tag is a pointer somebody can move.
- `npm audit --omit=dev --audit-level=high` runs in CI. Dependabot is paused
  while Actions billing is off, with the reason written in
  `.github/dependabot.yml`.
- The container carries Chromium because the transport needs it; on hosts that
  cannot provide the sandbox capabilities (`SA_BROWSER_NO_SANDBOX=1`, set in
  the deployment environment when needed) the renderer runs unsandboxed. That is a property of the host, not
  a default: an operator on a host that can sandbox should get the sandbox.
- One instance per operator. The store, the queue and the rate limits are per
  process; running two against one volume is a data-integrity decision nobody
  has made.

## Reporting a problem

Open a private security advisory on this repository rather than an issue: the
report may name a live deployment, an address, or a way past a check, and an
issue is public the moment it is filed. Include the engine version and rule
stamp from `GET /api/health` — they are the two facts that make a report
reproducible.

Operators running this for clients should treat the deployment details as
theirs to disclose: the addresses, the store contents and the evidence chain are
a client's material, not this repository's to publish.
