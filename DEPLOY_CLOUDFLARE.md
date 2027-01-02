# ChatBee — Cloudflare full-stack deployment

Canonical production URL: https://chatbee-ai.apps.novacode.win/

**Cloudflare is the only supported production host for this repository.** The production hostname is routed in full through the Cloudflare Worker. The Worker forwards requests to one Durable Object-managed Cloudflare Container, which serves both the compiled React application at `/` and the Express API under `/chatapi/*`. There is no Cloudflare Pages split and no second API hostname.

## Architecture

- Cloudflare Worker route: `chatbee-ai.apps.novacode.win/*`.
- Durable Object: `ChatBeeBackend`, which owns the container lifecycle.
- Cloudflare Container: serves the React build and Express API on port `3001`.
- PostgreSQL: durable accounts, chats, messages, and server-side sessions.
- Cloudflare R2: S3-compatible object storage.
- Browser: frontend and API share the same HTTPS origin; API calls use `/chatapi/*`.

The Worker forwards the original public host/protocol/client IP headers so secure cookies and rate limiting work behind the proxy. The container starts fail-closed if its required runtime credentials are missing.

## One-time infrastructure prerequisites

Before deploying, provision these resources in the NOVA Cloudflare account:

1. A Workers Paid plan with Containers enabled.
2. The `novacode.win` zone active in the account, with permission to register the Worker route for `chatbee-ai.apps.novacode.win/*`.
3. A production PostgreSQL database reachable from Cloudflare Containers. Keep the connection string private and require TLS.
4. An R2 bucket for ChatBee objects.
5. An R2 S3 API credential scoped to that bucket.
6. A Cloudflare API token with permission to deploy Workers/Containers and manage the Worker route in the `novacode.win` zone.

The repository does not create PostgreSQL or R2 resources automatically. The database and bucket must exist before production deployment.

## Required GitHub Actions secrets

In GitHub, open **ebk1996/chatbee_ai → Settings → Secrets and variables → Actions**, then add all seven repository secrets below. Never paste their values into chat, commit them, or put them in the React bundle.

| Secret | Required value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token with Worker/Container deployment and zone Worker-route permissions |
| `CHATBEE_AUTH_SECRET` | Long, cryptographically random persistent session secret; keep it stable across deploys |
| `CHATBEE_DATABASE_URL` | Production PostgreSQL connection URL reachable from the Container |
| `CHATBEE_R2_BUCKET` | Existing R2 bucket name |
| `CHATBEE_R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `CHATBEE_R2_ACCESS_KEY_ID` | R2 S3 API access key ID |
| `CHATBEE_R2_SECRET_ACCESS_KEY` | R2 S3 API secret access key |

The release workflow checks for all seven values before deploying and reports missing secret names only. It does not print secret values.

## Release and verification

1. Pull requests build the production Docker image, start it against isolated CI PostgreSQL, test the frontend and API, exercise registration/login/logout/session cookies, and validate the Wrangler configuration.
2. A push to `master` (or a manual dispatch on `master`) runs the production release after validation.
3. The workflow deploys the Worker, Container image, and runtime secrets.
4. The production smoke test must confirm both:
   - `https://chatbee-ai.apps.novacode.win/` serves the ChatBee frontend.
   - `https://chatbee-ai.apps.novacode.win/chatapi/health` returns JSON with `status: ok`.

Before calling ChatBee production-ready, manually verify registration, login/logout, a chat completion using a user-supplied provider key, and session persistence across a Container restart.

## Security and product boundaries

- Never use ephemeral container disk as the production database.
- Do not add shared provider API keys to the server until per-tenant metering, hard spend limits, abuse controls, and billing enforcement are implemented and reviewed.
- ChatBee is not yet a multi-tenant enterprise SaaS. Team workspaces, organization roles, tenant isolation, centralized usage metering, SSO, and enterprise audit controls must not be advertised as available until implemented and validated.
- Preserve the upstream MIT license and attribution obligations.
- Do not treat a successful CI container smoke test as proof of a production deployment.
