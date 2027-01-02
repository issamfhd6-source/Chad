import base from "./index.js";
import { handleTool2 } from "./tools2.js";
import { tryMedia, diagMedia } from "./mediagen.js";
import { handleMaint } from "./maint.js";
import { handleKeystore } from "./keystore.js";
import { handleApk } from "./apk.js";
import { handleRepoFix } from "./repofix.js";
import { handlePublish } from "./publish.js";
import { handleProjects } from "./projects.js";
import { handleQuota } from "./quota.js";
import { handleCustomProviders, runDailyFreeScan } from "./custom_providers.js";
import { handleSecrets } from "./secrets.js";
import { handleVersions } from "./versions.js";
import { handleHandoff } from "./handoff.js";
import { handleAppUpdate } from "./updater.js";
import { guard } from "./guard.js";
import { handleAgent, AGENT_NAMES } from "./agents.js";
import { chatFailover, providerStatus } from "./providers.js";
import { compileMedia } from "./media.js";
import { handleFix } from "./fix.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, X-CHAD-Key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
const J = function (o, s) {
  return new Response(JSON.stringify(o), {
    status: s || 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, CORS)
  });
};

const TEXT_SYS = {
  text: "You are a helpful assistant. Answer in the same language as the user, clearly and briefly.",
  code: "You are an expert programmer. Give correct, runnable code and a short explanation in the user's language."
};
const MEDIA_TASKS = ["image", "image_edit", "video"];

function streamJson(ctx, work) {
  const ts = new TransformStream();
  const w = ts.writable.getWriter();
  const enc = new TextEncoder();
  ctx.waitUntil((async function () {
    const t = setInterval(function () { w.write(enc.encode(" ")).catch(function () {}); }, 5000);
    try {
      await w.write(enc.encode(" "));
      let res;
      try {
        res = await work();
      } catch (e) {
        res = { success: false, error: String(e && e.message ? e.message : e) };
      }
      await w.write(enc.encode(JSON.stringify(res)));
    } catch (e) {
    }
    clearInterval(t);
    try { await w.close(); } catch (e) {}
  })());
  return new Response(ts.readable, {
    status: 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, CORS)
  });
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
              const denied = await guard(req, env, u);
              if (denied) return denied;

    if (u.pathname === "/api/agent") {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      if (req.method === "GET") return J({ success: true, agents: AGENT_NAMES });
      let body = {};
      try { body = await req.json(); } catch (e) {}
      return streamJson(ctx, function () { return handleAgent(body, env); });
    }

    if (u.pathname === "/api/fix" && req.method === "POST") {
  let fb = {};
  try { fb = await req.json(); } catch (e) {}
  const fr = await handleFix(fb, env);
  return J(fr, fr.success ? 200 : 500);
}
if (u.pathname === "/api/publish" && req.method === "POST") {
  let pb = {};
  try { pb = await req.json(); } catch (e) {}
  return streamJson(ctx, function () { return handlePublish(pb, env); });
}
if (u.pathname === "/api/repofix" && req.method === "POST") {
  let rb = {};
  try { rb = await req.json(); } catch (e) {}
  return streamJson(ctx, function () { return handleRepoFix(rb, env); });
}
if (u.pathname === "/api/projects" && req.method === "POST") {
  let prb = {};
  try { prb = await req.json(); } catch (e) {}
  const prr = await handleProjects(prb, env);
  return J(prr, prr.success ? 200 : (prr.status || 400));
}
if (u.pathname === "/api/quota") {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  let qb = {};
  if (req.method === "POST") { try { qb = await req.json(); } catch (e) {} }
  const qr = await handleQuota(qb, env);
  return J(qr, qr.success ? 200 : 500);
}
if (u.pathname === "/api/providers") {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  let pb = {};
  if (req.method === "POST") { try { pb = await req.json(); } catch (e) {} }
  const pr = await handleCustomProviders(pb, env);
  return J(pr, pr.success ? 200 : (pr.status || 400));
}
if (u.pathname === "/api/secrets") {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  let sb = {};
  if (req.method === "POST") { try { sb = await req.json(); } catch (e) {} }
  const sr = await handleSecrets(sb, env);
  return J(sr, sr.success ? 200 : (sr.status || 400));
}
if (u.pathname === "/api/diag" || u.pathname === "/api/health") {
  return J({
    ok: true,
    service: "chad-brain",
    version: "4.0-max",
    bindings: {
      hasKV: !!(env && env.CHAD_KV),
      hasAI: !!(env && env.AI),
      hasGitHubToken: !!(env && env.GH_PUBLISH_TOKEN),
      hasAdminToken: !!(env && env.APP_TOKEN)
    },
    endpoints: ["/api/versions", "/api/handoff", "/api/app-update", "/api/secrets", "/api/providers", "/api/repofix", "/api/diag"]
  }, 200);
}
if (u.pathname === "/api/app-update") {
  let cur = u.searchParams.get("versionCode") || "0";
  let refresh = u.searchParams.get("refresh") === "1";
  if (req.method === "POST") {
    try {
      const b = await req.json();
      if (b && b.versionCode != null) cur = String(b.versionCode);
      if (b && b.refresh) refresh = true;
    } catch (e) {}
  }
  return J(await handleAppUpdate(env, cur, refresh), 200);
}
if (u.pathname === "/api/handoff") {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  let hb = {};
  if (req.method === "POST") { try { hb = await req.json(); } catch (e) {} }
  const hr = await handleHandoff(hb, env);
  return J(hr, hr.success ? 200 : (hr.status || 400));
}
if (u.pathname === "/api/versions") {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  let vb = {};
  if (req.method === "POST") { try { vb = await req.json(); } catch (e) {} }
  const vr = await handleVersions(vb, env);
  return J(vr, vr.success ? 200 : (vr.status || 400));
}
if (u.pathname === "/api/apk" && req.method === "POST") {
  let ab = {};
  try { ab = await req.json(); } catch (e) {}
  const ar = await handleApk(ab, env);
  return J(ar, ar.success ? 200 : 500);
}
if (u.pathname === "/api/keystore") {
  const kr = await handleKeystore(req, env);
  return J(kr, kr.success ? 200 : 403);
}
if (u.pathname === "/api/maint" && req.method === "POST") {
  let mb = {};
  try { mb = await req.json(); } catch (e) {}
  const mr = await handleMaint(mb, env);
  return J(mr, 200);
}
if (u.pathname === "/api/mediadiag" && req.method === "POST") {
  let db = {};
  try { db = await req.json(); } catch (e) {}
  return J(await diagMedia(env, db), 200);
}
if (u.pathname === "/api/providers") {
      return J({ success: true, providers: providerStatus(env) });
    }

    if (u.pathname === "/api/chat" && req.method === "POST") {
      const raw = await req.text();
      let body = null;
      try { body = JSON.parse(raw); } catch (e) {}
      const task = body ? String(body.task || body.mode || "") : "";

      if (body && (task === "text" || task === "code")) {
        try {
          const r = await chatFailover(env, [
            { role: "system", content: TEXT_SYS[task] },
            { role: "user", content: String(body.prompt || "").slice(0, 8000) }
          ]);
          return J({
            success: true,
            provider: r.provider,
            task: task,
            content: r.content + (r.notice ? "\n\n⚠️ " + r.notice : "")
          });
        } catch (e) {}
      }

      if (body && ["image_analyze", "image_edit", "video_analyze", "video", "audio_stt"].indexOf(task) >= 0) {
  return J(await handleTool2(env, task, body), 200);
}
let used = "";
      let forward = raw;
      if (body && MEDIA_TASKS.indexOf(task) >= 0 && body.prompt) {
        used = await compileMedia(env, task, String(body.prompt));
        if (used) {
          forward = JSON.stringify(Object.assign({}, body, { prompt: used, originalPrompt: body.prompt }));
        }
      }

      if (body && (task === "image" || task === "audio_tts")) {
  const mp = task === "image" ? (used || String(body.prompt || "")) : String(body.prompt || "");
  const mg = await tryMedia(env, task, mp, body);
  if (mg) {
    if (used) {
      mg.usedPrompt = used;
      mg.originalPrompt = body.prompt;
      mg.content = (mg.content || "") + "\n\n🎯 الوصف المُستخدم: " + used;
    }
    return J(mg, 200);
  }
}
const hh = new Headers(req.headers);
      hh.delete("content-length");
      const res = await base.fetch(new Request(req.url, { method: "POST", headers: hh, body: forward }), env, ctx);
      if (!used) return res;
      try {
        const j = await res.clone().json();
        j.usedPrompt = used;
        j.originalPrompt = body.prompt;
        const line = "🎯 الوصف المُستخدم: " + used;
        j.content = typeof j.content === "string" && j.content ? j.content + "\n\n" + line : line;
        const h = new Headers(res.headers);
        h.delete("content-length");
        return new Response(JSON.stringify(j), { status: res.status, headers: h });
      } catch (e) {
        return res;
      }
    }

    return base.fetch(req, env, ctx);
  },

  async scheduled(event, env, ctx) {
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(runDailyFreeScan(env));
    } else {
      await runDailyFreeScan(env);
    }
  }
};
