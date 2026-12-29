// worker/editor.js - محرر المخططات الهندسية الاحترافي v2 (محلي بالكامل - 0 توكنز)

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const DEFAULT_PLAN = {
  title: "فيلا عصرية — تصميم أولي",
  rooms: [
    { id: "r1", name: "صالة معيشة", x: 0, y: 0, w: 5.5, d: 4.5, color: "#e0f2fe" },
    { id: "r2", name: "مجلس ضيوف", x: 5.5, y: 0, w: 4.5, d: 4.5, color: "#fce7f3" },
    { id: "r3", name: "مطبخ", x: 0, y: 4.5, w: 4, d: 3.5, color: "#fef3c7" },
    { id: "r4", name: "ممر توزيع", x: 4, y: 4.5, w: 2, d: 3.5, color: "#f1f5f9" },
    { id: "r5", name: "نوم رئيسية", x: 6, y: 4.5, w: 4, d: 3.5, color: "#dcfce7" },
    { id: "r6", name: "حمام", x: 0, y: 8, w: 2.5, d: 2.5, color: "#ede9fe" },
    { id: "r7", name: "غرفة نوم", x: 2.5, y: 8, w: 3.5, d: 3, color: "#d1fae5" }
  ],
  furn: [
    { id: "f1", type: "sofa", label: "كنبة", x: 0.6, y: 0.7, w: 2.6, d: 1.0, rot: 0 },
    { id: "f2", type: "table", label: "سفرة", x: 6.4, y: 1.4, w: 2.0, d: 1.1, rot: 0 },
    { id: "f3", type: "kitchen", label: "مطبخ", x: 0.2, y: 4.7, w: 2.8, d: 0.65, rot: 0 },
    { id: "f4", type: "bed", label: "سرير", x: 7.4, y: 5.0, w: 2.0, d: 1.8, rot: 0 },
    { id: "f5", type: "wardrobe", label: "دولاب", x: 6.2, y: 7.2, w: 1.8, d: 0.55, rot: 0 },
    { id: "f6", type: "bath", label: "حوض", x: 0.2, y: 8.2, w: 0.75, d: 1.6, rot: 0 }
  ],
  openings: [
    { id: "o1", type: "door", x: 2.2, y: 0, w: 1.0, rot: 0 },
    { id: "o2", type: "door", x: 4.5, y: 4.5, w: 0.9, rot: 0 },
    { id: "o3", type: "window", x: 0.8, y: 0, w: 1.4, rot: 0 },
    { id: "o4", type: "window", x: 7.0, y: 0, w: 1.6, rot: 0 },
    { id: "o5", type: "window", x: 9.0, y: 4.5, w: 1.4, rot: 90 }
  ]
};

const CSS = [
  "*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}",
  ":root{--bg:#0b1220;--panel:#111a2e;--panel2:#18243d;--line:#243452;--txt:#e2e8f0;--mut:#94a3b8;--acc:#14b8a6;--acc2:#0d9488;--cv:#f8fafc;--grid1:#e2e8f0;--grid2:#cbd5e1}",
  "body.dark-cv{--cv:#0f1b2d;--grid1:#182a45;--grid2:#243b5e}",
  "body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:var(--bg);color:var(--txt);direction:rtl}",
  ".hdr{background:linear-gradient(135deg,#0f172a,#134e4a);padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line)}",
  ".hdr h1{margin:0;font-size:15px;font-weight:800;color:#fff;letter-spacing:-0.2px}",
  ".badge{background:rgba(20,184,166,.22);border:1px solid rgba(45,212,191,.45);color:#99f6e4;padding:3px 9px;border-radius:99px;font-size:11px;font-weight:700}",
  ".toolbar{position:sticky;top:0;z-index:20;background:rgba(17,26,46,.95);backdrop-filter:blur(8px);border-bottom:1px solid var(--line);padding:7px 8px;display:flex;flex-wrap:wrap;gap:5px;align-items:center}",
  ".toolbar button,.toolbar select,.card button,.card input,.card select{border:1px solid var(--line);border-radius:10px;padding:6px 9px;background:var(--panel2);color:var(--txt);font:600 12px inherit;font-family:inherit}",
  ".toolbar button.pri,.card button.pri{background:var(--acc);color:#042f2e;border-color:var(--acc);font-weight:800}",
  ".toolbar button.on{background:#0d9488;color:#fff;border-color:#2dd4bf}",
  ".toolbar button.del,.card button.del{color:#fda4af;border-color:#9f1239;background:#3b0d1f}",
  ".stats{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:7px 10px;background:#0f172a;border-bottom:1px solid var(--line);font-size:12px;color:#99f6e4;font-weight:700}",
  ".stats .rout{color:#fb7185;margin-right:auto}",
  ".stage{position:relative;overflow:hidden;background:var(--cv);border-bottom:1px solid var(--line);touch-action:none}",
  "svg{display:block;width:100%;height:57vh;min-height:360px;background:var(--cv);touch-action:none;user-select:none}",
  ".tabs{display:flex;gap:6px;padding:8px 8px 0}",
  ".tabs button{flex:1;border:1px solid var(--line);background:var(--panel);color:var(--mut);padding:8px 6px;border-radius:12px;font:700 12px inherit;font-family:inherit}",
  ".tabs button.on{background:var(--acc);color:#042f2e;border-color:var(--acc)}",
  ".pane{display:none;padding:8px}.pane.on{display:block}",
  ".card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px;margin-bottom:8px;display:flex;flex-wrap:wrap;gap:7px;align-items:center}",
  ".card h3{margin:0 0 2px;width:100%;font-size:13px;color:#5eead4}",
  ".card label{font-size:12px;color:var(--mut);display:flex;align-items:center;gap:4px}",
  ".card input.num{width:64px;text-align:center}",
  ".card input.txt{flex:1;min-width:120px}",
  ".qgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:7px;width:100%}",
  ".qbox{background:var(--panel2);border:1px solid var(--line);border-radius:11px;padding:8px}",
  ".qbox b{display:block;font-size:15px;color:#5eead4;margin-top:2px}",
  ".qbox span{font-size:11px;color:var(--mut)}",
  ".jsonbox{width:100%;min-height:66px;border:1px solid var(--line);border-radius:9px;padding:7px;background:#0b1220;color:#cbd5e1;font:11px monospace;direction:ltr}",
  ".svrow{width:100%;display:flex;gap:6px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line)}",
  ".svrow span{flex:1;font-size:12px}",
  ".mut{font-size:12px;color:var(--mut);width:100%}",
  ".hide-furn .f-el{display:none}.hide-dim .d-el{display:none}.hide-op .o-el{display:none}",
  "@media print{.hdr,.toolbar,.tabs,.pane,.stats{display:none!important}body,svg,.stage{background:#fff!important}svg{height:auto;min-height:0}.r-mark{display:none!important}}"
].join("");

const JS = [
  "(function(){",
  "var INIT=__INIT__;",
  "var S=46,snap=0.5,zoom=1,SKEY='chad_editor_v2';",
  "var state={title:INIT.title||'مخطط جديد',rooms:(INIT.rooms||[]).map(cl),furn:(INIT.furn||[]).map(cl),openings:(INIT.openings||[]).map(cl)};",
  "var sel=null,drag=null,hist=[],fut=[],uid=500,ruler=false,p1=null,darkCv=false;",
  "var svg=g('cv'),sumEl=g('sum'),rOut=g('r-out'),selBox=g('sel-box'),msgEl=g('msg');",
  "var pName=g('p-name'),pW=g('p-w'),pD=g('p-d'),pCol=g('p-col'),pRot=g('p-rot'),pDup=g('p-dup'),pDel=g('p-del');",
  "var sName=g('s-name'),sList=g('s-list'),jBox=g('json-box'),qGrid=g('q-grid');",
  "function g(id){return document.getElementById(id);}",
  "function cl(o){return JSON.parse(JSON.stringify(o));}",
  "function r1(v){return Math.round(v*10)/10;}",
  "function sn(v){return snap>0?Math.round(v/snap)*snap:r1(v);}",
  "function pushH(){hist.push(cl(state));if(hist.length>30)hist.shift();fut=[];}",
  "function el(tag,attrs){var n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(var k in attrs){n.setAttribute(k,attrs[k]);}return n;}",
  "function arrOf(kind){return kind==='room'?state.rooms:(kind==='furn'?state.furn:state.openings);}",
  "function find(kind,id){var a=arrOf(kind);for(var i=0;i<a.length;i++){if(a[i].id===id)return a[i];}return null;}",
  "function ptOf(ev){var p=svg.createSVGPoint();p.x=ev.clientX;p.y=ev.clientY;var c=svg.getScreenCTM();if(!c)return{x:0,y:0};var t=p.matrixTransform(c.inverse());return{x:t.x/S,y:t.y/S};}",
  "function setVB(){var bw=13,bd=11;state.rooms.forEach(function(r){bw=Math.max(bw,r.x+r.w+2);bd=Math.max(bd,r.y+r.d+2);});var vw=bw*S/zoom,vh=bd*S/zoom;svg.setAttribute('viewBox',(-1.2*S)+' '+(-1.2*S)+' '+vw+' '+vh);}",
  "function drawFurn(f,isSel){var x=f.x*S,y=f.y*S,w=f.w*S,d=f.d*S,cx=x+w/2,cy=y+d/2;",
  "var grp=el('g',{'class':'f-el','data-kind':'furn','data-id':f.id,transform:'rotate('+(f.rot||0)+' '+cx+' '+cy+')',style:'cursor:move'});",
  "var st=isSel?'#ef4444':'#475569',sw=isSel?2.6:1.3;",
  "if(f.type==='bed'){grp.appendChild(el('rect',{x:x,y:y,width:w,height:d,rx:6,fill:'#ffffff',stroke:st,'stroke-width':sw}));grp.appendChild(el('rect',{x:x,y:y,width:w,height:d*0.14,rx:3,fill:'#64748b'}));grp.appendChild(el('rect',{x:x+w*0.08,y:y+d*0.2,width:w*0.38,height:d*0.22,rx:5,fill:'#e2e8f0',stroke:'#94a3b8'}));grp.appendChild(el('rect',{x:x+w*0.54,y:y+d*0.2,width:w*0.38,height:d*0.22,rx:5,fill:'#e2e8f0',stroke:'#94a3b8'}));grp.appendChild(el('rect',{x:x+2,y:y+d*0.5,width:w-4,height:d*0.48,rx:4,fill:'#99f6e4',opacity:0.75}));}",
  "else if(f.type==='sofa'){grp.appendChild(el('rect',{x:x,y:y,width:w,height:d,rx:8,fill:'#cbd5e1',stroke:st,'stroke-width':sw}));grp.appendChild(el('rect',{x:x,y:y,width:w,height:d*0.24,rx:5,fill:'#64748b'}));grp.appendChild(el('rect',{x:x,y:y,width:w*0.1,height:d,rx:4,fill:'#94a3b8'}));grp.appendChild(el('rect',{x:x+w*0.9,y:y,width:w*0.1,height:d,rx:4,fill:'#94a3b8'}));grp.appendChild(el('line',{x1:x+w*0.37,y1:y+d*0.24,x2:x+w*0.37,y2:y+d,stroke:'#94a3b8','stroke-width':1}));grp.appendChild(el('line',{x1:x+w*0.63,y1:y+d*0.24,x2:x+w*0.63,y2:y+d,stroke:'#94a3b8','stroke-width':1}));}",
  "else if(f.type==='table'){grp.appendChild(el('rect',{x:x,y:y,width:w,height:d,rx:5,fill:'#fde68a',stroke:st,'stroke-width':sw}));for(var i=0;i<3;i++){var cx1=x+w*(0.2+i*0.3);grp.appendChild(el('circle',{cx:cx1,cy:y-5,r:6,fill:'#cbd5e1',stroke:'#64748b'}));grp.appendChild(el('circle',{cx:cx1,cy:y+d+5,r:6,fill:'#cbd5e1',stroke:'#64748b'}));}}",
  "else if(f.type==='kitchen'){grp.appendChild(el('rect',{x:x,y:y,width:w,height:d,fill:'#f8fafc',stroke:st,'stroke-width':sw}));grp.appendChild(el('rect',{x:x+6,y:y+6,width:w*0.28,height:d-12,rx:3,fill:'#e2e8f0',stroke:'#64748b'}));grp.appendChild(el('circle',{cx:x+w*0.62,cy:y+d*0.35,r:6,fill:'#334155'}));grp.appendChild(el('circle',{cx:x+w*0.78,cy:y+d*0.35,r:5,fill:'#334155'}));grp.appendChild(el('circle',{cx:x+w*0.62,cy:y+d*0.7,r:5,fill:'#334155'}));grp.appendChild(el('circle',{cx:x+w*0.78,cy:y+d*0.7,r:6,fill:'#334155'}));}",
  "else if(f.type==='bath'){grp.appendChild(el('rect',{x:x,y:y,width:w,height:d,rx:6,fill:'#e0f2fe',stroke:st,'stroke-width':sw}));grp.appendChild(el('rect',{x:x+5,y:y+5,width:w-10,height:d-10,rx:12,fill:'#fff',stroke:'#38bdf8','stroke-width':1.5}));}",
  "else if(f.type==='stair'){grp.appendChild(el('rect',{x:x,y:y,width:w,height:d,fill:'#f1f5f9',stroke:st,'stroke-width':sw}));var steps=Math.max(5,Math.round(d/14));for(var s=1;s<steps;s++){grp.appendChild(el('line',{x1:x,y1:y+(d/steps)*s,x2:x+w,y2:y+(d/steps)*s,stroke:'#64748b','stroke-width':1}));}grp.appendChild(el('line',{x1:cx,y1:y+d-6,x2:cx,y2:y+10,stroke:'#0f766e','stroke-width':2}));}",
  "else{grp.appendChild(el('rect',{x:x,y:y,width:w,height:d,rx:3,fill:'#e2e8f0',stroke:st,'stroke-width':sw}));grp.appendChild(el('line',{x1:x,y1:y+d/2,x2:x+w,y2:y+d/2,stroke:'#64748b','stroke-dasharray':'4 3'}));}",
  "var lb=el('text',{x:cx,y:cy+4,'text-anchor':'middle','font-size':10,'font-weight':'700',fill:'#0f172a',opacity:0.8});lb.textContent=f.label||'';grp.appendChild(lb);svg.appendChild(grp);}",
  "function drawOpen(o,isSel){var x=o.x*S,y=o.y*S,w=o.w*S;var st=isSel?'#ef4444':(o.type==='door'?'#0f766e':'#0284c7');",
  "var grp=el('g',{'class':'o-el','data-kind':'open','data-id':o.id,transform:'rotate('+(o.rot||0)+' '+x+' '+y+')',style:'cursor:move'});",
  "if(o.type==='door'){grp.appendChild(el('line',{x1:x-4,y1:y,x2:x+w+4,y2:y,stroke:'#f8fafc','stroke-width':9}));grp.appendChild(el('path',{d:'M '+x+' '+y+' A '+w+' '+w+' 0 0 1 '+(x+w)+' '+(y-w)+' L '+(x)+' '+y,fill:'rgba(20,184,166,.12)',stroke:st,'stroke-width':1.5,'stroke-dasharray':'4 3'}));grp.appendChild(el('line',{x1:x,y1:y,x2:x,y2:y-w,stroke:st,'stroke-width':3.2}));}",
  "else{grp.appendChild(el('rect',{x:x,y:y-5,width:w,height:10,fill:'#bae6fd',stroke:st,'stroke-width':2}));grp.appendChild(el('line',{x1:x,y1:y,x2:x+w,y2:y,stroke:'#0369a1','stroke-width':1.5}));}",
  "grp.appendChild(el('circle',{cx:x,cy:y,r:isSel?7:4,fill:st,opacity:isSel?1:0.55}));svg.appendChild(grp);}",
  "function calcStats(){var a=0,p=0;state.rooms.forEach(function(r){a+=r.w*r.d;p+=2*(r.w+r.d);});",
  "var doors=state.openings.filter(function(o){return o.type==='door';}).length,wins=state.openings.filter(function(o){return o.type==='window';}).length;",
  "var tile=Math.ceil(a*1.1),paint=Math.max(0,Math.round(p*3-doors*3.6-wins*1.8)),blocks=Math.ceil((p*0.65*3-doors*1.8-wins*1.4)*12.5);",
  "var lights=Math.max(state.rooms.length,Math.ceil(a/12)),sockets=Math.max(state.rooms.length*2,Math.ceil(a/5)),acs=Math.max(1,Math.round(a/32));",
  "var cabL=Math.ceil(lights*5+a*0.25),cabS=Math.ceil(sockets*5.5+a*0.35),tank=Math.max(1000,Math.round(state.rooms.length*300));",
  "sumEl.textContent='📐 '+r1(a)+' م² · 🧱 بلاط '+tile+' م² · 🎨 دهان '+paint+' م² · 🚪 '+doors+' · 🪟 '+wins;",
  "var rows=[['إجمالي المساحة',r1(a)+' م²'],['بلاط/سيراميك (+10%)',tile+' م²'],['دهان داخلي (بعد الخصم)',paint+' م²'],['تقدير البلوك',blocks+' بلوكة'],['الأبواب / النوافذ',doors+' / '+wins],['إنارة / قوابس',lights+' / '+sockets],['كابلات إنارة / قوابس',cabL+' م / '+cabS+' م'],['مكيفات / خزان مقترح',acs+' / '+tank+' لتر']];",
  "qGrid.innerHTML=rows.map(function(x){return '<div class=qbox><span>'+x[0]+'</span><b>'+x[1]+'</b></div>';}).join('');}",
  "function syncProps(){var it=sel?find(sel.kind,sel.id):null;if(!it){selBox.style.display='none';return;}selBox.style.display='flex';",
  "pName.style.display=sel.kind==='open'?'none':'inline-block';pD.parentNode.style.display=sel.kind==='open'?'none':'flex';pCol.style.display=sel.kind==='room'?'inline-block':'none';pRot.style.display=sel.kind==='room'?'none':'inline-block';",
  "pName.value=sel.kind==='room'?it.name:(it.label||'');pW.value=r1(it.w);pD.value=r1(it.d||1);if(sel.kind==='room')pCol.value=it.color||'#e0f2fe';}",
  "function render(){svg.innerHTML='';setVB();var bw=20,bd=16;var defs=el('defs',{});",
  "var gc1=darkCv?'#1e3a5f':'#e2e8f0',gc2=darkCv?'#2b4d77':'#cbd5e1';",
  "var p1g=el('pattern',{id:'g1',width:S*0.5,height:S*0.5,patternUnits:'userSpaceOnUse'});p1g.appendChild(el('path',{d:'M '+(S*0.5)+' 0 L 0 0 0 '+(S*0.5),fill:'none',stroke:gc1,'stroke-width':0.9}));defs.appendChild(p1g);",
  "var p2g=el('pattern',{id:'g2',width:S,height:S,patternUnits:'userSpaceOnUse'});p2g.appendChild(el('rect',{width:S,height:S,fill:'url(#g1)'}));p2g.appendChild(el('path',{d:'M '+S+' 0 L 0 0 0 '+S,fill:'none',stroke:gc2,'stroke-width':1.3}));defs.appendChild(p2g);",
  "var sh=el('filter',{id:'sh',x:'-10%',y:'-10%',width:'120%',height:'120%'});sh.appendChild(el('feDropShadow',{dx:0,dy:2,stdDeviation:3,'flood-opacity':0.18}));defs.appendChild(sh);svg.appendChild(defs);",
  "svg.appendChild(el('rect',{x:-3*S,y:-3*S,width:(bw+6)*S,height:(bd+6)*S,fill:'url(#g2)'}));",
  "state.rooms.forEach(function(r){var isSel=sel&&sel.kind==='room'&&sel.id===r.id;var grp=el('g',{'data-kind':'room','data-id':r.id,style:'cursor:move',filter:isSel?'url(#sh)':''});",
  "grp.appendChild(el('rect',{x:r.x*S,y:r.y*S,width:r.w*S,height:r.d*S,fill:darkCv?'rgba(20,184,166,0.16)':(r.color||'#e0f2fe'),stroke:isSel?'#0d9488':(darkCv?'#5eead4':'#1e293b'),'stroke-width':isSel?5:4}));",
  "var t1=el('text',{x:(r.x+r.w/2)*S,y:(r.y+r.d/2-0.08)*S,'text-anchor':'middle','font-size':13,'font-weight':'800',fill:darkCv?'#f8fafc':'#0f172a'});t1.textContent=r.name;grp.appendChild(t1);",
  "var t2=el('text',{x:(r.x+r.w/2)*S,y:(r.y+r.d/2+0.36)*S,'text-anchor':'middle','font-size':11,'font-weight':'600',fill:darkCv?'#99f6e4':'#334155'});t2.textContent=r1(r.w)+' × '+r1(r.d)+' م · '+r1(r.w*r.d)+' م²';grp.appendChild(t2);",
  "var d1=el('text',{'class':'d-el',x:(r.x+r.w/2)*S,y:r.y*S-7,'text-anchor':'middle','font-size':10,'font-weight':'700',fill:darkCv?'#5eead4':'#0f766e'});d1.textContent=r1(r.w)+' م';grp.appendChild(d1);",
  "if(isSel){grp.appendChild(el('rect',{x:(r.x+r.w)*S-10,y:(r.y+r.d)*S-10,width:20,height:20,rx:5,fill:'#14b8a6',stroke:'#fff','stroke-width':2,'data-handle':'resize','data-kind':'room','data-id':r.id,style:'cursor:nwse-resize'}));}",
  "svg.appendChild(grp);});",
  "state.furn.forEach(function(f){drawFurn(f,sel&&sel.kind==='furn'&&sel.id===f.id);});",
  "state.openings.forEach(function(o){drawOpen(o,sel&&sel.kind==='open'&&sel.id===o.id);});",
  "calcStats();syncProps();}",
  "svg.addEventListener('pointerdown',function(ev){var pt=ptOf(ev);if(ruler){var c=el('circle',{cx:pt.x*S,cy:pt.y*S,r:6,fill:'#f43f5e','class':'r-mark'});svg.appendChild(c);if(!p1){p1=pt;rOut.textContent='اختر النقطة الثانية';}else{svg.appendChild(el('line',{x1:p1.x*S,y1:p1.y*S,x2:pt.x*S,y2:pt.y*S,stroke:'#f43f5e','stroke-width':2.5,'stroke-dasharray':'6 4','class':'r-mark'}));rOut.textContent='📏 '+r1(Math.hypot(pt.x-p1.x,pt.y-p1.y))+' م';p1=null;}return;}",
  "var t=ev.target,grp=t.closest?t.closest('[data-id]'):null;if(!grp){sel=null;render();return;}var kind=grp.getAttribute('data-kind'),id=grp.getAttribute('data-id'),it=find(kind,id);if(!it)return;sel={kind:kind,id:id};pushH();",
  "drag={kind:kind,id:id,mode:(t.getAttribute&&t.getAttribute('data-handle')==='resize')?'resize':'move',sx:pt.x,sy:pt.y,ox:it.x,oy:it.y,ow:it.w,od:it.d||1};if(svg.setPointerCapture)svg.setPointerCapture(ev.pointerId);render();});",
  "svg.addEventListener('pointermove',function(ev){if(!drag)return;var it=find(drag.kind,drag.id);if(!it)return;var pt=ptOf(ev),dx=pt.x-drag.sx,dy=pt.y-drag.sy;if(drag.mode==='move'){it.x=sn(drag.ox+dx);it.y=sn(drag.oy+dy);}else{it.w=Math.max(1,sn(drag.ow+dx));it.d=Math.max(1,sn(drag.od+dy));}render();});",
  "function endD(){drag=null;}svg.addEventListener('pointerup',endD);svg.addEventListener('pointercancel',endD);",
  "g('btn-room').onclick=function(){pushH();var t=g('add-room').value.split('|'),id='r'+(++uid);state.rooms.push({id:id,name:t[0],x:sn(0.5+(state.rooms.length%4)*0.5),y:sn(0.5+(state.rooms.length%3)*0.5),w:parseFloat(t[1]),d:parseFloat(t[2]),color:t[3]});sel={kind:'room',id:id};render();};",
  "g('btn-furn').onclick=function(){pushH();var t=g('add-furn').value.split('|'),id='f'+(++uid);state.furn.push({id:id,type:t[0],label:t[1],x:1,y:1,w:parseFloat(t[2]),d:parseFloat(t[3]),rot:0});sel={kind:'furn',id:id};render();};",
  "g('btn-op').onclick=function(){pushH();var t=g('add-op').value.split('|'),id='o'+(++uid);state.openings.push({id:id,type:t[0],x:2,y:2,w:parseFloat(t[1]),rot:0});sel={kind:'open',id:id};render();};",
  "g('btn-undo').onclick=function(){if(!hist.length)return;fut.push(cl(state));state=hist.pop();sel=null;render();};",
  "g('btn-redo').onclick=function(){if(!fut.length)return;hist.push(cl(state));state=fut.pop();sel=null;render();};",
  "g('btn-zi').onclick=function(){zoom=Math.min(2.6,r1(zoom+0.2));setVB();};g('btn-zo').onclick=function(){zoom=Math.max(0.5,r1(zoom-0.2));setVB();};g('btn-zr').onclick=function(){zoom=1;setVB();};",
  "g('btn-snap').onclick=function(){snap=snap===0.5?0.25:(snap===0.25?0:0.5);g('btn-snap').textContent=snap>0?'تثبيت '+snap+'م':'حر';};",
  "g('btn-theme').onclick=function(){darkCv=!darkCv;document.body.classList.toggle('dark-cv',darkCv);render();};",
  "g('btn-ruler').onclick=function(){ruler=!ruler;p1=null;g('btn-ruler').classList.toggle('on',ruler);svg.querySelectorAll('.r-mark').forEach(function(n){n.remove();});rOut.textContent=ruler?'اضغط نقطتين للقياس':'';};",
  "g('btn-lf').onclick=function(){g('btn-lf').classList.toggle('on');document.body.classList.toggle('hide-furn');};",
  "g('btn-ld').onclick=function(){g('btn-ld').classList.toggle('on');document.body.classList.toggle('hide-dim');};",
  "g('btn-lo').onclick=function(){g('btn-lo').classList.toggle('on');document.body.classList.toggle('hide-op');};",
  "g('btn-print').onclick=function(){window.print();};",
  "pName.oninput=function(){var it=sel?find(sel.kind,sel.id):null;if(!it)return;if(sel.kind==='room')it.name=pName.value;else it.label=pName.value;render();};",
  "pW.oninput=function(){var it=sel?find(sel.kind,sel.id):null;if(!it)return;it.w=Math.max(0.5,parseFloat(pW.value)||1);render();};",
  "pD.oninput=function(){var it=sel?find(sel.kind,sel.id):null;if(!it||sel.kind==='open')return;it.d=Math.max(0.5,parseFloat(pD.value)||1);render();};",
  "pCol.oninput=function(){var it=sel?find(sel.kind,sel.id):null;if(!it||sel.kind!=='room')return;it.color=pCol.value;render();};",
  "pRot.onclick=function(){var it=sel?find(sel.kind,sel.id):null;if(!it||sel.kind==='room')return;pushH();it.rot=((it.rot||0)+90)%360;render();};",
  "pDup.onclick=function(){var it=sel?find(sel.kind,sel.id):null;if(!it)return;pushH();var cp=cl(it);cp.id=(sel.kind[0])+(++uid);cp.x=r1(cp.x+0.5);cp.y=r1(cp.y+0.5);arrOf(sel.kind).push(cp);sel={kind:sel.kind,id:cp.id};render();};",
  "pDel.onclick=function(){if(!sel)return;pushH();var a=arrOf(sel.kind);for(var i=0;i<a.length;i++){if(a[i].id===sel.id){a.splice(i,1);break;}}sel=null;render();};",
  "document.querySelectorAll('.tabs button').forEach(function(b){b.onclick=function(){document.querySelectorAll('.tabs button').forEach(function(x){x.classList.remove('on');});document.querySelectorAll('.pane').forEach(function(x){x.classList.remove('on');});b.classList.add('on');g('pane-'+b.dataset.p).classList.add('on');};});",
  "function getSv(){try{var raw=localStorage.getItem(SKEY);var a=raw?JSON.parse(raw):[];return Array.isArray(a)?a:[];}catch(e){return null;}}",
  "function setSv(a){try{localStorage.setItem(SKEY,JSON.stringify(a));return true;}catch(e){return false;}}",
  "function renderSv(){var a=getSv();if(a===null){sList.innerHTML='';msgEl.textContent='التخزين المحلي مقيد هنا، استخدم تصدير/استيراد JSON.';return;}if(!a.length){sList.innerHTML='<div class=mut>لا توجد مخططات محفوظة بعد.</div>';return;}sList.innerHTML='';a.forEach(function(it,idx){var row=document.createElement('div');row.className='svrow';var sp=document.createElement('span');sp.textContent=it.title;var l=document.createElement('button');l.textContent='تحميل';l.className='pri';l.onclick=function(){pushH();state={title:it.title||'مخطط',rooms:cl(it.rooms||[]),furn:cl(it.furn||[]),openings:cl(it.openings||[])};sel=null;render();msgEl.textContent='تم تحميل '+it.title;};var d=document.createElement('button');d.textContent='حذف';d.className='del';d.onclick=function(){var a2=getSv()||[];a2.splice(idx,1);setSv(a2);renderSv();};row.appendChild(sp);row.appendChild(l);row.appendChild(d);sList.appendChild(row);});}",
  "g('btn-save').onclick=function(){var a=getSv();if(a===null){msgEl.textContent='استخدم تصدير JSON للنسخ.';return;}var cp=cl(state);cp.title=sName.value.trim()||'مخطط محفوظ';a.unshift(cp);if(a.length>15)a=a.slice(0,15);if(setSv(a)){msgEl.textContent='تم الحفظ: '+cp.title;renderSv();}};",
  "g('btn-exp').onclick=function(){jBox.value=JSON.stringify(state);jBox.select();msgEl.textContent='تم توليد JSON أدناه — انسخه.';};",
  "g('btn-imp').onclick=function(){try{var o=JSON.parse(jBox.value);if(!o||!Array.isArray(o.rooms))throw new Error('bad');pushH();state={title:String(o.title||'مخطط مستورد'),rooms:o.rooms,furn:Array.isArray(o.furn)?o.furn:[],openings:Array.isArray(o.openings)?o.openings:[]};sel=null;render();msgEl.textContent='تم الاستيراد بنجاح.';}catch(e){msgEl.textContent='JSON غير صالح.';}};",
  "sName.value=state.title;render();renderSv();",
  "})()"
].join("");

export function buildEditorHtml(initialPlan) {
  const plan = initialPlan && Array.isArray(initialPlan.rooms) && initialPlan.rooms.length
    ? { title: initialPlan.title || "مخطط هندسي", rooms: initialPlan.rooms, furn: initialPlan.furn || [], openings: initialPlan.openings || [] }
    : DEFAULT_PLAN;
  const initJson = JSON.stringify(plan).replace(/</g, "\\u003c");
  const scriptCode = JS.replace("__INIT__", initJson);
  const body =
    "<div class=\"hdr\"><h1>🏗️ استوديو المخططات الهندسية</h1><span class=\"badge\">v2 · 0 توكنز</span></div>" +
    "<div class=\"toolbar\">" +
    "<select id=\"add-room\"><option value=\"صالة|5|4|#e0f2fe\">صالة 5×4</option><option value=\"غرفة نوم|4|3.5|#dcfce7\">غرفة نوم 4×3.5</option><option value=\"مجلس|5|4.5|#fce7f3\">مجلس 5×4.5</option><option value=\"مطبخ|3.5|3|#fef3c7\">مطبخ 3.5×3</option><option value=\"حمام|2.5|2|#ede9fe\">حمام 2.5×2</option><option value=\"ممر|4|1.5|#f1f5f9\">ممر 4×1.5</option></select>" +
    "<button id=\"btn-room\" class=\"pri\">+ غرفة</button>" +
    "<select id=\"add-furn\"><option value=\"bed|سرير|2|1.8\">🛏 سرير</option><option value=\"sofa|كنبة|2.4|0.95\">🛋 كنبة</option><option value=\"table|طاولة|1.8|1\">🍽 طاولة</option><option value=\"kitchen|مطبخ|2.8|0.65\">🍳 مطبخ</option><option value=\"bath|حوض|0.75|1.6\">🛁 حوض</option><option value=\"stair|درج|1.4|3\">🪜 درج</option><option value=\"wardrobe|دولاب|1.8|0.55\">🚪 دولاب</option></select>" +
    "<button id=\"btn-furn\">+ أثاث</button>" +
    "<select id=\"add-op\"><option value=\"door|0.9\">🚪 باب</option><option value=\"window|1.4\">🪟 نافذة</option></select>" +
    "<button id=\"btn-op\">+ فتحة</button>" +
    "<button id=\"btn-undo\">↩</button><button id=\"btn-redo\">↪</button>" +
    "<button id=\"btn-zi\">+</button><button id=\"btn-zo\">-</button><button id=\"btn-zr\">⟲</button>" +
    "<button id=\"btn-ruler\">📏 مسطرة</button><button id=\"btn-snap\">تثبيت 0.5م</button>" +
    "<button id=\"btn-lf\" class=\"on\">أثاث</button><button id=\"btn-ld\" class=\"on\">أبعاد</button><button id=\"btn-lo\" class=\"on\">فتحات</button>" +
    "<button id=\"btn-theme\">🌓</button><button id=\"btn-print\">🖨️</button></div>" +
    "<div class=\"stats\"><span id=\"sum\"></span><span id=\"r-out\" class=\"rout\"></span></div>" +
    "<div class=\"stage\"><svg id=\"cv\" xmlns=\"http://www.w3.org/2000/svg\"></svg></div>" +
    "<div id=\"sel-box\" class=\"card\" style=\"display:none;margin:8px\"><h3>تعديل العنصر المحدد (اسحب المربع الأخضر بالزاوية لتغيير الحجم)</h3>" +
    "<input id=\"p-name\" class=\"txt\" placeholder=\"الاسم\">" +
    "<label>عرض <input id=\"p-w\" class=\"num\" type=\"number\" step=\"0.25\" min=\"0.5\"></label>" +
    "<label>عمق <input id=\"p-d\" class=\"num\" type=\"number\" step=\"0.25\" min=\"0.5\"></label>" +
    "<input id=\"p-col\" type=\"color\" value=\"#e0f2fe\">" +
    "<button id=\"p-rot\">↻ 90°</button><button id=\"p-dup\">⎘ نسخ</button><button id=\"p-del\" class=\"del\">🗑 حذف</button></div>" +
    "<div class=\"tabs\"><button data-p=\"qty\" class=\"on\">📊 الكميات التلقائية</button><button data-p=\"save\">💾 الحفظ والنسخ</button></div>" +
    "<div id=\"pane-qty\" class=\"pane on\"><div class=\"card\"><h3>حسابات هندسية فورية (بدون AI)</h3><div id=\"q-grid\" class=\"qgrid\"></div></div></div>" +
    "<div id=\"pane-save\" class=\"pane\"><div class=\"card\"><h3>حفظ وتحميل المخططات محلياً</h3>" +
    "<input id=\"s-name\" class=\"txt\" placeholder=\"اسم المخطط\">" +
    "<button id=\"btn-save\" class=\"pri\">💾 حفظ</button><button id=\"btn-exp\">تصدير JSON</button><button id=\"btn-imp\">استيراد JSON</button>" +
    "<div id=\"msg\" class=\"mut\"></div><div id=\"s-list\" style=\"width:100%\"></div>" +
    "<textarea id=\"json-box\" class=\"jsonbox\" placeholder=\"JSON للتصدير أو الاستيراد\"></textarea></div></div>" +
    "<script>" + scriptCode + "</script>";
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>' + esc(plan.title) + "</title><style>" + CSS + "</style></head><body>" + body + "</body></html>";
}
    
