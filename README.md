# vh-warp

🥝 轻量级 Docker 镜像封装 Cloudflare WARP，为局域网设备提供加密隧道与隐私保护：公共 Wi-Fi 防窃听、流量加密、局域网共享安全连接。极简部署、极致性能、极其稳定。

> 本项目用于保护用户隐私与网络安全，请在遵守所在地法律法规的前提下使用。

GitHub：[uxiaohan/vh-warp](https://github.com/uxiaohan/vh-warp) · Docker Hub：[uxiaohan/vh-warp](https://hub.docker.com/r/uxiaohan/vh-warp) · GHCR：`ghcr.io/uxiaohan/vh-warp`

## ✨ 特性

- 🚀 一键部署 — Docker Compose 启动，零配置上手
- ⚡ MASQUE 加密隧道 — UDP 不通自动回退 TCP 443，弱网环境更稳
- 🔀 双协议安全连接 — Mixed SOCKS5 + HTTP，单端口 `61111` 自动识别，局域网设备共享加密隧道
- 🖥️ Web 管理 — 端口 `61116`；未设密只显示首次设置，设密后只显示登录
- 👤 多账号 — 普通免费 / WARP+ / Zero Trust，弹窗添加后默认自动切换；列表上下移调整容灾顺序
- 🌍 连接节点 — 按 colo 机房位置显示（如「美国·洛杉矶（LAX 机房）」），机房由 Cloudflare 分配
- 🟢 探活点阵 — 近 24 小时每 10 分钟一点（通绿 / 不通红 / 断开灰），悬浮看时间状态，可用率不计断开
- 📊 流量统计 — 实时上下行速率 + 近 24 小时总下载 / 总上传，按时间（每小时柱状）与按设备两种视图，同一计数口径、总和对得上，重启不丢
- 🔐 代理认证 — 默认无密码，设置页可设用户名密码（都清空即关闭），客户端连接代理时填写
- 🔌 当前连接 — 实时连接条数与接入设备台数，点击查看每台设备 IP / 设备名 / 在线时长，可搜索、可备注设备名
- ✅ Team 检测 — 每个 Zero Trust 账号卡片本地检测注册 / 连通 / MASQUE / 全局模式，异常给后台调整提示
- 💓 断线自愈 — 探活、自动重连、切换账号、失败回滚，默认开启无需配置
- ⏳ 按钮 loading — 探活 / 重启 / 切换等操作按钮内转圈禁用，状态一目了然
- 🔑 密钥加密 — WARP+ 密钥 AES-GCM 加密存储，页面不回显
- 💾 注册持久化 — 数据卷保存注册状态，容器重建不用重新授权
- 🧾 客户端订阅 — 设置页局域网 IP 默认跟随当前访问地址（手动修改后固定，可恢复跟随），端口自动识别，一键导入或复制订阅地址导入 Clash Meta / sing-box / Shadowrocket / Surge 即可按规则走加密隧道（随机 key 即凭证，可重置、旧地址立即失效；订阅只在局域网内可达；双连接名随 WARP 连接节点动态更新，如「Vh-Warp · 美国洛杉矶 LAX · HTTP」，连接组默认 HTTP；规则集走 jsDelivr CDN；局域网直连默认开启）
- ⌨️ 终端命令 — Mac / Windows / Linux（默认 Mac）× HTTP / SOCKS5（默认 HTTP）终端安全连接命令一键复制
- 🧩 多架构 — amd64 / arm64，服务器、软路由、树莓派均可

![vh-warp 管理台：状态页与多账号页](https://raw.githubusercontent.com/uxiaohan/vh-warp/main/docs/screenshot.png)

<p align="center">左：状态页（探活点阵 / 自动重连） · 右：多账号页（容灾顺序可调）</p>

## 🚀 快速开始

镜像发布在 Docker Hub 与 GHCR，标签 `latest` 始终指向最新构建，每次构建另打一个按构建时间（北京时间）命名的版本标签，如 `2026-01-01_08.16`，任选其一。新建目录写入 `docker-compose.yml`：

```yaml
services:
  vh-warp:
    image: uxiaohan/vh-warp:latest
    # 或 GHCR：ghcr.io/uxiaohan/vh-warp:latest
    pull_policy: always
    container_name: vh-warp
    restart: always
    stop_grace_period: 30s
    ports:
      - "${PROXY_PORT:-61111}:${PROXY_PORT:-61111}"   # 安全连接 SOCKS5 + HTTP
      - "${WEB_PORT:-61116}:${WEB_PORT:-61116}"       # Web 管理
    environment:
      - WEB_PORT=${WEB_PORT:-61116}
      - PROXY_PORT=${PROXY_PORT:-61111}
      - TZ=Asia/Shanghai
    # 必须显式 DNS：Docker 内嵌 DNS 127.0.0.11 查询不走加密隧道（DNS 隐私泄漏）
    dns: [1.1.1.1, 1.0.0.1]
    dns_opt: ["timeout:2", "attempts:2"]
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

```bash
docker compose up -d
```

改端口：`WEB_PORT=8080 PROXY_PORT=1080 docker compose up -d`，或在同目录 `.env` 写入两变量。宿主机与容器内同号，改完重建容器生效。

更新：`docker compose pull && docker compose up -d`（compose 默认拉取发布镜像，不会误用本地旧镜像）。

本地构建：`git clone https://github.com/uxiaohan/vh-warp.git && cd vh-warp`，取消 compose 里 `build: .` 的注释并把 `image` 改为 `vh-warp:latest`，再 `docker compose up -d --build`。

## 🧭 使用说明

1. 🔐 打开 `http://<局域网IP>:61116`，首次设置管理员密码（最少 8 位），之后密码登录。
2. 👤 「账号」页点「添加账号」弹窗添加，添加成功默认自动切换；列表顺序即容灾顺序，用顺位胶囊上下移调整。
3. 🏢 Zero Trust 只填团队名，点添加直接跳转 Cloudflare 授权页；授权后复制浏览器跳转的 `com.cloudflare.warp://` 整条链接，粘贴回页面提交（容器无桌面，回调无法自动唤起）。授权只需一次。
4. 📱 设备安全连接填 `<局域网IP>:61111`，SOCKS5 / HTTP 均可，流量经加密隧道传输。
5. 📊 状态页看连接状态、连接 IP 与连接节点、24 小时探活点阵、自动重连 / 连续失败、当前连接（点击弹窗看设备 IP / 设备名 / 在线时长，可备注）、近 24 小时流量（按时间 / 按设备切换）；连接 / 断开为单按钮双状态。日志页固定高度、增量追加无感刷新，默认自动滚动到最新，可暂停。设置页一键导入 / 复制客户端订阅地址、终端安全连接命令、修改管理员密码（改密成功强制退出全部 session，需用新密码重新登录）。

> Zero Trust 建议为本设备建专用 Device profile，不要改团队默认 profile，以免影响其他设备。

## 💻 运行环境

| 系统 | 要求 |
| --- | --- |
| 🐧 Linux | Docker 直接跑，需 `NET_ADMIN` + `/dev/net/tun` |
| 🍎 Mac | 必须用 **OrbStack**；Docker Desktop 不保证 TUN 与局域网转发 |
| 🪟 Windows | WSL2 后端 Docker，未实测，不保证 |

内存至少预留 1GB（Cloudflare 官方无桌面最低要求，低于此 warp-svc 会被 OOM 杀掉）。

## 💓 容灾机制

```text
每 30 秒探活（Connected 为主判定，HTTPS trace warp=on/plus，连接 IP 兜底）
  └─ 失败 → 自动重连（冷却防抖，不循环抖动）
       └─ 多次失败 → 切换下一个启用账号
            └─ 切换失败 → 回滚旧账号
```

warp-svc 崩溃指数退避拉起；全部账号失败持续重试并在状态页告警，恢复后告警立即清除。

## 🔑 数据与忘记密码

| 文件 | 内容 |
| --- | --- |
| `data/vh-warp-v2.db` | 账号与容灾顺序、设置、关键日志、探活 / 流量 10 分钟桶、重连记录（SQLite） |
| `data/master.key` | 密钥加密主密钥（600），删了 WARP+ 密钥需重填 |
| `data/warp/` | WARP 注册状态，删了要重新浏览器授权 |

忘记密码：停容器删 `data/vh-warp-v2.db` 中 `admin_password_hash` 行，或删整个 `data` 目录，重启重新设密。无后门。

## ⚠️ 注意事项

- 🚫 安全连接 / Web 端口**不可映射到公网**；连接默认无密码（设置页可开启代理认证），仅限局域网信任环境。
- 🌐 注册阶段隧道未通时靠 1.1.1.1 / 1.0.0.1 解析 Cloudflare 域名，需能直连其 UDP 53；不设国内 DNS 兜底防泄漏。
- 🌐 连接 IP 为 Cloudflare 机房 IP。
- 🔌 安全连接仅 TCP，不支持 SOCKS5 UDP ASSOCIATE。
- 🛠️ 技术栈：前端 Vue 3（SFC 组件化）+ Vite 编译，后端 Bun + Hono + SQLite 托管构建产物，Docker 多阶段构建、最终镜像只带 dist 与 Bun 编译的单二进制（不带源码与 node_modules）· Cloudflare 官方无头客户端 `cloudflare-mesh`。预览单文件由 `scripts/inline-preview.mjs` 把 dist 内联成单个 HTML，与项目同一份编译产物。

## 📄 License

[MIT](https://github.com/uxiaohan/vh-warp/blob/main/LICENSE)
