# Divine Connections

Cloudflare Worker for opt-in Divine video crossposting, served at `crossposter.divine.video`. It was scaffolded from divine-crossposter: a creator connects a platform account, chooses manual or automatic posting, and the worker publishes their Divine videos there on their behalf. Nothing posts until the creator opts in.

Identity verification is not part of this Worker for now. It runs in the verifier service at `verifier.divine.video` ([divinevideo/divine-identify-verification-service](https://github.com/divinevideo/divine-identify-verification-service)). The July plans (`docs/plans/2026-07-28-divine-connections-design.md`, `docs/plans/2026-07-29-divine-connections-implementation.md`) brought a copy of verification into this repo; that copy has been removed, and how the verifier's code joins this repo is being worked out in [#2](https://github.com/divinevideo/divine-connections/issues/2). `verify.divine.video` still routes to this Worker and redirects to the verifier until the cutover finishes. The `verifications` table that copy created (migrations `0004` to `0006`) stays in D1; the Worker no longer reads it. Disconnecting an account marks its sign-in (OAuth) badge rows revoked: the row for its current handle, and any row recorded with the connection's id, such as one for a handle it had before a reconnect.

The service owns publishing consent, OAuth publish grants, per-platform posting preferences, crosspost job state, retries, and external post IDs. Platform OAuth and publishing details stay server-side.

The codebase is a TypeScript Worker built on [Hono](https://hono.dev), using D1 for service-owned state, Cloudflare Queues for publish work, and a Cron-triggered reconciler that catches missed automatic-crosspost triggers. License: MPL-2.0.

## Features

- **Opt-in only.** No video leaves Divine until a creator connects an account and picks a posting mode. Automatic mode applies only to Divine videos created after the creator turned it on.
- **Supported platforms.** Instagram Stories/Reels, TikTok, X, YouTube videos, and Snapchat Spotlight/public Stories, each behind its own adapter. A platform reports as enabled only when its `ENABLE_*` flag is `true` and matching OAuth credentials are configured, so an operator can stage a provider before exposing it.
- **Manual and automatic posting.** Manual jobs are created when the creator asks. Automatic jobs are created after a Divine publish, either from a client push or from the scheduled reconciler, for providers that support it. TikTok requires manual confirmation for every post.
- **Idempotent jobs.** Jobs are keyed by `(pubkey, video_event_id, platform, external_account_id)`, so duplicate requests return the existing job instead of double-posting.
- **Built-in setup UI.** `GET /` serves a self-contained web app where a creator signs in with their Divine/Nostr account, connects platforms, and sets posting switches. `GET /platforms` shows provider readiness (HTML, or JSON with `?format=json`).

## Architecture

Crossposter is a single Worker with four entry points wired together in `src/index.ts`:

- **HTTP API and UI** — Hono routes for the setup UI, health, provider readiness, OAuth connections, preferences, crosspost creation, and job reads.
- **Platform adapters** — one adapter per platform (`src/platforms/instagram.ts`, `tiktok.ts`, `x.ts`, `youtube.ts`, `snapchat.ts`) behind a shared adapter interface and a registry that reports which providers are configured.
- **Queue consumer** — consumes `{ "jobId": "..." }` messages from `CROSSPOST_QUEUE`, refreshes tokens when needed, calls the platform adapter, records an attempt, and updates job state. Controlled application retries are fresh delayed messages; the current delivery is acknowledged only after that send succeeds.
- **Scheduled reconciler and watchdog** — a Cron Trigger backs up automatic mode, recovers stale claims, re-enqueues due D1 jobs, and checks both the primary queue and dead-letter queue (DLQ). Divine web/mobile should still push a newly published event after a successful publish.

D1 is the source of truth for connection state, preferences, idempotent job creation, retry state, and an append-only attempt history. The Worker does not transcode video; if a platform needs media normalization later, that belongs in a separate service.

### How it fits Divine

- **Auth** proves which Nostr pubkey is calling. The preferred credential is a [NIP-98](https://github.com/nostr-protocol/nips/blob/master/98.md) signed HTTP-auth event, verified locally, so any Nostr signer (local key, bunker, Amber, Keycast) works and the Worker never holds a credential that can sign on the user's behalf. The setup page, the operator `/operations` page, and older app builds send a Keycast (`login.divine.video`) OAuth bearer token instead, which the Worker validates by calling Keycast `POST /api/nostr` with `{"method":"get_public_key","params":[]}`; that path stays supported. See [Authentication](#authentication).
- **Video ownership and eligibility** come from Funnelcake (`api.divine.video`). Crosspost creation verifies the Divine video event belongs to the authenticated pubkey and is eligible before queueing work.

## Getting started

Install dependencies:

```bash
npm install
```

Run the Worker locally:

```bash
npm run dev
```

Run with scheduled-trigger testing enabled, then fire the scheduled handler:

```bash
npm run dev:scheduled
curl "http://localhost:8787/cdn-cgi/handler/scheduled?format=json"
```

Typecheck and test:

```bash
npm run typecheck
npm run test:once
```

For a new isolated development environment only, create its backing infrastructure. Production already has these resources; preserve them:

```bash
npx wrangler d1 create divine-crossposter
npx wrangler queues create divine-crossposter-jobs
npx wrangler queues create divine-crossposter-jobs-dlq
```

Copy the returned D1 `database_id` into `wrangler.toml`, then apply migrations locally or remotely:

```bash
npx wrangler d1 migrations apply divine-crossposter --local
npx wrangler d1 migrations apply divine-crossposter --remote
```

The initial schema (`migrations/0001_initial.sql`) creates `oauth_states`, `connections`, `preferences`, `auto_cursors`, `jobs`, and `job_attempts`.

## Configuration

The Worker is deployed onto the Cloudflare worker named `divine-crossposter`, so it keeps the secrets attached to that name (the header of `wrangler.toml` explains why), along with its encryption key, shared D1 and queue/cron ownership. Its routes are the custom domains `crossposter.divine.video` and `verify.divine.video`; the second only redirects to the verifier until the cutover finishes. It serves the same app on any other host that reaches it. Do not replace this Worker or rotate its key during provider setup. See [provider setup and rollout](docs/provider-rollout.md) for disabled-provider credentials, approval gates and acceptance isolation.

Bluesky crossposting does not exist yet. Bluesky OAuth is deferred to #1 and arrives with it.

### Bindings

| Binding | Type | Purpose |
| --- | --- | --- |
| `DB` | D1 database | Service-owned state in the `divine-crossposter` database; shared legacy tables remain intact. |
| `CROSSPOST_QUEUE` | Queue producer | Enqueues publish jobs onto `divine-crossposter-jobs`. |
| `CROSSPOST_DLQ` | Queue producer/metrics binding | Reads aggregate backlog metrics for `divine-crossposter-jobs-dlq`. |

This Worker is the queue consumer (`max_batch_size = 10`, `max_batch_timeout = 30`, five native retries, `divine-crossposter-jobs-dlq` as dead-letter queue) and runs the reconciler/watchdog cron every minute, both configured in `wrangler.toml`. A queue allows exactly one consumer, so no other worker may consume `divine-crossposter-jobs`. Do not create a competing Worker against the shared database.

### Variables

Non-secret `[vars]` in `wrangler.toml`:

| Variable | Purpose |
| --- | --- |
| `KEYCAST_URL` | Base URL for Keycast bearer-token validation. Currently `https://login.divine.video`. |
| `FUNNELCAKE_URL` | Base URL for Funnelcake event/video lookups. Currently `https://api.divine.video`. |
| `OAUTH_REDIRECT_BASE` | Public Worker origin used to build OAuth callback URLs. Currently `https://crossposter.divine.video`. |
| `ENABLE_INSTAGRAM` / `ENABLE_TIKTOK` / `ENABLE_X` / `ENABLE_YOUTUBE` | Set to `true` to expose a platform, only after its OAuth credentials are configured. In the committed config Instagram and X are `true`; TikTok and YouTube are `false`. Before rotating X secrets, use a deployment override with `ENABLE_X=false`, then restore it only after the replacement credentials are configured. |
| `INSTAGRAM_CLIENT_ID` | Meta app id used for Instagram OAuth. |
| `YOUTUBE_DEFAULT_PRIVACY_STATUS` | Optional. One of `private`, `public`, or `unlisted`; defaults to `private`. |

### Secrets

Set with Wrangler:

```bash
npx wrangler secret put TOKEN_ENCRYPTION_KEY
npx wrangler secret put INSTAGRAM_CLIENT_SECRET
npx wrangler secret put TWITTER_CLIENT_ID
npx wrangler secret put TWITTER_CLIENT_SECRET
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put TIKTOK_CLIENT_KEY
npx wrangler secret put TIKTOK_CLIENT_SECRET
npx wrangler secret put INSTAGRAM_WEBHOOK_VERIFY_TOKEN
npx wrangler secret put OPS_ALERT_WEBHOOK_URL
npx wrangler secret put OPS_OPERATOR_PUBKEYS
```

`docs/cutover-secrets.md` lists every secret the Worker reads and where each value comes from.

`TOKEN_ENCRYPTION_KEY` must be at least 32 characters. It encrypts provider access and refresh tokens before they are stored in D1. Do not log OAuth codes, callback URLs containing codes, access tokens, refresh tokens, client secrets, or decrypted token values.

A platform is reported as enabled only when both its `ENABLE_*` flag is `true` and its credential pair is present: Instagram needs `INSTAGRAM_CLIENT_ID` + `INSTAGRAM_CLIENT_SECRET`, TikTok needs `TIKTOK_CLIENT_KEY` + `TIKTOK_CLIENT_SECRET`, X needs `TWITTER_CLIENT_ID` + `TWITTER_CLIENT_SECRET`, and YouTube needs `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`.

### OAuth callbacks

Register one callback URL per platform against the public `OAUTH_REDIRECT_BASE`:

```text
${OAUTH_REDIRECT_BASE}/connections/instagram/callback
${OAUTH_REDIRECT_BASE}/connections/tiktok/callback
${OAUTH_REDIRECT_BASE}/connections/x/callback
${OAUTH_REDIRECT_BASE}/connections/youtube/callback
```

Provider notes:

- Instagram uses Meta content publishing: create a Story or Reel container from a public video URL, wait for processing, then publish.
- TikTok Direct Post is manual-only: each post requires current creator settings, a preview, edited caption, explicit privacy, interaction/disclosure choices and music/policy consent. Content Posting review and verified source-domain access are required before rollout.
- X uses OAuth 2.0 plus chunked media upload before post creation. In the X Developer Portal, configure the production application as an **OAuth 2.0 confidential web application** with **Read and write** permission, callback `https://crossposter.divine.video/connections/x/callback`, and scopes `tweet.read tweet.write users.read media.write offline.access`. The portal client ID and client secret must be the pair installed as the `TWITTER_CLIENT_ID` and `TWITTER_CLIENT_SECRET` Worker secrets.
- YouTube Shorts uses the YouTube Data API upload flow; Shorts classification depends on video format, duration, and metadata conventions.

## Authentication

Every authenticated route accepts either header. Both resolve to the caller's full hex pubkey.

### NIP-98 (preferred)

```
Authorization: Nostr <base64(JSON of a signed kind-27235 event)>
```

The base64 uses the standard alphabet (RFC 4648 §4) over the UTF-8 event JSON. Send it with its `=` padding; a header with the padding removed is also accepted. The URL-safe alphabet (`-` and `_`) is not accepted and answers `401`. The Worker checks, and answers `401 unauthorized` if any check fails:

- `kind` is `27235`, and `id` and the BIP-340 Schnorr `sig` are valid for `pubkey`.
- `created_at` is within 60 seconds of server time, in either direction.
- The `u` tag is the exact absolute request URL: scheme, host, path, and the query string byte-for-byte in the same order, e.g. `https://crossposter.divine.video/videos/<event_id>/crossposts`. The host is the one the request is sent to, so a token signed for one hostname is not valid on another. Both URLs go through standard URL parsing first, so host letter case and an explicit default port do not matter and a fragment is ignored; otherwise the path and query must match, so a missing, extra, or reordered query parameter fails. Sign the same URL string you send.
- The `method` tag equals the HTTP method (`GET`, `POST`, `PUT`, `DELETE`).
- When the request has a non-empty body, a `payload` tag with the lowercase hex SHA-256 of the exact body bytes is required. A `payload` tag that is present is always checked, so signing `sha256("")` on a bodyless `POST` is fine.

The signature is checked before the body is read, so a request that cannot sign costs the Worker no work on its body.

Replay: there is no per-event-id replay store. A header is accepted while its `created_at` is within 60 seconds of server time in either direction, so a signer whose clock runs ahead can produce one that stays valid for up to two minutes, and it is only valid for the identical URL, method, and body. A replay store fits NIP-98 poorly: events carry no nonce and `created_at` has one-second resolution, so identical requests signed in the same second share an event id, and a per-event-id store would reject those legitimate repeats as well as cost a D1 write on every authenticated request. Send requests over HTTPS; the Worker itself does not refuse an event signed for an `http://` URL.

### Keycast bearer token

```
Authorization: Bearer <Keycast access token>
```

Validated by calling Keycast `POST /api/nostr` `get_public_key`. The setup page, the operator `/operations` page, and app builds that predate NIP-98 signing, still send it. New clients should send NIP-98 instead, because this token can sign arbitrary events for the user.

## Routes

Public routes:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/` | Self-contained setup UI: Divine login, connect platforms, set posting switches. |
| `GET` | `/health` | Liveness JSON: `{ "ok": true, "service": "divine-connections", "release": "<deployed commit>" }`. |
| `GET` | `/platforms` | Provider readiness. HTML by default; JSON via `?format=json` or `Accept: application/json`. |
| `GET` | `/api/providers` | The provider-readiness JSON, the same as `/platforms?format=json`. |
| `GET` | `/provider-health` | The provider-readiness JSON plus each platform's observed `connection` and `publishing` health (`healthy`, `degraded`, or `unknown`) over the last 24 hours. |
| `GET` | `/readiness` | Operational readiness JSON: `ok`, `service`, `release`, and `checks` for the database, a scheduler heartbeat within the last five minutes, the alert webhook, and at least one operator pubkey. `200` when every check passes, `503` otherwise. |

OAuth callback (no credential; the request is authorised by the single-use OAuth `state` created at `/connections/:platform/start`):

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/connections/:platform/callback` | OAuth callback. Exchanges the provider code, stores encrypted tokens, and redirects to the stored return URL. |

Authenticated routes require one of the credentials described under [Authentication](#authentication):

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/connections` | List connected external accounts for the authenticated Divine pubkey. |
| `POST` | `/connections/:platform/start` | Create OAuth state and return an authorization URL. Body: `{ "returnUrl": "https://..." }`. |
| `DELETE` | `/connections/:platform/:connection_id` | Disconnect a platform account and stop future crossposts for it. |
| `GET` | `/preferences` | List per-platform posting preferences. |
| `PUT` | `/preferences/:platform` | Set `manual`, `automatic`, or `disabled` mode for a platform. |
| `POST` | `/videos/:event_id/crossposts` | Create or return idempotent manual crosspost jobs for selected platforms. |
| `POST` | `/videos/:event_id/auto-crosspost` | Client push path after a successful Divine publish; creates jobs for automatic-mode platforms. |
| `GET` | `/videos/:event_id/crossposts` | Read crosspost jobs for a Divine video. |
| `GET` | `/jobs/:job_id` | Read one job and its attempt history. |
| `GET` | `/support/:reference` | For a support reference (an OAuth attempt or job) owned by the caller, its diagnostic stages, outcomes, and times; `404` otherwise. Provider error details stay operator-only. |

Operator and webhook routes:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/operations` | Operator diagnostics page. The page itself is static; it loads data from `/operations/data` with an operator session token. |
| `GET` | `/operations/data` | Authenticated, and the caller's pubkey must be listed in `OPS_OPERATOR_PUBKEYS` (`403` otherwise). Returns the release, whether alerts are configured, provider health, recent diagnostics (optionally filtered by `?reference=`), alert state, and connection counts by platform and status. |
| `GET` | `/webhooks/instagram` | Meta's webhook subscription check: echoes `hub.challenge` when `hub.mode=subscribe` and `hub.verify_token` matches `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`; `403` otherwise. |
| `POST` | `/webhooks/instagram` | Meta webhook deliveries. Acknowledged with `200` but not consumed; crossposting does not depend on them. |

Clients see connection summaries, preferences, job summaries, normalized statuses, and external post IDs/URLs after success; platform OAuth and publishing internals stay server-side.

## Job lifecycle

Job statuses: `queued`, `uploading`, `dispatching`, `processing`, `posted`, `failed`, `needs_reauth`, `skipped`.

Normalized error codes: `rate_limited`, `provider_payment_required`, `provider_quota_exceeded`, `provider_upload_limit`, `needs_reauth`, `media_rejected`, `platform_review_required`, `processing_timeout`, `expired`, `not_connected`, `not_owner`, `not_eligible`, `unknown_platform_error`, `ambiguous_post_result`.

- Transient provider failures and processing polls use bounded application backoff: Crossposter sends a fresh delayed queue message, then acknowledges the current delivery. `message.retry()` is not used. Only unexpected infrastructure failures or a failed fresh-message send remain unacknowledged; Cloudflare retries those deliveries at most five times before moving them to the DLQ.
- Scheduled reconciliation recovers a stale X `uploading` claim only while the job is unexpired and the incremented retry count remains within the retry budget. An expired claim becomes `skipped`; a claim that exhausts the retry budget remains terminal `failed` with no `nextRetryAt`. A stale X `dispatching` claim has an unknown external outcome, so it becomes terminal `ambiguous_post_result` and requires manual reconciliation; it is never automatically reposted.
- Before publication dispatch, a provider HTTP 402 is `provider_payment_required`: the job fails with no retry, and a duplicate delivery does not reclaim it. Recovering it after the provider account is funded is a deliberate operator action. A 402 from X after the dispatch fence is still `ambiguous_post_result`. Pure status polls of accepted YouTube/TikTok/Snapchat publications retain their checkpoint and bounded polling on 402, as do YouTube status polls that hit `quotaExceeded`. Exhausted or expired billing- or quota-blocked polls become unknown/manual-reconciliation outcomes (`ambiguous_post_result`), never a reason to repost. Snapchat media-ready continuations cross an outward POST fence and retain that ambiguity protection.
- If token refresh or publishing returns an auth failure, the connection and job are marked `needs_reauth`; automatic jobs for that platform stop until the user reconnects. Manual retry after reconnect reuses the existing job where possible and preserves attempt history.
- Disconnecting relies on local D1 state to stop future Divine-initiated crossposts. Provider revocation, where supported, is called best-effort; a failed revocation does not keep local crossposting enabled.

## Queue operations and alerts

The watchdog alerts on two independent signals: a nonempty DLQ and D1 jobs that have been runnable for at least 15 minutes. Primary queue `oldestMessageTimestamp` is deliberately not an alert threshold because delayed retry messages can be old while their D1 `next_retry_at` is still in the future. Alert payloads contain only `service`, `observedAt`, `issue`, `backlogCount`, `backlogBytes`, and `overdueJobCount`; they never include job IDs, URLs, tokens, pubkeys, provider responses, callback state, or PKCE code verifiers.

Inspect DLQ messages and the corresponding aggregate D1 state before deciding how to recover them. Do not purge the DLQ as a routine response: determine whether the failure is infrastructure-only, confirm the job's current status and external posting outcome, and re-enqueue only when that outcome is safe and known.

To test the production notification path once without touching either queue, insert an opaque request into D1, wait for the next scheduled run and webhook receipt, then use count-only queries to confirm it was consumed:

```bash
npx wrangler d1 execute divine-crossposter --remote --command \
  "INSERT INTO operations_alert_tests (id, requested_at, consumed_at) VALUES (lower(hex(randomblob(16))), unixepoch(), NULL);"

npx wrangler d1 execute divine-crossposter --remote --json --command \
  "SELECT COUNT(*) AS pending_operations_tests FROM operations_alert_tests WHERE consumed_at IS NULL;"

npx wrangler d1 execute divine-crossposter --remote --json --command \
  "SELECT COUNT(*) AS recently_consumed_operations_tests FROM operations_alert_tests WHERE consumed_at >= unixepoch() - 900;"
```

The request stays unconsumed if either queue metrics lookup fails, the webhook secret is absent, or the webhook returns a non-2xx response. A successful receipt consumes only the oldest pending test request, after the webhook returns 2xx. The request ID is never included in the alert or logs.

One-shot alert delivery is at-least-once. Overlapping scheduled runs, or a webhook success followed by a D1 consume failure, can deliver the same sanitized `notification_test` more than once. Receivers should handle duplicates; Crossposter still conditionally consumes the pending row and never adds its request ID to the payload.

## Deployment

Merges to `main` deploy automatically through GitHub Actions (`.github/workflows/ci-deploy.yml`). Every pull request and push runs the `test` job on Node 24 (`npm ci`, `npm run typecheck`, `npm run test:once`). On push to `main`, the `deploy` job then:

1. Checks that the Cloudflare credentials and `OPS_ALERT_WEBHOOK_URL` Actions secrets are present, and that the Worker already has its `OPS_ALERT_WEBHOOK_URL` and `OPS_OPERATOR_PUBKEYS` secrets.
2. Applies remote D1 migrations to the shared `divine-crossposter` database with Wrangler.
3. Deploys the Worker with `npm run deploy`, recording the commit as `RELEASE_SHA`.
4. Smoke-tests `https://crossposter.divine.video`: `/health` reports `"ok":true`, the `divine-connections` service, and the commit just deployed as its `release`; then the home page renders, `/readiness` reports `"ok":true`, `https://verify.divine.video/health` answers 308 to the same path on `verifier.divine.video`, and `/api/providers` reports Instagram and X enabled.

The deploy job enters the `production` GitHub environment. `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` may therefore be repository secrets, production-environment secrets, or selected-organization secrets that include this repository. Keep the API token limited to the Divine account and these permissions: Account Settings Read, Workers Scripts Edit, D1 Edit, Queues Edit, and Workers Routes Edit for the `divine.video` zone only.

The separate `notify` job deliberately does not enter the production environment, so its `OPS_ALERT_WEBHOOK_URL` Actions secret must be a repository secret or a selected-organization secret. This is separate from installing the same secret name in the Worker with Wrangler. Because `notify` runs only for a workflow failure or an explicit notification test, a missing or inaccessible Actions webhook is itself reported as an error and fails the job. A failed pull request from a fork may therefore also fail `notify` when repository secrets are withheld; that visible failure is preferable to silently claiming notification succeeded.

### Safe production rollout

Use the reviewed branch for the safety deployment, but let the merge-to-`main` CI run be the sole activation of `ENABLE_X=true`:

1. Before any production change, record `rollout_started_at` as a Unix epoch, the current production Worker version, and the `origin/main` SHA in the private deployment checklist. The timestamp makes later database evidence specific to this rollout.
2. Create `divine-crossposter-jobs-dlq` if absent and apply migrations. Do not put any secret yet.
3. Deploy the reviewed branch with `ENABLE_X=false`. Verify the deployed version has the D1 binding, primary queue, DLQ binding, scheduled cron, five native retries, and the named DLQ; require the live platform JSON to report X disabled.
4. Only while that safety version is active, install the Worker `OPS_ALERT_WEBHOOK_URL` interactively, then require the live platform JSON to still report X disabled.
5. Only then replace `TWITTER_CLIENT_ID` and `TWITTER_CLIENT_SECRET` interactively from the one known matching X Developer Portal application, and again require X to remain disabled. Each `wrangler secret put` creates and deploys a Worker version, which is why the verified X-disabled safety version must be active before the first secret change.
6. Merge the reviewed branch. The normal CI deployment is the only step that restores the committed `ENABLE_X=true`, and its live smoke test must see X enabled.

Useful commands for the operator-controlled steps are:

```bash
rollout_started_at="$(date -u +%s)"
printf 'rollout_started_at=%s\n' "$rollout_started_at"

git fetch origin main
git rev-parse origin/main
npx wrangler deployments list --name divine-crossposter
npx wrangler queues list
npx wrangler d1 migrations list divine-crossposter --remote

npx wrangler queues create divine-crossposter-jobs-dlq # only if absent
npx wrangler d1 migrations apply divine-crossposter --remote
npx wrangler deploy --var ENABLE_X:false --message "X recovery safety version"
npx wrangler queues info divine-crossposter-jobs
npx wrangler queues info divine-crossposter-jobs-dlq
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  'https://crossposter.divine.video/platforms?format=json' \
  | jq -e '.platforms | any(.[]; .platform == "x" and .enabled == false)' >/dev/null

npx wrangler secret put OPS_ALERT_WEBHOOK_URL
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  'https://crossposter.divine.video/platforms?format=json' \
  | jq -e '.platforms | any(.[]; .platform == "x" and .enabled == false)' >/dev/null

npx wrangler secret put TWITTER_CLIENT_ID
npx wrangler secret put TWITTER_CLIENT_SECRET
npx wrangler secret list
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  'https://crossposter.divine.video/platforms?format=json' \
  | jq -e '.platforms | any(.[]; .platform == "x" and .enabled == false)' >/dev/null
```

After the CI deployment, not before, inspect both queues. Require exactly one producer and one consumer on `divine-crossposter-jobs`, `max_retries = 5`, and `divine-crossposter-jobs-dlq` as its dead-letter queue. Require one watchdog/metrics producer and no consumer on the DLQ:

```bash
npx wrangler queues info divine-crossposter-jobs
npx wrangler queues info divine-crossposter-jobs-dlq
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  https://crossposter.divine.video/health | jq -e '.ok == true' >/dev/null
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  'https://crossposter.divine.video/platforms?format=json' \
  | jq -e '.platforms | any(.[]; .platform == "x" and .enabled == true)' >/dev/null
```

### Real X authorization and manual post

After the live checks pass, sign in at the production setup page, connect X, and approve consent. Choose an original, non-archive kind-34236 video owned by that same Divine account. In the setup page's browser console, use the page's existing authenticated `api()` helper so the bearer token never leaves the page:

```js
await (async () => {
  const fullEventId = String(prompt('Full 64-hex Divine video event ID') || '').trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(fullEventId)) throw new Error('Expected a full 64-hex event ID')
  const source = await fetch('https://api.divine.video/api/videos/' + fullEventId).then((response) => response.json())
  const event = source.event || source
  if (event.id !== fullEventId || event.pubkey !== pubkey || event.kind !== 34236) {
    throw new Error('Video preflight did not match the signed-in owner and kind')
  }
  const created = await api('/videos/' + fullEventId + '/crossposts', {
    method: 'POST',
    body: JSON.stringify({ platforms: ['x'] }),
  })
  const xJob = created.jobs.find((job) => job.platform === 'x')
  if (!xJob) throw new Error('Crossposter did not return an X job')
  for (let poll = 0; poll < 120; poll += 1) {
    const current = await api('/jobs/' + xJob.id)
    if (current.job.status === 'posted') return current
    if (current.job.status === 'failed' && current.job.nextRetryAt === null) {
      throw new Error(current.job.errorCode || current.job.status)
    }
    if (['needs_reauth', 'skipped'].includes(current.job.status)) {
      throw new Error(current.job.errorCode || current.job.status)
    }
    await new Promise((resolve) => setTimeout(resolve, 5000))
  }
  throw new Error('X job did not finish within ten minutes')
})()
```

A retry-scheduled `failed` job with a non-null `nextRetryAt` continues polling; a terminal `failed` job has a null `nextRetryAt` and stops. Confirm the returned external URL locally, but do not paste tokens, OAuth codes, full pubkeys, job results, provider bodies, or callback data into terminals, chat, logs, or committed files.

Verify production outcomes with count-only D1 queries:

```bash
printf 'Recorded rollout start epoch: '
read -r rollout_started_at
case "$rollout_started_at" in
  ''|*[!0-9]*) echo 'rollout_started_at must be a Unix epoch' >&2; exit 1 ;;
esac

npx wrangler d1 execute divine-crossposter --remote --json --command \
  "SELECT COUNT(*) AS connected_x_oauth_attempts FROM oauth_attempts WHERE platform = 'x' AND status = 'connected' AND updated_at >= ${rollout_started_at};"
npx wrangler d1 execute divine-crossposter --remote --json --command \
  "SELECT COUNT(*) AS active_x_connections FROM connections WHERE platform = 'x' AND status = 'connected' AND updated_at >= ${rollout_started_at};"
npx wrangler d1 execute divine-crossposter --remote --json --command \
  "SELECT COUNT(*) AS complete_posted_x_jobs FROM jobs WHERE platform = 'x' AND status = 'posted' AND created_at >= ${rollout_started_at} AND updated_at >= ${rollout_started_at} AND length(external_post_id) > 0 AND external_post_url LIKE 'https://x.com/i/web/status/%';"
npx wrangler d1 execute divine-crossposter --remote --json --command \
  "SELECT COUNT(*) AS unsafe_x_attempts FROM job_attempts a JOIN jobs j ON j.id = a.job_id WHERE j.platform = 'x' AND a.created_at >= ${rollout_started_at} AND a.provider_response_json IS NOT NULL AND (a.status = 'posted' OR json_valid(a.provider_response_json) = 0 OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.provider_response_json) THEN a.provider_response_json ELSE '{}' END) WHERE key NOT IN ('mediaId', 'caption')));"
```

Expect at least one connected X attempt updated during this rollout, an active X connection updated during this rollout, a complete X job created and posted during this rollout, and zero unsafe X attempts created during this rollout. X processing checkpoints may contain only `mediaId` and `caption`; invalid JSON is unsafe, and posted attempts must have a null `provider_response_json`. Never select identifying columns for this verification.

### Notification checks

Test the GitHub notification without breaking a build or deploying:

```bash
git fetch origin main
expected_head_sha="$(git rev-parse origin/main)"
dispatch_started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
gh workflow run ci-deploy.yml --ref main -f test_failure_notification=true

run_id=''
for attempt in $(seq 1 30); do
  candidates="$(gh run list --workflow ci-deploy.yml --event workflow_dispatch --limit 50 \
    --json databaseId,createdAt,headSha)"
  run_id="$(printf '%s' "$candidates" | jq -r \
    --arg started "$dispatch_started_at" \
    --arg sha "$expected_head_sha" \
    '[.[] | select(.createdAt >= $started and .headSha == $sha)] | sort_by(.createdAt) | first | .databaseId // empty')"
  [ -n "$run_id" ] && break
  sleep 2
done
test -n "$run_id"
gh run watch "$run_id" --exit-status
```

Confirm receipt of the sanitized `notification_test`, then run the one-shot D1 watchdog test documented under Queue operations and alerts. Delivery is at-least-once, so the receiver must tolerate duplicates.

With an account administrator, query Cloudflare Notifications for alert types eligible for the Divine account. Create or verify an enabled Worker/edge-error policy scoped as narrowly as Cloudflare allows to this Worker or zone, use Cloudflare's test action, and confirm receipt and notification history. If no eligible Worker/edge-error type exists, record that product limitation instead of claiming the checkpoint passed. Record only the policy name, event type, scope, and receipt timestamp—never secrets, account identifiers, destination details, or payload bodies.

### Pause and rollback

For repeated invalid posts, bad external IDs, credential exposure, callback regression, or a rising DLQ, pause primary delivery before changing the Worker. Roll back to the recorded X-disabled safety version, then verify X is disabled and all D1, queue, DLQ, cron, retry, and dead-letter bindings remain present:

```bash
npx wrangler queues pause-delivery divine-crossposter-jobs
npx wrangler deployments list --name divine-crossposter
read -r "safety_version_id?Recorded X-disabled safety Worker version ID: "
test -n "$safety_version_id"
npx wrangler versions view "$safety_version_id" --name divine-crossposter
npx wrangler rollback "$safety_version_id" --name divine-crossposter --message "Disable X after recovery incident" --yes

curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  https://crossposter.divine.video/health | jq -e '.ok == true' >/dev/null
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  'https://crossposter.divine.video/platforms?format=json' \
  | jq -e '.platforms | any(.[]; .platform == "x" and .enabled == false)' >/dev/null
npx wrangler queues info divine-crossposter-jobs
npx wrangler queues info divine-crossposter-jobs-dlq
```

Inspect and preserve real primary-queue and DLQ messages while determining their external outcome. Never purge real messages. Resume only after deciding how existing X jobs should be handled with X disabled:

```bash
npx wrangler queues resume-delivery divine-crossposter-jobs
```

Use manual deployment only for local or non-production environments. Do not use it to activate X in production; follow the disabled-first rollout above and let merge-to-`main` CI be the sole activation:

```bash
npm run deploy
```

After deploy, check the live service:

```bash
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  "https://crossposter.divine.video/health"
curl --fail --silent --show-error --connect-timeout 5 --max-time 20 --retry 2 --retry-all-errors \
  "https://crossposter.divine.video/platforms?format=json"
```

Use Cloudflare logs/tail when validating OAuth callbacks, queue processing, and scheduled reconciliation. Keep provider token material and OAuth callback query strings out of logs.

---

Part of [Divine](https://divine.video) — your playground for human creativity · [Brand guidelines](https://github.com/divinevideo/brand-guidelines)

### Manual caption drafts

On the hosted setup page, select an eligible recent video and choose **Review** for a connected Reel or TikTok destination. Edit or paste plain text, then choose **Save caption and close**. Use **Resume caption** on that video to edit again. **Cancel** preserves the last save. **Discard saved caption** removes it and restores the source text.

- Only the caption is stored in localStorage, keyed by Divine public key, video event, platform, connection and external account. It survives sign-out in the same browser profile. Avoid shared browsers. Clearing site data removes local copies, including drafts for disconnected accounts and videos outside the recent list.
- Saving creates no job. Existing automatic sharing runs independently. Review again to send. TikTok obtains fresh account settings and requires fresh privacy and consent choices on every review. The browser clears an unchanged saved copy after it receives a matching active or posted job. Check job status if a request is interrupted.
- This flow uses a published, eligible Divine video. It has no media upload, cross-device sync, scheduling, agent access or provider activation. Stories have no caption. YouTube uploads retain the existing channel and visibility confirmation with a source-derived title and description.

For a Reel, authenticated `GET /videos/:event_id/instagram-preview` returns the source media URL, original caption, attribution, canonical video URL and account identifiers. On manual submission, send the full reviewed caption including attribution (maximum 2200 characters) in the optional `instagramReelOptions` object. The hosted form trims the edited text and includes attribution unless the canonical link is already present. The API rejects confirmed text that would change during formatting, including leading or trailing whitespace. This example uses the preview response and a short edited caption.

```js
const { connectionId, externalAccountId, attribution, videoUrl } = preview
const credit = editedText.includes(videoUrl) ? '' : attribution
const confirmedCaption = [editedText.trim(), credit].filter(Boolean).join('\n\n')
const body = { platforms: ['instagram'], instagramDestination: 'reel',
  instagramReelOptions: { connectionId, externalAccountId, confirmedCaption } }
```

A stale account or a changed default for a legacy Reel requires another review. Older clients can omit the options and keep the existing source caption behavior.

### Instagram destinations

The hosted crossposter offers a saved destination and an override on each video:

| API value | Result |
| --- | --- |
| `story` | Story; no caption or link sticker, expires after 24 hours |
| `reel` | Reel with `share_to_feed=false` |
| `reel_feed` | Reel with `share_to_feed=true` |

Save a default with authenticated `PUT /preferences/instagram`:

```json
{"mode":"automatic","instagramDestination":"story"}
```

Override it for one manual video with authenticated `POST /videos/:event_id/crossposts`:

```json
{"platforms":["instagram"],"instagramDestination":"reel_feed"}
```

Omitting the field on a preference update preserves its saved value. Manual posts use the override, then the saved default; automatic posts use the saved default. Existing preferences and jobs with no destination retain the previous Reel request. Invalid values and a destination without Instagram return HTTP 400. Jobs expose `instagramDestination` (null for legacy jobs). Each job stores its choice before queue dispatch, so later preference changes or duplicate submissions cannot change it.

Migration `0007_instagram_destinations.sql` adds two side tables; it does not alter the shared tables. Apply it before deploying the new Worker. Native clients can use the same additive API fields; their controls require a separate mobile integration.

Instagram Login requires a professional Creator or Business account. Stories must satisfy Meta's video limits (3–60 seconds, at most 100 MB, supported encoding). This service currently has no verified duration/encoding metadata, so Meta validates those constraints; the Worker does not transcode or silently switch formats. Verify placement with an authorized test account/video before declaring live rollout complete.

### Provider rollout checks

- **X:** Use the OAuth 2.0 client ID/secret, not the OAuth 1.0 consumer key/secret. Video uploads use `/2/media/upload/initialize`, `/{id}/append`, and `/{id}/finalize`; status polling uses `/2/media/upload`. Confirm app access and available API credits separately.
- **YouTube:** The OAuth grant needs both `youtube.upload` and `youtube.readonly`: upload permission alone cannot read the connected channel via `channels.list`. Existing grants must reconnect to add the channel-read scope. The OAuth client must be a web application with the exact YouTube callback above; enabling the Data API or installing an API key is insufficient.
- **TikTok:** Terminal `FAILED` upload status stops polling; `auth_removed` requests reconnection. Keep rollout disabled until Direct Post approval, credentials, verified source domain, and the required creator controls are ready. The implemented manual flow fetches fresh creator info, offers explicit per-post privacy/interaction/disclosure choices, and snapshots exact confirmed text (including empty text) without adding attribution. Duration comes from the eligible source event metadata; missing or excessive duration blocks posting. TikTok advertises `supportsAutomatic=false`; automatic preference updates are rejected and legacy automatic preferences are excluded. Unconfirmed legacy jobs fail before upload. Implementation and mocked tests do not establish production approval or successful live publishing.

Official contracts: [X media upload](https://docs.x.com/x-api/media/initialize-media-upload), [YouTube channel lookup](https://developers.google.com/youtube/v3/docs/channels/list), [TikTok publishing status](https://developers.tiktok.com/doc/content-posting-api-reference-get-video-status), [TikTok creator controls](https://developers.tiktok.com/doc/content-sharing-guidelines).


### YouTube visibility and processing

Save a visibility default with authenticated `PUT /preferences/youtube`:

```json
{"mode":"automatic","youtubePrivacyStatus":"private"}
```

Choose an audience for one manual video with authenticated `POST /videos/:event_id/crossposts`:

```json
{"platforms":["youtube"],"youtubePrivacyStatus":"unlisted","youtubeChannel":{"connectionId":"<connection_id>","channelId":"<external_account_id>"}}
```

Manual YouTube uploads require the connection ID and channel ID from authenticated
`GET /connections` for the channel shown at confirmation. The selected channel
is the connected YouTube account with the latest update, then creation time.
A stale or mismatched confirmation is rejected; reload and confirm again before uploading.

Accepted values are `private`, `unlisted`, and `public`. Invalid values, explicit
null, or a YouTube audience without YouTube selected return HTTP 400 before job
creation. Mode-only preference updates preserve the saved audience. Manual
uploads use the override, then the saved preference, then
`YOUTUBE_DEFAULT_PRIVACY_STATUS` (private when unset). Automatic uploads use the
saved preference or configured default. Connecting an account alone never
publishes a video.

Migration `0009_youtube_options.sql` adds side tables only; apply it before the
Worker update. New jobs expose immutable `youtubePrivacyStatus` and
`youtubeTitle` snapshots. Duplicate requests return the original choice. Existing
jobs without options keep configured privacy behavior. The title comes from the
source title or original description, without attribution, and retains whole
Unicode graphemes within YouTube's 100-character limit. Descriptions preserve
source text and attribution within 5000 UTF-8 bytes; longer text is shortened
without splitting graphemes. YouTube forbids `<` and `>` in descriptions; those
uploads fail with an actionable message rather than silently rewriting the text.

An accepted upload remains `processing` until `videos.list` confirms successful
processing, a processed upload, and the selected effective privacy. Private
success reads “Uploaded privately,” unlisted success reads “Uploaded unlisted,”
and public success reads “Published publicly.” Destination links use the
canonical YouTube watch URL; private links still require authorized access.
YouTube decides Shorts classification. Missing or unknown status never counts
as success, and provider processing rejection or audience mismatch is a failure.

The dispatch fence is persisted before the final upload request. An interruption
or missing returned video ID requires manual reconciliation; the service will
not blindly create another upload. Once accepted, the ID is stored before any
poll. Poll errors and processing timeouts never cause re-upload of that video.
Resumable session URLs must use Google's documented HTTPS upload endpoint, and
upload redirects are rejected before credentials can be forwarded elsewhere.

YouTube remains disabled in checked-in configuration. OAuth credentials,
provider review/access restrictions, and an explicitly authorized real upload
are still rollout dependencies. A Google project or API key does not
establish OAuth publishing readiness. No live upload was performed for this
implementation.

Contracts: [YouTube video resource](https://developers.google.com/youtube/data/reference/rest/v3/videos),
[video status lookup](https://developers.google.com/youtube/data/reference/rest/v3/videos/list),
and [resumable upload protocol](https://developers.google.com/youtube/data/guides/using_resumable_upload_protocol).


### TikTok manual Direct Post setup and API

Keep `ENABLE_TIKTOK=false` until a maintainer verifies the production app owner,
`video.publish` approval, callback registration and ownership of the actual media
URL domain/prefix. Login Kit/profile approval alone is insufficient. An unaudited
app is restricted to private accounts and Only me posts; verify the approved app's
visibility permissions before enabling it. No live upload has been performed for
this implementation.

Apply additive migration `0010_tiktok_options.sql` before deploying this code.
`GET /connections/tiktok/creator-info` requires authentication, refreshes an
expired connection token, and returns `{ connectionId, creatorInfo }` with safe
current account/settings fields. `GET /videos/:event_id/tiktok-preview` returns
owner-validated source caption, media URL and duration without enqueueing or
uploading. Both routes are part of the publishing API; `verify.divine.video`,
which only redirects to the verifier, does not serve them. Missing source
duration is an eligibility error, even if a client supplies its own duration.

The hosted page fetches both resources when opening its Post to TikTok dialog.
It shows the account nickname, playable preview, editable original Divine text,
provider privacy options with no default, and unchecked interaction controls.
Forbidden interactions are disabled. Commercial disclosure starts off; enabling
it requires Your brand and/or Branded content. Branded content needs public or
friends visibility and the branded-content declaration. The declaration links to
TikTok's music confirmation and, when applicable, branded-content policy. Nothing
is uploaded before explicit submission.

Send `tiktokPostOptions` alongside `platforms: ["tiktok"]` to
`POST /videos/:event_id/crossposts`:

```json
{
  "platforms": ["tiktok"],
  "tiktokPostOptions": {
    "connectionId": "connection-id-returned-by-creator-info",
    "creatorInfo": {
      "creator_username": "synthetic.creator",
      "creator_nickname": "Synthetic Creator",
      "privacy_level_options": ["SELF_ONLY"],
      "comment_disabled": false,
      "duet_disabled": true,
      "stitch_disabled": true,
      "max_video_post_duration_sec": 60
    },
    "privacyLevel": "SELF_ONLY",
    "allowComment": false,
    "allowDuet": false,
    "allowStitch": false,
    "commercialContent": false,
    "brandOrganic": false,
    "brandContent": false,
    "confirmedCaption": "Creator-edited text, or an empty string",
    "musicUsageConfirmed": true,
    "brandedContentConfirmed": false
  }
}
```

Replace the synthetic `connectionId` and `creatorInfo` example with the values returned by GET.
The API re-fetches current TikTok settings and validates the source duration.
The first usable URL and its hash come from one selected media descriptor;
multiple URLs inside that descriptor may represent streaming/fallback aliases of
the same clip. A unique measured event-level duration is accepted for one
unambiguous source group, as emitted by Divine mobile. Conflicting duration
metadata or duration borrowed from a distinct rendition is rejected. Legacy
top-level metadata must likewise identify an unambiguous source and duration. A
changed connection/account or settings requires a new preview/confirmation; a
settings change returns `409 tiktok_confirmation_changed`. Confirmed captions
longer than 2200 UTF-16 characters are rejected, never silently truncated. Jobs
freeze the confirmed options and server-derived duration in `tiktok_job_options`;
duplicates keep the original snapshot. The publisher rechecks provider settings,
uses the confirmed choices, polls processing, rejects provider errors in HTTP 200
responses, and fences ambiguous dispatches against blind retry.

Provider references: [creator info](https://developers.tiktok.com/docs/en/content-posting-api-reference-query-creator-info),
[Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post),
[required controls and consent](https://developers.tiktok.com/docs/en/content-sharing-guidelines).

### Snapchat Public Profile publishing (disabled)

Snapchat supports public Spotlight and public Story destinations. It does not
support private/friends Stories or Login Kit publishing. Both
`ENABLE_SNAPCHAT` and `SNAPCHAT_PUBLIC_PROFILE_APPROVED` remain `false`.
Configuration also requires `SNAPCHAT_CLIENT_ID` and `SNAPCHAT_CLIENT_SECRET`
from a team-owned Business Manager OAuth app. Public Profile API allowlisting
and actual publishing permission must be independently confirmed before the
approval flag is set. Credential presence and the `snapchat-profile-api` scope
alone are not proof of publishing approval.

Register the exact callback:
https://crossposter.divine.video/connections/snapchat/callback

OAuth creates a connection with posting off and an unconfirmed public profile.
On the authenticated publishing host:

- `GET /connections/snapchat/:connection_id/profiles` returns the token's own
  profile and authorized profiles in its associated organization when accessible.
  It returns only profile ID/name/display name, never credentials. Organization-only
  users without an own public profile are not supported by this discovery flow.
- `POST /connections/snapchat/:connection_id/profile` with
  `{"profileId":"<authorized-profile-uuid>","confirmed":true}` rechecks current
  authorization and explicitly confirms the destination. Changing it sets mode
  to manual; automatic posting requires a new opt-in. Existing jobs keep their
  original profile and cannot post through a newly selected profile.
- `PUT /preferences/snapchat` accepts
  `{"mode":"automatic","snapchatDestination":"story"}`. Modes remain
  `disabled`, `manual`, `automatic`. Destination defaults to `spotlight`.
- `POST /videos/:event_id/crossposts` accepts
  `{"platforms":["snapchat"],"snapchatProfile":{"connectionId":"<confirmed-connection-id>","profileId":"<confirmed-profile-uuid>"},"snapchatDestination":"story"}`.
  The confirmed identity must match the current selection; missing or stale consent
  returns HTTP 409 and requires fresh confirmation. The profile, override and
  authoritative duration/dimensions are frozen in additive job-options storage.
  Duplicate requests retain the original destination. Invalid/foreign options
  return HTTP 400. `verify.divine.video` does not serve profile selection routes.
- Discovery permission loss marks only the matching connection for reconnection.
  Confirming a profile writes no verification badge.

Spotlight uses the first 160 Unicode code points of original Divine text, without
adding attribution text; the separate supported `link` field always carries the
full Divine source URL. Locale is currently `en_US`. Public Stories use the source
link and no textual caption/overlay. Nothing transcodes or changes destination.

Eligibility requires authoritative metadata bound to the selected source group:
portrait MP4 of at least 540×960 pixels, 6–60 seconds for Spotlight or 5–60 for
Story. The service conservatively caps plaintext at 16 MiB to fit Worker memory;
Snap's documented multipart API supports larger files. Missing/conflicting
metadata is rejected. Automatic ineligibility is recorded as a failed job while
other opted-in providers continue.

Media is encrypted using fresh AES-256-CBC key/IV and uploaded in at most 8 MiB
parts, then finalized. Returned upload paths must name the exact profile/media
on the Snapchat API host; authenticated redirects are rejected. Encryption
material and upload paths never enter job checkpoints or diagnostics. Interrupted
partial uploads restart unpublished media; finalized media is durable and reused.
There is no persistent partial-chunk resume. Finalized media older than 23 hours
is rejected before dispatch rather than risking the provider's 24-hour expiry.

Publication is fenced durably before the outward POST. Unknown dispatch outcomes
require manual reconciliation and never replay. An explicit permission denial
requires reconnection. Accepted Spotlight remains processing until readback says
`LIVE`; rejection is terminal. A Story POST supplies no post ID, so processing
continues until a fresh snap is read back with the exact immutable Divine link.
Readback examines at most ten public stories and one hundred snaps per story;
absence of a match remains processing and eventually times out. This can miss
very high-volume profiles. The API does not return a public permalink, so neither destination generates one.
A stable provider post ID is retained; the creator can check it in Snapchat.

Before enabling, follow [the Snapchat rollout checklist](docs/snapchat-rollout.md).
These implementation tests are not production approval or evidence of a live post.
