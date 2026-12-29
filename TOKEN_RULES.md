# قواعد الحفاظ على حصص المزودين المجانية

## حدود المزودين (ديسمبر 2026)
| المزود | الحد اليومي | ملاحظات |
|---|---|---|
| GitHub Models | ~150 طلب | 4K إخراج/طلب |
| Gemini | ~500 طلب | تقديري |
| Groq | ~1000 طلب | 200K توكن/يوم |
| Cerebras | 1M توكن | تجريبي |
| OpenRouter free | 50 طلب | فشل محسوب |
| HuggingFace | ~30K/شهر | شهري |
| Workers AI | 10K neurons | مشترك |

## التوجيه الذكي (Task Router)
- **code:** github → gemini → mistral → cerebras → groq → ...
- **chat:** gemini → groq → cerebras → github → ...
- **reason:** gemini → github → cerebras → groq → ...
- **vision:** gemini → cf → github → ...

## تقليم السياق (Context Pruning) — إجباري
- ❌ لا ترسل تاريخ محادثة كامل.
- ✅ آخر 4-6 رسائل فقط (Sliding Window).
- ✅ نظّف النص: أزل المسافات الزائدة، التعليقات، الملفات غير ذات الصلة.
- ✅ للمشاريع: أرسل الملفات المعدّلة فقط (CURRENT PROJECT).

## إدارة الحصص (Quota Management)
- `quotaTracker` في Workers KV لكل مزود.
- `fallback` تلقائي عند تجاوز 80%.
- Rate limiter: تأخير بين الطلبات (تجنب 429).
- **لا** إعادة محاولة لا نهائية (OpenRouter يحسب الفشل).

## سلوك AI Agent
- كن مقتضباً: "كود فقط بدون شرح" عند المناسب.
- حدد `maxOutputTokens` لكل مزود (GitHub Models: 3500).
- **بادئة ثابتة** في بداية prompt (للتخزين المؤقت التلقائي).
- لا تعيد إرسال قواعد ثابتة في كل رسالة (PATH/FULL FILE) إذا كانت في السياق.
- حدِّد أولويات: critical > normal > optional.

## تقليل المخرجات
- "أجب بأقل من 300 كلمة."
- "لا تكرر الكود السابق، أظهر التعديلات فقط."
- "كود فقط، بلا شرح."

## عند نفاد الحصة
- المزود يُعاد تعيينه تلقائياً (rolling window / daily).
- `chatFailover` يحوّل للمزود التالي دون انقطاع.
- راقب لوحة المزود: GitHub Models → Settings → Usage.
