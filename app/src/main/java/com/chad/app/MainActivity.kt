package com.chad.app

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ccSeedUrl(this)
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
        Text(text = "CHAD A.V.S", fontSize = 30.sp, fontWeight = FontWeight.Bold)
        Text(text = "منصة التطوير والوسائط الذكية", fontSize = 14.sp, color = Color.DarkGray)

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
                ) { Text("حفظ الرابط") }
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
                ) { Text("اختبار الاتصال") }
            }
        }

        Spacer(Modifier.height(12.dp))

        Text("اختر نوع المهمة:", fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            TaskMode.values().forEach { m ->
                if (m == mode) {
                    Button(onClick = { selectMode(m) }) { Text(m.label, fontSize = 12.sp) }
                } else {
                    OutlinedButton(onClick = { selectMode(m) }) { Text(m.label, fontSize = 12.sp) }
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
            ) { Text(uploadLabel) }

            if (selectedName.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text("الملف المختار: $selectedName", fontSize = 13.sp, modifier = Modifier.fillMaxWidth())
            }

            previewBitmap?.let { bmp ->
                Spacer(Modifier.height(8.dp))
                Image(
                    bitmap = bmp.asImageBitmap(),
                    contentDescription = null,
                    modifier = Modifier.fillMaxWidth().height(180.dp),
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
            modifier = Modifier.fillMaxWidth().height(120.dp),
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
                                    if (mp4 != null) resultVideoFile = mp4
                                    else error = "تم توليد الإطارات لكن تعذر تجميع MP4 على الجهاز"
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
        ) { Text(if (isLoading) "جاري التنفيذ..." else "تنفيذ") }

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
                modifier = Modifier.fillMaxWidth()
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
                ) { Text("نسخ النص") }
            }
        }

        resultImage?.let { bmp ->
            Spacer(Modifier.height(12.dp))
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier.fillMaxWidth().height(240.dp),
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
                                        saveFileToDownloads(context, file, "CHAD_image_${System.currentTimeMillis()}.jpg", "image/jpeg")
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
                modifier = Modifier.fillMaxWidth()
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
                                    saveFileToDownloads(context, file, "CHAD_audio_${System.currentTimeMillis()}.${file.extension}", mime)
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
                    modifier = Modifier.fillMaxWidth().height(200.dp),
                    contentScale = ContentScale.Fit
                )
            }
        }

        resultVideoFile?.let { file ->
            Spacer(Modifier.height(12.dp))
            Column(
                modifier = Modifier.fillMaxWidth()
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
                                    saveFileToDownloads(context, file, "CHAD_video_${System.currentTimeMillis()}.mp4", "video/mp4")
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
