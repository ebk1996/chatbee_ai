# ChatBee AI — Railway deployment runbook

This repository contains a React client and an Express/TypeScript server. Deploy them together as one Docker service initially; the server serves the built client and exposes the `/chatapi/*` API.

## What this deployment changes

- Replaces the Node 19 + CUDA/NVM image with a Node 20 multi-stage image.
- Builds the React client separately and copies only its production output.
- Installs server production dependencies with the committed lockfile.
- Runs as the unprivileged `node` user.
- Enables Helmet's baseline HTTP security headers (with CSP deferred for a separately reviewed policy because the current client shell uses inline bootstrap code and third-party assets).
- Adds a container health check at `/chatapi/health`.
- Keeps SQLite data under `/app/data`; mount persistent storage there before accepting real users.

This is a deployment foundation, not a claim that the product is already a multi-tenant enterprise SaaS.

## Hosting boundary

The React client and API are coupled: browser requests use same-origin `/chatapi/*` routes, and the Express server serves the built client. A Vercel deployment of `app/` alone is only a static frontend preview; it does not host the Express API and must not be treated as a working production deployment unless `/chatapi/*` is routed to a separately deployed, healthy ChatBee API. The supported all-in-one deployment in this repository is the Docker service described below.

## Deploy with Railway

1. Connect this GitHub repository to a new Railway project.
2. Select the `release/railway-chatbee` branch for the first review deployment. Do not switch production traffic until the smoke test passes.
3. Use the repository Dockerfile (the included `railway.toml` selects it).
4. Set `AUTH_SECRET` to a long, random, persistent secret. Do not rotate it on every deploy; doing so invalidates existing sessions.
5. Set `PORT` only if the platform does not inject it automatically. The server defaults to `3001`.
6. Attach a persistent volume mounted at `/app/data`. Without this, local SQLite accounts, sessions, and chat data may be lost on redeploy.
7. Configure a custom domain and HTTPS in Railway. Do not enable the app's self-signed TLS mode behind Railway's TLS termination.
8. Wait for the platform health check to pass, then verify `/chatapi/health` returns JSON with `status: ok`.

## Configuration

The server reads optional YAML from `/app/data/config.yaml` (or the path in `CHATWITHGPT_CONFIG_FILENAME`). The file is intentionally excluded from the image and Git.

Example baseline:

```yaml
rateLimit:
  windowMs: 60000
  max: 100
database:
  client: sqlite3
  connection:
    filename: /app/data/chat.sqlite
  useNullAsDefault: true
```

The `AUTH_SECRET`, `RATE_LIMIT_WINDOW_MS`, and `RATE_LIMIT_MAX` environment variables are also supported.

Auth0 is enabled only when `auth0.clientID`, `auth0.issuer`, and `publicSiteURL` are configured. Set the public URL to the exact HTTPS domain and configure the matching Auth0 callback/logout URLs.

## Important commercial and security gates

- Do not add a shared OpenAI or ElevenLabs API key to the server config for a public multi-customer launch until per-tenant usage metering, hard spend limits, abuse controls, and billing enforcement exist. Otherwise one tenant can consume another tenant's budget.
- The current application is a general-purpose AI chat client. Team workspaces, role-based access, tenant isolation, admin audit logs, SSO enforcement, billing, and enterprise data-retention controls must be implemented and tested before selling it as an enterprise workspace.
- Review the upstream license and attribution obligations before distributing a branded commercial derivative.
- SQLite on a single persistent volume is suitable only for an initial low-volume single-instance deployment. Use managed PostgreSQL and object storage before horizontal scaling or production workloads that require high availability.
- Review session cookie settings, CSRF protections, password reset flows, registration abuse controls, and security headers before public launch.
- Keep all credentials in Railway's encrypted variables or mounted secret files. Never commit secrets.

## Release checklist

- [ ] Docker image builds successfully in CI (a GitHub Actions job with no assigned runner is infrastructure failure, not a passing build).
- [ ] Frontend and API are served from the same HTTPS origin, or `/chatapi/*` is explicitly routed to the healthy API service.
- [ ] Health check passes after deployment.
- [ ] Persistent volume survives a redeploy.
- [ ] Registration, login, logout, and session persistence are tested over HTTPS.
- [ ] OpenAI/ElevenLabs proxy routes are disabled unless budget controls and metering are active.
- [ ] Auth0 callback URLs and allowed origins match the production domain.
- [ ] Dependency and container vulnerability scans pass.
- [ ] Tenant isolation, data deletion, and backup/restore tests pass.
- [ ] Production domain is switched only after all checks pass.
