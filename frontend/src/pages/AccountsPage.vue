<template>
<section class="page" id="page-accounts" :class="{active:S.page==='accounts'}">
  <div class="page-head page-head-row">
    <div>
      <p class="eyebrow">Accounts</p>
      <h2>多账号，随时切换。</h2>
      <p>共 <b>{{ S.accounts.length }}</b> 个账号。列表顺序就是<b>容灾顺序</b>：当前账号失效时，按顺序依次切换到下一个。用上移 / 下移调整顺位，添加成功后自动切换到新账号。</p>
    </div>
    <button class="btn btn-primary" type="button" @click="S.addOpen=true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      添加账号
    </button>
  </div>
  <div class="acc-caption">
    <b>账号列表</b>
    <span class="pill mono">容灾顺位 1 → <span>{{ S.accounts.length }}</span></span>
    <span>顺位越靠前，容灾时越先被启用</span>
  </div>
  <div class="acc-list" id="acc-list">
    <article v-for="(a,idx) in S.accounts" :key="a.id" class="card acc" :class="{'is-active':a.active}" :data-acc-id="a.id">
      <div class="reorder" role="group" :aria-label="'容灾顺位 '+(idx+1)+'，调整顺序'">
        <button type="button" class="move-btn" data-move-up :disabled="idx===0"
          :aria-label="'上移「'+a.name+'」，提高容灾顺位'" title="上移，提高容灾顺位"
          @click="moveAccount(a.id,-1)" v-html="IC.chevUp"></button>
        <span class="rank-num mono" :title="'容灾顺位 '+(idx+1)">{{ idx+1 }}</span>
        <button type="button" class="move-btn" data-move-down :disabled="idx===S.accounts.length-1"
          :aria-label="'下移「'+a.name+'」，降低容灾顺位'" title="下移，降低容灾顺位"
          @click="moveAccount(a.id,1)" v-html="IC.chevDown"></button>
      </div>
      <div class="acc-ava" v-html="TYPE[a.type].icon"></div>
      <div class="acc-main">
        <div class="acc-name"><span class="nm" :title="a.name">{{ a.name }}</span><span class="badge" :class="a.type">{{ TYPE[a.type].label }}</span>
          <span v-if="a.active" class="pill ok hide-m" style="height:22px;font-size:11px"><span class="dot"></span>使用中</span>
          <span v-if="a.pending" class="pill warn" style="height:22px;font-size:11px"><span class="dot"></span>待授权</span>
        </div>
        <div class="acc-detail mono" :title="a.detail">{{ a.detail }}</div>
        <div v-if="a.type!=='zero'" class="acc-meta"><span class="m-text" :title="a.meta">{{ a.meta }}</span></div>
        <div v-else class="acc-meta">
          <span v-html="IC.shield"></span>
          <span class="m-text" :title="teamTip(a)">Team 检测 · {{ teamSummary(a).summary }}</span>
          <span class="pill" :class="teamSummary(a).ok?'ok':'warn'" style="height:22px;font-size:11px"><span class="dot"></span>{{ teamSummary(a).ok?'正常':'异常' }}</span>
          <button type="button" class="recheck-btn" aria-label="重新检测 Team 状态" title="重新检测" @click="recheckAccount(a,$event.currentTarget)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;color:currentColor"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>
            <span>重新检测</span>
          </button>
        </div>
      </div>
      <div class="acc-actions">
        <button v-if="a.active" class="btn btn-ghost btn-sm" disabled>当前账号</button>
        <button v-else-if="a.pending" class="btn btn-primary btn-sm" @click="switchAccount(a,$event.currentTarget)">打开授权链接</button>
        <button v-else class="btn btn-primary btn-sm" @click="askSwitch(a,$event.currentTarget)">切换到此账号</button>
        <button class="btn btn-danger btn-sm" @click="deleteAccount(a,$event.currentTarget)">
          <span v-html="trashIcon"></span>删除
        </button>
      </div>
    </article>
    <div v-if="!S.accounts.length" class="card panel" style="text-align:center;color:var(--ink2)">还没有账号，点右上角「添加账号」开始。</div>
  </div>
</section>
</template>
<script setup>
import { S, TYPE, IC, teamSummary, recheckAccount, switchAccount, moveAccount, deleteAccount, confirmModal } from '../store.js'
const trashIcon = IC.trash.replace('<svg','<svg width="14" height="14"')
function teamTip(a){
  const r=teamSummary(a)
  return 'Team 检测：'+r.summary+(r.hints.length?'。'+r.hints.join(' '):'')
}
function askSwitch(a,btn){
  confirmModal({title:'切换到「'+a.name+'」？',desc:'隧道将断开并以该账号重新连接，代理地址 :'+S.proxyPort+' 不变。',okText:'切换并重连',icon:TYPE[a.type].icon,
    onOk:()=>switchAccount(a,btn)})
}
</script>
