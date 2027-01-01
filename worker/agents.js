// المنسّق: يوجّه الطلب تلقائياً إلى الوكيل أو الأداة المناسبة ويجمع النتائج
import { chatFailover } from "./providers.js";
import { buildUserContent } from "./attach.js";
import { projectContext } from "./memory.js";
import { PACKAGER_PROMPT_V2, PACKAGER_PROMPT_CUSTOM, isCustomProject, buildQualityPackage } from "./quality.js";
import { isFlutterProject, FLUTTER_PROMPT, buildFlutterPackage } from "./flutter.js";
import { routeIntent } from "./router.js";
import { wantsDrawing, handleArch, ARCH_SYSTEM } from "./arch.js";
import { tryMedia } from "./mediagen.js";
import { compileMedia } from "./media.js";

const RULES = "Project CHAD A.V.S (package com.chad.app). Android minSdk 26, compileSdk 34, Kotlin 1.9.22, Compose BOM 2023.10.01. Free services only. Answer in clear Arabic, code in English. Be concise. IMPORTANT: Answer ONLY the latest user message. Never repeat, quote, summarize, or re-answer previous questions or earlier assistant replies from history.";

const SYSTEMS = {
  GENERAL_CHAT: "You are CHAD A.V.S, a smart, friendly, helpful Arabic assistant. Answer general questions naturally in clear, concise Arabic. Do NOT write Kotlin, Android, or programming code unless the user explicitly asks for code. Answer ONLY the latest user message; never repeat or re-answer earlier messages from history.",
  ANDROID_ARCHITECT: "You are a senior Android architect (Kotlin, Compose, Room, UI) and expert coder. Rules: (1) Write complete, compilable code with all required imports; never leave TODOs or ellipses. (2) For small edits to existing files give exact BEFORE/AFTER blocks. (3) Match existing project APIs and versions (Kotlin 1.9.22, Compose BOM 2023.10.01, minSdk 26). (4) Double-check braces, types, and imports before replying. (5) Answer ONLY the latest user message. " + RULES,
  MEDIA_AGENT: "You design image, audio and video generation flows and write excellent prompts for them. " + RULES,
  PACKAGER_AGENT: PACKAGER_PROMPT_V2,
  DEPLOY_AGENT: "You write GitHub Actions, Releases and Cloudflare deployment steps. " + RULES,
  QA_AGENT: "You review code and build logs: compile errors, security, performance, minSdk 26, RTL, APK size. Give exact fixes. " + RULES,
  ARCH_ENGINEER: ARCH_SYSTEM
};
export const AGENT_NAMES = Object.keys(SYSTEMS);

const ROLE = { GENERAL_CHAT: "chat", ANDROID_ARCHITECT: "code", PACKAGER_AGENT: "code", QA_AGENT: "code", DEPLOY_AGENT: "code", MEDIA_AGENT: "chat", ARCH_ENGINEER: "reason" };

function ttsText(prompt) {
  const q = /[«"“]([^»"”]{3,})[»"”]/.exec(prompt);
  if (q) return q[1];
  const t = String(prompt).replace(/^\s*(اقرأ|إقرأ|حوّ?ل|ولّ?د|اعمل|أنشئ)[^:：\n]*?(?:[:：]|\bالتالي\b|\bهذا\b)\s*/i, "").trim();
  return (t.length >= 3 ? t : String(prompt)).slice(0, 900);
}

async function toolRoute(env, route, prompt, body) {
  const base = { success: true, task: "agent", agent: "MEDIA_AGENT", routed: true };
  if (route === "TOOL_IMAGE") {
    const used = await compileMedia(env, "image", prompt);
    const r = await tryMedia(env, "image", used || prompt, body);
    if (!r) return Object.assign({}, base, { success: false, error: "تعذر توليد الصورة حالياً. جرّب لاحقاً أو غيّر الوصف." });
    return Object.assign({}, base, { provider: r.provider, imageUrl: r.imageUrl, content: "🎨 تم توليد الصورة." + (used ? "\n\n🎯 الوصف المُستخدم: " + used : "") });
  }
  if (route === "TOOL_TTS") {
    const r = await tryMedia(env, "audio_tts", ttsText(prompt), body);
    if (!r) return Object.assign({}, base, { success: false, error: "تعذر توليد الصوت حالياً (الحصة المجانية). جرّب بنص أقصر أو لاحقاً." });
    return Object.assign({}, base, { provider: r.provider, audioBase64: r.audioBase64, audioMime: r.audioMime, content: "🔊 تم توليد الصوت." });
  }
  return Object.assign({}, base, { provider: "local", content: "🎬 توليد الفيديو متاح من شاشة «الأدوات» (⋮ ثم الأدوات) لأنه يحتاج دمج MP4 على الجهاز." });
}

export async function handleAgent(body, env) {
  const hasAtt = Array.isArray(body.attachments) && body.attachments.length > 0;
  let prompt = String(body.prompt || "").slice(0, 8000);
  if (!prompt && hasAtt) prompt = "حلّل المرفقات وأخبرني بأهم ما فيها";
  if (!prompt) return { success: false, task: "agent", error: "prompt مطلوب" };
  const project = Array.isArray(body.project) ? body.project : [];
  let agent = String(body.agent || "auto").toUpperCase();
  let routed = false;
  let routeReason = "";
  const pTrim = prompt.trim();
  if (pTrim.startsWith("〜") || pTrim.startsWith("~")) { agent = "GENERAL_CHAT"; prompt = pTrim.slice(1).trim() || "مرحباً"; }
  else if (pTrim.startsWith("&.")) { agent = "ARCH_ENGINEER"; prompt = "افتح المحرر"; }
  else if (pTrim === "." && agent === "ARCH_ENGINEER") { prompt = "افتح المحرر"; }
  else if (pTrim.startsWith("&")) { agent = "ARCH_ENGINEER"; prompt = pTrim.slice(1).trim() || "افتح المحرر"; }
  else if (pTrim.startsWith("#")) { agent = "ANDROID_ARCHITECT"; prompt = pTrim.slice(1).trim(); }
  else if (pTrim.startsWith("§")) { agent = "PACKAGER_AGENT"; prompt = pTrim.slice(1).trim(); }
  else if (pTrim.startsWith("%")) { agent = "QA_AGENT"; prompt = pTrim.slice(1).trim(); }
  if (!prompt) prompt = "مرحباً";
  if (!SYSTEMS[agent]) {
    const r = routeIntent(prompt, { hasProject: project.length > 0 });
    routed = true;
    routeReason = r.reason;
    if (r.route.indexOf("TOOL_") === 0 && !hasAtt) {
      const t = await toolRoute(env, r.route, prompt, body);
      t.routeReason = routeReason;
      return t;
    }
    agent = SYSTEMS[r.route] ? r.route : "GENERAL_CHAT";
  }
  if (agent === "ARCH_ENGINEER" && wantsDrawing(prompt)) {
    const a = await handleArch(env, body, prompt);
    a.routed = routed;
    a.routeReason = routeReason;
    return a;
  }
  const flutter = agent === "PACKAGER_AGENT" && isFlutterProject(project);
  const custom = agent === "PACKAGER_AGENT" && !flutter && isCustomProject(project);
  const system = flutter ? FLUTTER_PROMPT : (custom ? PACKAGER_PROMPT_CUSTOM : SYSTEMS[agent]);
  const messages = [{ role: "system", content: system }];
  (Array.isArray(body.history) ? body.history.slice(-4) : []).forEach(function (m) {
    if (m && (m.role === "user" || m.role === "assistant") && m.content) messages.push({ role: m.role, content: String(m.content).slice(0, 800) });
  });
  const ctx = projectContext(project, prompt);
  messages.push({ role: "user", content: buildUserContent(ctx ? ctx + "\n\nREQUEST:\n" + prompt : prompt, body.attachments) });
  try {
    const out = await chatFailover(env, messages, { role: ROLE[agent] || "chat", maxTokens: ROLE[agent] === "code" ? 8000 : 4500 });
    const res = { success: true, task: "agent", agent: agent, provider: out.provider, notice: out.notice || "", tried: out.tried || [], switched: out.switched || [], routed: routed, routeReason: routeReason };
    if (agent === "PACKAGER_AGENT") {
      const pk = flutter
        ? await buildFlutterPackage(env, out.content, body.name, prompt, project)
        : await buildQualityPackage(env, out.content, body.name, prompt, project);
      res.content = pk.summary;
      res.files = pk.files;
      res.name = pk.name;
      return res;
    }
    res.content = out.content;
    return res;
  } catch (e) {
    return { success: false, task: "agent", agent: agent, error: e.message };
  }
}
