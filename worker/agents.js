import { projectContext } from "./memory.js";
import { buildUserContent } from "./attach.js";
import { PACKAGER_PROMPT_V2, PACKAGER_PROMPT_CUSTOM, isCustomProject, buildQualityPackage } from "./quality.js";
import { chatFailover } from "./providers.js";
import { PACKAGER_PROMPT, buildPackage } from "./packager.js";
const RULES = "Project CHAD A.V.S, package com.chad.app. Android minSdk 26, compileSdk 34, Kotlin 1.9.22, Compose BOM 2023.10.01, compiler ext 1.5.8, AGP 8.2.2, Gradle 8.2. Free services only. Never mention Google trademarks in UI text. Answer in clear Arabic, code in English. Prefer small patches; for big files propose a GitHub Actions generator workflow.";
const SYSTEMS = {
  ANDROID_ARCHITECT: "You are a senior Android architect (Kotlin, Compose, Room, UI). " + RULES,
  MEDIA_AGENT: "You design image, audio and video generation flows and prompts. " + RULES,
  PACKAGER_AGENT: PACKAGER_PROMPT_V2,
  DEPLOY_AGENT: "You write GitHub Actions, Releases and Cloudflare deployment steps. " + RULES,
  QA_AGENT: "You review code and build logs: compile errors, security, performance, minSdk 26, RTL, APK size. Give exact fixes. " + RULES
};
export const AGENT_NAMES = Object.keys(SYSTEMS);

function route(p) {
  const s = (p || "").toLowerCase();
  if (/error|exception|failed|فشل|خطأ|review|مراجع|اختبار/.test(s)) return "QA_AGENT";
  if (/workflow|actions|deploy|نشر|release|wrangler/.test(s)) return "DEPLOY_AGENT";
  if (/zip|package|حزمة|مشروع كامل|شجرة/.test(s)) return "PACKAGER_AGENT";
  if (/image|audio|video|صورة|صوت|فيديو|tts/.test(s)) return "MEDIA_AGENT";
  return "ANDROID_ARCHITECT";
}

const CF_MODELS = [
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/zai-org/glm-4.7-flash",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
];

function cfText(r) {
  if (!r) return "";
  if (typeof r === "string") return r;
  if (r.response) return r.response;
  if (r.choices && r.choices[0] && r.choices[0].message) return r.choices[0].message.content || "";
  return "";
}

async function viaWorkersAI(env, messages) {
  if (!env.AI) throw new Error("no AI binding");
  const models = env.CF_MODEL ? [env.CF_MODEL].concat(CF_MODELS) : CF_MODELS;
  const errs = [];
  for (const m of models) {
    try {
      const r = await env.AI.run(m, { messages, max_tokens: 3500 });
      const c = cfText(r);
      if (!c) throw new Error("empty");
      return { provider: "cloudflare-ai:" + m, content: c };
    } catch (e) {
      errs.push(m.split("/").pop() + ": " + String(e.message).slice(0, 80));
    }
  }
  throw new Error(errs.join(" ; "));
}

async function viaPollinations(messages) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openai", messages }),
      signal: ctl.signal
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const c = j.choices[0].message.content;
    if (!c) throw new Error("empty");
    return { provider: "pollinations", content: c };
  } finally {
    clearTimeout(t);
  }
}

async function callLLM(env, messages) {
  const r = await chatFailover(env, messages, { vision: messages.some(function (m) { return Array.isArray(m.content); }) });
  return { provider: r.provider, content: r.content, notice: r.notice, tried: r.tried };
}

export async function handleAgent(body, env) {
  const prompt = String(body.prompt || "").slice(0, 8000);
  if (!prompt) return { success: false, task: "agent", error: "prompt مطلوب" };
  let agent = String(body.agent || "auto").toUpperCase();
  if (!SYSTEMS[agent]) agent = (Array.isArray(body.project) && body.project.length && /(عدل|عدّل|أضف|اضف|غير|غيّر|احذف|أصلح|اصلح|حسن|حسّن|حول|حوّل|add |change|fix|modify|refactor|update|remove|implement|create)/i.test(prompt)) ? "PACKAGER_AGENT" : route(prompt);
  const hist = Array.isArray(body.history) ? body.history.slice(-10) : [];
  const messages = [{ role: "system", content: (agent === "PACKAGER_AGENT" && isCustomProject(body.project)) ? PACKAGER_PROMPT_CUSTOM : SYSTEMS[agent] }];
  for (const m of hist) {
    if (m && (m.role === "user" || m.role === "assistant") && m.content)
      messages.push({ role: m.role, content: String(m.content).slice(0, 4000) });
  }
  messages.push({ role: "user", content: buildUserContent((projectContext(body.project, prompt) ? projectContext(body.project, prompt) + "\n\nREQUEST:\n" + prompt : prompt), body.attachments) });
  try {
    const out = await callLLM(env, messages);
    if (agent === "PACKAGER_AGENT") {
  const pk = await buildQualityPackage(env, out.content, body.name, prompt, body.project);
  return { success: true, task: "agent", agent, provider: out.provider, notice: out.notice || "", tried: out.tried || [], content: pk.summary, files: pk.files, name: pk.name };
}
return { success: true, task: "agent", agent, provider: out.provider, notice: out.notice || "", tried: out.tried || [], content: out.content };
  } catch (e) {
    return { success: false, task: "agent", agent, error: e.message };
  }
}
