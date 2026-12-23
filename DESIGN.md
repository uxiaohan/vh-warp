# WARP 局域网节点 — 设计文档 v2.1

日期：2026-12-22
状态：待用户确认，确认后再写代码
变更：按用户要求重构——禁 host 网络、双端口、Web 管理、多账号容灾、Bun+Hono+SQLite、Vue3+Vite；
v2.1 修正服务模式、DNS、账号切换事务与凭据安全设计（见第 9 节），并修正第 8 节检查项语义

## 1. 目标
- 局域网常开 Linux 上 Docker 长期运行 Cloudflare vh-warp
- 随连随用、国内最稳定、不用人干预、断线自动容灾
- 全部代码自写，不使用任何第三方项目/镜像/代码
  （官方基础镜像与官方软件包除外：Debian、Bun、Cloudflare 官方 warp 客户端）

## 2. 硬约束
- 禁止 host 网络模式，使用默认 bridge 网络
- 只暴露两个端口：
  - 61111：代理端口，同一端口支持 SOCKS5 + HTTP CONNECT
  - 61116：Web 管理端口
- 技术栈：后端 Bun + Hono + SQLite；前端 Vue3 + Vite 编译，
  编译产物由 Bun + Hono 静态托管渲染

## 3. 架构

```
局域网设备 ──SOCKS5/HTTP──▶ :61111 ┌──────────────────────────────┐
浏览器     ──HTTP────────▶ :61116 │ warp 容器 (bridge 网络)        │
                                  │                              │
                                  │  Bun 进程 (唯一入口)          │
                                  │  ├─ Hono Web 服务 :61116      │
                                  │  │   ├─ 静态托管 Vue3 产物    │
                                  │  │   └─ REST API             │
                                  │  ├─ 代理服务 :61111            │
                                  │  │   SOCKS5 + HTTP CONNECT   │
                                  │  ├─ 账号管理/容灾调度          │
                                  │  ├─ 健康探活/自动重连          │
                                  │  └─ SQLite (账号/状态/日志)    │
                                  │                              │
                                  │  warp-svc (官方客户端)         │
                                  │  MASQUE 隧道, 全局模式         │
                                  └──────────────┬───────────────┘
                                                 ▼
                                       Cloudflare 边缘 → 互联网
```

单容器设计理由：代理、Web、调度都在一个 Bun 进程内，
看门狗逻辑内建，不再需要第二个 watchdog 容器和 docker.sock。

## 4. 组件设计

### 4.1 镜像构建（多阶段 Dockerfile，自写）
- 阶段1 builder：oven/bun 官方镜像，安装依赖，Vite 编译 Vue3 前端 → dist/
- 阶段2 runtime：Debian slim + Bun 运行时 + Cloudflare 官方 apt 源装 cloudflare-warp
- 产物：dist/ 静态文件 + 后端 TS 源码（Bun 直接运行 TS，无需编译）

### 4.2 后端（Bun + Hono + SQLite，自写）
- Web：Hono 路由
  - GET  /                → Vue3 单页应用
  - GET  /api/status      → WARP 连接状态、出口 IP、当前账号、运行时长
  - GET  /api/accounts    → 账号列表
  - POST /api/accounts    → 添加账号（Zero Trust 团队名 / 普通账号 / WARP+ 密钥）
  - POST /api/accounts/:id/switch → 切换账号
  - DELETE /api/accounts/:id      → 删除账号
  - POST /api/warp/restart → 重启 warp 服务
  - POST /api/warp/connect / disconnect
  - GET  /api/logs        → 最近日志
  - GET  /api/settings / PUT → 容灾策略、探活间隔等
- 代理：Bun 原生 TCP 服务（Bun.listen），自写 SOCKS5 + HTTP CONNECT
  协议解析与转发，出站走容器默认路由进 WARP 隧道
- 调度/容灾：
  - 每 30 秒探活（走代理访问 Cloudflare trace，必须 warp=on）
  - 失败先尝试 warp-cli disconnect/connect 重连
  - 重连 3 次仍失败 → 自动切换下一个可用账号（重新注册+连接）
  - 全部账号失败 → 冷却后循环重试，Web 页面标红告警
  - 内存监控：进程 RSS 超阈值自动重启 warp-svc
- SQLite（bun:sqlite 内置）：accounts / settings / logs 三张表，
  数据文件放持久化卷 /data

### 4.3 前端（Vue3 + Vite，自写）
- 单页应用，三个视图：状态总览 / 账号管理 / 日志
- 状态页：连接状态、出口 IP、当前账号、探活历史、重启按钮
- 账号页：添加（团队名/邮箱/WARP+密钥）、切换、删除、启用/禁用容灾
- 日志页：实时日志滚动
- 无 UI 框架依赖，手写样式，保持轻量

### 4.4 账号模型
- 类型：zero_trust（团队名+邮箱）/ consumer（普通免费）/ warp_plus（许可证密钥）
- 每账号独立注册数据目录，切换时停旧隧道、用新账号数据目录启动
- 容灾顺序按账号列表顺序，可拖拽/上下移调整优先级

## 5. 部署
- docker-compose.yml：单服务，bridge 网络，ports 61111/61116，
  cap NET_ADMIN，/dev/net/tun，restart always，
  内存限制 512MB，数据卷 ./data:/data，日志轮转
- 启动：docker compose up -d --build
- 管理：浏览器打开 http://<LinuxIP>:61116
- 使用：设备代理填 <LinuxIP>:61111

## 6. 已知风险与取舍
- 出口是 Cloudflare 机房 IP，不是住宅 IP
- 国内到 Cloudflare 边缘质量决定稳定性上限，MASQUE 为当前最优
- 61111/61116 局域网开放，Web 密码鉴权见第 9 节，
  不可映射公网
- 首次 Zero Trust 注册可能需浏览器授权，授权链接在 Web 日志页展示
- 单容器内 warp-svc 崩溃由 Bun 调度拉起；Bun 本身崩溃由 Docker restart 拉起

## 7. 交付
- zip 包，含完整源码：Dockerfile / docker-compose.yml /
  backend/ (Bun+Hono) / frontend/ (Vue3+Vite) / DESIGN.md / README.md

## 8. Cloudflare 配置强制检查（新增，2026-12-22）

原则：节点启动和运行期间，强制校验 Cloudflare 侧配置是否为最佳状态；
未配置好时 Web 页面明确提示去后台配置什么、怎么配，不静默降级。

### 8.1 检查方式
- 用户在 Web 页面填入 Cloudflare API Token（存 SQLite，页面脱敏显示）
- 后端用 Token 调 Cloudflare API 读取 Zero Trust 设备配置：
  GET /accounts/{account_id}/devices/policy（默认设备配置）
  GET /accounts/{account_id}/access/organizations（团队信息）
- 无 Token 时：跳过 API 检查，页面提示"未配置 API Token，无法校验后台配置"

### 8.2 最佳状态检查项
| 检查项 | 最佳值 | 不合格时提示 |
|---|---|---|
| 隧道协议 tunnel_protocol | masque | 去 Zero Trust 后台 Settings → WARP Client → Device tunnel protocol 选 MASQUE |
| 服务模式 service_mode_v2 | 与第 9.1 节选定架构一致（proxy 或 warp） | 提示为本节点建专用 Device profile 后再改，禁止直接改默认 profile 影响团队其他设备 |
| 自动连接 auto_connect | 数值型（禁用后自动重连的秒数），建议 >0 且不超过 300 | 后台开启 Auto-connect 并设合理秒数；注意 API 返回的是秒数不是布尔值 |
| 模式切换锁定 switch_locked | 按需，默认提示 | 说明锁定可防误切 |
| 分流排除 exclude | 不应排除常用域名/IP 段 | 列出被排除项，提示检查 Split Tunnel 配置 |
| 设备注册 allowed_to_leave | 提示当前值 | 说明影响 |
| 团队域名 auth_domain | 与账号团队名一致 | 不一致时提示账号填错 |

### 8.3 呈现
- Web 状态页顶部「Cloudflare 配置检查」卡片：每项 ✓/✗ + 当前值 + 最佳值
- 不合格项给出后台路径和操作说明（中英文菜单名都写）
- 启动时自动检查一次，之后每 10 分钟复查，状态变化写日志
- 检查不通过不阻断代理运行，但页面持续告警直到配置正确

### 8.4 当前账号实测基线（2026-12-22 用用户 Token 查得）
- 团队：uxiaohan（uxiaohan.cloudflareaccess.com）
- tunnel_protocol 已是 masque ✓
- 其余项待代码实现后由程序自动校验

## 9. Web 登录鉴权（新增，2026-12-22）

- 首次访问 Web：强制设置管理员密码（两次输入确认，最少 8 位）
- 密码以哈希存储（Bun.password bcrypt/argon2），明文不落盘、不回显
- 后续访问：密码登录，登录成功发会话 Cookie（HttpOnly，7 天有效）
- 所有 /api/* 接口（除登录/设密外）必须带有效会话，未登录返回 401
- 前端路由守卫：未设密码跳设密页，未登录跳登录页
- 登录失败限速：连续失败 5 次锁定 5 分钟，防局域网内爆破
- 修改密码：登录后在设置页修改，需验旧密码
- 忘记密码：删数据卷里的密码记录重置（README 写明操作），无后门
- 代理端口 61111 不受 Web 鉴权影响（局域网信任模型不变）

## 9. v2.1 关键修正（写代码前必须确认）

### 9.1 服务模式二选一，不能含糊（待用户确认，推荐 A）
- A. 内部 Proxy 模式（推荐）：warp-svc 用 proxy 模式在本机 127.0.0.1:40000
  提供 SOCKS5（不对外暴露，不算第三个端口），Bun 的 61111 代理把流量转发给它。
  好处：不改容器路由表、不需要 TUN/NET_ADMIN、bridge 网络下入站回程不受隧道影响，
  长期运行最稳。代价：Zero Trust 后台对应 profile 的 Service mode 必须允许 proxy；
  若后台锁定为全局模式，客户端切不过去，配置检查页必须明确报这一项。
- B. 全局模式（warp / Gateway with WARP）：warp-svc 建 TUN 接管容器默认路由，
  Bun 出站自动进隧道。代价：需要 NET_ADMIN + /dev/net/tun，路由/回程/DNS 都要处理，
  split tunnel 必须排除局域网与 Docker 网段，否则 Web 和代理入站可能断。
- 无论选哪个：为本节点单独建 Device profile（按设备/用户匹配），
  不要直接改默认 profile，否则团队里其他设备会被一起改掉。
  配置检查读默认 profile 只能作参考，页面要提示这一点。

### 9.2 DNS 必须走隧道
- SOCKS5/HTTP 收到域名时禁止在容器本地直连解析（国内污染且泄漏），
  必须交给 WARP 侧远程解析（A 模式天然如此；B 模式 DNS 走隧道内 DoH/1.1.1.1）。
- 探活与出口 IP 检测同样走代理，不用本地直连结果冒充隧道状态。

### 9.3 协议范围写死
- 61111 同端口嗅探首字节区分 SOCKS5 与 HTTP CONNECT，只支持 TCP。
- SOCKS5 UDP ASSOCIATE 第一版不支持，页面和 README 明示；
  需要 UDP 的客户端（游戏/QUIC）不在本节点承诺范围内，不静默假装支持。

### 9.4 账号切换是事务，不是换目录就完
- warp-svc 同一时间只有一个注册状态。切换流程：停隧道 → 备份当前
  /var/lib/cloudflare-warp 状态 → 换入目标账号状态（或走注册/授权流程）→
  启隧道 → 探活 warp=on 才算成功；失败自动回滚到切换前账号并告警。
- Zero Trust 账号首次注册可能要浏览器授权，未授权账号不参与自动容灾，
  页面标「待授权」；普通/WARP+ 账号用许可证密钥注册，密钥只存本地。
- 容灾防抖：连续探活失败才重连，重连多次失败才切账号；切换后设冷却期，
  全部账号失败时指数退避，禁止高频切换造成注册状态 churn 和账号风控。

### 9.5 凭据与 Web 安全（原设计缺失，必须补）
- Web 管理必须有登录密码（首次启动在页面设置，SQLite 只存哈希），
  不能局域网无鉴权裸奔：页面里能填 API Token、切账号、重启服务。
- Cloudflare API Token、WARP+ 密钥存 SQLite 时加密落盘，接口永不回显明文，
  只显示尾号；日志禁止打印 Token/密钥/授权链接全文。
- 61111 代理默认无密码仅限局域网，页面持续提示不可映射公网；
  预留可选的 SOCKS5/HTTP 代理账号密码开关。

### 9.6 探活与自愈边界
- 探活走 61111 代理访问 Cloudflare trace，必须 warp=on/plus 且出口 IP 合理；
  单次失败只记日志，连续失败才动作，避免边缘抖动误触发重启/切号。
- Bun 进程管 warp-svc 子进程：崩溃拉起、内存超阈值重启、重启限速；
  Bun 自身崩溃由 Docker restart: always 拉起，状态从 SQLite 与注册目录恢复。
