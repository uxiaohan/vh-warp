import { log, listAccounts, getAccount, getSetting, setSetting, recordProbeBucket, probeDots24h, addTrafficBytes, trafficTotals24h, recordReconnect, reconnectStats24h, type Account } from "./db";
import { decryptSecret } from "./crypto";
import { existsSync, readFileSync } from "node:fs";
import { lookup } from "node:dns/promises";

// 官方 cloudflare-mesh 包二进制在 /bin（非 /usr/bin），且 debian slim 无 which 命令，
// 必须用绝对路径探测，禁止用 which 判断（实机误报根因）。
const WARP_SVC = ["/bin/warp-svc", "/usr/bin/warp-svc"].find(p => existsSync(p)) || "warp-svc";
const WARP_CLI = ["/bin/warp-cli", "/usr/bin/warp-cli"].find(p => existsSync(p)) || "warp-cli";

// WARP 控制与容灾调度：全局模式（Traffic and DNS），MASQUE，UDP 回退 TCP 443。
// 不使用 Local proxy 模式。本地开发无 warp 客户端时优雅降级。

export interface WarpState {
  available: boolean;
  connected: boolean;
  exitIp: string;
  warpOn: boolean;
  warpValue: string; // trace 实测值: on=免费 / plus=Zero Trust或WARP+ / off=未走隧道
  currentAccountId: number | null;
  startedAt: number;
  lastProbeAt: string;
  lastProbeOk: boolean;
  probeHistory: { at: string; ok: boolean; ms: number | null }[];
  colo: string; // trace colo，如 LAX
  loc: string; // trace loc，如 US
  gateway: string; // trace gateway: on/off
  connectedSince: number | null; // 隧道建立时间戳，运行时长由此算
  autoRecoveries: number; // 调度自动恢复次数
  traffic: { downBps: number; upBps: number; totalDown24h: number; totalUp24h: number } | null; // /proc/net/dev 采样速率 + 近24h总量，拿不到为 null
  manualDisconnected: boolean; // 管理员手动断开：调度暂停探活/重连，探活点记无状态
  failStreak: number;
  allFailed: boolean;
  rssMb: number;
  probeMs: number;
  pendingAccountId: number | null;
}

export const state: WarpState = {
  available: false, connected: false, exitIp: "", warpOn: false, warpValue: "",
  currentAccountId: null, startedAt: Date.now(),
  lastProbeAt: "", lastProbeOk: false, probeHistory: [], failStreak: 0, allFailed: false,
  rssMb: 0, probeMs: 0, pendingAccountId: null,
  colo: "", loc: "", gateway: "", connectedSince: null, autoRecoveries: reconnectStats24h().count, traffic: null, manualDisconnected: getSetting("manual_disconnected") === "1",
};

let svcProc: any = null;
let svcBackoffMs = 1000;
let switching = false;
let lastSwitchAt = 0;
const SWITCH_DEBOUNCE_MS = 60_000;

async function run(cmd: string[], timeoutMs = 30000): Promise<{ code: number; out: string }> {
  try {
    const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
    const timer = setTimeout(() => { try { proc.kill(); } catch {} }, timeoutMs);
    const [out, err] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const code = await proc.exited;
    clearTimeout(timer);
    return { code, out: (out + err).trim() };
  } catch (e: any) {
    return { code: -1, out: String(e?.message || e) };
  }
}

export async function warpCli(args: string[], timeoutMs = 30000) {
  return run([WARP_CLI, "--accept-tos", ...args], timeoutMs);
}

export async function ensureSvc() {
  state.available = existsSync(WARP_SVC);
  if (!state.available) {
    log("warn", "未找到 warp-svc，隧道功能不可用（本地开发模式）");
    return;
  }
  if (!svcProc) {
    svcProc = Bun.spawn([WARP_SVC], { stdout: "ignore", stderr: "ignore" });
    svcProc.exited.then((code: number) => {
      log("warn", `warp-svc 退出 code=${code}，${svcBackoffMs / 1000}s 后拉起`);
      svcProc = null;
      setTimeout(() => { ensureSvc().catch(() => {}); }, svcBackoffMs);
      svcBackoffMs = Math.min(svcBackoffMs * 2, 60_000);
    });
    log("info", `warp-svc 已启动 (${WARP_SVC})`);
    await Bun.sleep(2000);
    svcBackoffMs = 1000;
  }
}

export function extractAuthUrl(out: string): string {
  const m = out.match(/https:\/\/[^\s'"]+/g) || [];
  return m.find(u => /cloudflareaccess|warp/i.test(u)) || m[0] || "";
}

export async function registerAccount(acc: Account): Promise<{ ok: boolean; authUrl: string; error: string }> {
  if (!state.available) return { ok: false, authUrl: "", error: "WARP 客户端不可用" };
  await warpCli(["registration", "delete"], 15000);
  let r;
  if (acc.type === "zero_trust") {
    r = await warpCli(["registration", "new", acc.team], 60000);
  } else {
    r = await warpCli(["registration", "new"], 60000);
    if (acc.type === "warp_plus" && acc.license_key) {
      const key = await decryptSecret(acc.license_key);
      if (key) await warpCli(["registration", "license", key], 30000);
    }
  }
  // 授权链接必须完整出现在日志里（日志接口需登录），否则无头容器无法完成 Zero Trust 注册
  log(r.code === 0 ? "info" : "error", `账号 ${acc.name} 注册: ${r.out.slice(0, 600)}`);
  if (r.code === 0) setSetting("registered_account_id", String(acc.id));
  const authUrl = extractAuthUrl(r.out);
  return { ok: r.code === 0, authUrl, error: r.code === 0 ? "" : (r.out.split("\n").filter(Boolean).pop() || "注册失败").slice(0, 200) };
}

export async function warpStatus(): Promise<string> {
  const r = await warpCli(["status"], 15000);
  return r.out;
}
// status 输出格式容错：新版 "Status update: Connected"，旧版裸 "Connected"；
// 排除 Disconnected/Connecting/Not connected 的误匹配
export function parseConnected(out: string): boolean {
  if (/disconnected|not connected|connecting|unable|error/i.test(out)) return false;
  return /status update:\s*connected/i.test(out) || /^connected\b/im.test(out) || /\bconnected\b/i.test(out);
}
async function waitConnected(timeoutMs = 45000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const out = await warpStatus();
    if (parseConnected(out)) return true;
    if (/unable|error|failed/i.test(out) && Date.now() - t0 > 10000) log("warn", `warp status: ${out.slice(0,160)}`);
    await Bun.sleep(2000);
  }
  return false;
}
async function applySplitExclude() {
  // 局域网/Docker 网段不进隧道，避免代理回环与管理台失联；ZT 受管时命令可能被拒，忽略
  for (const cidr of ["10.0.0.0/8","172.16.0.0/12","192.168.0.0/16","127.0.0.0/8"]) {
    await warpCli(["tunnel", "ip", "add", cidr], 10000).catch(() => null);
  }
}
async function applyGlobalModeAndConnect(): Promise<{ ok: boolean; error: string }> {
  await warpCli(["tunnel", "protocol", "set", "MASQUE"], 15000);
  await warpCli(["mode", "warp"], 15000);
  await applySplitExclude();
  const r = await warpCli(["connect"], 30000);
  log("info", `warp connect: ${r.out.slice(0, 200)}`);
  if (!(await waitConnected())) return { ok: false, error: "隧道未就绪：warp-cli status 未变为 Connected，检查网络/UDP 是否被拦" };
  // 隧道刚连通时路由/DNS 还在收敛：多轮探活重试满 60s 再判失败，不立即回滚
  const deadline = Date.now() + 60_000;
  let round = 0;
  while (Date.now() < deadline) {
    round++;
    if (await probe()) return { ok: true, error: "" };
    log("warn", `启用探活第 ${round} 轮未通，等待隧道稳定后重试`);
    if (Date.now() + 5000 < deadline) await Bun.sleep(5000);
  }
  return { ok: false, error: "隧道已 Connected 但 60s 内探活未通（详见日志探活摘要），检查分流排除与出口" };
}

export async function hasRegistration(): Promise<boolean> {
  const r = await warpCli(["registration", "show"], 15000);
  return r.code === 0 && !/no registration|not registered|missing registration|registration.*not found/i.test(r.out) && /device|account|registration/i.test(r.out);
}

// Zero Trust 无头注册：浏览器授权后把 com.cloudflare.warp://...auth?token=... 粘贴回来
export async function submitRegistrationToken(tokenUrl: string): Promise<boolean> {
  if (!state.available) return false;
  const r = await warpCli(["registration", "token", tokenUrl], 30000);
  log(r.code === 0 ? "info" : "error", `注册令牌提交: code=${r.code}`);
  if (r.code !== 0) return false;
  const res = await applyGlobalModeAndConnect();
  const ok = res.ok;
  if (!ok) log("error", `授权后连接失败: ${res.error}`);
  if (ok && state.pendingAccountId) {
    state.currentAccountId = state.pendingAccountId;
    setSetting("current_account_id", String(state.pendingAccountId));
    setSetting("registered_account_id", String(state.pendingAccountId));
    state.pendingAccountId = null;
    setSetting("pending_account_id", "");
  }
  return ok;
}

export async function connectWarp(acc?: Account, forceRegister = false): Promise<boolean> {
  state.manualDisconnected = false; setSetting("manual_disconnected", "0");
  if (!state.available) return false;
  if (acc) {
    // 重启/重连时复用已持久化的注册，避免每次都删注册重新走浏览器授权
    const reuse = !forceRegister
      && getSetting("registered_account_id") === String(acc.id)
      && await hasRegistration();
    if (reuse) log("info", `复用已有注册: ${acc.name}`);
    else if (!(await registerAccount(acc)).ok) return false;
    const res = await applyGlobalModeAndConnect();
    const connected = res.ok;
    if (!connected) log("error", `连接失败: ${res.error}`);
    if (connected) {
      state.currentAccountId = acc.id;
      setSetting("current_account_id", String(acc.id));
      setSetting("registered_account_id", String(acc.id));
      if (state.pendingAccountId === acc.id) { state.pendingAccountId = null; setSetting("pending_account_id", ""); }
    }
    return connected;
  }
  return (await applyGlobalModeAndConnect()).ok;
}

export async function disconnectWarp(manual = false) {
  state.connected = false; state.warpOn = false; state.warpValue = "";
  state.connectedSince = null;
  if (manual) {
    state.manualDisconnected = true; setSetting("manual_disconnected", "1");
    state.failStreak = 0;
    recordProbeBucket("none");
  }
  if (!state.available) return;
  await warpCli(["disconnect"], 15000);
  log("info", "warp 已断开");
}

export async function restartWarp(): Promise<boolean> {
  log("info", "重启 warp 服务");
  await disconnectWarp();
  if (svcProc) { try { svcProc.kill(); } catch {} svcProc = null; }
  await Bun.sleep(1000);
  await ensureSvc();
  const acc = state.currentAccountId ? getAccount(state.currentAccountId)
    : listAccounts().find(a => a.enabled);
  return connectWarp(acc || undefined);
}

// 账号切换事务：切后探活，失败自动回滚旧账号；60 秒防抖
export async function switchAccount(id: number, force = false): Promise<boolean> {
  const acc = getAccount(id);
  if (!acc) return false;
  if (switching) { log("warn", "账号切换进行中，忽略重复请求"); return false; }
  if (!force && Date.now() - lastSwitchAt < SWITCH_DEBOUNCE_MS && state.currentAccountId !== id) {
    log("warn", "账号切换防抖冷却中（60s）");
    return false;
  }
  switching = true;
  const prevId = state.currentAccountId;
  try {
    log("info", `切换账号: ${acc.name} (${acc.type})`);
    await disconnectWarp();
    const ok = await connectWarp(acc, true);
    lastSwitchAt = Date.now();
    if (ok) return true;
    // 回滚
    log("error", `切换到 ${acc.name} 探活失败，回滚旧账号`);
    if (prevId && prevId !== id) {
      const prev = getAccount(prevId);
      if (prev) {
        await disconnectWarp();
        const back = await connectWarp(prev, true);
        log(back ? "warn" : "error", back ? `已回滚到 ${prev.name}` : "回滚也失败，等待调度重试");
        return false;
      }
    }
    return false;
  } finally {
    switching = false;
  }
}

// 探活多重判定（不单点卡 warp=on）：
// 1) warp-cli status Connected 为主判定
// 2) HTTPS trace 多目标任一 warp=on/plus 即过（全局模式下进程直连即走隧道，HTTPS 不跳转不易劫持）
// 3) Connected 且能拿到出口 IP（trace ip 字段或 ipify）视为通，日志记录 warp 实际值
// 4) SOCKS5 走 61111 连目标 443 成功，验证代理端口转发
export interface ProbeDetail { target: string; status: number; warp: string; ip: string; error: string; colo: string; loc: string; gateway: string; ms: number | null }

async function httpsTrace(url: string): Promise<ProbeDetail> {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "vh-warp-probe" } });
    const text = await r.text();
    const field = (k: string) => (text.match(new RegExp(`^${k}=\\s*(\\S+)`, "mi"))?.[1] || "");
    const warp = field("warp").toLowerCase(); // on=免费 plus=ZT/WARP+ off=未走隧道
    const ip = field("ip");
    const colo = field("colo"), loc = field("loc"), gateway = field("gateway").toLowerCase();
    const ms = Date.now() - t0;
    log("info", `探活 ${url} -> HTTP ${r.status} warp=${warp || "无"} ip=${ip || "无"} colo=${colo || "无"} loc=${loc || "无"} ${ms}ms`);
    return { target: url, status: r.status, warp, ip, error: "", colo, loc, gateway, ms };
  } catch (e: any) {
    const error = String(e?.message || e).slice(0, 120);
    log("warn", `探活 ${url} -> 失败 ${error}`);
    return { target: url, status: 0, warp: "", ip: "", error, colo: "", loc: "", gateway: "", ms: null };
  }
}

async function httpsExitIp(): Promise<string> {
  try {
    const r = await fetch("https://api.ipify.org?format=json", { signal: AbortSignal.timeout(8000) });
    const j: any = await r.json().catch(() => ({}));
    const ip = String(j?.ip || "");
    log("info", `探活 ipify -> HTTP ${r.status} ip=${ip || "无"}`);
    return ip;
  } catch (e: any) {
    log("warn", `探活 ipify -> 失败 ${String(e?.message || e).slice(0, 120)}`);
    return "";
  }
}

// SOCKS5 握手走本地代理连目标端口，只验转发通不通。
// 目标用真实域名 www.cloudflare.com（验 DNS+转发全链路），不用 1.1.1.1 字面量。
export function probeViaSocks(proxyPort: number, timeoutMs = 8000, targetHost = "www.cloudflare.com", targetPort = 443): Promise<{ ok: boolean; error: string }> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean, error = "") => { if (!done) { done = true; resolve({ ok, error }); } };
    const timer = setTimeout(() => finish(false, "超时"), timeoutMs);
    let stage = 0;
    let buf = Buffer.alloc(0);
    Bun.connect({
      hostname: "127.0.0.1",
      port: proxyPort,
      socket: {
        open(s) { s.write(Buffer.from([5, 1, 0])); },
        data(s, data) {
          buf = Buffer.concat([buf, Buffer.from(data)]);
          try {
            if (stage === 0) {
              if (buf.length < 2) return;
              if (buf[0] !== 5 || buf[1] !== 0) throw new Error("socks greet 异常");
              buf = buf.subarray(2);
              stage = 1;
              const host = Buffer.from(targetHost);
              s.write(Buffer.concat([
                Buffer.from([5, 1, 0, 3, host.length]), host,
                Buffer.from([(targetPort >> 8) & 0xff, targetPort & 0xff]),
              ]));
            } else {
              if (buf.length < 4) return;
              if (buf[1] !== 0) throw new Error(`socks connect rep=${buf[1]}`);
              clearTimeout(timer);
              // 必须先 finish 再 end：Bun 的 s.end() 会同步触发 close 回调，
              // 若先 end，close 里的 finish(false,"连接关闭") 会抢先判定，
              // 导致转发明明通却每轮误报失败（实机每 30 秒一条 warn 的根因）。
              finish(true);
              try { s.end(); } catch {}
            }
          } catch (e: any) {
            clearTimeout(timer);
            finish(false, String(e?.message || e));
            try { s.end(); } catch {}
          }
        },
        close() { clearTimeout(timer); finish(false, "连接关闭"); },
        error() { clearTimeout(timer); finish(false, "socket error"); },
      },
    }).catch((e: any) => { clearTimeout(timer); finish(false, String(e?.message || e)); });
  });
}

// 容器 DNS 自检：resolv.conf 若是 Docker 内嵌 DNS 127.0.0.11，查询由宿主机代发绕过隧道
export function checkResolvConf() {
  try {
    const conf = readFileSync("/etc/resolv.conf", "utf8");
    const servers = [...conf.matchAll(/^nameserver\s+(\S+)/gm)].map(m => m[1]);
    log("info", `DNS nameserver: ${servers.join(", ") || "无"}`);
    if (servers.includes("127.0.0.11"))
      log("warn", "DNS 是 Docker 内嵌 127.0.0.11，查询绕过 WARP 隧道（泄漏/污染），compose 需 dns: [1.1.1.1, 1.0.0.1, 223.5.5.5]");
    return servers;
  } catch (e: any) {
    log("warn", `读取 /etc/resolv.conf 失败: ${e?.message || e}`);
    return [];
  }
}

async function probeDns(hosts: string[]) {
  for (const h of hosts) {
    const t0 = Date.now();
    try {
      const r = await lookup(h, { all: true });
      log("info", `探活 DNS ${h} -> ${r.map(x => x.address).join(",")} (${Date.now() - t0}ms)`);
    } catch (e: any) {
      log("warn", `探活 DNS ${h} -> 解析失败 ${e?.code || e?.message || e} (${Date.now() - t0}ms)，检查容器 DNS/隧道`);
    }
  }
}

let lastSocksOk: boolean | null = null; // 上轮 SOCKS 转发结果，用于 warn 去重

export async function probe(): Promise<boolean> {
  const proxyPort = parseInt(process.env.PROXY_PORT || "61111");
  const t0 = Date.now();
  // 主判定：warp-cli status
  let tunnelUp = false;
  if (state.available) {
    const out = await warpStatus();
    tunnelUp = parseConnected(out);
    log("info", `探活 warp-cli status -> ${tunnelUp ? "Connected" : out.slice(0, 120) || "无输出"}`);
  }
  await probeDns(["one.one.one.one", "www.cloudflare.com", "api.ipify.org"]);
  // HTTPS trace 多目标
  let warpOn = false;
  let exitIp = "";
  let warpSeen = "";
  let colo = "", loc = "", gateway = "", traceMs: number | null = null;
  for (const url of [
    "https://1.1.1.1/cdn-cgi/trace",
    "https://one.one.one.one/cdn-cgi/trace",
    "https://www.cloudflare.com/cdn-cgi/trace",
  ]) {
    const d = await httpsTrace(url);
    if (d.warp) warpSeen = d.warp;
    if (d.ip && !exitIp) exitIp = d.ip;
    if (d.colo && !colo) colo = d.colo;
    if (d.loc && !loc) loc = d.loc;
    if (d.gateway && !gateway) gateway = d.gateway;
    if (d.ms !== null && traceMs === null && (d.warp === "on" || d.warp === "plus" || d.ip)) traceMs = d.ms;
    if (d.warp === "on" || d.warp === "plus") { warpOn = true; break; }
    if (exitIp && tunnelUp) break; // 已有出口IP+Connected，不再逐个等超时
  }
  if (!exitIp) exitIp = await httpsExitIp();
  // 代理端口转发验证。warn 只在状态变化时打（首次失败/恢复），
  // 持续失败降为 info，避免每 30 秒刷一条 warn 误导用户以为隧道出问题。
  const socks = await probeViaSocks(proxyPort);
  if (socks.ok) {
    log("info", `探活 SOCKS5 127.0.0.1:${proxyPort} -> www.cloudflare.com:443 通${lastSocksOk === false ? "（已恢复）" : ""}`);
  } else if (lastSocksOk === false) {
    log("info", `探活 SOCKS5 127.0.0.1:${proxyPort} -> www.cloudflare.com:443 持续失败 ${socks.error}`);
  } else {
    log("warn", `探活 SOCKS5 127.0.0.1:${proxyPort} -> www.cloudflare.com:443 失败 ${socks.error}（代理转发异常，隧道判定以 Connected+trace 为准）`);
  }
  lastSocksOk = socks.ok;
  if (warpSeen && !warpOn) log("warn", `探活 warp 实际值=${warpSeen}（出站可能未走隧道），以 Connected+出口IP 判定`);
  const ok = state.available
    ? tunnelUp && (warpOn || !!exitIp)
    : false;
  state.probeMs = traceMs ?? 0; // 延迟 = trace 请求耗时；整轮探活耗时见日志
  state.warpOn = warpOn;
  state.warpValue = warpSeen;
  if (exitIp) state.exitIp = exitIp;
  if (colo) state.colo = colo;
  if (loc) state.loc = loc;
  if (gateway) state.gateway = gateway;
  state.connected = ok;
  if (ok) {
    // 探活成功立即清横幅，不等调度下一轮
    state.allFailed = false;
    state.failStreak = 0;
    if (!state.connectedSince) state.connectedSince = Date.now();
  }
  state.lastProbeAt = new Date().toISOString();
  state.lastProbeOk = ok;
  state.probeHistory.push({ at: state.lastProbeAt, ok, ms: ok ? traceMs : null });
  if (state.probeHistory.length > 50) state.probeHistory.shift();
  recordProbeBucket(ok ? "ok" : "bad", ok ? traceMs : null);
  log(ok ? "info" : "warn", `探活结论 ${ok ? "通" : "未通"}: Connected=${tunnelUp} warp=${warpSeen || "无"} ip=${exitIp || "无"} colo=${state.colo || "无"} socks=${socks.ok} 延迟=${traceMs ?? "无"}ms 整轮=${Date.now() - t0}ms`);
  return ok;
}

let schedulerRunning = false;
let lastReconnectAt = 0;
let ticking = false;
export function startScheduler() {
  if (schedulerRunning) return;
  schedulerRunning = true;
  const intervalSec = 30;
  setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      state.rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
      if (state.rssMb > 200) {
        log("warn", `进程内存 ${state.rssMb}MB 超 200MB 阈值，重启 warp-svc`);
        await restartWarp();
        return;
      }
      if (state.manualDisconnected) { recordProbeBucket("none"); return; }
      if (!state.available || switching) return;
      const ok = await probe();
      if (ok) { state.failStreak = 0; state.allFailed = false; return; }
      state.failStreak++;
      log("warn", `探活失败 #${state.failStreak}`);
      const statusOut = await warpStatus();
      const tunnelUp = parseConnected(statusOut);
      if (tunnelUp && state.failStreak < 3) {
        // 隧道 Connected 但探活偶发失败：不立刻断开，避免 connect/断开循环抖动
        log("warn", "隧道 Connected，探活失败先观察不重连");
        return;
      }
      if (state.failStreak <= 3) {
        if (Date.now() - lastReconnectAt < 5 * 60 * 1000) { log("warn", "重连冷却中（5 分钟内只重连一次）"); return; }
        lastReconnectAt = Date.now();
        recordReconnect(); state.autoRecoveries = reconnectStats24h().count;
        log("info", "尝试重连 warp");
        await disconnectWarp();
        await connectWarp();
      } else {
        const accounts = listAccounts().filter(a => a.enabled);
        const idx = accounts.findIndex(a => a.id === state.currentAccountId);
        const next = accounts[(idx + 1) % Math.max(accounts.length, 1)];
        state.failStreak = 0;
        if (next && next.id !== state.currentAccountId) {
          recordReconnect(); state.autoRecoveries = reconnectStats24h().count;
          log("warn", `容灾切换到账号: ${next.name}`);
          await switchAccount(next.id);
        } else {
          recordReconnect(); state.autoRecoveries = reconnectStats24h().count;
          state.allFailed = true;
          log("error", "全部账号探活失败，冷却后重试");
          await restartWarp();
        }
      }
    } finally {
      ticking = false;
    }
  }, intervalSec * 1000);
  log("info", `容灾调度已启动，探活间隔 ${intervalSec}s`);
}

// 添加/切换统一入口：注册后若需浏览器授权（Zero Trust），返回 authUrl 且不回滚，
// 等用户粘贴 com.cloudflare.warp:// 回调后由 submitRegistrationToken 完成切换。
export async function activateAccount(id: number): Promise<{ ok: boolean; needsAuth: boolean; authUrl: string; error: string }> {
  state.manualDisconnected = false; setSetting("manual_disconnected", "0");
  const acc = getAccount(id);
  if (!acc) return { ok: false, needsAuth: false, authUrl: "", error: "账号不存在" };
  if (!state.available) {
    // 本地开发无 warp 客户端：仍记录为当前账号，方便 UI 联调
    state.currentAccountId = id;
    setSetting("current_account_id", String(id));
    return { ok: false, needsAuth: false, authUrl: "", error: "WARP 客户端不可用，账号已保存未启用" };
  }
  if (switching) return { ok: false, needsAuth: false, authUrl: "", error: "账号切换进行中" };
  switching = true;
  const prevId = state.currentAccountId;
  try {
    log("info", `启用账号: ${acc.name} (${acc.type})`);
    await disconnectWarp();
    const reuse = getSetting("registered_account_id") === String(acc.id) && await hasRegistration();
    let authUrl = "";
    if (!reuse) {
      const reg = await registerAccount(acc);
      authUrl = reg.authUrl;
      if (acc.type === "zero_trust" && authUrl) {
        state.pendingAccountId = id;
        setSetting("pending_account_id", String(id));
        log("info", `账号 ${acc.name} 待浏览器授权`);
        return { ok: false, needsAuth: true, authUrl, error: "" };
      }
      if (!reg.ok) throw new Error(reg.error || "注册失败");
    }
    const res = await applyGlobalModeAndConnect();
    lastSwitchAt = Date.now();
    if (res.ok) {
      state.currentAccountId = id;
      state.pendingAccountId = null;
      setSetting("pending_account_id", "");
      setSetting("registered_account_id", String(id));
      setSetting("current_account_id", String(id));
      return { ok: true, needsAuth: false, authUrl: "", error: "" };
    }
    throw new Error(res.error || "探活失败");
  } catch (e: any) {
    const reason = String(e?.message || e);
    log("error", `启用 ${acc.name} 失败: ${reason}，回滚旧账号`);
    if (prevId && prevId !== id) {
      const prev = getAccount(prevId);
      if (prev) { await disconnectWarp(); await connectWarp(prev, true); }
    }
    return { ok: false, needsAuth: false, authUrl: "", error: reason };
  } finally { switching = false; }
}

// Team 账号本地检测（不调 Cloudflare API）：注册/连通/MASQUE/全局模式
export interface TeamCheckItem { key: string; label: string; ok: boolean | null; current: string; hint: string }
export async function teamCheck(acc: Account): Promise<{ ok: boolean; checkedAt: string; items: TeamCheckItem[] }> {
  const items: TeamCheckItem[] = [];
  const isCurrent = state.currentAccountId === acc.id || state.pendingAccountId === acc.id;
  const registeredId = getSetting("registered_account_id");
  let regOut = "", settingsOut = "";
  if (state.available && isCurrent) {
    regOut = (await warpCli(["registration", "show"], 15000)).out;
    settingsOut = (await warpCli(["settings"], 15000)).out;
  }
  const registered = state.available
    ? (isCurrent && !!regOut && !/no registration|not registered|missing registration/i.test(regOut)
        && /device|account|registration|organization|team/i.test(regOut))
    : null;
  // 自愈：实际已注册（尤其已连通）却残留待授权标记时清掉，避免使用中+待授权并存
  if (registered && state.pendingAccountId === acc.id) {
    state.pendingAccountId = null; setSetting("pending_account_id", "");
    log("info", `账号 ${acc.name} 已注册，清除残留待授权标记`);
  }
  if (registered && registeredId !== String(acc.id)) setSetting("registered_account_id", String(acc.id));
  items.push({
    key: "registered", label: "设备注册",
    ok: !state.available ? null : registered,
    current: !state.available ? "本地无 warp 客户端" : registered ? "已注册" : isCurrent ? "未注册" : "未启用，切换后检测",
    hint: registered ? "" : "切换到该账号并完成浏览器授权后自动注册",
  });
  items.push({
    key: "connected", label: "隧道连通",
    ok: isCurrent ? state.warpOn : null,
    current: isCurrent ? (state.warpOn ? `已连通 warp=${state.warpValue || "on"}` : "未连通") : "未启用",
    hint: state.warpOn ? "" : "检查网络后点重新检测，或去 Zero Trust 后台确认设备未被禁用",
  });
  const masque = /masque/i.test(settingsOut);
  items.push({
    key: "protocol", label: "隧道协议 MASQUE",
    ok: settingsOut ? masque : null,
    current: settingsOut ? (masque ? "MASQUE" : "非 MASQUE") : "未检测",
    hint: masque ? "" : "Zero Trust 后台 → Settings → WARP Client → Device tunnel protocol 选 MASQUE",
  });
  const globalMode = /mode:\s*warp|warp mode|traffic and dns/i.test(settingsOut);
  items.push({
    key: "mode", label: "全局模式",
    ok: settingsOut ? globalMode : null,
    current: settingsOut ? (globalMode ? "全局 Traffic and DNS" : "非全局") : "未检测",
    hint: globalMode ? "" : "为本节点建专用 Device profile，Service mode 选 Gateway with WARP，禁用 Local proxy",
  });
  return { ok: items.every(i => i.ok !== false), checkedAt: new Date().toISOString(), items };
}

// ---------- 实时流量：/proc/net/dev 两次采样算速率 ----------
// 有 WARP 虚拟网卡时只算它（否则与物理网卡重复计数）；没有则汇总非 lo 网卡。
function readNetDev(): { rx: number; tx: number } | null {
  try {
    const text = readFileSync("/proc/net/dev", "utf8");
    const ifaces: { name: string; rx: number; tx: number }[] = [];
    for (const line of text.split("\n").slice(2)) {
      const m = line.match(/^\s*([^:]+):\s*(.*)$/);
      if (!m) continue;
      const nums = m[2].trim().split(/\s+/).map(Number);
      if (nums.length < 9 || nums.some(isNaN)) continue;
      ifaces.push({ name: m[1].trim(), rx: nums[0], tx: nums[8] });
    }
    if (!ifaces.length) return null;
    const warp = ifaces.filter(i => /warp|cloudflare/i.test(i.name));
    const pick = warp.length ? warp : ifaces.filter(i => i.name !== "lo");
    if (!pick.length) return null;
    return { rx: pick.reduce((a, i) => a + i.rx, 0), tx: pick.reduce((a, i) => a + i.tx, 0) };
  } catch { return null; }
}
let lastNetSample: { t: number; rx: number; tx: number } | null = null;
// 增量先攒内存，30 秒落一次库（10 分钟桶），状态接口把未落库部分一并计入总量
let pendingDown = 0, pendingUp = 0, lastTrafficFlush = 0;
function flushTraffic(now: number) {
  if (pendingDown > 0 || pendingUp > 0) addTrafficBytes(pendingDown, pendingUp, now);
  pendingDown = 0; pendingUp = 0; lastTrafficFlush = now;
}
export function sampleTraffic() {
  const cur = readNetDev();
  if (!cur) { state.traffic = null; lastNetSample = null; return; }
  const now = Date.now();
  if (lastNetSample && now > lastNetSample.t) {
    const dt = (now - lastNetSample.t) / 1000;
    const dDown = cur.rx - lastNetSample.rx;
    const dUp = cur.tx - lastNetSample.tx;
    // 计数器回绕/网卡重建时会出现负数，丢弃这一拍
    if (dDown >= 0 && dUp >= 0) {
      pendingDown += dDown; pendingUp += dUp;
      if (now - lastTrafficFlush >= 30_000) flushTraffic(now);
      const totals = trafficTotals24h(now);
      state.traffic = {
        downBps: Math.round(dDown / dt), upBps: Math.round(dUp / dt),
        totalDown24h: totals.down + Math.round(pendingDown),
        totalUp24h: totals.up + Math.round(pendingUp),
      };
    } else state.traffic = null;
  }
  lastNetSample = { t: now, rx: cur.rx, tx: cur.tx };
}
let trafficTimer: any = null;
export function startTrafficSampler() {
  if (trafficTimer) return;
  sampleTraffic();
  trafficTimer = setInterval(sampleTraffic, 2000);
}

// warp-svc pid：优先本进程拉起的子进程，否则 pgrep
export async function warpSvcPid(): Promise<number | null> {
  if (svcProc?.pid) return svcProc.pid;
  const r = await run(["pgrep", "-x", "warp-svc"], 5000).catch(() => ({ code: -1, out: "" }));
  const pid = parseInt((r.out || "").split("\n")[0]);
  return Number.isFinite(pid) && pid > 0 ? pid : null;
}

// 探活统计：平均 / 抖动（相邻成功样本差的平均）/ 丢包率
export function probeDots() { return probeDots24h(); }
export function reconnectStats() { return reconnectStats24h(); }
export function probeStats() {
  const dots = probeDots24h().filter(d => d.state !== "none");
  const hist = state.probeHistory.length ? state.probeHistory
    : dots.map(d => ({ at: new Date(d.at).toISOString(), ok: d.state === "ok", ms: d.ms }));
  const okMs = hist.filter(h => h.ok && h.ms !== null).map(h => h.ms as number);
  const avgMs = okMs.length ? Math.round(okMs.reduce((a, b) => a + b, 0) / okMs.length) : null;
  let jitterMs: number | null = null;
  if (okMs.length >= 2) {
    let sum = 0;
    for (let i = 1; i < okMs.length; i++) sum += Math.abs(okMs[i] - okMs[i - 1]);
    jitterMs = Math.round(sum / (okMs.length - 1));
  }
  const lossPct = hist.length ? Math.round(hist.filter(h => !h.ok).length / hist.length * 100) : null;
  return { avgMs, jitterMs, lossPct, samples: hist.length };
}
