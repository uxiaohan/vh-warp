import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { serveStatic } from "hono/bun";
import { db, getSetting, setSetting, log, getLogs, clearLogs, listAccounts, getAccount, setDeviceAlias } from "./db";
import { encryptSecret } from "./crypto";
import { startProxy, connectionsSnapshot } from "./proxy";
import { buildExitLocation } from "./exit-location";
import { buildSubscription, SUB_CLIENTS, SUB_CONTENT_TYPE, SUB_FILENAME, type SubClient } from "./subscription";
import { state, ensureSvc, checkResolvConf, connectWarp, disconnectWarp, restartWarp, switchAccount, startScheduler, probe, submitRegistrationToken, activateAccount, teamCheck, startTrafficSampler, sampleTraffic, warpSvcPid, probeStats, probeDots, reconnectStats } from "./warp";

function parsePort(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${name}=${raw} 不是有效端口（1-65535）`);
  return n;
}
const WEB_PORT = parsePort("WEB_PORT", 61116);
const PROXY_PORT = parsePort("PROXY_PORT", 61111);
if (WEB_PORT === PROXY_PORT) throw new Error(`WEB_PORT 与 PROXY_PORT 不能相同（${WEB_PORT}）`);
const DIST = process.env.FRONTEND_DIST || new URL("../../frontend/dist", import.meta.url).pathname;

const app = new Hono();

// /healthz 免鉴权，供 Docker healthcheck
app.get("/healthz", (c) => c.json({ ok: true, available: state.available, connected: state.connected }));

// ---------- 鉴权 ----------
const sessions = new Map<string, number>(); // token -> expiry
let loginFails = 0;
let lockUntil = 0;

function hasPassword() { return !!getSetting("admin_password_hash"); }
function authed(c: any) {
  const t = getCookie(c, "session");
  return !!t && (sessions.get(t) || 0) > Date.now();
}
function issueSession(c: any) {
  const token = crypto.randomUUID() + crypto.randomUUID();
  sessions.set(token, Date.now() + 7 * 24 * 3600 * 1000);
  setCookie(c, "session", token, { httpOnly: true, path: "/", maxAge: 7 * 24 * 3600, sameSite: "Lax" });
}

app.get("/api/auth/state", (c) => c.json({ hasPassword: hasPassword(), loggedIn: authed(c), webPort: WEB_PORT, proxyPort: PROXY_PORT }));

app.post("/api/auth/setup", async (c) => {
  if (hasPassword()) return c.json({ error: "已设置密码" }, 400);
  const { password } = await c.req.json().catch(() => ({}));
  if (!password || password.length < 8) return c.json({ error: "密码最少 8 位" }, 400);
  setSetting("admin_password_hash", await Bun.password.hash(password));
  issueSession(c);
  log("info", "管理员密码已设置");
  return c.json({ ok: true });
});

app.post("/api/auth/login", async (c) => {
  if (Date.now() < lockUntil) return c.json({ error: "失败次数过多，已锁定，请稍后再试" }, 429);
  const { password } = await c.req.json().catch(() => ({}));
  const hash = getSetting("admin_password_hash");
  if (!hash) return c.json({ error: "尚未设置密码" }, 400);
  if (password && await Bun.password.verify(password, hash)) {
    loginFails = 0;
    issueSession(c);
    return c.json({ ok: true });
  }
  loginFails++;
  if (loginFails >= 5) { lockUntil = Date.now() + 5 * 60 * 1000; loginFails = 0; log("warn", "登录失败 5 次，锁定 5 分钟"); }
  return c.json({ error: "密码错误" }, 401);
});

app.post("/api/auth/logout", (c) => {
  const t = getCookie(c, "session");
  if (t) sessions.delete(t);
  deleteCookie(c, "session", { path: "/" });
  return c.json({ ok: true });
});

// ---------- 客户端订阅（免登录，随机 key 即凭证） ----------
// 订阅地址只在局域网内可达：订阅通 = 局域网通，节点名随出口动态更新
function subKey(): string {
  let k = getSetting("sub_key", "");
  if (!k) {
    k = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
    setSetting("sub_key", k);
  }
  return k;
}
function keyEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function validHost(s: string) {
  const v = String(s).trim();
  return validIPv4(v) || (/^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/.test(v) && !v.includes(".."));
}
function lanIpAuto() {
  const a = getSetting("lan_ip_auto", "");
  if (a === "1") return true;
  if (a === "0") return false;
  // 旧版本没存过 auto：只填过默认 127.0.0.1 的视为跟随，手填过真实 IP 的视为固定
  const ip = getSetting("lan_ip", "127.0.0.1") || "127.0.0.1";
  return ip === "127.0.0.1";
}
function subHost(c: any) {
  if (!lanIpAuto()) return getSetting("lan_ip", "127.0.0.1") || "127.0.0.1";
  const host = String(c.req.header("host") || "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1") return "127.0.0.1";
  return validHost(host) ? host : (getSetting("lan_ip", "127.0.0.1") || "127.0.0.1");
}
app.get("/sub/:key/:client", (c) => {
  const client = c.req.param("client") as SubClient;
  if (!SUB_CLIENTS.includes(client) || !keyEq(c.req.param("key"), subKey()))
    return c.text("Not Found", 404);
  const body = buildSubscription(client, {
    ip: subHost(c),
    port: PROXY_PORT,
    mode: c.req.query("mode") === "global" ? "global" : "rule",
    ads: c.req.query("ads") !== "0",
    connected: state.connected, loc: state.loc, colo: state.colo,
  });
  return c.body(body, 200, {
    "Content-Type": SUB_CONTENT_TYPE[client],
    "Content-Disposition": `inline; filename="${SUB_FILENAME[client]}"`,
    "Cache-Control": "no-store",
    "profile-update-interval": "1",
  });
});

// 以下 API 全部需登录
app.use("/api/*", async (c, next) => {
  if (!authed(c)) return c.json({ error: "未登录" }, 401);
  await next();
});

app.post("/api/auth/change-password", async (c) => {
  const { oldPassword, newPassword } = await c.req.json().catch(() => ({}));
  if (!newPassword || newPassword.length < 8) return c.json({ error: "新密码最少 8 位" }, 400);
  if (!oldPassword || !(await Bun.password.verify(oldPassword, getSetting("admin_password_hash"))))
    return c.json({ error: "旧密码错误" }, 401);
  setSetting("admin_password_hash", await Bun.password.hash(newPassword));
  // 改密成功强制退出：吊销全部 session（含当前），前端跳回登录页用新密码重登
  sessions.clear();
  deleteCookie(c, "session", { path: "/" });
  log("info", "管理员密码已修改，全部 session 已吊销，强制重新登录");
  return c.json({ ok: true, forceLogout: true });
});

// ---------- 状态 ----------
app.get("/api/status", async (c) => {
  sampleTraffic(); // 状态请求时现算，保证总量/小时柱与按设备同一时刻对齐
  const acc = state.currentAccountId ? getAccount(state.currentAccountId) : null;
  return c.json({
    available: state.available, connected: state.connected, warpOn: state.warpOn, warpValue: state.warpValue,
    exitIp: state.exitIp, colo: state.colo, loc: state.loc, gateway: state.gateway,
    // 出口国家：只用 trace loc 国家 + colo 机房，不用 IP 数据库
    exitLocation: buildExitLocation(state.loc, state.colo),
    currentAccount: acc ? { id: acc.id, name: acc.name, type: acc.type, team: acc.team } : null,
    // 运行时长 = 隧道建立起；未连接为 0
    connectedSince: state.connectedSince,
    uptimeSec: state.connected && state.connectedSince ? Math.floor((Date.now() - state.connectedSince) / 1000) : 0,
    processUptimeSec: Math.floor((Date.now() - state.startedAt) / 1000),
    autoRecoveries: reconnectStats().count,
    lastReconnectAt: reconnectStats().lastAt,
    failStreak: state.failStreak, failThreshold: 3,
    manualDisconnected: state.manualDisconnected,
    probeDots: probeDots(),
    traffic: state.traffic, // 代理计数口径：速率/总量/每小时，与按设备合计一致
    connections: connectionsSnapshot(), // 当前连接：总数 + 按来源 IP 聚合（条数/在线起/24h用量/设备名）
    warpSvcPid: await warpSvcPid(),
    arch: `${process.platform}/${process.arch}`, platform: process.platform, cpuArch: process.arch,
    lastProbeAt: state.lastProbeAt, lastProbeOk: state.lastProbeOk,
    probeHistory: state.probeHistory, probeStats: probeStats(),
    // 横幅修复：已连通时强制不报 allFailed
    allFailed: state.connected && state.warpOn ? false : state.allFailed,
    rssMb: state.rssMb,
    probeMs: state.probeMs, pendingAccountId: state.pendingAccountId,
    webPort: WEB_PORT, proxyPort: PROXY_PORT,
  });
});
// 设备备注名：空名清除备注（回落反向 DNS 名或 IP）
app.post("/api/devices/alias", async (c) => {
  const { ip, name } = await c.req.json().catch(() => ({}));
  if (!ip || typeof ip !== "string" || ip.length > 64) return c.json({ error: "IP 不合法" }, 400);
  const clean = String(name || "").trim().slice(0, 40);
  setDeviceAlias(ip, clean);
  return c.json({ ok: true, ip, name: clean });
});
app.post("/api/status/probe", async (c) => c.json({ ok: await probe(), exitIp: state.exitIp, warpOn: state.warpOn, warpValue: state.warpValue }));

// ---------- 账号 ----------
function maskAccount(a: any) {
  const { email, ...rest } = a; return { ...rest, license_key: a.license_key ? "••••••" : "" };
}
app.get("/api/accounts", async (c) => {
  const list = listAccounts();
  const out = [];
  for (const a of list) {
    out.push({ ...maskAccount(a), current: state.currentAccountId === a.id,
      pending: state.pendingAccountId === a.id && state.currentAccountId !== a.id,
      teamCheck: a.type === "zero_trust" ? await teamCheck(a) : null });
  }
  return c.json(out);
});
app.post("/api/accounts/reorder", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const ids = Array.isArray(b.ids) ? b.ids.map(Number) : [];
  const all = listAccounts().map(a => a.id);
  if (ids.length !== all.length || new Set(ids).size !== ids.length || ids.some((id: number) => !all.includes(id)))
    return c.json({ error: "账号顺序不完整" }, 400);
  const tx = db.transaction((list: number[]) => {
    list.forEach((id, i) => db.query("UPDATE accounts SET priority=? WHERE id=?").run(i, id));
  });
  tx(ids);
  log("info", `容灾顺序已调整: ${ids.join(" → ")}`);
  return c.json({ ok: true });
});
app.post("/api/accounts/:id/team-check", async (c) => {
  const acc = getAccount(parseInt(c.req.param("id")));
  if (!acc) return c.json({ error: "账号不存在" }, 404);
  return c.json(await teamCheck(acc));
});
app.post("/api/accounts", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  if (!["zero_trust", "consumer", "warp_plus"].includes(b.type))
    return c.json({ error: "类型必填" }, 400);
  if (b.type === "zero_trust" && !b.team) return c.json({ error: "Zero Trust 需填团队名" }, 400);
  // 名称可选，留空自动命名
  if (!String(b.name || "").trim()) {
    b.name = b.type === "zero_trust" ? `${String(b.team).replace(/\.cloudflareaccess\.com$/i, "")} · Zero Trust`
      : b.type === "warp_plus" ? "WARP+ 账号" : "普通免费账号";
  }
  const maxP = (db.query("SELECT COALESCE(MAX(priority),-1) AS m FROM accounts").get() as any).m;
  const r = db.query("INSERT INTO accounts(name,type,team,license_key,enabled,priority) VALUES(?,?,?,?,1,?)")
    .run(b.name, b.type, b.team || "", b.license_key ? await encryptSecret(b.license_key) : "", maxP + 1);
  const id = Number(r.lastInsertRowid);
  log("info", `添加账号: ${b.name} (${b.type})，自动切换`);
  const act = await activateAccount(id);
  // 事务性：ZT 硬失败（无授权链接）不留记录；待授权保留记录并明确状态
  if (!act.ok && !act.needsAuth && b.type === "zero_trust") {
    db.query("DELETE FROM accounts WHERE id=?").run(id);
    return c.json({ ok: false, error: act.error || "Zero Trust 注册失败" }, 502);
  }
  return c.json({ ok: true, id, switched: act.ok, needsAuth: act.needsAuth, authUrl: act.authUrl, error: act.error || "" });
});
app.post("/api/accounts/:id/switch", async (c) => {
  const r = await activateAccount(parseInt(c.req.param("id")));
  return c.json({ ok: r.ok, needsAuth: r.needsAuth, authUrl: r.authUrl, error: r.error || "" });
});
app.put("/api/accounts/:id", async (c) => {
  const id = parseInt(c.req.param("id"));
  const b = await c.req.json().catch(() => ({}));
  const acc = getAccount(id);
  if (!acc) return c.json({ error: "账号不存在" }, 404);
  db.query("UPDATE accounts SET name=?,team=?,enabled=?,priority=? WHERE id=?")
    .run(b.name ?? acc.name, b.team ?? acc.team,
         b.enabled !== undefined ? (b.enabled ? 1 : 0) : acc.enabled,
         b.priority ?? acc.priority, id);
  if (b.license_key) db.query("UPDATE accounts SET license_key=? WHERE id=?").run(await encryptSecret(b.license_key), id);
  return c.json({ ok: true });
});
app.delete("/api/accounts/:id", async (c) => {
  const id = parseInt(c.req.param("id"));
  const wasCurrent = state.currentAccountId === id;
  db.query("DELETE FROM accounts WHERE id=?").run(id);
  if (state.pendingAccountId === id) { state.pendingAccountId = null; setSetting("pending_account_id", ""); }
  if (wasCurrent) {
    state.currentAccountId = null; setSetting("current_account_id", "");
    if (getSetting("registered_account_id") === String(id)) setSetting("registered_account_id", "");
    await disconnectWarp(true);
  }
  log("warn", `删除账号 id=${id}${wasCurrent ? "（当前账号，隧道已断开）" : ""}`);
  return c.json({ ok: true, wasCurrent });
});

// ---------- WARP 控制 ----------
app.post("/api/warp/restart", async (c) => c.json({ ok: await restartWarp() }));
app.post("/api/warp/connect", async (c) => {
  const acc = state.currentAccountId ? getAccount(state.currentAccountId) : listAccounts().find(a => a.enabled);
  return c.json({ ok: await connectWarp(acc || undefined) });
});
app.post("/api/warp/disconnect", async (c) => { await disconnectWarp(true); return c.json({ ok: true }); });
app.post("/api/warp/registration-token", async (c) => {
  const { tokenUrl } = await c.req.json().catch(() => ({}));
  if (!tokenUrl || !String(tokenUrl).startsWith("com.cloudflare.warp://"))
    return c.json({ error: "请粘贴 com.cloudflare.warp:// 开头的授权链接" }, 400);
  return c.json({ ok: await submitRegistrationToken(String(tokenUrl).trim()) });
});

// ---------- 设置：局域网 IP（配置生成用，落库保存） ----------
function validIPv4(s: string) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim());
  return !!m && m.slice(1).every((n) => +n <= 255);
}
app.get("/api/settings/lan-ip", (c) => c.json({ ip: getSetting("lan_ip", "127.0.0.1") || "127.0.0.1", auto: lanIpAuto(), proxyPort: PROXY_PORT }));
app.post("/api/settings/lan-ip", async (c) => {
  const { ip, auto } = await c.req.json().catch(() => ({}));
  if (!ip || !validHost(String(ip))) return c.json({ error: "IP 格式不正确" }, 400);
  setSetting("lan_ip", String(ip).trim());
  setSetting("lan_ip_auto", auto === false ? "0" : "1");
  return c.json({ ok: true, ip: String(ip).trim(), auto: auto !== false, proxyPort: PROXY_PORT });
});

// 订阅 key：查看（无则生成）/ 重置（旧地址立即失效），均需登录
app.get("/api/settings/subscription", (c) => c.json({ key: subKey(), webPort: WEB_PORT, proxyPort: PROXY_PORT }));
app.post("/api/settings/subscription/reset", (c) => {
  setSetting("sub_key", "");
  const key = subKey();
  log("warn", "订阅 key 已重置，旧订阅地址失效");
  return c.json({ ok: true, key, webPort: WEB_PORT, proxyPort: PROXY_PORT });
});

// ---------- 日志 ----------
app.get("/api/logs", (c) => {
  const limit = Math.min(parseInt(c.req.query("limit") || "200"), 1000);
  return c.json(getLogs(limit));
});
app.post("/api/logs/clear", (c) => { clearLogs(); log("info", "日志已清空"); return c.json({ ok: true }); });

app.all("/api/*", (c) => c.json({ error: "接口不存在" }, 404));

// ---------- 静态托管前端产物 ----------
app.use("/*", serveStatic({ root: DIST }));
app.get("*", async (c) => {
  const f = Bun.file(`${DIST}/index.html`);
  if (await f.exists()) return c.html(await f.text());
  return c.text("前端未构建", 404);
});

// ---------- 启动 ----------
if (process.argv.includes("--healthcheck")) {
  try {
    const r = await fetch(`http://127.0.0.1:${WEB_PORT}/healthz`);
    process.exit(r.ok ? 0 : 1);
  } catch { process.exit(1); }
}
// 探活/出口检测必须直连走隧道：清掉代理环境变量，防 fetch 绕代理环路或误判 warp=off
for (const k of ["http_proxy","https_proxy","HTTP_PROXY","HTTPS_PROXY","all_proxy","ALL_PROXY"]) {
  if (process.env[k]) { log("warn", `清除代理环境变量 ${k}（探活须直连隧道）`); delete process.env[k]; }
}
checkResolvConf();
startProxy(PROXY_PORT);
await ensureSvc();
const savedId = parseInt(getSetting("current_account_id", "0"));
if (savedId) state.currentAccountId = savedId;
const pendingId = parseInt(getSetting("pending_account_id", "0"));
// 待授权账号同时是当前账号 = 授权早已完成、标记残留（旧版授权成功未清库），启动即自愈
if (pendingId && pendingId !== savedId) state.pendingAccountId = pendingId;
else if (pendingId) setSetting("pending_account_id", "");
const first = (savedId && getAccount(savedId)) || listAccounts().find(a => a.enabled);
if (state.available && first && !state.manualDisconnected) connectWarp(first).catch(() => {});
startScheduler();
startTrafficSampler();
log("info", `vh-warp 启动: web=${WEB_PORT} proxy=${PROXY_PORT}`);

export default { port: WEB_PORT, hostname: "0.0.0.0", fetch: app.fetch };
