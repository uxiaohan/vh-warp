<script setup>
import { ref, computed, onMounted, onUnmounted, defineComponent, h, Transition } from 'vue'

/* Toast：只报真实结果 */
const toasts = ref([]); let toastId = 0
function toast(text, type = 'info') {
  const id = ++toastId
  toasts.value.push({ id, text, type, leaving: false })
  setTimeout(() => dismissToast(id), 3400)
}
function dismissToast(id) {
  const t = toasts.value.find(x => x.id === id); if (!t) return
  t.leaving = true
  setTimeout(() => { toasts.value = toasts.value.filter(x => x.id !== id) }, 260)
}

/* 封装下拉（无原生 select） */
const GSelect = defineComponent({
  props: { modelValue: String, options: Array },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const open = ref(false), root = ref(null)
    const label = () => props.options.find(o => o.value === props.modelValue)?.label || props.modelValue
    const onDoc = e => { if (open.value && root.value && !root.value.contains(e.target)) open.value = false }
    const onKey = e => { if (e.key === 'Escape') open.value = false }
    onMounted(() => { document.addEventListener('click', onDoc); document.addEventListener('keydown', onKey) })
    onUnmounted(() => { document.removeEventListener('click', onDoc); document.removeEventListener('keydown', onKey) })
    return () => h('div', { class: 'gsel', ref: root }, [
      h('button', { type: 'button', class: ['gsel-btn', open.value ? 'open' : ''], 'aria-haspopup': 'listbox', 'aria-expanded': open.value, onClick: () => { open.value = !open.value } },
        [h('span', label()), h('span', { class: 'gsel-arrow' }, '▾')]),
      h(Transition, { name: 'pop' }, { default: () => open.value
        ? h('div', { class: 'gsel-menu', role: 'listbox' }, props.options.map(o => h('button', {
            type: 'button', key: o.value, role: 'option', 'aria-selected': o.value === props.modelValue,
            class: ['gsel-item', o.value === props.modelValue ? 'on' : ''],
            onClick: () => { emit('update:modelValue', o.value); open.value = false },
          }, o.label)))
        : null }),
    ])
  },
})
const GSwitch = defineComponent({
  props: { modelValue: Boolean }, emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('button', { type: 'button', class: ['gswitch', props.modelValue ? 'on' : ''], role: 'switch', 'aria-checked': props.modelValue,
      onClick: () => emit('update:modelValue', !props.modelValue) }, [h('span', { class: 'gswitch-thumb' })])
  },
})

const view = ref('loading')
const password = ref(''), password2 = ref('')
const status = ref(null), accounts = ref([]), logs = ref([])
const form = ref({ name: '', type: 'zero_trust', team: '', license_key: '' })
const pendingAuth = ref(null) // { accountId, name, authUrl }
const enrollToken = ref('')
const pwdForm = ref({ oldPassword: '', newPassword: '' })
const logFilter = ref('all'), logQuery = ref('')
const busy = ref(false)
const loading = ref(null) // { key, text } 被点击按钮 loading，其他按钮同步禁用
let loadingCount = 0, loadingStart = 0, timer = null
const btnText = (key, label) => loading.value?.key === key ? loading.value.text : label
async function withLoading(key, text, fn) {
  if (loadingCount === 0) { loading.value = { key, text }; loadingStart = Date.now() }
  else if (loading.value) { loading.value.key = key; loading.value.text = text }
  loadingCount++; busy.value = true
  try { return await fn() }
  finally {
    loadingCount--
    if (loadingCount === 0) {
      const wait = Math.max(0, 300 - (Date.now() - loadingStart)) // 最小显示 300ms 防闪烁
      if (wait) await new Promise(r => setTimeout(r, wait))
      loading.value = null; busy.value = false
    }
  }
}

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !['login', 'setup', 'loading'].includes(view.value)) view.value = 'login'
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
  try { await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: password.value }) }); view.value = 'status'; refresh() }
  catch (e) { toast(e.message, 'error') }
}
async function logout() { await api('/api/auth/logout', { method: 'POST' }); view.value = 'login' }
async function refresh() {
  try {
    status.value = await api('/api/status')
    accounts.value = await api('/api/accounts')
    if (view.value === 'logs') logs.value = await api('/api/logs?limit=300')
    const p = accounts.value.find(a => a.pending)
    if (p && !pendingAuth.value) pendingAuth.value = { accountId: p.id, name: p.name, authUrl: '' }
    if (!p && pendingAuth.value && status.value.currentAccount?.id === pendingAuth.value.accountId) pendingAuth.value = null
  } catch {}
}
function go(v) { view.value = v; refresh() }
async function act(path, method = 'POST', body, okText, loadingText = '处理中…', key = path) {
  if (loading.value) return
  return withLoading(key, loadingText, async () => {
    try {
      const r = await api(path, { method, body: body ? JSON.stringify(body) : undefined })
      if (r.ok === false) toast(r.error || '操作未成功，查看日志', 'error')
      else if (okText) toast(okText, 'success')
      await refresh(); return r
    } catch (e) { toast(e.message, 'error') }
  })
}

/* 添加账号：内嵌表单，ZT 直接跳授权，添加后默认切换 */
async function addAccount() {
  if (!form.value.name.trim()) return toast('请填写账号名称', 'error')
  if (form.value.type === 'zero_trust' && !form.value.team.trim()) return toast('请填写团队名', 'error')
  // 同步打开空白标签，避免弹窗拦截；拿到授权链接后跳转
  if (loading.value) return
  const tab = form.value.type === 'zero_trust' ? window.open('about:blank', '_blank') : null
  return withLoading('add', '添加中…', async () => {
  try {
    const r = await api('/api/accounts', { method: 'POST', body: JSON.stringify(form.value) })
    const name = form.value.name
    form.value = { name: '', type: form.value.type, team: '', license_key: '' }
    if (r.needsAuth) {
      pendingAuth.value = { accountId: r.id, name, authUrl: r.authUrl || '' }
      if (tab && r.authUrl) tab.location.href = r.authUrl; else if (tab) tab.close()
      toast('已打开 Cloudflare 授权页，授权后粘贴回调链接', 'info')
    } else {
      if (tab) tab.close()
      toast(r.switched ? `已添加并切换到 ${name}` : (r.error || `已添加 ${name}，隧道未连通`), r.switched ? 'success' : 'error')
    }
    refresh()
  } catch (e) { if (tab) tab.close(); toast(e.message, 'error') }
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
      if (tab && r.authUrl) tab.location.href = r.authUrl; else if (tab) tab.close()
      toast('已打开 Cloudflare 授权页，授权后粘贴回调链接')
    } else {
      if (tab) tab.close()
      toast(r.ok ? `已切换到 ${a.name}` : (r.error || '切换未成功，已回滚'), r.ok ? 'success' : 'error')
    }
    refresh()
  } catch (e) { if (tab) tab.close(); toast(e.message, 'error') }
  })
}
async function submitCallback() {
  const v = enrollToken.value.trim()
  if (!v.startsWith('com.cloudflare.warp://')) return toast('请粘贴 com.cloudflare.warp:// 开头的整条链接', 'error')
  if (loading.value) return
  return withLoading('callback', '提交中…', async () => {
  try {
    const r = await api('/api/warp/registration-token', { method: 'POST', body: JSON.stringify({ tokenUrl: v }) })
    if (r.ok) { toast('授权完成，隧道已连通', 'success'); enrollToken.value = ''; pendingAuth.value = null }
    else toast('授权提交未成功：回调链接可能已过期，重新切换账号获取新授权链接', 'error')
    refresh()
  } catch (e) { toast(e.message, 'error') }
  })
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
  try { await api('/api/accounts/' + a.id, { method: 'PUT', body: JSON.stringify({ enabled: v }) }); refresh() }
  catch (e) { toast(e.message, 'error') }
}
async function recheckTeam(a) {
  if (loading.value) return
  return withLoading('recheck-' + a.id, '检测中…', async () => {
  try { a.teamCheck = await api(`/api/accounts/${a.id}/team-check`, { method: 'POST' }); toast(a.teamCheck.ok ? `${a.name} Team 检测正常` : `${a.name} Team 检测有异常项`, a.teamCheck.ok ? 'success' : 'error') }
  catch (e) { toast(e.message, 'error') }
  })
}
async function changePwd() {
  if (loading.value) return
  return withLoading('changepwd', '修改中…', async () => {
  try { await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwdForm.value) }); toast('密码已修改', 'success'); pwdForm.value = { oldPassword: '', newPassword: '' } }
  catch (e) { toast(e.message, 'error') }
  })
}
const typeLabel = t => ({ zero_trust: 'Zero Trust', consumer: '普通免费', warp_plus: 'WARP+' }[t] || t)
const typeOptions = [
  { value: 'zero_trust', label: 'Zero Trust' },
  { value: 'consumer', label: '普通免费' },
  { value: 'warp_plus', label: 'WARP+' },
]
const filteredLogs = computed(() => logs.value.filter(l =>
  (logFilter.value === 'all' || l.level === logFilter.value) &&
  (!logQuery.value || l.message.toLowerCase().includes(logQuery.value.toLowerCase()))))
const uptimeText = computed(() => {
  const s = status.value?.uptimeSec || 0
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60)
  return d ? `${d} 天 ${h} 小时` : h ? `${h} 小时 ${m} 分` : `${m} 分钟`
})
onMounted(() => { checkAuth(); timer = setInterval(() => { if (!['setup', 'login', 'loading'].includes(view.value)) refresh() }, 5000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="wrap">
    <div class="toasts">
      <div v-for="t in toasts" :key="t.id" class="toast" :class="[t.type, { leaving: t.leaving }]" @click="dismissToast(t.id)">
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
        <footer class="foot"><a href="https://github.com/uxiaohan/vh-warp" target="_blank" rel="noopener">github.com/uxiaohan/vh-warp</a> · vh-warp</footer>
      </div>

      <div v-else key="main" class="main">
        <header>
          <div>
            <h1>Vh-Warp 管理台</h1>
            <div class="sub">{{ status?.currentAccount ? status.currentAccount.name + ' · ' : '' }}MASQUE · 全局模式</div>
          </div>
          <div class="pill" :class="{ off: !status?.warpOn }"><span class="dot"></span>{{ status?.warpOn ? '已连接' : '未连接' }}</div>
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
                <div class="label">探活延迟</div>
                <div class="big">{{ status.probeMs ? status.probeMs + ' ms' : '—' }}</div>
                <div class="small">已运行 {{ uptimeText }}</div>
                <div class="spark"><span v-for="(p, i) in status.probeHistory.slice(-24)" :key="i" :class="{ ok: p.ok }" :style="{ height: (p.ok ? 18 : 6) + 'px' }"></span></div>
              </div>
            </div>
            <div class="card">
              <h2>节点信息</h2>
              <div v-if="status.allFailed" class="notice err">全部账号探活失败，容灾重试中</div>
              <div class="rows">
                <div class="rowline"><span class="row-main">当前账号</span><span class="row-val">{{ status.currentAccount ? status.currentAccount.name + '（' + typeLabel(status.currentAccount.type) + '）' : '未启用' }}</span></div>
                <div class="rowline"><span class="row-main">Web 端口</span><span class="row-val">{{ status.webPort }}</span></div>
                <div class="rowline"><span class="row-main">代理端口（SOCKS5 + HTTP）</span><span class="row-val">{{ status.proxyPort }}</span></div>
                <div class="rowline"><span class="row-main">WARP 客户端</span><span class="row-val">{{ status.available ? '可用' : '不可用' }}</span></div>
                <div class="rowline"><span class="row-main">隧道</span><span class="row-val">{{ status.warpOn ? '已连接 warp=' + (status.warpValue || 'on') : '未连接' }}</span></div>
                <div class="rowline"><span class="row-main">最近探活</span><span class="row-val">{{ status.lastProbeAt ? new Date(status.lastProbeAt).toLocaleTimeString() : '—' }} {{ status.lastProbeOk ? '✓' : '✗' }}</span></div>
                <div class="rowline"><span class="row-main">探活历史</span>
                  <span class="probe"><span v-for="(p, i) in status.probeHistory" :key="i" :class="{ ok: p.ok }" :title="p.at"></span></span>
                </div>
              </div>
              <div class="actions">
                <button class="btn primary" :disabled="!!loading" @click="act('/api/warp/restart', 'POST', null, 'WARP 已重启', '重启中…', 'restart')"><span v-if="loading?.key === 'restart'" class="btn-spinner"></span>{{ btnText('restart', '重启 WARP') }}</button>
                <button class="btn" :disabled="!!loading" @click="act('/api/warp/connect', 'POST', null, '已连接', '连接中…', 'connect')"><span v-if="loading?.key === 'connect'" class="btn-spinner"></span>{{ btnText('connect', '连接') }}</button>
                <button class="btn" :disabled="!!loading" @click="act('/api/warp/disconnect', 'POST', null, '已断开', '断开中…', 'disconnect')"><span v-if="loading?.key === 'disconnect'" class="btn-spinner"></span>{{ btnText('disconnect', '断开') }}</button>
                <button class="btn" :disabled="!!loading" @click="act('/api/status/probe', 'POST', null, '探活完成', '探活中…', 'probe')"><span v-if="loading?.key === 'probe'" class="btn-spinner"></span>{{ btnText('probe', '立即探活') }}</button>
              </div>
            </div>
          </section>

          <section v-else-if="view === 'accounts'" key="accounts" class="stack">
            <div class="card">
              <h2>添加账号</h2>
              <p class="desc">添加后默认自动切换到新账号。Zero Trust 点添加直接打开 Cloudflare 授权页。</p>
              <div class="form-grid">
                <label class="field"><span>名称</span><input v-model="form.name" placeholder="如 我的 Team 账号"></label>
                <div class="field"><span>类型</span><GSelect v-model="form.type" :options="typeOptions" /></div>
                <label v-if="form.type === 'zero_trust'" class="field"><span>团队名</span><input v-model="form.team" placeholder="如 uxiaohan"></label>
                <label v-if="form.type === 'warp_plus'" class="field wide"><span>WARP+ 许可证密钥</span><input v-model="form.license_key" placeholder="xxxx-xxxx-xxxx"></label>
              </div>
              <div class="actions"><button class="btn primary" :disabled="!!loading" @click="addAccount"><span v-if="loading?.key === 'add'" class="btn-spinner"></span>{{ btnText('add', '添加账号') }}</button></div>

              <transition name="pop">
                <div v-if="pendingAuth" class="callback">
                  <div class="callback-title">完成授权：{{ pendingAuth.name }}</div>
                  <p class="desc">在打开的 Cloudflare 页面登录并确认授权，浏览器会跳转到 com.cloudflare.warp:// 开头的链接。容器没有桌面环境，这个链接无法自动唤起，请复制整条链接粘贴到下面提交。</p>
                  <div v-if="pendingAuth.authUrl" class="actions" style="margin:0 0 12px">
                    <a class="btn sm" :href="pendingAuth.authUrl" target="_blank" rel="noopener">重新打开授权页</a>
                  </div>
                  <label class="field"><span>回调链接</span><input v-model="enrollToken" placeholder="com.cloudflare.warp://..." @keyup.enter="submitCallback"></label>
                  <div class="actions"><button class="btn primary" :disabled="!!loading" @click="submitCallback"><span v-if="loading?.key === 'callback'" class="btn-spinner"></span>{{ btnText('callback', '提交授权') }}</button></div>
                </div>
              </transition>
            </div>

            <div class="card">
              <h2>账号列表</h2>
              <p class="desc">顺序即容灾优先级，探活失败自动切换下一个启用账号。</p>
              <div v-if="!accounts.length" class="notice">暂无账号，在上方添加。</div>
              <div class="acc-list">
                <div v-for="a in accounts" :key="a.id" class="acc" :class="{ current: a.current }">
                  <div class="acc-top">
                    <div class="acc-info">
                      <div class="acc-name">{{ a.name }}
                        <span v-if="a.current" class="tag">当前</span>
                        <span v-if="a.pending" class="tag warn">待授权</span>
                      </div>
                      <div class="small">{{ typeLabel(a.type) }}{{ a.team ? ' · ' + a.team : '' }}</div>
                    </div>
                    <div class="acc-ops">
                      <span class="switch-label">容灾</span>
                      <GSwitch :model-value="!!a.enabled" @update:model-value="v => toggleEnabled(a, v)" />
                      <button class="btn sm" @click="move(a, -1)">↑</button>
                      <button class="btn sm" @click="move(a, 1)">↓</button>
                      <button v-if="a.pending" class="btn sm primary" :disabled="!!loading" @click="switchTo(a)"><span v-if="loading?.key === 'switch-' + a.id" class="btn-spinner"></span>{{ btnText('switch-' + a.id, '继续授权') }}</button>
                      <button v-else class="btn sm primary" :disabled="!!loading" @click="switchTo(a)"><span v-if="loading?.key === 'switch-' + a.id" class="btn-spinner"></span>{{ btnText('switch-' + a.id, '切换') }}</button>
                      <button class="btn sm danger" :disabled="!!loading" @click="act('/api/accounts/' + a.id, 'DELETE', null, '账号已删除', '删除中…', 'delete-' + a.id)"><span v-if="loading?.key === 'delete-' + a.id" class="btn-spinner"></span>{{ btnText('delete-' + a.id, '删除') }}</button>
                    </div>
                  </div>
                  <div v-if="a.type === 'zero_trust' && a.teamCheck" class="team-check">
                    <div class="team-head">
                      <span>Team 检测 · <b :class="a.teamCheck.ok ? 'ok-t' : 'bad-t'">{{ a.teamCheck.ok ? '正常' : '有异常项' }}</b></span>
                      <button class="btn sm" :disabled="!!loading" @click="recheckTeam(a)"><span v-if="loading?.key === 'recheck-' + a.id" class="btn-spinner"></span>{{ btnText('recheck-' + a.id, '重新检测') }}</button>
                    </div>
                    <div class="rows">
                      <div v-for="i in a.teamCheck.items" :key="i.key" class="rowline">
                        <span class="mark" :class="{ ok: i.ok === true, bad: i.ok === false }">{{ i.ok === true ? '✓' : i.ok === false ? '✗' : '•' }}</span>
                        <span class="row-main">{{ i.label }}<small v-if="i.ok === false && i.hint">{{ i.hint }}</small></span>
                        <span class="row-val">{{ i.current }}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section v-else-if="view === 'logs'" key="logs" class="stack">
            <div class="card">
              <div class="card-head"><h2>日志</h2>
                <div class="log-tools">
                  <GSelect v-model="logFilter" :options="[{value:'all',label:'全部'},{value:'info',label:'info'},{value:'warn',label:'warn'},{value:'error',label:'error'}]" />
                  <input v-model="logQuery" class="search" placeholder="搜索">
                </div>
              </div>
              <div class="logs">
                <div v-for="l in filteredLogs" :key="l.id" class="logline" :class="l.level">
                  <span class="log-time">{{ new Date(l.created_at).toLocaleTimeString() }}</span>
                  <span class="log-level">{{ l.level }}</span>
                  <span>{{ l.message }}</span>
                </div>
                <div v-if="!filteredLogs.length" class="small">暂无日志</div>
              </div>
            </div>
          </section>

          <section v-else-if="view === 'settings'" key="settings" class="stack">
            <div class="card">
              <h2>修改管理员密码</h2>
              <div class="form-grid" style="margin-top:16px">
                <label class="field"><span>旧密码</span><input v-model="pwdForm.oldPassword" type="password" placeholder="••••••••"></label>
                <label class="field"><span>新密码（最少 8 位）</span><input v-model="pwdForm.newPassword" type="password" placeholder="••••••••" @keyup.enter="changePwd"></label>
              </div>
              <div class="actions"><button class="btn primary" :disabled="!!loading" @click="changePwd"><span v-if="loading?.key === 'changepwd'" class="btn-spinner"></span>{{ btnText('changepwd', '修改密码') }}</button></div>
            </div>
          </section>
        </transition>

        <footer class="foot"><a href="https://github.com/uxiaohan/vh-warp" target="_blank" rel="noopener">github.com/uxiaohan/vh-warp</a> · vh-warp</footer>

        <nav class="dock">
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
/* cult-ui 风格：暖灰底、白卡细边框、黑色胶囊按钮、浮动 Dock */
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body { margin: 0; min-height: 100vh; color: #171717; background: #f4f3f0;
  background-image: radial-gradient(rgba(0,0,0,.07) 1px, transparent 1px); background-size: 22px 22px;
  font-family: -apple-system, 'SF Pro Display', 'PingFang SC', 'Inter', sans-serif; letter-spacing: -.01em; }
::selection { background: rgba(0,0,0,.85); color: #fff; }
*::-webkit-scrollbar { width: 8px; height: 8px; }
*::-webkit-scrollbar-thumb { background: rgba(0,0,0,.22); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
*::-webkit-scrollbar-track { background: transparent; }

.wrap { max-width: 960px; margin: 0 auto; padding: 36px 24px 128px; }
.stack { display: flex; flex-direction: column; gap: 16px; }
.card { position: relative; background: #fff; border: 1px solid rgba(0,0,0,.08); border-radius: 20px; padding: 24px;
  box-shadow: 0 1px 2px rgba(0,0,0,.04), 0 12px 32px -16px rgba(0,0,0,.14);
  transition: transform .25s ease, box-shadow .25s ease; animation: rise .35s ease both; }
.card:focus-within { z-index: 30; }
.card:hover { transform: translateY(-2px); box-shadow: 0 2px 4px rgba(0,0,0,.05), 0 20px 40px -16px rgba(0,0,0,.18); }
@keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
.fade-enter-active, .fade-leave-active { transition: opacity .22s ease, transform .22s ease; }
.fade-enter-from { opacity: 0; transform: translateY(8px); }
.fade-leave-to { opacity: 0; transform: translateY(-6px); }
.pop-enter-active, .pop-leave-active { transition: opacity .2s ease, transform .2s ease; transform-origin: top center; }
.pop-enter-from, .pop-leave-to { opacity: 0; transform: scale(.97) translateY(-4px); }

/* 按钮 Loading：旋转指示 + 文案变化，统一 UI */
.btn-spinner { width: 14px; height: 14px; flex: none; margin-right: 8px; border-radius: 50%;
  border: 2px solid rgba(0,0,0,.15); border-top-color: currentColor; animation: spin .7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.btn:disabled { cursor: wait; }
.btn:has(.btn-spinner) { opacity: .88; }

/* Toast：黑胶囊 */
.toasts { position: fixed; top: 20px; left: 50%; transform: translateX(-50%); z-index: 100; display: flex; flex-direction: column; align-items: center; gap: 8px; width: min(92vw, 460px); pointer-events: none; }
.toast { pointer-events: auto; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 12px 18px; border-radius: 999px;
  background: #171717; color: #fafafa; font-size: 13px; font-weight: 600; box-shadow: 0 16px 40px -12px rgba(0,0,0,.45);
  animation: toast-in .3s cubic-bezier(.2,.9,.3,1.2) both; transition: opacity .26s ease, transform .26s ease; }
.toast.leaving { opacity: 0; transform: translateY(-10px) scale(.96); }
@keyframes toast-in { from { opacity: 0; transform: translateY(-16px) scale(.94); } to { opacity: 1; transform: translateY(0) scale(1); } }
.toast-icon { width: 20px; height: 20px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 800; background: rgba(255,255,255,.18); color: #fff; }
.toast.success .toast-icon { background: #30d158; }
.toast.error .toast-icon { background: #ff453a; }

header { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 24px; animation: rise .35s ease both; }
h1 { font-size: 22px; font-weight: 750; margin: 0; letter-spacing: -.03em; }
h2 { font-size: 15px; font-weight: 700; margin: 0; letter-spacing: -.02em; }
.sub { font-size: 12px; color: #737373; margin-top: 4px; }
.pill { display: flex; align-items: center; padding: 8px 16px; border-radius: 999px; font-size: 12px; font-weight: 600;
  background: #fff; border: 1px solid rgba(0,0,0,.08); color: #15803d; white-space: nowrap; transition: all .25s ease; }
.pill.off { color: #b45309; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: #22c55e; margin-right: 7px; box-shadow: 0 0 0 4px rgba(34,197,94,.15); animation: pulse 2s infinite; }
.pill.off .dot { background: #f59e0b; box-shadow: 0 0 0 4px rgba(245,158,11,.15); }
@keyframes pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.3); } }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.spark { display: flex; align-items: flex-end; gap: 3px; height: 22px; margin-top: 12px; }
.spark span { flex: 1; border-radius: 3px 3px 0 0; background: rgba(239,68,68,.5); transition: height .3s ease, transform .18s ease; }
.spark span.ok { background: rgba(34,197,94,.75); }
.spark span:hover { transform: scaleY(1.25); }
.label { font-size: 11px; color: #a3a3a3; letter-spacing: .08em; font-weight: 650; text-transform: uppercase; }
.big { font-size: 27px; font-weight: 750; margin: 8px 0 4px; letter-spacing: -.04em; word-break: break-all; }
.small { font-size: 12px; color: #737373; }
.desc { font-size: 13px; color: #737373; line-height: 1.65; margin: 8px 0 16px; }
.card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
.notice { font-size: 13px; font-weight: 600; padding: 12px 16px; border-radius: 14px; background: #fafafa; border: 1px solid rgba(0,0,0,.07); margin: 8px 0; }
.notice.err { color: #b91c1c; background: #fef2f2; }
.foot { text-align: center; font-size: 12px; color: #a3a3a3; margin-top: 28px; }
.foot a { color: #525252; text-decoration: none; font-weight: 600; transition: color .18s; }
.foot a:hover { color: #171717; text-decoration: underline; }

.rows { display: flex; flex-direction: column; }
.rowline { display: flex; align-items: center; gap: 12px; padding: 11px 6px; border-bottom: 1px solid rgba(0,0,0,.05); font-size: 13px; border-radius: 8px; transition: background .18s ease, padding-left .18s ease; }
.rowline:last-child { border-bottom: none; }
.rowline:hover { background: #fafafa; padding-left: 10px; }
.mark { width: 20px; height: 20px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 800; background: rgba(0,0,0,.06); color: #737373; transition: transform .2s; }
.mark.ok { background: rgba(34,197,94,.15); color: #15803d; }
.mark.bad { background: rgba(239,68,68,.12); color: #b91c1c; }
.rowline:hover .mark { transform: scale(1.15); }
.row-main { flex: 1; min-width: 0; }
.row-main small { display: block; color: #b45309; font-size: 12px; margin-top: 2px; line-height: 1.5; }
.row-val { font-weight: 650; text-align: right; font-variant-numeric: tabular-nums; }
.probe { display: flex; gap: 4px; flex-wrap: wrap; }
.probe span { width: 8px; height: 8px; border-radius: 50%; background: rgba(239,68,68,.55); transition: transform .18s; }
.probe span.ok { background: #22c55e; }
.probe span:hover { transform: scale(1.5); }

/* 按钮：黑胶囊主按钮 */
.btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; padding: 10px 20px;
  border: 1px solid rgba(0,0,0,.1); background: #fff; color: #171717; border-radius: 999px; cursor: pointer;
  font-weight: 650; font-size: 13px; font-family: inherit; text-decoration: none; transition: all .18s ease; }
.btn:hover { transform: translateY(-1px); box-shadow: 0 8px 20px -8px rgba(0,0,0,.3); border-color: rgba(0,0,0,.2); }
.btn:active { transform: scale(.95); }
.btn:focus-visible { outline: 2px solid rgba(0,0,0,.5); outline-offset: 2px; }
.btn.primary { background: #171717; color: #fafafa; border-color: #171717; }
.btn.primary:hover { background: #262626; }
.btn.danger { color: #b91c1c; }
.btn.danger:hover { background: #fef2f2; border-color: rgba(239,68,68,.35); }
.btn.sm { padding: 7px 14px; font-size: 12px; }
.btn.block { width: 100%; padding: 13px; font-size: 14px; }
.btn:disabled { opacity: .5; pointer-events: none; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 16px; }

.field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 650; color: #525252; }
.field.wide { grid-column: 1 / -1; }
.field input, .search { appearance: none; width: 100%; padding: 12px 16px; border: 1px solid rgba(0,0,0,.1); border-radius: 14px;
  background: #fafafa; color: #171717; font-family: inherit; font-size: 14px; outline: none; transition: all .2s ease; }
.field input::placeholder, .search::placeholder { color: #a3a3a3; }
.field input:hover, .search:hover { border-color: rgba(0,0,0,.22); }
.field input:focus, .search:focus { background: #fff; border-color: #171717; box-shadow: 0 0 0 4px rgba(0,0,0,.07); }
.search { width: 140px; padding: 9px 14px; font-size: 13px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }

.gsel { position: relative; min-width: 120px; }
.gsel-btn { appearance: none; width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 12px 16px; border: 1px solid rgba(0,0,0,.1); border-radius: 14px; background: #fafafa; color: #171717;
  font-family: inherit; font-size: 14px; font-weight: 550; cursor: pointer; outline: none; transition: all .2s ease; }
.gsel-btn:hover { border-color: rgba(0,0,0,.22); }
.gsel-btn.open { background: #fff; border-color: #171717; box-shadow: 0 0 0 4px rgba(0,0,0,.07); }
.gsel-btn:active { transform: scale(.98); }
.gsel-arrow { color: #a3a3a3; transition: transform .22s ease; }
.gsel-btn.open .gsel-arrow { transform: rotate(180deg); }
.gsel-menu { position: absolute; top: calc(100% + 8px); left: 0; right: 0; z-index: 50; border-radius: 16px; padding: 6px;
  display: flex; flex-direction: column; gap: 2px; background: #fff; border: 1px solid rgba(0,0,0,.09);
  box-shadow: 0 24px 48px -16px rgba(0,0,0,.28); }
.gsel-item { appearance: none; border: none; background: transparent; text-align: left; padding: 11px 14px; border-radius: 11px;
  font-family: inherit; font-size: 14px; color: #171717; cursor: pointer; transition: all .16s ease; }
.gsel-item:hover { background: #f5f5f4; transform: translateX(3px); }
.gsel-item:active { transform: scale(.98); }
.gsel-item.on { background: #171717; color: #fafafa; font-weight: 700; }

.gswitch { appearance: none; width: 48px; height: 28px; flex: none; border-radius: 999px; border: 1px solid rgba(0,0,0,.1);
  background: rgba(0,0,0,.14); cursor: pointer; padding: 2px; transition: all .25s ease; }
.gswitch:hover { transform: scale(1.06); }
.gswitch:active { transform: scale(.94); }
.gswitch.on { background: #171717; }
.gswitch-thumb { display: block; width: 22px; height: 22px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.2); transition: transform .28s cubic-bezier(.3,1.4,.4,1); }
.gswitch.on .gswitch-thumb { transform: translateX(20px); }
.switch-label { font-size: 12px; color: #737373; font-weight: 650; }

/* 账号卡片 + Team 检测 */
.acc-list { display: flex; flex-direction: column; gap: 10px; }
.acc { padding: 16px; border-radius: 16px; background: #fafafa; border: 1px solid rgba(0,0,0,.07); transition: all .22s ease; animation: rise .3s ease both; }
.acc:hover { background: #fff; transform: translateY(-1px); box-shadow: 0 12px 28px -14px rgba(0,0,0,.2); }
.acc.current { background: #fff; border-color: rgba(34,197,94,.45); }
.acc-top { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.acc-name { font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tag { font-size: 11px; font-weight: 700; color: #15803d; background: rgba(34,197,94,.14); padding: 2px 10px; border-radius: 999px; }
.tag.warn { color: #b45309; background: rgba(245,158,11,.16); }
.acc-info .small { margin-top: 4px; }
.acc-ops { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.team-check { margin-top: 14px; padding-top: 12px; border-top: 1px dashed rgba(0,0,0,.1); }
.team-head { display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 650; margin-bottom: 4px; }
.ok-t { color: #15803d; } .bad-t { color: #b91c1c; }
.callback { margin-top: 18px; padding: 18px; border-radius: 16px; background: #fffbeb; border: 1px solid rgba(245,158,11,.4); }
.callback-title { font-weight: 750; font-size: 14px; }

/* 日志 */
.log-tools { display: flex; gap: 8px; align-items: center; }
.log-tools .gsel-btn { padding: 9px 14px; font-size: 13px; }
.logs { background: #171717; border-radius: 16px; padding: 16px; height: 56vh; overflow: auto; font-size: 12px; line-height: 1.75;
  font-family: ui-monospace, 'SF Mono', monospace; color: #e5e5e5; }
.logline { display: flex; gap: 10px; padding: 3px 8px; border-radius: 8px; transition: background .15s ease; word-break: break-all; }
.logline:hover { background: rgba(255,255,255,.08); }
.log-time { color: #737373; flex: none; }
.log-level { flex: none; font-weight: 700; min-width: 38px; }
.logline.warn .log-level { color: #fbbf24; }
.logline.error .log-level { color: #f87171; }
.logline.info .log-level { color: #4ade80; }
.logs .small { color: #a3a3a3; }

/* 设密/登录 */
.card.auth { max-width: 400px; margin: 11vh auto 0; display: flex; flex-direction: column; gap: 16px; padding: 36px 32px 24px; }
.card.auth h1 { text-align: center; font-size: 24px; }
.auth-sub { color: #737373; font-size: 13px; text-align: center; margin: -8px 0 4px; }
.center { text-align: center; color: #737373; }

/* 浮动 Dock */
.dock { position: fixed; left: 50%; transform: translateX(-50%); bottom: 24px; display: flex; gap: 4px; padding: 6px;
  border-radius: 999px; z-index: 60; background: rgba(255,255,255,.86); backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%); border: 1px solid rgba(0,0,0,.09);
  box-shadow: 0 20px 44px -16px rgba(0,0,0,.35); transition: box-shadow .25s ease; }
.dock:hover { box-shadow: 0 26px 52px -16px rgba(0,0,0,.42); }
.dock button { appearance: none; border: none; background: transparent; color: #737373; padding: 9px 22px; border-radius: 999px;
  font-family: inherit; font-size: 13px; font-weight: 650; cursor: pointer; transition: all .2s ease; }
.dock button:hover { color: #171717; background: rgba(0,0,0,.05); transform: translateY(-2px) scale(1.05); }
.dock button:active { transform: scale(.93); }
.dock button.on { background: #171717; color: #fafafa; }

@media (max-width: 640px) {
  .wrap { padding: 24px 16px 116px; }
  .grid2, .form-grid { grid-template-columns: 1fr; }
  .card { padding: 20px; border-radius: 18px; }
  .dock button { padding: 9px 13px; }
  .acc-top { flex-direction: column; align-items: flex-start; }
  .big { font-size: 23px; }
  .search { width: 110px; }
}
</style>
