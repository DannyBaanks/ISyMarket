FROM oven/bun:1.4-slim
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
RUN bun install --frozen-lockfile --production --ignore-scripts
COPY src ./src
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 ISYMARKET_DB=/data/isymarket.sqlite
# The demo worker needs bubblewrap; without it (or without user namespaces in the container
# runtime) worker runs fail closed with FAILED and nothing executes.
# Secrets (PEY_API_KEY, PEY_WEBHOOK_SECRET) come from the runtime environment, never from the image.
RUN mkdir -p /data && chown bun:bun /data
VOLUME /data
EXPOSE 8787
USER bun
CMD ["bun", "run", "src/api/main.ts"]
