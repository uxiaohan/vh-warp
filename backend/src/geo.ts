import { existsSync, readFileSync } from "node:fs";
import { log } from "./db";

// 出口地展示：Cloudflare trace 的 loc（国家）+ colo（机房）为权威。
// WARP 出口是 Cloudflare anycast 网段，IP 库对这类网段的省市归属只是估算、
// 经常估到别的国家（如把美国出口估成中国江苏南京），只能作参考：
// 与 loc 冲突时不展示库里的省市，避免误导。ISP 固定显示 Cloudflare。
// 离线：ip2region v4 xdb（Apache-2.0，约 11MB，构建时下载嵌入镜像，见 Dockerfile），
//       字段格式 Country|Province|City|ISP|iso-alpha2，查询器按 xdb 格式规范自研。
// 在线兜底：ip-api.com 免费接口（45 次/分钟），仅离线未命中/IPv6 时查，结果缓存。
// DB-IP City Lite mmdb 约 120MB 太大不选；ip2region v6 xdb 约 39MB 亦不嵌入，IPv6 走在线。

export interface IpGeo { country: string; countryCode: string; region: string; city: string; isp: string; source: "offline" | "online" | "" }
export const EMPTY_GEO: IpGeo = { country: "", countryCode: "", region: "", city: "", isp: "", source: "" };

// trace loc 国家代码 -> 中文名（常用表自研，未收录的直接显示代码）
const COUNTRY_NAMES: Record<string, string> = {
  US: "美国", CA: "加拿大", MX: "墨西哥", BR: "巴西", AR: "阿根廷", CL: "智利", CO: "哥伦比亚", PE: "秘鲁",
  GB: "英国", IE: "爱尔兰", FR: "法国", DE: "德国", NL: "荷兰", BE: "比利时", LU: "卢森堡", ES: "西班牙",
  PT: "葡萄牙", IT: "意大利", CH: "瑞士", AT: "奥地利", CZ: "捷克", PL: "波兰", SK: "斯洛伐克", HU: "匈牙利",
  RO: "罗马尼亚", BG: "保加利亚", GR: "希腊", HR: "克罗地亚", RS: "塞尔维亚", SI: "斯洛文尼亚",
  SE: "瑞典", NO: "挪威", DK: "丹麦", FI: "芬兰", IS: "冰岛", EE: "爱沙尼亚", LV: "拉脱维亚", LT: "立陶宛",
  UA: "乌克兰", RU: "俄罗斯", TR: "土耳其",
  JP: "日本", KR: "韩国", CN: "中国", HK: "中国香港", TW: "中国台湾", MO: "中国澳门",
  SG: "新加坡", MY: "马来西亚", TH: "泰国", VN: "越南", PH: "菲律宾", ID: "印度尼西亚",
  IN: "印度", PK: "巴基斯坦", BD: "孟加拉国", LK: "斯里兰卡", NP: "尼泊尔",
  AE: "阿联酋", QA: "卡塔尔", SA: "沙特阿拉伯", IL: "以色列", KW: "科威特", OM: "阿曼", BH: "巴林",
  AU: "澳大利亚", NZ: "新西兰",
  ZA: "南非", NG: "尼日利亚", KE: "肯尼亚", EG: "埃及", MA: "摩洛哥", GH: "加纳", TN: "突尼斯", DZ: "阿尔及利亚",
};

// Cloudflare colo 代码 -> [城市, 国家代码]（常用机房表自研，未收录的显示代码本身）
const COLO_CITIES: Record<string, [string, string]> = {
  // 北美
  LAX: ["洛杉矶", "US"], SJC: ["圣何塞", "US"], SEA: ["西雅图", "US"], PDX: ["波特兰", "US"],
  SLC: ["盐湖城", "US"], DEN: ["丹佛", "US"], PHX: ["凤凰城", "US"], LAS: ["拉斯维加斯", "US"],
  DFW: ["达拉斯", "US"], IAH: ["休斯顿", "US"], AUS: ["奥斯汀", "US"], ORD: ["芝加哥", "US"],
  MSP: ["明尼阿波利斯", "US"], DTW: ["底特律", "US"], ATL: ["亚特兰大", "US"], MIA: ["迈阿密", "US"],
  IAD: ["阿什本", "US"], EWR: ["纽瓦克", "US"], JFK: ["纽约", "US"], LGA: ["纽约", "US"],
  BOS: ["波士顿", "US"], CLT: ["夏洛特", "US"], BNA: ["纳什维尔", "US"], STL: ["圣路易斯", "US"],
  MCI: ["堪萨斯城", "US"], IND: ["印第安纳波利斯", "US"], CMH: ["哥伦布", "US"], PIT: ["匹兹堡", "US"],
  YYZ: ["多伦多", "CA"], YVR: ["温哥华", "CA"], YUL: ["蒙特利尔", "CA"], YYC: ["卡尔加里", "CA"],
  MEX: ["墨西哥城", "MX"], QRO: ["克雷塔罗", "MX"],
  // 南美
  GRU: ["圣保罗", "BR"], GIG: ["里约热内卢", "BR"], FOR: ["福塔雷萨", "BR"], POA: ["阿雷格里港", "BR"],
  SCL: ["圣地亚哥", "CL"], BOG: ["波哥大", "CO"], LIM: ["利马", "PE"], EZE: ["布宜诺斯艾利斯", "AR"],
  UIO: ["基多", "EC"], MVD: ["蒙得维的亚", "UY"], ASU: ["亚松森", "PY"],
  // 欧洲
  LHR: ["伦敦", "GB"], MAN: ["曼彻斯特", "GB"], DUB: ["都柏林", "IE"], CDG: ["巴黎", "FR"],
  FRA: ["法兰克福", "DE"], MUC: ["慕尼黑", "DE"], BER: ["柏林", "DE"], HAM: ["汉堡", "DE"],
  AMS: ["阿姆斯特丹", "NL"], BRU: ["布鲁塞尔", "BE"], LUX: ["卢森堡", "LU"],
  MAD: ["马德里", "ES"], BCN: ["巴塞罗那", "ES"], LIS: ["里斯本", "PT"],
  MXP: ["米兰", "IT"], FCO: ["罗马", "IT"], ZRH: ["苏黎世", "CH"], GVA: ["日内瓦", "CH"],
  VIE: ["维也纳", "AT"], PRG: ["布拉格", "CZ"], WAW: ["华沙", "PL"], BTS: ["布拉迪斯拉发", "SK"],
  BUD: ["布达佩斯", "HU"], OTP: ["布加勒斯特", "RO"], SOF: ["索非亚", "BG"], ATH: ["雅典", "GR"],
  ZAG: ["萨格勒布", "HR"], BEG: ["贝尔格莱德", "RS"], LJU: ["卢布尔雅那", "SI"],
  ARN: ["斯德哥尔摩", "SE"], OSL: ["奥斯陆", "NO"], CPH: ["哥本哈根", "DK"], HEL: ["赫尔辛基", "FI"],
  KEF: ["雷克雅未克", "IS"], TLL: ["塔林", "EE"], RIX: ["里加", "LV"], VNO: ["维尔纽斯", "LT"],
  KBP: ["基辅", "UA"], IST: ["伊斯坦布尔", "TR"],
  // 亚洲
  NRT: ["东京", "JP"], HND: ["东京", "JP"], KIX: ["大阪", "JP"], ICN: ["首尔", "KR"],
  HKG: ["香港", "HK"], TPE: ["台北", "TW"], SIN: ["新加坡", "SG"], KUL: ["吉隆坡", "MY"],
  BKK: ["曼谷", "TH"], SGN: ["胡志明市", "VN"], HAN: ["河内", "VN"], MNL: ["马尼拉", "PH"],
  CGK: ["雅加达", "ID"], DEL: ["德里", "IN"], BOM: ["孟买", "IN"], BLR: ["班加罗尔", "IN"],
  MAA: ["金奈", "IN"], HYD: ["海得拉巴", "IN"], CCU: ["加尔各答", "IN"], AMD: ["艾哈迈达巴德", "IN"],
  CMB: ["科伦坡", "LK"], DAC: ["达卡", "BD"], KHI: ["卡拉奇", "PK"], LHE: ["拉合尔", "PK"],
  DXB: ["迪拜", "AE"], DOH: ["多哈", "QA"], TLV: ["特拉维夫", "IL"], KWI: ["科威特城", "KW"],
  MCT: ["马斯喀特", "OM"], BAH: ["麦纳麦", "BH"], RUH: ["利雅得", "SA"], JED: ["吉达", "SA"],
  // 大洋洲 / 非洲
  SYD: ["悉尼", "AU"], MEL: ["墨尔本", "AU"], BNE: ["布里斯班", "AU"], PER: ["珀斯", "AU"],
  ADL: ["阿德莱德", "AU"], CBR: ["堪培拉", "AU"], AKL: ["奥克兰", "NZ"], WLG: ["惠灵顿", "NZ"],
  JNB: ["约翰内斯堡", "ZA"], CPT: ["开普敦", "ZA"], DUR: ["德班", "ZA"], NBO: ["内罗毕", "KE"],
  LOS: ["拉各斯", "NG"], ACC: ["阿克拉", "GH"], CAI: ["开罗", "EG"], CMN: ["卡萨布兰卡", "MA"],
  TUN: ["突尼斯", "TN"], ALG: ["阿尔及尔", "DZ"], DAR: ["达累斯萨拉姆", "TZ"], ADD: ["亚的斯亚贝巴", "ET"],
};

export interface ExitLocation {
  text: string;          // 权威展示文本，如「美国 · LAX 洛杉矶」
  country: string; countryCode: string;
  colo: string; coloCity: string;
  isp: string;           // trace 权威时固定 Cloudflare
  source: "cloudflare-trace" | "geo-reference" | "";
  geoReference: string;  // IP 库参考归属（与 loc 不冲突时才给，冲突时为空）
  geoConflict: boolean;  // IP 库国家与 trace loc 不一致（anycast 估算不准）
}

export function buildExitLocation(locRaw: string, coloRaw: string, geo: IpGeo): ExitLocation {
  const colo = String(coloRaw || "").trim().toUpperCase();
  const coloInfo = COLO_CITIES[colo];
  // loc 缺失时用 colo 所属国家补齐，仍属 trace 权威信息
  const loc = String(locRaw || "").trim().toUpperCase() || coloInfo?.[1] || "";
  const geoCode = String(geo?.countryCode || "").trim().toUpperCase();
  const geoConflict = !!loc && !!geoCode && loc !== geoCode;
  const geoText = [geo?.country, geo?.region, geo?.city].filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i).join(" · ");
  if (loc || colo) {
    const country = COUNTRY_NAMES[loc] || loc;
    const coloCity = coloInfo?.[0] || "";
    const coloText = colo ? (coloCity ? `${colo} ${coloCity}` : `${colo} 机房`) : "";
    return {
      text: [country, coloText].filter(Boolean).join(" · "),
      country, countryCode: loc, colo, coloCity,
      isp: "Cloudflare", source: "cloudflare-trace",
      // 冲突时库里的省市是 anycast 误估，不给前端展示
      geoReference: geoConflict ? "" : geoText,
      geoConflict,
    };
  }
  // 无 trace 信息（未连通/探活未拿到）时才用 IP 库作参考展示
  return {
    text: geoText, country: geo?.country || "", countryCode: geoCode,
    colo: "", coloCity: "", isp: geo?.isp || "",
    source: geoText ? "geo-reference" : "", geoReference: "", geoConflict: false,
  };
}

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
      const geo: IpGeo = { country: f[0] || "", countryCode: (f[4] || "").toUpperCase(), region: f[1] || "", city: f[2] || "", isp: f[3] || "", source: "offline" };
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
    const r = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?lang=zh-CN&fields=status,country,countryCode,regionName,city,isp`, {
      signal: AbortSignal.timeout(6000), headers: { "user-agent": "vh-warp" },
    });
    const j: any = await r.json().catch(() => null);
    if (j?.status === "success") {
      return { country: j.country || "", countryCode: String(j.countryCode || "").toUpperCase(), region: j.regionName || "", city: j.city || "", isp: j.isp || "", source: "online" };
    }
  } catch (e: any) {
    log("warn", `在线归属地查询失败 ${ip}: ${e?.message || e}`);
  }
  return null;
}

export async function lookupIpGeo(ip: string): Promise<IpGeo> {
  const empty: IpGeo = { ...EMPTY_GEO };
  if (!ip) return empty;
  const hit = cache.get(ip);
  if (hit) return hit;
  const geo = offlineLookup(ip) || (await onlineLookup(ip)) || empty;
  if (geo.source) {
    cache.set(ip, geo);
    if (cache.size > 64) cache.delete(cache.keys().next().value);
    log("info", `出口 IP 库参考归属 ${ip} -> ${[geo.country, geo.region, geo.city, geo.isp].filter(Boolean).join(" · ")}（${geo.source === "offline" ? "离线库" : "在线"}，展示以 trace loc/colo 为准）`);
  }
  return geo;
}
