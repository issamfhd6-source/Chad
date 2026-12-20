package com.chad.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.Image as MediaImage
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    CHADScreen()
                }
            }
        }
    }
}

enum class UploadKind { NONE, IMAGE, AUDIO, VIDEO }

enum class TaskMode(
    val label: String,
    val apiTask: String,
    val upload: UploadKind,
    val needsPrompt: Boolean
) {
    TEXT("نص عام", "text", UploadKind.NONE, true),
    CODE("برمجة", "code", UploadKind.NONE, true),
    IMAGE_GEN("توليد صورة", "image", UploadKind.NONE, true),
    IMAGE_ANALYZE("تحليل صورة", "image_analyze", UploadKind.IMAGE, false),
    IMAGE_EDIT("تعديل صورة", "image_edit", UploadKind.IMAGE, true),
    AUDIO_TTS("توليد صوت", "audio_tts", UploadKind.NONE, true),
    AUDIO_STT("تفريغ/تحليل صوت", "audio_stt", UploadKind.AUDIO, false),
    VIDEO_GEN("توليد فيديو", "video", UploadKind.NONE, true),
    VIDEO_ANALYZE("تحليل فيديو", "video_analyze", UploadKind.VIDEO, false)
}

@Composable
fun CHADScreen() {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("chad_prefs", Context.MODE_PRIVATE) }
    val scope = rememberCoroutineScope()

    var workerUrl by remember { mutableStateOf(prefs.getString("worker_url", "") ?: "") }
    var mode by remember { mutableStateOf(TaskMode.TEXT) }
    var prompt by remember { mutableStateOf("") }
    var selectedUri by remember { mutableStateOf<Uri?>(null) }
    var selectedName by remember { mutableStateOf("") }
    var previewBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var mediaMeta by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("جاهز") }
    var error by remember { mutableStateOf("") }
    var resultText by remember { mutableStateOf("") }
    var resultImage by remember { mutableStateOf<Bitmap?>(null) }
    var resultImageFile by remember { mutableStateOf<File?>(null) }
    var resultAudioFile by remember { mutableStateOf<File?>(null) }
    var resultVideoFrame by remember { mutableStateOf<Bitmap?>(null) }
    var resultVideoFile by remember { mutableStateOf<File?>(null) }
    var isLoading by remember { mutableStateOf(false) }
    var showSettings by remember { mutableStateOf(workerUrl.isBlank()) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            selectedUri = uri
            selectedName = queryDisplayName(context, uri)
            previewBitmap = null
            mediaMeta = ""
            when (mode.upload) {
                UploadKind.IMAGE -> {
                    previewBitmap = loadScaledBitmap(context, uri, 512)
                }
                UploadKind.VIDEO -> {
                    val (frame, meta) = extractVideoInfo(context, uri)
                    previewBitmap = frame?.let { scaleBitmap(it, 512) }
                    mediaMeta = meta
                }
                UploadKind.AUDIO -> {
                    val dur = mediaDurationMs(context, uri)
                    mediaMeta = if (dur > 0) "المدة: ${dur / 1000} ثانية" else ""
                }
                UploadKind.NONE -> {}
            }
            error = ""
            status = "تم اختيار: $selectedName"
        }
    }

    val selectMode: (TaskMode) -> Unit = { m ->
        mode = m
        selectedUri = null
        selectedName = ""
        previewBitmap = null
        mediaMeta = ""
        error = ""
        status = "الوضع: ${m.label}"
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = "CHAD A.V.S",
            fontSize = 30.sp,
            fontWeight = FontWeight.Bold
        )
        Text(
            text = "منصة التطوير والوسائط الذكية",
            fontSize = 14.sp,
            color = Color.DarkGray
        )

        Spacer(Modifier.height(12.dp))

        OutlinedButton(
            onClick = { showSettings = !showSettings },
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(if (showSettings) "إخفاء الإعدادات" else "إعدادات الخادم (Worker)")
        }

        if (showSettings) {
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = workerUrl,
                onValueChange = { workerUrl = it },
                label = { Text("رابط Cloudflare Worker") },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true
            )
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = {
                        prefs.edit().putString("worker_url", workerUrl.trim()).apply()
                        status = "تم حفظ الرابط"
                        error = ""
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("حفظ الرابط")
                }
                OutlinedButton(
                    onClick = {
                        if (workerUrl.isBlank()) {
                            error = "أدخل رابط Worker أولًا"
                        } else {
                            scope.launch {
                                isLoading = true
                                error = ""
                                status = "جاري اختبار الاتصال..."
                                try {
                                    val msg = withContext(Dispatchers.IO) { testWorker(workerUrl) }
                                    status = msg
                                } catch (e: Exception) {
                                    error = e.message ?: "فشل الاتصال"
                                    status = "فشل"
                                } finally {
                                    isLoading = false
                                }
                            }
                        }
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("اختبار الاتصال")
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        Text("اختر نوع المهمة:", fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            TaskMode.values().forEach { m ->
                if (m == mode) {
                    Button(onClick = { selectMode(m) }) {
                        Text(m.label, fontSize = 12.sp)
                    }
                } else {
                    OutlinedButton(onClick = { selectMode(m) }) {
                        Text(m.label, fontSize = 12.sp)
                    }
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        if (mode.upload != UploadKind.NONE) {
            val uploadLabel = when (mode.upload) {
                UploadKind.IMAGE -> "اختيار صورة"
                UploadKind.AUDIO -> "اختيار ملف صوتي"
                UploadKind.VIDEO -> "اختيار فيديو"
                else -> ""
            }
            OutlinedButton(
                onClick = {
                    val mime = when (mode.upload) {
                        UploadKind.IMAGE -> "image/*"
                        UploadKind.AUDIO -> "audio/*"
                        UploadKind.VIDEO -> "video/*"
                        else -> "*/*"
                    }
                    picker.launch(mime)
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(uploadLabel)
            }

            if (selectedName.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text("الملف المختار: $selectedName", fontSize = 13.sp, modifier = Modifier.fillMaxWidth())
            }

            previewBitmap?.let { bmp ->
                Spacer(Modifier.height(8.dp))
                Image(
                    bitmap = bmp.asImageBitmap(),
                    contentDescription = null,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(180.dp),
                    contentScale = ContentScale.Fit
                )
            }

            if (mediaMeta.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(mediaMeta, fontSize = 12.sp, modifier = Modifier.fillMaxWidth())
            }

            val uri = selectedUri
            if (uri != null) {
                val playMime = when (mode.upload) {
                    UploadKind.AUDIO -> "audio/*"
                    UploadKind.VIDEO -> "video/*"
                    else -> null
                }
                if (playMime != null) {
                    Spacer(Modifier.height(6.dp))
                    OutlinedButton(
                        onClick = { openUriWithGrant(context, uri, playMime) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (mode.upload == UploadKind.AUDIO) "تشغيل الصوت المرفوع" else "تشغيل الفيديو المرفوع")
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
        }

        val promptLabel = when (mode) {
            TaskMode.TEXT -> "اكتب سؤالك"
            TaskMode.CODE -> "اطلب كودًا أو حل مشكلة برمجية"
            TaskMode.IMAGE_GEN -> "وصف الصورة المطلوبة"
            TaskMode.IMAGE_ANALYZE -> "سؤال عن الصورة (اختياري)"
            TaskMode.IMAGE_EDIT -> "التعديل المطلوب على الصورة"
            TaskMode.AUDIO_TTS -> "النص المراد تحويله إلى صوت"
            TaskMode.AUDIO_STT -> "تعليمات إضافية (اختياري)"
            TaskMode.VIDEO_GEN -> "وصف الفيديو المطلوب"
            TaskMode.VIDEO_ANALYZE -> "سؤال عن الفيديو (اختياري)"
        }

        OutlinedTextField(
            value = prompt,
            onValueChange = { prompt = it },
            label = { Text(promptLabel) },
            modifier = Modifier
                .fillMaxWidth()
                .height(120.dp),
            singleLine = false
        )

        Spacer(Modifier.height(10.dp))

        Button(
            onClick = {
                if (!isLoading) {
                    scope.launch {
                        error = ""
                        if (workerUrl.isBlank()) {
                            error = "أدخل رابط Cloudflare Worker أولًا"
                            return@launch
                        }
                        if (mode.needsPrompt && prompt.isBlank()) {
                            error = "اكتب الطلب أولًا"
                            return@launch
                        }
                        if (mode.upload != UploadKind.NONE && selectedUri == null) {
                            error = "اختر ملفًا أولًا"
                            return@launch
                        }

                        isLoading = true
                        status = "جاري الإرسال..."
                        resultText = ""
                        resultImage = null
                        resultImageFile = null
                        resultAudioFile = null
                        resultVideoFrame = null
                        resultVideoFile = null

                        try {
                            val resp = withContext(Dispatchers.IO) {
                                buildAndSendWorkerRequest(
                                    context = context,
                                    workerUrl = workerUrl,
                                    mode = mode,
                                    prompt = prompt,
                                    uri = selectedUri,
                                    fileName = selectedName,
                                    mediaMeta = mediaMeta
                                )
                            }

                            if (!resp.optBoolean("success", false)) {
                                error = resp.optString("error", "فشل غير معروف من الخادم")
                                status = "فشل"
                                return@launch
                            }

                            resultText = resp.optString("content", "")

                            val imageUrl = resp.optString("imageUrl", "")
                            if (imageUrl.isNotBlank()) {
                                status = "جاري تحميل الصورة..."
                                val bmp = withContext(Dispatchers.IO) { downloadBitmap(imageUrl) }
                                if (bmp != null) {
                                    resultImage = bmp
                                    resultImageFile = withContext(Dispatchers.IO) {
                                        bitmapToTempFile(context, bmp, "chad_image")
                                    }
                                } else {
                                    error = "تم توليد رابط الصورة لكن تعذر تحميلها"
                                }
                            }

                            val audioB64 = resp.optString("audioBase64", "")
                            if (audioB64.isNotBlank()) {
                                status = "جاري تجهيز الصوت..."
                                val bytes = withContext(Dispatchers.IO) {
                                    Base64.decode(audioB64, Base64.DEFAULT)
                                }
                                val ext = if (resp.optString("audioMime", "").contains("wav")) "wav" else "mp3"
                                val f = File(context.cacheDir, "chad_audio_${System.currentTimeMillis()}.$ext")
                                withContext(Dispatchers.IO) { f.writeBytes(bytes) }
                                resultAudioFile = f
                            }

                            val framesArr = resp.optJSONArray("frames")
                            if (framesArr != null && framesArr.length() > 0) {
                                status = "جاري تحميل إطارات الفيديو..."
                                val urls = mutableListOf<String>()
                                for (i in 0 until framesArr.length()) {
                                    val item = framesArr.opt(i)
                                    val u = when (item) {
                                        is JSONObject -> item.optString("url", "")
                                        is String -> item
                                        else -> ""
                                    }
                                    if (u.isNotBlank()) urls.add(u)
                                }

                                val bitmaps = withContext(Dispatchers.IO) {
                                    urls.mapNotNull { downloadBitmap(it) }
                                }

                                if (bitmaps.isNotEmpty()) {
                                    resultVideoFrame = bitmaps.first()
                                    status = "جاري تجميع الفيديو (MP4)..."
                                    val fps = resp.optInt("fps", 15).coerceIn(10, 30)
                                    val secPerFrame = resp.optInt("secondsPerFrame", 1).coerceIn(1, 3)
                                    val mp4 = withContext(Dispatchers.IO) {
                                        encodeFramesToMp4(
                                            bitmaps,
                                            File(context.cacheDir, "chad_video_${System.currentTimeMillis()}.mp4"),
                                            fps,
                                            secPerFrame
                                        )
                                    }
                                    if (mp4 != null) {
                                        resultVideoFile = mp4
                                    } else {
                                        error = "تم توليد الإطارات لكن تعذر تجميع MP4 على الجهاز"
                                    }
                                } else {
                                    error = "تعذر تحميل إطارات الفيديو"
                                }
                            }

                            if (error.isBlank()) status = "تم بنجاح"
                        } catch (e: Exception) {
                            error = e.message ?: "خطأ غير متوقع"
                            status = "فشل"
                        } finally {
                            isLoading = false
                        }
                    }
                }
            },
            enabled = !isLoading,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(if (isLoading) "جاري التنفيذ..." else "تنفيذ")
        }

        Spacer(Modifier.height(10.dp))

        if (isLoading) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(modifier = Modifier.size(20.dp))
                Spacer(Modifier.size(8.dp))
                Text(status, fontSize = 13.sp)
            }
        } else {
            Text("الحالة: $status", fontSize = 12.sp, color = Color.DarkGray)
        }

        if (error.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(error, color = Color(0xFFB00020), fontSize = 14.sp)
        }

        if (resultText.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, Color(0xFFDDDDDD), RoundedCornerShape(8.dp))
                    .padding(12.dp)
            ) {
                Text("النتيجة", fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(6.dp))
                Text(
                    text = resultText,
                    fontSize = 14.sp,
                    fontFamily = if (mode == TaskMode.CODE) FontFamily.Monospace else FontFamily.Default
                )
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = {
                        copyText(context, resultText)
                        status = "تم نسخ النص"
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("نسخ النص")
                }
            }
        }

        resultImage?.let { bmp ->
            Spacer(Modifier.height(12.dp))
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(240.dp),
                contentScale = ContentScale.Fit
            )
            val file = resultImageFile
            if (file != null) {
                Spacer(Modifier.height(8.dp))
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { openLocalFile(context, file, "image/jpeg") },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("فتح الصورة") }
                    OutlinedButton(
                        onClick = { shareLocalFile(context, file, "image/jpeg") },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("مشاركة الصورة") }
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                try {
                                    val msg = withContext(Dispatchers.IO) {
                                        saveFileToDownloads(
                                            context,
                                            file,
                                            "CHAD_image_${System.currentTimeMillis()}.jpg",
                                            "image/jpeg"
                                        )
                                    }
                                    status = msg
                                    error = ""
                                } catch (e: Exception) {
                                    error = e.message ?: "تعذر الحفظ"
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("حفظ في التنزيلات") }
                }
            }
        }

        resultAudioFile?.let { file ->
            Spacer(Modifier.height(12.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, Color(0xFFDDDDDD), RoundedCornerShape(8.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("ملف صوتي جاهز (${file.length() / 1024} KB)", fontWeight = FontWeight.Bold)
                val mime = if (file.extension == "wav") "audio/wav" else "audio/mpeg"
                Button(
                    onClick = { openLocalFile(context, file, mime) },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("تشغيل الصوت") }
                OutlinedButton(
                    onClick = { shareLocalFile(context, file, mime) },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("مشاركة الصوت") }
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            try {
                                val msg = withContext(Dispatchers.IO) {
                                    saveFileToDownloads(
                                        context,
                                        file,
                                        "CHAD_audio_${System.currentTimeMillis()}.${file.extension}",
                                        mime
                                    )
                                }
                                status = msg
                                error = ""
                            } catch (e: Exception) {
                                error = e.message ?: "تعذر الحفظ"
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("حفظ في التنزيلات") }
            }
        }

        resultVideoFrame?.let { frame ->
            if (resultVideoFile != null) {
                Spacer(Modifier.height(12.dp))
                Image(
                    bitmap = frame.asImageBitmap(),
                    contentDescription = null,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(200.dp),
                    contentScale = ContentScale.Fit
                )
            }
        }

        resultVideoFile?.let { file ->
            Spacer(Modifier.height(12.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, Color(0xFFDDDDDD), RoundedCornerShape(8.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("فيديو MP4 جاهز (${file.length() / 1024} KB)", fontWeight = FontWeight.Bold)
                Button(
                    onClick = { openLocalFile(context, file, "video/mp4") },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("تشغيل الفيديو") }
                OutlinedButton(
                    onClick = { shareLocalFile(context, file, "video/mp4") },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("مشاركة الفيديو") }
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            try {
                                val msg = withContext(Dispatchers.IO) {
                                    saveFileToDownloads(
                                        context,
                                        file,
                                        "CHAD_video_${System.currentTimeMillis()}.mp4",
                                        "video/mp4"
                                    )
                                }
                                status = msg
                                error = ""
                            } catch (e: Exception) {
                                error = e.message ?: "تعذر الحفظ"
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("حفظ في التنزيلات") }
            }
        }

        Spacer(Modifier.height(24.dp))
    }
}

// ================== Helpers ==================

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

// ================== MP4 Encoder (MediaCodec + MediaMuxer) ==================
 private fun rgbToY(r: Int, g: Int, b: Int): Int = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
private fun rgbToU(r: Int, g: Int, b: Int): Int = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
private fun rgbToV(r: Int, g: Int, b: Int): Int = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128

private fun fillPlanarYuv(buf: ByteBuffer, bmp: Bitmap, width: Int, height: Int) {
    val pixels = IntArray(width * height)
    bmp.getPixels(pixels, 0, width, 0, 0, width, height)
    buf.clear()
    for (p in pixels) {
        buf.put(rgbToY((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
    }
    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            buf.put(rgbToU((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
        }
    }
    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            buf.put(rgbToV((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
        }
    }
}

private fun fillSemiPlanarYuv(buf: ByteBuffer, bmp: Bitmap, width: Int, height: Int) {
    val pixels = IntArray(width * height)
    bmp.getPixels(pixels, 0, width, 0, 0, width, height)
    buf.clear()
    for (p in pixels) {
        buf.put(rgbToY((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
    }
    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            val r = (p shr 16) and 0xFF
            val g = (p shr 8) and 0xFF
            val b = p and 0xFF
            buf.put(rgbToU(r, g, b).toByte())
            buf.put(rgbToV(r, g, b).toByte())
        }
    }
}

private fun fillImageYuv(image: MediaImage, bmp: Bitmap, width: Int, height: Int) {
    val pixels = IntArray(width * height)
    bmp.getPixels(pixels, 0, width, 0, 0, width, height)

    val yPlane = image.planes[0]
    val uPlane = image.planes[1]
    val vPlane = image.planes[2]

    val yBuf = yPlane.buffer
    val uBuf = uPlane.buffer
    val vBuf = vPlane.buffer

    val yRowStride = yPlane.rowStride
    val yPixelStride = yPlane.pixelStride
    val uRowStride = uPlane.rowStride
    val uPixelStride = uPlane.pixelStride
    val vRowStride = vPlane.rowStride
    val vPixelStride = vPlane.pixelStride

    for (row in 0 until height) {
        val base = row * width
        for (col in 0 until width) {
            val p = pixels[base + col]
            val y = rgbToY((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF)
            yBuf.put(row * yRowStride + col * yPixelStride, y.toByte())
        }
    }

    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            val r = (p shr 16) and 0xFF
            val g = (p shr 8) and 0xFF
            val b = p and 0xFF
            val u = rgbToU(r, g, b)
            val v = rgbToV(r, g, b)
            uBuf.put(row * uRowStride + col * uPixelStride, u.toByte())
            vBuf.put(row * vRowStride + col * vPixelStride, v.toByte())
        }
    }
}

fun encodeFramesToMp4(
    frames: List<Bitmap>,
    outFile: File,
    fps: Int = 15,
    secondsPerFrame: Int = 1
): File? {
    if (frames.isEmpty()) return null
    var codec: MediaCodec? = null
    var muxer: MediaMuxer? = null

    return try {
        val first = frames.first()
        val maxSide = 480
        val scale = minOf(maxSide.toFloat() / first.width, maxSide.toFloat() / first.height, 1f)
        var width = (first.width * scale).toInt().coerceAtLeast(2)
        var height = (first.height * scale).toInt().coerceAtLeast(2)
        width -= width % 2
        height -= height % 2
        if (width < 2 || height < 2) return null

        val scaledFrames = frames.map { bmp ->
            if (bmp.width == width && bmp.height == height) bmp
            else Bitmap.createScaledBitmap(bmp, width, height, true)
        }

        val encoder = MediaCodec.createEncoderByType("video/avc")
        codec = encoder

        val caps = encoder.codecInfo.getCapabilitiesForType("video/avc")
        val colorFormats = caps.colorFormats.toList()
        val colorFormat = when {
            colorFormats.contains(MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar) ->
                MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar
            colorFormats.contains(MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar) ->
                MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar
            else -> MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible
        }

        val format = MediaFormat.createVideoFormat("video/avc", width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, colorFormat)
            setInteger(MediaFormat.KEY_BIT_RATE, 1_500_000)
            setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        }

        encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val mux = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        muxer = mux

        encoder.start()

        val bufferInfo = MediaCodec.BufferInfo()
        var trackIndex = -1
        var muxerStarted = false
        val yuvSize = width * height * 3 / 2
        val totalFrames = scaledFrames.size * fps * secondsPerFrame
        var frameIndex = 0

        fun drainAvailable() {
            while (true) {
                val outIndex = encoder.dequeueOutputBuffer(bufferInfo, 0)
                if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) {
                    return
                } else if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    if (!muxerStarted) {
                        trackIndex = mux.addTrack(encoder.outputFormat)
                        mux.start()
                        muxerStarted = true
                    }
                } else if (outIndex >= 0) {
                    val outBuf = encoder.getOutputBuffer(outIndex)
                    if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                        bufferInfo.size = 0
                    }
                    if (bufferInfo.size > 0 && outBuf != null && muxerStarted) {
                        outBuf.position(bufferInfo.offset)
                        outBuf.limit(bufferInfo.offset + bufferInfo.size)
                        mux.writeSampleData(trackIndex, outBuf, bufferInfo)
                    }
                    encoder.releaseOutputBuffer(outIndex, false)
                } else {
                    return
                }
            }
        }

        while (frameIndex < totalFrames) {
            val bmp = scaledFrames[frameIndex / (fps * secondsPerFrame)]
            var inIndex = encoder.dequeueInputBuffer(10000)
            while (inIndex < 0) {
                drainAvailable()
                inIndex = encoder.dequeueInputBuffer(10000)
            }

            val ptsUs = (frameIndex.toLong() * 1_000_000L) / fps

            if (colorFormat == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible) {
                val image = encoder.getInputImage(inIndex)
                if (image != null) {
                    fillImageYuv(image, bmp, width, height)
                } else {
                    val buf = encoder.getInputBuffer(inIndex)!!
                    buf.clear()
                    fillPlanarYuv(buf, bmp, width, height)
                }
            } else {
                val buf = encoder.getInputBuffer(inIndex)!!
                buf.clear()
                if (colorFormat == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar) {
                    fillPlanarYuv(buf, bmp, width, height)
                } else {
                    fillSemiPlanarYuv(buf, bmp, width, height)
                }
            }

            encoder.queueInputBuffer(inIndex, 0, yuvSize, ptsUs, 0)
            frameIndex++
            drainAvailable()
        }

        var inIndex = encoder.dequeueInputBuffer(10000)
        while (inIndex < 0) {
            drainAvailable()
            inIndex = encoder.dequeueInputBuffer(10000)
        }
        val eosPts = (totalFrames.toLong() * 1_000_000L) / fps
        encoder.queueInputBuffer(inIndex, 0, 0, eosPts, MediaCodec.BUFFER_FLAG_END_OF_STREAM)

        var done = false
        while (!done) {
            val outIndex = encoder.dequeueOutputBuffer(bufferInfo, 10000)
            if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) {
                continue
            } else if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (!muxerStarted) {
                    trackIndex = mux.addTrack(encoder.outputFormat)
                    mux.start()
                    muxerStarted = true
                }
            } else if (outIndex >= 0) {
                val outBuf = encoder.getOutputBuffer(outIndex)
                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                    bufferInfo.size = 0
                }
                if (bufferInfo.size > 0 && outBuf != null && muxerStarted) {
                    outBuf.position(bufferInfo.offset)
                    outBuf.limit(bufferInfo.offset + bufferInfo.size)
                    mux.writeSampleData(trackIndex, outBuf, bufferInfo)
                }
                encoder.releaseOutputBuffer(outIndex, false)
                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) done = true
            }
        }

        encoder.stop()
        encoder.release()
        codec = null

        if (muxerStarted) mux.stop()
        mux.release()
        muxer = null

        outFile
    } catch (e: Exception) {
        try { codec?.stop() } catch (ex: Exception) {}
        try { codec?.release() } catch (ex: Exception) {}
        try { muxer?.stop() } catch (ex: Exception) {}
        try { muxer?.release() } catch (ex: Exception) {}
        try { if (outFile.exists()) outFile.delete() } catch (ex: Exception) {}
        null
    }
}               
