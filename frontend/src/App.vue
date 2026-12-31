<template>
<AuthView v-if="!S.authed" />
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
        <span :class="topCls"><span class="dot"></span><span>{{ topText }}</span></span>
        <button class="icon-btn" aria-label="切换深浅色" @click="toggleTheme" v-html="dark?IC.sun:IC.moon"></button>
        <button class="icon-btn" aria-label="退出登录" @click="logout">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>
        </button>
      </div>
    </div>
  </header>

  <main class="wrap">
    <div class="stale-bar" :class="{show:S.stale}" role="alert">
      <span class="dot"></span>与管理台后端断开连接，页面数据已过期，恢复后自动刷新
    </div>
    <StatusPage v-show="S.page==='status'" />
    <AccountsPage v-show="S.page==='accounts'" />
    <LogsPage v-show="S.page==='logs'" />
    <SettingsPage v-show="S.page==='settings'" />
    <footer class="foot">
      <div class="foot-row">
        <span class="foot-tag"><span class="dot"></span><b>Vh-Warp 管理台</b></span>
        <a class="foot-tag" href="https://github.com/uxiaohan/vh-warp" target="_blank" rel="noopener noreferrer" aria-label="Vh-Warp Github：Vh-Warp（新窗口打开）">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>
          <span>Vh-Warp Github：<b>Vh-Warp</b></span>
          <svg class="ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>
        </a>
      </div>
    </footer>
  </main>

  <nav class="dock-wrap" aria-label="主导航">
    <div class="dock" id="dock">
      <button class="dock-btn" :class="{active:S.page==='status'}" data-page="status" @click="goPage('status')">
        <span class="tip">状态</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
        <small>状态</small>
      </button>
      <button class="dock-btn" :class="{active:S.page==='accounts'}" data-page="accounts" @click="goPage('accounts')">
        <span class="tip">账号</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <small>账号</small>
      </button>
      <button class="dock-btn" :class="{active:S.page==='logs'}" data-page="logs" @click="goPage('logs')">
        <span class="tip">日志</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 17 6-6-6-6M12 19h8"/></svg>
        <small>日志</small>
      </button>
      <button class="dock-btn" :class="{active:S.page==='settings'}" data-page="settings" @click="goPage('settings')">
        <span class="tip">设置</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M2 12h3M19 12h3M4.9 19.1l2.2-2.2M16.9 7.1l2.2-2.2"/></svg>
        <small>设置</small>
      </button>
    </div>
  </nav>
</div>

<AddAccountModal />

<!-- 确认弹窗：点空白 / Esc 不关闭，只能点 X（无取消按钮）或确认 -->
<div class="overlay" :class="{open:!!S.modal}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
  <div class="modal" v-if="S.modal">
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px">
      <div class="m-icon" :class="{danger:S.modal.danger}" v-html="S.modal.icon||IC.info"></div>
      <button class="modal-close" type="button" aria-label="关闭弹窗" @click="closeModal">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <h3 id="modal-title">{{ S.modal.title }}</h3>
    <p>{{ S.modal.desc }}</p>
    <div v-if="S.modal.kind==='connections'">
      <input class="conn-search" v-model="connQuery" type="search" placeholder="搜索设备名或 IP" aria-label="搜索设备">
      <div class="conn-modal-list">
        <div v-for="(c,i) in filteredClients" :key="c.ip" class="conn-row" :style="{animationDelay:(Math.min(i,14)*22)+'ms'}">
          <i class="conn-dot"></i>
          <span class="conn-id"><b>{{ c.name||c.ip }}</b><small v-if="c.name" class="mono">{{ c.ip }}</small></span>
          <template v-if="aliasEditIp===c.ip">
            <input class="alias-input" v-model="aliasDraft" maxlength="40" placeholder="设备备注名" aria-label="设备备注名"
              @keyup.enter="saveAlias(c)" @keyup.esc="aliasEditIp=''">
            <button type="button" class="alias-btn" @click="saveAlias(c)">保存</button>
          </template>
          <template v-else>
            <span class="conn-meta">{{ c.count }} 条 · 在线 {{ fmtOnline(c.since,S.now) }}</span>
            <button type="button" class="alias-btn" @click="startAlias(c)">{{ c.alias?'改名':'备注' }}</button>
          </template>
        </div>
        <div v-if="!filteredClients.length" class="conn-empty">没有匹配的设备</div>
      </div>
    </div>
    <div class="m-actions" v-if="S.modal.kind!=='connections'">
      <button class="btn" :class="S.modal.danger?'btn-danger':'btn-primary'" ref="modalOk" @click="modalConfirm">{{ S.modal.okText||'确认' }}</button>
    </div>
  </div>
</div>

<div id="toasts" aria-live="polite">
  <div v-for="t in S.toasts" :key="t.id" class="toast" :class="{in:t.in,out:t.out}">
    <span class="t-ic" v-html="toastIcon(t.type)"></span>
    <span class="t-msg">{{ t.msg }}<span v-if="t.sub" class="t-sub">{{ t.sub }}</span></span>
  </div>
</div>
</template>
<script setup>
import { computed, ref, watch, nextTick, onMounted } from 'vue'
import AuthView from './components/AuthView.vue'
import AddAccountModal from './components/AddAccountModal.vue'
import StatusPage from './pages/StatusPage.vue'
import AccountsPage from './pages/AccountsPage.vue'
import LogsPage from './pages/LogsPage.vue'
import SettingsPage from './pages/SettingsPage.vue'
import { S, IC, conn, goPage, logout, toggleTheme, effectiveDark, closeModal, initAuth, fmtOnline, api, toast, refreshStatus } from './store.js'

const dark=computed(()=>{ void S.theme; return effectiveDark() })
const fail=computed(()=>S.status?.failStreak||0)
const topCls=computed(()=>S.stale?'pill bad':conn.value==='connected'?(fail.value>0?'pill warn':'pill ok')
  :conn.value==='connecting'?'pill warn':'pill bad')
const topText=computed(()=>S.stale?'后端已断开':conn.value==='connected'?(fail.value>0?('探活失败 '+fail.value+' / 3'):'已连接')
  :conn.value==='connecting'?'连接中':'未连接')
const connQuery=ref('')
const filteredClients=computed(()=>{
  const raw=S.status?.connections?.clients
  const list=(Array.isArray(raw)?raw:[]).filter(c=>c&&c.count>0&&c.ip).sort((a,b)=>b.count-a.count)
  const q=connQuery.value.trim().toLowerCase()
  return q?list.filter(c=>(c.name||'').toLowerCase().includes(q)||c.ip.includes(q)):list
})
const aliasEditIp=ref(''), aliasDraft=ref('')
function startAlias(c){ aliasEditIp.value=c.ip; aliasDraft.value=c.alias||'' }
async function saveAlias(c){
  try{ await api('/api/devices/alias',{method:'POST',body:{ip:c.ip,name:aliasDraft.value.trim()}})
    aliasEditIp.value=''; toast(aliasDraft.value.trim()?'备注已保存':'备注已清除','','info'); refreshStatus().catch(()=>{}) }
  catch(e){ toast('备注保存失败',e.message,'error') }
}
const modalOk=ref(null)
watch(()=>S.modal,m=>{ if(m)nextTick(()=>setTimeout(()=>modalOk.value?.focus(),120)) })
function modalConfirm(){ const cb=S.modal?.onOk; closeModal(); if(cb)cb() }
function toastIcon(type){ return type==='error'?IC.x:type==='warn'?IC.warn:type==='info'?IC.info:IC.check }
onMounted(initAuth)
</script>
