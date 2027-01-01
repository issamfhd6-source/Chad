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

private fun ccVersionsReq(ctx: Context, body: JSONObject): JSONObject {
    val base = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        .getString("worker_url", "https://chad-brain.issamfhd6.workers.dev")
        ?.trimEnd('/') ?: "https://chad-brain.issamfhd6.workers.dev"
    val c = URL(base + "/api/versions").openConnection() as HttpURLConnection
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
    return try { JSONObject(txt) } catch (e: Exception) { JSONObject().put("success", false).put("error", "رد غير صالح ($code)") }
}

@Composable
internal fun ChadVersionsDialog(ctx: Context, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf("") }
    var versions by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    var extras by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    var updates by remember { mutableStateOf<List<Triple<String, String, String>>>(emptyList()) }
    var addOpen by remember { mutableStateOf(false) }
    var coord by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    fun applyData(res: JSONObject) {
        val vObj = res.optJSONObject("versions")
        val vList = mutableListOf<Pair<String, String>>()
        if (vObj != null) {
            val keys = vObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                vList.add(k to vObj.optString(k, ""))
            }
        }
        versions = vList
        val eArr = res.optJSONArray("extras")
        val eList = mutableListOf<Pair<String, String>>()
        if (eArr != null) {
            for (i in 0 until eArr.length()) {
                val o = eArr.optJSONObject(i) ?: continue
                eList.add(o.optString("coord", "") to o.optString("note", ""))
            }
        }
        extras = eList
        val uArr = res.optJSONArray("updates")
        val uList = mutableListOf<Triple<String, String, String>>()
        if (uArr != null) {
            for (i in 0 until uArr.length()) {
                val o = uArr.optJSONObject(i) ?: continue
                uList.add(Triple(o.optString("key", ""), o.optString("current", ""), o.optString("latest", "")))
            }
        }
        updates = uList
    }

    fun call(body: JSONObject, onOk: (() -> Unit)? = null) {
        busy = true; err = ""
        scope.launch {
            val res = withContext(Dispatchers.IO) {
                try { ccVersionsReq(ctx, body) }
                catch (e: Exception) { JSONObject().put("success", false).put("error", e.message ?: "خطأ اتصال") }
            }
            busy = false; loading = false
            if (res.optBoolean("success", false)) {
                applyData(res)
                val msg = res.optString("message", "")
                if (msg.isNotEmpty()) Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show()
                onOk?.invoke()
            } else {
                err = res.optString("error", "تعذر التنفيذ.")
            }
        }
    }

    LaunchedEffect(Unit) { call(JSONObject().put("action", "get")) }

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = Color(0xFF0E1420),
        titleContentColor = Color(0xFFF0F4F8),
        textContentColor = Color(0xFFF0F4F8),
        title = {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("إصدارات المكتبات", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                TextButton(enabled = !busy, onClick = { addOpen = true; err = "" }) {
                    Text("+ مكتبة", color = Color(0xFF16C75B), fontSize = 13.sp)
                }
            }
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth().heightIn(max = 400.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF102233)),
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { call(JSONObject().put("action", "check")) }
                ) {
                    Text(if (busy) "جارٍ الفحص…" else "🔍 فحص التحديثات الجديدة", color = Color(0xFF2D9CDB), fontSize = 13.sp)
                }
                if (err.isNotEmpty()) Text(err, color = Color(0xFFFF8A80), fontSize = 11.sp)
                if (updates.isNotEmpty()) {
                    Text("تحديثات متوفرة (الاعتماد يدوي فقط للأمان):", color = Color(0xFFFFD54F), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    updates.forEach { (k, cur, lat) ->
                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFF2B2210)).border(1.dp, Color(0xFFFFB74D), RoundedCornerShape(10.dp)).padding(9.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(k, color = Color(0xFFF0F4F8), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                Text("$cur ← $lat", color = Color(0xFFFFD54F), fontSize = 11.sp)
                            }
                            Text(
                                "اعتماد",
                                color = Color(0xFF16C75B),
                                fontSize = 12.sp,
                                modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(Color(0xFF0C2A27)).clickable(enabled = !busy) {
                                    call(JSONObject().put("action", "set").put("key", k).put("value", lat))
                                }.padding(horizontal = 10.dp, vertical = 5.dp)
                            )
                        }
                    }
                }
                Text("الإصدارات المعتمدة حالياً:", color = Color(0xFF16C75B), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                if (loading) Text("جارٍ التحميل…", color = Color(0xFF8E9BAE), fontSize = 12.sp)
                else versions.forEach { (k, v) ->
                    Row(
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(Color(0xFF121A2B)).padding(horizontal = 10.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(k, color = Color(0xFFF0F4F8), fontSize = 12.sp)
                        Text(v, color = Color(0xFF2D9CDB), fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                }
                if (extras.isNotEmpty()) {
                    Text("مكتبات إضافية مخصصة (Kotlin / Gradle):", color = Color(0xFF16C75B), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    extras.forEach { (c, n) ->
                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(Color(0xFF0C2A27)).padding(horizontal = 10.dp, vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(c, color = Color(0xFFF0F4F8), fontSize = 11.sp)
                                if (n.isNotEmpty()) Text(n, color = Color(0xFF8E9BAE), fontSize = 10.sp)
                            }
                            Text("حذف", color = Color(0xFFFF8A80), fontSize = 11.sp, modifier = Modifier.clickable(enabled = !busy) {
                                call(JSONObject().put("action", "delete_lib").put("coord", c))
                            }.padding(horizontal = 6.dp, vertical = 3.dp))
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("إغلاق", color = Color(0xFF16C75B)) } }
    )

    if (addOpen) {
        AlertDialog(
            onDismissRequest = { if (!busy) addOpen = false },
            containerColor = Color(0xFF0E1420),
            titleContentColor = Color(0xFFF0F4F8),
            textContentColor = Color(0xFFF0F4F8),
            title = { Text("إضافة مكتبة Kotlin / Gradle") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = coord, onValueChange = { coord = it }, label = { Text("group:artifact:version") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = note, onValueChange = { note = it }, label = { Text("وصف مختصر (اختياري)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    if (err.isNotEmpty()) Text(err, color = Color(0xFFFF8A80), fontSize = 11.sp)
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF147D44)),
                    onClick = {
                        call(JSONObject().put("action", "add_lib").put("coord", coord.trim()).put("note", note.trim())) {
                            coord = ""; note = ""; addOpen = false
                        }
                    }
                ) { Text("حفظ", color = Color.White) }
            },
            dismissButton = { OutlinedButton(enabled = !busy, onClick = { addOpen = false }) { Text("إلغاء", color = Color(0xFF8E9BAE)) } }
        )
    }
}
