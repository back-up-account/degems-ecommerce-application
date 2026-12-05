FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

FROM base AS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY apps/dispatch/package.json apps/dispatch/package.json
COPY apps/storefront/package.json apps/storefront/package.json
RUN pnpm install --frozen-lockfile --filter @degems/storefront... --filter @degems/api...

FROM dependencies AS build
ARG BACKEND_API_URL
ARG STOREFRONT_URL
ENV BACKEND_API_URL=${BACKEND_API_URL}
ENV STOREFRONT_URL=${STOREFRONT_URL}
COPY . .
RUN pnpm db:generate && pnpm --filter @degems/storefront build
RUN test -f apps/storefront/.next/standalone/apps/storefront/server.js

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
WORKDIR /app
RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build --chown=node:node /workspace/apps/storefront/.next/standalone ./
COPY --from=build --chown=node:node /workspace/apps/storefront/.next/static ./apps/storefront/.next/static
COPY --from=build --chown=node:node /workspace/public ./apps/storefront/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/storefront/server.js"]
