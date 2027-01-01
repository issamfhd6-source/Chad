// موجّه النوايا: يختار الوكيل أو الأداة المناسبة تلقائياً من نص الطلب
const ARCH_STRONG = /(مخطط|مخططات|مسقط|خريطة\s*(البيت|المنزل|الشقة|الفيلا|البناء)|floor\s*plan|house\s*plan|blueprint|تمديد(ات)?|شبكة\s*(الصرف|المياه|الكهرباء)|صرف\s*صحي|مجاري|مياه\s*(حلوة|عذبة|مالحة|الشرب)|سباكة|plumbing|electrical\s*(layout|plan|design)|لوحة\s*(الكهرباء|توزيع)|توزيع\s*(غرف|الغرف)|تصميم\s*(بيت|منزل|شقة|فيلا|مبنى|عمارة|دار)|رسم\s*(بيت|منزل|شقة|فيلا|مخطط|هندسي)|أساسات|بلاطة|خرسانة|حديد\s*التسليح|عزل\s*(مائي|حراري)|مواد\s*البناء)/i;
const IMAGE_EXPLICIT = /((ولّ?د|أنشئ|انشئ|اصنع|اعمل|ارسم|صمّ?م)\s*(لي\s*)?(صورة|صور|لوحة|شعار|logo|بوستر|ملصق|أيقونة)|generate\s*(an?\s*)?(image|picture)|draw\s*(me\s*)?(an?\s*)?(picture|image)|create\s*(an?\s*)?(image|logo|poster))/i;
const TTS = /(اقرأ|إقرأ|قراءة)\s*.*(بصوت|صوتي)|حوّ?ل\s*.*(إلى|ل)\s*(صوت|كلام)|ولّ?د\s*(لي\s*)?(صوت|تعليق صوتي)|text\s*to\s*speech|\btts\b|انطق/i;
const VIDEO = /(فيديو|مقطع\s*(فيديو|متحرك)|أنيميشن|video\s*(of|about)?|animation)/i;
const DEPLOY = /(workflow|github\s*actions|wrangler|cloudflare|نشر|deploy|release|ci\s*\/?\s*cd|مستودع|repo\b|yaml|yml)/i;
const QA = /(خطأ|اخطاء|أخطاء|error|exception|crash|فشل\s*(البناء|الترجمة)|build\s*failed|unresolved|راجع|مراجعة|review|اختبار|test(s)?\b|bug)/i;
const BUILD_APP = /((أنشئ|انشئ|اعمل|ابنِ|ابني|صمّ?م|برمج|ولّ?د|اكتب|بدي|بدنا|أريد|اريد|عايز|أبي|ابغي|أحتاج|احتاج|سوّ?ي|سوي)\s*(لي\s*|لنا\s*)?(واجهة\s*|شاشة\s*)?(تطبيق|مشروع|برنامج|أب|اب\b|app\b|project)|حزمة|zip)/i;
const MODIFY = /(عدّ?ل|أضف|اضف|غيّ?ر|احذف|أصلح|اصلح|حسّ?ن|حوّ?ل|ضيف|زيد|إضافة|اضافة|تعديل|تغيير|حذف|إصلاح|اصلاح|تحسين|تطوير|ميزة|شاشة\s*جديدة|(شرح|اشرح)\s*(لي\s*)?(ال)?(مشروع|كود|تطبيق)|add\b|change|fix\b|modify|refactor|update|remove|implement|create|explain\s*(the\s*)?project)/i;

export function routeIntent(prompt, ctx) {
  const p = String(prompt || "");
  const c = ctx || {};
  if (ARCH_STRONG.test(p) && !/(تصميم|واجهة|شاشة)\s*(تطبيق|app|ui)/i.test(p)) return { route: "ARCH_ENGINEER", reason: "طلب هندسي/معماري" };
  if (IMAGE_EXPLICIT.test(p)) return { route: "TOOL_IMAGE", reason: "توليد صورة" };
  if (TTS.test(p)) return { route: "TOOL_TTS", reason: "تحويل نص إلى صوت" };
  if (VIDEO.test(p) && /(ولّ?د|أنشئ|انشئ|اصنع|اعمل|generate|create|make)/i.test(p)) return { route: "TOOL_VIDEO", reason: "توليد فيديو" };
  if (c.hasProject && MODIFY.test(p)) return { route: "PACKAGER_AGENT", reason: "تعديل المشروع الحالي" };
  if (BUILD_APP.test(p)) return { route: "PACKAGER_AGENT", reason: "إنشاء تطبيق" };
  if (QA.test(p)) return { route: "QA_AGENT", reason: "فحص أو خطأ" };
  if (DEPLOY.test(p)) return { route: "DEPLOY_AGENT", reason: "نشر وبناء" };
  return { route: "GENERAL_CHAT", reason: "عام" };
}
