# syntax=docker/dockerfile:1
FROM node:22.23.5-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# caddy:2.11.9 was released with vulnerable versions of Go, x/net and klauspost/compress. This builds
# the same Caddy version with fixed ones; versions and checksums are in caddy/go.mod and caddy/go.sum.
# Drop this stage once an official Caddy image passes the scan.
FROM golang:1.27.5-alpine AS caddy
WORKDIR /src
COPY caddy/go.mod caddy/go.sum ./
RUN go mod download
COPY caddy/main.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /caddy .

FROM caddy:2.11.9-alpine
# apk upgrade pulls security fixes that are newer than the caddy base layer.
# CI passes the date, so that this layer never comes from a cache that is older than a day.
ARG SECURITY_UPDATES
RUN apk upgrade --no-cache \
    && adduser -D -H -u 10002 web && chown -R web /data /config
COPY --from=caddy /caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
USER web
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD ["wget", "-q", "--spider", "http://127.0.0.1:8080/"]
