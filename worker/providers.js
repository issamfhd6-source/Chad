const DEAD = new Map();

const DEFAULT_CF = [
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/zai-org/glm-4.7-flash",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
];
const GEM_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

function has(v) {
  return !!v && v !== "none";
}

function uniq(a) {
  return a.filter(function (x, i) { return x && a.indexOf(x) === i; });
}

function classify(status, msg) {
  const m = String(msg || "");
  if (status === 402 || /payment|subscri|billing|upgrade/i.test(m))
    return { kind: "paid", ar: "أصبح يتطلب اشتراكاً", ms: 6 * 3600e3 };
  if (status === 401 || status === 403)
    return { kind: "auth", ar: "المفتاح غير صالح أو يتطلب اشتراكاً", ms: 6 * 3600e3 };
  if (status === 404 || /deprecated|not found|no such model|unknown model|5028/i.test(m))
    return { kind: "gone", ar: "الموديل لم يعد متاحاً", ms: 12 * 3600e3 };
  if (/daily|allocation/i.test(m))
    return { kind: "quota", ar: "انتهت الحصة اليومية", ms: 3600e3 };
  if (status === 429 || status === 413 || /quota|rate.?limit|neuron|exceeded|capacity|too many|too large/i.test(m))
    return { kind: "quota", ar: "انتهت الحصة مؤقتاً", ms: 5 * 60e3 };
  return { kind: "error", ar: "خطأ مؤقت", ms: 30e3 };
}

async function oai(url, key, model, messages, extra, maxTokens) {
  const ctl = new AbortController();
  const t = setTimeout(function () { ctl.abort(); }, 60000);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json", Authorization: "Bearer " + key }, extra || {}),
      body: JSON.stringify({ model: model, messages: messages, max_tokens: maxTokens || 4500 }),
      signal: ctl.signal
    });
    if (!r.ok) {
      const txt = await r.text().catch(function () { return ""; });
      const e = new Error("HTTP " + r.status + " " + txt.slice(0, 160));
      e.status = r.status;
      throw e;
    }
    const j = await r.json();
    const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (!c) throw new Error("empty");
    return c;
  } finally {
    clearTimeout(t);
  }
}

async function cf(env, model, messages) {
  const r = await env.AI.run(model, { messages: messages, max_tokens: 3000 });
  let c = "";
  if (typeof r === "string") c = r;
  else if (r && r.response) c = r.response;
  else if (r && r.choices && r.choices[0] && r.choices[0].message) c = r.choices[0].message.content || "";
  if (!c) throw new Error("empty");
  return c;
}

export function candidates(env) {
  const ext = [];
  const cfl = [];
  if (has(env.GEMINI_API_KEY)) {
    uniq([env.GEMINI_MODEL || "gemini-2.5-flash", env.GEMINI_MODEL2 || "gemini-2.5-flash", "gemini-2.5-flash-lite"]).forEach(function (m) {
      ext.push({ id: "gemini:" + m, run: function (x, mt) { return oai(GEM_URL, env.GEMINI_API_KEY, m, x, null, Math.max(mt || 0, 8000)); } });
    });
  }
  if (has(env.OPENROUTER_API_KEY)) {
    uniq([env.OPENROUTER_MODEL || "qwen/qwen3-coder:free", "openai/gpt-oss-120b:free"]).forEach(function (m) {
      ext.push({ id: "openrouter:" + m, run: function (x, mt) {
        return oai("https://openrouter.ai/api/v1/chat/completions", env.OPENROUTER_API_KEY, m, x, { "X-Title": "CHAD" }, mt);
      } });
    });
  }
  if (has(env.GROQ_API_KEY)) {
    uniq([env.GROQ_MODEL || "llama-3.3-70b-versatile", "openai/gpt-oss-120b"]).forEach(function (m) {
      ext.push({ id: "groq:" + m, run: function (x, mt) {
        return oai("https://api.groq.com/openai/v1/chat/completions", env.GROQ_API_KEY, m, x, null, mt);
      } });
    });
  }
  if (has(env.HF_API_KEY)) {
    const m = env.HF_MODEL || "meta-llama/Llama-3.3-70B-Instruct";
    ext.push({ id: "hf:" + m, run: function (x, mt) {
      return oai("https://router.huggingface.co/v1/chat/completions", env.HF_API_KEY, m, x, null, mt);
    } });
  }
  if (env.AI) {
    const ms = env.CF_MODELS
      ? String(env.CF_MODELS).split(",").map(function (s) { return s.trim(); }).filter(Boolean)
      : DEFAULT_CF;
    ms.forEach(function (m) {
      cfl.push({ id: "cf:" + m.split("/").pop(), run: function (x) { return cf(env, m, x); } });
    });
  }
  const poll = [{ id: "pollinations", run: function (x, mt) {
    return oai("https://text.pollinations.ai/openai", "none", "openai", x, null, mt);
  } }];
  if (env.PREFER_CF === "true") return cfl.concat(ext, poll);
  return ext.concat(cfl, poll);
}

function pick(env, opts) {
  const all = candidates(env);
  if (!opts || !opts.vision) return all;
  const v = all.filter(function (c) { return /^(gemini:|cf:llama-4)/.test(c.id); });
  return v.length ? v : all;
}

export async function chatFailover(env, messages, opts) {
  const maxTokens = (opts && opts.maxTokens) || 4500;
  const tried = [];
  const notices = [];
  for (let pass = 0; pass < 2; pass++) {
    for (const c of pick(env, opts)) {
      const d = DEAD.get(c.id);
      const hard = d && (d.kind === "paid" || d.kind === "auth" || d.kind === "gone");
      if (d && d.until > Date.now() && (pass === 0 || hard)) {
        if (d.kind === "paid" || d.kind === "auth") notices.push(c.id + ": " + d.ar);
        continue;
      }
      try {
        const content = await c.run(messages, maxTokens);
        DEAD.delete(c.id);
        const uniqN = notices.filter(function (x, i) { return notices.indexOf(x) === i; });
        return { provider: c.id, content: content, notice: uniqN.join(" | "), tried: tried.slice() };
      } catch (e) {
        const k = classify(e.status, e.message);
        DEAD.set(c.id, { until: Date.now() + k.ms, kind: k.kind, ar: k.ar });
        tried.push(c.id + " (" + k.ar + ")");
        if (k.kind === "paid" || k.kind === "auth") notices.push(c.id + ": " + k.ar);
      }
    }
    if (tried.length) break;
  }
  throw new Error("كل المزودين غير متاحين حالياً: " + (tried.join("، ") || "لا يوجد مزود مُعدّ"));
}

export function providerStatus(env) {
  return candidates(env).map(function (c) {
    const d = DEAD.get(c.id);
    if (d && d.until > Date.now()) {
      return { id: c.id, status: "معطّل مؤقتاً", reason: d.ar, minutes: Math.ceil((d.until - Date.now()) / 60000) };
    }
    return { id: c.id, status: "جاهز" };
  });
}
