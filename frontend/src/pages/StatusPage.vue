<template>
<section class="page" id="page-status" :class="{active:S.page==='status'}">
      <div class="page-head">
        <p class="eyebrow">Status</p>
        <h2>{{ headTitle }}</h2>
        <p>当前账号 <b>{{ activeAccount?activeAccount.name:'（无）' }}</b>，局域网设备把代理指向 <b class="mono">{{ proxyAddr }}</b> 即可走 WARP 出口。</p>
      </div>

      <div class="auth-bar" :class="{show:!!authSuspectAccount}" role="alert">
        <div class="auth-bar-in">
          <span class="dot"></span>
          <span class="auth-bar-text">账号 <b>{{ authSuspectAccount?authSuspectAccount.name:'该账号' }}</b> 多次连接失败，可能需要重新授权</span>
          <button type="button" class="btn btn-sm auth-bar-btn" @click="goPage('accounts')">去账号页</button>
        </div>
      </div>

      <div class="card hero">
        <div class="hero-grid">
          <div>
            <div class="hero-status">
              <span :class="map.cls"><span class="dot"></span><span>{{ map.text }}</span></span>
              <span class="badge" :class="activeAccount?activeAccount.type:''">{{ activeAccount?TYPE[activeAccount.type].label:'无账号' }}</span>
              <span class="pill mono">{{ loc.colo?'colo '+loc.colo+' · '+loc.country:'colo —' }}</span>
            </div>
            <h3>{{ map.title }}</h3>
            <p class="hero-sub" v-html="map.sub"></p>
            <p class="exit-note">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><path d="M12 11v6M12 7.5V8"/></svg>
              <span>出口地按 <b>colo 机房所在国家</b>显示，不按 IP 归属地。机房由 Cloudflare 分配，所以会长期落在 LAX，重启后也可能不变。</span>
            </p>
            <div class="hero-actions">
              <button class="btn btn-primary" @click="restart">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>
                重启隧道
              </button>
              <button class="btn btn-ghost" @click="goPage('accounts')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 3 4 4-4 4M21 7H8M7 21l-4-4 4-4M3 17h13"/></svg>
                切换账号
              </button>
              <button :class="toggleCls" :disabled="conn==='connecting'" :aria-label="toggleLabel" @click="toggleConn">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>
                <span>{{ map.toggle }}</span>
              </button>
            </div>
          </div>
          <div class="latency-box">
            <p class="eyebrow">延迟 · Latency</p>
            <div class="latency-num"><span>{{ conn==='connected'&&S.status?.probeMs?S.status.probeMs:'—' }}</span><small> ms</small></div>
            <div class="latency-meta">
              <span class="pill"><span class="dot" :style="{background:lastStateColor}"></span>最近探活 <span class="mono">{{ lastProbeTime }}</span> · <span>{{ lastStateText }}</span></span>
              <span class="pill mono">{{ loc.colo?'机房 '+loc.colo+' · '+loc.country+(loc.coloCity?'·'+loc.coloCity:''):'机房 —' }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="card health">
        <div class="panel-head">
          <div><h4>探活状态</h4><p>最新 24 小时 · 每 10 分钟一个点，共 144 点 · 每列 1 小时，时间从左（24 小时前）向右（现在）推进 · 灰色为断开期间（无状态）</p></div>
          <div class="avail">
            <div class="avail-num">{{ avail.pct }}</div>
            <div class="avail-sub">可用率 · <span>{{ avail.ok }} / {{ avail.denom }}</span> 通<span>{{ avail.none?' · 断开 '+avail.none+' 不计':'' }}</span></div>
          </div>
        </div>
        <div class="health-grid">
          <div>
            <div class="probe-legend">
              <span class="lg"><i class="ok"></i>通 <span class="mono">{{ avail.ok }}</span></span>
              <span class="lg"><i class="bad"></i>不通 <span class="mono">{{ avail.bad }}</span></span>
              <span class="lg"><i class="none"></i>断开（无状态） <span class="mono">{{ avail.none }}</span></span>
              <span class="lg"><i class="latest"></i>最新一次</span>
              <span class="probe-readout" v-html="readout"></span>
            </div>
            <div class="probe-wrap" ref="probeWrap">
              <div class="dot-matrix" role="group" aria-label="近24小时探活点阵，每10分钟一个点，绿通红不通，灰色为断开期间无状态，悬浮或点按某个点查看该次探活"
                @mouseleave="hideTip">
                <div class="dot-col" v-for="col in 24" :key="col">
                  <button v-for="row in 6" :key="row" type="button"
                    class="probe-dot" :class="[dotAt(col,row).state,{latest:idx(col,row)===143,'tip-on':tipIdx===idx(col,row)}]"
                    :aria-label="dotTip(dotAt(col,row))"
                    @mouseover="showTip($event,idx(col,row))" @click="showTip($event,idx(col,row))"
                    @focus="showTip($event,idx(col,row))" @blur="hideTip"></button>
                </div>
              </div>
              <div class="probe-tip" :class="{show:tip.show,below:tip.below}" :style="tipStyle" aria-hidden="true" v-html="tip.html"></div>
            </div>
            <div class="probe-axis" aria-label="时间轴：左端为24小时前，右端为现在，时间从左向右推进">
              <span v-for="m in axisMarks" :key="m.h"><b>{{ m.label }}</b><em class="mono">{{ m.when }}</em></span>
            </div>
            
          </div>
          <div class="health-metrics">
            <div class="metric">
              <p class="eyebrow">自动重连</p>
              <div class="metric-num"><span>{{ S.status?.autoRecoveries||0 }}</span><small> 次</small></div>
              <p class="metric-sub">近 24 小时 · 最近 <b class="mono">{{ S.status?.lastReconnectAt?fmtHM(new Date(S.status.lastReconnectAt)):'--:--' }}</b><br>由连续探活失败触发</p>
            </div>
            <div class="metric">
              <p class="eyebrow">当前连续失败</p>
              <div class="metric-num" :class="{ 'bad-num':fail>=3,'warn-num':fail>0&&fail<3 }"><span>{{ fail }}</span><small> / 3 次</small></div>
              <div class="fail-segs" aria-hidden="true"><i v-for="i in 3" :key="i" :class="{filled:i<=fail}"></i></div>
              <p class="metric-sub">{{ failHint }}</p>
            </div>
          </div>
        </div>
      </div>

      <div class="stat-grid">
        <button class="card hoverable stat" @click="copyText(S.status?.connected?S.status.exitIp:'','出口 IP')">
          <span class="s-top"><span class="eyebrow">出口 IP</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
          <span class="s-val mono" style="display:block">{{ S.status?.connected&&S.status.exitIp?S.status.exitIp:'—' }}</span>
          <span class="s-sub" style="display:block">{{ loc.country?(loc.country+'·'+loc.colo+' '+(loc.coloCity||'机房')):'—' }} · 点击复制</span>
          <span class="more-in" style="display:block;padding-top:12px;font-size:12.5px;color:var(--ink2);border-top:1px dashed var(--line);margin-top:12px">Cloudflare{{ S.status?.warpValue?' · warp='+S.status.warpValue:'' }}{{ S.status?.gateway?' · gateway='+S.status.gateway:'' }}</span>
        </button>
        <div class="card stat">
          <span class="s-top"><span class="eyebrow">平均延迟</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></span>
          <span class="s-val" style="display:block">{{ ps.avgMs!=null?ps.avgMs+' ms':'—' }}</span>
          <span class="s-sub" style="display:block">抖动 {{ ps.jitterMs!=null?'±'+ps.jitterMs+' ms':'—' }}</span>
          <span class="more-in" style="display:block;padding-top:12px;font-size:12.5px;color:var(--ink2);border-top:1px dashed var(--line);margin-top:12px">探活目标 1.1.1.1 · 每 30 秒一次</span>
        </div>
        <div class="card stat">
          <span class="s-top"><span class="eyebrow">运行时长</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
          <span class="s-val mono" style="display:block">{{ uptime }}</span>
          <span class="s-sub" style="display:block">自上次隧道建立起</span>
          <span class="more-in" style="display:block;padding-top:12px;font-size:12.5px;color:var(--ink2);border-top:1px dashed var(--line);margin-top:12px">最近心跳 <span class="mono">{{ lastProbeTime }}</span></span>
        </div>
        <button class="card hoverable stat conn-card" @click="openConnections">
          <span class="s-top"><span class="eyebrow">当前连接</span>
            <span class="pill ok"><span class="dot"></span>Live</span></span>
          <span class="s-val" style="display:block">{{ connTotal }} <small class="conn-unit">条 · {{ activeClients.length }} 台设备</small></span>
          <span class="s-sub" style="display:block">点击查看全部设备 IP</span>
          <span class="more-in" style="display:block;padding-top:12px;font-size:12.5px;color:var(--ink2);border-top:1px dashed var(--line);margin-top:12px">按来源 IP 聚合 · 含每台在线时长</span>
        </button>
      </div>

      <div class="two-col">
          <div class="card panel">
            <div class="panel-head"><div><h4>流量</h4><p>{{ trafficDim==='hour'?'按时间用量 · 每小时一柱 · 近 24 小时':'每台设备用量 · 近 24 小时' }}</p></div>
              <div class="chart-seg" role="tablist" aria-label="流量维度">
                <i class="seg-thumb" :style="{transform:trafficDim==='device'?'translateX(100%)':'translateX(0)'}"></i>
                <button type="button" :class="{on:trafficDim==='hour'}" @click="trafficDim='hour'">按时间</button>
                <button type="button" :class="{on:trafficDim==='device'}" @click="trafficDim='device'">按设备</button>
              </div></div>
            <div class="rate-compact">
              <div><div class="rc-name">↓ 实时下行</div><div class="rc-val">{{ rateDown.v }} <small>{{ rateDown.u }}</small></div></div>
              <div><div class="rc-name">↑ 实时上行</div><div class="rc-val">{{ rateUp.v }} <small>{{ rateUp.u }}</small></div></div>
              <div><div class="rc-name">24h 总下载</div><div class="rc-val">{{ totalDown.v }} <small>{{ totalDown.u }}</small></div></div>
              <div><div class="rc-name">24h 总上传</div><div class="rc-val">{{ totalUp.v }} <small>{{ totalUp.u }}</small></div></div>
            </div>
            <div class="chart-legend"><span><i class="lg-down"></i>下载</span><span><i class="lg-up"></i>上传</span><span class="chart-peak">{{ trafficDim==='hour'?peakText:('设备合计 '+fmtBytes(deviceTraffic.reduce((a,c)=>a+c.down+c.up,0))) }}</span></div>
            <Transition name="dim-swap" mode="out-in">
            <div :key="trafficDim" class="dim-body">
            <template v-if="trafficDim==='hour'">
            <div class="chart-wrap" ref="chartWrap" @mouseleave="chartTip.show=false">
              <svg class="traffic-chart" viewBox="0 0 720 230" role="img" aria-label="近24小时每小时流量图">
                <line v-for="g in [1,2,3]" :key="g" x1="8" x2="712" :y1="gridY(g)" :y2="gridY(g)" class="chart-grid"/>
                <g v-for="(h,i) in hourly" :key="h.at" class="bar-g" :style="{animationDelay:(i*14)+'ms'}">
                  <rect :x="barX(i)" :y="chartY(h.down)" :width="barW" :height="chartY(0)-chartY(h.down)" rx="3" class="bar-down" :opacity="i===23?0.45:1"/>
                  <rect :x="barX(i)" :y="chartY(h.down+h.up)" :width="barW" :height="chartY(h.down)-chartY(h.down+h.up)" rx="3" class="bar-up" :opacity="i===23?0.45:1"/>
                </g>
                <rect v-for="(h,i) in hourly" :key="'hit'+h.at" :x="chartX(i)-15" y="0" width="30" height="230" fill="transparent"
                  @mouseover="showChartTip($event,i)" @click="showChartTip($event,i)"/>
              </svg>
              <div class="chart-tip" :class="{show:chartTip.show}" :style="{left:chartTip.left+'px'}" v-html="chartTip.html"></div>
            </div>
            <div class="chart-axis"><span v-for="m in chartAxis" :key="m">{{ m }}</span></div>
            </template>
            <div class="device-traffic" v-else>
              <div v-for="(c,i) in deviceTraffic" :key="c.ip" class="dt-row" :style="{animationDelay:(Math.min(i,14)*22)+'ms'}">
                <span class="dt-id"><b>{{ c.name||c.ip }}</b><small v-if="c.name" class="mono">{{ c.ip }}</small></span>
                <span class="dt-bar"><i class="dt-down" :style="{width:dtPct(c.down)+'%'}"></i><i class="dt-up" :style="{width:dtPct(c.up)+'%'}"></i></span>
                <span class="dt-val mono">{{ fmtBytes(c.down+c.up) }}</span>
              </div>
              <div v-if="!deviceTraffic.length" class="conn-empty">暂无设备流量</div>
            </div>
            </div>
            </Transition>
          </div>
          <div class="card panel">
            <div class="panel-head"><div><h4>节点信息</h4><p>容器与隧道进程</p></div></div>
            <div class="kv"><span>Web 管理台</span><b class="mono">{{ S.webPort }}</b></div>
            <div class="kv"><span>代理端口</span><b class="mono">{{ S.proxyPort }} · Mixed</b></div>
            <div class="kv"><span>warp-svc</span><b class="mono">{{ S.status?.warpSvcPid?'运行中 · pid '+S.status.warpSvcPid:(S.status?.available?'未运行':'本地无 warp 客户端') }}</b></div>
            <div class="kv"><span>隧道协议</span><b>MASQUE / HTTP3</b></div>
            <div class="kv"><span>架构</span><b class="mono">{{ S.status?.arch||'—' }}</b></div>
          </div>
      </div>
    </section>

    <!-- ===== 账号 ===== -->
    </template>
<script setup>
import { computed, ref, reactive } from 'vue'
import { S, conn, activeAccount, authSuspectAccount, proxyAddr, TYPE, IC, exitText, fmtHM, fmtHMS, dotLabel,
  goPage, warpAction, confirmModal, btnLoading, api, refreshStatus, toast, copyText, probeDots } from '../store.js'

const loc=computed(()=>S.status?.exitLocation||{})
const fail=computed(()=>S.status?.failStreak||0)
const ps=computed(()=>S.status?.probeStats||{})
const traffic=computed(()=>S.status?.traffic)
const headTitle=computed(()=>conn.value==='connected'?'隧道运行中，一切正常。':conn.value==='connecting'?'隧道连接中…':'隧道已断开。')
const map=computed(()=>{
  const f=fail.value
  return {
    connected:{cls:f>0?'pill warn':'pill ok',text:f>0?('探活失败 '+f+' / 3'):'WARP 已连接',title:'已连接',
      sub:'出口位于 <b>'+exitText()+'</b>，经 Cloudflare 边缘网络转发，真实 IP 已隐藏。',toggle:'断开'},
    connecting:{cls:'pill warn',text:'正在连接…',title:'连接中…',
      sub:'正在与 Cloudflare 边缘节点建立 MASQUE 隧道，请稍候。',toggle:'连接中…'},
    disconnected:{cls:'pill bad',text:'未连接',title:'已断开',
      sub:S.status?.allFailed?'全部账号探活失败，容灾重试中。检查网络后点「连接」。':'隧道已断开，局域网代理当前不可用。点击「连接」恢复。',toggle:'连接'},
  }[conn.value]
})
const toggleCls=computed(()=>'btn '+(conn.value==='disconnected'?'btn-primary':conn.value==='connecting'?'btn-ghost':'btn-danger'))
const toggleLabel=computed(()=>conn.value==='disconnected'?'连接隧道':conn.value==='connecting'?'正在连接隧道':'断开隧道连接')
const lastDot=computed(()=>probeDots()[143])
const lastState=computed(()=>S.status?.manualDisconnected?'none':S.status?.lastProbeAt?(S.status.lastProbeOk?'ok':'bad'):(lastDot.value?.state||'none'))
const lastStateText=computed(()=>lastState.value==='none'?'断开状态':lastState.value==='ok'?'通':'不通')
const lastStateColor=computed(()=>lastState.value==='none'?'var(--ink3)':lastState.value==='ok'?'var(--ok)':'var(--bad)')
const lastProbeTime=computed(()=>{
  if(S.status?.lastProbeAt)return fmtHMS(new Date(S.status.lastProbeAt))
  if(lastDot.value)return fmtHMS(new Date(lastDot.value.at))
  return '--:--:--'
})
const readout=computed(()=>{
  if(!S.status||(!S.status.lastProbeAt&&!lastDot.value))return '最新探活 <b>—</b>'
  const d=S.status.lastProbeAt?new Date(S.status.lastProbeAt):new Date(lastDot.value.at)
  const label=(d.getDate()===new Date().getDate()?'今天':'昨天')+' '+fmtHM(d)
  if(lastState.value==='none')return '最新探活 <b>'+label+'</b> · <span class="ro-none">断开状态</span> · 无探活数据'
  if(lastState.value==='bad')return '最新探活 <b>'+label+'</b> · <span class="ro-bad">不通</span> · 已触发自动重连'
  const ms=S.status.probeMs||lastDot.value?.ms
  return '最新探活 <b>'+label+'</b> · <span class="ro-ok">通</span>'+(ms?' · '+ms+' ms':'')
})
const avail=computed(()=>{
  const dots=probeDots()
  const ok=dots.filter(d=>d.state==='ok').length
  const bad=dots.filter(d=>d.state==='bad').length
  const none=dots.filter(d=>d.state==='none').length
  const denom=ok+bad
  return {ok,bad,none,denom,pct:(denom?ok/denom*100:0).toFixed(1)+'%'}
})
const failHint=computed(()=>
  conn.value==='disconnected'?'隧道已断开，探活暂停，恢复连接后继续':
  fail.value===0?'当前探活正常，连续失败已清零':
  fail.value>=3?'已达 3 次阈值，正在自动重连…':
  '再连续失败 '+(3-fail.value)+' 次将触发自动重连')
const uptime=computed(()=>{
  const sec=S.status?.connected&&S.status.connectedSince?Math.floor((S.now-S.status.connectedSince)/1000):0
  const p=n=>(n<10?'0':'')+n
  return p(Math.floor(sec/3600))+':'+p(Math.floor(sec%3600/60))+':'+p(sec%60)
})
function fmtRate(v){
  if(v==null)return {v:'—',u:'B/s'}
  const units=['B/s','KB/s','MB/s','GB/s'];let i=0
  while(v>=1024&&i<units.length-1){v/=1024;i++}
  return {v:i===0?Math.round(v):v.toFixed(1),u:units[i]}
}
function fmtTotal(v){
  const units=['B','KB','MB','GB','TB'];let i=0;v=v||0
  while(v>=1024&&i<units.length-1){v/=1024;i++}
  return {v:i===0?Math.round(v):v.toFixed(2),u:units[i]}
}
const rateDown=computed(()=>fmtRate(traffic.value?.downBps))
const rateUp=computed(()=>fmtRate(traffic.value?.upBps))
const totalDown=computed(()=>fmtTotal(traffic.value?.totalDown24h))
const totalUp=computed(()=>fmtTotal(traffic.value?.totalUp24h))
function openConnections(){ S.modal={kind:'connections',title:'当前连接',desc:connTotal.value+' 条连接 · '+activeClients.value.length+' 台设备'} }
const clients=computed(()=>{const r=S.status?.connections?.clients;return (Array.isArray(r)?r:[]).filter(c=>c&&c.ip)})
const activeClients=computed(()=>clients.value.filter(c=>c.count>0))
const connTotal=computed(()=>S.status?.connections?.total??clients.value.reduce((a,c)=>a+c.count,0))
const trafficDim=ref('hour')
const deviceTraffic=computed(()=>[...clients.value].sort((a,b)=>(b.down+b.up)-(a.down+a.up)))
const dtMax=computed(()=>Math.max(1,...deviceTraffic.value.map(c=>c.down+c.up)))
const dtPct=v=>Math.max(0,v/dtMax.value*100)
const hourly=computed(()=>{const r=traffic.value?.hourly;return (Array.isArray(r)?r:[]).filter(h=>h&&typeof h.at==='number')})
const chartMax=computed(()=>Math.max(1,...hourly.value.map(h=>h.down+h.up))*1.12)
const chartX=i=>8+704*(i+0.5)/24
const chartY=v=>222-208*v/chartMax.value
const barW=704/24*0.62
const barX=i=>chartX(i)-barW/2
const gridY=g=>chartY(chartMax.value/1.12*g/3)
function fmtBytes(v){const t=fmtTotal(v);return t.v+' '+t.u}
const peakText=computed(()=>{
  if(!hourly.value.length)return ''
  const p=hourly.value.reduce((a,b)=>a.down+a.up>b.down+b.up?a:b)
  return '峰值 '+fmtHM(new Date(p.at))+' · '+fmtBytes(p.down+p.up)
})
const chartAxis=computed(()=>[0,6,12,18,23].map(i=>hourly.value[i]?fmtHM(new Date(hourly.value[i].at)):''))
const chartWrap=ref(null)
const chartTip=reactive({show:false,left:0,html:''})
function showChartTip(e,i){
  const h=hourly.value[i]; if(!h||!chartWrap.value)return
  chartTip.html='<b>'+fmtHM(new Date(h.at))+(i===23?'（进行中）':'')+'</b><br>↓ 下载 '+fmtBytes(h.down)+'<br>↑ 上传 '+fmtBytes(h.up)
  const wr=chartWrap.value.getBoundingClientRect(),er=e.currentTarget.getBoundingClientRect()
  chartTip.left=Math.max(0,Math.min(wr.width-132,er.left-wr.left-36))
  chartTip.show=true
}

const idx=(col,row)=>(col-1)*6+(row-1)
function dotAt(col,row){
  const i=idx(col,row)
  return probeDots()[i]||{state:'none',at:Date.now()-(143-i)*600000,ms:null}
}
function dotTip(dot){
  if(dot.state==='none')return dotLabel(dot)+' · 断开状态 · 无探活数据'
  if(dot.state==='bad')return dotLabel(dot)+' · 不通 · 已触发自动重连'
  return dotLabel(dot)+' · 通'+(dot.ms!=null?' · '+dot.ms+' ms':'')
}
const axisMarks=computed(()=>[24,18,12,6,0].map(h=>{
  const now=new Date(),d=new Date(now.getTime()-h*3600000)
  return {h,label:h===0?'现在':h+' 小时前',when:(d.getDate()===now.getDate()?'今天':'昨天')+' '+fmtHM(d)}
}))
const probeWrap=ref(null), tipIdx=ref(-1)
const tip=reactive({show:false,below:false,html:'',left:0,top:0,caret:16})
const tipStyle=computed(()=>({left:tip.left+'px',top:tip.top+'px','--caret-x':tip.caret+'px'}))
function showTip(e,i){
  const dot=probeDots()[i]; if(!dot||!probeWrap.value)return
  tipIdx.value=i
  const head=dot.state==='none'?'断开状态':dot.state==='bad'?'不通':'通'
  const sub=dot.state==='none'?'无探活数据 · 不计入可用率':
    dot.state==='bad'?'探活失败 · 已触发自动重连':
    '探活正常'+(dot.ms!=null?' · 延迟 '+dot.ms+' ms':'')
  tip.html='<div class="pt-head"><i class="'+dot.state+'"></i>'+head+
    '<span class="pt-time mono">'+dotLabel(dot)+'</span></div><div class="pt-sub">'+sub+'</div>'
  const wrap=probeWrap.value,dr=e.currentTarget.getBoundingClientRect(),wr=wrap.getBoundingClientRect()
  const cx=dr.left-wr.left+dr.width/2
  requestAnimationFrame(()=>{
    const tipEl=wrap.querySelector('.probe-tip'),tipW=tipEl.offsetWidth,tipH=tipEl.offsetHeight
    const left=Math.max(tipW/2+2,Math.min(cx,wr.width-tipW/2-2))
    tip.left=left; tip.caret=Math.max(16,Math.min(cx-(left-tipW/2),tipW-16))
    tip.below=(dr.top-wr.top)<tipH+16
    tip.top=tip.below?dr.bottom-wr.top:dr.top-wr.top
    tip.show=true
  })
}
function hideTip(){ tip.show=false; tipIdx.value=-1 }

function restart(e){
  const btn=e.currentTarget
  confirmModal({title:'重启隧道？',desc:'warp-svc 将重启并重新建立连接，期间代理会短暂中断约数秒。',okText:'重启',icon:IC.zap,
    onOk:()=>warpAction(btn,'重启中…','/api/warp/restart','隧道已重启')})
}
function toggleConn(e){
  if(conn.value==='connecting'||S.busy)return
  const btn=e.currentTarget
  if(conn.value==='disconnected')warpAction(btn,'连接中…','/api/warp/connect','已连接')
  else confirmModal({title:'断开连接？',desc:'断开后局域网内所有经 :'+S.proxyPort+' 的代理流量将中断，直到重新连接。',okText:'断开',danger:true,icon:IC.warn,
    onOk:async()=>{ const restore=btnLoading(btn,'断开中…')
      try{ await api('/api/warp/disconnect',{method:'POST',body:{}})
        toast('隧道已断开','代理入口 :'+S.proxyPort+' 当前不可用','warn'); refreshStatus().catch(()=>{}) }
      catch(err){toast('断开失败',err.message,'error')}
      finally{restore()} }})
}
</script>
