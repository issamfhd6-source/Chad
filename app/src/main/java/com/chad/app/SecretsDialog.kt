package com.chad.app

import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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

internal data class ChadSecretRow(
    val name: String,
    val detail: String
)

private fun ccSecretsReq(ctx: Context, body: JSONObject): JSONObject {
    val base = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .getString("worker_url", "https://chad-brain.issamfhd6.workers.dev")
        ?.trimEnd('/') ?: "https://chad-brain.issamfhd6.workers.dev"
    val c = URL(base + "/api/secrets").openConnection() as HttpURLConnection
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
internal fun ChadSecretsDialog(ctx: Context, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf("") }
    var dedicated by remember { mutableStateOf(false) }
    var ghRows by remember { mutableStateOf<List<ChadSecretRow>>(emptyList()) }
    var kvRows by remember { mutableStateOf<List<ChadSecretRow>>(emptyList()) }
    var addOpen by remember { mutableStateOf(false) }
    var sName by remember { mutableStateOf("") }
    var sVal by remember { mutableStateOf("") }
    var rotateOpen by remember { mutableStateOf(false) }
    var newTok by remember { mutableStateOf("") }
    var rotErr by remember { mutableStateOf("") }

    fun refresh() {
        loading = true
        err = ""
        scope.launch {
            val resGh = withContext(Dispatchers.IO) {
                try { ccSecretsReq(ctx, JSONObject().put("action", "list").put("repo", "Chad")) }
                catch (e: Exception) { JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال") }
            }
            val resKv = withContext(Dispatchers.IO) {
                try { ccSecretsReq(ctx, JSONObject().put("action", "kv_list")) }
                catch (e: Exception) { JSONObject().put("success", false) }
            }
            if (resGh.optBoolean("success", false)) {
                dedicated = resGh.optBoolean("usingDedicatedToken", false)
                val arr = resGh.optJSONArray("secrets")
                val list = mutableListOf<ChadSecretRow>()
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        list.add(ChadSecretRow(o.optString("name", ""), "آخر تحديث: " + o.optString("updatedAt", "").take(10)))
                    }
                }
                ghRows = list
            } else {
                err = resGh.optString("error", "تعذر جلب أسرار GitHub.")
            }
            if (resKv.optBoolean("success", false)) {
                val arr = resKv.optJSONArray("secrets")
                val list = mutableListOf<ChadSecretRow>()
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        list.add(ChadSecretRow(o.optString("name", ""), "القناع: " + o.optString("mask", "****")))
                    }
                }
                kvRows = list
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { refresh() }

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = Color(0xFF0E1420),
        titleContentColor = Color(0xFFF0F4F8),
        textContentColor = Color(0xFFF0F4F8),
        title = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("الأسرار والمفاتيح", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                TextButton(enabled = !busy, onClick = { addOpen = true; err = "" }) {
                    Text("+ حفظ في KV", color = Color(0xFF16C75B), fontSize = 12.sp)
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 390.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    if (dedicated) "التوكن المخصص GH_MAIN_OPS_TOKEN مفعّل ✅"
                    else "ملاحظة: يُستخدم التوكن الحالي. للأمان الأعلى أضف GH_MAIN_OPS_TOKEN.",
                    color = if (dedicated) Color(0xFF16C75B) else Color(0xFFFFD54F),
                    fontSize = 11.sp
                )
                if (loading) {
                    Text("جارٍ التحميل…", color = Color(0xFF8E9BAE), fontSize = 13.sp)
                } else {
                    if (err.isNotEmpty()) Text(err, color = Color(0xFFFF8A80), fontSize = 12.sp)
                    Button(
                        enabled = !busy,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1A2538)),
                        modifier = Modifier.fillMaxWidth(),
                        onClick = { rotErr = ""; newTok = ""; rotateOpen = true }
                    ) {
                        Text("🔑 تغيير APP_TOKEN الآن", color = Color(0xFF16C75B), fontSize = 13.sp)
                    }
                    Text("أسرار GitHub Actions (الأسماء فقط):", color = Color(0xFF2D9CDB), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    if (ghRows.isEmpty()) {
                        Text("لا توجد أسرار ظاهرة أو الصلاحية غير كافية.", color = Color(0xFF8E9BAE), fontSize = 11.sp)
                    } else {
                        ghRows.forEach { s ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFF121A2B))
                                    .border(1.dp, Color(0xFF1D2436), RoundedCornerShape(10.dp))
                                    .padding(9.dp)
                            ) {
                                Text(s.name, color = Color(0xFFF0F4F8), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                Text(s.detail, color = Color(0xFF8E9BAE), fontSize = 10.sp)
                            }
                        }
                    }
                    if (kvRows.isNotEmpty()) {
                        Text("أسرار CHAD_KV المحفوظة:", color = Color(0xFF16C75B), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        kvRows.forEach { s ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFF0C2A27))
                                    .border(1.dp, Color(0xFF147D44), RoundedCornerShape(10.dp))
                                    .padding(9.dp)
                            ) {
                                Text(s.name, color = Color(0xFFF0F4F8), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                Text(s.detail, color = Color(0xFFB5C0D0), fontSize = 10.sp)
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("إغلاق", color = Color(0xFF16C75B)) }
        },
        dismissButton = {
            TextButton(enabled = !loading && !busy, onClick = { refresh() }) { Text("تحديث", color = Color(0xFF2D9CDB)) }
        }
    )

    if (addOpen) {
        AlertDialog(
            onDismissRequest = { if (!busy) addOpen = false },
            containerColor = Color(0xFF0E1420),
            titleContentColor = Color(0xFFF0F4F8),
            textContentColor = Color(0xFFF0F4F8),
            title = { Text("حفظ سر في CHAD_KV") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = sName, onValueChange = { sName = it.uppercase() }, label = { Text("اسم السر (مثال: NEW_API_KEY)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = sVal, onValueChange = { sVal = it }, label = { Text("قيمة السر") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    if (err.isNotEmpty()) Text(err, color = Color(0xFFFF8A80), fontSize = 11.sp)
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF147D44)),
                    onClick = {
                        busy = true
                        err = ""
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                try {
                                    ccSecretsReq(ctx, JSONObject().put("action", "kv_set").put("name", sName.trim()).put("value", sVal.trim()))
                                } catch (e: Exception) {
                                    JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال")
                                }
                            }
                            busy = false
                            if (res.optBoolean("success", false)) {
                                Toast.makeText(ctx, res.optString("message", "تم الحفظ"), Toast.LENGTH_LONG).show()
                                sName = ""; sVal = ""; addOpen = false
                                refresh()
                            } else {
                                err = res.optString("error", "تعذر الحفظ.")
                            }
                        }
                    }
                ) {
                    Text(if (busy) "جارٍ الحفظ…" else "حفظ", color = Color.White)
                }
            },
            dismissButton = {
                OutlinedButton(enabled = !busy, onClick = { addOpen = false }) { Text("إلغاء", color = Color(0xFF8E9BAE)) }
            }
        )
    }

    if (rotateOpen) {
        AlertDialog(
            onDismissRequest = { if (!busy) rotateOpen = false },
            containerColor = Color(0xFF0E1420),
            titleContentColor = Color(0xFFF0F4F8),
            textContentColor = Color(0xFFF0F4F8),
            title = { Text("تغيير مفتاح الوصول APP_TOKEN") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "سيتم تفعيل المفتاح الجديد فوراً على السيرفر وتحديثه تلقائياً داخل هذا الهاتف حتى لا يخرجك من التطبيق.",
                        color = Color(0xFF8E9BAE),
                        fontSize = 11.sp
                    )
                    OutlinedTextField(
                        value = newTok,
                        onValueChange = { newTok = it; rotErr = "" },
                        label = { Text("APP_TOKEN الجديد (12+ محرف إنجليزي)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (rotErr.isNotEmpty()) Text(rotErr, color = Color(0xFFFF8A80), fontSize = 11.sp)
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF147D44)),
                    onClick = {
                        val t = newTok.trim()
                        if (t.length < 12) { rotErr = "يجب أن يكون 12 محرفاً على الأقل."; return@Button }
                        busy = true
                        rotErr = ""
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                try {
                                    ccSecretsReq(ctx, JSONObject().put("action", "rotate_app_token").put("newToken", t))
                                } catch (e: Exception) {
                                    JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال")
                                }
                            }
                            busy = false
                            if (res.optBoolean("success", false)) {
                                ccSaveKey(ctx, t)
                                Toast.makeText(ctx, res.optString("message", "تم تغيير APP_TOKEN"), Toast.LENGTH_LONG).show()
                                newTok = ""
                                rotateOpen = false
                            } else {
                                rotErr = res.optString("error", "تعذر تغيير المفتاح.")
                            }
                        }
                    }
                ) {
                    Text(if (busy) "جارٍ التحديث…" else "تأكيد وتفعيل", color = Color.White)
                }
            },
            dismissButton = {
                OutlinedButton(enabled = !busy, onClick = { rotateOpen = false }) { Text("إلغاء", color = Color(0xFF8E9BAE)) }
            }
        )
    }
}
