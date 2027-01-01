package com.chad.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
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

internal data class ChadProjectItem(
    val name: String,
    val description: String,
    val url: String,
    val updatedAt: String
)

internal fun ccValidateRepoName(raw: String): String? {
    val name = raw.trim()
    if (name.isEmpty()) return "اسم المشروع فارغ."
    if (name.lowercase() in setOf("chad", "chad-avs", "chad-main", "chad-brain")) return "هذا المستودع الأساسي محمي ولا يمكن تعديله."
    if (Regex("[A-Z]").containsMatchIn(name)) return "GitHub يرفض الحروف الكبيرة هنا. استخدم حروفاً إنجليزية صغيرة فقط."
    if (Regex("[^a-z0-9-]").containsMatchIn(name)) return "المسموح فقط: a-z و 0-9 وشرطة (-). لا مسافات ولا عربية ولا شرطة سفلية."
    if (!Regex("^[a-z0-9][a-z0-9-]{1,38}$").matches(name)) return "الطول يجب أن يكون بين 2 و 39 محرفاً."
    if (name.endsWith("-") || name.contains("--")) return "لا يجب أن ينتهي الاسم بشرطة (-) أو يحتوي على شرطتين متتاليتين (--)."
    return null
}

private fun ccProjectsRequest(ctx: Context, body: JSONObject): JSONObject {
    val base = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .getString("base_url", "https://chad-brain.issamfhd6.workers.dev")
        ?.trimEnd('/') ?: "https://chad-brain.issamfhd6.workers.dev"
    val c = URL(base + "/api/projects").openConnection() as HttpURLConnection
    c.requestMethod = "POST"
    c.setRequestProperty("Connection", "close")
    c.setRequestProperty("X-CHAD-Key", CcAuth.key)
    c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
    c.connectTimeout = 20000
    c.readTimeout = 30000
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
internal fun ChadProjectsDialog(ctx: Context, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf("") }
    var items by remember { mutableStateOf<List<ChadProjectItem>>(emptyList()) }
    var renameTarget by remember { mutableStateOf<ChadProjectItem?>(null) }
    var renameText by remember { mutableStateOf("") }
    var renameErr by remember { mutableStateOf("") }
    var deleteTarget by remember { mutableStateOf<ChadProjectItem?>(null) }
    var buildNote by remember { mutableStateOf("") }
    var buildNoteIsErr by remember { mutableStateOf(false) }

    fun checkBuild(repo: String, doFix: Boolean) {
        if (busy) return
        busy = true
        buildNoteIsErr = false
        buildNote = if (doFix) "جارٍ قراءة سجل الخطأ وإصلاح $repo…" else "جارٍ فحص حالة بناء $repo…"
        scope.launch {
            val res = withContext(Dispatchers.IO) {
                try {
                    val base = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE).getString("worker_url", "https://chad-brain.issamfhd6.workers.dev")
                        ?.trimEnd('/') ?: "https://chad-brain.issamfhd6.workers.dev"
                    val c = URL("$base/api/repofix").openConnection() as HttpURLConnection
                    c.requestMethod = "POST"
                    c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    c.setRequestProperty("X-CHAD-Key", CcAuth.key)
                    c.connectTimeout = 15000
                    c.readTimeout = 90000
                    c.doOutput = true
                    val body = JSONObject().put("repo", repo).put("action", if (doFix) "fix" else "status")
                    c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    val code = c.responseCode
                    val stream = if (code in 200..299) c.inputStream else c.errorStream
                    val txt = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
                    JSONObject(txt.ifBlank { "{}" })
                } catch (e: Exception) {
                    JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال")
                }
            }
            busy = false
            if (res.optBoolean("success")) {
                buildNoteIsErr = false
                val msg = res.optString("message").ifEmpty { res.optString("explanation") }
                val traceArr = res.optJSONArray("trace")
                val traceTxt = if (traceArr != null && traceArr.length() > 0) {
                    "\n" + (0 until traceArr.length()).map { "• " + traceArr.optString(it) }.joinToString("\n")
                } else ""
                buildNote = (if (msg.isNotEmpty()) "$repo — $msg" else "$repo — تم") + traceTxt
            } else {
                buildNoteIsErr = true
                buildNote = "$repo — " + res.optString("error", "تعذر تنفيذ العملية.")
            }
        }
    }

    fun loadProjects() {
        loading = true
        err = ""
        scope.launch {
            val res = withContext(Dispatchers.IO) {
                try {
                    ccProjectsRequest(ctx, JSONObject().put("action", "list"))
                } catch (e: Exception) {
                    JSONObject().put("success", false).put("error", "تعذر الاتصال بالسيرفر: " + (e.message ?: ""))
                }
            }
            if (res.optBoolean("success", false)) {
                val arr = res.optJSONArray("projects")
                val list = mutableListOf<ChadProjectItem>()
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        list.add(
                            ChadProjectItem(
                                name = o.optString("name", ""),
                                description = o.optString("description", ""),
                                url = o.optString("url", ""),
                                updatedAt = o.optString("updatedAt", "").take(10)
                            )
                        )
                    }
                }
                items = list
            } else {
                err = res.optString("error", "تعذر جلب المشاريع.")
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { loadProjects() }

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
                Text("مشاريعي على GitHub", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                TextButton(enabled = !loading && !busy, onClick = { loadProjects() }) {
                    Text("تحديث", color = Color(0xFF16C75B), fontSize = 13.sp)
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
                    "تُعرض فقط المشاريع التي أنشأها تشاد (المستودع الأساسي محمي دائماً).",
                    color = Color(0xFF8E9BAE),
                    fontSize = 11.sp
                )
                if (buildNote.isNotEmpty()) {
                    Text(
                        buildNote,
                        color = if (buildNoteIsErr) Color(0xFFFF8A80) else Color(0xFF7BE89E),
                        fontSize = 11.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (buildNoteIsErr) Color(0xFF2B181A) else Color(0xFF0C2A27))
                            .padding(8.dp)
                    )
                }
                if (loading) {
                    Text("جارٍ تحميل المشاريع من GitHub…", color = Color(0xFF8E9BAE), fontSize = 13.sp)
                } else if (err.isNotEmpty()) {
                    Text(err, color = Color(0xFFFF8A80), fontSize = 12.sp)
                } else if (items.isEmpty()) {
                    Text("لا توجد مشاريع منشأة بواسطة تشاد حالياً في حسابك.", color = Color(0xFF8E9BAE), fontSize = 13.sp)
                } else {
                    items.forEach { p ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color(0xFF121A2B))
                                .border(1.dp, Color(0xFF1D2436), RoundedCornerShape(12.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(p.name, color = Color(0xFFF0F4F8), fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            if (p.updatedAt.isNotEmpty()) {
                                Text("آخر تحديث: " + p.updatedAt, color = Color(0xFF8E9BAE), fontSize = 11.sp)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    "إعادة تسمية",
                                    color = Color(0xFF16C75B),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF0C2A27))
                                        .clickable(enabled = !busy) {
                                            renameTarget = p
                                            renameText = p.name
                                            renameErr = ""
                                        }
                                        .padding(horizontal = 10.dp, vertical = 6.dp)
                                )
                                Text(
                                    "حذف",
                                    color = Color(0xFFFF8A80),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF2B181A))
                                        .clickable(enabled = !busy) { deleteTarget = p }
                                        .padding(horizontal = 10.dp, vertical = 6.dp)
                                )
                                if (p.url.startsWith("https://")) {
                                    Text(
                                        "فتح",
                                        color = Color(0xFF2D9CDB),
                                        fontSize = 12.sp,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(Color(0xFF102233))
                                            .clickable {
                                                try {
                                                    ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(p.url)))
                                                } catch (e: Exception) { }
                                            }
                                            .padding(horizontal = 10.dp, vertical = 6.dp)
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    "حالة البناء",
                                    color = Color(0xFF8FD3FE),
                                    fontSize = 11.sp,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF102233))
                                        .clickable(enabled = !busy) { checkBuild(p.name, false) }
                                        .padding(horizontal = 10.dp, vertical = 5.dp)
                                )
                                Text(
                                    "إصلاح تلقائي",
                                    color = Color(0xFFFFD54F),
                                    fontSize = 11.sp,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF2B2410))
                                        .clickable(enabled = !busy) { checkBuild(p.name, true) }
                                        .padding(horizontal = 10.dp, vertical = 5.dp)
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

    val rTarget = renameTarget
    if (rTarget != null) {
        AlertDialog(
            onDismissRequest = { if (!busy) renameTarget = null },
            containerColor = Color(0xFF0E1420),
            titleContentColor = Color(0xFFF0F4F8),
            textContentColor = Color(0xFFF0F4F8),
            title = { Text("تعديل اسم المشروع") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("الاسم الحالي: " + rTarget.name, color = Color(0xFF8E9BAE), fontSize = 12.sp)
                    OutlinedTextField(
                        value = renameText,
                        onValueChange = {
                            renameText = it
                            renameErr = ccValidateRepoName(it) ?: ""
                        },
                        label = { Text("الاسم الجديد (a-z, 0-9, -)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (renameErr.isNotEmpty()) {
                        Text(renameErr, color = Color(0xFFFF8A80), fontSize = 11.sp)
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy && renameErr.isEmpty() && renameText.trim() != rTarget.name,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF147D44)),
                    onClick = {
                        val vErr = ccValidateRepoName(renameText)
                        if (vErr != null) {
                            renameErr = vErr
                            return@Button
                        }
                        busy = true
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                try {
                                    ccProjectsRequest(
                                        ctx,
                                        JSONObject()
                                            .put("action", "rename")
                                            .put("oldName", rTarget.name)
                                            .put("newName", renameText.trim())
                                    )
                                } catch (e: Exception) {
                                    JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال")
                                }
                            }
                            busy = false
                            if (res.optBoolean("success", false)) {
                                Toast.makeText(ctx, res.optString("message", "تم تغيير الاسم"), Toast.LENGTH_LONG).show()
                                renameTarget = null
                                loadProjects()
                            } else {
                                renameErr = res.optString("error", "تعذر تغيير الاسم.")
                            }
                        }
                    }
                ) {
                    Text(if (busy) "جارٍ الحفظ…" else "حفظ على GitHub", color = Color.White)
                }
            },
            dismissButton = {
                OutlinedButton(enabled = !busy, onClick = { renameTarget = null }) {
                    Text("إلغاء", color = Color(0xFF8E9BAE))
                }
            }
        )
    }

    val dTarget = deleteTarget
    if (dTarget != null) {
        AlertDialog(
            onDismissRequest = { if (!busy) deleteTarget = null },
            containerColor = Color(0xFF0E1420),
            titleContentColor = Color(0xFFF0F4F8),
            textContentColor = Color(0xFFF0F4F8),
            title = { Text("تأكيد حذف المشروع") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("هل أنت متأكد من حذف المستودع «" + dTarget.name + "» نهائياً من GitHub؟")
                    Spacer(modifier = Modifier.height(2.dp))
                    Text("لا يمكن التراجع عن هذا الإجراء بعد التنفيذ.", color = Color(0xFFFF8A80), fontSize = 12.sp)
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFB3261E)),
                    onClick = {
                        busy = true
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                try {
                                    ccProjectsRequest(
                                        ctx,
                                        JSONObject()
                                            .put("action", "delete")
                                            .put("name", dTarget.name)
                                            .put("confirm", true)
                                    )
                                } catch (e: Exception) {
                                    JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال")
                                }
                            }
                            busy = false
                            deleteTarget = null
                            if (res.optBoolean("success", false)) {
                                Toast.makeText(ctx, res.optString("message", "تم حذف المشروع"), Toast.LENGTH_LONG).show()
                                loadProjects()
                            } else {
                                err = res.optString("error", "تعذر حذف المشروع.")
                            }
                        }
                    }
                ) {
                    Text(if (busy) "جارٍ الحذف…" else "حذف نهائي", color = Color.White)
                }
            },
            dismissButton = {
                OutlinedButton(enabled = !busy, onClick = { deleteTarget = null }) {
                    Text("إلغاء", color = Color(0xFF8E9BAE))
                }
            }
        )
    }
}
