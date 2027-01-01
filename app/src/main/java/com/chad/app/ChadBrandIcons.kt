package com.chad.app

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

private val ChadEmerald = Color(0xFF16C75B)
private val ChadCyan = Color(0xFF2D9CDB)
private val ChadNavyBg = Color(0xFF0A161F)
private val ChadNavySurface = Color(0xFF0E1420)
private val ChadNavyCard = Color(0xFF121A2B)
private val ChadText = Color(0xFFF0F4F8)
private val ChadMuted = Color(0xFF8E9BAE)

/**
 * 100% original double-layered concave-edge crystal emblem for CHAD A.V.S.
 */
@Composable
fun ChadBrandCrest(modifier: Modifier = Modifier, size: Dp = 32.dp) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val cx = w / 2f
        val cy = h / 2f
        val outer = Path().apply {
            moveTo(cx, h * 0.08f)
            quadraticBezierTo(w * 0.56f, h * 0.44f, w * 0.92f, cy)
            quadraticBezierTo(w * 0.56f, h * 0.56f, cx, h * 0.92f)
            quadraticBezierTo(w * 0.44f, h * 0.56f, w * 0.08f, cy)
            quadraticBezierTo(w * 0.44f, h * 0.44f, cx, h * 0.08f)
            close()
        }
        val inner = Path().apply {
            moveTo(cx, h * 0.25f)
            quadraticBezierTo(w * 0.53f, h * 0.47f, w * 0.75f, cy)
            quadraticBezierTo(w * 0.53f, h * 0.53f, cx, h * 0.75f)
            quadraticBezierTo(w * 0.47f, h * 0.53f, w * 0.25f, cy)
            quadraticBezierTo(w * 0.47f, h * 0.47f, cx, h * 0.25f)
            close()
        }
        drawPath(
            path = outer,
            brush = Brush.linearGradient(listOf(ChadEmerald, ChadCyan))
        )
        drawPath(
            path = outer,
            color = Color(0x66FFFFFF),
            style = Stroke(width = w * 0.04f)
        )
        drawPath(path = inner, color = ChadText)
    }
}

/**
 * Reactive double-orbit emerald thinking indicator with live Arabic work stages.
 */
@Composable
fun ChadThinkingIndicator(
    modifier: Modifier = Modifier,
    stages: List<String> = listOf(
        "يحلّل طلبك…",
        "يفكّر في أفضل خطة…",
        "يجهّز الملفات والكود…",
        "يراجع الدقة والجودة…",
        "يصيغ الرد النهائي…"
    )
) {
    val transition = rememberInfiniteTransition(label = "chadOrbit")
    val angleOuter by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "outerOrbit"
    )
    val angleInner by transition.animateFloat(
        initialValue = 360f,
        targetValue = 0f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1500, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "innerOrbit"
    )
    val pulse by transition.animateFloat(
        initialValue = 0.65f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "corePulse"
    )
    var stageIndex by remember { mutableIntStateOf(0) }
    LaunchedEffect(stages.size) {
        while (true) {
            delay(2600L)
            if (stages.isNotEmpty()) stageIndex = (stageIndex + 1) % stages.size
        }
    }

    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier = modifier
            .clip(shape)
            .background(
                Brush.horizontalGradient(listOf(ChadNavyCard, Color(0xFF0C2A27)))
            )
            .border(
                width = 1.dp,
                brush = Brush.linearGradient(
                    listOf(ChadEmerald.copy(alpha = 0.6f), ChadCyan.copy(alpha = 0.4f), Color(0x33FFFFFF))
                ),
                shape = shape
            )
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Start
    ) {
        Canvas(modifier = Modifier.size(28.dp)) {
            val w = size.width
            val h = size.height
            val cx = w / 2f
            val cy = h / 2f
            rotate(degrees = angleOuter, pivot = Offset(cx, cy)) {
                drawArc(
                    brush = Brush.sweepGradient(listOf(Color.Transparent, ChadEmerald, ChadCyan)),
                    startAngle = 0f,
                    sweepAngle = 250f,
                    useCenter = false,
                    topLeft = Offset(w * 0.08f, h * 0.08f),
                    size = Size(w * 0.84f, h * 0.84f),
                    style = Stroke(width = 2.4.dp.toPx(), cap = StrokeCap.Round)
                )
            }
            rotate(degrees = angleInner, pivot = Offset(cx, cy)) {
                drawArc(
                    color = Color(0x99FFFFFF),
                    startAngle = 20f,
                    sweepAngle = 120f,
                    useCenter = false,
                    topLeft = Offset(w * 0.24f, h * 0.24f),
                    size = Size(w * 0.52f, h * 0.52f),
                    style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round)
                )
            }
            drawCircle(
                color = ChadEmerald.copy(alpha = pulse),
                radius = w * 0.14f * pulse,
                center = Offset(cx, cy)
            )
        }
        Spacer(modifier = Modifier.width(12.dp))
        AnimatedContent(
            targetState = stages.getOrElse(stageIndex) { "جارٍ المعالجة…" },
            transitionSpec = { fadeIn(tween(260)) togetherWith fadeOut(tween(220)) },
            label = "stageText"
        ) { label ->
            Text(
                text = label,
                color = ChadText,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium
            )
        }
    }
}

/**
 * 100% original double-layered concave-edge custom Canvas icons for the attachment sheet.
 * Supported kinds: "image", "video", "audio", "file".
 */
@Composable
fun ChadAttachmentIcon(
    kind: String,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height

        // Outer concave-corner crystal frame
        val frame = Path().apply {
            moveTo(w * 0.28f, h * 0.08f)
            lineTo(w * 0.72f, h * 0.08f)
            quadraticBezierTo(w * 0.92f, h * 0.08f, w * 0.92f, h * 0.28f)
            lineTo(w * 0.92f, h * 0.72f)
            quadraticBezierTo(w * 0.92f, h * 0.92f, w * 0.72f, h * 0.92f)
            lineTo(w * 0.28f, h * 0.92f)
            quadraticBezierTo(w * 0.08f, h * 0.92f, w * 0.08f, h * 0.72f)
            lineTo(w * 0.08f, h * 0.28f)
            quadraticBezierTo(w * 0.08f, h * 0.08f, w * 0.28f, h * 0.08f)
            close()
        }
        drawPath(
            path = frame,
            brush = Brush.linearGradient(listOf(ChadNavyCard, ChadNavyBg))
        )
        drawPath(
            path = frame,
            brush = Brush.linearGradient(listOf(ChadEmerald, ChadCyan)),
            style = Stroke(width = w * 0.042f)
        )

        // Subtle inner secondary layer
        val innerRim = Path().apply {
            moveTo(w * 0.30f, h * 0.16f)
            lineTo(w * 0.70f, h * 0.16f)
            quadraticBezierTo(w * 0.84f, h * 0.16f, w * 0.84f, h * 0.30f)
            lineTo(w * 0.84f, h * 0.70f)
            quadraticBezierTo(w * 0.84f, h * 0.84f, w * 0.70f, h * 0.84f)
            lineTo(w * 0.30f, h * 0.84f)
            quadraticBezierTo(w * 0.16f, h * 0.84f, w * 0.16f, h * 0.70f)
            lineTo(w * 0.16f, h * 0.30f)
            quadraticBezierTo(w * 0.16f, h * 0.16f, w * 0.30f, h * 0.16f)
            close()
        }
        drawPath(
            path = innerRim,
            color = Color(0x28FFFFFF),
            style = Stroke(width = w * 0.02f)
        )

        when (kind.lowercase()) {
            "image" -> {
                // Double mountain facet + crystal spark
                val peak = Path().apply {
                    moveTo(w * 0.26f, h * 0.69f)
                    lineTo(w * 0.44f, h * 0.45f)
                    lineTo(w * 0.56f, h * 0.58f)
                    lineTo(w * 0.65f, h * 0.49f)
                    lineTo(w * 0.76f, h * 0.69f)
                    close()
                }
                drawPath(
                    path = peak,
                    brush = Brush.verticalGradient(listOf(ChadEmerald, ChadCyan))
                )
                drawCircle(
                    color = ChadText,
                    radius = w * 0.068f,
                    center = Offset(w * 0.64f, h * 0.34f)
                )
            }
            "video" -> {
                // Concave rounded aperture + original geometric play prism
                drawRoundRect(
                    color = ChadCyan.copy(alpha = 0.25f),
                    topLeft = Offset(w * 0.25f, h * 0.30f),
                    size = Size(w * 0.50f, h * 0.40f),
                    cornerRadius = CornerRadius(w * 0.09f, w * 0.09f),
                    style = Stroke(width = w * 0.042f)
                )
                val play = Path().apply {
                    moveTo(w * 0.44f, h * 0.39f)
                    lineTo(w * 0.63f, h * 0.50f)
                    lineTo(w * 0.44f, h * 0.61f)
                    close()
                }
                drawPath(path = play, color = ChadEmerald)
            }
            "audio" -> {
                // Balanced symmetrical emerald-white acoustic bars
                val strokeW = w * 0.056f
                val bars = listOf(
                    Triple(0.30f, 0.42f, 0.58f),
                    Triple(0.42f, 0.30f, 0.70f),
                    Triple(0.54f, 0.38f, 0.62f),
                    Triple(0.66f, 0.28f, 0.72f)
                )
                bars.forEachIndexed { idx, (x, y1, y2) ->
                    drawLine(
                        color = if (idx % 2 == 0) ChadText else ChadEmerald,
                        start = Offset(w * x, h * y1),
                        end = Offset(w * x, h * y2),
                        strokeWidth = strokeW,
                        cap = StrokeCap.Round
                    )
                }
            }
            else -> {
                // Layered crystal document icon
                val doc = Path().apply {
                    moveTo(w * 0.32f, h * 0.26f)
                    lineTo(w * 0.58f, h * 0.26f)
                    lineTo(w * 0.70f, h * 0.38f)
                    lineTo(w * 0.70f, h * 0.74f)
                    lineTo(w * 0.32f, h * 0.74f)
                    close()
                }
                drawPath(
                    path = doc,
                    color = ChadNavySurface
                )
                drawPath(
                    path = doc,
                    color = ChadText,
                    style = Stroke(width = w * 0.04f, join = StrokeJoin.Round)
                )
                drawLine(
                    color = ChadEmerald,
                    start = Offset(w * 0.40f, h * 0.48f),
                    end = Offset(w * 0.61f, h * 0.48f),
                    strokeWidth = w * 0.04f,
                    cap = StrokeCap.Round
                )
                drawLine(
                    color = ChadCyan,
                    start = Offset(w * 0.40f, h * 0.60f),
                    end = Offset(w * 0.56f, h * 0.60f),
                    strokeWidth = w * 0.04f,
                    cap = StrokeCap.Round
                )
            }
        }
    }
}
