package com.chad.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream

internal data class CcToolResult(val text: String, val meta: String, val media: String = "")

private fun ccMediaDir(ctx: Context): File {
    val d = File(ctx.filesDir, "media")
    d.mkdirs()
    val all = d.listFiles()
    if (all != null && all.size > 30) {
        all.sortedBy { it.lastModified() }.take(all.size - 30).forEach { it.delete() }
    }
    return d
}

internal fun ccToolCall(ctx: Context, baseUrl: String, prompt: String, mode: String): CcToolResult {
    val task = if (mode == "TOOL_TTS") "audio_tts" else "image"
    val label = if (task == "image") "🎨 صورة" else "🔊 صوت"
    return try {
        val root = baseUrl.trim().trimEnd('/').replace(Regex("/api/.*$"), "")
        val body = JSONObject().put("task", task).put("prompt", prompt)
        val c = URL("$root/api/chat").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.setRequestProperty("Connection", "close")
        c.setRequestProperty("X-CHAD-Key", CcAuth.key)
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        c.connectTimeout = 20000
        c.readTimeout = 150000
        c.doOutput = true
        c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        val j = JSONObject(txt.trim())
        if (!j.optBoolean("success")) {
            CcToolResult("فشل: " + j.optString("error", txt.take(150)), "خطأ")
        } else if (task == "image") {
            val url = j.optString("imageUrl")
            val note = j.optString("content")
            val bmp = if (url.isNotEmpty()) downloadBitmap(url) else null
            if (bmp == null) {
                CcToolResult(
                    "تعذر تنزيل الصورة" + (if (url.isNotEmpty()) "\n" + url else "") + (if (note.isNotEmpty()) "\n" + note else ""),
                    "خطأ"
                )
            } else {
                val f = File(ccMediaDir(ctx), "chad_img_" + System.currentTimeMillis() + ".jpg")
                FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.JPEG, 90, it) }
                CcToolResult(note, label, "image|" + f.absolutePath + "|image/jpeg")
            }
        } else {
            val b64 = j.optString("audioBase64")
            if (b64.isEmpty()) {
                CcToolResult("لم يصل ملف صوتي. " + j.optString("content"), "خطأ")
            } else {
                val mimeA = j.optString("audioMime", "audio/mpeg").ifEmpty { "audio/mpeg" }
                val ext = if (mimeA.contains("wav")) "wav" else if (mimeA.contains("ogg")) "ogg" else "mp3"
                val f = File(ccMediaDir(ctx), "chad_audio_" + System.currentTimeMillis() + "." + ext)
                f.writeBytes(Base64.decode(b64, Base64.DEFAULT))
                CcToolResult(j.optString("content"), label, "audio|" + f.absolutePath + "|" + mimeA)
            }
        }
    } catch (e: Exception) {
        CcToolResult("تعذر الاتصال: " + e.message, "خطأ")
    }
}

@Composable
private fun CcChip(label: String, onClick: () -> Unit) {
    Text(
        label,
        fontSize = 12.sp,
        color = Color(0xFF075E54),
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(Color(0xFFE3F4EF))
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 6.dp)
    )
}

@Composable
internal fun CcMediaView(media: String) {
    val ctx = LocalContext.current
    val holder = remember { arrayOfNulls<MediaPlayer>(1) }
    var playing by remember { mutableStateOf(false) }
    DisposableEffect(media) {
        onDispose {
            try {
                holder[0]?.release()
            } catch (e: Exception) {
            }
            holder[0] = null
        }
    }
    val parts = media.split("|")
    if (parts.size < 3) return
    val kind = parts[0]
    val path = parts[1]
    val mime = parts[2]
    val file = File(path)
    if (!file.exists()) {
        Text("الملف لم يعد موجوداً", fontSize = 12.sp, color = Color(0xFF667781))
        return
    }
    if (kind == "image") {
        val bmp = remember(path) { BitmapFactory.decodeFile(path)?.asImageBitmap() }
        if (bmp != null) {
            Image(
                bitmap = bmp,
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 320.dp)
                    .padding(vertical = 4.dp)
                    .clip(RoundedCornerShape(10.dp))
            )
        }
    }
    Row(modifier = Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (kind == "audio") {
            CcChip(if (playing) "⏹ إيقاف" else "▶️ تشغيل") {
                try {
                    val cur = holder[0]
                    if (playing && cur != null) {
                        cur.stop()
                        cur.release()
                        holder[0] = null
                        playing = false
                    } else {
                        val mp = MediaPlayer()
                        mp.setDataSource(path)
                        mp.prepare()
                        mp.setOnCompletionListener { m ->
                            m.release()
                            holder[0] = null
                            playing = false
                        }
                        mp.start()
                        holder[0] = mp
                        playing = true
                    }
                } catch (e: Exception) {
                    playing = false
                    Toast.makeText(ctx, "تعذر التشغيل: " + e.message, Toast.LENGTH_SHORT).show()
                }
            }
        }
        CcChip("💾 حفظ") {
            val r = try {
                saveFileToDownloads(ctx, file, file.name, mime)
            } catch (e: Exception) {
                "فشل: " + e.message
            }
            Toast.makeText(ctx, r, Toast.LENGTH_LONG).show()
        }
        CcChip("↗️ مشاركة") { shareLocalFile(ctx, file, mime) }
        if (kind == "image") {
            CcChip("🔍 فتح") { openLocalFile(ctx, file, mime) }
        }
    }
}

internal fun ccSelfUpdate(ctx: Context): String {
    var msg: String
    var apk: File? = null
    try {
        val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        val base = prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty().trim()
            .trimEnd('/').replace(Regex("/api/.*$"), "")
        val c = URL("$base/api/apk").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.setRequestProperty("Connection", "close")
        c.setRequestProperty("X-CHAD-Key", CcAuth.key)
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        c.connectTimeout = 20000
        c.readTimeout = 60000
        c.doOutput = true
        c.outputStream.use { it.write(JSONObject().put("repo", "self").toString().toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        val j = JSONObject(txt.trim())
        if (!j.optBoolean("success")) {
            msg = "❌ " + j.optString("error", txt.take(150))
        } else {
            val dir = File(ctx.cacheDir, "apk")
            dir.mkdirs()
            val out = File(dir, "CHAD-update.apk")
            val c2 = URL(j.getString("url")).openConnection() as HttpURLConnection
            c2.connectTimeout = 20000
            c2.readTimeout = 150000
            if (c2.responseCode != 200) {
                msg = "❌ فشل التنزيل (HTTP " + c2.responseCode + "). أعد المحاولة."
            } else {
                var found = false
                ZipInputStream(c2.inputStream.buffered()).use { z ->
                    var e = z.nextEntry
                    while (e != null) {
                        if (!e.isDirectory && e.name.endsWith(".apk")) {
                            out.outputStream().use { z.copyTo(it) }
                            found = true
                            break
                        }
                        e = z.nextEntry
                    }
                }
                if (!found || out.length() < 1000) {
                    msg = "❌ لم أجد ملف APK داخل الحزمة."
                } else {
                    apk = out
                    val mb = Math.round(out.length() / 1048576.0 * 10) / 10.0
                    msg = "✅ تم تنزيل النسخة الموقّعة (" + mb + " MB). ستظهر شاشة التثبيت.\n" +
                        "إن ظهر «تعارض مع الحزمة» فالنسخة المثبتة موقّعة بمفتاح مختلف: احذفها مرة واحدة ثم ثبّت هذه."
                }
            }
        }
    } catch (e: Exception) {
        msg = "❌ تعذر: " + e.message
    }
    val f = apk
    if (f != null) {
        Handler(Looper.getMainLooper()).post { ccInstallApk(ctx, f) }
    }
    return msg
}
