import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const dbPath = process.env.DB_PATH || "/data/vh-warp.db";
mkdirSync(dirname(dbPath), { recursive: true });
export const db = new Database(dbPath, { create: true });
db.exec("PRAGMA journal_mode=WAL;");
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
CREATE TABLE IF NOT EXISTS reconnect_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL
);
`);
// 历史桶只保留近 48 小时，查询窗口为近 24 小时
try {
  const cutoff = Date.now() - 48 * 3600 * 1000;
  db.query("DELETE FROM probe_buckets WHERE bucket_start < ?").run(cutoff);
  db.query("DELETE FROM traffic_buckets WHERE bucket_start < ?").run(cutoff);
  db.query("DELETE FROM reconnect_events WHERE at < ?").run(cutoff);
} catch {}

export const BUCKET_MS = 10 * 60 * 1000;
export function bucketStart(t = Date.now()) { return Math.floor(t / BUCKET_MS) * BUCKET_MS; }

// 探活点：每 10 分钟一桶。桶内 bad 粘性保留（失败过就红），
// none（断开）覆盖 ok，ok 覆盖 none（恢复连接后转绿）。
export function recordProbeBucket(state: "ok" | "bad" | "none", ms: number | null = null, t = Date.now()) {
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
export function trafficTotals24h(now = Date.now()) {
  const r = db.query("SELECT COALESCE(SUM(down_bytes),0) AS d, COALESCE(SUM(up_bytes),0) AS u FROM traffic_buckets WHERE bucket_start>?")
    .get(now - 24 * 3600 * 1000) as any;
  return { down: Math.round(r.d), up: Math.round(r.u) };
}
export function recordReconnect(t = Date.now()) {
  db.query("INSERT INTO reconnect_events(at) VALUES(?)").run(t);
}
export function reconnectStats24h(now = Date.now()) {
  const r = db.query("SELECT COUNT(*) AS c, MAX(at) AS last FROM reconnect_events WHERE at>?")
    .get(now - 24 * 3600 * 1000) as any;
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

export function log(level: string, message: string) {
  const entry: LogEntry = { id: ++ringSeq, level, message, created_at: new Date().toISOString() };
  ring.push(entry);
  if (ring.length > RING_MAX) ring.splice(0, ring.length - RING_MAX);
  if (level === "warn" || level === "error") {
    try {
      db.query("INSERT INTO logs(level,message) VALUES(?,?)").run(level, message);
      db.query("DELETE FROM logs WHERE id NOT IN (SELECT id FROM logs ORDER BY id DESC LIMIT 1000)").run();
    } catch {}
  }
  console.log(`[${level}] ${message}`);
}
export function getLogs(limit = 200): LogEntry[] {
  return ring.slice(-Math.min(limit, RING_MAX));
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
