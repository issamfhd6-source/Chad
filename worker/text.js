import { pollinationsChat, extractText, json } from "./utils.js";

export async function handleText(task, prompt) {
  if (!prompt) return json({ success: false, error: "الطلب فارغ" }, 400);

  const system = task === "code"
    ? "أنت مهندس برمجيات خبير في Android (Kotlin، Compose، Room، الواجهات). أجب بالعربية وبكود كامل نظيف مع اسم الملف والتبعيات، دون حشو."
    : "أنت مساعد ذكي عربي مختصر ودقيق. أجب بالعربية الواضحة.";

  const r = await pollinationsChat([
    { role: "system", content: system },
    { role: "user", content: prompt },
  ], "openai");

  let content = r.ok ? extractText(r.data) : "";
  let provider = "pollinations-openai";

  if (!content) {
    provider = "pollinations-get";
    try {
      const full = system + "\n\n" + prompt;
      const resp = await fetch("https://text.pollinations.ai/" + encodeURIComponent(full) + "?model=openai");
      if (resp.ok) content = await resp.text();
    } catch (e) {}
  }

  if (!content) return json({ success: false, error: "تعذر الحصول على رد من المزود المجاني" }, 502);
  return json({ success: true, provider, task, content });
}
