package com.chad.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.util.Base64
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.util.zip.ZipInputStream

data class CcAttach(val name: String, val kind: String, val mime: String, val data: String)

object CcAtt {
    @Volatile
    var pending: List<CcAttach> = emptyList()
}

private val CC_TEXT_EXT = setOf(
    "txt", "md", "json", "csv", "tsv", "kt", "kts", "java", "xml", "html", "htm", "js", "css", "py",
    "log", "yml", "yaml", "gradle", "properties", "toml", "ini", "sql", "sh", "srt", "c", "cpp", "h",
    "swift", "ts", "tsx", "jsx", "php", "rb", "go", "rs", "cfg", "conf", "dart", "arb", "lock", "pro", "gitignore"
)

internal fun ccAttJson(list: List<CcAttach>): JSONArray {
    val a = JSONArray()
    list.forEach {
        a.put(JSONObject().put("name", it.name).put("kind", it.kind).put("mime", it.mime).put("data", it.data))
    }
    return a
}

private fun ccAttName(ctx: Context, uri: Uri): String {
    var n = ""
    try {
        ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
            val i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (i >= 0 && c.moveToFirst()) n = c.getString(i).orEmpty()
        }
    } catch (e: Exception) {
    }
    if (n.isEmpty()) n = uri.lastPathSegment?.substringAfterLast('/').orEmpty()
    return if (n.isEmpty()) "file" else n
}

private fun ccAttToJpegB64(bmp0: Bitmap, maxSide: Int): String {
    var bmp = bmp0
    val m = maxOf(bmp.width, bmp.height)
    if (m > maxSide) {
        val f = maxSide.toFloat() / m
        bmp = Bitmap.createScaledBitmap(bmp, maxOf(1, (bmp.width * f).toInt()), maxOf(1, (bmp.height * f).toInt()), true)
    }
    var q = 72
    var out = ""
    while (q >= 45) {
        val bos = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, q, bos)
        out = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP)
        if (out.length <= 420000) break
        q -= 12
    }
    return out
}

private fun ccAttEncode(src: Bitmap): String {
    val flat = Bitmap.createBitmap(src.width, src.height, Bitmap.Config.ARGB_8888)
    val cv = Canvas(flat)
    cv.drawColor(Color.WHITE)
    cv.drawBitmap(src, 0f, 0f, null)
    for (side in intArrayOf(1024, 800, 600)) {
        val s = ccAttToJpegB64(flat, side)
        if (s.length <= 420000) return s
    }
    return ccAttToJpegB64(flat, 480)
}

private fun ccAttLoadImage(ctx: Context, uri: Uri): Bitmap {
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
    var sample = 1
    while (maxOf(opts.outWidth, opts.outHeight) / sample > 2048) sample *= 2
    val o2 = BitmapFactory.Options().apply { inSampleSize = sample }
    var bmp = ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, o2) }
        ?: throw Exception("تعذر قراءة الصورة")
    try {
        ctx.contentResolver.openInputStream(uri)?.use { ins ->
            val ex = android.media.ExifInterface(ins)
            val orient = ex.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1)
            val deg = when (orient) {
                6 -> 90f
                3 -> 180f
                8 -> 270f
                else -> 0f
            }
            if (deg != 0f) {
                val mx = Matrix()
                mx.postRotate(deg)
                bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, mx, true)
            }
        }
    } catch (e: Exception) {
    }
    return bmp
}

private fun ccAttPdf(ctx: Context, uri: Uri, name: String): List<CcAttach> {
    val pfd = ctx.contentResolver.openFileDescriptor(uri, "r") ?: throw Exception("تعذر فتح الملف")
    val out = ArrayList<CcAttach>()
    pfd.use {
        val r = PdfRenderer(it)
        val n = minOf(r.pageCount, 2)
        for (i in 0 until n) {
            val page = r.openPage(i)
            val w = 900
            val h = maxOf(1, (w.toLong() * page.height / page.width).toInt())
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            bmp.eraseColor(Color.WHITE)
            page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            page.close()
            out.add(CcAttach(name + " (ص" + (i + 1) + ")", "image", "image/jpeg", ccAttEncode(bmp)))
        }
        r.close()
    }
    if (out.isEmpty()) throw Exception("ملف PDF فارغ")
    return out
}

private fun ccAttUnxml(s: String): String =
    s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'")

private fun ccAttOffice(ctx: Context, uri: Uri, ext: String): String {
    val sb = StringBuilder()
    val tags = Regex("<[^>]+>")
    val slide = Regex("ppt/slides/slide\\d+\\.xml")
    ctx.contentResolver.openInputStream(uri)?.use { raw ->
        ZipInputStream(raw.buffered()).use { z ->
            var e = z.nextEntry
            while (e != null && sb.length < 30000) {
                val n = e.name
                val want = when (ext) {
                    "docx" -> n == "word/document.xml"
                    "xlsx" -> n == "xl/sharedStrings.xml"
                    else -> slide.matches(n)
                }
                if (want) {
                    val xml = z.readBytes().toString(Charsets.UTF_8)
                    val marked = when (ext) {
                        "docx" -> xml.replace("</w:p>", "\n")
                        "xlsx" -> xml.replace("</si>", "\n")
                        else -> xml.replace("</a:p>", "\n")
                    }
                    if (ext == "pptx") sb.append("\n[شريحة]\n")
                    sb.append(ccAttUnxml(tags.replace(marked, "")))
                }
                e = z.nextEntry
            }
        }
    }
    return sb.toString().trim()
}

private fun ccAttText(ctx: Context, uri: Uri): String {
    val r = ctx.contentResolver.openInputStream(uri)?.use { ins ->
        val buf = ByteArray(40000)
        var n = 0
        while (n < buf.size) {
            val k = ins.read(buf, n, buf.size - n)
            if (k < 0) break
            n += k
        }
        String(buf, 0, n, Charsets.UTF_8)
    }
    return r ?: ""
}

// ======== مشاريع مضغوطة (Android / Flutter / أرشيف عام) ========
private val CC_ZIP_SKIP = Regex("(^|/)(build|\\.gradle|\\.git|\\.idea|node_modules|__MACOSX|\\.cxx|captures|\\.kotlin|\\.dart_tool|Pods|ios|macos|linux|windows|web)/")
private const val CC_ZIP_FILE_MAX = 80000
private const val CC_ZIP_PROJECT_MAX = 230000
private const val CC_BIN_FILE_MAX = 900000
private const val CC_BIN_TOTAL_MAX = 3000000
private const val CC_BIN_COUNT_MAX = 30

private fun ccAttReadLimited(z: ZipInputStream, limit: Int): ByteArray {
    val bos = ByteArrayOutputStream()
    val buf = ByteArray(8192)
    var n = 0
    while (n < limit) {
        val k = z.read(buf, 0, minOf(buf.size, limit - n))
        if (k < 0) break
        bos.write(buf, 0, k)
        n += k
    }
    return bos.toByteArray()
}

private fun ccZipFile(ctx: Context): File = File(ctx.filesDir, "proj_src.zip")

private fun ccCopyZip(ctx: Context, uri: Uri): File {
    val f = ccZipFile(ctx)
    var total = 0L
    ctx.contentResolver.openInputStream(uri)?.use { ins ->
        f.outputStream().use { os ->
            val buf = ByteArray(65536)
            while (true) {
                val k = ins.read(buf)
                if (k < 0) break
                total += k
                if (total > 90L * 1024 * 1024) throw Exception("الأرشيف أكبر من 90MB")
                os.write(buf, 0, k)
            }
        }
    } ?: throw Exception("تعذر فتح الأرشيف")
    return f
}

private fun ccFlutterPrio(p: String): Int = when {
    p == "pubspec.yaml" -> 0
    p.startsWith("lib/") -> 1
    p.startsWith("android/app/") -> 2
    p.startsWith("assets/") -> 3
    p == "pubspec.lock" -> 8
    else -> 5
}

private fun ccAttZip(ctx: Context, uri: Uri, name: String): List<CcAttach> {
    val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
    val zipFile = ccCopyZip(ctx, uri)
    val all = ArrayList<Pair<String, String>>()
    val tree = ArrayList<String>()
    var bigSkipped = 0
    FileInputStream(zipFile).use { raw ->
        ZipInputStream(raw.buffered()).use { z ->
            var e = z.nextEntry
            var seen = 0
            while (e != null && seen < 6000) {
                seen++
                if (!e.isDirectory) {
                    val path = e.name.replace('\\', '/').trimStart('/')
                    if (!path.contains("..") && !CC_ZIP_SKIP.containsMatchIn(path.substringBeforeLast('/', "") + "/")) {
                        tree.add(path)
                        val base = path.substringAfterLast('/')
                        val ext = base.substringAfterLast('.', "").lowercase()
                        if (ext in CC_TEXT_EXT || base == ".gitignore") {
                            val bytes = ccAttReadLimited(z, CC_ZIP_FILE_MAX + 1)
                            if (bytes.size > CC_ZIP_FILE_MAX) bigSkipped++
                            else all.add(Pair(path, String(bytes, Charsets.UTF_8)))
                        }
                    }
                }
                e = z.nextEntry
            }
        }
    }
    if (tree.isEmpty()) throw Exception("الأرشيف فارغ أو غير قابل للقراءة")
    val pub = tree.filter { it == "pubspec.yaml" || it.endsWith("/pubspec.yaml") }.minByOrNull { it.count { c -> c == '/' } }
    val isFlutter = pub != null
    val isAndroid = !isFlutter && tree.any {
        val b = it.substringAfterLast('/')
        b == "AndroidManifest.xml" || b == "build.gradle" || b == "build.gradle.kts" || b == "settings.gradle" || b == "settings.gradle.kts"
    }
    if (isFlutter || isAndroid) {
        val prefix: String
        if (isFlutter) {
            prefix = pub!!.substringBeforeLast("pubspec.yaml")
        } else {
            val appCfg = tree.firstOrNull {
                it == "app/build.gradle" || it == "app/build.gradle.kts" || it.endsWith("/app/build.gradle") || it.endsWith("/app/build.gradle.kts")
            }
            val settings = tree.filter {
                val b = it.substringAfterLast('/')
                b == "settings.gradle" || b == "settings.gradle.kts"
            }.minByOrNull { it.count { c -> c == '/' } }
            prefix = when {
                appCfg != null -> appCfg.substringBefore("app/build.gradle")
                settings != null && settings.contains('/') -> settings.substringBeforeLast('/') + "/"
                else -> ""
            }
        }
        val inPrefix = all.filter { prefix.isEmpty() || it.first.startsWith(prefix) }
        val rel = inPrefix.map { Pair(it.first.removePrefix(prefix), it.second) }
        val ordered = if (isFlutter) rel.sortedBy { ccFlutterPrio(it.first) } else rel
        val arr = JSONArray()
        var total = 0
        var dropped = 0
        for ((p, c) in ordered) {
            if (total + c.length > CC_ZIP_PROJECT_MAX) {
                dropped++
                continue
            }
            total += c.length
            arr.put(JSONObject().put("path", p).put("content", c))
        }
        if (arr.length() == 0) throw Exception("لم أجد ملفات مصدر قابلة للقراءة في المشروع")
        prefs.edit()
            .putString("proj_zip_prefix", prefix)
            .putString("proj_zip_kind", if (isFlutter) "flutter" else "android")
            .putBoolean("proj_zip_active", true)
            .apply()
        val skipped = dropped + bigSkipped
        val kind = if (isFlutter) "Flutter" else "Android"
        val label = name + " — مشروع " + kind + (if (skipped > 0) " — تخطّيتُ " + skipped + " ملفاً كبيراً أو زائداً" else "")
        return listOf(CcAttach(label, "project", "application/json", arr.toString()))
    }
    prefs.edit().putBoolean("proj_zip_active", false).apply()
    if (all.isEmpty()) throw Exception("الأرشيف لا يحتوي ملفات نصية مدعومة")
    val out = ArrayList<CcAttach>()
    val sb = StringBuilder("محتويات الأرشيف «" + name + "» (" + tree.size + " ملف):\n")
    tree.take(120).forEach { sb.append("- ").append(it).append('\n') }
    var part = 1
    fun flush() {
        if (sb.isNotEmpty()) {
            out.add(CcAttach(name + " (" + part + ")", "text", "text/plain", sb.toString().take(14000)))
            part++
            sb.setLength(0)
        }
    }
    for ((p, c) in all) {
        val block = "\n=== " + p + " ===\n" + c.take(6000)
        if (sb.length + block.length > 13500) {
            flush()
            if (out.size >= 2) break
        }
        sb.append(block)
    }
    if (out.size < 2) flush()
    return out.take(2)
}

internal fun ccZipBinaries(ctx: Context): JSONArray {
    val res = JSONArray()
    try {
        val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("proj_zip_active", false)) return res
        val zipFile = ccZipFile(ctx)
        if (!zipFile.exists()) return res
        val prefix = prefs.getString("proj_zip_prefix", "").orEmpty()
        val flutter = prefs.getString("proj_zip_kind", "") == "flutter"
        var total = 0
        FileInputStream(zipFile).use { raw ->
            ZipInputStream(raw.buffered()).use { z ->
                var e = z.nextEntry
                var seen = 0
                while (e != null && seen < 6000 && res.length() < CC_BIN_COUNT_MAX) {
                    seen++
                    if (!e.isDirectory) {
                        val full = e.name.replace('\\', '/').trimStart('/')
                        val rel = full.removePrefix(prefix)
                        val ext = rel.substringAfterLast('.', "").lowercase()
                        val isText = ext in CC_TEXT_EXT || rel.endsWith(".gitignore")
                        val inside = prefix.isEmpty() || full.startsWith(prefix)
                        val safe = Regex("^[A-Za-z0-9_.\\-/]+$").matches(rel) && !rel.contains("..")
                        val okDir = if (flutter) (rel.startsWith("assets/") || rel.startsWith("fonts/") || rel.startsWith("android/app/src/main/res/")) else !CC_ZIP_SKIP.containsMatchIn(rel.substringBeforeLast('/', "") + "/")
                        val wanted = inside && safe && !isText && okDir
                        if (wanted) {
                            val bytes = ccAttReadLimited(z, CC_BIN_FILE_MAX + 1)
                            if (bytes.size <= CC_BIN_FILE_MAX && total + bytes.size <= CC_BIN_TOTAL_MAX) {
                                total += bytes.size
                                res.put(JSONObject().put("path", rel).put("b64", Base64.encodeToString(bytes, Base64.NO_WRAP)))
                            }
                        }
                    }
                    e = z.nextEntry
                }
            }
        }
    } catch (ex: Exception) {
    }
    return res
}

internal fun ccAttLoad(ctx: Context, uri: Uri): List<CcAttach> {
    val name = ccAttName(ctx, uri)
    val ext = name.substringAfterLast('.', "").lowercase()
    val mime = (ctx.contentResolver.getType(uri) ?: "").lowercase()
    return when {
        ext == "zip" || mime == "application/zip" || mime == "application/x-zip-compressed" -> ccAttZip(ctx, uri, name)
        mime.startsWith("image/") ->
            listOf(CcAttach(name, "image", "image/jpeg", ccAttEncode(ccAttLoadImage(ctx, uri))))
        mime == "application/pdf" || ext == "pdf" -> ccAttPdf(ctx, uri, name)
        ext == "docx" || ext == "xlsx" || ext == "pptx" -> {
            val t = ccAttOffice(ctx, uri, ext)
            if (t.isBlank()) throw Exception("لم أجد نصاً داخل الملف")
            listOf(CcAttach(name, "text", "text/plain", t.take(14000)))
        }
        mime.startsWith("text/") || mime == "application/json" || mime == "application/xml" || ext in CC_TEXT_EXT -> {
            val t = ccAttText(ctx, uri)
            if (t.isBlank()) throw Exception("الملف فارغ")
            listOf(CcAttach(name, "text", "text/plain", t.take(40000)))
        }
                mime.startsWith("video/") -> ccAttVideoFrames(ctx, uri, name)
        mime.startsWith("audio/") -> ccAttAudio(ctx, uri, name, mime)
        else -> throw Exception("نوع الملف غير مدعوم هنا: " + (if (ext.isEmpty()) mime else ext))
    }
}

private fun ccAttVideoFrames(ctx: Context, uri: Uri, label: String): List<CcAttach> {
    val mmr = MediaMetadataRetriever()
    val out = ArrayList<CcAttach>()
    try {
        mmr.setDataSource(ctx, uri)
        val durMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        val timesUs = if (durMs > 2500L) {
            listOf(durMs * 100L, durMs * 300L, durMs * 500L, durMs * 700L, durMs * 900L)
        } else if (durMs > 1000L) {
            listOf(durMs * 200L, durMs * 500L, durMs * 800L)
        } else {
            listOf(0L)
        }
        timesUs.forEachIndexed { i, tUs ->
            val raw = mmr.getFrameAtTime(tUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            if (raw != null) {
                val maxW = 1024
                val scaled = if (raw.width > maxW) {
                    val h = (raw.height * maxW / raw.width).coerceAtLeast(1)
                    Bitmap.createScaledBitmap(raw, maxW, h, true)
                } else raw
                out.add(CcAttach(label + " (لقطة " + (i + 1) + ")", "image", "image/jpeg", ccAttEncode(scaled)))
            }
        }
    } finally {
        try { mmr.release() } catch (_: Throwable) {}
    }
    if (out.isEmpty()) throw Exception("تعذر استخراج لقطات من الفيديو")
    return out
}

private fun ccAttAudio(ctx: Context, uri: Uri, label: String, mime: String): List<CcAttach> {
    val maxBytes = (3.5 * 1024 * 1024).toInt()
    val bytes = ctx.contentResolver.openInputStream(uri)?.use { ins ->
        val bos = ByteArrayOutputStream()
        val buf = ByteArray(16384)
        while (true) {
            val n = ins.read(buf)
            if (n <= 0) break
            if (bos.size() + n > maxBytes) throw Exception("الملف الصوتي كبير، الحد الأقصى 3.5 ميجا")
            bos.write(buf, 0, n)
        }
        bos.toByteArray()
    } ?: throw Exception("تعذر قراءة الملف الصوتي")
    if (bytes.isEmpty()) throw Exception("الملف الصوتي فارغ")
    val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
    return listOf(CcAttach(label, "audio", if (mime.isNotBlank()) mime else "audio/mpeg", b64))
}

internal fun ccAttPick(ctx: Context, uri: Uri, haveCount: Int, haveChars: Int, onOk: (List<CcAttach>) -> Unit) {
    val ui = Handler(Looper.getMainLooper())
        if (haveCount >= 6) {
        Toast.makeText(ctx, "الحد الأقصى 6 مرفقات", Toast.LENGTH_SHORT).show()
        return
        }
    Toast.makeText(ctx, "⏳ جاري تجهيز المرفق...", Toast.LENGTH_SHORT).show()
    Thread {
        var list: List<CcAttach> = emptyList()
        var err = ""
        try {
            list = ccAttLoad(ctx, uri)
        } catch (e: Throwable) {
            err = e.message ?: "تعذر قراءة الملف"
        }
        ui.post {
            if (err.isNotEmpty()) {
                Toast.makeText(ctx, err, Toast.LENGTH_LONG).show()
            } else {
                val total = haveChars + list.filter { it.kind != "project" }.sumOf { it.data.length }
                if (haveCount + list.size > 4 || total > 1300000) {
                    Toast.makeText(ctx, "المرفقات كبيرة، أزل بعضها أولاً", Toast.LENGTH_LONG).show()
                } else {
                    onOk(list)
                }
            }
        }
    }.start()
}
