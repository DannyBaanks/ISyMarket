FROM oven/bun:1.4-slim
# Same image, two roles: the API (CMD below) and the site builder sidecar
# (python3 -I -B builder/isymarket_builder.py), see docker-compose.yml.
# Site publishing materializes with the vendored webbench (python3) inside bubblewrap; prlimit is
# util-linux. Without them (or without user namespaces in the runtime) publishing fails closed.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 bubblewrap util-linux \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
RUN bun install --frozen-lockfile --production --ignore-scripts
COPY src ./src
COPY vendor ./vendor
COPY builder ./builder
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 ISYMARKET_DB=/data/isymarket.sqlite
# Secrets (PEY_API_KEY, PEY_WEBHOOK_SECRET) come from the runtime environment, never from the image.
# /run/isymarket holds the builder sidecar's Unix socket (shared volume in docker-compose.yml).
RUN mkdir -p /data /run/isymarket && chown bun:bun /data /run/isymarket
VOLUME /data
EXPOSE 8787
USER bun
CMD ["bun", "run", "src/api/main.ts"]
