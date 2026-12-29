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
const EDITOR_RE = /(محرر|باللمس|تحرير\s*مخطط|تعديل\s*يدوي|floor\s*plan\s*creator)/i;
const SUBJECT_RE = /(بيت|منزل|شقة|فيلا|دار|مبنى|عمارة|غرف|غرفة|house|villa|apartment|flat|bedroom)/i;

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
    const hx = r.x + r.w * 0.3;
    cv.rect(hx - 0.3, r.y + r.d - 0.55, 0.6, 0.4, cls);
    [[-0.12, -0.08], [0.12, -0.08], [-0.12, 0.08], [0.12, 0.08]].forEach(function (p) {
      cv.circle(hx + p[0], r.y + r.d - 0.35 + p[1], 0.07, cls);
    });
    r.hob = { x: hx, y: r.y + r.d - 0.35 };
    cv.rect(r.xe - 0.85, r.y + 0.1, 0.7, 0.7, cls);
    r.fridge = { x: r.xe - 0.5, y: r.y + 0.45 };
    r.labelY = r.y + r.d / 2 - 0.2;
  } else if (r.type === "office") {
    if (r.w >= 2.5) cv.rect(r.x + 0.2, r.y + 0.15, Math.min(1.6, r.w - 0.5), 0.7, cls);
  }
}

function drawFixture(cv, o) {
  const r = o.room;
  const Y = o.Y;
  o.items.forEach(function (it) {
    const y0 = Y(it.t0), y1 = Y(it.t1);
    const top = Math.min(y0, y1), h = Math.abs(y1 - y0);
    if (it.k === "wc") {
      const tk = o.side === "N" ? top : top + h - 0.2;
      cv.rect(it.x - 0.2, tk, 0.4, 0.2, "fix");
      const by = o.side === "N" ? top + 0.2 : top;
      cv.add('<ellipse cx="' + fx(it.x) + '" cy="' + fx(by + 0.25) + '" rx="' + fx(0.19) + '" ry="' + fx(0.25) + '" class="fix"/>');
    } else if (it.k === "basin" || it.k === "sink") {
      cv.rect(it.x - it.w / 2, top, it.w, h, "fix");
      cv.circle(it.x, top + h / 2, 0.08, "fix");
    } else if (it.k === "shower") {
      cv.rect(it.x - 0.45, top, 0.9, h, "fix");
      cv.line(it.x - 0.45, top, it.x + 0.45, top + h, "fix");
      cv.circle(it.x, top + h / 2, 0.06, "fix");
    } else if (it.k === "washer") {
      cv.rect(it.x - 0.3, top, 0.6, h, "fix");
      cv.circle(it.x, top + h / 2, 0.2, "fix");
    } else if (it.k === "ksink") {
      cv.rect(it.x - 0.45, top, 0.9, h, "fix");
      cv.rect(it.x - 0.38, top + 0.05, 0.34, h - 0.1, "fix");
      cv.rect(it.x + 0.04, top + 0.05, 0.34, h - 0.1, "fix");
    }
  });
}

function labelFor(cv, r, small) {
  let cx = r.labelX !== undefined ? r.labelX : r.x + r.w / 2;
  let cy = r.labelY !== undefined ? r.labelY : r.y + r.d / 2;
  if (small) {
    cx = r.x + r.w / 2;
    cy = r.band === "priv" ? r.y + r.d - 0.55 : r.y + 0.95;
  }
  if (isWet(r) && r.type !== "kitchen" && r.labelY === undefined) cy = r.y + r.d / 2 + (sideOf(r) === "N" ? 0.9 : -0.9);
  const free = r.labelX !== undefined ? (r.labelX - r.x) * 2 : r.w;
  const base = small ? 14 : 19;
  const fit = function (str) { return Math.max(11, Math.min(base, Math.floor(free * S * 0.9 / (Math.max(3, str.length) * 0.62)))); };
  let lines = [r.name];
  if (fit(r.name) < 15 && r.name.indexOf(" ") > 0 && r.name.length > 8) {
    const i = r.name.indexOf(" ", Math.floor(r.name.length / 2) - 2);
    const k = i > 0 ? i : r.name.indexOf(" ");
    lines = [r.name.slice(0, k), r.name.slice(k + 1)];
  }
  if (small) lines = [r.name];
  const fs = small ? Math.max(11, Math.min(13, fit(r.name))) : Math.min.apply(null, lines.map(fit));
  const lh = fs / S * 1.15;
  lines.forEach(function (ln, i) {
    cv.text(cx, cy - 0.05 - (lines.length - 1 - i) * lh, ln, small ? "rn small" : "rn", 'text-anchor="middle" style="font-size:' + fs + 'px"');
  });
  if (small) return;
  cv.text(cx, cy + 0.27, r1(r.areaReal) + " م²", "ra", 'text-anchor="middle"');
  cv.text(cx, cy + 0.55, r1(r.w) + "×" + r1(r.d), "rd ltr", 'text-anchor="middle"');
}

function baseDraw(cv, m, o) {
  const opt = o || {};
  const W = m.W, D = m.D;
  m.rooms.forEach(function (r) {
    cv.rect(r.x, r.y, r.w, r.d, isWet(r) && r.type !== "kitchen" ? "floor wetf" : "floor");
  });
  if (m.hc > 0) cv.rect(0, m.yCorr, W, m.hc, "floor corr");
  m.rooms.forEach(function (r) { cv.rect(r.x, r.y, r.w, r.d, "wall-in"); });
  if (m.hc > 0) cv.rect(0, m.yCorr, W, m.hc, "wall-in");
  cv.rect(0, 0, W, D, "wall-ex");
  m.doors.forEach(function (d) { doorSym(cv, d); });
  m.windows.forEach(function (w) { windowSym(cv, m, w); });
  if (opt.furn) m.rooms.forEach(function (r) { furniture(cv, m, r); });
  if (opt.fixtures) {
    m.rooms.forEach(function (r) {
      const o2 = wetItems(m, r);
      if (o2) drawFixture(cv, o2);
    });
  }
  m.rooms.forEach(function (r) { labelFor(cv, r, opt.small); });
  if (m.hc > 0) cv.text(W / 2, m.yCorr + m.hc / 2 + 0.07, "ممر", "ra", 'text-anchor="middle"');
}

function frame(cv, m, title, sub) {
  const W = m.W, D = m.D;
  cv.rect(-MG.l + 0.15, -MG.t + 0.15, W + MG.l + MG.r - 0.3, D + MG.t + MG.b - 0.3, "sheet");
  const ty = D + MG.b - 1.45;
  cv.rect(-MG.l + 0.15, ty, W + MG.l + MG.r - 0.3, 1.3, "tb");
  cv.text(W / 2 + 0.4, ty + 0.55, title, "tt", 'text-anchor="middle"');
  cv.text(W / 2 + 0.4, ty + 1.0, sub, "ts", 'text-anchor="middle"');
  const nx = W + 3.0, ny = -1.75;
  cv.path("M " + fx(nx) + " " + fx(ny - 0.5) + " L " + fx(nx + 0.2) + " " + fx(ny + 0.35) + " L " + fx(nx) + " " + fx(ny + 0.15) + " L " + fx(nx - 0.2) + " " + fx(ny + 0.35) + " Z", "north");
  cv.text(nx, ny - 0.62, "N", "dimt", 'text-anchor="middle"');
  const sx = W - 4.2, sy = D + MG.b - 1.9;
  cv.line(sx, sy, sx + 4, sy, "dim");
  for (let i = 0; i <= 4; i++) cv.line(sx + i, sy - 0.1, sx + i, sy + 0.1, "dim");
  cv.text(sx, sy + 0.38, "0", "dimt", 'text-anchor="middle"');
  cv.text(sx + 4, sy + 0.38, "4 م", "dimt", 'text-anchor="middle"');
}

export function sheetPlan(m) {
  const cv = new Cv();
  const W = m.W, D = m.D;
  baseDraw(cv, m, { furn: true, fixtures: true });
  dimH(cv, 0, W, -1.7, r1(W) + " م");
  const top = m.priv.slice();
  if (top.length > 1) top.forEach(function (r) { dimH(cv, r.x, r.xe, -0.9, r1(r.w)); });
  dimV(cv, 0, D, -1.0, r1(D) + " م");
  if (m.hc > 0) {
    dimV(cv, 0, m.hPriv, -1.8, r1(m.hPriv));
    dimV(cv, m.yPub, D, -1.8, r1(m.hPub));
  }
  const bot = m.pub.slice();
  if (bot.length > 1) bot.forEach(function (r) { dimH(cv, r.x, r.xe, D + 1.0, r1(r.w)); });
  cv.text(W / 2, D + 1.9, "الواجهة الأمامية (جنوباً)", "dimt", 'text-anchor="middle"');
  frame(cv, m, m.prog.title + " — المخطط المعماري (الطابق الأرضي)", "المساحة المبنية " + r1(W * D) + " م² · الأبعاد الداخلية تقريبية · المقياس تقريبي");
  return svgWrap(m, cv.o.join(""), "svg-plan");
}

// ===================== الكهرباء =====================
const CKT = [
  { id: "L1", name: "إنارة الجناح العام والممر", color: "#d97706", br: "10 A", cab: "1.5 مم²" },
  { id: "L2", name: "إنارة جناح النوم", color: "#f59e0b", br: "10 A", cab: "1.5 مم²" },
  { id: "P1", name: "قوابس الصالة والسفرة والممر", color: "#dc2626", br: "16 A", cab: "2.5 مم²" },
  { id: "P2", name: "قوابس غرف النوم والمكتب", color: "#ef4444", br: "16 A", cab: "2.5 مم²" },
  { id: "P3", name: "قوابس الحمامات والغسيل (RCD)", color: "#be123c", br: "16 A + RCD 30mA", cab: "2.5 مم²" },
  { id: "K1", name: "قوابس المطبخ والبراد", color: "#7c3aed", br: "20 A", cab: "4 مم²" },
  { id: "K2", name: "الطبّاخ/الفرن (دائرة مستقلة)", color: "#6d28d9", br: "32 A", cab: "6 مم²" },
  { id: "AC1", name: "مكيفات الجناح العام", color: "#0d9488", br: "20 A لكل مكيّف", cab: "4 مم²" },
  { id: "AC2", name: "مكيفات جناح النوم", color: "#14b8a6", br: "20 A لكل مكيّف", cab: "4 مم²" },
  { id: "WH", name: "سخانات المياه", color: "#475569", br: "20 A لكل سخان", cab: "4 مم²" }
];

function ringOf(r, inset) {
  return { x0: r.x + inset, y0: r.y + inset, x1: r.xe - inset, y1: r.y + r.d - inset };
}

function ringLen(g) {
  return 2 * ((g.x1 - g.x0) + (g.y1 - g.y0));
}

function ringPt(g, t) {
  const w = g.x1 - g.x0, h = g.y1 - g.y0, P = 2 * (w + h);
  let u = ((t % P) + P) % P;
  if (u <= w) return [g.x0 + u, g.y0];
  u -= w;
  if (u <= h) return [g.x1, g.y0 + u];
  u -= h;
  if (u <= w) return [g.x1 - u, g.y1];
  u -= w;
  return [g.x0, g.y1 - u];
}

function ringParam(g, x, y) {
  const w = g.x1 - g.x0, h = g.y1 - g.y0;
  const cx = clamp(x, g.x0, g.x1), cy = clamp(y, g.y0, g.y1);
  const dT = Math.abs(cy - g.y0), dB = Math.abs(cy - g.y1), dL = Math.abs(cx - g.x0), dR = Math.abs(cx - g.x1);
  const mn = Math.min(dT, dB, dL, dR);
  if (mn === dT) return cx - g.x0;
  if (mn === dR) return w + (cy - g.y0);
  if (mn === dB) return w + h + (g.x1 - cx);
  return 2 * w + h + (g.y1 - cy);
}

function ringWalk(g, t0, t1) {
  const w = g.x1 - g.x0, h = g.y1 - g.y0, P = 2 * (w + h);
  const corners = [0, w, w + h, 2 * w + h];
  const pts = [ringPt(g, t0)];
  let a = t0, b = t1;
  if (b < a) b += P;
  for (let k = Math.floor(a / P); k <= Math.floor(b / P) + 1; k++) {
    corners.forEach(function (c) {
      const tt = c + k * P;
      if (tt > a + 0.001 && tt < b - 0.001) pts.push(ringPt(g, tt));
    });
  }
  pts.push(ringPt(g, t1));
  return pts;
}

function doorSpanOnRing(r, g, d, margin) {
  if (!d) return null;
  const x1 = d.x - margin, x2 = d.x + d.w + margin;
  const a = ringParam(g, x1, d.y), b = ringParam(g, x2, d.y);
  return [Math.min(a, b), Math.max(a, b)];
}

export function elecModel(m) {
  const E = { lights: [], switches: [], outlets: [], acs: [], specials: [], db: { x: 0.33, y: m.trunkY }, byCkt: {}, rooms: {} };
  CKT.forEach(function (c) { E.byCkt[c.id] = []; });
  const W = m.W;
  const cnt = { master: 5, bedroom: 4, office: 4, living: 5, majlis: 5, dining: 2, kitchen: 5, bathroom: 1, wc: 0, laundry: 2, storage: 1 };
  const acTypes = { living: 1, majlis: 1, master: 1, bedroom: 1, office: 1 };
  m.rooms.forEach(function (r) {
    const wet = r.type === "bathroom" || r.type === "wc" || r.type === "laundry";
    const lc = r.band === "priv" ? "L2" : "L1";
    const sc = wet ? "P3" : (r.type === "kitchen" ? "K1" : (r.band === "priv" ? "P2" : "P1"));
    const ac = r.band === "priv" ? "AC2" : "AC1";
    const ent = r.door ? { x: r.door.x + r.door.w / 2, wallY: r.door.y, side: r.door.wall } : { x: r.x + r.w / 2, wallY: r.band === "priv" ? r.y + r.d : r.y, side: r.band === "priv" ? "S" : "N" };
    const info = { r: r, lc: lc, sc: sc, ac: ac, ent: ent, lights: [], outlets: [], sw: null, acp: null, special: [] };
    E.rooms[r.id] = info;
    let nx = Math.max(1, Math.round(r.w / 3.6)), ny = Math.max(1, Math.round(r.d / 3.6));
    if (wet) { nx = 1; ny = 1; }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const L = { x: r.x + (i + 0.5) * r.w / nx, y: r.y + (j + 0.5) * r.d / ny, room: r.id, ckt: lc };
      info.lights.push(L);
      E.lights.push(L);
    }
    const sy = ent.side === "S" ? r.y + r.d - 0.14 : r.y + 0.14;
    const swx = r.door ? Math.min(r.xe - 0.3, r.door.x + r.door.w + 0.22) : r.x + 0.4;
    info.sw = { x: swx, y: sy, room: r.id, ckt: lc };
    E.switches.push(info.sw);
    if (r.entry) {
      const s2 = { x: r.entry.x + r.entry.w + 0.22, y: D_(m) - 0.14, room: r.id, ckt: lc };
      E.switches.push(s2);
    }
    const k = cnt[r.type] === undefined ? 2 : cnt[r.type];
    if (k > 0) {
      const g = ringOf(r, 0.12);
      const P = ringLen(g);
      const spans = [];
      [r.door, r.entry].forEach(function (d) {
        const sp = doorSpanOnRing(r, g, d, 0.5);
        if (sp) spans.push(sp);
      });
      const cand = [];
      for (let t = 0.2; t < P; t += 0.4) {
        const bad = spans.some(function (sp) { return t >= sp[0] && t <= sp[1]; });
        if (!bad) cand.push(t);
      }
      const pick = Math.min(k, cand.length);
      for (let i = 0; i < pick; i++) {
        const t = cand[Math.floor((i + 0.5) * cand.length / pick)];
        const p = ringPt(g, t);
        const O = { x: p[0], y: p[1], room: r.id, ckt: sc, t: t };
        info.outlets.push(O);
        E.outlets.push(O);
      }
    }
    if (acTypes[r.type]) {
      const ay = r.band === "priv" ? r.y + 0.16 : r.y + r.d - 0.16;
      const ax = r.band === "priv" ? r.x + 0.5 : r.xe - 0.5;
      info.acp = { x: ax, y: ay, room: r.id, ckt: ac };
      E.acs.push(info.acp);
    }
    if (r.type === "kitchen") {
      const hob = r.hob || { x: r.x + r.w * 0.3, y: r.y + r.d - 0.35 };
      const fr = r.fridge || { x: r.xe - 0.5, y: r.y + 0.45 };
      info.special.push({ k: "K", x: hob.x, y: hob.y - 0.5, ckt: "K2", room: r.id });
      info.special.push({ k: "F", x: fr.x, y: fr.y + 0.5, ckt: "K1", room: r.id });
    }
    if (r.type === "bathroom") {
      const wh = { x: r.xe - 0.35, y: sideOf(r) === "N" ? r.y + 1.7 : r.y + r.d - 1.7 };
      info.special.push({ k: "WH", x: wh.x, y: wh.y, ckt: "WH", room: r.id });
    }
    if (r.type === "laundry") {
      info.special.push({ k: "WM", x: r.xe - 0.7, y: sideOf(r) === "N" ? r.y + 0.9 : r.y + r.d - 0.9, ckt: "P3", room: r.id });
    }
    info.special.forEach(function (sp) { E.specials.push(sp); });
  });
  if (m.hc > 0) {
    const n = Math.max(2, Math.round(m.W / 3));
    for (let i = 0; i < n; i++) {
      const L = { x: (i + 0.5) * m.W / n, y: m.yCorr + m.hc / 2, room: "corr", ckt: "L1" };
      E.lights.push(L);
      E.byCkt.L1.push(L);
    }
    for (let i = 0; i < 2; i++) {
      const O = { x: i === 0 ? m.W * 0.3 : m.W * 0.75, y: m.yCorr + 0.14, room: "corr", ckt: "P1" };
      E.outlets.push(O);
    }
  }
  return E;
}

function D_(m) {
  return m.D;
}

function circuitStats(m, E) {
  const stat = {};
  CKT.forEach(function (c) { stat[c.id] = { pts: 0 }; });
  E.lights.forEach(function (l) { stat[l.ckt].pts++; });
  E.outlets.forEach(function (o) { stat[o.ckt].pts++; });
  E.acs.forEach(function (a) { stat[a.ckt].pts++; });
  E.specials.forEach(function (sp) { stat[sp.ckt].pts++; });
  return stat;
}

function drawElecSymbols(cv, E) {
  E.lights.forEach(function (l) {
    cv.circle(l.x, l.y, 0.14, "lt");
    cv.line(l.x - 0.1, l.y - 0.1, l.x + 0.1, l.y + 0.1, "lt");
    cv.line(l.x - 0.1, l.y + 0.1, l.x + 0.1, l.y - 0.1, "lt");
  });
  E.switches.forEach(function (s) {
    cv.circle(s.x, s.y, 0.08, "sw");
    cv.line(s.x, s.y, s.x + 0.14, s.y - 0.14, "sw");
  });
  E.outlets.forEach(function (o) {
    cv.circle(o.x, o.y, 0.1, "ol");
    cv.line(o.x - 0.1, o.y, o.x + 0.1, o.y, "ol");
  });
  E.acs.forEach(function (a) {
    cv.rect(a.x - 0.3, a.y - 0.12, 0.6, 0.24, "acb");
    cv.text(a.x, a.y + 0.06, "AC", "sym", 'text-anchor="middle"');
  });
  E.specials.forEach(function (sp) {
    cv.rect(sp.x - 0.17, sp.y - 0.13, 0.34, 0.26, "spb");
    cv.text(sp.x, sp.y + 0.05, sp.k, "sym", 'text-anchor="middle"');
  });
  cv.rect(E.db.x - 0.21, E.db.y - 0.16, 0.42, 0.32, "dbb");
  cv.text(E.db.x, E.db.y + 0.06, "DB", "sym", 'text-anchor="middle"');
}

function routeCircuits(cv, m, E) {
  const order = CKT.map(function (c) { return c.id; });
  const used = {};
  const add = function (id, room) { (used[id] = used[id] || {})[room] = true; };
  Object.keys(E.rooms).forEach(function (rid) {
    const i = E.rooms[rid];
    if (i.lights.length) add(i.lc, rid);
    if (i.outlets.length) add(i.sc, rid);
    if (i.acp) add(i.ac, rid);
    i.special.forEach(function (sp) { add(sp.ckt, rid); });
  });
  const active = order.filter(function (id) { return used[id] || (id === "L1" && m.hc > 0) || (id === "P1" && m.hc > 0); });
  const lane = {};
  active.forEach(function (id, idx) { lane[id] = m.trunkY + (idx - (active.length - 1) / 2) * 0.085; });
  const color = {};
  CKT.forEach(function (c) { color[c.id] = c.color; });
  const dbx = E.db.x + 0.21;
  active.forEach(function (id, idx) {
    const ly = lane[id];
    const rooms = Object.keys(used[id] || {});
    let maxX = dbx;
    const st = 'stroke="' + color[id] + '"';
    rooms.forEach(function (rid, k) {
      const i = E.rooms[rid];
      const dx = i.ent.x + (idx - active.length / 2) * 0.03;
      maxX = Math.max(maxX, dx);
      const inY = i.ent.side === "S" ? i.r.y + i.r.d - 0.3 : i.r.y + 0.3;
      cv.poly([[dbx, ly], [dx, ly], [dx, inY]], "ckt", st);
      let P = [dx, inY];
      if (id === i.lc && i.lights.length) {
        let cur = P;
        i.lights.slice().sort(function (a, b) { return a.x - b.x || a.y - b.y; }).forEach(function (L) {
          cv.poly([cur, [cur[0], L.y], [L.x, L.y]], "ckt", st);
          cur = [L.x, L.y];
        });
        cv.poly([[i.sw.x, i.sw.y], [i.sw.x, i.lights[0].y], [i.lights[0].x, i.lights[0].y]], "ckt dash", st);
      }
      if (id === i.sc && i.outlets.length) {
        const g = ringOf(i.r, 0.3);
        const t0 = ringParam(g, P[0], P[1]);
        const items = i.outlets.map(function (o) { return { o: o, t: (ringParam(g, o.x, o.y) - t0 + ringLen(g)) % ringLen(g) }; }).sort(function (a, b) { return a.t - b.t; });
        const tEnd = (t0 + items[items.length - 1].t) % ringLen(g);
        cv.poly(ringWalk(g, t0, tEnd), "ckt", st);
        items.forEach(function (it) {
          const q = ringPt(g, (t0 + it.t) % ringLen(g));
          cv.line(q[0], q[1], it.o.x, it.o.y, "ckt", st);
        });
      }
      if (id === i.ac && i.acp) {
        cv.poly([P, [P[0], i.acp.y], [i.acp.x, i.acp.y]], "ckt", st);
      }
      i.special.forEach(function (sp) {
        if (sp.ckt === id) cv.poly([P, [P[0], sp.y], [sp.x, sp.y]], "ckt", st);
      });
    });
    cv.text(dbx + 0.08, ly - 0.02, id, "ckl", 'fill="' + color[id] + '"');
  });
}

export function sheetElec(m, E) {
  const cv = new Cv();
  const W = m.W, D = m.D;
  baseDraw(cv, m, { small: true });
  routeCircuits(cv, m, E);
  drawElecSymbols(cv, E);
  dimH(cv, 0, W, -1.2, r1(W) + " م");
  frame(cv, m, m.prog.title + " — مخطط الكهرباء", "إنارة · قوابس · مكيفات · لوحة التوزيع DB · الدوائر موضّحة بالألوان (انظر الجدول)");
  return svgWrap(m, cv.o.join(""), "svg-elec");
}

// ===================== المياه والصرف =====================
export function plumbModel(m) {
  const wet = [];
  m.rooms.forEach(function (r) {
    const o = wetItems(m, r);
    if (o) wet.push(o);
  });
  return wet;
}

export function sheetPlumb(m, wet) {
  const cv = new Cv();
  const W = m.W, D = m.D;
  baseDraw(cv, m, { small: true, fixtures: true });
  const yCold = m.trunkY - 0.12;
  const kit = wet.filter(function (o) { return o.room.type === "kitchen"; })[0] || wet[0];
  const kx = kit ? kit.pass : W / 2;
  const meter = { x: kx, y: D + 1.75 };
  const xs = wet.map(function (o) { return o.pass; });
  const xMin = Math.min.apply(null, xs.concat([kx])), xMax = Math.max.apply(null, xs.concat([kx]));
  cv.poly([[meter.x, meter.y], [kx, yCold]], "cold");
  cv.poly([[xMin, yCold], [xMax, yCold]], "cold");
  cv.rect(meter.x - 0.25, meter.y - 0.2, 0.5, 0.4, "mtr");
  cv.text(meter.x, meter.y + 0.06, "عداد", "sym", 'text-anchor="middle"');
  cv.text(meter.x + 0.45, meter.y + 0.08, "من شبكة المياه · أنبوب ⌀25 مم", "ckl", 'text-anchor="end" fill="#1d4ed8"');
  const stacksN = [], stacksS = [];
  wet.forEach(function (o) {
    const r = o.room, Y = o.Y;
    const dir = o.side === "N" ? 1 : -1;
    const manY = Y(o.manT);
    const px = o.pass;
    cv.poly([[px, yCold], [px, manY]], "cold");
    const cx = o.cold.map(function (c) { return c.x; }).concat([px]);
    if (r.type === "kitchen") {
      cv.poly([[px, manY], [Math.max.apply(null, cx), manY]], "cold");
    } else {
      cv.poly([[Math.min.apply(null, cx), manY], [Math.max.apply(null, cx), manY]], "cold");
    }
    o.cold.forEach(function (c) { cv.poly([[c.x, manY], [c.x, Y(c.t)]], "cold"); cv.circle(c.x, Y(c.t), 0.05, "pt cp"); });
    if (o.wh) {
      const whY = Y(o.wh.t);
      cv.rect(o.wh.x - 0.14, whY - 0.14, 0.28, 0.28, "whb");
      cv.text(o.wh.x, whY + 0.05, "WH", "sym", 'text-anchor="middle"');
      const hy = Y(1.32);
      const bx = o.hot[0].x, sx = o.hot[1].x;
      cv.poly([[o.wh.x, whY - dir * 0.14], [o.wh.x, hy], [bx, hy], [bx, Y(o.hot[0].t)]], "hot");
      cv.poly([[sx, hy], [sx, Y(o.hot[1].t)]], "hot");
      o.hot.forEach(function (h) { cv.circle(h.x, Y(h.t), 0.05, "pt hp"); });
    }
    const hy2 = Y(o.stack.t);
    const xsd = o.drain.map(function (d) { return d.x; }).concat([o.stack.x]);
    cv.poly([[Math.min.apply(null, xsd), hy2], [Math.max.apply(null, xsd), hy2]], "drn");
    o.drain.forEach(function (d) {
      if (Math.abs(Y(d.t) - hy2) > 0.01) cv.poly([[d.x, Y(d.t)], [d.x, hy2]], d.big ? "drn big" : "drn");
      cv.circle(d.x, Y(d.t), 0.05, "pt dp");
    });
    const ext = o.side === "N" ? -0.8 : D + 0.8;
    cv.poly([[o.stack.x, hy2], [o.stack.x, ext]], "drn big");
    cv.circle(o.stack.x, hy2, 0.11, "stk");
    cv.text(o.stack.x, hy2 + 0.04, "S", "sym", 'text-anchor="middle"');
    (o.side === "N" ? stacksN : stacksS).push(o.stack.x);
  });
  const xe = W + 1.8, yo = D / 2;
  const collect = function (xsList, y) {
    if (!xsList.length) return;
    const x0 = Math.min.apply(null, xsList);
    cv.poly([[x0, y], [xe, y]], "drn big");
    for (let x = x0 + 1.2; x < xe - 0.6; x += 2.4) cv.arrow(x, y, "E", "drnarr");
    cv.circle(xe, y, 0.26, "mh");
    cv.text(xe, y + 0.06, "MH", "sym", 'text-anchor="middle"');
    cv.poly([[xe, y], [xe, yo]], "drn big");
    cv.arrow(xe, (y + yo) / 2, y < yo ? "S" : "N", "drnarr");
  };
  collect(stacksN, -0.8);
  collect(stacksS, D + 0.8);
  cv.circle(xe, yo, 0.3, "mh");
  cv.text(xe, yo + 0.06, "MH", "sym", 'text-anchor="middle"');
  cv.poly([[xe + 0.3, yo], [W + 3.2, yo]], "drn big");
  cv.arrow(W + 3.0, yo, "E", "drnarr");
  ["إلى المجاري", "العامة أو", "الحفرة الفنية"].forEach(function (t, i) {
    cv.text(W + 2.85, yo + 0.5 + i * 0.28, t, "ckl", 'text-anchor="middle" fill="#92400e" style="font-size:11px"');
  });
  if (stacksN.length) cv.text(Math.min.apply(null, stacksN), -1.05, "ماسورة الصرف الرئيسية ⌀110 مم · ميل 1–2%", "ckl", 'fill="#92400e"');
  if (stacksS.length) cv.text(Math.min.apply(null, stacksS), D + 1.15, "صرف المطبخ ⌀75 مم · ميل 1–2%", "ckl", 'fill="#92400e"');
  frame(cv, m, m.prog.title + " — المياه العذبة والصرف الصحي", "أزرق: مياه باردة · أحمر متقطع: مياه ساخنة · بني: صرف صحي · S: عمود صرف · MH: غرفة تفتيش");
  return svgWrap(m, cv.o.join(""), "svg-plumb");
}

// ===================== الإحصاءات والصفحة =====================
export function computeStats(m, E, wet) {
  const st = circuitStats(m, E);
  const lights = E.lights.length;
  const sockets = E.outlets.length;
  const acs = E.acs.length;
  const wh = E.specials.filter(function (x) { return x.k === "WH"; }).length;
  const cooker = E.specials.filter(function (x) { return x.k === "K"; }).length;
  const wm = E.specials.filter(function (x) { return x.k === "WM"; }).length;
  const fr = E.specials.filter(function (x) { return x.k === "F"; }).length;
  const connected = lights * 0.02 + sockets * 0.2 + acs * 1.8 + wh * 1.5 + cooker * 3.5 + wm * 1.0 + fr * 0.3;
  const demand = Math.max(3, connected * 0.55);
  const amps = demand * 1000 / (230 * 0.9) * 1.25;
  const sizes = [32, 40, 50, 63, 80, 100];
  let main = null;
  for (let i = 0; i < sizes.length; i++) { if (sizes[i] >= amps) { main = sizes[i]; break; } }
  const occ = m.prog.occupants;
  const lpd = occ * 150;
  const tank = Math.max(1000, Math.ceil(lpd * 1.5 / 500) * 500);
  const wcCount = wet.reduce(function (s, o) { return s + o.items.filter(function (i) { return i.k === "wc"; }).length; }, 0);
  const septic = Math.max(2, Math.round(occ * 0.3 * 10) / 10);
  return { st: st, lights: lights, sockets: sockets, acs: acs, wh: wh, connected: connected, demand: demand, main: main, occ: occ, lpd: lpd, tank: tank, stacks: wet.length, wcCount: wcCount, septic: septic };
}

const CSS = "text{font-family:'Noto Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif}" +
  ".floor{fill:#f8fafc}.wetf{fill:#eef6ff}.corr{fill:#f1f5f9}.wall-in{fill:none;stroke:#334155;stroke-width:6}.wall-ex{fill:none;stroke:#111827;stroke-width:12}" +
  ".gap{fill:#fff}.thin{stroke:#334155;stroke-width:2}.leaf{stroke:#334155;stroke-width:2.5}.arc{fill:none;stroke:#64748b;stroke-width:1.5;stroke-dasharray:4 3}.win{stroke:#2563eb;stroke-width:1.5}" +
  ".furn{fill:none;stroke:#94a3b8;stroke-width:1.5}.fix{fill:#fff;stroke:#475569;stroke-width:1.5}" +
  ".rn{font-size:19px;font-weight:700;fill:#0f172a}.ra{font-size:15px;fill:#334155}.rd{font-size:13px;fill:#64748b}.rn.small{font-weight:700;fill:#334155;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}.ra.small{font-size:12px}.ltr{direction:ltr;unicode-bidi:embed}" +
  ".dim{stroke:#475569;stroke-width:1.2}.dimt{font-size:14px;fill:#334155}.sheet{fill:none;stroke:#0f172a;stroke-width:2}.tb{fill:#f1f5f9;stroke:#0f172a;stroke-width:1.5}.tt{font-size:22px;font-weight:700;fill:#0f172a}.ts{font-size:14px;fill:#475569}.north{fill:#0f172a}" +
  ".lt{fill:#fff7ed;stroke:#b45309;stroke-width:1.6}.sw{fill:#fff;stroke:#0f172a;stroke-width:1.6}.ol{fill:#fff;stroke:#b91c1c;stroke-width:1.6}.acb{fill:#ccfbf1;stroke:#0f766e;stroke-width:1.4}.spb{fill:#ede9fe;stroke:#6d28d9;stroke-width:1.4}.dbb{fill:#fee2e2;stroke:#991b1b;stroke-width:1.8}" +
  ".sym{font-size:11px;font-weight:700;fill:#0f172a}.ckt{fill:none;stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round;opacity:.95}.ckt.dash{stroke-dasharray:5 4;stroke-width:1.4}.ckl{font-size:12px;font-weight:700}" +
  ".cold{fill:none;stroke:#2563eb;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.hot{fill:none;stroke:#dc2626;stroke-width:2.6;stroke-dasharray:7 4;stroke-linecap:round}" +
  ".drn{fill:none;stroke:#92400e;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.drn.big{stroke-width:5.5}.drnarr{fill:#92400e}.mh{fill:#fff;stroke:#92400e;stroke-width:2.5}.stk{fill:#fef3c7;stroke:#92400e;stroke-width:2}" +
  ".mtr{fill:#dbeafe;stroke:#1d4ed8;stroke-width:2}.whb{fill:#fee2e2;stroke:#b91c1c;stroke-width:1.6}.pt{stroke-width:0}.cp{fill:#2563eb}.hp{fill:#dc2626}.dp{fill:#92400e}";

const PAGE_CSS = "*{box-sizing:border-box}body{margin:0;background:#eef2f6;font-family:'Noto Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif;color:#0f172a}" +
  ".tabs{position:sticky;top:0;z-index:5;display:flex;gap:6px;padding:8px;background:#075e54;overflow-x:auto}" +
  ".tabs button{flex:0 0 auto;border:0;border-radius:18px;padding:8px 14px;font:600 14px inherit;font-family:inherit;background:#0b7a6c;color:#d7f3ee}" +
  ".tabs button.on{background:#fff;color:#075e54}" +
  ".sec{display:none;padding:8px}.sec.on{display:block}.card{background:#fff;border-radius:12px;padding:10px;margin-bottom:10px;box-shadow:0 1px 3px rgba(0,0,0,.08)}" +
  ".box{overflow:auto;-webkit-overflow-scrolling:touch;background:#fff;border-radius:10px}.box svg{display:block;width:100%;min-width:760px;height:auto}" +
  "h3{margin:4px 0 8px;font-size:16px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border-bottom:1px solid #e5e7eb;padding:6px 4px;text-align:right}th{background:#f1f5f9}" +
  ".sw2{display:inline-block;width:12px;height:12px;border-radius:3px;margin-left:6px;vertical-align:middle}.warn{background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:8px;font-size:13px;margin-bottom:8px}" +
  "ul{margin:4px 0;padding-right:18px;font-size:13px;line-height:1.7}.muted{color:#64748b;font-size:12px}" +
  "@media print{.tabs{display:none}body{background:#fff}.sec{display:block!important;page-break-after:always;padding:0}.card{box-shadow:none}.box svg{min-width:0}@page{size:A4 landscape;margin:8mm}}";

function roomsTable(m) {
  let h = "<table><tr><th>الغرفة</th><th>الأبعاد (م)</th><th>المساحة (م²)</th></tr>";
  m.rooms.forEach(function (r) {
    h += "<tr><td>" + esc(r.name) + "</td><td class=ltr>" + r1(r.w) + " × " + r1(r.d) + "</td><td>" + r1(r.areaReal) + "</td></tr>";
  });
  if (m.hc > 0) h += "<tr><td>ممر</td><td class=ltr>" + r1(m.W) + " × " + r1(m.hc) + "</td><td>" + r1(m.W * m.hc) + "</td></tr>";
  h += "<tr><th>الإجمالي</th><th class=ltr>" + r1(m.W) + " × " + r1(m.D) + "</th><th>" + r1(m.W * m.D) + "</th></tr></table>";
  return h;
}

function circuitsTable(E, stats) {
  let h = "<table><tr><th>الدائرة</th><th>الوصف</th><th>النقاط</th><th>القاطع</th><th>الكبل</th></tr>";
  CKT.forEach(function (c) {
    const n = stats.st[c.id].pts;
    if (!n && c.id !== "L1") return;
    h += '<tr><td><span class="sw2" style="background:' + c.color + '"></span>' + c.id + "</td><td>" + esc(c.name) + "</td><td>" + n + "</td><td class=ltr>" + esc(c.br) + "</td><td>" + esc(c.cab) + "</td></tr>";
  });
  return h + "</table>";
}

  export function buildHtml(m, svgs, E, wet, stats) {
  const w = m.warnings.map(function (x) { return '<div class="warn">⚠️ ' + esc(x) + "</div>"; }).join("");
  const main = stats.main ? stats.main + " أمبير (أحادي الطور)" : "ثلاثي الطور (الحمل كبير)";
  const elecNotes =
    "<div class=card><h3>الدوائر الكهربائية</h3><div style='overflow:auto'>" + circuitsTable(E, stats) + "</div>" +
    "<ul><li>الحمل المركّب التقريبي: <b>" + r1(stats.connected) + " كيلوواط</b> · الحمل الأقصى المتوقع (بعد معامل تزامن 0.55): <b>" + r1(stats.demand) + " كيلوواط</b></li>" +
    "<li>القاطع الرئيسي المقترح: <b>" + main + "</b> مع قاطع تسرّب أرضي RCD 30mA للحمامات والمطبخ</li>" +
    "<li>كابل التغذية الرئيسي: 10–16 مم² نحاس حسب الطول، وتأريض للمبنى كاملاً</li>" +
    "<li>فصل دوائر الإنارة عن القوابس، ودائرة مستقلة لكل مكيّف ولكل سخان</li>" +
    "<li>أماكن القوابس تقريبية، وتُعدَّل بحسب توزيع الأثاث الفعلي</li></ul></div>";
  const plumbNotes =
    "<div class=card><h3>المياه العذبة (الحلوة)</h3><ul>" +
    "<li>عدد السكان المفترض: " + stats.occ + " · الاستهلاك التقديري ≈ <b>" + stats.lpd + " لتر/يوم</b> (150 لتر للفرد)</li>" +
    "<li>خزان علوي مقترح بسعة ≈ <b>" + stats.tank + " لتر</b> (يكفي نحو يوم ونصف)</li>" +
    "<li>أنابيب PPR: رئيسي ⌀25 مم، فروع الحمامات والمطبخ ⌀20 مم، ويُفضَّل صمام عزل لكل غرفة مبللة</li>" +
    "<li>الماء الساخن: سخان كهربائي (WH) في كل حمام، وتمديد ساخن معزول</li></ul></div>" +
    "<div class=card><h3>الصرف الصحي (المياه المستعملة)</h3><ul>" +
    "<li>عدد أعمدة الصرف: " + stats.stacks + " · مراحيض (WC): " + stats.wcCount + "</li>" +
    "<li>مواسير uPVC: المرحاض ⌀110 مم، المغاسل والدوش والمطبخ ⌀50–75 مم، والخط الرئيسي ⌀110 مم</li>" +
    "<li>الميل 1–2% باتجاه الخروج، وغرفة تفتيش عند كل تغيّر اتجاه وكل 10–15 م تقريباً</li>" +
    "<li>إن لم تتوفر شبكة عامة: حفرة فنية (سبتيك) بحجم لا يقل عن <b>" + stats.septic + " م³</b> مع بئر امتصاص</li>" +
    "<li>تهوية أعمدة الصرف فوق السطح، وسيفون (مصيدة مائية) لكل جهاز</li></ul></div>";
  const floorArea = r1(m.W * m.D);
  const tileArea = Math.ceil(m.W * m.D * 1.1);
  const wallH = 3.0;
  const extPerim = 2 * (m.W + m.D);
  const roomPerimSum = m.rooms.reduce(function (s, r) { return s + 2 * (r.w + r.d); }, 0);
  const doorCount = m.doors.filter(function (d) { return !d.opening; }).length;
  const winCount = m.windows.length;
  const doorArea = m.doors.reduce(function (s, d) { return s + (d.w || 0.9) * 2.1; }, 0);
  const winArea = m.windows.reduce(function (s, wn) {
    const span = wn.x2 !== undefined ? Math.abs(wn.x2 - wn.x1) : Math.abs(wn.y2 - wn.y1);
    return s + span * 1.2;
  }, 0);
  const grossWallPaint = roomPerimSum * wallH;
  const netPaintArea = Math.max(0, Math.round(grossWallPaint - (doorArea * 2 + winArea)));
  const plasterArea = Math.max(0, Math.round(grossWallPaint + extPerim * wallH - (doorArea * 2 + winArea * 2)));
  const estPartitionLen = Math.max(0, (roomPerimSum - extPerim) / 2);
  const estBlockArea = Math.max(0, (extPerim + estPartitionLen) * wallH - doorArea - winArea);
  const estBlocks = Math.ceil(estBlockArea * 12.5);
  const breakers = CKT.filter(function (c) { return stats.st[c.id] && stats.st[c.id].pts > 0; }).length;
  const avgRun = (m.W + m.D) * 0.6;
  const cableLight = Math.ceil(E.lights.length * 4.5 + avgRun * 2);
  const cableSocket = Math.ceil(E.outlets.length * 5 + avgRun * 2.5);
  const cableHeavy = Math.ceil((E.acs.length + E.specials.length) * (avgRun + 6));
  const coldPipe = Math.ceil(wet.length * 7 + m.W * 0.8);
  const hotPipe = Math.ceil(wet.filter(function (o) { return o.hot && o.hot.length > 0; }).length * 5);
  const drainPipe = Math.ceil(wet.length * 6 + m.W * 1.1);
  const roomData = JSON.stringify(m.rooms.map(function (r) { return { name: r.name, w: r1(r.w), d: r1(r.d) }; }));
  const titleJson = JSON.stringify(String(m.prog.title || "مخطط منزلي"));
  const optCard = "<details class=\"card opt-card\" style='margin-bottom:8px'><summary style='font-weight:700;cursor:pointer'>➕ عناصر اختيارية وطابقين (بدون AI)</summary>" +
    "<div class=opt-grid>" +
    "<label><input type=checkbox id=\"o-balc\"> شرفة (3.5×1.8 م)</label>" +
    "<label><input type=checkbox id=\"o-shaft\"> منور (2×2 م)</label>" +
    "<label><input type=checkbox id=\"o-park\"> موقف سيارة (3×5 م)</label>" +
    "<label><input type=checkbox id=\"o-setb\"> ارتدادات (1.5 م)</label>" +
    "<select id=\"o-floors\" aria-label=\"عدد الطوابق\"><option value=\"1\">طابق واحد</option><option value=\"2\">طابقين + درج</option></select>" +
    "</div><div id=\"opt-sum\" class=muted style='margin-top:6px;font-weight:700'></div></details>";
  const editCard = "<div class=card><h3>تعديل سريع لأبعاد الغرف (تحديث فوري بدون AI)</h3>" +
    "<div id=\"re-list\" style='display:flex;flex-direction:column;gap:6px'></div>" +
    "<div id=\"re-sum\" class=muted style='margin-top:8px;font-weight:700'></div></div>";
  const saveCard = "<div class=card><h3>حفظ وتحميل المخططات محلياً (JSON بدون AI)</h3>" +
    "<div class=sv-bar><input id=\"sv-name\" placeholder=\"اسم المخطط\">" +
    "<button type=button id=\"sv-save\">💾 حفظ</button>" +
    "<button type=button id=\"sv-exp\" class=secb>تصدير JSON</button>" +
    "<button type=button id=\"sv-imp\" class=secb>استيراد JSON</button></div>" +
    "<div id=\"sv-msg\" class=muted style='margin-bottom:6px'></div>" +
    "<div id=\"sv-list\"></div>" +
    "<textarea id=\"sv-json\" class=sv-json placeholder=\"يظهر JSON هنا عند التصدير أو الصقه هنا للاستيراد\"></textarea></div>";
  const qtyNotes =
    "<div class=card><h3>الأرضيات والجدران والفتحات (تقديري)</h3><ul>" +
    "<li>المساحة المبنية: <b>" + floorArea + " م²</b> · بلاط/سيراميك (+10% هدر): <b>" + tileArea + " م²</b></li>" +
    "<li>الدهان الداخلي (بعد خصم الأبواب والنوافذ، ارتفاع 3 م): <b>" + netPaintArea + " م²</b></li>" +
    "<li>اللياسة/الزريقة (داخلي + خارجي تقريبي): <b>" + plasterArea + " م²</b></li>" +
    "<li>الأبواب: <b>" + doorCount + "</b> · النوافذ: <b>" + winCount + "</b></li>" +
    "<li>تقدير البلوك (استرشادي، ~12.5 بلوكة/م²): <b>" + estBlocks + " بلوكة</b></li></ul></div>" +
    "<div class=card><h3>الكهرباء (كميات تقريبية)</h3><ul>" +
    "<li>القواطع الفرعية النشطة: <b>" + breakers + "</b> · القاطع الرئيسي: <b>" + main + "</b></li>" +
    "<li>نقاط الإنارة: <b>" + stats.lights + "</b> · المفاتيح: <b>" + E.switches.length + "</b> · القوابس (المآخذ): <b>" + stats.sockets + "</b> · المكيفات: <b>" + stats.acs + "</b></li>" +
    "<li>كابل إنارة (1.5 مم²): ≈ <b>" + cableLight + " م</b></li>" +
    "<li>كابل قوابس (2.5 مم²): ≈ <b>" + cableSocket + " م</b></li>" +
    "<li>كابل أحمال ثقيلة (4–6 مم²، مكيفات/سخانات/مطبخ): ≈ <b>" + cableHeavy + " م</b></li></ul></div>" +
    "<div class=card><h3>المياه والصرف (كميات تقريبية)</h3><ul>" +
    "<li>مواسير ماء بارد (PPR ⌀20–25 مم): ≈ <b>" + coldPipe + " م</b></li>" +
    "<li>مواسير ماء ساخن (PPR معزول): ≈ <b>" + hotPipe + " م</b></li>" +
    "<li>مواسير صرف صحي (uPVC ⌀50–110 مم): ≈ <b>" + drainPipe + " م</b></li>" +
    "<li>سعة خزان علوي مقترحة: ≈ <b>" + stats.tank + " لتر</b> (لـ " + stats.occ + " أشخاص)</li></ul></div>";
  const disclaimer = "<div class=warn>هذا تصميم أولي تقديري لأغراض التصور والتخطيط. لا يغني عن مخططات مهندس مرخّص، ويجب مطابقته لكود البناء المحلي واشتراطات البلدية قبل التنفيذ.</div>";
  const notes = "<div class=card><h3>جدول الغرف</h3>" + roomsTable(m) + "</div>" + elecNotes + plumbNotes + disclaimer;
  const tabs = [["plan", "🏠 المخطط"], ["elec", "⚡ الكهرباء"], ["plumb", "🚿 المياه والصرف"], ["qty", "📊 الكميات"], ["notes", "📝 الملاحظات"]];
  const scriptCode = "(function(){var rooms=__ROOM_DATA__;var mW=__MW__;var mD=__MD__;var pTitle=__TITLE__;var b=document.querySelectorAll('.tabs button');b.forEach(function(x){x.onclick=function(){b.forEach(function(y){y.classList.remove('on')});x.classList.add('on');document.querySelectorAll('.sec').forEach(function(s){s.classList.remove('on')});document.getElementById('s-'+x.dataset.t).classList.add('on');window.scrollTo(0,0)}});function tg(id,cls){var el=document.getElementById(id);if(!el)return;el.onclick=function(){el.classList.toggle('on');document.body.classList.toggle(cls)}}tg('t-furn','hide-furn');tg('t-dim','hide-dim');tg('t-lbl','hide-lbl');var pr=document.getElementById('t-print');if(pr)pr.onclick=function(){window.print()};var rm=false,p1=null,rb=document.getElementById('t-ruler'),ro=document.getElementById('r-out'),svg=document.getElementById('svg-plan');if(rb&&svg){rb.onclick=function(){rm=!rm;p1=null;rb.classList.toggle('on',rm);svg.querySelectorAll('.r-mark').forEach(function(n){n.remove()});ro.textContent=rm?'اضغط نقطتين على المخطط':''};svg.addEventListener('click',function(ev){if(!rm)return;var pt=svg.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;var ctm=svg.getScreenCTM();if(!ctm)return;var p=pt.matrixTransform(ctm.inverse());var ns='http://www.w3.org/2000/svg';var c=document.createElementNS(ns,'circle');c.setAttribute('cx',p.x);c.setAttribute('cy',p.y);c.setAttribute('r',6);c.setAttribute('fill','#dc2626');c.setAttribute('class','r-mark');svg.appendChild(c);if(!p1){p1=p;ro.textContent='اختر النقطة الثانية'}else{var ln=document.createElementNS(ns,'line');ln.setAttribute('x1',p1.x);ln.setAttribute('y1',p1.y);ln.setAttribute('x2',p.x);ln.setAttribute('y2',p.y);ln.setAttribute('stroke','#dc2626');ln.setAttribute('stroke-width',2.5);ln.setAttribute('stroke-dasharray','6 4');ln.setAttribute('class','r-mark');svg.appendChild(ln);var d=Math.hypot(p.x-p1.x,p.y-p1.y)/50;ro.textContent='المسافة ≈ '+(Math.round(d*100)/100)+' م';p1=null}});}var fl=document.getElementById('t-flip'),pb=document.getElementById('plan-box');if(fl&&pb){fl.onclick=function(){fl.classList.toggle('on');pb.classList.toggle('flipped')}}var ds=document.getElementById('t-dir'),dt=document.getElementById('dir-tip');var tips={S:'☀️ الواجهة جنوباً: إضاءة طبيعية ممتازة شتاءً، يُفضَّل كاسرات شمس أو بروزات للظل صيفاً.',N:'🌬️ الواجهة شمالاً: إضاءة هادئة ومستمرة بدون حرارة شمس مباشرة، ممتازة لغرف الجلوس والنوم.',E:'🌅 الواجهة شرقاً: شمس لطيفة صباحاً ومعتدلة بعد الظهر، مناسبة لغرف النوم والمطبخ.',W:'🌇 الواجهة غرباً: شمس قوية بعد الظهر صيفاً، يُنصح بتقليل مساحة النوافذ أو استخدام عزل حراري جيد.'};function applyDir(){if(!ds||!dt)return;dt.textContent=tips[ds.value]||tips.S;var n=document.querySelector('#svg-plan .north');if(n){var deg={S:0,N:180,E:90,W:270}[ds.value]||0;n.setAttribute('transform','rotate('+deg+' '+((mW+3.0)*50)+' '+(-1.75*50)+')')}}if(ds&&dt){ds.onchange=applyDir;}var optState={balc:false,shaft:false,park:false,setb:false,floors:1};var oBalc=document.getElementById('o-balc'),oShaft=document.getElementById('o-shaft'),oPark=document.getElementById('o-park'),oSetb=document.getElementById('o-setb'),oFlr=document.getElementById('o-floors'),oSum=document.getElementById('opt-sum');function syncOptsUi(){if(oBalc)oBalc.checked=!!optState.balc;if(oShaft)oShaft.checked=!!optState.shaft;if(oPark)oPark.checked=!!optState.park;if(oSetb)oSetb.checked=!!optState.setb;if(oFlr)oFlr.value=String(optState.floors===2?2:1);}function drawOptOv(){if(!svg)return;svg.querySelectorAll('.opt-ov').forEach(function(n){n.remove()});var ns='http://www.w3.org/2000/svg';var S=50;function addBox(x,y,w,h,label,col,bg){var g=document.createElementNS(ns,'g');g.setAttribute('class','opt-ov');var r=document.createElementNS(ns,'rect');r.setAttribute('x',x);r.setAttribute('y',y);r.setAttribute('width',w);r.setAttribute('height',h);r.setAttribute('fill',bg||'rgba(15,118,110,0.08)');r.setAttribute('stroke',col||'#0f766e');r.setAttribute('stroke-width',2);r.setAttribute('stroke-dasharray','7 4');g.appendChild(r);if(label){var t=document.createElementNS(ns,'text');t.setAttribute('x',x+w/2);t.setAttribute('y',y+h/2+4);t.setAttribute('text-anchor','middle');t.setAttribute('font-size','13');t.setAttribute('font-weight','700');t.setAttribute('fill',col||'#0f766e');t.textContent=label;g.appendChild(t)}svg.appendChild(g)}if(optState.setb){addBox(-1.5*S,-1.5*S,(mW+3)*S,(mD+3)*S,'','#d97706','none');var st=document.createElementNS(ns,'text');st.setAttribute('class','opt-ov');st.setAttribute('x',(mW*S)/2);st.setAttribute('y',-1.5*S-6);st.setAttribute('text-anchor','middle');st.setAttribute('font-size','12');st.setAttribute('font-weight','700');st.setAttribute('fill','#b45309');st.textContent='حدود الارتداد (1.5 م)';svg.appendChild(st)}if(optState.balc){addBox(0.5*S,mD*S,3.5*S,1.8*S,'شرفة 3.5×1.8 م','#0284c7','rgba(2,132,199,0.10)')}if(optState.shaft){addBox((mW/2-1)*S,(mD/2-1)*S,2*S,2*S,'منور 2×2 م','#64748b','rgba(148,163,184,0.22)')}if(optState.park){addBox(mW*S,0.5*S,3.0*S,5.0*S,'موقف 3×5 م','#475569','rgba(71,85,105,0.10)')}if(optState.floors===2){addBox((mW-3.0)*S,(mD-4.0)*S,3.0*S,4.0*S,'درج للطابق 2','#7c3aed','rgba(124,58,237,0.12)')}}function calcOptSum(){if(!oSum)return;var flr=optState.floors===2?2:1;var baseA=Math.round(mW*mD*10)/10;var extra=0;var notes=[];if(optState.balc){extra+=6.3;notes.push('شرفة +6.3 م²')}if(optState.shaft){notes.push('منور تهوية 4 م²')}if(optState.park){extra+=15;notes.push('موقف سيارة +15 م²')}if(flr===2){notes.push('درج ~12 م²/طابق')}var totalA=Math.round((baseA*flr+extra)*10)/10;var pW=Math.round((mW+(optState.setb?3:0)+(optState.park?3:0))*10)/10;var pD=Math.round((mD+(optState.setb?3:0)+(optState.balc?1.8:0))*10)/10;oSum.textContent='الطوابق: '+flr+' · إجمالي تقديري مع الإضافات: '+totalA+' م² · أرض مقترحة: '+pW+'×'+pD+' م'+(notes.length?' ('+notes.join('، ')+')':'');}function updateAllOpts(){optState.balc=!!(oBalc&&oBalc.checked);optState.shaft=!!(oShaft&&oShaft.checked);optState.park=!!(oPark&&oPark.checked);optState.setb=!!(oSetb&&oSetb.checked);optState.floors=(oFlr&&oFlr.value==='2')?2:1;drawOptOv();calcOptSum();calcRe();}[oBalc,oShaft,oPark,oSetb,oFlr].forEach(function(el){if(el)el.onchange=updateAllOpts});var rList=document.getElementById('re-list'),rSum=document.getElementById('re-sum');function calcRe(){if(!rSum)return;var flr=optState.floors===2?2:1;var a=0,p=0;rooms.forEach(function(r){var w=Math.max(0.5,parseFloat(r.w)||0),d=Math.max(0.5,parseFloat(r.d)||0);a+=w*d;p+=2*(w+d)});var totA=a*flr+(optState.balc?6.3:0);var totP=p*flr;var tile=Math.ceil(totA*1.1);var paint=Math.max(0,Math.round(totP*3*0.88));rSum.textContent='مجموع الغرف ('+flr+(flr===2?' طابقين':' طابق')+'): '+(Math.round(totA*10)/10)+' م² · بلاط (+10%): '+tile+' م² · دهان تقريبي: '+paint+' م²';}function renderRe(){if(!rList)return;rList.innerHTML='';rooms.forEach(function(r){var row=document.createElement('div');row.className='re-row';var ni=document.createElement('input');ni.className='rn-in';ni.value=r.name;ni.oninput=function(){r.name=ni.value};var wi=document.createElement('input');wi.className='rd-in';wi.type='number';wi.step='0.1';wi.min='0.5';wi.value=r.w;wi.oninput=function(){r.w=wi.value;calcRe()};var x=document.createElement('span');x.textContent='×';var di=document.createElement('input');di.className='rd-in';di.type='number';di.step='0.1';di.min='0.5';di.value=r.d;di.oninput=function(){r.d=di.value;calcRe()};row.appendChild(ni);row.appendChild(wi);row.appendChild(x);row.appendChild(di);rList.appendChild(row)});calcRe();}var SKEY='chad_arch_plans_v1',svName=document.getElementById('sv-name'),svBtn=document.getElementById('sv-save'),svList=document.getElementById('sv-list'),svMsg=document.getElementById('sv-msg'),svExp=document.getElementById('sv-exp'),svImp=document.getElementById('sv-imp'),svJson=document.getElementById('sv-json');if(svName)svName.value=pTitle||'مخطط منزلي';function getSaved(){try{var raw=localStorage.getItem(SKEY);var arr=raw?JSON.parse(raw):[];return Array.isArray(arr)?arr:[]}catch(e){return null}}function setSaved(arr){try{localStorage.setItem(SKEY,JSON.stringify(arr));return true}catch(e){return false}}function curSnap(){return {name:(svName&&svName.value.trim())||pTitle||'مخطط محفوظ',ts:new Date().toISOString().slice(0,16).replace('T',' '),rooms:rooms.map(function(r){return {name:r.name,w:parseFloat(r.w)||1,d:parseFloat(r.d)||1}}),dir:(ds&&ds.value)||'S',flipped:!!(pb&&pb.classList.contains('flipped')),opts:{balc:optState.balc,shaft:optState.shaft,park:optState.park,setb:optState.setb,floors:optState.floors}}; }function applySnap(s){if(!s)return;if(Array.isArray(s.rooms)&&s.rooms.length){rooms=s.rooms.map(function(r){return {name:String(r.name||'غرفة'),w:parseFloat(r.w)||1,d:parseFloat(r.d)||1}});renderRe();}if(s.opts){optState={balc:!!s.opts.balc,shaft:!!s.opts.shaft,park:!!s.opts.park,setb:!!s.opts.setb,floors:s.opts.floors===2?2:1};syncOptsUi();drawOptOv();calcOptSum();calcRe();}if(ds&&s.dir){ds.value=s.dir;applyDir();}if(fl&&pb){var f=!!s.flipped;fl.classList.toggle('on',f);pb.classList.toggle('flipped',f);}if(svName&&s.name)svName.value=s.name;if(svMsg)svMsg.textContent='تم تحميل: '+(s.name||'المخطط');}function renderSaved(){if(!svList)return;var arr=getSaved();if(arr===null){svList.innerHTML='';if(svMsg)svMsg.textContent='التخزين المحلي غير متاح في هذا المتصفح، استخدم تصدير/استيراد JSON.';return}if(!arr.length){svList.innerHTML='<div class=muted>لا توجد مخططات محفوظة بعد.</div>';return}svList.innerHTML='';arr.forEach(function(item,idx){var row=document.createElement('div');row.className='sv-row';var info=document.createElement('span');info.className='sv-info';info.textContent=item.name+' ('+(item.ts||'')+')';var lbtn=document.createElement('button');lbtn.type='button';lbtn.textContent='تحميل';lbtn.onclick=function(){applySnap(item)};var dbtn=document.createElement('button');dbtn.type='button';dbtn.textContent='حذف';dbtn.className='del';dbtn.onclick=function(){var a2=getSaved()||[];a2.splice(idx,1);setSaved(a2);renderSaved()};row.appendChild(info);row.appendChild(lbtn);row.appendChild(dbtn);svList.appendChild(row)});}if(svBtn)svBtn.onclick=function(){var arr=getSaved();if(arr===null){if(svMsg)svMsg.textContent='التخزين غير متاح؛ اضغط تصدير JSON للنسخ.';return}var snap=curSnap();arr.unshift(snap);if(arr.length>15)arr=arr.slice(0,15);if(setSaved(arr)){if(svMsg)svMsg.textContent='تم حفظ: '+snap.name;renderSaved()}};if(svExp)svExp.onclick=function(){if(!svJson)return;svJson.value=JSON.stringify(curSnap());svJson.select();if(svMsg)svMsg.textContent='تم توليد JSON أدناه — انسخه للاحتفاظ به.'};if(svImp)svImp.onclick=function(){if(!svJson)return;try{var obj=JSON.parse(svJson.value);if(!obj||typeof obj!=='object')throw new Error('bad');applySnap(obj);}catch(e){if(svMsg)svMsg.textContent='JSON غير صالح، تأكد من النسخ الكامل.'}};renderRe();calcOptSum();renderSaved();})()".replace("__ROOM_DATA__", roomData.replace(/</g, "\\u003c")).replace("__MW__", String(r1(m.W))).replace("__MD__", String(r1(m.D))).replace("__TITLE__", titleJson.replace(/</g, "\\u003c"));
  const body =
    '<div class="tabs">' + tabs.map(function (t, i) { return '<button data-t="' + t[0] + '"' + (i === 0 ? ' class="on"' : "") + ">" + t[1] + "</button>"; }).join("") + "</div>" +
    '<div class="sec on" id="s-plan">' + w +
    '<div class="tools"><button id="t-furn" class="on">🪑 الأثاث</button><button id="t-dim" class="on">📐 الأبعاد</button><button id="t-lbl" class="on">🏷️ الأسماء</button><button id="t-ruler">📏 مسطرة</button><button id="t-print">🖨️ طباعة</button><button id="t-flip">⇄ عكس التوزيع</button><select id="t-dir" aria-label="اتجاه الواجهة"><option value="S">واجهة: جنوب</option><option value="N">واجهة: شمال</option><option value="E">واجهة: شرق</option><option value="W">واجهة: غرب</option></select><span id="r-out" class="rout"></span></div>' +
    '<div id="dir-tip" class="tip">☀️ الواجهة جنوباً: إضاءة طبيعية ممتازة شتاءً، يُفضَّل كاسرات شمس أو بروزات للظل صيفاً.</div>' +
    optCard +
    '<div class="box" id="plan-box">' + svgs.plan + "</div></div>" +
    '<div class="sec" id="s-elec"><div class="box">' + svgs.elec + '</div><div class="card" style="margin-top:8px"><span class="muted">💡 إنارة ✕ · ⏻ مفتاح · ◯ قابس · AC مكيّف · K طبّاخ · F براد · WH سخان · DB لوحة التوزيع</span></div>' + elecNotes + "</div>" +
    '<div class="sec" id="s-plumb"><div class="box">' + svgs.plumb + '</div><div class="card" style="margin-top:8px"><span class="muted">أزرق: ماء بارد ⌀20–25 · أحمر متقطع: ماء ساخن · بني: صرف ⌀50–110 · S: عمود صرف · MH: غرفة تفتيش</span></div>' + plumbNotes + "</div>" +
    '<div class="sec" id="s-qty">' + editCard + saveCard + qtyNotes + disclaimer + "</div>" +
    '<div class="sec" id="s-notes">' + notes + "</div>" +
    "<script>" + scriptCode + "</script>";
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(m.prog.title) + "</title><style>" + PAGE_CSS + CSS + ".tools{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;align-items:center}.tools button{border:1px solid #cbd5e1;border-radius:16px;padding:6px 11px;background:#fff;color:#0f172a;font:600 13px inherit;font-family:inherit}.tools button.on{background:#0f766e;color:#fff;border-color:#0f766e}.rout{font-size:13px;font-weight:700;color:#b91c1c}body.hide-furn .furn{display:none}body.hide-dim .dim,body.hide-dim .dimt{display:none}body.hide-lbl .rn,body.hide-lbl .ra,body.hide-lbl .rd{display:none}.tools select{border:1px solid #cbd5e1;border-radius:16px;padding:6px 10px;background:#fff;color:#0f172a;font:600 13px inherit;font-family:inherit}.tip{font-size:12px;color:#0f766e;background:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;padding:6px 10px;margin-bottom:8px}.flipped svg{transform:scaleX(-1)}.flipped svg text{transform-box:fill-box;transform-origin:center;transform:scaleX(-1)}.re-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.re-row input{border:1px solid #cbd5e1;border-radius:8px;padding:5px 7px;font:13px inherit;font-family:inherit}.re-row .rn-in{flex:1;min-width:110px}.re-row .rd-in{width:62px;text-align:center}.opt-grid{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:6px}.opt-grid label{display:flex;align-items:center;gap:4px;font-size:13px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:5px 9px}.opt-grid select{border:1px solid #cbd5e1;border-radius:10px;padding:4px 8px;font:13px inherit;font-family:inherit}.sv-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}.sv-bar input{flex:1;min-width:140px;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font:13px inherit;font-family:inherit}.sv-bar button,.sv-row button{border:1px solid #0f766e;border-radius:10px;padding:5px 10px;background:#0f766e;color:#fff;font:600 12px inherit;font-family:inherit}.sv-bar button.secb{background:#fff;color:#0f766e}.sv-row{display:flex;gap:6px;align-items:center;padding:5px 0;border-bottom:1px solid #f1f5f9}.sv-info{flex:1;font-size:12px;color:#0f172a}.sv-row button.del{background:#fff;color:#b91c1c;border-color:#fca5a5}.sv-json{width:100%;min-height:64px;border:1px solid #cbd5e1;border-radius:8px;padding:6px;font:11px monospace;direction:ltr;margin-top:6px}@media print{.tools,.tip,details.opt-card{display:none!important}.r-mark{display:none!important}}" + "</style></head><body>" + body + "</body></html>";
  }
    

// ===================== الواجهة الرئيسية =====================
const PROG_SYS =
  "Extract a residential building brief from the user's request. Output ONLY valid JSON, no markdown: " +
  '{"title":"short Arabic title","plot":{"w":0,"d":0},"area":0,"floors":1,"occupants":0,"counts":{"bedrooms":0,"bathrooms":0,"wc":0,"majlis":0,"dining":0,"office":0,"laundry":0,"storage":0},' +
  '"rooms":[{"type":"living|majlis|dining|kitchen|master|bedroom|bathroom|wc|laundry|storage|office","area":0}]}. ' +
  "Dimensions are in meters, areas in square meters. Use 0 for anything the user did not state; never invent values. Understand Arabic numbers and words.";

function parseJson(t) {
  try {
    const s = String(t).indexOf("{"), e = String(t).lastIndexOf("}");
    return JSON.parse(String(t).slice(s, e + 1));
  } catch (x) {
    return null;
  }
}

export function buildFromProgram(prog) {
  const m = layout(prog);
  const E = elecModel(m);
  const wet = plumbModel(m);
  const stats = computeStats(m, E, wet);
  const svgs = { plan: sheetPlan(m), elec: sheetElec(m, E), plumb: sheetPlumb(m, wet) };
  return { m: m, E: E, wet: wet, stats: stats, svgs: svgs, html: buildHtml(m, svgs, E, wet, stats) };
}

function toEditorRooms(rooms) {
  const colors = { living: "#e0f2fe", majlis: "#fce7f3", dining: "#ffedd5", kitchen: "#fef3c7", master: "#bbf7d0", bedroom: "#dcfce7", bathroom: "#f3e8ff", wc: "#f3e8ff", laundry: "#e2e8f0", storage: "#f1f5f9", office: "#dbeafe" };
  return (rooms || []).map(function (r, i) {
    return { id: "r" + (i + 1), name: r.name || "غرفة", x: r1(r.x || 0), y: r1(r.y || 0), w: r1(r.w || 3), d: r1(r.d || 3), color: colors[r.type] || "#e0f2fe" };
  });
}

export async function handleArch(env, body, prompt) {
  const pStr = String(prompt || "");
  const wantEd = EDITOR_RE.test(pStr);
  if (wantEd && !SUBJECT_RE.test(pStr) && !/\d+/.test(pStr)) {
    return {
      success: true,
      task: "agent",
      agent: "ARCH_ENGINEER",
      provider: "local",
      content: "🛠️ تم فتح **المحرر التفاعلي للمخططات** (يعمل محلياً بصفر توكنز). اسحب الغرف أو غيّر حجمها من الزاوية الخضراء وأضف أثاثاً واحفظ مخططك.",
      plan: { title: "المحرر التفاعلي", html: buildEditorHtml(null) }
    };
  }
  let raw = null;
  let provider = "local";
  try {
    const r = await chatFailover(env, [
      { role: "system", content: PROG_SYS },
      { role: "user", content: String(prompt).slice(0, 1500) }
    ], { role: "reason", maxTokens: 900 });
    raw = parseJson(r.content);
    if (raw) provider = r.provider;
  } catch (e) {
    raw = null;
  }
  const prog = normalizeProgram(raw, prompt);
  const out = buildFromProgram(prog);
  const m = out.m, st = out.stats;
  const lines = [];
  lines.push("🏗️ **" + prog.title + "** — مخطط أولي جاهز (" + r1(m.W) + " × " + r1(m.D) + " م = " + r1(m.W * m.D) + " م²)");
  lines.push("");
  lines.push("**الغرف:** " + m.rooms.map(function (r) { return r.name + " (" + r1(r.areaReal) + " م²)"; }).join("، "));
  lines.push("");
  lines.push("- ⚡ كهرباء: " + st.lights + " نقطة إنارة، " + st.sockets + " قابس، " + st.acs + " مكيّف · قاطع رئيسي مقترح " + (st.main ? st.main + " A" : "ثلاثي الطور"));
  lines.push("- 🚿 مياه عذبة: استهلاك ≈ " + st.lpd + " لتر/يوم · خزان ≈ " + st.tank + " لتر");
  lines.push("- 🟤 صرف صحي: " + st.stacks + " عمود صرف · حفرة فنية ≥ " + st.septic + " م³ إن لم توجد شبكة");
  m.warnings.forEach(function (w) { lines.push("- ⚠️ " + w); });
  lines.push("");
  lines.push("اضغط التبويبات داخل المخطط للتنقل بين المعماري والكهرباء والمياه والصرف. وللتعديل اكتب مثلاً: «زد غرفة نوم» أو «اجعل الأبعاد 12×10».");
  lines.push("_تصميم أولي تقديري ولا يغني عن مهندس مرخّص._");
  return {
    success: true,
    task: "agent",
    agent: "ARCH_ENGINEER",
    provider: provider,
    content: lines.join("\n"),
    plan: { title: prog.title, html: wantEd ? buildEditorHtml({ title: prog.title, rooms: toEditorRooms(m.rooms), furn: [] }) : out.html }
        
  };
}

