package com.chad.app

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private data class CcMsg(val role: String, val text: String, val meta: String = "")

private val CC_AGENTS = listOf(
    "auto" to "تلقائي",
    "ANDROID_ARCHITECT" to "معماري",
    "MEDIA_AGENT" to "وسائط",
    "PACKAGER_AGENT" to "حزم",
    "DEPLOY_AGENT" to "نشر",
    "QA_AGENT" to "جودة"
)

class ChatActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        System.setProperty("http.keepAlive", "false")
        setContent {
            MaterialTheme {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                    Surface(modifier = Modifier.fillMaxSize()) { CcChatScreen() }
                }
            }
        }
    }
}

private fun ccLoad(p: SharedPreferences): List<CcMsg> = try {
    val a = JSONArray(p.getString("chat_history", "[]"))
    (0 until a.length()).map {
        val o = a.getJSONObject(it)
        CcMsg(o.getString("r"), o.getString("t"), o.optString("m"))
    }
} catch (e: Exception) { emptyList() }

private fun ccSave(p: SharedPreferences, list: List<CcMsg>) {
    val a = JSONArray()
    list.takeLast(40).forEach {
        a.put(JSONObject().put("r", it.role).put("t", it.text).put("m", it.meta))
    }
    p.edit().putString("chat_history", a.toString()).apply()
}

private fun ccCallOnce(base: String, prompt: String, agent: String, history: List<Pair<String, String>>): CcMsg {
    return try {
        val root = base.trim().trimEnd('/').replace(Regex("/api/.*$"), "")
        val arr = JSONArray()
        history.forEach { arr.put(JSONObject().put("role", it.first).put("content", it.second)) }
        val body = JSONObject().put("prompt", prompt).put("agent", agent).put("history", arr)
        val c = URL("$root/api/agent").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.setRequestProperty("Connection", "close")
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
            CcMsg("assistant", j.optString("content"),
                j.optString("agent") + " · " + j.optString("provider").substringAfterLast('/'))
        } else {
            CcMsg("assistant", "فشل: " + j.optString("error", txt), "خطأ")
        }
    } catch (e: Exception) {
        CcMsg("assistant", "تعذر الاتصال: " + e.message, "خطأ")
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
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    LaunchedEffect(msgs.size, busy) {
        if (msgs.isNotEmpty()) listState.animateScrollToItem(msgs.size - 1)
    }

    fun send() {
        val text = input.trim()
        if (text.isEmpty() || busy) return
        val url = prefs.getString("worker_url", "").orEmpty().trim()
        if (url.isEmpty()) {
            msgs.add(CcMsg("assistant", "احفظ رابط الخادم أولاً من شاشة الأدوات.", "خطأ"))
            return
        }
        val history = msgs.filter { it.meta != "خطأ" }.takeLast(10).map { it.role to it.text }
        msgs.add(CcMsg("user", text))
        input = ""
        busy = true
        val chosen = agent
        scope.launch {
            val res = withContext(Dispatchers.IO) { ccCall(url, text, chosen, history) }
            msgs.add(res)
            busy = false
            ccSave(prefs, msgs)
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("CHAD A.V.S", fontSize = 20.sp, color = MaterialTheme.colorScheme.primary)
                Text("منصة التطوير والوسائط الذكية", fontSize = 12.sp)
            }
            TextButton(onClick = { ctx.startActivity(Intent(ctx, MainActivity::class.java)) }) {
                Text("الأدوات")
            }
            TextButton(onClick = {
                msgs.clear()
                ccSave(prefs, msgs)
            }) { Text("مسح") }
        }

        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            CC_AGENTS.forEach { (key, label) ->
                if (key == agent) {
                    Button(onClick = { agent = key }) { Text(label, fontSize = 12.sp) }
                } else {
                    OutlinedButton(onClick = { agent = key }) { Text(label, fontSize = 12.sp) }
                }
            }
        }

        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(msgs) { m ->
                val mine = m.role == "user"
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (mine) Arrangement.Start else Arrangement.End
                ) {
                    Box(
                        modifier = Modifier
                            .widthIn(max = 320.dp)
                            .background(
                                if (mine) MaterialTheme.colorScheme.primaryContainer
                                else MaterialTheme.colorScheme.surfaceVariant,
                                RoundedCornerShape(14.dp)
                            )
                            .padding(10.dp)
                    ) {
                        Column {
                            if (m.meta.isNotEmpty()) {
                                Text(m.meta, fontSize = 10.sp, color = MaterialTheme.colorScheme.primary)
                            }
                            SelectionContainer { Text(m.text, fontSize = 14.sp) }
                        }
                    }
                }
            }
            if (busy) {
                item { Text("⏳ الوكيل يعمل...", fontSize = 12.sp) }
            }
        }

        Spacer(modifier = Modifier.padding(top = 6.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                modifier = Modifier.weight(1f),
                placeholder = { Text("اكتب طلبك...") },
                maxLines = 4
            )
            Button(onClick = { send() }, enabled = !busy) { Text("إرسال") }
        }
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
