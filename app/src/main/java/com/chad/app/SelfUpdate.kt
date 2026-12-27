package com.chad.app

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

private fun ccSuCall(ctx: Context, body: JSONObject): JSONObject {
    return try {
        val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        val base = prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty().trim().trimEnd('/').replace(Regex("/api/.*$"), "")
        val c = URL("$base/api/maint").openConnection() as HttpURLConnection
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
            JSONObject(txt.trim())
        } catch (e: Exception) {
            JSONObject().put("success", false).put("error", "HTTP " + code + ": " + txt.take(100))
        }
    } catch (e: Exception) {
        JSONObject().put("success", false).put("error", "تعذر الاتصال: " + e.message)
    }
}

private fun ccIso(s: String): Long {
    return try {
        val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
        f.timeZone = TimeZone.getTimeZone("UTC")
        f.parse(s)?.time ?: 0L
    } catch (e: Exception) {
        0L
    }
}

private fun ccBusy(o: JSONObject?): Boolean = o != null && o.optString("status").isNotEmpty() && o.optString("status") != "completed"

private fun ccClock(ms: Long): String {
    val s = (ms / 1000).toInt()
    return (s / 60).toString() + ":" + (s % 60).toString().padStart(2, '0')
}

// زر واحد: يبني نسخة جديدة إن لزم، ينتظر التوقيع، ثم ينزّل ويثبّت (يُشغَّل في خيط خلفي)
internal fun ccSelfUpdateFlow(ctx: Context, post: (String) -> Unit): String {
    val installed = try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime } catch (e: Exception) { 0L }
    post("⏳ أفحص آخر نسخة جاهزة...")
    var st = ccSuCall(ctx, JSONObject().put("action", "selfstatus"))
    if (!st.optBoolean("success")) return "❌ " + st.optString("error", "تعذر فحص الحالة")
    val art0 = st.optJSONObject("artifact")
    val prevId = art0?.optLong("id", 0L) ?: 0L
    val artAt = if (art0 != null) ccIso(art0.optString("at")) else 0L
    val busy0 = ccBusy(st.optJSONObject("build")) || ccBusy(st.optJSONObject("sign"))
    if (art0 != null && artAt > installed + 60000L && !busy0) {
        post("✅ يوجد تحديث جاهز، جاري التنزيل...")
        return ccSelfUpdate(ctx)
    }
    val tStart = System.currentTimeMillis()
    if (!busy0) {
        val d = ccSuCall(ctx, JSONObject().put("action", "dispatch").put("workflow", "build"))
        if (!d.optBoolean("success")) return "❌ " + d.optString("error", "تعذر بدء البناء")
        post("🏗️ بدأ بناء نسخة جديدة (نحو 4 دقائق)...")
    } else {
        post("🏗️ هناك بناء جارٍ بالفعل، سأنتظره...")
    }
    var fails = 0
    while (System.currentTimeMillis() - tStart < 16 * 60000L) {
        try {
            Thread.sleep(15000)
        } catch (e: InterruptedException) {
            return "⏹ توقف التحديث."
        }
        st = ccSuCall(ctx, JSONObject().put("action", "selfstatus"))
        if (!st.optBoolean("success")) {
            fails++
            if (fails >= 6) return "❌ " + st.optString("error", "انقطع الاتصال أثناء الانتظار")
            continue
        }
        fails = 0
        val el = ccClock(System.currentTimeMillis() - tStart)
        val b = st.optJSONObject("build")
        val s = st.optJSONObject("sign")
        val a = st.optJSONObject("artifact")
        val aid = a?.optLong("id", 0L) ?: 0L
        val recent = { o: JSONObject? -> o != null && ccIso(o.optString("at")) >= tStart - 120000L }
        if (ccBusy(b)) {
            post("🏗️ البناء جارٍ... ($el)")
            continue
        }
        if (b != null && b.optString("conclusion") == "failure" && recent(b)) {
            return "❌ فشل بناء التطبيق على GitHub. افتح ⋮ ← 🛠️ مركز الصيانة ← فحص الحالة، أو شغّل «🔧 إصلاح تلقائي».\n" + b.optString("url")
        }
        if (ccBusy(s)) {
            post("✍️ التوقيع الثابت جارٍ... ($el)")
            continue
        }
        if (aid != 0L && aid != prevId) {
            post("✅ اكتمل البناء والتوقيع، جاري التنزيل...")
            return ccSelfUpdate(ctx)
        }
        if (s != null && s.optString("conclusion") == "failure" && recent(s)) {
            return "❌ فشل توقيع النسخة. شغّل «✍️ توقيع ثابت» من مركز الصيانة ثم أعد المحاولة.\n" + s.optString("url")
        }
        post("⏳ بانتظار بدء مهام البناء... ($el)")
    }
    return "⏳ انتهت مهلة الانتظار (16 دقيقة). اضغط تحديث CHAD لاحقاً لإكمال التنزيل."
}
