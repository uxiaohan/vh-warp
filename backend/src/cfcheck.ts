import { getSetting, log, listAccounts } from "./db";
import { decryptSecret } from "./crypto";

// Cloudflare 配置强制检查：用 API Token 读 Zero Trust 设备配置，
// 逐项校验最佳状态，不合格给出后台配置路径提示。

export interface CheckItem {
  key: string; label: string; ok: boolean | null;
  current: string; best: string; hint: string;
}
export interface CfCheckResult {
  configured: boolean;
  checkedAt: string;
  items: CheckItem[];
  error?: string;
}

let cached: CfCheckResult = { configured: false, checkedAt: "", items: [] };

async function cfGet(token: string, path: string): Promise<any> {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data?.errors?.[0]?.message || `HTTP ${res.status}`);
  }
  return data.result;
}

export async function runCfCheck(): Promise<CfCheckResult> {
  const token = await decryptSecret(getSetting("cf_api_token"));
  const accountId = getSetting("cf_account_id");
  if (!token || !accountId) {
    cached = {
      configured: false, checkedAt: new Date().toISOString(), items: [],
      error: "未配置 API Token / Account ID，无法校验后台配置。请在设置中填入 Cloudflare API Token。",
    };
    return cached;
  }
  try {
    const [policy, org] = await Promise.all([
      cfGet(token, `/accounts/${accountId}/devices/policy`),
      cfGet(token, `/accounts/${accountId}/access/organizations`).catch(() => null),
    ]);
    const ztAccount = listAccounts().find(a => a.type === "zero_trust" && a.enabled);
    const exclude: any[] = policy.exclude || [];
    const items: CheckItem[] = [
      {
        key: "tunnel_protocol", label: "隧道协议",
        ok: policy.tunnel_protocol === "masque",
        current: policy.tunnel_protocol || "(未设置)", best: "masque",
        hint: "Zero Trust 后台 → Settings → WARP Client → Device tunnel protocol → 选 MASQUE",
      },
      {
        key: "service_mode", label: "服务模式",
        ok: !policy.service_mode_v2 || policy.service_mode_v2.mode === "warp",
        current: policy.service_mode_v2?.mode || "warp(默认)", best: "warp（全局）",
        hint: "为本节点建专用 Device profile（勿改默认 profile 影响其他设备）→ Service mode 选 Gateway with WARP（全局，禁用 Local proxy）",
      },
      {
        key: "auto_connect", label: "自动连接",
        // auto_connect 是秒数（禁用后自动重连间隔），不是布尔值
        ok: typeof policy.auto_connect === "number" ? policy.auto_connect > 0 && policy.auto_connect <= 300 : null,
        current: policy.auto_connect === undefined ? "(默认)" : `${policy.auto_connect} 秒`,
        best: "1–300 秒",
        hint: "Zero Trust 后台 → Settings → WARP Client → Auto-connect 设为 300 秒以内",
      },
      {
        key: "switch_locked", label: "模式切换锁定",
        ok: null,
        current: String(policy.switch_locked ?? false), best: "按需（锁定防误切）",
        hint: "锁定后用户不能手动切模式，节点场景建议开启：Settings → WARP Client → Lock WARP switch",
      },
      {
        key: "exclude", label: "分流排除 (Split Tunnel)",
        ok: exclude.every((e:any)=>/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|127\.)/.test(e.address||e.host||"")),
        current: exclude.length ? `${exclude.length} 项: ${exclude.slice(0, 5).map((e: any) => e.host || e.address || JSON.stringify(e)).join(", ")}` : "无排除",
        best: "仅排除局域网/Docker 网段（保入站回程），公网全部走隧道",
        hint: "Zero Trust 后台 → Settings → WARP Client → Split Tunnels，检查被排除的域名/IP 是否必要",
      },
      {
        key: "allowed_to_leave", label: "允许退出组织",
        ok: null,
        current: String(policy.allowed_to_leave ?? true), best: "按需",
        hint: "关闭后设备不能自行退出 Zero Trust 组织：Settings → WARP Client → Allow device to leave organization",
      },
      {
        key: "auth_domain", label: "团队域名一致性",
        ok: org && ztAccount ? (org.auth_domain || "").startsWith(ztAccount.team) : null,
        current: org?.auth_domain || "(未知)", best: ztAccount ? `${ztAccount.team}.cloudflareaccess.com` : "(无 Zero Trust 账号)",
        hint: "不一致说明账号里填的团队名有误，请核对账号配置",
      },
    ];
    cached = { configured: true, checkedAt: new Date().toISOString(), items };
    const bad = items.filter(i => i.ok === false);
    log(bad.length ? "warn" : "info",
      bad.length ? `Cloudflare 配置检查: ${bad.length} 项不合格 (${bad.map(i => i.label).join(", ")})`
                 : "Cloudflare 配置检查: 全部最佳状态");
  } catch (e: any) {
    cached = { configured: true, checkedAt: new Date().toISOString(), items: [], error: `检查失败: ${e.message}` };
    log("error", `Cloudflare 配置检查失败: ${e.message}`);
  }
  return cached;
}

export function getCfCheck(): CfCheckResult { return cached; }

export function startCfCheckScheduler() {
  runCfCheck().catch(() => {});
  setInterval(() => runCfCheck().catch(() => {}), 10 * 60 * 1000);
}
