<script setup>
import { ref, onMounted, onUnmounted, defineComponent, h, Transition } from 'vue'

/* ---------- Toast（唯一提示方式，禁止行内提示） ---------- */
const toasts = ref([])
let toastId = 0
function toast(text, type = 'info') {
  const id = ++toastId
  toasts.value.push({ id, text, type, leaving: false })
  setTimeout(() => dismissToast(id), 3200)
}
function dismissToast(id) {
  const t = toasts.value.find(x => x.id === id)
  if (!t) return
  t.leaving = true
  setTimeout(() => { toasts.value = toasts.value.filter(x => x.id !== id) }, 260)
}

/* ---------- 封装组件：玻璃下拉 / 开关（无原生样式） ---------- */
const GSelect = defineComponent({
  props: { modelValue: String, options: Array },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const open = ref(false)
    const root = ref(null)
    const label = () => props.options.find(o => o.value === props.modelValue)?.label || props.modelValue
    const onDocClick = e => { if (open.value && root.value && !root.value.contains(e.target)) open.value = false }
    const onKey = e => { if (e.key === 'Escape') open.value = false }
    onMounted(() => { document.addEventListener('click', onDocClick); document.addEventListener('keydown', onKey) })
    onUnmounted(() => { document.removeEventListener('click', onDocClick); document.removeEventListener('keydown', onKey) })
    return () => h('div', { class: 'gsel', ref: root }, [
      h('button', {
        type: 'button', class: ['gsel-btn', open.value ? 'open' : ''],
        'aria-haspopup': 'listbox', 'aria-expanded': open.value,
        onClick: () => { open.value = !open.value },
      }, [
        h('span', label()),
        h('span', { class: 'gsel-arrow' }, '▾'),
      ]),
      h(Transition, { name: 'pop' }, {
        default: () => open.value
          ? h('div', { class: 'gsel-menu glass', role: 'listbox' },
              props.options.map(o => h('button', {
                type: 'button', key: o.value, role: 'option', 'aria-selected': o.value === props.modelValue,
                class: ['gsel-item', o.value === props.modelValue ? 'on' : ''],
                onClick: () => { emit('update:modelValue', o.value); open.value = false },
              }, o.label)))
          : null,
      }),
    ])
  },
})
const GSwitch = defineComponent({
  props: { modelValue: Boolean },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('button', {
      type: 'button', class: ['gswitch', props.modelValue ? 'on' : ''], role: 'switch',
      'aria-checked': props.modelValue,
      onClick: () => emit('update:modelValue', !props.modelValue),
    }, [h('span', { class: 'gswitch-thumb' })])
  },
})

const view = ref('loading')
const password = ref(''), password2 = ref('')
const status = ref(null), accounts = ref([]), logs = ref([]), settings = ref({})
const form = ref({ name: '', type: 'zero_trust', team: '', email: '', license_key: '' })
const cfForm = ref({ cf_account_id: '', cf_api_token: '' })
const enrollToken = ref('')
const pwdForm = ref({ oldPassword: '', newPassword: '' })
let timer = null

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && view.value !== 'login' && !['setup', 'loading'].includes(view.value)) view.value = 'login'
  if (!res.ok) throw new Error(data.error || ('请求失败 ' + res.status))
  return data
}
async function checkAuth() {
  try {
    const s = await api('/api/auth/state')
    if (!s.hasPassword) view.value = 'setup'
    else if (!s.loggedIn) view.value = 'login'
    else { view.value = 'status'; refresh() }
  } catch (e) { toast(e.message, 'error') }
}
async function setup() {
  if (password.value.length < 8) return toast('密码最少 8 位', 'error')
  if (password.value !== password2.value) return toast('两次密码不一致', 'error')
  try { await api('/api/auth/setup', { method: 'POST', body: JSON.stringify({ password: password.value }) }); toast('管理员密码已设置', 'success'); view.value = 'status'; refresh() }
  catch (e) { toast(e.message, 'error') }
}
async function login() {
  try { await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: password.value }) }); toast('登录成功', 'success'); view.value = 'status'; refresh() }
  catch (e) { toast(e.message, 'error') }
}
async function logout() { await api('/api/auth/logout', { method: 'POST' }); view.value = 'login'; toast('已退出') }
async function refresh() {
  try {
    status.value = await api('/api/status')
    accounts.value = await api('/api/accounts')
    if (view.value === 'logs') logs.value = await api('/api/logs?limit=200')
    if (view.value === 'settings') { settings.value = await api('/api/settings'); cfForm.value.cf_account_id = settings.value.cf_account_id || '' }
  } catch {}
}
function go(v) { view.value = v; refresh() }
async function act(path, method = 'POST', body, okText = '完成') {
  try {
    const r = await api(path, { method, body: body ? JSON.stringify(body) : undefined })
    if (r.ok === false) toast('操作未成功，查看日志', 'error'); else toast(okText, 'success')
    refresh()
  } catch (e) { toast(e.message, 'error') }
}
async function addAccount() {
  if (!form.value.name.trim()) return toast('请填写账号名称', 'error')
  try {
    await api('/api/accounts', { method: 'POST', body: JSON.stringify(form.value) })
    toast('账号已添加，点「切换」启用', 'success')
    form.value = { name: '', type: 'zero_trust', team: '', email: '', license_key: '' }; refresh()
  } catch (e) { toast(e.message, 'error') }
}
async function move(acc, dir) {
  const list = [...accounts.value]
  const i = list.findIndex(a => a.id === acc.id), j = i + dir
  if (j < 0 || j >= list.length) return
  await api(`/api/accounts/${list[i].id}`, { method: 'PUT', body: JSON.stringify({ priority: j }) })
  await api(`/api/accounts/${list[j].id}`, { method: 'PUT', body: JSON.stringify({ priority: i }) })
  refresh()
}
async function toggleEnabled(a, v) {
  try { await api('/api/accounts/' + a.id, { method: 'PUT', body: JSON.stringify({ enabled: v }) }); toast(v ? '已启用容灾' : '已停用容灾', 'success'); refresh() }
  catch (e) { toast(e.message, 'error') }
}
async function saveCf() { await act('/api/settings', 'PUT', cfForm.value, '已保存并重新检查'); cfForm.value.cf_api_token = '' }
async function changePwd() {
  try { await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwdForm.value) }); toast('密码已修改', 'success'); pwdForm.value = { oldPassword: '', newPassword: '' } }
  catch (e) { toast(e.message, 'error') }
}
const typeLabel = t => ({ zero_trust: 'Zero Trust', consumer: '普通免费', warp_plus: 'WARP+' }[t] || t)
const typeOptions = [
  { value: 'zero_trust', label: 'Zero Trust' },
  { value: 'consumer', label: '普通免费' },
  { value: 'warp_plus', label: 'WARP+' },
]
onMounted(() => { checkAuth(); timer = setInterval(() => { if (!['setup', 'login', 'loading'].includes(view.value)) refresh() }, 5000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="wrap">
    <!-- Toast 层 -->
    <div class="toasts">
      <div v-for="t in toasts" :key="t.id" class="toast glass" :class="[t.type, { leaving: t.leaving }]" @click="dismissToast(t.id)">
        <span class="toast-icon">{{ t.type === 'success' ? '✓' : t.type === 'error' ? '!' : 'i' }}</span>
        <span>{{ t.text }}</span>
      </div>
    </div>

    <transition name="fade" mode="out-in">
      <div v-if="view === 'loading'" key="loading" class="card auth center">加载中…</div>

      <div v-else-if="view === 'setup' || view === 'login'" key="auth" class="card auth">
        <h1>Vh-Warp 管理台</h1>
        <p class="auth-sub">{{ view === 'setup' ? '首次访问，请设置管理员密码（最少 8 位）' : '请输入管理员密码' }}</p>
        <label class="field"><span>密码</span>
          <input v-model="password" type="password" placeholder="••••••••" autocomplete="current-password"
                 @keyup.enter="view === 'setup' ? setup() : login()">
        </label>
        <label v-if="view === 'setup'" class="field"><span>确认密码</span>
          <input v-model="password2" type="password" placeholder="••••••••" autocomplete="new-password" @keyup.enter="setup()">
        </label>
        <button class="btn primary block" @click="view === 'setup' ? setup() : login()">{{ view === 'setup' ? '设置密码' : '登录' }}</button>
      </div>

      <div v-else key="main" class="main">
        <header>
          <div>
            <h1>Vh-Warp 管理台</h1>
            <div class="sub">{{ status?.currentAccount ? status.currentAccount.name + ' · ' : '' }}MASQUE · 全局模式</div>
          </div>
          <div class="pill glass" :class="{ off: !status?.warpOn }"><span class="dot"></span>{{ status?.warpOn ? '已连接' : '未连接' }}</div>
        </header>

        <transition name="fade" mode="out-in">
          <section v-if="view === 'status' && status" key="status" class="stack">
            <div class="grid2">
              <div class="card stat">
                <div class="label">出口 IP</div>
                <div class="big">{{ status.exitIp || '—' }}</div>
                <div class="small">{{ status.warpOn ? 'Cloudflare WARP 出口' : '隧道未连接' }}</div>
              </div>
              <div class="card stat">
                <div class="label">当前账号</div>
                <div class="big">{{ status.currentAccount?.name || '—' }}</div>
                <div class="small">{{ status.currentAccount ? typeLabel(status.currentAccount.type) : '未启用账号' }} · 运行 {{ Math.floor(status.uptimeSec / 60) }} 分钟</div>
              </div>
            </div>

            <div class="card" v-if="status.cfCheck">
              <div class="card-head">
                <h2>Cloudflare 配置检查</h2>
                <button class="btn sm" @click="act('/api/cf-check', 'POST', null, '检查完成')">重新检查</button>
              </div>
              <div v-if="!status.cfCheck.configured" class="notice warn">{{ status.cfCheck.error }}</div>
              <div v-else-if="status.cfCheck.error" class="notice err">{{ status.cfCheck.error }}</div>
              <div v-else class="rows">
                <div v-for="i in status.cfCheck.items" :key="i.key" class="rowline">
                  <span class="mark" :class="{ ok: i.ok === true, bad: i.ok === false }">{{ i.ok === true ? '✓' : i.ok === false ? '✗' : '•' }}</span>
                  <span class="row-main">{{ i.label }}<small v-if="i.ok !== true && i.hint">{{ i.hint }}</small></span>
                  <span class="row-val">{{ i.current }}</span>
                  <span class="row-best">最佳 {{ i.best }}</span>
                </div>
              </div>
            </div>

            <div class="card">
              <h2>连接状态</h2>
              <div v-if="status.allFailed" class="notice err">全部账号探活失败，容灾重试中</div>
              <div class="rows">
                <div class="rowline"><span class="row-main">WARP 客户端</span><span class="row-val">{{ status.available ? '可用' : '不可用' }}</span></div>
                <div class="rowline"><span class="row-main">隧道</span><span class="row-val">{{ status.warpOn ? '已连接 (warp=on)' : '未连接' }}</span></div>
                <div class="rowline"><span class="row-main">最近探活</span><span class="row-val">{{ status.lastProbeAt || '—' }} {{ status.lastProbeOk ? '✓' : '✗' }}</span></div>
                <div class="rowline"><span class="row-main">探活历史</span>
                  <span class="probe"><span v-for="(p, i) in status.probeHistory" :key="i" :class="{ ok: p.ok }" :title="p.at"></span></span>
                </div>
              </div>
              <div class="actions">
                <button class="btn primary" @click="act('/api/warp/restart', 'POST', null, 'WARP 已重启')">重启 WARP</button>
                <button class="btn" @click="act('/api/warp/connect', 'POST', null, '已连接')">连接</button>
                <button class="btn" @click="act('/api/warp/disconnect', 'POST', null, '已断开')">断开</button>
                <button class="btn" @click="act('/api/status/probe', 'POST', null, '探活完成')">立即探活</button>
              </div>
            </div>
          </section>

          <section v-else-if="view === 'accounts'" key="accounts" class="stack">
            <div class="card">
              <h2>账号列表</h2>
              <p class="desc">顺序即容灾优先级，探活失败自动切换下一个启用账号。</p>
              <div v-if="!accounts.length" class="notice">暂无账号，在下方添加。</div>
              <div class="acc-list">
                <div v-for="a in accounts" :key="a.id" class="acc" :class="{ current: status?.currentAccount?.id === a.id }">
                  <div class="acc-info">
                    <div class="acc-name">{{ a.name }}<span v-if="status?.currentAccount?.id === a.id" class="tag">当前</span></div>
                    <div class="small">{{ typeLabel(a.type) }}{{ a.team ? ' · ' + a.team : '' }}{{ a.email ? ' · ' + a.email : '' }}</div>
                  </div>
                  <div class="acc-ops">
                    <span class="switch-label">容灾</span>
                    <GSwitch :model-value="!!a.enabled" @update:model-value="v => toggleEnabled(a, v)" />
                    <button class="btn sm" @click="move(a, -1)">↑</button>
                    <button class="btn sm" @click="move(a, 1)">↓</button>
                    <button class="btn sm primary" @click="act('/api/accounts/' + a.id + '/switch', 'POST', null, '已切换到 ' + a.name)">切换</button>
                    <button class="btn sm danger" @click="act('/api/accounts/' + a.id, 'DELETE', null, '账号已删除')">删除</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="card">
              <h2>添加账号</h2>
              <div class="form-grid">
                <label class="field"><span>名称</span><input v-model="form.name" placeholder="如 我的免费账号"></label>
                <div class="field"><span>类型</span><GSelect v-model="form.type" :options="typeOptions" /></div>
                <label v-if="form.type === 'zero_trust'" class="field"><span>团队名</span><input v-model="form.team" placeholder="如 uxiaohan"></label>
                <label v-if="form.type === 'zero_trust'" class="field"><span>邮箱（可选）</span><input v-model="form.email" placeholder="you@example.com"></label>
                <label v-if="form.type === 'warp_plus'" class="field wide"><span>WARP+ 许可证密钥</span><input v-model="form.license_key" placeholder="xxxx-xxxx-xxxx"></label>
              </div>
              <div class="actions"><button class="btn primary" @click="addAccount">添加账号</button></div>
            </div>

            <div class="card">
              <h2>Zero Trust 授权完成</h2>
              <p class="desc">切换到 Zero Trust 账号后，日志里会出现授权链接。浏览器打开并登录后，在成功页查看源代码，复制 com.cloudflare.warp:// 开头的链接粘贴到这里提交。</p>
              <label class="field"><span>授权链接</span><input v-model="enrollToken" placeholder="com.cloudflare.warp://..."></label>
              <div class="actions"><button class="btn primary" @click="act('/api/warp/registration-token', 'POST', { tokenUrl: enrollToken }, '授权已提交'); enrollToken = ''">提交授权</button></div>
            </div>
          </section>

          <section v-else-if="view === 'logs'" key="logs" class="stack">
            <div class="card">
              <h2>日志</h2>
              <div class="logs">
                <div v-for="l in logs" :key="l.id" class="logline" :class="l.level">
                  <span class="log-time">{{ l.created_at }}</span>
                  <span class="log-level">{{ l.level }}</span>
                  <span>{{ l.message }}</span>
                </div>
                <div v-if="!logs.length" class="small">暂无日志</div>
              </div>
            </div>
          </section>

          <section v-else-if="view === 'settings'" key="settings" class="stack">
            <div class="card">
              <h2>Cloudflare 配置检查</h2>
              <p class="desc">填入 API Token 后自动校验 Zero Trust 后台是否为最佳状态。Token 需 Zero Trust 读取权限，加密存储、页面不回显。</p>
              <div class="form-grid">
                <label class="field"><span>Account ID</span><input v-model="cfForm.cf_account_id" placeholder="32 位十六进制"></label>
                <label class="field"><span>API Token</span><input v-model="cfForm.cf_api_token" type="password" :placeholder="settings.cf_api_token_set ? '已设置，留空不改' : '粘贴 Token'"></label>
              </div>
              <div class="actions"><button class="btn primary" @click="saveCf">保存并检查</button></div>
            </div>
            <div class="card">
              <h2>修改密码</h2>
              <div class="form-grid">
                <label class="field"><span>旧密码</span><input v-model="pwdForm.oldPassword" type="password" placeholder="••••••••"></label>
                <label class="field"><span>新密码（最少 8 位）</span><input v-model="pwdForm.newPassword" type="password" placeholder="••••••••"></label>
              </div>
              <div class="actions"><button class="btn primary" @click="changePwd">修改密码</button></div>
            </div>
          </section>
        </transition>

        <nav class="dock glass">
          <button :class="{ on: view === 'status' }" @click="go('status')">状态</button>
          <button :class="{ on: view === 'accounts' }" @click="go('accounts')">账号</button>
          <button :class="{ on: view === 'logs' }" @click="go('logs')">日志</button>
          <button :class="{ on: view === 'settings' }" @click="go('settings')">设置</button>
          <button @click="logout">退出</button>
        </nav>
      </div>
    </transition>
  </div>
</template>

<style>
/* ===== 基础：8px 栅格 / 全局过渡 ===== */
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body { margin: 0; min-height: 100vh; font-family: -apple-system, 'SF Pro Display', 'PingFang SC', sans-serif; color: #1d1d1f; background: linear-gradient(160deg, #eef1f6, #dde5ef 60%, #e8eef5); background-attachment: fixed; }
::selection { background: rgba(0,122,255,.25); }
*::-webkit-scrollbar { width: 8px; height: 8px; }
*::-webkit-scrollbar-thumb { background: rgba(120,140,170,.35); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; transition: background .2s; }
*::-webkit-scrollbar-thumb:hover { background: rgba(120,140,170,.55); background-clip: content-box; }
*::-webkit-scrollbar-track { background: transparent; }

.wrap { max-width: 880px; margin: 0 auto; padding: 32px 24px 120px; }
.stack { display: flex; flex-direction: column; gap: 16px; }
.glass, .card, .dock { background: rgba(255,255,255,.45); backdrop-filter: blur(24px) saturate(160%); -webkit-backdrop-filter: blur(24px) saturate(160%); border: 1px solid rgba(255,255,255,.65); box-shadow: 0 4px 24px rgba(60,80,120,.08), inset 0 1px 0 rgba(255,255,255,.8); }
.card { position: relative; border-radius: 24px; padding: 24px; transition: transform .25s ease, box-shadow .25s ease; animation: rise .35s ease both; }
.card:focus-within { z-index: 30; }
.card:hover { transform: translateY(-2px); box-shadow: 0 10px 32px rgba(60,80,120,.13), inset 0 1px 0 rgba(255,255,255,.8); }
@keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
.fade-enter-active, .fade-leave-active { transition: opacity .22s ease, transform .22s ease; }
.fade-enter-from { opacity: 0; transform: translateY(8px); }
.fade-leave-to { opacity: 0; transform: translateY(-6px); }
.pop-enter-active, .pop-leave-active { transition: opacity .18s ease, transform .18s ease; transform-origin: top center; }
.pop-enter-from, .pop-leave-to { opacity: 0; transform: scale(.96) translateY(-4px); }

/* ===== Toast ===== */
.toasts { position: fixed; top: 20px; left: 50%; transform: translateX(-50%); z-index: 100; display: flex; flex-direction: column; align-items: center; gap: 8px; width: min(92vw, 440px); pointer-events: none; }
.toast { pointer-events: auto; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 12px 18px; border-radius: 999px; font-size: 13px; font-weight: 600; animation: toast-in .3s cubic-bezier(.2,.9,.3,1.2) both; transition: opacity .26s ease, transform .26s ease; }
.toast.leaving { opacity: 0; transform: translateY(-10px) scale(.96); }
.toast:hover { transform: translateY(-1px); }
@keyframes toast-in { from { opacity: 0; transform: translateY(-16px) scale(.94); } to { opacity: 1; transform: translateY(0) scale(1); } }
.toast-icon { width: 20px; height: 20px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 800; color: #fff; background: #8e8e93; transition: transform .2s; }
.toast.success .toast-icon { background: #30d158; }
.toast.error .toast-icon { background: #ff453a; }
.toast:hover .toast-icon { transform: scale(1.15); }

/* ===== 顶栏 / 状态 ===== */
header { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 24px; animation: rise .35s ease both; }
h1 { font-size: 22px; font-weight: 700; margin: 0; letter-spacing: .2px; }
h2 { font-size: 15px; font-weight: 700; margin: 0; }
.sub { font-size: 12px; color: #6e6e73; margin-top: 4px; }
.pill { padding: 8px 16px; border-radius: 999px; font-size: 12px; font-weight: 600; color: #248a3d; white-space: nowrap; transition: all .25s ease; }
.pill.off { color: #b25e09; }
.dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #30d158; margin-right: 6px; box-shadow: 0 0 8px rgba(48,209,88,.7); transition: all .25s; animation: pulse 2s infinite; }
.pill.off .dot { background: #ff9f0a; box-shadow: 0 0 8px rgba(255,159,10,.7); }
@keyframes pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.35); } }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.label { font-size: 11px; color: #86868b; letter-spacing: .8px; font-weight: 600; }
.big { font-size: 26px; font-weight: 700; margin: 8px 0 4px; letter-spacing: -.4px; word-break: break-all; }
.small { font-size: 12px; color: #6e6e73; }
.desc { font-size: 13px; color: #6e6e73; line-height: 1.6; margin: 8px 0 16px; }
.card-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.notice { font-size: 13px; font-weight: 600; padding: 12px 16px; border-radius: 16px; background: rgba(255,255,255,.5); border: 1px solid rgba(255,255,255,.65); margin: 8px 0; transition: all .25s; }
.notice.warn { color: #b25e09; } .notice.err { color: #c0392b; }

/* ===== 行列表（替代 table） ===== */
.rows { display: flex; flex-direction: column; }
.rowline { display: flex; align-items: center; gap: 12px; padding: 12px 4px; border-bottom: 1px solid rgba(0,0,0,.05); font-size: 13px; transition: background .18s ease, padding-left .18s ease; border-radius: 8px; }
.rowline:last-child { border-bottom: none; }
.rowline:hover { background: rgba(255,255,255,.45); padding-left: 8px; }
.mark { width: 20px; height: 20px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 800; background: rgba(142,142,147,.2); color: #6e6e73; transition: transform .2s; }
.mark.ok { background: rgba(48,209,88,.2); color: #248a3d; }
.mark.bad { background: rgba(255,69,58,.15); color: #c0392b; }
.rowline:hover .mark { transform: scale(1.15); }
.row-main { flex: 1; min-width: 0; }
.row-main small { display: block; color: #b25e09; font-size: 12px; margin-top: 2px; }
.row-val { font-weight: 600; text-align: right; }
.row-best { color: #86868b; font-size: 12px; white-space: nowrap; }
.probe { display: flex; gap: 4px; flex-wrap: wrap; }
.probe span { width: 8px; height: 8px; border-radius: 50%; background: rgba(255,69,58,.5); transition: transform .18s; }
.probe span.ok { background: #30d158; }
.probe span:hover { transform: scale(1.5); }

/* ===== 按钮 / 输入（封装，无原生样式） ===== */
.btn { appearance: none; padding: 10px 20px; border: 1px solid rgba(255,255,255,.7); background: rgba(255,255,255,.55); color: #1d1d1f; border-radius: 999px; cursor: pointer; font-weight: 600; font-size: 13px; font-family: inherit; box-shadow: 0 2px 10px rgba(60,80,120,.08), inset 0 1px 0 #fff; transition: all .18s ease; }
.btn:hover { background: rgba(255,255,255,.85); transform: translateY(-1px); box-shadow: 0 6px 16px rgba(60,80,120,.14), inset 0 1px 0 #fff; }
.btn:active { transform: scale(.95); box-shadow: 0 1px 4px rgba(60,80,120,.1); }
.btn:focus-visible { outline: 2px solid rgba(0,122,255,.5); outline-offset: 2px; }
.btn.primary { background: rgba(255,255,255,.9); }
.btn.danger { color: #c0392b; }
.btn.danger:hover { background: rgba(255,69,58,.12); }
.btn.sm { padding: 7px 14px; font-size: 12px; }
.btn.block { width: 100%; padding: 13px; font-size: 14px; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 16px; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 600; color: #6e6e73; }
.field.wide { grid-column: 1 / -1; }
.field input { appearance: none; width: 100%; padding: 12px 16px; border: 1px solid rgba(255,255,255,.65); border-radius: 16px; background: rgba(255,255,255,.5); color: #1d1d1f; font-family: inherit; font-size: 14px; outline: none; transition: all .2s ease; }
.field input::placeholder { color: #aeaeb2; }
.field input:hover { background: rgba(255,255,255,.7); }
.field input:focus { background: rgba(255,255,255,.92); border-color: rgba(0,122,255,.45); box-shadow: 0 0 0 4px rgba(0,122,255,.12); transform: translateY(-1px); }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }

/* 自定义下拉 */
.gsel { position: relative; }
.gsel-btn { appearance: none; width: 100%; display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border: 1px solid rgba(255,255,255,.65); border-radius: 16px; background: rgba(255,255,255,.5); color: #1d1d1f; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer; outline: none; transition: all .2s ease; }
.gsel-btn:hover { background: rgba(255,255,255,.7); }
.gsel-btn.open { background: rgba(255,255,255,.92); border-color: rgba(0,122,255,.45); box-shadow: 0 0 0 4px rgba(0,122,255,.12); }
.gsel-btn:active { transform: scale(.98); }
.gsel-arrow { color: #86868b; transition: transform .22s ease; }
.gsel-btn.open .gsel-arrow { transform: rotate(180deg); }
.gsel-menu { position: absolute; top: calc(100% + 8px); left: 0; right: 0; z-index: 50; border-radius: 18px; padding: 6px; display: flex; flex-direction: column; gap: 2px; background: rgba(250,252,255,.82); }
.gsel-item { appearance: none; border: none; background: transparent; text-align: left; padding: 11px 14px; border-radius: 12px; font-family: inherit; font-size: 14px; color: #1d1d1f; cursor: pointer; transition: all .16s ease; }
.gsel-item:hover { background: rgba(255,255,255,.9); transform: translateX(3px); }
.gsel-item:active { transform: scale(.98); }
.gsel-item.on { background: rgba(0,122,255,.12); color: #0066d6; font-weight: 700; }

/* 自定义开关 */
.gswitch { appearance: none; width: 48px; height: 28px; flex: none; border-radius: 999px; border: 1px solid rgba(255,255,255,.7); background: rgba(142,142,147,.3); cursor: pointer; padding: 2px; transition: all .25s ease; }
.gswitch:hover { transform: scale(1.06); }
.gswitch:active { transform: scale(.94); }
.gswitch.on { background: #30d158; }
.gswitch-thumb { display: block; width: 22px; height: 22px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.18); transition: transform .28s cubic-bezier(.3,1.4,.4,1); }
.gswitch.on .gswitch-thumb { transform: translateX(20px); }
.switch-label { font-size: 12px; color: #6e6e73; font-weight: 600; }

/* ===== 账号卡片 ===== */
.acc-list { display: flex; flex-direction: column; gap: 8px; }
.acc { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; padding: 16px; border-radius: 18px; background: rgba(255,255,255,.35); border: 1px solid rgba(255,255,255,.55); transition: all .22s ease; animation: rise .3s ease both; }
.acc:hover { background: rgba(255,255,255,.6); transform: translateY(-1px); box-shadow: 0 6px 18px rgba(60,80,120,.1); }
.acc.current { background: rgba(255,255,255,.7); border-color: rgba(48,209,88,.4); }
.acc-name { font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; }
.tag { font-size: 11px; font-weight: 700; color: #248a3d; background: rgba(48,209,88,.18); padding: 2px 10px; border-radius: 999px; }
.acc-info .small { margin-top: 4px; }
.acc-ops { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* ===== 日志 ===== */
.logs { background: rgba(255,255,255,.4); border: 1px solid rgba(255,255,255,.6); border-radius: 18px; padding: 16px; height: 56vh; overflow: auto; font-size: 12px; line-height: 1.7; font-family: ui-monospace, 'SF Mono', monospace; }
.logline { display: flex; gap: 10px; padding: 3px 8px; border-radius: 8px; transition: background .15s ease; word-break: break-all; }
.logline:hover { background: rgba(255,255,255,.6); }
.log-time { color: #aeaeb2; flex: none; }
.log-level { flex: none; font-weight: 700; min-width: 36px; }
.logline.warn .log-level { color: #b25e09; }
.logline.error .log-level { color: #c0392b; }
.logline.info .log-level { color: #248a3d; }

/* ===== 设密/登录 ===== */
.card.auth { max-width: 400px; margin: 12vh auto 0; display: flex; flex-direction: column; gap: 16px; padding: 36px 32px; }
.card.auth h1 { text-align: center; font-size: 24px; }
.auth-sub { color: #6e6e73; font-size: 13px; text-align: center; margin: -8px 0 4px; }
.center { text-align: center; color: #6e6e73; }

/* ===== 底部导航 ===== */
.dock { position: fixed; left: 50%; transform: translateX(-50%); bottom: 24px; display: flex; gap: 4px; padding: 6px; border-radius: 999px; z-index: 60; transition: box-shadow .25s ease; }
.dock:hover { box-shadow: 0 12px 36px rgba(60,80,120,.18), inset 0 1px 0 rgba(255,255,255,.8); }
.dock button { appearance: none; border: none; background: transparent; color: #6e6e73; padding: 9px 22px; border-radius: 999px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: all .2s ease; }
.dock button:hover { color: #1d1d1f; background: rgba(255,255,255,.55); transform: translateY(-1px); }
.dock button:active { transform: scale(.93); }
.dock button.on { background: rgba(255,255,255,.92); color: #1d1d1f; box-shadow: 0 2px 10px rgba(60,80,120,.14); }

/* ===== 移动端 ===== */
@media (max-width: 640px) {
  .wrap { padding: 24px 16px 112px; }
  .grid2, .form-grid { grid-template-columns: 1fr; }
  .card { padding: 20px; border-radius: 20px; }
  .dock button { padding: 9px 14px; }
  .row-best { display: none; }
  .acc { flex-direction: column; align-items: flex-start; }
  .big { font-size: 22px; }
}
</style>
