# 阶段1: 编译前端 + 后端单文件二进制
FROM oven/bun:1 AS builder
WORKDIR /build
COPY frontend/package.json frontend/bun.lock ./frontend/
RUN cd frontend && bun install --frozen-lockfile
COPY frontend/ ./frontend/
RUN cd frontend && bun x vite build
COPY backend/package.json backend/bun.lock ./backend/
RUN cd backend && bun install --frozen-lockfile --production
COPY backend/ ./backend/
RUN cd backend && bun build --compile --minify src/index.ts --outfile /build/warp-node

# 阶段2: 最小运行时 Debian slim + Cloudflare 官方无头客户端 cloudflare-mesh（无 GUI 依赖，镜像更小）+ 单二进制
# 无 Bun 运行时、无 node_modules、无 curl
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      curl gnupg ca-certificates iproute2 \
    && curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg | gpg --yes --dearmor -o /usr/share/keyrings/cloudflare-warp-archive-keyring.gpg \
    && echo "deb [signed-by=/usr/share/keyrings/cloudflare-warp-archive-keyring.gpg] https://pkg.cloudflareclient.com/ bookworm main" > /etc/apt/sources.list.d/cloudflare-client.list \
    && apt-get update && apt-get install -y --no-install-recommends cloudflare-mesh \
    && apt-get purge -y curl gnupg && apt-get autoremove -y \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /build/warp-node ./warp-node
COPY --from=builder /build/frontend/dist ./frontend/dist
ENV DB_PATH=/data/warp-node.db FRONTEND_DIST=/app/frontend/dist WEB_PORT=8080 PROXY_PORT=1080
EXPOSE 1080 8080
HEALTHCHECK --interval=60s --timeout=15s --retries=3 --start-period=60s \
  CMD ["/app/warp-node", "--healthcheck"]
CMD ["/app/warp-node"]
