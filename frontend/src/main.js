/* Vh-Warp 管理台前端：视觉与交互按已批准预览 1:1，数据全部来自真实 API */
var $=function(s,c){return (c||document).querySelector(s)};
var $$=function(s,c){return Array.prototype.slice.call((c||document).querySelectorAll(s))};

var IC={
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
  scrollDown:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v13M6 11l6 6 6-6M5 21h14"/></svg>'
};
function esc(s){return String(s==null?"":s).replace(/[&<>\"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}

/* ---------- API ---------- */
async function api(path,opts){
  opts=opts||{};
  var r=await fetch(path,{method:opts.method||"GET",headers:{"content-type":"application/json"},
    body:opts.body!==undefined?JSON.stringify(opts.body):undefined});
  var j=await r.json().catch(function(){return {}});
  if(r.status===401&&path.indexOf("/api/auth/")!==0){showAuth();throw new Error(j.error||"未登录")}
  if(!r.ok)throw new Error(j.error||("请求失败 HTTP "+r.status));
  return j;
}

/* ---------- toast ---------- */
function toast(msg,sub,type){
  var box=$("#toasts"),el=document.createElement("div");el.className="toast";
  var icon=type==="error"?IC.x:(type==="warn"?IC.warn:(type==="info"?IC.info:IC.check));
  el.innerHTML='<span class="t-ic">'+icon+'</span><span class="t-msg">'+esc(msg)+(sub?'<span class="t-sub">'+esc(sub)+'</span>':'')+'</span>';
  box.appendChild(el);
  requestAnimationFrame(function(){requestAnimationFrame(function(){el.classList.add("in")})});
  setTimeout(function(){el.classList.add("out");setTimeout(function(){el.remove()},340)},3400);
  while(box.children.length>3)box.firstChild.remove();
}

/* ---------- 统一按钮 loading ---------- */
function btnLoading(btn,label){
  if(!btn||btn.dataset.loading)return function(){};
  var old=btn.innerHTML,w=btn.offsetWidth;
  btn.dataset.loading="1";btn.disabled=true;
  if(w)btn.style.minWidth=w+"px";
  btn.innerHTML='<span class="spinner"></span><span>'+esc(label)+'</span>';
  var t0=Date.now();
  return function restore(){
    var wait=Math.max(0,300-(Date.now()-t0));
    setTimeout(function(){
      if(!document.body.contains(btn))return;
      btn.innerHTML=old;btn.disabled=false;btn.style.minWidth="";delete btn.dataset.loading;
    },wait);
  };
}

/* ---------- modal：点空白 / Esc 不关闭，只能点 X 或明确按钮 ---------- */
var modalCb=null;
function confirmModal(opts){
  $("#modal-title").textContent=opts.title;
  $("#modal-desc").textContent=opts.desc;
  var ic=$("#modal-icon");ic.innerHTML=opts.icon||IC.info;
  ic.className="m-icon"+(opts.danger?" danger":"");
  var ok=$("#modal-ok");ok.textContent=opts.okText||"确认";
  ok.className="btn "+(opts.danger?"btn-danger":"btn-primary");
  modalCb=opts.onOk;
  $("#overlay").classList.add("open");
  setTimeout(function(){ok.focus()},120);
}
function closeModal(){$("#overlay").classList.remove("open");modalCb=null}
$("#modal-cancel").addEventListener("click",closeModal);
$("#modal-close").addEventListener("click",closeModal);
$("#modal-ok").addEventListener("click",function(){var cb=modalCb;closeModal();if(cb)cb()});
document.addEventListener("keydown",function(e){if(e.key==="Escape")closeSelect()});

/* ---------- eye toggles ---------- */
$$(".eye").forEach(function(btn){
  btn.innerHTML=IC.eye;
  btn.addEventListener("click",function(){
    var inp=document.getElementById(btn.getAttribute("data-eye"));
    var show=inp.type==="password";
    inp.type=show?"text":"password";
    btn.innerHTML=show?IC.eyeOff:IC.eye;
    inp.focus();
  });
});

/* ---------- theme ---------- */
var themeMode="auto";
function effectiveDark(){
  if(themeMode==="dark")return true;
  if(themeMode==="light")return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
function applyTheme(){
  if(themeMode==="auto")document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme",themeMode);
  $("#theme-btn").innerHTML=effectiveDark()?IC.sun:IC.moon;
}
applyTheme();
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",applyTheme);
$("#theme-btn").addEventListener("click",function(){
  themeMode=effectiveDark()?"light":"dark";applyTheme();
  toast(themeMode==="dark"?"已切换深色模式":"已切换浅色模式","","info");
});

/* ---------- 全局状态 ---------- */
var authMode="login",webPort=61116,proxyPort=61111;
var status=null,accounts=[],conn="disconnected",busyAction=false;
var TYPE={
  zero:{label:"Zero Trust",name:"Zero Trust 团队",desc:"Cloudflare One 团队账号",icon:IC.shield},
  free:{label:"普通免费",name:"普通免费账号",desc:"自动注册，零配置",icon:IC.globe},
  plus:{label:"WARP+",name:"WARP+ 账号",desc:"License Key 激活",icon:IC.zap}
};
var TYPE_OF={zero_trust:"zero",consumer:"free",warp_plus:"plus"};
function activeAccount(){return accounts.filter(function(a){return a.active})[0]}
function proxyAddr(){return location.hostname+":"+proxyPort}

/* ---------- auth：登录 / 首次设密按后端状态互斥 ---------- */
function applyAuthMode(hasPassword){
  authMode=hasPassword?"login":"setup";
  var setup=authMode==="setup";
  $("#auth-pw2-field").hidden=!setup;
  $("#auth-pw-label").textContent=setup?"设置管理员密码":"管理员密码";
  $("#auth-pw").placeholder=setup?"设置密码（至少 8 位）":"输入密码";
  $("#auth-pw").autocomplete=setup?"new-password":"current-password";
  $("#auth-sub").textContent=setup?"首次访问，请设置管理员密码后进入管理台。":"登录后管理你的 WARP 局域网代理节点。";
  $("#auth-submit-text").textContent=setup?"设置密码并进入":"进入管理台";
}
function applyPorts(){
  $("#auth-web-port").textContent=webPort;
  $("#auth-proxy-port").textContent=proxyPort;
  $("#kv-web").textContent=webPort;
  $("#kv-proxy").textContent=proxyPort+" · Mixed";
  $("#stat-proxy-port").textContent=proxyPort;
  $("#head-proxy").textContent=proxyAddr();
  $("#stat-proxy-card").setAttribute("data-copy",proxyAddr());
}
function showAuth(){
  $("#app").classList.remove("on");
  $("#auth").style.display="";
  stopPolling();
}
function showApp(){
  $("#auth").style.display="none";
  $("#app").classList.add("on");
  startPolling();
}
async function initAuth(){
  try{
    var s=await api("/api/auth/state");
    webPort=s.webPort||webPort;proxyPort=s.proxyPort||proxyPort;applyPorts();
    applyAuthMode(s.hasPassword);
    if(s.loggedIn){showApp();await refreshAll()}
  }catch(e){toast("无法连接管理台后端",e.message,"error")}
}
$("#auth-form").addEventListener("submit",async function(e){
  e.preventDefault();
  var pw=$("#auth-pw").value;
  if(authMode==="setup"){
    if(pw.length<8){toast("密码至少 8 位","请设置更长的管理员密码","error");$("#auth-pw").focus();return}
    if(pw!==$("#auth-pw2").value){toast("两次输入的密码不一致","请重新确认密码","error");$("#auth-pw2").focus();return}
  }else if(!pw){toast("请输入管理员密码","","error");$("#auth-pw").focus();return}
  var btn=$("#auth-submit"),restore=btnLoading(btn,authMode==="setup"?"正在保存…":"正在登录…");
  try{
    await api(authMode==="setup"?"/api/auth/setup":"/api/auth/login",{method:"POST",body:{password:pw}});
    $("#auth-pw").value="";$("#auth-pw2").value="";
    showApp();await refreshAll();
    toast(authMode==="setup"?"管理员密码已设置":"欢迎回来",
      status&&status.connected?("隧道已连接 · 出口 "+(status.exitIp||"—")):"隧道当前未连接");
  }catch(err){toast(authMode==="setup"?"设置密码失败":"登录失败",err.message,"error")}
  finally{restore()}
});
$("#logout-btn").addEventListener("click",function(){
  confirmModal({title:"退出登录？",desc:"退出后需要重新输入管理员密码才能进入管理台，隧道连接不受影响。",okText:"退出",icon:IC.info,
    onOk:async function(){
      try{await api("/api/auth/logout",{method:"POST",body:{}})}catch(e){}
      applyAuthMode(true);showAuth();toast("已退出登录","","info");
    }});
});

/* ---------- dock nav ---------- */
function goPage(name){
  $$(".dock-btn[data-page]").forEach(function(b){b.classList.toggle("active",b.getAttribute("data-page")===name)});
  $$(".page").forEach(function(p){p.classList.toggle("active",p.id==="page-"+name)});
  window.scrollTo({top:0,behavior:"smooth"});
  if(name==="logs"&&logAutoScroll)requestAnimationFrame(function(){scrollLogToBottom(false)});
}
$$(".dock-btn[data-page]").forEach(function(b){
  b.addEventListener("click",function(){goPage(b.getAttribute("data-page"))});
});
var dock=$("#dock");
dock.addEventListener("mousemove",function(e){
  $$(".dock-btn svg",dock).forEach(function(ic){
    var r=ic.getBoundingClientRect(),cx=r.left+r.width/2;
    var d=Math.abs(e.clientX-cx),s=Math.max(1,1.45-d/130);
    ic.style.transform="scale("+s.toFixed(3)+") translateY("+(-(s-1)*7).toFixed(1)+"px)";
  });
});
dock.addEventListener("mouseleave",function(){
  $$(".dock-btn svg",dock).forEach(function(ic){ic.style.transform=""});
});

/* ---------- 状态渲染 ---------- */
function exitText(){
  var l=status&&status.exitLocation;
  if(!l||!l.country)return "—";
  return l.coloCity?l.country+"·"+l.coloCity+"（"+l.colo+" 机房）":l.country+"（"+l.colo+" 机房）";
}
function renderStatus(){
  if(!status)return;
  webPort=status.webPort||webPort;proxyPort=status.proxyPort||proxyPort;applyPorts();
  conn=busyAction?"connecting":(status.connected?"connected":"disconnected");
  var fail=status.failStreak||0;
  var pill=$("#hero-pill"),top=$("#top-status");
  var loc=status.exitLocation||{};
  var map={
    connected:{cls:fail>0?"pill warn":"pill ok",
      text:fail>0?("探活失败 "+fail+" / 3"):"WARP 已连接",
      top:fail>0?("探活失败 "+fail+" / 3"):"已连接",title:"已连接",
      sub:'出口位于 <b>'+esc(exitText())+'</b>，经 Cloudflare 边缘网络转发，真实 IP 已隐藏。',toggle:"断开"},
    connecting:{cls:"pill warn",text:"正在连接…",top:"连接中",title:"连接中…",
      sub:"正在与 Cloudflare 边缘节点建立 MASQUE 隧道，请稍候。",toggle:"连接中…"},
    disconnected:{cls:"pill bad",text:"未连接",top:"未连接",title:"已断开",
      sub:status.allFailed?"全部账号探活失败，容灾重试中。检查网络后点「连接」。"
        :"隧道已断开，局域网代理当前不可用。点击「连接」恢复。",toggle:"连接"}
  }[conn];
  pill.className=map.cls;$("#hero-pill-text").textContent=map.text;
  top.className=map.cls;$("#top-status-text").textContent=map.top;
  $("#hero-title").textContent=map.title;
  $("#hero-sub").innerHTML=map.sub;
  $("#head-title").textContent=conn==="connected"?"隧道运行中，一切正常。":conn==="connecting"?"隧道连接中…":"隧道已断开。";
  $("#toggle-conn-text").textContent=map.toggle;
  var tc=$("#btn-toggle-conn");
  tc.className="btn "+(conn==="disconnected"?"btn-primary":conn==="connecting"?"btn-ghost":"btn-danger");
  tc.disabled=conn==="connecting";
  tc.setAttribute("aria-label",conn==="disconnected"?"连接隧道":conn==="connecting"?"正在连接隧道":"断开隧道连接");
  $("#hero-colo").textContent=loc.colo?("colo "+loc.colo+" · "+loc.country):"colo —";
  $("#latency-colo").textContent=loc.colo?("机房 "+loc.colo+" · "+loc.country+(loc.coloCity?"·"+loc.coloCity:"")):"机房 —";
  $("#kv-svc").textContent=status.warpSvcPid?("运行中 · pid "+status.warpSvcPid):(status.available?"未运行":"本地无 warp 客户端");
  $("#kv-arch").textContent=status.arch||"—";
  /* 延迟与统计 */
  $("#latency-val").textContent=conn==="connected"&&status.probeMs?status.probeMs:"—";
  var ps=status.probeStats||{};
  $("#stat-latency").textContent=ps.avgMs!=null?ps.avgMs+" ms":"—";
  $("#stat-jitter").textContent="抖动 "+(ps.jitterMs!=null?"±"+ps.jitterMs+" ms":"—");
  $("#stat-ip").textContent=status.connected&&status.exitIp?status.exitIp:"—";
  $("#stat-ip-card").setAttribute("data-copy",status.exitIp||"");
  $("#stat-ip-sub").textContent=(loc.country?(loc.country+"·"+loc.colo+" "+(loc.coloCity||"机房")):"—")+" · 点击复制";
  $("#stat-ip-more").textContent="Cloudflare"+(status.warpValue?" · warp="+status.warpValue:"")+(status.gateway?" · gateway="+status.gateway:"");
  var lastDot=probeDots()[143];
  if(status.lastProbeAt||lastDot){
    var d=status.lastProbeAt?new Date(status.lastProbeAt):new Date(lastDot.at);
    $("#last-probe").textContent=fmtHMS(d);
    $("#last-beat").textContent=fmtHMS(d);
    var lastState=status.manualDisconnected?"none":status.lastProbeAt?(status.lastProbeOk?"ok":"bad"):lastDot.state;
    $("#last-probe-state").textContent=lastState==="none"?"断开状态":lastState==="ok"?"通":"不通";
    $("#last-probe-dot").style.background=lastState==="none"?"var(--ink3)":lastState==="ok"?"var(--ok)":"var(--bad)";
  }
  renderHealth();renderDotMatrix();renderAvailability();renderProbeReadout();renderProbeAxis();
  renderTraffic();tickUptime();
  var a=activeAccount();
  $("#head-account").textContent=a?a.name:"（无）";
  var badge=$("#hero-badge");
  if(a){badge.className="badge "+a.type;badge.textContent=TYPE[a.type].label}
  else{badge.className="badge";badge.textContent="无账号"}
}
function fmtHMS(d){var p=function(n){return (n<10?"0":"")+n};return p(d.getHours())+":"+p(d.getMinutes())+":"+p(d.getSeconds())}
function fmtHM(d){var p=function(n){return (n<10?"0":"")+n};return p(d.getHours())+":"+p(d.getMinutes())}
function tickUptime(){
  var sec=status&&status.connected&&status.connectedSince?Math.floor((Date.now()-status.connectedSince)/1000):0;
  var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;
  var p=function(n){return (n<10?"0":"")+n};
  $("#stat-uptime").textContent=p(h)+":"+p(m)+":"+p(s);
}

/* ---------- 探活点阵 / 健康指标 ---------- */
function probeDots(){return (status&&status.probeDots)||[]}
function dotLabel(dot){
  var d=new Date(dot.at),today=new Date();
  var day=d.getDate()===today.getDate()&&d.getMonth()===today.getMonth()?"今天":"昨天";
  return day+" "+fmtHM(d);
}
function dotTip(dot){
  if(dot.state==="none")return dotLabel(dot)+" · 断开状态 · 无探活数据";
  if(dot.state==="bad")return dotLabel(dot)+" · 不通 · 已触发自动重连";
  return dotLabel(dot)+" · 通"+(dot.ms!=null?" · "+dot.ms+" ms":"");
}
function renderProbeReadout(){
  var el=$("#probe-readout");
  var lastDot=probeDots()[143];
  if(!status||(!status.lastProbeAt&&!lastDot)){el.innerHTML="最新探活 <b>—</b>";return}
  var d=status.lastProbeAt?new Date(status.lastProbeAt):new Date(lastDot.at);
  var today=new Date();
  var label=(d.getDate()===today.getDate()?"今天":"昨天")+" "+fmtHM(d);
  var lastState=status.manualDisconnected?"none":status.lastProbeAt?(status.lastProbeOk?"ok":"bad"):lastDot.state;
  if(lastState==="none")
    el.innerHTML='最新探活 <b>'+label+'</b> · <span class="ro-none">断开状态</span> · 无探活数据';
  else if(lastState==="bad")
    el.innerHTML='最新探活 <b>'+label+'</b> · <span class="ro-bad">不通</span> · 已触发自动重连';
  else
    el.innerHTML='最新探活 <b>'+label+'</b> · <span class="ro-ok">通</span>'+((status.probeMs||lastDot.ms)?" · "+(status.probeMs||lastDot.ms)+" ms":"");
}
function renderAvailability(){
  var dots=probeDots();
  var ok=dots.filter(function(d){return d.state==="ok"}).length;
  var bad=dots.filter(function(d){return d.state==="bad"}).length;
  var none=dots.filter(function(d){return d.state==="none"}).length;
  var denom=ok+bad;
  $("#avail-pct").textContent=(denom?ok/denom*100:0).toFixed(1)+"%";
  $("#avail-count").textContent=ok+" / "+denom;
  $("#avail-none-note").textContent=none?" · 断开 "+none+" 不计":"";
  $("#legend-ok").textContent=ok;$("#legend-bad").textContent=bad;$("#legend-none").textContent=none;
}
function renderDotMatrix(){
  hideProbeTip();
  var dots=probeDots(),html="";
  for(var col=0;col<24;col++){
    html+='<div class="dot-col">';
    for(var row=0;row<6;row++){
      var i=col*6+row,dot=dots[i]||{state:"none",at:Date.now()-(143-i)*600000,ms:null};
      html+='<button type="button" class="probe-dot '+dot.state+(i===143?" latest":"")+
        '" data-probe="'+i+'" aria-label="'+esc(dotTip(dot))+'"></button>';
    }
    html+="</div>";
  }
  $("#dot-matrix").innerHTML=html;
}
function renderProbeAxis(){
  var marks=[{h:24,label:"24 小时前"},{h:18,label:"18 小时前"},{h:12,label:"12 小时前"},{h:6,label:"6 小时前"},{h:0,label:"现在"}];
  var now=new Date();
  $("#probe-axis").innerHTML=marks.map(function(m){
    var d=new Date(now.getTime()-m.h*3600000);
    var day=d.getDate()===now.getDate()?"今天":"昨天";
    return "<span><b>"+m.label+'</b><em class="mono">'+day+" "+fmtHM(d)+"</em></span>";
  }).join("");
}
function hideProbeTip(){
  var tip=$("#probe-tip");if(tip)tip.classList.remove("show");
  $$(".probe-dot.tip-on").forEach(function(d){d.classList.remove("tip-on")});
}
function showProbeTip(dotEl){
  var i=+dotEl.getAttribute("data-probe"),dot=probeDots()[i];
  if(!dot)return;
  var s=dot.state,tip=$("#probe-tip"),wrap=$("#probe-wrap");
  var head=s==="none"?"断开状态":s==="bad"?"不通":"通";
  var sub=s==="none"?"无探活数据 · 不计入可用率":
          s==="bad"?"探活失败 · 已触发自动重连":
          "探活正常"+(dot.ms!=null?" · 延迟 "+dot.ms+" ms":"");
  tip.innerHTML='<div class="pt-head"><i class="'+s+'"></i>'+head+
    '<span class="pt-time mono">'+dotLabel(dot)+'</span></div><div class="pt-sub">'+sub+"</div>";
  $$(".probe-dot.tip-on").forEach(function(d){if(d!==dotEl)d.classList.remove("tip-on")});
  dotEl.classList.add("tip-on");
  var wr=wrap.getBoundingClientRect(),dr=dotEl.getBoundingClientRect();
  var cx=dr.left-wr.left+dr.width/2;
  var tipW=tip.offsetWidth,tipH=tip.offsetHeight;
  var left=Math.max(tipW/2+2,Math.min(cx,wr.width-tipW/2-2));
  var caret=Math.max(16,Math.min(cx-(left-tipW/2),tipW-16));
  var below=(dr.top-wr.top)<tipH+16;
  tip.style.left=left+"px";
  tip.style.top=(below?dr.bottom-wr.top:dr.top-wr.top)+"px";
  tip.style.setProperty("--caret-x",caret+"px");
  tip.classList.toggle("below",below);
  tip.classList.add("show");
}
(function bindDotMatrix(){
  var matrix=$("#dot-matrix");
  function dotOf(e){return e.target.closest?e.target.closest("[data-probe]"):null}
  matrix.addEventListener("mouseover",function(e){var t=dotOf(e);if(t)showProbeTip(t)});
  matrix.addEventListener("mouseleave",hideProbeTip);
  matrix.addEventListener("click",function(e){var t=dotOf(e);if(t)showProbeTip(t)});
  matrix.addEventListener("focusin",function(e){var t=dotOf(e);if(t)showProbeTip(t)});
  matrix.addEventListener("focusout",function(e){
    if(!e.relatedTarget||!matrix.contains(e.relatedTarget))hideProbeTip();
  });
  document.addEventListener("click",function(e){if(!dotOf(e))hideProbeTip()});
  document.addEventListener("keydown",function(e){if(e.key==="Escape")hideProbeTip()});
  window.addEventListener("resize",hideProbeTip);
})();
function renderHealth(){
  var fail=status?(status.failStreak||0):0;
  $("#reconnect-count").textContent=status?(status.autoRecoveries||0):0;
  $("#last-reconnect").textContent=status&&status.lastReconnectAt?fmtHM(new Date(status.lastReconnectAt)):"--:--";
  $("#fail-count").textContent=fail;
  $("#fail-num").className="metric-num"+(fail>=3?" bad-num":(fail>0?" warn-num":""));
  $$("#fail-segs i").forEach(function(seg,idx){seg.classList.toggle("filled",idx<fail)});
  $("#fail-hint").textContent=
    conn==="disconnected"?"隧道已断开，探活暂停，恢复连接后继续":
    fail===0?"当前探活正常，连续失败已清零":
    fail>=3?"已达 3 次阈值，正在自动重连…":
    "再连续失败 "+(3-fail)+" 次将触发自动重连";
}

/* ---------- 流量 ---------- */
function fmtRate(v,el,unit){
  if(v==null){el.textContent="—";unit.textContent="B/s";return}
  var units=["B/s","KB/s","MB/s","GB/s"],i=0;
  while(v>=1024&&i<units.length-1){v/=1024;i++}
  el.textContent=i===0?Math.round(v):v.toFixed(1);unit.textContent=units[i];
}
function fmtTotal(v,el,unit){
  var units=["B","KB","MB","GB","TB"],i=0;v=v||0;
  while(v>=1024&&i<units.length-1){v/=1024;i++}
  el.textContent=i===0?Math.round(v):v.toFixed(2);unit.textContent=units[i];
}
function rateBar(v){
  if(!v)return 8;
  return Math.min(96,8+Math.log10(v+1)*14);
}
function renderTraffic(){
  var t=status&&status.traffic;
  fmtRate(t?t.downBps:null,$("#rate-down"),$("#rate-down-unit"));
  fmtRate(t?t.upBps:null,$("#rate-up"),$("#rate-up-unit"));
  $("#bar-down").style.width=rateBar(t?t.downBps:0)+"%";
  $("#bar-up").style.width=rateBar(t?t.upBps:0)+"%";
  fmtTotal(t?t.totalDown24h:0,$("#total-down"),$("#total-down-unit"));
  fmtTotal(t?t.totalUp24h:0,$("#total-up"),$("#total-up-unit"));
}

/* ---------- 连接控制 ---------- */
async function warpAction(btn,label,path,okMsg){
  if(busyAction)return;
  busyAction=true;renderStatus();
  var restore=btnLoading(btn,label);
  try{
    var r=await api(path,{method:"POST",body:{}});
    await refreshStatus();
    if(r.ok===false)toast("操作未成功","隧道探活未通，详见日志","warn");
    else toast(okMsg,status&&status.exitIp?("出口 "+status.exitIp+" · "+exitText()):"");
  }catch(e){toast("操作失败",e.message,"error")}
  finally{busyAction=false;restore();renderStatus()}
}
$("#btn-restart").addEventListener("click",function(){
  var btn=this;
  confirmModal({title:"重启隧道？",desc:"warp-svc 将重启并重新建立连接，期间代理会短暂中断约数秒。",okText:"重启",icon:IC.zap,
    onOk:function(){warpAction(btn,"重启中…","/api/warp/restart","隧道已重启")}});
});
$("#btn-switch").addEventListener("click",function(){goPage("accounts")});
$("#btn-toggle-conn").addEventListener("click",function(){
  if(conn==="connecting"||busyAction)return;
  var btn=this;
  if(conn==="disconnected")warpAction(btn,"连接中…","/api/warp/connect","已连接");
  else confirmModal({title:"断开连接？",desc:"断开后局域网内所有经 :"+proxyPort+" 的代理流量将中断，直到重新连接。",okText:"断开",danger:true,icon:IC.warn,
    onOk:async function(){
      var restore=btnLoading(btn,"断开中…");
      try{
        await api("/api/warp/disconnect",{method:"POST",body:{}});
        await refreshStatus();
        toast("隧道已断开","代理入口 :"+proxyPort+" 当前不可用","warn");
      }catch(e){toast("断开失败",e.message,"error")}
      finally{restore()}
    }});
});
function copyText(text,name){
  if(!text){toast("暂无可复制内容","","warn");return}
  function done(){toast("已复制"+name,text)}
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(function(){fallback()});
  }else fallback();
  function fallback(){
    var ta=document.createElement("textarea");ta.value=text;ta.style.position="fixed";ta.style.opacity="0";
    document.body.appendChild(ta);ta.select();
    try{document.execCommand("copy");done()}catch(e){toast("复制失败","请手动复制："+text,"error")}
    ta.remove();
  }
}
$$("[data-copy]").forEach(function(el){
  el.addEventListener("click",function(){copyText(el.getAttribute("data-copy"),el.getAttribute("data-copy-name"))});
});

/* ---------- 账号 ---------- */
function mapAccount(a){
  var type=TYPE_OF[a.type]||"free";
  var detail,meta;
  if(type==="zero"){
    detail=(a.team||"").indexOf(".")>=0?a.team:(a.team+".cloudflareaccess.com");
    meta=a.pending?"待授权":"设备已注册 · MASQUE";
  }else if(type==="plus"){
    detail="License "+(a.license_key||"••••••");meta="WARP+ License Key 已保存";
  }else{detail="WARP Free · 自动注册";meta="无需凭据 · 适合临时备用"}
  return {id:a.id,name:a.name,type:type,rawType:a.type,detail:detail,meta:meta,
    active:!!a.current,pending:!!a.pending,enabled:a.enabled!==0,teamCheck:a.teamCheck||null};
}
function teamSummary(a){
  var tc=a.teamCheck;
  if(a.pending)return {ok:false,summary:"待授权，设备注册未完成",
    hints:["点「打开授权链接」登录 Cloudflare 确认，再把 com.cloudflare.warp:// 回调链接整条粘贴回添加账号弹窗提交。"]};
  if(!tc)return {ok:false,summary:"未检测",hints:[]};
  var bad=tc.items.filter(function(i){return i.ok===false});
  if(!bad.length){
    var reg=tc.items.filter(function(i){return i.key==="registered"})[0];
    var summary=a.active&&conn==="connected"?"已注册连通 · MASQUE / HTTP3 · 全局模式"
      :reg&&/未启用/.test(reg.current)?"未启用，切换后自动检测连通与协议":"检测正常";
    return {ok:true,summary:summary,hints:[]};
  }
  return {ok:false,
    summary:bad.map(function(i){return i.label+"："+i.current}).join(" · "),
    hints:bad.map(function(i){return i.hint}).filter(Boolean)};
}
function accMetaHTML(a){
  if(a.type!=="zero")
    return '<div class="acc-meta"><span class="m-text" title="'+esc(a.meta)+'">'+esc(a.meta)+"</span></div>";
  var r=teamSummary(a);
  var tip="Team 检测："+r.summary+(r.hints.length?"。"+r.hints.join(" "):"");
  return '<div class="acc-meta">'+IC.shield+
    '<span class="m-text" title="'+esc(tip)+'">Team 检测 · '+esc(r.summary)+"</span>"+
    '<span class="pill '+(r.ok?"ok":"warn")+'" style="height:22px;font-size:11px"><span class="dot"></span>'+
    (r.ok?"正常":"异常")+"</span>"+
    '<button type="button" class="recheck-btn" data-recheck="'+a.id+'" aria-label="重新检测 Team 状态" title="重新检测">'+
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;color:currentColor"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>'+
    "<span>重新检测</span></button></div>";
}
function renderAccounts(){
  $("#acc-count").textContent=accounts.length;
  var c2=$("#acc-count-2");if(c2)c2.textContent=accounts.length;
  $("#acc-list").innerHTML=accounts.length?accounts.map(function(a,idx){
    var t=TYPE[a.type];
    return '<article class="card acc'+(a.active?" is-active":"")+'" data-acc-id="'+a.id+'">'+
      '<div class="reorder" role="group" aria-label="容灾顺位 '+(idx+1)+'，调整顺序">'+
      '<button type="button" class="move-btn" data-move-up="'+a.id+'" aria-label="上移「'+esc(a.name)+'」，提高容灾顺位" title="上移，提高容灾顺位"'+(idx===0?" disabled":"")+'>'+IC.chevUp+'</button>'+
      '<span class="rank-num mono" title="容灾顺位 '+(idx+1)+'">'+(idx+1)+'</span>'+
      '<button type="button" class="move-btn" data-move-down="'+a.id+'" aria-label="下移「'+esc(a.name)+'」，降低容灾顺位" title="下移，降低容灾顺位"'+(idx===accounts.length-1?" disabled":"")+'>'+IC.chevDown+'</button>'+
      '</div>'+
      '<div class="acc-ava">'+t.icon+'</div>'+
      '<div class="acc-main">'+
      '<div class="acc-name"><span class="nm" title="'+esc(a.name)+'">'+esc(a.name)+'</span><span class="badge '+a.type+'">'+t.label+'</span>'+
      (a.active?'<span class="pill ok hide-m" style="height:22px;font-size:11px"><span class="dot"></span>使用中</span>':'')+
      (a.pending?'<span class="pill warn" style="height:22px;font-size:11px"><span class="dot"></span>待授权</span>':'')+'</div>'+
      '<div class="acc-detail mono" title="'+esc(a.detail)+'">'+esc(a.detail)+'</div>'+
      accMetaHTML(a)+
      '</div>'+
      '<div class="acc-actions">'+
      (a.active
        ?'<button class="btn btn-ghost btn-sm" disabled>当前账号</button>'
        :a.pending
          ?'<button class="btn btn-primary btn-sm" data-auth="'+a.id+'">打开授权链接</button>'
          :'<button class="btn btn-primary btn-sm" data-switch="'+a.id+'">切换到此账号</button>')+
      '<button class="btn btn-danger btn-sm" data-del="'+a.id+'">'+IC.trash.replace("<svg",'<svg width="14" height="14"')+'删除</button>'+
      '</div></article>';
  }).join(""):'<div class="card panel" style="text-align:center;color:var(--ink2)">还没有账号，点右上角「添加账号」开始。</div>';
  $$("[data-move-up]").forEach(function(b){
    b.addEventListener("click",function(){moveAccount(+b.getAttribute("data-move-up"),-1)});
  });
  $$("[data-move-down]").forEach(function(b){
    b.addEventListener("click",function(){moveAccount(+b.getAttribute("data-move-down"),1)});
  });
  $$("[data-recheck]").forEach(function(b){
    b.addEventListener("click",async function(){
      var target=accounts.filter(function(a){return a.id==b.getAttribute("data-recheck")})[0];
      var restore=btnLoading(b,"检测中…");
      try{
        target.teamCheck=await api("/api/accounts/"+target.id+"/team-check",{method:"POST",body:{}});
        renderAccounts();
        var r=teamSummary(target);
        if(r.ok)toast(target.name+" · Team 检测正常",r.summary);
        else toast(target.name+" · Team 检测异常",r.hints[0]||r.summary,"warn");
      }catch(e){toast("Team 检测失败",e.message,"error");restore()}
    });
  });
  $$("[data-auth]").forEach(function(b){
    b.addEventListener("click",function(){
      var target=accounts.filter(function(a){return a.id==b.getAttribute("data-auth")})[0];
      startAuth(target,b);
    });
  });
  $$("[data-switch]").forEach(function(b){
    b.addEventListener("click",function(){
      var target=accounts.filter(function(a){return a.id==b.getAttribute("data-switch")})[0];
      confirmModal({title:"切换到「"+target.name+"」？",desc:"隧道将断开并以该账号重新连接，代理地址 :"+proxyPort+" 不变。",okText:"切换并重连",icon:TYPE[target.type].icon,
        onOk:function(){switchAccount(target,b)}});
    });
  });
  $$("[data-del]").forEach(function(b){
    b.addEventListener("click",function(){
      var target=accounts.filter(function(a){return a.id==b.getAttribute("data-del")})[0];
      confirmModal({title:"删除「"+target.name+"」？",desc:target.active?"这是当前使用中的账号，删除后隧道将断开，需要切换到其他账号才能恢复。":"删除后该账号的凭据将从本地移除，此操作不可撤销。",okText:"删除",danger:true,icon:IC.trash,
        onOk:async function(){
          var restore=btnLoading(b,"删除中…");
          try{
            var r=await api("/api/accounts/"+target.id,{method:"DELETE"});
            await refreshAll();
            toast("已删除 "+target.name,"",r.wasCurrent?"warn":"info");
          }catch(e){toast("删除失败",e.message,"error");restore()}
        }});
    });
  });
}
async function switchAccount(target,btn){
  if(busyAction)return;
  busyAction=true;renderStatus();
  var restore=btnLoading(btn,"切换中…");
  var win=target.type==="zero"?window.open("about:blank","_blank"):null;
  try{
    var r=await api("/api/accounts/"+target.id+"/switch",{method:"POST",body:{}});
    if(r.needsAuth&&r.authUrl){
      pendingAuth={accountId:target.id,name:target.name,team:target.detail,authLink:r.authUrl};
      if(win)win.location.href=r.authUrl;
      addState.type="zero";renderAddForm();
      $("#add-team").value=target.detail.replace(/\.cloudflareaccess\.com$/,"");
      $("#add-name").value=target.name;
      showCallbackBox();
      toast(win?"已打开 Cloudflare 授权链接":"浏览器拦截了新标签页",
        win?"在新标签页登录确认，完成后把回调链接粘贴回来":"请点弹窗里「重新打开授权链接」",win?"info":"warn");
    }else if(r.ok){
      if(win)win.close();
      toast("已切换到 "+target.name,TYPE[target.type].label+" · 隧道重连完成");
    }else{
      if(win)win.close();
      toast("切换失败",r.error||"探活未通，已回滚旧账号","error");
    }
    await refreshAll();
  }catch(e){if(win)win.close();toast("切换失败",e.message,"error")}
  finally{busyAction=false;restore();renderStatus()}
}
async function moveAccount(id,dir){
  var idx=-1;
  accounts.forEach(function(a,i){if(a.id===id)idx=i});
  var swapWith=idx+dir;
  if(idx<0||swapWith<0||swapWith>=accounts.length)return;
  var acc=accounts[idx];
  var before={};
  $$("#acc-list .acc").forEach(function(el){
    before[el.getAttribute("data-acc-id")]=el.getBoundingClientRect().top;
  });
  accounts[idx]=accounts[swapWith];accounts[swapWith]=acc;
  renderAccounts();
  $$("#acc-list .acc").forEach(function(el){
    var dy=before[el.getAttribute("data-acc-id")]-el.getBoundingClientRect().top;
    if(!dy)return;
    el.style.transition="none";
    el.style.transform="translateY("+dy+"px)";
    requestAnimationFrame(function(){
      el.style.transition="transform .42s cubic-bezier(.22,1,.36,1),border-color .3s,box-shadow .3s";
      el.style.transform="";
      setTimeout(function(){el.style.transition="";el.style.transform=""},460);
    });
  });
  var moved=$('#acc-list .acc[data-acc-id="'+id+'"]');
  if(moved){
    moved.classList.add("just-moved");
    setTimeout(function(){moved.classList.remove("just-moved")},1100);
    var btn=$(dir<0?'[data-move-up="'+id+'"]':'[data-move-down="'+id+'"]',moved);
    if(btn&&!btn.disabled)btn.focus({preventScroll:true});
    else{
      var other=$(dir<0?'[data-move-down="'+id+'"]':'[data-move-up="'+id+'"]',moved);
      if(other&&!other.disabled)other.focus({preventScroll:true});
    }
  }
  try{
    await api("/api/accounts/reorder",{method:"POST",body:{ids:accounts.map(function(a){return a.id})}});
    toast("容灾顺序已调整","「"+acc.name+"」现在是第 "+(swapWith+1)+" 顺位","info");
  }catch(e){
    toast("顺序保存失败",e.message,"error");
    await refreshAccounts();
  }
}

/* ---------- 添加账号弹窗 ---------- */
var addState={type:"zero",busy:false};
var pendingAuth=null;
var addModalReturnFocus=null;
function openAddModal(){
  addModalReturnFocus=document.activeElement;
  $("#add-overlay").classList.add("open");
  document.body.style.overflow="hidden";
  setTimeout(function(){
    var target=pendingAuth?$("#cb-input"):($("#add-dyn input")||$("#add-type-btn"));
    if(target)target.focus({preventScroll:true});
  },140);
}
function closeAddModal(){
  if(!$("#add-overlay").classList.contains("open"))return;
  closeSelect();
  $("#add-overlay").classList.remove("open");
  document.body.style.overflow="";
  if(addModalReturnFocus&&addModalReturnFocus.focus)addModalReturnFocus.focus({preventScroll:true});
}
$("#btn-add-account").addEventListener("click",openAddModal);
$("#add-modal-close").addEventListener("click",function(){
  closeAddModal();
  if(pendingAuth)toast("账号已保存为「待授权」","点「添加账号」可继续粘贴回调链接","info");
});
function teamDomainOf(raw){
  var t=String(raw||"").trim().replace(/^https?:\/\//i,"").replace(/\/.*$/,"");
  if(t&&t.indexOf(".")<0)t+=".cloudflareaccess.com";
  return t;
}
function closeSelect(){
  var sel=$("#add-type-select");
  if(sel){sel.classList.remove("open");$("#add-type-btn").setAttribute("aria-expanded","false")}
}
function renderAddForm(){
  var t=TYPE[addState.type];
  var badge=$("#add-badge");badge.className="badge "+addState.type;badge.textContent=t.label;
  $("#add-sub").textContent=addState.type==="zero"
    ?"点添加直接打开 Cloudflare 授权链接"
    :(addState.type==="plus"?"填 License Key，添加后自动切换":"自动注册，添加后自动切换");
  $("#add-type-main").innerHTML='<span class="badge '+addState.type+'">'+t.label+'</span><span>'+t.name+'</span>';
  $("#add-type-menu").innerHTML=Object.keys(TYPE).map(function(k){
    var o=TYPE[k];
    return '<button type="button" class="select-opt'+(k===addState.type?" selected":"")+'" role="option" data-type="'+k+'" aria-selected="'+(k===addState.type)+'">'+
      '<span class="opt-text"><span class="opt-name">'+o.name+'<span class="badge '+k+'">'+o.label+'</span></span>'+
      '<span class="opt-desc">'+o.desc+'</span></span><span class="check">'+IC.check+'</span></button>';
  }).join("");
  $$("#add-type-menu .select-opt").forEach(function(opt){
    opt.addEventListener("click",function(){
      addState.type=opt.getAttribute("data-type");
      closeSelect();renderAddForm();
      var first=$("#add-dyn input");if(first)first.focus();
    });
    opt.addEventListener("keydown",function(e){
      var opts=$$("#add-type-menu .select-opt"),i=opts.indexOf(opt);
      if(e.key==="ArrowDown"){e.preventDefault();(opts[i+1]||opts[0]).focus()}
      if(e.key==="ArrowUp"){e.preventDefault();(opts[i-1]||opts[opts.length-1]).focus()}
      if(e.key==="Escape"){closeSelect();$("#add-type-btn").focus()}
    });
  });
  var dyn=$("#add-dyn");
  if(addState.type==="zero"){
    dyn.innerHTML='<div class="field"><label for="add-team">团队名</label>'+
      '<input class="input mono" id="add-team" placeholder="your-team">'+
      '<span class="hint">只填团队名即可，系统自动补全 .cloudflareaccess.com；在 Zero Trust 后台 Settings 可查看。</span></div>';
  }else if(addState.type==="plus"){
    dyn.innerHTML='<div class="field"><label for="add-license">License Key</label>'+
      '<input class="input mono" id="add-license" placeholder="xxxx-xxxx-xxxx-xxxx">'+
      '<span class="hint">在 1.1.1.1 App 的账户页查看密钥。</span></div>';
  }else{
    dyn.innerHTML='<div class="field"><label>注册方式</label>'+
      '<div class="pill ok" style="align-self:flex-start"><span class="dot"></span>自动注册，无需填写凭据</div>'+
      '<span class="hint">点添加即自动注册并切换过去。</span></div>';
  }
  dyn.classList.remove("swap");void dyn.offsetWidth;dyn.classList.add("swap");
  var btn=$("#add-submit");
  btn.innerHTML=(addState.type==="zero"
    ?'添加并打开授权链接<svg class="arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>'
    :'添加并切换到此账号<svg class="arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>');
  $("#add-note").textContent=addState.type==="zero"
    ?"点添加会直接在新标签页打开 Cloudflare 授权链接，授权后把回调链接粘贴回本弹窗即可。"
    :"添加成功后默认自动切换到这个账号，隧道随之重连。";
}
$("#add-type-btn").addEventListener("click",function(e){
  e.stopPropagation();
  var sel=$("#add-type-select"),open=sel.classList.toggle("open");
  this.setAttribute("aria-expanded",open?"true":"false");
});
$("#add-type-btn").addEventListener("keydown",function(e){
  if(e.key==="ArrowDown"||e.key==="Enter"||e.key===" "){
    e.preventDefault();$("#add-type-select").classList.add("open");
    this.setAttribute("aria-expanded","true");
    var cur=$("#add-type-menu .select-opt.selected");if(cur)cur.focus();
  }
});
document.addEventListener("click",function(e){
  var sel=$("#add-type-select");
  if(sel&&!sel.contains(e.target))closeSelect();
});
function showCallbackBox(){
  var box=$("#callback-box");
  $("#cb-desc").innerHTML='在新标签页登录 Cloudflare 并确认授权；'+
    '授权后浏览器会跳转到 <span class="mono">com.cloudflare.warp://…</span>，把<b>整条链接复制</b>粘贴到下方提交，'+
    '提交后自动切换到 <b>'+esc(pendingAuth.name)+'</b>。';
  var link=$("#cb-link");link.href=pendingAuth.authLink;link.textContent=pendingAuth.authLink;
  $("#cb-reopen").href=pendingAuth.authLink;
  $("#cb-input").value="";
  box.hidden=false;
  if(!$("#add-overlay").classList.contains("open"))openAddModal();
  var modal=$("#add-modal");
  setTimeout(function(){
    modal.scrollTo({top:modal.scrollHeight,behavior:"smooth"});
    $("#cb-input").focus({preventScroll:true});
  },120);
}
function hideCallbackBox(){$("#callback-box").hidden=true;pendingAuth=null}
function startAuth(acc,btn){switchAccount(acc,btn)}
$("#add-form").addEventListener("submit",async function(e){
  e.preventDefault();
  if(addState.busy)return;
  var name=$("#add-name").value.trim();
  var rawType={zero:"zero_trust",free:"consumer",plus:"warp_plus"}[addState.type];
  var body={type:rawType,name:name};
  if(addState.type==="zero"){
    var teamRaw=$("#add-team").value.trim();
    if(!teamRaw){toast("请填写团队名","例如 your-team","error");$("#add-team").focus();return}
    body.team=teamRaw.replace(/\.cloudflareaccess\.com$/i,"");
  }else if(addState.type==="plus"){
    var lic=$("#add-license").value.trim();
    if(lic.replace(/-/g,"").length<12){toast("License Key 不完整","请粘贴完整的 WARP+ 密钥","error");$("#add-license").focus();return}
    body.license_key=lic;
  }
  addState.busy=true;busyAction=true;renderStatus();
  var btn=$("#add-submit"),restore=btnLoading(btn,"添加中…");
  var win=addState.type==="zero"?window.open("about:blank","_blank"):null;
  try{
    var r=await api("/api/accounts",{method:"POST",body:body});
    await refreshAll();
    if(r.needsAuth&&r.authUrl){
      var acc=accounts.filter(function(a){return a.id===r.id})[0];
      pendingAuth={accountId:r.id,name:acc?acc.name:(name||body.team),team:teamDomainOf(body.team),authLink:r.authUrl};
      if(win)win.location.href=r.authUrl;
      showCallbackBox();
      toast(win?"已打开 Cloudflare 授权链接":"浏览器拦截了新标签页",
        win?"在新标签页登录确认，完成后把回调链接粘贴回来":"请点下方「重新打开授权链接」",win?"info":"warn");
    }else if(r.switched){
      if(win)win.close();
      $("#add-name").value="";renderAddForm();closeAddModal();
      var added=accounts.filter(function(a){return a.id===r.id})[0];
      toast("已添加并切换到 "+(added?added.name:name),TYPE[addState.type].label+" · 隧道重连完成");
    }else{
      if(win)win.close();
      closeAddModal();
      toast("账号已保存但启用失败",r.error||"探活未通，详见日志","warn");
    }
  }catch(err){
    if(win)win.close();
    toast("添加失败",err.message,"error");
    await refreshAccounts().catch(function(){});
  }finally{addState.busy=false;busyAction=false;restore();renderStatus()}
});
$("#cb-copy").addEventListener("click",function(){if(pendingAuth)copyText(pendingAuth.authLink,"授权链接")});
$("#cb-later").addEventListener("click",function(){
  hideCallbackBox();closeAddModal();
  toast("账号已保存为「待授权」","随时在列表点「打开授权链接」继续","info");
});
$("#cb-submit").addEventListener("click",async function(){
  if(!pendingAuth||addState.busy)return;
  var val=$("#cb-input").value.trim();
  if(val.indexOf("com.cloudflare.warp://")!==0||val.length<32){
    toast("回调链接不正确","请粘贴整条 com.cloudflare.warp:// 开头的链接，别漏参数","error");
    var ta=$("#cb-input");
    ta.classList.remove("shake");void ta.offsetWidth;ta.classList.add("shake");ta.focus();
    return;
  }
  addState.busy=true;busyAction=true;renderStatus();
  var btn=this,restore=btnLoading(btn,"正在完成注册…");
  var p=pendingAuth;
  try{
    var r=await api("/api/warp/registration-token",{method:"POST",body:{tokenUrl:val}});
    await refreshAll();
    if(r.ok){
      hideCallbackBox();$("#add-name").value="";renderAddForm();closeAddModal();
      toast("已切换到 "+p.name,"Zero Trust 授权完成 · 隧道重连完成");
    }else toast("授权未完成","回调已提交但隧道探活未通，详见日志","warn");
  }catch(err){toast("提交回调失败",err.message,"error")}
  finally{addState.busy=false;busyAction=false;restore();renderStatus()}
});
renderAddForm();

/* ---------- 日志 ---------- */
var logs=[],logFilter="all",logQuery="",logLive=true;
var logAutoScroll=true,unseenLogs=0,logScrollGuardUntil=0,lastLogId=0,logsRendered=false;
function scrollLogToBottom(smooth){
  var body=$("#log-body");
  logScrollGuardUntil=Date.now()+(smooth?650:120);
  if(smooth&&body.scrollTo)body.scrollTo({top:body.scrollHeight,behavior:"smooth"});
  else body.scrollTop=body.scrollHeight;
  unseenLogs=0;renderLogScrollUI();
}
function renderLogScrollUI(){
  var btn=$("#log-autoscroll");
  btn.classList.toggle("active",logAutoScroll);
  btn.setAttribute("aria-pressed",logAutoScroll?"true":"false");
  btn.innerHTML=logAutoScroll?IC.pause+"<span>暂停自动滚动</span>":IC.scrollDown+"<span>开启自动滚动</span>";
  var state=$("#log-scroll-state");
  state.classList.toggle("paused",!logAutoScroll);
  $("#log-scroll-state-text").textContent=logAutoScroll?"自动滚动中":"已暂停";
  var jump=$("#log-jump");
  jump.classList.toggle("show",!logAutoScroll&&unseenLogs>0);
  $("#log-jump-text").textContent=unseenLogs>0?unseenLogs+" 条新日志 · 回到最新":"回到最新日志";
}
function setLogAutoScroll(on,announce){
  logAutoScroll=on;
  if(on)scrollLogToBottom(true);
  else renderLogScrollUI();
  if(announce)toast(on?"自动滚动已开启":"自动滚动已暂停",
    on?"新日志会自动滚动到最新":"新日志不会打扰你看当前内容","info");
}
function logMatches(l){
  return (logFilter==="all"||l[1]===logFilter)&&(!logQuery||l[2].toLowerCase().indexOf(logQuery)>=0);
}
function logLineHtml(l){
  var msg=esc(l[2]).replace(/(https?:\/\/[^\s<]+)/g,
    '<a class="log-link" href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  return '<div class="log-line" data-id="'+l[3]+'"><span class="log-time">'+l[0]+'</span><span class="log-lv '+l[1]+'">['+l[1]+']</span><span class="log-msg">'+msg+'</span></div>';
}
function updateLogCount(){
  var n=0;for(var i=0;i<logs.length;i++)if(logMatches(logs[i]))n++;
  $("#log-count").textContent=n+" / "+logs.length+" 行";
}
/* 全量渲染：仅首次加载、筛选/搜索变化、清空、序号回退或断档时用 */
function renderLogs(){
  logsRendered=true;
  var body=$("#log-body");
  var prevTop=body.scrollTop;
  var rows=logs.filter(logMatches);
  body.innerHTML=rows.length?rows.map(logLineHtml).join(""):'<div class="log-empty">没有匹配的日志</div>';
  updateLogCount();
  if(logAutoScroll)scrollLogToBottom(false);
  else{
    logScrollGuardUntil=Date.now()+120;
    body.scrollTop=prevTop;
    renderLogScrollUI();
  }
}
/* 增量追加：只把新日志 append 进列表，已有节点不动，无新日志不触碰 DOM，避免整表闪动 */
function appendLogs(newEntries,minId){
  var body=$("#log-body");
  var empty=body.querySelector(".log-empty");
  var matching=newEntries.filter(logMatches);
  if(matching.length){
    if(empty)empty.remove();
    body.insertAdjacentHTML("beforeend",matching.map(logLineHtml).join(""));
  }
  /* 上限裁剪：移除已被服务端环形缓冲淘汰的旧节点，暂停时补偿 scrollTop 防跳动 */
  var removedH=0;
  while(body.firstElementChild&&body.firstElementChild.dataset.id&&+body.firstElementChild.dataset.id<minId){
    removedH+=body.firstElementChild.offsetHeight;
    body.firstElementChild.remove();
  }
  if(!body.firstElementChild)
    body.innerHTML='<div class="log-empty">没有匹配的日志</div>';
  updateLogCount();
  if(logAutoScroll)scrollLogToBottom(false);
  else{
    if(removedH){logScrollGuardUntil=Date.now()+120;body.scrollTop=Math.max(0,body.scrollTop-removedH)}
    renderLogScrollUI();
  }
}
async function refreshLogs(){
  var rows=await api("/api/logs?limit=1000");
  var maxId=rows.length?rows[rows.length-1].id:0;
  var entries=rows.map(function(r){
    var d=new Date(r.created_at);
    return [isNaN(d)?"--:--:--":fmtHMS(d),r.level,r.message,r.id];
  });
  /* 首次加载 / 清空后 / 服务端重启序号回退 / 断档漏日志：全量渲染 */
  if(!logsRendered||maxId<lastLogId||(rows.length&&rows[0].id>lastLogId+1)){
    logs=entries;lastLogId=maxId;renderLogs();return;
  }
  var fresh=entries.filter(function(l){return l[3]>lastLogId});
  if(!fresh.length)return; /* 无新日志：不触碰 DOM */
  if(!logAutoScroll)unseenLogs+=fresh.length;
  lastLogId=maxId;
  logs=entries;
  appendLogs(fresh,rows.length?rows[0].id:0);
}
renderLogScrollUI();
$("#log-autoscroll").addEventListener("click",function(){setLogAutoScroll(!logAutoScroll,true)});
$("#log-jump").addEventListener("click",function(){setLogAutoScroll(true,false)});
$("#log-body").addEventListener("scroll",function(){
  if(Date.now()<logScrollGuardUntil)return;
  var dist=this.scrollHeight-this.scrollTop-this.clientHeight;
  if(logAutoScroll&&dist>90){logAutoScroll=false;unseenLogs=0;renderLogScrollUI()}
  else if(!logAutoScroll&&dist<24){logAutoScroll=true;unseenLogs=0;renderLogScrollUI()}
});
$$("#log-filters .chip").forEach(function(chip){
  chip.addEventListener("click",function(){
    $$("#log-filters .chip").forEach(function(c){c.classList.toggle("active",c===chip)});
    logFilter=chip.getAttribute("data-lv");renderLogs();
  });
});
$("#log-search").addEventListener("input",function(){logQuery=this.value.trim().toLowerCase();renderLogs()});
$("#log-live").addEventListener("click",function(){
  logLive=!logLive;this.setAttribute("aria-checked",logLive?"true":"false");
  toast(logLive?"实时日志已开启":"实时日志已暂停","","info");
});
$("#log-clear").addEventListener("click",function(){
  var btn=this;
  confirmModal({title:"清空日志？",desc:"当前展示的日志将被清空，不影响隧道运行。",okText:"清空",danger:true,icon:IC.trash,
    onOk:async function(){
      var restore=btnLoading(btn,"清空中…");
      try{
        await api("/api/logs/clear",{method:"POST",body:{}});
        lastLogId=0;unseenLogs=0;logsRendered=false;await refreshLogs();
        toast("日志已清空","","info");
      }catch(e){toast("清空失败",e.message,"error")}
      finally{restore()}
    }});
});
$("#log-download").addEventListener("click",function(){
  var text=logs.map(function(l){return l[0]+" ["+l[1]+"] "+l[2]}).join("\n");
  var blob=new Blob([text],{type:"text/plain;charset=utf-8"});
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="vh-warp.log";a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
  toast("日志已导出","vh-warp.log · "+logs.length+" 行");
});

/* ---------- 设置 ---------- */
$("#pw-form").addEventListener("submit",async function(e){
  e.preventDefault();
  if(!$("#pw-old").value){toast("请输入当前密码","","error");$("#pw-old").focus();return}
  if($("#pw-new").value.length<8){toast("新密码至少 8 位","","error");$("#pw-new").focus();return}
  var btn=$("#pw-form button[type=submit]"),restore=btnLoading(btn,"修改中…");
  try{
    await api("/api/auth/change-password",{method:"POST",
      body:{oldPassword:$("#pw-old").value,newPassword:$("#pw-new").value}});
    $("#pw-old").value="";$("#pw-new").value="";
    toast("管理员密码已修改","下次登录请使用新密码");
  }catch(err){toast("修改密码失败",err.message,"error")}
  finally{restore()}
});

/* ---------- 轮询 ---------- */
async function refreshStatus(){status=await api("/api/status");renderStatus()}
async function refreshAccounts(){
  var list=await api("/api/accounts");
  accounts=list.map(mapAccount);
  renderAccounts();renderStatus();
}
async function refreshAll(){
  await refreshStatus();
  await refreshAccounts();
  if(logLive)await refreshLogs();
}
var pollTimer=null,uptimeTimer=null;
function startPolling(){
  if(pollTimer)return;
  pollTimer=setInterval(function(){
    refreshStatus().catch(function(){});
    if(logLive)refreshLogs().catch(function(){});
  },3000);
  uptimeTimer=setInterval(tickUptime,1000);
}
function stopPolling(){
  if(pollTimer)clearInterval(pollTimer);
  if(uptimeTimer)clearInterval(uptimeTimer);
  pollTimer=null;uptimeTimer=null;
}
renderProbeAxis();
initAuth();
