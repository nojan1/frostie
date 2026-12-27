# syntax=docker/dockerfile:1

# The build and deps stages run on the build machine's own platform: their output
# (static files and pure-JS modules) is the same for every target architecture,
# so multi-arch builds only emulate the small runtime stage.

# ---- build: install, (optionally) import game data, test, build the static site
FROM --platform=$BUILDPLATFORM docker.io/library/node:24-alpine AS build
WORKDIR /app

# git is only needed when the game data has to be downloaded.
RUN apk add --no-cache git

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Uses the data/images already in the build context. Set REFRESH_DATA=true to
# download the latest from Gloomhaven Secretariat instead.
ARG REFRESH_DATA=false
RUN if [ "$REFRESH_DATA" = "true" ] || [ ! -f src/data/fh.generated.json ] || [ ! -d public/images ]; then \
      npm run import-data; \
    fi

RUN npm test

# Shown in the app's footer; the release workflow passes the release version.
ARG APP_VERSION=dev
RUN VITE_APP_VERSION="$APP_VERSION" npm run build

# ---- production dependencies only (the server needs just `ws`)
FROM --platform=$BUILDPLATFORM docker.io/library/node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

# ---- runtime: Node serves the built site plus the sync API, data in SQLite on /data
FROM docker.io/library/node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data STATIC_DIR=/app/dist

COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY server ./server
COPY src/sync/protocol.ts ./src/sync/protocol.ts
COPY --from=build /app/dist ./dist
RUN rm -f server/*.test.ts && mkdir -p /data && chown node:node /data

USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "server/index.ts"]
