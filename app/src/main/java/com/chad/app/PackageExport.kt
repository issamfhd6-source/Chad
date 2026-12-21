package com.chad.app

import android.content.ContentValues
import android.content.Context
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
