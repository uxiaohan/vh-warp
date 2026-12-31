import { Database } from "bun:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname } from "node:path";

// 数据库 v2 全新创建（新文件名 vh-warp-v2.db），不读不改旧库文件。
// 账号状态（当前/待授权/疑似失效/切回重试）全部落在 accounts 列，settings 只存全局设置；
// 流量只存按设备一张表，小时柱与总量由它求和，不再双写总量表。
const dbPath = process.env.DB_PATH || "/data/vh-warp-v2.db";
export const dataDir = dirname(dbPath);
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
  console.error(`[error] 数据库打开失败（文件损坏/磁盘满/权限）: ${dbPath} - ${e?.message || e}。请检查数据卷，必要时从备份恢复`);
  throw e;
}
export const db = _db;
if (!isHealthcheck) { try { chmodSync(dbPath, 0o600); } catch {} } // 内含密码哈希，收紧权限
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
PRAGMA synchronous=NORMAL;
PRAGMA foreign_keys=ON;
PRAGMA temp_store=MEMORY;
PRAGMA cache_size=-8000;
`);
db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('zero_trust','consumer','warp_plus')),
  team TEXT NOT NULL DEFAULT '',
  license_key TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  priority INTEGER NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK(is_current IN (0,1)),
  pending_auth INTEGER NOT NULL DEFAULT 0 CHECK(pending_auth IN (0,1)),
  auth_suspect INTEGER NOT NULL DEFAULT 0 CHECK(auth_suspect IN (0,1)),
  retry_at INTEGER,
  retry_rounds INTEGER NOT NULL DEFAULT 0 CHECK(retry_rounds >= 0),
  created_at INTEGER NOT NULL,
  CHECK(type <> 'zero_trust' OR team <> ''),
  CHECK(type = 'warp_plus' OR license_key = '')
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_priority ON accounts(priority);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_current ON accounts(is_current) WHERE is_current = 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_pending ON accounts(pending_auth) WHERE pending_auth = 1;
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY,
  level TEXT NOT NULL CHECK(level IN ('info','warn','error')),
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS probe_buckets (
  bucket_start INTEGER PRIMARY KEY,
  state TEXT NOT NULL CHECK(state IN ('ok','bad','none')),
  ms INTEGER
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS traffic_buckets (
  bucket_start INTEGER NOT NULL,
  ip TEXT NOT NULL,
  down_bytes INTEGER NOT NULL DEFAULT 0 CHECK(down_bytes >= 0),
  up_bytes INTEGER NOT NULL DEFAULT 0 CHECK(up_bytes >= 0),
  PRIMARY KEY(bucket_start, ip)
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS device_aliases (
  ip TEXT PRIMARY KEY,
  name TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS reconnect_events (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS idx_reconnect_at ON reconnect_events(at);
PRAGMA user_version=2;
`);
// 历史桶只保留近 48 小时，查询窗口为近 24 小时。启动清一次 + 每小时定时清，
// 长跑不清理会让表/WAL 无上限增长。
function cleanupOldBuckets() {
  const cutoff = Date.now() - 48 * 3600 * 1000;
  db.query("DELETE FROM probe_buckets WHERE bucket_start < ?").run(cutoff);
  db.query("DELETE FROM traffic_buckets WHERE bucket_start < ?").run(cutoff);
  db.query("DELETE FROM reconnect_events WHERE at < ?").run(cutoff);
}
if (!isHealthcheck) {
  try { cleanupOldBuckets(); } catch {}
  const t = setInterval(() => { try { cleanupOldBuckets(); } catch {} }, 3600 * 1000);
  (t as any).unref?.();
}

const BUCKET_MS = 10 * 60 * 1000;
function bucketStart(t = Date.now()) { return Math.floor(t / BUCKET_MS) * BUCKET_MS; }

// 探活点：每 10 分钟一桶。桶内 bad 粘性保留（失败过就红），
// none（断开）覆盖 ok，ok 覆盖 none（恢复连接后转绿）。
export function recordProbeBucket(state: "ok" | "bad" | "none", ms: number | null = null) {
  try {
  const b = bucketStart();
  const cur = db.query("SELECT state, ms FROM probe_buckets WHERE bucket_start=?").get(b) as any;
  let next = state;
  if (cur?.state === "bad" && state !== "bad") next = "bad";
  const nextMs = next === "ok" ? (ms ?? cur?.ms ?? null) : (cur?.ms ?? null);
  db.query(`INSERT INTO probe_buckets(bucket_start,state,ms) VALUES(?,?,?)
    ON CONFLICT(bucket_start) DO UPDATE SET state=excluded.state, ms=excluded.ms`)
    .run(b, next, nextMs);
  } catch {} // 统计点丢一个无妨，绝不拖垮进程
}
interface ProbeDot { at: number; state: "ok" | "bad" | "none"; ms: number | null }
export function probeDots24h(): ProbeDot[] {
  const last = bucketStart();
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
// 流量只存按设备一张表（代理转发计数）；小时柱/总量由此求和，与按设备逐字节一致。
// 整批事务落库：失败时调用方保留 pending 下轮重试，不会重复计数。
export function addTrafficBatch(perClient: [string, number, number][], t = Date.now()) {
  const b = bucketStart(t);
  const stmt = db.query(`INSERT INTO traffic_buckets(bucket_start,ip,down_bytes,up_bytes) VALUES(?,?,?,?)
    ON CONFLICT(bucket_start,ip) DO UPDATE SET down_bytes=down_bytes+excluded.down_bytes, up_bytes=up_bytes+excluded.up_bytes`);
  db.transaction(() => {
    for (const [ip, down, up] of perClient) {
      if (!ip || (!(down > 0) && !(up > 0))) continue;
      stmt.run(b, ip, Math.max(0, Math.floor(down)), Math.max(0, Math.floor(up)));
    }
  })();
}
// 近 24 小时窗口：整点小时对齐，最后一根为当前小时；小时柱与按设备共用同一窗口
const HOUR_MS = 3600 * 1000;
function trafficWindow() {
  const lastHour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
  return { first: lastHour - 23 * HOUR_MS, end: lastHour + HOUR_MS };
}
export function trafficHourly24h() {
  const { first, end } = trafficWindow();
  const rows = db.query(`SELECT CAST(bucket_start/${HOUR_MS} AS INTEGER)*${HOUR_MS} AS h,
      COALESCE(SUM(down_bytes),0) AS d, COALESCE(SUM(up_bytes),0) AS u
    FROM traffic_buckets WHERE bucket_start>=? AND bucket_start<? GROUP BY h`).all(first, end) as any[];
  const map = new Map(rows.map(r => [r.h, r]));
  return Array.from({ length: 24 }, (_, i) => {
    const at = first + i * HOUR_MS; const r = map.get(at);
    return { at, down: r?.d || 0, up: r?.u || 0 };
  });
}
export function clientTraffic24h() {
  const { first, end } = trafficWindow();
  const rows = db.query(`SELECT ip, COALESCE(SUM(down_bytes),0) AS d, COALESCE(SUM(up_bytes),0) AS u
    FROM traffic_buckets WHERE bucket_start>=? AND bucket_start<? GROUP BY ip`).all(first, end) as any[];
  return new Map(rows.map(r => [r.ip, { down: r.d, up: r.u }]));
}
export function getDeviceAliases(): Map<string, string> {
  const rows = db.query("SELECT ip,name FROM device_aliases").all() as any[];
  return new Map(rows.map(r => [r.ip, r.name]));
}
export function setDeviceAlias(ip: string, name: string) {
  if (!name) { db.query("DELETE FROM device_aliases WHERE ip=?").run(ip); return; }
  db.query(`INSERT INTO device_aliases(ip,name) VALUES(?,?)
    ON CONFLICT(ip) DO UPDATE SET name=excluded.name`).run(ip, name);
}
export function recordReconnect() {
  try { db.query("INSERT INTO reconnect_events(at) VALUES(?)").run(Date.now()); } catch {}
}
export function reconnectStats24h() {
  const now = Date.now();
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
interface LogEntry { id: number; level: string; message: string; created_at: number }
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
  const entry: LogEntry = { id: ++ringSeq, level, message, created_at: Date.now() };
  ring.push(entry);
  if (ring.length > RING_MAX) ring.splice(0, ring.length - RING_MAX);
  if (level === "warn" || level === "error") {
    try {
      const r = db.query("INSERT INTO logs(level,message,created_at) VALUES(?,?,?)").run(level, message, entry.created_at);
      // 每 50 次落库才按 id 范围修剪一次，避免每次失败都全表扫描 DELETE 放大写压力
      if (++logWritesSincePrune >= 50) {
        logWritesSincePrune = 0;
        db.query("DELETE FROM logs WHERE id <= ?").run(Number(r.lastInsertRowid) - 1000);
      }
    } catch {}
  }
  console.log(`[${level}] ${message}`);
}
export function getLogs(limit: number): LogEntry[] {
  return ring.slice(-limit);
}
export function clearLogs() {
  ring.length = 0;
  try { db.query("DELETE FROM logs").run(); } catch {}
}

export interface Account {
  id: number; name: string; type: string; team: string;
  license_key: string; enabled: number; priority: number;
  is_current: number; pending_auth: number; auth_suspect: number;
  retry_at: number | null; retry_rounds: number; created_at: number;
}
export function listAccounts(): Account[] {
  return db.query("SELECT * FROM accounts ORDER BY priority ASC, id ASC").all() as Account[];
}
export function getAccount(id: number): Account | null {
  return (db.query("SELECT * FROM accounts WHERE id=?").get(id) as Account) || null;
}

// ---------- 账号状态（accounts 列，唯一索引保证至多一个当前/待授权） ----------
interface AccountState {
  currentAccountId: number | null;
  pendingAccountId: number | null;
  authSuspectAccountId: number | null;
  retryAccountId: number | null;
  retryAt: number | null;
  retryRounds: number;
}
export function loadAccountState(): AccountState {
  const r = db.query(`SELECT
    MAX(CASE WHEN is_current=1 THEN id END) AS cur,
    MAX(CASE WHEN pending_auth=1 THEN id END) AS pen,
    MAX(CASE WHEN auth_suspect=1 THEN id END) AS sus,
    MAX(CASE WHEN retry_at IS NOT NULL OR retry_rounds>0 THEN id END) AS ret,
    MAX(retry_at) AS retry_at, MAX(retry_rounds) AS retry_rounds FROM accounts`).get() as any;
  return {
    currentAccountId: r.cur ?? null,
    pendingAccountId: r.pen ?? null,
    authSuspectAccountId: r.sus ?? null,
    retryAccountId: r.ret ?? null,
    retryAt: r.retry_at ?? null,
    retryRounds: r.retry_rounds ?? 0,
  };
}
// 唯一标记列（当前/待授权）参数化落库：先清旧标记再设新标记，事务保证至多一个
export function setAccountFlag(col: "is_current" | "pending_auth", id: number | null) {
  db.transaction(() => {
    db.query(`UPDATE accounts SET ${col}=0 WHERE ${col}=1`).run();
    if (id !== null) db.query(`UPDATE accounts SET ${col}=1 WHERE id=?`).run(id);
  })();
}
// 疑似失效标记与切回重试计划整体落库（至多一个账号带标记、一个账号待切回）
export function persistRetryState(s: { authSuspectAccountId: number | null; retryAccountId: number | null; retryAt: number | null; retryRounds: number }) {
  db.transaction(() => {
    db.query("UPDATE accounts SET auth_suspect=0, retry_at=NULL, retry_rounds=0 WHERE auth_suspect=1 OR retry_at IS NOT NULL OR retry_rounds>0").run();
    if (s.retryAccountId !== null)
      db.query("UPDATE accounts SET retry_at=?, retry_rounds=? WHERE id=?").run(s.retryAt, s.retryRounds, s.retryAccountId);
    if (s.authSuspectAccountId !== null)
      db.query("UPDATE accounts SET auth_suspect=1 WHERE id=?").run(s.authSuspectAccountId);
  })();
}
