import { log, listAccounts, getAccount, getSetting, setSetting, type Account } from "./db";
import { decryptSecret } from "./crypto";
import { existsSync } from "node:fs";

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
  currentAccountId: number | null;
  startedAt: number;
  lastProbeAt: string;
  lastProbeOk: boolean;
  probeHistory: { at: string; ok: boolean }[];
  failStreak: number;
  allFailed: boolean;
  rssMb: number;
  probeMs: number;
  pendingAccountId: number | null;
}

export const state: WarpState = {
  available: false, connected: false, exitIp: "", warpOn: false,
  currentAccountId: null, startedAt: Date.now(),
  lastProbeAt: "", lastProbeOk: false, probeHistory: [], failStreak: 0, allFailed: false,
  rssMb: 0, probeMs: 0, pendingAccountId: null,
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

export async function registerAccount(acc: Account): Promise<{ ok: boolean; authUrl: string }> {
  if (!state.available) return { ok: false, authUrl: "" };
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
  return { ok: r.code === 0, authUrl: extractAuthUrl(r.out) };
}

async function applyGlobalModeAndConnect(): Promise<boolean> {
  await warpCli(["tunnel", "protocol", "set", "MASQUE"], 15000);
  await warpCli(["mode", "warp"], 15000); // 全局 Traffic and DNS，非 Local proxy
  const r = await warpCli(["connect"], 30000);
  log("info", `warp connect: ${r.out.slice(0, 200)}`);
  await Bun.sleep(3000);
  return probe();
}

export async function hasRegistration(): Promise<boolean> {
  const r = await warpCli(["registration", "show"], 15000);
  return r.code === 0 && !/no registration|not registered/i.test(r.out);
}

// Zero Trust 无头注册：浏览器授权后把 com.cloudflare.warp://...auth?token=... 粘贴回来
export async function submitRegistrationToken(tokenUrl: string): Promise<boolean> {
  if (!state.available) return false;
  const r = await warpCli(["registration", "token", tokenUrl], 30000);
  log(r.code === 0 ? "info" : "error", `注册令牌提交: code=${r.code}`);
  if (r.code !== 0) return false;
  const ok = await applyGlobalModeAndConnect();
  if (ok && state.pendingAccountId) {
    state.currentAccountId = state.pendingAccountId;
    setSetting("current_account_id", String(state.pendingAccountId));
    setSetting("registered_account_id", String(state.pendingAccountId));
    state.pendingAccountId = null;
  }
  return ok;
}

export async function connectWarp(acc?: Account, forceRegister = false): Promise<boolean> {
  if (!state.available) return false;
  if (acc) {
    // 重启/重连时复用已持久化的注册，避免每次都删注册重新走浏览器授权
    const reuse = !forceRegister
      && getSetting("registered_account_id") === String(acc.id)
      && await hasRegistration();
    if (reuse) log("info", `复用已有注册: ${acc.name}`);
    else if (!(await registerAccount(acc)).ok) return false;
    const connected = await applyGlobalModeAndConnect();
    if (connected) {
      state.currentAccountId = acc.id;
      setSetting("current_account_id", String(acc.id));
    }
    return connected;
  }
  return applyGlobalModeAndConnect();
}

export async function disconnectWarp() {
  if (!state.available) return;
  await warpCli(["disconnect"], 15000);
  state.connected = false; state.warpOn = false;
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

// 探活：自写 SOCKS5 握手走本地 61111 代理，HTTP GET Cloudflare trace，必须 warp=on。
// 不用 curl 外部进程，不用 Bun fetch（不支持 SOCKS5）。
export function probeViaSocks(proxyPort: number, timeoutMs = 10000): Promise<{ ok: boolean; ip: string; warpOn: boolean }> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: { ok: boolean; ip: string; warpOn: boolean }) => {
      if (!done) { done = true; resolve(r); }
    };
    const timer = setTimeout(() => finish({ ok: false, ip: "", warpOn: false }), timeoutMs);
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
              if (buf[0] !== 5 || buf[1] !== 0) throw new Error("socks greet");
              buf = buf.subarray(2);
              stage = 1;
              const host = Buffer.from("www.cloudflare.com");
              const req = Buffer.concat([
                Buffer.from([5, 1, 0, 3, host.length]), host,
                Buffer.from([0, 80]),
              ]);
              s.write(req);
            } else if (stage === 1) {
              if (buf.length < 4) return;
              if (buf[1] !== 0) throw new Error("socks connect");
              const atyp = buf[3];
              const addrLen = atyp === 1 ? 4 : atyp === 4 ? 16 : 1 + buf[4];
              if (buf.length < 4 + addrLen + 2) return;
              buf = buf.subarray(4 + addrLen + 2);
              stage = 2;
              s.write("GET /cdn-cgi/trace HTTP/1.1\r\nHost: www.cloudflare.com\r\nConnection: close\r\n\r\n");
            } else {
              const text = buf.toString();
              if (text.includes("warp=") || text.length > 4096) {
                clearTimeout(timer);
                const ip = text.match(/^ip=(.+)$/m)?.[1]?.trim() || "";
                const warpOn = /^warp=(on|plus)$/m.test(text);
                try { s.end(); } catch {}
                finish({ ok: warpOn, ip, warpOn });
              }
            }
          } catch {
            clearTimeout(timer);
            try { s.end(); } catch {}
            finish({ ok: false, ip: "", warpOn: false });
          }
        },
        close() { clearTimeout(timer); finish({ ok: false, ip: "", warpOn: false }); },
        error() { clearTimeout(timer); finish({ ok: false, ip: "", warpOn: false }); },
      },
    }).catch(() => { clearTimeout(timer); finish({ ok: false, ip: "", warpOn: false }); });
  });
}

export async function probe(): Promise<boolean> {
  const proxyPort = parseInt(process.env.PROXY_PORT || "61111");
  const t0 = Date.now();
  const r = await probeViaSocks(proxyPort);
  state.probeMs = Date.now() - t0;
  state.warpOn = r.warpOn;
  if (r.ip) state.exitIp = r.ip;
  state.connected = r.ok;
  state.lastProbeAt = new Date().toISOString();
  state.lastProbeOk = r.ok;
  state.probeHistory.push({ at: state.lastProbeAt, ok: r.ok });
  if (state.probeHistory.length > 50) state.probeHistory.shift();
  return r.ok;
}

let schedulerRunning = false;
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
      if (!state.available || switching) return;
      const ok = await probe();
      if (ok) { state.failStreak = 0; state.allFailed = false; return; }
      state.failStreak++;
      log("warn", `探活失败 #${state.failStreak}`);
      if (state.failStreak <= 3) {
        log("info", "尝试重连 warp");
        await disconnectWarp();
        await connectWarp();
      } else {
        const accounts = listAccounts().filter(a => a.enabled);
        const idx = accounts.findIndex(a => a.id === state.currentAccountId);
        const next = accounts[(idx + 1) % Math.max(accounts.length, 1)];
        state.failStreak = 0;
        if (next && next.id !== state.currentAccountId) {
          log("warn", `容灾切换到账号: ${next.name}`);
          await switchAccount(next.id);
        } else {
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
export async function activateAccount(id: number): Promise<{ ok: boolean; needsAuth: boolean; authUrl: string }> {
  const acc = getAccount(id);
  if (!acc) return { ok: false, needsAuth: false, authUrl: "" };
  if (!state.available) {
    // 本地开发无 warp 客户端：仍记录为当前账号，方便 UI 联调
    state.currentAccountId = id;
    setSetting("current_account_id", String(id));
    return { ok: false, needsAuth: false, authUrl: "" };
  }
  if (switching) return { ok: false, needsAuth: false, authUrl: "" };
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
      if (!reg.ok && !authUrl) throw new Error("register failed");
      if (acc.type === "zero_trust" && authUrl && !(await hasRegistration())) {
        state.pendingAccountId = id;
        log("info", `账号 ${acc.name} 待浏览器授权`);
        return { ok: false, needsAuth: true, authUrl };
      }
    }
    const ok = await applyGlobalModeAndConnect();
    lastSwitchAt = Date.now();
    if (ok) {
      state.currentAccountId = id;
      state.pendingAccountId = null;
      setSetting("current_account_id", String(id));
      return { ok: true, needsAuth: false, authUrl: "" };
    }
    throw new Error("probe failed");
  } catch {
    log("error", `启用 ${acc.name} 失败，回滚旧账号`);
    if (prevId && prevId !== id) {
      const prev = getAccount(prevId);
      if (prev) { await disconnectWarp(); await connectWarp(prev, true); }
    }
    return { ok: false, needsAuth: false, authUrl: "" };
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
    ? (isCurrent && registeredId === String(acc.id) && !!regOut && !/no registration|not registered/i.test(regOut))
    : null;
  items.push({
    key: "registered", label: "设备注册",
    ok: !state.available ? null : registered,
    current: !state.available ? "本地无 warp 客户端" : registered ? "已注册" : isCurrent ? "未注册" : "未启用，切换后检测",
    hint: registered ? "" : "切换到该账号并完成浏览器授权后自动注册",
  });
  items.push({
    key: "connected", label: "隧道连通",
    ok: isCurrent ? state.warpOn : null,
    current: isCurrent ? (state.warpOn ? "已连通 warp=on" : "未连通") : "未启用",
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
