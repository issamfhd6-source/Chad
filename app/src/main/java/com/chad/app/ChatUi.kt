package com.chad.app

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.MotionEvent
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.StartOffset
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

internal data class CcMsg(
    val role: String,
    val text: String,
    val meta: String = "",
    val ts: Long = System.currentTimeMillis(),
    val pkg: String = "",
    val media: String = ""
)

internal class CcPal(
    val dark: Boolean,
    val bgTop: Color,
    val bgBottom: Color,
    val headA: Color,
    val headB: Color,
    val me: Color,
    val bot: Color,
    val text: Color,
    val meta: Color,
    val codeBg: Color,
    val codeText: Color,
    val chip: Color,
    val chipOn: Color,
    val chipText: Color,
    val chipTextOn: Color,
    val input: Color,
    val accent: Color,
    val accent2: Color,
    val note: Color
)

internal val CcLight = CcPal(
    dark = false,
    bgTop = Color(0xFFEFE7DD),
    bgBottom = Color(0xFFE3DBD0),
    headA = Color(0xFF075E54),
    headB = Color(0xFF0E8C77),
    me = Color(0xFFD9FDD3),
    bot = Color(0xFFFFFFFF),
    text = Color(0xFF111B21),
    meta = Color(0xFF667781),
    codeBg = Color(0xFF1F2C34),
    codeText = Color(0xFFE6EDF3),
    chip = Color(0xFFFFFFFF),
    chipOn = Color(0xFFD9FDD3),
    chipText = Color(0xFF54656F),
    chipTextOn = Color(0xFF005C4B),
    input = Color(0xFFFFFFFF),
    accent = Color(0xFF00A884),
    accent2 = Color(0xFF128C7E),
    note = Color(0xFFFFF3C4)
)

internal val CcDark = CcPal(
    dark = true,
    bgTop = Color(0xFF05070B),
    bgBottom = Color(0xFF090D14),
    headA = Color(0xFF090D14),
    headB = Color(0xFF0B1C19),
    me = Color(0xFF136F3E),
    bot = Color(0xFF10151F),
    text = Color(0xFFF5F7FA),
    meta = Color(0xFF9AA5B4),
    codeBg = Color(0xFF070A10),
    codeText = Color(0xFFF0F4F8),
    chip = Color(0xFF141A26),
    chipOn = Color(0xFF16A34A),
    chipText = Color(0xFFD0D7E2),
    chipTextOn = Color(0xFFFFFFFF),
    input = Color(0xFF121824),
    accent = Color(0xFF16C75B),
    accent2 = Color(0xFF2D9CDB),
    note = Color(0xFF2B2616)
)

private val CC_INLINE = Regex("""\*\*(.+?)\*\*|`([^`\n]+)`|(?<![*\w])\*([^*\n]+)\*(?![*\w])|\[([^\]\n]+)\]\((https?://[^)\s]+)\)""")

internal fun ccInline(src: String, pal: CcPal): AnnotatedString = buildAnnotatedString {
    var last = 0
    for (m in CC_INLINE.findAll(src)) {
        if (m.range.first > last) append(src.substring(last, m.range.first))
        val g1 = m.groups[1]
        val g2 = m.groups[2]
        val g3 = m.groups[3]
        val g4 = m.groups[4]
        if (g1 != null) {
            withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(g1.value) }
        } else if (g2 != null) {
            withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = pal.meta.copy(alpha = 0.18f), fontSize = 13.sp)) { append(g2.value) }
        } else if (g3 != null) {
            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(g3.value) }
        } else if (g4 != null) {
            withStyle(SpanStyle(color = pal.accent2, textDecoration = TextDecoration.Underline)) { append(g4.value) }
        }
        last = m.range.last + 1
    }
    if (last < src.length) append(src.substring(last))
}

internal data class CcBlk(val kind: String, val text: String, val extra: String = "")

internal fun ccBlocks(src: String): List<CcBlk> {
    val out = ArrayList<CcBlk>()
    val lines = src.replace("\r", "").split("\n")
    var i = 0
    val para = StringBuilder()
    fun flush() {
        if (para.isNotEmpty()) {
            out.add(CcBlk("p", para.toString().trimEnd()))
            para.setLength(0)
        }
    }
    while (i < lines.size) {
        val l = lines[i]
        val t = l.trim()
        if (t.startsWith("```")) {
            flush()
            val lang = t.removePrefix("```").trim()
            val code = StringBuilder()
            i++
            while (i < lines.size && !lines[i].trim().startsWith("```")) {
                code.append(lines[i]).append('\n')
                i++
            }
            out.add(CcBlk("code", code.toString().trimEnd('\n'), lang))
        } else if (t.isEmpty()) {
            flush()
        } else if (Regex("^#{1,4}\\s+.+").matches(t)) {
            flush()
            val lvl = t.takeWhile { it == '#' }.length
            out.add(CcBlk("h", t.dropWhile { it == '#' }.trim(), lvl.toString()))
        } else if (Regex("^[-*•]\\s+.+").matches(t)) {
            flush()
            out.add(CcBlk("li", t.substring(1).trim()))
        } else if (Regex("^\\d+[.)]\\s+.+").matches(t)) {
            flush()
            val n = t.takeWhile { it.isDigit() }
            out.add(CcBlk("ol", t.substring(n.length + 1).trim(), n))
        } else if (t.startsWith(">")) {
            flush()
            out.add(CcBlk("quote", t.removePrefix(">").trim()))
        } else if (Regex("^[-*_]{3,}$").matches(t)) {
            flush()
            out.add(CcBlk("hr", ""))
        } else if (t.startsWith("|") && t.endsWith("|")) {
            flush()
            if (!Regex("^\\|[\\s:|-]+\\|$").matches(t)) out.add(CcBlk("table", t))
        } else {
            if (para.isNotEmpty()) para.append('\n')
            para.append(l.trimEnd())
        }
        i++
    }
    flush()
    return out
}

@Composable
internal fun CcCodeBlock(code: String, lang: String, pal: CcPal) {
    val clipboard = LocalClipboardManager.current
    val ctx = LocalContext.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 3.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(pal.codeBg)
            .padding(10.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(if (lang.isEmpty()) "code" else lang, fontSize = 11.sp, color = Color(0xFF8696A0))
            Text(
                "📋 نسخ",
                fontSize = 12.sp,
                color = Color(0xFF53BDEB),
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .clickable {
                        clipboard.setText(AnnotatedString(code))
                        Toast.makeText(ctx, "تم نسخ الكود", Toast.LENGTH_SHORT).show()
                    }
                    .padding(horizontal = 8.dp, vertical = 2.dp)
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Box(modifier = Modifier.horizontalScroll(rememberScrollState())) {
            SelectionContainer {
                Text(
                    code,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.sp,
                    color = pal.codeText,
                    style = TextStyle(textDirection = TextDirection.Ltr)
                    )
                }
            }
        }
    }
}

@Composable
internal fun CcMarkdown(text: String, pal: CcPal) {
    val blocks = remember(text) { ccBlocks(text) }
    val dir = TextStyle(textDirection = TextDirection.Content)
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        blocks.forEach { b ->
            when (b.kind) {
                "code" -> CcCodeBlock(b.text, b.extra, pal)
                "h" -> {
                    val sz = when (b.extra) {
                        "1" -> 19.sp
                        "2" -> 17.sp
                        else -> 15.5.sp
                    }
                    SelectionContainer {
                        Text(ccInline(b.text, pal), fontSize = sz, fontWeight = FontWeight.Bold, color = pal.text, style = dir)
                    }
                }
                "li" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("•", fontSize = 15.sp, color = pal.accent, fontWeight = FontWeight.Bold)
                    SelectionContainer { Text(ccInline(b.text, pal), fontSize = 15.sp, color = pal.text, style = dir) }
                }
                "ol" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(b.extra + ".", fontSize = 15.sp, color = pal.accent, fontWeight = FontWeight.Bold)
                    SelectionContainer { Text(ccInline(b.text, pal), fontSize = 15.sp, color = pal.text, style = dir) }
                }
                "quote" -> Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(pal.note)
                        .padding(8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Box(modifier = Modifier.width(3.dp).height(18.dp).background(pal.accent))
                    SelectionContainer { Text(ccInline(b.text, pal), fontSize = 13.sp, color = pal.text, style = dir) }
                }
                "hr" -> Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(pal.meta.copy(alpha = 0.3f)))
                "table" -> Box(modifier = Modifier.horizontalScroll(rememberScrollState())) {
                    Text(b.text, fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = pal.text)
                }
                else -> SelectionContainer {
                    Text(ccInline(b.text, pal), fontSize = 15.sp, color = pal.text, style = dir)
                }
            }
        }
    }
}

@Composable
internal fun CcAppear(fresh: Boolean, content: @Composable () -> Unit) {
    val a = remember { Animatable(if (fresh) 0f else 1f) }
    LaunchedEffect(Unit) {
        if (fresh) a.animateTo(1f, tween(320))
    }
    Box(modifier = Modifier.graphicsLayer {
        alpha = a.value
        translationY = (1f - a.value) * 36f
    }) { content() }
}

@Composable
internal fun CcChipText(label: String, pal: CcPal, onClick: () -> Unit) {
    Text(
        label,
        fontSize = 12.sp,
        color = pal.chipTextOn,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(pal.chipOn)
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 6.dp)
    )
}

@Composable
internal fun CcBubble(m: CcMsg, pal: CcPal, fresh: Boolean) {
    val ctx = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val mine = m.role == "user"
    val time = remember(m.ts) {
        if (m.ts > 0) SimpleDateFormat("hh:mm a", Locale.getDefault()).format(Date(m.ts)) else ""
    }
    val isPlan = m.media.startsWith("plan|")
    CcAppear(fresh) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = if (mine) Arrangement.Start else Arrangement.End
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = if (isPlan) 372.dp else 330.dp)
                    .clip(
                        RoundedCornerShape(
                            topStart = if (mine) 3.dp else 16.dp,
                            topEnd = if (mine) 16.dp else 3.dp,
                            bottomEnd = 16.dp,
                            bottomStart = 16.dp
                        )
                    )
                    .background(if (mine) pal.me else pal.bot)
                    .padding(horizontal = 11.dp, vertical = 8.dp)
            ) {
                if (!mine && m.meta.isNotEmpty()) {
                    Text(m.meta, fontSize = 11.sp, color = pal.accent, fontWeight = FontWeight.Bold)
                    Spacer(modifier = Modifier.height(2.dp))
                }
                if (m.media.isNotEmpty()) {
                    if (isPlan) CcPlanBubble(m.media, pal) else CcMediaView(m.media)
                }
                val traceMarker = "\n\n📋 سجل المعالجة الفعلي:\n"
                val hasTrace = !mine && m.text.contains(traceMarker)
                val bodyText = if (hasTrace) m.text.substringBefore(traceMarker) else m.text
                val traceLines = if (hasTrace) m.text.substringAfter(traceMarker).split("\n").filter { it.isNotBlank() } else emptyList()
                if (bodyText.isNotBlank()) CcMarkdown(bodyText, pal)
                if (traceLines.isNotEmpty()) {
                    var traceOpen by remember(m.ts, traceLines.size) { mutableStateOf(false) }
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        if (traceOpen) "تمت المعالجة · إخفاء التفاصيل ▴" else "تمت المعالجة (${traceLines.size} خطوات) · عرض التفاصيل ▾",
                        fontSize = 11.sp,
                        color = pal.meta,
                        modifier = Modifier.clickable { traceOpen = !traceOpen }.padding(vertical = 2.dp)
                    )
                    if (traceOpen) {
                        Row(modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 2.dp)) {
                            Box(
                                modifier = Modifier
                                    .width(2.dp)
                                    .height((traceLines.size * 18).coerceAtLeast(22).dp)
                                    .background(Color(0xFF475569))
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                traceLines.forEach { tl ->
                                    Text(tl.removePrefix("• ").trim(), fontSize = 11.sp, color = Color(0xFFD5DCE6), lineHeight = 16.sp)
                                }
                            }
                        }
                    }
                }
                if (m.pkg.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                        CcChipText("📦 حفظ المشروع ZIP", pal) { ccExportZip(ctx, m.pkg) }
                        CcChipText("🚀 ابنِ على GitHub", pal) { ccPublish(ctx, m.pkg) }
                    }
                }
                Spacer(modifier = Modifier.height(4.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (m.text.isNotBlank()) {
                        Text(
                            "📋 نسخ",
                            fontSize = 11.sp,
                            color = pal.meta,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .clickable {
                                    clipboard.setText(AnnotatedString(m.text))
                                    Toast.makeText(ctx, "تم النسخ", Toast.LENGTH_SHORT).show()
                                }
                                .padding(horizontal = 6.dp, vertical = 2.dp)
                        )
                    } else {
                        Spacer(modifier = Modifier.width(1.dp))
                    }
                    if (time.isNotEmpty()) Text(time, fontSize = 10.sp, color = pal.meta)
                }
            }
        }
    }
}

@Composable
internal fun CcTyping(pal: CcPal, status: String, secs: Int, onStop: () -> Unit) {
    val lineText = status.ifBlank { "جارٍ المعالجة عبر المزود…" }
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("جارٍ المعالجة · ${secs} ث", fontSize = 12.sp, color = Color(0xFFE5E9F0), fontWeight = FontWeight.Medium)
            Box(
                modifier = Modifier
                    .size(24.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .clickable { onStop() },
                contentAlignment = Alignment.Center
            ) {
                Box(
                    modifier = Modifier
                        .size(9.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(pal.accent)
                )
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .width(2.dp)
                    .height(20.dp)
                    .background(Color(0xFF475569))
            )
            Spacer(modifier = Modifier.width(10.dp))
            Text(lineText, fontSize = 13.sp, color = Color(0xFFF5F7FA))
        }
    }
}

internal class CcAgentInfo(val key: String, val emoji: String, val label: String)

internal val CC_AGENT_LIST = listOf(
    CcAgentInfo("auto", "✨", "تلقائي · المحادثة العامة (~)"),
    CcAgentInfo("ANDROID_ARCHITECT", "💻", "برمجة / أندرويد (#)"),
    CcAgentInfo("ARCH_ENGINEER", "🏗️", "هندسة ومخططات (&) · المحرر (.)"),
    CcAgentInfo("PACKAGER_AGENT", "📦", "حزم وبناء (§)"),
    CcAgentInfo("QA_AGENT", "🔍", "بحث واستعلام / مراجعة (%)")
)

internal fun ccAgentEmoji(meta: String): String {
    for (a in CC_AGENT_LIST) if (meta.startsWith(a.key)) return a.emoji
    return "✨"
}

@Composable
internal fun CcAgentBar(pal: CcPal, selected: String, onSelect: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val cur = CC_AGENT_LIST.firstOrNull { it.key == selected } ?: CC_AGENT_LIST.first()
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(14.dp))
                .background(pal.chipOn)
                .clickable { open = true }
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(cur.emoji + " " + cur.label, fontSize = 13.sp, color = pal.chipTextOn, fontWeight = FontWeight.Bold)
            Text("▾", fontSize = 13.sp, color = pal.chipTextOn)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            CC_AGENT_LIST.forEach { a ->
                val isSel = a.key == cur.key
                DropdownMenuItem(
                    text = {
                        Text(
                            a.emoji + " " + a.label,
                            fontWeight = if (isSel) FontWeight.Bold else FontWeight.Normal
                        )
                    },
                    onClick = {
                        open = false
                        onSelect(a.key)
                    }
                )
            }
        }
    }
}


internal class CcSuggestion(val emoji: String, val title: String, val prompt: String, val agent: String)

internal val CC_SUGGESTIONS = listOf(
    CcSuggestion("📱", "تطبيق قائمة مهام", "اعمل لي تطبيق قائمة مهام بسيط فيه إضافة وحذف ومربع اختيار", "PACKAGER_AGENT"),
    CcSuggestion("🏠", "مخطط بيت كامل", "ارسم مخطط بيت 3 غرف نوم مساحة 150 متر مع الكهرباء والمياه والصرف الصحي", "ARCH_ENGINEER"),
    CcSuggestion("🧠", "اشرح لي ViewModel", "اشرح لي ViewModel في أندرويد بمثال بسيط", "auto"),
    CcSuggestion("📎", "ارفع مشروعاً مضغوطاً", "", "auto")
)

@Composable
internal fun CcWelcome(pal: CcPal, onPick: (CcSuggestion) -> Unit) {
    val tr = rememberInfiniteTransition(label = "glow")
    val glow = tr.animateFloat(
        initialValue = 0.85f,
        targetValue = 1.05f,
        animationSpec = infiniteRepeatable(tween(1800, easing = LinearEasing), RepeatMode.Reverse),
        label = "glow"
    )
    Column(
        modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            modifier = Modifier
                .size(74.dp)
                .graphicsLayer {
                    scaleX = glow.value
                    scaleY = glow.value
                }
                .clip(CircleShape)
                .background(pal.accent),
            contentAlignment = Alignment.Center
        ) { Text("C", fontSize = 38.sp, color = Color.White, fontWeight = FontWeight.Bold) }
        Text("أهلاً بك في CHAD A.V.S 👋", fontSize = 19.sp, fontWeight = FontWeight.Bold, color = pal.text)
        Text("اكتب طلبك أو اختر اقتراحاً. أنا أوزّع الشغل تلقائياً على الوكيل المناسب.", fontSize = 13.sp, color = pal.meta)
        Spacer(modifier = Modifier.height(4.dp))
        CC_SUGGESTIONS.chunked(2).forEach { pair ->
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                pair.forEach { s ->
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .background(pal.bot)
                            .clickable { onPick(s) }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(s.emoji, fontSize = 22.sp)
                        Text(s.title, fontSize = 13.sp, color = pal.text, fontWeight = FontWeight.SemiBold)
                    }
                }
                if (pair.size == 1) Spacer(modifier = Modifier.weight(1f))
            }
        }
    }
}

@Composable
internal fun CcPlanWeb(html: String, modifier: Modifier) {
    AndroidView(
        modifier = modifier,
        factory = { c ->
            WebView(c).apply {
                settings.javaScriptEnabled = true
                settings.builtInZoomControls = true
                settings.displayZoomControls = false
                settings.setSupportZoom(true)
                settings.useWideViewPort = true
                settings.loadWithOverviewMode = true
                setBackgroundColor(android.graphics.Color.WHITE)
                setOnTouchListener { v, e ->
                    if (e.action == MotionEvent.ACTION_DOWN || e.action == MotionEvent.ACTION_MOVE) {
                        v.parent?.requestDisallowInterceptTouchEvent(true)
                    }
                    false
                }
                loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
            }
        }
    )
}

internal object CcPrintHold {
    @Volatile
    var view: WebView? = null
}

internal fun ccPrintHtml(ctx: Context, html: String, title: String) {
    try {
        val wv = WebView(ctx)
        CcPrintHold.view = wv
        wv.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                try {
                    val pm = ctx.getSystemService(Context.PRINT_SERVICE) as PrintManager
                    val attrs = PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4.asLandscape())
                        .build()
                    pm.print(title, view.createPrintDocumentAdapter(title), attrs)
                } catch (e: Exception) {
                    Toast.makeText(ctx, "تعذر فتح الطباعة: " + e.message, Toast.LENGTH_LONG).show()
                }
            }
        }
        wv.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    } catch (e: Exception) {
        Toast.makeText(ctx, "تعذر التجهيز للطباعة: " + e.message, Toast.LENGTH_LONG).show()
    }
}

@Composable
internal fun CcPlanBubble(media: String, pal: CcPal) {
    val ctx = LocalContext.current
    val parts = media.split("|")
    val path = if (parts.size >= 2) parts[1] else ""
    val file = File(path)
    if (!file.exists()) {
        Text("ملف المخطط لم يعد موجوداً", fontSize = 12.sp, color = pal.meta)
        return
    }
    val html = remember(path) { try { file.readText() } catch (e: Exception) { "" } }
    var full by remember { mutableStateOf(false) }
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(400.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(Color.White)
    ) { CcPlanWeb(html, Modifier.fillMaxSize()) }
    Spacer(modifier = Modifier.height(6.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
        CcChipText("⛶ ملء الشاشة", pal) { full = true }
        CcChipText("🖨️ حفظ PDF", pal) { ccPrintHtml(ctx, html, "CHAD-plan") }
        CcChipText("💾 حفظ", pal) {
            val r = try { saveFileToDownloads(ctx, file, file.name, "text/html") } catch (e: Exception) { "فشل: " + e.message }
            Toast.makeText(ctx, r, Toast.LENGTH_LONG).show()
        }
        CcChipText("↗️ مشاركة", pal) { shareLocalFile(ctx, file, "text/html") }
    }
    if (full) {
        Dialog(onDismissRequest = { full = false }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Box(modifier = Modifier.fillMaxSize().background(Color.White)) {
                CcPlanWeb(html, Modifier.fillMaxSize())
                Text(
                    "✕ إغلاق",
                    fontSize = 14.sp,
                    color = Color.White,
                    modifier = Modifier
                        .padding(12.dp)
                        .clip(RoundedCornerShape(50))
                        .background(Color(0xFF075E54))
                        .clickable { full = false }
                        .padding(horizontal = 14.dp, vertical = 8.dp)
                )
            }
        }
    }
}
