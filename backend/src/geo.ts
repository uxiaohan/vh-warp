import { existsSync, readFileSync } from "node:fs";
import { log } from "./db";

// 出口 IP 归属地：离线库优先，在线兜底，均长期免费、无需注册 key。
// 离线：ip2region v4 xdb（Apache-2.0，约 11MB，构建时下载嵌入镜像，见 Dockerfile），
//       字段格式 Country|Province|City|ISP|iso-alpha2，查询器按 xdb 格式规范自研。
// 在线兜底：ip-api.com 免费接口（45 次/分钟），仅离线未命中/IPv6 时查，结果缓存。
// DB-IP City Lite mmdb 约 120MB 太大不选；ip2region v6 xdb 约 39MB 亦不嵌入，IPv6 走在线。

export interface IpGeo { country: string; region: string; city: string; isp: string; source: "offline" | "online" | "" }

const XDB_PATHS = [
  process.env.GEOIP_XDB_PATH || "",
  "/app/ip2region_v4.xdb",
  "./ip2region_v4.xdb",
  "../ip2region_v4.xdb",
].filter(Boolean);

let xdb: Buffer | null = null;
let xdbTried = false;
function loadXdb(): Buffer | null {
  if (xdbTried) return xdb;
  xdbTried = true;
  for (const p of XDB_PATHS) {
    try {
      if (existsSync(p)) {
        const buf = readFileSync(p);
        if (buf.length > 256 + 512 * 1024) { xdb = buf; log("info", `离线 IP 库已加载 ${p}（${(buf.length / 1048576).toFixed(1)}MB）`); return xdb; }
      }
    } catch {}
  }
  log("warn", "离线 IP 库未找到，归属地走在线接口兜底");
  return null;
}

// xdb v4：header 256B + vector index 512KiB（256×256×8），segment 14B
// （startIP/endIP u32 LE、dataLen u16、dataPtr u32），IP 数值 = a<<24|b<<16|c<<8|d
function offlineLookup(ip: string): IpGeo | null {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  const buf = loadXdb();
  if (!buf) return null;
  const [a, b] = parts;
  const n = ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
  const idx = 256 + (a * 256 + b) * 8;
  const sp = buf.readUInt32LE(idx), ep = buf.readUInt32LE(idx + 4);
  let lo = 0, hi = Math.floor((ep - sp) / 14) - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, p = sp + mid * 14;
    const sip = buf.readUInt32LE(p), eip = buf.readUInt32LE(p + 4);
    if (n < sip) hi = mid - 1;
    else if (n > eip) lo = mid + 1;
    else {
      const len = buf.readUInt16LE(p + 8), ptr = buf.readUInt32LE(p + 10);
      const raw = buf.subarray(ptr, ptr + len).toString("utf8");
      const f = raw.split("|").map(s => (s === "0" ? "" : s.trim()));
      const geo: IpGeo = { country: f[0] || "", region: f[1] || "", city: f[2] || "", isp: f[3] || "", source: "offline" };
      return geo.country || geo.city ? geo : null;
    }
  }
  return null;
}

const cache = new Map<string, IpGeo>();
let lastOnlineAt = 0;

async function onlineLookup(ip: string): Promise<IpGeo | null> {
  // ip-api 免费限额 45 次/分钟：自限最小间隔 2 秒，IP 不变靠缓存不重复查
  const wait = lastOnlineAt + 2000 - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastOnlineAt = Date.now();
  try {
    const r = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?lang=zh-CN&fields=status,country,regionName,city,isp`, {
      signal: AbortSignal.timeout(6000), headers: { "user-agent": "vh-warp" },
    });
    const j: any = await r.json().catch(() => null);
    if (j?.status === "success") {
      return { country: j.country || "", region: j.regionName || "", city: j.city || "", isp: j.isp || "", source: "online" };
    }
  } catch (e: any) {
    log("warn", `在线归属地查询失败 ${ip}: ${e?.message || e}`);
  }
  return null;
}

export async function lookupIpGeo(ip: string): Promise<IpGeo> {
  const empty: IpGeo = { country: "", region: "", city: "", isp: "", source: "" };
  if (!ip) return empty;
  const hit = cache.get(ip);
  if (hit) return hit;
  const geo = offlineLookup(ip) || (await onlineLookup(ip)) || empty;
  if (geo.source) {
    cache.set(ip, geo);
    if (cache.size > 64) cache.delete(cache.keys().next().value);
    log("info", `出口 IP 归属地 ${ip} -> ${[geo.country, geo.region, geo.city, geo.isp].filter(Boolean).join(" · ")}（${geo.source === "offline" ? "离线库" : "在线"}）`);
  }
  return geo;
}
