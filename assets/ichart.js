/* Investedia chart engine (prototype) — one engine for every research chart.
   Canvas for data, DOM for markers/tooltip so they stay crisp and accessible.
   No smoothing: points are joined with straight segments exactly as observed.
   Resolution: picks the finest stored resolution that fully covers the visible window
   (e.g. daily only where daily closes exist). It never interpolates daily from weekly. */
(function(){
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const DAY=864e5,MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const ease=t=>1-Math.pow(1-t,3);
function niceStep(span,n){const raw=span/Math.max(1,n),p=Math.pow(10,Math.floor(Math.log10(raw))),m=raw/p;return (m<1.5?1:m<3?2:m<7?5:10)*p}
function timeTicks(x0,x1,px){const span=x1-x0,want=Math.max(3,Math.floor(px/(px<500?62:96)));
 const C=[[DAY,'d'],[7*DAY,'w'],[30.44*DAY,'m1'],[91.3*DAY,'m3'],[182.6*DAY,'m6'],[365.25*DAY,'y1'],[730.5*DAY,'y2']];
 const [,u]=C.find(c=>span/c[0]<=want)||C[C.length-1];const out=[];let d=new Date(x0);d.setUTCHours(0,0,0,0);
 if(u==='d'||u==='w'){if(u==='w')d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));for(;+d<=x1;d.setUTCDate(d.getUTCDate()+(u==='d'?1:7)))if(+d>=x0)out.push([+d,d.getUTCDate()+' '+MON[d.getUTCMonth()]]);return out}
 const k={m1:1,m3:3,m6:6,y1:12,y2:24}[u];d.setUTCDate(1);d.setUTCMonth(Math.floor(d.getUTCMonth()/Math.min(k,12))*Math.min(k,12));
 for(;+d<=x1;d.setUTCMonth(d.getUTCMonth()+k)){if(+d<x0)continue;const m=d.getUTCMonth();out.push([+d,k>=12||m===0?String(d.getUTCFullYear()):MON[m]+(k===1&&span>400*DAY?' '+String(d.getUTCFullYear()).slice(2):'')])}return out}
const fmtDate=(x,res)=>{const d=new Date(x);return (res==='1W'?'Week ending ':'')+d.getUTCDate()+' '+MON[d.getUTCMonth()]+' '+d.getUTCFullYear()};

function IChart(root,o){
 const S={o,x0:0,x1:1,tx0:0,tx1:1,y:[0,1],ty:[0,1],y2:[0,1],ty2:[0,1],alpha:{},hover:null,sel:null,brush:null,loading:false,anim:null,mode:'pan',dirty:true,ev:null};
 const xType=o.xType||'time';
 root.classList.add('ic');root.innerHTML=`<div class="ic-plot" tabindex="0" role="application" aria-label="${o.label||'Interactive chart'}. Arrow keys pan, plus and minus zoom, 0 resets."><canvas class="ic-c"></canvas><canvas class="ic-c ic-o"></canvas><div class="ic-ev"></div><div class="ic-xh" hidden><span></span></div><div class="ic-tip" hidden></div><div class="ic-badge"></div><div class="ic-spin" hidden></div><div class="ic-skel"></div><div class="ic-state" hidden></div><div class="ic-sr" aria-live="polite"></div></div>${o.overview===false?'':'<div class="ic-ov"><canvas></canvas><div class="ic-win"><i></i><i></i></div></div>'}`;
 const plot=root.querySelector('.ic-plot'),cv=plot.querySelector('canvas'),ctx=cv.getContext('2d'),oc=plot.querySelector('.ic-o'),octx=oc.getContext('2d'),evl=plot.querySelector('.ic-ev'),tip=plot.querySelector('.ic-tip'),xh=plot.querySelector('.ic-xh'),badge=plot.querySelector('.ic-badge'),spin=plot.querySelector('.ic-spin'),stEl=plot.querySelector('.ic-state'),sr=plot.querySelector('.ic-sr');S.res=o.res||'auto';S.filter=o.eventFilter||null;
 const ov=root.querySelector('.ic-ov'),ovc=ov&&ov.querySelector('canvas'),win=ov&&ov.querySelector('.ic-win');
 let W=0,H=0,dpr=1,BG='#09090a';const P={l:o.padL??12,r:o.padR??58,t:o.padT??34,b:26};
 const ext=()=>{let a=Infinity,b=-Infinity;for(const s of o.series)for(const r of s.res){if(r.pts.length){a=Math.min(a,r.pts[0][0]);b=Math.max(b,r.pts[r.pts.length-1][0])}}return [a,b]};
 let E=ext();S.x0=S.tx0=o.x0??E[0];S.x1=S.tx1=o.x1??E[1];
 o.series.forEach(s=>S.alpha[s.id]=s.visible===false?0:1);
 const X=x=>P.l+(x-S.x0)/(S.x1-S.x0)*(W-P.l-P.r),XI=px=>S.x0+(px-P.l)/(W-P.l-P.r)*(S.x1-S.x0);
 const Y=(v,ax)=>{const r=ax==='left'?S.y2:S.y;return P.t+(r[1]-v)/(r[1]-r[0])*(H-P.t-P.b)};
 // finest resolution covering the window
 function covers(r){const span=S.x1-S.x0;return r.pts.length&&r.pts[0][0]<=S.x0+span*.02&&r.pts[r.pts.length-1][0]>=Math.min(S.x1,E[1])-7*DAY}
 function pick(s){if(S.res!=='auto'){const f=s.res.find(r=>r.step===S.res);if(f&&covers(f)&&!(o.rebase&&o.rebaseAt!=null&&f.pts[0][0]>o.rebaseAt))return f;if(f&&f!==s.res[s.res.length-1]){S.resMiss=true}}const span=S.x1-S.x0;for(const r of s.res){if(r.maxSpan&&span>r.maxSpan)continue;if(!r.pts.length)continue;if(o.rebase&&o.rebaseAt!=null&&r.pts[0][0]>o.rebaseAt&&r!==s.res[s.res.length-1])continue;if(r.pts[0][0]<=S.x0+span*.02&&r.pts[r.pts.length-1][0]>=Math.min(S.x1,E[1])-7*DAY)return r}return s.res[s.res.length-1]}
 function base(s,r){if(!o.rebase)return null;if(o.rebaseAt!=null){let b=null;for(const p of r.pts){if(p[0]<=o.rebaseAt)b=p;else break}return (b||r.pts[0])[1]}const p=r.pts.find(p=>p[0]>=S.x0)||r.pts[0];return p[1]}
 const val=(s,r,v)=>o.rebase?(v/base(s,r)-1)*100:v;
 function targetY(){const lo={right:Infinity,left:Infinity},hi={right:-Infinity,left:-Infinity};
  for(const s of o.series){if(s.visible===false)continue;const r=pick(s),ax=s.axis||'right';for(const p of r.pts){if(p[0]<S.tx0||p[0]>S.tx1)continue;const v=val(s,r,p[1]);if(v<lo[ax])lo[ax]=v;if(v>hi[ax])hi[ax]=v}}
  const pad=(a,b,z)=>{if(!isFinite(a))return [0,1];if(z){a=Math.min(a,0)}const d=(b-a)||Math.abs(b)||1;return [a-(z?0:d*.08),b+d*.1]};
  S.ty=pad(lo.right,hi.right,o.zeroRight);S.ty2=pad(lo.left,hi.left,true)}
 function resize(){if(dead)return;const r=plot.getBoundingClientRect();dpr=S.lod?1:Math.min(3,devicePixelRatio||1);BG=getComputedStyle(document.body).backgroundColor||BG;W=r.width;H=r.height;cv.width=W*dpr;cv.height=H*dpr;oc.width=W*dpr;oc.height=H*dpr;S.odirty=true;if(ovc){const q=ovc.getBoundingClientRect();ovc.width=q.width*dpr;ovc.height=q.height*dpr}P.r=W<520?(o.padRm??46):(o.padR??58);(S.dirty=true,kick());drawOv()}
 function setView(a,b,anim=true){const span=Math.max(o.minSpan||(xType==='time'?14*DAY:2),b-a);let c=(a+b)/2;a=c-span/2;b=c+span/2;const full=E[1]-E[0];if(span>=full){a=E[0];b=E[1]}else{if(a<E[0]){b+=E[0]-a;a=E[0]}if(b>E[1]){a-=b-E[1];b=E[1]}}
  S.tx0=a;S.tx1=b;targetY();if(!anim||RM){S.x0=a;S.x1=b;S.y=S.ty.slice();S.y2=S.ty2.slice();S.anim=null}else S.anim={t0:performance.now(),f:[S.x0,S.x1,...S.y,...S.y2],d:o.dur||220};(S.dirty=true,kick());o.onView&&o.onView(a,b);updRes()}
 let lastRes='';function updRes(){if(!o.series.length)return;const s=o.series.find(s=>s.visible!==false)||o.series[0];const want=s.res.find(r=>r.lazy&&!r.pts.length&&(!r.maxSpan||S.tx1-S.tx0<=r.maxSpan));if(want&&!want.loading){want.loading=true;setLoading(true);want.lazy().then(()=>{if(dead)return;setLoading(false);(S.dirty=true,kick());targetY();updRes()})}
  S.resMiss=false;const r=pick(s);const lbl=(r.label||'')+(S.resMiss?' · daily not stored for this period':'');if(lbl!==lastRes){badge.textContent=lbl;badge.classList.remove('in');void badge.offsetWidth;badge.classList.add('in');lastRes=lbl}}
 function setLoading(b){S.loading=b;spin.hidden=!b}
 // ---------- draw ----------
 let raf=0,dead=false;const kick=()=>{if(!raf&&!dead)raf=requestAnimationFrame(frame)};
 function frame(now){raf=0;if(dead)return;let busy=false;if(S.hpx!=null){const h=S.hpx;S.hpx=null;hoverNow(h)}
  if(S.anim){const t=Math.min(1,(now-S.anim.t0)/S.anim.d),k=ease(t),f=S.anim.f,T=[S.tx0,S.tx1,...S.ty,...S.ty2];[S.x0,S.x1,S.y[0],S.y[1],S.y2[0],S.y2[1]]=T.map((v,i)=>f[i]+(v-f[i])*k);if(t>=1)S.anim=null;else busy=true;(S.dirty=true,kick())}
  else if(Math.abs(S.y[0]-S.ty[0])+Math.abs(S.y[1]-S.ty[1])>1e-9*Math.abs(S.ty[1]||1)){const k=RM?1:.25;S.y=S.y.map((v,i)=>v+(S.ty[i]-v)*k);S.y2=S.y2.map((v,i)=>v+(S.ty2[i]-v)*k);(S.dirty=true,kick());busy=true}
  for(const s of o.series){const tgt=s.visible===false?0:1,a=S.alpha[s.id];if(a!==tgt){S.alpha[s.id]=RM?tgt:Math.abs(tgt-a)<.04?tgt:a+(tgt-a)*.22;(S.dirty=true,kick());busy=true}}
  if(busy)kick();if(!o.series.length)return;if(!S.dirty){if(S.odirty){S.odirty=false;over()}return}S.odirty=false;S.dirty=false;const t0=performance.now();draw();over();place();if(win)drawWin();S.ft=(S.ft||0)*.8+(performance.now()-t0)*.2;const gest=ptr.size||performance.now()-(S.wheelT||0)<200;if(S.ft>9&&gest&&dpr>1&&!S.lod){S.lod=true;resize()}if(S.lod&&!gest){clearTimeout(S.lodT);S.lodT=setTimeout(()=>{if(S.lod&&!ptr.size&&performance.now()-(S.wheelT||0)>=200){S.lod=false;resize()}},220)}clearTimeout(S.srT);S.srT=setTimeout(summary,400)}
 function summary(){const f=x=>xType==='time'?fmtDate(x):(o.xFormat||String)(x);sr.textContent=`Showing ${f(S.tx0)} to ${f(S.tx1)}. `+o.series.filter(s=>s.visible!==false&&s.kind!=='bar').map(s=>{const r=pick(s),p=r.pts.filter(p=>p[0]>=S.tx0&&p[0]<=S.tx1);if(!p.length)return s.name+': no data';const a=val(s,r,p[0][1]),b=val(s,r,p[p.length-1][1]);return `${s.name}: ${a.toFixed(2)} to ${b.toFixed(2)}, ${p.length} ${r.step==='1D'?'daily':r.step==='1W'?'weekly':''} points`}).join('. ')+`. ${evVisible().filter(e=>e.x>=S.tx0&&e.x<=S.tx1).length} events.`}
 function draw(){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);const pw=W-P.l-P.r,ph=H-P.t-P.b;
  ctx.font='500 11px Inter,system-ui';ctx.textBaseline='middle';
  // bands (highlighted periods)
  for(const b of o.bands||[]){const a=Math.max(P.l,X(b.x0)),c=Math.min(W-P.r,X(b.x1));if(c<=a)continue;ctx.fillStyle=b.fill||'rgba(255,122,26,.07)';ctx.fillRect(a,P.t,c-a,ph);if(b.label&&c-a>40){ctx.fillStyle='rgba(255,122,26,.9)';ctx.font='600 10.5px Inter';ctx.textAlign='center';ctx.fillText(b.label,(a+c)/2,P.t+10);ctx.font='500 11px Inter'}}
  // y grid (right axis)
  const st=niceStep(S.y[1]-S.y[0],Math.max(3,Math.floor(ph/56)));ctx.textAlign='left';
  for(let v=Math.ceil(S.y[0]/st)*st;v<=S.y[1];v+=st){const y=Math.round(Y(v))+.5;ctx.strokeStyle=Math.abs(v)<st/1e6&&o.rebase?'rgba(255,255,255,.22)':'rgba(255,255,255,.055)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(P.l,y);ctx.lineTo(W-P.r,y);ctx.stroke();ctx.fillStyle='#7c7c85';ctx.fillText((o.yFormat||(v=>v.toLocaleString('en-US')))(v,st),W-P.r+8,y)}
  if(o.series.some(s=>s.axis==='left'&&s.visible!==false)){const s2=niceStep(S.y2[1]-S.y2[0],4);ctx.textAlign='right';for(let v=Math.ceil(S.y2[0]/s2)*s2;v<=S.y2[1];v+=s2){if(v===0)continue;ctx.fillStyle='#55555d';ctx.fillText((o.y2Format||(v=>v>=1000?(v/1000)+'k':v))(v),P.l+30,Y(v,'left'))}}
  // x ticks
  ctx.textAlign='center';ctx.fillStyle='#8b8b93';const ticks=xType==='time'?timeTicks(S.x0,S.x1,pw):(()=>{const s=niceStep(S.x1-S.x0,Math.floor(pw/70))||1,a=[];for(let v=Math.ceil(S.x0/s)*s;v<=S.x1;v+=s)a.push([v,(o.xFormat||String)(v)]);return a})();
  for(const [x,l] of ticks){const px=X(x);if(px<P.l+14||px>W-P.r-14)continue;ctx.fillText(l,px,H-P.b+15);ctx.strokeStyle='rgba(255,255,255,.035)';ctx.beginPath();ctx.moveTo(Math.round(px)+.5,P.t);ctx.lineTo(Math.round(px)+.5,H-P.b);ctx.stroke()}
  // event guides
  for(const e of evVisible()){const px=X(e.x);if(px<P.l||px>W-P.r)continue;ctx.strokeStyle=e.id===S.sel?'rgba(255,122,26,.55)':'rgba(255,255,255,.12)';ctx.setLineDash([2,3]);ctx.beginPath();ctx.moveTo(Math.round(px)+.5,P.t-6);ctx.lineTo(Math.round(px)+.5,H-P.b);ctx.stroke();ctx.setLineDash([])}
  ctx.save();ctx.beginPath();ctx.rect(P.l,P.t-2,pw,ph+4);ctx.clip();
  for(const s of o.series){const a=S.alpha[s.id];if(a<=0)continue;const r=pick(s),pts=r.pts,ax=s.axis||'right';let i0=0;while(i0<pts.length-1&&pts[i0+1][0]<S.x0)i0++;let i1=pts.length-1;while(i1>0&&pts[i1-1][0]>S.x1)i1--;
   ctx.globalAlpha=a;
   if(s.kind==='bar'){const bw=Math.max(1,(X(pts[Math.min(i0+1,pts.length-1)][0])-X(pts[i0][0]))*.72);for(let i=i0;i<=i1;i++){const x=X(pts[i][0]),y=Y(pts[i][1],ax);ctx.fillStyle=(s.sparse&&s.sparse(pts[i]))?'rgba(216,180,74,.22)':(s.color||'#2b2b31');ctx.fillRect(x-bw/2,y,bw,H-P.b-y)}ctx.globalAlpha=1;continue}
   const dec=i1-i0>pw*2;const path=()=>{ctx.beginPath();if(!dec){for(let i=i0;i<=i1;i++){const x=X(pts[i][0]),y=Y(val(s,r,pts[i][1]),ax);i===i0?ctx.moveTo(x,y):ctx.lineTo(x,y)}return}let col=-1,lo=0,hi=0,first=true;for(let i=i0;i<=i1;i++){const x=X(pts[i][0]),c=Math.round(x),y=Y(val(s,r,pts[i][1]),ax);if(c!==col){if(!first){ctx.lineTo(col,lo);ctx.lineTo(col,hi)}col=c;lo=hi=y;if(first){ctx.moveTo(x,y);first=false}}else{if(y<lo)lo=y;if(y>hi)hi=y}}ctx.lineTo(col,lo)};path();
   if(s.area){const g=ctx.createLinearGradient(0,P.t,0,H-P.b);g.addColorStop(0,s.area);g.addColorStop(1,'rgba(0,0,0,0)');ctx.save();ctx.lineTo(X(pts[i1][0]),H-P.b);ctx.lineTo(X(pts[i0][0]),H-P.b);ctx.closePath();ctx.fillStyle=g;ctx.fill();ctx.restore();path()}
   ctx.strokeStyle=s.color;ctx.lineWidth=s.width||1.5;ctx.lineJoin='round';ctx.lineCap='round';ctx.setLineDash(s.dash||[]);if(s.glow){ctx.shadowColor=s.glow;ctx.shadowBlur=8;ctx.shadowOffsetY=2}ctx.stroke();ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.setLineDash([]);
   if(i1>i0&&(X(pts[i1][0])-X(pts[i0][0]))/(i1-i0)>18&&!s.dash?.length){for(let i=i0;i<=i1;i++){ctx.beginPath();ctx.arc(X(pts[i][0]),Y(val(s,r,pts[i][1]),ax),2.2,0,7);ctx.fillStyle=s.color;ctx.fill()}}
   if(o.endLabels!==false){let j=i1;while(j>0&&pts[j][0]>S.x1)j--;const p=pts[j];if(p[0]>=S.x0){const v=val(s,r,p[1]);s._end=[Y(v,ax),v]}else s._end=null}ctx.globalAlpha=1}
  ctx.restore();
  // end labels (collision-avoided) on the axis
  if(o.endLabels!==false){const L=o.series.filter(s=>s.visible!==false&&s._end&&s.kind!=='bar').map(s=>({s,y:s._end[0],v:s._end[1]})).sort((a,b)=>a.y-b.y);for(let i=1;i<L.length;i++)if(L[i].y-L[i-1].y<17)L[i].y=L[i-1].y+17;
   for(const l of L){ctx.fillStyle=BG;ctx.fillRect(W-P.r+1,l.y-9,P.r-1,18)}
   for(const l of L){const t=(o.endFormat||o.yFormat||(v=>v.toFixed(2)))(l.v),w=ctx.measureText(t).width+10;ctx.fillStyle=l.s.color;ctx.globalAlpha=S.alpha[l.s.id];rr(W-P.r+3,l.y-8,w,16,5);ctx.fill();ctx.fillStyle=l.s.ink||'#0a0a0b';ctx.textAlign='left';ctx.font='600 10.5px Inter';ctx.fillText(t,W-P.r+8,l.y+.5);ctx.font='500 11px Inter';ctx.globalAlpha=1}}
}

 function over(){const c=octx;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);const ph=H-P.t-P.b;
  if(S.hover){const x=Math.round(X(S.hover.x))+.5;c.strokeStyle='rgba(255,255,255,.28)';c.lineWidth=1;c.beginPath();c.moveTo(x,P.t-4);c.lineTo(x,H-P.b);c.stroke();
   for(const h of S.hover.rows){h.py=Y(h.v,h.ax);c.fillStyle=h.c;c.beginPath();c.arc(X(h.x),h.py,3.5,0,7);c.fill();c.strokeStyle='#0a0a0b';c.lineWidth=2;c.stroke();c.lineWidth=1}}
  if(S.brush){const a=X(Math.min(S.brush[0],S.brush[1])),b=X(Math.max(S.brush[0],S.brush[1]));c.fillStyle='rgba(255,122,26,.10)';c.fillRect(a,P.t,b-a,ph);c.strokeStyle='rgba(255,122,26,.6)';c.strokeRect(a+.5,P.t+.5,b-a-1,ph-1)}}
 function rr(x,y,w,h,r){ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,r):ctx.rect(x,y,w,h)}
 // ---------- event markers: adaptive clustering ----------
 function evVisible(){return (o.events||[]).filter(e=>!S.filter||S.filter.has(e.cat))}
 function place(){const lw=t=>Math.min(150,t.length*6.1+14);const evs=evVisible().map(e=>({e,px:X(e.x)})).filter(q=>q.px>=P.l-2&&q.px<=W-P.r+2).sort((a,b)=>a.px-b.px);const G=[];
  for(const q of evs){const g=G[G.length-1];if(g&&q.px-g.px1<(o.clusterPx||26)){g.items.push(q);g.px1=q.px}else G.push({items:[q],px0:q.px,px1:q.px})}
  G.forEach(g=>{g.rep=g.items.reduce((a,b)=>((b.e.p||0)>(a.e.p||0)?b:a)).e;g.cx=(g.px0+g.px1)/2;g.sel=g.items.some(q=>q.e.id===S.sel)});
  // labels: most significant first, two lanes, skip when no room (no manual nudging)
  const lanes=[[],[]],showLab=o.labels!==false&&W>=420;
  [...G].sort((a,b)=>(b.sel-a.sel)||((b.rep.p||0)-(a.rep.p||0))).forEach(g=>{g.lane=-1;if(!showLab)return;const t=(g.rep.short||g.rep.label)+(g.items.length>1?'  +'+(g.items.length-1):''),w=lw(t);let x0=Math.max(P.l,Math.min(W-P.r-w,g.cx-w/2));for(let L=0;L<2;L++){if(lanes[L].every(([a,b])=>x0+w+6<a||x0>b+6)){lanes[L].push([x0,x0+w]);g.lane=L;g.lx=x0;g.lt=t;g.lw=w;break}}});
  const key=G.map(g=>g.items.map(q=>q.e.id).join('+')+':'+g.lane).join('|')+S.sel;
  if(key!==place.k){place.k=key;evl.innerHTML=G.map((g,i)=>{const multi=g.items.length>1;return `<button class="${multi?'ic-cl':'ic-mk'}${g.sel?' on':''}" data-g="${i}" ${multi?'':`data-id="${g.items[0].e.id}"`} aria-label="${multi?g.items.length+' events: '+g.items.slice(0,5).map(q=>q.e.label.replace(/"/g,'&quot;')).join('; ')+(g.items.length>5?'; and '+(g.items.length-5)+' more':'')+'. Zoom in':g.rep.label}">${multi?g.items.length:'<b></b>'}</button>${g.lane>=0?`<span class="ic-lab${g.sel?' on':''}${(g.rep.p||0)>=.7?' hi':''}" data-g="${i}" aria-hidden="true">${g.lt.replace(/</g,'&lt;')}</span>`:''}`}).join('');place.G=G}
  else place.G=G;
  evl.querySelectorAll('[data-g]').forEach(el=>{const g=place.G[+el.dataset.g];if(el.tagName==='BUTTON')el.style.transform=`translate(${g.cx}px,${P.t-9}px)`;else{el.style.transform=`translate(${g.lx}px,${P.t-(g.lane?50:32)}px)`;el.style.width=g.lw+'px'}})}
 evl.addEventListener('click',e=>{const b=e.target.closest('button,.ic-lab');if(!b)return;e.stopPropagation();const g0=place.G[+b.dataset.g];if(g0&&g0.items.length===1){select(g0.items[0].e.id,b);return}if(b.dataset.g){const g=place.G[+b.dataset.g],a=g.items[0].e.x,c=g.items[g.items.length-1].e.x,pad=Math.max((c-a)*.6,(S.x1-S.x0)*.04);setView(a-pad,c+pad)}else select(b.dataset.id,b)});
 function select(id,btn){S.sel=id;(S.dirty=true,kick());place.k=null;const e=(o.events||[]).find(e=>e.id===id);o.onEvent&&o.onEvent(e,btn||evl.querySelector(`[data-id="${id}"]`))}
 // ---------- tooltip ----------
 function hoverAt(px){S.hpx=px;kick()}
 function hoverNow(px){const x=XI(px);const rows=[];let hx=null,res='';
  for(const s of o.series){if(s.visible===false||s.kind==='bar'&&!o.tipBars)continue;const r=pick(s),pts=r.pts;let lo=0,hi=pts.length-1;while(hi-lo>1){const m=(lo+hi)>>1;pts[m][0]<x?lo=m:hi=m}const p=Math.abs(pts[lo][0]-x)<Math.abs(pts[hi][0]-x)?pts[lo]:pts[hi];if(p[0]<S.x0||p[0]>S.x1)continue;
   if(hx==null){hx=p[0];res=r.step}const v=val(s,r,p[1]);rows.push({id:s.id,n:s.name,c:s.color,x:p[0],v,raw:p[1],ax:s.axis||'right',py:Y(v,s.axis||'right'),fmt:s.fmt})}
  if(hx==null){S.hover=null;tip.hidden=true;xh.hidden=true;return}
  S.hover={x:hx,rows};S.odirty=true;kick();
  const ev=evVisible().filter(e=>Math.abs(e.x-hx)<=(res==='1W'?3.5*DAY:xType==='time'?.6*DAY:.5));
  const key=hx+'|'+rows.length+'|'+S.x0;if(key!==S.tipKey){S.tipKey=key;tip.innerHTML=`<div class="ic-th">${xType==='time'?fmtDate(hx,res):(o.xFormat||String)(hx)}</div>`+rows.map(r=>`<div class="ic-tr"><i style="background:${r.c}"></i><span>${r.n}</span><b>${(r.fmt||o.tipFormat||o.yFormat||(v=>v.toFixed(2)))(r.v,r)}</b></div>`).join('')+ev.map(e=>`<div class="ic-te">${e.label}</div>`).join('');tip.hidden=false;S.tw=tip.offsetWidth;S.th=tip.offsetHeight;xh.firstChild.textContent=fmtDate(hx).replace(/^Week ending /,'')}
  tip.hidden=false;const tw=S.tw,th=S.th,X0=X(hx);let left=X0+14;if(left+tw>W-P.r)left=X0-14-tw;if(left<4)left=4;const top=Math.max(P.t,Math.min(H-P.b-th,Math.min(...rows.map(r=>r.py))-th/2));
  tip.style.transform=`translate(${left}px,${top}px)`;xh.hidden=xType!=='time';xh.style.transform=`translate(${X0}px,${H-P.b+3}px)`}
 function clearHover(){S.hover=null;S.hpx=null;S.tipKey=null;tip.hidden=true;xh.hidden=true;S.odirty=true;kick()}
 // ---------- gestures ----------
 const ptr=new Map();let drag=null,pinch=null;
 plot.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;plot.setPointerCapture(e.pointerId);ptr.set(e.pointerId,e);const r=plot.getBoundingClientRect(),px=e.clientX-r.left;
  if(ptr.size===2){const [a,b]=[...ptr.values()];pinch={d:Math.abs(a.clientX-b.clientX)||1,x0:S.tx0,x1:S.tx1,c:XI((a.clientX+b.clientX)/2-r.left)};drag=null;S.brush=null;return}
  if(e.pointerType==='touch')S.touchT=performance.now();drag={px,x0:S.tx0,x1:S.tx1,moved:false,brush:S.mode==='select'||e.shiftKey,touch:e.pointerType==='touch',t:performance.now()};if(drag.brush)S.brush=[XI(px),XI(px)]});
 plot.addEventListener('pointermove',e=>{const r=plot.getBoundingClientRect(),px=e.clientX-r.left;if(ptr.has(e.pointerId))ptr.set(e.pointerId,e);
  if(pinch&&ptr.size===2){const [a,b]=[...ptr.values()],d=Math.abs(a.clientX-b.clientX)||1,k=pinch.d/d,span=(pinch.x1-pinch.x0)*k,f=(pinch.c-pinch.x0)/(pinch.x1-pinch.x0);setView(pinch.c-span*f,pinch.c+span*(1-f),false);clearHover();return}
  if(drag){const dx=px-drag.px;if(Math.abs(dx)>4)drag.moved=true;if(drag.brush){S.brush[1]=XI(px);S.odirty=true;kick();return}if(drag.moved){const k=(drag.x1-drag.x0)/(W-P.l-P.r);setView(drag.x0-dx*k,drag.x1-dx*k,false);if(!drag.touch)hoverAt(px);else clearHover();return}}
  if(e.pointerType!=='touch')hoverAt(px)});
 const end=e=>{ptr.delete(e.pointerId);if(!ptr.size&&S.lod){S.lod=false;resize()}if(ptr.size<2)pinch=null;if(!drag)return;const r=plot.getBoundingClientRect(),px=e.clientX-r.left;
  if(drag.brush&&S.brush){const [a,b]=S.brush.sort((p,q)=>p-q);S.brush=null;(S.dirty=true,kick());if(X(b)-X(a)>8){setView(a,b);o.onRange&&o.onRange(a,b)}if(o.selectOnce)setMode('pan')}
  else if(!drag.moved){hoverAt(px)}drag=null};
 plot.addEventListener('pointerup',end);plot.addEventListener('pointercancel',end);plot.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch'&&!drag&&performance.now()-(S.touchT||0)>800)clearHover()});
 plot.addEventListener('wheel',e=>{e.preventDefault();S.wheelT=performance.now();const r=plot.getBoundingClientRect(),c=XI(e.clientX-r.left);if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){const k=(S.tx1-S.tx0)/(W-P.l-P.r);setView(S.tx0+e.deltaX*k,S.tx1+e.deltaX*k,false);return}
  const f=Math.exp(e.deltaY*(e.ctrlKey?.01:.0018)),a=c-(c-S.tx0)*f,b=c+(S.tx1-c)*f;setView(a,b,false);hoverAt(e.clientX-r.left)},{passive:false});
 plot.addEventListener('dblclick',()=>reset());
 plot.addEventListener('keydown',e=>{const sp=S.tx1-S.tx0,k={ArrowLeft:()=>setView(S.tx0-sp*.15,S.tx1-sp*.15),ArrowRight:()=>setView(S.tx0+sp*.15,S.tx1+sp*.15),'+':()=>zoom(.7),'=':()=>zoom(.7),'-':()=>zoom(1/.7),'0':()=>reset(),f:()=>fullscreen(),Escape:()=>{if((o.fsEl||root).classList.contains('ic-fs'))fullscreen();else clearHover()}}[e.key];if(k){e.preventDefault();k()}});
 // ---------- overview / navigator ----------
 function drawOv(){if(!ovc||!o.series.length)return;const c=ovc.getContext('2d'),w=ovc.width/dpr,h=ovc.height/dpr,s=o.series.find(s=>s.kind!=='bar'&&s.visible!==false)||o.series[0],pts=s.res[s.res.length-1].pts;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);if(!pts.length)return;
  let lo=Infinity,hi=-Infinity;for(const p of pts){lo=Math.min(lo,p[1]);hi=Math.max(hi,p[1])}const ox=x=>(x-E[0])/(E[1]-E[0])*w,oy=v=>4+(hi-v)/((hi-lo)||1)*(h-8);
  c.beginPath();pts.forEach((p,i)=>i?c.lineTo(ox(p[0]),oy(p[1])):c.moveTo(ox(p[0]),oy(p[1])));c.strokeStyle='rgba(255,255,255,.35)';c.lineWidth=1;c.stroke();c.lineTo(w,h);c.lineTo(0,h);c.fillStyle='rgba(255,255,255,.04)';c.fill();
  for(const e of evVisible()){c.fillStyle=(e.p||0)>=.7?'rgba(255,122,26,.9)':'rgba(255,255,255,.35)';c.fillRect(ox(e.x)-.5,h-5,1.5,5)}}
 function drawWin(){const w=ov.clientWidth,a=(S.x0-E[0])/(E[1]-E[0])*w,b=(S.x1-E[0])/(E[1]-E[0])*w;win.style.transform=`translateX(${a}px)`;win.style.width=Math.max(10,b-a)+'px'}
 if(ov){let od=null;ov.addEventListener('pointerdown',e=>{ov.setPointerCapture(e.pointerId);const r=ov.getBoundingClientRect(),x=E[0]+(e.clientX-r.left)/r.width*(E[1]-E[0]),hd=e.target.closest('.ic-win i');
   if(hd)od={kind:[...win.children].indexOf(hd)?'r':'l'};else if(e.target.closest('.ic-win'))od={kind:'m',x,x0:S.tx0,x1:S.tx1};else{const sp=S.tx1-S.tx0;setView(x-sp/2,x+sp/2);od={kind:'m',x,x0:x-sp/2,x1:x+sp/2}}});
  ov.addEventListener('pointermove',e=>{if(!od)return;const r=ov.getBoundingClientRect(),x=E[0]+(e.clientX-r.left)/r.width*(E[1]-E[0]);if(od.kind==='m')setView(od.x0+x-od.x,od.x1+x-od.x,false);else if(od.kind==='l')setView(Math.min(x,S.tx1-(o.minSpan||14*DAY)),S.tx1,false);else setView(S.tx0,Math.max(x,S.tx0+(o.minSpan||14*DAY)),false)});
  ov.addEventListener('pointerup',()=>od=null);ov.addEventListener('pointercancel',()=>od=null)}
 // ---------- api ----------
 function zoom(f){const c=(S.tx0+S.tx1)/2,s=(S.tx1-S.tx0)*f;setView(c-s/2,c+s/2)}
 function reset(){setView(o.home?o.home[0]:E[0],o.home?o.home[1]:E[1])}
 function setMode(m){S.mode=m;root.classList.toggle('ic-selmode',m==='select');o.onMode&&o.onMode(m)}
 let fsAttempt=0,fsTimer;
 function fullscreen(){
  const el=o.fsEl||root, attempt=++fsAttempt;
  clearTimeout(fsTimer);
  if(document.fullscreenElement){document.exitFullscreen().catch(()=>{});return}
  if(el.classList.contains('ic-fs')){el.classList.remove('ic-fs');resize();return}
  const fallback=()=>{if(!dead&&attempt===fsAttempt&&!document.fullscreenElement){el.classList.add('ic-fs');resize()}};
  if(!el.requestFullscreen){fallback();return}
  // A browser can leave the native request pending. Keep an operable in-page fallback.
  const timer=setTimeout(fallback,300);fsTimer=timer;
  try{
   Promise.resolve(el.requestFullscreen()).then(()=>{
    clearTimeout(timer);
    if(attempt!==fsAttempt||dead){
     if(document.fullscreenElement===el)document.exitFullscreen().catch(()=>{});
    }else if(document.fullscreenElement===el){el.classList.remove('ic-fs');resize()}
    else fallback();
   },()=>{clearTimeout(timer);fallback()});
  }catch{clearTimeout(timer);fallback()}
 }

 const onFs=()=>setTimeout(resize,60);document.addEventListener('fullscreenchange',onFs);
 function setVisible(id,v){const s=o.series.find(s=>s.id===id);if(!s)return;s.visible=v;targetY();(S.dirty=true,kick());drawOv();updRes()}
 function setSeries(list){list.forEach(s=>{if(!(s.id in S.alpha))S.alpha[s.id]=0});o.series=list;E=ext();targetY();(S.dirty=true,kick());drawOv();updRes()}
 function setEvents(ev){o.events=ev;place.k=null;(S.dirty=true,kick());drawOv()}
 function setFilter(set){S.filter=set;place.k=null;(S.dirty=true,kick());drawOv()}
 function setRes(v){S.res=v;targetY();(S.dirty=true,kick());updRes()}
 function setState(kind,msg){if(!kind){stEl.hidden=true;return}stEl.hidden=false;stEl.className='ic-state '+kind;stEl.innerHTML=msg}
 const ro=new ResizeObserver(resize);ro.observe(plot);resize();
 function destroy(){if(dead)return;dead=true;if(raf)cancelAnimationFrame(raf);raf=0;ro.disconnect();document.removeEventListener('fullscreenchange',onFs);clearTimeout(S.srT);clearTimeout(fsTimer);if(document.fullscreenElement&&root.contains(document.fullscreenElement))document.exitFullscreen().catch(()=>{});o.series=[];o.events=[];root.innerHTML='';root.classList.remove('ic','ic-ready','ic-fs','ic-selmode')}if(!o.series.length)return {destroy,setState:()=>{},setLoading:()=>{}};targetY();S.y=S.ty.slice();S.y2=S.ty2.slice();requestAnimationFrame(()=>{root.classList.add('ic-ready')});kick();updRes();o.onView&&o.onView(S.tx0,S.tx1);
 return {destroy,get frameMs(){return S.ft||0},setView:(a,b)=>setView(a,b),zoom,reset,setMode,fullscreen,setVisible,setSeries,setEvents,setFilter,setRes,setState,select,setLoading,get view(){return [S.tx0,S.tx1]},get extent(){return E},hoverAt:px=>hoverAt(px),clearHover,get mode(){return S.mode},redraw:()=>{(S.dirty=true,kick())}};
}
window.IChart=IChart;
})();
