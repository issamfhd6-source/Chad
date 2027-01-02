package com.chad.app

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class ChatActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ccSeedUrl(this)
        System.setProperty("http.keepAlive", "false")
        setContent { CcRoot() }
    }
}

private fun ccUi(block: () -> Unit) {
    Handler(Looper.getMainLooper()).post { block() }
}

private fun ccBase(ctx: Context): String {
    val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
    return prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty().trim().trimEnd('/').replace(Regex("/api/.*$"), "")
}

private fun ccLoad(p: android.content.SharedPreferences): List<CcMsg> = try {
    val a = JSONArray(p.getString("chat_history", "[]"))
    (0 until a.length()).map {
        val o = a.getJSONObject(it)
        CcMsg(o.getString("r"), o.getString("t"), o.optString("m"), o.optLong("ts", 0L), o.optString("p"), o.optString("md"))
    }
} catch (e: Exception) {
    emptyList()
}

private fun ccSave(p: android.content.SharedPreferences, list: List<CcMsg>) {
    val a = JSONArray()
    list.takeLast(40).forEach {
        a.put(JSONObject().put("r", it.role).put("t", it.text).put("m", it.meta).put("ts", it.ts).put("p", it.pkg).put("md", it.media))
    }
        p.edit().putString("chat_history", a.toString()).apply()
}

private data class CcSession(val id: String, val title: String, val ts: Long, val msgs: List<CcMsg>)

private fun ccLoadSessions(p: android.content.SharedPreferences): List<CcSession> = try {
    val a = JSONArray(p.getString("chat_sessions", "[]"))
    (0 until a.length()).map { i ->
        val o = a.getJSONObject(i)
        val ma = o.optJSONArray("msgs") ?: JSONArray()
        val ml = (0 until ma.length()).map { k ->
            val m = ma.getJSONObject(k)
            CcMsg(m.getString("r"), m.getString("t"), m.optString("m"), m.optLong("ts", 0L), m.optString("p"), m.optString("md"))
        }
        CcSession(o.getString("id"), o.optString("title", "محادثة"), o.optLong("ts", 0L), ml)
    }
} catch (e: Exception) {
    emptyList()
}

private fun ccSaveSessions(p: android.content.SharedPreferences, list: List<CcSession>) {
    val a = JSONArray()
    list.take(30).forEach { s ->
        val ma = JSONArray()
        s.msgs.takeLast(40).forEach {
            ma.put(JSONObject().put("r", it.role).put("t", it.text).put("m", it.meta).put("ts", it.ts).put("p", it.pkg).put("md", it.media))
        }
        a.put(JSONObject().put("id", s.id).put("title", s.title).put("ts", s.ts).put("msgs", ma))
    }
    p.edit().putString("chat_sessions", a.toString()).apply()
}

private fun ccArchiveCurrent(p: android.content.SharedPreferences, list: List<CcMsg>) {
    if (list.isEmpty()) return
    val firstUser = list.firstOrNull { it.role == "user" && it.text.isNotBlank() }?.text ?: "محادثة بدون عنوان"
    val title = firstUser.replace("\n", " ").trim().take(36)
    val now = System.currentTimeMillis()
    val s = CcSession(now.toString(), title, now, list.toList())
    val updated = listOf(s) + ccLoadSessions(p).filter { it.id != s.id }
    ccSaveSessions(p, updated)
}

private fun ccUpsertSession(p: android.content.SharedPreferences, sessionId: String, list: List<CcMsg>) {
    if (list.isEmpty()) return
    val firstUser = list.firstOrNull { it.role == "user" && it.text.isNotBlank() }?.text ?: "محادثة جديدة"
    val title = firstUser.replace("\n", " ").trim().take(36)
    val now = System.currentTimeMillis()
    val s = CcSession(sessionId, title, now, list.toList())
    val updated = listOf(s) + ccLoadSessions(p).filter { it.id != sessionId }
    ccSaveSessions(p, updated)
    p.edit().putString("current_session_id", sessionId).apply()
}

private fun ccSaveMedia(ctx: Context, j: JSONObject): String {
    try {
        val dir = File(ctx.filesDir, "media")
        dir.mkdirs()
        val all = dir.listFiles()
        if (all != null && all.size > 40) all.sortedBy { it.lastModified() }.take(all.size - 40).forEach { it.delete() }
        val plan = j.optJSONObject("plan")
        if (plan != null && plan.optString("html").isNotEmpty()) {
            val f = File(dir, "chad_plan_" + System.currentTimeMillis() + ".html")
            f.writeText(plan.optString("html"))
            return "plan|" + f.absolutePath + "|text/html"
        }
        val img = j.optString("imageUrl")
        if (img.startsWith("data:") && img.contains("base64,")) {
            val raw = Base64.decode(img.substringAfter("base64,"), Base64.DEFAULT)
            val png = img.startsWith("data:image/png")
            val f = File(dir, "chad_img_" + System.currentTimeMillis() + (if (png) ".png" else ".jpg"))
            f.writeBytes(raw)
            return "image|" + f.absolutePath + "|" + (if (png) "image/png" else "image/jpeg")
        }
        val au = j.optString("audioBase64")
        if (au.isNotEmpty()) {
            val mime = j.optString("audioMime", "audio/wav").ifEmpty { "audio/wav" }
            val ext = if (mime.contains("wav")) "wav" else if (mime.contains("ogg")) "ogg" else "mp3"
            val f = File(dir, "chad_audio_" + System.currentTimeMillis() + "." + ext)
            f.writeBytes(Base64.decode(au, Base64.DEFAULT))
            return "audio|" + f.absolutePath + "|" + mime
        }
    } catch (e: Exception) {
    }
    return ""
}

private fun ccCallOnce(ctx: Context, prompt: String, agent: String, history: List<Pair<String, String>>): CcMsg {
    return try {
        val arr = JSONArray()
        history.forEach { arr.put(JSONObject().put("role", it.first).put("content", it.second)) }
        val body = JSONObject().put("prompt", prompt).put("agent", agent).put("history", arr)
        if (CcAtt.pending.isNotEmpty()) body.put("attachments", ccAttJson(CcAtt.pending))
        if (CcProject.json.isNotEmpty()) {
            try { body.put("project", JSONArray(CcProject.json)) } catch (e: Exception) { }
        }
        val c = URL(ccBase(ctx) + "/api/agent").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.setRequestProperty("Connection", "close")
        c.setRequestProperty("X-CHAD-Key", CcAuth.key)
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        c.connectTimeout = 20000
        c.readTimeout = 175000
        c.doOutput = true
        c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        if (code == 401) {
            return CcMsg("assistant", "مفتاح الوصول غير صحيح أو منتهٍ. افتح ⋮ ← 🔑 مفتاح الوصول وأدخله من جديد.", "خطأ")
        }
        val j = JSONObject(txt.trim())
        if (j.optBoolean("success")) {
            var content = j.optString("content")
            val traceArr = j.optJSONArray("trace")
            if (traceArr != null && traceArr.length() > 0) {
                val traceLines = (0 until traceArr.length())
                    .map { traceArr.optString(it).trim() }
                    .filter { it.isNotEmpty() }
                if (traceLines.isNotEmpty()) {
                    content += "\n\n📋 سجل المعالجة الفعلي:\n" + traceLines.joinToString("\n") { "• " + it }
                }
            }
            val notice = j.optString("notice")
            if (notice.isNotEmpty()) {
                content += "\n\n" + notice.split("\n").filter { it.isNotBlank() }.joinToString("\n") { "> " + it }
            }
            val provider = j.optString("provider").substringAfterLast('/')
            var meta = j.optString("agent")
            if (provider.isNotEmpty()) meta += " · " + provider
            if (j.optBoolean("routed")) meta += " · تلقائي"
            CcMsg("assistant", content, meta, pkg = ccPkgOf(j), media = ccSaveMedia(ctx, j))
        } else {
            CcMsg("assistant", "فشل: " + j.optString("error", txt.take(200)), "خطأ")
        }
    } catch (e: Exception) {
        CcMsg("assistant", "تعذر الاتصال: " + e.message, "خطأ")
    }
}

private fun ccCall(ctx: Context, prompt: String, agent: String, history: List<Pair<String, String>>): CcMsg {
    var r = ccCallOnce(ctx, prompt, agent, history)
    if (r.meta == "خطأ" && r.text.startsWith("تعذر الاتصال")) {
        Thread.sleep(700)
        r = ccCallOnce(ctx, prompt, agent, history)
    }
    return r
}

private fun ccIntentVerb(prompt: String, agent: String): String {
    val p = prompt.lowercase()
    fun has(vararg w: String): Boolean = w.any { p.contains(it) }
    return when {
        agent == "ARCH_ENGINEER" || has("مخطط", "تمديد", "صرف صحي", "رسم بيت", "floor plan") -> "يرسم المخطط الهندسي..."
        agent == "TOOL_IMAGE" || has("ولّد صورة", "ولد صورة", "شعار") -> "يولّد الصورة..."
        agent == "TOOL_TTS" || has("بصوت", "اقرأ") -> "يحوّل النص إلى صوت..."
        has("خطأ", "error", "exception", "فشل", "crash", "مشكلة", "bug") -> "يفحص ويحلل المشكلة..."
        agent == "PACKAGER_AGENT" || has("حزمة", "مشروع", "zip") -> "أبني ملفات المشروع وأفحص جودتها…"
        agent == "MEDIA_AGENT" || has("صورة", "صوت", "فيديو", "video") -> "أفحص المرفقات وأحللها…"
        agent == "DEPLOY_AGENT" || has("workflow", "نشر", "deploy", "actions", "release") -> "أجهّز خطوات النشر الآمنة…"
        agent == "QA_AGENT" || has("راجع", "مراجعة", "review", "اختبار") -> "أراجع الكود وأدقّق التفاصيل…"
        has("اشرح", "ما هو", "ما هي", "كيف", "لماذا", "شو ", "ليش", "what", "how", "why", "explain") -> "أرسل الاستعلام إلى المزود…"
        has("تطبيق", "واجهة", "شاشة", "تصميم", "app", "ui") -> "أولّد ملفات الواجهة وأفحصها…"
        has("كود", "دالة", "function", "class", "kotlin", "compose", "اكتب") -> "أكتب الكود وأفحص توازن الأقواس…"
        else -> "أرسل الطلب إلى المزود وأستلم الرد…"
    }
}

private fun ccConvText(ctx: Context, msgs: List<CcMsg>): String {
    val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
    val sb = StringBuilder()
    sb.append("CHAD A.V.S — تقرير المحادثة\n")
    val inst = try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime } catch (e: Exception) { 0L }
    sb.append("آخر تحديث للتطبيق: ").append(SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date(inst))).append('\n')
    sb.append("الجهاز: Android ").append(Build.VERSION.RELEASE).append(" | ").append(Build.MODEL).append('\n')
    sb.append("الخادم: ").append(ccBase(ctx)).append('\n')
    sb.append("مشروع مرفوع: ").append(prefs.getString("proj_zip_kind", "—")).append('\n')
    sb.append("────────────\n")
    val f = SimpleDateFormat("HH:mm", Locale.US)
    msgs.forEach {
        val who = if (it.role == "user") "أنا" else "CHAD" + (if (it.meta.isNotEmpty()) " (" + it.meta + ")" else "")
        sb.append('[').append(if (it.ts > 0) f.format(Date(it.ts)) else "--:--").append("] ").append(who).append(":\n")
        sb.append(it.text.trim()).append("\n\n")
    }
    return sb.toString()
}

private fun ccLogout(ctx: Context) {
    ccSaveKey(ctx, "")
    ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE).edit()
        .remove("chat_history").remove("last_repo").remove("proj_zip_prefix").remove("proj_zip_kind")
        .putBoolean("proj_zip_active", false).apply()
    CcProject.json = ""
    CcAtt.pending = emptyList()
    try {
        File(ctx.filesDir, "media").deleteRecursively()
        File(ctx.filesDir, "proj_src.zip").delete()
        File(ctx.cacheDir, "apk").deleteRecursively()
    } catch (e: Exception) {
    }
}

private fun ccLoginCheck(url: String, key: String): String {
    return try {
        val base = url.trim().trimEnd('/').replace(Regex("/api/.*$"), "")
        val c = URL("$base/api/providers").openConnection() as HttpURLConnection
        c.setRequestProperty("Connection", "close")
        c.setRequestProperty("X-CHAD-Key", key)
        c.connectTimeout = 15000
        c.readTimeout = 20000
        val code = c.responseCode
        if (code in 200..299) "" else if (code == 401) "مفتاح الوصول غير صحيح" else "الخادم ردّ برمز $code"
    } catch (e: Exception) {
        "تعذر الاتصال بالخادم: " + e.message
    }
}

@Composable
private fun CcRoot() {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE) }
    var themeMode by remember { mutableStateOf(prefs.getString("theme", "auto").orEmpty()) }
    val sysDark = isSystemInDarkTheme()
    val dark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> sysDark
    }
    val pal = if (dark) CcDark else CcLight
    SideEffect {
        (ctx as? Activity)?.window?.statusBarColor = pal.headA.toArgb()
    }
    MaterialTheme {
        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
            CcChatScreen(pal, themeMode) { m ->
                themeMode = m
                prefs.edit().putString("theme", m).apply()
            }
        }
    }
}

@Composable
private fun CcLoginDialog(pal: CcPal, dismissable: Boolean, onDone: () -> Unit, onCancel: () -> Unit) {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE) }
    var url by remember { mutableStateOf(prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty()) }
    var key by remember { mutableStateOf(CcAuth.key) }
    var err by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = { if (dismissable) onCancel() },
        title = { Text("🔑 تسجيل الدخول") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("أدخل مفتاح الوصول الخاص بخادمك (APP_TOKEN).", fontSize = 13.sp)
                OutlinedTextField(value = key, onValueChange = { key = it }, singleLine = true, label = { Text("مفتاح الوصول") })
                OutlinedTextField(value = url, onValueChange = { url = it }, singleLine = true, label = { Text("رابط الخادم") })
                if (err.isNotEmpty()) Text(err, fontSize = 12.sp, color = Color(0xFFD32F2F))
                if (busy) Text("⏳ جاري التحقق...", fontSize = 12.sp)
            }
        },
        confirmButton = {
            TextButton(onClick = {
                if (busy) return@TextButton
                if (key.isBlank()) {
                    err = "أدخل المفتاح أولاً"
                    return@TextButton
                }
                busy = true
                err = ""
                val u = url.trim()
                val k = key.trim()
                scope.launch {
                    val r = withContext(Dispatchers.IO) { ccLoginCheck(u, k) }
                    busy = false
                    if (r.isEmpty()) {
                        prefs.edit().putString("worker_url", u).apply()
                        ccSaveKey(ctx, k)
                        onDone()
                    } else {
                        err = r
                    }
                }
            }) { Text("دخول") }
        },
        dismissButton = {
            if (dismissable) TextButton(onClick = { onCancel() }) { Text("إلغاء") }
        }
    )
}

@Composable
private fun CcChatScreen(pal: CcPal, themeMode: String, onTheme: (String) -> Unit) {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE) }
    val msgs = remember { mutableStateListOf<CcMsg>().apply { addAll(ccLoad(prefs)) } }
    val attachments = remember { mutableStateListOf<CcAttach>() }
    var input by remember { mutableStateOf("") }
    var agent by remember { mutableStateOf("auto") }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("يفكر...") }
    var pendingVerb by remember { mutableStateOf("يفكر...") }
    var secs by remember { mutableStateOf(0) }
    var reqId by remember { mutableStateOf(0) }
    var menu by remember { mutableStateOf(false) }
    var maintDialog by remember { mutableStateOf(false) }
        var logoutDialog by remember { mutableStateOf(false) }
    var historyDialog by remember { mutableStateOf(false) }
        var sessions by remember { mutableStateOf(emptyList<CcSession>()) }
    var currentSessionId by remember {
        mutableStateOf(prefs.getString("current_session_id", null) ?: System.currentTimeMillis().toString())
    }
    var attachMenu by remember { mutableStateOf(false) }
    var settingsDialog by remember { mutableStateOf(false) }
    var projectsDialog by remember { mutableStateOf(false) }
    var quotaDialog by remember { mutableStateOf(false) }
    var providersDialog by remember { mutableStateOf(false) }
    var secretsDialog by remember { mutableStateOf(false) }
    var versionsDialog by remember { mutableStateOf(false) }
    var updateDialog by remember { mutableStateOf(false) }
    var helpDialog by remember { mutableStateOf(false) }
    var loginDialog by remember { mutableStateOf(CcAuth.key.isBlank()) }
    var lastProvider by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            ccAttPick(ctx, uri, attachments.size, attachments.sumOf { it.data.length }) { list ->
                list.forEach { a ->
                    if (a.kind == "project") {
                        val cnt = try { JSONArray(a.data).length() } catch (e: Exception) { 0 }
                        msgs.add(
                            CcMsg(
                                "assistant",
                                "📦 تم تحميل المشروع «" + a.name + "» (" + cnt + " ملف).\nاكتب ما تريده: شرح المشروع، إضافة ميزة، تعديل شاشة، أو إصلاح خطأ. وبعد التعديل اضغط «🚀 ابنِ على GitHub».",
                                "مشروع مرفوع",
                                pkg = a.data
                            )
                        )
                        ccSave(prefs, msgs)
                    } else {
                        attachments.add(a)
                    }
                }
            }
        }
    }

    val showJumpDown by remember {
        androidx.compose.runtime.derivedStateOf {
            val info = listState.layoutInfo
            val last = info.visibleItemsInfo.lastOrNull()?.index ?: 0
            info.totalItemsCount > 0 && last < info.totalItemsCount - 2
        }
    }
    LaunchedEffect(msgs.size, busy) {
        val count = (if (msgs.isEmpty()) 1 else 0) + msgs.size + (if (busy) 1 else 0)
        if (count > 0) {
            try { listState.scrollToItem(count - 1, scrollOffset = 100000) } catch (e: Exception) { }
        }
    }
    LaunchedEffect(busy) {
        if (busy) {
            secs = 0
            status = "يفكر..."
            var t = 0
            while (busy) {
                delay(1000)
                t++
                secs = t
                status = when {
                    t < 3 -> "يفكر..."
                    t < 28 -> pendingVerb
                    t < 60 -> pendingVerb.removeSuffix("...") + "... قد يستغرق وقتاً أطول"
                    else -> "ما زال يعمل على طلبك، لحظات..."
                }
            }
        }
    }

        fun send() {
        val raw = input.trim().ifEmpty { if (attachments.isNotEmpty()) "حلّل المرفقات وأخبرني بأهم ما فيها" else "" }
        if ((raw.isEmpty() && attachments.isEmpty()) || busy) return
        if (CcAuth.key.isBlank()) {
            loginDialog = true
            return
        }
        var text = raw
        var switched = false
        when {
            raw.startsWith("~") || raw.startsWith("〜") -> { agent = "auto"; text = raw.drop(1).trim(); switched = true }
            raw.startsWith("&.") -> { agent = "ARCH_ENGINEER"; text = "افتح المحرر"; switched = true }
            raw == "." && agent == "ARCH_ENGINEER" -> { text = "افتح المحرر" }
            raw.startsWith("&") -> { agent = "ARCH_ENGINEER"; text = raw.drop(1).trim(); switched = true }
            raw.startsWith("#") -> { agent = "ANDROID_ARCHITECT"; text = raw.drop(1).trim(); switched = true }
            raw.startsWith("§") -> { agent = "PACKAGER_AGENT"; text = raw.drop(1).trim(); switched = true }
            raw.startsWith("%") -> { agent = "QA_AGENT"; text = raw.drop(1).trim(); switched = true }
        }
        val chosen = agent
        if (text.isEmpty() && attachments.isEmpty()) {
            input = ""
            if (switched) {
                val lbl = CC_AGENT_LIST.firstOrNull { it.key == chosen }?.let { it.emoji + " " + it.label } ?: chosen
                msgs.add(CcMsg("assistant", "تم التحويل إلى مجال: $lbl", chosen))
                ccSave(prefs, msgs)
            }
            return
        }
        val lastResetIdx = msgs.indexOfLast { it.meta == "مشروع جديد" }
        val history = msgs.filterIndexed { i, m ->
            i > lastResetIdx && m.meta != "خطأ" && m.text.isNotBlank() && m.meta.startsWith(chosen)
        }.takeLast(10).map { it.role to it.text }
        msgs.add(CcMsg("user", (if (attachments.isNotEmpty()) attachments.joinToString("\n") { "📎 " + it.name } + "\n" else "") + text, chosen))
        input = ""
        busy = true
        pendingVerb = ccIntentVerb(text, chosen)
        CcAtt.pending = attachments.toList()
        attachments.clear()
        val lastReset = msgs.indexOfLast { it.meta == "مشروع جديد" }
        CcProject.json = msgs.filterIndexed { i, m -> i > lastReset && m.pkg.isNotEmpty() }.lastOrNull()?.pkg.orEmpty()
        reqId += 1
        val myId = reqId
        scope.launch {
            val res = withContext(Dispatchers.IO) {
                if (chosen.startsWith("TOOL_")) {
                    val tr = ccToolCall(ctx, ccBase(ctx), text, chosen)
                    CcMsg("assistant", tr.text, tr.meta, media = tr.media)
                } else {
                    ccCall(ctx, text, chosen, history)
                }
            }
            CcAtt.pending = emptyList()
            if (myId == reqId) {
                msgs.add(res)
                busy = false
            if (res.meta != "خطأ" && res.meta.contains("·")) lastProvider = res.meta.substringAfter("·").substringBefore("·").trim()
                ccSave(prefs, msgs)
                ccUpsertSession(prefs, currentSessionId, msgs.toList())
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(pal.bgTop, pal.bgBottom)))
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // ===== الشريط العلوي =====
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Brush.horizontalGradient(listOf(pal.headA, pal.headB)))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier.size(42.dp).clip(CircleShape).background(Color.White),
                    contentAlignment = Alignment.Center
                ) {
                    Text(CC_AGENT_LIST.firstOrNull { it.key == agent }?.emoji ?: "✨", fontSize = 22.sp)
                }
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text("CHAD A.V.S", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text(
                        if (busy) status else if (lastProvider.isNotEmpty()) "آخر رد: " + lastProvider else "منصة التطوير والوسائط الذكية",
                        color = Color(0xFFCDE8E3),
                        fontSize = 12.sp
                    )
                }
                                Text(
                    "＋",
                    color = Color.White,
                    fontSize = 22.sp,
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable {
                            if (msgs.isNotEmpty()) ccUpsertSession(prefs, currentSessionId, msgs.toList())
                            msgs.clear()
                            attachments.clear()
                            input = ""
                            lastProvider = ""
                            currentSessionId = System.currentTimeMillis().toString()
                            prefs.edit().putString("current_session_id", currentSessionId).apply()
                            ccSave(prefs, msgs)
                            Toast.makeText(ctx, "محادثة جديدة", Toast.LENGTH_SHORT).show()
                        }
                        .padding(horizontal = 10.dp, vertical = 4.dp)
                )
                Text(
                    "☰",
                    color = Color.White,
                    fontSize = 20.sp,
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable {
                            if (msgs.isNotEmpty()) ccUpsertSession(prefs, currentSessionId, msgs.toList())
                            sessions = ccLoadSessions(prefs)
                            historyDialog = true
                        }
                        .padding(horizontal = 10.dp, vertical = 4.dp)
                )
                Box {
                    Text(
                        "⋮",
                        color = Color.White,
                        fontSize = 26.sp,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable { menu = true }
                            .padding(horizontal = 12.dp, vertical = 2.dp)
                    )
                    
                                            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text("➕ محادثة جديدة") }, onClick = {
                            menu = false
                            if (msgs.isNotEmpty()) ccUpsertSession(prefs, currentSessionId, msgs.toList())
                            msgs.clear()
                            attachments.clear()
                            input = ""
                            lastProvider = ""
                            currentSessionId = System.currentTimeMillis().toString()
                            prefs.edit().putString("current_session_id", currentSessionId).apply()
                            ccSave(prefs, msgs)
                        })
                        DropdownMenuItem(text = { Text("🗂 سجل المحادثات") }, onClick = {
                            menu = false
                            if (msgs.isNotEmpty()) ccUpsertSession(prefs, currentSessionId, msgs.toList())
                            sessions = ccLoadSessions(prefs)
                            historyDialog = true
                        })
                        DropdownMenuItem(text = { Text("📋 نسخ المحادثة كاملة") }, onClick = {
                            menu = false
                            val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText("chat", ccConvText(ctx, msgs.toList())))
                            Toast.makeText(ctx, "تم نسخ المحادثة", Toast.LENGTH_SHORT).show()
                        })
                        DropdownMenuItem(text = { Text("📤 مشاركة المحادثة كملف") }, onClick = {
                            menu = false
                            try {
                                val f = File(ctx.cacheDir, "chad_chat_" + (System.currentTimeMillis() / 1000) + ".txt")
                                f.writeText(ccConvText(ctx, msgs.toList()))
                                shareLocalFile(ctx, f, "text/plain")
                            } catch (e: Exception) {
                                Toast.makeText(ctx, "تعذر إنشاء الملف: " + e.message, Toast.LENGTH_LONG).show()
                            }
                        })
                        DropdownMenuItem(text = { Text("🧹 مسح المحادثة") }, onClick = {
                            menu = false
                            msgs.clear()
                            ccSave(prefs, msgs)
                        })
                        DropdownMenuItem(text = { Text("📁 مشاريعي (GitHub)") }, onClick = { menu = false; projectsDialog = true })
                        DropdownMenuItem(text = { Text("📊 حصة المزودين") }, onClick = { menu = false; quotaDialog = true })
                        DropdownMenuItem(text = { Text("🔌 المزودون المخصصون") }, onClick = { menu = false; providersDialog = true })
                        DropdownMenuItem(text = { Text("🔐 الأسرار والمفاتيح") }, onClick = { menu = false; secretsDialog = true })
                        DropdownMenuItem(text = { Text("🔄 إصدارات المكتبات") }, onClick = { menu = false; versionsDialog = true })
                        DropdownMenuItem(text = { Text("⬆️ فحص التحديثات") }, onClick = { menu = false; updateDialog = true })
                        DropdownMenuItem(text = { Text("📖 المساعدة") }, onClick = { menu = false; helpDialog = true })
                        DropdownMenuItem(text = { Text("⚙️ الإعدادات") }, onClick = { menu = false; settingsDialog = true })
                                            }
                }
            }

            CcAgentBar(pal, agent) { agent = it }

            // ===== الرسائل =====
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                if (msgs.isEmpty()) {
                    item {
                        CcWelcome(pal) { s ->
                            if (s.prompt.isEmpty()) {
                                picker.launch("*/*")
                            } else {
                                input = s.prompt
                                agent = s.agent
                            }
                        }
                    }
                }
                items(msgs) { m ->
                    CcBubble(m, pal, System.currentTimeMillis() - m.ts < 2500)
                }
                if (busy) {
                    item {
                        CcTyping(pal, status, secs) {
                            reqId += 1
                            busy = false
                            msgs.add(CcMsg("assistant", "⏹ تم إيقاف الانتظار. (قد يكتمل الطلب على الخادم لكن لن يُعرض.)", "خطأ"))
                        }
                    }
                }
            }

                if (showJumpDown) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = 10.dp)
                            .size(38.dp)
                            .clip(CircleShape)
                            .background(Color(0xE610151F))
                            .border(1.dp, pal.accent, CircleShape)
                            .clickable {
                                val count = (if (msgs.isEmpty()) 1 else 0) + msgs.size + (if (busy) 1 else 0)
                                if (count > 0) {
                                    scope.launch {
                                        try { listState.scrollToItem(count - 1, scrollOffset = 100000) } catch (e: Exception) { }
                                    }
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Text("↓", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            if (attachments.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    attachments.toList().forEach { a ->
                        Text(
                            "📎 " + a.name.take(18) + "  ✕",
                            fontSize = 12.sp,
                            color = pal.chipTextOn,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(pal.chipOn)
                                .clickable { attachments.remove(a) }
                                .padding(horizontal = 12.dp, vertical = 6.dp)
                        )
                    }
                }
            }

            // ===== شريط الإدخال =====
                        if (attachMenu) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                        .clip(RoundedCornerShape(20.dp))
                        .background(pal.headA)
                        .padding(horizontal = 10.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    listOf(
                        Triple("image", "صورة", "image/*"),
                        Triple("video", "فيديو", "video/*"),
                        Triple("audio", "صوت", "audio/*"),
                        Triple("file", "ملف", "*/*")
                    ).forEach { item ->
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .padding(horizontal = 4.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(pal.bot)
                                .clickable {
                                    attachMenu = false
                                    picker.launch(item.third)
                                }
                                .padding(vertical = 10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            ChadAttachmentIcon(kind = item.first, size = 40.dp)
                            Text(item.second, color = pal.text, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.Bottom
            ) {
                
                                                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .clip(CircleShape)
                        .background(if (attachMenu) pal.accent else pal.input)
                        .clickable { attachMenu = !attachMenu },
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        if (attachMenu) "×" else "＋",
                        color = if (attachMenu) Color.White else pal.accent,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold
                    )
                                                }
                                                
                Spacer(modifier = Modifier.width(6.dp))
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(26.dp))
                        .background(pal.input)
                        .padding(horizontal = 16.dp, vertical = 13.dp)
                ) {
                    if (input.isEmpty()) Text("اكتب رسالة", color = pal.meta, fontSize = 16.sp)
                    BasicTextField(
                        value = input,
                        onValueChange = { input = it },
                        textStyle = TextStyle(fontSize = 16.sp, color = pal.text, textDirection = TextDirection.Content),
                        cursorBrush = SolidColor(pal.accent),
                        maxLines = 5,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                Spacer(modifier = Modifier.width(6.dp))
                Box(
                    modifier = Modifier
                        .size(50.dp)
                        .clip(CircleShape)
                        .background(if (busy) pal.meta else pal.accent)
                        .clickable { send() },
                    contentAlignment = Alignment.Center
                ) {
                    Canvas(modifier = Modifier.size(22.dp)) {
                        val w = size.width
                        val h = size.height
                        val p = Path().apply {
                            moveTo(w * 0.05f, h * 0.5f)
                            lineTo(w * 0.95f, h * 0.05f)
                            lineTo(w * 0.72f, h * 0.5f)
                            lineTo(w * 0.95f, h * 0.95f)
                            close()
                        }
                        drawPath(p, Color.White)
                    }
                }
            }
        }
    }

    if (maintDialog) CcMaintenanceDialog { maintDialog = false }
            if (projectsDialog) {
        ChadProjectsDialog(ctx) { projectsDialog = false }
    }
    if (quotaDialog) {
        ChadQuotaDialog(ctx) { quotaDialog = false }
    }
    if (providersDialog) {
        ChadProvidersDialog(ctx) { providersDialog = false }
    }
    if (secretsDialog) {
        ChadSecretsDialog(ctx) { secretsDialog = false }
    }
    if (versionsDialog) {
        ChadVersionsDialog(ctx) { versionsDialog = false }
    }
    if (updateDialog) {
        ChadUpdateDialog(ctx) { updateDialog = false }
    }
    if (helpDialog) {
        ChadHelpDialog { helpDialog = false }
    }
    if (settingsDialog) {
        val actions = listOf(
            "🛠️ مركز الصيانة" to { maintDialog = true },
            "⬆️ تحديث CHAD (بناء + تثبيت)" to {
                val idx = msgs.size
                msgs.add(CcMsg("assistant", "⏳ أبدأ التحديث...", "تحديث"))
                Thread {
                val r = ccSelfUpdate(ctx)
                    ccUi {
                        if (idx < msgs.size) msgs[idx] = msgs[idx].copy(text = r)
                        ccSave(prefs, msgs)
                    }
                }.start()
            },
            "🆕 مشروع جديد (نسيان الحالي)" to {
                prefs.edit().putBoolean("proj_zip_active", false).apply()
                msgs.add(CcMsg("assistant", "بدأنا مشروعاً جديداً. لن أعدّل المشروع السابق بعد الآن.", "مشروع جديد"))
                ccSave(prefs, msgs)
            },
            "📥 تنزيل آخر APK لمشروعك" to {
                msgs.add(CcMsg("assistant", "⏳ جاري البحث عن آخر APK جاهز...", "تنزيل"))
                ccDownloadApk(ctx) { r ->
                    msgs.add(CcMsg("assistant", r, "تنزيل"))
                    ccSave(prefs, msgs)
                }
            },
            "🔧 أصلح بناء آخر مشروع" to {
                msgs.add(CcMsg("assistant", "⏳ جاري فحص آخر بناء وإصلاحه...", "إصلاح"))
                ccRepoFix(ctx) { r ->
                    msgs.add(CcMsg("assistant", r, "إصلاح"))
                    ccSave(prefs, msgs)
                }
            },
            ("🌓 المظهر: " + (if (themeMode == "dark") "داكن" else if (themeMode == "light") "فاتح" else "تلقائي")) to {
                onTheme(if (themeMode == "auto") "dark" else if (themeMode == "dark") "light" else "auto")
            },
            "🔑 مفتاح الوصول" to { loginDialog = true },
            "🚪 تسجيل الخروج" to { logoutDialog = true }
        )
        AlertDialog(
            onDismissRequest = { settingsDialog = false },
            title = { Text("⚙️ الإعدادات") },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    actions.forEach { (label, run) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(pal.bot)
                                .clickable {
                                    settingsDialog = false
                                    run()
                                }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(label, fontSize = 14.sp, color = pal.text)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { settingsDialog = false }) { Text("إغلاق") } }
        )
    }
    if (historyDialog) {
        val df = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
        AlertDialog(
            onDismissRequest = { historyDialog = false },
            title = { Text("🗂 سجل المحادثات") },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (sessions.isEmpty()) {
                        Text("لا توجد محادثات محفوظة بعد.", fontSize = 13.sp, color = pal.meta)
                    } else {
                        sessions.forEach { s ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(pal.bot)
                                                                        .clickable {
                                        if (msgs.isNotEmpty()) ccUpsertSession(prefs, currentSessionId, msgs.toList())
                                        currentSessionId = s.id
                                        prefs.edit().putString("current_session_id", currentSessionId).apply()
                                        msgs.clear()
                                        msgs.addAll(s.msgs)
                                        ccSave(prefs, msgs)
                                        historyDialog = false
                                                                        }           
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(s.title, fontSize = 13.sp, color = pal.text, maxLines = 1)
                                    Text(df.format(Date(s.ts)) + " · " + s.msgs.size + " رسالة", fontSize = 11.sp, color = pal.meta)
                                }
                                Text(
                                    "🗑",
                                    fontSize = 16.sp,
                                    modifier = Modifier
                                        .clickable {
                                            val updated = sessions.filter { it.id != s.id }
                                            ccSaveSessions(prefs, updated)
                                            sessions = updated
                                        }
                                        .padding(horizontal = 6.dp, vertical = 4.dp)
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { historyDialog = false }) { Text("إغلاق") } }
        )
    }
    if (logoutDialog) {
        CcLoginDialog(pal, CcAuth.key.isNotBlank(), onDone = { loginDialog = false }, onCancel = { loginDialog = false })
    }
    if (logoutDialog) {
        AlertDialog(
            onDismissRequest = { logoutDialog = false },
            title = { Text("🚪 تسجيل الخروج") },
            text = { Text("سيُحذف مفتاح الوصول والمحادثات والمشروع الحالي والملفات المؤقتة من هذا الجهاز. لن يتأثر حسابك على GitHub ولا الخادم.") },
            confirmButton = {
                TextButton(onClick = {
                    logoutDialog = false
                    ccLogout(ctx)
                    msgs.clear()
                    attachments.clear()
                    input = ""
                    loginDialog = true
                }) { Text("تسجيل الخروج") }
            },
            dismissButton = { TextButton(onClick = { logoutDialog = false }) { Text("إلغاء") } }
        )
    }
}
