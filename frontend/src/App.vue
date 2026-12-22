<script setup>
import { ref, onMounted, onUnmounted } from 'vue'

const view = ref('loading') // setup | login | status | accounts | logs | settings
const password = ref(''), password2 = ref(''), authError = ref('')
const status = ref(null), accounts = ref([]), logs = ref([]), settings = ref({})
const form = ref({ name: '', type: 'zero_trust', team: '', email: '', license_key: '' })
const cfForm = ref({ cf_account_id: '', cf_api_token: '' })
const enrollToken = ref('')
const pwdForm = ref({ oldPassword: '', newPassword: '' })
const msg = ref('')
let timer = null

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && view.value !== 'login') { view.value = 'login' }
  if (!res.ok) throw new Error(data.error || res.status)
  return data
}
async function checkAuth() {
  const s = await api('/api/auth/state')
  if (!s.hasPassword) view.value = 'setup'
  else if (!s.loggedIn) view.value = 'login'
  else { view.value = 'status'; refresh() }
}
async function setup() {
  authError.value = ''
  if (password.value.length < 8) return authError.value = '密码最少 8 位'
  if (password.value !== password2.value) return authError.value = '两次密码不一致'
  try { await api('/api/auth/setup', { method: 'POST', body: JSON.stringify({ password: password.value }) }); view.value = 'status'; refresh() }
  catch (e) { authError.value = e.message }
}
async function login() {
  authError.value = ''
  try { await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: password.value }) }); view.value = 'status'; refresh() }
  catch (e) { authError.value = e.message }
}
async function logout() { await api('/api/auth/logout', { method: 'POST' }); view.value = 'login' }
async function refresh() {
  try {
    status.value = await api('/api/status')
    accounts.value = await api('/api/accounts')
    if (view.value === 'logs') logs.value = await api('/api/logs?limit=200')
    if (view.value === 'settings') { settings.value = await api('/api/settings'); cfForm.value.cf_account_id = settings.value.cf_account_id || '' }
  } catch {}
}
function go(v) { view.value = v; refresh() }
async function act(path, method = 'POST', body) {
  msg.value = '执行中…'
  try { const r = await api(path, { method, body: body ? JSON.stringify(body) : undefined }); msg.value = r.ok === false ? '失败，查看日志' : '完成'; refresh() }
  catch (e) { msg.value = e.message }
}
async function addAccount() {
  try { await api('/api/accounts', { method: 'POST', body: JSON.stringify(form.value) }); form.value = { name: '', type: 'zero_trust', team: '', email: '', license_key: '' }; refresh() }
  catch (e) { msg.value = e.message }
}
async function move(acc, dir) {
  const list = [...accounts.value]
  const i = list.findIndex(a => a.id === acc.id), j = i + dir
  if (j < 0 || j >= list.length) return
  await api(`/api/accounts/${list[i].id}`, { method: 'PUT', body: JSON.stringify({ priority: j }) })
  await api(`/api/accounts/${list[j].id}`, { method: 'PUT', body: JSON.stringify({ priority: i }) })
  refresh()
}
async function saveCf() { await act('/api/settings', 'PUT', cfForm.value); cfForm.value.cf_api_token = '' }
async function changePwd() {
  try { await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwdForm.value) }); msg.value = '密码已修改'; pwdForm.value = { oldPassword: '', newPassword: '' } }
  catch (e) { msg.value = e.message }
}
const typeLabel = t => ({ zero_trust: 'Zero Trust', consumer: '普通免费', warp_plus: 'WARP+' }[t] || t)
onMounted(() => { checkAuth(); timer = setInterval(() => { if (!['setup', 'login', 'loading'].includes(view.value)) refresh() }, 5000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="wrap">
    <div v-if="view === 'loading'" class="card center">加载中…</div>

    <div v-else-if="view === 'setup' || view === 'login'" class="card auth">
      <h1>WARP 节点管理</h1>
      <p v-if="view === 'setup'">首次访问，请设置管理员密码（最少 8 位）</p>
      <input v-model="password" type="password" placeholder="密码" @keyup.enter="view === 'setup' ? setup() : login()">
      <input v-if="view === 'setup'" v-model="password2" type="password" placeholder="再次输入密码" @keyup.enter="setup()">
      <p v-if="authError" class="err">{{ authError }}</p>
      <button class="primary" @click="view === 'setup' ? setup() : login()">{{ view === 'setup' ? '设置密码' : '登录' }}</button>
    </div>

    <template v-else>
      <header>
        <div>
          <h1>WARP 节点</h1>
          <div class="sub">{{ status?.currentAccount ? status.currentAccount.name + ' · ' : '' }}MASQUE · 全局模式</div>
        </div>
        <div class="pill" :class="{ off: !status?.warpOn }"><span class="dot"></span>{{ status?.warpOn ? '已连接' : '未连接' }}</div>
      </header>
      <p v-if="msg" class="msg">{{ msg }}</p>

      <section v-if="view === 'status' && status">
        <div class="card" v-if="status.cfCheck">
          <h2>Cloudflare 配置检查</h2>
          <p v-if="!status.cfCheck.configured" class="warn">{{ status.cfCheck.error }}</p>
          <p v-else-if="status.cfCheck.error" class="err">{{ status.cfCheck.error }}</p>
          <table v-else>
            <tr v-for="i in status.cfCheck.items" :key="i.key">
              <td>{{ i.ok === true ? '✓' : i.ok === false ? '✗' : '•' }}</td>
              <td>{{ i.label }}</td><td>{{ i.current }}</td><td>最佳: {{ i.best }}</td>
              <td class="hint" v-if="i.ok !== true">{{ i.hint }}</td><td v-else></td>
            </tr>
          </table>
          <button @click="act('/api/cf-check')">重新检查</button>
        </div>
        <div class="card">
          <h2>连接状态</h2>
          <p v-if="status.allFailed" class="err">全部账号探活失败，容灾重试中</p>
          <table>
            <tr><td>WARP 客户端</td><td>{{ status.available ? '可用' : '不可用' }}</td></tr>
            <tr><td>隧道</td><td>{{ status.warpOn ? '已连接 (warp=on)' : '未连接' }}</td></tr>
            <tr><td>出口 IP</td><td>{{ status.exitIp || '-' }}</td></tr>
            <tr><td>当前账号</td><td>{{ status.currentAccount ? status.currentAccount.name + ' (' + typeLabel(status.currentAccount.type) + ')' : '-' }}</td></tr>
            <tr><td>运行时长</td><td>{{ Math.floor(status.uptimeSec / 60) }} 分钟</td></tr>
            <tr><td>最近探活</td><td>{{ status.lastProbeAt || '-' }} {{ status.lastProbeOk ? '✓' : '✗' }}</td></tr>
            <tr><td>探活历史</td><td><span v-for="(p, i) in status.probeHistory" :key="i" :title="p.at">{{ p.ok ? '●' : '○' }}</span></td></tr>
          </table>
          <div class="row">
            <button class="primary" @click="act('/api/warp/restart')">重启 WARP</button>
            <button @click="act('/api/warp/connect')">连接</button>
            <button @click="act('/api/warp/disconnect')">断开</button>
            <button @click="act('/api/status/probe')">立即探活</button>
          </div>
        </div>
      </section>

      <section v-if="view === 'accounts'">
        <div class="card">
          <h2>账号列表（顺序即容灾优先级）</h2>
          <table>
            <tr><th>名称</th><th>类型</th><th>团队/邮箱</th><th>容灾</th><th>操作</th></tr>
            <tr v-for="a in accounts" :key="a.id" :class="{ current: status?.currentAccount?.id === a.id }">
              <td>{{ a.name }}{{ status?.currentAccount?.id === a.id ? ' (当前)' : '' }}</td>
              <td>{{ typeLabel(a.type) }}</td>
              <td>{{ a.team }} {{ a.email }}</td>
              <td><input type="checkbox" :checked="!!a.enabled" @change="act('/api/accounts/' + a.id, 'PUT', { enabled: $event.target.checked })"></td>
              <td class="row">
                <button @click="move(a, -1)">↑</button><button @click="move(a, 1)">↓</button>
                <button @click="act('/api/accounts/' + a.id + '/switch')">切换</button>
                <button class="danger" @click="act('/api/accounts/' + a.id, 'DELETE')">删除</button>
              </td>
            </tr>
          </table>
        </div>
        <div class="card">
          <h2>添加账号</h2>
          <input v-model="form.name" placeholder="名称">
          <select v-model="form.type">
            <option value="zero_trust">Zero Trust</option>
            <option value="consumer">普通免费</option>
            <option value="warp_plus">WARP+</option>
          </select>
          <input v-if="form.type === 'zero_trust'" v-model="form.team" placeholder="团队名 (如 uxiaohan)">
          <input v-if="form.type === 'zero_trust'" v-model="form.email" placeholder="邮箱 (可选)">
          <input v-if="form.type === 'warp_plus'" v-model="form.license_key" placeholder="WARP+ 许可证密钥">
          <button class="primary" @click="addAccount">添加</button>
        </div>
        <div class="card">
          <h2>Zero Trust 授权完成</h2>
          <p>切换到 Zero Trust 账号后，日志里会出现授权链接。浏览器打开并登录后，在成功页查看源代码，复制 com.cloudflare.warp:// 开头的链接粘贴到这里提交。</p>
          <input v-model="enrollToken" placeholder="com.cloudflare.warp://...">
          <button class="primary" @click="act('/api/warp/registration-token', 'POST', { tokenUrl: enrollToken }); enrollToken = ''">提交授权</button>
        </div>
      </section>

      <section v-if="view === 'logs'" class="card">
        <h2>日志</h2>
        <pre class="logs"><div v-for="l in logs" :key="l.id">[{{ l.created_at }}] [{{ l.level }}] {{ l.message }}</div></pre>
      </section>

      <section v-if="view === 'settings'">
        <div class="card">
          <h2>Cloudflare 配置检查</h2>
          <p>填入 API Token 后自动校验 Zero Trust 后台是否为最佳状态。Token 需 Zero Trust 读取权限。</p>
          <input v-model="cfForm.cf_account_id" placeholder="Account ID">
          <input v-model="cfForm.cf_api_token" type="password" :placeholder="settings.cf_api_token_set ? 'API Token (已设置，留空不改)' : 'API Token'">
          <button class="primary" @click="saveCf">保存并检查</button>
        </div>
        <div class="card">
          <h2>修改密码</h2>
          <input v-model="pwdForm.oldPassword" type="password" placeholder="旧密码">
          <input v-model="pwdForm.newPassword" type="password" placeholder="新密码 (最少 8 位)">
          <button class="primary" @click="changePwd">修改</button>
        </div>
      </section>

      <nav class="dock">
        <button :class="{ on: view === 'status' }" @click="go('status')">状态</button>
        <button :class="{ on: view === 'accounts' }" @click="go('accounts')">账号</button>
        <button :class="{ on: view === 'logs' }" @click="go('logs')">日志</button>
        <button :class="{ on: view === 'settings' }" @click="go('settings')">设置</button>
        <button @click="logout">退出</button>
      </nav>
    </template>
  </div>
</template>

<style>
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; font-family: -apple-system, 'SF Pro Display', 'PingFang SC', sans-serif; color: #1d1d1f; background: linear-gradient(160deg, #eef1f6, #dde5ef 60%, #e8eef5); background-attachment: fixed; }
.wrap { max-width: 920px; margin: 0 auto; padding: 26px 20px 110px; }
header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
h1 { font-size: 21px; font-weight: 700; margin: 0; letter-spacing: .2px; }
h2 { font-size: 15px; font-weight: 700; margin: 0 0 10px; }
.sub { font-size: 12px; color: #6e6e73; margin-top: 2px; }
.glass, .card, .pill, .dock { background: rgba(255,255,255,.45); backdrop-filter: blur(24px) saturate(160%); -webkit-backdrop-filter: blur(24px) saturate(160%); border: 1px solid rgba(255,255,255,.65); box-shadow: 0 4px 24px rgba(60,80,120,.08), inset 0 1px 0 rgba(255,255,255,.8); }
.card { border-radius: 22px; padding: 20px; margin: 12px 0; }
.card.auth { max-width: 380px; margin: 12vh auto; display: flex; flex-direction: column; gap: 10px; padding: 28px; }
.card.auth h1 { text-align: center; }
.card.auth p { color: #6e6e73; font-size: 13px; text-align: center; margin: 0; }
.center { text-align: center; color: #6e6e73; }
.pill { padding: 7px 15px; border-radius: 999px; font-size: 12px; font-weight: 600; color: #248a3d; white-space: nowrap; }
.pill.off { color: #b25e09; }
.dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #30d158; margin-right: 6px; }
.pill.off .dot { background: #ff9f0a; }
button { padding: 9px 18px; border: 1px solid rgba(255,255,255,.7); background: rgba(255,255,255,.55); color: #1d1d1f; border-radius: 999px; cursor: pointer; font-weight: 600; font-size: 13px; font-family: inherit; box-shadow: 0 2px 10px rgba(60,80,120,.08), inset 0 1px 0 #fff; transition: transform .12s, background .12s; }
button:hover { background: rgba(255,255,255,.75); }
button:active { transform: scale(.96); }
button.primary { background: rgba(255,255,255,.85); }
button.danger { color: #c0392b; }
.dock { position: fixed; left: 50%; transform: translateX(-50%); bottom: 22px; display: flex; gap: 4px; padding: 5px; border-radius: 999px; z-index: 10; }
.dock button { border: none; background: transparent; box-shadow: none; color: #6e6e73; padding: 8px 20px; }
.dock button.on { background: rgba(255,255,255,.85); color: #1d1d1f; box-shadow: 0 2px 8px rgba(60,80,120,.12); }
input, select { display: block; width: 100%; padding: 11px 14px; margin: 6px 0; border: 1px solid rgba(255,255,255,.65); border-radius: 14px; background: rgba(255,255,255,.5); color: #1d1d1f; font-family: inherit; font-size: 14px; outline: none; }
input:focus, select:focus { background: rgba(255,255,255,.8); border-color: rgba(255,255,255,.9); }
input[type=checkbox] { width: auto; accent-color: #248a3d; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
td, th { padding: 10px 8px; border-bottom: 1px solid rgba(0,0,0,.06); text-align: left; vertical-align: top; }
th { color: #86868b; font-size: 11px; letter-spacing: .6px; font-weight: 600; }
tr.current { background: rgba(255,255,255,.5); }
.row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
td.row { margin-top: 0; }
.err { color: #c0392b; } .warn { color: #b25e09; font-weight: 600; } .msg { color: #6e6e73; font-size: 13px; }
.hint { color: #b25e09; font-size: 12px; }
.logs { background: rgba(255,255,255,.4); color: #3a3a3c; padding: 16px; border-radius: 16px; border: 1px solid rgba(255,255,255,.6); height: 60vh; overflow: auto; font-size: 12px; line-height: 1.7; font-family: ui-monospace, 'SF Mono', monospace; }
p { font-size: 13px; color: #3a3a3c; line-height: 1.6; }
@media (max-width: 640px) { .dock button { padding: 8px 13px; } .wrap { padding: 20px 14px 110px; } }
</style>
