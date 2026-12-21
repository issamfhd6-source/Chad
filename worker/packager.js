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

function scaffold(name) {
  const wf = [
    "name: Build APK",
    "on:",
    "  push:",
    "  workflow_dispatch:",
    "jobs:",
    "  build:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "      - uses: actions/setup-java@v4",
    "        with:",
    "          distribution: temurin",
    "          java-version: \"17\"",
    "      - uses: android-actions/setup-android@v3",
    "        with:",
    "          packages: \"platform-tools\"",
    "      - name: Install SDK",
    "        run: |",
    "          yes | sdkmanager --licenses > /dev/null || true",
    "          sdkmanager \"platforms;android-34\" \"build-tools;34.0.0\"",
    "      - uses: gradle/actions/setup-gradle@v4",
    "        with:",
    "          gradle-version: \"8.2\"",
    "      - run: gradle assembleDebug --no-daemon --stacktrace",
    "      - uses: actions/upload-artifact@v4",
    "        with:",
    "          name: app-debug",
    "          path: app/build/outputs/apk/debug/*.apk",
    ""
  ].join("\n");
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
