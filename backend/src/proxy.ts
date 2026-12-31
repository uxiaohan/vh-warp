// SOCKS5 + HTTP CONNECT 同端口代理，自写协议解析，Bun.listen TCP 服务。
// 全局模式：出站靠容器默认路由进 WARP 隧道；域名交给系统解析器，
// 容器内 DNS 由 WARP 隧道接管（Traffic and DNS），不本地直连解析。
// 背压：write 部分写入时排队，drain 时续写，队列超 256KB 暂停读源端，超 4MB 断连接。
// 门禁：隧道未通时拒绝非本机客户端（fail-closed，防流量直连泄漏真实出口 IP），
// 本机探活（127.0.0.1/::1）永远放行。认证：可选用户名密码，默认无密码。

import { log, addTrafficBatch, clientTraffic24h, getDeviceAliases } from "./db";
import { reverse } from "node:dns/promises";

// ---------- 门禁与认证（index 启动时注入） ----------
let proxyGate: (() => boolean) | null = null;
export function setProxyGate(fn: () => boolean) { proxyGate = fn; }
let proxyAuthUser = "", proxyAuthPass = "";
export function setProxyAuth(username: string, password: string) {
  proxyAuthUser = username || ""; proxyAuthPass = password || "";
}
const authEnabled = () => !!(proxyAuthUser && proxyAuthPass);
// 本机探活免认证（容器内部来源，与门禁一致）；局域网客户端照常校验
const authRequired = (ip: string) => authEnabled() && !isLoopback(ip);
const isLoopback = (ip: string) => ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
function gateOpen(ip: string): boolean {
  if (isLoopback(ip)) return true; // 本机探活永远放行
  if (!proxyGate) return true;
  try { return !!proxyGate(); } catch { return false; } // 门禁函数出错按关处理，fail-closed
}

// ---------- warn 限流（可见但不写放大） ----------
// 同类 warn 每分钟最多落库 10 条，超出的聚合计数，下一窗口首条带上被抑制条数。
const WARN_MAX_PER_MIN = 10;
const warnWindows = new Map<string, { start: number; count: number; suppressed: number }>();
function warnLimited(category: string, message: string) {
  const now = Date.now();
  let w = warnWindows.get(category);
  if (!w || now - w.start >= 60_000) {
    const suppressed = w?.suppressed || 0;
    w = { start: now, count: 0, suppressed: 0 };
    warnWindows.set(category, w);
    if (suppressed > 0) message += `（上一分钟另有 ${suppressed} 条同类警告被聚合）`;
  }
  if (w.count >= WARN_MAX_PER_MIN) { w.suppressed++; return; }
  w.count++;
  log("warn", message);
}

// ---------- 连接登记与流量计数（统一口径：代理转发字节） ----------
// 连接数/IP/在线时长来自 TCP 连接建立与断开；流量只计成功入队转发的字节，
// 按时间桶与按设备桶同源同桶，两边总和逐字节一致。
interface ClientEntry { count: number; since: number; lastSeen: number; ptrName: string }
const clients = new Map<string, ClientEntry>();
let totalConns = 0;
let cumDown = 0, cumUp = 0; // 进程累计，供实时速率差分
const pending = new Map<string, { down: number; up: number }>(); // 未落库增量
let pendingTotalDown = 0, pendingTotalUp = 0;
const ONLINE_GRACE_MS = 60_000; // 全部断开后 60 秒内重连，在线时长不清零

// PTR 负缓存：查不到/失败的 IP 10 分钟内不重试，避免反复打路由器 DNS
const ptrNegativeUntil = new Map<string, number>();
function ptrLookup(ip: string, entry: ClientEntry) {
  if ((ptrNegativeUntil.get(ip) || 0) > Date.now()) return;
  // 反向 DNS 查设备名：路由器 DNS 有记录才查得到，查不到保持空（显示 IP）
  Promise.race([reverse(ip), new Promise<never>((_, rej) => setTimeout(rej, 1500))])
    .then(names => {
      const n = (names[0] || "").replace(/\.$/, "");
      if (n && n !== ip) entry.ptrName = n;
      else ptrNegativeUntil.set(ip, Date.now() + 10 * 60_000);
    })
    .catch(() => { ptrNegativeUntil.set(ip, Date.now() + 10 * 60_000); });
}
function clientOpen(ip: string) {
  totalConns++;
  let e = clients.get(ip);
  if (!e) { e = { count: 0, since: Date.now(), lastSeen: Date.now(), ptrName: "" }; clients.set(ip, e); ptrLookup(ip, e); }
  if (e.count === 0 && Date.now() - e.lastSeen > ONLINE_GRACE_MS) e.since = Date.now();
  e.count++; e.lastSeen = Date.now();
}
function clientClose(ip: string) {
  totalConns = Math.max(0, totalConns - 1);
  const e = clients.get(ip); if (e) { e.count = Math.max(0, e.count - 1); e.lastSeen = Date.now(); }
}
function countBytes(ip: string, down: number, up: number) {
  cumDown += down; cumUp += up;
  pendingTotalDown += down; pendingTotalUp += up;
  const p = pending.get(ip) || { down: 0, up: 0 };
  p.down += down; p.up += up; pending.set(ip, p);
}
// 增量 10 秒落一次库；状态接口把未落库部分一并计入，数字始终对得上
export function flushProxyTraffic(now = Date.now()) {
  if (pendingTotalDown > 0 || pendingTotalUp > 0) {
    // 整批事务落库，成功后才清 pending；失败保留增量下轮重试，不重复计数
    addTrafficBatch(pendingTotalDown, pendingTotalUp, [...pending].map(([ip, p]) => [ip, p.down, p.up] as [string, number, number]), now);
    pending.clear(); pendingTotalDown = 0; pendingTotalUp = 0;
  }
  // 离线设备条目保留 lastSeen 供快照使用；条目过多时只清最旧的离线条目防无界增长
  if (clients.size > 10_000) {
    for (const [ip, e] of clients) {
      if (clients.size <= 10_000) break;
      if (e.count === 0 && now - e.lastSeen > ONLINE_GRACE_MS) clients.delete(ip);
    }
  }
  for (const [ip, until] of ptrNegativeUntil) if (until <= now) ptrNegativeUntil.delete(ip);
}
setInterval(() => { try { flushProxyTraffic(); } catch {} }, 10_000);
export function proxyCounters() { return { cumDown, cumUp, pendingDown: pendingTotalDown, pendingUp: pendingTotalUp }; }
export function connectionsSnapshot() {
  const traffic = clientTraffic24h();
  const aliases = getDeviceAliases();
  const ips = new Set<string>([...clients.keys(), ...traffic.keys(), ...pending.keys()]);
  const list = [...ips].map(ip => {
    const e = clients.get(ip); const t = traffic.get(ip) || { down: 0, up: 0 };
    const p = pending.get(ip) || { down: 0, up: 0 };
    return { ip, name: aliases.get(ip) || e?.ptrName || "", alias: aliases.get(ip) || "",
      count: e?.count || 0,
      // 在线给上线时刻，离线给最后出现时刻，不伪造为当前时间
      since: e ? (e.count > 0 ? e.since : e.lastSeen) : 0,
      down: t.down + p.down, up: t.up + p.up };
  }).filter(c => c.count > 0 || c.down + c.up > 0);
  return { total: totalConns, clients: list };
}

// ---------- 超时与上限（环境变量可调，主要供测试缩短） ----------
const envMs = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const MAX_CONNS = envMs("VH_PROXY_MAX_CONNS", 512);
const HANDSHAKE_TIMEOUT_MS = envMs("VH_PROXY_HANDSHAKE_MS", 10_000);
const IDLE_TIMEOUT_MS = envMs("VH_PROXY_IDLE_MS", 10 * 60_000);
const CONNECT_TIMEOUT_MS = envMs("VH_PROXY_CONNECT_MS", 15_000);
const HIGH_WATER = 256 * 1024;
const QUEUE_HARD_CAP = 4 * 1024 * 1024;
const PENDING_CAP = 1024 * 1024; // connect 期间缓冲上限

interface Pipe {
  queue: Buffer[];
  head: number; // 队列头索引，避免 shift O(n)
  queuedBytes: number;
  writing: boolean;
}
function newPipe(): Pipe { return { queue: [], head: 0, queuedBytes: 0, writing: false }; }

interface ConnState {
  ip: string;
  client: any;
  counted: boolean;
  stage: "detect" | "socks_greet" | "socks_auth" | "socks_req" | "http" | "connecting" | "relay";
  buf: Buffer;
  upstream: any | null;
  pending: Buffer[];
  pendingBytes: number;
  closed: boolean;
  handshakeTimer: any;
  idleTimer: any;
  toUp: Pipe;    // client -> upstream
  toClient: Pipe; // upstream -> client
}

function closeConn(state: ConnState) {
  if (state.handshakeTimer) { clearTimeout(state.handshakeTimer); state.handshakeTimer = null; }
  if (state.idleTimer) { clearTimeout(state.idleTimer); state.idleTimer = null; }
  if (!state.closed) {
    state.closed = true;
    if (state.counted) clientClose(state.ip);
  }
  try { state.upstream?.end(); } catch {}
  try { state.client?.end(); } catch {}
}
function armIdleTimer(state: ConnState) {
  if (state.idleTimer) clearTimeout(state.idleTimer);
  state.idleTimer = setTimeout(() => closeConn(state), IDLE_TIMEOUT_MS);
  state.idleTimer?.unref?.();
}

// 把 data 写向 dest，处理部分写入与背压；source 用于暂停/恢复读取。
// 返回 true 表示已入队转发（调用方据此计流量），false 表示超限/异常已断连接不计。
function pipeWrite(state: ConnState, pipe: Pipe, dest: any, source: any, data: Buffer): boolean {
  if (state.closed) return false;
  if (pipe.queuedBytes + data.length > QUEUE_HARD_CAP) { closeConn(state); return false; }
  pipe.queue.push(data);
  pipe.queuedBytes += data.length;
  if (pipe.queuedBytes > HIGH_WATER) { try { source.pause(); } catch {} }
  flushPipe(state, pipe, dest, source);
  return !state.closed;
}
function flushPipe(state: ConnState, pipe: Pipe, dest: any, source: any) {
  if (pipe.writing || state.closed) return;
  pipe.writing = true;
  try {
    while (pipe.head < pipe.queue.length) {
      const chunk = pipe.queue[pipe.head];
      const written = dest.write(chunk);
      if (written >= chunk.length) {
        pipe.head++;
        pipe.queuedBytes -= chunk.length;
      } else if (written > 0) {
        // 部分写入：保留剩余，等 drain
        pipe.queue[pipe.head] = chunk.subarray(written);
        pipe.queuedBytes -= written;
        break;
      } else {
        // written <= 0：发送缓冲已满（0）或异常（负数）。0 等 drain，负数断连接，
        // 绝不能 subarray(负数) 截断数据静默损坏协议流
        if (written < 0) throw new Error("socket write failed");
        break;
      }
    }
  } catch {
    pipe.writing = false;
    closeConn(state); // 写异常直接断连接，不静默丢数据留挂死连接
    return;
  }
  pipe.writing = false;
  // 队列排空后回收数组，避免 head 索引无限后移
  if (pipe.head >= pipe.queue.length) { pipe.queue = []; pipe.head = 0; }
  else if (pipe.head > 1024) { pipe.queue = pipe.queue.slice(pipe.head); pipe.head = 0; }
  if (pipe.queuedBytes <= HIGH_WATER / 2) { try { source.resume(); } catch {} }
}

async function connectUpstream(host: string, port: number, state: ConnState, onReady: (ok: boolean) => void) {
  const client = state.client;
  state.stage = "connecting"; // 中间态：期间数据进 pending 缓冲，不当新请求重解析
  let connectPromise: Promise<any> | null = null;
  try {
    connectPromise = Bun.connect({
      hostname: host,
      port,
      socket: {
        data(_s, data) {
          if (state.closed) return;
          armIdleTimer(state);
          const buf = Buffer.from(data);
          if (pipeWrite(state, state.toClient, client, _s, buf)) countBytes(state.ip, buf.length, 0);
        },
        drain(_s) { flushPipe(state, state.toUp, _s, client); },
        close() { closeConn(state); },
        error() { closeConn(state); },
      },
    });
    const up: any = await Promise.race([
      connectPromise,
      new Promise((_, rej) => setTimeout(() => rej(new Error("connect timeout")), CONNECT_TIMEOUT_MS)),
    ]);
    if (state.closed) { try { up.end(); } catch {} return; } // 客户端已断开，立即关上游不泄漏
    state.upstream = up;
    state.stage = "relay";
    armIdleTimer(state);
    onReady(true);
    const buffered = state.pending;
    state.pending = []; state.pendingBytes = 0;
    for (const p of buffered) {
      if (pipeWrite(state, state.toUp, up, client, p)) countBytes(state.ip, 0, p.length);
      if (state.closed) break;
    }
  } catch (e: any) {
    // 超时后连接若最终建立，立即关掉，不留孤儿上游
    connectPromise?.then((up: any) => { try { up.end(); } catch {} }).catch(() => {});
    warnLimited("outbound", `代理出站失败 ${host}:${port} ${String(e?.code || e?.message || e).slice(0, 120)}`);
    if (!state.closed) {
      state.stage = "relay";
      try { onReady(false); } catch {}
    }
    closeConn(state);
  }
}

function handleSocksReq(state: ConnState): boolean {
  const client = state.client;
  const b = state.buf;
  if (b.length < 4) return false;
  if (b[0] !== 5) { closeConn(state); return true; }
  const cmd = b[1], atyp = b[3];
  let host = "", offset = 4;
  if (atyp === 1) {
    if (b.length < 10) return false;
    host = `${b[4]}.${b[5]}.${b[6]}.${b[7]}`; offset = 8;
  } else if (atyp === 3) {
    if (b.length < 5) return false;
    const len = b[4];
    if (len === 0) { closeConn(state); return true; }
    if (b.length < 5 + len + 2) return false;
    host = b.subarray(5, 5 + len).toString(); offset = 5 + len;
  } else if (atyp === 4) {
    if (b.length < 22) return false;
    const parts: string[] = [];
    for (let i = 0; i < 8; i++) parts.push(b.readUInt16BE(4 + i * 2).toString(16));
    host = parts.join(":"); offset = 20;
  } else {
    closeConn(state); return true;
  }
  const port = b.readUInt16BE(offset);
  const rest = b.subarray(offset + 2);
  state.buf = Buffer.alloc(0);
  if (state.handshakeTimer) { clearTimeout(state.handshakeTimer); state.handshakeTimer = null; }
  if (cmd !== 1 || port === 0) { // 只支持 CONNECT (TCP)，UDP ASSOCIATE 不支持
    try { client.write(Buffer.from([5, 7, 0, 1, 0, 0, 0, 0, 0, 0])); } catch {}
    closeConn(state); return true;
  }
  if (!gateOpen(state.ip)) {
    warnLimited("gate", `隧道未通，拒绝代理连接 ${state.ip} -> ${host}:${port}`);
    try { client.write(Buffer.from([5, 2, 0, 1, 0, 0, 0, 0, 0, 0])); } catch {} // rep=2 不允许
    closeConn(state); return true;
  }
  if (rest.length) { state.pending.push(Buffer.from(rest)); state.pendingBytes += rest.length; }
  connectUpstream(host, port, state, (ok) => {
    try { client.write(Buffer.from([5, ok ? 0 : 5, 0, 1, 0, 0, 0, 0, 0, 0])); } catch {}
  });
  return true;
}

// SOCKS5 用户名密码子协商（RFC 1929）：VER=1 ULEN UNAME PLEN PASSWD
function handleSocksAuth(state: ConnState): boolean {
  const client = state.client;
  const b = state.buf;
  if (b.length < 2) return false;
  if (b[0] !== 1) { closeConn(state); return true; }
  const ulen = b[1];
  if (b.length < 2 + ulen + 1) return false;
  const user = b.subarray(2, 2 + ulen).toString();
  const plen = b[2 + ulen];
  if (b.length < 2 + ulen + 1 + plen) return false;
  const pass = b.subarray(3 + ulen, 3 + ulen + plen).toString();
  state.buf = b.subarray(3 + ulen + plen);
  if (user !== proxyAuthUser || pass !== proxyAuthPass) {
    warnLimited("auth", `代理认证失败 ${state.ip}`);
    try { client.write(Buffer.from([1, 1])); } catch {}
    closeConn(state); return true;
  }
  try { client.write(Buffer.from([1, 0])); } catch {}
  state.stage = "socks_req";
  if (state.buf.length) handleSocksReq(state);
  return true;
}

function parseHostPort(hostport: string): { host: string; port: number } | null {
  let host = "", portStr = "";
  if (hostport.startsWith("[")) {
    const m = hostport.match(/^\[([^\]]+)\]:(\d+)$/); // IPv6 [..]:port
    if (!m) return null;
    host = m[1]; portStr = m[2];
  } else {
    const colon = hostport.lastIndexOf(":");
    if (colon <= 0) return null; // host:port 必填，缺端口直接拒
    host = hostport.slice(0, colon); portStr = hostport.slice(colon + 1);
    if (!/^\d+$/.test(portStr)) return null;
    if (/[\s\[\]]/.test(host)) return null;
  }
  const port = Number(portStr);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host, port };
}

function handleHttp(state: ConnState): boolean {
  const client = state.client;
  const idx = state.buf.indexOf("\r\n\r\n");
  if (idx < 0) {
    if (state.buf.length > 16384) closeConn(state);
    return false;
  }
  const head = state.buf.subarray(0, idx).toString();
  const rest = state.buf.subarray(idx + 4);
  state.buf = Buffer.alloc(0);
  if (state.handshakeTimer) { clearTimeout(state.handshakeTimer); state.handshakeTimer = null; }
  const lines = head.split("\r\n");
  // 请求行严格校验：方法、目标、HTTP 版本齐全，多空格容错
  const m = lines[0].match(/^([A-Za-z]+)[ \t]+(\S+)[ \t]+HTTP\/\d+\.\d+$/);
  if (!m) {
    try { client.write("HTTP/1.1 400 Bad Request\r\n\r\n"); } catch {}
    closeConn(state); return true;
  }
  if (m[1].toUpperCase() !== "CONNECT") {
    try { client.write("HTTP/1.1 405 Method Not Allowed\r\n\r\n"); } catch {}
    closeConn(state); return true;
  }
  const target = parseHostPort(m[2]);
  if (!target) {
    try { client.write("HTTP/1.1 400 Bad Request\r\n\r\n"); } catch {}
    closeConn(state); return true;
  }
  if (!gateOpen(state.ip)) {
    warnLimited("gate", `隧道未通，拒绝代理连接 ${state.ip} -> ${target.host}:${target.port}`);
    try { client.write("HTTP/1.1 503 Service Unavailable\r\n\r\n"); } catch {}
    closeConn(state); return true;
  }
  if (authRequired(state.ip)) {
    let authed = false;
    for (const line of lines.slice(1)) {
      const hm = line.match(/^proxy-authorization:[ \t]*Basic[ \t]+(\S+)$/i);
      if (hm) {
        const decoded = Buffer.from(hm[1], "base64").toString();
        const sep = decoded.indexOf(":");
        if (sep >= 0 && decoded.slice(0, sep) === proxyAuthUser && decoded.slice(sep + 1) === proxyAuthPass) authed = true;
      }
    }
    if (!authed) {
      warnLimited("auth", `代理认证失败 ${state.ip}`);
      try { client.write("HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm=\"vh-warp\"\r\n\r\n"); } catch {}
      closeConn(state); return true;
    }
  }
  if (rest.length) { state.pending.push(Buffer.from(rest)); state.pendingBytes += rest.length; }
  connectUpstream(target.host, target.port, state, (ok) => {
    try {
      client.write(ok ? "HTTP/1.1 200 Connection Established\r\n\r\n"
                      : "HTTP/1.1 502 Bad Gateway\r\n\r\n");
    } catch {}
  });
  return true;
}

export function startProxy(port: number) {
  const server = Bun.listen<ConnState>({
    hostname: "0.0.0.0",
    port,
    socket: {
      open(socket) {
        const ip = socket.remoteAddress || "";
        const state: ConnState = {
          ip, client: socket, counted: false, stage: "detect", buf: Buffer.alloc(0),
          upstream: null, pending: [], pendingBytes: 0, closed: false,
          handshakeTimer: null, idleTimer: null, toUp: newPipe(), toClient: newPipe(),
        };
        socket.data = state;
        if (totalConns >= MAX_CONNS) {
          warnLimited("limit", `代理连接数达上限 ${MAX_CONNS}，拒绝 ${ip}`);
          state.closed = true;
          try { socket.end(); } catch {}
          return;
        }
        state.counted = true;
        clientOpen(ip);
        // 握手超时：连上后不发/发不全握手数据的连接回收，不占 FD
        state.handshakeTimer = setTimeout(() => closeConn(state), HANDSHAKE_TIMEOUT_MS);
        state.handshakeTimer?.unref?.();
      },
      data(socket, data) {
        const state = socket.data;
        if (!state || state.closed) return;
        if (state.stage === "relay") {
          armIdleTimer(state);
          const buf = Buffer.from(data);
          if (state.upstream && pipeWrite(state, state.toUp, state.upstream, socket, buf))
            countBytes(state.ip, 0, buf.length);
          return;
        }
        if (state.stage === "connecting") {
          // 出站连接建立期间只缓冲，不重解析；超上限断连接
          if (state.pendingBytes + data.length > PENDING_CAP) { closeConn(state); return; }
          state.pending.push(Buffer.from(data));
          state.pendingBytes += data.length;
          return;
        }
        state.buf = Buffer.concat([state.buf, Buffer.from(data)]);
        if (state.stage === "detect") {
          if (state.buf.length === 0) return;
          state.stage = state.buf[0] === 5 ? "socks_greet" : "http";
        }
        if (state.stage === "socks_greet") {
          if (state.buf.length < 2) return;
          if (state.buf[0] !== 5) { closeConn(state); return; }
          const n = state.buf[1];
          if (n === 0) { closeConn(state); return; }
          if (state.buf.length < 2 + n) return;
          const methods = state.buf.subarray(2, 2 + n);
          state.buf = state.buf.subarray(2 + n);
          const required = authRequired(state.ip) ? 0x02 : 0x00;
          if (!methods.includes(required)) {
            try { socket.write(Buffer.from([5, 0xff])); } catch {}
            closeConn(state); return;
          }
          try { socket.write(Buffer.from([5, required])); } catch {}
          state.stage = authRequired(state.ip) ? "socks_auth" : "socks_req";
          if (state.buf.length === 0) return;
        }
        if (state.stage === "socks_auth") handleSocksAuth(state);
        else if (state.stage === "socks_req") handleSocksReq(state);
        else if (state.stage === "http") handleHttp(state);
      },
      drain(socket) {
        const state = socket.data;
        if (state && !state.closed && state.upstream) flushPipe(state, state.toClient, socket, state.upstream);
      },
      close(socket) { if (socket.data) closeConn(socket.data); },
      error(socket) { if (socket.data) closeConn(socket.data); },
    },
  });
  console.log(`proxy listening 0.0.0.0:${port} (socks5+http)`);
  return server;
}
