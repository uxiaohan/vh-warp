// SOCKS5 + HTTP CONNECT 同端口代理，自写协议解析，Bun.listen TCP 服务。
// 全局模式：出站靠容器默认路由进 WARP 隧道；域名交给系统解析器，
// 容器内 DNS 由 WARP 隧道接管（Traffic and DNS），不本地直连解析。
// 背压：write 部分写入时排队，drain 时续写，队列超 256KB 暂停读源端。

import { log, addTrafficBatch, clientTraffic24h, getDeviceAliases } from "./db";
import { reverse } from "node:dns/promises";

// ---------- 连接登记与流量计数（统一口径：代理转发字节） ----------
// 连接数/IP/在线时长来自 TCP 连接建立与断开；流量在转发入口按数据块长度累加，
// 按时间桶与按设备桶同源同桶，两边总和逐字节一致。
interface ClientEntry { count: number; since: number; lastSeen: number; ptrName: string }
const clients = new Map<string, ClientEntry>();
let totalConns = 0;
let cumDown = 0, cumUp = 0; // 进程累计，供实时速率差分
const pending = new Map<string, { down: number; up: number }>(); // 未落库增量
let pendingTotalDown = 0, pendingTotalUp = 0;
const ONLINE_GRACE_MS = 60_000; // 全部断开后 60 秒内重连，在线时长不清零

function ptrLookup(ip: string, entry: ClientEntry) {
  // 反向 DNS 查设备名：路由器 DNS 有记录才查得到，查不到保持空（显示 IP）
  Promise.race([reverse(ip), new Promise<never>((_, rej) => setTimeout(rej, 1500))])
    .then(names => { const n = (names[0] || "").replace(/\.$/, ""); if (n && n !== ip) entry.ptrName = n; })
    .catch(() => {});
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
  for (const [ip, e] of clients)
    if (e.count === 0 && now - e.lastSeen > ONLINE_GRACE_MS) clients.delete(ip);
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
      count: e?.count || 0, since: e?.since || Date.now(),
      down: t.down + p.down, up: t.up + p.up };
  }).filter(c => c.count > 0 || c.down + c.up > 0);
  return { total: totalConns, clients: list };
}
const HIGH_WATER = 256 * 1024;

interface Pipe {
  queue: Buffer[];
  queuedBytes: number;
  writing: boolean;
}
function newPipe(): Pipe { return { queue: [], queuedBytes: 0, writing: false }; }

// 把 data 写向 dest，处理部分写入与背压；source 用于暂停/恢复读取
function pipeWrite(pipe: Pipe, dest: any, source: any, data: Buffer) {
  pipe.queue.push(data);
  pipe.queuedBytes += data.length;
  if (pipe.queuedBytes > HIGH_WATER) { try { source.pause(); } catch {} }
  flushPipe(pipe, dest, source);
}
function flushPipe(pipe: Pipe, dest: any, source: any) {
  if (pipe.writing) return;
  pipe.writing = true;
  try {
    while (pipe.queue.length) {
      const chunk = pipe.queue[0];
      const written = dest.write(chunk);
      if (written >= chunk.length) {
        pipe.queue.shift();
        pipe.queuedBytes -= chunk.length;
      } else {
        // 部分写入：保留剩余，等 drain
        pipe.queue[0] = chunk.subarray(written);
        pipe.queuedBytes -= written;
        break;
      }
    }
  } catch {
    pipe.queue = []; pipe.queuedBytes = 0;
  }
  pipe.writing = false;
  if (pipe.queuedBytes <= HIGH_WATER / 2) { try { source.resume(); } catch {} }
}

interface ConnState {
  ip: string;
  stage: "detect" | "socks_greet" | "socks_req" | "http" | "relay";
  buf: Buffer;
  upstream: any | null;
  pending: Buffer[];
  closed?: boolean;
  toUp: Pipe;    // client -> upstream
  toClient: Pipe; // upstream -> client
}

async function connectUpstream(host: string, port: number, client: any, state: ConnState, onReady: (ok: boolean) => void) {
  try {
    const up = await Bun.connect({
      hostname: host,
      port,
      socket: {
        data(_s, data) { countBytes(state.ip, data.length, 0); pipeWrite(state.toClient, client, _s, Buffer.from(data)); },
        drain(_s) { flushPipe(state.toUp, _s, client); },
        close() { try { client.end(); } catch {} },
        error() { try { client.end(); } catch {} },
      },
    });
    state.upstream = up;
    state.stage = "relay";
    onReady(true);
    for (const p of state.pending) pipeWrite(state.toUp, up, client, p);
    state.pending = [];
  } catch (e: any) {
    log("warn", `代理出站失败 ${host}:${port} ${String(e?.code || e?.message || e).slice(0, 120)}`);
    state.stage = "relay";
    onReady(false);
    try { client.end(); } catch {}
  }
}

function handleSocksReq(client: any, state: ConnState): boolean {
  const b = state.buf;
  if (b.length < 4) return false;
  const cmd = b[1], atyp = b[3];
  let host = "", offset = 4;
  if (atyp === 1) {
    if (b.length < 10) return false;
    host = `${b[4]}.${b[5]}.${b[6]}.${b[7]}`; offset = 8;
  } else if (atyp === 3) {
    if (b.length < 5) return false;
    const len = b[4];
    if (b.length < 5 + len + 2) return false;
    host = b.subarray(5, 5 + len).toString(); offset = 5 + len;
  } else if (atyp === 4) {
    if (b.length < 22) return false;
    const parts: string[] = [];
    for (let i = 0; i < 8; i++) parts.push(b.readUInt16BE(4 + i * 2).toString(16));
    host = parts.join(":"); offset = 20;
  } else {
    client.end(); return true;
  }
  const port = b.readUInt16BE(offset);
  state.buf = b.subarray(offset + 2);
  if (cmd !== 1) { // 只支持 CONNECT (TCP)，UDP ASSOCIATE 不支持
    client.write(Buffer.from([5, 7, 0, 1, 0, 0, 0, 0, 0, 0]));
    client.end(); return true;
  }
  if (state.buf.length) { countBytes(state.ip, 0, state.buf.length); state.pending.push(state.buf); }
  state.buf = Buffer.alloc(0);
  connectUpstream(host, port, client, state, (ok) => {
    client.write(Buffer.from([5, ok ? 0 : 5, 0, 1, 0, 0, 0, 0, 0, 0]));
  });
  return true;
}

function handleHttp(client: any, state: ConnState): boolean {
  const idx = state.buf.indexOf("\r\n\r\n");
  if (idx < 0) {
    if (state.buf.length > 16384) client.end();
    return false;
  }
  const head = state.buf.subarray(0, idx).toString();
  const rest = state.buf.subarray(idx + 4);
  const line = head.split("\r\n")[0];
  const parts = line.split(" ");
  if (parts.length < 2 || parts[0].toUpperCase() !== "CONNECT") {
    client.write("HTTP/1.1 405 Method Not Allowed\r\n\r\n"); client.end(); return true;
  }
  const hostport = parts[1];
  const colon = hostport.lastIndexOf(":");
  const host = hostport.slice(0, colon).replace(/^\[|\]$/g, "");
  const port = parseInt(hostport.slice(colon + 1)) || 443;
  if (rest.length) { countBytes(state.ip, 0, rest.length); state.pending.push(rest); }
  state.buf = Buffer.alloc(0);
  connectUpstream(host, port, client, state, (ok) => {
    client.write(ok ? "HTTP/1.1 200 Connection Established\r\n\r\n"
                    : "HTTP/1.1 502 Bad Gateway\r\n\r\n");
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
        clientOpen(ip);
        socket.data = {
          ip, stage: "detect", buf: Buffer.alloc(0), upstream: null, pending: [],
          toUp: newPipe(), toClient: newPipe(),
        };
      },
      data(socket, data) {
        const state = socket.data;
        if (state.stage === "relay") {
          countBytes(state.ip, 0, data.length);
          if (state.upstream) pipeWrite(state.toUp, state.upstream, socket, Buffer.from(data));
          else state.pending.push(Buffer.from(data));
          return;
        }
        state.buf = Buffer.concat([state.buf, Buffer.from(data)]);
        if (state.stage === "detect") {
          if (state.buf.length === 0) return;
          state.stage = state.buf[0] === 5 ? "socks_greet" : "http";
        }
        if (state.stage === "socks_greet") {
          if (state.buf.length < 2) return;
          const n = state.buf[1];
          if (state.buf.length < 2 + n) return;
          state.buf = state.buf.subarray(2 + n);
          socket.write(Buffer.from([5, 0]));
          state.stage = "socks_req";
          if (state.buf.length === 0) return;
        }
        if (state.stage === "socks_req") handleSocksReq(socket, state);
        else if (state.stage === "http") handleHttp(socket, state);
      },
      drain(socket) {
        const state = socket.data;
        if (state?.upstream) flushPipe(state.toClient, socket, state.upstream);
      },
      close(socket) {
        if (socket.data && !socket.data.closed) { socket.data.closed = true; clientClose(socket.data.ip); }
        try { socket.data?.upstream?.end(); } catch {}
      },
      error(socket) {
        if (socket.data && !socket.data.closed) { socket.data.closed = true; clientClose(socket.data.ip); }
        try { socket.data?.upstream?.end(); } catch {}
      },
    },
  });
  console.log(`proxy listening 0.0.0.0:${port} (socks5+http)`);
  return server;
}
