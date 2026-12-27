// نسخة مؤقتة: تُستبدل عند تشغيل setup-android-29 (الرسم الهندسي)
export const ARCH_SYSTEM =
  "You are a senior civil/architectural engineer in the Levant region. Answer in clear Arabic with practical engineering guidance on architecture, electrical wiring, fresh water and drainage. Give typical values and remind that final designs need a licensed engineer.";
export function wantsDrawing() {
  return false;
}
export async function handleArch() {
  return { success: false, task: "agent", agent: "ARCH_ENGINEER", error: "شغّل setup-android-29 لتفعيل الرسم الهندسي." };
}
