// worker/editor.js - محرر مخططات تفاعلي (النسخة الأولى) - يعمل محلياً بصفر توكنز

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const DEFAULT_PLAN = {
  title: "مخطط جديد",
  rooms: [
    { id: "r1", name: "صالة", x: 0, y: 0, w: 5, d: 4, color: "#e0f2fe" },
    { id: "r2", name: "مطبخ", x: 5, y: 0, w: 3.5, d: 3.5, color: "#fef3c7" },
    { id: "r3", name: "غرفة نوم 1", x: 0, y: 4, w: 4, d: 3.5, color: "#dcfce7" },
    { id: "r4", name: "غرفة نوم 2", x: 4, y: 4, w: 3.5, d: 3.5, color: "#dcfce7" },
    { id: "r5", name: "حمام", x: 7.5, y: 3.5, w: 2, d: 2.5, color: "#f3e8ff" }
  ],
  furn: [
    { id: "f1", label: "كنبة", x: 0.6, y: 0.8, w: 2.2, d: 0.9, rot: 0 },
    { id: "f2", label: "سرير", x: 0.5, y: 4.6, w: 2.0, d: 1.6, rot: 0 }
  ]
};

const EDITOR_CSS = [
  "*{box-sizing:border-box}",
  "body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;direction:rtl}",
  ".top{position:sticky;top:0;z-index:10;background:#fff;border-bottom:1px solid #e2e8f0;padding:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}",
  ".top button,.top select,.bar button,.bar input,.bar select{border:1px solid #cbd5e1;border-radius:10px;padding:6px 9px;background:#fff;color:#0f172a;font:600 12px inherit;font-family:inherit}",
  ".top button.on,.top button.pri,.bar button.pri{background:#0f766e;color:#fff;border-color:#0f766e}",
  ".top button.del,.bar button.del{color:#b91c1c;border-color:#fca5a5}",
  ".sum{background:#f0fdfa;border-bottom:1px solid #99f6e4;color:#0f766e;padding:6px 10px;font-size:12px;font-weight:700}",
  ".wrap{overflow:auto;background:#fff;border-bottom:1px solid #e2e8f0;touch-action:none}",
  "svg{display:block;width:100%;height:58vh;min-height:360px;background:#ffffff;touch-action:none;user-select:none}",
  ".bar{background:#fff;padding:8px;margin:8px;border:1px solid #e2e8f0;border-radius:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}",
  ".bar h4{margin:0;width:100%;font-size:13px;color:#0f766e}",
  ".bar label{font-size:12px;display:flex;align-items:center;gap:4px}",
  ".bar input.num{width:64px;text-align:center}",
  ".bar input.txt{flex:1;min-width:120px}",
  ".jsonbox{width:100%;min-height:60px;border:1px solid #cbd5e1;border-radius:8px;padding:6px;font:11px monospace;direction:ltr}",
  ".muted{font-size:12px;color:#64748b;width:100%}",
  "@media print{.top,.bar{display:none!important}svg{height:auto;min-height:0}}"
].join("");

const EDITOR_JS = [
  "(function(){",
  "var INIT=__INIT__;",
  "var S=44,snap=0.5,zoom=1,SKEY='chad_editor_v1';",
  "var state={title:INIT.title||'مخطط جديد',rooms:(INIT.rooms||[]).map(clone),furn:(INIT.furn||[]).map(clone)};",
  "var sel=null,drag=null,hist=[],fut=[],uid=100;",
  "var svg=document.getElementById('cv'),sumEl=document.getElementById('sum');",
  "var selBox=document.getElementById('sel-box'),msgEl=document.getElementById('msg');",
  "var pName=document.getElementById('p-name'),pW=document.getElementById('p-w'),pD=document.getElementById('p-d');",
  "var pCol=document.getElementById('p-col'),pRot=document.getElementById('p-rot'),pDel=document.getElementById('p-del');",
  "var jBox=document.getElementById('json-box'),sName=document.getElementById('s-name'),sList=document.getElementById('s-list');",
  "function clone(o){return JSON.parse(JSON.stringify(o));}",
  "function snapVal(v){return Math.round(v/snap)*snap;}",
  "function r1(v){return Math.round(v*10)/10;}",
  "function pushHist(){hist.push(clone(state));if(hist.length>30)hist.shift();fut=[];}",
  "function el(tag,attrs){var n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(var k in attrs){n.setAttribute(k,attrs[k]);}return n;}",
  "function getItem(kind,id){var arr=kind==='room'?state.rooms:state.furn;for(var i=0;i<arr.length;i++){if(arr[i].id===id)return arr[i];}return null;}",
  "function ptOf(ev){var p=svg.createSVGPoint();p.x=ev.clientX;p.y=ev.clientY;var c=svg.getScreenCTM();if(!c)return{x:0,y:0};var t=p.matrixTransform(c.inverse());return{x:t.x/S,y:t.y/S};}",
  "function updateViewBox(){var bw=14,bd=11;state.rooms.forEach(function(r){bw=Math.max(bw,r.x+r.w+2);bd=Math.max(bd,r.y+r.d+2);});var vw=bw*S/zoom,vh=bd*S/zoom;svg.setAttribute('viewBox',(-1*S)+' '+(-1*S)+' '+vw+' '+vh);}",
  "function calcSum(){var a=0,p=0;state.rooms.forEach(function(r){a+=r.w*r.d;p+=2*(r.w+r.d);});var tile=Math.ceil(a*1.1);var paint=Math.max(0,Math.round(p*3*0.88));sumEl.textContent='الغرف: '+state.rooms.length+' · المساحة: '+r1(a)+' م² · بلاط (+10%): '+tile+' م² · دهان تقريبي: '+paint+' م² · التثبيت: '+snap+' م';}",
  "function syncProps(){var item=sel?getItem(sel.kind,sel.id):null;if(!item){selBox.style.display='none';return;}selBox.style.display='flex';pName.value=sel.kind==='room'?item.name:item.label;pW.value=r1(item.w);pD.value=r1(item.d);pCol.style.display=sel.kind==='room'?'inline-flex':'none';pRot.style.display=sel.kind==='furn'?'inline-block':'none';if(sel.kind==='room')pCol.value=item.color||'#e0f2fe';}",
  "function render(){svg.innerHTML='';updateViewBox();var bw=18,bd=14;var defs=el('defs',{});var pat=el('pattern',{id:'grd',width:S*snap,height:S*snap,patternUnits:'userSpaceOnUse'});pat.appendChild(el('path',{d:'M '+(S*snap)+' 0 L 0 0 0 '+(S*snap),fill:'none',stroke:'#e2e8f0','stroke-width':1}));defs.appendChild(pat);var patM=el('pattern',{id:'grdm',width:S,height:S,patternUnits:'userSpaceOnUse'});patM.appendChild(el('rect',{width:S,height:S,fill:'url(#grd)'}));patM.appendChild(el('path',{d:'M '+S+' 0 L 0 0 0 '+S,fill:'none',stroke:'#cbd5e1','stroke-width':1.2}));defs.appendChild(patM);svg.appendChild(defs);svg.appendChild(el('rect',{x:-2*S,y:-2*S,width:(bw+4)*S,height:(bd+4)*S,fill:'url(#grdm)'}));",
  "state.rooms.forEach(function(r){var isSel=sel&&sel.kind==='room'&&sel.id===r.id;var g=el('g',{'data-kind':'room','data-id':r.id,style:'cursor:move'});g.appendChild(el('rect',{x:r.x*S,y:r.y*S,width:r.w*S,height:r.d*S,fill:r.color||'#e0f2fe',stroke:isSel?'#0f766e':'#334155','stroke-width':isSel?3:2}));var t1=el('text',{x:(r.x+r.w/2)*S,y:(r.y+r.d/2-0.1)*S,'text-anchor':'middle','font-size':13,'font-weight':'700',fill:'#0f172a'});t1.textContent=r.name;g.appendChild(t1);var t2=el('text',{x:(r.x+r.w/2)*S,y:(r.y+r.d/2+0.35)*S,'text-anchor':'middle','font-size':11,fill:'#334155'});t2.textContent=r1(r.w)+'×'+r1(r.d)+' م ('+r1(r.w*r.d)+' م²)';g.appendChild(t2);if(isSel){var h=el('rect',{x:(r.x+r.w)*S-9,y:(r.y+r.d)*S-9,width:18,height:18,rx:4,fill:'#0f766e',stroke:'#fff','stroke-width':2,'data-handle':'resize','data-kind':'room','data-id':r.id,style:'cursor:nwse-resize'});g.appendChild(h);}svg.appendChild(g);});",
  "state.furn.forEach(function(f){var isSel=sel&&sel.kind==='furn'&&sel.id===f.id;var fw=f.rot%180===0?f.w:f.d,fd=f.rot%180===0?f.d:f.w;var g=el('g',{'data-kind':'furn','data-id':f.id,style:'cursor:move'});g.appendChild(el('rect',{x:f.x*S,y:f.y*S,width:fw*S,height:fd*S,rx:5,fill:'#fde68a',stroke:isSel?'#dc2626':'#b45309','stroke-width':isSel?2.5:1.5}));var ft=el('text',{x:(f.x+fw/2)*S,y:(f.y+fd/2+0.1)*S,'text-anchor':'middle','font-size':11,'font-weight':'700',fill:'#78350f'});ft.textContent=f.label;g.appendChild(ft);svg.appendChild(g);});",
  "calcSum();syncProps();}",
  "svg.addEventListener('pointerdown',function(ev){var t=ev.target;var g=t.closest?t.closest('[data-id]'):null;if(!g){sel=null;render();return;}var kind=g.getAttribute('data-kind'),id=g.getAttribute('data-id');var item=getItem(kind,id);if(!item)return;sel={kind:kind,id:id};var pt=ptOf(ev);var isResize=t.getAttribute&&t.getAttribute('data-handle')==='resize';pushHist();drag={kind:kind,id:id,mode:isResize?'resize':'move',sx:pt.x,sy:pt.y,ox:item.x,oy:item.y,ow:item.w,od:item.d};if(svg.setPointerCapture)svg.setPointerCapture(ev.pointerId);render();});",
  "svg.addEventListener('pointermove',function(ev){if(!drag)return;var item=getItem(drag.kind,drag.id);if(!item)return;var pt=ptOf(ev);var dx=pt.x-drag.sx,dy=pt.y-drag.sy;if(drag.mode==='move'){item.x=Math.max(-1,snapVal(drag.ox+dx));item.y=Math.max(-1,snapVal(drag.oy+dy));}else{item.w=Math.max(1,snapVal(drag.ow+dx));item.d=Math.max(1,snapVal(drag.od+dy));}render();});",
  "function endDrag(){drag=null;}svg.addEventListener('pointerup',endDrag);svg.addEventListener('pointercancel',endDrag);",
  "document.getElementById('btn-room').onclick=function(){pushHist();var t=document.getElementById('add-room-type').value.split('|');var id='r'+(++uid);state.rooms.push({id:id,name:t[0],x:snapVal(0.5+(state.rooms.length%4)*0.5),y:snapVal(0.5+(state.rooms.length%3)*0.5),w:parseFloat(t[1]),d:parseFloat(t[2]),color:t[3]});sel={kind:'room',id:id};render();};",
  "document.getElementById('btn-furn').onclick=function(){pushHist();var t=document.getElementById('add-furn-type').value.split('|');var id='f'+(++uid);state.furn.push({id:id,label:t[0],x:1,y:1,w:parseFloat(t[1]),d:parseFloat(t[2]),rot:0});sel={kind:'furn',id:id};render();};",
  "document.getElementById('btn-undo').onclick=function(){if(!hist.length)return;fut.push(clone(state));state=hist.pop();sel=null;render();};",
  "document.getElementById('btn-redo').onclick=function(){if(!fut.length)return;hist.push(clone(state));state=fut.pop();sel=null;render();};",
  "document.getElementById('btn-zi').onclick=function(){zoom=Math.min(2.5,r1(zoom+0.2));updateViewBox();};",
  "document.getElementById('btn-zo').onclick=function(){zoom=Math.max(0.5,r1(zoom-0.2));updateViewBox();};",
  "document.getElementById('btn-zr').onclick=function(){zoom=1;updateViewBox();};",
  "document.getElementById('btn-snap').onclick=function(){snap=snap===0.5?0.25:0.5;render();};",
  "document.getElementById('btn-print').onclick=function(){window.print();};",
  "pName.oninput=function(){var it=sel?getItem(sel.kind,sel.id):null;if(!it)return;if(sel.kind==='room')it.name=pName.value;else it.label=pName.value;render();};",
  "pW.oninput=function(){var it=sel?getItem(sel.kind,sel.id):null;if(!it)return;it.w=Math.max(0.5,parseFloat(pW.value)||1);render();};",
  "pD.oninput=function(){var it=sel?getItem(sel.kind,sel.id):null;if(!it)return;it.d=Math.max(0.5,parseFloat(pD.value)||1);render();};",
  "pCol.oninput=function(){var it=sel?getItem(sel.kind,sel.id):null;if(!it||sel.kind!=='room')return;it.color=pCol.value;render();};",
  "pRot.onclick=function(){var it=sel?getItem(sel.kind,sel.id):null;if(!it||sel.kind!=='furn')return;pushHist();it.rot=(it.rot+90)%360;render();};",
  "pDel.onclick=function(){if(!sel)return;pushHist();var arr=sel.kind==='room'?state.rooms:state.furn;for(var i=0;i<arr.length;i++){if(arr[i].id===sel.id){arr.splice(i,1);break;}}sel=null;render();};",
  "function getSaved(){try{var raw=localStorage.getItem(SKEY);var a=raw?JSON.parse(raw):[];return Array.isArray(a)?a:[];}catch(e){return null;}}",
  "function setSaved(a){try{localStorage.setItem(SKEY,JSON.stringify(a));return true;}catch(e){return false;}}",
  "function renderSaved(){var a=getSaved();if(a===null){sList.innerHTML='';msgEl.textContent='التخزين المحلي غير متاح هنا، استخدم تصدير/استيراد JSON.';return;}if(!a.length){sList.innerHTML='<span class=muted>لا توجد مخططات محفوظة بعد.</span>';return;}sList.innerHTML='';a.forEach(function(it,idx){var b1=document.createElement('button');b1.textContent='تحميل: '+it.title;b1.onclick=function(){pushHist();state=clone(it);sel=null;render();msgEl.textContent='تم تحميل '+it.title;};var b2=document.createElement('button');b2.textContent='حذف';b2.className='del';b2.onclick=function(){var a2=getSaved()||[];a2.splice(idx,1);setSaved(a2);renderSaved();};sList.appendChild(b1);sList.appendChild(b2);});}",
  "document.getElementById('btn-save').onclick=function(){var a=getSaved();if(a===null){msgEl.textContent='استخدم تصدير JSON للنسخ.';return;}var cp=clone(state);cp.title=sName.value.trim()||'مخطط محفوظ';a.unshift(cp);if(a.length>15)a=a.slice(0,15);if(setSaved(a)){msgEl.textContent='تم الحفظ: '+cp.title;renderSaved();}};",
  "document.getElementById('btn-exp').onclick=function(){jBox.value=JSON.stringify(state);jBox.select();msgEl.textContent='تم توليد JSON أدناه — انسخه للاحتفاظ به.';};",
  "document.getElementById('btn-imp').onclick=function(){try{var o=JSON.parse(jBox.value);if(!o||!Array.isArray(o.rooms))throw new Error('bad');pushHist();state={title:String(o.title||'مخطط مستورد'),rooms:o.rooms,furn:Array.isArray(o.furn)?o.furn:[]};sel=null;render();msgEl.textContent='تم استيراد المخطط بنجاح.';}catch(e){msgEl.textContent='JSON غير صالح، تأكد من النسخ الكامل.';}};",
  "sName.value=state.title;render();renderSaved();",
  "})()"
].join("");

export function buildEditorHtml(initialPlan) {
  const plan = initialPlan && Array.isArray(initialPlan.rooms) && initialPlan.rooms.length
    ? initialPlan
    : DEFAULT_PLAN;
  const initJson = JSON.stringify(plan).replace(/</g, "\\u003c");
  const scriptCode = EDITOR_JS.replace("__INIT__", initJson);
  const body =
    "<div class=\"top\">" +
    "<select id=\"add-room-type\">" +
    "<option value=\"صالة|5|4|#e0f2fe\">صالة 5×4</option>" +
    "<option value=\"غرفة نوم|4|3.5|#dcfce7\">غرفة نوم 4×3.5</option>" +
    "<option value=\"مطبخ|3.5|3|#fef3c7\">مطبخ 3.5×3</option>" +
    "<option value=\"حمام|2|2.5|#f3e8ff\">حمام 2×2.5</option>" +
    "<option value=\"مجلس|5|4.5|#fce7f3\">مجلس 5×4.5</option>" +
    "<option value=\"ممر|4|1.5|#f1f5f9\">ممر 4×1.5</option>" +
    "</select><button id=\"btn-room\" class=\"pri\">+ غرفة</button>" +
    "<select id=\"add-furn-type\">" +
    "<option value=\"سرير|2|1.6\">سرير</option>" +
    "<option value=\"كنبة|2.2|0.9\">كنبة</option>" +
    "<option value=\"طاولة|1.6|1\">طاولة</option>" +
    "<option value=\"دولاب|1.8|0.6\">دولاب</option>" +
    "<option value=\"مغسلة|0.7|0.5\">مغسلة</option>" +
    "</select><button id=\"btn-furn\">+ أثاث</button>" +
    "<button id=\"btn-undo\">↩ تراجع</button><button id=\"btn-redo\">↪ إعادة</button>" +
    "<button id=\"btn-zi\">+</button><button id=\"btn-zo\">-</button><button id=\"btn-zr\">⟲</button>" +
    "<button id=\"btn-snap\">شبكة</button><button id=\"btn-print\">🖨️ طباعة</button></div>" +
    "<div id=\"sum\" class=\"sum\"></div>" +
    "<div class=\"wrap\"><svg id=\"cv\" xmlns=\"http://www.w3.org/2000/svg\"></svg></div>" +
    "<div id=\"sel-box\" class=\"bar\" style=\"display:none\"><h4>تعديل العنصر المحدد (اسحب المربع الأخضر بالزاوية لتغيير حجم الغرفة)</h4>" +
    "<input id=\"p-name\" class=\"txt\" placeholder=\"الاسم\">" +
    "<label>عرض <input id=\"p-w\" class=\"num\" type=\"number\" step=\"0.25\" min=\"0.5\"></label>" +
    "<label>عمق <input id=\"p-d\" class=\"num\" type=\"number\" step=\"0.25\" min=\"0.5\"></label>" +
    "<input id=\"p-col\" type=\"color\" value=\"#e0f2fe\">" +
    "<button id=\"p-rot\">↻ تدوير 90°</button><button id=\"p-del\" class=\"del\">🗑 حذف</button></div>" +
    "<div class=\"bar\"><h4>حفظ وتحميل المخططات محلياً (0 توكنز)</h4>" +
    "<input id=\"s-name\" class=\"txt\" placeholder=\"اسم المخطط\">" +
    "<button id=\"btn-save\" class=\"pri\">💾 حفظ</button>" +
    "<button id=\"btn-exp\">تصدير JSON</button><button id=\"btn-imp\">استيراد JSON</button>" +
    "<div id=\"msg\" class=\"muted\"></div><div id=\"s-list\" style=\"display:flex;flex-wrap:wrap;gap:6px\"></div>" +
    "<textarea id=\"json-box\" class=\"jsonbox\" placeholder=\"JSON للتصدير أو الاستيراد\"></textarea></div>" +
    "<script>" + scriptCode + "</script>";
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>' + esc(plan.title) + "</title><style>" + EDITOR_CSS + "</style></head><body>" + body + "</body></html>";
}
