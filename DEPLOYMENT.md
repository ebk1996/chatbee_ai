# ChatBee AI — Cloudflare deployment architecture and release gates

ChatBee AI is a full-stack application: the React client is built from app/, and the Node/Express API in server/ serves the built client and same-origin /chatapi/* routes. Do not publish only the React build as production.

## Canonical production hostname

https://chatbee-ai.apps.novacode.win/

Keep the frontend and /chatapi/* on this same origin. Route the hostname to a Cloudflare Worker that forwards requests to the ChatBee Cloudflare Container. Do not switch to the old chatbee.apps.novacode.win hostname or create an unrelated API hostname unless the application is deliberately changed to support cross-origin API requests.

## Target Cloudflare architecture

- **Cloudflare Worker + Container:** build the existing repository Dockerfile as a Cloudflare Container and put a small Worker/Durable Object proxy in front of it. The Worker owns the custom-domain route and forwards incoming requests to the container, preserving paths, methods, headers, cookies, and streaming responses.
- **Static assets:** initially keep the compiled React app served by the existing Express container. This preserves the current same-origin /chatapi/* contract and avoids a frontend/API split during the repair.
- **Durable relational data:** move the Knex database and login-session store off the container's local filesystem before production. Container disks are ephemeral and must not be treated as durable storage. The repository already includes the pg driver; use a managed PostgreSQL endpoint and configure the application to connect to it securely.
- **Object storage:** use Cloudflare R2 through its S3-compatible API for shared objects. Configure the S3 endpoint, access key, secret, bucket, and region via runtime secrets. Do not rely on the local SQLite object store for production.
- **Secrets:** supply AUTH_SECRET, database credentials, R2 credentials, and any provider keys through Cloudflare Worker/Container secrets. Never commit them or bake them into the Docker image or frontend bundle.
- **Health:** retain the existing /chatapi/health endpoint and use it for container readiness and post-deploy smoke tests.

## Cloudflare prerequisites

- A Cloudflare account with the Workers Paid plan and Containers enabled.
- The novacode.win zone active in the intended Cloudflare account, with permission to attach chatbee-ai.apps.novacode.win as a Worker custom domain/route.
- A Cloudflare API token stored as a protected GitHub Actions secret (or use Cloudflare Workers Builds connected to this repository).
- A managed PostgreSQL database and an R2 bucket provisioned before enabling production traffic.

Cloudflare Containers run the Docker workload, but their local disk is ephemeral by default. Do not deploy the current SQLite-backed configuration to production and assume user accounts, sessions, chats, or shared objects will survive container sleep, restart, or replacement.

## Required implementation work

1. Add the Cloudflare Worker/Durable Object Container entry point and Wrangler configuration, using the repository Dockerfile.
2. Configure the Worker custom domain for chatbee-ai.apps.novacode.win; preserve the existing application path layout.
3. Add PostgreSQL-backed Knex configuration from runtime environment variables and replace the SQLite session store with a PostgreSQL session store.
4. Configure the existing S3 object-store adapter for the R2 S3 endpoint and credentials; make production fail closed if required persistence settings are missing.
5. Add CI for frontend build, backend type/build checks, Docker image build, and security scanning.
6. Add a staging deployment/smoke test before the production hostname is switched.

## Production release gates

- [ ] Cloudflare Worker and Container deployment succeeds.
- [ ] The custom hostname resolves to the intended Worker and HTTPS is valid.
- [ ] / serves the ChatBee UI and /chatapi/health returns a healthy response through the custom hostname.
- [ ] Registration, login, logout, cookie/session persistence, and chat synchronization work over HTTPS.
- [ ] PostgreSQL data and sessions survive container restarts and replacement.
- [ ] R2 reads/writes work using the configured S3-compatible endpoint.
- [ ] No user data is stored only on the container's ephemeral local disk.
- [ ] Provider proxy routes remain disabled unless per-tenant metering, hard spend limits, and abuse controls are active.
- [ ] Dependency, container, and application security checks pass.
- [ ] Production traffic is switched only after all checks pass.

## Current status

This file records the intended Cloudflare architecture and correct production hostname. It does not claim that Cloudflare resources have been provisioned, credentials are available, a deployment has succeeded, or production traffic has been switched.
