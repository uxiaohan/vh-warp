import { Database } from "bun:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname } from "node:path";

const dbPath = process.env.DB_PATH || "/data/vh-warp.db";
// Docker 健康检查每 60s 以 --healthcheck 另起一个进程，只 fetch /healthz。
// 它绝不能打开真实库：模块加载时的建表/清理 DELETE 会与主进程抢写锁，
// busy_timeout 为 0 时主进程探活写入撞锁抛 SQLITE_BUSY 且无人捕获，进程直接退出循环重启。
// 健康检查进程改用内存库走完模块初始化，不碰磁盘上的库文件。
const isHealthcheck = process.argv.includes("--healthcheck");
if (!isHealthcheck) mkdirSync(dirname(dbPath), { recursive: true });
let _db: Database;
try {
  _db = new Database(isHealthcheck ? ":memory:" : dbPath, { create: true });
} catch (e: any) {
  console.error(`[error] 数据库打开失败（文件损坏/磁盘满/权限）: ${dbPath} - ${e?.message || e}。请检查数据卷，必要时从备份恢复 vh-warp.db`);
  throw e;
}
export const db = _db;
if (!isHealthcheck) { try { chmodSync(dbPath, 0o600); } catch {} } // 内含密码哈希，收紧权限
if (!isHealthcheck) {
  db.exec("PRAGMA journal_mode=WAL;");
  // 撞上其他连接写锁时等待重试，而不是立刻抛 SQLITE_BUSY 拖垮进程
  db.exec("PRAGMA busy_timeout=5000;");
  db.exec("PRAGMA synchronous=NORMAL;");
}
db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('zero_trust','consumer','warp_plus')),
  team TEXT DEFAULT '',
  email TEXT DEFAULT '',
  license_key TEXT DEFAULT '',
  enabled INTEGER DEFAULT 1,
  priority INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS probe_buckets (
  bucket_start INTEGER PRIMARY KEY,
  state TEXT NOT NULL CHECK(state IN ('ok','bad','none')),
  ms INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS traffic_buckets (
  bucket_start INTEGER PRIMARY KEY,
  down_bytes REAL NOT NULL DEFAULT 0,
  up_bytes REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS traffic_client_buckets (
  bucket_start INTEGER NOT NULL,
  ip TEXT NOT NULL,
  down_bytes REAL NOT NULL DEFAULT 0,
  up_bytes REAL NOT NULL DEFAULT 0,
  PRIMARY KEY(bucket_start, ip)
);
CREATE TABLE IF NOT EXISTS device_aliases (
  ip TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reconnect_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL
);
`);
// 历史桶只保留近 48 小时，查询窗口为近 24 小时。启动清一次 + 每小时定时清，
// 长跑不清理会让表/WAL 无上限增长（此前靠崩溃重启掩盖）。
function cleanupOldBuckets() {
  const cutoff = Date.now() - 48 * 3600 * 1000;
  db.query("DELETE FROM probe_buckets WHERE bucket_start < ?").run(cutoff);
  db.query("DELETE FROM traffic_buckets WHERE bucket_start < ?").run(cutoff);
  db.query("DELETE FROM traffic_client_buckets WHERE bucket_start < ?").run(cutoff);
  db.query("DELETE FROM reconnect_events WHERE at < ?").run(cutoff);
}
if (!isHealthcheck) {
  try { cleanupOldBuckets(); } catch {}
  const t = setInterval(() => { try { cleanupOldBuckets(); } catch {} }, 3600 * 1000);
  (t as any).unref?.();
}

export const BUCKET_MS = 10 * 60 * 1000;
export function bucketStart(t = Date.now()) { return Math.floor(t / BUCKET_MS) * BUCKET_MS; }

// 探活点：每 10 分钟一桶。桶内 bad 粘性保留（失败过就红），
// none（断开）覆盖 ok，ok 覆盖 none（恢复连接后转绿）。
export function recordProbeBucket(state: "ok" | "bad" | "none", ms: number | null = null, t = Date.now()) {
  try { recordProbeBucketInner(state, ms, t); } catch {} // 统计点丢一个无妨，绝不拖垮进程
}
function recordProbeBucketInner(state: "ok" | "bad" | "none", ms: number | null, t: number) {
  const b = bucketStart(t);
  const cur = db.query("SELECT state, ms FROM probe_buckets WHERE bucket_start=?").get(b) as any;
  let next = state;
  if (cur?.state === "bad" && state !== "bad") next = "bad";
  const nextMs = next === "ok" ? (ms ?? cur?.ms ?? null) : (cur?.ms ?? null);
  db.query(`INSERT INTO probe_buckets(bucket_start,state,ms,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(bucket_start) DO UPDATE SET state=excluded.state, ms=excluded.ms, updated_at=excluded.updated_at`)
    .run(b, next, nextMs, t);
}
export interface ProbeDot { at: number; state: "ok" | "bad" | "none"; ms: number | null }
export function probeDots24h(now = Date.now()): ProbeDot[] {
  const last = bucketStart(now);
  const first = last - 143 * BUCKET_MS;
  const rows = db.query("SELECT bucket_start,state,ms FROM probe_buckets WHERE bucket_start>=? AND bucket_start<=?")
    .all(first, last) as any[];
  const map = new Map(rows.map(r => [r.bucket_start, r]));
  const out: ProbeDot[] = [];
  for (let i = 0; i < 144; i++) {
    const at = first + i * BUCKET_MS;
    const r = map.get(at);
    out.push({ at, state: r?.state || "none", ms: r?.ms ?? null });
  }
  return out;
}
export function addTrafficBytes(down: number, up: number, t = Date.now()) {
  if (!(down > 0) && !(up > 0)) return;
  db.query(`INSERT INTO traffic_buckets(bucket_start,down_bytes,up_bytes) VALUES(?,?,?)
    ON CONFLICT(bucket_start) DO UPDATE SET down_bytes=down_bytes+excluded.down_bytes, up_bytes=up_bytes+excluded.up_bytes`)
    .run(bucketStart(t), Math.max(0, down), Math.max(0, up));
}
// 按设备流量桶：与 traffic_buckets 同一 10 分钟桶、同一数据源（代理转发计数），
// 两边总和逐字节一致。ip 为来源 IP。
export function addClientTrafficBytes(ip: string, down: number, up: number, t = Date.now()) {
  if (!ip || (!(down > 0) && !(up > 0))) return;
  db.query(`INSERT INTO traffic_client_buckets(bucket_start,ip,down_bytes,up_bytes) VALUES(?,?,?,?)
    ON CONFLICT(bucket_start,ip) DO UPDATE SET down_bytes=down_bytes+excluded.down_bytes, up_bytes=up_bytes+excluded.up_bytes`)
    .run(bucketStart(t), ip, Math.max(0, down), Math.max(0, up));
}
// 近 24 小时按整点小时聚合（24 根柱，最后一根为当前小时）
export function trafficHourly24h(now = Date.now()) {
  const hourMs = 3600 * 1000;
  const lastHour = Math.floor(now / hourMs) * hourMs;
  const firstHour = lastHour - 23 * hourMs;
  const rows = db.query(`SELECT CAST(bucket_start/${hourMs} AS INTEGER)*${hourMs} AS h,
      COALESCE(SUM(down_bytes),0) AS d, COALESCE(SUM(up_bytes),0) AS u
    FROM traffic_buckets WHERE bucket_start>=? AND bucket_start<? GROUP BY h`).all(firstHour, lastHour + hourMs) as any[];
  const map = new Map(rows.map(r => [r.h, r]));
  return Array.from({ length: 24 }, (_, i) => {
    const at = firstHour + i * hourMs; const r = map.get(at);
    return { at, down: Math.round(r?.d || 0), up: Math.round(r?.u || 0) };
  });
}
// 近 24 小时每台设备用量（与小时柱同一窗口起点）
export function clientTraffic24h(now = Date.now()) {
  const hourMs = 3600 * 1000;
  const firstHour = Math.floor(now / hourMs) * hourMs - 23 * hourMs;
  const lastHour = Math.floor(now / hourMs) * hourMs;
  const rows = db.query(`SELECT ip, COALESCE(SUM(down_bytes),0) AS d, COALESCE(SUM(up_bytes),0) AS u
    FROM traffic_client_buckets WHERE bucket_start>=? AND bucket_start<? GROUP BY ip`).all(firstHour, lastHour + hourMs) as any[];
  return new Map(rows.map(r => [r.ip, { down: Math.round(r.d), up: Math.round(r.u) }]));
}
export function getDeviceAliases(): Map<string, string> {
  const rows = db.query("SELECT ip,name FROM device_aliases").all() as any[];
  return new Map(rows.map(r => [r.ip, r.name]));
}
export function setDeviceAlias(ip: string, name: string) {
  if (!ip || typeof ip !== "string" || ip.length > 64) return;
  name = String(name || "").trim().slice(0, 40);
  if (!name) { db.query("DELETE FROM device_aliases WHERE ip=?").run(ip); return; }
  db.query(`INSERT INTO device_aliases(ip,name,updated_at) VALUES(?,?,?)
    ON CONFLICT(ip) DO UPDATE SET name=excluded.name, updated_at=excluded.updated_at`).run(ip, name, Date.now());
}
export function recordReconnect(t = Date.now()) {
  try { db.query("INSERT INTO reconnect_events(at) VALUES(?)").run(t); } catch {}
}
// 流量增量整批落库：事务保证总量与按设备要么全成要么全不成，
// 失败时调用方保留 pending 下轮重试，不会重复计数
export function addTrafficBatch(totalDown: number, totalUp: number, perClient: [string, number, number][], t = Date.now()) {
  db.transaction(() => {
    addTrafficBytes(totalDown, totalUp, t);
    for (const [ip, d, u] of perClient) addClientTrafficBytes(ip, d, u, t);
  })();
}
export function reconnectStats24h(now = Date.now()) {
  const r = db.query("SELECT COUNT(*) AS c, MAX(at) AS last FROM reconnect_events WHERE at>? AND at<=?")
    .get(now - 24 * 3600 * 1000, now) as any;
  return { count: r.c as number, lastAt: (r.last as number) || null };
}

export function getSetting(key: string, fallback = ""): string {
  const row = db.query("SELECT value FROM settings WHERE key=?").get(key) as any;
  return row ? row.value : fallback;
}
export function setSetting(key: string, value: string) {
  db.query("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, value);
}

// 日志：内存环形缓冲 1000 条（页面实时看），SQLite 只存关键事件（warn/error），防写放大
export interface LogEntry { id: number; level: string; message: string; created_at: string }
const RING_MAX = 1000;
const ring: LogEntry[] = [];
let ringSeq = 0;
try {
  const rows = db.query("SELECT * FROM logs ORDER BY id DESC LIMIT 200").all() as LogEntry[];
  for (const r of rows.reverse()) ring.push(r);
  ringSeq = ring.length ? Math.max(...ring.map(r => r.id)) : 0;
} catch {}

let logWritesSincePrune = 0;
export function log(level: string, message: string) {
  const entry: LogEntry = { id: ++ringSeq, level, message, created_at: new Date().toISOString() };
  ring.push(entry);
  if (ring.length > RING_MAX) ring.splice(0, ring.length - RING_MAX);
  if (level === "warn" || level === "error") {
    try {
      const r = db.query("INSERT INTO logs(level,message) VALUES(?,?)").run(level, message);
      // 每 50 次落库才按 id 范围修剪一次，避免每次失败都全表扫描 DELETE 放大写压力
      if (++logWritesSincePrune >= 50) {
        logWritesSincePrune = 0;
        db.query("DELETE FROM logs WHERE id <= ?").run(Number(r.lastInsertRowid) - 1000);
      }
    } catch {}
  }
  console.log(`[${level}] ${message}`);
}
export function getLogs(limit = 200): LogEntry[] {
  const n = Number.isFinite(limit) ? Math.floor(limit) : 200;
  return ring.slice(-Math.max(1, Math.min(n, RING_MAX)));
}
export function clearLogs() {
  ring.length = 0;
  try { db.query("DELETE FROM logs").run(); } catch {}
}

export interface Account {
  id: number; name: string; type: string; team: string; email: string;
  license_key: string; enabled: number; priority: number; created_at: string;
}
export function listAccounts(): Account[] {
  return db.query("SELECT * FROM accounts ORDER BY priority ASC, id ASC").all() as Account[];
}
export function getAccount(id: number): Account | null {
  return (db.query("SELECT * FROM accounts WHERE id=?").get(id) as Account) || null;
}
