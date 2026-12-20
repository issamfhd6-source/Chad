import { buildImageUrl, json } from "./utils.js";
import { handleImageAnalyze } from "./image.js";

export async function handleVideoGen(prompt) {
  if (!prompt) return json({ success: false, error: "اكتب وصف الفيديو أولًا" }, 400);
  const scenes = [
    "wide establishing shot, cinematic lighting, " + prompt,
    "medium shot with movement, cinematic, " + prompt,
    "close-up detail, dramatic angle, " + prompt,
    "final dramatic shot, cinematic composition, " + prompt,
  ];
  const baseSeed = Math.floor(Math.random() * 1e9);
  const frames = scenes.map((p, i) => ({
    index: i, prompt: p, url: buildImageUrl(p, baseSeed + i, 1024, 576),
  }));
  return json({
    success: true, provider: "pollinations-image-storyboard", task: "video",
    content: "تم توليد لوحة مشاهد (Storyboard) من 4 إطارات. سيقوم التطبيق بدمجها في فيديو MP4 قصير.",
    frames, fps: 15, secondsPerFrame: 1,
    note: "الفيديو الناتج 4 ثوانٍ بدقة 480p لتوفير الموارد.",
  });
}

export async function handleVideoAnalyze(prompt, imageBase64, imageMime, videoMeta, env) {
  if (!imageBase64) return json({ success: false, error: "لم يتم استخراج إطار من الفيديو" }, 400);
  const q = (prompt || "حلل هذا الفيديو بناءً على الإطار الممثل له.") + "\nمعلومات الفيديو: " + (videoMeta || "غير متاحة");
  return await handleImageAnalyze(q, imageBase64, imageMime, env);
}
