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

internal data class ChadQuotaRow(
    val id: String,
    val label: String,
    val dayReqs: Int,
    val dayTokens: Int,
    val monthReqs: Int,
    val monthTokens: Int,
    val dailyRef: Int,
    val remainingPct: Int,
    val lowQuota: Boolean,
    val note: String
)

private fun ccQuotaRequest(ctx: Context, action: String): JSONObject {
    val base = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .getString("base_url", "https://chad-brain.issamfhd6.workers.dev")
        ?.trimEnd('/') ?: "https://chad-brain.issamfhd6.workers.dev"
    val c = URL(base + "/api/quota").openConnection() as HttpURLConnection
    c.requestMethod = "POST"
    c.setRequestProperty("Connection", "close")
    c.setRequestProperty("X-CHAD-Key", CcAuth.key)
    c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
    c.connectTimeout = 15000
    c.readTimeout = 20000
    c.doOutput = true
    c.outputStream.use {
        it.write(JSONObject().put("action", action).toString().toByteArray(Charsets.UTF_8))
    }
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
internal fun ChadQuotaDialog(ctx: Context, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(true) }
    var err by remember { mutableStateOf("") }
    var day by remember { mutableStateOf("") }
    var month by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf<List<ChadQuotaRow>>(emptyList()) }
    var lowAlerts by remember { mutableStateOf<List<String>>(emptyList()) }

    fun fetch(action: String = "get") {
        loading = true
        err = ""
        scope.launch {
            val res = withContext(Dispatchers.IO) {
                try {
                    ccQuotaRequest(ctx, action)
                } catch (e: Exception) {
                    JSONObject().put("success", false).put("error", "تعذر الاتصال: " + (e.message ?: ""))
                }
            }
            if (res.optBoolean("success", false)) {
                day = res.optString("day", "")
                month = res.optString("month", "")
                note = res.optString("persistenceNote", "")
                val aArr = res.optJSONArray("lowAlerts")
                val aList = mutableListOf<String>()
                if (aArr != null) { for (i in 0 until aArr.length()) aList.add(aArr.optString(i)) }
                lowAlerts = aList
                val arr = res.optJSONArray("providers")
                val list = mutableListOf<ChadQuotaRow>()
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        list.add(
                            ChadQuotaRow(
                                id = o.optString("id", ""),
                                label = o.optString("label", ""),
                                dayReqs = o.optInt("dayReqs", 0),
                                dayTokens = o.optInt("dayTokens", 0),
                                monthReqs = o.optInt("monthReqs", 0),
                                monthTokens = o.optInt("monthTokens", 0),
                                dailyRef = o.optInt("dailyRef", 0),
                                remainingPct = o.optInt("remainingPct", -1),
                                lowQuota = o.optBoolean("lowQuota", false),
                                note = o.optString("note", "")
                            )
                        )
                    }
                }
                rows = list
                if (action == "reset") {
                    Toast.makeText(ctx, "تم تصفير العداد", Toast.LENGTH_SHORT).show()
                }
            } else {
                err = res.optString("error", "تعذر جلب الحصة.")
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { fetch("get") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color(0xFF0E1420),
        titleContentColor = Color(0xFFF0F4F8),
        textContentColor = Color(0xFFF0F4F8),
        title = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("حصة المزودين", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                TextButton(enabled = !loading, onClick = { fetch("get") }) {
                    Text("تحديث", color = Color(0xFF16C75B), fontSize = 13.sp)
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 400.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (day.isNotEmpty()) {
                    Text("اليوم: $day  ·  الشهر: $month", color = Color(0xFF2D9CDB), fontSize = 12.sp)
                }
                if (note.isNotEmpty()) {
                    Text(note, color = Color(0xFF8E9BAE), fontSize = 11.sp)
                }
                if (lowAlerts.isNotEmpty()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(Color(0xFF2B2210))
                            .border(1.dp, Color(0xFFFFB74D), RoundedCornerShape(10.dp))
                            .padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        lowAlerts.forEach { msg ->
                            Text("⚠️ " + msg, color = Color(0xFFFFD54F), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                if (loading) {
                    Text("جارٍ قراءة العداد…", color = Color(0xFF8E9BAE), fontSize = 13.sp)
                } else if (err.isNotEmpty()) {
                    Text(err, color = Color(0xFFFF8A80), fontSize = 12.sp)
                } else {
                    rows.forEach { r ->
                        val refTxt = if (r.dailyRef > 0) " / " + r.dailyRef + " (" + r.remainingPct + "% متبقٍ)" else ""
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color(0xFF121A2B))
                                .border(1.dp, Color(0xFF1D2436), RoundedCornerShape(12.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(r.label, color = Color(0xFFF0F4F8), fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    "اليوم: " + r.dayReqs + refTxt + " طلب",
                                    color = if (r.lowQuota) Color(0xFFFFB74D) else if (r.dayReqs > 0) Color(0xFF16C75B) else Color(0xFF8E9BAE),
                                    fontSize = 12.sp
                                )
                            }
                            Text(
                                "توكنز اليوم (تقديري): " + r.dayTokens + "  ·  الشهر: " + r.monthReqs + " طلب (" + r.monthTokens + " توكن)",
                                color = Color(0xFFB5C0D0),
                                fontSize = 11.sp
                            )
                            Text(r.note, color = Color(0xFF8E9BAE), fontSize = 10.sp)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("إغلاق", color = Color(0xFF16C75B))
            }
        },
        dismissButton = {
            TextButton(enabled = !loading, onClick = { fetch("reset") }) {
                Text("تصفير", color = Color(0xFFFF8A80))
            }
        }
    )
}
