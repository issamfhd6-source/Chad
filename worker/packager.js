import { BUILD_WF } from "./buildwf.js";
export const PACKAGER_PROMPT =
  "You generate a small, complete Android project (Kotlin + Jetpack Compose). " +
  "Output ONLY app-specific files: app/build.gradle.kts, app/src/main/AndroidManifest.xml, Kotlin sources under app/src/main/java/<package path>/, and res files if needed. " +
  "app/build.gradle.kts must use plugins id com.android.application and org.jetbrains.kotlin.android WITHOUT versions. " +
  "Do NOT output settings.gradle.kts, root build.gradle.kts, gradle.properties or workflows: they are added automatically. " +
  "Use package com.chad.generated for Kotlin files; applicationId is auto-assigned per project so apps never overwrite each other. " +
  "Include a short line `APP_NAME: <suggested smart app name>` before the files. Max 6 files, each under 100 lines. " +
  "Use ONLY these versions: compileSdk 34, targetSdk 34, minSdk 26, Kotlin 1.9.22, Compose BOM 2023.10.01, kotlinCompilerExtensionVersion 1.5.8, activity-compose 1.8.2, core-ktx 1.12.0, Java 17, buildFeatures compose true. " +
  "Format EXACTLY for every file:\n=== FILE: path/to/file ===\n<raw file content, no markdown fences>\n=== END ===\n" +
  "Write one short Arabic line before the files and 2-3 short Arabic notes after them.";

function safeName(n) {
  const s = String(n || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30);
  return s || "ChadProject";
}

function cleanPath(p) {
  let x = String(p).trim().replace(/[`'"*]/g, "").replace(/^\.?\/+/, "");
  if (!x || x.indexOf("..") >= 0 || x.length > 120) return "";
  return x;
}

function splitBlocks(text) {
  const hdr = /^[ \t]*={2,}\s*FILE:\s*(.+?)\s*={2,}[ \t]*$/gm;
  const marks = [];
  let m;
  while ((m = hdr.exec(text)) !== null) {
    marks.push({ path: m[1], start: m.index, bodyStart: m.index + m[0].length });
  }
  const files = [];
  let after = "";
  for (let i = 0; i < marks.length; i++) {
    const end = i + 1 < marks.length ? marks[i + 1].start : text.length;
    let body = text.slice(marks[i].bodyStart, end);
    const e = body.search(/^[ \t]*={2,}\s*END\s*={2,}[ \t]*$/m);
    if (e >= 0) {
      if (i === marks.length - 1) {
        after = body.slice(e).replace(/^[ \t]*={2,}\s*END\s*={2,}[ \t]*/, "");
      }
      body = body.slice(0, e);
    }
    body = body.replace(/^\s*```[A-Za-z]*\r?\n/, "").replace(/\r?\n```\s*$/, "");
    body = body.replace(/^\r?\n/, "").replace(/\s+$/, "") + "\n";
    const path = cleanPath(marks[i].path);
    if (path && files.length < 25) files.push({ path: path, content: body.slice(0, 60000) });
  }
  const before = marks.length ? text.slice(0, marks[0].start) : text;
  return { files: files, notes: (before.trim() + "\n" + after.trim()).trim() };
}

export function scaffold(name) {
  const wf = BUILD_WF;
  const settings = [
    "pluginManagement {",
    "    repositories {",
    "        google()",
    "        mavenCentral()",
    "        gradlePluginPortal()",
    "    }",
    "}",
    "dependencyResolutionManagement {",
    "    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)",
    "    repositories {",
    "        google()",
    "        mavenCentral()",
    "    }",
    "}",
    "rootProject.name = \"" + name + "\"",
    "include(\":app\")",
    ""
  ].join("\n");
  const root = [
    "plugins {",
    "    id(\"com.android.application\") version \"8.2.2\" apply false",
    "    id(\"org.jetbrains.kotlin.android\") version \"1.9.22\" apply false",
    "}",
    ""
  ].join("\n");
  const props = [
    "android.useAndroidX=true",
    "android.enableJetifier=true",
    "org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8",
    ""
  ].join("\n");
  return [
    { path: ".github/workflows/build.yml", content: wf },
    { path: "settings.gradle.kts", content: settings },
    { path: "build.gradle.kts", content: root },
    { path: "gradle.properties", content: props },
    { path: ".gitignore", content: ".gradle/\nbuild/\nlocal.properties\n" }
  ];
}

export function buildPackage(text, nameIn) {
  const name = safeName(nameIn);
  const parsed = splitBlocks(String(text || ""));
  if (!parsed.files.length) return { name: name, files: [], summary: String(text || "") };
  const files = parsed.files.slice();
  const have = {};
  files.forEach(function (f) { have[f.path] = true; });
  scaffold(name).forEach(function (f) { if (!have[f.path]) files.push(f); });
  const list = files.map(function (f) { return "- " + f.path; }).join("\n");
  const summary =
    (parsed.notes ? parsed.notes + "\n\n" : "") +
    "📦 المشروع جاهز: " + files.length + " ملف\n" + list +
    "\n\nاضغط «حفظ المشروع ZIP»، ثم فكّه وارفعه لمستودع GitHub جديد (ملف البناء مضمّن).";
  return { name: name, files: files, summary: summary };
}

export function suggestAppName(nameIn, promptText, rawText) {
  const m = /^\s*APP_NAME\s*:\s*(.+?)\s*$/mi.exec(String(rawText || ""));
  if (m && m[1]) {
    const clean = m[1].replace(/[`"'<>]/g, "").trim().slice(0, 32);
    if (clean && !/^chadproject$/i.test(clean)) return clean;
  }
  const n = String(nameIn || "").trim();
  if (n && !/^(chadproject|project|app|newapp|chad-app-\d+)$/i.test(n) && !/^CHAD-project-\d+$/i.test(n)) {
    return n.replace(/[_-]+/g, " ").trim().slice(0, 32);
  }
  const src = String(promptText || "").toLowerCase();
  if (/اطفاء|إطفاء|قفل|lock|power|sleep|screen\s*off/.test(src)) return "زر القفل الذكي";
  if (/لقطة|شاشة|screenshot|capture|عائم|floating/.test(src)) return "التقاط سريع";
  if (/مصاريف|مصروف|ميزانية|محفظة|مال|expense|budget|money|ledger/.test(src)) return "دفتر المصاريف";
  if (/مهام|مهمة|تذكير|قائمة|ملاحظ|todo|task|note|remind/.test(src)) return "مهامي الذكية";
  if (/مؤقت|ساعة|منبه|عداد|timer|stopwatch|alarm|clock/.test(src)) return "مؤقت كريستال";
  if (/حاسبة|حساب|calc|math/.test(src)) return "حاسبة كريستال";
  if (/قرآن|أذكار|اذكار|تسبيح|صلاة|prayer|tasbih|quran/.test(src)) return "أذكاري";
  if (/طقس|weather|درجة/.test(src)) return "نبض الطقس";
  if (/كاميرا|صور|camera|photo|gallery/.test(src)) return "عدسة تشاد";
  if (/ترجمة|قاموس|translat|dict/.test(src)) return "المترجم الذكي";
  return "تطبيق تشاد";
}

export function detectAppCategory(promptText, nameIn, codeText) {
  const src = (String(promptText || "") + " " + String(nameIn || "") + " " + String(codeText || "")).toLowerCase();
  if (/اطفاء|إطفاء|قفل|devicepolicymanager|locknow|power|screen\s*off/.test(src)) return "lock";
  if (/لقطة|screenshot|take_screenshot|global_action_take_screenshot|floating|عائم/.test(src)) return "screenshot";
  if (/مصاريف|مصروف|ميزانية|expense|budget|ledger|wallet|محفظة/.test(src)) return "expenses";
  if (/مهام|مهمة|تذكير|todo|task|checklist|ملاحظ|note/.test(src)) return "todo";
  if (/مؤقت|عداد|منبه|stopwatch|timer|countdown|alarm|clock/.test(src)) return "timer";
  if (/حاسبة|calc|calculator|حساب/.test(src)) return "calc";
  return "default";
}

function shortHash(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

export function makeAppId(nameIn, promptText, labelText) {
  const cat = detectAppCategory(promptText, nameIn, "");
  const ascii = String(nameIn || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(chadproject|project|app|newapp|chad_project.*)$/, "")
    .slice(0, 18);
  const base = (ascii && /^[a-z]/.test(ascii)) ? ascii : (cat !== "default" ? cat : "app");
  const sig = shortHash(String(labelText || "") + "|" + String(promptText || "") + "|" + String(nameIn || ""));
  const slug = (base + "_" + sig).replace(/[^a-z0-9_]/g, "").slice(0, 28);
  return "com.chad.app." + slug;
}

export function generateAdaptiveIconFiles(category) {
  const cat = category || "default";
  // 100% original double-layered concave-edge crystal diamond geometry in CHAD navy-emerald palette
  const glyphs = {
    lock: [
      '    <path android:pathData="M54,38 A14,14 0 1,1 40,52" android:fillColor="#00000000" android:strokeColor="#F0F4F8" android:strokeWidth="5.2" android:strokeLineCap="round" />',
      '    <path android:pathData="M54,32 L54,50" android:fillColor="#00000000" android:strokeColor="#16C75B" android:strokeWidth="5.2" android:strokeLineCap="round" />',
      '    <path android:pathData="M54,52 A14,14 0 0,0 68,52" android:fillColor="#00000000" android:strokeColor="#2D9CDB" android:strokeWidth="4" android:strokeLineCap="round" />'
    ],
    screenshot: [
      '    <path android:pathData="M36,46 L36,36 L46,36 M62,36 L72,36 L72,46 M72,62 L72,72 L62,72 M46,72 L36,72 L36,62" android:fillColor="#00000000" android:strokeColor="#F0F4F8" android:strokeWidth="4.6" android:strokeLineCap="round" android:strokeLineJoin="round" />',
      '    <path android:pathData="M54,44 C56,50 58,52 64,54 C58,56 56,58 54,64 C52,58 50,56 44,54 C50,52 52,50 54,44 Z" android:fillColor="#16C75B" />'
    ],
    expenses: [
      '    <path android:pathData="M36,66 L46,56 L54,61 L69,43" android:fillColor="#00000000" android:strokeColor="#16C75B" android:strokeWidth="5" android:strokeLineCap="round" android:strokeLineJoin="round" />',
      '    <path android:pathData="M61,43 L70,43 L70,52" android:fillColor="#00000000" android:strokeColor="#F0F4F8" android:strokeWidth="4.4" android:strokeLineCap="round" android:strokeLineJoin="round" />',
      '    <path android:pathData="M36,72 L72,72" android:fillColor="#00000000" android:strokeColor="#2D9CDB" android:strokeWidth="3.5" android:strokeLineCap="round" />'
    ],
    todo: [
      '    <path android:pathData="M38,45 L42,49 L50,40 M38,61 L42,65 L50,56" android:fillColor="#00000000" android:strokeColor="#16C75B" android:strokeWidth="4.5" android:strokeLineCap="round" android:strokeLineJoin="round" />',
      '    <path android:pathData="M56,45 L71,45 M56,61 L68,61" android:fillColor="#00000000" android:strokeColor="#F0F4F8" android:strokeWidth="4.5" android:strokeLineCap="round" />'
    ],
    timer: [
      '    <path android:pathData="M54,37 A17,17 0 1,0 53.9,37 Z" android:fillColor="#00000000" android:strokeColor="#F0F4F8" android:strokeWidth="4.4" />',
      '    <path android:pathData="M54,44 L54,55 L63,59" android:fillColor="#00000000" android:strokeColor="#16C75B" android:strokeWidth="4.6" android:strokeLineCap="round" android:strokeLineJoin="round" />',
      '    <path android:pathData="M48,31 L60,31" android:fillColor="#00000000" android:strokeColor="#2D9CDB" android:strokeWidth="4" android:strokeLineCap="round" />'
    ],
    calc: [
      '    <path android:pathData="M38,44 L48,44 M43,39 L43,49 M60,44 L70,44 M38,64 L48,64 M38,69 L48,69" android:fillColor="#00000000" android:strokeColor="#F0F4F8" android:strokeWidth="4.2" android:strokeLineCap="round" />',
      '    <path android:pathData="M61,60 L69,68 M69,60 L61,68" android:fillColor="#00000000" android:strokeColor="#16C75B" android:strokeWidth="4.2" android:strokeLineCap="round" />'
    ],
    default: [
      '    <path android:pathData="M54,32 C58,45 63,50 76,54 C63,58 58,63 54,76 C50,63 45,58 32,54 C45,50 50,45 54,32 Z" android:fillColor="#16C75B" />',
      '    <path android:pathData="M54,42 C56,49 59,52 66,54 C59,56 56,59 54,66 C52,59 49,56 42,54 C49,52 52,49 54,42 Z" android:fillColor="#F0F4F8" />'
    ]
  };
  const inner = (glyphs[cat] || glyphs.default).join("\n");
  const launcherXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <background android:drawable="@drawable/ic_launcher_background" />',
    '    <foreground android:drawable="@drawable/ic_launcher_foreground" />',
    '</adaptive-icon>',
    ''
  ].join("\n");
  const bgXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
    '    android:width="108dp"',
    '    android:height="108dp"',
    '    android:viewportWidth="108"',
    '    android:viewportHeight="108">',
    '    <path android:fillColor="#0A161F" android:pathData="M0,0h108v108h-108z" />',
    '    <path android:fillColor="#0C2A27" android:pathData="M0,0 L108,0 L0,108 Z" />',
    '    <path android:fillColor="#122130" android:pathData="M108,0 L108,108 L18,108 Z" />',
    '    <path android:fillColor="#163834" android:fillAlpha="0.55" android:pathData="M0,66 L66,0 L84,0 L0,84 Z" />',
    '    <path android:fillColor="#2D9CDB" android:fillAlpha="0.16" android:pathData="M42,108 L108,42 L108,58 L58,108 Z" />',
    '</vector>',
    ''
  ].join("\n");
  const fgXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
    '    android:width="108dp"',
    '    android:height="108dp"',
    '    android:viewportWidth="108"',
    '    android:viewportHeight="108">',
    '    <!-- Outer double-layered concave crystal frame -->',
    '    <path android:pathData="M24,34 Q24,24 34,24 L74,24 Q84,24 84,34 L84,74 Q84,84 74,84 L34,84 Q24,84 24,74 Z" android:fillColor="#0E1420" android:fillAlpha="0.88" android:strokeColor="#2D9CDB" android:strokeWidth="2.4" />',
    '    <path android:pathData="M28,36 Q28,28 36,28 L72,28 Q80,28 80,36 L80,72 Q80,80 72,80 L36,80 Q28,80 28,72 Z" android:fillColor="#00000000" android:strokeColor="#16C75B" android:strokeWidth="1.6" />',
    '    <path android:pathData="M31,34 Q54,28 77,34" android:fillColor="#00000000" android:strokeColor="#FFFFFF" android:strokeAlpha="0.35" android:strokeWidth="1.5" android:strokeLineCap="round" />',
    inner,
    '</vector>',
    ''
  ].join("\n");
  const stylesXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '    <style name="Theme.ChadGenerated" parent="android:Theme.Material.NoActionBar">',
    '        <item name="android:windowBackground">#0A161F</item>',
    '        <item name="android:statusBarColor">#0A161F</item>',
    '        <item name="android:navigationBarColor">#0A161F</item>',
    '    </style>',
    '</resources>',
    ''
  ].join("\n");
  return [
    { path: "app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml", content: launcherXml },
    { path: "app/src/main/res/drawable/ic_launcher_background.xml", content: bgXml },
    { path: "app/src/main/res/drawable/ic_launcher_foreground.xml", content: fgXml },
    { path: "app/src/main/res/values/styles.xml", content: stylesXml }
  ];
}

export function generateCrystalThemeFiles(appPkg, displayLabel) {
  const pkg = appPkg || "com.chad.generated";
  const dir = "app/src/main/java/" + pkg.replace(/\./g, "/");
  const safeLabel = String(displayLabel || "تطبيق تشاد").replace(/\\/g, "").replace(/"/g, "'");
  const themeKt = [
    "package " + pkg,
    "",
    "import androidx.compose.material3.MaterialTheme",
    "import androidx.compose.material3.darkColorScheme",
    "import androidx.compose.runtime.Composable",
    "import androidx.compose.ui.graphics.Color",
    "",
    "object ChadColors {",
    "    val Bg = Color(0xFF0A161F)",
    "    val Surface = Color(0xFF0E1420)",
    "    val Card = Color(0xFF121A2B)",
    "    val CardGlow = Color(0xFF0C2A27)",
    "    val Emerald = Color(0xFF16C75B)",
    "    val EmeraldDeep = Color(0xFF147D44)",
    "    val Cyan = Color(0xFF2D9CDB)",
    "    val Border = Color(0xFF1D2436)",
    "    val Text = Color(0xFFF0F4F8)",
    "    val TextMuted = Color(0xFF8E9BAE)",
    "    val CrystalSheen = Color(0x38FFFFFF)",
    "}",
    "",
    "private val ChadDarkScheme = darkColorScheme(",
    "    primary = ChadColors.Emerald,",
    "    onPrimary = Color(0xFF04140B),",
    "    secondary = ChadColors.Cyan,",
    "    onSecondary = Color(0xFF05131E),",
    "    background = ChadColors.Bg,",
    "    onBackground = ChadColors.Text,",
    "    surface = ChadColors.Surface,",
    "    onSurface = ChadColors.Text,",
    "    surfaceVariant = ChadColors.Card,",
    "    onSurfaceVariant = ChadColors.TextMuted,",
    "    outline = ChadColors.Border",
    ")",
    "",
    "@Composable",
    "fun ChadCrystalTheme(content: @Composable () -> Unit) {",
    "    MaterialTheme(",
    "        colorScheme = ChadDarkScheme,",
    "        content = content",
    "    )",
    "}",
    ""
  ].join("\n");

  const compKt = [
    "package " + pkg,
    "",
    "import androidx.compose.animation.core.LinearEasing",
    "import androidx.compose.animation.core.RepeatMode",
    "import androidx.compose.animation.core.animateFloat",
    "import androidx.compose.animation.core.infiniteRepeatable",
    "import androidx.compose.animation.core.rememberInfiniteTransition",
    "import androidx.compose.animation.core.tween",
    "import androidx.compose.foundation.Canvas",
    "import androidx.compose.foundation.background",
    "import androidx.compose.foundation.border",
    "import androidx.compose.foundation.clickable",
    "import androidx.compose.foundation.layout.Arrangement",
    "import androidx.compose.foundation.layout.Box",
    "import androidx.compose.foundation.layout.Column",
    "import androidx.compose.foundation.layout.ColumnScope",
    "import androidx.compose.foundation.layout.Row",
    "import androidx.compose.foundation.layout.Spacer",
    "import androidx.compose.foundation.layout.fillMaxWidth",
    "import androidx.compose.foundation.layout.height",
    "import androidx.compose.foundation.layout.padding",
    "import androidx.compose.foundation.layout.size",
    "import androidx.compose.foundation.layout.width",
    "import androidx.compose.foundation.shape.RoundedCornerShape",
    "import androidx.compose.material3.Text",
    "import androidx.compose.runtime.Composable",
    "import androidx.compose.runtime.getValue",
    "import androidx.compose.ui.Alignment",
    "import androidx.compose.ui.Modifier",
    "import androidx.compose.ui.draw.clip",
    "import androidx.compose.ui.geometry.Offset",
    "import androidx.compose.ui.graphics.Brush",
    "import androidx.compose.ui.graphics.Color",
    "import androidx.compose.ui.graphics.Path",
    "import androidx.compose.ui.graphics.drawscope.Stroke",
    "import androidx.compose.ui.text.font.FontWeight",
    "import androidx.compose.ui.unit.Dp",
    "import androidx.compose.ui.unit.dp",
    "import androidx.compose.ui.unit.sp",
    "",
    "@Composable",
    "fun ChadCrestIcon(modifier: Modifier = Modifier, size: Dp = 32.dp) {",
    "    Canvas(modifier = modifier.size(size)) {",
    "        val w = this.size.width",
    "        val h = this.size.height",
    "        val cx = w / 2f",
    "        val cy = h / 2f",
    "        val outer = Path().apply {",
    "            moveTo(cx, h * 0.08f)",
    "            quadraticBezierTo(w * 0.56f, h * 0.44f, w * 0.92f, cy)",
    "            quadraticBezierTo(w * 0.56f, h * 0.56f, cx, h * 0.92f)",
    "            quadraticBezierTo(w * 0.44f, h * 0.56f, w * 0.08f, cy)",
    "            quadraticBezierTo(w * 0.44f, h * 0.44f, cx, h * 0.08f)",
    "            close()",
    "        }",
    "        val inner = Path().apply {",
    "            moveTo(cx, h * 0.24f)",
    "            quadraticBezierTo(w * 0.53f, h * 0.47f, w * 0.76f, cy)",
    "            quadraticBezierTo(w * 0.53f, h * 0.53f, cx, h * 0.76f)",
    "            quadraticBezierTo(w * 0.47f, h * 0.53f, w * 0.24f, cy)",
    "            quadraticBezierTo(w * 0.47f, h * 0.47f, cx, h * 0.24f)",
    "            close()",
    "        }",
    "        drawPath(",
    "            path = outer,",
    "            brush = Brush.linearGradient(listOf(ChadColors.Emerald, ChadColors.Cyan))",
    "        )",
    "        drawPath(",
    "            path = outer,",
    "            color = Color(0x66FFFFFF),",
    "            style = Stroke(width = w * 0.04f)",
    "        )",
    "        drawPath(path = inner, color = Color(0xFFF0F4F8))",
    "    }",
    "}",
    "",
    "@Composable",
    "fun CrystalSurfaceBackground(content: @Composable ColumnScope.() -> Unit) {",
    "    val trans = rememberInfiniteTransition(label = \"crystalSheen\")",
    "    val shift by trans.animateFloat(",
    "        initialValue = -300f,",
    "        targetValue = 1100f,",
    "        animationSpec = infiniteRepeatable(",
    "            animation = tween(durationMillis = 5200, easing = LinearEasing),",
    "            repeatMode = RepeatMode.Restart",
    "        ),",
    "        label = \"sheenShift\"",
    "    )",
    "    Box(",
    "        modifier = Modifier",
    "            .fillMaxWidth()",
    "            .background(",
    "                Brush.linearGradient(",
    "                    colors = listOf(ChadColors.Bg, ChadColors.CardGlow, ChadColors.Surface),",
    "                    start = Offset(0f, 0f),",
    "                    end = Offset(900f, 1600f)",
    "                )",
    "            )",
    "            .background(",
    "                Brush.linearGradient(",
    "                    colors = listOf(Color.Transparent, Color(0x14FFFFFF), Color(0x1816C75B), Color.Transparent),",
    "                    start = Offset(shift, 0f),",
    "                    end = Offset(shift + 420f, 680f)",
    "                )",
    "            )",
    "    ) {",
    "        Column(modifier = Modifier.fillMaxWidth(), content = content)",
    "    }",
    "}",
    "",
    "@Composable",
    "fun CrystalTopBar(title: String = \"" + safeLabel + "\", subtitle: String? = null) {",
    "    Column(",
    "        modifier = Modifier",
    "            .fillMaxWidth()",
    "            .background(",
    "                Brush.horizontalGradient(listOf(ChadColors.Surface, ChadColors.CardGlow, ChadColors.Surface))",
    "            )",
    "            .padding(horizontal = 16.dp, vertical = 12.dp)",
    "    ) {",
    "        Row(",
    "            modifier = Modifier.fillMaxWidth(),",
    "            verticalAlignment = Alignment.CenterVertically,",
    "            horizontalArrangement = Arrangement.Start",
    "        ) {",
    "            Box(",
    "                modifier = Modifier",
    "                    .size(40.dp)",
    "                    .clip(RoundedCornerShape(12.dp))",
    "                    .background(ChadColors.Bg)",
    "                    .border(",
    "                        width = 1.dp,",
    "                        brush = Brush.linearGradient(listOf(ChadColors.Emerald, ChadColors.Cyan, ChadColors.CrystalSheen)),",
    "                        shape = RoundedCornerShape(12.dp)",
    "                    ),",
    "                contentAlignment = Alignment.Center",
    "            ) {",
    "                ChadCrestIcon(size = 26.dp)",
    "            }",
    "            Spacer(modifier = Modifier.width(12.dp))",
    "            Column(modifier = Modifier.weight(1f)) {",
    "                Text(text = title, color = ChadColors.Text, fontSize = 17.sp, fontWeight = FontWeight.Bold)",
    "                if (!subtitle.isNullOrBlank()) {",
    "                    Text(text = subtitle, color = ChadColors.TextMuted, fontSize = 11.sp)",
    "                }",
    "            }",
    "            Spacer(modifier = Modifier.width(8.dp))",
    "            Box(",
    "                modifier = Modifier",
    "                    .clip(RoundedCornerShape(10.dp))",
    "                    .background(ChadColors.CardGlow)",
    "                    .border(1.dp, ChadColors.Emerald.copy(alpha = 0.7f), RoundedCornerShape(10.dp))",
    "                    .padding(horizontal = 8.dp, vertical = 4.dp)",
    "            ) {",
    "                Text(text = \"CHAD A.V.S\", color = ChadColors.Emerald, fontSize = 11.sp, fontWeight = FontWeight.Bold)",
    "            }",
    "        }",
    "        Spacer(modifier = Modifier.height(10.dp))",
    "        Box(",
    "            modifier = Modifier",
    "                .fillMaxWidth()",
    "                .height(1.dp)",
    "                .background(",
    "                    Brush.horizontalGradient(listOf(Color.Transparent, ChadColors.Emerald, ChadColors.Cyan, Color.Transparent))",
    "                )",
    "        )",
    "    }",
    "}",
    "",
    "@Composable",
    "fun CrystalCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {",
    "    val shape = RoundedCornerShape(18.dp)",
    "    val baseMod = modifier",
    "        .fillMaxWidth()",
    "        .clip(shape)",
    "        .background(",
    "            Brush.linearGradient(listOf(ChadColors.Card, Color(0xFF10242A)))",
    "        )",
    "        .border(",
    "            width = 1.dp,",
    "            brush = Brush.linearGradient(listOf(Color(0x45FFFFFF), ChadColors.Emerald.copy(alpha = 0.45f), ChadColors.Cyan.copy(alpha = 0.35f), ChadColors.Border)),",
    "            shape = shape",
    "        )",
    "    Column(",
    "        modifier = (if (onClick != null) baseMod.clickable { onClick() } else baseMod).padding(16.dp),",
    "        content = content",
    "    )",
    "}",
    ""
  ].join("\n");

  return [
    { path: dir + "/ChadTheme.kt", content: themeKt },
    { path: dir + "/AppComponents.kt", content: compKt }
  ];
}
