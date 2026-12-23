<div align="center">

# vh-warp

**Cloudflare WARP 局域网代理节点 · 单容器 · Web 管理 · 多账号自动容灾**

[![Docker](https://img.shields.io/badge/Docker-GHCR-blue)](#快速开始)
[![Ports](https://img.shields.io/badge/Web-61116-green)](#端口)
[![Ports](https://img.shields.io/badge/Proxy-61111-green)](#端口)
[![License](https://img.shields.io/badge/License-MIT-yellow)](#license)

</div>

---

把 Cloudflare WARP 装进一个 Docker 容器，放在局域网里常开。手机、电脑、平板把代理指向它，就能通过 WARP 隧道上网；账号切换、断线重连、故障容灾全部自动完成，不用人盯着。

> 全局模式（Traffic and DNS）+ MASQUE 协议，UDP 不通时自动回退 TCP 443。不使用 Local proxy 模式——它强制 UDP 且有 10 秒超时，在国内环境不稳定。

## 功能特性

| 特性 | 说明 |
| --- | --- |
| 单容器双端口 | bridge 网络（禁止 host），只暴露 Web 与代理两个端口 |
| 同端口双协议 | 代理端口同一端口支持 SOCKS5 + HTTP CONNECT（仅 TCP） |
| Web 管理 | Liquid Glass 风格界面，首次访问设密码，之后密码登录 |
| 多账号 | Zero Trust / 普通免费 / WARP+ 三种账号，可添加、切换、排序 |
| 自动容灾 | 30 秒探活，失败重连，重连 3 次失败自动切下一个账号，切换失败自动回滚 |
| 配置检查 | 逐项校验 Cloudflare Zero Trust 后台是否为最佳状态，并给出配置路径 |
| 密钥加密 | API Token 与 WARP+ 密钥 AES-GCM 加密存储，页面不回显 |
| 注册持久化 | WARP 注册状态存数据卷，容器重建不用重新走浏览器授权 |

## 端口

| 端口 | 用途 | 说明 |
| --- | --- | --- |
| `61116` | Web 管理 | 浏览器打开，密码登录 |
| `61111` | 代理 | SOCKS5 / HTTP 均可，无密码，仅限局域网 |

## 运行环境

| 系统 | 要求 |
| --- | --- |
| Linux | Docker 直接跑，需 `NET_ADMIN` + `/dev/net/tun` |
| Mac | 必须用 **OrbStack**；Docker Desktop 不保证 TUN 与局域网端口转发可用，不要用 |
| Windows | 需 WSL2 后端的 Docker，未实测，不保证 |

内存至少预留 1GB（Cloudflare 官方无桌面环境最低要求，低于此 warp-svc 会被 OOM 杀掉）。

## 快速开始

镜像发布在 GHCR，标签为 `latest` 与每次构建的随机 6 位 hash。新建一个目录，写入 `docker-compose.yml`：

```yaml
services:
  vh-warp:
    image: ghcr.io/uxiaohan/vh-warp:latest
    container_name: vh-warp
    restart: always
    ports:
      - "61111:61111"   # 代理（SOCKS5 + HTTP）
      - "61116:61116"   # Web 管理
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

本地构建（不拉镜像）则把 `image:` 换成 `build: .`，然后 `docker compose up -d --build`。

## 使用说明

1. **设密码**：浏览器打开 `http://<局域网IP>:61116`，首次访问设置管理员密码（最少 8 位），之后密码登录。
2. **加账号**：在「账号」页添加 Zero Trust / 普通免费 / WARP+ 账号，点「切换」启用。列表顺序即容灾优先级，可用 ↑↓ 调整。
3. **Zero Trust 首次授权**：切换到 Zero Trust 账号后，到「日志」页打开授权链接，浏览器登录成功后在成功页查看源代码，复制 `com.cloudflare.warp://` 开头的链接，粘贴到账号页「Zero Trust 授权完成」提交。授权只需一次，之后重启复用。
4. **设备填代理**：手机/电脑代理填 `<局域网IP>:61111`，协议选 SOCKS5 或 HTTP 均可。
5. **看状态**：状态页显示隧道是否连接、出口 IP、当前账号、探活历史；可手动重启 WARP、连接、断开、立即探活。

## Cloudflare 配置检查

在「设置」页填 Account ID 与 API Token（需 Zero Trust 读取权限），状态页顶部会逐项校验后台配置是否为最佳状态：

- 隧道协议是否为 MASQUE
- 服务模式是否为全局（Traffic and DNS）
- 自动连接秒数、分流排除网段等

每项都给出当前值、最佳值和后台配置路径，不达标时持续提示，直到改好。

> 为本节点建**专用 Device profile**，不要改团队默认 profile，以免影响其他设备。

## 容灾机制

```text
每 30 秒自写 SOCKS5 握手探活（走代理访问 Cloudflare trace，必须 warp=on）
  └─ 失败 → 自动重连
       └─ 重连 3 次失败 → 自动切换下一个启用账号
            └─ 切换后探活失败 → 自动回滚旧账号（60 秒防抖，切换互斥）
```

另外：warp-svc 崩溃指数退避拉起；内存超过 200MB 自动重启隧道；全部账号失败时持续重试并在状态页告警。

## 数据与忘记密码

所有数据在 `./data` 目录：

| 文件 | 内容 |
| --- | --- |
| `data/vh-warp.db` | 账号、设置、关键日志（SQLite） |
| `data/master.key` | 密钥加密主密钥（600 权限），删了已加密的 Token/密钥无法解密，需重填 |
| `data/warp/` | WARP 注册状态，删了要重新走浏览器授权 |

忘记密码：停容器后删除 `data/vh-warp.db` 中 settings 表的 `admin_password_hash` 行，或直接删除整个 `data` 目录（账号配置与主密钥一并清空），重启后重新设密码。无后门。

## 注意事项

- ⚠️ `61111` / `61116` **不可映射到公网**；代理端口无密码，仅限局域网信任环境。
- 出口是 Cloudflare 机房 IP，不是住宅 IP；需要住宅 IP 的场景它帮不上忙。
- 代理仅支持 TCP，不支持 SOCKS5 UDP ASSOCIATE（游戏、QUIC 不在承诺范围）。
- 国内环境下隧道质量取决于到 Cloudflare 边缘的链路；MASQUE 回退 TCP 443 是为此准备的。

## 技术栈

Bun + Hono + SQLite（后端单文件二进制）· Vue 3 + Vite（前端）· Cloudflare 官方无头客户端 `cloudflare-mesh`。设计文档见 [DESIGN.md](DESIGN.md) 与 [DESIGN-v3.md](DESIGN-v3.md)。

## License

[MIT](LICENSE)
