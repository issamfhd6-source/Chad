import { chatFailover } from "./providers.js";

const SYS =
  "You are a prompt engineer for text-to-image and text-to-video models. " +
  "Translate the user's request (it may be Arabic) into ONE detailed English prompt. " +
  "Keep EVERY subject, object, color, number, written text, place and action exactly as requested. " +
  "Never replace, drop or invent main subjects. Add only style, lighting and camera details. " +
  "Output only the prompt text, maximum 80 words.";

export async function compileMedia(env, task, prompt) {
  try {
    let sys = SYS;
    if (task === "video") {
      sys += " This is for a short storyboard: describe one consistent main subject, one setting and one visual style that stay the same across all scenes.";
    }
    if (task === "image_edit") {
      sys += " The text is an edit instruction: translate it faithfully as an instruction, do not describe a new scene.";
    }
    const r = await chatFailover(env, [
      { role: "system", content: sys },
      { role: "user", content: String(prompt).slice(0, 1500) }
    ]);
    const t = String(r.content || "")
      .replace(/^["'\s]+|["'\s]+$/g, "")
      .replace(/\s*\n+\s*/g, " ")
      .slice(0, 700);
    return t.length > 10 ? t : "";
  } catch (e) {
    return "";
  }
}
