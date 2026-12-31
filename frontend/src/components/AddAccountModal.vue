<template>
<!-- 弹窗点空白 / Esc 不关闭，只能点 X 关闭（无取消按钮） -->
<div class="overlay" :class="{open:S.addOpen}" role="dialog" aria-modal="true" aria-labelledby="add-modal-title">
  <div class="modal wide" ref="modalEl">
    <div class="add-modal-head">
      <div class="m-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>
      </div>
      <div class="am-title">
        <h3 id="add-modal-title">添加账号<span class="badge" :class="S.addType">{{ TYPE[S.addType].label }}</span></h3>
        <p>{{ sub }}</p>
      </div>
      <button class="modal-close" type="button" aria-label="关闭添加账号弹窗" :disabled="S.addBusy" @click="close">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <form v-if="!S.pendingAuth" class="add-form" novalidate @submit.prevent="submit">
      <div class="field">
        <label id="add-type-label">账号类型</label>
        <div class="select" :class="{open:selectOpen}" ref="selectEl">
          <button type="button" class="select-btn" aria-haspopup="listbox" :aria-expanded="selectOpen" aria-labelledby="add-type-label"
            @click.stop="selectOpen=!selectOpen">
            <span class="sel-main"><span class="badge" :class="S.addType">{{ TYPE[S.addType].label }}</span><span>{{ TYPE[S.addType].name }}</span></span>
            <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="select-menu" role="listbox">
            <button v-for="(t,k) in TYPE" :key="k" type="button" class="select-opt"
              :class="{selected:k===S.addType}" role="option" :aria-selected="k===S.addType" @click="pickType(k)">
              <span class="opt-text"><span class="opt-name">{{ t.name }}<span class="badge" :class="k">{{ t.label }}</span></span>
              <span class="opt-desc">{{ t.desc }}</span></span><span class="check" v-html="IC.check"></span>
            </button>
          </div>
        </div>
      </div>
      <div class="dyn-fields swap" :key="S.addType">
        <div v-if="S.addType==='zero'" class="field">
          <label for="add-team">团队名</label>
          <input class="input mono" id="add-team" v-model="team" placeholder="your-team">
          <span class="hint">只填团队名即可，系统自动补全 .cloudflareaccess.com；在 Zero Trust 后台 Settings 可查看。</span>
        </div>
        <div v-else-if="S.addType==='plus'" class="field">
          <label for="add-license">License Key</label>
          <input class="input mono" id="add-license" v-model="license" placeholder="xxxx-xxxx-xxxx-xxxx">
          <span class="hint">在 1.1.1.1 App 的账户页查看密钥。</span>
        </div>
        <div v-else class="field">
          <label>注册方式</label>
          <div class="pill ok" style="align-self:flex-start"><span class="dot"></span>自动注册，无需填写凭据</div>
          <span class="hint">点添加即自动注册并切换过去。</span>
        </div>
      </div>
      <div class="field">
        <label for="add-name">账号名称 <span style="color:var(--ink3);font-weight:400">（可选，留空自动命名）</span></label>
        <input class="input" id="add-name" v-model="name" placeholder="例如：公司团队 / 备用免费号">
      </div>
      <button type="submit" class="btn btn-primary add-submit" :disabled="S.addBusy">
        <span v-if="S.addBusy" class="spinner"></span><span>{{ S.addBusy?'添加中…':(S.addType==='zero'?'添加并打开授权链接':'添加并切换到此账号') }}</span>
        <svg v-if="S.addType==='zero'" class="arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>
        <svg v-else class="arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
      </button>
      <p class="add-note">{{ note }}</p>
    </form>

    <div v-else class="callback-box">
      <h4>完成授权<span class="pill warn" style="height:22px;font-size:11px"><span class="dot"></span>待授权</span></h4>
      <p class="cb-desc">在新标签页登录 Cloudflare 并确认授权；授权后浏览器会跳转到 <span class="mono">com.cloudflare.warp://…</span>，把<b>整条链接复制</b>粘贴到下方提交，提交后自动切换到 <b>{{ S.pendingAuth.name }}</b>。</p>
      <div class="link-card">
        <span class="l-label">Cloudflare 授权链接（已在新标签页打开）</span>
        <a class="mono" :href="S.pendingAuth.authLink" target="_blank" rel="noopener noreferrer">{{ S.pendingAuth.authLink }}</a>
        <div class="l-actions">
          <a class="btn btn-ghost btn-sm" :href="S.pendingAuth.authLink" target="_blank" rel="noopener noreferrer" style="text-decoration:none">重新打开授权链接</a>
          <button type="button" class="btn btn-ghost btn-sm" @click="copyText(S.pendingAuth.authLink,'授权链接')">复制链接</button>
        </div>
      </div>
      <div class="field">
        <label for="cb-input">授权回调链接</label>
        <textarea class="textarea" id="cb-input" v-model="cb" :class="{shake:shaking}" placeholder="com.cloudflare.warp://…" spellcheck="false"></textarea>
        <span class="hint">容器没有桌面环境，回调无法自动唤起，所以要手动粘贴整条链接。</span>
      </div>
      <div class="cb-actions">
        <button type="button" class="btn btn-primary" :disabled="S.addBusy" @click="submitCb"><span v-if="S.addBusy" class="spinner"></span><span>{{ S.addBusy?'正在完成注册…':'提交回调并切换到此账号' }}</span></button>
      </div>
    </div>
  </div>
</div>
</template>
<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { S, TYPE, IC, toast, copyText, submitAdd, submitCallback } from '../store.js'

const name=ref(''),team=ref(''),license=ref(''),cb=ref('')
const selectOpen=ref(false),shaking=ref(false)
const modalEl=ref(null),selectEl=ref(null),submitBtn=ref(null),cbBtn=ref(null)
const sub=computed(()=>S.addType==='zero'?'点添加直接打开 Cloudflare 授权链接'
  :S.addType==='plus'?'填 License Key，添加后自动切换':'自动注册，添加后自动切换')
const note=computed(()=>S.addType==='zero'
  ?'点添加会直接在新标签页打开 Cloudflare 授权链接，授权后把回调链接粘贴回本弹窗即可。'
  :'添加成功后默认自动切换到这个账号，隧道随之重连。')
function pickType(k){ S.addType=k; selectOpen.value=false
  nextTick(()=>modalEl.value?.querySelector('.dyn-fields input')?.focus()) }
function close(){
  if(S.addBusy)return // 提交中禁关，避免 pendingAuth 到达后弹窗状态错乱
  selectOpen.value=false; S.addOpen=false
  if(S.pendingAuth)toast('账号已保存为「待授权」','点「添加账号」可继续粘贴回调链接','info')
}
async function submit(){
  await submitAdd({name:name.value.trim(),team:team.value.trim(),license:license.value.trim()},null)
  if(!S.addOpen){name.value='';team.value='';license.value=''}
}
async function submitCb(){
  const ok=await submitCallback(cb.value.trim(),null)
  if(!ok){ shaking.value=false; requestAnimationFrame(()=>{shaking.value=true
    document.querySelector('#cb-input')?.focus()}) }
  else cb.value=''
}
watch(()=>S.addOpen,open=>{
  document.body.style.overflow=open?'hidden':''
  if(open)nextTick(()=>setTimeout(()=>{
    const t=S.pendingAuth?document.querySelector('#cb-input')
      :(modalEl.value?.querySelector('.dyn-fields input')||modalEl.value?.querySelector('.select-btn'))
    t?.focus({preventScroll:true})
  },140))
})
watch(()=>S.pendingAuth,p=>{
  if(p){ S.addOpen=true; cb.value=''
    nextTick(()=>setTimeout(()=>{
      modalEl.value?.scrollTo({top:0,behavior:'smooth'})
      document.querySelector('#cb-input')?.focus({preventScroll:true})
    },120)) }
})
function docClick(e){ if(selectEl.value&&!selectEl.value.contains(e.target))selectOpen.value=false }
function trapTab(e){
  if(e.key!=='Tab'||!S.addOpen||!modalEl.value)return
  const els=[...modalEl.value.querySelectorAll('button:not([disabled]),input,textarea,a[href],select,[tabindex]:not([tabindex="-1"])')]
    .filter(el=>el.offsetParent!==null)
  if(!els.length)return
  const first=els[0],last=els[els.length-1]
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
}
onMounted(()=>{document.addEventListener('click',docClick);document.addEventListener('keydown',trapTab)})
onBeforeUnmount(()=>{document.removeEventListener('click',docClick);document.removeEventListener('keydown',trapTab)})
</script>
