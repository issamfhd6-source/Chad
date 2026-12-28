import { BUILD_WF } from "./buildwf.js";
export const PACKAGER_PROMPT =
  "You generate a small, complete Android project (Kotlin + Jetpack Compose). " +
  "Output ONLY app-specific files: app/build.gradle.kts, app/src/main/AndroidManifest.xml, Kotlin sources under app/src/main/java/<package path>/, and res files if needed. " +
  "app/build.gradle.kts must use plugins id com.android.application and org.jetbrains.kotlin.android WITHOUT versions. " +
  "Do NOT output settings.gradle.kts, root build.gradle.kts, gradle.properties or workflows: they are added automatically. " +
  "Use package and applicationId com.chad.generated unless the user asks otherwise. Max 6 files, each under 100 lines. " +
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
  const themeKt = [
    "package com.chad.generated",
    "",
    "import android.os.Build",
    "import androidx.compose.foundation.isSystemInDarkTheme",
    "import androidx.compose.foundation.shape.RoundedCornerShape",
    "import androidx.compose.material3.MaterialTheme",
    "import androidx.compose.material3.Shapes",
    "import androidx.compose.material3.Typography",
    "import androidx.compose.material3.darkColorScheme",
    "import androidx.compose.material3.dynamicDarkColorScheme",
    "import androidx.compose.material3.dynamicLightColorScheme",
    "import androidx.compose.material3.lightColorScheme",
    "import androidx.compose.runtime.Composable",
    "import androidx.compose.runtime.CompositionLocalProvider",
    "import androidx.compose.ui.graphics.Color",
    "import androidx.compose.ui.platform.LocalContext",
    "import androidx.compose.ui.platform.LocalLayoutDirection",
    "import androidx.compose.ui.text.TextStyle",
    "import androidx.compose.ui.text.font.FontWeight",
    "import androidx.compose.ui.unit.LayoutDirection",
    "import androidx.compose.ui.unit.dp",
    "import androidx.compose.ui.unit.sp",
    "",
    "private val ChadLightColors = lightColorScheme(",
    "    primary = Color(0xFF0F766E),",
    "    onPrimary = Color(0xFFFFFFFF),",
    "    primaryContainer = Color(0xFFCCFBF1),",
    "    onPrimaryContainer = Color(0xFF042F2E),",
    "    secondary = Color(0xFF334155),",
    "    onSecondary = Color(0xFFFFFFFF),",
    "    secondaryContainer = Color(0xFFE2E8F0),",
    "    onSecondaryContainer = Color(0xFF0F172A),",
    "    background = Color(0xFFF8FAFC),",
    "    onBackground = Color(0xFF0F172A),",
    "    surface = Color(0xFFFFFFFF),",
    "    onSurface = Color(0xFF0F172A),",
    "    surfaceVariant = Color(0xFFF1F5F9),",
    "    onSurfaceVariant = Color(0xFF475569),",
    "    error = Color(0xFFDC2626),",
    "    onError = Color(0xFFFFFFFF)",
    ")",
    "",
    "private val ChadDarkColors = darkColorScheme(",
    "    primary = Color(0xFF2DD4BF),",
    "    onPrimary = Color(0xFF042F2E),",
    "    primaryContainer = Color(0xFF115E59),",
    "    onPrimaryContainer = Color(0xFFCCFBF1),",
    "    secondary = Color(0xFF94A3B8),",
    "    onSecondary = Color(0xFF0F172A),",
    "    secondaryContainer = Color(0xFF1E293B),",
    "    onSecondaryContainer = Color(0xFFE2E8F0),",
    "    background = Color(0xFF0F172A),",
    "    onBackground = Color(0xFFF1F5F9),",
    "    surface = Color(0xFF1E293B),",
    "    onSurface = Color(0xFFF1F5F9),",
    "    surfaceVariant = Color(0xFF334155),",
    "    onSurfaceVariant = Color(0xFFCBD5E1),",
    "    error = Color(0xFFF87171),",
    "    onError = Color(0xFF450A0A)",
    ")",
    "",
    "val ChadShapes = Shapes(",
    "    small = RoundedCornerShape(10.dp),",
    "    medium = RoundedCornerShape(16.dp),",
    "    large = RoundedCornerShape(24.dp)",
    ")",
    "",
    "val ChadTypography = Typography(",
    "    titleLarge = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold, lineHeight = 28.sp),",
    "    titleMedium = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.SemiBold, lineHeight = 24.sp),",
    "    bodyLarge = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.Normal, lineHeight = 24.sp),",
    "    bodyMedium = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Normal, lineHeight = 20.sp),",
    "    labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, lineHeight = 20.sp)",
    ")",
    "",
    "@Composable",
    "fun ChadTheme(",
    "    darkTheme: Boolean = isSystemInDarkTheme(),",
    "    dynamicColor: Boolean = false,",
    "    rtl: Boolean = true,",
    "    content: @Composable () -> Unit",
    ") {",
    "    val context = LocalContext.current",
    "    val colorScheme = if (dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {",
    "        if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)",
    "    } else {",
    "        if (darkTheme) ChadDarkColors else ChadLightColors",
    "    }",
    "    val dir = if (rtl) LayoutDirection.Rtl else LayoutDirection.Ltr",
    "    CompositionLocalProvider(LocalLayoutDirection provides dir) {",
    "        MaterialTheme(",
    "            colorScheme = colorScheme,",
    "            typography = ChadTypography,",
    "            shapes = ChadShapes,",
    "            content = content",
    "        )",
    "    }",
    "}",
    ""
  ].join("\n");
  const componentsKt = [
    "package com.chad.generated",
    "",
    "import androidx.compose.foundation.layout.Box",
    "import androidx.compose.foundation.layout.fillMaxSize",
    "import androidx.compose.foundation.layout.padding",
    "import androidx.compose.material3.ExperimentalMaterial3Api",
    "import androidx.compose.material3.Icon",
    "import androidx.compose.material3.MaterialTheme",
    "import androidx.compose.material3.NavigationBar",
    "import androidx.compose.material3.NavigationBarItem",
    "import androidx.compose.material3.Scaffold",
    "import androidx.compose.material3.Text",
    "import androidx.compose.material3.TopAppBar",
    "import androidx.compose.material3.TopAppBarDefaults",
    "import androidx.compose.runtime.Composable",
    "import androidx.compose.ui.Modifier",
    "import androidx.compose.ui.graphics.vector.ImageVector",
    "",
    "data class AppTabItem(",
    "    val label: String,",
    "    val icon: ImageVector? = null",
    ")",
    "",
    "@OptIn(ExperimentalMaterial3Api::class)",
    "@Composable",
    "fun AppScaffold(",
    "    title: String,",
    "    tabs: List<AppTabItem> = emptyList(),",
    "    selectedTab: Int = 0,",
    "    onSelectTab: (Int) -> Unit = {},",
    "    floatingActionButton: (@Composable () -> Unit)? = null,",
    "    content: @Composable () -> Unit",
    ") {",
    "    Scaffold(",
    "        topBar = {",
    "            TopAppBar(",
    "                title = { Text(text = title) },",
    "                colors = TopAppBarDefaults.topAppBarColors(",
    "                    containerColor = MaterialTheme.colorScheme.primaryContainer,",
    "                    titleContentColor = MaterialTheme.colorScheme.onPrimaryContainer",
    "                )",
    "            )",
    "        },",
    "        bottomBar = {",
    "            if (tabs.size >= 2) {",
    "                NavigationBar {",
    "                    tabs.forEachIndexed { index, item ->",
    "                        NavigationBarItem(",
    "                            selected = selectedTab == index,",
    "                            onClick = { onSelectTab(index) },",
    "                            icon = {",
    "                                if (item.icon != null) {",
    "                                    Icon(imageVector = item.icon, contentDescription = item.label)",
    "                                }",
    "                            },",
    "                            label = { Text(text = item.label) }",
    "                        )",
    "                    }",
    "                }",
    "            }",
    "        },",
    "        floatingActionButton = {",
    "            if (floatingActionButton != null) {",
    "                floatingActionButton()",
    "            }",
    "        }",
    "    ) { innerPadding ->",
    "        Box(",
    "            modifier = Modifier",
    "                .fillMaxSize()",
    "                .padding(innerPadding)",
    "        ) {",
    "            content()",
    "        }",
    "    }",
    "}",
    ""
  ].join("\n");
  return [
    { path: ".github/workflows/build.yml", content: wf },
    { path: "settings.gradle.kts", content: settings },
    { path: "build.gradle.kts", content: root },
    { path: "gradle.properties", content: props },
    { path: ".gitignore", content: ".gradle/\nbuild/\nlocal.properties\n" },
    { path: "app/src/main/java/com/chad/generated/ChadTheme.kt", content: themeKt },
    { path: "app/src/main/java/com/chad/generated/AppComponents.kt", content: componentsKt }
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

