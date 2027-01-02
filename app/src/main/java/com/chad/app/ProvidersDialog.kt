package com.chad.app

import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

internal data class ChadCustomProviderRow(
    val id: String,
    val label: String,
    val url: String,
    val model: String,
    val enabled: Boolean,
    val keyMask: String
)

private fun ccProvidersReq(ctx: Context, body: JSONObject): JSONObject {
    val base = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .getString("base_url", "https://chad-brain.issamfhd6.workers.dev")
        ?.trimEnd('/') ?: "https://chad-brain.issamfhd6.workers.dev"
    val c = URL(base + "/api/providers").openConnection() as HttpURLConnection
    c.requestMethod = "POST"
    c.setRequestProperty("Connection", "close")
    c.setRequestProperty("X-CHAD-Key", CcAuth.key)
    c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
    c.connectTimeout = 15000
    c.readTimeout = 25000
    c.doOutput = true
    c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
    val code = c.responseCode
    val stream = if (code in 200..299) c.inputStream else c.errorStream
    val txt = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: "{}"
    return try {
        JSONObject(txt)
    } catch (e: Exception) {
        JSONObject().put("success", false).put("error", "رد غير صالح من السيرفر ($code)")
    }
}

@Composable
internal fun ChadProvidersDialog(ctx: Context, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf("") }
    var discoverText by remember { mutableStateOf("") }
    var discoverItems by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var rows by remember { mutableStateOf<List<ChadCustomProviderRow>>(emptyList()) }
    var addOpen by remember { mutableStateOf(false) }
    var pLabel by remember { mutableStateOf("") }
    var pUrl by remember { mutableStateOf("https://") }
    var pModel by remember { mutableStateOf("") }
    var pKey by remember { mutableStateOf("") }

    fun parseRows(res: JSONObject) {
        val arr = res.optJSONArray("providers")
        val list = mutableListOf<ChadCustomProviderRow>()
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                list.add(
                    ChadCustomProviderRow(
                        id = o.optString("id", ""),
                        label = o.optString("label", ""),
                        url = o.optString("url", ""),
                        model = o.optString("model", ""),
                        enabled = o.optBoolean("enabled", true),
                        keyMask = o.optString("keyMask", "****")
                    )
                )
            }
        }
        rows = list
    }

    fun call(body: JSONObject, onOk: ((JSONObject) -> Unit)? = null) {
        busy = true
        err = ""
        scope.launch {
            val res = withContext(Dispatchers.IO) {
                try { ccProvidersReq(ctx, body) }
                catch (e: Exception) { JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال") }
            }
            busy = false
            loading = false
            if (res.optBoolean("success", false)) {
                if (res.has("providers")) parseRows(res)
                val msg = res.optString("message", "")
                if (msg.isNotEmpty()) Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show()
                onOk?.invoke(res)
            } else {
                err = res.optString("error", "تعذر تنفيذ العملية.")
            }
        }
    }

    LaunchedEffect(Unit) { call(JSONObject().put("action", "list")) }

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = Color(0xFF0E1420),
        titleContentColor = Color(0xFFF0F4F8),
        textContentColor = Color(0xFFF0F4F8),
        title = {
            Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("المزودون المخصصون", fontSize = 17.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                        TextButton(enabled = !busy, onClick = {
                            call(JSONObject().put("action", "discover")) { r ->
                                val dArr = r.optJSONArray("directory")
                                val sb = StringBuilder()
                                if (dArr != null) {
                                    for (i in 0 until dArr.length()) {
                                        val o = dArr.optJSONObject(i) ?: continue
                                        sb.append("• ").append(o.optString("label")).append("\n")
                                        sb.append("  الرابط: ").append(o.optString("url")).append("\n")
                                        sb.append("  موديل مقترح: ").append(o.optString("model")).append("\n")
                                        sb.append("  الطريقة: ").append(o.optString("howTo")).append("\n\n")
                                    }
                                }
                                val lArr = r.optJSONArray("liveOpenRouterFree")
                                if (lArr != null && lArr.length() > 0) {
                                    sb.append("موديلات OpenRouter المجانية الآن (${lArr.length()}):\n")
                                    for (i in 0 until lArr.length().coerceAtMost(8)) {
                                        val o = lArr.optJSONObject(i) ?: continue
                                        sb.append("  - ").append(o.optString("id")).append("\n")
                                    }
                                }
                                err = ""
                                val parsedDir = mutableListOf<JSONObject>()
                                if (dArr != null) {
                                    for (i in 0 until dArr.length()) {
                                        dArr.optJSONObject(i)?.let { parsedDir.add(it) }
                                    }
                                }
                                discoverItems = parsedDir
                                discoverText = sb.toString().trim()
                            }
                        }) {
                            Text("فحص المجانيين", color = Color(0xFF8FD3FE), fontSize = 12.sp, maxLines = 1, softWrap = false)
                        }
                        TextButton(enabled = !busy, onClick = { addOpen = true; err = "" }) {
                            Text("+ إضافة", color = Color(0xFF16C75B), fontSize = 13.sp, maxLines = 1, softWrap = false)
                        }
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 380.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    "أضف أي مزود مجاني يدعم صيغة OpenAI-compatible ليُحفظ على CHAD_KV ويعمل فوراً بدون تعديل الكود.",
                    color = Color(0xFF8E9BAE),
                    fontSize = 11.sp
                )
                if (discoverText.isNotEmpty()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("دليل المزودين المجانيين والفحص المباشر:", color = Color(0xFF8FD3FE), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text("إخفاء", color = Color(0xFF8E9BAE), fontSize = 11.sp, modifier = Modifier.clickable { discoverText = "" })
                        }
                        if (discoverItems.isNotEmpty()) {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(bottom = 4.dp)) {
                                discoverItems.forEach { o ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(Color(0xFF10151F))
                                            .border(1.dp, Color(0xFF1E293B), RoundedCornerShape(8.dp))
                                            .padding(horizontal = 8.dp, vertical = 6.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(o.optString("label"), color = Color(0xFFF5F7FA), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                            Text(o.optString("model"), color = Color(0xFF9AA5B4), fontSize = 10.sp)
                                        }
                                        Text(
                                            "تعبئة سريعة",
                                            color = Color(0xFF16C75B),
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(Color(0xFF0C2A27))
                                                .clickable {
                                                    pLabel = o.optString("label").substringBefore(" (").trim()
                                                    pUrl = o.optString("url")
                                                    pModel = o.optString("model")
                                                    pKey = ""
                                                    err = ""
                                                    addOpen = true
                                                }
                                                .padding(horizontal = 8.dp, vertical = 4.dp)
                                        )
                                    }
                                }
                            }
                        }
                        Text(discoverText, color = Color(0xFFD5DCE6), fontSize = 11.sp, lineHeight = 16.sp)
                    }
                }
                if (loading) {
                    Text("جارٍ التحميل…", color = Color(0xFF8E9BAE), fontSize = 13.sp)
                } else if (err.isNotEmpty()) {
                    Text(err, color = Color(0xFFFF8A80), fontSize = 12.sp)
                } else if (rows.isEmpty()) {
                    Text("لا توجد مزودات مخصصة مضافة بعد.", color = Color(0xFF8E9BAE), fontSize = 13.sp)
                } else {
                    rows.forEach { p ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color(0xFF121A2B))
                                .border(1.dp, if (p.enabled) Color(0xFF147D44) else Color(0xFF1D2436), RoundedCornerShape(12.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(p.label + " · " + p.model, color = Color(0xFFF0F4F8), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text("المفتاح: " + p.keyMask, color = Color(0xFF8E9BAE), fontSize = 11.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(
                                    if (p.enabled) "إيقاف" else "تفعيل",
                                    color = if (p.enabled) Color(0xFFFFD54F) else Color(0xFF16C75B),
                                    fontSize = 12.sp,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF1A2538))
                                        .clickable(enabled = !busy) {
                                            call(JSONObject().put("action", "toggle").put("id", p.id).put("enabled", !p.enabled))
                                        }
                                        .padding(horizontal = 9.dp, vertical = 5.dp)
                                )
                                Text(
                                    "اختبار",
                                    color = Color(0xFF2D9CDB),
                                    fontSize = 12.sp,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF102233))
                                        .clickable(enabled = !busy) {
                                            call(JSONObject().put("action", "test").put("id", p.id))
                                        }
                                        .padding(horizontal = 9.dp, vertical = 5.dp)
                                )
                                Text(
                                    "حذف",
                                    color = Color(0xFFFF8A80),
                                    fontSize = 12.sp,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF2B181A))
                                        .clickable(enabled = !busy) {
                                            call(JSONObject().put("action", "delete").put("id", p.id))
                                        }
                                        .padding(horizontal = 9.dp, vertical = 5.dp)
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy, onClick = onDismiss) {
                Text("إغلاق", color = Color(0xFF16C75B))
            }
        }
    )

    if (addOpen) {
        AlertDialog(
            onDismissRequest = { if (!busy) addOpen = false },
            containerColor = Color(0xFF0E1420),
            titleContentColor = Color(0xFFF0F4F8),
            textContentColor = Color(0xFFF0F4F8),
            title = { Text("إضافة مزود مخصص") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = pLabel, onValueChange = { pLabel = it }, label = { Text("الاسم (مثال: MyAI)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = pUrl, onValueChange = { pUrl = it }, label = { Text("رابط الـ Endpoint (https://...)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = pModel, onValueChange = { pModel = it }, label = { Text("اسم الموديل") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = pKey, onValueChange = { pKey = it }, label = { Text("مفتاح الـ API") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    if (err.isNotEmpty()) Text(err, color = Color(0xFFFF8A80), fontSize = 11.sp)
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF147D44)),
                    onClick = {
                        call(
                            JSONObject()
                                .put("action", "add")
                                .put("label", pLabel.trim())
                                .put("url", pUrl.trim())
                                .put("model", pModel.trim())
                                .put("apiKey", pKey.trim())
                        ) {
                            pLabel = ""; pUrl = "https://"; pModel = ""; pKey = ""
                            addOpen = false
                        }
                    }
                ) {
                    Text(if (busy) "جارٍ الحفظ…" else "حفظ", color = Color.White)
                }
            },
            dismissButton = {
                OutlinedButton(enabled = !busy, onClick = { addOpen = false }) {
                    Text("إلغاء", color = Color(0xFF8E9BAE))
                }
            }
        )
    }
}
