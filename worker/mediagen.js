const GEM = "https://generativelanguage.googleapis.com/v1beta/models/";
const CF_IMG = [
  "@cf/black-forest-labs/flux-1-schnell",
  "@cf/bytedance/stable-diffusion-xl-lightning",
  "@cf/stabilityai/stable-diffusion-xl-base-1.0"
];
const VOICES = ["Zephyr", "Puck", "Charon", "Kore", "Fenrir", "Leda", "Orus", "Aoede", "Callirrhoe", "Autonoe", "Enceladus", "Iapetus", "Umbriel", "Algieba", "Despina", "Erinome", "Algenib", "Rasalgethi", "Laomedeia", "Achernar", "Alnilam", "Schedar", "Gacrux", "Pulcherrima", "Achird", "Zubenelgenubi", "Vindemiatrix", "Sadachbia", "Sadaltager", "Sulafat"];

function hasKey(v) {
  return !!v && v !== "none";
}

function bytesToB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(s);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function toBytes(r) {
  if (r instanceof Uint8Array) return r;
  if (r instanceof ArrayBuffer) return new Uint8Array(r);
  if (r && typeof r.getReader === "function") return new Uint8Array(await new Response(r).arrayBuffer());
  return null;
}

function wavFromPcm(pcm, rate) {
  const h = new DataView(new ArrayBuffer(44));
  const w = function (o, s) {
    for (let i = 0; i < s.length; i++) h.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  h.setUint32(4, 36 + pcm.length, true);
  w(8, "WAVE");
  w(12, "fmt ");
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true);
  h.setUint16(22, 1, true);
  h.setUint32(24, rate, true);
  h.setUint32(28, rate * 2, true);
  h.setUint16(32, 2, true);
  h.setUint16(34, 16, true);
  w(36, "data");
  h.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length);
  out.set(new Uint8Array(h.buffer), 0);
  out.set(pcm, 44);
  return out;
}

function short(e) {
  return String(e && e.message ? e.message : e).slice(0, 90);
}

async function cfImage(env, prompt, errs, seed) {
  if (!env.AI) {
    errs.push("cf: no AI binding");
    return null;
  }
  const models = env.CF_IMAGE_MODELS
    ? String(env.CF_IMAGE_MODELS).split(",").map(function (x) { return x.trim(); }).filter(Boolean)
    : CF_IMG;
  for (const m of models) {
    try {
      const input = { prompt: String(prompt).slice(0, 1800) };
      if (m.indexOf("flux") >= 0) input.steps = 4;
                if (seed) input.seed = seed;
      const r = await env.AI.run(m, input);
      let b64 = "";
      if (r && typeof r.image === "string" && r.image.length > 1000) {
        b64 = r.image;
      } else {
        const bytes = await toBytes(r);
        if (bytes && bytes.length > 1000) b64 = bytesToB64(bytes);
      }
      if (!b64) throw new Error("empty result");
      const head = atob(b64.slice(0, 12));
      const mime = head.charCodeAt(0) === 0x89 ? "image/png" : "image/jpeg";
      return { provider: "cf:" + m.split("/").pop(), mime: mime, b64: b64 };
    } catch (e) {
      errs.push(m.split("/").pop() + ": " + short(e));
    }
  }
  return null;
}

function findInline(j, kind) {
  const parts = (j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
  for (let i = 0; i < parts.length; i++) {
    const d = parts[i].inlineData || parts[i].inline_data;
    if (d && d.data) {
      const mt = String(d.mimeType || d.mime_type || "");
      if (!kind || mt.indexOf(kind) === 0) return { data: d.data, mime: mt };
    }
  }
  return null;
}

async function geminiImage(env, prompt, errs) {
  if (!hasKey(env.GEMINI_API_KEY) || !env.GEMINI_IMAGE_MODEL) return null;
  const m = env.GEMINI_IMAGE_MODEL;
  try {
    const r = await fetch(GEM + m + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: String(prompt).slice(0, 1500) }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
      })
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const f = findInline(await r.json(), "image");
    if (!f) throw new Error("no image in reply");
    return { provider: "gemini:" + m, mime: f.mime || "image/png", b64: f.data };
  } catch (e) {
    errs.push("gemini-image " + m + ": " + short(e));
    return null;
  }
}

async function geminiTts(env, text, voice, errs) {
  if (!hasKey(env.GEMINI_API_KEY)) {
    errs.push("gemini-tts: no GEMINI_API_KEY");
    return null;
  }
  const models = [];
  [env.GEMINI_TTS_MODEL, "gemini-2.5-flash-preview-tts", "gemini-2.5-flash-tts"].forEach(function (m) {
    if (m && models.indexOf(m) < 0) models.push(m);
  });
  const v = VOICES.filter(function (x) { return x.toLowerCase() === String(voice || "").toLowerCase(); })[0] || "Kore";
  for (const m of models) {
    try {
      const r = await fetch(GEM + m + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "Read aloud naturally: " + text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: v } } }
          }
        })
      });
      if (!r.ok) {
        let detail = "";
        try { detail = String((await r.json()).error.message || "").slice(0, 60); } catch (x) {}
        throw new Error("HTTP " + r.status + " " + detail);
      }
      const f = findInline(await r.json(), "audio");
      if (!f) throw new Error("no audio in reply");
      if (/wav|mpeg|mp3|ogg/i.test(f.mime)) {
        return { provider: "gemini-tts:" + m, mime: f.mime, b64: f.data };
      }
      const rate = parseInt((/rate=(\d+)/.exec(f.mime) || [])[1], 10) || 24000;
      const wav = wavFromPcm(b64ToBytes(f.data), rate);
      return { provider: "gemini-tts:" + m, mime: "audio/wav", b64: bytesToB64(wav) };
    } catch (e) {
      errs.push("tts " + m + ": " + short(e));
    }
  }
  return null;
}

async function runMedia(env, task, prompt, body, errs) {
  if (task === "image") {
    let r = await cfImage(env, prompt, errs);
    if (!r) r = await geminiImage(env, prompt, errs);
    return r;
  }
  if (task === "audio_tts") {
    return await geminiTts(env, String(prompt).slice(0, 900), body && body.voice, errs);
  }
  return null;
}

export async function tryMedia(env, task, prompt, body) {
  const errs = [];
  const r = await runMedia(env, task, prompt, body, errs);
  if (!r) return null;
  if (task === "image") {
    return { success: true, provider: r.provider, task: "image", imageUrl: "data:" + r.mime + ";base64," + r.b64, content: "تم توليد الصورة." };
  }
  return { success: true, provider: r.provider, task: "audio_tts", audioBase64: r.b64, audioMime: r.mime, content: "تم توليد الصوت." };
}

export async function diagMedia(env, body) {
  const task = String((body && body.task) || "audio_tts");
  const errs = [];
  const r = await runMedia(env, task, String((body && body.prompt) || "test"), body, errs);
  return { success: !!r, provider: r ? r.provider : null, size: r ? (r.b64 || "").length : 0, errors: errs };
}

export { cfImage };
