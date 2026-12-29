// وكيل الهندسة: يحوّل الطلب إلى مخطط معماري + كهرباء + مياه عذبة + صرف صحي (SVG داخل صفحة HTML)
import { chatFailover } from "./providers.js";
import { buildEditorHtml } from "./editor.js";

export const ARCH_SYSTEM =
  "You are a senior civil/architectural engineer in the Levant region (houses, apartments, villas). " +
  "Answer in clear Arabic with practical, safe engineering guidance on architecture, structure basics, electrical wiring, " +
  "fresh water (المياه الحلوة/العذبة), and drainage/sewage (الصرف الصحي). Use metric units. " +
  "Give typical values (cable cross-sections, breaker ratings, pipe diameters, slopes) as general guidance and always remind that final designs must be approved by a licensed engineer and follow the local building code. " +
  "Never claim code compliance. Be concise and organized.";

const DRAW_RE = /(مخطط|مخططات|مسقط|ارسم|رسم|خريطة|floor\s*plan|house\s*plan|blueprint|layout|تصميم|وزّ?ع|توزيع|تمديد|صمّ?م)/i;
const SUBJECT_RE = /(بيت|منزل|شقة|فيلا|دار|مبنى|عمارة|غرف|غرفة|house|villa|apartment|flat|bedroom)/i;
const EDITOR_RE = /(محرر|باللمس|تحرير\s*مخطط|تعديل\s*يدوي|floor\s*plan\s*creator)/i;

export function wantsDrawing(prompt) {
  const p = String(prompt || "");
  if (EDITOR_RE.test(p)) return true;
  return DRAW_RE.test(p) && (SUBJECT_RE.test(p) || /\d+\s*[xX×*]\s*\d+/.test(p) || /(كهرباء|صرف|مياه|سباكة|plumbing|electrical)/i.test(p));
}

const T = {
  living: { ar: "صالة", area: 22, min: 3.6, band: "pub" },
  majlis: { ar: "مجلس", area: 20, min: 3.4, band: "pub" },
  dining: { ar: "سفرة", area: 12, min: 2.8, band: "pub" },
  kitchen: { ar: "مطبخ", area: 12, min: 2.6, band: "pub" },
  master: { ar: "غرفة نوم رئيسية", area: 18, min: 3.2, band: "priv" },
  bedroom: { ar: "غرفة نوم", area: 14, min: 2.9, band: "priv" },
  bathroom: { ar: "حمام", area: 6, min: 2.4, band: "priv" },
  wc: { ar: "مرحاض", area: 3.5, min: 1.5, band: "priv" },
  laundry: { ar: "غسيل", area: 5, min: 1.9, band: "priv" },
  storage: { ar: "مخزن", area: 4, min: 1.5, band: "priv" },
  office: { ar: "مكتب", area: 10, min: 2.5, band: "priv" }
};
const ALIASES = { living: "living", salon: "living", hall: "living", majlis: "majlis", guest: "majlis", dining: "dining", kitchen: "kitchen", master: "master", bedroom: "bedroom", bath: "bathroom", bathroom: "bathroom", toilet: "wc", wc: "wc", laundry: "laundry", utility: "laundry", store: "storage", storage: "storage", office: "office", study: "office" };

function num(v, d) {
  const n = parseFloat(v);
  return isFinite(n) ? n : d;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function r1(v) {
  return Math.round(v * 10) / 10;
}

function snap(v) {
  return Math.round(v * 20) / 20;
}

const AR_DIG = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "٫": ".", "،": "," };
function westernDigits(s) {
  return String(s).replace(/[٠-٩٫،]/g, function (c) { return AR_DIG[c]; });
}

const NUMW = [[/(غرفتين|غرفتان|غرفتي)\s*(نوم)?/g, "2 غرف نوم"], [/ثلاث(?:ة)?\s*غرف(?:ة)?(?:\s*نوم)?/g, "3 غرف نوم"], [/أربع(?:ة)?\s*غرف(?:ة)?(?:\s*نوم)?/g, "4 غرف نوم"], [/خمس(?:ة)?\s*غرف(?:ة)?(?:\s*نوم)?/g, "5 غرف نوم"], [/غرفة\s*نوم\s*واحدة|غرفة نوم(?!\s*\d)/g, "1 غرفة نوم"], [/حمامين|حمامان/g, "2 حمامات"], [/ثلاث(?:ة)?\s*حمامات/g, "3 حمامات"]];
function words2digits(s) {
  let t = s;
  NUMW.forEach(function (p) { t = t.replace(p[0], p[1]); });
  return t;
}

export function parseFallback(text) {
  const t = words2digits(westernDigits(text));
  const out = { counts: {}, plot: { w: 0, d: 0 }, area: 0, floors: 1 };
  const dm = /(\d+(?:\.\d+)?)\s*(?:m|م|متر)?\s*[xX×*]\s*(\d+(?:\.\d+)?)/.exec(t);
  if (dm) { out.plot.w = num(dm[1], 0); out.plot.d = num(dm[2], 0); }
  const am = /(\d{2,4}(?:\.\d+)?)\s*(?:م2|م²|م٢|متر\s*مربع|m2|sqm|متر)/i.exec(t);
  if (am) out.area = num(am[1], 0);
  const cnt = function (re) {
    const m = re.exec(t);
    return m ? parseInt(m[1], 10) : 0;
  };
  out.counts.bedrooms = cnt(/(\d+)\s*(?:غرف(?:ة)?\s*(?:نوم)?|bed)/i);
  out.counts.bathrooms = cnt(/(\d+)\s*(?:حمام|حمامات|bath)/i);
  out.counts.wc = cnt(/(\d+)\s*(?:مرحاض|wc|toilet)/i);
  if (/(مجلس|majlis)/i.test(t)) out.counts.majlis = 1;
  if (/(سفرة|dining)/i.test(t)) out.counts.dining = 1;
  if (/(مكتب|office)/i.test(t)) out.counts.office = 1;
  if (/(غسيل|laundry)/i.test(t)) out.counts.laundry = 1;
  if (/(مخزن|storage)/i.test(t)) out.counts.storage = 1;
  const f = /(?:طابقين|دورين|two\s*floors)/i.test(t) ? 2 : 1;
  out.floors = f;
  return out;
}

export function normalizeProgram(raw, text) {
  const fb = parseFallback(text);
  const r = raw && typeof raw === "object" ? raw : {};
  const warnings = [];
  const plot = r.plot || {};
  let W = num(plot.w, 0) || fb.plot.w;
  let D = num(plot.d, 0) || fb.plot.d;
  let area = num(r.area, 0) || fb.area;
  const counts = Object.assign({}, fb.counts, r.counts || {});
  Object.keys(counts).forEach(function (k) { counts[k] = Math.max(0, Math.round(num(counts[k], 0))); });

  const list = [];
  const push = function (type, name, a) {
    const def = T[type];
    list.push({ type: type, name: name || def.ar, area: a && a > 0 ? a : def.area });
  };
  const given = Array.isArray(r.rooms) ? r.rooms : [];
  const givenCount = {};
  given.forEach(function (g) {
    const type = ALIASES[String((g && g.type) || "").toLowerCase()] || null;
    if (!type) return;
    givenCount[type] = (givenCount[type] || 0) + 1;
  });

  const beds = counts.bedrooms || givenCount.bedroom + (givenCount.master || 0) || 3;
  const wantMaster = beds >= 2 || !!givenCount.master;
  const baths = counts.bathrooms || (givenCount.bathroom || (beds >= 3 ? 2 : 1));
  const wcs = counts.wc || givenCount.wc || (beds >= 4 ? 1 : 0);

  if (givenCount.majlis || counts.majlis) push("majlis");
  push("living");
  if (givenCount.dining || counts.dining || (area >= 150 || (W * D >= 150))) push("dining");
  push("kitchen");
  if (wantMaster) push("master");
  for (let i = 0; i < Math.max(0, beds - (wantMaster ? 1 : 0)); i++) {
    list.push({ type: "bedroom", name: "غرفة نوم " + (i + 2), area: T.bedroom.area });
  }
  for (let i = 0; i < baths; i++) push("bathroom", baths > 1 ? "حمام " + (i + 1) : "حمام");
  for (let i = 0; i < wcs; i++) push("wc");
  if (givenCount.office || counts.office) push("office");
  if (givenCount.laundry || counts.laundry || beds >= 4) push("laundry");
  if (givenCount.storage || counts.storage || area >= 160 || (W * D >= 160)) push("storage");

  given.forEach(function (g) {
    if (!g) return;
    const type = ALIASES[String(g.type || "").toLowerCase()];
    const a = num(g.area, 0);
    if (!type || !a) return;
    const hit = list.filter(function (x) { return x.type === type && !x.custom; })[0];
    if (hit) { hit.area = clamp(a, T[type].min * 1.5, 80); hit.custom = true; }
  });

  const sumA = list.reduce(function (s, x) { return s + x.area; }, 0);
  if (!(W > 0 && D > 0)) {
    if (area <= 0) area = Math.round(sumA * 1.12);
    W = Math.sqrt(area * 1.3);
    D = area / W;
  }
  if (W < D) {
    const t = W; W = D; D = t;
    warnings.push("تم تبديل الاتجاه ليكون الضلع الأطول أفقياً (الواجهة الأمامية جنوباً).");
  }
  const oW = W, oD = D;
  W = snap(clamp(W, 5, 40));
  D = snap(clamp(D, 5, 30));
  if (Math.abs(W - oW) > 0.06 || Math.abs(D - oD) > 0.06) warnings.push("تم تعديل الأبعاد إلى الحدود المدعومة (5-40 م × 5-30 م).");
  const total = W * D;
  const need = sumA * 0.72;
  if (total < need) warnings.push("المساحة ضيقة بالنسبة لعدد الغرف المطلوب، تم تصغير الغرف. يُفضَّل تقليل الغرف أو زيادة المساحة.");

  const bedsCount = list.filter(function (x) { return x.type === "bedroom" || x.type === "master"; }).length;
  const occupants = Math.max(2, Math.round(num(r.occupants, 0)) || bedsCount * 2);
  return {
    title: String(r.title || "").slice(0, 80) || "منزل سكني",
    W: W, D: D, rooms: list, warnings: warnings, occupants: occupants, floors: Math.max(fb.floors, Math.round(num(r.floors, 1)) || 1)
  };
}

function fitWidths(rooms, Wt) {
  const fixed = {};
  for (let it = 0; it < 8; it++) {
    const fixedSum = rooms.reduce(function (s, r, i) { return s + (fixed[i] ? r.min : 0); }, 0);
    const freeA = rooms.reduce(function (s, r, i) { return s + (fixed[i] ? 0 : r.area); }, 0);
    const rem = Wt - fixedSum;
    if (rem <= 0 || freeA <= 0) break;
    let again = false;
    rooms.forEach(function (r, i) {
      if (fixed[i]) { r.w = r.min; return; }
      r.w = rem * r.area / freeA;
      if (r.w < r.min) { fixed[i] = true; again = true; }
    });
    if (!again) break;
  }
  const tot = rooms.reduce(function (s, r) { return s + r.w; }, 0);
  if (Math.abs(tot - Wt) > 0.01) {
    const k = Wt / tot;
    rooms.forEach(function (r) { r.w = r.w * k; });
  }
  let x = 0;
  rooms.forEach(function (r, i) {
    r.x = snap(x);
    x += r.w;
    r.xe = i === rooms.length - 1 ? Wt : snap(x);
    r.w = r.xe - r.x;
  });
}

export function layout(prog) {
  const W = prog.W, D = prog.D;
  const rooms = prog.rooms.map(function (r) {
    return { type: r.type, name: r.name, area: r.area, min: T[r.type].min, band: T[r.type].band };
  });
  let pub = rooms.filter(function (r) { return r.band === "pub"; });
  let priv = rooms.filter(function (r) { return r.band === "priv"; });
  const order = { majlis: 0, living: 1, dining: 2, kitchen: 3 };
  pub.sort(function (a, b) { return order[a.type] - order[b.type]; });
  const bedsFirst = priv.filter(function (r) { return r.type === "master" || r.type === "bedroom" || r.type === "office"; });
  const wet = priv.filter(function (r) { return r.type === "bathroom" || r.type === "wc" || r.type === "laundry"; });
  const stor = priv.filter(function (r) { return r.type === "storage"; });
  const arr = [];
  const baths = wet.filter(function (r) { return r.type === "bathroom"; });
  const others = wet.filter(function (r) { return r.type !== "bathroom"; });
  if (bedsFirst.length) arr.push(bedsFirst[0]);
  if (baths.length && bedsFirst.length > 1) arr.push(baths.shift());
  bedsFirst.slice(1).forEach(function (r) { arr.push(r); });
  stor.forEach(function (r) { arr.push(r); });
  baths.forEach(function (r) { arr.push(r); });
  others.forEach(function (r) { arr.push(r); });
  priv = arr;

  const model0 = { warnings: prog.warnings.slice() };
  const cap = W * 0.97;
  const sumMin = function (b) { return b.reduce(function (t, r) { return t + r.min; }, 0); };
  if (sumMin(priv) > cap) {
    const f = Math.max(0.88, cap / sumMin(priv));
    priv.forEach(function (r) { r.min = r.min * f; });
  }
  const movable = ["storage", "laundry", "wc", "bathroom", "office"];
  for (let guard = 0; guard < 12 && sumMin(priv) > cap; guard++) {
    let victim = null;
    for (let k = 0; k < movable.length && !victim; k++) {
      for (let i = priv.length - 1; i >= 0; i--) {
        if (priv[i].type !== movable[k]) continue;
        if (movable[k] === "bathroom" && priv.filter(function (r) { return r.type === "bathroom"; }).length <= 1) continue;
        victim = priv[i];
        break;
      }
    }
    if (!victim) break;
    priv.splice(priv.indexOf(victim), 1);
    if (sumMin(pub) + victim.min > cap) {
      const din = pub.filter(function (r) { return r.type === "dining"; })[0];
      const liv = pub.filter(function (r) { return r.type === "living"; })[0];
      if (din && liv) {
        pub.splice(pub.indexOf(din), 1);
        liv.area += din.area;
        model0.warnings.push("دُمجت السفرة مع الصالة لتوفير مساحة للحمامات.");
      }
    }
    if (sumMin(pub) + victim.min <= cap) {
      victim.band = "pub";
      pub.push(victim);
      model0.warnings.push("نُقلت «" + victim.name + "» إلى الجناح العام (قرب المطبخ) لضيق عرض جناح النوم.");
    } else {
      model0.warnings.push("حُذفت «" + victim.name + "» لضيق المساحة.");
    }
  }
  if (sumMin(priv) > W) {
    const f2 = Math.max(0.72, W / sumMin(priv));
    priv.forEach(function (r) { r.min = r.min * f2; });
    if (W / sumMin(priv) < 1) model0.warnings.push("العرض لا يكفي لكل غرف جناح النوم، الغرف ضيقة جداً.");
  }
  for (let guard = 0; guard < 6 && sumMin(pub) > cap; guard++) {
    const dropOrder = ["storage", "laundry", "wc", "dining", "majlis"];
    let victim = null;
    for (let k = 0; k < dropOrder.length && !victim; k++) {
      for (let i = pub.length - 1; i >= 0; i--) { if (pub[i].type === dropOrder[k]) { victim = pub[i]; break; } }
    }
    if (!victim) break;
    pub.splice(pub.indexOf(victim), 1);
    model0.warnings.push("حُذفت «" + victim.name + "» لضيق عرض الجناح العام.");
  }
  if (sumMin(pub) > W) {
    const f3 = Math.max(0.72, W / sumMin(pub));
    pub.forEach(function (r) { r.min = r.min * f3; });
  }
  const order2 = { majlis: 0, living: 1, dining: 2, kitchen: 3, bathroom: 4, wc: 5, laundry: 6, storage: 7 };
  pub.sort(function (a, b) { return order2[a.type] - order2[b.type]; });
  const sumPub = pub.reduce(function (s, r) { return s + r.area; }, 0);
  const sumPriv = priv.reduce(function (s, r) { return s + r.area; }, 0);
  const twoBands = pub.length > 0 && priv.length > 0;
  const hc = twoBands && D >= 7.2 ? 1.2 : 0;
  let hPriv = 0, hPub = 0;
  if (!twoBands) {
    if (pub.length) hPub = D; else hPriv = D;
  } else {
    const usable = D - hc;
    hPriv = clamp(usable * sumPriv / (sumPriv + sumPub), 3.2, usable - 3.2);
    hPriv = snap(hPriv);
    hPub = snap(usable - hPriv);
  }
  const yCorr = hPriv;
  const yPub = hPriv + hc;
  if (priv.length) {
    fitWidths(priv, W);
    priv.forEach(function (r) { r.y = 0; r.d = hPriv; r.id = "p" + r.x; });
  }
  if (pub.length) {
    fitWidths(pub, W);
    pub.forEach(function (r) { r.y = snap(yPub); r.d = snap(D - yPub); r.id = "u" + r.x; });
  }
  const all = priv.concat(pub);
  all.forEach(function (r, i) { r.id = "r" + (i + 1); r.areaReal = r1(r.w * r.d); });
  const model = { W: W, D: D, hc: hc, hPriv: hPriv, hPub: hPub, yCorr: yCorr, yPub: yPub, rooms: all, priv: priv, pub: pub, prog: prog, warnings: model0.warnings.slice() };
  model.trunkY = hc > 0 ? yCorr + hc / 2 : (twoBands ? yCorr : D / 2);

  model.doors = [];
  model.windows = [];
  all.forEach(function (r) {
    const isPriv = r.band === "priv";
    let dw = 0.9;
    if (r.type === "bathroom") dw = 0.8;
    if (r.type === "wc") dw = 0.75;
    if (r.type === "storage") dw = 0.8;
    const lead = clamp(r.w * 0.12, 0.2, 0.45);
    if (isPriv) {
      r.door = { wall: "S", x: snap(r.x + lead), w: dw, y: r.y + r.d, hinge: "L" };
    } else if (r.type === "living") {
      r.door = { wall: "N", x: snap(r.x + lead), w: 1.4, y: r.y, opening: true };
      r.entry = { wall: "S", x: snap(r.x + 0.5), w: 1.0, y: D, hinge: "L" };
    } else {
      r.door = { wall: "N", x: snap(r.x + lead), w: dw, y: r.y, hinge: "L" };
    }
    if (!twoBands && !isPriv) r.door = null;
    model.doors.push(r.door);
    if (r.entry) model.doors.push(r.entry);
    r.door && (r.door.room = r.id);
    r.entry && (r.entry.room = r.id);
  });
  const bandEnds = function (band) {
    const l = band.filter(function (r) { return r.x === 0; })[0];
    const e = band.filter(function (r) { return r.xe === W; })[0];
    return { l: l, e: e };
  };
  [model.priv, model.pub].forEach(function (band) {
    if (!band.length) return;
    const ends = bandEnds(band);
    const side = function (r, wall) {
      if (!r || r.type === "bathroom" || r.type === "wc" || r.type === "storage" || r.type === "laundry") return;
      const ww = Math.min(1.6, r.d * 0.4);
      model.windows.push({ wall: wall, y1: snap(r.y + r.d / 2 - ww / 2), y2: snap(r.y + r.d / 2 + ww / 2), room: r.id });
    };
    side(ends.l, "W");
    side(ends.e, "E");
  });
  model.priv.forEach(function (r) {
    if (r.type === "storage") return;
    const ww = r.type === "bathroom" || r.type === "wc" || r.type === "laundry" ? 0.6 : clamp(r.w * 0.45, 0.9, 2.0);
    const c = r.x + r.w / 2;
    model.windows.push({ wall: "N", x1: snap(c - ww / 2), x2: snap(c + ww / 2), room: r.id });
  });
  model.pub.forEach(function (r) {
    let x1 = r.x + 0.4, x2 = r.xe - 0.4;
    if (r.entry) x1 = r.entry.x + r.entry.w + 0.4;
    const span = x2 - x1;
    if (span < 0.9) return;
    const wetPub = r.type === "bathroom" || r.type === "wc" || r.type === "laundry" || r.type === "storage";
    if (r.type === "storage") return;
    const ww = wetPub ? 0.6 : (r.type === "kitchen" ? Math.min(1.4, span * 0.8) : Math.min(2.4, span * 0.8));
    const c = (x1 + x2) / 2;
    model.windows.push({ wall: "S", x1: snap(c - ww / 2), x2: snap(c + ww / 2), room: r.id });
  });
  model.doors = model.doors.filter(Boolean);
  if (model0.warnings.some(function (w) { return w.indexOf("حُذفت") === 0; })) {
    const need = prog.rooms.reduce(function (t, r) { return t + r.area; }, 0);
    model0.warnings.push("لتضمين كل الغرف المطلوبة يُنصح بمساحة لا تقل عن " + Math.ceil(need * 1.15) + " م² أو بناء طابقين.");
    model.warnings = model0.warnings.slice();
  }
  const tiny = all.filter(function (r) { return r.w < r.min - 0.05 || r.areaReal < 2; });
  if (tiny.length) model.warnings.push("بعض الغرف أصغر من الحد الموصى به: " + tiny.map(function (r) { return r.name; }).join("، "));
  return model;
}
// ===================== الرسم =====================
const S = 50;
const MG = { l: 3.0, r: 3.8, t: 3.0, b: 4.4 };

function fx(n) {
  return Math.round(n * S * 10) / 10;
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function Cv() {
  this.o = [];
}
Cv.prototype.add = function (s) { this.o.push(s); };
Cv.prototype.line = function (x1, y1, x2, y2, cls, extra) {
  this.add('<line x1="' + fx(x1) + '" y1="' + fx(y1) + '" x2="' + fx(x2) + '" y2="' + fx(y2) + '" class="' + cls + '"' + (extra ? " " + extra : "") + "/>");
};
Cv.prototype.rect = function (x, y, w, h, cls, extra) {
  this.add('<rect x="' + fx(x) + '" y="' + fx(y) + '" width="' + fx(w) + '" height="' + fx(h) + '" class="' + cls + '"' + (extra ? " " + extra : "") + "/>");
};
Cv.prototype.circle = function (cx, cy, r, cls, extra) {
  this.add('<circle cx="' + fx(cx) + '" cy="' + fx(cy) + '" r="' + fx(r) + '" class="' + cls + '"' + (extra ? " " + extra : "") + "/>");
};
Cv.prototype.poly = function (pts, cls, extra) {
  if (pts.length < 2) return;
  this.add('<polyline points="' + pts.map(function (p) { return fx(p[0]) + "," + fx(p[1]); }).join(" ") + '" class="' + cls + '"' + (extra ? " " + extra : "") + "/>");
};
Cv.prototype.path = function (d, cls, extra) {
  this.add('<path d="' + d + '" class="' + cls + '"' + (extra ? " " + extra : "") + "/>");
};
Cv.prototype.text = function (x, y, str, cls, extra) {
  this.add('<text x="' + fx(x) + '" y="' + fx(y) + '" class="' + cls + '"' + (extra ? " " + extra : "") + ">" + esc(str) + "</text>");
};
Cv.prototype.arrow = function (x, y, dir, cls) {
  const a = 0.16;
  let pts;
  if (dir === "E") pts = [[x - a, y - a * 0.6], [x + a, y], [x - a, y + a * 0.6]];
  else if (dir === "W") pts = [[x + a, y - a * 0.6], [x - a, y], [x + a, y + a * 0.6]];
  else if (dir === "S") pts = [[x - a * 0.6, y - a], [x, y + a], [x + a * 0.6, y - a]];
  else pts = [[x - a * 0.6, y + a], [x, y - a], [x + a * 0.6, y + a]];
  this.add('<polygon points="' + pts.map(function (p) { return fx(p[0]) + "," + fx(p[1]); }).join(" ") + '" class="' + cls + '"/>');
};

function svgWrap(m, body, id) {
  const vx = -MG.l * S, vy = -MG.t * S;
  const vw = (m.W + MG.l + MG.r) * S, vh = (m.D + MG.t + MG.b) * S;
  return '<svg id="' + id + '" xmlns="http://www.w3.org/2000/svg" viewBox="' + vx + " " + vy + " " + vw + " " + vh + '" preserveAspectRatio="xMidYMid meet">' +
    '<rect x="' + vx + '" y="' + vy + '" width="' + vw + '" height="' + vh + '" fill="#ffffff"/>' + body + "</svg>";
}

function dimH(cv, x1, x2, y, label) {
  cv.line(x1, y, x2, y, "dim");
  cv.line(x1, y - 0.12, x1, y + 0.12, "dim");
  cv.line(x2, y - 0.12, x2, y + 0.12, "dim");
  cv.text((x1 + x2) / 2, y - 0.1, label, "dimt ltr", 'text-anchor="middle"');
}

function dimV(cv, y1, y2, x, label) {
  cv.line(x, y1, x, y2, "dim");
  cv.line(x - 0.12, y1, x + 0.12, y1, "dim");
  cv.line(x - 0.12, y2, x + 0.12, y2, "dim");
  cv.text(x - 0.1, (y1 + y2) / 2, label, "dimt", 'text-anchor="middle" transform="rotate(-90 ' + fx(x - 0.1) + " " + fx((y1 + y2) / 2) + ')"');
}

function doorSym(cv, d) {
  if (!d) return;
  cv.rect(d.x, d.y - 0.12, d.w, 0.24, "gap");
  if (d.opening) {
    cv.line(d.x, d.y - 0.14, d.x, d.y + 0.14, "thin");
    cv.line(d.x + d.w, d.y - 0.14, d.x + d.w, d.y + 0.14, "thin");
    return;
  }
  const inward = d.wall === "S" ? -1 : 1;
  const ey = d.y + inward * d.w;
  cv.line(d.x, d.y, d.x, ey, "leaf");
  const sweep = inward === -1 ? 0 : 1;
  cv.path("M " + fx(d.x + d.w) + " " + fx(d.y) + " A " + fx(d.w) + " " + fx(d.w) + " 0 0 " + sweep + " " + fx(d.x) + " " + fx(ey), "arc");
}

function windowSym(cv, m, w) {
  if (w.wall === "N" || w.wall === "S") {
    const y = w.wall === "N" ? 0 : m.D;
    cv.rect(w.x1, y - 0.13, w.x2 - w.x1, 0.26, "gap");
    [-0.09, 0, 0.09].forEach(function (o) { cv.line(w.x1, y + o, w.x2, y + o, "win"); });
  } else {
    const x = w.wall === "W" ? 0 : m.W;
    cv.rect(x - 0.13, w.y1, 0.26, w.y2 - w.y1, "gap");
    [-0.09, 0, 0.09].forEach(function (o) { cv.line(x + o, w.y1, x + o, w.y2, "win"); });
  }
}

function isWet(r) {
  return r.type === "bathroom" || r.type === "wc" || r.type === "laundry" || r.type === "kitchen";
}

function sideOf(r) {
  return r.band === "priv" ? "N" : "S";
}

function Yt(r, t) {
  return sideOf(r) === "N" ? r.y + t : r.y + r.d - t;
}

function wetItems(m, r) {
  const side = sideOf(r);
  const o = { room: r, side: side, items: [], cold: [], hot: [], drain: [], stack: null, manifold: null, hotLine: null, wh: null, pass: null };
  const Y = function (t) { return Yt(r, t); };
  const dr = r.door;
  o.pass = dr ? snap(dr.x + dr.w + 0.2) : r.x + r.w * 0.4;
  o.manT = 1.15;
  if (r.type === "bathroom") {
    const wcx = r.x + 0.5, shx = r.x + r.w - 0.5;
    const bx = (r.x + 0.7 + (r.x + r.w - 0.95)) / 2;
    o.items.push({ k: "wc", x: wcx, t0: 0.05, t1: 0.7, w: 0.4 });
    o.items.push({ k: "basin", x: bx, t0: 0.05, t1: 0.45, w: 0.5 });
    o.items.push({ k: "shower", x: shx, t0: 0.05, t1: 0.95, w: 0.9 });
    o.cold = [{ x: wcx, t: 0.7 }, { x: bx - 0.1, t: 0.45 }, { x: shx - 0.12, t: 0.95 }];
    o.hot = [{ x: bx + 0.1, t: 0.45 }, { x: shx + 0.12, t: 0.95 }];
    o.drain = [{ x: wcx, t: 0.5, big: true }, { x: bx, t: 0.25 }, { x: shx, t: 0.5 }];
    o.stack = { x: r.x + 0.2, t: 0.25 };
    o.wh = { x: r.x + r.w - 0.35, t: 1.7 };
  } else if (r.type === "wc") {
    const wcx = r.x + 0.45, bx = r.x + 1.05;
    o.items.push({ k: "wc", x: wcx, t0: 0.05, t1: 0.7, w: 0.4 });
    o.items.push({ k: "basin", x: bx, t0: 0.05, t1: 0.4, w: 0.35 });
    o.cold = [{ x: wcx, t: 0.7 }, { x: bx, t: 0.4 }];
    o.drain = [{ x: wcx, t: 0.5, big: true }, { x: bx, t: 0.25 }];
    o.stack = { x: r.x + r.w - 0.18, t: 0.25 };
  } else if (r.type === "laundry") {
    const wx = r.x + r.w - 0.7, sx = r.x + 0.55;
    o.items.push({ k: "washer", x: wx, t0: 0.05, t1: 0.65, w: 0.6 });
    o.items.push({ k: "sink", x: sx, t0: 0.05, t1: 0.45, w: 0.5 });
    o.cold = [{ x: wx, t: 0.65 }, { x: sx, t: 0.45 }];
    o.drain = [{ x: wx, t: 0.35 }, { x: sx, t: 0.25 }];
    o.stack = { x: r.x + 0.2, t: 0.25 };
  } else if (r.type === "kitchen") {
    const sx = r.x + r.w * 0.68;
    o.items.push({ k: "ksink", x: sx, t0: 0.05, t1: 0.55, w: 0.9 });
    o.cold = [{ x: sx, t: 0.55 }];
    o.drain = [{ x: sx, t: 0.3 }];
    o.stack = { x: sx, t: 0.3 };
    o.manT = 0.9;
  } else {
    return null;
  }
  o.Y = Y;
  return o;
}

function furniture(cv, m, r) {
  const W = m.W;
  const cls = "furn";
  if (r.type === "master" || r.type === "bedroom") {
    if (r.w >= 3.1) {
      const bw = r.type === "master" ? 1.8 : 1.5, bl = 2.0;
      const bx = r.xe - bl - 0.12, by = r.y + r.d / 2 - bw / 2;
      cv.rect(bx, by, bl, bw, cls);
      cv.rect(bx + bl - 0.4, by + 0.1, 0.3, bw / 2 - 0.15, cls);
      cv.rect(bx + bl - 0.4, by + bw / 2 + 0.05, 0.3, bw / 2 - 0.15, cls);
      cv.rect(bx + bl - 0.5, by - 0.42, 0.42, 0.38, cls);
      cv.rect(bx + bl - 0.5, by + bw + 0.04, 0.42, 0.38, cls);
      r.labelX = r.x + (r.w - bl - 0.15) / 2;
    }
  } else if (r.type === "living" || r.type === "majlis") {
    if (r.w >= 4.2 && r.d >= 3.2) {
      const sx = r.xe - 1.0;
      const sh = Math.min(2.6, r.d - 1.6);
      cv.rect(sx, r.y + (r.d - sh) / 2, 0.85, sh, cls);
      cv.rect(sx + 0.05, r.y + (r.d - sh) / 2 + 0.05, 0.25, sh - 0.1, cls);
      cv.rect(sx - 1.0, r.y + r.d / 2 - 0.4, 0.6, 0.8, cls);
      r.labelX = r.x + (r.w - 1.3) / 2;
    }
  } else if (r.type === "dining") {
    if (r.w >= 2.8) {
      const tx = r.x + r.w / 2, ty = r.y + r.d / 2;
      cv.rect(tx - 0.8, ty - 0.45, 1.6, 0.9, cls);
      [-0.5, 0, 0.5].forEach(function (o) {
        cv.circle(tx + o, ty - 0.65, 0.17, cls);
        cv.circle(tx + o, ty + 0.65, 0.17, cls);
      });
      r.labelY = r.y + r.d - 0.85;
    }
  } else if (r.type === "kitchen") {
    cv.rect(r.x + 0.1, r.y + r.d - 0.6, r.w - 0.2, 0.5, cls);

    
