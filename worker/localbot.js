// Zero-token local auto-reply rules + 24h CHAD_KV exact-prompt response cache

function hasKv(env) {
  return !!(env && env.CHAD_KV && typeof env.CHAD_KV.get === "function" && typeof env.CHAD_KV.put === "function");
}

function norm(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "").replace(/[إأآا]/g, "ا")
    .replace(/[؟?!.,،؛:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchLocalReply(rawPrompt) {
  const t = norm(rawPrompt);
  if (!t || t.length > 90) return null;

  // Greetings
  if (/^(مرحبا|اهلا|سلام|السلام عليكم|هلا|صباح الخير|مساء الخير|hi|hello|hey)$/.test(t)) {
    return {
      rule: "تحية فورية",
      content: "أهلاً بك في CHAD A.V.S. أرسل سؤالك أو استخدم الرموز: ~ عام، # برمجة، & مخططات، § بناء تطبيق، % فحص/مراجعة."
    };
  }

  // Routing symbols help
  if (/^(الرموز|رموز التوجيه|شو الرموز|ما هي الرموز)$/.test(t)) {
    return {
      rule: "دليل الرموز",
      content: "رموز التوجيه السريع:\n• ~ : محادثة عامة\n• # : برمجة أندرويد (Kotlin/Compose)\n• & : هندسة ومخططات (و . للمحرر)\n• § : بناء وحزم مشروع أندرويد\n• % : مراجعة وفحص أخطاء"
    };
  }

  // Add custom provider
  if (/(كيف|طريقة).*(اضيف|اضافة|إضافة).*مزود/.test(t)) {
    return {
      rule: "دليل إضافة مزود",
      content: "افتح القائمة ⋮ ← «🔌 المزودون المخصصون» ← «فحص المجانيين» لاختيار مزود مجاني ورؤية خطوات جلب المفتاح، ثم «+ إضافة» واملأ الاسم ورابط https:// والموديل والمفتاح واضغط «اختبار»."
    };
  }

  // Rotate APP_TOKEN
  if (/(كيف|طريقة).*(تغيير|اغير|تبديل).*(app_token|مفتاح الدخول)/.test(t)) {
    return {
      rule: "دليل تغيير APP_TOKEN",
      content: "افتح القائمة ⋮ ← «🔐 الأسرار والمفاتيح» ← «🔑 تغيير APP_TOKEN الآن». أدخل مفتاحاً إنجليزياً من 12 محرفاً أو أكثر بدون مسافات وسيتفعّل فوراً على السيرفر والهاتف. للطوارئ: احذف app_token_override_v1 من Cloudflare KV ← CHAD_KV."
    };
  }

  // Safe workflows reminder
  if (/(اي|أي|شو).*(وركفلو|workflow).*(شغل|اشغل|أشغل|امن|آمن)/.test(t)) {
    return {
      rule: "الوركفلوهات الآمنة",
      content: "الوركفلوهات الآمنة فقط:\n1. Deploy Worker Only (لتحديثات worker/)\n2. Build CHAD APK (لتحديثات التطبيق)\n3. Sign CHAD APK (لتوقيع وتنزيل الـ APK)\nلا تشغّل setup-android-1 حتى setup-android-30."
    };
  }

  return null;
}

function hashText(str) {
  // Fast deterministic FNV-1a 64-bit-like hex hash (no WebCrypto dependency needed)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

export function cacheKeyFor(agent, prompt) {
  return "cache_v1:" + String(agent || "GENERAL_CHAT") + ":" + hashText(norm(prompt));
}

export async function getCachedReply(env, agent, prompt) {
  if (!hasKv(env)) return null;
  try {
    const raw = await env.CHAD_KV.get(cacheKeyFor(agent, prompt));
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || !obj.content) return null;
    return obj;
  } catch (e) {
    return null;
  }
}

export async function setCachedReply(env, agent, prompt, payload) {
  if (!hasKv(env) || !payload || !payload.content) return false;
  try {
    await env.CHAD_KV.put(
      cacheKeyFor(agent, prompt),
      JSON.stringify({
        content: String(payload.content).slice(0, 12000),
        provider: String(payload.provider || "cache"),
        savedAt: new Date().toISOString()
      }),
      { expirationTtl: 86400 }
    );
    return true;
  } catch (e) {
    return false;
  }
}
