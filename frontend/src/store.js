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
  toasts:[], modal:null, theme:'auto',
  addOpen:false, addType:'zero', addBusy:false, pendingAuth:null,
  logs:[], lastLogId:0, logsLoaded:false, logLive:true,
  cfg:{ip:'127.0.0.1',client:'clash',mode:'rule',ads:true},
})
export const conn = computed(()=> S.busy ? 'connecting' : (S.status?.connected ? 'connected' : 'disconnected'))
export const activeAccount = computed(()=> S.accounts.find(a=>a.active) || null)
export const proxyAddr = computed(()=> location.hostname + ':' + S.proxyPort)

export async function api(path, opts={}){
  const r = await fetch(path,{method:opts.method||'GET',headers:{'content-type':'application/json'},
    body:opts.body!==undefined?JSON.stringify(opts.body):undefined})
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
  toast(S.theme==='dark'?'已切换深色模式':'已切换浅色模式','','info')
}

/* ---------- auth / polling ---------- */
let pollTimer=null,uptimeTimer=null
export function showAuth(){ S.authed=false; stopPolling() }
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
export async function refreshStatus(){
  S.status=await api('/api/status')
  S.webPort=S.status.webPort||S.webPort; S.proxyPort=S.status.proxyPort||S.proxyPort
}
export async function refreshAccounts(){
  const list=await api('/api/accounts')
  S.accounts=list.map(mapAccount)
}
export async function refreshAll(){
  loadLanIp()
  await Promise.all([refreshStatus(),refreshAccounts(),
    ...(S.logLive?[refreshLogs()]:[])])
}
function startPolling(){
  if(pollTimer)return
  pollTimer=setInterval(()=>{ refreshStatus().catch(()=>{}); if(S.logLive)refreshLogs().catch(()=>{}) },3000)
  uptimeTimer=setInterval(()=>{S.now=Date.now()},1000)
}
function stopPolling(){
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
export const fmtHM=d=>{const p=n=>(n<10?'0':'')+n;return p(d.getHours())+':'+p(d.getMinutes())}
export function probeDots(){ return S.status?.probeDots||[] }
export function dotLabel(dot){
  const d=new Date(dot.at),today=new Date()
  return (d.getDate()===today.getDate()&&d.getMonth()===today.getMonth()?'今天':'昨天')+' '+fmtHM(d)
}
export async function warpAction(btn,label,path,okMsg){
  if(S.busy)return
  S.busy=true; const restore=btnLoading(btn,label)
  try{
    const r=await api(path,{method:'POST',body:{}})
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
    active:!!a.current,pending:!!a.pending,enabled:a.enabled!==0,teamCheck:a.teamCheck||null}
}
export function teamSummary(a){
  const tc=a.teamCheck
  if(a.pending)return {ok:false,summary:'待授权，设备注册未完成',
    hints:['点「打开授权链接」登录 Cloudflare 确认，再把 com.cloudflare.warp:// 回调链接整条粘贴回添加账号弹窗提交。']}
  if(!tc)return {ok:false,summary:'未检测',hints:[]}
  const bad=tc.items.filter(i=>i.ok===false)
  if(!bad.length){
    const reg=tc.items.find(i=>i.key==='registered')
    const summary=a.active&&conn.value==='connected'?'已注册连通 · MASQUE / HTTP3 · 全局模式'
      :reg&&/未启用/.test(reg.current)?'未启用，切换后自动检测连通与协议':'检测正常'
    return {ok:true,summary,hints:[]}
  }
  return {ok:false,summary:bad.map(i=>i.label+'：'+i.current).join(' · '),
    hints:bad.map(i=>i.hint).filter(Boolean)}
}
export async function recheckAccount(a,btn){
  const restore=btnLoading(btn,'检测中…')
  try{
    a.teamCheck=await api('/api/accounts/'+a.id+'/team-check',{method:'POST',body:{}})
    const r=teamSummary(a)
    if(r.ok)toast(a.name+' · Team 检测正常',r.summary)
    else toast(a.name+' · Team 检测异常',r.hints[0]||r.summary,'warn')
  }catch(e){toast('Team 检测失败',e.message,'error')}
  finally{restore()}
}
export async function switchAccount(target,btn){
  if(S.busy)return
  S.busy=true; const restore=btnLoading(btn,'切换中…')
  const win=target.type==='zero'?window.open('about:blank','_blank'):null
  try{
    const r=await api('/api/accounts/'+target.id+'/switch',{method:'POST',body:{}})
    if(r.needsAuth&&r.authUrl){
      S.pendingAuth={accountId:target.id,name:target.name,team:target.detail,authLink:r.authUrl}
      if(win)win.location.href=r.authUrl
      S.addType='zero'; S.addOpen=true
      toast(win?'已打开 Cloudflare 授权链接':'浏览器拦截了新标签页',
        win?'在新标签页登录确认，完成后把回调链接粘贴回来':'请点弹窗里「重新打开授权链接」',win?'info':'warn')
    }else if(r.ok){
      if(win)win.close()
      toast('已切换到 '+target.name,TYPE[target.type].label+' · 隧道重连完成')
    }else{
      if(win)win.close()
      toast('切换失败',r.error||'探活未通，已回滚旧账号','error')
    }
    refreshAll().catch(()=>{})
  }catch(e){if(win)win.close();toast('切换失败',e.message,'error')}
  finally{S.busy=false;restore()}
}
export async function moveAccount(id,dir){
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
    const r=await api('/api/accounts',{method:'POST',body})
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
    const r=await api('/api/warp/registration-token',{method:'POST',body:{tokenUrl:val}})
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
export const freshLogIds = new Set()
export async function refreshLogs(){
  if(refreshingLogs)return
  refreshingLogs=true
  try{
    const rows=await api('/api/logs?limit=1000')
    const maxId=rows.length?rows[rows.length-1].id:0
    const entries=rows.map(r=>{ const d=new Date(r.created_at)
      return {id:r.id,time:isNaN(d)?'--:--:--':fmtHMS(d),level:r.level,message:r.message} })
    if(!S.logsLoaded||maxId<S.lastLogId||(S.lastLogId>0&&rows.length>=1000&&rows[0].id>S.lastLogId+1)){
      S.logs=entries; S.lastLogId=maxId; S.logsLoaded=true; return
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

/* ---------- client config generator ---------- */
export const CFG_META={
  clash:{file:'vh-warp-clash.yaml',name:'Clash Meta',
    note:'<b>导入：</b>Clash Verge / FlClash 等客户端里新建本地配置导入此 YAML。规则集来源 <span class="mono">MetaCubeX/meta-rules-dat</span>，经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/</span> 加速（国内可达，不走 GitHub 直连），客户端每 24 小时自动更新。'},
  singbox:{file:'vh-warp-sing-box.json',name:'sing-box',
    note:'<b>导入：</b>sing-box 客户端（1.11+）导入此 JSON 为本地配置。规则集来源 <span class="mono">SagerNet/sing-geosite</span> 与 <span class="mono">sing-geoip</span>（.srs），经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/SagerNet/</span> 加速（国内可达，不走 GitHub 直连），自动更新。'},
  shadowrocket:{file:'vh-warp-shadowrocket.conf',name:'Shadowrocket',
    note:'<b>导入：</b>Shadowrocket「配置」页导入此 .conf 文件并启用。规则集来源 <span class="mono">Loyalsoldier/surge-rules</span>，经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/Loyalsoldier/surge-rules@release/</span> 加速（国内可达，不走 GitHub 直连）的远程 RULE-SET。'},
  surge:{file:'vh-warp-surge.conf',name:'Surge',
    note:'<b>导入：</b>Surge「配置」里从文件导入此 .conf 并设为当前配置。规则集来源 <span class="mono">Loyalsoldier/surge-rules</span>，经 jsDelivr CDN <span class="mono">cdn.jsdelivr.net/gh/Loyalsoldier/surge-rules@release/</span> 加速（国内可达，不走 GitHub 直连）的远程 RULE-SET。'},
}
export function validIPv4(s){
  const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim())
  return !!m&&m.slice(1).every(n=>+n<=255&&String(+n)===n.replace(/^0+(?=\d)/,''))
}
let cfgIpSaveTimer=null
export function setCfgIp(v){
  if(!validIPv4(v))return
  S.cfg.ip=v.trim()
  clearTimeout(cfgIpSaveTimer)
  cfgIpSaveTimer=setTimeout(()=>{ api('/api/settings/lan-ip',{method:'POST',body:{ip:S.cfg.ip}}).catch(()=>{}) },600)
}
export async function loadLanIp(){
  try{ const r=await api('/api/settings/lan-ip')
    if(r&&validIPv4(r.ip||''))S.cfg.ip=r.ip }catch(e){}
}
/* 每份配置两个节点：HTTP 与 SOCKS5 同端口（Mixed），代理组默认选 HTTP，可在客户端切换 */
const NODE_HTTP='Vh-Warp HTTP 协议', NODE_SOCKS='Vh-Warp SOCKS5 协议', NODE_GROUP='代理'
function cfgClash(){
  const ip=S.cfg.ip,port=S.proxyPort,global=S.cfg.mode==='global',L=[]
  L.push('# Vh-Warp · Clash Meta '+(global?'全局代理':'自动分流')+'配置',
    '# 节点 '+ip+':'+port+'（局域网 Mixed：HTTP + SOCKS5 同端口，双节点默认 HTTP）',
    '# 规则集来源：MetaCubeX/meta-rules-dat，经 jsDelivr CDN（cdn.jsdelivr.net）加速，国内可达','',
    'mixed-port: 7890','allow-lan: false','mode: rule','log-level: info','ipv6: true',
    'external-controller: 127.0.0.1:9090','','dns:','  enable: true','  listen: 127.0.0.1:1053',
    '  enhanced-mode: fake-ip','  fake-ip-range: 198.18.0.1/16',
    "  fake-ip-filter: ['*.lan', '*.local']",
    '  default-nameserver: [223.5.5.5, 119.29.29.29]',
    '  nameserver: [https://dns.alidns.com/dns-query, https://doh.pub/dns-query]',
    '  fallback: [https://1.1.1.1/dns-query, https://8.8.8.8/dns-query]',
    '  fallback-filter: { geoip: true, geoip-code: CN }','',
    'proxies:',
    '  - name: '+NODE_HTTP,'    type: http','    server: '+ip,'    port: '+port,
    '  - name: '+NODE_SOCKS,'    type: socks5','    server: '+ip,'    port: '+port,'',
    'proxy-groups:','  - name: '+NODE_GROUP,'    type: select',
    '    proxies: ['+NODE_HTTP+', '+NODE_SOCKS+', DIRECT]','')
  if(!global){
    const base='https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/'
    const prov=(name,behavior,path)=>{ L.push('  '+name+':','    type: http','    behavior: '+behavior,'    format: mrs',
      '    url: "'+base+path+'"','    path: ./ruleset/'+name+'.mrs','    interval: 86400') }
    L.push('rule-providers:')
    prov('private-ip','ipcidr','geoip/private.mrs')
    if(S.cfg.ads)prov('category-ads-all','domain','geosite/category-ads-all.mrs')
    prov('cn-domain','domain','geosite/cn.mrs')
    prov('proxy-domain','domain','geosite/geolocation-!cn.mrs')
    prov('cn-ip','ipcidr','geoip/cn.mrs')
    L.push('')
  }
  L.push('rules:')
  L.push(global?'  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve':'  - RULE-SET,private-ip,DIRECT,no-resolve',
    '  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve','  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve')
  if(!global){
    if(S.cfg.ads)L.push('  - RULE-SET,category-ads-all,REJECT')
    L.push('  - RULE-SET,cn-domain,DIRECT','  - RULE-SET,proxy-domain,'+NODE_GROUP,
      '  - RULE-SET,cn-ip,DIRECT,no-resolve')
  }
  L.push('  - MATCH,'+NODE_GROUP)
  return L.join('\n')+'\n'
}
function cfgSingbox(){
  const global=S.cfg.mode==='global',rules=[],sets=[]
  const set=(tag,url)=>sets.push({type:'remote',tag,format:'binary',url,download_detour:NODE_GROUP,update_interval:'1d'})
  rules.push({ip_is_private:true,outbound:'direct'})
  if(!global){
    if(S.cfg.ads){set('geosite-category-ads-all','https://cdn.jsdelivr.net/gh/SagerNet/sing-geosite@rule-set/geosite-category-ads-all.srs')
      rules.push({rule_set:'geosite-category-ads-all',action:'reject'})}
    set('geosite-cn','https://cdn.jsdelivr.net/gh/SagerNet/sing-geosite@rule-set/geosite-cn.srs')
    set('geosite-geolocation-!cn','https://cdn.jsdelivr.net/gh/SagerNet/sing-geosite@rule-set/geosite-geolocation-!cn.srs')
    set('geoip-cn','https://cdn.jsdelivr.net/gh/SagerNet/sing-geoip@rule-set/geoip-cn.srs')
    rules.push({rule_set:'geosite-cn',outbound:'direct'},
      {rule_set:'geosite-geolocation-!cn',outbound:NODE_GROUP},
      {rule_set:'geoip-cn',outbound:'direct'})
  }
  const conf={
    log:{level:'info',timestamp:true},
    dns:{servers:[
      {type:'https',tag:'remote',server:'1.1.1.1',detour:NODE_GROUP},
      {type:'udp',tag:'local',server:'223.5.5.5',detour:'direct'}],
      rules:global?[]:[{rule_set:'geosite-cn',server:'local'}],
      final:'remote',strategy:'prefer_ipv4'},
    inbounds:[{type:'mixed',tag:'mixed-in',listen:'127.0.0.1',listen_port:2080}],
    outbounds:[
      {type:'selector',tag:NODE_GROUP,outbounds:[NODE_HTTP,NODE_SOCKS,'direct'],default:NODE_HTTP},
      {type:'http',tag:NODE_HTTP,server:S.cfg.ip,server_port:S.proxyPort},
      {type:'socks',tag:NODE_SOCKS,server:S.cfg.ip,server_port:S.proxyPort,version:'5'},
      {type:'direct',tag:'direct'}],
    route:{rules,rule_set:sets,final:NODE_GROUP,auto_detect_interface:true},
    experimental:{cache_file:{enabled:true}},
  }
  if(!sets.length)delete conf.route.rule_set
  if(!conf.dns.rules.length)delete conf.dns.rules
  return JSON.stringify(conf,null,2)+'\n'
}
function cfgSurgeLike(client){
  const global=S.cfg.mode==='global',base='https://cdn.jsdelivr.net/gh/Loyalsoldier/surge-rules@release/',L=[]
  L.push('# Vh-Warp · '+CFG_META[client].name+' '+(global?'全局代理':'自动分流')+'配置',
    '# 节点 '+S.cfg.ip+':'+S.proxyPort+'（局域网 Mixed：HTTP + SOCKS5 同端口，双节点默认 HTTP）',
    '# 规则集来源：Loyalsoldier/surge-rules，经 jsDelivr CDN（cdn.jsdelivr.net）加速，国内可达','',
    '[General]')
  if(client==='surge')L.push('loglevel = notify','ipv6 = true',
    'dns-server = 223.5.5.5, 119.29.29.29, system',
    'skip-proxy = 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local')
  else L.push('bypass-system = true','ipv6 = true',
    'dns-server = 223.5.5.5, 119.29.29.29',
    'skip-proxy = 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local')
  L.push('','[Proxy]',
    NODE_HTTP+' = http, '+S.cfg.ip+', '+S.proxyPort,
    NODE_SOCKS+' = socks5, '+S.cfg.ip+', '+S.proxyPort,'',
    '[Proxy Group]',NODE_GROUP+' = select, '+NODE_HTTP+', '+NODE_SOCKS+', DIRECT','','[Rule]')
  L.push('RULE-SET,'+base+'private.txt,DIRECT')
  if(!global){
    if(S.cfg.ads)L.push('RULE-SET,'+base+'reject.txt,REJECT')
    L.push('RULE-SET,'+base+'direct.txt,DIRECT',
      'RULE-SET,'+base+'proxy.txt,代理',
      'RULE-SET,'+base+'cncidr.txt,DIRECT',
      'GEOIP,CN,DIRECT')
  }
  L.push('FINAL,'+NODE_GROUP+(client==='surge'?',dns-failed':''),'','[Host]','localhost = 127.0.0.1')
  return L.join('\n')+'\n'
}
export function cfgText(){
  if(S.cfg.client==='clash')return cfgClash()
  if(S.cfg.client==='singbox')return cfgSingbox()
  return cfgSurgeLike(S.cfg.client)
}
