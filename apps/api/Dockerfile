# syntax=docker/dockerfile:1
# Obraz produkcyjny API (wieloetapowy). Kontekst budowania: root monorepo.
#   docker compose --profile full build api

ARG NODE_IMAGE=node:26.13.1-alpine3.24

# --- Etap 1: zależności i build ---------------------------------------
FROM ${NODE_IMAGE} AS build
# Node 26 nie zawiera corepacka – instalujemy go, żeby użyć pnpm z pola packageManager.
RUN npm install -g corepack@0.36.0 && corepack enable pnpm
WORKDIR /repo
ENV HUSKY=0

# Najpierw same manifesty – warstwa z zależnościami cache'uje się między buildami.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@yardslot/api..."

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @yardslot/shared build \
 && pnpm --filter @yardslot/api build \
 && pnpm --filter @yardslot/api deploy --legacy --prod /out

# --- Etap 2: runtime (tylko produkcyjne zależności i dist) ------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/api/health > /dev/null || exit 1
CMD ["node", "dist/main.js"]
