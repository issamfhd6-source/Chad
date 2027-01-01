const GH = "https://api.github.com";
const PREFIX = "chad-app-";
const VALID_REPO_RE = /^chad-app-[a-z0-9-]{1,30}$/;

function cleanErr(e, action) {
  const s = e && e.status ? e.status : 0;
  const msg = e && e.message ? String(e.message) : "خطأ غير معروف";
  if (s === 401) {
    return "توكن GitHub غير صالح أو منتهي. جدّد GH_PUBLISH_TOKEN في إعدادات Worker.";
  }
  if (s === 403) {
    if (action === "delete") {
      return "صلاحية الحذف غير متوفرة في GH_PUBLISH_TOKEN (403). فعّل صلاحية delete_repo (في Classic Token) أو Administration: Read and write (في Fine-grained Token) حتى يعمل الحذف على GitHub.";
    }
    return "صلاحيات GH_PUBLISH_TOKEN غير كافية (403): " + msg;
  }
  if (s === 404) {
    return "المشروع غير موجود على GitHub أو تم حذفه مسبقاً.";
  }
  if (s === 422) {
    return "رفض GitHub الاسم أو التعديل (غالباً الاسم مستخدم مسبقاً أو غير صالح): " + msg;
  }
  return "خطأ GitHub: " + msg;
}

export function validateRepoName(raw) {
  const name = String(raw || "").trim();
  if (!name) {
    return { ok: false, error: "اسم المشروع فارغ." };
  }
  if (!name.startsWith(PREFIX)) {
    return { ok: false, error: "يجب أن يبدأ اسم المشروع بـ chad-app- لحماية مستودع تشاد الأساسي وبقية مستودعاتك." };
  }
  if (/[A-Z]/.test(name)) {
    return { ok: false, error: "يرفض GitHub الحروف الإنجليزية الكبيرة في أسماء المشاريع هنا. استخدم حروفاً صغيرة فقط." };
  }
  if (/[^a-z0-9-]/.test(name)) {
    return { ok: false, error: "المسموح فقط: حروف إنجليزية صغيرة (a-z) وأرقام (0-9) وشرطة (-). لا مسافات ولا عربية ولا شرطة سفلية." };
  }
  if (!VALID_REPO_RE.test(name)) {
    return { ok: false, error: "الطول غير مقبول. يجب أن يكون بعد chad-app- بين 1 و 30 محرفاً." };
  }
  if (name.endsWith("-") || name.includes("--")) {
    return { ok: false, error: "لا يجب أن ينتهي الاسم بشرطة (-) أو يحتوي على شرطتين متتاليتين (--)." };
  }
  return { ok: true, name: name };
}

async function ghReq(env, method, path, body) {
  const r = await fetch(GH + path, {
    method: method,
    headers: {
      Authorization: "Bearer " + env.GH_PUBLISH_TOKEN,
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
    const err = new Error((j && j.message) || ("HTTP " + r.status));
    err.status = r.status;
    throw err;
  }
  return j;
}

export async function handleProjects(body, env) {
  if (!env || !env.GH_PUBLISH_TOKEN) {
    return { success: false, error: "GH_PUBLISH_TOKEN غير مضبوط في إعدادات Worker." };
  }
  const action = String((body && body.action) || "list").toLowerCase();

  if (action === "validate") {
    const v = validateRepoName(body && body.name);
    return v.ok ? { success: true, valid: true, name: v.name } : { success: true, valid: false, error: v.error };
  }

  try {
    if (action === "list") {
      const repos = await ghReq(env, "GET", "/user/repos?per_page=100&sort=updated&affiliation=owner");
      const list = (Array.isArray(repos) ? repos : [])
        .filter(function (r) { return r && typeof r.name === "string" && r.name.startsWith(PREFIX); })
        .map(function (r) {
          return {
            name: r.name,
            fullName: r.full_name || r.name,
            description: r.description || "",
            url: r.html_url || "",
            updatedAt: r.updated_at || "",
            isPrivate: !!r.private
          };
        });
      return { success: true, action: "list", count: list.length, projects: list };
    }

    if (action === "rename") {
      const oldV = validateRepoName(body && body.oldName);
      if (!oldV.ok) return { success: false, status: 400, error: "الاسم الحالي غير مسموح: " + oldV.error };
      const newV = validateRepoName(body && body.newName);
      if (!newV.ok) return { success: false, status: 400, error: newV.error };
      if (oldV.name === newV.name) {
        return { success: false, status: 400, error: "الاسم الجديد مطابق للاسم الحالي." };
      }
      const user = await ghReq(env, "GET", "/user");
      const owner = user && user.login;
      if (!owner) return { success: false, status: 500, error: "تعذر تحديد اسم حساب GitHub." };
      const updated = await ghReq(env, "PATCH", "/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(oldV.name), { name: newV.name });
      return {
        success: true,
        action: "rename",
        oldName: oldV.name,
        newName: updated.name || newV.name,
        url: updated.html_url || "",
        message: "تم تغيير اسم المشروع على GitHub إلى " + (updated.name || newV.name)
      };
    }

    if (action === "delete") {
      const v = validateRepoName(body && body.name);
      if (!v.ok) return { success: false, status: 400, error: v.error };
      if (body.confirm !== true) {
        return { success: false, status: 400, error: "يلزم تأكيد الحذف قبل تنفيذ حذف المشروع من GitHub." };
      }
      const user = await ghReq(env, "GET", "/user");
      const owner = user && user.login;
      if (!owner) return { success: false, status: 500, error: "تعذر تحديد اسم حساب GitHub." };
      await ghReq(env, "DELETE", "/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(v.name));
      return {
        success: true,
        action: "delete",
        name: v.name,
        message: "تم حذف المشروع " + v.name + " من GitHub نهائياً."
      };
    }

    return { success: false, status: 400, error: "الإجراء غير مدعوم: " + action };
  } catch (e) {
    return { success: false, status: e && e.status ? e.status : 500, error: cleanErr(e, action) };
  }
}
