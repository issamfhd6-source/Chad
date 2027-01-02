// Architect -> Builder + Checkpoint Handoff (Multi-Agent Relay) stored in CHAD_KV
import { handleQuota } from "./quota.js";

const KV_KEY = "handoff_state_v1";

export const ARCHITECT_SPEC_PROMPT = [
  "ARCHITECT RELAY RULE: Keep every Kotlin file small and complete (target 50-100 lines, NEVER exceed 110 lines per file).",
  "Split UI, ViewModel/State, and Data/Store into separate focused files so output never truncates mid-line.",
  "Keep shared class/function/key names consistent across all files.",
  "ALWAYS include explicit imports for DataStore/Flow: androidx.datastore.preferences.core.edit, kotlinx.coroutines.flow.first."
].join(" ");

function hasKv(env) {
  return !!(env && env.CHAD_KV && typeof env.CHAD_KV.get === "function" && typeof env.CHAD_KV.put === "function");
}

function extractSymbols(content) {
  const syms = [];
  const re = /\b(?:class|object|interface|fun)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
  const s = String(content || "");
  let m;
  while ((m = re.exec(s)) !== null) {
    if (!syms.includes(m[1])) syms.push(m[1]);
    if (syms.length >= 6) break;
  }
  return syms;
}

export async function loadHandoff(env) {
  if (!hasKv(env)) return null;
  try {
    const raw = await env.CHAD_KV.get(KV_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" ? obj : null;
  } catch (e) {
    return null;
  }
}

export async function clearHandoff(env) {
  if (!hasKv(env)) return false;
  try {
    if (typeof env.CHAD_KV.delete === "function") await env.CHAD_KV.delete(KV_KEY);
    else await env.CHAD_KV.put(KV_KEY, "");
    return true;
  } catch (e) {
    return false;
  }
}

export async function recordBuildCheckpoint(env, info) {
  const files = Array.isArray(info && info.files) ? info.files : [];
  const ktFiles = files.filter(function (f) { return f && /\.kt$/.test(String(f.path || "")); });
  const done = ktFiles.map(function (f) {
    const content = String(f.content || "");
    return {
      path: String(f.path),
      lines: content.split("\n").length,
      symbols: extractSymbols(content)
    };
  });
  const pending = Array.isArray(info && info.issues) ? info.issues.slice(0, 8).map(String) : [];
  const state = {
    projectName: String((info && info.projectName) || "project").slice(0, 60),
    goal: String((info && info.prompt) || "").slice(0, 350),
    done: done,
    pending: pending,
    lastProvider: String((info && info.provider) || "unknown"),
    switchedFrom: Array.isArray(info && info.switched) ? info.switched.map(function (x) { return x.provider + " (" + x.reason + ")"; }) : [],
    quotaCritical: !!(info && info.quotaCritical),
    updatedAt: new Date().toISOString()
  };
  if (hasKv(env)) {
    try {
      await env.CHAD_KV.put(KV_KEY, JSON.stringify(state), { expirationTtl: 86400 * 3 });
    } catch (e) {}
  }
  return state;
}

export function buildHandoffBrief(state) {
  if (!state || !Array.isArray(state.done) || !state.done.length) return "";
  const lines = [
    "=== COMMAND HANDOFF REPORT (تقرير القيادة والتسليم) ===",
    "Project: " + (state.projectName || "project"),
    "Goal: " + (state.goal || ""),
    "Previous Provider: " + (state.lastProvider || "unknown") + (state.quotaCritical ? " [LOW QUOTA <= 25%]" : "")
  ];
  if (state.switchedFrom && state.switchedFrom.length) {
    lines.push("Switched From: " + state.switchedFrom.join(" | "));
  }
  lines.push("Completed Files (KEEP EXACT CLASS/FUNCTION NAMES):");
  state.done.forEach(function (d) {
    const symTxt = Array.isArray(d.symbols) && d.symbols.length ? " [" + d.symbols.join(", ") + "]" : "";
    lines.push("- " + d.path + " (" + d.lines + " lines)" + symTxt);
  });
  if (Array.isArray(state.pending) && state.pending.length) {
    lines.push("Issues/Pending To Fix FIRST:");
    state.pending.forEach(function (p) { lines.push("- " + p); });
  }
  lines.push("Continue from this exact report. Do NOT rebuild completed files unless fixing a listed issue.");
  lines.push("=== END HANDOFF REPORT ===");
  return lines.join("\n");
}

export async function isQuotaCritical(env, providerId) {
  try {
    const rep = await handleQuota({ action: "summary" }, env);
    const id = String(providerId || "").toLowerCase();
    const alerts = Array.isArray(rep && rep.lowAlerts) ? rep.lowAlerts : [];
    return alerts.some(function (a) {
      const p = String((a && (a.provider || a.id)) || "").toLowerCase();
      return p && (id.indexOf(p) >= 0 || p.indexOf(id.split(":")[0]) >= 0);
    });
  } catch (e) {
    return false;
  }
}

export async function handleHandoff(body, env) {
  const action = String((body && body.action) || "get").toLowerCase();
  if (action === "clear") {
    await clearHandoff(env);
    return { success: true, action: "clear", message: "تم مسح تقرير التسليم." };
  }
  const st = await loadHandoff(env);
  return {
    success: true,
    action: "get",
    hasHandoff: !!st,
    handoff: st,
    brief: st ? buildHandoffBrief(st) : ""
  };
}

export function buildArchitectReviewPrompt(state) {
  const brief = buildHandoffBrief(state);
  return [
    "You are the LEAD ARCHITECT performing the FINAL pre-publish review.",
    "Read the builder's handoff report below carefully. Verify consistency of classes, functions, imports (especially androidx.datastore.preferences.core.edit and kotlinx.coroutines.flow.first), and balanced braces.",
    "If any issue is listed, fix ONLY the affected file(s) and output them completely in === FILE: path === ... === END === format.",
    "If everything is clean, reply with: APPROVED_FOR_PUBLISH",
    "",
    brief
  ].join("\n");
}
