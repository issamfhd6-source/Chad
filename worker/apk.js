const GH = "https://api.github.com";

function hdr(env) {
  return {
    Authorization: "Bearer " + env.GH_PUBLISH_TOKEN,
    Accept: "application/vnd.github+json",
    "User-Agent": "chad-brain",
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

async function gh(env, path) {
  const r = await fetch(GH + path, { headers: hdr(env) });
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

function explain(e) {
  if (e.status === 401) return "توكن GitHub غير صالح أو منتهي. جدّد GH_PUBLISH_TOKEN.";
  if (e.status === 403) return "صلاحيات التوكن غير كافية أو تجاوزت حد GitHub: " + e.message;
  if (e.status === 404) return "المستودع غير موجود أو لا يملك التوكن صلاحية عليه.";
  return "خطأ GitHub: " + e.message;
}

async function zipLocation(env, base, art) {
  const r = await fetch(GH + base + "/actions/artifacts/" + art.id + "/zip", {
    headers: hdr(env),
    redirect: "manual"
  });
  const loc = r.headers.get("location");
  if (!loc) return { success: false, error: "تعذر الحصول على رابط التنزيل (HTTP " + r.status + ")." };
  return { success: true, url: loc, size: art.size_in_bytes, name: art.name };
}

export async function handleApk(body, env) {
  if (!env.GH_PUBLISH_TOKEN) return { success: false, error: "لم يُضبط توكن GitHub على الخادم." };
  const selfMode = String((body && body.repo) || "") === "self";
  const repo = selfMode ? String(env.GH_REPO || "Chad") : String((body && body.repo) || "");
  if (!selfMode && !/^chad-app-[a-z0-9-]{1,30}$/.test(repo)) {
    return { success: false, error: "اسم المستودع غير مسموح. التنزيل متاح فقط لمستودعات chad-app-*." };
  }
  try {
    const me = await gh(env, "/user");
    const base = "/repos/" + me.login + "/" + repo;

    if (selfMode) {
      const arts = await gh(env, base + "/actions/artifacts?name=CHAD-signed&per_page=5");
      const art = (arts.artifacts || []).filter(function (a) { return !a.expired; })[0];
      if (!art) {
        return { success: false, error: "لا توجد نسخة موقّعة (CHAD-signed) بعد. اضغط «✍️ توقيع ثابت» أو «🏗️ بناء التطبيق» وانتظر دقيقتين." };
      }
      return await zipLocation(env, base, art);
    }

    const runs = await gh(env, base + "/actions/runs?per_page=10");
    const list = runs.workflow_runs || [];
    if (!list.length) return { success: false, error: "لا توجد عمليات بناء بعد. انتظر قليلاً." };
    if (list[0].status !== "completed") {
      return { success: false, error: "البناء ما زال جارياً. انتظر حتى ينتهي (حوالي دقيقتين) ثم أعد المحاولة." };
    }
    if (list[0].conclusion === "failure") {
      return { success: false, error: "آخر بناء فشل. استخدم «🔧 أصلح بناء آخر مشروع» أولاً." };
    }
    const run = list.filter(function (r) { return r.status === "completed" && r.conclusion === "success"; })[0];
    if (!run) return { success: false, error: "لا يوجد بناء ناجح بعد." };
    const arts = await gh(env, base + "/actions/runs/" + run.id + "/artifacts");
    const art = (arts.artifacts || []).filter(function (a) {
      return !a.expired && String(a.name).indexOf("app-debug") === 0;
    })[0];
    if (!art) return { success: false, error: "لم أجد ملف APK (app-debug) أو انتهت صلاحيته." };
    return await zipLocation(env, base, art);
  } catch (e) {
    return { success: false, error: explain(e) };
  }
}
