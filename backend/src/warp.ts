import { log, listAccounts, getAccount, getSetting, setSetting, recordProbeBucket, probeDots24h, trafficHourly24h, recordReconnect, reconnectStats24h, type Account } from "./db";
import { decryptSecret } from "./crypto";
import { existsSync, readFileSync, accessSync, constants as fsConstants, cpSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { lookup } from "node:dns/promises";
import { proxyCounters } from "./proxy";

// 官方 cloudflare-mesh 包二进制在 /bin（非 /usr/bin），且 debian slim 无 which 命令，
// 必须用绝对路径探测，禁止用 which 判断（实机误报根因）。
function executablePath(name: string): string {
  for (const p of [`/bin/${name}`, `/usr/bin/${name}`]) {
    try { accessSync(p, fsConstants.X_OK); return p; } catch {}
  }
  return Bun.which(name) || name;
}
const WARP_SVC = executablePath("warp-svc");
const WARP_CLI = executablePath("warp-cli");
function svcExecutable(): boolean {
  try { accessSync(WARP_SVC, fsConstants.X_OK); return true; } catch { return false; }
}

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
  traffic: { downBps: number; upBps: number; totalDown24h: number; totalUp24h: number; hourly: { at: number; down: number; up: number }[] } | null; // 代理转发计数：速率/总量/每小时同源，与按设备合计逐字节一致
  manualDisconnected: boolean; // 管理员手动断开：调度暂停探活/重连，探活点记无状态
  failStreak: number;
  allFailed: boolean;
  rssMb: number;
  probeMs: number;
  socksOk: boolean | null; // 最近一轮 SOCKS 转发结果（不单独判定隧道死活）
  pendingAccountId: number | null;
  authSuspectAccountId: number | null; // 多次切回/重连失败，提示用户手动重新授权（自动流程绝不重注册）
  retryAccountId: number | null; // 容灾切走后待切回重试的账号
  retryAt: number | null; // 下次切回重试时间戳
  retryRounds: number; // 已失败的切回/单账号重连轮数
}

export const state: WarpState = {
  available: false, connected: false, exitIp: "", warpOn: false, warpValue: "",
  currentAccountId: null, startedAt: Date.now(),
  lastProbeAt: "", lastProbeOk: false, probeHistory: [], failStreak: 0, allFailed: false,
  rssMb: 0, probeMs: 0, socksOk: null, pendingAccountId: null,
  authSuspectAccountId: parseInt(getSetting("auth_suspect_account_id", "0")) || null,
  retryAccountId: parseInt(getSetting("retry_account_id", "0")) || null,
  retryAt: parseInt(getSetting("retry_at", "0")) || null,
  retryRounds: parseInt(getSetting("retry_rounds", "0")) || 0,
  colo: "", loc: "", gateway: "", connectedSince: null, autoRecoveries: reconnectStats24h().count, traffic: null, manualDisconnected: getSetting("manual_disconnected") === "1",
};

let svcProc: any = null;
let svcBackoffMs = 1000;
let svcStopping: any = null; // restartWarp 主动停的进程，其退出回调不安排自动拉起
let ensurePromise: Promise<void> | null = null;
let switching = false;
let lastSwitchAt = 0;
const SWITCH_DEBOUNCE_MS = 60_000;

// 统一互斥：切换/启用/重启/手动连接断开/提交令牌共用一把锁。
// 内部流程走 *Inner 函数（调用方已持锁），导出包装负责抢锁，抢不到直接拒绝不排队。
export function isSwitching(): boolean { return switching; }
export async function withWarpLock<T>(fn: () => Promise<T>): Promise<T | null> {
  if (switching) { log("warn", "warp 操作进行中，忽略并发请求"); return null; }
  switching = true;
  try { return await fn(); } finally { switching = false; }
}

const RUN_OUTPUT_CAP = 256 * 1024;
async function readCapped(stream: ReadableStream<Uint8Array> | null): Promise<string> {
  if (!stream) return "";
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && total < RUN_OUTPUT_CAP) {
        const take = value.subarray(0, RUN_OUTPUT_CAP - total);
        chunks.push(take); total += take.length;
      }
      // 超上限后继续排空丢弃，避免子进程写满管道阻塞
    }
  } catch {}
  return Buffer.concat(chunks).toString("utf8");
}
async function run(cmd: string[], timeoutMs = 30000): Promise<{ code: number; out: string }> {
  let proc: any;
  try {
    proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  } catch (e: any) {
    return { code: -1, out: String(e?.message || e) };
  }
  let killTimer: any = null;
  const timer = setTimeout(() => {
    try { proc.kill(); } catch {} // SIGTERM
    killTimer = setTimeout(() => { try { proc.kill(9); } catch {} }, 3000); // 3s 后 SIGKILL
  }, timeoutMs);
  try {
    // 总截止 timeout+5s：子进程忽略信号或孙进程占着管道时也不永久挂起
    const work = (async () => {
      const [out, err] = await Promise.all([readCapped(proc.stdout), readCapped(proc.stderr)]);
      const code = await proc.exited;
      return { code, out: (out + err).trim() };
    })();
    const deadline = new Promise<{ code: number; out: string }>((resolve) =>
      setTimeout(() => resolve({ code: -1, out: `命令超时被终止: ${cmd[0]}` }), timeoutMs + 5000));
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
    if (killTimer) clearTimeout(killTimer);
  }
}

export async function warpCli(args: string[], timeoutMs = 30000) {
  return run([WARP_CLI, "--accept-tos", ...args], timeoutMs);
}

export async function ensureSvc(): Promise<void> {
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async () => {
    state.available = svcExecutable();
    if (!state.available) {
      log("warn", `warp-svc 不存在或不可执行 (${WARP_SVC})，隧道功能不可用（本地开发模式）`);
      return;
    }
    if (svcProc) return;
    let proc: any;
    try {
      proc = Bun.spawn([WARP_SVC], { stdout: "ignore", stderr: "ignore" });
    } catch (e: any) {
      log("error", `warp-svc 启动失败: ${e?.message || e}`);
      state.available = false;
      return;
    }
    svcProc = proc;
    const startedAt = Date.now();
    proc.exited.then((code: number) => {
      // 身份校验：只有当前句柄的退出才清句柄/安排拉起，旧进程回调不得 clobber 新进程
      if (svcProc !== proc) return;
      svcProc = null;
      if (svcStopping === proc) return; // restartWarp 主动停的，由它自己拉起
      log("warn", `warp-svc 退出 code=${code}，${svcBackoffMs / 1000}s 后拉起`);
      const delay = svcBackoffMs;
      svcBackoffMs = Math.min(svcBackoffMs * 2, 60_000);
      setTimeout(() => { ensureSvc().catch(() => {}); }, delay);
    });
    log("info", `warp-svc 已启动 (${WARP_SVC})`);
    await Bun.sleep(2000);
    // 存活满 60s 才重置退避，2s 内崩溃的退避必须涨得上去
    setTimeout(() => {
      if (svcProc === proc && Date.now() - startedAt >= 60_000) svcBackoffMs = 1000;
    }, 60_000);
  })().finally(() => { ensurePromise = null; });
  return ensurePromise;
}

export function extractAuthUrl(out: string): string {
  const m = out.match(/https:\/\/[^\s'"]+/g) || [];
  return m.find(u => /cloudflareaccess|warp/i.test(u)) || m[0] || "";
}


// ---------- 切回重试 / 疑似授权失效标记（持久化 settings，重启不丢） ----------
// 核心原则：注册是资产，自动流程永远不删注册/不重新注册/不弹授权；
// 多次失败只标记 authSuspect 提示用户，重新授权只能用户手动触发。
function persistRetry() {
  setSetting("auth_suspect_account_id", state.authSuspectAccountId ? String(state.authSuspectAccountId) : "");
  setSetting("retry_account_id", state.retryAccountId ? String(state.retryAccountId) : "");
  setSetting("retry_at", state.retryAt ? String(state.retryAt) : "");
  setSetting("retry_rounds", String(state.retryRounds || 0));
}
export function getRetryState() {
  return { authSuspectAccountId: state.authSuspectAccountId, retryAccountId: state.retryAccountId,
    retryAt: state.retryAt, retryRounds: state.retryRounds };
}
// 账号连接/探活成功即恢复正常状态：清标记、轮数与切回计划
export function clearAuthSuspect(accountId: number) {
  let changed = false;
  if (state.authSuspectAccountId === accountId) { state.authSuspectAccountId = null; changed = true; }
  if (state.retryAccountId === accountId) {
    state.retryAccountId = null; state.retryAt = null; state.retryRounds = 0; changed = true;
  }
  if (changed) { persistRetry(); log("info", `账号 id=${accountId} 已恢复正常，清除重新授权提示与切回重试`); }
}
function scheduleRetry(accountId: number, rounds: number) {
  state.retryAccountId = accountId;
  state.retryRounds = rounds;
  state.retryAt = Date.now() + (rounds >= 3 ? 60 : 30) * 60 * 1000;
  if (rounds >= 3) state.authSuspectAccountId = accountId;
  persistRetry();
  log("warn", `账号 id=${accountId} 将在 ${rounds >= 3 ? 60 : 30} 分钟后切回重试（已失败 ${rounds} 轮）${rounds >= 3 ? "，已标记可能需要重新授权" : ""}`);
}

// ---------- 注册备份/恢复 ----------
// warp-svc 同时只有一个注册；切走前备份、切回恢复，免重新授权。
// 目录可注入便于测试；复制失败不删原注册、不删已有备份。
export interface RegistrationDirs { stateDir?: string; backupDir?: string }
const warpStateDir = (o?: RegistrationDirs) => o?.stateDir || process.env.WARP_STATE_DIR || "/var/lib/cloudflare-warp";
const regBackupRoot = (o?: RegistrationDirs) => o?.backupDir || process.env.WARP_REG_BACKUP_DIR || "/data/registrations";
function dirHasFiles(dir: string): boolean {
  try {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile()) return true;
      if (e.isDirectory() && dirHasFiles(join(dir, e.name))) return true;
    }
  } catch {}
  return false;
}
export function hasRegistrationBackup(accountId: number, o?: RegistrationDirs): boolean {
  return dirHasFiles(join(regBackupRoot(o), String(accountId)));
}
function copyDirContents(src: string, dst: string) {
  mkdirSync(dst, { recursive: true });
  for (const e of readdirSync(src, { withFileTypes: true })) {
    cpSync(join(src, e.name), join(dst, e.name), { recursive: true, force: true });
  }
}
function clearDirContents(dir: string) {
  mkdirSync(dir, { recursive: true });
  for (const e of readdirSync(dir)) rmSync(join(dir, e), { recursive: true, force: true });
}
// 备份：先复制到临时目录成功后才替换旧备份，失败保留旧备份与原注册
export function backupRegistration(accountId: number, o?: RegistrationDirs): boolean {
  const src = warpStateDir(o);
  const root = regBackupRoot(o);
  const dst = join(root, String(accountId));
  if (!dirHasFiles(src)) { log("warn", `注册备份跳过：状态目录为空或不存在 ${src}`); return false; }
  const tmp = join(root, `.tmp-${accountId}-${Date.now()}`);
  try {
    mkdirSync(root, { recursive: true });
    copyDirContents(src, tmp);
    if (!dirHasFiles(tmp)) throw new Error("备份复制后为空");
    rmSync(dst, { recursive: true, force: true });
    cpSync(tmp, dst, { recursive: true });
    rmSync(tmp, { recursive: true, force: true });
    log("info", `账号 id=${accountId} 注册已备份到 ${dst}`);
    return true;
  } catch (e: any) {
    try { rmSync(tmp, { recursive: true, force: true }); } catch {}
    log("error", `账号 id=${accountId} 注册备份失败（原注册与旧备份保留）: ${e?.message || e}`);
    return false;
  }
}
// 恢复：先把备份复制到暂存目录校验，再替换状态目录内容（状态目录可能是挂载点，不能 rename 本体）
export function restoreRegistration(accountId: number, o?: RegistrationDirs): boolean {
  const src = join(regBackupRoot(o), String(accountId));
  const dst = warpStateDir(o);
  if (!dirHasFiles(src)) { log("warn", `注册恢复跳过：账号 id=${accountId} 无备份 ${src}`); return false; }
  const tmp = join(regBackupRoot(o), `.restore-${accountId}-${Date.now()}`);
  try {
    copyDirContents(src, tmp);
    if (!dirHasFiles(tmp)) throw new Error("暂存复制后为空");
    clearDirContents(dst);
    copyDirContents(tmp, dst);
    rmSync(tmp, { recursive: true, force: true });
    log("info", `账号 id=${accountId} 注册已从备份恢复`);
    return true;
  } catch (e: any) {
    try { rmSync(tmp, { recursive: true, force: true }); } catch {}
    log("error", `账号 id=${accountId} 注册恢复失败（备份保留）: ${e?.message || e}`);
    return false;
  }
}

// 手动删除账号时才删该账号自己的配置备份；自动流程永不调用
export function deleteRegistrationBackup(accountId: number, o?: RegistrationDirs): boolean {
  const dir = join(regBackupRoot(o), String(accountId));
  try {
    rmSync(dir, { recursive: true, force: true });
    log("info", `账号 id=${accountId} 注册配置备份已删除`);
    return true;
  } catch (e: any) {
    log("error", `账号 id=${accountId} 注册配置备份删除失败: ${e?.message || e}`);
    return false;
  }
}

export async function registerAccount(acc: Account): Promise<{ ok: boolean; authUrl: string; error: string; warning: string }> {
  if (!state.available) return { ok: false, authUrl: "", error: "WARP 客户端不可用", warning: "" };
  const del = await warpCli(["registration", "delete"], 15000);
  if (del.code !== 0) log("warn", `删除旧注册返回 code=${del.code}: ${del.out.slice(0, 160)}`);
  let r;
  let warning = "";
  if (acc.type === "zero_trust") {
    r = await warpCli(["registration", "new", acc.team], 60000);
  } else {
    r = await warpCli(["registration", "new"], 60000);
    if (r.code === 0 && acc.type === "warp_plus") {
      if (!acc.license_key) {
        warning = "WARP+ 账号未填写 license，将以免费身份运行";
        log("warn", `账号 ${acc.name}: ${warning}`);
      } else {
        const key = await decryptSecret(acc.license_key);
        if (!key) {
          warning = "WARP+ license 解密失败（主密钥可能损坏），将以免费身份运行";
          log("warn", `账号 ${acc.name}: ${warning}`);
        } else {
          const lr = await warpCli(["registration", "license", key], 30000);
          if (lr.code !== 0) {
            warning = `WARP+ license 应用失败 code=${lr.code}，将以免费身份运行`;
            log("warn", `账号 ${acc.name}: ${warning}: ${lr.out.slice(0, 200)}`);
          }
        }
      }
    }
  }
  const authUrl = extractAuthUrl(r.out);
  // 授权链接整行完整记日志（日志接口需登录），否则无头容器无法完成 Zero Trust 注册
  log(r.code === 0 ? "info" : "error", `账号 ${acc.name} 注册: ${r.out.slice(0, 600)}`);
  if (authUrl) log("info", `账号 ${acc.name} 授权链接: ${authUrl}`);
  // ZT 待授权（有 authUrl）绝不提前落 registered_account_id，授权完成连接成功后才落账
  if (r.code === 0 && !authUrl) setSetting("registered_account_id", String(acc.id));
  return { ok: r.code === 0, authUrl, warning, error: r.code === 0 ? "" : (r.out.split("\n").filter(Boolean).pop() || "注册失败").slice(0, 200) };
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
  const proto = await warpCli(["tunnel", "protocol", "set", "MASQUE"], 15000);
  if (proto.code !== 0) log("warn", `设置 MASQUE 协议失败 code=${proto.code}: ${proto.out.slice(0, 200)}（ZT 受管时可能被拒）`);
  const mode = await warpCli(["mode", "warp"], 15000);
  if (mode.code !== 0) log("warn", `设置全局模式失败 code=${mode.code}: ${mode.out.slice(0, 200)}（ZT 受管时可能被拒）`);
  await applySplitExclude();
  const r = await warpCli(["connect"], 30000);
  log(r.code === 0 ? "info" : "error", `warp connect: code=${r.code} ${r.out.slice(0, 200)}`);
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
  const pendingId = state.pendingAccountId;
  if (!pendingId) {
    log("warn", "收到注册令牌但没有待授权账号，拒绝提交（先添加/启用 Zero Trust 账号拿到授权链接）");
    return false;
  }
  const acc = getAccount(pendingId);
  if (!acc) {
    log("error", `待授权账号 id=${pendingId} 已不存在，清除待授权标记`);
    state.pendingAccountId = null; setSetting("pending_account_id", "");
    return false;
  }
  const done = await withWarpLock(async () => {
    const r = await warpCli(["registration", "token", tokenUrl], 30000);
    log(r.code === 0 ? "info" : "error", `注册令牌提交: code=${r.code}${r.code !== 0 ? " " + r.out.slice(0, 200) : ""}`);
    if (r.code !== 0) return false;
    // 授权完成的新注册只更新该账号自己的配置备份
    await stopSvcInner();
    backupRegistration(acc.id);
    await ensureSvc();
    const res = await applyGlobalModeAndConnect();
    if (!res.ok) {
      // 令牌可能已被消费，保留 pending 并如实报错，用户需重新走授权
      log("error", `授权后连接失败（保留待授权状态，令牌可能已消费需重新授权）: ${res.error}`);
      return false;
    }
    state.currentAccountId = acc.id;
    setSetting("current_account_id", String(acc.id));
    setSetting("registered_account_id", String(acc.id));
    state.pendingAccountId = null;
    setSetting("pending_account_id", "");
    state.manualDisconnected = false; setSetting("manual_disconnected", "0");
    clearAuthSuspect(acc.id);
    log("info", `账号 ${acc.name} 授权完成并已连接`);
    return true;
  });
  return done === true;
}

export interface ConnectResult { ok: boolean; needsAuth: boolean; authUrl: string; error: string; warning: string }
export interface ConnectOptions { allowRegister?: boolean; forceRegister?: boolean }

// 停 warp-svc 并等退出（注册备份/恢复换文件前必须停）
async function stopSvcInner(): Promise<void> {
  const proc = svcProc;
  if (!proc) return;
  svcStopping = proc;
  try { proc.kill(); } catch {}
  const exited = await Promise.race([proc.exited.then(() => true), Bun.sleep(5000).then(() => false)]);
  if (!exited) {
    log("warn", "warp-svc 5s 内未退出，发送 SIGKILL");
    try { proc.kill(9); } catch {}
    await Promise.race([proc.exited, Bun.sleep(3000)]);
  }
  if (svcProc === proc) svcProc = null;
  svcStopping = null;
}
// 覆盖当前注册前先备份（停 svc 复制、再拉起）；备份失败只告警不阻断手动流程
async function backupCurrentRegistration(): Promise<void> {
  const regId = parseInt(getSetting("registered_account_id", "0")) || null;
  if (!regId || !dirHasFiles(warpStateDir())) return;
  await stopSvcInner();
  backupRegistration(regId);
  await ensureSvc();
}
// 切到有备份的账号：备份当前注册 -> 停 svc -> 恢复目标备份 -> 拉起。失败安全退回。
async function swapRegistration(targetId: number): Promise<boolean> {
  const regId = parseInt(getSetting("registered_account_id", "0")) || null;
  await stopSvcInner();
  if (regId && regId !== targetId && dirHasFiles(warpStateDir())) {
    if (!backupRegistration(regId)) {
      log("error", `当前账号 id=${regId} 注册备份失败，取消切换以免丢失注册`);
      await ensureSvc();
      return false;
    }
  }
  if (!restoreRegistration(targetId)) {
    // 恢复失败：尽量把原注册恢复回去，不留半成品状态
    if (regId && regId !== targetId && hasRegistrationBackup(regId)) restoreRegistration(regId);
    await ensureSvc();
    return false;
  }
  await ensureSvc();
  return true;
}

// 调用方已持锁。
// allowRegister=false（自动路径）：只复用现有注册或恢复备份，绝不 registration delete/new。
// allowRegister=true（手动添加/切换/重新授权）：无注册无备份时才注册，ZT 返回 needsAuth 设 pending。
async function connectWarpInner(acc?: Account, opts: ConnectOptions = {}): Promise<ConnectResult> {
  const allowRegister = opts.allowRegister === true;
  const forceRegister = opts.forceRegister === true && allowRegister;
  const fail = (error: string): ConnectResult => ({ ok: false, needsAuth: false, authUrl: "", error, warning: "" });
  if (!state.available) return fail("WARP 客户端不可用");
  state.manualDisconnected = false; setSetting("manual_disconnected", "0");
  if (!acc) {
    const res = await applyGlobalModeAndConnect();
    if (res.ok && state.currentAccountId) clearAuthSuspect(state.currentAccountId);
    return { ok: res.ok, needsAuth: false, authUrl: "", error: res.error, warning: "" };
  }
  let warning = "";
  const tryRegister = async (): Promise<ConnectResult | null> => {
    await backupCurrentRegistration(); // 注册会删旧注册，先备份当前账号的
    const reg = await registerAccount(acc);
    warning = reg.warning;
    if (acc.type === "zero_trust" && reg.authUrl) {
      state.pendingAccountId = acc.id;
      setSetting("pending_account_id", String(acc.id));
      log("warn", `账号 ${acc.name} 需要浏览器授权，已设为待授权`);
      return { ok: false, needsAuth: true, authUrl: reg.authUrl, error: "", warning };
    }
    if (!reg.ok) return fail(reg.error || "注册失败");
    // 新注册只覆盖该账号自己的配置备份，其他账号备份不动
    await stopSvcInner();
    backupRegistration(acc.id);
    await ensureSvc();
    return null;
  };
  const isCurrentReg = getSetting("registered_account_id") === String(acc.id) && await hasRegistration();
  if (!forceRegister && isCurrentReg) {
    log("info", `复用已有注册: ${acc.name}`);
  } else if (!forceRegister && hasRegistrationBackup(acc.id)) {
    log("info", `恢复注册备份: ${acc.name}`);
    if (!(await swapRegistration(acc.id))) return fail(`账号 ${acc.name} 注册备份恢复失败（原注册保留）`);
    setSetting("registered_account_id", String(acc.id));
    if (!(await hasRegistration())) {
      log("warn", `账号 ${acc.name} 备份恢复后未检测到注册`);
      if (!allowRegister) return fail(`账号 ${acc.name} 注册备份无效，自动流程不重新注册`);
      const early = await tryRegister();
      if (early) return early;
    }
  } else if (allowRegister) {
    const early = await tryRegister();
    if (early) return early;
  } else {
    log("warn", `账号 ${acc.name} 无现有注册也无备份，自动流程不重新注册，等待手动切换/重新授权`);
    return fail(`账号 ${acc.name} 无注册无备份，自动流程不重新注册`);
  }
  const res = await applyGlobalModeAndConnect();
  if (!res.ok) {
    // 复用/恢复后连接失败只记日志：可能是国内网络断联，绝不删注册逼重新授权
    log("error", `连接失败（注册保留，不自动重新注册）: ${res.error}`);
    return { ...fail(res.error), warning };
  }
  state.currentAccountId = acc.id;
  setSetting("current_account_id", String(acc.id));
  setSetting("registered_account_id", String(acc.id));
  if (state.pendingAccountId === acc.id) { state.pendingAccountId = null; setSetting("pending_account_id", ""); }
  clearAuthSuspect(acc.id);
  return { ok: true, needsAuth: false, authUrl: "", error: "", warning };
}

export async function connectWarp(acc?: Account, opts: ConnectOptions = {}): Promise<boolean> {
  const r = await withWarpLock(() => connectWarpInner(acc, opts));
  return r?.ok === true;
}

// 手动重新授权：唯一强制重新注册入口（用户点击触发）
export async function reauthAccount(id: number): Promise<{ ok: boolean; needsAuth: boolean; authUrl: string; error: string }> {
  const acc = getAccount(id);
  if (!acc) return { ok: false, needsAuth: false, authUrl: "", error: "账号不存在" };
  if (!state.available) return { ok: false, needsAuth: false, authUrl: "", error: "WARP 客户端不可用" };
  if (switching) return { ok: false, needsAuth: false, authUrl: "", error: "账号切换进行中" };
  const done = await withWarpLock(async () => {
    log("info", `手动重新授权: ${acc.name} (${acc.type})`);
    await disconnectWarpInner();
    const r = await connectWarpInner(acc, { allowRegister: true, forceRegister: true });
    lastSwitchAt = Date.now();
    if (r.ok) { clearAuthSuspect(acc.id); return { ok: true, needsAuth: false, authUrl: "", error: r.warning || "" }; }
    if (r.needsAuth) return { ok: false, needsAuth: true, authUrl: r.authUrl, error: "" };
    return { ok: false, needsAuth: false, authUrl: "", error: r.error };
  });
  return done ?? { ok: false, needsAuth: false, authUrl: "", error: "账号切换进行中" };
}

async function disconnectWarpInner(manual = false) {
  if (manual) {
    state.manualDisconnected = true; setSetting("manual_disconnected", "1");
    state.failStreak = 0;
    recordProbeBucket("none");
  }
  if (!state.available) {
    state.connected = false; state.warpOn = false; state.warpValue = ""; state.connectedSince = null;
    return;
  }
  const r = await warpCli(["disconnect"], 15000);
  if (r.code === 0) {
    state.connected = false; state.warpOn = false; state.warpValue = ""; state.connectedSince = null;
    log("info", "warp 已断开");
  } else {
    // 断开失败不谎报：以实际 status 为准更新状态
    const stillUp = parseConnected(await warpStatus());
    state.connected = stillUp;
    if (!stillUp) { state.warpOn = false; state.warpValue = ""; state.connectedSince = null; }
    log("error", `warp disconnect 失败 code=${r.code}: ${r.out.slice(0, 200)}，实际隧道状态=${stillUp ? "仍 Connected" : "已断开"}`);
  }
}

export async function disconnectWarp(manual = false) {
  await withWarpLock(() => disconnectWarpInner(manual));
}

async function restartWarpInner(): Promise<boolean> {
  log("info", "重启 warp 服务");
  await disconnectWarpInner();
  await stopSvcInner(); // 等旧进程真正退出再拉新，绝不双开
  await ensureSvc();
  const acc = state.currentAccountId ? getAccount(state.currentAccountId)
    : listAccounts().find(a => a.enabled);
  const r = await connectWarpInner(acc || undefined, { allowRegister: false });
  if (!r.ok) log("error", `重启后复用注册连接失败（不自动重新注册）: ${r.error}`);
  return r.ok;
}

export async function restartWarp(): Promise<boolean> {
  const r = await withWarpLock(() => restartWarpInner());
  return r === true;
}

// 账号切换事务：切后探活，失败自动回滚旧账号；60 秒防抖
export async function switchAccount(id: number, force = false, allowRegister = false): Promise<boolean> {
  const acc = getAccount(id);
  if (!acc) return false;
  if (switching) { log("warn", "账号切换进行中，忽略重复请求"); return false; }
  if (!force && Date.now() - lastSwitchAt < SWITCH_DEBOUNCE_MS && state.currentAccountId !== id) {
    log("warn", "账号切换防抖冷却中（60s）");
    return false;
  }
  const done = await withWarpLock(async () => {
    const prevId = state.currentAccountId;
    log("info", `切换账号: ${acc.name} (${acc.type})`);
    await disconnectWarpInner();
    const r = await connectWarpInner(acc, { allowRegister });
    lastSwitchAt = Date.now();
    if (r.ok) return true;
    if (r.needsAuth) {
      log("error", `切换到 ${acc.name} 需要浏览器授权，隧道未连接，等待授权回调`);
      return false;
    }
    log("error", `切换到 ${acc.name} 失败（${r.error}），回滚旧账号`);
    if (prevId && prevId !== id) {
      const prev = getAccount(prevId);
      if (prev) {
        await disconnectWarpInner();
        const back = await connectWarpInner(prev, { allowRegister: false });
        if (back.needsAuth) {
          log("error", `回滚到 ${prev.name} 需要重新浏览器授权，已设为待授权，隧道未连接`);
        } else {
          log(back.ok ? "warn" : "error", back.ok ? `已回滚到 ${prev.name}` : "回滚也失败，等待调度重试");
        }
      }
    }
    return false;
  });
  return done === true;
}

// 探活判定（严格）：status Connected 且 HTTPS trace 实测 warp=on/plus 才算通。
// 出口 IP 单独不算通（直连也能拿到真实 IP）；SOCKS5 转发结果只记状态+日志，不单独判隧道死。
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
    let sock: any = null;
    const finish = (ok: boolean, error = "") => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!ok && sock) { try { sock.end(); } catch {} } // 超时/失败必须关 socket，不泄漏连接
      resolve({ ok, error });
    };
    const timer = setTimeout(() => finish(false, "超时"), timeoutMs);
    let stage = 0;
    let buf = Buffer.alloc(0);
    Bun.connect({
      hostname: "127.0.0.1",
      port: proxyPort,
      socket: {
        open(s) { sock = s; s.write(Buffer.from([5, 1, 0])); },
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
              // 必须先 finish 再 end：Bun 的 s.end() 会同步触发 close 回调，
              // 若先 end，close 里的 finish(false,"连接关闭") 会抢先判定，
              // 导致转发明明通却每轮误报失败（实机每 30 秒一条 warn 的根因）。
              finish(true);
              try { s.end(); } catch {}
            }
          } catch (e: any) {
            finish(false, String(e?.message || e));
          }
        },
        close() { finish(false, "连接关闭"); },
        error() { finish(false, "socket error"); },
      },
    }).catch((e: any) => { finish(false, String(e?.message || e)); });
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
      const r = await Promise.race([
        lookup(h, { all: true }),
        Bun.sleep(3000).then(() => { throw Object.assign(new Error("DNS 查询超时 3s"), { code: "ETIMEOUT" }); }),
      ]);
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
    // warp=off/无值时继续试下一个目标，绝不因拿到出口 IP 就停（直连 IP 不是隧道证据）
  }
  if (warpOn && !exitIp) exitIp = await httpsExitIp();
  // 代理端口转发验证。每次失败都 warn，用户要看得见，不做去重降级。
  const socks = await probeViaSocks(proxyPort);
  if (socks.ok) {
    log("info", `探活 SOCKS5 127.0.0.1:${proxyPort} -> www.cloudflare.com:443 通${lastSocksOk === false ? "（已恢复）" : ""}`);
  } else if (lastSocksOk === false) {
    log("warn", `探活 SOCKS5 127.0.0.1:${proxyPort} -> www.cloudflare.com:443 持续失败 ${socks.error}`);
  } else {
    log("warn", `探活 SOCKS5 127.0.0.1:${proxyPort} -> www.cloudflare.com:443 失败 ${socks.error}（代理转发异常）`);
  }
  lastSocksOk = socks.ok;
  state.socksOk = socks.ok; // SOCKS 失败记状态+每轮 warn，但不单独判隧道死
  if (warpSeen && !warpOn) log("warn", `探活 warp 实际值=${warpSeen}，出站未走隧道，判未通`);
  // 通的唯一标准：status Connected 且 trace 实测 warp=on/plus。出口 IP 单独不算通。
  const ok = state.available && tunnelUp && warpOn;
  state.probeMs = traceMs ?? 0; // 延迟 = trace 请求耗时；整轮探活耗时见日志
  state.warpOn = warpOn;
  state.warpValue = warpSeen;
  state.connected = ok;
  if (ok) {
    if (exitIp) state.exitIp = exitIp;
    if (colo) state.colo = colo;
    if (loc) state.loc = loc;
    if (gateway) state.gateway = gateway;
    // 探活成功立即清横幅，不等调度下一轮
    state.allFailed = false;
    state.failStreak = 0;
    if (state.currentAccountId) clearAuthSuspect(state.currentAccountId);
    if (!state.connectedSince) state.connectedSince = Date.now();
  } else {
    // 探活失败清出口信息，不留旧 IP/地区误导判断
    state.exitIp = ""; state.colo = ""; state.loc = ""; state.gateway = "";
    state.connectedSince = null;
  }
  state.lastProbeAt = new Date().toISOString();
  state.lastProbeOk = ok;
  state.probeHistory.push({ at: state.lastProbeAt, ok, ms: ok ? traceMs : null });
  if (state.probeHistory.length > 50) state.probeHistory.shift();
  recordProbeBucket(ok ? "ok" : "bad", ok ? traceMs : null);
  log(ok ? "info" : "warn", `探活结论 ${ok ? "通" : "未通"}: Connected=${tunnelUp} warp=${warpSeen || "无"} ip=${ok ? (exitIp || "无") : "无"} colo=${state.colo || "无"} socks=${socks.ok} 延迟=${traceMs ?? "无"}ms 整轮=${Date.now() - t0}ms`);
  return ok;
}

let schedulerRunning = false;
let lastReconnectAt = 0;
let lastRssWarnAt = 0;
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
      // 手动断开/切换中一律跳过（含 RSS 分支），不违背手动操作、不与切换并发
      if (state.manualDisconnected) { recordProbeBucket("none"); return; }
      if (!state.available || switching) return;
      if (state.rssMb > 200 && Date.now() - lastRssWarnAt > 10 * 60 * 1000) {
        // 这是 Bun 主进程内存，重启 warp-svc 降不了，只告警不动作
        lastRssWarnAt = Date.now();
        log("warn", `Bun 主进程内存 ${state.rssMb}MB 超 200MB 阈值（重启 warp-svc 无效，仅告警）`);
      }
      // 切回重试到点：自动切回原账号（只复用/恢复备份，绝不重新注册）
      if (state.retryAccountId && state.retryAt && Date.now() >= state.retryAt) {
        const retryId = state.retryAccountId;
        if (retryId === state.currentAccountId) { clearAuthSuspect(retryId); }
        else {
          const retryAcc = getAccount(retryId);
          if (!retryAcc || !retryAcc.enabled) {
            log("warn", `切回重试账号 id=${retryId} 不存在或已禁用，取消切回计划`);
            state.retryAccountId = null; state.retryAt = null; state.retryRounds = 0; persistRetry();
          } else {
            log("info", `切回重试账号: ${retryAcc.name}（第 ${state.retryRounds + 1} 轮）`);
            const backOk = await switchAccount(retryId, true, false);
            if (backOk) { clearAuthSuspect(retryId); state.failStreak = 0; state.allFailed = false; }
            else scheduleRetry(retryId, state.retryRounds + 1); // switchAccount 内部已回滚容灾账号
            return;
          }
        }
      }
      const ok = await probe();
      if (ok) { state.failStreak = 0; state.allFailed = false; return; }
      if (switching) return; // 探活期间有人开始切换，本轮不抢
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
        if (tunnelUp) {
          // 第 3 次且隧道仍 Connected：断开重连前再探活确认一次，防误报断健康隧道
          log("warn", "探活连续失败但隧道 Connected，重连前复核一轮");
          if (await probe()) { state.failStreak = 0; state.allFailed = false; return; }
        }
        if (Date.now() - lastReconnectAt < 5 * 60 * 1000) { log("warn", "重连冷却中（5 分钟内只重连一次）"); return; }
        lastReconnectAt = Date.now();
        recordReconnect(); state.autoRecoveries = reconnectStats24h().count;
        log("info", "尝试重连 warp");
        await withWarpLock(async () => {
          await disconnectWarpInner();
          const acc = state.currentAccountId ? getAccount(state.currentAccountId) : undefined;
          await connectWarpInner(acc || undefined, { allowRegister: false });
        });
      } else {
        const accounts = listAccounts().filter(a => a.enabled);
        const idx = accounts.findIndex(a => a.id === state.currentAccountId);
        const next = accounts[(idx + 1) % Math.max(accounts.length, 1)];
        if (next && next.id !== state.currentAccountId) {
          if (Date.now() - lastSwitchAt < SWITCH_DEBOUNCE_MS) {
            // 防抖拦截时保留 failStreak，下轮直接重试切换，不白攒
            log("warn", "容灾切换防抖冷却中，保留失败计数下轮重试");
            return;
          }
          state.failStreak = 0;
          recordReconnect(); state.autoRecoveries = reconnectStats24h().count;
          const prevId = state.currentAccountId;
          log("warn", `容灾切换到账号: ${next.name}`);
          const switched = await switchAccount(next.id, false, false);
          if (switched && prevId && prevId !== next.id) {
            // 30 分钟后切回重试原账号；已有切回计划则保留轮数
            scheduleRetry(prevId, state.retryAccountId === prevId ? state.retryRounds : 0);
          }
        } else {
          if (Date.now() - lastReconnectAt < 5 * 60 * 1000) {
            log("warn", "单账号重启冷却中（5 分钟内只重启一次），保留失败计数");
            return;
          }
          state.failStreak = 0;
          lastReconnectAt = Date.now();
          recordReconnect(); state.autoRecoveries = reconnectStats24h().count;
          state.allFailed = true;
          log("error", "全部账号探活失败，重启 warp 服务后冷却重试（只复用注册）");
          const restarted = await restartWarp();
          if (!restarted && state.currentAccountId) {
            // 单账号无容灾：连续 3 轮重连失败同样标记，手动重新授权处理
            const rounds = (state.retryAccountId === state.currentAccountId ? state.retryRounds : 0) + 1;
            state.retryAccountId = state.currentAccountId;
            state.retryRounds = rounds;
            state.retryAt = null; // 无容灾可切回，靠调度退避重试复用
            if (rounds >= 3) {
              state.authSuspectAccountId = state.currentAccountId;
              log("warn", `账号 id=${state.currentAccountId} 连续 ${rounds} 轮重连失败，已标记可能需要重新授权`);
            }
            persistRetry();
          }
        }
      }
    } catch (e: any) {
      // 调度一轮出错只记日志，绝不让未捕获异常拖垮整个进程
      log("warn", `容灾调度一轮出错: ${e?.message || e}`);
    } finally {
      ticking = false;
    }
  }, intervalSec * 1000);
  log("info", `容灾调度已启动，探活间隔 ${intervalSec}s`);
}

// 添加/切换统一入口：注册后若需浏览器授权（Zero Trust），返回 authUrl 且不回滚，
// 等用户粘贴 com.cloudflare.warp:// 回调后由 submitRegistrationToken 完成切换。
export async function activateAccount(id: number): Promise<{ ok: boolean; needsAuth: boolean; authUrl: string; error: string }> {
  const acc = getAccount(id);
  if (!acc) return { ok: false, needsAuth: false, authUrl: "", error: "账号不存在" };
  if (!state.available) {
    // 本地开发无 warp 客户端：仍记录为当前账号，方便 UI 联调
    state.manualDisconnected = false; setSetting("manual_disconnected", "0");
    state.currentAccountId = id;
    setSetting("current_account_id", String(id));
    return { ok: false, needsAuth: false, authUrl: "", error: "WARP 客户端不可用，账号已保存未启用" };
  }
  if (switching) return { ok: false, needsAuth: false, authUrl: "", error: "账号切换进行中" };
  const done = await withWarpLock(async () => {
    const prevId = state.currentAccountId;
    log("info", `启用账号: ${acc.name} (${acc.type})`);
    await disconnectWarpInner();
    const r = await connectWarpInner(acc, { allowRegister: true });
    lastSwitchAt = Date.now();
    if (r.ok) return { ok: true, needsAuth: false, authUrl: "", error: r.warning || "" };
    if (r.needsAuth) {
      log("info", `账号 ${acc.name} 待浏览器授权`);
      return { ok: false, needsAuth: true, authUrl: r.authUrl, error: "" };
    }
    log("error", `启用 ${acc.name} 失败: ${r.error}，回滚旧账号`);
    if (prevId && prevId !== id) {
      const prev = getAccount(prevId);
      if (prev) {
        await disconnectWarpInner();
        const back = await connectWarpInner(prev, { allowRegister: false });
        if (back.needsAuth) log("error", `回滚到 ${prev.name} 需要重新浏览器授权，已设为待授权，隧道未连接`);
        else log(back.ok ? "warn" : "error", back.ok ? `已回滚到 ${prev.name}` : "回滚也失败，等待调度重试");
      }
    }
    return { ok: false, needsAuth: false, authUrl: "", error: r.error };
  });
  return done ?? { ok: false, needsAuth: false, authUrl: "", error: "账号切换进行中" };
}

// Team 账号本地检测（不调 Cloudflare API）：注册/连通/MASQUE/全局模式。
// 纯只读：不写 registered/pending 任何状态；非当前账号一律 null=未检测。
export interface TeamCheckItem { key: string; label: string; ok: boolean | null; current: string; hint: string }
export async function teamCheck(acc: Account): Promise<{ ok: boolean | null; checkedAt: string; items: TeamCheckItem[] }> {
  const items: TeamCheckItem[] = [];
  const isCurrent = state.currentAccountId === acc.id;
  const isPending = state.pendingAccountId === acc.id && !isCurrent;
  let regOut = "", settingsOut = "";
  if (state.available && isCurrent) {
    regOut = (await warpCli(["registration", "show"], 15000)).out;
    settingsOut = (await warpCli(["settings"], 15000)).out;
  }
  const registered: boolean | null = (!state.available || !isCurrent) ? null
    : (!!regOut && !/no registration|not registered|missing registration/i.test(regOut)
        && /device|account|registration|organization|team/i.test(regOut));
  items.push({
    key: "registered", label: "设备注册",
    ok: registered,
    current: !state.available ? "本地无 warp 客户端"
      : isPending ? "待浏览器授权"
      : !isCurrent ? "未启用，切换后检测"
      : registered ? "已注册" : "未注册",
    hint: registered ? "" : "切换到该账号并完成浏览器授权后自动注册",
  });
  items.push({
    key: "connected", label: "隧道连通",
    ok: isCurrent ? state.warpOn : null,
    current: isCurrent ? (state.warpOn ? `已连通 warp=${state.warpValue || "on"}` : "未连通") : "未启用",
    hint: isCurrent && state.warpOn ? "" : "检查网络后点重新检测，或去 Zero Trust 后台确认设备未被禁用",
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
  const ok: boolean | null = items.some(i => i.ok === false) ? false
    : items.every(i => i.ok === true) ? true
    : null; // 有未检测项时整体未检测，绝不报 true
  // Team 检测全部正常（已注册+隧道连通+MASQUE+全局）= 账号正常使用，清除重新授权标记/按钮
  if (ok === true) clearAuthSuspect(acc.id);
  return { ok, checkedAt: new Date().toISOString(), items };
}

// ---------- 实时流量：代理转发计数（统一口径） ----------
// 速率由代理累计字节差分；总量与每小时柱来自同一批 10 分钟桶 + 未落库增量，
// 与按设备用量同源同桶，三者总和逐字节一致。不含探活/DNS/隧道封装开销。
let lastProxySample: { t: number; down: number; up: number } | null = null;
export function sampleTraffic() {
  const now = Date.now();
  const c = proxyCounters();
  let downBps = 0, upBps = 0;
  if (lastProxySample && now > lastProxySample.t) {
    const dt = (now - lastProxySample.t) / 1000;
    downBps = Math.max(0, Math.round((c.cumDown - lastProxySample.down) / dt));
    upBps = Math.max(0, Math.round((c.cumUp - lastProxySample.up) / dt));
  }
  lastProxySample = { t: now, down: c.cumDown, up: c.cumUp };
  const hourly = trafficHourly24h(now);
  // 当前小时柱并入未落库增量，与按设备（含 pending）对齐
  hourly[23] = { ...hourly[23], down: hourly[23].down + c.pendingDown, up: hourly[23].up + c.pendingUp };
  state.traffic = {
    downBps, upBps,
    totalDown24h: hourly.reduce((a, h) => a + h.down, 0),
    totalUp24h: hourly.reduce((a, h) => a + h.up, 0),
    hourly,
  };
}
let trafficTimer: any = null;
export function startTrafficSampler() {
  if (trafficTimer) return;
  sampleTraffic();
  trafficTimer = setInterval(() => { try { sampleTraffic(); } catch {} }, 2000);
}

// warp-svc pid：优先本进程拉起的子进程，否则 pgrep（缓存 10s，避免状态接口每请求 spawn）
let pidCache: { pid: number | null; at: number } = { pid: null, at: 0 };
export async function warpSvcPid(): Promise<number | null> {
  if (svcProc?.pid) return svcProc.pid;
  if (Date.now() - pidCache.at < 10_000) return pidCache.pid;
  const r = await run(["pgrep", "-x", "warp-svc"], 5000).catch(() => ({ code: -1, out: "" }));
  const pid = parseInt((r.out || "").split("\n")[0]);
  pidCache = { pid: Number.isFinite(pid) && pid > 0 ? pid : null, at: Date.now() };
  return pidCache.pid;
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

// 优雅停机：断隧道 + 停 warp-svc 并等其退出（SIGTERM 后 5s 升级 SIGKILL）
export async function shutdownWarp(): Promise<void> {
  try { await disconnectWarpInner(); } catch {}
  const proc = svcProc;
  if (!proc) return;
  svcStopping = proc;
  try { proc.kill(); } catch {}
  const exited = await Promise.race([proc.exited.then(() => true), Bun.sleep(5000).then(() => false)]);
  if (!exited) {
    try { proc.kill(9); } catch {}
    await Promise.race([proc.exited, Bun.sleep(3000)]);
  }
  if (svcProc === proc) svcProc = null;
  svcStopping = null;
}
