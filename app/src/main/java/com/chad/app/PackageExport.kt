package com.chad.app

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import java.net.HttpURLConnection
import java.net.URL
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

internal fun ccPkgOf(j: JSONObject): String = j.optJSONArray("files")?.toString() ?: ""

internal fun ccExportZip(ctx: Context, filesJson: String) {
    try {
        val arr = JSONArray(filesJson)
        val bos = ByteArrayOutputStream()
        ZipOutputStream(bos).use { z ->
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val path = o.getString("path")
                if (path.contains("..")) continue
                z.putNextEntry(ZipEntry(path))
                z.write(o.optString("content").toByteArray(Charsets.UTF_8))
                z.closeEntry()
            }
        }
        val bytes = bos.toByteArray()
        val name = "CHAD-project-" + (System.currentTimeMillis() / 1000) + ".zip"
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, "application/zip")
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            }
            val uri = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw Exception("تعذر إنشاء الملف")
            ctx.contentResolver.openOutputStream(uri)!!.use { it.write(bytes) }
            Toast.makeText(ctx, "تم الحفظ في التنزيلات: " + name, Toast.LENGTH_LONG).show()
        } else {
            val dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: ctx.filesDir
            val f = File(dir, name)
            f.writeBytes(bytes)
            Toast.makeText(ctx, "تم الحفظ: " + f.absolutePath, Toast.LENGTH_LONG).show()
        }
    } catch (e: Exception) {
        Toast.makeText(ctx, "فشل الحفظ: " + e.message, Toast.LENGTH_LONG).show()
    }
}

internal fun ccPublish(ctx: Context, filesJson: String) {
    val ui = Handler(Looper.getMainLooper())
    Toast.makeText(ctx, "⏳ جاري إنشاء المستودع ورفع الملفات...", Toast.LENGTH_LONG).show()
    Thread {
        var msg = ""
        var openUrl = ""
        try {
            val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
            val base = prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty().trim()
                .trimEnd('/').replace(Regex("/api/.*$"), "")
            val body = JSONObject().put("name", "chad-app").put("files", JSONArray(filesJson))
            val c = URL("$base/api/publish").openConnection() as HttpURLConnection
            c.requestMethod = "POST"
            c.setRequestProperty("Connection", "close")
            c.setRequestProperty("X-CHAD-Key", CcAuth.key)
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            c.connectTimeout = 20000
            c.readTimeout = 120000
            c.doOutput = true
            c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            val stream = if (code in 200..299) c.inputStream else c.errorStream
            val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            val j = JSONObject(txt)
            if (j.optBoolean("success")) {
                msg = "✅ تم رفع " + j.optInt("files") + " ملف. سيبدأ البناء تلقائياً."
                openUrl = j.optString("actionsUrl")
                          prefs.edit().putString("last_repo", j.optString("name")).apply()
            } else {
                msg = "فشل: " + j.optString("error", txt)
            }
        } catch (e: Exception) {
            msg = "تعذر الاتصال: " + e.message
        }
        ui.post {
            Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show()
            if (openUrl.isNotEmpty()) {
                try {
                    ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(openUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (e: Exception) {
                }
            }
        }
    }.start()
}

internal fun ccRepoFix(ctx: Context, onDone: (String) -> Unit) {
    val ui = Handler(Looper.getMainLooper())
    Thread {
        var msg = ""
        try {
            val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
            val repo = prefs.getString("last_repo", "").orEmpty()
            if (repo.isEmpty()) {
                msg = "لا يوجد مشروع منشور بعد. استخدم «🚀 ابنِ على GitHub» أولاً."
            } else {
                val base = prefs.getString("worker_url", DEFAULT_WORKER_URL).orEmpty().trim()
                    .trimEnd('/').replace(Regex("/api/.*$"), "")
                val body = JSONObject().put("repo", repo)
                val c = URL("$base/api/repofix").openConnection() as HttpURLConnection
                c.requestMethod = "POST"
                c.setRequestProperty("Connection", "close")
                c.setRequestProperty("X-CHAD-Key", CcAuth.key)
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                c.connectTimeout = 20000
                c.readTimeout = 170000
                c.doOutput = true
                c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                val code = c.responseCode
                val stream = if (code in 200..299) c.inputStream else c.errorStream
                val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                val j = JSONObject(txt)
                if (j.optBoolean("success")) {
                    if (j.optBoolean("fixed")) {
                        val sb = StringBuilder("🔧 " + j.optString("explanation"))
                        val fa = j.optJSONArray("files")
                        if (fa != null) {
                            sb.append("\nالملفات المعدّلة:")
                            for (i in 0 until fa.length()) sb.append("\n• ").append(fa.getString(i))
                        }
                        sb.append("\n\nبدأ بناء جديد تلقائياً. بعد دقيقتين اضغط الخيار نفسه مرة ثانية للتأكد.")
                        msg = sb.toString()
                    } else {
                        msg = j.optString("message")
                    }
                } else {
                    msg = "فشل: " + j.optString("error", txt)
                }
            }
        } catch (e: Exception) {
            msg = "تعذر الاتصال: " + e.message
        }
        ui.post { onDone(msg) }
    }.start()
}
