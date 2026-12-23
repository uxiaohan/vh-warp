# WARP 局域网节点 — 设计文档 v3.1（审计修正版）

日期：2026-12-22
状态：待用户确认，确认后再改代码
目标：性能、稳定性、镜像大小全面优化

## 0. v3.1 审计修正（先看这节，推翻 v3 的模式推荐）

查 Cloudflare 官方 Client modes 文档（2026-12-07 更新）后确认，
v3 把内部 Local proxy 模式当默认推荐是错的，国内环境下它有硬伤：

- Local proxy 模式**必须 MASQUE over HTTP/3（UDP）**，不支持 WireGuard，
  且 **MASQUE 回退到 HTTP/2 over TCP 443 时该模式直接不工作**；
  设备必须能用 UDP 到达 MASQUE 入口 IP。国内 UDP 被限速/阻断时，
  隧道不是变慢，而是整条断，且没有 TCP 回退。
- Local proxy 模式有 **10 秒请求超时**，超时连接被 Cloudflare 断开；
  长连接、流式响应、大文件下载都受影响，不符合「长期不掉线、随连随用」。
- 该模式只转发显式指向 localhost 代理的 HTTP 类流量，
  无 DNS/网络过滤；任意 TCP（如 SSH）能否透传官方未承诺，需实测，不能假设。

因此 v3.1 改为**双模式、默认全局**：

- **默认：Traffic and DNS 全局模式**（容器网络命名空间内 TUN，
  bridge 网络不变，只暴露 61111+61116）。MASQUE 可回退 TCP 443，
  国内 UDP 不通时仍有路；代价是需要 NET_ADMIN + /dev/net/tun，
  且 split tunnel 必须排除局域网/Docker 网段保入站回程。
- **可选：Local proxy 模式**。仅当用户宽带 UDP/HTTP3 实测稳定、
  且接受 10 秒超时限制时在 Web 页手动切换；探活检测到
  MASQUE 回退 TCP 时页面必须明确告警「此模式下代理已失效」，
  并提供一键切回全局，不静默假装正常。
- 两种模式都必须为本节点建专用 Device profile，
  不能改默认 profile 影响团队其他设备（同 v2.1 第 9.1 节）。

v3 其他未经验证的说法一并降级为「目标、需实测」，不作承诺：
镜像 <150MB、常驻内存 <128MB、Bun compile 单文件（含前端静态产物
需 --asset 嵌入、SQLite 数据目录必须在数据卷）都要构建后实测再写结论；
探活不能靠 Bun fetch 走 SOCKS5（fetch 只支持 HTTP 代理），
改用自写 SOCKS5 握手探活或 HTTP CONNECT 探活；
账号切换不存在「先验证新账号再切」，单 warp-svc 只能切后探活、
失败回滚（同 v2.1 第 9.4 节）；
API Token 加密密钥不能只由管理员密码派生，否则容器重启后
未登录前无法做 CF 配置检查——改用数据卷内随机主密钥文件（600 权限）
加密 Token，管理员密码只管 Web 登录。

## 1. 优化总览（v2 → v3）

| 维度 | v2 现状 | v3 优化 |
|---|---|---|
| 服务模式 | 全局 TUN 接管路由 | 双模式：默认全局（MASQUE 可回退 TCP 443，国内最稳）；Local proxy 可选（免 TUN，但必须 UDP/HTTP3 且 10 秒超时，见第 0 节） |
| 镜像大小 | Debian+Bun+node_modules | 多阶段构建：Bun compile 单文件二进制 + 前端静态产物，最终镜像只含二进制+warp 客户端+最小运行时；目标 <150MB |
| 后端运行时 | Bun 跑 TS 源码+依赖目录 | bun build --compile 单可执行文件，启动快、无依赖漂移 |
| 代理转发 | 线程/回调转发 | Bun 原生 TCP + 背压控制，大缓冲区 256KB，连接池复用探活 |
| 探活 | curl 外部进程 | 进程内自写 SOCKS5 握手/HTTP CONNECT 探活（Bun fetch 不支持 SOCKS5 代理，不能用） |
| 日志 | SQLite 全量 | 内存环形缓冲 1000 条 + SQLite 只存关键事件，防写放大 |
| 账号切换 | 直接切换 | 事务式：先验证新账号连通再切，失败自动回滚旧账号，防抖 60 秒 |
| DNS | 未定 | 域名解析走隧道（SOCKS5 远程 DNS），防污染防泄漏 |
| 凭据 | SQLite 明文 Token | AES-GCM 加密存储，页面永不回显，主密钥为数据卷内随机密钥文件（600），不用管理员密码派生 |
| 健康检查 | curl 探活 | 进程内 /healthz 接口，Docker healthcheck 调本地接口 |
| 资源 | 512MB 限制 | 实测目标常驻 <128MB，限制 256MB |

## 2. 架构（不变的约束）
- bridge 网络，禁 host，只暴露 61111 代理 + 61116 Web
- Bun+Hono+SQLite 后端，Vue3+Vite 前端，Hono 托管静态产物
- 多账号容灾、CF 配置强制检查、首次设密/密码登录（同 v2 第 4/8/9 节）

```
设备 ─▶ :61111 代理(Bun) ─▶ warp 隧道（默认全局 TUN / 可选本机 40000 Proxy）─▶ MASQUE ─▶ 边缘
浏览器 ─▶ :61116 Hono (Vue3 产物 + API + 调度 + 探活 + CF 检查)
```

## 3. 稳定性设计
- warp-svc 崩溃：Bun 进程守护拉起，指数退避
- 隧道断线：探活 30s，失败重连，3 次切账号，切换事务回滚
- Bun 崩溃：Docker restart always
- 内存：RSS 监控超 200MB 主动重启 warp-svc
- 专用 Device profile：不改团队默认配置，不影响其他设备

## 4. 交付
- zip 源码包 + 多阶段 Dockerfile，docker compose up -d --build
- 验证：镜像大小、启动时间、代理吞吐、探活/切换/回滚、设密登录

## v3.2 定稿（2026-12-22 用户确认）
- 删除 Local proxy 模式，只保留全局模式（MASQUE，UDP 回退 TCP 443）
- 其余 v3 优化保留：多阶段构建、Bun compile 单二进制、背压转发、
  自写握手探活、日志环形缓冲、账号切换事务回滚、Token 加密存储、
  DNS 走隧道、专用 Device profile、内存监控
- 现有代码已是全局模式，按 v3.2 做优化重构后重新验证打包
- 运行环境：Linux 直接跑；Mac 必须用 OrbStack（Docker Desktop 不保证）；Windows 需 WSL2 后端，未实测
