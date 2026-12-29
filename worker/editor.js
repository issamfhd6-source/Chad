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
