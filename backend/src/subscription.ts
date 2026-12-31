// 客户端订阅：请求时现生成，节点名随 WARP 出口动态变化。
// 双节点（HTTP / SOCKS5 同端口 Mixed），代理组默认 HTTP；
// 自动分流规则集走 jsDelivr CDN（国内可达，不走 GitHub 直连），局域网直连默认开启。
import { buildExitLocation } from "./exit-location";

export type SubClient = "clash" | "singbox" | "shadowrocket" | "surge";
export const SUB_CLIENTS: SubClient[] = ["clash", "singbox", "shadowrocket", "surge"];
const CLIENT_NAME: Record<SubClient, string> = {
  clash: "Clash Meta", singbox: "sing-box", shadowrocket: "Shadowrocket", surge: "Surge",
};
export const SUB_CONTENT_TYPE: Record<SubClient, string> = {
  clash: "text/yaml; charset=utf-8", singbox: "application/json; charset=utf-8",
  shadowrocket: "text/plain; charset=utf-8", surge: "text/plain; charset=utf-8",
};
export const SUB_FILENAME: Record<SubClient, string> = {
  clash: "vh-warp-clash.yaml", singbox: "vh-warp-sing-box.json",
  shadowrocket: "vh-warp-shadowrocket.conf", surge: "vh-warp-surge.conf",
};

export interface SubOptions {
  ip: string; port: number; mode: "rule" | "global"; ads: boolean;
  connected: boolean; loc: string; colo: string;
  username?: string; password?: string; // 代理认证，空 = 无认证
}
// YAML 双引号字符串转义（JSON 字符串是合法 YAML 双引号标量），防换行/引号注入配置
const yq = (v: string) => JSON.stringify(String(v));
// Surge/Shadowrocket 行格式净化：逗号/等号/换行会破坏字段分隔
const cleanField = (v: string) => String(v).replace(/[,=\r\n]/g, " ").trim();
const cleanHost = (v: string) => String(v).replace(/[\s,=\[\]{}#\r\n]/g, "");
function checkPort(port: number): number {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`订阅端口不合法: ${port}`);
  return port;
}

// 节点名：Vh-Warp · 美国洛杉矶 LAX · HTTP；未连接标注「未连接」
export function nodeNames(o: SubOptions): { http: string; socks: string } {
  let where = "未连接";
  if (o.connected) {
    const l = buildExitLocation(o.loc, o.colo);
    where = l.country
      ? l.country + (l.coloCity || "") + (l.colo ? " " + l.colo : "")
      : (l.colo ? l.colo + " 机房" : "已连接");
  }
  where = cleanField(where);
  return { http: `Vh-Warp · ${where} · HTTP`, socks: `Vh-Warp · ${where} · SOCKS5` };
}

const GROUP = "代理";

function head(client: SubClient, o: SubOptions): string[] {
  return [
    `# Vh-Warp · ${CLIENT_NAME[client]} ${o.mode === "global" ? "全局代理" : "自动分流"}订阅`,
    `# 节点 ${o.ip}:${o.port}（局域网 Mixed：HTTP + SOCKS5 同端口，双节点默认 HTTP）`,
    `# 节点名随 WARP 出口动态更新，刷新订阅即同步`,
    `# 规则集经 jsDelivr CDN（cdn.jsdelivr.net）加速，国内可达`,
  ];
}

function cfgClash(o: SubOptions, n: { http: string; socks: string }): string {
  const global = o.mode === "global", L: string[] = [...head("clash", o), "",
    "mixed-port: 7890", "allow-lan: false", "mode: rule", "log-level: info", "ipv6: true",
    // 不开 external-controller：无必要功能，避免本机进程无密钥读写代理配置
    "geox-url:", "  geoip: https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geoip.metadb",
    "  mmdb: https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geoip.metadb", "", "dns:", "  enable: true", "  listen: 127.0.0.1:1053",
    "  enhanced-mode: fake-ip", "  fake-ip-range: 198.18.0.1/16",
    "  fake-ip-filter: ['*.lan', '*.local']",
    "  default-nameserver: [223.5.5.5, 119.29.29.29]",
    "  nameserver: [https://dns.alidns.com/dns-query, https://doh.pub/dns-query]",
    "  fallback: [https://1.1.1.1/dns-query, https://8.8.8.8/dns-query]",
    "  fallback-filter: { geoip: true, geoip-code: CN }", "",
    "proxies:",
    "  - name: " + yq(n.http), "    type: http", "    server: " + yq(cleanHost(o.ip)), "    port: " + checkPort(o.port),
    ...(o.username ? ["    username: " + yq(o.username), "    password: " + yq(o.password || "")] : []),
    "  - name: " + yq(n.socks), "    type: socks5", "    server: " + yq(cleanHost(o.ip)), "    port: " + checkPort(o.port),
    ...(o.username ? ["    username: " + yq(o.username), "    password: " + yq(o.password || "")] : []), "",
    "proxy-groups:", "  - name: " + yq(GROUP), "    type: select",
    "    proxies: [" + yq(n.http) + ", " + yq(n.socks) + ", DIRECT]", ""];
  if (!global) {
    const base = "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/";
    const prov = (name: string, behavior: string, path: string) => {
      L.push("  " + name + ":", "    type: http", "    behavior: " + behavior, "    format: mrs",
        '    url: "' + base + path + '"', "    path: ./ruleset/" + name + ".mrs", "    interval: 86400");
    };
    L.push("rule-providers:");
    prov("private-ip", "ipcidr", "geoip/private.mrs");
    if (o.ads) prov("category-ads-all", "domain", "geosite/category-ads-all.mrs");
    prov("cn-domain", "domain", "geosite/cn.mrs");
    prov("proxy-domain", "domain", "geosite/geolocation-!cn.mrs");
    prov("cn-ip", "ipcidr", "geoip/cn.mrs");
    L.push("");
  }
  L.push("rules:");
  if (!global) L.push("  - RULE-SET,private-ip,DIRECT,no-resolve");
  L.push("  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
    "  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve", "  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve");
  if (!global) {
    if (o.ads) L.push("  - RULE-SET,category-ads-all,REJECT");
    L.push("  - RULE-SET,cn-domain,DIRECT", "  - RULE-SET,proxy-domain," + GROUP,
      "  - RULE-SET,cn-ip,DIRECT,no-resolve");
  }
  L.push("  - MATCH," + GROUP);
  return L.join("\n") + "\n";
}

function cfgSingbox(o: SubOptions, n: { http: string; socks: string }): string {
  const global = o.mode === "global", rules: any[] = [], sets: any[] = [];
  const set = (tag: string, url: string) =>
    sets.push({ type: "remote", tag, format: "binary", url, download_detour: GROUP, update_interval: "1d" });
  rules.push({ ip_is_private: true, outbound: "direct" });
  if (!global) {
    if (o.ads) {
      set("geosite-category-ads-all", "https://cdn.jsdelivr.net/gh/SagerNet/sing-geosite@rule-set/geosite-category-ads-all.srs");
      rules.push({ rule_set: "geosite-category-ads-all", action: "reject" });
    }
    set("geosite-cn", "https://cdn.jsdelivr.net/gh/SagerNet/sing-geosite@rule-set/geosite-cn.srs");
    set("geosite-geolocation-!cn", "https://cdn.jsdelivr.net/gh/SagerNet/sing-geosite@rule-set/geosite-geolocation-!cn.srs");
    set("geoip-cn", "https://cdn.jsdelivr.net/gh/SagerNet/sing-geoip@rule-set/geoip-cn.srs");
    rules.push({ rule_set: "geosite-cn", outbound: "direct" },
      { rule_set: "geosite-geolocation-!cn", outbound: GROUP },
      { rule_set: "geoip-cn", outbound: "direct" });
  }
  const conf: any = {
    log: { level: "info", timestamp: true },
    dns: {
      servers: [
        { type: "https", tag: "remote", server: "1.1.1.1", detour: GROUP },
        { type: "udp", tag: "local", server: "223.5.5.5", detour: "direct" }],
      rules: global ? [] : [{ rule_set: "geosite-cn", server: "local" }],
      final: "remote", strategy: "prefer_ipv4",
    },
    inbounds: [{ type: "mixed", tag: "mixed-in", listen: "127.0.0.1", listen_port: 2080 }],
    outbounds: [
      { type: "selector", tag: GROUP, outbounds: [n.http, n.socks, "direct"], default: n.http },
      { type: "http", tag: n.http, server: cleanHost(o.ip), server_port: checkPort(o.port),
        ...(o.username ? { username: o.username, password: o.password || "" } : {}) },
      { type: "socks", tag: n.socks, server: cleanHost(o.ip), server_port: checkPort(o.port), version: "5",
        ...(o.username ? { username: o.username, password: o.password || "" } : {}) },
      { type: "direct", tag: "direct" }],
    route: { rules, rule_set: sets, final: GROUP, auto_detect_interface: true, default_domain_resolver: "local" },
    experimental: { cache_file: { enabled: true } },
  };
  if (!sets.length) delete conf.route.rule_set;
  if (!conf.dns.rules.length) delete conf.dns.rules;
  return JSON.stringify(conf, null, 2) + "\n";
}

function cfgSurgeLike(client: SubClient, o: SubOptions, n: { http: string; socks: string }): string {
  const global = o.mode === "global",
    base = "https://cdn.jsdelivr.net/gh/Loyalsoldier/surge-rules@release/", L: string[] = [...head(client, o), "",
      "[General]"];
  if (client === "surge") L.push("loglevel = notify", "ipv6 = true",
    "dns-server = 223.5.5.5, 119.29.29.29, system",
    "skip-proxy = 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local");
  else L.push("bypass-system = true", "ipv6 = true",
    "dns-server = 223.5.5.5, 119.29.29.29",
    "skip-proxy = 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local");
  const authSuffix = o.username ? ", " + cleanField(o.username) + ", " + cleanField(o.password || "") : "";
  L.push("", "[Proxy]",
    n.http + " = http, " + cleanHost(o.ip) + ", " + checkPort(o.port) + authSuffix,
    n.socks + " = socks5, " + cleanHost(o.ip) + ", " + checkPort(o.port) + authSuffix, "",
    "[Proxy Group]", GROUP + " = select, " + n.http + ", " + n.socks + ", DIRECT", "", "[Rule]");
  L.push("RULE-SET," + base + "private.txt,DIRECT");
  if (!global) {
    if (o.ads) L.push("RULE-SET," + base + "reject.txt,REJECT");
    L.push("RULE-SET," + base + "direct.txt,DIRECT",
      "RULE-SET," + base + "proxy.txt," + GROUP,
      "RULE-SET," + base + "cncidr.txt,DIRECT",
      "GEOIP,CN,DIRECT");
  }
  L.push("FINAL," + GROUP + (client === "surge" ? ",dns-failed" : ""), "", "[Host]", "localhost = 127.0.0.1");
  return L.join("\n") + "\n";
}

export function buildSubscription(client: SubClient, o: SubOptions): string {
  const n = nodeNames(o);
  if (client === "clash") return cfgClash(o, n);
  if (client === "singbox") return cfgSingbox(o, n);
  return cfgSurgeLike(client, o, n);
}
