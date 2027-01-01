// GitHub Actions Secrets manager for CHAD A.V.S (names & sync, never exposes secret values)
const GH = "https://api.github.com";
const VALID_SECRET_RE = /^[A-Z][A-Z0-9_]{0,63}$/;
const CORE_PROTECTED = new Set(["GH_PUBLISH_TOKEN", "GH_MAIN_OPS_TOKEN", "CLOUDFLARE_API_TOKEN", "APP_TOKEN"]);

function pickToken(env, isMainRepo) {
  if (isMainRepo && env && env.GH_MAIN_OPS_TOKEN) return env.GH_MAIN_OPS_TOKEN;
  if (env && env.GH_MAIN_OPS_TOKEN) return env.GH_MAIN_OPS_TOKEN;
  if (env && env.GH_PUBLISH_TOKEN) return env.GH_PUBLISH_TOKEN;
  return "";
}

function maskVal(v) {
  const s = String(v || "");
  if (s.length <= 6) return "******";
  return s.slice(0, 3) + "..." + s.slice(-3);
}

export function validateSecretName(raw) {
  const name = String(raw || "").trim().toUpperCase();
  if (!name) return { ok: false, error: "اسم السر فارغ." };
  if (name.startsWith("GITHUB_")) return { ok: false, error: "يرفض GitHub أي سر يبدأ بـ GITHUB_." };
  if (!VALID_SECRET_RE.test(name)) return { ok: false, error: "المسموح فقط: حروف إنجليزية كبيرة (A-Z) وأرقام (0-9) وشرطة سفلية (_) بدون مسافات." };
  return { ok: true, name: name };
}

async function gh(token, method, path, body) {
  const r = await fetch(GH + path, {
    method: method,
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "User-Agent": "chad-brain",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (r.status === 204) return {};
  const t = await r.text();
  let j = {};
  try { j = JSON.parse(t); } catch (e) {}
  if (!r.ok) {
    const e = new Error((j && j.message) || ("HTTP " + r.status));
    e.status = r.status;
    throw e;
  }
  return j;
}

function errMsg(e) {
  const s = e && e.status ? e.status : 0;
  if (s === 401) return "توكن GitHub غير صالح أو منتهي.";
  if (s === 403) return "صلاحيات التوكن غير كافية لقراءة أو كتابة الأسرار. أضف GH_MAIN_OPS_TOKEN (Fine-grained) بصلاحية Secrets: Read and write.";
  if (s === 404) return "المستودع أو المسار غير موجود.";
  return "خطأ GitHub: " + String(e && e.message ? e.message : e);
}

export async function handleSecrets(body, env) {
  const action = String((body && body.action) || "list").toLowerCase();
  const repo = String((body && body.repo) || "Chad").trim();
  const isMain = repo.toLowerCase() === "chad";
  const token = pickToken(env, isMain);
  const usingDedicated = !!(env && env.GH_MAIN_OPS_TOKEN);

  // Rotate APP_TOKEN live from inside CHAD (stored in CHAD_KV, takes effect immediately via guard.js)
  if (action === "rotate_app_token") {
    if (!env || !env.CHAD_KV || typeof env.CHAD_KV.put !== "function") {
      return { success: false, status: 500, error: "اربط CHAD_KV أولاً لتغيير APP_TOKEN من داخل التطبيق." };
    }
    const newTok = String((body && body.newToken) || "").trim();
    if (newTok.length < 12) {
      return { success: false, status: 400, error: "يجب أن يكون مفتاح APP_TOKEN الجديد 12 محرفاً على الأقل." };
    }
    if (newTok.length > 128 || /\s/.test(newTok) || /[^\x21-\x7E]/.test(newTok)) {
      return { success: false, status: 400, error: "يجب أن يحتوي المفتاح على حروف وأرقام ورموز إنجليزية فقط بدون مسافات." };
    }
    await env.CHAD_KV.put("app_token_override_v1", newTok);
    return {
      success: true,
      action: "rotate_app_token",
      mask: maskVal(newTok),
      message: "تم تغيير APP_TOKEN وتفعيله فوراً ✅ (وللاسترجاع للطوارئ احذف app_token_override_v1 من CHAD_KV)."
    };
  }

  // Local CHAD_KV masked secrets (never returns plaintext values)
  if (action === "kv_list") {
    if (!env || !env.CHAD_KV) return { success: false, status: 500, error: "CHAD_KV غير مربوط." };
    try {
      const raw = await env.CHAD_KV.get("kv_secrets_v1");
      const obj = raw ? JSON.parse(raw) : {};
      const items = Object.keys(obj).map(function (k) {
        return { name: k, mask: obj[k].mask || "****", updatedAt: obj[k].updatedAt || "" };
      });
      return { success: true, action: "kv_list", secrets: items };
    } catch (e) {
      return { success: false, status: 500, error: "تعذر قراءة KV: " + String(e) };
    }
  }

  if (action === "kv_set") {
    if (!env || !env.CHAD_KV) return { success: false, status: 500, error: "CHAD_KV غير مربوط." };
    const v = validateSecretName(body && body.name);
    if (!v.ok) return { success: false, status: 400, error: v.error };
    const val = String((body && body.value) || "").trim();
    if (!val) return { success: false, status: 400, error: "أدخل قيمة السر." };
    if (CORE_PROTECTED.has(v.name) && body.confirm !== true) {
      return { success: false, status: 400, error: "هذا مفتاح أساسي محمي — يلزم تأكيد التعديل صراحةً." };
    }
    const raw = await env.CHAD_KV.get("kv_secrets_v1");
    const obj = raw ? JSON.parse(raw) : {};
    obj[v.name] = { value: val, mask: maskVal(val), updatedAt: new Date().toISOString() };
    await env.CHAD_KV.put("kv_secrets_v1", JSON.stringify(obj));
    return { success: true, action: "kv_set", name: v.name, mask: maskVal(val), message: "تم حفظ " + v.name + " داخل CHAD_KV." };
  }

  if (!token) {
    return { success: false, status: 500, error: "لم يُضبط GH_MAIN_OPS_TOKEN ولا GH_PUBLISH_TOKEN على الخادم." };
  }

  try {
    const me = await gh(token, "GET", "/user");
    const owner = me && me.login;
    if (!owner) return { success: false, status: 500, error: "تعذر تحديد اسم حساب GitHub." };
    const basePath = "/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo) + "/actions/secrets";

    if (action === "list") {
      const res = await gh(token, "GET", basePath + "?per_page=100");
      const list = (Array.isArray(res.secrets) ? res.secrets : []).map(function (s) {
        return { name: s.name, updatedAt: s.updated_at || "" };
      });
      return {
        success: true,
        action: "list",
        repo: repo,
        owner: owner,
        usingDedicatedToken: usingDedicated,
        secrets: list
      };
    }

    if (action === "public_key") {
      const pk = await gh(token, "GET", basePath + "/public-key");
      return { success: true, action: "public_key", keyId: pk.key_id, publicKey: pk.key };
    }

    if (action === "set") {
      const v = validateSecretName(body && body.name);
      if (!v.ok) return { success: false, status: 400, error: v.error };
      if (CORE_PROTECTED.has(v.name) && body.confirm !== true) {
        return { success: false, status: 400, error: "هذا مفتاح أساسي محمي — يلزم تأكيد التعديل صراحةً." };
      }
      const encVal = String((body && body.encrypted_value) || "").trim();
      const keyId = String((body && body.key_id) || "").trim();
      if (!encVal || !keyId) {
        return {
          success: false,
          status: 501,
          error: "يرفض GitHub حفظ أي سر غير مشفّر بـ Libsodium sealed-box. حالياً يمكنك عرض كل أسرار GitHub وتخزين الأسرار داخل CHAD_KV من هنا بأمان، وللرفع المباشر إلى GitHub Actions يجب تمرير encrypted_value + key_id أو استخدام توكن منصف."
        };
      }
      await gh(token, "PUT", basePath + "/" + encodeURIComponent(v.name), {
        encrypted_value: encVal,
        key_id: keyId
      });
      return { success: true, action: "set", name: v.name, repo: repo, message: "تم تحديث السر " + v.name + " على GitHub Actions بنجاح." };
    }

    return { success: false, status: 400, error: "الإجراء غير مدعوم: " + action };
  } catch (e) {
    return { success: false, status: e && e.status ? e.status : 500, error: errMsg(e) };
  }
}
