import { cors, json } from "./utils.js";
import { handleText } from "./text.js";
import { handleImageGen, handleImageAnalyze, handleImageEdit } from "./image.js";
import { handleAudioTts, handleAudioStt } from "./audio.js";
import { handleVideoGen, handleVideoAnalyze } from "./video.js";

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({
        status: "ok", service: "CHAD A.V.S Brain", version: "0.2.0",
        capabilities: ["text", "code", "image", "image_analyze", "image_edit", "audio_tts", "audio_stt", "video", "video_analyze"],
      });
    }

    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return json({ success: false, error: "المسار غير موجود. استخدم POST /api/chat" }, 404);
    }

    let body;
    try { body = await request.json(); }
    catch (e) { return json({ success: false, error: "JSON غير صالح" }, 400); }

    const task = (body.task || body.mode || "text").toString();
    const prompt = (body.prompt || "").toString().trim();
    const imageBase64 = (body.imageBase64 || "").toString();
    const imageMime = (body.imageMime || "image/jpeg").toString();
    const audioBase64 = (body.audioBase64 || "").toString();
    const audioFormat = (body.audioFormat || "mp3").toString();
    const voice = (body.voice || "alloy").toString();
    const videoMeta = (body.videoMeta || "").toString();

    try {
      switch (task) {
        case "text":
        case "code":
          return await handleText(task, prompt);
        case "image":
          return await handleImageGen(prompt);
        case "image_analyze":
          return await handleImageAnalyze(prompt, imageBase64, imageMime, env);
        case "image_edit":
          return await handleImageEdit(prompt, imageBase64, imageMime);
        case "audio_tts":
          return await handleAudioTts(prompt, voice, env);
        case "audio_stt":
          return await handleAudioStt(prompt, audioBase64, audioFormat, env);
        case "video":
          return await handleVideoGen(prompt);
        case "video_analyze":
          return await handleVideoAnalyze(prompt, imageBase64, imageMime, videoMeta, env);
        default:
          return json({ success: false, error: "نوع المهمة غير مدعوم: " + task }, 400);
      }
    } catch (err) {
      return json({ success: false, error: String(err) }, 500);
    }
  },
};
