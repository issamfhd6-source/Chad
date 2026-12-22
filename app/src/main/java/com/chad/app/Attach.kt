package com.chad.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.util.Base64
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.zip.ZipInputStream

data class CcAttach(val name: String, val kind: String, val mime: String, val data: String)

object CcAtt {
    @Volatile
    var pending: List<CcAttach> = emptyList()
}

private val CC_TEXT_EXT = setOf(
    "txt", "md", "json", "csv", "tsv", "kt", "kts", "java", "xml", "html", "htm", "js", "css", "py",
    "log", "yml", "yaml", "gradle", "properties", "toml", "ini", "sql", "sh", "srt", "c", "cpp", "h",
    "swift", "ts", "tsx", "jsx", "php", "rb", "go", "rs", "cfg", "conf"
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
        bmp = Bitmap.createScaledBitmap(
            bmp,
            maxOf(1, (bmp.width * f).toInt()),
            maxOf(1, (bmp.height * f).toInt()),
            true
        )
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

internal fun ccAttLoad(ctx: Context, uri: Uri): List<CcAttach> {
    val name = ccAttName(ctx, uri)
    val ext = name.substringAfterLast('.', "").lowercase()
    val mime = (ctx.contentResolver.getType(uri) ?: "").lowercase()
    return when {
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
            listOf(CcAttach(name, "text", "text/plain", t.take(14000)))
        }
        mime.startsWith("audio/") || mime.startsWith("video/") ->
            throw Exception("الصوت والفيديو من «الأدوات» (⋮ ثم الأدوات)")
        else -> throw Exception("نوع الملف غير مدعوم هنا: " + (if (ext.isEmpty()) mime else ext))
    }
}

internal fun ccAttPick(ctx: Context, uri: Uri, haveCount: Int, haveChars: Int, onOk: (List<CcAttach>) -> Unit) {
    val ui = Handler(Looper.getMainLooper())
    if (haveCount >= 4) {
        Toast.makeText(ctx, "الحد الأقصى 4 مرفقات", Toast.LENGTH_SHORT).show()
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
                val total = haveChars + list.sumOf { it.data.length }
                if (haveCount + list.size > 4 || total > 1300000) {
                    Toast.makeText(ctx, "المرفقات كبيرة، أزل بعضها أولاً", Toast.LENGTH_LONG).show()
                } else {
                    onOk(list)
                }
            }
        }
    }.start()
}
