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
`);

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
