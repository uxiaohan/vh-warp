# 阶段1: Vue3 前端 Vite 编译 + 后端 Bun 编译单文件二进制（最终镜像不带源码/node_modules）
FROM oven/bun:1 AS builder
WORKDIR /build
COPY frontend/package.json frontend/bun.lock ./frontend/
RUN cd frontend && bun install --frozen-lockfile
COPY frontend/ ./frontend/
RUN cd frontend && bun x vite build
COPY backend/package.json backend/bun.lock ./backend/
RUN cd backend && bun install --frozen-lockfile --production
COPY backend/ ./backend/
RUN cd backend && bun build --compile --minify src/index.ts --outfile /build/vh-warp

# 阶段2: 最小运行时 Debian slim + Cloudflare 官方无头客户端 cloudflare-mesh（无 GUI 依赖，镜像更小）+ 单二进制
# 无 Bun 运行时、无 node_modules；二进制在 /bin/warp-svc、/bin/warp-cli
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      curl gnupg ca-certificates iproute2 tzdata \
    && curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg | gpg --yes --dearmor -o /usr/share/keyrings/cloudflare-warp-archive-keyring.gpg \
    && echo "deb [signed-by=/usr/share/keyrings/cloudflare-warp-archive-keyring.gpg] https://pkg.cloudflareclient.com/ bookworm main" > /etc/apt/sources.list.d/cloudflare-client.list \
    && apt-get update && apt-get install -y --no-install-recommends cloudflare-mesh \
    && apt-get purge -y curl && apt-get autoremove -y \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /build/vh-warp ./vh-warp
COPY --from=builder /build/frontend/dist ./frontend/dist
ENV TZ=Asia/Shanghai DB_PATH=/data/vh-warp-v2.db FRONTEND_DIST=/app/frontend/dist WEB_PORT=61116 PROXY_PORT=61111
EXPOSE 61111 61116
HEALTHCHECK --interval=60s --timeout=15s --retries=3 --start-period=60s \
  CMD ["/app/vh-warp", "--healthcheck"]
CMD ["/app/vh-warp"]
