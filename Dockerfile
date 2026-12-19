# syntax=docker/dockerfile:1

# ---- build: install, (optionally) import game data, test, build the static site
FROM docker.io/library/node:24-alpine AS build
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

RUN npm test && npm run build

# ---- runtime: static files served by unprivileged nginx on port 8080
FROM docker.io/nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://127.0.0.1:8080/healthz || exit 1
