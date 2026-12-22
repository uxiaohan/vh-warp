// AES-GCM 加密存储：主密钥为数据卷内随机密钥文件（600 权限），
// 不由管理员密码派生，容器重启未登录前也能做 CF 配置检查。
import { existsSync, readFileSync, writeFileSync, chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const dbPath = process.env.DB_PATH || "/data/warp-node.db";
const keyPath = process.env.MASTER_KEY_PATH || join(dirname(dbPath), "master.key");

let keyPromise: Promise<CryptoKey> | null = null;
function loadKey(): Promise<CryptoKey> {
  if (keyPromise) return keyPromise;
  keyPromise = (async () => {
    let raw: Buffer;
    if (existsSync(keyPath)) {
      raw = Buffer.from(readFileSync(keyPath, "utf8").trim(), "base64");
    } else {
      raw = Buffer.from(crypto.getRandomValues(new Uint8Array(32)));
      mkdirSync(dirname(keyPath), { recursive: true });
      writeFileSync(keyPath, raw.toString("base64"), { mode: 0o600 });
      try { chmodSync(keyPath, 0o600); } catch {}
    }
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  })();
  return keyPromise;
}

const PREFIX = "enc:v1:";
export function isEncrypted(v: string): boolean { return !!v && v.startsWith(PREFIX); }

export async function encryptSecret(plain: string): Promise<string> {
  if (!plain) return "";
  if (isEncrypted(plain)) return plain;
  const key = await loadKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain));
  return PREFIX + Buffer.from(iv).toString("base64") + ":" + Buffer.from(ct).toString("base64");
}

export async function decryptSecret(stored: string): Promise<string> {
  if (!stored) return "";
  if (!isEncrypted(stored)) return stored; // 旧明文兼容，读后由调用方回写加密
  try {
    const [, , ivB64, ctB64] = stored.split(":");
    const key = await loadKey();
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: Buffer.from(ivB64, "base64") }, key, Buffer.from(ctB64, "base64"));
    return new TextDecoder().decode(pt);
  } catch {
    return "";
  }
}
