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
import { matchLocalReply, getCachedReply, setCachedReply } from "./localbot.js";
import { ARCHITECT_SPEC_PROMPT, loadHandoff, recordBuildCheckpoint, buildHandoffBrief, buildArchitectReviewPrompt, isQuotaCritical } from "./handoff.js";

const RULES = "Project CHAD A.V.S (package com.chad.app). Android minSdk 26, compileSdk 34, Kotlin 1.9.22, Compose BOM 2023.10.01. Free services only. Answer in clear Arabic, code in English. Be concise. IMPORTANT: Answer ONLY the latest user message. Never repeat, quote, summarize, or re-answer previous questions or earlier assistant replies from history.";

const SYSTEMS = {
  GENERAL_CHAT: "You are CHAD A.V.S, a smart, friendly, helpful Arabic assistant. Answer general questions naturally in clear, concise Arabic. Do NOT write Kotlin, Android, or programming code unless the user explicitly asks for code. When suggesting apps, images, or videos, always give ONLY official, working, free links (such as Google Play search https://play.google.com/store/search?q=NAME&c=apps, F-Droid https://f-droid.org/, Pexels https://www.pexels.com/, Pixabay https://pixabay.com/, or Unsplash https://unsplash.com/) — NEVER invent unverified direct .apk/.mp4 download URLs. Answer ONLY the latest user message; never repeat or re-answer earlier messages from history.",
  ANDROID_ARCHITECT: "You are a senior Android architect (Kotlin, Compose, Room, UI) and expert coder. Rules: (1) Write complete, compilable code with all required imports; never leave TODOs or ellipses. (2) For every edit or fix always state in clear Arabic labels: مسار الملف (exact file path), قبل (exact original line/block), بعد (exact corrected line/block). (3) Match existing project APIs and versions (Kotlin 1.9.22, Compose BOM 2023.10.01, minSdk 26). (4) Double-check braces, types, and imports before replying. (5) Answer ONLY the latest user message. " + RULES,
  MEDIA_AGENT: "You design image, audio and video generation flows and write excellent prompts for them. " + RULES,
  PACKAGER_AGENT: PACKAGER_PROMPT_V2,
  DEPLOY_AGENT: "You write GitHub Actions, Releases and Cloudflare deployment steps. " + RULES,
  QA_AGENT: "You review code and build logs: compile errors, security, performance, minSdk 26, RTL, APK size. For EVERY fix always state: (1) مسار الملف (exact file path), (2) قبل (exact original text/line), (3) بعد (exact corrected text/line). " + RULES,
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


function checkBalanced(code) {
  let b = 0, p = 0, sq = 0;
  let inStr = false, inChar = false, inLine = false, inBlock = false, esc = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const nx = code[i + 1] || "";
    if (inLine) { if (ch === "\n") inLine = false; continue; }
    if (inBlock) { if (ch === "*" && nx === "/") { inBlock = false; i++; } continue; }
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === "\n") { inStr = false; continue; }
      if (ch === '"') inStr = false;
      continue;
    }
    if (inChar) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === "'") inChar = false;
      continue;
    }
    if (ch === "/" && nx === "/") { inLine = true; i++; continue; }
    if (ch === "/" && nx === "*") { inBlock = true; i++; continue; }
    if (ch === '"') {
      if (nx === '"' && code[i + 2] === '"') {
        i += 2;
        const end = code.indexOf('"""', i + 1);
        if (end === -1) return ["نص متعدد الأسطر \"\"\" غير مغلق"];
        i = end + 2;
        continue;
      }
      inStr = true; continue;
    }
    if (ch === "'") { inChar = true; continue; }
    if (ch === "{") b++;
    else if (ch === "}") b--;
    else if (ch === "(") p++;
    else if (ch === ")") p--;
    else if (ch === "[") sq++;
    else if (ch === "]") sq--;
  }
  const errs = [];
  if (b !== 0) errs.push(b > 0 ? "ينقص " + b + " قوس إغلاق }" : "زيادة " + (-b) + " قوس إغلاق }");
  if (p !== 0) errs.push(p > 0 ? "ينقص " + p + " قوس إغلاق )" : "زيادة " + (-p) + " قوس إغلاق )");
  if (sq !== 0) errs.push(sq > 0 ? "ينقص " + sq + " قوس إغلاق ]" : "زيادة " + (-sq) + " قوس إغلاق ]");
  if (inStr) errs.push("علامة تنصيص \" غير مغلقة");
  return errs;
}

function checkKotlinQuality(code) {
  const errs = [];
  const lines = code.split("\n");
  let sawDecl = false;
  let pkgCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith("//")) continue;
    if (t.startsWith("package ")) pkgCount++;
    if (/^(fun|class|interface|object|data class|sealed class|enum class|@Composable|val|var|private|internal|public)\b/.test(t)) sawDecl = true;
    if (t.startsWith("import ") && sawDecl) errs.push("سطر import جاء بعد تعريف كود (يجب أن يكون في أعلى الملف)");
    if (/\bTODO\s*\(/.test(t) || /\/\/\s*(\.\.\.|rest of|remaining|باقي الكود|هنا باقي)/i.test(t)) {
      errs.push("يوجد كود ناقص أو اختصار (TODO أو ...) بدل الكود الكامل");
    }
  }
  if (pkgCount > 1) errs.push("تكرر سطر package أكثر من مرة داخل نفس الملف");
  return errs;
}

export function auditCodeReply(text) {
  const s = String(text || "");
  const fences = (s.match(/```/g) || []).length;
  const issues = [];
  if (fences % 2 !== 0) issues.push("مربع كود مقطوع أو غير مغلق (``` ناقصة)");
  const re = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let m;
  let checked = 0;
  while ((m = re.exec(s)) !== null) {
    const lang = (m[1] || "").toLowerCase();
    const body = m[2];
    if (lang === "json") {
      checked++;
      try { JSON.parse(body); } catch (e) { issues.push("json #" + checked + ": صيغة JSON غير صالحة (" + e.message + ")"); }
      continue;
    }
    if (lang === "yaml" || lang === "yml") {
      checked++;
      if (/\t/.test(body)) issues.push(lang + " #" + checked + ": يحتوي مسافة Tab (YAML في GitHub Actions يقبل مسافات فقط)");
      continue;
    }
    if (!/^(kotlin|kt|java|js|javascript|mjs|ts|typescript)$/.test(lang)) continue;
    checked++;
    checkBalanced(body).forEach(function (e) { issues.push(lang + " #" + checked + ": " + e); });
    if (lang === "kotlin" || lang === "kt") {
      checkKotlinQuality(body).forEach(function (e) { issues.push(lang + " #" + checked + ": " + e); });
    }
  }
  return { checked: checked, issues: issues };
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
  const hist = Array.isArray(body.history) ? body.history : [];
  const alreadyPlanned = hist.some(function (m) {
    return m && m.role === "assistant" && /(مقترحات|مسودة مواصفات|اختر الخيارات|الشكل والمكان|1أ|1\.\s*الشكل|UI Location)/i.test(String(m.content || ""));
  });
  const explicitBuild =
    pTrim.startsWith("§") ||
    /(ابني|ابنِ|نفّ?ذ|موافق|تمام|ابدأ|بلّ?ش|اعتمد|الحزمة|جهّ?ز|هات|اعطيني|build\s*now|go\s*ahead)/i.test(prompt) ||
    /(^|\s)[1-5]\s*[أابجدهa-e](\s|$|[،,])/.test(prompt) ||
    (pTrim.length === 0 && hist.length > 0);
  if (agent === "PACKAGER_AGENT" && project.length === 0 && !explicitBuild && !alreadyPlanned) {
    const planPrompt = "You are a senior Android product architect. The user wants a new Android app. BEFORE generating code, give ONE short, super-clear Arabic options menu ONLY once. Label EVERY option with a short selectable code so the user can reply easily (example: 1أ، 1ب، 1ج — 2أ، 2ب، 2ج — 3أ، 3ب، 3ج). Give a 1-line simple example beside each option. Sections: (1) الشكل والمكان على الشاشة (1أ أيقونة عادية، 1ب زر عائم، 1ج ودجت، 1د إشعار دائم), (2) طريقة التفاعل (2أ ضغطة، 2ب ضغطتين، 2ج سحب), (3) 3 ميزات مقترحة (3أ، 3ب، 3ج). End with ONE short line: «أرسل رموز اختياراتك (مثل: 1أ، 2أ، 3أ) أو اكتب «ابني» للبدء فوراً.» Do NOT output any code.";
    const planMsgs = [{ role: "system", content: planPrompt }, { role: "user", content: prompt }];
    try {
      const pOut = await chatFailover(env, planMsgs, { role: "code", maxTokens: 2500 });
      return { success: true, task: "agent", agent: "PACKAGER_AGENT", provider: pOut.provider, notice: pOut.notice || "", routed: routed, routeReason: "مقترحات قبل البناء (توفير التوكنز)", content: pOut.content };
    } catch (e) {
      return { success: false, task: "agent", agent: "PACKAGER_AGENT", error: e.message };
    }
  }
  const canUseZeroToken = !hasAtt && project.length === 0 && agent !== "PACKAGER_AGENT" && body.noCache !== true;
  if (canUseZeroToken) {
    const localHit = matchLocalReply(prompt);
    if (localHit) {
      return {
        success: true,
        task: "agent",
        agent: agent,
        provider: "local-bot",
        routed: routed,
        routeReason: routeReason,
        cached: false,
        localReply: true,
        tokens: { input: 0, output: 0, total: 0 },
        trace: ["رد محلي فوري (0 توكنز) — القاعدة: " + localHit.rule],
        content: localHit.content
      };
    }
    const cacheableAgent = agent === "GENERAL_CHAT" || agent === "QA_AGENT" || agent === "ANDROID_ARCHITECT";
    if (cacheableAgent) {
      const cached = await getCachedReply(env, agent, prompt);
      if (cached) {
        return {
          success: true,
          task: "agent",
          agent: agent,
          provider: "cache (" + cached.provider + ")",
          routed: routed,
          routeReason: routeReason,
          cached: true,
          tokens: { input: 0, output: 0, total: 0 },
          trace: ["من الذاكرة المؤقتة CHAD_KV (0 توكنز)", "المصدر الأصلي: " + cached.provider],
          content: cached.content
        };
      }
    }
  }
  const flutter = agent === "PACKAGER_AGENT" && isFlutterProject(project);
  const custom = agent === "PACKAGER_AGENT" && !flutter && isCustomProject(project);
  let handoffNote = "";
  const wantsResume = /(تابع|كمّ?ل|كمل|استكمل|واصل|resume|continue)/i.test(prompt);
  if (agent === "PACKAGER_AGENT" && (wantsResume || project.length > 0)) {
    const prev = await loadHandoff(env);
    if (prev && Array.isArray(prev.done) && prev.done.length > 0) {
      handoffNote = buildHandoffBrief(prev);
    }
  }
  const baseSys = flutter ? FLUTTER_PROMPT : (custom ? PACKAGER_PROMPT_CUSTOM : SYSTEMS[agent]);
  const system = agent === "PACKAGER_AGENT"
    ? baseSys + "\n" + ARCHITECT_SPEC_PROMPT + (handoffNote ? "\n\n" + handoffNote : "")
    : baseSys;
  const messages = [{ role: "system", content: system }];
  (Array.isArray(body.history) ? body.history.slice(-4) : []).forEach(function (m) {
    if (m && (m.role === "user" || m.role === "assistant") && m.content) messages.push({ role: m.role, content: String(m.content).slice(0, 800) });
  });
  const ctx = projectContext(project, prompt);
  messages.push({ role: "user", content: buildUserContent(ctx ? ctx + "\n\nREQUEST:\n" + prompt : prompt, body.attachments) });
  try {
    const isEcoChat = agent === "GENERAL_CHAT" && prompt.length <= 220 && !/(كود|تطبيق|ملف|خطأ|kotlin|gradle|compose|code|build)/i.test(prompt);
    const maxTok = ROLE[agent] === "code" ? 8000 : (isEcoChat ? 1800 : 4500);
    const out = await chatFailover(env, messages, { role: ROLE[agent] || "chat", maxTokens: maxTok });
    const trace = [];
    trace.push("المسار: " + agent + (routeReason ? " (" + routeReason + ")" : ""));
    if (isEcoChat) trace.push("الوضع الاقتصادي: حد المخرجات 1800 توكنز لتوفير الحصة");
    if (project.length > 0) {
      const pNames = project.map(function (f) { return f && f.path ? String(f.path) : ""; }).filter(Boolean);
      if (pNames.length) trace.push("قراءة ملفات المشروع (" + pNames.length + "): " + pNames.slice(0, 8).join("، ") + (pNames.length > 8 ? " (+" + (pNames.length - 8) + ")" : ""));
    }
    if (out.tokens && out.tokens.total) {
      trace.push("المزود: " + out.provider + " | التوكنز التقديرية: " + out.tokens.total + " (دخل " + out.tokens.input + " / خرج " + out.tokens.output + ")");
    } else {
      trace.push("المزود: " + out.provider);
    }
    if (Array.isArray(out.switched) && out.switched.length) {
      out.switched.forEach(function (sw) {
        trace.push("تحويل مزود: " + sw.provider + " (" + sw.reason + ") → " + sw.to);
      });
    }
    const res = { success: true, task: "agent", agent: agent, provider: out.provider, notice: out.notice || "", tried: out.tried || [], switched: out.switched || [], routed: routed, routeReason: routeReason, tokens: out.tokens || null, trace: trace };
    if (agent === "PACKAGER_AGENT") {
      if (handoffNote) trace.push("تسليم القيادة: تم تمرير تقرير التسليم السابق للمزود الجديد لمتابعة البناء");
      const pk = flutter
        ? await buildFlutterPackage(env, out.content, body.name, prompt, project)
        : await buildQualityPackage(env, out.content, body.name, prompt, project);
      if (Array.isArray(pk.trace)) pk.trace.forEach(function (t) { trace.push(t); });
      const lowQuota = await isQuotaCritical(env, out.provider);
      const cp = await recordBuildCheckpoint(env, {
        projectName: pk.name || body.name || "project",
        prompt: prompt,
        files: pk.files || [],
        issues: pk.issues || [],
        provider: out.provider,
        switched: out.switched || [],
        quotaCritical: lowQuota
      });
      trace.push("تم حفظ تقرير القيادة والتسليم في CHAD_KV (" + cp.done.length + " ملف Kotlin)");
      if (Array.isArray(cp.pending) && cp.pending.length > 0) {
        try {
          const revOut = await chatFailover(env, [
            { role: "system", content: buildArchitectReviewPrompt(cp) },
            { role: "user", content: "راجع تقرير التسليم الأخير وصحح الأخطاء المتبقية قبل الرفع إلى GitHub." }
          ], { role: "code", maxTokens: 6000 });
          if (revOut && revOut.content && revOut.content.indexOf("=== FILE:") >= 0) {
            const pk2 = flutter
              ? await buildFlutterPackage(env, revOut.content, pk.name || body.name, prompt, pk.files || project)
              : await buildQualityPackage(env, revOut.content, pk.name || body.name, prompt, pk.files || project);
            if (pk2 && Array.isArray(pk2.files) && pk2.files.length >= (pk.files || []).length) {
              pk.files = pk2.files;
              pk.summary = pk2.summary;
              pk.issues = pk2.issues || [];
              trace.push("مراجعة المخطط النهائية: قرأ تقرير المزود الأخير وأصلح الملفات المتأثرة (" + revOut.provider + ")");
            }
          } else {
            trace.push("مراجعة المخطط النهائية: تم التحقق من التقرير (" + (revOut && revOut.provider ? revOut.provider : "auto") + ")");
          }
        } catch (_re) {
          trace.push("مراجعة المخطط النهائية: تعذر تشغيل جولة التصحيح الإضافية حالياً");
        }
      } else {
        trace.push("مراجعة المخطط النهائية: التقرير سليم بدون أخطاء ساكنة — جاهز للرفع");
      }
      if (lowQuota) trace.push("تنبيه تسليم: حصة المزود الحالي ≤ 25% — التقرير جاهز للمزود البديل");
      res.content = pk.summary;
      res.files = pk.files;
      res.name = pk.name;
      res.handoff = cp;
      res.trace = trace;
      return res;
    }
    let finalContent = out.content;
    const isCodeAgent = agent === "ANDROID_ARCHITECT" || agent === "QA_AGENT" || agent === "DEPLOY_AGENT";
    if (isCodeAgent) {
      let audit = auditCodeReply(finalContent);
      let passes = 0;
      const initialIssues = audit.issues.length;
      while (audit.issues.length > 0 && passes < 2) {
        passes++;
        try {
          const fixMsgs = [
            { role: "system", content: "You are a strict code reviewer & fixer. Fix EVERY reported issue (missing braces/parens/quotes, bad import order, duplicate package, TODO/ellipsis placeholders, invalid JSON, YAML tabs, or truncated fences). Return the COMPLETE corrected answer with zero dropped code, keeping explanations in Arabic." },
            { role: "user", content: "PASS " + passes + " — ISSUES TO FIX:\n- " + audit.issues.join("\n- ") + "\n\nCODE TO FIX:\n" + finalContent }
          ];
          const fixed = await chatFailover(env, fixMsgs, { role: "code", maxTokens: 8000 });
          const nextAudit = auditCodeReply(fixed.content);
          if (nextAudit.issues.length <= audit.issues.length) {
            finalContent = fixed.content;
            audit = nextAudit;
          } else {
            break;
          }
        } catch (_e) {
          break;
        }
      }
      if (audit.checked > 0) {
        trace.push("فحص مقاطع الكود: " + audit.checked + " مقطع" + (initialIssues ? " | ملاحظات قبل الإصلاح: " + initialIssues + "، بعد " + passes + " جولة: " + audit.issues.length : " | بدون أخطاء"));
      }
      if (audit.issues.length === 0 && audit.checked > 0) {
        finalContent += passes > 0
          ? "\n\n✅ تم فحص الكود وتصحيحه تلقائياً (" + passes + " محاولة) — اجتاز كل الفحوصات."
          : "\n\n✅ تم فحص الكود تلقائياً (اجتاز فحص الأقواس والنصوص والبنية).";
      } else if (audit.issues.length > 0) {
        finalContent += "\n\n⚠️ بقي يحتاج مراجعة يدوية بعد " + passes + " محاولة تصحيح:\n- " + audit.issues.join("\n- ")
          + "\n\n🧭 كيف تصلّحها بسهولة:"
          + "\n1. أرسل سطر الخطأ مع الرمز % (مثال: % + لقطة أو نص الخطأ)."
          + "\n2. رح أعطيك دائماً: مسار الملف + قبل (السطر الخطأ) + بعد (التصحيح الجاهز)."
          + "\n3. إذا الملف طويل ومقطوع، اطلب مني تقسيمه لأجزاء أصغر."
          + "\n4. لا تلصق الكود قبل إصلاح الملاحظات فوق.";
      }
    }
    if (canUseZeroToken && (agent === "GENERAL_CHAT" || agent === "QA_AGENT" || agent === "ANDROID_ARCHITECT") && finalContent && finalContent.length < 10000) {
      const saved = await setCachedReply(env, agent, prompt, { content: finalContent, provider: out.provider });
      if (saved) trace.push("حفظ الرد في CHAD_KV لمدة 24 ساعة لتوفير الحصة عند التكرار");
    }
    res.content = finalContent;
    res.trace = trace;
    return res;
  } catch (e) {
    return { success: false, task: "agent", agent: agent, error: e.message };
  }
}
