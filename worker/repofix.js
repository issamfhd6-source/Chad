import { handleFix } from "./fix.js";

const GH = "https://api.github.com";

function hdr(env) {
  return {
    Authorization: "Bearer " + env.GH_PUBLISH_TOKEN,
    Accept: "application/vnd.github+json",
    "User-Agent": "chad-brain",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json"
  };
}

async function gh(env, method, path, body) {
  const r = await fetch(GH + path, {
    method: method,
    headers: hdr(env),
    body: body ? JSON.stringify(body) : undefined
  });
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

function b64enc(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(bin);
}

function b64dec(b64) {
  const bin = atob(String(b64).replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function jobLog(env, base, jobId) {
  const r = await fetch(GH + base + "/actions/jobs/" + jobId + "/logs", { headers: hdr(env), redirect: "manual" });
  if (r.status === 301 || r.status === 302 || r.status === 307 || r.status === 308) {
    const loc = r.headers.get("location");
    if (!loc) return "";
    const r2 = await fetch(loc, { headers: { "User-Agent": "chad-brain" } });
    if (!r2.ok) return "";
    return (await r2.text()).slice(-120000);
  }
  if (!r.ok) return "";
  return (await r.text()).slice(-120000);
}

function buildLog(text) {
  const lines = text.split("\n").map(function (l) {
    return l.replace(/\r$/, "").replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z\s?/, "");
  });
  const key = /(^e: |error:|FAILED|went wrong|Unresolved|Execution failed|Could not|not found|Manifest merger|mismatch)/i;
  const sel = lines.filter(function (l) { return key.test(l); }).slice(0, 70);
  const log = sel.concat(["--- tail ---"], lines.slice(-40)).join("\n").slice(-7000);
  return { lines: lines, log: log };
}

async function getFile(env, base, path) {
  try {
    const j = await gh(env, "GET", base + "/contents/" + path.split("/").map(encodeURIComponent).join("/"));
    if (j.encoding !== "base64" || !j.content) return null;
    return { path: path, sha: j.sha, content: b64dec(j.content) };
  } catch (e) {
    return null;
  }
}

function explain(e) {
  if (e.status === 401) return "توكن GitHub غير صالح أو منتهي. جدّد GH_PUBLISH_TOKEN.";
  if (e.status === 403) return "صلاحيات التوكن غير كافية أو تجاوزت حد GitHub: " + e.message;
  if (e.status === 404) return "المستودع غير موجود أو لا يملك التوكن صلاحية عليه.";
  return "خطأ GitHub: " + e.message;
}

export async function handleRepoFix(body, env) {
  if (!env.GH_PUBLISH_TOKEN) return { success: false, error: "لم يُضبط توكن GitHub (GH_PUBLISH_TOKEN) على الخادم." };
  const repo = String(body.repo || "");
  if (!/^chad-app-[a-z0-9-]{1,30}$/.test(repo)) {
    return { success: false, error: "اسم المستودع غير مسموح. الإصلاح متاح فقط لمستودعات chad-app-* التي أنشأها التطبيق." };
  }
  try {
    const me = await gh(env, "GET", "/user");
    const base = "/repos/" + me.login + "/" + repo;
    const actionsUrl = "https://github.com/" + me.login + "/" + repo + "/actions";

    const runs = await gh(env, "GET", base + "/actions/runs?per_page=5");
    const list = runs.workflow_runs || [];
    if (!list.length) return { success: false, error: "لا توجد عمليات بناء بعد. انتظر قليلاً ثم أعد المحاولة." };
    const run = list[0];
    if (run.status !== "completed") return { success: false, error: "البناء ما زال جارياً. انتظر حتى ينتهي ثم أعد المحاولة." };
    if (run.conclusion === "success") {
      return { success: true, fixed: false, message: "آخر بناء ناجح، لا حاجة للإصلاح ✅\nنزّل الـ APK من Artifacts باسم app-debug.", actionsUrl: actionsUrl };
    }
    if (run.conclusion !== "failure") return { success: false, error: "حالة آخر بناء: " + run.conclusion };

    const jobs = await gh(env, "GET", base + "/actions/runs/" + run.id + "/jobs");
    const bad = (jobs.jobs || []).filter(function (j) { return j.conclusion === "failure"; })[0];
    if (!bad) return { success: false, error: "لم أجد مهمة فاشلة بالسجل." };
    const text = await jobLog(env, base, bad.id);
    if (!text) return { success: false, error: "تعذر جلب سجل الخطأ (تأكد أن GH_PUBLISH_TOKEN يملك صلاحية actions: read)." };
    const parsed = buildLog(text);

    let paths = [];
    const re = /app\/[A-Za-z0-9_.\/-]+\.(?:kt|xml|kts)/g;
    const all = parsed.lines.join("\n");
    let m;
    while ((m = re.exec(all)) !== null) {
      if (m[0].indexOf("app/build/") === 0 || paths.indexOf(m[0]) >= 0) continue;
      paths.push(m[0]);
      if (paths.length >= 4) break;
    }
    if (!paths.length) {
      const tree = await gh(env, "GET", base + "/git/trees/main?recursive=1");
      const cand = (tree.tree || []).filter(function (x) {
        return x.type === "blob" && /^app\/.+\.(kt|xml|kts)$/.test(x.path) && x.path.indexOf("app/build/") !== 0;
      }).map(function (x) { return x.path; });
      cand.sort(function (a, b) { return (b.endsWith(".kt") ? 1 : 0) - (a.endsWith(".kt") ? 1 : 0); });
      paths = cand.slice(0, 3);
    }
    if (/build\.gradle|Could not resolve|plugin|dependenc/i.test(parsed.log) && paths.indexOf("app/build.gradle.kts") < 0) {
      paths.push("app/build.gradle.kts");
    }

    const files = [];
    const shas = {};
    for (const p of paths.slice(0, 4)) {
      const f = await getFile(env, base, p);
      if (f) {
        files.push({ path: f.path, content: f.content });
        shas[f.path] = f.sha;
      }
    }
    if (!files.length) return { success: false, error: "لم أجد ملفات مصدر لإصلاحها." };

    const fx = await handleFix({ log: parsed.log, files: files }, env);
    if (!fx.success) return { success: false, error: fx.error || "تعذر توليد إصلاح." };

    const changed = [];
    const note = String(fx.explanation || "fix").replace(/[\r\n"`$\\]/g, " ").slice(0, 60);
    for (const f of fx.files) {
      if (f.path.indexOf("app/") !== 0 || f.path.indexOf("..") >= 0) continue;
      const payload = { message: "autofix: " + note, content: b64enc(f.content) };
      if (shas[f.path]) payload.sha = shas[f.path];
      await gh(env, "PUT", base + "/contents/" + f.path.split("/").map(encodeURIComponent).join("/"), payload);
      changed.push(f.path);
    }
    if (!changed.length) return { success: false, error: "لم يُنتج الوكيل تعديلات صالحة." };
    return { success: true, fixed: true, explanation: fx.explanation || "", files: changed, provider: fx.provider, actionsUrl: actionsUrl };
  } catch (e) {
    return { success: false, error: explain(e) };
  }
}
