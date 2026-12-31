<template>
<section class="page" id="page-settings" :class="{active:S.page==='settings'}">
      <div class="page-head">
        <p class="eyebrow">Settings</p>
        <h2>设置</h2>
        <p>复制客户端订阅地址和终端代理命令，或修改管理员密码。局域网 IP 默认跟随当前访问地址。</p>
      </div>

      <div class="card panel cfg-panel">
        <div class="panel-head">
          <div><h4>客户端订阅</h4><p>一键导入或复制订阅地址到客户端即可自动分流；节点名随 WARP 出口动态更新，刷新订阅自动同步</p></div>
          <span class="pill mono">{{ S.cfg.ip }}:{{ S.proxyPort }}</span>
        </div>
        <div class="cfg-controls">
          <div class="cfg-top">
            <div class="field">
              <label for="cfg-ip">局域网 IP</label>
              <div class="ip-row">
                <input class="input" id="cfg-ip" :value="ipInput" @input="onIp" placeholder="例如 192.168.1.10" inputmode="decimal" autocomplete="off" spellcheck="false">
                <span class="port-auto">代理端口 <b>{{ S.proxyPort }}</b><span class="badge free">自动识别</span></span>
              </div>
              <span class="hint">默认跟随当前访问地址（{{ accessHost() }}），手动修改后固定；代理端口由程序自动识别，不用填。
                <a v-if="!S.cfg.ipAuto" href="#" @click.prevent="followAccessIp">恢复跟随</a></span>
            </div>

            <div class="field">
              <label>分流模式</label>
              <Segmented v-model="S.cfg.mode" label="分流模式" :options="[{value:'rule',label:'自动分流'},{value:'global',label:'全局代理'}]" />
              <span class="hint">{{ S.cfg.mode==='global'?'除局域网外全部走 Vh-Warp，不加载分流规则集。':'国内直连、国外走 Vh-Warp，规则集自动更新。' }}</span>
            </div>
          </div>

          <div class="field">
            <label>客户端类型</label>
            <div class="client-grid" role="radiogroup" aria-label="客户端类型">
              <button v-for="c in clients" :key="c.id" type="button" class="client-card"
                :class="{active:S.cfg.client===c.id}" role="radio" :aria-checked="S.cfg.client===c.id"
                @click="S.cfg.client=c.id">
                <span class="cc-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>
                <span class="cc-name">{{ c.name }} <span v-if="c.badge" class="badge free">{{ c.badge }}</span></span>
                <span class="cc-desc">{{ c.desc }}</span>
              </button>
            </div>
          </div>

          <div class="cfg-switches">
            <div class="pref-row">
              <div class="p-main"><div class="p-name">广告拦截</div><div class="p-desc">命中广告 / 追踪域名直接拒绝</div></div>
              <button type="button" class="switch" role="switch" :aria-checked="S.cfg.ads" aria-label="广告拦截" @click="S.cfg.ads=!S.cfg.ads"><span class="knob"></span></button>
            </div>
          </div>

          <div class="field">
            <label>订阅地址</label>
            <input class="input mono" :value="S.subKey?subUrl():(S.subKeyError?'订阅 key 加载失败':'正在生成…')" readonly autocomplete="off" spellcheck="false" @click="$event.target.select()">
            <span v-if="S.subKeyError&&!S.subKey" class="hint subkey-err">没拿到订阅 key，<a href="#" @click.prevent="retrySubKey">点此重试</a>；后端恢复后刷新页面也可以。</span>
            <span class="hint">{{ S.cfg.ip==='127.0.0.1'?'当前是本机地址，一键导入只对本机软件有效；手机导入请用局域网 IP 打开本页。':'订阅只在局域网内可达：订阅通，局域网就通。' }}重置 key 后旧地址立即失效，客户端需重新导入。</span>
          </div>

          <div class="cfg-actions">
            <button type="button" class="btn btn-primary" @click="importSub">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
              一键导入 {{ CFG_META[S.cfg.client].name }}
            </button>
            <button type="button" class="btn btn-ghost" @click="copySub">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              复制订阅地址
            </button>
            <button type="button" class="btn btn-ghost" @click="resetKey">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>
              重置 key
            </button>
          </div>

          <p class="cfg-note">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><path d="M12 11v6M12 7.5V8"/></svg>
            <span v-html="CFG_META[S.cfg.client].note"></span>
          </p>
        </div>
        <div class="proxy-auth">
          <div class="term-head-row">
            <h5>代理认证</h5>
            <p>默认无密码，局域网设备直连即可。设置用户名和密码后，客户端连接代理时需填写；用户名和密码都清空保存即关闭认证。</p>
          </div>
          <div class="pa-grid">
            <div class="field">
              <label for="pa-user">用户名</label>
              <input class="input mono" id="pa-user" v-model="paUser" placeholder="留空 = 不启用认证" autocomplete="off" spellcheck="false">
            </div>
            <div class="field">
              <label for="pa-pass">密码</label>
              <input class="input mono" id="pa-pass" v-model="paPass" type="password" autocomplete="new-password"
                :placeholder="S.proxyAuth.hasPassword?'已设置，修改需重新输入':'设置代理密码'">
            </div>
            <button type="button" class="btn btn-primary pa-save" :disabled="paSaving" @click="savePa">
              <span v-if="paSaving" class="spinner"></span><span>{{ paSaving?'保存中…':'保存认证' }}</span>
            </button>
          </div>
          <span class="hint pa-state" :class="{on:S.proxyAuth.hasPassword}">{{ paStateText }}</span>
        </div>
        <div class="term-cmds">
          <div class="term-head-row">
            <h5>终端代理命令</h5>
            <p>不用装客户端，复制粘贴到终端回车即可走 Vh-Warp；只对当前窗口生效，关掉自动失效。地址按上方局域网 IP 和自动识别的代理端口实时拼接。</p>
          </div>

          <div class="term-controls">
            <Segmented v-model="termOs" label="操作系统" :options="[{value:'macos',label:'Mac'},{value:'windows',label:'Windows'},{value:'linux',label:'Linux'}]" />
            <Segmented v-model="termProto" label="代理协议" :options="[{value:'http',label:'HTTP 协议'},{value:'socks5',label:'SOCKS5 协议'}]" />
          </div>
          <p class="term-proto-hint">{{ termProto==='socks5'?'SOCKS5 协议：命令里用 socks5h，域名在代理端解析，避免本地 DNS 污染 / 泄漏。':'HTTP 协议：兼容性最好，curl / git / npm / pip 等大多数工具直接可用。' }}</p>
          <div class="term-blocks" :class="{two:termCommands.length>1}">
            <div v-for="(c,i) in termCommands" :key="c.shell" class="term-block">
              <div class="tb-head">
                <span class="tb-name">{{ c.shell }}</span>
                <span class="badge">{{ c.badge }}</span>
                <span class="badge" :class="termProto==='socks5'?'free':'zero'">{{ termProto==='socks5'?'SOCKS5':'HTTP' }}</span>
                <button type="button" class="copy-btn" :class="{copied:copiedIdx===i}"
                  :aria-label="'复制 '+c.shell+' 代理命令'" @click="copyCmd(c,i)">
                  <span v-html="copiedIdx===i?IC.check:IC.copy"></span>{{ copiedIdx===i?'已复制':'复制' }}
                </button>
              </div>
              <pre class="tb-code" v-html="hlCode(c.code)"></pre>
            </div>
          </div>
        </div>
      </div>

      <div class="card panel pw-panel">
        <div class="pw-layout">
          <aside class="pw-aside">
            <span class="pw-key-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9.5-9.5M17 6l3 3M14.5 8.5l2.5 2.5"/></svg></span>
            <h4>管理员密码</h4>
            <p>登录管理台使用的密码。建议使用至少 12 位、字母与数字混合的口令，不要与其他服务共用。</p>
            <p class="pw-force-note">修改成功后将强制退出，需用新密码重新登录。</p>
          </aside>
          <form class="pw-steps" novalidate @submit.prevent="changePw">
            <div class="pw-step">
              <span class="pw-num">01</span>
              <div class="field">
                <label for="pw-old">当前密码</label>
                <div class="input-wrap"><input class="input has-eye" id="pw-old" v-model="pwOld" :type="showOld?'text':'password'" placeholder="输入当前密码" autocomplete="current-password">
                <button type="button" class="eye" aria-label="显示或隐藏密码" @click="showOld=!showOld" v-html="showOld?IC.eyeOff:IC.eye"></button></div>
              </div>
            </div>
            <div class="pw-step">
              <span class="pw-num">02</span>
              <div class="field">
                <label for="pw-new">新密码 <span class="pw-count">{{ pwNew.length }} 位</span></label>
                <div class="input-wrap"><input class="input has-eye" id="pw-new" v-model="pwNew" :type="showNew?'text':'password'" placeholder="至少 8 位" autocomplete="new-password">
                <button type="button" class="eye" aria-label="显示或隐藏密码" @click="showNew=!showNew" v-html="showNew?IC.eyeOff:IC.eye"></button></div>
                <div class="pw-strength" :data-level="strength.level">
                  <span v-for="i in 4" :key="i" :class="{on:i<=strength.level}"></span>
                  <em>{{ pwNew?strength.label:'强度' }}</em>
                </div>
                <ul class="pw-rules">
                  <li :class="{ok:rules.len}">{{ rules.len?'✓':'○' }} 至少 8 位{{ pwNew&&!rules.len?'（还差 '+(8-pwNew.length)+' 位）':'' }}</li>
                  <li :class="{ok:rules.mix}">{{ rules.mix?'✓':'○' }} 含字母与数字</li>
                  <li :class="{ok:rules.diff}">{{ rules.diff?'✓':'○' }} 与当前密码不同</li>
                </ul>
              </div>
            </div>
            <div class="pw-step">
              <span class="pw-num">03</span>
              <div class="field">
                <label for="pw-confirm">确认新密码</label>
                <div class="input-wrap"><input class="input has-eye" id="pw-confirm" v-model="pwConfirm" :type="showConfirm?'text':'password'" placeholder="再输入一次新密码" autocomplete="new-password">
                <button type="button" class="eye" aria-label="显示或隐藏密码" @click="showConfirm=!showConfirm" v-html="showConfirm?IC.eyeOff:IC.eye"></button></div>
                <span v-if="pwConfirm&&pwConfirm!==pwNew" class="pw-inline-err">两次输入不一致</span>
                <span v-else-if="ready" class="pw-inline-ok">可以修改了，修改后将强制退出</span>
              </div>
            </div>
            <button type="submit" class="btn btn-primary pw-submit" :class="{ready}">修改密码并强制退出 <span aria-hidden="true">→</span></button>
          </form>
        </div>
      </div>
    </section>
</template>
<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import Segmented from '../components/Segmented.vue'
import { S, IC, CFG_META, subUrl, importUrl, resetSubKey, loadSubKey, validHost, setCfgIp, flushCfgIp, accessHost, followAccessIp, copyRaw, toast, api, btnLoading, confirmModal, showAuth, loadProxyAuth, saveProxyAuth } from '../store.js'

const clients=[
  {id:'clash',name:'Clash Meta',badge:'推荐',desc:'MetaCubeX meta-rules-dat 规则集（.mrs）：国内直连、国外代理、广告拦截，YAML 订阅。'},
  {id:'singbox',name:'sing-box',desc:'SagerNet sing-geosite / sing-geoip 规则集（.srs）：国内直连、国外代理，JSON 订阅。'},
  {id:'shadowrocket',name:'Shadowrocket',desc:'Loyalsoldier surge-rules 远程规则集：国内直连、国外代理、广告拦截，.conf 订阅。'},
  {id:'surge',name:'Surge',desc:'Loyalsoldier surge-rules 远程规则集：RULE-SET 自动分流，.conf 订阅。'},
]
const ipInput=ref(S.cfg.ip)
watch(()=>S.cfg.ip,v=>{ if(document.activeElement?.id!=='cfg-ip')ipInput.value=v })
function onIp(e){ ipInput.value=e.target.value; setCfgIp(e.target.value.trim()) }
function cfgGuard(){
  if(validHost(ipInput.value.trim())){ setCfgIp(ipInput.value.trim()); return true }
  toast('先填对局域网 IP','例如 192.168.1.10','error')
  document.querySelector('#cfg-ip')?.focus(); return false
}
async function importSub(){
  if(!cfgGuard())return
  if(!S.subKey){toast(S.subKeyError?'订阅 key 加载失败':'订阅 key 生成中',S.subKeyError?'点订阅地址下方「点此重试」':'稍等一秒再导入','error');return}
  await flushCfgIp()
  toast('正在唤起 '+CFG_META[S.cfg.client].name,'未安装或没反应时，复制订阅地址手动导入','info')
  window.location.href=importUrl()
}
async function copySub(){
  if(!cfgGuard())return
  if(!S.subKey){toast(S.subKeyError?'订阅 key 加载失败':'订阅 key 生成中',S.subKeyError?'点订阅地址下方「点此重试」':'稍等一秒再复制','error');return}
  await flushCfgIp()
  copyRaw(subUrl(),()=>toast('订阅地址已复制',CFG_META[S.cfg.client].name+' · 粘贴到客户端添加订阅即可'))
}
function resetKey(){
  confirmModal({title:'重置订阅 key？',desc:'旧订阅地址立即失效，所有客户端需用新地址重新导入。',okText:'重置',icon:IC.info,
    onOk:async()=>{ try{ await resetSubKey(); toast('key 已重置','旧订阅地址已失效，请复制新地址重新导入','warn') }
      catch(e){ toast('重置失败',e.message,'error') } }})
}
/* terminal proxy commands */
const termOs=ref('macos')
const termProto=ref('http'), copiedIdx=ref(-1)
const TERM_OS_NAME={macos:'Mac',windows:'Windows',linux:'Linux'}
const termCommands=computed(()=>{
  const url=(termProto.value==='socks5'?'socks5h://':'http://')+S.cfg.ip+':'+S.proxyPort
  const vars=['http_proxy','https_proxy','all_proxy']
  if(termOs.value==='windows')return [
    {shell:'PowerShell',badge:'Windows',code:vars.map(v=>'$env:'+v+'="'+url+'"').join('\n')},
    {shell:'CMD',badge:'Windows',code:vars.map(v=>'set '+v+'='+url).join('\n')},
  ]
  return [{shell:termOs.value==='macos'?'Zsh / Bash':'Bash / Zsh',badge:TERM_OS_NAME[termOs.value],
    code:vars.map(v=>'export '+v+'="'+url+'"').join('\n')}]
})
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function hlCode(code){ return esc(code).split(esc(S.cfg.ip)).join('<span class="hl">'+esc(S.cfg.ip)+'</span>') }
function copyCmd(c,i){
  if(!cfgGuard())return
  copyRaw(c.code,()=>{
    copiedIdx.value=i; setTimeout(()=>{if(copiedIdx.value===i)copiedIdx.value=-1},1600)
    toast('命令已复制',TERM_OS_NAME[termOs.value]+' · '+c.shell+' · '+(termProto.value==='socks5'?'SOCKS5':'HTTP')+' 协议，粘贴到终端回车即可')
  })
}
/* change password：成功后后端吊销全部 session，前端强制回登录页 */
const pwOld=ref(''),pwNew=ref(''),pwConfirm=ref('')
const showOld=ref(false),showNew=ref(false),showConfirm=ref(false)
const rules=computed(()=>({
  len:pwNew.value.length>=8,
  mix:/[A-Za-z]/.test(pwNew.value)&&/\d/.test(pwNew.value),
  diff:!!pwNew.value&&pwNew.value!==pwOld.value,
}))
const strength=computed(()=>{
  const v=pwNew.value; if(!v)return{level:0,label:'强度'}
  let score=0
  if(v.length>=8)score++; if(v.length>=12)score++
  if(/[A-Za-z]/.test(v)&&/\d/.test(v))score++
  if(/[^A-Za-z0-9]/.test(v)||(/[a-z]/.test(v)&&/[A-Z]/.test(v)))score++
  const level=Math.max(1,Math.min(4,score))
  return{level,label:['','弱','一般','强','极强'][level]}
})
const ready=computed(()=>!!pwOld.value&&rules.value.len&&rules.value.diff&&pwConfirm.value===pwNew.value)
async function changePw(e){
  if(!pwOld.value){toast('请输入当前密码','','error');return}
  if(!rules.value.len){toast('新密码至少 8 位','','error');return}
  if(!rules.value.diff){toast('新密码不能与当前密码相同','','error');return}
  if(pwConfirm.value!==pwNew.value){toast('两次输入的新密码不一致','','error');return}
  const btn=e.target.querySelector('button[type=submit]'),restore=btnLoading(btn,'修改中…')
  try{
    await api('/api/auth/change-password',{method:'POST',body:{oldPassword:pwOld.value,newPassword:pwNew.value}})
    pwOld.value='';pwNew.value='';pwConfirm.value=''
    S.authMode='login'; showAuth()
    toast('密码已修改，已强制退出','请用新密码重新登录')
  }catch(err){toast('修改密码失败',err.message,'error')}
  finally{restore()}
}


/* proxy auth */
const paUser=ref(''),paPass=ref(''),paSaving=ref(false)
const paStateText=computed(()=>!S.proxyAuth.loaded?'认证状态未加载，保存前请确认后端可达'
  :S.proxyAuth.hasPassword?('已启用认证 · 用户名 '+S.proxyAuth.username+'，客户端连接代理时需填用户名密码')
  :'未启用认证 · 局域网设备可直接连接代理')
onMounted(async()=>{ await loadProxyAuth(); paUser.value=S.proxyAuth.username||'' })
async function retrySubKey(){ await loadSubKey(); if(S.subKey)toast('订阅 key 已加载','','info') }
async function savePa(){
  if(paSaving.value)return
  const user=paUser.value.trim(),pass=paPass.value
  if(user&&!pass){
    if(S.proxyAuth.hasPassword&&user===S.proxyAuth.username)
      toast('密码框留空不会保留旧密码','修改认证请重新输入密码；关闭认证请把用户名也清空再保存','warn')
    else toast('请填写代理密码','只填用户名不填密码无法启用认证','error')
    document.querySelector('#pa-pass')?.focus(); return
  }
  if(!user&&pass){ toast('请填写用户名','关闭认证请把密码也清空再保存','error'); document.querySelector('#pa-user')?.focus(); return }
  paSaving.value=true
  try{
    await saveProxyAuth(user,pass)
    paPass.value=''
    toast(user?'代理认证已保存':'代理认证已关闭',user?'客户端连接代理时需填用户名密码':'局域网设备可直接连接代理','info')
  }catch(e){ toast('代理认证保存失败',e.message,'error') }
  finally{ paSaving.value=false }
}
</script>
