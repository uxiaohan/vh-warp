import { reactive, computed } from 'vue'

/* Vh-Warp 管理台全局状态：Vue3 响应式 store，页面/组件只渲染与派发动作 */
export const IC = {
  eye:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.9 4.24A9.5 9.5 0 0 1 12 4c6.5 0 10 8 10 8a13.2 13.2 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/></svg>',
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  warn:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 8v5M12 16.5v.5"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  info:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 11v6M12 7.5V8"/><circle cx="12" cy="12" r="9.2"/></svg>',
  sun:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
  shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10Z"/><path d="m9 11.5 2 2 4-4.5"/></svg>',
  zap:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 4.5 13.5H11L9.5 22 19 9.5h-6.5L13 2Z"/></svg>',
  globe:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><path d="M2.8 12h18.4M12 2.8c2.6 2.6 3.9 5.7 3.9 9.2s-1.3 6.6-3.9 9.2c-2.6-2.6-3.9-5.7-3.9-9.2s1.3-6.6 3.9-9.2Z"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
  chevUp:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>',
  chevDown:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 5v14M15 5v14"/></svg>',
  scrollDown:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v13M6 11l6 6 6-6M5 21h14"/></svg>',
  copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
}
export const TYPE = {
  zero:{label:'Zero Trust',name:'Zero Trust 团队',desc:'Cloudflare One 团队账号',icon:IC.shield},
  free:{label:'普通免费',name:'普通免费账号',desc:'自动注册，零配置',icon:IC.globe},
  plus:{label:'WARP+',name:'WARP+ 账号',desc:'License Key 激活',icon:IC.zap},
}
const TYPE_OF = {zero_trust:'zero',consumer:'free',warp_plus:'plus'}

export const S = reactive({
  authed:false, authMode:'login', page:'status',
  webPort:61116, proxyPort:61111,
  status:null, accounts:[], busy:false, now:Date.now(),
  toasts:[], modal:null, theme:savedTheme(),
  addOpen:false, addType:'zero', addBusy:false, pendingAuth:null,
  logs:[], lastLogId:0, logsLoaded:false, logLive:true,
  cfg:{ip:accessHost(),ipAuto:true,client:'clash',mode:'rule',ads:true}, subKey:'',
  stale:false, lastOkAt:0, subKeyError:false, cfgIpSaving:false,
  proxyAuth:{username:'',hasPassword:false,loaded:false},
})
function savedTheme(){
  try{ const t=localStorage.getItem('vh-warp-theme'); return ['light','dark','auto'].includes(t)?t:'auto' }catch(e){ return 'auto' }
}
export const conn = computed(()=> S.busy ? 'connecting' : (S.status?.connected ? 'connected' : 'disconnected'))
export const activeAccount = computed(()=> S.accounts.find(a=>a.active) || null)
/* 可能需要重新授权：以后端标记为准，前端不留残留——后端清除后轮询即消失 */
export const authSuspectAccount = computed(()=>{
  const id=S.status?.authSuspectAccountId
  if(id!=null&&id!==''){
    const hit=S.accounts.find(a=>String(a.id)===String(id))
    if(hit)return hit
  }
  return S.accounts.find(a=>a.authSuspect&&!a.pending) || null
})
/* 自动切回重试信息：字段缺失/类型不对一律当没有，不崩 */
export const retryInfo = computed(()=>{
  const id=S.status?.retryAccountId, at=S.status?.retryAt
  if(id==null||id===''||typeof at!=='number'||!isFinite(at)||at<=0)return null
  const rounds=S.status?.retryRounds
  return {accountId:id,at,rounds:(typeof rounds==='number'&&isFinite(rounds)&&rounds>0)?Math.floor(rounds):0}
})
export const proxyAddr = computed(()=> location.hostname + ':' + S.proxyPort)

export async function api(path, opts={}){
  const timeout=opts.timeout===undefined?10000:opts.timeout
  const ctl=timeout>0?new AbortController():null
  const timer=ctl?setTimeout(()=>ctl.abort(),timeout):null
  let r
  try{
    r = await fetch(path,{method:opts.method||'GET',headers:{'content-type':'application/json'},
      body:opts.body!==undefined?JSON.stringify(opts.body):undefined,signal:ctl?.signal})
  }catch(e){
    if(e?.name==='AbortError')throw new Error('请求超时，后端可能正忙或已断开')
    throw new Error('无法连接管理台后端')
  }finally{ if(timer)clearTimeout(timer) }
  const j = await r.json().catch(()=>({}))
  if(r.status===401 && !path.startsWith('/api/auth/')){ showAuth(); throw new Error(j.error||'未登录') }
  if(!r.ok) throw new Error(j.error||('请求失败 HTTP '+r.status))
  return j
}
let toastSeq=0
export function toast(msg,sub='',type=''){
  // 必须 reactive：push 进响应式数组的是原始对象，直接改 t.in 不走 Proxy set，
  // 不触发重渲染，Toast 会一直 opacity:0，要等下一次轮询重渲染才出现（登录页无轮询则永不出现）
  const t=reactive({id:++toastSeq,msg,sub,type,in:false,out:false})
  S.toasts.push(t)
  requestAnimationFrame(()=>{t.in=true})
  setTimeout(()=>{t.out=true;setTimeout(()=>{S.toasts=S.toasts.filter(x=>x!==t)},200)},3400)
  // 超上限时让最旧的淡出再移除，不瞬间 shift 掉还没看清的
  const alive=S.toasts.filter(x=>!x.out)
  if(alive.length>3){ const old=alive[0]; old.out=true
    setTimeout(()=>{S.toasts=S.toasts.filter(x=>x!==old)},200) }
}
export function confirmModal(opts){ S.modal=opts }
export function closeModal(){ S.modal=null }
export function btnLoading(btn,label){
  if(!btn||btn.dataset.loading) return ()=>{}
  const old=btn.innerHTML,w=btn.offsetWidth,t0=Date.now()
  btn.dataset.loading='1';btn.disabled=true
  if(w)btn.style.minWidth=w+'px'
  btn.innerHTML='<span class="spinner"></span><span>'+label+'</span>'
  return ()=>{ const wait=Math.max(0,300-(Date.now()-t0))
    setTimeout(()=>{ if(!document.body.contains(btn))return
      btn.innerHTML=old;btn.disabled=false;btn.style.minWidth='';delete btn.dataset.loading },wait) }
}
export function copyRaw(text,done){
  const fallback=()=>{ const ta=document.createElement('textarea');ta.value=text
    ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0'
    document.body.appendChild(ta);ta.select();let ok=false
    try{ok=document.execCommand('copy')}catch(e){}
    ta.remove(); if(ok)done(); else toast('复制失败','请手动复制','error') }
  if(navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback)
  else fallback()
}
export function copyText(text,name){
  if(!text){toast('暂无可复制内容','','warn');return}
  copyRaw(text,()=>toast('已复制'+name,text))
}

/* ---------- theme ---------- */
export function effectiveDark(){
  if(S.theme==='dark')return true
  if(S.theme==='light')return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}
export function applyTheme(){
  if(S.theme==='auto')document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme',S.theme)
}
export function toggleTheme(){
  S.theme=effectiveDark()?'light':'dark';applyTheme()
  try{localStorage.setItem('vh-warp-theme',S.theme)}catch(e){}
  toast(S.theme==='dark'?'已切换深色模式':'已切换浅色模式','','info')
}

/* ---------- auth / polling ---------- */
let pollTimer=null,uptimeTimer=null
export function showAuth(){
  S.authed=false; S.modal=null; S.addOpen=false; S.stale=false
  document.body.style.overflow=''
  stopPolling()
}
export function showApp(){ S.authed=true; startPolling() }
export async function initAuth(){
  applyTheme()
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme)
  try{
    const s=await api('/api/auth/state')
    S.webPort=s.webPort||S.webPort; S.proxyPort=s.proxyPort||S.proxyPort
    S.authMode=s.hasPassword?'login':'setup'
    if(s.loggedIn){ showApp(); await refreshAll() }
  }catch(e){ toast('无法连接管理台后端',e.message,'error') }
}
export async function submitAuth(pw,pw2,btn){
  if(S.authMode==='setup'){
    if(pw.length<8){toast('密码至少 8 位','请设置更长的管理员密码','error');return false}
    if(pw!==pw2){toast('两次输入的密码不一致','请重新确认密码','error');return false}
  }else if(!pw){toast('请输入管理员密码','','error');return false}
  const restore=btnLoading(btn,S.authMode==='setup'?'正在保存…':'正在登录…')
  try{
    await api(S.authMode==='setup'?'/api/auth/setup':'/api/auth/login',{method:'POST',body:{password:pw}})
    showApp()
    toast(S.authMode==='setup'?'管理员密码已设置':'欢迎回来',
      S.status?.connected?('隧道已连接 · 出口 '+(S.status.exitIp||'—')):'')
    refreshAll().catch(()=>{})
    return true
  }catch(err){ toast(S.authMode==='setup'?'设置密码失败':'登录失败',err.message,'error'); return false }
  finally{ restore() }
}
export function logout(){
  confirmModal({title:'退出登录？',desc:'退出后需要重新输入管理员密码才能进入管理台，隧道连接不受影响。',okText:'退出',icon:IC.info,
    onOk:async()=>{ try{await api('/api/auth/logout',{method:'POST',body:{}})}catch(e){}
      S.authMode='login'; showAuth(); toast('已退出登录','','info') }})
}
export function goPage(name){
  S.page=name; window.scrollTo(0,0)
}
let statusSeq=0,accountsSeq=0,lastAccountsAt=0,lastSuspectKey=''
export async function refreshStatus(){
  const seq=++statusSeq
  try{
    const st=await api('/api/status')
    if(seq!==statusSeq)return
    S.status=(st&&typeof st==='object')?st:null
    S.webPort=S.status?.webPort||S.webPort; S.proxyPort=S.status?.proxyPort||S.proxyPort
    S.stale=false; S.lastOkAt=Date.now()
    const curId=S.status?.currentAccount?.id??null
    const activeId=S.accounts.find(a=>a.active)?.id??null
    // 重新授权标记/切回计划变化时立即刷账号列表，标记出现与清除都不等 15 秒轮询
    const suspectKey=String(S.status?.authSuspectAccountId??'')+'|'+String(S.status?.retryAccountId??'')+'|'+String(S.status?.retryAt??'')
    const suspectChanged=suspectKey!==lastSuspectKey; lastSuspectKey=suspectKey
    if(curId!==activeId||suspectChanged||Date.now()-lastAccountsAt>15000)refreshAccounts().catch(()=>{})
  }catch(e){
    if(seq===statusSeq&&S.authed)S.stale=true
    throw e
  }
}
export async function refreshAccounts(){
  const seq=++accountsSeq
  const list=await api('/api/accounts')
  if(seq!==accountsSeq)return
  lastAccountsAt=Date.now()
  S.accounts=(Array.isArray(list)?list:[]).filter(a=>a&&typeof a==='object').map(mapAccount)
}
export async function refreshAll(){
  loadLanIp(); loadSubKey()
  await Promise.all([refreshStatus(),refreshAccounts(),
    ...(S.logLive?[refreshLogs()]:[])])
}
let polling=false
function pollTick(){
  if(polling||document.hidden)return
  polling=true
  Promise.allSettled([refreshStatus(),...(S.logLive?[refreshLogs()]:[])])
    .finally(()=>{polling=false})
}
function onVisible(){ if(!document.hidden&&S.authed)pollTick() }
function startPolling(){
  if(pollTimer)return
  document.addEventListener('visibilitychange',onVisible)
  pollTimer=setInterval(pollTick,3000)
  uptimeTimer=setInterval(()=>{if(!document.hidden)S.now=Date.now()},1000)
}
function stopPolling(){
  document.removeEventListener('visibilitychange',onVisible)
  if(pollTimer)clearInterval(pollTimer)
  if(uptimeTimer)clearInterval(uptimeTimer)
  pollTimer=null;uptimeTimer=null
}

/* ---------- status helpers ---------- */
export function exitText(){
  const l=S.status?.exitLocation
  if(!l||!l.country)return '—'
  return l.coloCity?l.country+'·'+l.coloCity+'（'+l.colo+' 机房）':l.country+'（'+l.colo+' 机房）'
}
export const fmtHMS=d=>{const p=n=>(n<10?'0':'')+n;return p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds())}
export function fmtOnline(since,now=Date.now()){
  const sec=Math.max(0,Math.floor((now-since)/1000))
  if(sec<60)return sec+'s'
  const m=Math.floor(sec/60); if(m<60)return m+'m'
  const h=Math.floor(m/60); if(h<24)return h+'h '+String(m%60).padStart(2,'0')+'m'
  return Math.floor(h/24)+'d '+String(h%24).padStart(2,'0')+'h'
}
export const fmtHM=d=>{const p=n=>(n<10?'0':'')+n;return p(d.getHours())+':'+p(d.getMinutes())}
export function probeDots(){ return Array.isArray(S.status?.probeDots)?S.status.probeDots:[] }
export function dotLabel(dot){
  const d=new Date(dot.at),today=new Date()
  return (d.getDate()===today.getDate()&&d.getMonth()===today.getMonth()?'今天':'昨天')+' '+fmtHM(d)
}
export async function warpAction(btn,label,path,okMsg){
  if(S.busy)return
  S.busy=true; const restore=btnLoading(btn,label)
  try{
    const r=await api(path,{method:'POST',body:{},timeout:120000})
    if(r.ok===false)toast('操作未成功','隧道探活未通，详见日志','warn')
    else toast(okMsg,'')
    refreshStatus().catch(()=>{})
  }catch(e){toast('操作失败',e.message,'error')}
  finally{S.busy=false;restore()}
}

/* ---------- accounts ---------- */
export function mapAccount(a){
  const type=TYPE_OF[a.type]||'free'; let detail,meta
  if(type==='zero'){ detail=(a.team||'').includes('.')?a.team:(a.team+'.cloudflareaccess.com')
    meta=a.pending?'待授权':'设备已注册 · MASQUE' }
  else if(type==='plus'){ detail='License '+(a.license_key||'••••••'); meta='WARP+ License Key 已保存' }
  else { detail='WARP Free · 自动注册'; meta='无需凭据 · 适合临时备用' }
  return {id:a.id,name:a.name,type,rawType:a.type,detail,meta,
    active:!!a.current,pending:!!a.pending,
    // Team 检测全部正常 = 正常使用，不显示重新授权标记/按钮（后端也会清标记）
    authSuspect:!!a.authSuspect&&!(a.current&&a.teamCheck&&a.teamCheck.ok===true),
    enabled:a.enabled!==0,teamCheck:a.teamCheck||null}
}
export function teamSummary(a){
  const tc=a.teamCheck
  if(a.pending)return {ok:false,summary:'待授权，设备注册未完成',
    hints:['点「打开授权链接」登录 Cloudflare 确认，再把 com.cloudflare.warp:// 回调链接整条粘贴回添加账号弹窗提交。']}
  if(!tc)return {ok:false,summary:'未检测',hints:[]}
  const items=Array.isArray(tc.items)?tc.items.filter(i=>i&&typeof i==='object'):[]
  const bad=items.filter(i=>i.ok===false)
  if(!bad.length){
    const reg=items.find(i=>i.key==='registered')
    const summary=a.active&&conn.value==='connected'?'已注册连通 · MASQUE / HTTP3 · 全局模式'
      :reg&&/未启用/.test(reg.current)?'未启用，切换后自动检测连通与协议':'检测正常'
    return {ok:true,summary,hints:[]}
  }
  return {ok:false,summary:bad.map(i=>i.label+'：'+i.current).join(' · '),
    hints:bad.map(i=>i.hint).filter(Boolean)}
}
const rechecking=new Set()
export async function recheckAccount(a,btn){
  if(rechecking.has(a.id)||S.busy)return
  rechecking.add(a.id)
  const restore=btnLoading(btn,'检测中…')
  try{
    a.teamCheck=await api('/api/accounts/'+a.id+'/team-check',{method:'POST',body:{},timeout:60000})
    const r=teamSummary(a)
    if(r.ok)toast(a.name+' · Team 检测正常',r.summary)
    else toast(a.name+' · Team 检测异常',r.hints[0]||r.summary,'warn')
  }catch(e){toast('Team 检测失败',e.message,'error')}
  finally{rechecking.delete(a.id);restore()}
}
/* switch / reauth 共用：needsAuth 打开现有 pendingAuth 授权弹窗粘贴回调 */
function handleAuthResult(target,r,win,{okTitle,failTitle}){
  if(r&&r.needsAuth&&r.authUrl){
    S.pendingAuth={accountId:target.id,name:target.name,team:target.detail,authLink:r.authUrl}
    if(win)win.location.href=r.authUrl
    S.addType='zero'; S.addOpen=true
    toast(win?'已打开 Cloudflare 授权链接':'浏览器拦截了新标签页',
      win?'在新标签页登录确认，完成后把回调链接粘贴回来':'请点弹窗里「重新打开授权链接」',win?'info':'warn')
  }else if(r&&r.ok){
    if(win)win.close()
    toast(okTitle,TYPE[target.type].label+' · 隧道重连完成')
  }else{
    if(win)win.close()
    toast(failTitle,(r&&r.error)||'探活未通，已回滚旧账号','error')
  }
}
async function accountAuthAction(target,btn,{path,label,okTitle,failTitle}){
  if(S.busy)return
  S.busy=true; const restore=btnLoading(btn,label)
  const win=target.type==='zero'?window.open('about:blank','_blank'):null
  try{
    const r=await api(path,{method:'POST',body:{},timeout:180000})
    handleAuthResult(target,r,win,{okTitle,failTitle})
    refreshAll().catch(()=>{})
  }catch(e){if(win)win.close();toast(failTitle,e.message,'error')}
  finally{S.busy=false;restore()}
}
export function switchAccount(target,btn){
  return accountAuthAction(target,btn,{path:'/api/accounts/'+target.id+'/switch',label:'切换中…',
    okTitle:'已切换到 '+target.name,failTitle:'切换失败'})
}
/* 手动重新授权：只有用户点击才走，自动流程永不触发 */
export function reauthAccount(target,btn){
  return accountAuthAction(target,btn,{path:'/api/accounts/'+target.id+'/reauth',label:'重新授权中…',
    okTitle:'已重新授权并切换到 '+target.name,failTitle:'重新授权失败'})
}
let reordering=false
export async function moveAccount(id,dir){
  if(reordering||S.busy)return
  reordering=true
  try{ await moveAccountInner(id,dir) }finally{ reordering=false }
}
async function moveAccountInner(id,dir){
  const idx=S.accounts.findIndex(a=>a.id===id), swapWith=idx+dir
  if(idx<0||swapWith<0||swapWith>=S.accounts.length)return
  const acc=S.accounts[idx]
  const before={}
  document.querySelectorAll('#acc-list .acc').forEach(el=>{before[el.dataset.accId]=el.getBoundingClientRect().top})
  S.accounts.splice(idx,1); S.accounts.splice(swapWith,0,acc)
  requestAnimationFrame(()=>{
    document.querySelectorAll('#acc-list .acc').forEach(el=>{
      const dy=before[el.dataset.accId]-el.getBoundingClientRect().top
      if(!dy)return
      el.style.transition='none'; el.style.transform='translateY('+dy+'px)'
      requestAnimationFrame(()=>{
        el.style.transition='transform .42s cubic-bezier(.22,1,.36,1),border-color .3s,box-shadow .3s'
        el.style.transform=''
        setTimeout(()=>{el.style.transition='';el.style.transform=''},460)
      })
    })
    const moved=document.querySelector('#acc-list .acc[data-acc-id="'+id+'"]')
    if(moved){ moved.classList.add('just-moved'); setTimeout(()=>moved.classList.remove('just-moved'),1100)
      const btn=moved.querySelector(dir<0?'[data-move-up]':'[data-move-down]')
      if(btn&&!btn.disabled)btn.focus({preventScroll:true}) }
  })
  try{
    await api('/api/accounts/reorder',{method:'POST',body:{ids:S.accounts.map(a=>a.id)}})
    toast('容灾顺序已调整','「'+acc.name+'」现在是第 '+(swapWith+1)+' 顺位','info')
  }catch(e){ toast('顺序保存失败',e.message,'error'); refreshAccounts().catch(()=>{}) }
}
export function deleteAccount(a,btn){
  if(S.busy){toast('正在切换/操作账号','完成后再删除','warn');return}
  confirmModal({title:'删除「'+a.name+'」？',
    desc:a.active?'这是当前使用中的账号，删除后隧道将断开，需要切换到其他账号才能恢复。':'删除后该账号的凭据将从本地移除，此操作不可撤销。',
    okText:'删除',danger:true,icon:IC.trash,
    onOk:async()=>{ const restore=btnLoading(btn,'删除中…')
      try{ const r=await api('/api/accounts/'+a.id,{method:'DELETE'})
        toast('已删除 '+a.name,'',r.wasCurrent?'warn':'info'); refreshAll().catch(()=>{}) }
      catch(e){toast('删除失败',e.message,'error')}
      finally{restore()} }})
}

/* ---------- add account ---------- */
export function teamDomainOf(raw){
  let t=String(raw||'').trim().replace(/^https?:\/\//i,'').replace(/\/.*$/,'')
  if(t&&!t.includes('.'))t+='.cloudflareaccess.com'
  return t
}
export async function submitAdd({name,team,license},btn){
  if(S.addBusy)return
  const rawType={zero:'zero_trust',free:'consumer',plus:'warp_plus'}[S.addType]
  const body={type:rawType,name}
  if(S.addType==='zero'){
    if(!team){toast('请填写团队名','例如 your-team','error');return}
    body.team=team.replace(/\.cloudflareaccess\.com$/i,'')
  }else if(S.addType==='plus'){
    if(license.replace(/-/g,'').length<12){toast('License Key 不完整','请粘贴完整的 WARP+ 密钥','error');return}
    body.license_key=license
  }
  S.addBusy=true;S.busy=true
  const restore=btnLoading(btn,'添加中…')
  const win=S.addType==='zero'?window.open('about:blank','_blank'):null
  try{
    const r=await api('/api/accounts',{method:'POST',body,timeout:180000})
    if(r.needsAuth&&r.authUrl){
      S.pendingAuth={accountId:r.id,name:name||body.team,team:teamDomainOf(body.team),authLink:r.authUrl}
      if(win)win.location.href=r.authUrl
      toast(win?'已打开 Cloudflare 授权链接':'浏览器拦截了新标签页',
        win?'在新标签页登录确认，完成后把回调链接粘贴回来':'请点下方「重新打开授权链接」',win?'info':'warn')
    }else if(r.switched){
      if(win)win.close(); S.addOpen=false
      toast('已添加并切换到 '+(name||body.team||TYPE[S.addType].label),TYPE[S.addType].label+' · 隧道重连完成')
    }else{
      if(win)win.close(); S.addOpen=false
      toast('账号已保存但启用失败',r.error||'探活未通，详见日志','warn')
    }
    refreshAll().catch(()=>{})
  }catch(err){
    if(win)win.close(); toast('添加失败',err.message,'error')
    await refreshAccounts().catch(()=>{})
  }finally{S.addBusy=false;S.busy=false;restore()}
}
export async function submitCallback(val,btn){
  if(!S.pendingAuth||S.addBusy)return false
  if(!val.startsWith('com.cloudflare.warp://')||val.length<32){
    toast('回调链接不正确','请粘贴整条 com.cloudflare.warp:// 开头的链接，别漏参数','error'); return false
  }
  S.addBusy=true;S.busy=true
  const restore=btnLoading(btn,'正在完成注册…'); const p=S.pendingAuth
  try{
    const r=await api('/api/warp/registration-token',{method:'POST',body:{tokenUrl:val},timeout:180000})
    if(r.ok){ S.pendingAuth=null; S.addOpen=false
      toast('已切换到 '+p.name,'Zero Trust 授权完成 · 隧道重连完成') }
    else toast('授权未完成','回调已提交但隧道探活未通，详见日志','warn')
    refreshAll().catch(()=>{})
  }catch(err){toast('提交回调失败',err.message,'error')}
  finally{S.addBusy=false;S.busy=false;restore()}
  return true
}

/* ---------- logs：响应式数组增量 append，key=id 稳定，已有节点不重渲染 ---------- */
let refreshingLogs=false
function parseLogTime(v){
  if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(v)&&!/(Z|[+-]\d{2}:?\d{2})$/.test(v))
    return new Date(v.replace(' ','T')+'Z')
  return new Date(v)
}
export const freshLogIds = new Set()
export async function refreshLogs(){
  if(refreshingLogs)return
  refreshingLogs=true
  try{
    const raw=await api('/api/logs?limit=1000')
    const rows=(Array.isArray(raw)?raw:[]).filter(r=>r&&typeof r==='object'&&typeof r.id==='number')
    const maxId=rows.length?rows[rows.length-1].id:0
    const entries=rows.map(r=>{ const d=parseLogTime(r.created_at)
      return {id:r.id,time:isNaN(d)?'--:--:--':fmtHMS(d),level:r.level,message:r.message} })
    if(!S.logsLoaded||maxId<S.lastLogId||(S.lastLogId>0&&rows.length>=1000&&rows[0].id>S.lastLogId+1)){
      S.logs=entries; S.lastLogId=maxId; S.logsLoaded=true; freshLogIds.clear(); return
    }
    const fresh=entries.filter(l=>l.id>S.lastLogId)
    if(!fresh.length)return
    S.lastLogId=maxId
    fresh.forEach(l=>freshLogIds.add(l.id))
    S.logs.push(...fresh)
    const minId=rows.length?rows[0].id:0
    let drop=0; while(drop<S.logs.length&&S.logs[drop].id<minId)drop++
    if(drop)S.logs.splice(0,drop)
    if(S.logs.length>1000)S.logs.splice(0,S.logs.length-1000)
    for(const id of freshLogIds) if(id<minId) freshLogIds.delete(id)
    if(logAppendHook)logAppendHook(fresh.length)
  }finally{refreshingLogs=false}
}
let logAppendHook=null
export function onLogAppend(fn){ logAppendHook=fn }
export async function clearLogs(btn){
  const restore=btnLoading(btn,'清空中…')
  try{
    await api('/api/logs/clear',{method:'POST',body:{}})
    S.logs=[];S.lastLogId=0;S.logsLoaded=false
    toast('日志已清空','','info'); refreshLogs().catch(()=>{})
  }catch(e){toast('清空失败',e.message,'error')}
  finally{restore()}
}

/* ---------- client subscription ---------- */
export const CFG_META={
  clash:{file:'vh-warp-clash.yaml',name:'Clash Meta',
    note:'<b>导入：</b>Clash Verge / FlClash 等客户端里新建远程订阅，粘贴订阅地址。规则集来源 <span class="mono">MetaCubeX/meta-rules-dat</span>，经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/</span> 加速（国内可达，不走 GitHub 直连），客户端每 24 小时自动更新。'},
  singbox:{file:'vh-warp-sing-box.json',name:'sing-box',
    note:'<b>导入：</b>sing-box 客户端（1.11+）添加远程配置，粘贴订阅地址。规则集来源 <span class="mono">SagerNet/sing-geosite</span> 与 <span class="mono">sing-geoip</span>（.srs），经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/SagerNet/</span> 加速（国内可达，不走 GitHub 直连），自动更新。'},
  shadowrocket:{file:'vh-warp-shadowrocket.conf',name:'Shadowrocket',
    note:'<b>导入：</b>Shadowrocket「配置」页右上角 + 添加订阅，粘贴订阅地址并启用。规则集来源 <span class="mono">Loyalsoldier/surge-rules</span>，经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/Loyalsoldier/surge-rules@release/</span> 加速（国内可达，不走 GitHub 直连）的远程 RULE-SET。'},
  surge:{file:'vh-warp-surge.conf',name:'Surge',
    note:'<b>导入：</b>Surge「配置」里从 URL 下载配置，粘贴订阅地址并设为当前配置。规则集来源 <span class="mono">Loyalsoldier/surge-rules</span>，经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/Loyalsoldier/surge-rules@release/</span> 加速（国内可达，不走 GitHub 直连）的远程 RULE-SET。'},
}
export function validIPv4(s){
  const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim())
  return !!m&&m.slice(1).every(n=>+n<=255&&String(+n)===n.replace(/^0+(?=\d)/,''))
}
export function validHost(s){
  const v=String(s).trim()
  return validIPv4(v)||(/^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/.test(v)&&!v.includes('..'))
}
let cfgIpSaveTimer=null,cfgIpSavePromise=null
function saveCfgIp(){
  clearTimeout(cfgIpSaveTimer)
  S.cfgIpSaving=true
  cfgIpSavePromise=new Promise(resolve=>{
    cfgIpSaveTimer=setTimeout(async()=>{
      try{ await api('/api/settings/lan-ip',{method:'POST',body:{ip:S.cfg.ip,auto:S.cfg.ipAuto}}) }
      catch(e){ toast('局域网 IP 保存失败','订阅节点 IP 可能与页面不一致：'+e.message,'error') }
      finally{ S.cfgIpSaving=false; resolve() }
    },600)
  })
  return cfgIpSavePromise
}
export async function flushCfgIp(){ if(cfgIpSavePromise)await cfgIpSavePromise }
export function setCfgIp(v){
  if(!validHost(v))return
  S.cfg.ip=v.trim(); S.cfg.ipAuto=(S.cfg.ip===accessHost())
  saveCfgIp()
}
export function followAccessIp(){
  S.cfg.ip=accessHost(); S.cfg.ipAuto=true; saveCfgIp()
}
export async function loadLanIp(){
  try{ const r=await api('/api/settings/lan-ip')
    if(r&&r.auto!==false){ S.cfg.ipAuto=true; S.cfg.ip=accessHost(); if(r.ip!==S.cfg.ip)saveCfgIp() }
    else if(r&&validHost(r.ip||'')){ S.cfg.ipAuto=false; S.cfg.ip=r.ip }
  }catch(e){}
}
export function importUrl(){
  const url=subUrl(), name='Vh-Warp'
  switch(S.cfg.client){
    case 'singbox': return 'sing-box://import-remote-profile?url='+encodeURIComponent(url)+'#'+name
    case 'shadowrocket': return 'shadowrocket://add/sub://'+btoa(url)+'?remark='+name
    case 'surge': return 'surge:///install-config?url='+encodeURIComponent(url)
    default: return 'clash://install-config?url='+encodeURIComponent(url)+'&name='+name
  }
}
/* 订阅地址：key 即凭证，只在局域网内可达；节点名随出口动态更新 */
export async function loadSubKey(){
  try{ const r=await api('/api/settings/subscription')
    if(r&&r.key){S.subKey=r.key;S.subKeyError=false}
    else S.subKeyError=true
  }catch(e){ S.subKeyError=true }
}
export function subUrl(){
  const q=[]
  if(S.cfg.mode==='global')q.push('mode=global')
  if(!S.cfg.ads)q.push('ads=0')
  return 'http://'+S.cfg.ip+':'+S.webPort+'/sub/'+S.subKey+'/'+S.cfg.client+(q.length?'?'+q.join('&'):'')
}
export async function resetSubKey(){
  const r=await api('/api/settings/subscription/reset',{method:'POST',body:{}})
  if(r&&r.key)S.subKey=r.key
  return S.subKey
}export function accessHost(){
  const h=(typeof location!=='undefined'&&location.hostname)||''
  return (!h||h==='localhost'||h==='::1')?'127.0.0.1':h
}


export async function loadProxyAuth(){
  try{ const r=await api('/api/settings/proxy-auth')
    S.proxyAuth={username:r?.username||'',hasPassword:!!r?.hasPassword,loaded:true}
  }catch(e){ S.proxyAuth.loaded=false }
  return S.proxyAuth
}
export async function saveProxyAuth(username,password){
  const r=await api('/api/settings/proxy-auth',{method:'POST',body:{username,password}})
  S.proxyAuth={username:r?.username??username,hasPassword:r?.hasPassword!==undefined?!!r.hasPassword:!!password,loaded:true}
  return S.proxyAuth
}
