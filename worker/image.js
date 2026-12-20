import { pollinationsChat, extractText, buildImageUrl, base64ToBytes, json } from "./utils.js";

export async function handleImageGen(prompt) {
  if (!prompt) return json({ success: false, error: "اكتب وصف الصورة أولًا" }, 400);
  const url = buildImageUrl(prompt, Math.floor(Math.random() * 1e9));
  return json({ success: true, provider: "pollinations-image", task: "image",
    content: "تم توليد رابط الصورة.", imageUrl: url });
}

export async function handleImageAnalyze(prompt, imageBase64, imageMime, env) {
  if (!imageBase64) return json({ success: false, error: "ارفع صورة أولًا" }, 400);
  const q = prompt || "صف الصورة بالتفصيل واستخرج العناصر والنص إن وجد.";
  const dataUri = `data:${imageMime};base64,${imageBase64}`;

  const r = await pollinationsChat([{
    role: "user",
    content: [
      { type: "text", text: q },
      { type: "image_url", image_url: { url: dataUri } },
    ],
  }], "openai");

  let content = r.ok ? extractText(r.data) : "";
  let provider = "pollinations-vision";

  if (!content && env?.AI) {
    try {
      const bytes = base64ToBytes(imageBase64);
      const aiResp = await env.AI.run("@cf/llava-hf/llava-1.5-7b-hf", {
        image: Array.from(bytes.slice(0, 512 * 1024)), prompt: q,
      });
      content = aiResp?.description || aiResp?.response || JSON.stringify(aiResp);
      provider = "cloudflare-llava";
    } catch (e) {}
  }

  if (!content) return json({ success: false, error: "تعذر تحليل الصورة. جرّب صورة أصغر أو أعد المحاولة." }, 502);
  return json({ success: true, provider, task: "image_analyze", content });
}

export async function handleImageEdit(prompt, imageBase64, imageMime) {
  if (!imageBase64) return json({ success: false, error: "ارفع صورة أولًا" }, 400);
  if (!prompt) return json({ success: false, error: "اكتب التعديل المطلوب" }, 400);
  const dataUri = `data:${imageMime};base64,${imageBase64}`;
  const ask = `حلل الصورة ثم اكتب وصفًا إنجليزيًا دقيقًا ومختصرًا (Prompt) لتوليد صورة جديدة تعكس هذا التعديل: "${prompt}". أخرج الوصف الإنجليزي فقط بدون شرح.`;

  const r = await pollinationsChat([{
    role: "user",
    content: [
      { type: "text", text: ask },
      { type: "image_url", image_url: { url: dataUri } },
    ],
  }], "openai");

  let genPrompt = r.ok ? extractText(r.data).trim() : "";
  genPrompt = genPrompt.replace(/^["']|["']$/g, "").replace(/\n+/g, " ").slice(0, 800);
  if (!genPrompt) genPrompt = "Edited version: " + prompt;
  const url = buildImageUrl(genPrompt, Math.floor(Math.random() * 1e9));
  return json({ success: true, provider: "pollinations-vision+image", task: "image_edit",
    content: "تم إنشاء وصف التعديل وتوليد الصورة.\n" + genPrompt, imageUrl: url, editPrompt: genPrompt });
}
