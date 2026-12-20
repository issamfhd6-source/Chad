import { pollinationsChat, extractText, base64ToBytes, json } from "./utils.js";

export async function handleAudioTts(prompt, voice, env) {
  if (!prompt) return json({ success: false, error: "اكتب النص المراد تحويله إلى صوت" }, 400);

  const r = await pollinationsChat([
    { role: "system", content: "أنت محرك تحويل نص إلى كلام. انطق النص التالي حرفيًا بوضوح وبصوت طبيعي." },
    { role: "user", content: prompt },
  ], "openai-audio", { modalities: ["text", "audio"], audio: { voice, format: "mp3" } });

  let audioBase64 = "";
  let content = "";
  let provider = "pollinations-audio";

  if (r.ok) {
    const msg = r.data?.choices?.[0]?.message;
    audioBase64 = msg?.audio?.data || r.data?.choices?.[0]?.audio?.data || r.data?.audio?.data || "";
    content = extractText(r.data) || msg?.audio?.transcript || "";
  }
  if (audioBase64.startsWith("data:")) audioBase64 = audioBase64.split(",")[1] || "";

  if (!audioBase64 && env?.AI) {
    try {
      const aiResp = await env.AI.run("@cf/myshell-ai/melotts", { prompt, lang: "ar" });
      if (aiResp?.audio) { audioBase64 = aiResp.audio; provider = "cloudflare-melotts"; content = "تم توليد الصوت."; }
    } catch (e) {}
  }

  if (!audioBase64) return json({ success: false, error: "تعذر توليد الصوت المجاني حاليًا. جرّب نصًا أقصر أو أعد المحاولة.", raw: content }, 502);
  return json({ success: true, provider, task: "audio_tts", content: content || "تم توليد الصوت بنجاح.", audioBase64, audioMime: "audio/mpeg" });
}

export async function handleAudioStt(prompt, audioBase64, audioFormat, env) {
  if (!audioBase64) return json({ success: false, error: "ارفع ملف صوتي أولًا" }, 400);
  const q = prompt || "حوّل الصوت التالي إلى نص مكتوب بدقة، واكتب النص فقط.";
  const fmt = (audioFormat || "mp3").toLowerCase();
  const inputFmt = fmt === "wav" ? "wav" : "mp3";

  const r = await pollinationsChat([{
    role: "user",
    content: [
      { type: "text", text: q },
      { type: "input_audio", input_audio: { data: audioBase64, format: inputFmt } },
    ],
  }], "openai-audio", { modalities: ["text"] });

  let content = r.ok ? extractText(r.data) : "";
  let provider = "pollinations-audio-stt";

  if (!content && env?.AI) {
    try {
      const bytes = base64ToBytes(audioBase64);
      const aiResp = await env.AI.run("@cf/openai/whisper", { audio: Array.from(bytes) });
      content = aiResp?.text || "";
      provider = "cloudflare-whisper";
    } catch (e) {}
  }

  if (!content) return json({ success: false, error: "تعذر تفريغ الصوت. استخدم MP3/WAV قصيرًا أو فعّل Workers AI." }, 502);
  return json({ success: true, provider, task: "audio_stt", content });
}
