import { providerStatus } from "./providers.js";

const GH = "https://api.github.com";
const FLOWS = {
  build: "android-build.yml",
  sign: "sign-chad.yml",
  rescue: "setup-android-22.yml",
  doctor: "doctor.yml",
  autofix: "auto-fix.yml",
  quality: "quality-gate.yml"
};
const LABELS = {
  build: "بناء التطبيق",
  sign: "التوقيع الثابت",
  rescue: "إنقاذ النشر",
  doctor: "طبيب Gemini",
  autofix: "الإصلاح التلقائي",
  quality: "فحص الجودة"
};
const KEYS = ["APP_TOKEN", "GH_PUBLISH_TOKEN", "KEYSTORE_B64", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "GROQ_API_KEY", "HF_API_KEY"];

function hdr(env) {
  return {
    Authorization: "Bearer " + env.GH_PUBLISH_TOKEN,
    Accept: "application/vnd.github+json",
    "User-Agent": "chad-brain",
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

export async function handleMaint(body, env) {
  const action = String((body && body.action) || "status");
  if (action === "dispatch" && !FLOWS[String((body && body.workflow) || "")]) {
    return { success: false, error: "هذا الإجراء غير مسموح" };
  }
  if (!env.GH_PUBLISH_TOKEN) {
    return { success: false, error: "لم يُضبط توكن GitHub (GH_PUBLISH_TOKEN) على الخادم." };
  }
  const repo = env.GH_REPO || "Chad";
  try {
    const meR = await fetch(GH + "/user", { headers: hdr(env) });
    if (!meR.ok) {
      return { success: false, error: meR.status === 401 ? "توكن GitHub منتهٍ أو غير صالح. جدّد GH_PUBLISH_TOKEN من GitHub." : "خطأ GitHub " + meR.status };
    }
    const me = await meR.json();
    const login = me.login;

    if (action === "dispatch") {
      const key = String(body.workflow);
      const h = Object.assign({ "Content-Type": "application/json" }, hdr(env));
      const r = await fetch(GH + "/repos/" + login + "/" + repo + "/actions/workflows/" + FLOWS[key] + "/dispatches", {
        method: "POST",
        headers: h,
        body: JSON.stringify({ ref: "main" })
      });
      if (r.status === 204) {
        return { success: true, message: "تم إطلاق «" + LABELS[key] + "». اضغط «فحص الحالة» بعد دقيقة." };
      }
      if (r.status === 404) return { success: false, error: "الملف " + FLOWS[key] + " غير موجود في المستودع." };
      if (r.status === 422) return { success: false, error: "الملف " + FLOWS[key] + " لا يدعم التشغيل اليدوي." };
      if (r.status === 403) return { success: false, error: "صلاحيات التوكن غير كافية (يلزم repo و workflow)." };
      const t = await r.text();
      return { success: false, error: "GitHub " + r.status + ": " + t.slice(0, 120) };
    }

    if (action === "selfstatus") {
        const one = async function (file) {
          try {
            const rr = await fetch(GH + "/repos/" + login + "/" + repo + "/actions/workflows/" + file + "/runs?per_page=1", { headers: hdr(env) });
            if (!rr.ok) return null;
            const jj = await rr.json();
            const x = (jj.workflow_runs || [])[0];
            return x ? { status: x.status, conclusion: x.conclusion, at: x.created_at, url: x.html_url } : null;
          } catch (e) {
            return null;
          }
        };
        let art = null;
        try {
          const ar = await fetch(GH + "/repos/" + login + "/" + repo + "/actions/artifacts?name=CHAD-signed&per_page=3", { headers: hdr(env) });
          if (ar.ok) {
            const aj = await ar.json();
            const y = (aj.artifacts || []).filter(function (q) { return !q.expired; })[0];
            if (y) art = { id: y.id, at: y.created_at, size: y.size_in_bytes };
          }
        } catch (e) {}
        return { success: true, build: await one("android-build.yml"), sign: await one("sign-chad.yml"), artifact: art, now: new Date().toISOString() };
      }

      const exp = meR.headers.get("github-authentication-token-expiration");
    let days = -1;
    if (exp) {
      const t = Date.parse(String(exp).replace(" UTC", "Z").replace(" ", "T"));
      if (!isNaN(t)) days = Math.ceil((t - Date.now()) / 86400000);
    }
    let runs = [];
    try {
      const rr = await fetch(GH + "/repos/" + login + "/" + repo + "/actions/runs?per_page=8", { headers: hdr(env) });
      if (rr.ok) {
        const j = await rr.json();
        runs = (j.workflow_runs || []).map(function (x) {
          return { name: x.name, status: x.status, conclusion: x.conclusion, at: x.created_at, url: x.html_url };
        });
      }
    } catch (e) {}
    const keys = {};
    KEYS.forEach(function (k) {
      keys[k] = !!(env[k] && env[k] !== "none");
    });
    return {
      success: true,
      login: login,
      repo: repo,
      tokenDaysLeft: days,
      keys: keys,
      models: { gemini: env.GEMINI_MODEL || "", gemini2: env.GEMINI_MODEL2 || "" },
      providers: providerStatus(env),
      runs: runs
    };
  } catch (e) {
    return { success: false, error: String(e && e.message ? e.message : e) };
  }
}
