package com.chad.app

import android.content.ContentValues
import android.content.Context
import android.provider.Settings
import androidx.core.content.FileProvider
import java.util.zip.ZipInputStream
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

internal fun ccPkgOf(j: JSONObject): String = j.optJSONArray("files")?.let { if (it.length() > 0) it.toString() else "" } ?: ""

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
                      val bin = ccZipBinaries(ctx)
                      if (bin.length() > 0) body.put("binary", bin)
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

internal fun ccInstallApk(ctx: Context, f: File) {
    try {
        if (Build.VERSION.SDK_INT >= 26 && !ctx.packageManager.canRequestPackageInstalls()) {
            Toast.makeText(ctx, "فعّل «السماح بالتثبيت من هذا المصدر» ثم ارجع واضغط الخيار مرة أخرى", Toast.LENGTH_LONG).show()
            ctx.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            return
        }
        val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".fileprovider", f)
        val i = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(i)
    } catch (e: Exception) {
        Toast.makeText(ctx, "تعذر فتح شاشة التثبيت: " + e.message, Toast.LENGTH_LONG).show()
    }
}

internal fun ccDownloadApk(ctx: Context, onDone: (String) -> Unit) {
    val ui = Handler(Looper.getMainLooper())
    Thread {
        var msg = ""
        var apk: File? = null
        try {
            val prefs = ctx.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE)
            val repo = prefs.getString("last_repo", "").orEmpty()
            if (repo.isEmpty()) {
                msg = "لا يوجد مشروع منشور بعد. استخدم «🚀 ابنِ على GitHub» أولاً."
            } else {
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
                c.outputStream.use { it.write(JSONObject().put("repo", repo).toString().toByteArray(Charsets.UTF_8)) }
                val code = c.responseCode
                val stream = if (code in 200..299) c.inputStream else c.errorStream
                val txt = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                val j = JSONObject(txt)
                if (!j.optBoolean("success")) {
                    msg = "فشل: " + j.optString("error", txt)
                } else {
                    ui.post { Toast.makeText(ctx, "⏳ جاري تنزيل الـ APK...", Toast.LENGTH_SHORT).show() }
                    val dir = File(ctx.cacheDir, "apk")
                    dir.mkdirs()
                    val out = File(dir, "CHAD-app.apk")
                    val c2 = URL(j.getString("url")).openConnection() as HttpURLConnection
                    c2.connectTimeout = 20000
                    c2.readTimeout = 120000
                    if (c2.responseCode != 200) {
                        msg = "فشل التنزيل (HTTP " + c2.responseCode + "). أعد المحاولة."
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
                            msg = "لم أجد ملف APK داخل الحزمة."
                        } else {
                            apk = out
                            val mb = Math.round(out.length() / 1048576.0 * 10) / 10.0
                            msg = "✅ تم تنزيل الـ APK (" + mb + " MB). ستظهر شاشة التثبيت."
                            if (Build.VERSION.SDK_INT >= 29) {
                                try {
                                    val values = ContentValues().apply {
                                        put(MediaStore.Downloads.DISPLAY_NAME, "CHAD-app-" + (System.currentTimeMillis() / 1000) + ".apk")
                                        put(MediaStore.Downloads.MIME_TYPE, "application/vnd.android.package-archive")
                                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                                    }
                                    val u = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                                    if (u != null) {
                                        ctx.contentResolver.openOutputStream(u)?.use { os -> out.inputStream().use { it.copyTo(os) } }
                                    }
                                } catch (e: Exception) {
                                }
                            }
                        }
                    }
                }
            }
        } catch (e: Exception) {
            msg = "تعذر الاتصال: " + e.message
        }
        val f = apk
        ui.post {
            onDone(msg)
            if (f != null) ccInstallApk(ctx, f)
        }
    }.start()
}
