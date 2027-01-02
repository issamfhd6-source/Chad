// High-precision deterministic zero-token Kotlin & Gradle auto-fixer for CHAD A.V.S
const STRIP_RE = /"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

const CORE_ICONS = new Set((
  "Add ArrowBack ArrowDropDown ArrowForward Build Call Check CheckCircle Clear Close Create " +
  "DateRange Delete Done Edit Email ExitToApp Face Favorite FavoriteBorder Home Info " +
  "KeyboardArrowDown KeyboardArrowLeft KeyboardArrowRight KeyboardArrowUp List LocationOn " +
  "Lock MailOutline Menu MoreVert Notifications Person Phone Place PlayArrow Refresh Search " +
  "Send Settings Share ShoppingCart Star ThumbUp Warning AccountCircle AccountBox AddCircle Cancel"
).split(" "));

const M3_NAMES = new Set((
  "Text Button OutlinedButton TextButton IconButton Icon Card ElevatedCard OutlinedCard Surface " +
  "Scaffold TopAppBar CenterAlignedTopAppBar MaterialTheme OutlinedTextField TextField Checkbox " +
  "Switch RadioButton Slider CircularProgressIndicator LinearProgressIndicator AlertDialog " +
  "DropdownMenu DropdownMenuItem FloatingActionButton ExtendedFloatingActionButton NavigationBar " +
  "NavigationBarItem Tab TabRow Divider SnackbarHost SnackbarHostState ExperimentalMaterial3Api " +
  "ButtonDefaults CardDefaults ListItem BottomAppBar"
).split(" "));

const AUTO_IMPORTS = [
  ["KeyboardType", "androidx.compose.ui.text.input.KeyboardType", "s"],
  ["ImeAction", "androidx.compose.ui.text.input.ImeAction", "s"],
  ["PasswordVisualTransformation", "androidx.compose.ui.text.input.PasswordVisualTransformation", "s"],
  ["KeyboardOptions", "androidx.compose.foundation.text.KeyboardOptions", "s"],
  ["LazyRow", "androidx.compose.foundation.lazy.LazyRow", "s"],
  ["LazyVerticalGrid", "androidx.compose.foundation.lazy.grid.LazyVerticalGrid", "s"],
  ["GridCells", "androidx.compose.foundation.lazy.grid.GridCells", "s"],
  ["rememberLazyListState", "androidx.compose.foundation.lazy.rememberLazyListState", "f"],
  ["rememberScrollState", "androidx.compose.foundation.rememberScrollState", "f"],
  ["verticalScroll", "androidx.compose.foundation.verticalScroll", "e"],
  ["horizontalScroll", "androidx.compose.foundation.horizontalScroll", "e"],
  ["alpha", "androidx.compose.ui.draw.alpha", "e"],
  ["shadow", "androidx.compose.ui.draw.shadow", "e"],
  ["ContentScale", "androidx.compose.ui.layout.ContentScale", "s"],
  ["FontFamily", "androidx.compose.ui.text.font.FontFamily", "s"],
  ["TextDecoration", "androidx.compose.ui.text.style.TextDecoration", "s"],
  ["TextStyle", "androidx.compose.ui.text.TextStyle", "s"],
  ["DisposableEffect", "androidx.compose.runtime.DisposableEffect", "f"],
  ["SideEffect", "androidx.compose.runtime.SideEffect", "f"],
  ["derivedStateOf", "androidx.compose.runtime.derivedStateOf", "f"],
  ["rememberSaveable", "androidx.compose.runtime.saveable.rememberSaveable", "f"],
  ["mutableIntStateOf", "androidx.compose.runtime.mutableIntStateOf", "f"],
  ["mutableStateMapOf", "androidx.compose.runtime.mutableStateMapOf", "f"],
  ["SnackbarHost", "androidx.compose.material3.SnackbarHost", "s"],
  ["SnackbarHostState", "androidx.compose.material3.SnackbarHostState", "s"],
  ["DropdownMenu", "androidx.compose.material3.DropdownMenu", "s"],
  ["DropdownMenuItem", "androidx.compose.material3.DropdownMenuItem", "s"],
  ["NavigationBar", "androidx.compose.material3.NavigationBar", "s"],
  ["NavigationBarItem", "androidx.compose.material3.NavigationBarItem", "s"],
  ["Tab", "androidx.compose.material3.Tab", "s"],
  ["TabRow", "androidx.compose.material3.TabRow", "s"],
  ["ElevatedCard", "androidx.compose.material3.ElevatedCard", "s"],
  ["OutlinedCard", "androidx.compose.material3.OutlinedCard", "s"],
  ["ListItem", "androidx.compose.material3.ListItem", "s"],
  ["CircularProgressIndicator", "androidx.compose.material3.CircularProgressIndicator", "s"],
  ["LinearProgressIndicator", "androidx.compose.material3.LinearProgressIndicator", "s"],
  ["RadioButton", "androidx.compose.material3.RadioButton", "s"],
  ["Slider", "androidx.compose.material3.Slider", "s"],
  ["BottomAppBar", "androidx.compose.material3.BottomAppBar", "s"],
  ["CenterAlignedTopAppBar", "androidx.compose.material3.CenterAlignedTopAppBar", "s"],
  ["ExtendedFloatingActionButton", "androidx.compose.material3.ExtendedFloatingActionButton", "s"],
  ["ButtonDefaults", "androidx.compose.material3.ButtonDefaults", "s"],
  ["CardDefaults", "androidx.compose.material3.CardDefaults", "s"],
  ["Date", "java.util.Date", "s"],
  ["Locale", "java.util.Locale", "s"],
  ["UUID", "java.util.UUID", "s"],
  ["SimpleDateFormat", "java.text.SimpleDateFormat", "s"],
  ["JSONObject", "org.json.JSONObject", "s"],
  ["JSONArray", "org.json.JSONArray", "s"],
  ["Intent", "android.content.Intent", "s"],
  ["Uri", "android.net.Uri", "s"],
  ["Log", "android.util.Log", "s"],
  ["File", "java.io.File", "s"],
  ["Bundle", "android.os.Bundle", "s"],
  ["ComponentActivity", "androidx.activity.ComponentActivity", "s"],
  ["setContent", "androidx.activity.compose.setContent", "f"],
  ["MaterialTheme", "androidx.compose.material3.MaterialTheme", "s"],
  ["Surface", "androidx.compose.material3.Surface", "s"],
  ["Text", "androidx.compose.material3.Text", "s"],
  ["Button", "androidx.compose.material3.Button", "s"],
  ["OutlinedButton", "androidx.compose.material3.OutlinedButton", "s"],
  ["TextButton", "androidx.compose.material3.TextButton", "s"],
  ["IconButton", "androidx.compose.material3.IconButton", "s"],
  ["Icon", "androidx.compose.material3.Icon", "s"],
  ["Card", "androidx.compose.material3.Card", "s"],
  ["Scaffold", "androidx.compose.material3.Scaffold", "s"],
  ["TopAppBar", "androidx.compose.material3.TopAppBar", "s"],
  ["AlertDialog", "androidx.compose.material3.AlertDialog", "s"],
  ["OutlinedTextField", "androidx.compose.material3.OutlinedTextField", "s"],
  ["TextField", "androidx.compose.material3.TextField", "s"],
  ["Checkbox", "androidx.compose.material3.Checkbox", "s"],
  ["Switch", "androidx.compose.material3.Switch", "s"],
  ["FloatingActionButton", "androidx.compose.material3.FloatingActionButton", "s"],
  ["Divider", "androidx.compose.material3.Divider", "s"],
  ["dp", "androidx.compose.ui.unit.dp", "p"],
  ["sp", "androidx.compose.ui.unit.sp", "p"],
  ["LayoutDirection", "androidx.compose.ui.unit.LayoutDirection", "s"],
  ["Modifier", "androidx.compose.ui.Modifier", "s"],
  ["Alignment", "androidx.compose.ui.Alignment", "s"],
  ["Color", "androidx.compose.ui.graphics.Color", "s"],
  ["Brush", "androidx.compose.ui.graphics.Brush", "s"],
  ["FontWeight", "androidx.compose.ui.text.font.FontWeight", "s"],
  ["TextAlign", "androidx.compose.ui.text.style.TextAlign", "s"],
  ["TextOverflow", "androidx.compose.ui.text.style.TextOverflow", "s"],
  ["LocalContext", "androidx.compose.ui.platform.LocalContext", "s"],
  ["LocalLayoutDirection", "androidx.compose.ui.platform.LocalLayoutDirection", "s"],
  ["CompositionLocalProvider", "androidx.compose.runtime.CompositionLocalProvider", "s"],
  ["Composable", "androidx.compose.runtime.Composable", "s"],
  ["remember", "androidx.compose.runtime.remember", "f"],
  ["mutableStateOf", "androidx.compose.runtime.mutableStateOf", "f"],
  ["mutableStateListOf", "androidx.compose.runtime.mutableStateListOf", "f"],
  ["LaunchedEffect", "androidx.compose.runtime.LaunchedEffect", "f"],
  ["rememberCoroutineScope", "androidx.compose.runtime.rememberCoroutineScope", "f"],
  ["collectAsState", "androidx.compose.runtime.collectAsState", "ef"],
  ["Column", "androidx.compose.foundation.layout.Column", "s"],
  ["Row", "androidx.compose.foundation.layout.Row", "s"],
  ["Box", "androidx.compose.foundation.layout.Box", "s"],
  ["Spacer", "androidx.compose.foundation.layout.Spacer", "s"],
  ["Arrangement", "androidx.compose.foundation.layout.Arrangement", "s"],
  ["fillMaxSize", "androidx.compose.foundation.layout.fillMaxSize", "e"],
  ["fillMaxWidth", "androidx.compose.foundation.layout.fillMaxWidth", "e"],
  ["padding", "androidx.compose.foundation.layout.padding", "e"],
  ["size", "androidx.compose.foundation.layout.size", "e"],
  ["height", "androidx.compose.foundation.layout.height", "e"],
  ["width", "androidx.compose.foundation.layout.width", "e"],
  ["clickable", "androidx.compose.foundation.clickable", "e"],
  ["background", "androidx.compose.foundation.background", "e"],
  ["border", "androidx.compose.foundation.border", "e"],
  ["clip", "androidx.compose.ui.draw.clip", "e"],
  ["LazyColumn", "androidx.compose.foundation.lazy.LazyColumn", "s"],
  ["items", "androidx.compose.foundation.lazy.items", "f"],
  ["RoundedCornerShape", "androidx.compose.foundation.shape.RoundedCornerShape", "s"],
  ["CircleShape", "androidx.compose.foundation.shape.CircleShape", "s"],
  ["Toast", "android.widget.Toast", "s"],
  ["viewModel", "androidx.lifecycle.viewmodel.compose.viewModel", "f"],
  ["preferencesDataStore", "androidx.datastore.preferences.preferencesDataStore", "f"],
  ["stringPreferencesKey", "androidx.datastore.preferences.core.stringPreferencesKey", "f"],
  ["intPreferencesKey", "androidx.datastore.preferences.core.intPreferencesKey", "f"],
  ["doublePreferencesKey", "androidx.datastore.preferences.core.doublePreferencesKey", "f"],
  ["booleanPreferencesKey", "androidx.datastore.preferences.core.booleanPreferencesKey", "f"],
  ["edit", "androidx.datastore.preferences.core.edit", "ef"],
  ["first", "kotlinx.coroutines.flow.first", "ef"],
  ["firstOrNull", "kotlinx.coroutines.flow.firstOrNull", "ef"],
  ["asStateFlow", "kotlinx.coroutines.flow.asStateFlow", "ef"],
  ["MutableStateFlow", "kotlinx.coroutines.flow.MutableStateFlow", "s"],
  ["StateFlow", "kotlinx.coroutines.flow.StateFlow", "s"],
  ["Dispatchers", "kotlinx.coroutines.Dispatchers", "s"],
  ["launch", "kotlinx.coroutines.launch", "ef"],
  ["withContext", "kotlinx.coroutines.withContext", "f"],
  ["delay", "kotlinx.coroutines.delay", "f"]
];

const GRADLE_DEP_RULES = [
  [/androidx\.navigation\./, "androidx.navigation:navigation-compose:2.7.5"],
  [/androidx\.lifecycle\.viewmodel\.compose/, "androidx.lifecycle:lifecycle-viewmodel-compose:2.7.0"],
  [/androidx\.lifecycle\.compose/, "androidx.lifecycle:lifecycle-runtime-compose:2.7.0"],
  [/androidx\.datastore\./, "androidx.datastore:datastore-preferences:1.0.0"],
  [/\bcoil\./, "io.coil-kt:coil-compose:2.5.0"],
  [/\bokhttp3\./, "com.squareup.okhttp3:okhttp:4.12.0"],
  [/com\.google\.gson\./, "com.google.code.gson:gson:2.10.1"],
  [/\bretrofit2\./, "com.squareup.retrofit2:retrofit:2.9.0"],
  [/\bretrofit2\./, "com.squareup.retrofit2:converter-gson:2.9.0"],
  [/androidx\.work\./, "androidx.work:work-runtime-ktx:2.8.1"]
];

export function stripKotlinLiterals(src) {
  return String(src || "").replace(STRIP_RE, function (m) {
    return m.replace(/[^\n]/g, " ");
  });
}

// Real stack-based delimiter matcher with exact line reporting
export function braceBalanceCheck(src) {
  const clean = stripKotlinLiterals(src);
  const stack = [];
  const match = { "}": "{", ")": "(", "]": "[" };
  const openSet = new Set(["{", "(", "["]);
  const issues = [];
  let line = 1;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "\n") {
      line++;
      continue;
    }
    if (openSet.has(ch)) {
      stack.push({ ch: ch, line: line });
    } else if (match[ch]) {
      const top = stack.pop();
      if (!top) {
        issues.push("unexpected '" + ch + "' at line " + line);
        if (issues.length >= 4) break;
      } else if (top.ch !== match[ch]) {
        issues.push("mismatched '" + top.ch + "' (line " + top.line + ") vs '" + ch + "' (line " + line + ")");
        if (issues.length >= 4) break;
      }
    }
  }
  while (stack.length && issues.length < 4) {
    const rem = stack.pop();
    issues.push("unclosed '" + rem.ch + "' at line " + rem.line);
  }
  return { ok: issues.length === 0, issues: issues };
}

export function detectTruncationOrStub(src) {
  const s = String(src || "");
  const problems = [];
  if (/^\s*\.\.\.\s*$/m.test(s)) problems.push("contains '...' placeholder line");
  if (/\bTODO\s*\(/.test(stripKotlinLiterals(s))) problems.push("contains TODO() stub");
  if (/^```/m.test(s)) problems.push("contains stray markdown fence");
  return problems;
}

export function isDeterministicOnlyLog(log) {
  const lines = String(log || "")
    .split("\n")
    .map(function (l) { return l.trim(); })
    .filter(function (l) { return /^e:\s/.test(l); });
  if (!lines.length) return false;
  const detRe = /Unresolved reference:\s*(HorizontalDivider|Bundle|ComponentActivity|setContent|Divider|Text|Button|Card|Surface|Scaffold|Icon|default|AutoMirrored|getValue|setValue|Icons|edit|first|firstOrNull|asStateFlow|collectAsState|preferencesDataStore|stringPreferencesKey|intPreferencesKey|doublePreferencesKey|booleanPreferencesKey|dp|sp|Add|Delete|Edit|Search|Home|Settings|Check|Close|Menu|ArrowBack|Refresh|Share|Info|Person|Favorite|Star|Visibility|VisibilityOff|Inventory)\b/;
  return lines.every(function (l) { return detRe.test(l); });
}

function isSymbolUsed(body, name, kind) {
  const w = "(^|[^.\\w])" + name;
  if (kind === "s") return new RegExp(w + "\\b").test(body);
  if (kind === "f") return new RegExp(w + "\\s*[({<]").test(body);
  if (kind === "e") return new RegExp("\\." + name + "\\s*[({<]").test(body);
  if (kind === "p") return new RegExp("\\." + name + "\\b").test(body);
  return new RegExp(w + "\\s*[({<]").test(body) || new RegExp("\\." + name + "\\s*[({<]").test(body);
}

export function deterministicKotlinFix(src) {
  let s = String(src || "").replace(/\r\n/g, "\n");
  const fixes = [];

  // 0) Strip accidental markdown fences wrapping the whole file
  const strippedFence = s.replace(/^\s*```(?:kotlin|kt)?[ \t]*\n/, "").replace(/\n```\s*$/, "");
  if (strippedFence !== s) {
    s = strippedFence;
    fixes.push("stripped markdown fences");
  }

  // 0b) Ensure package header exists
  if (!/^\s*package\s+[\w.]+/m.test(s) && /\b(class|fun|object|data\s+class|@Composable)\b/.test(s)) {
    s = "package com.chad.generated\n\n" + s;
    fixes.push("+package com.chad.generated");
  }

  // 1) Wrong Compose icon package: icons.default.* -> icons.filled.*
  const beforeIcons = s;
  s = s.replace(/^(import\s+androidx\.compose\.material\.icons\.)default(\.[A-Za-z0-9_*]+)/gm, "$1filled$2");
  if (s !== beforeIcons) fixes.push("icons.default → icons.filled");

  // 1b) Replace AutoMirrored icons incompatible with Compose BOM 2023.10.01
  const beforeAuto = s;
  s = s.replace(/^import\s+androidx\.compose\.material\.icons\.automirrored\.(filled|outlined|rounded|sharp|twotone)\.(\w+)\s*$/gm, "import androidx.compose.material.icons.$1.$2");
  s = s.replace(/\bIcons\.AutoMirrored\.(Filled|Outlined|Rounded|Sharp|TwoTone)\.(\w+)\b/g, "Icons.Default.$2");
  if (s !== beforeAuto) fixes.push("AutoMirrored → Icons.Default");

  // 1c) Material2 -> Material3 for shared M3 component names
  let m2Count = 0;
  s = s.replace(/^(\s*import\s+)androidx\.compose\.material\.(\w+)(\s*)$/gm, function (full, pre, name, post) {
    if (M3_NAMES.has(name)) {
      m2Count++;
      return pre + "androidx.compose.material3." + name + post;
    }
    return full;
  });
  if (m2Count > 0) fixes.push("M2→M3 (" + m2Count + ")");

  // 1d) BOM 2023.10.01: HorizontalDivider does not exist yet -> Divider
  const beforeDiv = s;
  s = s.replace(/^(\s*import\s+)androidx\.compose\.material3\.HorizontalDivider\s*$/gm, "$1androidx.compose.material3.Divider");
  s = s.replace(/\bHorizontalDivider\s*\(/g, "Divider(");
  if (s !== beforeDiv) fixes.push("HorizontalDivider → Divider");

  // 1e) Remove hallucinated Icons.Default.<Name> / filled.default.<Name> import lines
  const beforeBadIcon = s;
  s = s.replace(/^import\s+androidx\.compose\.material\.icons\.Icons\.Default\.([A-Za-z0-9_*]+)\s*$/gm, "import androidx.compose.material.icons.filled.$1");
  s = s.replace(/^import\s+androidx\.compose\.material\.icons\.filled\.default\.([A-Za-z0-9_*]+)\s*$/gm, "import androidx.compose.material.icons.filled.$1");
  s = s.replace(/^(\s*import\s+)androidx\.compose\.material3\.VerticalDivider\s*$/gm, "$1androidx.compose.material3.Divider");
  s = s.replace(/\bVerticalDivider\s*\(/g, "Divider(");
  if (s !== beforeBadIcon) fixes.push("fixed Icons.Default/VerticalDivider");

  // 2) Remove invalid function-wildcard imports like .edit.* or .first.*
  const beforeWild = s;
  s = s.replace(/^import\s+(?:androidx\.datastore\.preferences\.core\.edit|kotlinx\.coroutines\.flow\.(?:first|firstOrNull|asStateFlow|collect|map))\.\*\s*\n?/gm, "");
  if (s !== beforeWild) fixes.push("removed invalid function.* imports");

  // 3) Bare package imports that fail Kotlin compilation
  const beforePkg = s;
  s = s.replace(/^import\s+(android\.(?:content|os|view|widget|app|net|graphics|util)|org\.json)\s*$/gm, "import $1.*");
  if (s !== beforePkg) fixes.push("bare package → .*");

  // 4) Remove exact duplicate import lines while keeping order
  const lines0 = s.split("\n");
  const seenImp = new Set();
  let deduped = 0;
  const lines1 = lines0.filter(function (l) {
    const m = /^\s*import\s+([\w.*]+(?:\s+as\s+\w+)?)\s*$/.exec(l);
    if (!m) return true;
    const key = m[1].replace(/\s+/g, " ");
    if (seenImp.has(key)) {
      deduped++;
      return false;
    }
    seenImp.add(key);
    return true;
  });
  if (deduped > 0) {
    s = lines1.join("\n");
    fixes.push("deduped " + deduped + " imports");
  }

  function hasImport(imp) {
    const re = new RegExp("^\\s*import\\s+" + imp.replace(/\./g, "\\.") + "\\s*$", "m");
    if (re.test(s)) return true;
    const pkg = imp.slice(0, imp.lastIndexOf("."));
    const wildRe = new RegExp("^\\s*import\\s+" + pkg.replace(/\./g, "\\.") + "\\.\\*\\s*$", "m");
    return wildRe.test(s);
  }

  function ensureImport(imp) {
    if (hasImport(imp)) return false;
    const lines = s.split("\n");
    let lastImp = -1;
    let pkgIdx = -1;
    lines.forEach(function (l, i) {
      if (/^\s*import\s+/.test(l)) lastImp = i;
      if (/^\s*package\s+/.test(l)) pkgIdx = i;
    });
    if (lastImp >= 0) lines.splice(lastImp + 1, 0, "import " + imp);
    else if (pkgIdx >= 0) lines.splice(pkgIdx + 1, 0, "", "import " + imp);
    else lines.unshift("import " + imp);
    s = lines.join("\n");
    fixes.push("+" + imp);
    return true;
  }

  const body = stripKotlinLiterals(s).replace(/^\s*(import|package)\s+.*$/gm, "");
  const declared = new Set();
  const declRe = /\b(?:class|object|interface|fun|val|var|typealias)\s+(?:<[^>]*>\s*)?(?:[\w.]+\.)?(\w+)/g;
  let dm;
  while ((dm = declRe.exec(body)) !== null) declared.add(dm[1]);

  // 5) Missing DataStore, Flow, Compose, Delegate imports
  AUTO_IMPORTS.forEach(function (rule) {
    const name = rule[0];
    const path = rule[1];
    const kind = rule[2];
    if (name === "edit" && !/datastore|dataStore|Preferences/.test(s)) return;
    if (/^[A-Z]/.test(name) && declared.has(name)) return;
    if (!isSymbolUsed(body, name, kind)) return;
    ensureImport(path);
  });

  if (/\b(?:val|var)\s+\w+(?:\s*:[^=\n]+?)?\s+by\s+(?!lazy\b)/.test(body)) {
    ensureImport("androidx.compose.runtime.getValue");
  }
  if (/\bvar\s+\w+(?:\s*:[^=\n]+?)?\s+by\s+(?!lazy\b)/.test(body)) {
    ensureImport("androidx.compose.runtime.setValue");
  }

  // 6) Compose Icons.Default.<Name> -> Icons + icons.filled.<Name>
  if (/\bIcons\.(Default|Filled|Outlined|Rounded|Sharp|TwoTone)\.([A-Z]\w*)/.test(body)) {
    ensureImport("androidx.compose.material.icons.Icons");
    const mAll = body.match(/\bIcons\.(Default|Filled|Outlined|Rounded|Sharp|TwoTone)\.([A-Z]\w*)/g) || [];
    const seen = new Set();
    mAll.forEach(function (tok) {
      const parts = tok.split(".");
      const style = parts[1] === "Default" ? "filled" : parts[1].toLowerCase();
      const name = parts[2];
      const key = style + "." + name;
      if (!seen.has(key)) {
        seen.add(key);
        ensureImport("androidx.compose.material.icons." + key);
      }
    });
  }

  // 7) Experimental Material3 OptIn
  if (/(^|[^.\w])(TopAppBar|CenterAlignedTopAppBar|MediumTopAppBar|LargeTopAppBar|ModalBottomSheet|ExposedDropdownMenuBox|SearchBar|DatePicker|TimePicker|FilterChip|AssistChip|SuggestionChip|InputChip|BottomSheetScaffold)\s*[({<]/.test(body) && !/ExperimentalMaterial3Api/.test(s)) {
    s = "@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)\n" + s;
    fixes.push("+OptIn(ExperimentalMaterial3Api)");
  }

  if (/(^|[^\w])(combinedClickable|HorizontalPager|VerticalPager)\s*[({<]/.test(body) && !/ExperimentalFoundationApi/.test(s)) {
    s = "@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)\n" + s;
    fixes.push("+OptIn(ExperimentalFoundationApi)");
  }
  return { content: s, fixes: fixes };
}

// Automatically sync missing dependencies in app/build.gradle.kts from Kotlin imports
export function syncGradleDeps(gradleContent, ktFiles) {
  let g = String(gradleContent || "");
  if (!/dependencies\s*\{/.test(g)) return { content: g, added: [] };
  const needed = [];
  let needIconsCore = false;
  let needIconsExt = false;

  (ktFiles || []).forEach(function (f) {
    const content = String((f && f.content) || "");
    content.split("\n").forEach(function (l) {
      const m = /^\s*import\s+([\w.]+)/.exec(l);
      if (!m) return;
      const imp = m[1];
      GRADLE_DEP_RULES.forEach(function (r) {
        if (r[0].test(imp) && needed.indexOf(r[1]) < 0) needed.push(r[1]);
      });
      const im = /^androidx\.compose\.material\.icons\.(filled|outlined|rounded|sharp|twotone)\.(\w+)$/.exec(imp);
      if (im) {
        needIconsCore = true;
        if (im[1] !== "filled" || !CORE_ICONS.has(im[2])) needIconsExt = true;
      }
      if (/^androidx\.compose\.material\.icons\.Icons$/.test(imp)) needIconsCore = true;
    });
  });

  if (needIconsCore) needed.push("androidx.compose.material:material-icons-core");
  if (needIconsExt) needed.push("androidx.compose.material:material-icons-extended");

  const missing = needed.filter(function (coord) {
    const ga = coord.split(":").slice(0, 2).join(":");
    return g.indexOf(ga) < 0;
  });
  if (!missing.length) return { content: g, added: [] };

  const dm = /dependencies\s*\{/.exec(g);
  const at = dm.index + dm[0].length;
  const lines = missing.map(function (c) { return '    implementation("' + c + '")'; }).join("\n");
  g = g.slice(0, at) + "\n" + lines + g.slice(at);
  return { content: g, added: missing };
}

// Auto-enrich AndroidManifest.xml with missing permissions required by Kotlin sources
export function enrichAndroidManifest(xmlContent, ktFiles) {
  let xml = String(xmlContent || "");
  if (xml.indexOf("<application") < 0) return { content: xml, added: [] };
  const allKt = (ktFiles || []).map(function (f) { return String((f && f.content) || ""); }).join("\n");
  const rules = [
    [/TYPE_APPLICATION_OVERLAY|canDrawOverlays|SYSTEM_ALERT_WINDOW/, "android.permission.SYSTEM_ALERT_WINDOW"],
    [/startForeground(Service)?\s*\(/, "android.permission.FOREGROUND_SERVICE"],
    [/\b(HttpURLConnection|OkHttpClient|java\.net\.URL|retrofit2)\b/, "android.permission.INTERNET"],
    [/\bNotificationChannel\b/, "android.permission.POST_NOTIFICATIONS"],
    [/\bVibrator\b/, "android.permission.VIBRATE"]
  ];
  const added = [];
  const lines = [];
  rules.forEach(function (r) {
    if (r[0].test(allKt) && xml.indexOf(r[1]) < 0 && lines.indexOf(r[1]) < 0) {
      lines.push(r[1]);
      added.push(r[1].split(".").pop());
    }
  });
  if (lines.length) {
    const ins = lines.map(function (p) { return '    <uses-permission android:name="' + p + '" />'; }).join("\n") + "\n";
    xml = xml.replace("<application", ins + "    <application");
  }
  return { content: xml, added: added };
}
