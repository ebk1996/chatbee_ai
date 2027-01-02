# ChatBee — Cloudflare full-stack deployment

Canonical application URL: https://chatbee-ai.apps.novacode.win/

The application uses a deliberate same-origin split:
- **Cloudflare Pages** serves the prebuilt React frontend at `/` and its static asset paths.
- **A Cloudflare Worker + Container** handles only `/chatapi/*` on the same hostname and forwards those requests to the Express API.
- The React shell sets `window.AUTH_PROVIDER="local"`, so account/session calls go to the same-origin API route instead of silently running in browser-only mode.

This keeps the existing Pages hostname and avoids a second API hostname, cross-origin cookies, or replacing the current frontend deployment.

## Why previous releases were non-functional

The static Pages artifact previously omitted `window.AUTH_PROVIDER`, intentionally disabling account/session polling because no Express API had been deployed. The backend existed in `ebk1996/chatbee_ai`, but the production hostname was not routed to it. Fixing only the React UI or Dockerfile could not restore login, session state, chat synchronization, or server-side routes.

## Cloudflare prerequisites

- Workers Paid plan with Containers enabled in the NOVA Cloudflare account.
- The `novacode.win` zone active in that account, with permission to create a Worker route for `chatbee-ai.apps.novacode.win/chatapi/*`.
- A Cloudflare API token with Worker deployment and Container permissions, stored as the GitHub Actions secret `CLOUDFLARE_API_TOKEN`.
- A PostgreSQL database reachable from Cloudflare Containers.
- An R2 bucket and S3-compatible access credentials.

The Cloudflare account ID is the non-secret NOVA account identifier already used by the NOVA Fleet deployment workflow.

## Required GitHub Actions secrets

Set these secrets in the `ebk1996/chatbee_ai` repository before merging to `master`:

| Secret | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token with Worker/Container deployment and zone Worker-route permissions |
| `CHATBEE_AUTH_SECRET` | Long random persistent session secret; do not rotate during ordinary deploys |
| `CHATBEE_DATABASE_URL` | PostgreSQL connection string for the production database |
| `CHATBEE_R2_BUCKET` | Existing R2 bucket name |
| `CHATBEE_R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `CHATBEE_R2_ACCESS_KEY_ID` | R2 S3 API access key ID |
| `CHATBEE_R2_SECRET_ACCESS_KEY` | R2 S3 API secret access key |

Do not put provider API keys in the client bundle. The app uses user-supplied provider credentials (BYOK); server-side shared provider proxy routes remain disabled unless per-tenant metering, spend limits, and abuse controls are separately implemented and reviewed.

## Runtime behavior

- The Worker intercepts only `/chatapi/*`; Pages continues to serve `/` and static assets.
- The Worker waits for `/chatapi/health` on the Container before forwarding API requests.
- PostgreSQL stores accounts, chats, messages, sync updates, and server sessions.
- R2 stores shared objects through the S3-compatible API.
- Local SQLite remains available for development and isolated CI smoke tests only.
- Production startup fails closed when PostgreSQL, R2, or the persistent auth secret is missing. It must never silently fall back to ephemeral Container storage.
- One named Durable Object routes requests to one Container instance. Database and object data survive Container replacement because they live in external durable services.

## Release sequence

1. Pull requests build the Docker image, start it with isolated test storage, verify API health, frontend response, and security headers, and validate the Wrangler configuration.
2. The backend Worker deploys with runtime secrets and registers the `/chatapi/*` route.
3. The static frontend is published with `window.AUTH_PROVIDER="local"`.
4. Production smoke tests verify both the Pages frontend and the API health endpoint through the canonical hostname.
5. Before calling ChatBee production-ready, manually verify registration, login/logout, a chat completion using a user-supplied provider key, and session persistence across a Container restart.

## Important

This deployment does not create a PostgreSQL database or R2 bucket. Provision those resources in the NOVA Cloudflare account (or use an existing managed PostgreSQL service), then add the corresponding secrets above. Never enable the server-backed frontend until the API route and durable storage are ready.
