import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { serveStatic } from "hono/bun";
import { db, getSetting, setSetting, log, getLogs, clearLogs, listAccounts, getAccount, setDeviceAlias, setCurrentAccount, setPendingAccount } from "./db";
import { encryptSecret, decryptSecret } from "./crypto";
import { startProxy, connectionsSnapshot, flushProxyTraffic } from "./proxy";
import * as proxyMod from "./proxy";
import * as warpMod from "./warp";
import { buildExitLocation } from "./exit-location";
import { buildSubscription, SUB_CLIENTS, SUB_CONTENT_TYPE, SUB_FILENAME, type SubClient } from "./subscription";
import { state, ensureSvc, checkResolvConf, connectWarp, disconnectWarp, restartWarp, switchAccount, startScheduler, probe, submitRegistrationToken, activateAccount, reauthAccount, teamCheck, startTrafficSampler, sampleTraffic, warpSvcPid, probeStats, probeDots, reconnectStats } from "./warp";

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

// 清代理环境变量必须在 healthcheck 分支之前：健康检查 fetch 不能绕代理
for (const k of ["http_proxy","https_proxy","HTTP_PROXY","HTTPS_PROXY","all_proxy","ALL_PROXY"]) {
  if (process.env[k]) { log("warn", `清除代理环境变量 ${k}（探活/健康检查须直连）`); delete process.env[k]; }
}
// 全局兜底：漏网异常只记日志不退出，避免靠 Docker 反复拉起
process.on("uncaughtException", (e) => { try { log("error", `未捕获异常（已兜底不退出）: ${e?.stack || e}`); } catch {} });
process.on("unhandledRejection", (e: any) => { try { log("error", `未处理 Promise 拒绝（已兜底不退出）: ${e?.stack || e}`); } catch {} });

const app = new Hono();

// /healthz 免鉴权，供 Docker healthcheck
app.get("/healthz", (c) => c.json({ ok: true, available: state.available, connected: state.connected }));

// ---------- 鉴权 ----------
const sessions = new Map<string, number>(); // token -> expiry
const SESSION_MAX = 100;
function pruneSessions() {
  const now = Date.now();
  for (const [t, exp] of sessions) if (exp <= now) sessions.delete(t);
  while (sessions.size > SESSION_MAX) sessions.delete(sessions.keys().next().value!);
}
setInterval(pruneSessions, 3600 * 1000).unref?.();

// 登录限流：按 IP 计数 + 全局上限；verify 前预占名额防并发绕过
interface RateState { fails: number; inflight: number; lockUntil: number }
const rateMap = new Map<string, RateState>();
let globalInflight = 0;
function clientIp(c: any): string {
  try { return c.env?.server?.requestIP?.(c.req.raw)?.address || "unknown"; } catch { return "unknown"; }
}
function rateAcquire(key: string): RateState | null {
  if (globalInflight >= 20) return null; // 全局并发上限防 argon2 CPU DoS
  let st = rateMap.get(key);
  if (!st) { st = { fails: 0, inflight: 0, lockUntil: 0 }; rateMap.set(key, st); }
  if (Date.now() < st.lockUntil) return null;
  if (st.fails + st.inflight >= 5) return null; // 预占：并发请求也占名额
  st.inflight++; globalInflight++;
  return st;
}
function rateRelease(st: RateState, ok: boolean, label: string) {
  st.inflight--; globalInflight--;
  if (ok) { st.fails = 0; return; }
  st.fails++;
  if (st.fails >= 5) { st.lockUntil = Date.now() + 5 * 60 * 1000; st.fails = 0; log("warn", `${label}失败 5 次，该来源锁定 5 分钟`); }
}
setInterval(() => { const now = Date.now(); for (const [k, v] of rateMap) if (!v.inflight && now > v.lockUntil + 3600e3) rateMap.delete(k); }, 3600 * 1000).unref?.();

function hasPassword() { return !!getSetting("admin_password_hash"); }
function authed(c: any) {
  const t = getCookie(c, "session");
  if (!t) return false;
  const exp = sessions.get(t) || 0;
  if (exp <= Date.now()) { sessions.delete(t); return false; }
  return true;
}
function issueSession(c: any) {
  pruneSessions();
  const token = crypto.randomUUID() + crypto.randomUUID();
  sessions.set(token, Date.now() + 7 * 24 * 3600 * 1000);
  setCookie(c, "session", token, { httpOnly: true, path: "/", maxAge: 7 * 24 * 3600, sameSite: "Lax" });
}
const validPassword = (v: any) => typeof v === "string" && v.length >= 8 && v.length <= 256;

app.get("/api/auth/state", (c) => c.json({ hasPassword: hasPassword(), loggedIn: authed(c), webPort: WEB_PORT, proxyPort: PROXY_PORT }));

app.post("/api/auth/setup", async (c) => {
  if (hasPassword()) return c.json({ error: "已设置密码" }, 400);
  const { password } = await c.req.json().catch(() => ({}));
  if (!validPassword(password)) return c.json({ error: "密码需 8-256 位" }, 400);
  setSetting("admin_password_hash", await Bun.password.hash(password));
  issueSession(c);
  log("info", "管理员密码已设置");
  return c.json({ ok: true });
});

app.post("/api/auth/login", async (c) => {
  const { password } = await c.req.json().catch(() => ({}));
  const hash = getSetting("admin_password_hash");
  if (!hash) return c.json({ error: "尚未设置密码" }, 400);
  if (typeof password !== "string" || !password || password.length > 256) return c.json({ error: "密码错误" }, 401);
  const st = rateAcquire("login:" + clientIp(c));
  if (!st) return c.json({ error: "失败次数过多，已锁定，请稍后再试" }, 429);
  let ok = false;
  try { ok = await Bun.password.verify(password, hash); } catch {}
  rateRelease(st, ok, "登录");
  if (ok) { issueSession(c); return c.json({ ok: true }); }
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
// 同步生成、无 await 间隙，并发请求不会生成两个 key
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
  // 接受单标签局域网主机名（如 nas），也接受多级域名
  return validIPv4(v) || (/^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*$/.test(v) && !v.includes(".."));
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
app.get("/sub/:key/:client", async (c) => {
  const client = c.req.param("client") as SubClient;
  if (!SUB_CLIENTS.includes(client) || !keyEq(c.req.param("key"), subKey()))
    return c.text("Not Found", 404);
  const body = buildSubscription(client, {
    ip: subHost(c),
    port: PROXY_PORT,
    mode: c.req.query("mode") === "global" ? "global" : "rule",
    ads: c.req.query("ads") !== "0",
    connected: state.connected, loc: state.loc, colo: state.colo,
    username: getSetting("proxy_username", "") || undefined,
    password: (await decryptSecret(getSetting("proxy_password_enc", ""))) || undefined,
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
  if (!validPassword(newPassword)) return c.json({ error: "新密码需 8-256 位" }, 400);
  if (typeof oldPassword !== "string" || !oldPassword || oldPassword.length > 256)
    return c.json({ error: "旧密码错误" }, 401);
  const st = rateAcquire("change-pw:" + clientIp(c));
  if (!st) return c.json({ error: "旧密码尝试次数过多，已锁定，请稍后再试" }, 429);
  let okOld = false;
  try { okOld = await Bun.password.verify(oldPassword, getSetting("admin_password_hash")); } catch {}
  rateRelease(st, okOld, "改密旧密码验证");
  if (!okOld) return c.json({ error: "旧密码错误" }, 401);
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
  const recStats = reconnectStats();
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
    autoRecoveries: recStats.count,
    lastReconnectAt: recStats.lastAt,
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
    authSuspectAccountId: state.authSuspectAccountId,
    retryAccountId: state.retryAccountId, retryAt: state.retryAt, retryRounds: state.retryRounds,
    webPort: WEB_PORT, proxyPort: PROXY_PORT,
  });
});
// 设备备注名：空名清除备注（回落反向 DNS 名或 IP）
app.post("/api/devices/alias", async (c) => {
  const { ip, name } = await c.req.json().catch(() => ({}));
  const ipOk = typeof ip === "string" && ip.length <= 64 &&
    (validIPv4(ip) || /^[0-9a-fA-F:]+$/.test(ip) && ip.includes(":"));
  if (!ipOk) return c.json({ error: "IP 不合法" }, 400);
  if (name !== undefined && typeof name !== "string") return c.json({ error: "备注不合法" }, 400);
  const clean = String(name || "").trim().slice(0, 40);
  setDeviceAlias(ip, clean);
  return c.json({ ok: true, ip, name: clean });
});
app.post("/api/status/probe", async (c) => c.json({ ok: await probe(), exitIp: state.exitIp, warpOn: state.warpOn, warpValue: state.warpValue }));

// ---------- 账号 ----------
function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
const isStr = (v: any, max: number) => typeof v === "string" && v.length <= max;
// team 防参数注入：只允许字母数字与 . -，拒绝 - 开头/空白/控制字符
function validTeam(v: any): boolean {
  return typeof v === "string" && v.length >= 1 && v.length <= 100 &&
    /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(v) && !v.includes("..");
}
function maskAccount(a: any) {
  const { is_current, pending_auth, auth_suspect, retry_at, retry_rounds, ...rest } = a;
  return { ...rest, license_key: a.license_key ? "••••••" : "" };
}
app.get("/api/accounts", async (c) => {
  const list = listAccounts();
  const out = [];
  for (const a of list) {
    out.push({ ...maskAccount(a), current: state.currentAccountId === a.id,
      pending: state.pendingAccountId === a.id && state.currentAccountId !== a.id,
      authSuspect: state.authSuspectAccountId === a.id,
      teamCheck: a.type === "zero_trust" ? await teamCheck(a) : null });
  }
  return c.json(out);
});
app.post("/api/accounts/reorder", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const ids = Array.isArray(b.ids) && b.ids.every((x: any) => Number.isSafeInteger(x) && x > 0) ? b.ids : [];
  const all = listAccounts().map(a => a.id);
  if (ids.length !== all.length || new Set(ids).size !== ids.length || ids.some((id: number) => !all.includes(id)))
    return c.json({ error: "账号顺序不完整" }, 400);
  const tx = db.transaction((list: number[]) => {
    // priority 唯一索引即时检查：先整体偏移避开冲突，再落最终顺序
    list.forEach((id, i) => db.query("UPDATE accounts SET priority=? WHERE id=?").run(1_000_000 + i, id));
    list.forEach((id, i) => db.query("UPDATE accounts SET priority=? WHERE id=?").run(i, id));
  });
  tx(ids);
  log("info", `容灾顺序已调整: ${ids.join(" → ")}`);
  return c.json({ ok: true });
});
app.post("/api/accounts/:id/team-check", async (c) => {
  const id = parseId(c.req.param("id"));
  if (id === null) return c.json({ error: "账号 id 不合法" }, 400);
  const acc = getAccount(id);
  if (!acc) return c.json({ error: "账号不存在" }, 404);
  return c.json(await teamCheck(acc));
});
app.post("/api/accounts", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  if (!["zero_trust", "consumer", "warp_plus"].includes(b.type))
    return c.json({ error: "类型必填" }, 400);
  if (b.name !== undefined && !isStr(b.name, 64)) return c.json({ error: "名称不合法（最多 64 字）" }, 400);
  if (b.team !== undefined && b.team !== "" && !validTeam(b.team)) return c.json({ error: "团队名不合法" }, 400);
  if (b.license_key !== undefined && b.license_key !== "" && !isStr(b.license_key, 512))
    return c.json({ error: "License 不合法" }, 400);
  if (b.type === "zero_trust" && !b.team) return c.json({ error: "Zero Trust 需填团队名" }, 400);
  // 名称可选，留空自动命名
  if (!String(b.name || "").trim()) {
    b.name = b.type === "zero_trust" ? `${String(b.team).replace(/\.cloudflareaccess\.com$/i, "")} · Zero Trust`
      : b.type === "warp_plus" ? "WARP+ 账号" : "普通免费账号";
  }
  const maxP = (db.query("SELECT COALESCE(MAX(priority),-1) AS m FROM accounts").get() as any).m;
  const r = db.query("INSERT INTO accounts(name,type,team,license_key,enabled,priority,created_at) VALUES(?,?,?,?,1,?,?)")
    .run(b.name, b.type, b.type === "zero_trust" ? b.team : "",
      b.type === "warp_plus" && b.license_key ? await encryptSecret(b.license_key) : "", maxP + 1, Date.now());
  const id = Number(r.lastInsertRowid);
  log("info", `添加账号: ${b.name} (${b.type})，自动切换`);
  const act = await activateAccount(id);
  // 事务性：所有类型硬失败都不留孤儿记录；待授权保留记录并明确状态
  if (!act.ok && !act.needsAuth) {
    db.query("DELETE FROM accounts WHERE id=?").run(id);
    return c.json({ ok: false, error: act.error || "账号启用失败" }, 502);
  }
  return c.json({ ok: true, id, switched: act.ok, needsAuth: act.needsAuth, authUrl: act.authUrl, error: act.error || "" });
});
app.post("/api/accounts/:id/switch", async (c) => {
  const id = parseId(c.req.param("id"));
  if (id === null) return c.json({ error: "账号 id 不合法" }, 400);
  const r = await activateAccount(id);
  return c.json({ ok: r.ok, needsAuth: r.needsAuth, authUrl: r.authUrl, error: r.error || "" });
});
app.post("/api/accounts/:id/reauth", async (c) => {
  const id = parseId(c.req.param("id"));
  if (id === null) return c.json({ error: "账号 id 不合法" }, 400);
  if (!getAccount(id)) return c.json({ error: "账号不存在" }, 404);
  const r = await reauthAccount(id);
  return c.json({ ok: r.ok, needsAuth: r.needsAuth, authUrl: r.authUrl, error: r.error || "" });
});
app.put("/api/accounts/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  if (id === null) return c.json({ error: "账号 id 不合法" }, 400);
  const b = await c.req.json().catch(() => ({}));
  const acc = getAccount(id);
  if (!acc) return c.json({ error: "账号不存在" }, 404);
  if (b.name !== undefined && !isStr(b.name, 64)) return c.json({ error: "名称不合法（最多 64 字）" }, 400);
  if (b.team !== undefined && b.team !== "" && !validTeam(b.team)) return c.json({ error: "团队名不合法" }, 400);
  if (b.license_key !== undefined && b.license_key !== "" && !isStr(b.license_key, 512))
    return c.json({ error: "License 不合法" }, 400);
  if (b.priority !== undefined && !(Number.isSafeInteger(b.priority) && b.priority >= 0 && b.priority <= 10000))
    return c.json({ error: "优先级不合法" }, 400);
  const isCurrent = state.currentAccountId === id;
  if (isCurrent && b.enabled === false)
    return c.json({ error: "当前使用中的账号不能禁用，请先切换到其他账号或断开连接" }, 400);
  if (isCurrent && b.team !== undefined && b.team !== acc.team)
    return c.json({ error: "当前使用中的账号不能修改团队名，请先切换到其他账号" }, 400);
  try {
    db.query("UPDATE accounts SET name=?,team=?,enabled=?,priority=? WHERE id=?")
      .run(b.name ?? acc.name, acc.type === "zero_trust" ? (b.team ?? acc.team) : "",
           b.enabled !== undefined ? (b.enabled ? 1 : 0) : acc.enabled,
           b.priority ?? acc.priority, id);
  } catch (e: any) {
    if (/UNIQUE|CHECK/i.test(String(e?.message || e))) return c.json({ error: "优先级已被其他账号占用或字段不合法" }, 409);
    throw e;
  }
  if (b.license_key && acc.type === "warp_plus") db.query("UPDATE accounts SET license_key=? WHERE id=?").run(await encryptSecret(b.license_key), id);
  return c.json({ ok: true });
});
app.delete("/api/accounts/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  if (id === null) return c.json({ error: "账号 id 不合法" }, 400);
  if ((warpMod as any).isSwitching?.()) return c.json({ error: "账号切换进行中，请稍后再删除" }, 409);
  if (!getAccount(id)) return c.json({ error: "账号不存在" }, 404);
  const wasCurrent = state.currentAccountId === id;
  db.query("DELETE FROM accounts WHERE id=?").run(id);
  // 手动删除账号才删该账号自己的配置备份；删失败只记日志不阻塞
  try { (warpMod as any).deleteRegistrationBackup?.(id); } catch (e: any) { log("error", `删除账号 id=${id} 配置备份失败: ${e?.message || e}`); }
  if (state.authSuspectAccountId === id) state.authSuspectAccountId = null;
  if (state.retryAccountId === id) { state.retryAccountId = null; state.retryAt = null; state.retryRounds = 0; }
  if (state.pendingAccountId === id) state.pendingAccountId = null;
  if (wasCurrent) {
    state.currentAccountId = null;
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
  if (!tokenUrl || typeof tokenUrl !== "string" || tokenUrl.length > 4096 || !tokenUrl.startsWith("com.cloudflare.warp://"))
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

// 代理认证：默认无密码；设置后 SOCKS5/HTTP 代理需用户名密码，订阅配置同步带上
app.get("/api/settings/proxy-auth", (c) => c.json({
  username: getSetting("proxy_username", ""),
  hasPassword: !!getSetting("proxy_password_enc", ""),
}));
app.post("/api/settings/proxy-auth", async (c) => {
  const { username, password } = await c.req.json().catch(() => ({}));
  const u = typeof username === "string" ? username.trim() : "";
  const pw = typeof password === "string" ? password : "";
  if (!u && !pw) {
    setSetting("proxy_username", ""); setSetting("proxy_password_enc", "");
    (proxyMod as any).setProxyAuth?.("", "");
    log("info", "代理认证已关闭（无密码）");
    return c.json({ ok: true, username: "", hasPassword: false });
  }
  if (!u || !pw) return c.json({ error: "用户名和密码需同时填写，或同时留空关闭认证" }, 400);
  if (u.length > 64 || /[:\u0000-\u001f\u007f,=]/.test(u)) return c.json({ error: "用户名不合法（最多 64 字，不能含冒号/逗号/控制字符）" }, 400);
  if (pw.length > 128 || /[\u0000-\u001f\u007f,]/.test(pw)) return c.json({ error: "密码不合法（最多 128 字，不能含逗号/控制字符）" }, 400);
  setSetting("proxy_username", u);
  setSetting("proxy_password_enc", await encryptSecret(pw));
  (proxyMod as any).setProxyAuth?.(u, pw);
  log("info", "代理认证已更新，立即生效");
  return c.json({ ok: true, username: u, hasPassword: true });
});

// ---------- 日志 ----------
app.get("/api/logs", (c) => {
  const raw = c.req.query("limit") || "200";
  const limit = /^\d+$/.test(raw) ? Math.max(1, Math.min(parseInt(raw), 1000)) : 200;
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
    const r = await fetch(`http://127.0.0.1:${WEB_PORT}/healthz`, { signal: AbortSignal.timeout(5000) });
    process.exit(r.ok ? 0 : 1);
  } catch { process.exit(1); }
}
checkResolvConf();
// 代理门禁：隧道未连通/手动断开时拒绝转发，杜绝 fail-open 直连泄漏
(proxyMod as any).setProxyGate?.(() => state.connected && !state.manualDisconnected);
startProxy(PROXY_PORT);
{
  const u = getSetting("proxy_username", "");
  const pw = u ? await decryptSecret(getSetting("proxy_password_enc", "")) : "";
  (proxyMod as any).setProxyAuth?.(u, pw);
  if (u && !pw) log("error", "代理认证用户名已设置但密码解密失败，代理将拒绝所有认证请求，请重新设置代理密码");
}
await ensureSvc();
// current/pending/authSuspect/retry 已由 warp.ts 从 accounts 列加载
const savedId = state.currentAccountId;
// 待授权账号同时是当前账号 = 授权早已完成、标记残留，启动即自愈
if (state.pendingAccountId && state.pendingAccountId === savedId) {
  state.pendingAccountId = null;
  setPendingAccount(null);
}
const savedAcc = savedId ? getAccount(savedId) : null;
const first = (savedAcc?.enabled ? savedAcc : null) || listAccounts().find(a => a.enabled);
if (first && first.id !== savedId) { // 禁用账号不连接，落到第一个启用账号
  state.currentAccountId = first.id;
  setCurrentAccount(first.id);
}
if (state.available && first && !state.manualDisconnected) connectWarp(first).catch(() => {});
startScheduler();
startTrafficSampler();
log("info", `vh-warp 启动: web=${WEB_PORT} proxy=${PROXY_PORT}`);

// 优雅退出：落库流量、断隧道/停 svc，5 秒超时强退
let shuttingDown = false;
async function gracefulShutdown(sig: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  log("info", `收到 ${sig}，优雅退出中`);
  setTimeout(() => process.exit(0), 5000).unref?.();
  try { flushProxyTraffic(); } catch {}
  try {
    if ((warpMod as any).shutdownWarp) await (warpMod as any).shutdownWarp();
    else await disconnectWarp(true);
  } catch {}
  try { flushProxyTraffic(); } catch {}
  process.exit(0);
}
process.on("SIGTERM", () => { void gracefulShutdown("SIGTERM"); });
process.on("SIGINT", () => { void gracefulShutdown("SIGINT"); });

export default { port: WEB_PORT, hostname: "0.0.0.0", fetch: app.fetch };
