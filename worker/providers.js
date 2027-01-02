import { recordUsage } from "./quota.js";
import { loadCustomProviders, callCustomProvider } from "./custom_providers.js";
// طبقة المزودين v3: عدة مزودين مجانيين مع أدوار (code/chat/vision) وتبديل تلقائي
const DEAD = new Map();

const DEFAULT_CF = [
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/zai-org/glm-4.7-flash",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
];
const URLS = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  github: "https://models.github.ai/inference/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  cerebras: "https://api.cerebras.ai/v1/chat/completions",
  mistral: "https://api.mistral.ai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  hf: "https://router.huggingface.co/v1/chat/completions",
  pollinations: "https://text.pollinations.ai/openai"
};
const ORDER = {
  code: ["gemini", "github", "openrouter", "mistral", "cerebras", "groq", "hf", "cf", "pollinations"],
  chat: ["gemini", "groq", "cerebras", "github", "mistral", "openrouter", "hf", "cf", "pollinations"],
  reason: ["gemini", "github", "cerebras", "groq", "mistral", "openrouter", "hf", "cf", "pollinations"],
  vision: ["gemini", "github", "cf", "groq", "mistral", "openrouter", "hf", "cerebras", "pollinations"]
};
const VISION_RE = {
  gemini: /./,
  github: /gpt-4|gpt-5|llama-4|llama-3\.2-(11|90)b|phi-4-multimodal|pixtral|gemini/i,
  cf: /llama-4|gemma-3|llava|vision|mistral-small-3/i,
  groq: /llama-4|vision/i,
  mistral: /pixtral|mistral-(small|medium)/i,
  openrouter: /vision|vl|gemma-3|llama-4/i,
  hf: /vision|vl/i,
  cerebras: /(?!)/,
  pollinations: /(?!)/
};
const CODER_RE = /coder|code|kimi|gpt-oss-120b|deepseek|qwen/i;

function has(v) {
  return !!v && v !== "none";
}

function uniq(a) {
  return a.filter(function (x, i) { return x && a.indexOf(x) === i; });
}

function list(v) {
  return String(v || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
}

const NAMES = { gemini: "Gemini", github: "GitHub Models", groq: "Groq", cerebras: "Cerebras", mistral: "Mistral", openrouter: "OpenRouter", hf: "Hugging Face", cf: "Cloudflare AI", pollinations: "Pollinations" };

function pname(id) {
  return NAMES[String(id).split(":")[0]] || String(id);
}

function classify(status, msg) {
  const m = String(msg || "");
  if (status === 402 || /payment|subscri|billing[^.]*required|upgrade|insufficient[_ ]?(quota|funds|credit)|requires? (a )?(paid|billing)|not available (on|for) the free|limit:\s*0\b/i.test(m))
    return { kind: "paid", ar: "يتطلب اشتراكاً مدفوعاً", ms: 24 * 3600e3 };
  if (status === 401 || status === 403)
    return { kind: "auth", ar: "المفتاح غير صالح أو يتطلب اشتراكاً", ms: 6 * 3600e3 };
  if (status === 404 || /deprecated|not found|no such model|unknown model|5028/i.test(m))
    return { kind: "gone", ar: "الموديل لم يعد متاحاً", ms: 12 * 3600e3 };
  if (/daily|allocation/i.test(m))
    return { kind: "quota", ar: "انتهت الحصة اليومية المجانية", ms: 3600e3 };
  if (status === 429 || status === 413 || /quota|rate.?limit|neuron|exceeded|capacity|too many|too large/i.test(m))
    return { kind: "quota", ar: "انتهت الحصة المجانية مؤقتاً", ms: 5 * 60e3 };
  return { kind: "error", ar: "خطأ مؤقت", ms: 30e3 };
}

function flatten(messages) {
  return messages.map(function (m) {
    if (!Array.isArray(m.content)) return m;
    const t = m.content.map(function (p) { return p && p.type === "text" ? p.text : ""; }).join("\n").trim();
    return { role: m.role, content: t };
  });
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

export function cfExtract(r) {
  if (!r) return "";
  if (typeof r === "string") return r;
  if (typeof r.response === "string" && r.response) return r.response;
  if (r.result && typeof r.result.response === "string") return r.result.response;
  if (r.choices && r.choices[0] && r.choices[0].message) {
    const c = r.choices[0].message.content;
    if (typeof c === "string" && c) return c;
  }
  if (Array.isArray(r.output)) {
    let s = "";
    r.output.forEach(function (o) {
      if (o && Array.isArray(o.content)) {
        o.content.forEach(function (c) { if (c && typeof c.text === "string") s += c.text; });
      } else if (o && typeof o.text === "string") {
        s += o.text;
      }
    });
    if (s) return s;
  }
  if (typeof r.output_text === "string") return r.output_text;
  return "";
}

async function cf(env, model, messages, maxTokens) {
  const r = await env.AI.run(model, { messages: messages, max_tokens: Math.min(maxTokens || 3000, 3500) });
  const c = cfExtract(r);
  if (!c) throw new Error("empty");
  return c;
}

function cfSort(models, role) {
  if (role !== "code") return models;
  const score = function (m) { return CODER_RE.test(m) ? 0 : 1; };
  return models.map(function (m, i) { return { m: m, i: i }; })
    .sort(function (a, b) { return score(a.m) - score(b.m) || a.i - b.i; })
    .map(function (x) { return x.m; });
}

export function candidates(env, opts) {
  const role = (opts && opts.role) || "chat";
  const by = {};
  const add = function (p, id, model, run) {
    (by[p] = by[p] || []).push({ id: id, provider: p, model: model, vision: VISION_RE[p].test(model), run: run });
  };
  if (has(env.GEMINI_API_KEY)) {
    uniq(list(env.GEMINI_MODELS).concat([env.GEMINI_MODEL, env.GEMINI_MODEL2, "gemini-2.5-flash", "gemini-2.5-flash-lite"])).forEach(function (m) {
      add("gemini", "gemini:" + m, m, function (x, mt) { return oai(URLS.gemini, env.GEMINI_API_KEY, m, x, null, Math.max(mt || 0, 8000)); });
    });
  }
  if (has(env.GH_MODELS_TOKEN)) {
    uniq(list(env.GH_MODELS).concat(["openai/gpt-4.1", "openai/gpt-4.1-mini"])).forEach(function (m) {
      add("github", "github:" + m, m, function (x, mt) {
        return oai(URLS.github, env.GH_MODELS_TOKEN, m, x, { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, Math.min(mt || 4000, 4000));
      });
    });
  }
  if (has(env.GROQ_API_KEY)) {
    uniq(list(env.GROQ_MODELS).concat([env.GROQ_MODEL || "llama-3.3-70b-versatile", "openai/gpt-oss-120b"])).forEach(function (m) {
      add("groq", "groq:" + m, m, function (x, mt) { return oai(URLS.groq, env.GROQ_API_KEY, m, x, null, mt); });
    });
  }
  if (has(env.CEREBRAS_API_KEY)) {
    uniq(list(env.CEREBRAS_MODELS).concat(["gpt-oss-120b", "llama-3.3-70b"])).forEach(function (m) {
      add("cerebras", "cerebras:" + m, m, function (x, mt) { return oai(URLS.cerebras, env.CEREBRAS_API_KEY, m, x, null, mt); });
    });
  }
  if (has(env.MISTRAL_API_KEY)) {
    uniq(list(env.MISTRAL_MODELS).concat(["codestral-latest", "mistral-large-latest", "mistral-small-latest"])).forEach(function (m) {
      add("mistral", "mistral:" + m, m, function (x, mt) { return oai(URLS.mistral, env.MISTRAL_API_KEY, m, x, null, mt); });
    });
  }
  if (has(env.OPENROUTER_API_KEY)) {
    uniq(list(env.OPENROUTER_MODELS).concat([env.OPENROUTER_MODEL || "qwen/qwen3-coder:free", "openai/gpt-oss-120b:free"])).forEach(function (m) {
      add("openrouter", "openrouter:" + m, m, function (x, mt) { return oai(URLS.openrouter, env.OPENROUTER_API_KEY, m, x, { "X-Title": "CHAD" }, mt); });
    });
  }
  if (has(env.HF_API_KEY)) {
    uniq(list(env.HF_MODELS).concat([env.HF_MODEL || "meta-llama/Llama-3.3-70B-Instruct"])).forEach(function (m) {
      add("hf", "hf:" + m, m, function (x, mt) { return oai(URLS.hf, env.HF_API_KEY, m, x, null, mt); });
    });
  }
  if (env.AI) {
    const ms = list(env.CF_MODELS);
    cfSort(ms.length ? ms : DEFAULT_CF, role).forEach(function (m) {
      add("cf", "cf:" + m.split("/").pop(), m, function (x, mt) { return cf(env, m, x, mt); });
    });
  }
  add("pollinations", "pollinations", "openai", function (x, mt) { return oai(URLS.pollinations, "none", "openai", x, null, mt); });

  let order = (ORDER[role] || ORDER.chat).slice();
  if (env.PREFER_CF === "true") {
    order = ["cf"].concat(order.filter(function (p) { return p !== "cf"; }));
  }
  const out = [];
  order.forEach(function (p) {
    const arr = by[p] || [];
    const sorted = role === "code"
      ? arr.slice().sort(function (a, b) { return (CODER_RE.test(b.model) ? 1 : 0) - (CODER_RE.test(a.model) ? 1 : 0); })
      : arr;
    sorted.forEach(function (c) { out.push(c); });
  });
  return out;
}

export async function chatFailover(env, messages, opts) {
  const o = opts || {};
  const maxTokens = o.maxTokens || (o.role === "code" ? 8000 : 4500);
  const hasImage = messages.some(function (m) { return Array.isArray(m.content); });
  const wantVision = !!(o.vision || hasImage);
  const role = wantVision ? "vision" : (o.role || "chat");
  const all = candidates(env, { role: role });
  let pool = wantVision ? all.filter(function (c) { return c.vision; }) : all;
  if (!pool.length) pool = all;
  const flat = flatten(messages);
  const tried = [];
  const fails = {};
  for (let pass = 0; pass < 2; pass++) {
    for (const c of pool) {
      const d = DEAD.get(c.id);
      const hard = d && (d.kind === "paid" || d.kind === "auth" || d.kind === "gone");
      if (d && d.until > Date.now() && (pass === 0 || hard)) continue;
      try {
        const content = await c.run(c.vision ? messages : flat, maxTokens);
        DEAD.delete(c.id);
        const switched = [];
        Object.keys(fails).forEach(function (p) {
          if (p === c.provider) return;
          const f = fails[p];
          if (f.kind === "error") return;
          switched.push({ provider: pname(p), kind: f.kind, reason: f.ar, to: pname(c.provider) });
        });
        const notice = switched.map(function (x) {
          const icon = x.kind === "paid" || x.kind === "auth" ? "💳" : "⏳";
          return icon + " " + x.provider + ": " + x.reason + " — تم التحويل تلقائياً إلى " + x.to;
        }).join("\n");
        const inChars = (Array.isArray(messages) ? messages : []).reduce(function (s, m) { return s + (typeof (m && m.content) === "string" ? m.content.length : 0); }, 0);
        const outChars = String(content || "").length;
        try {
          await recordUsage(env, c.id, inChars, outChars);
        } catch (qe) {}
        const tokens = { input: Math.ceil(inChars / 4), output: Math.ceil(outChars / 4), total: Math.max(1, Math.ceil((inChars + outChars) / 4)) };
        return { provider: c.id, content: content, notice: notice, tried: tried.slice(), switched: switched, tokens: tokens };
      } catch (e) {
        const k = classify(e.status, e.message);
        DEAD.set(c.id, { until: Date.now() + k.ms, kind: k.kind, ar: k.ar });
        tried.push(c.id + " (" + k.ar + ")");
        if (!fails[c.provider] || k.kind === "paid" || (k.kind === "auth" && fails[c.provider].kind !== "paid")) fails[c.provider] = k;
      }
    }
    if (tried.length) break;
  }
  const payers = Object.keys(fails).filter(function (p) { return fails[p].kind === "paid" || fails[p].kind === "auth"; }).map(pname);
  // Try user-added custom OpenAI-compatible providers stored in CHAD_KV
  try {
    const customs = await loadCustomProviders(env);
    for (const cp of customs) {
      if (!cp || cp.enabled === false || !cp.url || !cp.apiKey) continue;
      const cid = "custom-" + cp.id + ":" + cp.model;
      try {
        const content = await callCustomProvider(cp, messages, maxTokens);
        const inChars = (Array.isArray(messages) ? messages : []).reduce(function (s, m) { return s + (typeof (m && m.content) === "string" ? m.content.length : 0); }, 0);
        const outChars = String(content || "").length;
        try {
          await recordUsage(env, "custom-" + cp.id + ":" + cp.model, inChars, outChars);
        } catch (qe) {}
        const tokens = { input: Math.ceil(inChars / 4), output: Math.ceil(outChars / 4), total: Math.max(1, Math.ceil((inChars + outChars) / 4)) };
        return { provider: cid, content: content, notice: "تم استخدام المزود المخصص " + (cp.label || cp.id), tried: tried.concat([cid]), switched: [], tokens: tokens };
      } catch (ce) {
        tried.push(cid + " (" + String(ce && ce.message ? ce.message : "err").slice(0, 60) + ")");
      }
    }
  } catch (e) {}
  throw new Error("كل المزودين غير متاحين حالياً: " + (tried.join("، ") || "لا يوجد مزود مُعدّ") + (payers.length ? " — يتطلب اشتراكاً: " + payers.join("، ") : ""));
}

export function providerStatus(env) {
  return candidates(env, { role: "chat" }).map(function (c) {
    const d = DEAD.get(c.id);
    if (d && d.until > Date.now()) {
      return { id: c.id, status: d.kind === "paid" || d.kind === "auth" ? "يتطلب اشتراكاً" : "معطّل مؤقتاً", kind: d.kind, reason: d.ar, minutes: Math.ceil((d.until - Date.now()) / 60000) };
    }
    return { id: c.id, status: "جاهز" };
  });
}

export function resetProviderState() {
  DEAD.clear();
}
