package com.chad.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private data class ChadHelpSection(val title: String, val body: String)

private val CHAD_HELP_SECTIONS = listOf(
    ChadHelpSection(
        "1. إضافة مزود ذكاء صنعي مجاني جديد",
        "افتح القائمة ⋮ ← «🔌 المزودون المخصصون» ← «+ إضافة».\n" +
            "أدخل: الاسم، رابط الـ Endpoint (يجب أن يبدأ بـ https:// وبصيغة OpenAI-compatible)، اسم الموديل، ومفتاح الـ API.\n" +
            "يُحفظ المزود داخل CHAD_KV ولا يعرض المفتاح النصي أبداً (قناع فقط). اضغط «اختبار» للتأكد قبل الاعتماد."
    ),
    ChadHelpSection(
        "2. الأسرار والمفاتيح وتغيير APP_TOKEN",
        "افتح القائمة ⋮ ← «🔐 الأسرار والمفاتيح».\n" +
            "• يعرض أسماء أسرار GitHub Actions وتاريخ آخر تحديث لها (بدون قيم).\n" +
            "• يحفظ أسرار CHAD_KV بأقنعة فقط.\n" +
            "• لتغيير مفتاح الدخول: اضغط «🔑 تغيير APP_TOKEN الآن» وأدخل مفتاحاً إنجليزياً من 12 محرفاً أو أكثر؛ يتفعّل فوراً على السيرفر والهاتف دون تسجيل خروج.\n" +
            "• للطوارئ إذا نسيت المفتاح: احذف app_token_override_v1 من Cloudflare KV ← CHAD_KV ليعود إلى APP_TOKEN الأساسي."
    ),
    ChadHelpSection(
        "3. تحديث المكتبات وإضافة مكتبات Kotlin / Gradle",
        "افتح القائمة ⋮ ← «🔄 إصدارات المكتبات».\n" +
            "• اضغط «🔍 فحص التحديثات الجديدة» للتحقق من آخر نسخ Compose و Activity و Core-KTX و DataStore و Coroutines من مستودعات Google Maven / Maven Central.\n" +
            "• لا يرقّي التطبيق أي نسخة تلقائياً حتى لا تنكسر المشاريع؛ الترقية تتم بزر «اعتماد» يدوياً.\n" +
            "• لإضافة مكتبة جديدة اضغط «+ مكتبة» بصيغة group:artifact:version."
    ),
    ChadHelpSection(
        "4. تحديث وبناء تطبيق تشاد نفسه (الوركفلوهات الآمنة)",
        "عند تحديث ملفات داخل worker/:\n" +
            "شغّل فقط وركفلو Deploy Worker Only.\n\n" +
            "عند تحديث ملفات داخل app/:\n" +
            "1) شغّل Build CHAD APK.\n" +
            "2) بعد نجاحه شغّل Sign CHAD APK لتنزيل النسخة الموقعة.\n\n" +
            "تحذير هام: لا تشغّل أبداً ملفات setup-android-1 حتى setup-android-30 لأنها تعيد الكتابة فوق تعديلاتك."
    ),
    ChadHelpSection(
        "5. إدارة المشاريع على GitHub",
        "افتح القائمة ⋮ ← «📁 مشاريعي (GitHub)».\n" +
            "يعرض فقط المشاريع التي أنشأها تشاد مع حماية كاملة للمستودعات الأساسية (chad, chad-avs, chad-main, chad-brain).\n" +
            "تستطيع إعادة التسمية (حروف إنجليزية صغيرة وأرقام وشرطة فقط) أو الحذف مع تأكيد صريح."
    ),
    ChadHelpSection(
        "6. عداد الحصة وتنبيه 25%",
        "افتح القائمة ⋮ ← «📊 حصة المزودين».\n" +
            "يسجّل كل طلب ناجح وتوكنزه التقديرية يومياً وشهرياً في CHAD_KV، ويعرض شريط تنبيه أصفر فور انخفاض الحصة المتبقية لأي مزود إلى 25% أو أقل."
    ),
    ChadHelpSection(
        "7. رموز التوجيه السريع في المحادثة",
        "~ : المحادثة العامة.\n" +
            "# : برمجة أندرويد.\n" +
            "& : هندسة ومخططات (و . للمحرر).\n" +
            "§ : حزم وبناء التطبيق مباشرةً.\n" +
            "% : بحث واستعلام ومراجعة."
    )
)

@Composable
internal fun ChadHelpDialog(onDismiss: () -> Unit) {
    var openIdx by remember { mutableIntStateOf(0) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color(0xFF0E1420),
        titleContentColor = Color(0xFFF0F4F8),
        textContentColor = Color(0xFFF0F4F8),
        title = { Text("المساعدة والدليل التقني", fontSize = 17.sp, fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth().heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                CHAD_HELP_SECTIONS.forEachIndexed { i, sec ->
                    val expanded = openIdx == i
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (expanded) Color(0xFF0C2A27) else Color(0xFF121A2B))
                            .border(1.dp, if (expanded) Color(0xFF16C75B) else Color(0xFF1D2436), RoundedCornerShape(12.dp))
                            .clickable { openIdx = if (expanded) -1 else i }
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(sec.title, color = if (expanded) Color(0xFF16C75B) else Color(0xFFF0F4F8), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        if (expanded) {
                            Text(sec.body, color = Color(0xFFD5DCE6), fontSize = 12.sp, lineHeight = 18.sp)
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("إغلاق", color = Color(0xFF16C75B)) } }
    )
}
