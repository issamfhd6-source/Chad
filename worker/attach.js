const MAX_IMAGES = 3;

export function buildUserContent(text, attachments) {
  const list = Array.isArray(attachments) ? attachments.slice(0, 6) : [];
  if (!list.length) return text;
  let t = String(text);
  const images = [];
  const names = [];
  let budget = 30000;
  list.forEach(function (a) {
    if (!a || typeof a !== "object") return;
    const name = String(a.name || "file").replace(/[\r\n]/g, " ").slice(0, 80);
    const data = typeof a.data === "string" ? a.data : "";
    if (a.kind === "image") {
      const mime = /^image\/(jpeg|png|webp)$/.test(String(a.mime || "")) ? String(a.mime) : "image/jpeg";
      if (data.length > 0 && data.length < 700000 && images.length < MAX_IMAGES) {
        images.push({ mime: mime, data: data });
        names.push(name);
      }
    } else if (a.kind === "text" && budget > 0) {
      const c = data.slice(0, Math.min(budget, 14000));
      budget -= c.length;
      t += "\n\n=== ATTACHED FILE: " + name + " ===\n" + c + "\n=== END FILE ===";
    }
  });
  if (!images.length) return t;
  const parts = [{ type: "text", text: t + "\n\n[" + images.length + " attached image(s): " + names.join(", ") + "]" }];
  images.forEach(function (i) {
    parts.push({ type: "image_url", image_url: { url: "data:" + i.mime + ";base64," + i.data } });
  });
  return parts;
}
