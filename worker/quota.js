// Per-provider daily & monthly usage tracker for CHAD A.V.S
const MEM = { day: "", month: "", providers: {}, lastError: "" };

const PROVIDER_META = {
  gemini: { label: "Gemini", note: "حسب حصة مشروع AI Studio (تُصفّر يومياً)" },
  github: { label: "GitHub Models", note: "حصة يومية مجانية حسب الموديل" },
  groq: { label: "Groq", note: "حد طلبات/توكنز يومي مجاني" },
  cerebras: { label: "Cerebras", note: "حصة مجانية يومية" },
  mistral: { label: "Mistral", note: "حصة مجانية حسب الخطة" },
  openrouter: { label: "OpenRouter", note: "50 طلب/يوم للموديلات المجانية (20/دقيقة)", dailyRef: 50 },
  hf: { label: "HuggingFace", note: "حصة شهرية محدودة" },
  cf: { label: "Cloudflare AI", note: "حصة neurons يومية مجانية" },
  pollinations: { label: "Pollinations", note: "مجاني بحد سرعة متغير" }
};

function todayKeys() {
  const now = new Date();
  const iso = now.toISOString();
  return { day: iso.slice(0, 10), month: iso.slice(0, 7) };
}

function normProvider(providerId) {
  const s = String(providerId || "unknown").split(":")[0].toLowerCase().trim();
  return s || "unknown";
}

export function estimateTokens(text) {
  const len = String(text || "").length;
  return Math.max(1, Math.ceil(len / 3.8));
}

async function loadState(env) {
  const k = todayKeys();
  let st = null;
  if (env && env.CHAD_KV && typeof env.CHAD_KV.get === "function") {
    try {
      const raw = await env.CHAD_KV.get("quota_state_v1");
      if (raw) st = JSON.parse(raw);
    } catch (e) { MEM.lastError = "KV read: " + String(e && e.message ? e.message : e); }
  }
  if (!st || typeof st !== "object") st = { day: MEM.day, month: MEM.month, providers: Object.assign({}, MEM.providers) };
  if (!st.providers || typeof st.providers !== "object") st.providers = {};
  if (st.month !== k.month) {
    Object.keys(st.providers).forEach(function (p) {
      st.providers[p].monthReqs = 0;
      st.providers[p].monthTokens = 0;
    });
    st.month = k.month;
  }
  if (st.day !== k.day) {
    Object.keys(st.providers).forEach(function (p) {
      st.providers[p].dayReqs = 0;
      st.providers[p].dayTokens = 0;
    });
    st.day = k.day;
  }
  return st;
}

async function saveState(env, st) {
  MEM.day = st.day;
  MEM.month = st.month;
  MEM.providers = st.providers;
  if (env && env.CHAD_KV && typeof env.CHAD_KV.put === "function") {
    try {
      await env.CHAD_KV.put("quota_state_v1", JSON.stringify(st));
      MEM.lastError = "";
    } catch (e) { MEM.lastError = "KV write: " + String(e && e.message ? e.message : e); }
  }
}

export async function recordUsage(env, providerId, inChars, outChars) {
  try {
    const p = normProvider(providerId);
    const st = await loadState(env);
    if (!st.providers[p]) {
      st.providers[p] = { dayReqs: 0, dayTokens: 0, monthReqs: 0, monthTokens: 0, lastAt: "" };
    }
    const toks = estimateTokens("x".repeat(Math.max(0, inChars || 0))) + estimateTokens("x".repeat(Math.max(0, outChars || 0)));
    st.providers[p].dayReqs += 1;
    st.providers[p].dayTokens += toks;
    st.providers[p].monthReqs += 1;
    st.providers[p].monthTokens += toks;
    st.providers[p].lastAt = new Date().toISOString();
    await saveState(env, st);
  } catch (e) {}
}

export async function handleQuota(body, env) {
  const action = String((body && body.action) || "get").toLowerCase();
  const k = todayKeys();
  const persistent = !!(env && env.CHAD_KV && typeof env.CHAD_KV.get === "function");
  if (action === "reset") {
    const empty = { day: k.day, month: k.month, providers: {} };
    await saveState(env, empty);
    return { success: true, action: "reset", persistent: persistent, day: k.day, month: k.month, providers: [] };
  }
  const st = await loadState(env);
  const allKeys = Array.from(new Set(Object.keys(PROVIDER_META).concat(Object.keys(st.providers))));
  const rows = allKeys.map(function (p) {
    const meta = PROVIDER_META[p] || { label: p, note: "تتبع محلي" };
    const u = st.providers[p] || { dayReqs: 0, dayTokens: 0, monthReqs: 0, monthTokens: 0, lastAt: "" };
    const ref = Number(meta.dailyRef) || 0;
    const used = u.dayReqs || 0;
    const remainingPct = ref > 0 ? Math.max(0, Math.round(((ref - used) / ref) * 100)) : -1;
    const lowQuota = ref > 0 && remainingPct <= 25;
    return {
      id: p,
      label: meta.label,
      dayReqs: used,
      dayTokens: u.dayTokens || 0,
      monthReqs: u.monthReqs || 0,
      monthTokens: u.monthTokens || 0,
      dailyRef: ref,
      remainingPct: remainingPct,
      lowQuota: lowQuota,
      note: meta.note,
      lastAt: u.lastAt || ""
    };
  });
  return {
    success: true,
    action: "get",
    day: st.day,
    month: st.month,
    persistent: persistent,
    persistenceNote: persistent
      ? (MEM.lastError ? "خطأ KV: " + MEM.lastError : "العداد محفوظ بشكل دائم على Cloudflare KV (يشمل كل الطلبات والمراجعات).")
      : "عداد مؤقت بالذاكرة (اربط KV باسم CHAD_KV لحفظ دائم حتى عند إعادة التشغيل).",
    lowAlerts: rows.filter(function (r) { return r.lowQuota; }).map(function (r) {
      return "تنبيه: الحصة المتبقية لمزود " + r.label + " أقل من 25% (" + r.remainingPct + "% متبقٍ).";
    }),
    providers: rows
  };
}
