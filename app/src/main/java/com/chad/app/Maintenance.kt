package com.chad.app

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private val CC_MAINT_NOTES = """
🔧 قواعد الصيانة

• تحديث التطبيق نفسه: زر «⬆️ تحديث CHAD» يبني نسخة جديدة إن لزم، ينتظر التوقيع، ثم ينزّل ويثبّت تلقائياً (يعمل مع النسخة الموقّعة CHAD-signed).
• لو ظهر «تعارض مع الحزمة» عند التحديث فالنسخة المثبتة موقّعة بمفتاح مختلف: احذفها ثم ثبّت CHAD-signed.
• الأزرار أعلاه تشغّل workflows آمنة على GitHub. بعد أي إطلاق اضغط «فحص الحالة» بعد دقيقة لترى النتيجة.
• «المسار غير موجود» أو أخطاء 404: اضغط «إنقاذ النشر» ثم «طبيب Gemini».
• موديل Gemini انسحب أو تغيّر: اضغط «طبيب Gemini»، يختار الأنسب لمفتاحك تلقائياً.
• 503 و429 من Gemini عادية ومؤقتة: الخادم ينتقل تلقائياً للمزود التالي.
• توكن النشر (GH_PUBLISH_TOKEN) ينتهي: يظهر عدد الأيام في «فحص الحالة». عند اقترابه جدّده من إعدادات GitHub ثم حدّث الـ Secret بنفس الاسم.
• تسرّب مفتاح الوصول: غيّر APP_TOKEN في GitHub Secrets، شغّل setup-android-14 مرة واحدة، ثم أدخل المفتاح الجديد في الإعدادات أعلاه.
• عند انتهاء حصة مزوّد أو طلبه اشتراكاً مدفوعاً: يُحوَّل الطلب تلقائياً إلى مزوّد آخر مع إشعار في المحادثة. «فحص الحالة» يعرض 💳 للمزوّد الذي يتطلب اشتراكاً.
• «🩺 طبيب Gemini» صار يفحص كل المزودين ويحدّث قوائم الموديلات تلقائياً (ويعمل أسبوعياً).
• التوقيع الثابت: ثبّت نسخة CHAD-signed مرة واحدة بعد حذف القديمة، وبعدها تُثبَّت التحديثات فوقها مباشرة.
• لا تُعِد تشغيل ملفات setup-android القديمة من 1 إلى 19: تكتب ملفات قديمة فوق الجديدة.
• المستودعات chad-app-* تتراكم في حسابك: احذف غير المهم من إعدادات كل مستودع على GitHub.
• الإصلاح التلقائي يتوقف بعد 3 محاولات متتالية: بعدها تدخّل يدوي.
• المرفقات: الصور وPDF (أول صفحتين) تُرسل كصور مصغّرة، والنصوص وDOCX وXLSX وPPTX كنص. الصوت والفيديو من «الأدوات».
• حصة Gemini المجانية محدودة بالدقيقة وباليوم: إن تكرر الخطأ انتظر قليلاً، أو أضف مفتاح OpenRouter أو Groq.
• نقطة دخول الخادم worker/entry.js. لا تُعِد تفعيل workflow النشر القديم الموجود في .github/disabled.
""".trimIndent()

private fun ccMaintBase(ctx: Context): String {
    val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
    return prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty().trim()
        .trimEnd('/').replace(Regex("/api/.*$"), "")
}

private fun ccMaintCall(ctx: Context, body: JSONObject): JSONObject {
    return try {
        val c = URL(ccMaintBase(ctx) + "/api/maint").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.setRequestProperty("Connection", "close")
        c.setRequestProperty("X-CHAD-Key", CcAuth.key)
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        c.connectTimeout = 15000
        c.readTimeout = 40000
        c.doOutput = true
        c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        try {
            JSONObject(txt)
        } catch (e: Exception) {
            JSONObject().put("success", false).put("error", "HTTP " + code + ": " + txt.take(120))
        }
    } catch (e: Exception) {
        JSONObject().put("success", false).put("error", "تعذر الاتصال: " + e.message)
    }
}

private fun ccMaintHealth(url: String): String {
    return try {
        val base = url.trim().trimEnd('/').replace(Regex("/api/.*$"), "")
        val c = URL(base + "/api/health").openConnection() as HttpURLConnection
        c.setRequestProperty("Connection", "close")
        c.connectTimeout = 15000
        c.readTimeout = 15000
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        if (code in 200..299) {
            val j = JSONObject(txt)
            "✅ الخادم يعمل: " + j.optString("service") + " v" + j.optString("version")
        } else {
            "❌ HTTP " + code
        }
    } catch (e: Exception) {
        "❌ تعذر الاتصال: " + e.message
    }
}

private fun ccMaintFmt(j: JSONObject): String {
    if (!j.optBoolean("success")) return "❌ " + j.optString("error", "فشل")
    val sb = StringBuilder()
    sb.append("👤 حساب GitHub: ").append(j.optString("login")).append("\n")
    val d = j.optInt("tokenDaysLeft", -1)
    if (d >= 0) {
        sb.append(if (d < 10) "⚠️ " else "🔑 ").append("توكن النشر ينتهي بعد ").append(d).append(" يوم\n")
    } else {
        sb.append("🔑 توكن النشر: بدون تاريخ انتهاء\n")
    }
    val keys = j.optJSONObject("keys")
    if (keys != null) {
        sb.append("\n🗝️ الأسرار على الخادم:\n")
        val iter = keys.keys()
        while (iter.hasNext()) {
            val k = iter.next()
            sb.append(if (keys.optBoolean(k)) "✅ " else "⬜ ").append(k).append("\n")
        }
    }
    val models = j.optJSONObject("models")
    if (models != null && models.optString("gemini").isNotEmpty()) {
        sb.append("\n🤖 موديل Gemini: ").append(models.optString("gemini"))
        if (models.optString("gemini2").isNotEmpty()) sb.append(" / ").append(models.optString("gemini2"))
        sb.append("\n")
    }
    val provs = j.optJSONArray("providers")
    if (provs != null) {
        sb.append("\n📡 المزودون:\n")
        for (i in 0 until provs.length()) {
            val p = provs.getJSONObject(i)
            val ok = p.optString("status") == "جاهز"
            val paid = p.optString("kind") == "paid" || p.optString("kind") == "auth"
                      sb.append(if (ok) "🟢 " else if (paid) "💳 " else "🟠 ").append(p.optString("id"))
            if (!ok) sb.append(" — ").append(p.optString("reason")).append(" (").append(p.optInt("minutes")).append(" د)")
            sb.append("\n")
        }
    }
    val runs = j.optJSONArray("runs")
    if (runs != null) {
        sb.append("\n🏗️ آخر التشغيلات على GitHub:\n")
        for (i in 0 until runs.length()) {
            val r = runs.getJSONObject(i)
            val st = r.optString("status")
            val cn = r.optString("conclusion")
            val em = if (st != "completed") "⏳" else if (cn == "success") "✅" else if (cn == "failure") "❌" else "⚪"
            val at = r.optString("at")
            val t = if (at.length >= 16) at.substring(5, 16).replace('T', ' ') else at
            sb.append(em).append(" ").append(r.optString("name")).append("  ").append(t).append("\n")
        }
    }
    return sb.toString().trim()
}

@Composable
internal fun CcMaintenanceDialog(onClose: () -> Unit) {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE) }
    var mine by remember { mutableStateOf(prefs.getString("maint_notes", "").orEmpty()) }
    var urlField by remember { mutableStateOf(prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty()) }
    var keyField by remember { mutableStateOf(CcAuth.key) }
    var out by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    fun finish() {
        prefs.edit().putString("maint_notes", mine).apply()
        onClose()
    }

    fun run(label: String, work: () -> String) {
        if (busy) return
        busy = true
        out = "⏳ " + label + "..."
        scope.launch {
            val r = withContext(Dispatchers.IO) { work() }
            out = r
            busy = false
        }
    }

    val actions = listOf(
        "✍️ توقيع ثابت" to "sign",
        "🚑 إنقاذ النشر" to "rescue",
        "🩺 طبيب Gemini" to "doctor",
        "🔧 إصلاح تلقائي" to "autofix",
        "🔍 فحص الجودة" to "quality"
    )

    AlertDialog(
        onDismissRequest = { finish() },
        title = { Text("🛠️ مركز الصيانة") },
        text = {
            Column(modifier = Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState())) {
                Text("⚙️ إعدادات الاتصال", fontSize = 14.sp)
                OutlinedTextField(
                    value = urlField,
                    onValueChange = { urlField = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("رابط الخادم") }
                )
                OutlinedTextField(
                    value = keyField,
                    onValueChange = { keyField = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("مفتاح الوصول") }
                )
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = {
                        prefs.edit().putString("worker_url", urlField.trim()).apply()
                        ccSaveKey(ctx, keyField.trim())
                        out = "✅ تم حفظ الإعدادات"
                    }) { Text("حفظ", fontSize = 13.sp) }
                    TextButton(onClick = {
                        val u = urlField
                        run("اختبار الاتصال") { ccMaintHealth(u) }
                    }) { Text("اختبار الاتصال", fontSize = 13.sp) }
                    TextButton(onClick = {
                        run("فحص الحالة") { ccMaintFmt(ccMaintCall(ctx, JSONObject().put("action", "status"))) }
                    }) { Text("فحص الحالة", fontSize = 13.sp) }
                }
                Spacer(modifier = Modifier.height(8.dp))
                TextButton(onClick = {
    run("تحديث CHAD") { ccSelfUpdateFlow(ctx) { p -> out = p } }
}) { Text("⬆️ تحديث CHAD (بناء + تثبيت)", fontSize = 13.sp) }
Text("🚀 إجراءات الصيانة", fontSize = 14.sp)
                actions.chunked(2).forEach { pair ->
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        pair.forEach { item ->
                            TextButton(onClick = {
                                val wf = item.second
                                run("إطلاق") {
                                    val j = ccMaintCall(ctx, JSONObject().put("action", "dispatch").put("workflow", wf))
                                    if (j.optBoolean("success")) "✅ " + j.optString("message") else "❌ " + j.optString("error")
                                }
                            }) { Text(item.first, fontSize = 12.sp) }
                        }
                    }
                }
                if (out.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(out, fontSize = 12.sp)
                }
                Spacer(modifier = Modifier.height(14.dp))
                Text(CC_MAINT_NOTES, fontSize = 13.sp)
                Spacer(modifier = Modifier.height(12.dp))
                Text("📝 ملاحظاتي الخاصة:", fontSize = 13.sp)
                OutlinedTextField(
                    value = mine,
                    onValueChange = { mine = it },
                    modifier = Modifier.fillMaxWidth(),
                    maxLines = 6
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { finish() }) { Text("حفظ وإغلاق") }
        }
    )
}
