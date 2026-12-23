# vh-warp

🥝 轻量级 Docker 镜像封装 Cloudflare WARP，快速搭建局域网可访问的代理服务，极简部署、极致性能、极其稳定。

GitHub 仓库：[vh-warp](https://github.com/uxiaohan/vh-warp)  
Docker Hub：[uxiaohan/vh-warp](https://hub.docker.com/r/uxiaohan/vh-warp)  
GHCR：`ghcr.io/uxiaohan/vh-warp`

## ✨ 特性

- 🚀 一键部署 — Docker Compose 一行命令启动，零配置上手
- 🔒 隐私保护 — Cloudflare WARP 加密隧道，隐藏真实 IP，防止追踪
- ⚡ 网络加速 — WARP 全球边缘网络，MASQUE 协议，UDP 不通自动回退 TCP 443
- 🔀 双协议代理 — Mixed SOCKS5 + HTTP，单端口 `61111` 自动识别协议
- 🖥️ Web 管理 — Liquid Glass 风格界面，端口 `61116`，首次访问设密码
- 👤 多账号支持 — WARP Free / WARP+（License Key）/ Teams（Zero Trust）
- 💓 断线自愈 — 内置心跳检测，自动重连、切换账号、失败回滚
- ✅ Team 检测 — 每个 Zero Trust 账号卡片本地检测注册/连通/MASQUE/全局模式，异常给出后台调整提示
- 🔑 密钥加密 — WARP+ 密钥 AES-GCM 加密存储，页面不回显
- 💾 注册持久化 — WARP 注册状态存数据卷，容器重建不用重新授权
- 🧩 多架构适配 — amd64 / arm64，服务器、软路由、树莓派均可运行
- 📜 日志可控 — 自动轮转保留最新 3×10MB，适合低内存环境

## 🚀 快速开始

### 🐳 直接拉取（推荐）

镜像同时发布在 Docker Hub 与 GHCR，标签为 `latest` 与每次构建的随机 6 位 hash，任选其一：

- Docker Hub：`uxiaohan/vh-warp:latest`
- GHCR：`ghcr.io/uxiaohan/vh-warp:latest`

新建一个目录，写入 `docker-compose.yml`：

```yaml
services:
  vh-warp:
    image: uxiaohan/vh-warp:latest
    # 或使用 GHCR：ghcr.io/uxiaohan/vh-warp:latest
    container_name: vh-warp
    restart: always
    ports:
      - "${PROXY_PORT:-61111}:${PROXY_PORT:-61111}"   # 代理（SOCKS5 + HTTP）
      - "${WEB_PORT:-61116}:${WEB_PORT:-61116}"       # Web 管理
    environment:
      - WEB_PORT=${WEB_PORT:-61116}
      - PROXY_PORT=${PROXY_PORT:-61111}
    # 必须显式指定 DNS：默认 Docker 内嵌 DNS 127.0.0.11 查询绕过隧道（泄漏/污染）
    dns: [1.1.1.1, 1.0.0.1, 223.5.5.5]
    dns_opt: ["timeout:2", "attempts:1"]
    cap_add:
      - NET_ADMIN
    devices:
      - /dev/net/tun:/dev/net/tun
    sysctls:
      - net.ipv6.conf.all.disable_ipv6=0
      - net.ipv4.conf.all.src_valid_mark=1
    volumes:
      - ./data:/data
      - ./data/warp:/var/lib/cloudflare-warp
    mem_limit: 1g
    memswap_limit: 1g
    pids_limit: 300
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

启动：

```bash
docker compose up -d
```

改端口（可选）：Web 与代理端口可用环境变量 `WEB_PORT` / `PROXY_PORT` 指定，默认 `61116` / `61111`，宿主机与容器内同号：

```bash
WEB_PORT=8080 PROXY_PORT=1080 docker compose up -d
```

或在 compose 同目录建 `.env` 写入 `WEB_PORT=8080`、`PROXY_PORT=1080` 后照常 `docker compose up -d`。改完需重建容器生效，设备代理与浏览器地址同步换新端口。

### 🔨 本地构建

```bash
git clone https://github.com/uxiaohan/vh-warp.git
cd vh-warp
docker compose up -d --build
```

## 🧭 使用说明

1. 🔐 设密码 — 浏览器打开 `http://<局域网IP>:61116`，首次访问设置管理员密码（最少 8 位），之后密码登录。
2. 👤 加账号 — 在「账号」页添加 Zero Trust / 普通免费 / WARP+ 账号，点「切换」启用；列表顺序即容灾优先级，可用 ↑↓ 调整。
3. 🏢 Zero Trust 首次授权 — 切换到 Zero Trust 账号后，到「日志」页打开授权链接，浏览器登录成功后在成功页查看源代码，复制 `com.cloudflare.warp://` 开头的链接，粘贴到账号页「Zero Trust 授权完成」提交。授权只需一次，之后重启复用。
4. 📱 设备填代理 — 手机 / 电脑代理填 `<局域网IP>:61111`，协议选 SOCKS5 或 HTTP 均可。
5. 📊 看状态 — 状态页显示隧道是否连接、出口 IP 及出口国家（Cloudflare trace 的国家 + 机房，如「美国 · LAX 洛杉矶」，ISP 为 Cloudflare，不用 IP 数据库）、当前账号、探活历史；可手动重启 WARP、连接、断开、立即探活。

## 💻 运行环境

| 系统 | 要求 |
| --- | --- |
| 🐧 Linux | Docker 直接跑，需 `NET_ADMIN` + `/dev/net/tun` |
| 🍎 Mac | 必须用 **OrbStack**；Docker Desktop 不保证 TUN 与局域网端口转发可用 |
| 🪟 Windows | 需 WSL2 后端的 Docker，未实测，不保证 |

内存至少预留 1GB（Cloudflare 官方无桌面环境最低要求，低于此 warp-svc 会被 OOM 杀掉）。

## ✅ Team 账号检测

不需要填任何 Cloudflare API Token。账号页每个 Zero Trust 账号卡片上会本地检测：设备注册、隧道连通、MASQUE 协议、全局模式。正常显示「正常」，异常项给出提示和 Zero Trust 后台调整路径，可逐个重新检测。多个 Team 账号各自展示。

添加 Zero Trust 账号时点「添加账号」会直接打开 Cloudflare 授权页，授权后把浏览器跳转的 `com.cloudflare.warp://` 整条链接粘贴回页面提交即可（容器无桌面环境，回调无法自动唤起）。添加后默认自动切换到新账号。

> 为本节点建**专用 Device profile**，不要改团队默认 profile，以免影响其他设备。

## 💓 容灾机制

```text
每 30 秒自写 SOCKS5 握手探活（走代理访问 Cloudflare trace，必须 warp=on）
  └─ 失败 → 自动重连
       └─ 重连 3 次失败 → 自动切换下一个启用账号
            └─ 切换后探活失败 → 自动回滚旧账号（60 秒防抖，切换互斥）
```

另外：warp-svc 崩溃指数退避拉起；内存超过 200MB 自动重启隧道；全部账号失败时持续重试并在状态页告警。

## 🔑 数据与忘记密码

所有数据在 `./data` 目录：

| 文件 | 内容 |
| --- | --- |
| `data/vh-warp.db` | 账号、设置、关键日志（SQLite） |
| `data/master.key` | 密钥加密主密钥（600 权限），删了已加密的 WARP+ 密钥无法解密，需重填 |
| `data/warp/` | WARP 注册状态，删了要重新走浏览器授权 |

忘记密码：停容器后删除 `data/vh-warp.db` 中 settings 表的 `admin_password_hash` 行，或直接删除整个 `data` 目录（账号配置与主密钥一并清空），重启后重新设密码。无后门。

## ⚠️ 注意事项

- 🚫 `61111` / `61116` **不可映射到公网**；代理端口无密码，仅限局域网信任环境。
- 🌐 出口是 Cloudflare 机房 IP，不是住宅 IP；需要住宅 IP 的场景它帮不上忙。
- 🔌 代理仅支持 TCP，不支持 SOCKS5 UDP ASSOCIATE（游戏、QUIC 不在承诺范围）。
- 📶 国内环境下隧道质量取决于到 Cloudflare 边缘的链路；MASQUE 回退 TCP 443 是为此准备的。
- 🛠️ 技术栈：Bun + Hono + SQLite（后端单文件二进制）· Vue 3 + Vite（前端）· Cloudflare 官方无头客户端 `cloudflare-mesh`。设计文档见 [DESIGN.md](DESIGN.md) 与 [DESIGN-v3.md](DESIGN-v3.md)。

## 📄 License

[MIT](LICENSE)
