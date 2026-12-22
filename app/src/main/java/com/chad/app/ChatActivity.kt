package com.chad.app

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.TextButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val WaTeal = Color(0xFF075E54)
private val WaGreen = Color(0xFF00A884)
private val WaBg = Color(0xFFECE5DD)
private val WaOut = Color(0xFFD9FDD3)
private val WaCodeBg = Color(0xFF1F2C34)
private val WaMeta = Color(0xFF667781)
private val WaText = Color(0xFF111B21)

private data class CcMsg(
    val role: String,
    val text: String,
    val meta: String = "",
    val ts: Long = System.currentTimeMillis(),
    val pkg: String = "",
    val media: String = ""
)

private val CC_AGENTS = listOf(
    "auto" to "تلقائي",
    "ANDROID_ARCHITECT" to "معماري",
    "MEDIA_AGENT" to "وسائط",
    "PACKAGER_AGENT" to "حزم",
    "DEPLOY_AGENT" to "نشر",
    "QA_AGENT" to "جودة",
    "TOOL_IMAGE" to "🎨 صورة",
    "TOOL_TTS" to "🔊 صوت"
)

class ChatActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ccSeedUrl(this)
        System.setProperty("http.keepAlive", "false")
        window.statusBarColor = android.graphics.Color.parseColor("#075E54")
        setContent {
            MaterialTheme {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                    Surface(modifier = Modifier.fillMaxSize(), color = WaBg) { CcChatScreen() }
                }
            }
        }
    }
}

private fun ccLoad(p: SharedPreferences): List<CcMsg> = try {
    val a = JSONArray(p.getString("chat_history", "[]"))
    (0 until a.length()).map {
        val o = a.getJSONObject(it)
        CcMsg(o.getString("r"), o.getString("t"), o.optString("m"), o.optLong("ts", 0L), o.optString("p"), o.optString("md"))
    }
} catch (e: Exception) { emptyList() }

private fun ccSave(p: SharedPreferences, list: List<CcMsg>) {
    val a = JSONArray()
    list.takeLast(40).forEach {
        a.put(JSONObject().put("r", it.role).put("t", it.text).put("m", it.meta).put("ts", it.ts).put("p", it.pkg).put("md", it.media))
    }
    p.edit().putString("chat_history", a.toString()).apply()
}

private fun ccCallOnce(base: String, prompt: String, agent: String, history: List<Pair<String, String>>): CcMsg {
    return try {
        val root = base.trim().trimEnd('/').replace(Regex("/api/.*$"), "")
        val arr = JSONArray()
        history.forEach { arr.put(JSONObject().put("role", it.first).put("content", it.second)) }
        val body = JSONObject().put("prompt", prompt).put("agent", agent).put("history", arr)
                  if (CcAtt.pending.isNotEmpty()) body.put("attachments", ccAttJson(CcAtt.pending))
                  if (CcProject.json.isNotEmpty()) {
                      try { body.put("project", JSONArray(CcProject.json)) } catch (e: Exception) { }
                  }
        val c = URL("$root/api/agent").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.setRequestProperty("Connection", "close")
        c.setRequestProperty("X-CHAD-Key", CcAuth.key)
        c.connectTimeout = 20000
        c.readTimeout = 90000
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        val j = JSONObject(txt)
        if (j.optBoolean("success")) {
            CcMsg("assistant", j.optString("content") + (if (j.optString("notice").isNotEmpty()) "\n\n⚠️ " + j.optString("notice") else ""),
                j.optString("agent") + " · " + j.optString("provider").substringAfterLast('/'), pkg = ccPkgOf(j))
        } else {
            CcMsg("assistant", "فشل: " + j.optString("error", txt), "خطأ")
        }
    } catch (e: Exception) {
        CcMsg("assistant", "تعذر الاتصال: " + e.message, "خطأ")
    }
}

private fun ccCall(base: String, prompt: String, agent: String, history: List<Pair<String, String>>): CcMsg {
    var r = ccCallOnce(base, prompt, agent, history)
    if (r.meta == "خطأ" && r.text.startsWith("تعذر الاتصال")) {
        Thread.sleep(700)
        r = ccCallOnce(base, prompt, agent, history)
    }
    return r
}

@Composable
private fun CcBubble(m: CcMsg) {
    val mine = m.role == "user"
    val clipboard = LocalClipboardManager.current
    val time = remember(m.ts) {
        if (m.ts > 0) SimpleDateFormat("hh:mm a", Locale.getDefault()).format(Date(m.ts)) else ""
    }
    val parts = remember(m.text) { m.text.split("```") }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (mine) Arrangement.Start else Arrangement.End
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 310.dp)
                .clip(
                    RoundedCornerShape(
                        topStart = if (mine) 2.dp else 14.dp,
                        topEnd = if (mine) 14.dp else 2.dp,
                        bottomEnd = 14.dp,
                        bottomStart = 14.dp
                    )
                )
                .background(if (mine) WaOut else Color.White)
                .padding(horizontal = 10.dp, vertical = 6.dp)
        ) {
            if (!mine && m.meta.isNotEmpty()) {
                Text(m.meta, fontSize = 11.sp, color = WaGreen, fontWeight = FontWeight.Bold)
            }
            parts.forEachIndexed { i, part ->
                if (i % 2 == 1) {
                    val first = part.substringBefore('\n').trim()
                    val hasLang = part.contains('\n') && first.length <= 12 && !first.contains(' ')
                    val code = (if (hasLang) part.substringAfter('\n') else part).trim('\n')
                    Column(
                        modifier = Modifier
                            .padding(vertical = 4.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(WaCodeBg)
                            .padding(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(if (hasLang) first else "code", fontSize = 11.sp, color = Color(0xFF8696A0))
                            Text(
                                "نسخ",
                                fontSize = 12.sp,
                                color = Color(0xFF53BDEB),
                                modifier = Modifier.clickable { clipboard.setText(AnnotatedString(code)) }
                            )
                        }
                        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                            Box(modifier = Modifier.horizontalScroll(rememberScrollState())) {
                                SelectionContainer {
                                    Text(
                                        code,
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 12.sp,
                                        color = Color(0xFFE6EDF3)
                                    )
                                }
                            }
                        }
                    }
                } else if (part.isNotBlank()) {
                    SelectionContainer { Text(part.trim(), fontSize = 15.sp, color = WaText) }
                }
            }
            if (m.media.isNotEmpty()) {
    CcMediaView(m.media)
}
if (m.pkg.isNotEmpty()) {
    val pkgCtx = LocalContext.current
Text(
    "🚀 ابنِ على GitHub",
    fontSize = 13.sp,
    color = Color.White,
    fontWeight = FontWeight.Bold,
    modifier = Modifier
        .padding(top = 6.dp)
        .clip(RoundedCornerShape(50))
        .background(WaTeal)
        .clickable { ccPublish(pkgCtx, m.pkg) }
        .padding(horizontal = 14.dp, vertical = 7.dp)
)

    Text(
        "📦 حفظ المشروع ZIP",
        fontSize = 13.sp,
        color = Color.White,
        fontWeight = FontWeight.Bold,
        modifier = Modifier
            .padding(top = 6.dp)
            .clip(RoundedCornerShape(50))
            .background(WaGreen)
            .clickable { ccExportZip(pkgCtx, m.pkg) }
            .padding(horizontal = 14.dp, vertical = 7.dp)
    )
}
if (time.isNotEmpty()) {
                Text(
                    time,
                    fontSize = 10.sp,
                    color = WaMeta,
                    modifier = Modifier.align(Alignment.End)
                )
            }
        }
    }
}

@Composable
private fun CcChatScreen() {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE) }
    val msgs = remember { mutableStateListOf<CcMsg>().apply { addAll(ccLoad(prefs)) } }
    var input by remember { mutableStateOf("") }
    var agent by remember { mutableStateOf("auto") }
    var busy by remember { mutableStateOf(false) }

var status by remember { mutableStateOf("يفكر...") }
var pendingVerb by remember { mutableStateOf("يفكر...") }
LaunchedEffect(busy) {
    if (busy) {
        status = "يفكر..."
        delay(2500)
        status = pendingVerb
        delay(25000)
        status = pendingVerb.removeSuffix("...") + "... قد يستغرق وقتاً أطول"
        delay(30000)
        status = "ما زال يعمل على طلبك، لحظات..."
    }
}

    var menu by remember { mutableStateOf(false) }

var keyDialog by remember { mutableStateOf(false) }
              var maintDialog by remember { mutableStateOf(false) }
              if (maintDialog) { CcMaintenanceDialog { maintDialog = false } }
if (keyDialog) {
    var tmp by remember { mutableStateOf(CcAuth.key) }
    AlertDialog(
        onDismissRequest = { keyDialog = false },
        title = { Text("مفتاح الوصول") },
        text = {
            OutlinedTextField(
                value = tmp,
                onValueChange = { tmp = it },
                singleLine = true,
                placeholder = { Text("الصق المفتاح هنا") }
            )
        },
        confirmButton = {
            TextButton(onClick = { ccSaveKey(ctx, tmp.trim()); keyDialog = false }) { Text("حفظ") }
        },
        dismissButton = {
            TextButton(onClick = { keyDialog = false }) { Text("إلغاء") }
        }
    )
}

    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
              val attachments = remember { mutableStateListOf<CcAttach>() }
              val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
                  if (uri != null) {
                      ccAttPick(ctx, uri, attachments.size, attachments.sumOf { it.data.length }) { list ->
    list.forEach { a ->
        if (a.kind == "project") {
            val cnt = try { JSONArray(a.data).length() } catch (e: Exception) { 0 }
            msgs.add(CcMsg("assistant", "📦 تم تحميل المشروع «" + a.name + "» (" + cnt + " ملف).\nاكتب ما تريده: شرح المشروع، إضافة ميزة، تعديل شاشة، أو إصلاح خطأ. وبعد التعديل اضغط «🚀 ابنِ على GitHub».", "مشروع مرفوع", pkg = a.data))
            ccSave(prefs, msgs)
        } else {
            attachments.add(a)
        }
    }
}
                  }
              }

    LaunchedEffect(msgs.size, busy) {
        val count = 1 + msgs.size + (if (busy) 1 else 0)
        listState.animateScrollToItem(count - 1)
    }

    fun send() {
        val text = input.trim().ifEmpty { if (attachments.isNotEmpty()) "حلّل المرفقات وأخبرني بأهم ما فيها" else "" }
        if ((text.isEmpty() && attachments.isEmpty()) || busy) return
        val url = prefs.getString("worker_url", "").orEmpty().trim()
        if (url.isEmpty()) {
            msgs.add(CcMsg("assistant", "احفظ رابط الخادم أولاً من شاشة الأدوات.", "خطأ"))
            return
        }
        val history = msgs.filter { it.meta != "خطأ" }.takeLast(10).map { it.role to it.text }
        msgs.add(CcMsg("user", (if (attachments.isNotEmpty()) attachments.joinToString("\n") { "📎 " + it.name } + "\n" else "") + text))
        input = ""
        busy = true
        val chosen = agent
                  CcAtt.pending = attachments.toList()
                  attachments.clear()
                  val lastReset = msgs.indexOfLast { it.meta == "مشروع جديد" }
                  CcProject.json = msgs.filterIndexed { i, m -> i > lastReset && m.pkg.isNotEmpty() }.lastOrNull()?.pkg.orEmpty()
                  pendingVerb = ccIntentVerb(text, chosen)
        scope.launch {
            val res = withContext(Dispatchers.IO) {
    if (chosen.startsWith("TOOL_")) {
        val tr = ccToolCall(ctx, url, text, chosen)
        CcMsg("assistant", tr.text, tr.meta, media = tr.media)
    } else {
        ccCall(url, text, chosen, history)
    }
}
                      CcAtt.pending = emptyList()
            msgs.add(res)
            busy = false
            ccSave(prefs, msgs)
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(WaBg)) {
        // الشريط العلوي
        Row(
            modifier = Modifier.fillMaxWidth().background(WaTeal).padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier.size(40.dp).clip(CircleShape).background(Color.White),
                contentAlignment = Alignment.Center
            ) {
                Text("C", color = WaTeal, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("CHAD A.V.S", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Text(
                    if (busy) status else "منصة التطوير والوسائط الذكية",
                    color = Color(0xFFCDE8E3),
                    fontSize = 12.sp
                )
            }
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
                    DropdownMenuItem(
                        text = { Text("الأدوات (صور / صوت / فيديو)") },
                        onClick = {
                            menu = false
                            ctx.startActivity(Intent(ctx, MainActivity::class.java))
                        }
                    )
                    DropdownMenuItem(text = { Text("🆕 مشروع جديد (نسيان الحالي)") }, onClick = {
    menu = false
    msgs.add(CcMsg("assistant", "بدأنا مشروعاً جديداً. لن أعدّل المشروع السابق بعد الآن.", "مشروع جديد"))
    ccSave(prefs, msgs)
})
DropdownMenuItem(text = { Text("📥 تنزيل وتثبيت آخر APK") }, onClick = {
    menu = false
    msgs.add(CcMsg("assistant", "⏳ جاري البحث عن آخر APK جاهز...", "تنزيل"))
    ccDownloadApk(ctx) { r ->
        msgs.add(CcMsg("assistant", r, "تنزيل"))
        ccSave(prefs, msgs)
    }
})
DropdownMenuItem(text = { Text("🔧 أصلح بناء آخر مشروع") }, onClick = {
    menu = false
    msgs.add(CcMsg("assistant", "⏳ جاري فحص آخر بناء وإصلاحه...", "إصلاح"))
    ccRepoFix(ctx) { r ->
        msgs.add(CcMsg("assistant", r, "إصلاح"))
        ccSave(prefs, msgs)
    }
})
DropdownMenuItem(text = { Text("🛠️ مركز الصيانة") }, onClick = { menu = false; maintDialog = true })
                              DropdownMenuItem(text = { Text("مفتاح الوصول") }, onClick = { menu = false; keyDialog = true })
DropdownMenuItem(
                        text = { Text("مسح المحادثة") },
                        onClick = {
                            menu = false
                            msgs.clear()
                            ccSave(prefs, msgs)
                        }
                    )
                }
            }
        }

        // اختيار الوكيل
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 10.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            CC_AGENTS.forEach { (key, label) ->
                val sel = key == agent
                Text(
                    label,
                    fontSize = 13.sp,
                    color = if (sel) Color(0xFF005C4B) else Color(0xFF54656F),
                    fontWeight = if (sel) FontWeight.Bold else FontWeight.Normal,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(if (sel) WaOut else Color.White)
                        .clickable { agent = key }
                        .padding(horizontal = 14.dp, vertical = 7.dp)
                )
            }
        }

        // الرسائل
        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            item {
                Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    if (msgs.isEmpty()) {
                        Text(
                            "مرحباً بك في CHAD A.V.S 👋\nاكتب طلبك، واختر الوكيل المناسب أو اتركه على «تلقائي». يمكنك نسخ الأكواد بضغطة واحدة.",
                            fontSize = 13.sp,
                            color = Color(0xFF54656F),
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color(0xFFFFF3C4))
                                .padding(12.dp)
                        )
                    } else {
                        Text(
                            "اليوم",
                            fontSize = 12.sp,
                            color = WaMeta,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color(0xFFF5F0EA))
                                .padding(horizontal = 12.dp, vertical = 4.dp)
                        )
                    }
                }
            }
            items(msgs) { m -> CcBubble(m) }
            if (busy) {
                item {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        Text(
                            status,
                            fontSize = 13.sp,
                            color = WaMeta,
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .background(Color.White)
                                .padding(horizontal = 14.dp, vertical = 8.dp)
                        )
                    }
                }
            }
        }

        if (attachments.isNotEmpty()) {
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        attachments.toList().forEach { a ->
            Text(
                "📎 " + a.name.take(18) + "  ✕",
                fontSize = 12.sp,
                color = WaTeal,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(Color.White)
                    .clickable { attachments.remove(a) }
                    .padding(horizontal = 12.dp, vertical = 6.dp)
            )
        }
    }
}
// شريط الإدخال
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.Bottom
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(26.dp))
                    .background(Color.White)
                    .padding(horizontal = 16.dp, vertical = 13.dp)
            ) {
                if (input.isEmpty()) {
                    Text("اكتب رسالة", color = WaMeta, fontSize = 16.sp)
                }
                BasicTextField(
                    value = input,
                    onValueChange = { input = it },
                    textStyle = TextStyle(fontSize = 16.sp, color = WaText),
                    cursorBrush = SolidColor(WaGreen),
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            Spacer(modifier = Modifier.width(6.dp))
Box(
    modifier = Modifier
        .size(46.dp)
        .clip(CircleShape)
        .background(Color.White)
        .clickable { picker.launch("*/*") },
    contentAlignment = Alignment.Center
) { Text("📎", fontSize = 20.sp) }
Spacer(modifier = Modifier.width(6.dp))
            Box(
                modifier = Modifier
                    .size(50.dp)
                    .clip(CircleShape)
                    .background(if (busy) Color(0xFF8FBDB5) else WaGreen)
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

private fun ccIntentVerb(prompt: String, agent: String): String {
    val p = prompt.lowercase()
    fun has(vararg w: String): Boolean = w.any { p.contains(it) }
    return when {
        has("خطأ", "error", "exception", "فشل", "crash", "مشكلة", "bug") -> "يفحص ويحلل المشكلة..."
        agent == "PACKAGER_AGENT" || has("حزمة", "مشروع كامل", "zip") -> "ينشئ ملفات المشروع..."
        agent == "MEDIA_AGENT" || has("صورة", "صوت", "فيديو", "image", "video", "tts") -> "يجهّز الوسائط..."
        agent == "DEPLOY_AGENT" || has("workflow", "نشر", "deploy", "actions", "release") -> "يجهّز خطوات النشر..."
        agent == "QA_AGENT" || has("راجع", "مراجعة", "review", "اختبار") -> "يراجع ويدقّق..."
        has("اشرح", "ما هو", "ما هي", "كيف", "لماذا", "شو ", "ليش", "what", "how", "why", "explain") -> "يفكر ويحلل..."
        has("تطبيق", "واجهة", "شاشة", "تصميم", "app", "ui") -> "ينشئ ويصمّم..."
        has("كود", "دالة", "function", "class", "kotlin", "compose", "اكتب") -> "يكتب الكود..."
        else -> "يفكر..."
    }
}
