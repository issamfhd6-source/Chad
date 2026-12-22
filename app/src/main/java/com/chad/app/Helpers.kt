package com.chad.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

fun queryDisplayName(context: Context, uri: Uri): String {
    var name = "ملف"
    try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) name = c.getString(idx) ?: name
            }
        }
    } catch (e: Exception) {}
    return name
}

fun scaleBitmap(bmp: Bitmap, maxDim: Int): Bitmap {
    val scale = minOf(maxDim.toFloat() / bmp.width, maxDim.toFloat() / bmp.height, 1f)
    if (scale >= 1f) return bmp
    val w = (bmp.width * scale).toInt().coerceAtLeast(1)
    val h = (bmp.height * scale).toInt().coerceAtLeast(1)
    val scaled = Bitmap.createScaledBitmap(bmp, w, h, true)
    if (scaled != bmp) bmp.recycle()
    return scaled
}

fun loadScaledBitmap(context: Context, uri: Uri, maxDim: Int): Bitmap? {
    return try {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        var sample = 1
        while (opts.outWidth / sample > maxDim || opts.outHeight / sample > maxDim) sample *= 2
        val opts2 = BitmapFactory.Options().apply { inSampleSize = sample }
        val bmp = context.contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, opts2)
        } ?: return null
        scaleBitmap(bmp, maxDim)
    } catch (e: Exception) {
        null
    }
}

fun bitmapToJpegBase64(bmp: Bitmap, quality: Int = 80): String {
    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
}

fun bitmapToTempFile(context: Context, bmp: Bitmap, prefix: String): File {
    val f = File(context.cacheDir, "${prefix}_${System.currentTimeMillis()}.jpg")
    FileOutputStream(f).use { out -> bmp.compress(Bitmap.CompressFormat.JPEG, 90, out) }
    return f
}

fun extractVideoInfo(context: Context, uri: Uri): Pair<Bitmap?, String> {
    val retriever = MediaMetadataRetriever()
    return try {
        retriever.setDataSource(context, uri)
        val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val frame = retriever.getFrameAtTime(1_000_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            ?: retriever.getFrameAtTime(0)
        val meta = "المدة: ${durationMs / 1000} ثانية، الأبعاد: ${width}x$height"
        frame to meta
    } catch (e: Exception) {
        null to ""
    } finally {
        try { retriever.release() } catch (e: Exception) {}
    }
}

fun mediaDurationMs(context: Context, uri: Uri): Long {
    val retriever = MediaMetadataRetriever()
    return try {
        retriever.setDataSource(context, uri)
        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
    } catch (e: Exception) {
        0L
    } finally {
        try { retriever.release() } catch (e: Exception) {}
    }
}

fun readBytesLimited(context: Context, uri: Uri, limit: Int): ByteArray {
    val input = context.contentResolver.openInputStream(uri) ?: throw Exception("تعذر قراءة الملف")
    input.use { ins ->
        val out = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var total = 0
        while (true) {
            val n = ins.read(buf)
            if (n <= 0) break
            total += n
            if (total > limit) {
                throw Exception("الملف الصوتي كبير جدًا. استخدم مقطعًا أقل من 1.2 ميجابايت (حوالي 30 ثانية MP3).")
            }
            out.write(buf, 0, n)
        }
        return out.toByteArray()
    }
}

fun audioFormatFrom(fileName: String): String {
    val lower = fileName.lowercase()
    return when {
        lower.endsWith(".wav") -> "wav"
        lower.endsWith(".mp3") -> "mp3"
        lower.endsWith(".m4a") || lower.endsWith(".aac") -> "m4a"
        lower.endsWith(".ogg") || lower.endsWith(".opus") -> "ogg"
        else -> "mp3"
    }
}

fun downloadBitmap(urlStr: String): Bitmap? {
    if (urlStr.startsWith("data:")) {
        return try {
            val raw = android.util.Base64.decode(urlStr.substringAfter("base64,"), android.util.Base64.DEFAULT)
            android.graphics.BitmapFactory.decodeByteArray(raw, 0, raw.size)
        } catch (e: Exception) {
            null
        }
    }
    var conn: HttpURLConnection? = null
    return try {
        val url = URL(urlStr)
        conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 30000
            readTimeout = 60000
            instanceFollowRedirects = true
        }
        if (conn.responseCode !in 200..299) return null
        conn.inputStream.use { BitmapFactory.decodeStream(it) }
    } catch (e: Exception) {
        null
    } finally {
        try { conn?.disconnect() } catch (e: Exception) {}
    }
}

fun testWorker(workerUrl: String): String {
    val url = URL(workerUrl.trimEnd('/') + "/api/health")
    val conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 20000
        readTimeout = 20000
    }
    val code = conn.responseCode
    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
    val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
    conn.disconnect()
    if (code !in 200..299) throw Exception("HTTP $code: ${text.take(200)}")
    val json = JSONObject(text)
    if (json.optString("status") != "ok") throw Exception("استجابة غير متوقعة: ${text.take(200)}")
    return "الاتصال ناجح (${json.optString("service")} ${json.optString("version")})"
}

fun buildAndSendWorkerRequest(
    context: Context,
    workerUrl: String,
    mode: TaskMode,
    prompt: String,
    uri: Uri?,
    fileName: String,
    mediaMeta: String
): JSONObject {
    val payload = JSONObject()
    payload.put("task", mode.apiTask)
    payload.put("mode", mode.apiTask)
    payload.put("prompt", prompt)

    when (mode) {
        TaskMode.IMAGE_ANALYZE, TaskMode.IMAGE_EDIT -> {
            val u = uri ?: throw Exception("اختر صورة أولًا")
            val bmp = loadScaledBitmap(context, u, 768) ?: throw Exception("تعذر قراءة الصورة")
            payload.put("imageBase64", bitmapToJpegBase64(bmp, 80))
            payload.put("imageMime", "image/jpeg")
        }
        TaskMode.VIDEO_ANALYZE -> {
            val u = uri ?: throw Exception("اختر فيديو أولًا")
            val (frame, meta) = extractVideoInfo(context, u)
            val bmp = frame ?: throw Exception("تعذر استخراج إطار من الفيديو")
            val scaled = scaleBitmap(bmp, 768)
            payload.put("imageBase64", bitmapToJpegBase64(scaled, 80))
            payload.put("imageMime", "image/jpeg")
            payload.put("videoMeta", if (mediaMeta.isNotBlank()) "$meta | $mediaMeta" else meta)
        }
        TaskMode.AUDIO_STT -> {
            val u = uri ?: throw Exception("اختر ملفًا صوتيًا أولًا")
            val bytes = readBytesLimited(context, u, 1_200_000)
            val format = audioFormatFrom(fileName)
            payload.put("audioBase64", Base64.encodeToString(bytes, Base64.NO_WRAP))
            payload.put("audioFormat", format)
            payload.put("audioMime", context.contentResolver.getType(u) ?: "audio/$format")
            payload.put("audioName", fileName)
        }
        else -> {}
    }

    val url = URL(workerUrl.trimEnd('/') + "/api/chat")
    val conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        setRequestProperty("X-CHAD-Key", CcAuth.key)
        connectTimeout = 30000
        readTimeout = 180000
        doOutput = true
        setRequestProperty("Content-Type", "application/json; charset=utf-8")
        setRequestProperty("Accept", "application/json")
    }

    val bytes = payload.toString().toByteArray(Charsets.UTF_8)
    conn.outputStream.use { it.write(bytes) }

    val code = conn.responseCode
    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
    val respText = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
    conn.disconnect()

    if (respText.isBlank()) throw Exception("استجابة فارغة من الخادم (HTTP $code)")
    return try {
        JSONObject(respText)
    } catch (e: Exception) {
        throw Exception("استجابة غير صالحة: ${respText.take(200)}")
    }
}

fun copyText(context: Context, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    cm.setPrimaryClip(ClipData.newPlainText("CHAD", text))
}

fun openUriWithGrant(context: Context, uri: Uri, mime: String) {
    try {
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(Intent.createChooser(intent, "تشغيل"))
    } catch (e: Exception) {}
}

fun openLocalFile(context: Context, file: File, mime: String) {
    try {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            clipData = ClipData.newRawUri("", uri)
        }
        context.startActivity(Intent.createChooser(intent, "فتح"))
    } catch (e: Exception) {}
}

fun shareLocalFile(context: Context, file: File, mime: String) {
    try {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            clipData = ClipData.newRawUri("", uri)
        }
        context.startActivity(Intent.createChooser(intent, "مشاركة"))
    } catch (e: Exception) {}
}

fun saveFileToDownloads(context: Context, file: File, displayName: String, mime: String): String {
    val bytes = file.readBytes()
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/CHAD")
        }
        val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw Exception("تعذر إنشاء ملف في التنزيلات")
        context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
            ?: throw Exception("تعذر الكتابة في الملف")
        "تم الحفظ في التنزيلات/CHAD/$displayName"
    } else {
        val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "CHAD")
        dir.mkdirs()
        val out = File(dir, displayName)
        out.writeBytes(bytes)
        "تم الحفظ في ${out.absolutePath}"
    }
}
