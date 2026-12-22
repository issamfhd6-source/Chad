import { chatFailover } from "./providers.js";
import { compileMedia } from "./media.js";
import { cfImage } from "./mediagen.js";

const GEM = "https://generativelanguage.googleapis.com/v1beta/models/";
const MIMES = { mp3: "audio/mp3", mpeg: "audio/mp3", wav: "audio/wav", wave: "audio/wav", m4a: "audio/aac", aac: "audio/aac", mp4: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", aiff: "audio/aiff", "3gp": "audio/aac", amr: "audio/aac" };

function ok(v) {
  return !!v && v !== "none";
}

function short(e) {
  return String(e && e.message ? e.message : e).slice(0, 90);
}

function cleanPrompt(t) {
  return String(t || "").replace(/^["'`\s]+|["'`\s]+$/g, "").replace(/\s*\n+\s*/g, " ").slice(0, 900);
}

function imgPart(body) {
  const b64 = String((body && body.imageBase64) || "");
  if (b64.length < 100) return null;
  const mime = /^image\/(jpeg|png|webp)$/.test(String(body.imageMime || "")) ? String(body.imageMime) : "image/jpeg";
  return { type: "image_url", image_url: { url: "data:" + mime + ";base64," + b64 } };
}

function metaText(m) {
  if (!m) return "";
  if (typeof m === "string") return m.slice(0, 300);
  try { return JSON.stringify(m).slice(0, 300); } catch (e) { return ""; }
}

async function analyze(env, body, kind) {
  const part = imgPart(body);
  if (!part) return { success: false, task: kind, error: "لم تصل صورة صالحة." };
  const q = String(body.prompt || "").trim() || "صف هذه الصورة بالتفصيل، واذكر النصوص والعناصر المهمة فيها.";
  let text = q + "\n\nأجب بنفس لغة السؤال (العربية إن كان السؤال عربياً).";
  if (kind === "video_analyze") {
    text = "This image is a frame taken from a video." + (body.videoMeta ? " Video info: " + metaText(body.videoMeta) + "." : "") + "\n\n" + text;
  }
  const r = await chatFailover(env, [{ role: "user", content: [{ type: "text", text: text }, part] }], { vision: true });
  return { success: true, provider: r.provider, task: kind, content: r.content };
}

async function edit(env, body) {
  const part = imgPart(body);
  if (!part) return { success: false, task: "image_edit", error: "لم تصل صورة صالحة." };
  const instr = String(body.prompt || "").trim();
  if (!instr) return { success: false, task: "image_edit", error: "اكتب التعديل المطلوب." };
  const sys = "You look at an image and an edit instruction. Write ONE detailed English prompt (max 90 words) for a text-to-image model that recreates the image faithfully (subject, composition, colors, style, setting) with the requested edit applied. Keep everything not mentioned in the edit unchanged. Output only the prompt.";
  const r = await chatFailover(env, [
    { role: "system", content: sys },
    { role: "user", content: [{ type: "text", text: "Edit instruction (may be Arabic): " + instr }, part] }
  ], { vision: true, maxTokens: 600 });
  const p = cleanPrompt(r.content);
  const errs = [];
  const img = await cfImage(env, p, errs);
  if (!img) return { success: false, task: "image_edit", error: "تعذر توليد الصورة: " + errs.slice(0, 3).join(" ; ") };
  return {
    success: true,
    provider: img.provider,
    task: "image_edit",
    imageUrl: "data:" + img.mime + ";base64," + img.b64,
    editPrompt: p,
    content: "تم تطبيق التعديل بإعادة توليد الصورة بالذكاء الصنعي (ليس تعديلاً بكسلياً، فقد تختلف التفاصيل).\n\n🎯 الوصف المُستخدم: " + p
  };
}

function parseScenes(text) {
  try {
    const s = String(text).indexOf("{");
    const e = String(text).lastIndexOf("}");
    const j = JSON.parse(String(text).slice(s, e + 1));
    if (Array.isArray(j.scenes)) {
      return j.scenes.map(cleanPrompt).filter(function (x) { return x.length > 10; });
    }
  } catch (x) {}
  return [];
}

async function video(env, body) {
  const idea = String(body.prompt || "").trim();
  if (!idea) return { success: false, task: "video", error: "اكتب فكرة الفيديو." };
  const n = Math.min(6, Math.max(2, parseInt(env.VIDEO_FRAMES, 10) || 4));
  const sys = "You are a storyboard artist for a short silent video. Output ONLY valid JSON: {\"scenes\":[...]} with exactly " + n +
    " detailed English image prompts (max 60 words each). All scenes keep the SAME main subject, setting and visual style, and show a clear progression of the action from start to end. Translate Arabic requests faithfully and never drop a requested subject.";
  let scenes = [];
  try {
    const r = await chatFailover(env, [{ role: "system", content: sys }, { role: "user", content: idea.slice(0, 1200) }], { maxTokens: 1500 });
    scenes = parseScenes(r.content);
  } catch (e) {}
  if (scenes.length < n) {
    const base = (await compileMedia(env, "video", idea)) || idea;
    scenes = [];
    for (let i = 0; i < n; i++) scenes.push(base + ", scene " + (i + 1) + " of " + n + ", the action progresses");
  }
  scenes = scenes.slice(0, n);
  const seed = 1 + Math.floor(Math.random() * 2000000000);
  const errs = [];
  const res = await Promise.all(scenes.map(function (p) { return cfImage(env, p, errs, seed); }));
  const frames = [];
  let prov = "";
  res.forEach(function (r) {
    if (r) {
      frames.push("data:" + r.mime + ";base64," + r.b64);
      prov = r.provider;
    }
  });
  if (frames.length < 2) {
    return { success: false, task: "video", error: "تعذر توليد مشاهد كافية: " + errs.slice(0, 3).join(" ; ") };
  }
  return {
    success: true,
    provider: prov,
    task: "video",
    frames: frames,
    fps: 15,
    secondsPerFrame: 2,
    content: "🎞️ تم توليد " + frames.length + " مشاهد وستُدمج في فيديو.\n\n" + scenes.map(function (s, i) { return (i + 1) + ". " + s; }).join("\n")
  };
}

function audioMime(f) {
  const k = String(f || "").toLowerCase().replace(/^.*[\/.]/, "");
  return MIMES[k] || "audio/mp3";
}

async function stt(env, body) {
  const b64 = String(body.audioBase64 || "");
  if (b64.length < 200) return { success: false, task: "audio_stt", error: "لم يصل ملف صوتي." };
  const errs = [];
  const mime = audioMime(body.audioFormat);
  const q = "Transcribe this audio verbatim in its original language (Arabic stays Arabic). Output only the transcript text. If there are several speakers, label them. If there is no clear speech, say so in one short sentence.";
  if (ok(env.GEMINI_API_KEY)) {
    const models = [];
    [env.GEMINI_MODEL, env.GEMINI_MODEL2, "gemini-2.5-flash", "gemini-2.5-flash-lite"].forEach(function (m) {
      if (m && models.indexOf(m) < 0) models.push(m);
    });
    for (const m of models) {
      try {
        const r = await fetch(GEM + m + ":generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
          body: JSON.stringify({ contents: [{ parts: [{ text: q }, { inline_data: { mime_type: mime, data: b64 } }] }] })
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        const t = parts.map(function (p) { return p.text || ""; }).join("").trim();
        if (!t) throw new Error("empty");
        return { success: true, provider: "gemini-stt:" + m, task: "audio_stt", content: t };
      } catch (e) {
        errs.push(m + ": " + short(e));
      }
    }
  }
  if (env.AI) {
    try {
      const r = await env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio: b64 });
      const t = String((r && r.text) || "").trim();
      if (t) return { success: true, provider: "cf:whisper", task: "audio_stt", content: t };
      errs.push("whisper: empty");
    } catch (e) {
      errs.push("whisper: " + short(e));
    }
  }
  return { success: false, task: "audio_stt", error: "تعذر تفريغ الصوت: " + errs.slice(0, 3).join(" ; ") };
}

export async function handleTool2(env, task, body) {
  try {
    if (task === "image_analyze" || task === "video_analyze") return await analyze(env, body, task);
    if (task === "image_edit") return await edit(env, body);
    if (task === "video") return await video(env, body);
    if (task === "audio_stt") return await stt(env, body);
  } catch (e) {
    return { success: false, task: task, error: "تعذر التنفيذ: " + short(e) };
  }
  return { success: false, task: task, error: "مهمة غير معروفة" };
}
