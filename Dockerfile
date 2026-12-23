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
# 离线 IP 归属地库 ip2region v4 xdb（Apache-2.0，约 11MB），固定 commit + sha256 校验
ADD https://raw.githubusercontent.com/lionsoul2014/ip2region/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/data/ip2region_v4.xdb /build/ip2region_v4.xdb
RUN echo "6521281ff8f6a9c03559cf8b140fc7d7e884e1d56fb439cc3e32dc533c8aea4e  /build/ip2region_v4.xdb" | sha256sum -c -
RUN cd backend && bun build --compile --minify src/index.ts --outfile /build/vh-warp

# 阶段2: 最小运行时 Debian slim + Cloudflare 官方无头客户端 cloudflare-mesh（无 GUI 依赖，镜像更小）+ 单二进制
# 无 Bun 运行时、无 node_modules；二进制在 /bin/warp-svc、/bin/warp-cli
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      curl gnupg ca-certificates iproute2 \
    && curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg | gpg --yes --dearmor -o /usr/share/keyrings/cloudflare-warp-archive-keyring.gpg \
    && echo "deb [signed-by=/usr/share/keyrings/cloudflare-warp-archive-keyring.gpg] https://pkg.cloudflareclient.com/ bookworm main" > /etc/apt/sources.list.d/cloudflare-client.list \
    && apt-get update && apt-get install -y --no-install-recommends cloudflare-mesh \
    && apt-get purge -y curl && apt-get autoremove -y \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /build/vh-warp ./vh-warp
COPY --from=builder /build/frontend/dist ./frontend/dist
COPY --from=builder /build/ip2region_v4.xdb ./ip2region_v4.xdb
ENV DB_PATH=/data/vh-warp.db FRONTEND_DIST=/app/frontend/dist WEB_PORT=61116 PROXY_PORT=61111
EXPOSE 61111 61116
HEALTHCHECK --interval=60s --timeout=15s --retries=3 --start-period=60s \
  CMD ["/app/vh-warp", "--healthcheck"]
CMD ["/app/vh-warp"]
