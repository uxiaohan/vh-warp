// SOCKS5 + HTTP CONNECT 同端口代理，自写协议解析，Bun.listen TCP 服务。
// 全局模式：出站靠容器默认路由进 WARP 隧道；域名交给系统解析器，
// 容器内 DNS 由 WARP 隧道接管（Traffic and DNS），不本地直连解析。
// 背压：write 部分写入时排队，drain 时续写，队列超 256KB 暂停读源端。

import { log } from "./db";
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
  stage: "detect" | "socks_greet" | "socks_req" | "http" | "relay";
  buf: Buffer;
  upstream: any | null;
  pending: Buffer[];
  toUp: Pipe;    // client -> upstream
  toClient: Pipe; // upstream -> client
}

async function connectUpstream(host: string, port: number, client: any, state: ConnState, onReady: (ok: boolean) => void) {
  try {
    const up = await Bun.connect({
      hostname: host,
      port,
      socket: {
        data(_s, data) { pipeWrite(state.toClient, client, _s, Buffer.from(data)); },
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
  if (state.buf.length) state.pending.push(state.buf);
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
  if (rest.length) state.pending.push(rest);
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
        socket.data = {
          stage: "detect", buf: Buffer.alloc(0), upstream: null, pending: [],
          toUp: newPipe(), toClient: newPipe(),
        };
      },
      data(socket, data) {
        const state = socket.data;
        if (state.stage === "relay") {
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
        try { socket.data?.upstream?.end(); } catch {}
      },
      error(socket) {
        try { socket.data?.upstream?.end(); } catch {}
      },
    },
  });
  console.log(`proxy listening 0.0.0.0:${port} (socks5+http)`);
  return server;
}
