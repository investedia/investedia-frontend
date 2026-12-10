
let EV=[],HN={cos:{}},BYID={};const MON=["January","February","March","April","May","June","July","August","September","October","November","December"];
const COL={economy:"#FF7A1A",markets:"#F4F4F2",geopolitics:"#8AB4F8",companies:"#C4A7FF"}, CATN={economy:"Economy & projects",markets:"Markets",geopolitics:"Geopolitics & trade",companies:"Companies"};
const fd=d=>`${+d.slice(8)} ${MON[+d.slice(5,7)-1]} ${d.slice(0,4)}`;
const iso=t=>t.toISOString().slice(0,10);
let S={g:"month",d:"2018-06-15",cat:null,cc:null,co:null,sel:null,rot:[-20,15]};
function range(){const t=new Date(S.d+"T00:00:00Z");let a,b;
 if(S.g==="day"){a=b=S.d}
 else if(S.g==="week"){const w=(t.getUTCDay()+6)%7;const s=new Date(t);s.setUTCDate(t.getUTCDate()-w);const e=new Date(s);e.setUTCDate(s.getUTCDate()+6);a=iso(s);b=iso(e)}
 else if(S.g==="month"){a=S.d.slice(0,7)+"-01";const e=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0));b=iso(e)}
 else{a=S.d.slice(0,4)+"-01-01";b=S.d.slice(0,4)+"-12-31"}return[a,b]}
function label(){const[a,b]=range();if(S.g==="day")return fd(a);if(S.g==="week")return `${fd(a)} – ${fd(b)}`;if(S.g==="month")return MON[+a.slice(5,7)-1]+" "+a.slice(0,4);return a.slice(0,4)}
function step(n){const t=new Date(S.d+"T00:00:00Z");if(S.g==="day")t.setUTCDate(t.getUTCDate()+n);else if(S.g==="week")t.setUTCDate(t.getUTCDate()+7*n);else if(S.g==="month")t.setUTCMonth(t.getUTCMonth()+n,1);else t.setUTCFullYear(t.getUTCFullYear()+n,0,1);S.d=iso(t);S.sel=null;render()}
function inRange(){const[a,b]=range();return EV.filter(e=>e.d>=a&&e.d<=b&&(!S.cat||e.c===S.cat)&&(!S.cc||e.cc===S.cc)&&(!S.co||e.co.some(c=>c[0]===S.co)))}
// globe
const cv=document.getElementById("c"),cx=cv.getContext("2d");let W,H,R,dpr=Math.min(2,devicePixelRatio||1);
function size(){const r=cv.getBoundingClientRect();W=r.width;H=r.height;cv.width=W*dpr;cv.height=H*dpr;cx.setTransform(dpr,0,0,dpr,0,0);R=Math.min(W,H)*.42}
/* owner 8 Dec 2026: smoother, better globe. V is the rotation on screen; S.rot is where it is heading. The globe glides to each
   article, keeps a little momentum after a drag, and the dots fade in when the period changes. North is up: rot[1] is the centre latitude. */
let V=[...S.rot],LAST=[],fadeT0=0,listKey="",raf=0,vel=[0,0];const RM=matchMedia("(prefers-reduced-motion: reduce)");
function proj(lat,lon,clamp){const l=(lon+V[0])*Math.PI/180,p=lat*Math.PI/180,p0=V[1]*Math.PI/180;const cosc=Math.sin(p0)*Math.sin(p)+Math.cos(p0)*Math.cos(p)*Math.cos(l);
 let x=Math.cos(p)*Math.sin(l),y=Math.cos(p0)*Math.sin(p)-Math.sin(p0)*Math.cos(p)*Math.cos(l);if(cosc<0){if(!clamp)return null;const n=Math.hypot(x,y)||1;x/=n;y/=n}return[W/2+R*x,H/2-R*y]}
function tick(){raf=0;const d0=((S.rot[0]-V[0])%360+540)%360-180,d1=S.rot[1]-V[1],k=RM.matches?1:.14;
 V=[V[0]+d0*k,V[1]+d1*k];const settled=Math.abs(d0)<.05&&Math.abs(d1)<.05;if(settled)V=[...S.rot];const fading=performance.now()-fadeT0<450;
 paint();if((!settled||fading)&&!raf)raf=requestAnimationFrame(tick)}
function kick(){if(!raf)raf=requestAnimationFrame(tick)}
let hits=[];
function draw(list){const key=range().join()+S.cat+S.cc+S.co;if(key!==listKey){listKey=key;if(!RM.matches)fadeT0=performance.now()}LAST=list;paint();kick()}
function paint(){const list=LAST,light=document.documentElement.dataset.theme==="light";cx.clearRect(0,0,W,H);const cxp=W/2,cyp=H/2;
 // soft atmosphere just outside the edge
 const a=cx.createRadialGradient(cxp,cyp,R*.96,cxp,cyp,R*1.14);a.addColorStop(0,light?"rgba(255,122,26,.10)":"rgba(255,122,26,.14)");a.addColorStop(1,"rgba(255,122,26,0)");cx.fillStyle=a;cx.beginPath();cx.arc(cxp,cyp,R*1.14,0,7);cx.fill();
 // ocean, lit from the upper left
 const g=cx.createRadialGradient(cxp-R*.35,cyp-R*.4,R*.05,cxp,cyp,R);if(light){g.addColorStop(0,"#ffffff");g.addColorStop(1,"#e9e9ee")}else{g.addColorStop(0,"#1c1c22");g.addColorStop(1,"#09090b")}cx.fillStyle=g;cx.beginPath();cx.arc(cxp,cyp,R,0,7);cx.fill();
 cx.save();cx.beginPath();cx.arc(cxp,cyp,R,0,7);cx.clip();
 // graticule every 30 degrees
 cx.strokeStyle=light?"rgba(10,10,11,.06)":"rgba(255,255,255,.05)";cx.lineWidth=.6;cx.beginPath();
 for(let lo=-180;lo<180;lo+=30){let pen=false;for(let la=-90;la<=90;la+=4){const q=proj(la,lo);if(!q){pen=false;continue}pen?cx.lineTo(q[0],q[1]):cx.moveTo(q[0],q[1]);pen=true}}
 for(let la=-60;la<=60;la+=30){let pen=false;for(let lo=-180;lo<=180;lo+=4){const q=proj(la,lo);if(!q){pen=false;continue}pen?cx.lineTo(q[0],q[1]):cx.moveTo(q[0],q[1]);pen=true}}cx.stroke();
 // land: filled, with a fine coastline
 // each country is filled on the near side only; where its outline goes behind the globe, the fill follows the edge of the globe
 const fill=new Path2D(),line=new Path2D(),ang=q=>Math.atan2(q[1]-cyp,q[0]-cxp);
 for(const [,rings] of WORLD)for(const f of rings){const n=f.length/2,P=[];let s0=-1;
  for(let i=0;i<n;i++){const v=proj(f[2*i+1],f[2*i]);P.push(v);if(v&&s0<0)s0=i}if(s0<0)continue;
  let pen=false,started=false,exitA=null,prev=null;
  for(let j=0;j<=n;j++){const i=(s0+j)%n,q=P[i];
   if(q){if(exitA!==null){let d=ang(q)-exitA;d=((d+Math.PI*3)%(Math.PI*2))-Math.PI;fill.arc(cxp,cyp,R,exitA,exitA+d,d<0);exitA=null}
    started?fill.lineTo(q[0],q[1]):(fill.moveTo(q[0],q[1]),started=true);if(j<n){pen?line.lineTo(q[0],q[1]):line.moveTo(q[0],q[1]);pen=true}prev=q}
   else{if(exitA===null&&prev){const h=proj(f[2*i+1],f[2*i],true);exitA=ang(h);fill.lineTo(h[0],h[1])}pen=false}}
  fill.closePath()}
 cx.fillStyle=light?"rgba(10,10,11,.07)":"rgba(255,255,255,.075)";cx.fill(fill,"evenodd");cx.strokeStyle=light?"rgba(10,10,11,.22)":"rgba(255,255,255,.2)";cx.lineWidth=.6;cx.stroke(line);
 // dark side shading toward the lower right
 const sh=cx.createRadialGradient(cxp-R*.3,cyp-R*.3,R*.6,cxp,cyp,R*1.05);sh.addColorStop(0,"rgba(0,0,0,0)");sh.addColorStop(1,light?"rgba(0,0,0,.06)":"rgba(0,0,0,.45)");cx.fillStyle=sh;cx.fillRect(0,0,W,H);cx.restore();
 cx.strokeStyle="rgba(255,122,26,.35)";cx.lineWidth=1;cx.beginPath();cx.arc(cxp,cyp,R,0,7);cx.stroke();
 const t=Math.min(1,(performance.now()-fadeT0)/450),ea=1-Math.pow(1-t,3);cx.globalAlpha=ea;
 // cluster in screen space (28 px cells)
 const cells=new Map();for(const e of list){if(e.la==null)continue;const p=proj(e.la,e.lo);if(!p)continue;const k=Math.round(p[0]/28)+":"+Math.round(p[1]/28);let c=cells.get(k);if(!c){c={x:0,y:0,n:0,e:[]};cells.set(k,c)}c.x+=p[0];c.y+=p[1];c.n++;c.e.push(e)}
 const sc=.7+.3*ea;hits=[];for(const c of cells.values()){const x=c.x/c.n,y=c.y/c.n,sel=S.sel&&c.e.some(e=>e.i===S.sel);const col=COL[c.e[0].c]||"#fff";
  if(c.n===1){cx.beginPath();cx.arc(x,y,(sel?6:4)*sc,0,7);cx.fillStyle=sel?"#FF7A1A":col;cx.shadowColor=col;cx.shadowBlur=8;cx.fill();cx.shadowBlur=0}
  else{const r=Math.min(18,8+Math.sqrt(c.n)*2)*sc;cx.beginPath();cx.arc(x,y,r,0,7);cx.fillStyle=sel?"rgba(255,122,26,.9)":(light?"rgba(255,255,255,.95)":"rgba(32,32,38,.92)");cx.fill();cx.strokeStyle=col==="#F4F4F2"&&light?"#0a0a0b":col;cx.lineWidth=1.2;cx.stroke();cx.fillStyle=sel?"#fff":(light?"#0a0a0b":"#F4F4F2");cx.font="600 11px Inter";cx.textAlign="center";cx.textBaseline="middle";cx.fillText(c.n>999?"999+":c.n,x,y)}
  hits.push({x,y,r:c.n===1?8:18,e:c.e})}cx.globalAlpha=1}
// Keep the initial article's crawlable links when the interactive panel takes over.
const initialLinks = document.querySelector('#side [data-history-id]');
// side panel
function side(list){const el=document.getElementById("side");const[a,b]=range();
 if(S.sel){const e=BYID[S.sel];if(!e){S.sel=null;return side(list)}if(!e.p){if(initialLinks?.dataset.historyId!==e.i)el.innerHTML=`<p class="k">Loading article…</p>`;loadShard(e.f).then(()=>render()).catch(()=>showLoadError(e.i));return}const L=inRange(),i=L.findIndex(x=>x.i===e.i);
  el.innerHTML=`<button class="btn" data-back>← ${label()}</button><div class="det"><p class="k" style="margin-top:14px"><span class="dot"></span>${CATN[e.c]||e.c} · ${fd(e.d)} · ${e.cn||""}</p><h2>${e.h}</h2>${e.p.map(p=>`<p>${p}</p>`).join("")}${e.x?`<h3>Why it matters</h3><p>${e.x}</p>`:e.bg?`<h3>Background</h3><p class="t-sm">${e.bg} <i>General background by Investedia, not from the cited source.</i></p>`:""}${e.ch?spark(e.ch):""}${e.rl.length?`<h3>Related events</h3>${e.rl.map(id=>BYID[id]).filter(Boolean).map(r=>`<button class="ev" data-go="${r.i}" data-jump="${r.d}"><small>${fd(r.d)}</small><b>${r.h}</b></button>`).join("")}`:""}
   <div class="nav">${i>0?`<button class="btn" data-go="${L[i-1].i}">← Earlier</button>`:""}<span class="k" style="align-self:center">${i+1} of ${L.length} in ${label()}</span>${i<L.length-1?`<button class="btn" data-go="${L[i+1].i}">Later →</button>`:""}</div>
   ${e.co.length?`<h3>Companies</h3><div class="chips">${e.co.map(c=>`<span class="chip" data-co="${c[0]}" title="${c[2]}">${c[1]}</span>`).join("")}</div>`:""}
   <h3>Explore</h3><div class="chips">${e.cc?`<span class="chip" data-cc="${e.cc}">All of ${e.cn||e.cc}</span>`:""}<span class="chip" data-day="${e.d}">That day</span><span class="chip" data-yr="${e.d}">That year</span></div>
   <div class="src">Source: <a href="${e.u}" target="_blank" rel="noopener">${e.s}</a><br>${e.at}${e.ai?`<br><span class="ai-note">${e.ai}</span>`:""}</div></div><p class="foot">Not investment advice.</p>`;return}
 const cats={};for(const e of list)cats[e.c]=(cats[e.c]||0)+1;
 const filt=(S.cc?`<span class="chip on" data-cc="">Country: ${S.cc} ×</span>`:"")+(S.co?`<span class="chip on" data-co="">Company: ${HN.cos[S.co]||S.co} ×</span>`:"");
 el.innerHTML=`<div class="chips">${Object.keys(CATN).map(c=>`<span class="chip ${S.cat===c?"on":""}" data-cat="${c}">${CATN[c]} ${cats[c]||0}</span>`).join("")}${filt}</div>
  ${S.co?companyHistory():""}<h3>${list.length.toLocaleString("en-US")} ${list.length===1?"article":"articles"} · ${label()}</h3>
  ${list.slice(0,150).map(e=>`<button class="ev" data-go="${e.i}"><small>${fd(e.d)} · ${e.cn||""}</small><b>${e.h}</b></button>`).join("")}
  ${list.length>150?`<p class="k">Showing the first 150. Narrow the period or filter to see more.</p>`:""}<p class="foot">Dates are the event dates from each article's cited source. Not investment advice.</p>`}

function spark(c){const v=c.pt.map(p=>p[1]),mn=Math.min(...v),mx=Math.max(...v),W=320,H=90,n=v.length-1||1,y=x=>H-6-(x-mn)/((mx-mn)||1)*(H-12);
 const pts=v.map((x,i)=>`${(i/n*W).toFixed(1)},${y(x).toFixed(1)}`).join(" "),k=c.pt.findIndex(p=>p[0]===c.em);
 return `<h3>${c.t}</h3><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="${c.t}"><polyline points="${pts}" fill="none" stroke="#A0A0AA" stroke-width="1.5"/>${k>=0?`<circle cx="${(k/n*W).toFixed(1)}" cy="${y(v[k]).toFixed(1)}" r="4" fill="#FF7A1A"/>`:""}</svg><p class="t-sm" style="display:flex;justify-content:space-between"><span>${c.pt[0][0]}</span><span>${c.cr}</span><span>${c.pt[c.pt.length-1][0]}</span></p>`}
function companyHistory(){const all=EV.filter(e=>e.co.some(c=>c[0]===S.co));return `<h3>Corporate history · ${HN.cos[S.co]||S.co}</h3>${all.map(e=>`<button class="ev" data-go="${e.i}" data-jump="${e.d}"><small>${fd(e.d)}</small><b>${e.h}</b></button>`).join("")}`}
function render(){if(S.sel&&S._last!==S.sel){const e=BYID[S.sel];if(e)e.la!=null&&(S.rot=[-e.lo,e.la*.6])}S._last=S.sel;if(S.co&&!S.sel&&S._lco!==S.co){const e=EV.find(x=>x.co.some(c=>c[0]===S.co));if(e)e.la!=null&&(S.rot=[-e.lo,e.la*.6])}S._lco=S.co;const list=inRange();document.getElementById("plabel").textContent=label();document.getElementById("date").value=S.d;
 document.getElementById("cnt").textContent=list.length.toLocaleString("en-US");document.querySelectorAll("#gran button").forEach(b=>b.classList.toggle("on",b.dataset.g===S.g));
 draw(list);side(list);
 if(initialLinks&&initialLinks.dataset.historyId===S.sel&&!initialLinks.isConnected){
  document.getElementById("side").append(initialLinks)
 }}
document.getElementById("leg").innerHTML=Object.entries(CATN).map(([k,v])=>`<span><i style="background:${COL[k]}"></i>${v}</span>`).join("");
document.getElementById("gran").onclick=e=>{const g=e.target.dataset.g;if(g){S.g=g;S.sel=null;render()}};
document.getElementById("prev").onclick=()=>step(-1);document.getElementById("next").onclick=()=>step(1);
document.getElementById("date").onchange=e=>{if(e.target.value){S.d=e.target.value;S.sel=null;render()}};
document.addEventListener("keydown",e=>{if(e.target.tagName==="INPUT")return;if(e.key==="ArrowLeft")step(-1);if(e.key==="ArrowRight")step(1)});
document.getElementById("side").onclick=e=>{const t=e.target.closest("[data-go],[data-back],[data-cat],[data-cc],[data-co],[data-day],[data-yr]");if(!t)return;const d=t.dataset;
 if(d.go!==undefined){const ev=EV.find(x=>x.i===d.go);if(d.jump){S.d=d.jump}S.sel=d.go;const[a,b]=range();if(ev.d<a||ev.d>b)S.d=ev.d;ev.la!=null&&(S.rot=[-ev.lo,ev.la*.6])}
 else if(d.back!==undefined)S.sel=null;else if(d.cat!==undefined)S.cat=S.cat===d.cat?null:d.cat;else if(d.cc!==undefined){S.cc=d.cc||null;S.sel=null;if(d.cc){S.g="year"}}
 else if(d.co!==undefined){S.co=d.co||null;S.sel=null}else if(d.day){S.d=d.day;S.g="day";S.sel=null}else if(d.yr){S.d=d.yr;S.g="year";S.sel=null}render()};
let drag=null;cv.onpointerdown=e=>{S.rot=[...V];drag={x:e.clientX,y:e.clientY,r:[...V],m:0,lx:e.clientX,ly:e.clientY,lt:performance.now()};vel=[0,0];cv.setPointerCapture(e.pointerId)};
cv.onpointermove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y,now=performance.now(),dt=Math.max(1,now-drag.lt);drag.m=Math.max(drag.m,Math.abs(dx)+Math.abs(dy));vel=[(e.clientX-drag.lx)/dt,(e.clientY-drag.ly)/dt];drag.lx=e.clientX;drag.ly=e.clientY;drag.lt=now;S.rot=[drag.r[0]+dx*.3,Math.max(-80,Math.min(80,drag.r[1]+dy*.3))];V=[...S.rot];paint()};
cv.onpointerup=e=>{const moved=drag&&drag.m>4,fresh=drag&&performance.now()-drag.lt<80;drag=null;if(moved){if(fresh&&!RM.matches){S.rot=[S.rot[0]+vel[0]*40,Math.max(-80,Math.min(80,S.rot[1]+vel[1]*40))];kick()}return}const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;const h=hits.find(h=>Math.hypot(h.x-x,h.y-y)<h.r);if(!h)return;
 if(h.e.length===1){S.sel=h.e[0].i;render()}else if(S.g!=="day"){S.g={year:"month",month:"week",week:"day"}[S.g];S.d=h.e[0].d;h.e[0].la!=null&&(S.rot=[-h.e[0].lo,h.e[0].la*.6]);render()}else{S.sel=h.e[0].i;render()}};
addEventListener("resize",()=>{size();render()});cv.onpointercancel=()=>{drag=null};new MutationObserver(()=>paint()).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});


let QIX=null;const mkQ=()=>{QIX=null};
function searchText(){if(!QIX)QIX=EV.map(e=>(e.h+" "+(e.cn||"")+" "+e.co.map(c=>c[1]).join(" ")).toLowerCase());return QIX}
let qt;document.getElementById("q").addEventListener("input",ev=>{clearTimeout(qt);qt=setTimeout(async()=>{const q=ev.target.value.trim().toLowerCase();if(q.length<2){S.q="";render();return}S.q=q;
 if(!IDX)return;
 try{await loadFind(IDX.find)}catch{if(S.q===q)showLoadError();return}
 if(ev.target.value.trim().toLowerCase()!==q)return;
 const terms=q.split(/\s+/),hits=[],text=searchText();for(let i=EV.length-1;i>=0&&hits.length<200;i--){if(terms.every(t=>text[i].includes(t)))hits.push(EV[i])}
 const n=hits.length;document.getElementById("side").innerHTML=`<h3>Search · ${n>=200?"200+":n} result${n===1?"":"s"} for “${ev.target.value.replace(/[<>&]/g,"")}”</h3>`+(n?hits.map(e=>`<button class="ev" data-go="${e.i}" data-jump="${e.d}"><small>${fd(e.d)}${e.cn?" · "+e.cn:""}</small><b>${e.h}</b></button>`).join(""):`<p class="k">No articles match. Try a company, country or event word.</p>`)+`<p class="foot">Not investment advice.</p>`},150)});

const BASE="assets/history/";const shardCache={};
const bodyMembers=new Map(),bodyOrder=[];
function touchBody(f){
 const previous=bodyOrder.indexOf(f);if(previous>=0)bodyOrder.splice(previous,1);bodyOrder.push(f);
 while(bodyOrder.length>4){
  const retired=bodyOrder.shift();delete shardCache[retired];
  for(const id of bodyMembers.get(retired)||[]){
   const entry=BYID[id];if(!entry)continue;
   for(const field of ["p","s","u","at","ai","x","bg","ch","rl"])delete entry[field];
  }
  bodyMembers.delete(retired);
 }
}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
async function getJSON(u){const r=await fetch(BASE+u);if(!r.ok)throw new Error(u+" "+r.status);return r.json()}
function loadShard(f){if(shardCache[f]){if(bodyMembers.has(f))touchBody(f);return shardCache[f]}return shardCache[f]=getJSON(IDX.articles[f].file).then(d=>{const members=[];for(const a of d.rows){const e=BYID[a.id];if(!e)continue;members.push(e.i);
 const ch=a.chart||((a.macro_charts||[])[0]);
 e.p=(a.body||[]).slice(0,3).map(esc);e.s=esc((a.sources&&a.sources[0]&&a.sources[0].name)||"Source");e.u=esc((a.sources&&a.sources[0]&&a.sources[0].url)||"#");e.at=esc(a.attribution||"");e.ai=a.ai_written?esc(a.disclosure||"Prepared with AI assistance using cited source data."):"";
 e.x=a.context&&a.context.text?esc(a.context.text):null;e.bg=a.background&&a.background.text?esc(a.background.text):null;
 e.ch=ch&&ch.points&&ch.points.length?{t:esc(ch.title),pt:ch.points,em:ch.event_month||String(ch.event_year),cr:esc(ch.credit)}:null;
 e.rl=(a.related||[]).map(r=>r.id).slice(0,4)}bodyMembers.set(f,members);touchBody(f)}).catch(error=>{delete shardCache[f];throw error})}
let IDX=null;
const findLoads=new Map(), idLoads=new Map(), loadedFind=new Set();
function cached(map,key,load){if(!map.has(key))map.set(key,load().catch(error=>{map.delete(key);throw error}));return map.get(key)}
async function loadFind(entries){
 const pending=entries.filter(x=>!loadedFind.has(x.file));
 for(let i=0;i<pending.length;i+=4)await Promise.all(pending.slice(i,i+4).map(x=>cached(findLoads,x.file,async()=>{
  const p=await getJSON(x.file);
  const shardOrder=IDX.find.indexOf(x);
  for(const [rowOrder,r] of p.rows.entries()){if(BYID[r[0]])continue;const e={i:r[0],d:r[1],t:r[2],h:esc(r[2]),la:r[3],lo:r[4],c:r[5],cn:esc(r[6]||""),cc:r[7],co:(r[8]||[]).map(c=>[c[0],esc(c[1]),"company"]),f:r[9],shardOrder,rowOrder};EV.push(e);BYID[e.i]=e;for(const c of e.co)HN.cos[c[0]]=HN.cos[c[0]]||c[1]}
  loadedFind.add(x.file);
 })));
 if(pending.length){EV.sort((a,b)=>a.d.localeCompare(b.d)||a.shardOrder-b.shardOrder||a.rowOrder-b.rowOrder);mkQ()}
}
async function loadArticleYear(id){
 if(BYID[id])return;
 if(!IDX.find_ids)return loadFind(IDX.find);
 const file=IDX.find_ids[id.slice(-1)];
 if(!file)return;
 const ids=await cached(idLoads,file,()=>getJSON(file));
 if(Object.hasOwn(ids,id))await loadFind(IDX.find.filter(x=>x.key===ids[id]));
}
function showLoadError(id){if(id&&S.sel!==id||initialLinks?.dataset.historyId===S.sel)return;
 document.getElementById("side").innerHTML='<p class="k">Historical articles could not be loaded. Please try again later.</p>'}
async function start(){const el=document.getElementById("side");if(!initialLinks)el.innerHTML='<p class="k">Loading historical articles…</p>';
 const u=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.slice(1));
 const id=u.get("id")||h.get("ev");
 try{IDX=await getJSON("index.json");if(!IDX.find?.length){el.innerHTML='<p class="k">Historical articles are not available yet.</p>';return}
  if(!IDX.find_latest)await loadFind(IDX.find);
  S.d=h.get("d")||IDX.find_latest||EV.at(-1)?.d||S.d;
  if(h.get("g"))S.g=h.get("g");if(h.get("cc"))S.cc=h.get("cc");
  if(id){await loadArticleYear(id);if(BYID[id]){S.sel=id;S.d=BYID[id].d}}
 }catch{if(!initialLinks)showLoadError();return}
 size();render()}
let renderRevision=0;
const _render=render;render=async function(){
 if(!IDX?.find?.length)return;
 const revision=++renderRevision;
 const [from,to]=range();
 const entries=IDX.find.filter(x=>!x.key||S.co||x.key>=from.slice(0,4)&&x.key<=to.slice(0,4));
 try{
  await loadFind(entries);
  const e=BYID[S.sel];
  if(e?.p)await Promise.allSettled(e.rl.map(loadArticleYear));
 }catch{if(revision===renderRevision)showLoadError();return}
 if(revision!==renderRevision)return;
 _render();try{const e=S.sel&&BYID[S.sel];const url=e?"history?id="+e.i:"history";if(location.pathname.split("/").pop()+location.search!==url)history.replaceState(null,"",url+(e?"":location.hash));document.title=e?e.t+" · Investedia":"Historical articles · Investedia"}catch(_){}
};
start();
