// KV-backed custom OpenAI-compatible providers for CHAD A.V.S
const KV_KEY = "custom_providers_v1";

function maskKey(k) {
  const s = String(k || "");
  if (s.length <= 8) return "****";
  return s.slice(0, 4) + "..." + s.slice(-4);
}

function cleanId(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

function hasKv(env) {
  return !!(env && env.CHAD_KV && typeof env.CHAD_KV.get === "function" && typeof env.CHAD_KV.put === "function");
}

export async function loadCustomProviders(env) {
  if (!hasKv(env)) return [];
  try {
    const raw = await env.CHAD_KV.get(KV_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

async function saveCustomProviders(env, list) {
  await env.CHAD_KV.put(KV_KEY, JSON.stringify(list));
}

function pubView(p) {
  return {
    id: p.id,
    label: p.label,
    url: p.url,
    model: p.model,
    enabled: p.enabled !== false,
    keyMask: maskKey(p.apiKey),
    dailyLimit: Number(p.dailyLimit) || 0,
    addedAt: p.addedAt || ""
  };
}

export async function callCustomProvider(p, messages, maxTokens) {
  const body = {
    model: p.model,
    messages: messages,
    max_tokens: maxTokens || 4000,
    temperature: 0.35
  };
  const r = await fetch(p.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + p.apiKey
    },
    body: JSON.stringify(body)
  });
  const txt = await r.text();
  let j = {};
  try { j = JSON.parse(txt); } catch (e) {}
  if (!r.ok) {
    const msg = (j && j.error && (j.error.message || j.error)) || ("HTTP " + r.status);
    throw new Error(String(msg).slice(0, 200));
  }
  const ch = j && j.choices && j.choices[0];
  const content = ch && ch.message ? (ch.message.content || "") : "";
  if (!content) throw new Error("رد فارغ من المزود");
  return String(content);
}

export async function handleCustomProviders(body, env) {
  if (!hasKv(env)) {
    return { success: false, status: 500, error: "اربط Cloudflare KV باسم CHAD_KV أولاً لحفظ المزودين المخصصين." };
  }
  const action = String((body && body.action) || "list").toLowerCase();
  const list = await loadCustomProviders(env);

  if (action === "list") {
    return { success: true, action: "list", providers: list.map(pubView) };
  }

  if (action === "add") {
    const id = cleanId(body.id || body.label);
    const label = String(body.label || id || "").trim().slice(0, 32);
    const url = String(body.url || "").trim();
    const model = String(body.model || "").trim().slice(0, 100);
    const apiKey = String(body.apiKey || "").trim();
    const dailyLimit = Math.max(0, parseInt(body.dailyLimit, 10) || 0);
    if (!id) return { success: false, status: 400, error: "أدخل اسماً صالحاً للمزود." };
    if (!/^https:\/\//.test(url)) return { success: false, status: 400, error: "يجب أن يبدأ رابط الـ API بـ https://" };
    if (!model) return { success: false, status: 400, error: "أدخل اسم الموديل." };
    if (!apiKey) return { success: false, status: 400, error: "أدخل مفتاح الـ API." };
    const idx = list.findIndex(function (x) { return x.id === id; });
    const rec = { id: id, label: label || id, url: url, model: model, apiKey: apiKey, enabled: true, dailyLimit: dailyLimit, addedAt: new Date().toISOString() };
    if (idx >= 0) list[idx] = rec; else list.push(rec);
    await saveCustomProviders(env, list);
    return { success: true, action: "add", provider: pubView(rec), providers: list.map(pubView), message: "تم حفظ المزود " + rec.label + " بنجاح." };
  }

  if (action === "toggle") {
    const id = cleanId(body.id);
    const item = list.find(function (x) { return x.id === id; });
    if (!item) return { success: false, status: 404, error: "المزود غير موجود." };
    item.enabled = body.enabled !== undefined ? !!body.enabled : !item.enabled;
    await saveCustomProviders(env, list);
    return { success: true, action: "toggle", providers: list.map(pubView) };
  }

  if (action === "delete") {
    const id = cleanId(body.id);
    const next = list.filter(function (x) { return x.id !== id; });
    if (next.length === list.length) return { success: false, status: 404, error: "المزود غير موجود." };
    await saveCustomProviders(env, next);
    return { success: true, action: "delete", providers: next.map(pubView), message: "تم حذف المزود." };
  }

  if (action === "test") {
    const id = cleanId(body.id);
    const item = list.find(function (x) { return x.id === id; });
    if (!item) return { success: false, status: 404, error: "المزود غير موجود." };
    try {
      const reply = await callCustomProvider(item, [{ role: "user", content: "Reply with: OK" }], 20);
      return { success: true, action: "test", reply: reply.slice(0, 80), message: "الاتصال ناجح ✅" };
    } catch (e) {
      return { success: false, status: 502, error: "فشل الاختبار: " + String(e && e.message ? e.message : e) };
    }
  }

  return { success: false, status: 400, error: "إجراء غير مدعوم: " + action };
}
