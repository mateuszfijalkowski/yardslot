# syntax=docker/dockerfile:1
# Obraz produkcyjny front-endu: build Vite + statyczny serwer nginx (bez roota).
# Kontekst budowania: root monorepo.   docker compose --profile full build web

ARG NODE_IMAGE=node:26.13.1-alpine3.24

# --- Etap 1: build ------------------------------------------------------
FROM ${NODE_IMAGE} AS build
RUN npm install -g corepack@0.36.0 && corepack enable pnpm
WORKDIR /repo
ENV HUSKY=0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@yardslot/web..."

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @yardslot/shared build && pnpm --filter @yardslot/web build

# --- Etap 2: nginx --------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.31.7-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/web/nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
