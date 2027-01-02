const HITS = new Map();

function bump(key, windowMs) {
  const now = Date.now();
  let e = HITS.get(key);
  if (!e || e.t < now) {
    e = { t: now + windowMs, n: 0 };
    HITS.set(key, e);
  }
  e.n++;
  if (HITS.size > 2000) {
    for (const [k, v] of HITS) {
      if (v.t < now) HITS.delete(k);
    }
  }
  return e.n;
}

function peek(key) {
  const e = HITS.get(key);
  return e && e.t >= Date.now() ? e.n : 0;
}

function deny(status, msg, extra) {
  return new Response(JSON.stringify({ success: false, error: msg }), {
    status: status,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, X-CHAD-Key"
    }, extra || {})
  });
}

async function resolveAppToken(env) {
  if (env && env.CHAD_KV && typeof env.CHAD_KV.get === "function") {
    try {
      const ov = await env.CHAD_KV.get("app_token_override_v1");
      if (ov && String(ov).trim().length >= 12) return String(ov).trim();
    } catch (e) {}
  }
  return (env && env.APP_TOKEN) ? String(env.APP_TOKEN).trim() : "";
}

export async function guard(req, env, u) {
  if (!u.pathname.startsWith("/api/")) return null;
  if (u.pathname === "/api/health") return null;
  if (u.pathname === "/api/keystore") return null;
  if (req.method === "OPTIONS") return null;
  const token = await resolveAppToken(env);
  if (!token) return null;

  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  if (peek("bad:" + ip) >= 10) {
    return deny(429, "محاولات كثيرة بمفتاح خاطئ. حاول لاحقاً.", { "Retry-After": "600" });
  }
  const given = req.headers.get("X-CHAD-Key") || "";
  if (given !== token) {
    bump("bad:" + ip, 600000);
    return deny(401, "مفتاح الوصول غير صحيح أو ناقص. أدخله من القائمة ⋮ ثم «مفتاح الوصول».");
  }
  const limit = parseInt(env.RATE_PER_MIN, 10) || 20;
  if (bump("rate:" + ip, 60000) > limit) {
    return deny(429, "تجاوزت عدد الطلبات المسموح. حاول بعد دقيقة.", { "Retry-After": "60" });
  }
  return null;
}
