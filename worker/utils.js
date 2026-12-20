export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });

export async function pollinationsChat(messages, model = "openai", extra = {}) {
  try {
    const resp = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ model, messages, ...extra }),
    });
    const text = await resp.text();
    if (!resp.ok) return { ok: false, status: resp.status, error: text.slice(0, 500) };
    try { return { ok: true, data: JSON.parse(text) }; }
    catch (e) { return { ok: true, data: { raw: text } }; }
  } catch (e) { return { ok: false, error: String(e) }; }
}

export function extractText(data) {
  if (!data) return "";
  const c = data?.choices?.[0]?.message?.content ?? null;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((x) => x.text || "").join("\n");
  return data.raw || data.content || "";
}

export function buildImageUrl(prompt, seed, width = 1024, height = 1024, model = "flux") {
  const params = new URLSearchParams({
    width: String(width), height: String(height), nologo: "true",
    seed: String(seed), model, referrer: "chadavs",
  });
  return "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?" + params.toString();
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
