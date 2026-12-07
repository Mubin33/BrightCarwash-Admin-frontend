# syntax=docker/dockerfile:1

# Pin the multi-platform Node image so builds use a reviewed, reproducible base.
ARG NODE_IMAGE=node:24-alpine@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53

# pnpm toolchain shared by the deps and builder stages (never shipped in the runtime image).
# Keep PNPM_VERSION in step with the pnpm major used by CI (.github/workflows/ci.yml).
FROM ${NODE_IMAGE} AS pnpm
ARG PNPM_VERSION=11.28.8
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g "pnpm@${PNPM_VERSION}" && npm cache clean --force
WORKDIR /usr/src/app

FROM pnpm AS deps
# Same lockfile, overrides and settings as CI, so the image cannot drift from what CI tested.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

FROM pnpm AS builder
COPY --from=deps /usr/src/app/node_modules ./node_modules
COPY . .

# Only public browser configuration is allowed here; never pass secrets as ARGs.
# NEXT_PUBLIC_* values are inlined into the client bundle at build time.
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_STORAGE_URL
ARG NEXT_PUBLIC_AI_BASE_URL
ARG NEXT_PUBLIC_SOCKET_URL
ARG NEXT_PUBLIC_MOCK_MODE
RUN pnpm run build

FROM ${NODE_IMAGE} AS runner
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="brightsidecarwash-admin-dashboard" \
      org.opencontainers.image.source="https://github.com/BetopiaLtd/BrightSideCarwash-AdminDashboard-frontend" \
      org.opencontainers.image.revision="${GIT_SHA}"

WORKDIR /usr/src/app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The runtime only needs node; drop package managers to shrink the attack surface.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg

# App files stay root-owned so the node user cannot modify them. Only .next/cache is
# writable by node, and in production it is replaced by a tmpfs mount.
COPY --from=builder /usr/src/app/public ./public
COPY --from=builder /usr/src/app/.next/standalone ./
COPY --from=builder /usr/src/app/.next/static ./.next/static
RUN mkdir -p .next/cache && chown node:node .next/cache

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
