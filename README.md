# WARP 局域网节点

自写实现，设计见 DESIGN.md（v3.2 定稿）。单容器，bridge 网络，只暴露两个端口：
1080 代理（SOCKS5 + HTTP CONNECT，仅 TCP）、8080 Web 管理。
全局模式（Traffic and DNS）+ MASQUE，UDP 不通自动回退 TCP 443；
不使用 Local proxy 模式。

## 运行环境
- **Linux**：直接跑（Docker + NET_ADMIN + /dev/net/tun）。
- **Mac**：必须用 **OrbStack**。Docker Desktop 不保证 NET_ADMIN/TUN 与
  局域网端口转发可用，不要用。
- **Windows**：需 WSL2 后端的 Docker，未实测，不保证。

## 启动
```bash
docker compose up -d --build
```
浏览器打开 http://<局域网IP>:8080，首次访问设置管理员密码，之后密码登录。
在「账号」页添加 Zero Trust / 普通 / WARP+ 账号，点「切换」启用。
设备代理填 <局域网IP>:1080（SOCKS5 或 HTTP 均可）。

## Cloudflare 配置检查
在「设置」页填 Account ID 与 API Token（需 Zero Trust 读取权限），
状态页顶部逐项校验后台配置（MASQUE、全局服务模式、自动连接秒数、
分流排除等）并给出配置路径提示。为本节点建专用 Device profile，
不要改团队默认 profile。Token 以 AES-GCM 加密存储，页面不回显。

## 容灾
每 30 秒自写握手探活；失败自动重连；重连 3 次失败自动切换下一个
启用账号；切换失败自动回滚旧账号，60 秒防抖；内存超 200MB 重启隧道。

## 忘记密码
停容器后删除 data/warp-node.db 中 settings 表的 admin_password_hash 行，
或直接删除整个 data 目录（账号配置与主密钥一并清空），重启后重新设密码。
无后门。注意：删除 data/master.key 后已加密的 Token/密钥无法解密，需重填。

## 注意
- 1080/8080 不可映射公网；1080 无密码仅限局域网
- 出口为 Cloudflare 机房 IP，非住宅 IP
- 首次 Zero Trust 注册可能需浏览器授权，链接见 Web 日志页
- SOCKS5 UDP ASSOCIATE 不支持（游戏/QUIC 不在承诺范围）

## v3.2 修订（部署前自查修复）
- 运行时改用官方无头包 `cloudflare-mesh`（无 GUI 依赖，镜像更小），功能与 cloudflare-warp 相同。
- 持久化 `./data/warp:/var/lib/cloudflare-warp`，且重启时复用已有注册，不再每次删注册重走浏览器授权。
- 内存上限 256m → 1g（官方无桌面环境最低要求 1GB，256m 会 OOM 杀 warp-svc）。
- Zero Trust 首次注册：账号页点「切换」后到日志页打开授权链接，浏览器登录成功后在成功页查看源代码，复制 `com.cloudflare.warp://...auth?token=...` 链接，粘贴到账号页「Zero Trust 授权完成」提交。
