package com.chad.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedButton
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

private fun getInstalledVersion(ctx: Context): Pair<String, Long> {
    return try {
        val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        val name = pi.versionName ?: "1.0"
        val code = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else @Suppress("DEPRECATION") pi.versionCode.toLong()
        Pair(name, code)
    } catch (_: Exception) {
        Pair("1.0", 0L)
    }
}

private fun ccUpdateReq(ctx: Context, versionCode: Long, refresh: Boolean): JSONObject {
    val base = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .getString("worker_url", "https://chad-brain.issamfhd6.workers.dev")
        ?.trimEnd('/') ?: "https://chad-brain.issamfhd6.workers.dev"
    val c = URL(base + "/api/app-update").openConnection() as HttpURLConnection
    c.requestMethod = "POST"
    c.setRequestProperty("Connection", "close")
    c.setRequestProperty("X-CHAD-Key", CcAuth.key)
    c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
    c.connectTimeout = 15000
    c.readTimeout = 25000
    c.doOutput = true
    val payload = JSONObject().put("versionCode", versionCode).put("refresh", refresh)
    c.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
    val code = c.responseCode
    val stream = if (code in 200..299) c.inputStream else (c.errorStream ?: c.inputStream)
    val raw = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
    return try { JSONObject(raw) } catch (_: Exception) { JSONObject().put("success", false).put("error", "رد غير صالح (HTTP $code)") }
}

@Composable
fun ChadUpdateDialog(ctx: Context, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    val (curName, curCode) = remember { getInstalledVersion(ctx) }
    var loading by remember { mutableStateOf(true) }
    var err by remember { mutableStateOf<String?>(null) }
    var hasRelease by remember { mutableStateOf(false) }
    var hasUpdate by remember { mutableStateOf(false) }
    var latestName by remember { mutableStateOf("") }
    var latestCode by remember { mutableStateOf(0L) }
    var downloadUrl by remember { mutableStateOf("") }
    var releaseUrl by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }

    fun check(force: Boolean) {
        loading = true
        err = null
        scope.launch {
            try {
                val res = withContext(Dispatchers.IO) { ccUpdateReq(ctx, curCode, force) }
                if (!res.optBoolean("success", false)) {
                    err = res.optString("error", "تعذر فحص التحديثات")
                } else {
                    hasRelease = res.optBoolean("hasRelease", false)
                    hasUpdate = res.optBoolean("hasUpdate", false)
                    latestName = res.optString("versionName", "")
                    latestCode = res.optLong("versionCode", 0L)
                    downloadUrl = res.optString("downloadUrl", "")
                    releaseUrl = res.optString("releaseUrl", "")
                    notes = res.optString("notes", "")
                }
            } catch (e: Exception) {
                err = "خطأ اتصال: ${e.message ?: "غير معروف"}"
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(Unit) { check(false) }

    val cardBg = Color(0xFF0A111C)
    val accent = Color(0xFF10B981)

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color(0xFF05070B),
        title = {
            Text("فحص تحديثات تشاد", color = Color(0xFFF5F7FA), fontWeight = FontWeight.Bold, fontSize = 17.sp)
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 360.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    "النسخة المثبتة: v$curName ($curCode)",
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(cardBg)
                        .border(1.dp, accent.copy(alpha = 0.25f), RoundedCornerShape(10.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (loading) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = accent)
                            Text("جارٍ فحص آخر إصدار على GitHub...", color = Color(0xFFE2E8F0), fontSize = 13.sp)
                        }
                    } else if (err != null) {
                        Text(err ?: "", color = Color(0xFFFCA5A5), fontSize = 13.sp)
                    } else if (!hasRelease) {
                        Text("لا توجد إصدارات APK منشورة بعد على GitHub Releases.", color = Color(0xFFE2E8F0), fontSize = 13.sp)
                    } else if (hasUpdate) {
                        Text("تحديث جديد متوفر: v$latestName ($latestCode)", color = accent, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        if (notes.isNotBlank()) {
                            Text(notes, color = Color(0xFFCBD5E1), fontSize = 12.sp)
                        }
                    } else {
                        Text("أنت على أحدث نسخة من تشاد (v$latestName).", color = accent, fontWeight = FontWeight.Medium, fontSize = 13.sp)
                    }
                }
                if (!loading && hasRelease && (downloadUrl.isNotBlank() || releaseUrl.isNotBlank())) {
                    Spacer(Modifier.height(2.dp))
                    Button(
                        onClick = {
                            val target = if (downloadUrl.isNotBlank()) downloadUrl else releaseUrl
                            try {
                                ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target)))
                            } catch (_: Exception) {
                                Toast.makeText(ctx, "تعذر فتح رابط التحميل", Toast.LENGTH_SHORT).show()
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = accent, contentColor = Color(0xFF04110D)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (downloadUrl.isNotBlank()) "تحميل وتثبيت APK" else "فتح صفحة الإصدار", fontWeight = FontWeight.Bold)
                    }
                }
            }
        },
        confirmButton = {
            OutlinedButton(onClick = { check(true) }, enabled = !loading) {
                Text("إعادة الفحص", color = Color(0xFFF5F7FA))
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("إغلاق", color = Color(0xFF94A3B8))
            }
        }
    )
}
