<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'

/* 图标与预览版一致 */
const IC = {
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.9 4.24A9.5 9.5 0 0 1 12 4c6.5 0 10 8 10 8a13.2 13.2 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 8v5M12 16.5v.5"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 11v6M12 7.5V8"/><circle cx="12" cy="12" r="9.2"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10Z"/><path d="m9 11.5 2 2 4-4.5"/></svg>',
  zap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 4.5 13.5H11L9.5 22 19 9.5h-6.5L13 2Z"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><path d="M2.8 12h18.4M12 2.8c2.6 2.6 3.9 5.7 3.9 9.2s-1.3 6.6-3.9 9.2c-2.6-2.6-3.9-5.7-3.9-9.2s1.3-6.6 3.9-9.2Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
}
const TYPE = {
  zero_trust: { cls: 'zero', label: 'Zero Trust', name: 'Zero Trust 团队', desc: 'Cloudflare One 团队账号', icon: IC.shield },
  consumer: { cls: 'free', label: '普通免费', name: '普通免费账号', desc: '自动注册，零配置', icon: IC.globe },
  warp_plus: { cls: 'plus', label: 'WARP+', name: 'WARP+ 账号', desc: 'License Key 激活', icon: IC.zap },
}
const typeLabel = t => TYPE[t]?.label || t
const typeCls = t => TYPE[t]?.cls || ''

/* Toast：黑胶囊，只报真实结果 */
const toasts = ref([]); let toastId = 0
function toast(msg, sub = '', type = 'success') {
  const id = ++toastId
  const icon = type === 'error' ? IC.x : type === 'warn' ? IC.warn : type === 'info' ? IC.info : IC.check
  toasts.value.push({ id, msg, sub, icon, leaving: false })
  if (toasts.value.length > 3) toasts.value.shift()
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const t = toasts.value.find(x => x.id === id); if (t) t.in = true
  }))
  setTimeout(() => {
    const t = toasts.value.find(x => x.id === id); if (!t) return
    t.leaving = true
    setTimeout(() => { toasts.value = toasts.value.filter(x => x.id !== id) }, 340)
  }, 3400)
}

/* Modal：取消 + 确认（预览结构） */
const modal = ref({ open: false, title: '', desc: '', okText: '确认', danger: false, icon: IC.info, onOk: null })
function confirmModal(opts) {
  modal.value = { open: true, title: opts.title, desc: opts.desc, okText: opts.okText || '确认', danger: !!opts.danger, icon: opts.icon || IC.info, onOk: opts.onOk }
}
function closeModal() { modal.value.open = false; modal.value.onOk = null }
function modalOk() { const cb = modal.value.onOk; closeModal(); if (cb) cb() }

/* 主题 */
const themeMode = ref('auto')
const darkMq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
const effectiveDark = () => themeMode.value === 'dark' || (themeMode.value === 'auto' && !!darkMq?.matches)
const themeIcon = ref(IC.moon)
function applyTheme() {
  if (themeMode.value === 'auto') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', themeMode.value)
  themeIcon.value = effectiveDark() ? IC.sun : IC.moon
}
function toggleTheme() {
  themeMode.value = effectiveDark() ? 'light' : 'dark'; applyTheme()
  toast(themeMode.value === 'dark' ? '已切换深色模式' : '已切换浅色模式', '', 'info')
}

/* 状态 */
const view = ref('loading') // loading | auth | status | accounts | logs | settings
const authMode = ref('login') // login | setup
const password = ref(''), password2 = ref('')
const showPw = ref(false), showPw2 = ref(false), showOld = ref(false), showNew = ref(false)
const status = ref(null), accounts = ref([]), logs = ref([])
const authPorts = ref({ webPort: 61116, proxyPort: 61111 })
const form = ref({ name: '', type: 'zero_trust', team: '', license_key: '' })
const selectOpen = ref(false)
const pendingAuth = ref(null) // { accountId, name, authUrl }
const showCallback = ref(false)
const enrollToken = ref('')
const cbShake = ref(false)
const pwdForm = ref({ oldPassword: '', newPassword: '' })
const logFilter = ref('all'), logQuery = ref(''), logLive = ref(true)
const now = ref(Date.now())
const loading = ref(null) // { key, text } 被点击按钮 loading，其他按钮同步禁用
let loadingCount = 0, loadingStart = 0, timer = null, tickTimer = null
async function withLoading(key, text, fn) {
  if (loadingCount === 0) { loading.value = { key, text }; loadingStart = Date.now() }
  else if (loading.value) { loading.value.key = key; loading.value.text = text }
  loadingCount++
  try { return await fn() }
  finally {
    loadingCount--
    if (loadingCount === 0) {
      const wait = Math.max(0, 300 - (Date.now() - loadingStart))
      if (wait) await new Promise(r => setTimeout(r, wait))
      loading.value = null
    }
  }
}
const isLoading = key => loading.value?.key === key

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !['auth', 'loading'].includes(view.value)) { view.value = 'auth'; authMode.value = 'login' }
  if (!res.ok) throw new Error(data.error || ('请求失败 ' + res.status))
  return data
}
async function checkAuth() {
  try {
    const s = await api('/api/auth/state')
    if (s.webPort) authPorts.value = { webPort: s.webPort, proxyPort: s.proxyPort }
    if (!s.hasPassword) { authMode.value = 'setup'; view.value = 'auth' }
    else if (!s.loggedIn) { authMode.value = 'login'; view.value = 'auth' }
    else { view.value = 'status'; refresh() }
    nextTick(moveSegInd)
  } catch (e) { toast(e.message, '', 'error') }
}
async function submitAuth() {
  if (loading.value) return
  if (authMode.value === 'setup') {
    if (password.value.length < 8) return toast('密码至少 8 位', '请设置更长的管理员密码', 'error')
    if (password.value !== password2.value) return toast('两次输入的密码不一致', '请重新确认密码', 'error')
  } else if (!password.value) return toast('请输入管理员密码', '', 'error')
  return withLoading('auth', authMode.value === 'setup' ? '正在保存…' : '正在登录…', async () => {
    try {
      await api(authMode.value === 'setup' ? '/api/auth/setup' : '/api/auth/login',
        { method: 'POST', body: JSON.stringify({ password: password.value }) })
      const wasSetup = authMode.value === 'setup'
      password.value = ''; password2.value = ''
      view.value = 'status'; await refresh()
      toast(wasSetup ? '管理员密码已设置' : '欢迎回来',
        status.value?.connected ? `隧道已连接 · 出口 ${status.value.exitIp || '—'}` : '隧道未连接')
    } catch (e) { toast(e.message, '', 'error') }
  })
}
function logout() {
  confirmModal({ title: '退出登录？', desc: '退出后需要重新输入管理员密码才能进入管理台，隧道连接不受影响。', okText: '退出', icon: IC.info,
    onOk: async () => {
      try { await api('/api/auth/logout', { method: 'POST' }) } catch {}
      view.value = 'auth'; authMode.value = 'login'; password.value = ''
      nextTick(moveSegInd)
      toast('已退出登录', '', 'info')
    } })
}
async function refresh() {
  try {
    status.value = await api('/api/status')
    accounts.value = await api('/api/accounts')
    if (view.value === 'logs' && logLive.value) logs.value = await api('/api/logs?limit=300')
    const p = accounts.value.find(a => a.pending)
    if (p && !pendingAuth.value) { pendingAuth.value = { accountId: p.id, name: p.name, authUrl: '' }; showCallback.value = true }
    if (!p && pendingAuth.value && status.value.currentAccount?.id === pendingAuth.value.accountId) {
      pendingAuth.value = null; showCallback.value = false
    }
  } catch {}
}
function go(v) {
  view.value = v
  window.scrollTo({ top: 0, behavior: 'smooth' })
  if (v === 'logs') api('/api/logs?limit=300').then(l => { logs.value = l }).catch(() => {})
  refresh()
}
async function act(path, method = 'POST', body, okMsg, okSub = '', loadingText = '处理中…', key = path) {
  if (loading.value) return
  return withLoading(key, loadingText, async () => {
    try {
      const r = await api(path, { method, body: body ? JSON.stringify(body) : undefined })
      await refresh()
      if (r.ok === false) toast(r.error || '操作未成功，查看日志', '', 'error')
      else if (okMsg) toast(okMsg, okSub)
      return r
    } catch (e) { toast(e.message, '', 'error') }
  })
}

/* 连接态（真实数据驱动） */
const conn = computed(() => {
  const k = loading.value?.key || ''
  if (['restart', 'connect', 'callback'].includes(k) || k.startsWith('switch-') || k === 'add') return 'connecting'
  return status.value?.connected ? 'connected' : 'disconnected'
})
const showAllFailed = computed(() => !!status.value?.allFailed && conn.value !== 'connected' && !status.value?.connected)
const proxyAddr = computed(() => `${location.hostname}:${status.value?.proxyPort || authPorts.value.proxyPort}`)
const currentAcc = computed(() => accounts.value.find(a => a.current) || status.value?.currentAccount || null)
const headAccount = computed(() => currentAcc.value ? `${currentAcc.value.name} · ${typeLabel(currentAcc.value.type)}` : '未启用')
const heroBadge = computed(() => currentAcc.value
  ? { cls: typeCls(currentAcc.value.type), text: typeLabel(currentAcc.value.type) }
  : { cls: '', text: '无账号' })

/* 延迟统计：probeHistory 带 ms */
const latencyHist = computed(() => (status.value?.probeHistory || []).slice(-24))
const okMs = computed(() => (status.value?.probeHistory || []).filter(h => h.ok && h.ms != null).map(h => h.ms))
const avgMs = computed(() => okMs.value.length ? Math.round(okMs.value.reduce((a, b) => a + b, 0) / okMs.value.length) : null)
const jitterMs = computed(() => {
  if (okMs.value.length < 2) return null
  let s = 0; for (let i = 1; i < okMs.value.length; i++) s += Math.abs(okMs.value[i] - okMs.value[i - 1])
  return Math.round(s / (okMs.value.length - 1))
})
const lossPct = computed(() => {
  const h = status.value?.probeHistory || []
  return h.length ? Math.round(h.filter(x => !x.ok).length / h.length * 100) : null
})
/* 出口地以 Cloudflare trace loc（国家）+ colo（机房）为权威，如「美国 · LAX 洛杉矶」。
   WARP 出口是 anycast 网段，IP 库省市估算经常估错国家，只作参考、冲突不展示。 */
const geoText = computed(() => status.value?.exitLocation?.text
  || [status.value?.loc, status.value?.colo].filter(Boolean).join(' · '))
const geoIsp = computed(() => status.value?.exitLocation?.isp
  || (status.value?.loc || status.value?.colo ? 'Cloudflare' : ''))
const geoDetail = computed(() => {
  const el = status.value?.exitLocation
  const parts = [geoText.value, geoIsp.value].filter(Boolean)
  if (el?.geoReference && el.geoReference !== geoText.value) parts.push('IP 库参考 ' + el.geoReference)
  if (el?.geoConflict) parts.push('IP 库估算与出口不一致，已忽略')
  return parts.join(' · ')
})
const latencyVal = computed(() => conn.value === 'connected' && status.value?.probeMs ? status.value.probeMs : null)
const spark = computed(() => {
  const pts0 = latencyHist.value.map(h => h.ms).filter(v => v != null)
  if (pts0.length < 2) return { line: '', area: '', cx: 316, cy: 32 }
  const W = 320, H = 64, pad = 6
  let min = Math.min(...pts0), max = Math.max(...pts0)
  if (max - min < 20) { min -= 10; max += 10 }
  const pts = pts0.map((v, i) => [
    (pad + i * (W - pad * 2) / (pts0.length - 1)).toFixed(1),
    (H - 8 - (v - min) / (max - min) * (H - 20)).toFixed(1),
  ])
  const line = pts.map(p => p.join(',')).join(' ')
  return { line, area: `${line} ${W - pad},${H - 2} ${pad},${H - 2}`, cx: pts[pts.length - 1][0], cy: pts[pts.length - 1][1] }
})
const uptimeText = computed(() => {
  if (!status.value?.connected || !status.value?.connectedSince) return '—'
  const s = Math.max(0, Math.floor((now.value - status.value.connectedSince) / 1000))
  const p = n => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`
})
const lastBeat = computed(() => {
  if (!status.value?.lastProbeAt) return '—'
  const t = new Date(status.value.lastProbeAt)
  return Date.now() - t.getTime() < 10000 ? '刚刚' : t.toLocaleTimeString('zh-CN', { hour12: false })
})
function fmtRate(bps) {
  if (bps == null) return { val: '—', unit: '' }
  if (bps >= 1e6) return { val: (bps / 1e6).toFixed(1), unit: 'MB/s' }
  if (bps >= 1e3) return { val: (bps / 1e3).toFixed(1), unit: 'KB/s' }
  return { val: String(Math.round(bps)), unit: 'B/s' }
}
const rateDown = computed(() => fmtRate(status.value?.traffic?.downBps ?? null))
const rateUp = computed(() => fmtRate(status.value?.traffic?.upBps ?? null))
const barWidth = bps => bps == null || bps <= 0 ? '0%' : Math.min(96, Math.max(4, Math.log10(bps + 1) / 8 * 100)) + '%'
const svcText = computed(() => {
  if (!status.value) return '—'
  if (!status.value.available) return '不可用'
  if (status.value.warpSvcPid) return `运行中 · pid ${status.value.warpSvcPid}`
  return status.value.connected ? '运行中' : '已停止'
})

/* 隧道操作（modal 确认 + 按钮 loading + 真实 toast） */
function restartTunnel() {
  confirmModal({ title: '重启隧道？', desc: 'warp-svc 将重启并重新建立连接，期间代理会短暂中断约数秒。', okText: '重启', icon: IC.zap,
    onOk: () => act('/api/warp/restart', 'POST', null, '隧道已重启', 'warp-svc 运行正常', '重启中…', 'restart') })
}
function toggleConn() {
  if (conn.value === 'disconnected') {
    act('/api/warp/connect', 'POST', null, '已重新连接', '', '连接中…', 'connect')
  } else {
    confirmModal({ title: '断开连接？', desc: `断开后局域网内所有经 ${status.value?.proxyPort || 61111} 的代理流量将中断，直到重新连接。`, okText: '断开', danger: true, icon: IC.warn,
      onOk: () => act('/api/warp/disconnect', 'POST', null, '隧道已断开', `代理入口 ${status.value?.proxyPort || 61111} 当前不可用`, '断开中…', 'disconnect') })
  }
}
function copyText(text, name) {
  if (!text) return
  const done = () => toast('已复制' + name, text)
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback)
  else fallback()
  function fallback() {
    const ta = document.createElement('textarea'); ta.value = text
    ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.select()
    try { document.execCommand('copy'); done() } catch { toast('复制失败', '请手动复制：' + text, 'error') }
    ta.remove()
  }
}

/* 账号 */
function teamDomain(team) {
  const t = String(team || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  return t && !t.includes('.') ? t + '.cloudflareaccess.com' : t
}
function accDetail(a) {
  if (a.type === 'zero_trust') return teamDomain(a.team) || '—'
  if (a.type === 'warp_plus') return a.license_key ? 'License ••••-••••-••••' : 'License 未填写'
  return 'WARP Free · 自动注册'
}
function accMeta(a) {
  if (a.pending) return '待授权 · 完成浏览器授权后自动切换'
  if (a.type === 'zero_trust') {
    if (a.current && status.value?.connected) return '设备已注册 · MASQUE · 全局模式'
    if (a.current) return '设备已注册 · 隧道未连通'
    return '未启用 · 切换后自动检测连通与协议'
  }
  if (a.type === 'warp_plus') return a.current ? 'WARP+ 账号 · 使用中' : 'License 已保存 · 切换后激活'
  return '无需凭据 · 适合临时备用'
}
function teamSummary(a) {
  const items = a.teamCheck?.items || []
  if (!items.length) return '—'
  return items.map(i => `${i.label}：${i.current}`).join(' · ')
}
function teamHints(a) {
  return (a.teamCheck?.items || []).filter(i => i.ok === false && i.hint).map(i => i.hint)
}
const addBadge = computed(() => TYPE[form.value.type])
const addSub = computed(() => form.value.type === 'zero_trust'
  ? '点添加直接打开 Cloudflare 授权链接'
  : form.value.type === 'warp_plus' ? '填 License Key，添加后自动切换' : '自动注册，添加后自动切换')
const addNote = computed(() => form.value.type === 'zero_trust'
  ? '点添加会直接在新标签页打开 Cloudflare 授权链接，授权后把回调链接粘贴回本页即可。'
  : '添加成功后默认自动切换到这个账号，隧道随之重连。')
function pickType(t) { form.value.type = t; selectOpen.value = false } // 切类型不弹 toast
function selectKeydown(e) {
  const opts = [...e.currentTarget.parentElement.querySelectorAll('.select-opt')]
  const i = opts.indexOf(e.currentTarget)
  if (e.key === 'ArrowDown') { e.preventDefault(); (opts[i + 1] || opts[0])?.focus() }
  if (e.key === 'ArrowUp') { e.preventDefault(); (opts[i - 1] || opts[opts.length - 1])?.focus() }
  if (e.key === 'Escape') selectOpen.value = false
}

/* 添加账号：内嵌表单，ZT 直跳授权，添加后默认切换 */
async function addAccount() {
  if (loading.value) return
  if (form.value.type === 'zero_trust' && !form.value.team.trim())
    return toast('请填写团队名', '例如 your-team 或 your-team.cloudflareaccess.com', 'error')
  if (form.value.type === 'warp_plus' && form.value.license_key.replace(/-/g, '').trim().length < 12)
    return toast('License Key 不完整', '请粘贴完整的 WARP+ 密钥', 'error')
  // 同步打开空白标签，避免弹窗拦截；拿到授权链接后跳转
  const tab = form.value.type === 'zero_trust' ? window.open('about:blank', '_blank') : null
  return withLoading('add', '添加中…', async () => {
    try {
      const r = await api('/api/accounts', { method: 'POST', body: JSON.stringify(form.value) })
      const name = form.value.name.trim() ||
        (form.value.type === 'zero_trust' ? `${form.value.team.trim().replace(/\.cloudflareaccess\.com$/i, '')} · Zero Trust`
          : form.value.type === 'warp_plus' ? 'WARP+ 账号' : '普通免费账号')
      if (r.needsAuth) {
        pendingAuth.value = { accountId: r.id, name, authUrl: r.authUrl || '' }
        showCallback.value = true
        if (tab && r.authUrl) tab.location.href = r.authUrl; else if (tab) tab.close()
        toast('已打开 Cloudflare 授权链接', '在新标签页登录确认，完成后把回调链接粘贴回来', 'info')
      } else {
        if (tab) tab.close()
        form.value = { name: '', type: form.value.type, team: '', license_key: '' }
        toast(r.switched ? `已添加并切换到 ${name}` : (r.error || `已添加 ${name}，隧道未连通`),
          r.switched ? `${typeLabel(form.value.type)} · 隧道重连完成` : '', r.switched ? 'success' : 'error')
      }
      await refresh()
    } catch (e) { if (tab) tab.close(); toast(e.message, '', 'error') }
  })
}
async function switchTo(a) {
  if (loading.value) return
  const tab = a.type === 'zero_trust' ? window.open('about:blank', '_blank') : null
  return withLoading('switch-' + a.id, '切换中…', async () => {
    try {
      const r = await api(`/api/accounts/${a.id}/switch`, { method: 'POST' })
      if (r.needsAuth) {
        pendingAuth.value = { accountId: a.id, name: a.name, authUrl: r.authUrl || '' }
        showCallback.value = true
        form.value = { name: a.name, type: 'zero_trust', team: a.team || '', license_key: '' }
        if (tab && r.authUrl) tab.location.href = r.authUrl; else if (tab) tab.close()
        toast('已打开 Cloudflare 授权链接', '在新标签页登录确认，完成后把回调链接粘贴回来', 'info')
      } else {
        if (tab) tab.close()
        toast(r.ok ? `已切换到 ${a.name}` : (r.error || '切换未成功，已回滚'),
          r.ok ? `${typeLabel(a.type)} · 隧道重连完成` : '', r.ok ? 'success' : 'error')
      }
      await refresh()
    } catch (e) { if (tab) tab.close(); toast(e.message, '', 'error') }
  })
}
function switchConfirm(a) {
  confirmModal({ title: `切换到「${a.name}」？`, desc: `隧道将断开并以该账号重新连接，代理地址 ${status.value?.proxyPort || 61111} 不变。`, okText: '切换并重连', icon: TYPE[a.type]?.icon || IC.info,
    onOk: () => switchTo(a) })
}
function deleteConfirm(a) {
  confirmModal({ title: `删除「${a.name}」？`,
    desc: a.current ? '这是当前使用中的账号，删除后隧道将断开，需要切换到其他账号才能恢复。' : '删除后该账号的凭据将从本地移除，此操作不可撤销。',
    okText: '删除', danger: true, icon: IC.trash,
    onOk: () => act('/api/accounts/' + a.id, 'DELETE', null, `已删除 ${a.name}`, '', '删除中…', 'delete-' + a.id) })
}
async function submitCallback() {
  const v = enrollToken.value.trim()
  if (!v.startsWith('com.cloudflare.warp://') || v.length < 32) {
    cbShake.value = false; nextTick(() => { cbShake.value = true })
    return toast('回调链接不正确', '请粘贴整条 com.cloudflare.warp:// 开头的链接，别漏参数', 'error')
  }
  if (loading.value) return
  return withLoading('callback', '提交中…', async () => {
    try {
      const r = await api('/api/warp/registration-token', { method: 'POST', body: JSON.stringify({ tokenUrl: v }) })
      await refresh()
      if (r.ok) {
        toast(`已切换到 ${pendingAuth.value?.name || '新账号'}`, 'Zero Trust 授权完成 · 隧道已连通')
        enrollToken.value = ''; pendingAuth.value = null; showCallback.value = false
        form.value = { name: '', type: form.value.type, team: '', license_key: '' }
      } else toast('授权提交未成功', '回调链接可能已过期，重新打开授权链接获取新的', 'error')
    } catch (e) { toast(e.message, '', 'error') }
  })
}
function cbLater() {
  showCallback.value = false
  toast('账号已保存为「待授权」', '随时在列表点「打开授权链接」继续', 'info')
}
async function move(acc, dir) {
  const list = [...accounts.value]
  const i = list.findIndex(a => a.id === acc.id), j = i + dir
  if (j < 0 || j >= list.length) return
  try {
    await api(`/api/accounts/${list[i].id}`, { method: 'PUT', body: JSON.stringify({ priority: j }) })
    await api(`/api/accounts/${list[j].id}`, { method: 'PUT', body: JSON.stringify({ priority: i }) })
    refresh()
  } catch (e) { toast(e.message, '', 'error') }
}
async function toggleEnabled(a, v) {
  try { await api('/api/accounts/' + a.id, { method: 'PUT', body: JSON.stringify({ enabled: v }) }); refresh() }
  catch (e) { toast(e.message, '', 'error') }
}
async function recheckTeam(a) {
  if (loading.value) return
  return withLoading('recheck-' + a.id, '检测中…', async () => {
    try {
      a.teamCheck = await api(`/api/accounts/${a.id}/team-check`, { method: 'POST' })
      toast(a.teamCheck.ok ? `${a.name} · Team 检测正常` : `${a.name} · Team 检测异常`,
        teamHints(a)[0] || teamSummary(a), a.teamCheck.ok ? 'success' : 'warn')
    } catch (e) { toast(e.message, '', 'error') }
  })
}

/* 日志 */
const filteredLogs = computed(() => logs.value.filter(l =>
  (logFilter.value === 'all' || l.level === logFilter.value) &&
  (!logQuery.value || l.message.toLowerCase().includes(logQuery.value.toLowerCase()))))
function logParts(msg) {
  return String(msg).split(/(https?:\/\/[^\s]+)/g).filter(Boolean)
    .map(s => ({ text: s, link: /^https?:\/\//.test(s) }))
}
const logTime = l => new Date(l.created_at).toLocaleTimeString('zh-CN', { hour12: false })
function toggleLive() {
  logLive.value = !logLive.value
  toast(logLive.value ? '实时日志已开启' : '实时日志已暂停', '', 'info')
  if (logLive.value) api('/api/logs?limit=300').then(l => { logs.value = l }).catch(() => {})
}
function exportLogs() {
  const text = logs.value.map(l => `${logTime(l)} [${l.level}] ${l.message}`).join('\n')
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'vh-warp.log'; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  toast('日志已导出', `vh-warp.log · ${logs.value.length} 行`)
}
function clearLogsConfirm() {
  confirmModal({ title: '清空日志？', desc: '当前展示的日志将被清空，不影响隧道运行。', okText: '清空', danger: true, icon: IC.trash,
    onOk: async () => {
      try { await api('/api/logs/clear', { method: 'POST' }); logs.value = []; toast('日志已清空', '', 'info') }
      catch (e) { toast(e.message, '', 'error') }
    } })
}

/* 设置：只改密码 */
async function changePwd() {
  if (loading.value) return
  if (!pwdForm.value.oldPassword) return toast('请输入当前密码', '', 'error')
  if (pwdForm.value.newPassword.length < 8) return toast('新密码至少 8 位', '', 'error')
  return withLoading('changepwd', '修改中…', async () => {
    try {
      await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwdForm.value) })
      pwdForm.value = { oldPassword: '', newPassword: '' }
      toast('管理员密码已修改', '下次登录请使用新密码')
    } catch (e) { toast(e.message, '', 'error') }
  })
}

/* segmented 指示器 */
const segInd = ref(null), segRoot = ref(null)
function moveSegInd() {
  const root = segRoot.value, ind = segInd.value
  if (!root || !ind) return
  const btn = root.querySelector('button.active') || root.querySelector('button')
  if (!btn) return
  ind.style.left = btn.offsetLeft + 'px'
  ind.style.width = btn.offsetWidth + 'px'
}
function setAuthMode(m) { authMode.value = m; nextTick(moveSegInd) }

/* Dock 放大 */
function dockMove(e) {
  e.currentTarget.querySelectorAll('.dock-btn svg').forEach(ic => {
    const r = ic.getBoundingClientRect(), cx = r.left + r.width / 2
    const d = Math.abs(e.clientX - cx), s = Math.max(1, 1.45 - d / 130)
    ic.style.transform = `scale(${s.toFixed(3)}) translateY(${(-(s - 1) * 7).toFixed(1)}px)`
  })
}
function dockLeave(e) {
  e.currentTarget.querySelectorAll('.dock-btn svg').forEach(ic => { ic.style.transform = '' })
}

function onDocClick(e) {
  const sel = document.getElementById('add-type-select')
  if (sel && !sel.contains(e.target)) selectOpen.value = false
}
function onKey(e) { if (e.key === 'Escape') { closeModal(); selectOpen.value = false } }

onMounted(() => {
  applyTheme()
  darkMq?.addEventListener?.('change', applyTheme)
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKey)
  window.addEventListener('resize', moveSegInd)
  checkAuth()
  timer = setInterval(() => { if (!['auth', 'loading'].includes(view.value)) refresh() }, 5000)
  tickTimer = setInterval(() => { now.value = Date.now() }, 1000)
})
onUnmounted(() => {
  clearInterval(timer); clearInterval(tickTimer)
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', moveSegInd)
})
</script>

<template>
  <!-- ============ AUTH ============ -->
  <section v-if="view === 'loading' || view === 'auth'" id="auth">
    <div class="card auth-card">
      <div class="logo-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 5c3 6 6 9 9 14 3-5 6-8 9-14"/><path d="M7.5 5c1.6 3.4 3 5.6 4.5 8 1.5-2.4 2.9-4.6 4.5-8" opacity=".45"/></svg>
      </div>
      <h1>Vh-Warp 管理台</h1>
      <p class="sub">{{ view === 'loading' ? '加载中…' : authMode === 'setup' ? '首次访问，请设置管理员密码后进入管理台。' : '登录后管理你的 WARP 局域网代理节点。' }}</p>

      <div class="segmented" ref="segRoot" role="tablist" aria-label="登录方式">
        <span class="seg-ind" ref="segInd"></span>
        <button type="button" :class="{ active: authMode === 'login' }" @click="setAuthMode('login')">登录</button>
        <button type="button" :class="{ active: authMode === 'setup' }" @click="setAuthMode('setup')">首次设密</button>
      </div>

      <form class="auth-form" :key="authMode" @submit.prevent="submitAuth">
        <div class="field">
          <label for="auth-pw">{{ authMode === 'setup' ? '设置管理员密码' : '管理员密码' }}</label>
          <div class="input-wrap">
            <input class="input has-eye" id="auth-pw" v-model="password" :type="showPw ? 'text' : 'password'"
                   :placeholder="authMode === 'setup' ? '设置密码（至少 8 位）' : '输入密码'"
                   :autocomplete="authMode === 'setup' ? 'new-password' : 'current-password'">
            <button type="button" class="eye" aria-label="显示或隐藏密码" v-html="showPw ? IC.eyeOff : IC.eye" @click="showPw = !showPw"></button>
          </div>
        </div>
        <div class="field" v-if="authMode === 'setup'">
          <label for="auth-pw2">再次输入密码</label>
          <div class="input-wrap">
            <input class="input has-eye" id="auth-pw2" v-model="password2" :type="showPw2 ? 'text' : 'password'"
                   placeholder="确认密码（至少 8 位）" autocomplete="new-password">
            <button type="button" class="eye" aria-label="显示或隐藏密码" v-html="showPw2 ? IC.eyeOff : IC.eye" @click="showPw2 = !showPw2"></button>
          </div>
          <span class="hint">密码至少 8 位，设置后用于登录管理台。</span>
        </div>
        <button type="submit" class="btn btn-primary" :disabled="!!loading">
          <span v-if="isLoading('auth')" class="spinner"></span>
          <span>{{ isLoading('auth') ? loading.text : authMode === 'setup' ? '设置密码并进入' : '进入管理台' }}</span>
          <svg v-if="!isLoading('auth')" class="arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </button>
      </form>
    </div>
    <div class="auth-foot">
      <span class="pill"><span class="dot" style="background:var(--ok)"></span>Web <span class="mono">{{ authPorts.webPort }}</span></span>
      <span class="pill">代理 <span class="mono">{{ authPorts.proxyPort }}</span> · SOCKS5 + HTTP</span>
    </div>
    <p class="foot"><a href="https://github.com/uxiaohan/vh-warp" target="_blank" rel="noopener noreferrer">github.com/uxiaohan/vh-warp</a> · vh-warp</p>
  </section>

  <!-- ============ APP ============ -->
  <div v-else id="app" class="on">
    <header class="topbar">
      <div class="topbar-in">
        <div class="brand">
          <div class="logo-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 5c3 6 6 9 9 14 3-5 6-8 9-14"/><path d="M7.5 5c1.6 3.4 3 5.6 4.5 8 1.5-2.4 2.9-4.6 4.5-8" opacity=".45"/></svg>
          </div>
          <div><b>Vh-Warp 管理台</b><span>Cloudflare WARP 局域网代理节点</span></div>
        </div>
        <div class="top-actions">
          <span class="pill" :class="conn === 'connected' ? 'ok' : conn === 'connecting' ? 'warn' : 'bad'">
            <span class="dot"></span><span>{{ conn === 'connected' ? '已连接' : conn === 'connecting' ? '连接中' : '未连接' }}</span>
          </span>
          <button class="icon-btn" aria-label="切换深浅色" v-html="themeIcon" @click="toggleTheme"></button>
          <button class="icon-btn" aria-label="退出登录" @click="logout">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>
          </button>
        </div>
      </div>
    </header>

    <main class="wrap">
      <!-- ===== 状态 ===== -->
      <section class="page" :class="{ active: view === 'status' }" id="page-status">
        <div class="page-head">
          <p class="eyebrow">Status</p>
          <h2>{{ conn === 'connected' ? '隧道运行中，一切正常。' : conn === 'connecting' ? '正在建立隧道…' : '隧道未连接。' }}</h2>
          <p>当前账号 <b>{{ headAccount }}</b>，局域网设备把代理指向 <b class="mono">{{ proxyAddr }}</b> 即可走 WARP 出口。</p>
        </div>

        <div v-if="showAllFailed" class="callout warn" style="margin-bottom:14px">
          <span v-html="IC.warn"></span><span><b>全部账号探活失败</b>，容灾重试中，详见日志。</span>
        </div>

        <div class="card hero">
          <div class="hero-grid">
            <div>
              <div class="hero-status">
                <span class="pill" :class="conn === 'connected' ? 'ok' : conn === 'connecting' ? 'warn' : 'bad'">
                  <span class="dot"></span><span>{{ conn === 'connected' ? 'WARP 已连接' : conn === 'connecting' ? '正在连接…' : '未连接' }}</span>
                </span>
                <span class="badge" :class="heroBadge.cls">{{ heroBadge.text }}</span>
                <span class="pill mono hide-m">colo · {{ status?.colo || '—' }}</span>
              </div>
              <h3>{{ conn === 'connected' ? '已连接' : conn === 'connecting' ? '连接中…' : '已断开' }}</h3>
              <p class="hero-sub" v-if="conn === 'connected' && geoText">出口位于 <b>{{ geoText }}</b>{{ geoIsp ? ' · ' + geoIsp : '' }}，经 Cloudflare 边缘网络转发，真实 IP 已隐藏。</p>
              <p class="hero-sub" v-else-if="conn === 'connected' && (status?.loc || status?.colo)">出口位于 <b>{{ [status?.loc, status?.colo].filter(Boolean).join(' · ') }}</b>，经 Cloudflare 边缘网络转发，真实 IP 已隐藏。</p>
              <p class="hero-sub" v-else-if="conn === 'connected'">经 Cloudflare 边缘网络转发，真实 IP 已隐藏。</p>
              <p class="hero-sub" v-else-if="conn === 'connecting'">正在与 Cloudflare 边缘节点建立 MASQUE 隧道，请稍候。</p>
              <p class="hero-sub" v-else>隧道已断开，局域网代理当前不可用。点击「重新连接」恢复。</p>
              <div class="hero-actions">
                <button class="btn btn-primary" :disabled="!!loading" @click="restartTunnel">
                  <span v-if="isLoading('restart')" class="spinner"></span>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>
                  {{ isLoading('restart') ? loading.text : '重启隧道' }}
                </button>
                <button class="btn btn-ghost" :disabled="!!loading" @click="go('accounts')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 3 4 4-4 4M21 7H8M7 21l-4-4 4-4M3 17h13"/></svg>
                  切换账号
                </button>
                <button class="btn btn-danger" :disabled="!!loading" @click="toggleConn">
                  <span v-if="isLoading('disconnect') || isLoading('connect')" class="spinner"></span>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>
                  <span>{{ isLoading('disconnect') || isLoading('connect') ? loading.text : conn === 'disconnected' ? '重新连接' : '断开连接' }}</span>
                </button>
              </div>
            </div>
            <div class="latency-box">
              <p class="eyebrow">延迟 · Latency</p>
              <div class="latency-num"><span>{{ latencyVal ?? '—' }}</span><small v-if="latencyVal != null"> ms</small></div>
              <svg id="spark" viewBox="0 0 320 64" preserveAspectRatio="none" aria-hidden="true">
                <polygon v-if="spark.line" class="area" :points="spark.area"></polygon>
                <polyline v-if="spark.line" :points="spark.line"></polyline>
                <circle v-if="spark.line" r="3.5" :cx="spark.cx" :cy="spark.cy"></circle>
              </svg>
              <p style="font-size:12.5px;color:var(--ink3)">近 24 次心跳探测 · 每 30 秒探活</p>
            </div>
          </div>
        </div>

        <div class="stat-grid">
          <button type="button" class="card hoverable stat expand" @click="copyText(status?.exitIp, '出口 IP')">
            <span class="s-top"><span class="eyebrow">出口 IP</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
            <span class="s-val mono" style="display:block">{{ status?.exitIp || '—' }}</span>
            <span class="s-sub" style="display:block">{{ status?.exitIp ? (geoText || geoIsp || 'Cloudflare, Inc.') + ' · 点击复制' : '隧道未连接' }}</span>
            <span class="more"><span><span class="more-in" style="display:block">{{ geoDetail || '出口地查询中' }} · warp={{ status?.warpValue || '—' }} · gateway={{ status?.gateway || '—' }}</span></span></span>
          </button>
          <button type="button" class="card hoverable stat expand">
            <span class="s-top"><span class="eyebrow">平均延迟</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></span>
            <span class="s-val" style="display:block">{{ avgMs != null ? avgMs + ' ms' : '—' }}</span>
            <span class="s-sub" style="display:block">抖动 {{ jitterMs != null ? '±' + jitterMs + ' ms' : '—' }} · 丢包 {{ lossPct != null ? lossPct + '%' : '—' }}</span>
            <span class="more"><span><span class="more-in" style="display:block">心跳探测目标 1.1.1.1，连续失败 3 次触发自动恢复。</span></span></span>
          </button>
          <button type="button" class="card hoverable stat expand">
            <span class="s-top"><span class="eyebrow">运行时长</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
            <span class="s-val mono" style="display:block">{{ uptimeText }}</span>
            <span class="s-sub" style="display:block">自上次隧道建立起</span>
            <span class="more"><span><span class="more-in" style="display:block">期间自动恢复 {{ status?.autoRecoveries ?? 0 }} 次 · 最近心跳 <span class="mono">{{ lastBeat }}</span></span></span></span>
          </button>
          <button type="button" class="card hoverable stat expand" @click="copyText(proxyAddr, '代理地址')">
            <span class="s-top"><span class="eyebrow">代理入口</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
            <span class="s-val mono" style="display:block">{{ status?.proxyPort || authPorts.proxyPort }}</span>
            <span class="s-sub" style="display:block">Mixed SOCKS5 + HTTP · 点击复制</span>
            <span class="more"><span><span class="more-in" style="display:block">单端口自动识别协议，手机 / 电脑 / 路由器均可接入。</span></span></span>
          </button>
        </div>

        <div class="two-col">
          <div class="card panel">
            <div class="panel-head"><div><h4>实时流量</h4><p>经隧道的上下行速率</p></div><span class="pill ok"><span class="dot"></span>Live</span></div>
            <div class="rate-row">
              <div class="rate-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M6 11l6 6 6-6M4 21h16"/></svg></div>
              <div class="r-main"><div class="r-name">下行 Download</div>
                <div class="r-val"><span>{{ rateDown.val }}</span> <small v-if="rateDown.unit" style="font-size:13px;color:var(--ink3)">{{ rateDown.unit }}</small></div>
                <div class="rate-bar"><i :style="{ width: barWidth(status?.traffic?.downBps) }"></i></div></div>
            </div>
            <div class="rate-row">
              <div class="rate-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M6 7l6-6 6 6M4 21h16"/></svg></div>
              <div class="r-main"><div class="r-name">上行 Upload</div>
                <div class="r-val"><span>{{ rateUp.val }}</span> <small v-if="rateUp.unit" style="font-size:13px;color:var(--ink3)">{{ rateUp.unit }}</small></div>
                <div class="rate-bar"><i :style="{ width: barWidth(status?.traffic?.upBps) }"></i></div></div>
            </div>
          </div>
          <div class="card panel">
            <div class="panel-head"><div><h4>节点信息</h4><p>容器与隧道进程</p></div></div>
            <div class="kv"><span>Web 管理台</span><b class="mono">{{ status?.webPort || authPorts.webPort }}</b></div>
            <div class="kv"><span>代理端口</span><b class="mono">{{ status?.proxyPort || authPorts.proxyPort }} · Mixed</b></div>
            <div class="kv"><span>warp-svc</span><b class="mono">{{ svcText }}</b></div>
            <div class="kv"><span>隧道协议</span><b>MASQUE / HTTP3</b></div>
            <div class="kv"><span>架构</span><b class="mono">{{ status?.arch || '—' }}</b></div>
          </div>
        </div>
      </section>

      <!-- ===== 账号 ===== -->
      <section class="page" :class="{ active: view === 'accounts' }" id="page-accounts">
        <div class="page-head">
          <p class="eyebrow">Accounts</p>
          <h2>多账号，随时切换。</h2>
          <p>共 <b>{{ accounts.length }}</b> 个账号。添加成功后自动切换到新账号，隧道随之重连，局域网代理地址不变。</p>
        </div>
        <div class="acc-layout">
          <div class="card add-card">
            <div class="panel-head">
              <div><h4>添加账号</h4><p>{{ addSub }}</p></div>
              <span class="badge" :class="addBadge.cls">{{ addBadge.label }}</span>
            </div>
            <form class="add-form" @submit.prevent="addAccount">
              <div class="field">
                <label id="add-type-label">账号类型</label>
                <div class="select" id="add-type-select" :class="{ open: selectOpen }">
                  <button type="button" class="select-btn" aria-haspopup="listbox" :aria-expanded="selectOpen" aria-labelledby="add-type-label"
                          @click.stop="selectOpen = !selectOpen">
                    <span class="sel-main"><span class="badge" :class="addBadge.cls">{{ addBadge.label }}</span><span>{{ addBadge.name }}</span></span>
                    <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                  <div class="select-menu" role="listbox">
                    <button v-for="(o, k) in TYPE" :key="k" type="button" class="select-opt"
                            :class="{ selected: form.type === k }" role="option" :aria-selected="form.type === k"
                            @click="pickType(k)" @keydown="selectKeydown">
                      <span class="opt-text">
                        <span class="opt-name">{{ o.name }}<span class="badge" :class="o.cls">{{ o.label }}</span></span>
                        <span class="opt-desc">{{ o.desc }}</span>
                      </span>
                      <span class="check" v-html="IC.check"></span>
                    </button>
                  </div>
                </div>
              </div>
              <div class="dyn-fields swap" :key="form.type">
                <div class="field" v-if="form.type === 'zero_trust'">
                  <label for="add-team">团队名 / 团队域名</label>
                  <input class="input mono" id="add-team" v-model="form.team" placeholder="your-team 或 your-team.cloudflareaccess.com">
                  <span class="hint">只填团队名也可以，在 Zero Trust 后台 Settings 可查看团队域名。</span>
                </div>
                <div class="field" v-else-if="form.type === 'warp_plus'">
                  <label for="add-license">License Key</label>
                  <input class="input mono" id="add-license" v-model="form.license_key" placeholder="xxxx-xxxx-xxxx-xxxx">
                  <span class="hint">在 1.1.1.1 App 的账户页查看密钥。</span>
                </div>
                <div class="field" v-else>
                  <label>注册方式</label>
                  <div class="pill ok" style="align-self:flex-start"><span class="dot"></span>自动注册，无需填写凭据</div>
                  <span class="hint">点添加即自动注册并切换过去。</span>
                </div>
              </div>
              <div class="field">
                <label for="add-name">账号名称 <span style="color:var(--ink3);font-weight:400">（可选，留空自动命名）</span></label>
                <input class="input" id="add-name" v-model="form.name" placeholder="例如：公司团队 / 备用免费号">
              </div>
              <button type="submit" class="btn btn-primary add-submit" :disabled="!!loading">
                <span v-if="isLoading('add')" class="spinner"></span>
                <span>{{ isLoading('add') ? loading.text : form.type === 'zero_trust' ? '添加并打开授权链接' : '添加并切换到此账号' }}</span>
                <svg v-if="!isLoading('add') && form.type === 'zero_trust'" class="arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>
                <svg v-else-if="!isLoading('add')" class="arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
              </button>
              <p class="add-note">{{ addNote }}</p>
            </form>

            <div class="callback-box" v-if="pendingAuth && showCallback">
              <h4>完成授权<span class="pill warn" style="height:22px;font-size:11px"><span class="dot"></span>待授权</span></h4>
              <p class="cb-desc">在新标签页登录 Cloudflare 并确认授权；授权后浏览器会跳转到 <span class="mono">com.cloudflare.warp://…</span>，把<b>整条链接复制</b>粘贴到下方提交，提交后自动切换到 <b>{{ pendingAuth.name }}</b>。</p>
              <div class="link-card" v-if="pendingAuth.authUrl">
                <span class="l-label">Cloudflare 授权链接（已在新标签页打开）</span>
                <a class="mono" :href="pendingAuth.authUrl" target="_blank" rel="noopener noreferrer">{{ pendingAuth.authUrl }}</a>
                <div class="l-actions">
                  <a class="btn btn-ghost btn-sm" :href="pendingAuth.authUrl" target="_blank" rel="noopener noreferrer" style="text-decoration:none">重新打开授权链接</a>
                  <button type="button" class="btn btn-ghost btn-sm" @click="copyText(pendingAuth.authUrl, '授权链接')">复制链接</button>
                </div>
              </div>
              <div class="field">
                <label for="cb-input">授权回调链接</label>
                <textarea class="textarea" :class="{ shake: cbShake }" id="cb-input" v-model="enrollToken"
                          placeholder="com.cloudflare.warp://…" spellcheck="false"></textarea>
                <span class="hint">容器没有桌面环境，回调无法自动唤起，所以要手动粘贴整条链接。</span>
              </div>
              <div class="cb-actions">
                <button type="button" class="btn btn-primary" :disabled="!!loading" @click="submitCallback">
                  <span v-if="isLoading('callback')" class="spinner"></span>
                  {{ isLoading('callback') ? loading.text : '提交回调并切换到此账号' }}
                </button>
                <button type="button" class="btn btn-ghost" @click="cbLater">稍后再说</button>
              </div>
            </div>
          </div>

          <div class="acc-list">
            <article v-for="a in accounts" :key="a.id" class="card hoverable acc expand" :class="{ 'is-active': a.current }">
              <div class="acc-top">
                <div class="acc-ava" v-html="TYPE[a.type]?.icon"></div>
                <div style="flex:1;min-width:0">
                  <div class="acc-name">{{ a.name }}<span class="badge" :class="typeCls(a.type)">{{ typeLabel(a.type) }}</span>
                    <span v-if="a.current" class="pill ok" style="height:22px;font-size:11px"><span class="dot"></span>使用中</span>
                    <span v-if="a.pending" class="pill warn" style="height:22px;font-size:11px"><span class="dot"></span>待授权</span>
                  </div>
                  <div class="acc-detail mono">{{ accDetail(a) }}</div>
                </div>
              </div>
              <div class="more"><div><div class="more-in">{{ accMeta(a) }}</div></div></div>

              <div class="team-check" v-if="a.type === 'zero_trust' && a.teamCheck">
                <div class="tc-head">
                  <span class="tc-title"><span v-html="IC.shield" style="display:inline-flex"></span>Team 检测</span>
                  <span class="pill" :class="a.teamCheck.ok ? 'ok' : 'warn'" style="height:22px;font-size:11px">
                    <span class="dot"></span>{{ a.teamCheck.ok ? '正常' : '异常' }}
                  </span>
                  <button type="button" class="btn btn-ghost btn-sm" :disabled="!!loading" @click="recheckTeam(a)">
                    <span v-if="isLoading('recheck-' + a.id)" class="spinner"></span>
                    {{ isLoading('recheck-' + a.id) ? loading.text : '重新检测' }}
                  </button>
                </div>
                <p class="tc-desc">{{ teamSummary(a) }}</p>
                <ul class="tc-hints" v-if="teamHints(a).length">
                  <li v-for="(h, i) in teamHints(a)" :key="i">{{ h }}</li>
                </ul>
              </div>

              <div class="acc-actions">
                <button v-if="a.current" class="btn btn-ghost btn-sm" disabled>当前账号</button>
                <button v-else-if="a.pending" class="btn btn-primary btn-sm" :disabled="!!loading" @click="switchTo(a)">
                  <span v-if="isLoading('switch-' + a.id)" class="spinner"></span>
                  {{ isLoading('switch-' + a.id) ? loading.text : '打开授权链接' }}
                </button>
                <button v-else class="btn btn-primary btn-sm" :disabled="!!loading" @click="switchConfirm(a)">
                  <span v-if="isLoading('switch-' + a.id)" class="spinner"></span>
                  {{ isLoading('switch-' + a.id) ? loading.text : '切换到此账号' }}
                </button>
                <button class="btn btn-danger btn-sm" :disabled="!!loading" @click="deleteConfirm(a)">
                  <span v-if="isLoading('delete-' + a.id)" class="spinner"></span>
                  <span v-else v-html="IC.trash" style="display:inline-flex;width:14px;height:14px"></span>
                  {{ isLoading('delete-' + a.id) ? loading.text : '删除' }}
                </button>
                <span class="acc-ops">
                  <span style="font-size:12.5px;color:var(--ink3);font-weight:550">容灾</span>
                  <button type="button" class="switch" role="switch" :aria-checked="!!a.enabled" aria-label="容灾开关"
                          @click="toggleEnabled(a, !a.enabled)"><span class="knob"></span></button>
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="上移" @click="move(a, -1)">↑</button>
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="下移" @click="move(a, 1)">↓</button>
                </span>
              </div>
            </article>
            <div v-if="!accounts.length" class="card panel" style="color:var(--ink3);font-size:14px">暂无账号，在左侧添加。</div>
          </div>
        </div>
      </section>

      <!-- ===== 日志 ===== -->
      <section class="page" :class="{ active: view === 'logs' }" id="page-logs">
        <div class="page-head">
          <p class="eyebrow">Logs</p>
          <h2>隧道日志</h2>
          <p>warp-svc 与管理台的运行日志，自动轮转保留最新 3MB。</p>
        </div>
        <div class="log-tools">
          <div class="log-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
            <input class="input" v-model="logQuery" placeholder="搜索日志内容…">
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="chip" :class="{ active: logFilter === 'all' }" @click="logFilter = 'all'">全部</button>
            <button class="chip" :class="{ active: logFilter === 'info' }" @click="logFilter = 'info'">Info</button>
            <button class="chip" :class="{ active: logFilter === 'warn' }" @click="logFilter = 'warn'">Warn</button>
            <button class="chip" :class="{ active: logFilter === 'error' }" @click="logFilter = 'error'">Error</button>
          </div>
          <div class="live-row"><span>实时</span>
            <button class="switch" role="switch" :aria-checked="logLive" aria-label="实时日志" @click="toggleLive"><span class="knob"></span></button>
          </div>
          <button class="btn btn-ghost btn-sm" style="height:44px;border-radius:999px" @click="exportLogs">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M6 11l6 6 6-6M4 21h16"/></svg>导出
          </button>
          <button class="btn btn-ghost btn-sm" style="height:44px;border-radius:999px" @click="clearLogsConfirm">清空</button>
        </div>
        <div class="term">
          <div class="term-head"><i></i><i></i><i></i><span class="mono">vh-warp — warp-svc.log</span>
            <span class="mono" style="margin-left:auto">{{ filteredLogs.length }} / {{ logs.length }} 行</span></div>
          <div class="term-body">
            <div v-for="l in filteredLogs" :key="l.id" class="log-line">
              <span class="log-time">{{ logTime(l) }}</span>
              <span class="log-lv" :class="l.level">[{{ l.level }}]</span>
              <span class="log-msg"><template v-for="(p, i) in logParts(l.message)" :key="i"><a v-if="p.link" class="log-link" :href="p.text" target="_blank" rel="noopener noreferrer">{{ p.text }}</a><template v-else>{{ p.text }}</template></template></span>
            </div>
            <div v-if="!filteredLogs.length" class="log-empty">没有匹配的日志</div>
          </div>
        </div>
      </section>

      <!-- ===== 设置 ===== -->
      <section class="page" :class="{ active: view === 'settings' }" id="page-settings">
        <div class="page-head">
          <p class="eyebrow">Settings</p>
          <h2>设置</h2>
          <p>修改登录管理台使用的管理员密码。</p>
        </div>
        <div class="card panel set-single">
          <div class="panel-head"><div><h4>管理员密码</h4><p>登录管理台使用的密码</p></div></div>
          <form class="add-form" style="margin-top:14px" @submit.prevent="changePwd">
            <div class="field">
              <label for="pw-old">当前密码</label>
              <div class="input-wrap">
                <input class="input has-eye" id="pw-old" v-model="pwdForm.oldPassword" :type="showOld ? 'text' : 'password'"
                       placeholder="输入当前密码" autocomplete="current-password">
                <button type="button" class="eye" aria-label="显示或隐藏密码" v-html="showOld ? IC.eyeOff : IC.eye" @click="showOld = !showOld"></button>
              </div>
            </div>
            <div class="field">
              <label for="pw-new">新密码</label>
              <div class="input-wrap">
                <input class="input has-eye" id="pw-new" v-model="pwdForm.newPassword" :type="showNew ? 'text' : 'password'"
                       placeholder="至少 8 位" autocomplete="new-password">
                <button type="button" class="eye" aria-label="显示或隐藏密码" v-html="showNew ? IC.eyeOff : IC.eye" @click="showNew = !showNew"></button>
              </div>
            </div>
            <button type="submit" class="btn btn-primary" :disabled="!!loading">
              <span v-if="isLoading('changepwd')" class="spinner"></span>
              {{ isLoading('changepwd') ? loading.text : '修改密码' }}
            </button>
          </form>
        </div>
      </section>

      <p class="foot"><a href="https://github.com/uxiaohan/vh-warp" target="_blank" rel="noopener noreferrer">github.com/uxiaohan/vh-warp</a> · vh-warp</p>
    </main>

    <!-- floating dock -->
    <nav class="dock-wrap" aria-label="主导航">
      <div class="dock" @mousemove="dockMove" @mouseleave="dockLeave">
        <button class="dock-btn" :class="{ active: view === 'status' }" @click="go('status')">
          <span class="tip">状态</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
          <small>状态</small>
        </button>
        <button class="dock-btn" :class="{ active: view === 'accounts' }" @click="go('accounts')">
          <span class="tip">账号</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          <small>账号</small>
        </button>
        <button class="dock-btn" :class="{ active: view === 'logs' }" @click="go('logs')">
          <span class="tip">日志</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 17 6-6-6-6M12 19h8"/></svg>
          <small>日志</small>
        </button>
        <button class="dock-btn" :class="{ active: view === 'settings' }" @click="go('settings')">
          <span class="tip">设置</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M2 12h3M19 12h3M4.9 19.1l2.2-2.2M16.9 7.1l2.2-2.2"/></svg>
          <small>设置</small>
        </button>
        <span class="dock-sep"></span>
        <button class="dock-btn" :disabled="!!loading" @click="restartTunnel">
          <span class="tip">重启隧道</span>
          <span v-if="isLoading('restart')" class="spinner"></span>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>
          <small>{{ isLoading('restart') ? '重启中' : '重启' }}</small>
        </button>
      </div>
    </nav>
  </div>

  <!-- modal + toasts -->
  <div class="overlay" :class="{ open: modal.open }" role="dialog" aria-modal="true" aria-labelledby="modal-title" @click.self="closeModal">
    <div class="modal">
      <div class="m-icon" :class="{ danger: modal.danger }" v-html="modal.icon"></div>
      <h3 id="modal-title">{{ modal.title }}</h3>
      <p>{{ modal.desc }}</p>
      <div class="m-actions">
        <button class="btn btn-ghost" @click="closeModal">取消</button>
        <button class="btn" :class="modal.danger ? 'btn-danger' : 'btn-primary'" @click="modalOk">{{ modal.okText }}</button>
      </div>
    </div>
  </div>
  <div id="toasts" aria-live="polite">
    <div v-for="t in toasts" :key="t.id" class="toast" :class="{ in: t.in && !t.leaving, out: t.leaving }">
      <span class="t-ic" v-html="t.icon"></span>
      <span class="t-msg">{{ t.msg }}<span v-if="t.sub" class="t-sub">{{ t.sub }}</span></span>
    </div>
  </div>
</template>

<style>

:root{
  --bg:#f5f5f4; --bg2:#ececea; --card:#ffffff; --card2:#fafaf9;
  --ink:#171717; --ink2:#525252; --ink3:#a3a3a3;
  --line:#e7e5e4; --line2:#d6d3d1;
  --btn:#171717; --btn-ink:#fafafa;
  --ok:#16a34a; --ok-bg:#f0fdf4; --warn:#d97706; --warn-bg:#fffbeb;
  --bad:#dc2626; --bad-bg:#fef2f2; --info:#2563eb; --info-bg:#eff6ff;
  --term:#171717; --term-ink:#d4d4d4;
  --shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px -12px rgba(0,0,0,.12);
  --shadow-lg:0 2px 4px rgba(0,0,0,.05),0 24px 48px -16px rgba(0,0,0,.22);
  --ease:cubic-bezier(.22,1,.36,1); --spring:cubic-bezier(.34,1.56,.64,1);
  --dock-h:64px;
}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]){
    --bg:#0a0a0a; --bg2:#171717; --card:#141414; --card2:#1c1c1c;
    --ink:#fafafa; --ink2:#a3a3a3; --ink3:#737373;
    --line:#262626; --line2:#404040;
    --btn:#fafafa; --btn-ink:#171717;
    --ok:#4ade80; --ok-bg:#052e16; --warn:#fbbf24; --warn-bg:#451a03;
    --bad:#f87171; --bad-bg:#450a0a; --info:#60a5fa; --info-bg:#172554;
    --term:#000000; --term-ink:#d4d4d4;
    --shadow:0 1px 2px rgba(0,0,0,.4),0 8px 24px -12px rgba(0,0,0,.6);
    --shadow-lg:0 2px 4px rgba(0,0,0,.5),0 24px 48px -16px rgba(0,0,0,.8);
  }
}
:root[data-theme="dark"]{
  --bg:#0a0a0a; --bg2:#171717; --card:#141414; --card2:#1c1c1c;
  --ink:#fafafa; --ink2:#a3a3a3; --ink3:#737373;
  --line:#262626; --line2:#404040;
  --btn:#fafafa; --btn-ink:#171717;
  --ok:#4ade80; --ok-bg:#052e16; --warn:#fbbf24; --warn-bg:#451a03;
  --bad:#f87171; --bad-bg:#450a0a; --info:#60a5fa; --info-bg:#172554;
  --term:#000000; --term-ink:#d4d4d4;
  --shadow:0 1px 2px rgba(0,0,0,.4),0 8px 24px -12px rgba(0,0,0,.6);
  --shadow-lg:0 2px 4px rgba(0,0,0,.5),0 24px 48px -16px rgba(0,0,0,.8);
}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
html{scroll-behavior:smooth}
body{
  font-family:"Geist","PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  background:var(--bg);color:var(--ink);font-size:15px;line-height:1.55;
  letter-spacing:-.01em;min-height:100dvh;
  transition:background-color .35s var(--ease),color .35s var(--ease);
  padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px));
}
::selection{background:var(--ink);color:var(--bg)}
button{font:inherit;color:inherit;background:none;border:none;cursor:pointer;min-height:40px}
input{font:inherit;color:inherit}
svg{display:block;flex:none}
.mono{font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,monospace}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px;border-radius:8px}
@media (prefers-reduced-motion:reduce){*{animation-duration:.01ms!important;transition-duration:.01ms!important}}

/* ---------- shared components (cult-ui language) ---------- */
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);
  transition:transform .3s var(--ease),box-shadow .3s var(--ease),border-color .3s var(--ease),background-color .35s var(--ease)}
.card.hoverable:hover{transform:translateY(-2px);box-shadow:var(--shadow-lg);border-color:var(--line2)}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--ink3)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:42px;padding:0 20px;border-radius:999px;
  font-size:14px;font-weight:550;white-space:nowrap;user-select:none;
  transition:transform .18s var(--ease),background-color .2s var(--ease),color .2s var(--ease),border-color .2s var(--ease),opacity .2s,box-shadow .25s var(--ease)}
.btn:active{transform:scale(.96)}
.btn svg{width:16px;height:16px;transition:transform .25s var(--ease)}
.btn:hover svg.arr{transform:translateX(3px)}
.btn-primary{background:var(--btn);color:var(--btn-ink);box-shadow:var(--shadow)}
.btn-primary:hover{opacity:.88}
.btn-ghost{background:var(--card);border:1px solid var(--line);color:var(--ink)}
.btn-ghost:hover{border-color:var(--line2);background:var(--card2)}
.btn-danger{background:var(--card);border:1px solid var(--line);color:var(--bad)}
.btn-danger:hover{background:var(--bad-bg);border-color:var(--bad)}
.btn[disabled]{opacity:.45;pointer-events:none}
.btn-sm{height:36px;padding:0 14px;font-size:13px}
.icon-btn{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:999px;
  border:1px solid var(--line);background:var(--card);color:var(--ink2);
  transition:transform .18s var(--ease),color .2s,border-color .2s,background-color .2s}
.icon-btn:hover{color:var(--ink);border-color:var(--line2);background:var(--card2)}
.icon-btn:active{transform:scale(.92)}
.icon-btn svg{width:17px;height:17px}
.pill{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border-radius:999px;font-size:12px;font-weight:550;
  border:1px solid var(--line);background:var(--card);color:var(--ink2);white-space:nowrap;
  transition:all .25s var(--ease)}
.pill .dot{width:7px;height:7px;border-radius:50%;background:var(--ink3);transition:background-color .3s}
.pill.ok{color:var(--ok);background:var(--ok-bg);border-color:transparent}
.pill.ok .dot{background:var(--ok);animation:pulse 2s infinite}
.pill.warn{color:var(--warn);background:var(--warn-bg);border-color:transparent}
.pill.warn .dot{background:var(--warn);animation:pulse .8s infinite}
.pill.bad{color:var(--bad);background:var(--bad-bg);border-color:transparent}
.pill.bad .dot{background:var(--bad)}
.pill.dark{background:var(--btn);color:var(--btn-ink);border-color:transparent}
@keyframes pulse{0%{box-shadow:0 0 0 0 currentColor}70%{box-shadow:0 0 0 6px transparent}100%{box-shadow:0 0 0 0 transparent}}
.badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;font-size:11px;font-weight:600;letter-spacing:.04em;white-space:nowrap;flex:none;
  background:var(--bg2);color:var(--ink2);transition:all .25s var(--ease)}
.badge.zero{background:var(--info-bg);color:var(--info)}
.badge.plus{background:var(--warn-bg);color:var(--warn)}
.badge.free{background:var(--ok-bg);color:var(--ok)}

/* fields — fully custom, no native chrome */
.field{display:flex;flex-direction:column;gap:7px}
.field label{font-size:13px;font-weight:550;color:var(--ink)}
.field .hint{font-size:12px;color:var(--ink3);transition:color .2s}
.input-wrap{position:relative;display:flex;align-items:center}
.input{width:100%;height:44px;padding:0 14px;border-radius:12px;border:1px solid var(--line);background:var(--card2);
  font-size:14px;outline:none;transition:border-color .2s var(--ease),box-shadow .25s var(--ease),background-color .2s}
.input::placeholder{color:var(--ink3)}
.input:hover{border-color:var(--line2)}
.input:focus{border-color:var(--ink);background:var(--card);box-shadow:0 0 0 3px color-mix(in srgb,var(--ink) 10%,transparent)}
.input.has-eye{padding-right:46px}
.eye{position:absolute;right:4px;width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:10px;color:var(--ink3);
  transition:color .2s,background-color .2s,transform .15s}
.eye:hover{color:var(--ink);background:var(--bg2)}
.eye:active{transform:scale(.9)}
.eye svg{width:17px;height:17px}

/* custom dropdown */
.select{position:relative}
.select-btn{width:100%;height:44px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;
  border-radius:12px;border:1px solid var(--line);background:var(--card2);font-size:14px;text-align:left;
  transition:border-color .2s var(--ease),box-shadow .25s var(--ease),background-color .2s,transform .15s var(--ease)}
.select-btn:hover{border-color:var(--line2)}
.select-btn:active{transform:scale(.99)}
.select.open .select-btn{border-color:var(--ink);background:var(--card);box-shadow:0 0 0 3px color-mix(in srgb,var(--ink) 10%,transparent)}
.select-btn .chev{width:16px;height:16px;color:var(--ink3);transition:transform .3s var(--spring)}
.select.open .chev{transform:rotate(180deg)}
.select-btn .sel-main{display:flex;align-items:center;gap:9px;min-width:0}
.select-menu{position:absolute;left:0;right:0;top:calc(100% + 8px);z-index:60;padding:6px;border-radius:16px;
  background:var(--card);border:1px solid var(--line);box-shadow:var(--shadow-lg);display:none;transform-origin:top center}
.select.open .select-menu{display:block;animation:menuIn .28s var(--spring) both}
@keyframes menuIn{from{opacity:0;transform:translateY(-6px) scale(.98)}to{opacity:1;transform:none}}
.select-opt{width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:11px;text-align:left;min-height:44px;
  transition:background-color .15s var(--ease),transform .15s var(--ease)}
.select-opt:hover,.select-opt.focused{background:var(--card2)}
.select-opt:active{transform:scale(.985)}
.select-opt .opt-text{flex:1;min-width:0}
.select-opt .opt-name{font-size:14px;font-weight:550;display:flex;align-items:center;gap:8px}
.select-opt .opt-desc{font-size:12px;color:var(--ink3)}
.select-opt .check{width:16px;height:16px;color:var(--ink);opacity:0;transform:scale(.5);transition:all .25s var(--spring)}
.select-opt.selected .check{opacity:1;transform:scale(1)}

/* switch */
.switch{position:relative;width:48px;height:28px;min-height:28px;border-radius:999px;background:var(--line2);flex:none;
  transition:background-color .3s var(--ease),transform .15s var(--ease)}
.switch:active{transform:scale(.94)}
.switch .knob{position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;
  box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .32s var(--spring)}
.switch[aria-checked="true"]{background:var(--ink)}
.switch[aria-checked="true"] .knob{transform:translateX(20px)}
:root[data-theme="dark"] .switch .knob{background:#fafafa}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .switch .knob{background:#fafafa}}

/* segmented */
.segmented{position:relative;display:flex;padding:4px;border-radius:999px;background:var(--bg2);border:1px solid var(--line)}
.segmented .seg-ind{position:absolute;top:4px;bottom:4px;border-radius:999px;background:var(--card);box-shadow:var(--shadow);
  transition:left .35s var(--spring),width .35s var(--spring)}
.segmented button{position:relative;z-index:1;flex:1;height:36px;padding:0 16px;border-radius:999px;font-size:13.5px;font-weight:550;color:var(--ink2);
  display:flex;align-items:center;justify-content:center;gap:7px;transition:color .25s var(--ease),transform .15s}
.segmented button:active{transform:scale(.96)}
.segmented button.active{color:var(--ink)}
.segmented button svg{width:15px;height:15px}

/* chips */
.chip{height:34px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);
  font-size:13px;font-weight:550;color:var(--ink2);display:inline-flex;align-items:center;gap:6px;
  transition:all .22s var(--ease)}
.chip:hover{border-color:var(--line2);color:var(--ink)}
.chip:active{transform:scale(.95)}
.chip.active{background:var(--btn);color:var(--btn-ink);border-color:transparent}

/* toast */
#toasts{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--dock-h) + 34px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
  z-index:200;display:flex;flex-direction:column;align-items:center;gap:8px;width:min(92vw,420px);pointer-events:none}
.toast{pointer-events:auto;display:flex;align-items:center;gap:10px;width:100%;padding:12px 16px;border-radius:16px;
  background:var(--btn);color:var(--btn-ink);box-shadow:var(--shadow-lg);font-size:14px;font-weight:500;
  opacity:0;transform:translateY(14px) scale(.96);transition:opacity .3s var(--ease),transform .38s var(--spring)}
.toast.in{opacity:1;transform:none}
.toast.out{opacity:0;transform:translateY(8px) scale(.97)}
.toast .t-ic{width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none;
  background:color-mix(in srgb,var(--btn-ink) 16%,transparent)}
.toast .t-ic svg{width:13px;height:13px}
.toast .t-msg{flex:1;min-width:0}
.toast .t-sub{display:block;font-size:12px;opacity:.65;font-weight:400}

/* modal */
.overlay{position:fixed;inset:0;z-index:150;background:rgba(10,10,10,.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  display:none;align-items:center;justify-content:center;padding:20px}
.overlay.open{display:flex;animation:fadeIn .28s var(--ease) both}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
.modal{width:min(100%,400px);background:var(--card);border:1px solid var(--line);border-radius:24px;box-shadow:var(--shadow-lg);
  padding:28px;animation:modalIn .38s var(--spring) both}
@keyframes modalIn{from{opacity:0;transform:translateY(16px) scale(.96)}to{opacity:1;transform:none}}
.modal h3{font-size:19px;font-weight:650;letter-spacing:-.02em}
.modal p{color:var(--ink2);font-size:14px;margin-top:8px}
.modal .m-actions{display:flex;gap:10px;margin-top:24px}
.modal .m-actions .btn{flex:1}
.m-icon{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;margin-bottom:16px;
  background:var(--bg2);color:var(--ink)}
.m-icon.danger{background:var(--bad-bg);color:var(--bad)}
.m-icon svg{width:20px;height:20px}

.spinner{width:16px;height:16px;border-radius:50%;border:2px solid currentColor;border-top-color:transparent;animation:spin .7s linear infinite;flex:none}
@keyframes spin{to{transform:rotate(360deg)}}

/* ---------- auth ---------- */
#auth{min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:28px 18px 48px;position:relative;overflow:hidden}
#auth::before{content:"";position:absolute;inset:0;
  background-image:radial-gradient(var(--line2) 1.1px,transparent 1.1px);background-size:22px 22px;
  -webkit-mask-image:radial-gradient(ellipse 70% 55% at 50% 38%,#000 30%,transparent 75%);
  mask-image:radial-gradient(ellipse 70% 55% at 50% 38%,#000 30%,transparent 75%);opacity:.55;pointer-events:none}
.auth-card{position:relative;width:min(100%,408px);padding:36px 32px 30px;border-radius:28px;
  animation:rise .6s var(--spring) both}
@keyframes rise{from{opacity:0;transform:translateY(22px) scale(.98)}to{opacity:1;transform:none}}
.logo-mark{width:52px;height:52px;border-radius:16px;background:var(--btn);color:var(--btn-ink);
  display:flex;align-items:center;justify-content:center;box-shadow:var(--shadow-lg);
  transition:transform .4s var(--spring)}
.logo-mark:hover{transform:rotate(-6deg) scale(1.05)}
.logo-mark svg{width:28px;height:28px}
.auth-card h1{font-size:27px;font-weight:680;letter-spacing:-.03em;margin-top:20px}
.auth-card .sub{color:var(--ink2);font-size:14px;margin-top:6px}
.auth-card .segmented{margin:26px 0 22px}
.auth-form{display:flex;flex-direction:column;gap:16px}
.auth-form .btn-primary{height:48px;font-size:15px;margin-top:4px;width:100%}
.swap{animation:swap .4s var(--ease) both}
@keyframes swap{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.auth-foot{position:relative;margin-top:22px;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;animation:rise .6s .12s var(--spring) both}

/* ---------- app shell ---------- */
#app{display:none}
#app.on{display:block;animation:appIn .55s var(--ease) both}
@keyframes appIn{from{opacity:0}to{opacity:1}}
.topbar{position:sticky;top:0;z-index:80;backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);
  background:color-mix(in srgb,var(--bg) 78%,transparent);border-bottom:1px solid var(--line);transition:background-color .35s,border-color .35s}
.topbar-in{max-width:1140px;margin:0 auto;padding:12px 24px;display:flex;align-items:center;gap:14px}
.brand{display:flex;align-items:center;gap:11px;min-width:0}
.brand .logo-mark{width:36px;height:36px;border-radius:11px}
.brand .logo-mark svg{width:20px;height:20px}
.brand b{font-size:16px;font-weight:650;letter-spacing:-.02em;white-space:nowrap}
.brand span{display:block;font-size:11.5px;color:var(--ink3);font-weight:500;line-height:1.2}
.top-actions{margin-left:auto;display:flex;align-items:center;gap:9px}
.wrap{max-width:1140px;margin:0 auto;padding:34px 24px calc(var(--dock-h) + 64px)}
.page{display:none}
.page.active{display:block;animation:pageIn .45s var(--ease) both}
@keyframes pageIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.page-head{margin-bottom:26px}
.page-head h2{font-size:clamp(28px,4.5vw,40px);font-weight:680;letter-spacing:-.035em;line-height:1.12}
.page-head p{color:var(--ink2);margin-top:8px;font-size:15px;max-width:640px}
.page-head p b{color:var(--ink);font-weight:600}

/* floating dock */
.dock-wrap{position:fixed;left:50%;transform:translateX(-50%);z-index:100;
  bottom:calc(16px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)))}
.dock{display:flex;align-items:flex-end;gap:4px;padding:8px;border-radius:24px;
  background:color-mix(in srgb,var(--card) 82%,transparent);border:1px solid var(--line);
  backdrop-filter:blur(18px) saturate(1.5);-webkit-backdrop-filter:blur(18px) saturate(1.5);
  box-shadow:var(--shadow-lg);transition:background-color .35s,border-color .35s}
.dock-btn{position:relative;width:52px;height:48px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
  color:var(--ink2);transition:background-color .25s var(--ease),color .25s var(--ease)}
.dock-btn svg{width:21px;height:21px;transition:transform .3s var(--spring)}
.dock-btn small{font-size:10px;font-weight:600;letter-spacing:.02em;line-height:1}
.dock-btn:hover{color:var(--ink);background:var(--card2)}
.dock-btn.active{background:var(--btn);color:var(--btn-ink)}
.dock-btn .tip{position:absolute;bottom:calc(100% + 12px);left:50%;transform:translate(-50%,6px) scale(.92);opacity:0;pointer-events:none;
  background:var(--btn);color:var(--btn-ink);font-size:12px;font-weight:550;padding:5px 11px;border-radius:999px;white-space:nowrap;
  transition:opacity .22s var(--ease),transform .3s var(--spring)}
.dock-btn:hover .tip{opacity:1;transform:translate(-50%,0) scale(1)}
.dock-sep{width:1px;height:32px;background:var(--line);margin:0 3px;align-self:center}

/* ---------- status page ---------- */
.hero{padding:30px;position:relative;overflow:hidden}
.hero::after{content:"";position:absolute;right:-40px;top:-40px;width:340px;height:340px;pointer-events:none;
  background-image:radial-gradient(var(--line2) 1.2px,transparent 1.2px);background-size:20px 20px;
  -webkit-mask-image:radial-gradient(circle at 70% 30%,#000,transparent 68%);mask-image:radial-gradient(circle at 70% 30%,#000,transparent 68%);opacity:.5}
.hero-grid{position:relative;z-index:1;display:grid;grid-template-columns:1.25fr .9fr;gap:28px;align-items:center}
.hero-status{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.hero h3{font-size:clamp(34px,5vw,48px);font-weight:700;letter-spacing:-.04em;line-height:1.05;margin-top:14px}
.hero .hero-sub{color:var(--ink2);margin-top:10px;font-size:15px}
.hero .hero-sub b{color:var(--ink);font-weight:600}
.hero-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}
.latency-box{text-align:right}
.latency-num{font-size:clamp(44px,6vw,62px);font-weight:700;letter-spacing:-.045em;line-height:1;font-variant-numeric:tabular-nums}
.latency-num small{font-size:18px;font-weight:550;color:var(--ink3);letter-spacing:0}
#spark{width:100%;height:64px;margin-top:12px}
#spark polyline{fill:none;stroke:var(--ink);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;transition:all .6s var(--ease)}
#spark .area{fill:color-mix(in srgb,var(--ink) 7%,transparent);stroke:none}
#spark circle{fill:var(--card);stroke:var(--ink);stroke-width:2}
.stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:14px}
.stat{padding:20px;cursor:pointer;text-align:left;width:100%}
.stat .s-top{display:flex;align-items:center;justify-content:space-between;color:var(--ink3)}
.stat .s-top svg{width:16px;height:16px;transition:transform .3s var(--spring),color .2s}
.stat:hover .s-top svg{transform:scale(1.15);color:var(--ink)}
.stat .s-val{font-size:21px;font-weight:650;letter-spacing:-.025em;margin-top:12px;font-variant-numeric:tabular-nums;word-break:break-all}
.stat .s-sub{font-size:12.5px;color:var(--ink3);margin-top:3px}
.more{display:grid;grid-template-rows:0fr;transition:grid-template-rows .38s var(--ease)}
.more>div{overflow:hidden;min-height:0}
.expand:hover .more,.expand:focus-within .more{grid-template-rows:1fr}
.more .more-in{padding-top:12px;font-size:12.5px;color:var(--ink2);border-top:1px dashed var(--line);margin-top:12px}
@media (hover:none){.more{grid-template-rows:1fr}}
.two-col{display:grid;grid-template-columns:1.15fr .85fr;gap:14px;margin-top:14px;align-items:start}
.panel{padding:24px}
.panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:6px}
.panel-head h4{font-size:17px;font-weight:650;letter-spacing:-.02em}
.panel-head p{font-size:13px;color:var(--ink3);margin-top:2px}
.check-row{display:flex;gap:13px;padding:14px 10px;margin:0 -10px;border-radius:14px;transition:background-color .2s var(--ease)}
.check-row:hover{background:var(--card2)}
.check-row + .check-row{border-top:1px solid var(--line)}
.check-ic{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none;margin-top:1px;
  transition:all .35s var(--spring)}
.check-ic svg{width:14px;height:14px}
.check-ic.ok{background:var(--ok-bg);color:var(--ok)}
.check-ic.warn{background:var(--warn-bg);color:var(--warn)}
.check-row .c-main{flex:1;min-width:0}
.check-row .c-name{font-weight:580;font-size:14.5px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.check-row .c-desc{font-size:13px;color:var(--ink3);margin-top:1px}
.rate-row{display:flex;align-items:center;gap:14px;padding:14px 0}
.rate-row + .rate-row{border-top:1px solid var(--line)}
.rate-ic{width:40px;height:40px;border-radius:12px;background:var(--bg2);display:flex;align-items:center;justify-content:center;color:var(--ink2)}
.rate-ic svg{width:18px;height:18px}
.rate-row .r-main{flex:1}
.rate-row .r-name{font-size:13px;color:var(--ink3);font-weight:550}
.rate-row .r-val{font-size:19px;font-weight:650;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.rate-bar{height:5px;border-radius:99px;background:var(--bg2);overflow:hidden;margin-top:7px}
.rate-bar i{display:block;height:100%;border-radius:99px;background:var(--ink);transition:width .9s var(--ease)}
.kv{display:flex;justify-content:space-between;gap:16px;padding:11px 0;font-size:13.5px}
.kv + .kv{border-top:1px solid var(--line)}
.kv span{color:var(--ink3)}
.kv b{font-weight:580;text-align:right}

/* ---------- accounts ---------- */
.acc-layout{display:grid;grid-template-columns:400px 1fr;gap:14px;align-items:start}
.acc-list{display:flex;flex-direction:column;gap:12px;min-width:0}
.add-card{padding:24px;position:sticky;top:84px}
.add-card .panel-head{margin-bottom:18px}
.add-submit{width:100%;height:46px}
.add-note{font-size:12.5px;color:var(--ink3);text-align:center;transition:opacity .25s var(--ease)}
.acc{padding:22px;position:relative}
.acc.is-active{border-color:var(--ink);box-shadow:var(--shadow-lg)}
.acc-top{display:flex;align-items:flex-start;gap:14px}
.acc-ava{width:46px;height:46px;border-radius:14px;background:var(--bg2);display:flex;align-items:center;justify-content:center;color:var(--ink);flex:none;
  transition:transform .35s var(--spring),background-color .3s}
.acc:hover .acc-ava{transform:scale(1.06) rotate(-3deg)}
.acc.is-active .acc-ava{background:var(--btn);color:var(--btn-ink)}
.acc-ava svg{width:21px;height:21px}
.acc-name{font-size:16px;font-weight:650;letter-spacing:-.02em;display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.acc-detail{font-size:13px;color:var(--ink3);margin-top:2px;word-break:break-all}
.acc-actions{display:flex;gap:9px;margin-top:16px;flex-wrap:wrap}
.add-form{display:flex;flex-direction:column;gap:15px}
.dyn-fields{display:flex;flex-direction:column;gap:15px}
.dyn-fields.swap{animation:swap .35s var(--ease) both}

/* ---------- logs ---------- */
.log-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.log-search{position:relative;flex:1;min-width:180px}
.log-search svg{position:absolute;left:13px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--ink3);pointer-events:none}
.log-search .input{padding-left:38px;border-radius:999px;background:var(--card)}
.term{background:var(--term);border-radius:20px;border:1px solid var(--line);box-shadow:var(--shadow);overflow:hidden}
.term-head{display:flex;align-items:center;gap:8px;padding:13px 18px;border-bottom:1px solid rgba(255,255,255,.09)}
.term-head i{width:11px;height:11px;border-radius:50%;background:#404040;transition:background-color .25s}
.term:hover .term-head i:nth-child(1){background:#f87171}
.term:hover .term-head i:nth-child(2){background:#fbbf24}
.term:hover .term-head i:nth-child(3){background:#4ade80}
.term-head span{margin-left:8px;font-size:12.5px;color:#a3a3a3}
.term-body{padding:16px 18px 20px;max-height:520px;overflow-y:auto;font-family:"Geist Mono",ui-monospace,Menlo,monospace;
  font-size:12.8px;line-height:1.85;color:var(--term-ink);scrollbar-width:thin;scrollbar-color:#404040 transparent}
.term-body::-webkit-scrollbar{width:6px}
.term-body::-webkit-scrollbar-thumb{background:#404040;border-radius:99px}
.log-line{display:flex;gap:12px;padding:1px 8px;margin:0 -8px;border-radius:7px;animation:logIn .35s var(--ease) both;transition:background-color .15s}
.log-line:hover{background:rgba(255,255,255,.05)}
@keyframes logIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.log-time{color:#737373;flex:none}
.log-lv{flex:none;width:44px;font-weight:600}
.log-lv.info{color:#60a5fa}.log-lv.warn{color:#fbbf24}.log-lv.error{color:#f87171}.log-lv.ok{color:#4ade80}
.log-msg{word-break:break-all}
.log-empty{color:#737373;text-align:center;padding:36px 0}
.live-row{display:flex;align-items:center;gap:9px;font-size:13px;font-weight:550;color:var(--ink2);
  padding:0 6px 0 14px;height:44px;border-radius:999px;border:1px solid var(--line);background:var(--card)}

/* ---------- settings ---------- */
.set-single{max-width:560px}
.pref-row{display:flex;align-items:center;gap:14px;padding:16px 0}
.pref-row + .pref-row{border-top:1px solid var(--line)}
.pref-row .p-main{flex:1;min-width:0}
.pref-row .p-name{font-weight:580;font-size:14.5px}
.pref-row .p-desc{font-size:13px;color:var(--ink3);margin-top:1px}
.foot{margin-top:34px;text-align:center;font-size:12.5px;color:var(--ink3)}
.foot .mono{font-size:12px}

/* ---------- inline add account + auth callback ---------- */
.callout{display:flex;gap:12px;padding:14px 16px;border-radius:16px;background:var(--info-bg);
  font-size:13px;line-height:1.6;color:var(--ink2);transition:transform .25s var(--ease)}
.callout:hover{transform:translateY(-1px)}
.callout svg{width:18px;height:18px;color:var(--info);flex:none;margin-top:1px}
.callout b{color:var(--ink);font-weight:620}
.callout .mono{font-size:11.5px;word-break:break-all}
.callout.warn{background:var(--warn-bg)}
.callout.warn svg{color:var(--warn)}
.team-check{margin-top:16px;padding:14px 16px;border-radius:16px;background:var(--card2);
  border:1px solid var(--line);animation:swap .4s var(--ease) both;transition:border-color .25s var(--ease)}
.team-check:hover{border-color:var(--line2)}
.team-check .tc-head{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.team-check .tc-title{font-size:13px;font-weight:650;display:flex;align-items:center;gap:7px}
.team-check .tc-title svg{width:15px;height:15px;color:var(--info)}
.team-check .tc-head .btn{margin-left:auto}
.team-check .tc-desc{font-size:13px;color:var(--ink2);margin-top:7px;line-height:1.6}
.team-check .tc-hints{margin:6px 0 0 16px;font-size:12.5px;color:var(--warn);line-height:1.6}
.link-card{padding:14px 16px;border-radius:16px;background:var(--card2);border:1px solid var(--line);
  display:flex;flex-direction:column;gap:10px;animation:swap .4s var(--ease) both;
  transition:border-color .25s var(--ease)}
.link-card:hover{border-color:var(--line2)}
.link-card .l-label{font-size:12px;font-weight:600;color:var(--ink3);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.link-card a{font-size:12.5px;color:var(--info);word-break:break-all;line-height:1.6;
  text-decoration:underline;text-underline-offset:3px;transition:opacity .2s}
.link-card a:hover{opacity:.75}
.link-card .l-actions{display:flex;gap:9px;flex-wrap:wrap}
.textarea{width:100%;min-height:76px;padding:12px 14px;border-radius:12px;border:1px solid var(--line);
  background:var(--card2);font-size:13px;line-height:1.6;outline:none;resize:vertical;
  font-family:"Geist Mono",ui-monospace,Menlo,monospace;word-break:break-all;
  transition:border-color .2s var(--ease),box-shadow .25s var(--ease),background-color .2s}
.textarea::placeholder{color:var(--ink3)}
.textarea:hover{border-color:var(--line2)}
.textarea:focus{border-color:var(--ink);background:var(--card);box-shadow:0 0 0 3px color-mix(in srgb,var(--ink) 10%,transparent)}
.shake{animation:shake .42s var(--ease)}
@keyframes shake{0%,100%{transform:none}20%{transform:translateX(-6px)}45%{transform:translateX(6px)}70%{transform:translateX(-4px)}90%{transform:translateX(3px)}}
.callback-box[hidden]{display:none!important}
.callback-box{margin-top:20px;padding-top:20px;border-top:1px dashed var(--line2);
  display:flex;flex-direction:column;gap:14px;animation:swap .45s var(--ease) both}
.callback-box h4{font-size:15.5px;font-weight:650;letter-spacing:-.02em;display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.callback-box .cb-desc{font-size:13px;color:var(--ink2);line-height:1.6;margin-top:-6px}
.callback-box .cb-desc b{color:var(--ink);font-weight:600}
.callback-box .cb-desc .mono{font-size:11.5px;word-break:break-all}
.cb-actions{display:flex;gap:9px;flex-wrap:wrap}
.cb-actions .btn-primary{flex:1}
.log-link{color:#93c5fd;text-decoration:underline;text-underline-offset:3px;transition:color .2s}
.log-link:hover{color:#fff}

/* ---------- responsive ---------- */
@media (max-width:960px){
  .stat-grid{grid-template-columns:repeat(2,1fr)}
  .two-col,.acc-layout{grid-template-columns:1fr}
  .add-card{position:static}
  .hero-grid{grid-template-columns:1fr}
  .latency-box{text-align:left}
  #spark{max-width:420px}
}
@media (max-width:640px){
  .wrap{padding:24px 16px calc(var(--dock-h) + 56px)}
  .topbar-in{padding:10px 16px}
  .brand span{display:none}
  .hide-m{display:none!important}
  .hero{padding:24px 20px}
  .panel,.acc,.add-card{padding:20px}
  .stat-grid{gap:10px}
  .stat{padding:16px}
  .stat .s-val{font-size:18px}
  .hero-actions .btn{flex:1}
  .auth-card{padding:30px 22px 26px}
  .dock-btn{width:56px;height:50px}
  .log-line{gap:8px;font-size:12px}
  .log-time{display:none}
  .modal{padding:24px 20px}
  .callout{padding:12px 14px}
  .textarea{min-height:64px}
}
/* 真实版补充（不改预览视觉）：页脚链接、账号卡容灾操作、dock 禁用、callout 图标 */
.foot a{color:var(--ink2);font-weight:600;text-decoration:none;transition:color .2s}
.foot a:hover{color:var(--ink);text-decoration:underline}
#auth .foot{position:relative;margin-top:16px}
.acc-ops{margin-left:auto;display:inline-flex;align-items:center;gap:8px}
.callout>span:first-child{display:inline-flex;flex:none;margin-top:1px}
.callout>span:first-child svg{width:18px;height:18px;color:var(--warn)}
.dock-btn[disabled]{opacity:.55;pointer-events:none}
.tc-title>span svg{width:15px;height:15px;color:var(--info)}
.acc-actions .btn>span svg{width:14px;height:14px}
</style>
