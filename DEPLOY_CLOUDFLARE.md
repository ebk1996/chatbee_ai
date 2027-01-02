# ChatBee — Cloudflare full-stack deployment

Canonical production URL: https://chatbee-ai.apps.novacode.win/

ChatBee must be deployed as one full-stack service. The React client and Express API are built into the same Docker image and served by the same Express process. A Cloudflare Worker routes the complete hostname to a Cloudflare Container. This preserves the application's same-origin `/chatapi/*` contract for login, sessions, chat sync, sharing, health checks, and provider routes.

## Why the previous Pages deployment was not a complete release

The separate `chat-gpt-enhanced-main-build` repository is a static frontend artifact. Its deployment intentionally omits the Express server and disables server-backed authentication. Deploying that artifact alone cannot provide the API, accounts, sessions, or synchronization. Do not use that Pages-only deployment as the production ChatBee release.

## Cloudflare prerequisites

- Workers Paid plan with Containers enabled in the NOVA Cloudflare account.
- The `novacode.win` zone active in that account, with permission to attach `chatbee-ai.apps.novacode.win` as a Worker custom domain.
- A Cloudflare API token with Worker deployment and Container permissions, stored as the GitHub Actions secret `CLOUDFLARE_API_TOKEN`.
- A PostgreSQL database with network access from Cloudflare Containers.
- An R2 bucket and S3-compatible access credentials.

The account ID is the non-secret NOVA account identifier already used by the NOVA Fleet deployment workflow.

## Required GitHub Actions secrets

Set these secrets in the `ebk1996/chatbee_ai` repository before merging to `master`:

| Secret | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token with Worker/Container deployment and custom-domain permissions |
| `CHATBEE_AUTH_SECRET` | Long random persistent session secret; do not rotate during ordinary deploys |
| `CHATBEE_DATABASE_URL` | PostgreSQL connection string for the production database |
| `CHATBEE_R2_BUCKET` | Existing R2 bucket name |
| `CHATBEE_R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `CHATBEE_R2_ACCESS_KEY_ID` | R2 S3 API access key ID |
| `CHATBEE_R2_SECRET_ACCESS_KEY` | R2 S3 API secret access key |

Do not put provider API keys in the client bundle. Server-side OpenAI/ElevenLabs proxy routes remain disabled unless per-tenant metering, spend limits, and abuse controls are separately implemented and reviewed.

## Runtime behavior

- `/chatapi/health` is the readiness check used by the Worker before forwarding user traffic.
- PostgreSQL stores accounts, chats, messages, sync updates, and server sessions.
- R2 stores shared objects through the S3-compatible API.
- Local SQLite remains available for development and isolated CI smoke tests only.
- Production startup fails closed when PostgreSQL, R2, or the persistent auth secret is missing. It must never silently fall back to ephemeral container storage.
- One named Durable Object routes requests to one Container instance. The database and object store are external durable services, so replacing the Container does not erase application data.

## Release sequence

1. Pull requests build the Docker image, start it with isolated test storage, verify the API health route, frontend response, and security headers, and validate the Wrangler configuration.
2. A merge to `master` deploys the Worker and Container.
3. The deployment workflow applies runtime secrets and then checks both `/` and `/chatapi/health` on the canonical hostname.
4. Do not call ChatBee production-ready until the workflow is green and registration, login/logout, a chat completion using a user-supplied provider key, and session persistence across a Container restart have been manually verified.

## Important

This deployment does not create a PostgreSQL database or R2 bucket. Provision those resources in the NOVA Cloudflare account (or use an existing managed PostgreSQL service), then add the corresponding secrets above. Never route real users to a release with missing persistence resources.
