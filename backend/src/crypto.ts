// AES-GCM 加密存储：主密钥为数据卷内随机密钥文件（600 权限），
// 不由管理员密码派生，容器重启未登录前也能做 CF 配置检查。
import { existsSync, readFileSync, writeFileSync, chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const dbPath = process.env.DB_PATH || "/data/vh-warp-v2.db";
const keyPath = process.env.MASTER_KEY_PATH || join(dirname(dbPath), "master.key");

let keyPromise: Promise<CryptoKey> | null = null;
function loadKey(): Promise<CryptoKey> {
  if (keyPromise) return keyPromise;
  keyPromise = (async () => {
    let raw: Buffer;
    if (existsSync(keyPath)) {
      raw = Buffer.from(readFileSync(keyPath, "utf8").trim(), "base64");
      if (raw.length !== 32) {
        // 密钥文件损坏必须显式报错，不能静默让 license/代理密码失效
        console.error(`[error] master.key 损坏：解码后 ${raw.length} 字节（应为 32），加密存储不可用，请从备份恢复 ${keyPath}`);
        throw new Error("master.key 损坏，加密存储不可用");
      }
    } else {
      raw = Buffer.from(crypto.getRandomValues(new Uint8Array(32)));
      mkdirSync(dirname(keyPath), { recursive: true });
      writeFileSync(keyPath, raw.toString("base64"), { mode: 0o600 });
      try { chmodSync(keyPath, 0o600); } catch {}
    }
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  })();
  // 失败不缓存 rejected promise：修好密钥文件后下一次调用可重试
  keyPromise.catch(() => { keyPromise = null; });
  return keyPromise;
}

const PREFIX = "enc:v1:";
// 严格格式才算密文：明文恰以 enc:v1: 开头但不符合 iv:ct 结构时按明文处理，不误判
const ENC_RE = /^enc:v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/;
export function isEncrypted(v: string): boolean { return !!v && ENC_RE.test(v); }

export async function encryptSecret(plain: string): Promise<string> {
  if (!plain) return "";
  if (isEncrypted(plain)) return plain;
  try {
    const key = await loadKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain));
    return PREFIX + Buffer.from(iv).toString("base64") + ":" + Buffer.from(ct).toString("base64");
  } catch (e: any) {
    console.error(`[error] 加密存储失败: ${e?.message || e}`);
    throw new Error("加密存储失败，请检查 master.key");
  }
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
  } catch (e: any) {
    console.error(`[error] 解密失败（master.key 损坏或密文被篡改）: ${e?.message || e}`);
    return "";
  }
}
