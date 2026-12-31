const MAX_IMAGES = 5;
const MAX_AUDIO = 2;

function audioFormat(mime, name) {
  const m = String(mime || "").toLowerCase();
  const n = String(name || "").toLowerCase();
  if (m.includes("wav") || n.endsWith(".wav")) return "wav";
  if (m.includes("ogg") || n.endsWith(".ogg")) return "ogg";
  if (m.includes("flac") || n.endsWith(".flac")) return "flac";
  if (m.includes("aac") || n.endsWith(".aac")) return "aac";
  if (m.includes("m4a") || m.includes("mp4") || n.endsWith(".m4a")) return "m4a";
  if (m.includes("webm") || n.endsWith(".webm")) return "webm";
  return "mp3";
}

export function buildUserContent(text, attachments) {
  const list = Array.isArray(attachments) ? attachments.slice(0, 6) : [];
  if (!list.length) return text;
  let t = String(text);
  const images = [];
  const audios = [];
  const names = [];
  const audioNames = [];
  let budget = 80000;
  list.forEach(function (a) {
    if (!a || typeof a !== "object") return;
    const name = String(a.name || "file").replace(/[\r\n]/g, " ").slice(0, 80);
    const data = typeof a.data === "string" ? a.data : "";
    if (a.kind === "image") {
      const mime = /^image\/(jpeg|png|webp)$/.test(String(a.mime || "")) ? String(a.mime) : "image/jpeg";
      if (data.length > 0 && data.length < 1600000 && images.length < MAX_IMAGES) {
        images.push({ mime: mime, data: data });
        names.push(name);
      }
    } else if (a.kind === "audio") {
      if (data.length > 0 && data.length < 4800000 && audios.length < MAX_AUDIO) {
        audios.push({ data: data, format: audioFormat(a.mime, name) });
        audioNames.push(name);
      }
    } else if (a.kind === "text" && budget > 0) {
      const c = data.slice(0, Math.min(budget, 40000));
      budget -= c.length;
      t += "\n\n=== ATTACHED FILE: " + name + " ===\n" + c + "\n=== END FILE ===";
    }
  });
  if (!images.length && !audios.length) return t;
  const notes = [];
  if (images.length) notes.push(images.length + " attached image(s): " + names.join(", "));
  if (audios.length) notes.push(audios.length + " attached audio file(s): " + audioNames.join(", "));
  const parts = [{ type: "text", text: t + "\n\n[" + notes.join(" | ") + "]" }];
  images.forEach(function (i) {
    parts.push({ type: "image_url", image_url: { url: "data:" + i.mime + ";base64," + i.data } });
  });
  audios.forEach(function (au) {
    parts.push({ type: "input_audio", input_audio: { data: au.data, format: au.format } });
  });
  return parts;
}
