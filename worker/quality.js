import { scaffold, suggestAppName, detectAppCategory, makeAppId, generateAdaptiveIconFiles, generateCrystalThemeFiles } from "./packager.js";
import { chatFailover } from "./providers.js";
import { KOTLIN_CHEAT_REF } from "./cheatref.js";
import { getVersions } from "./versions.js";
import { deterministicKotlinFix } from "./ktfix.js";

export const PACKAGER_PROMPT_V2 = [
  "You generate a small, complete Android app in Kotlin with Jetpack Compose (Material3).",
  "Output ONLY Kotlin source files. Gradle files, AndroidManifest and dependencies are generated automatically: NEVER output them.",
  "Package: com.chad.generated. Put files under app/src/main/java/com/chad/generated/. The entry class must be MainActivity : ComponentActivity with setContent. Do NOT hardcode applicationId; it is auto-generated per app.",
  "A shimmering crystal navy-emerald theme (ChadCrystalTheme, ChadColors, CrystalTopBar, CrystalCard, ChadCrestIcon) is injected automatically. Wrap your root UI in ChadCrystalTheme { ... } and place CrystalTopBar(title = \"<app name>\") at the top so the brand emblem stays prominent and unobstructed.",
  "Before the files, output one line: APP_NAME: <short fitting Arabic app name>.",
  "Max 5 files, each under 120 lines, complete code: no TODO, no placeholders, no '...'. NEVER fake a requested feature with only Toast.makeText (e.g. screenshot/lock screen/overlay/settings must use real Android APIs like AccessibilityService, DevicePolicyManager, or WindowManager).", 
  "Use only Compose, Material3 and Kotlin coroutines. Optional libraries: navigation-compose, lifecycle viewmodel-compose, coil-compose, okhttp, gson, datastore-preferences.",
  "Do NOT use Room, Hilt, Dagger, kapt, ksp, kotlinx.serialization, Firebase, Google Play services, XML layouts, AppCompat or any R.* resource (no R.string, R.drawable).",
  "Prefer text or emoji instead of icons. If you need icons use only Icons.Default.* with common names (Add, Delete, Check, Close, Edit, Home, Settings, Search, Menu, ArrowBack, Favorite, Star, Refresh, Share, Info, Person).",
  "Write every import explicitly. When using 'var x by remember { mutableStateOf(..) }' import androidx.compose.runtime.getValue and setValue.",
  "Annotate with @OptIn(ExperimentalMaterial3Api::class) when using TopAppBar or other experimental Material3 APIs.",
  "If the request is in Arabic, write the UI text in Arabic and wrap the content in CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl).",
  "When a CURRENT PROJECT is given, output only the changed or new files with complete content.",
  "Format EXACTLY for every file:\n=== FILE: path/to/file.kt ===\n<raw file content, no markdown fences>\n=== END ===",
  KOTLIN_CHEAT_REF,
  "Write one short Arabic line before the files and 2-3 short Arabic notes after them."
].join(" ");

const STRIP = /"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
function strip(s) {
  return String(s).replace(STRIP, " ");
}

const T = [];
function add(kind, pkg, names) {
  names.split(" ").forEach(function (n) { T.push([n, pkg + "." + n, kind]); });
}
add("s", "androidx.compose.runtime", "Composable State MutableState CompositionLocalProvider");
add("ef", "androidx.compose.runtime", "collectAsState");
add("f", "androidx.compose.runtime", "remember mutableStateOf mutableStateListOf mutableIntStateOf derivedStateOf LaunchedEffect DisposableEffect SideEffect rememberCoroutineScope rememberUpdatedState produceState");
add("f", "androidx.compose.runtime.saveable", "rememberSaveable");
add("s", "androidx.compose.ui", "Modifier Alignment");
add("s", "androidx.compose.ui.graphics", "Color Brush");
add("p", "androidx.compose.ui.unit", "dp sp");
add("s", "androidx.compose.ui.unit", "LayoutDirection");
add("s", "androidx.compose.ui.text", "TextStyle");
add("s", "androidx.compose.ui.text.font", "FontWeight FontFamily");
add("s", "androidx.compose.ui.text.style", "TextAlign TextOverflow TextDecoration");
add("s", "androidx.compose.ui.text.input", "KeyboardType ImeAction PasswordVisualTransformation");
add("s", "androidx.compose.ui.platform", "LocalContext LocalLayoutDirection");
add("s", "androidx.compose.ui.layout", "ContentScale");
add("e", "androidx.compose.ui.draw", "clip alpha shadow");
add("s", "androidx.compose.foundation.text", "KeyboardOptions BasicTextField");
add("s", "androidx.compose.foundation.text.selection", "SelectionContainer");
add("e", "androidx.compose.foundation", "background clickable border verticalScroll horizontalScroll");
add("s", "androidx.compose.foundation", "Image Canvas");
add("f", "androidx.compose.foundation", "rememberScrollState isSystemInDarkTheme");
add("e", "androidx.compose.foundation.layout", "fillMaxSize fillMaxWidth fillMaxHeight padding size height width wrapContentSize wrapContentWidth wrapContentHeight offset widthIn heightIn sizeIn aspectRatio");
add("s", "androidx.compose.foundation.layout", "Column Row Box Spacer Arrangement PaddingValues");
add("s", "androidx.compose.foundation.lazy", "LazyColumn LazyRow LazyListState");
add("f", "androidx.compose.foundation.lazy", "items itemsIndexed rememberLazyListState");
add("s", "androidx.compose.foundation.lazy.grid", "LazyVerticalGrid GridCells");
add("s", "androidx.compose.foundation.shape", "RoundedCornerShape CircleShape");
add("s", "androidx.compose.foundation.interaction", "MutableInteractionSource");
add("s", "androidx.compose.material3", "Text Button OutlinedButton TextButton IconButton Icon Card ElevatedCard OutlinedCard Surface Scaffold TopAppBar CenterAlignedTopAppBar MaterialTheme OutlinedTextField TextField Checkbox Switch RadioButton Slider CircularProgressIndicator LinearProgressIndicator AlertDialog DropdownMenu DropdownMenuItem FloatingActionButton ExtendedFloatingActionButton NavigationBar NavigationBarItem Tab TabRow Divider SnackbarHost SnackbarHostState ExperimentalMaterial3Api ButtonDefaults CardDefaults ListItem BottomAppBar");
add("f", "androidx.compose.material3", "lightColorScheme darkColorScheme");
add("s", "androidx.activity", "ComponentActivity");
add("f", "androidx.activity.compose", "setContent");
add("s", "android.os", "Bundle");
add("s", "android.content", "Context Intent SharedPreferences");
add("s", "android.widget", "Toast");
add("s", "android.net", "Uri");
add("s", "android.util", "Log");
add("f", "androidx.lifecycle.viewmodel.compose", "viewModel");
add("ef", "androidx.datastore.preferences.core", "edit");
add("f", "androidx.datastore.preferences.core", "stringPreferencesKey intPreferencesKey booleanPreferencesKey doublePreferencesKey longPreferencesKey floatPreferencesKey");
add("s", "androidx.datastore.preferences.core", "Preferences MutablePreferences");
add("f", "androidx.datastore.preferences", "preferencesDataStore");
add("ef", "kotlinx.coroutines.flow", "first firstOrNull map catch collect");
add("s", "kotlinx.coroutines.flow", "Flow StateFlow MutableStateFlow");
add("ef", "kotlinx.coroutines.flow", "asStateFlow");
add("s", "androidx.lifecycle", "ViewModel viewModelScope");
add("ef", "androidx.lifecycle.compose", "collectAsStateWithLifecycle");
add("ef", "kotlinx.coroutines", "launch");
add("f", "kotlinx.coroutines", "delay withContext");
add("s", "kotlinx.coroutines", "Dispatchers CoroutineScope");
add("s", "kotlinx.coroutines.flow", "MutableStateFlow StateFlow Flow SharedFlow MutableSharedFlow");
add("e", "kotlinx.coroutines.flow", "asStateFlow update");
add("f", "kotlinx.coroutines.flow", "flow");
add("s", "java.net", "URL HttpURLConnection");
add("s", "java.util", "Date Locale UUID");
add("s", "java.text", "SimpleDateFormat");
add("s", "org.json", "JSONObject JSONArray");
add("s", "java.io", "File");

const M3 = new Set();
T.forEach(function (r) {
  if (r[1].indexOf("androidx.compose.material3.") === 0) M3.add(r[0]);
});

const CORE_ICONS = new Set(("Add ArrowBack ArrowDropDown ArrowForward Build Call Check CheckCircle Clear Close Create DateRange Delete Done Edit Email ExitToApp Face Favorite FavoriteBorder Home Info KeyboardArrowDown KeyboardArrowLeft KeyboardArrowRight KeyboardArrowUp List LocationOn Lock MailOutline Menu MoreVert Notifications Person Phone Place PlayArrow Refresh Search Send Settings Share ShoppingCart Star ThumbUp Warning AccountCircle AccountBox AddCircle Cancel").split(" "));

const UNSUPPORTED = [
  ["androidx.room.", "Room يحتاج kapt/ksp"],
  ["dagger.", "Dagger غير مدعوم"],
  ["javax.inject.", "حقن التبعيات غير مدعوم"],
  ["androidx.hilt.", "Hilt غير مدعوم"],
  ["kotlinx.serialization.", "يحتاج plugin غير مفعّل"],
  ["com.google.firebase.", "Firebase غير مدعوم"],
  ["com.google.android.gms.", "خدمات Google Play غير مدعومة"],
  ["androidx.compose.material.icons.automirrored.", "غير متوفر بهذه النسخة"],
  ["androidx.appcompat.", "AppCompat غير مدعوم"],
  ["com.google.android.material.", "مكتبة Material Views غير مدعومة، استخدم material3"],
  ["androidx.constraintlayout.", "XML layouts غير مدعومة"],
  ["androidx.fragment.", "Fragments غير مدعومة"],
  ["androidx.recyclerview.", "استخدم LazyColumn"],
  ["androidx.paging.", "غير مدعوم"],
  ["com.bumptech.", "استخدم coil"],
  ["io.ktor.", "غير مدعوم"],
  ["com.squareup.moshi.", "استخدم gson"],
  ["androidx.camera.", "غير مدعوم"],
  ["androidx.media3.", "غير مدعوم"],
  ["org.koin.", "غير مدعوم"]
];

const DEP_MAP = [
  ["androidx.navigation.", ["androidx.navigation:navigation-compose:2.7.5"]],
  ["androidx.lifecycle.viewmodel.compose", ["androidx.lifecycle:lifecycle-viewmodel-compose:2.7.0"]],
  ["androidx.lifecycle.compose", ["androidx.lifecycle:lifecycle-runtime-compose:2.7.0"]],
  ["androidx.datastore.", ["androidx.datastore:datastore-preferences:1.0.0"]],
  ["coil.", ["io.coil-kt:coil-compose:2.5.0"]],
  ["okhttp3.", ["com.squareup.okhttp3:okhttp:4.12.0"]],
  ["com.google.gson.", ["com.google.code.gson:gson:2.10.1"]],
  ["retrofit2.", ["com.squareup.retrofit2:retrofit:2.9.0", "com.squareup.retrofit2:converter-gson:2.9.0", "com.google.code.gson:gson:2.10.1"]],
  ["androidx.work.", ["androidx.work:work-runtime-ktx:2.8.1"]]
];

function usage(body, n, kind) {
  const w = "(^|[^.\\w])" + n;
  if (kind === "s") return new RegExp(w + "\\b").test(body);
  if (kind === "f") return new RegExp(w + "\\s*[({<]").test(body);
  if (kind === "e") return new RegExp("\\." + n + "\\s*[({<]").test(body);
  if (kind === "p") return new RegExp("\\." + n + "\\b").test(body);
  return new RegExp(w + "\\s*[({<]").test(body) || new RegExp("\\." + n + "\\s*[({<]").test(body);
}

function collectDeclared(src, set) {
  const re = /\b(?:class|object|interface|fun|val|var|typealias)\s+(?:<[^>]*>\s*)?(?:[\w.]+\.)?(\w+)/g;
  const s = strip(src);
  let m;
  while ((m = re.exec(s)) !== null) set.add(m[1]);
}

const KNOWN_PKG_ONLY_RE = /^(\s*import\s+)((?:android|androidx|java|javax|org\.json|kotlin|kotlinx)(?:\.[a-z][a-z0-9_]*)*)(\s*)$/;
const KNOWN_LOWER_SYMS = new Set([
  "dp","sp","remember","mutableStateOf","mutableStateListOf","mutableIntStateOf","derivedStateOf",
  "rememberSaveable","rememberCoroutineScope","rememberUpdatedState","produceState","collectAsState",
  "getValue","setValue","items","itemsIndexed","rememberLazyListState","rememberScrollState",
  "isSystemInDarkTheme","setContent","viewModel","clip","alpha","shadow","background","clickable",
  "border","verticalScroll","horizontalScroll","fillMaxSize","fillMaxWidth","fillMaxHeight","padding",
  "size","height","width","wrapContentSize","wrapContentWidth","wrapContentHeight","offset",
  "widthIn","heightIn","sizeIn","aspectRatio","weight","align","animateFloat","tween",
  "infiniteRepeatable","rememberInfiniteTransition","fadeIn","fadeOut","togetherWith","delay",
  "launch","withContext","runBlocking","coroutines","flow","map","filter","lightColorScheme",
  "darkColorScheme","currentTimeMillis"
]);

 function fixImports(src, declared, custom) {
  let lines = String(src).split("\n");
  let m2 = 0;
  lines = lines.map(function (l) {
    const m = /^(\s*import\s+)androidx\.compose\.material\.(\w+|\*)(\s*)$/.exec(l);
    if (m && !custom && (m[2] === "*" || M3.has(m[2]))) {
      m2++;
      return m[1] + "androidx.compose.material3." + m[2] + m[3];
    }
    const pm = KNOWN_PKG_ONLY_RE.exec(l);
    if (pm) {
      const lastSeg = pm[2].split(".").pop();
      if (!KNOWN_LOWER_SYMS.has(lastSeg) && /^[a-z0-9_]+$/.test(lastSeg)) {
        m2++;
        return pm[1] + pm[2] + ".*" + pm[3];
      }
    }
    return l;
  });
  const names = new Set();
  const wild = new Set();
  lines.forEach(function (l) {
    const m = /^\s*import\s+([\w.]+)(\.\*)?(?:\s+as\s+(\w+))?\s*$/.exec(l);
    if (!m) return;
    if (m[2]) { wild.add(m[1]); return; }
    names.add(m[3] || m[1].split(".").pop());
  });
  const body = strip(lines.filter(function (l) {
    return !/^\s*(import|package)\s/.test(l) && !/^\s*@file:/.test(l);
  }).join("\n"));
  const need = [];
  T.forEach(function (r) {
    const name = r[0];
    const path = r[1];
    if (custom && custom.noM3 && path.indexOf("androidx.compose.material3.") === 0) return;
    if (names.has(name)) return;
    if (/^[A-Z]/.test(name) && declared.has(name)) return;
    if (wild.has(path.slice(0, path.lastIndexOf(".")))) return;
    if (!usage(body, name, r[2])) return;
    if (need.indexOf(path) < 0) need.push(path);
  });
  let usedIcons = false;
  const ire = /Icons\.(Default|Filled|Outlined|Rounded|Sharp|TwoTone)\.(\w+)/g;
  let im;
  while ((im = ire.exec(body)) !== null) {
    usedIcons = true;
    const style = im[1] === "Default" ? "filled" : im[1].toLowerCase();
    const pk = "androidx.compose.material.icons." + style;
    const p = pk + "." + im[2];
    if (!names.has(im[2]) && !wild.has(pk) && need.indexOf(p) < 0) need.push(p);
  }
  if (usedIcons && !names.has("Icons") && !wild.has("androidx.compose.material.icons") && need.indexOf("androidx.compose.material.icons.Icons") < 0) {
    need.push("androidx.compose.material.icons.Icons");
  }
  if (/\b(?:val|var)\s+\w+(?:\s*:[^=\n]+?)?\s+by\s+(?!lazy\b)/.test(body) && !names.has("getValue")) {
    need.push("androidx.compose.runtime.getValue");
  }
  if (/\bvar\s+\w+(?:\s*:[^=\n]+?)?\s+by\s+(?!lazy\b)/.test(body) && !names.has("setValue")) {
    need.push("androidx.compose.runtime.setValue");
  }
  if (need.length) {
    let last = -1;
    let pkgIdx = -1;
    lines.forEach(function (l, i) {
      if (/^\s*import\s/.test(l)) last = i;
      if (/^\s*package\s/.test(l)) pkgIdx = i;
    });
    const addl = need.map(function (p) { return "import " + p; });
    if (last >= 0) lines.splice.apply(lines, [last + 1, 0].concat(addl));
    else lines.splice.apply(lines, [pkgIdx + 1, 0, ""].concat(addl));
  }
  let optin = 0;
  if (/(^|[^.\w])(TopAppBar|CenterAlignedTopAppBar|MediumTopAppBar|LargeTopAppBar|ModalBottomSheet|ExposedDropdownMenuBox|SearchBar|DatePicker|TimePicker|FilterChip|AssistChip|SuggestionChip|InputChip|BottomSheetScaffold)\s*[({<]/.test(body) && !/OptIn\s*\(/.test(src) && !(custom && custom.noM3)) {
    lines.unshift("@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)");
    optin = 1;
  }
  return { src: lines.join("\n"), added: need.length, m2: m2, optin: optin };
}

function cleanPath(p) {
  const x = String(p).trim().replace(/[`'"*]/g, "").replace(/^\.?\/+/, "");
  if (!x || x.indexOf("..") >= 0 || x.length > 140) return "";
  return x;
}

function kotlinPath(f) {
  const pm = /^\s*package\s+([\w.]+)/m.exec(f.content);
  const pkg = pm ? pm[1] : "com.chad.generated";
  const base = f.path.split("/").pop();
  return "app/src/main/java/" + pkg.replace(/\./g, "/") + "/" + base;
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
      if (i === marks.length - 1) after = body.slice(e).replace(/^[ \t]*={2,}\s*END\s*={2,}[ \t]*/, "");
      body = body.slice(0, e);
    }
    body = body.replace(/^\s*```[A-Za-z]*\r?\n/, "").replace(/\r?\n```\s*$/, "");
    body = body.replace(/^\r?\n/, "").replace(/\s+$/, "") + "\n";
    const p = cleanPath(marks[i].path);
    if (p && files.length < 25) files.push({ path: p, content: body.slice(0, 60000) });
  }
  const before = marks.length ? text.slice(0, marks[0].start) : text;
  return { files: files, notes: (before.trim() + "\n" + after.trim()).trim() };
}

function fromFences(text) {
  const files = [];
  if (!/class\s+MainActivity\b/.test(text)) return files;
  const re = /```(?:kotlin|kt)?[ \t]*\r?\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const code = m[1];
    if (!/ComponentActivity|@Composable/.test(code)) continue;
    const cm = /class\s+(\w+)/.exec(code);
    const nm = (/class\s+MainActivity\b/.test(code) ? "MainActivity" : (cm ? cm[1] : "File" + (files.length + 1))) + ".kt";
    files.push({ path: nm, content: code });
  }
  return files;
}

function addFiles(map, list) {
  (list || []).forEach(function (f) {
    if (!f || typeof f.path !== "string" || map.size > 40) return;
    const content = String(f.content || "");
    if (/\.kt$/.test(f.path)) {
      let c = content;
      if (!/^\s*package\s+[\w.]+/m.test(c)) c = "package com.chad.generated\n\n" + c;
      const p = kotlinPath({ path: f.path, content: c });
      map.set(p, { path: p, content: c });
    } else if (/^app\/src\/main\/res\/values\/[\w.-]+\.xml$/.test(f.path)) {
      map.set(f.path, { path: f.path, content: content });
    }
  });
}

function finalize(map, report) {
  const declared = new Set();
  map.forEach(function (f) {
    if (/\.kt$/.test(f.path)) collectDeclared(f.content, declared);
  });
  const out = [];
  map.forEach(function (f) {
    if (/\.kt$/.test(f.path)) {
      const df = deterministicKotlinFix(f.content);
      f.content = df.content;
      const r = fixImports(f.content, declared);
      f.content = r.src;
      report.imports += r.added;
      report.m2 += r.m2;
      report.optin += r.optin;
    }
    out.push(f);
  });
  return out;
}

function staticIssues(files) {
  const out = [];
  const kt = files.filter(function (f) { return /\.kt$/.test(f.path); });
  const seen = {};
  let hasMain = false;
  kt.forEach(function (f) {
    const clean = strip(f.content);
    [["{", "}"], ["(", ")"], ["[", "]"]].forEach(function (p) {
      const a = clean.split(p[0]).length - 1;
      const b = clean.split(p[1]).length - 1;
      if (a !== b) out.push(f.path + ": عدد الأقواس " + p[0] + p[1] + " غير متوازن (" + a + " مقابل " + b + ")");
    });
    if (/class\s+MainActivity\b/.test(clean)) {
      hasMain = true;
      if (!/setContent\s*\{/.test(clean)) out.push(f.path + ": MainActivity لا تحتوي على setContent { ... }");
    }
    if (/\b(TopAppBar|CenterAlignedTopAppBar|ModalBottomSheet|SearchBar)\s*\(/.test(clean) && !/ExperimentalMaterial3Api/.test(f.content)) {
      out.push(f.path + ": يستخدم مكون Material3 تجريبي بدون @OptIn(ExperimentalMaterial3Api::class)");
    }
    if (/(^|[^.\w])R\.(string|drawable|mipmap|layout|color|id|style|dimen|raw|font|array|xml)\.\w+/.test(clean)) {
      out.push(f.path + ": يستخدم موارد R.* ولا توجد موارد. استخدم نصاً مباشراً");
    }
    f.content.split("\n").forEach(function (l) {
      const m = /^\s*import\s+([\w.]+)/.exec(l);
      if (!m) return;
      const imp = m[1];
      for (let i = 0; i < UNSUPPORTED.length; i++) {
        if (imp.indexOf(UNSUPPORTED[i][0]) === 0) {
          out.push(f.path + ": الاستيراد " + imp + " غير مدعوم (" + UNSUPPORTED[i][1] + ")");
          return;
        }
      }
      if (/^androidx\.compose\.material\.(?!icons\.)/.test(imp)) {
        out.push(f.path + ": الاستيراد " + imp + " من Material2. استخدم material3");
      }
    });
    const pm = /^\s*package\s+([\w.]+)/m.exec(f.content);
    const pkg = pm ? pm[1] : "";
    const re = /^\s*(?:(?:public|internal|private|data|enum|sealed|open|abstract|annotation)\s+)*(?:class|object|interface)\s+(\w+)/gm;
    let m2;
    while ((m2 = re.exec(clean)) !== null) {
      const k = pkg + "." + m2[1];
      if (seen[k] && seen[k] !== f.path) out.push("تكرار تعريف " + m2[1] + " في " + seen[k] + " و " + f.path);
      else seen[k] = f.path;
    }
  });
  if (kt.length && !hasMain) out.push("لا يوجد صنف MainActivity : ComponentActivity");
  return out.filter(function (x, i) { return out.indexOf(x) === i; });
}

function detectActivities(kt) {
  const acts = [];
  kt.forEach(function (f) {
    const clean = strip(f.content);
    const pm = /^\s*package\s+([\w.]+)/m.exec(f.content);
    const pkg = pm ? pm[1] : "com.chad.generated";
    const re = /class\s+(\w+)[^{=]*?:\s*(?:\w+\.)*(?:ComponentActivity|Activity)\s*\(/g;
    let m;
    while ((m = re.exec(clean)) !== null) acts.push({ cls: m[1], pkg: pkg, main: false });
  });
  let mi = -1;
  acts.forEach(function (a, i) { if (a.cls === "MainActivity" && mi < 0) mi = i; });
  if (mi < 0 && acts.length) mi = 0;
  if (mi >= 0) acts[mi].main = true;
  return acts;
}

function depsFor(kt) {
  const set = new Set();
  let icons = false;
  let ext = false;
  kt.forEach(function (f) {
    f.content.split("\n").forEach(function (l) {
      const m = /^\s*import\s+([\w.]+)/.exec(l);
      if (!m) return;
      const imp = m[1];
      DEP_MAP.forEach(function (d) {
        if (imp.indexOf(d[0]) === 0) d[1].forEach(function (x) { set.add(x); });
      });
      const im = /^androidx\.compose\.material\.icons\.(filled|outlined|rounded|sharp|twotone)\.(\w+)$/.exec(imp);
      if (im) {
        icons = true;
        if (im[1] !== "filled" || !CORE_ICONS.has(im[2])) ext = true;
      }
      if (/^androidx\.compose\.material\.icons\.Icons$/.test(imp)) icons = true;
    });
  });
  if (icons) set.add("androidx.compose.material:material-icons-core");
  if (ext) set.add("androidx.compose.material:material-icons-extended");
  return Array.from(set).sort();
}

function buildGradle(pkg, appId, deps, verData) {
  const id = appId || pkg;
  const v = (verData && verData.versions) || {};
  const extras = (verData && Array.isArray(verData.extras)) ? verData.extras : [];
  const cSdk = v.compileSdk || "34";
  const mSdk = v.minSdk || "26";
  const tSdk = v.targetSdk || "34";
  const ccVer = v.composeCompiler || "1.5.8";
  const bomVer = v.composeBom || "2023.10.01";
  const actVer = v.activityCompose || "1.8.2";
  const coreVer = v.coreKtx || "1.12.0";
  const lcVer = v.lifecycleRuntime || "2.7.0";
  const coVer = v.coroutines || "1.7.3";
  const L = [
    "// generated-by-chad",
    "plugins {",
    '    id("com.android.application")',
    '    id("org.jetbrains.kotlin.android")',
    "}",
    "",
    "android {",
    '    namespace = "' + pkg + '"',
    "    compileSdk = " + cSdk,
    "    defaultConfig {",
    '        applicationId = "' + id + '"',
    "        minSdk = " + mSdk,
    "        targetSdk = " + tSdk,
    "        versionCode = 1",
    '        versionName = "1.0"',
    "    }",
    "    buildTypes {",
    "        release { isMinifyEnabled = false }",
    "    }",
    "    compileOptions {",
    "        sourceCompatibility = JavaVersion.VERSION_17",
    "        targetCompatibility = JavaVersion.VERSION_17",
    "    }",
    '    kotlinOptions { jvmTarget = "17" }',
    "    buildFeatures { compose = true }",
    '    composeOptions { kotlinCompilerExtensionVersion = "' + ccVer + '" }',
    "}",
    "",
    "dependencies {",
    '    implementation(platform("androidx.compose:compose-bom:' + bomVer + '"))',
    '    implementation("androidx.compose.ui:ui")',
    '    implementation("androidx.compose.ui:ui-tooling-preview")',
    '    implementation("androidx.compose.material3:material3")',
    '    implementation("androidx.activity:activity-compose:' + actVer + '")',
    '    implementation("androidx.core:core-ktx:' + coreVer + '")',
    '    implementation("androidx.lifecycle:lifecycle-runtime-ktx:' + lcVer + '")',
    '    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:' + coVer + '")'
  ];
  const seen = new Set(deps.map(function (d) { return d.split(":").slice(0, 2).join(":"); }));
  deps.forEach(function (d) { L.push('    implementation("' + d + '")'); });
  extras.forEach(function (x) {
    const coord = String((x && x.coord) || "").trim();
    const ga = coord.split(":").slice(0, 2).join(":");
    if (coord && ga && !seen.has(ga)) {
      seen.add(ga);
      L.push('    implementation("' + coord + '")');
    }
  });
  L.push('    debugImplementation("androidx.compose.ui:ui-tooling")');
  L.push("}");
  return L.join("\n") + "\n";
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function buildManifest(appPkg, acts, label, net) {
  const L = ['<?xml version="1.0" encoding="utf-8"?>', '<manifest xmlns:android="http://schemas.android.com/apk/res/android">'];
  if (net) L.push('    <uses-permission android:name="android.permission.INTERNET" />');
  L.push("    <application");
  L.push('        android:label="' + esc(label) + '"');
  L.push('        android:icon="@mipmap/ic_launcher"');
  L.push('        android:roundIcon="@mipmap/ic_launcher"');
  L.push('        android:theme="@style/Theme.ChadGenerated"');
  L.push('        android:supportsRtl="true">');
  acts.forEach(function (a) {
    const nm = a.pkg === appPkg ? "." + a.cls : a.pkg + "." + a.cls;
    L.push('        <activity android:name="' + nm + '" android:exported="' + (a.main ? "true" : "false") + '">');
    if (a.main) {
      L.push("            <intent-filter>");
      L.push('                <action android:name="android.intent.action.MAIN" />');
      L.push('                <category android:name="android.intent.category.LAUNCHER" />');
      L.push("            </intent-filter>");
    }
    L.push("        </activity>");
  });
  L.push("    </application>");
  L.push("</manifest>");
  return L.join("\n") + "\n";
}

function safeName(n) {
  const s = String(n || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30);
  return s || "ChadProject";
}


function enrichManifest(map) {
  const mKey = "app/src/main/AndroidManifest.xml";
  const mf = map.get(mKey);
  if (!mf || typeof mf.content !== "string") return [];
  let xml = mf.content;
  const allKt = Array.from(map.values())
    .filter(function (f) { return f.path.endsWith(".kt"); })
    .map(function (f) { return f.content; })
    .join("\n");
  const added = [];
  const perms = [
    [/TYPE_APPLICATION_OVERLAY|canDrawOverlays|SYSTEM_ALERT_WINDOW/, "android.permission.SYSTEM_ALERT_WINDOW"],
    [/startForeground(Service)?\s*\(/, "android.permission.FOREGROUND_SERVICE"],
    [/startForeground(Service)?\s*\(/, "android.permission.FOREGROUND_SERVICE_SPECIAL_USE"],
    [/\b(HttpURLConnection|OkHttpClient|java\.net\.URL)\b/, "android.permission.INTERNET"],
    [/\bNotificationChannel\b/, "android.permission.POST_NOTIFICATIONS"],
    [/\bVibrator\b/, "android.permission.VIBRATE"]
  ];
  const permLines = [];
  perms.forEach(function (pair) {
    if (pair[0].test(allKt) && xml.indexOf(pair[1]) < 0 && permLines.indexOf(pair[1]) < 0) {
      permLines.push(pair[1]);
      added.push(pair[1].split(".").pop());
    }
  });
  if (permLines.length && xml.indexOf("<application") >= 0) {
    const ins = permLines.map(function (p) { return '    <uses-permission android:name="' + p + '" />'; }).join("\n") + "\n";
    xml = xml.replace("<application", ins + "    <application");
  }
  const svcBlocks = [];
  const svcRe = /class\s+([A-Za-z0-9_]+)\s*:\s*(Service|AccessibilityService)\s*\(/g;
  let sm;
  while ((sm = svcRe.exec(allKt)) !== null) {
    const cls = sm[1];
    const kind = sm[2];
    if (xml.indexOf('android:name=".' + cls + '"') >= 0) continue;
    if (kind === "AccessibilityService") {
      svcBlocks.push('        <service android:name=".' + cls + '" android:exported="true" android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">\n            <intent-filter>\n                <action android:name="android.accessibilityservice.AccessibilityService" />\n            </intent-filter>\n        </service>');
    } else {
      svcBlocks.push('        <service android:name=".' + cls + '" android:exported="false" android:foregroundServiceType="specialUse" />');
    }
    added.push("service:" + cls);
  }
  if (svcBlocks.length && xml.indexOf("</application>") >= 0) {
    xml = xml.replace("</application>", svcBlocks.join("\n") + "\n    </application>");
  }
  if (added.length) map.set(mKey, { path: mKey, content: xml });
  return added;
}

export async function buildQualityPackage(env, text, nameIn, prompt, existing) {
  const name = safeName(nameIn);
  const raw = String(text || "");
  let parsed = splitBlocks(raw);
  if (!parsed.files.length) {
    const fb = fromFences(raw);
    if (fb.length) parsed = { files: fb, notes: raw.replace(/```[\s\S]*?```/g, "").trim() };
  }
  if (!parsed.files.length) return { name: name, files: [], summary: raw };
  const exIn = Array.isArray(existing) ? existing : [];
  if (isCustomProject(exIn)) return await buildCustom(env, exIn, parsed, name, prompt);

  const map = new Map();
  addFiles(map, Array.isArray(existing) ? existing : []);
  addFiles(map, parsed.files);

  const report = { imports: 0, m2: 0, optin: 0 };
  let files = finalize(map, report);
  let issues = staticIssues(files);
  let repairs = 0;

  for (let round = 0; round < 2 && issues.length; round++) {
    try {
      let ctx = "ORIGINAL REQUEST:\n" + String(prompt || "").slice(0, 1500) +
        "\n\nPROBLEMS TO FIX:\n- " + issues.slice(0, 12).join("\n- ") + "\n\nCURRENT FILES:\n";
      let total = 0;
      files.forEach(function (f) {
        if (!/\.kt$/.test(f.path) || total > 20000) return;
        total += f.content.length;
        ctx += "=== FILE: " + f.path + " ===\n" + f.content + "\n=== END ===\n";
      });
      const r = await chatFailover(env, [
        { role: "system", content: PACKAGER_PROMPT_V2 + " You are now FIXING the files below so they compile. Output only the files you changed, with complete content, in the same format." },
        { role: "user", content: ctx }
      ]);
      const p = splitBlocks(r.content);
      if (!p.files.length) break;
      addFiles(map, p.files);
      files = finalize(map, report);
      issues = staticIssues(files);
      repairs++;
    } catch (e) {
      break;
    }
  }

  const kt = files.filter(function (f) { return /\.kt$/.test(f.path); });
  const res = files.filter(function (f) { return !/\.kt$/.test(f.path); });
  const acts = detectActivities(kt);
  let appPkg = "com.chad.generated";
  acts.forEach(function (a) { if (a.main) appPkg = a.pkg; });
  const allKt = kt.map(function (f) { return f.content; }).join("\n");
  const net = /HttpURLConnection|URL\(|okhttp3|retrofit2|import coil\./.test(allKt);
  const displayLabel = suggestAppName(nameIn, prompt, raw);
  const appCat = detectAppCategory(prompt, nameIn, allKt);
  const appId = makeAppId(nameIn, prompt, displayLabel);
  const iconFiles = generateAdaptiveIconFiles(appCat);
  const themeFiles = generateCrystalThemeFiles(appPkg, displayLabel);
  const existingPaths = new Set(kt.concat(res).map(function (f) { return f.path; }));
  const extraFiles = iconFiles.concat(themeFiles).filter(function (f) { return !existingPaths.has(f.path); });
  let verData = null;
  try { verData = await getVersions(env); } catch (ve) { verData = null; }
  const finalMap = new Map();
  kt.concat(res, extraFiles, [
    { path: "app/build.gradle.kts", content: buildGradle(appPkg, appId, depsFor(kt), verData) },
    { path: "app/src/main/AndroidManifest.xml", content: buildManifest(appPkg, acts, displayLabel, net) }
  ], scaffold(name)).forEach(function (f) { finalMap.set(f.path, f); });
  const mfAdded = enrichManifest(finalMap);
  const final = Array.from(finalMap.values());

  const trace = [];
  const genNames = parsed.files.map(function (f) { return f.path; });
  if (genNames.length) trace.push("توليد/تحرير الملفات: " + genNames.slice(0, 10).join("، ") + (genNames.length > 10 ? " (+" + (genNames.length - 10) + ")" : ""));
  if (report.imports || report.m2 || report.optin) {
    trace.push("إصلاح تلقائي للاستيرادات: +" + report.imports + " استيراد" + (report.m2 ? "، تحويل M2→M3: " + report.m2 : "") + (report.optin ? "، إضافة OptIn: " + report.optin : ""));
  }
  if (repairs) trace.push("جولات إصلاح ساكن عبر المزود: " + repairs);
  if (mfAdded.length) trace.push("تعديل app/src/main/AndroidManifest.xml: +" + mfAdded.join("، "));
  const extraCount = (verData && Array.isArray(verData.extras)) ? verData.extras.length : 0;
  if (verData && verData.versions) {
    trace.push("تحديث app/build.gradle.kts بإصدارات CHAD_KV (Compose " + verData.versions.composeBom + "، Core " + verData.versions.coreKtx + (extraCount ? "، +" + extraCount + " مكتبة إضافية" : "") + ")");
  }
  if (issues.length) trace.push("ملاحظات فحص متبقية (" + issues.length + "): " + issues.slice(0, 3).join(" | "));

  const notes = parsed.notes ? parsed.notes + "\n\n" : "";
  const list = final.map(function (f) { return "- " + f.path; }).join("\n");
  let q = "";
  if (report.imports || report.m2 || report.optin) {
    q += "\n\n🛠️ فحص الجودة: أُضيف " + report.imports + " استيراد ناقص" +
      (report.m2 ? "، وحُوّل " + report.m2 + " استيراد إلى Material3" : "") +
      (report.optin ? "، وأُضيف OptIn" : "") + " تلقائياً.";
  }
  if (repairs) q += "\n🤖 أأُجريت " + repairs + " مراجعة بالذكاء الصنعي لإصلاح مشاكل مكتشفة.";
  if (mfAdded.length) q += "\n🛡️ أُضيفت صلاحيات وخدمات تلقائياً: " + mfAdded.join("، ");
  q += "\n💎 الثيم: كريستال كحلي-زمردي مع الشعار | المعرّف الفريد: " + appId + " | الأيقونة: " + appCat + " | الاسم: " + displayLabel;
  if (issues.length) q += "\n⚠️ ملاحظات متبقية (قد تسبب فشل البناء، وسيحاول الإصلاح التلقائي):\n- " + issues.slice(0, 4).join("\n- ");
  const summary = notes + "📦 المشروع جاهز: " + final.length + " ملف\n" + list + q +
    "\n\nاضغط «حفظ المشروع ZIP» أو «🚀 ابنِ على GitHub».";
  return { name: name, files: final, summary: summary, trace: trace };
}

export const PACKAGER_PROMPT_CUSTOM = [
  "You are modifying an EXISTING Android project given as CURRENT PROJECT.",
  "Keep its package names, folder structure, libraries, UI technology (Compose or XML Views) and build setup.",
  "Output ONLY the files you change or add, each with its COMPLETE new content (no TODO, no placeholders, no '...'), under app/: Kotlin, Java, XML layouts/values/drawables, AndroidManifest.xml if needed, and app/build.gradle(.kts) only when a dependency must be added.",
  "Never change Gradle, AGP or Kotlin versions, root build files or workflows.",
  "Write every import explicitly and match the existing code style.",
  "Format EXACTLY for every file:\n=== FILE: path/to/file ===\n<raw file content, no markdown fences>\n=== END ===",
  "Write one short Arabic line before the files and 2-3 short Arabic notes after them."
].join(" ");

export function isCustomProject(ex) {
  if (!Array.isArray(ex)) return false;
  let g = null;
  ex.forEach(function (f) {
    if (f && /^app\/build\.gradle(\.kts)?$/.test(String(f.path || ""))) g = f;
  });
  return !!g && String(g.content || "").indexOf("generated-by-chad") < 0;
}

function addDeps(g, deps) {
  const missing = deps.filter(function (d) {
    return g.content.indexOf(d.split(":").slice(0, 2).join(":")) < 0;
  });
  if (!missing.length) return [];
  const m = /dependencies\s*\{/.exec(g.content);
  if (!m) return [];
  const kts = /\.kts$/.test(g.path);
  const lines = missing.map(function (d) {
    return kts ? '    implementation("' + d + '")' : '    implementation "' + d + '"';
  }).join("\n");
  const at = m.index + m[0].length;
  g.content = g.content.slice(0, at) + "\n" + lines + g.content.slice(at);
  return missing;
}

function bracketIssues(map, changed) {
  const out = [];
  changed.forEach(function (p) {
    const f = map.get(p);
    if (!f || !/\.kt$/.test(p)) return;
    const clean = strip(f.content);
    [["{", "}"], ["(", ")"], ["[", "]"]].forEach(function (q) {
      const a = clean.split(q[0]).length - 1;
      const b = clean.split(q[1]).length - 1;
      if (a !== b) out.push(p + ": عدد الأقواس " + q[0] + q[1] + " غير متوازن (" + a + " مقابل " + b + ")");
    });
  });
  return out;
}

async function buildCustom(env, ex, parsed, name, prompt) {
  const map = new Map();
  ex.forEach(function (f) {
    if (f && typeof f.path === "string" && f.path.indexOf("..") < 0) {
      map.set(f.path, { path: f.path, content: String(f.content || "") });
    }
  });
  const changed = new Set();
  parsed.files.forEach(function (f) {
    let p = f.path;
    if (/\.kt$/.test(p) && !/^app\//.test(p)) p = kotlinPath({ path: p, content: f.content });
    if (!/^app\//.test(p) || !/\.(kt|java|xml|kts|gradle|json|properties|pro|txt)$/.test(p)) return;
    map.set(p, { path: p, content: f.content });
    changed.add(p);
  });
  const gk0 = map.get("app/build.gradle.kts") || map.get("app/build.gradle");
  const noM3 = !(gk0 && /material3/.test(gk0.content));
  const declared = new Set();
  map.forEach(function (f) {
    if (/\.kt$/.test(f.path)) collectDeclared(f.content, declared);
  });
  const report = { imports: 0 };
  changed.forEach(function (p) {
    const f = map.get(p);
    if (/\.kt$/.test(p)) {
      const df = deterministicKotlinFix(f.content);
      f.content = df.content;
      const r = fixImports(f.content, declared, { noM3: noM3 });
      f.content = r.src;
      report.imports += r.added;
    }
  });
  let issues = bracketIssues(map, changed);
  let repairs = 0;
  if (issues.length) {
    try {
      let ctx = "PROBLEMS TO FIX:\n- " + issues.slice(0, 8).join("\n- ") + "\n\nCURRENT FILES:\n";
      let total = 0;
      changed.forEach(function (p) {
        const f = map.get(p);
        if (!f || total > 20000) return;
        total += f.content.length;
        ctx += "=== FILE: " + p + " ===\n" + f.content + "\n=== END ===\n";
      });
      const r = await chatFailover(env, [
        { role: "system", content: PACKAGER_PROMPT_CUSTOM + " You are now FIXING the files below so they compile. Output only the files you changed, with complete content." },
        { role: "user", content: ctx }
      ]);
      splitBlocks(r.content).files.forEach(function (f) {
        if (changed.has(f.path)) map.set(f.path, { path: f.path, content: f.content });
      });
      issues = bracketIssues(map, changed);
      repairs++;
    } catch (e) {}
  }
  let depsAdded = [];
  const gk = map.get("app/build.gradle.kts") || map.get("app/build.gradle");
  if (gk) {
    const kt = Array.from(changed).filter(function (p) { return /\.kt$/.test(p); }).map(function (p) { return map.get(p); });
    depsAdded = addDeps(gk, depsFor(kt).filter(function (d) { return d.split(":").length >= 3; }));
  }
  const have = new Set(Array.from(map.keys()));
  const hasWf = Array.from(have).some(function (p) { return p.indexOf(".github/workflows/") === 0; });
  scaffold(name).forEach(function (f) {
    if (f.path.indexOf(".github/workflows/") === 0) {
      if (hasWf) return;
    } else {
      const base = f.path.replace(/\.kts$/, "");
      if (have.has(f.path) || have.has(base) || have.has(base + ".kts")) return;
    }
    map.set(f.path, f);
  });
  const manifestAdded = enrichManifest(map);
  const files = Array.from(map.values());
  const notes = parsed.notes ? parsed.notes + "\n\n" : "";
  const list = Array.from(changed).map(function (p) { return "- " + p; }).join("\n");
  let q = "";
  if (report.imports) q += "\n🛠️ أُضيف " + report.imports + " استيراد ناقص تلقائياً.";
  if (depsAdded.length) q += "\n📚 أُضيفت مكتبات إلى build.gradle: " + depsAdded.join("، ");
  if (manifestAdded.length) q += "\n🛡️ أُضيفت صلاحيات وخدمات تلقائياً إلى AndroidManifest: " + manifestAdded.join("، ");
  if (repairs) q += "\n🤖 أأُجريت مراجعة بالذكاء الصنعي لإصلاح الأقواس.";
  if (issues.length) q += "\n⚠️ ملاحظات متبقية:\n- " + issues.slice(0, 3).join("\n- ");
  const trace = [];
  const chList = Array.from(changed);
  if (chList.length) trace.push("تعديل/إضافة الملفات: " + chList.slice(0, 10).join("، ") + (chList.length > 10 ? " (+" + (chList.length - 10) + ")" : ""));
  if (report.imports) trace.push("إصلاح تلقائي للاستيرادات: +" + report.imports);
  if (depsAdded.length) trace.push("إضافة مكتبات إلى build.gradle: " + depsAdded.join("، "));
  if (manifestAdded.length) trace.push("تعديل AndroidManifest.xml: +" + manifestAdded.join("، "));
  if (repairs) trace.push("جولة إصلاح أقواس عبر المزود: " + repairs);
  if (issues.length) trace.push("ملاحظات متبقية (" + issues.length + "): " + issues.slice(0, 3).join(" | "));
  const summary = notes + "✏️ الملفات المعدّلة أو الجديدة (" + changed.size + "):\n" + list + q +
    "\n\nالمشروع كاملاً (" + files.length + " ملف) جاهز: «حفظ المشروع ZIP» أو «🚀 ابنِ على GitHub».\n" +
    "تنبيه: الملفات الثنائية (صور وخطوط) لا تُنقل. إن احتاجها مشروعك فانسخ الملفات المعدّلة فوق مشروعك الأصلي.";
  return { name: name, files: files, summary: summary, trace: trace };
}
