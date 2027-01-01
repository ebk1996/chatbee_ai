# Build the React client without shipping the build toolchain.
FROM node:20-bookworm-slim AS client-build
WORKDIR /workspace/app
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY app/package.json ./
RUN npm install --no-audit --no-fund
COPY app/ ./
ENV CI=false
RUN npm run build

# Install server dependencies on the same Node/Linux ABI as the runtime.
FROM node:20-bookworm-slim AS server-deps
WORKDIR /workspace/server
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Small production image. No CUDA, NVM bootstrap, compiler, or frontend toolchain.
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV PORT=3001
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/data \
    && chown -R node:node /app

COPY --from=server-deps --chown=node:node /workspace/server/node_modules ./node_modules
COPY --from=server-deps --chown=node:node /workspace/server/package.json ./package.json
COPY --chown=node:node server/tsconfig.json ./tsconfig.json
COPY --chown=node:node server/src ./src
COPY --from=client-build --chown=node:node /workspace/app/build ./public
COPY --chown=node:node server/generate-self-signed-certificate.sh ./generate-self-signed-certificate.sh

USER node
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/chatapi/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start"]
