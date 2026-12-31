# Deployment architecture and release gates

ChatBee AI is a full-stack application with an `app/` frontend and `server/` backend plus a Dockerfile. It must be deployed as coordinated frontend and API services; publishing the repository root as a static site would be incorrect.

## Proposed product hostname
`chatbee.apps.novacode.win` (frontend) and `api.chatbee.apps.novacode.win` (API), subject to DNS and API-origin configuration.

## Required before production
- Inspect and document all server routes, authentication, model/provider configuration, and persistence.
- Move secrets to the hosting platform; never bake them into the image or frontend bundle.
- Configure CORS, rate limits, request-size limits, health checks, and structured logs.
- Run dependency, container, and application security checks.
- Deploy the container to a supported container host; Cloudflare Pages alone does not run this Docker backend.
- Configure frontend API origin and verify end-to-end sign-in and chat.

## Status
Deployment is blocked pending backend/runtime and secrets review. No live URL is claimed.
