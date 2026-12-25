<template>
<section class="page" id="page-logs" :class="{active:S.page==='logs'}">
  <div class="page-head">
    <p class="eyebrow">Logs</p>
    <h2>隧道日志</h2>
    <p>warp-svc 与管理台的运行日志，保留最新 1000 条。默认<b>自动滚动到最新</b>，想慢慢看时点「暂停自动滚动」。</p>
  </div>
  <div class="log-tools">
    <div class="log-search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
      <input class="input" v-model="query" placeholder="搜索日志内容…">
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button v-for="f in filters" :key="f.v" class="chip" :class="{active:filter===f.v}" @click="filter=f.v">{{ f.label }}</button>
    </div>
    <div class="live-row"><span>实时</span>
      <button class="switch" role="switch" :aria-checked="S.logLive" aria-label="实时日志" @click="toggleLive"><span class="knob"></span></button>
    </div>
    <button class="btn btn-ghost btn-sm toggle-btn" :class="{active:autoScroll}" type="button" :aria-pressed="autoScroll" @click="setAutoScroll(!autoScroll,true)">
      <span v-html="autoScroll?IC.pause:IC.scrollDown"></span><span>{{ autoScroll?'暂停自动滚动':'开启自动滚动' }}</span>
    </button>
    <button class="btn btn-ghost btn-sm" style="height:44px;border-radius:999px" @click="download">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M6 11l6 6 6-6M4 21h16"/></svg>导出
    </button>
    <button class="btn btn-ghost btn-sm" style="height:44px;border-radius:999px" @click="askClear">清空</button>
  </div>
  <div class="term-wrap">
    <div class="term">
      <div class="term-head"><i></i><i></i><i></i><span class="mono"><span class="hide-m">vh-warp — </span>warp-svc.log</span>
        <span class="scroll-state" :class="{paused:!autoScroll}"><i></i><span>{{ autoScroll?'自动滚动中':'已暂停' }}</span></span>
        <span class="mono log-count">{{ filtered.length }} / {{ S.logs.length }} 行</span></div>
      <!-- 响应式数组增量 append + key=id：已有行节点不重渲染、不闪；新行从底部进入，
           自动滚动开启时平滑滚到底部，已有日志整体被顶上去 -->
      <div class="term-body" id="log-body" ref="bodyEl" @scroll="onScroll">
        <div v-if="!filtered.length" class="log-empty">没有匹配的日志</div>
        <div v-for="l in filtered" :key="l.id" class="log-line" :class="{fresh:freshLogIds.has(l.id)}" :data-id="l.id">
          <span class="log-time">{{ l.time }}</span><span class="log-lv" :class="l.level">[{{ l.level }}]</span><span class="log-msg" v-html="linkify(l.message)"></span>
        </div>
      </div>
    </div>
    <button class="jump-latest" :class="{show:!autoScroll&&unseen>0}" type="button" @click="setAutoScroll(true,false)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v13M6 11l6 6 6-6M5 21h14"/></svg>
      <span>{{ unseen>0?unseen+' 条新日志 · 回到最新':'回到最新日志' }}</span>
    </button>
  </div>
</section>
</template>
<script setup>
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { S, IC, toast, confirmModal, clearLogs, onLogAppend, freshLogIds } from '../store.js'

const filters=[{v:'all',label:'全部'},{v:'info',label:'Info'},{v:'warn',label:'Warn'},{v:'error',label:'Error'}]
const filter=ref('all'), query=ref('')
const autoScroll=ref(true), unseen=ref(0)
const bodyEl=ref(null)
let guardUntil=0, animId=null

const filtered=computed(()=>{
  const q=query.value.trim().toLowerCase()
  return S.logs.filter(l=>(filter.value==='all'||l.level===filter.value)&&(!q||l.message.toLowerCase().includes(q)))
})
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function linkify(msg){
  return esc(msg).replace(/(https?:\/\/[^\s<]+)/g,'<a class="log-link" href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
}
/* 平滑顶升：新日志 append 后，用 rAF 缓动把 scrollTop 推到底部，
   已有日志整体平滑上移，新日志从底部进入；不跳、不闪 */
function smoothToBottom(){
  const body=bodyEl.value; if(!body)return
  const start=body.scrollTop, end=body.scrollHeight-body.clientHeight
  if(end<=start+1){ guardUntil=Date.now()+120; body.scrollTop=Math.max(start,end); return }
  if(animId)cancelAnimationFrame(animId)
  const t0=performance.now(), dur=Math.min(520,240+(end-start)*0.6)
  guardUntil=Date.now()+dur+150
  const step=t=>{
    const p=Math.min(1,(t-t0)/dur), ease=1-Math.pow(1-p,3)
    body.scrollTop=start+(end-start)*ease
    if(p<1)animId=requestAnimationFrame(step)
    else animId=null
  }
  animId=requestAnimationFrame(step)
}
function jumpToBottom(){
  const body=bodyEl.value; if(!body)return
  guardUntil=Date.now()+150; body.scrollTop=body.scrollHeight
}
function setAutoScroll(on,announce){
  autoScroll.value=on
  if(on){ unseen.value=0; nextTick(smoothToBottom) }
  if(announce)toast(on?'自动滚动已开启':'自动滚动已暂停',
    on?'新日志会自动滚动到最新':'新日志不会打扰你看当前内容','info')
}
function onScroll(){
  if(Date.now()<guardUntil)return
  const body=bodyEl.value
  const dist=body.scrollHeight-body.scrollTop-body.clientHeight
  if(autoScroll.value&&dist>90){autoScroll.value=false;unseen.value=0}
  else if(!autoScroll.value&&dist<24){autoScroll.value=true;unseen.value=0}
}
onLogAppend(count=>{
  if(autoScroll.value) nextTick(smoothToBottom)
  else unseen.value+=count
})
watch(()=>S.page,p=>{ if(p==='logs'&&autoScroll.value)nextTick(jumpToBottom) })
watch([filter,query],()=>{ if(autoScroll.value)nextTick(jumpToBottom) })
onMounted(()=>nextTick(jumpToBottom))

function toggleLive(){
  S.logLive=!S.logLive
  toast(S.logLive?'实时日志已开启':'实时日志已暂停','','info')
}
function download(){
  const text=S.logs.map(l=>l.time+' ['+l.level+'] '+l.message).join('\n')
  const blob=new Blob([text],{type:'text/plain;charset=utf-8'})
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='vh-warp.log';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
  toast('日志已导出','vh-warp.log · '+S.logs.length+' 行')
}
function askClear(e){
  const btn=e.currentTarget
  confirmModal({title:'清空日志？',desc:'当前展示的日志将被清空，不影响隧道运行。',okText:'清空',danger:true,icon:IC.trash,
    onOk:()=>clearLogs(btn)})
}
</script>
