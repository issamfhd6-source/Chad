// دعم مشاريع Flutter المرفوعة: قراءة وتعديل ملفات Dart ثم بناء APK عبر GitHub Actions
import { chatFailover } from "./providers.js";

export const FLUTTER_PROMPT = [
  "You are modifying an EXISTING Flutter (Dart) Android app given as CURRENT PROJECT.",
  "Keep its architecture, state management, package name, folder structure, naming style and dependencies.",
  "Output ONLY files you change or add, each with its COMPLETE new content (no TODO, no placeholders, no '...').",
  "Allowed paths: lib/**/*.dart, pubspec.yaml (only to add a dependency or asset entry), assets/**/*.json, android/app/src/main/AndroidManifest.xml, android/app/build.gradle(.kts).",
  "Never change Flutter/Dart SDK constraints, Gradle or Kotlin versions, or existing dependency versions.",
  "Write every import explicitly and keep null-safety correct. Use only packages already in pubspec.yaml unless the user asks for a new one.",
  "If the user asks to explain the project, explain it in Arabic (structure, screens, data flow) before any files.",
  "Format EXACTLY for every file:\n=== FILE: path/to/file ===\n<raw file content, no markdown fences>\n=== END ===",
  "Write one short Arabic line before the files and 2-3 short Arabic notes after them."
].join(" ");

const ALLOWED = /^(lib\/.+\.dart|pubspec\.yaml|assets\/.+\.(json|txt|csv|md)|android\/app\/src\/main\/AndroidManifest\.xml|android\/app\/build\.gradle(\.kts)?)$/;

export const FLUTTER_WF = [
  "name: Build Flutter APK",
  "on:",
  "  push:",
  "  workflow_dispatch:",
  "permissions:",
  "  contents: read",
  "  id-token: write",
  "jobs:",
  "  build:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - uses: actions/checkout@v4",
  "      - uses: actions/setup-java@v4",
  "        with:",
  "          distribution: temurin",
  "          java-version: \"17\"",
  "      - uses: subosito/flutter-action@v2",
  "        with:",
  "          channel: stable",
  "          cache: true",
  "      - run: flutter pub get",
  "      - run: flutter build apk --debug",
  "      - name: Sign with the stable CHAD key",
  "        continue-on-error: true",
  "        run: |",
  "          APK=build/app/outputs/flutter-apk/app-debug.apk",
  "          BT=$(ls $ANDROID_HOME/build-tools | sort -V | tail -n 1)",
  "          TOKEN=$(curl -sf -H \"Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN\" \"$ACTIONS_ID_TOKEN_REQUEST_URL&audience=chad-brain\" | jq -r .value)",
  "          curl -sf -H \"Authorization: Bearer $TOKEN\" https://chad-brain.issamfhd6.workers.dev/api/keystore -o ks.json",
  "          jq -r .keystore ks.json | base64 -d > ks.p12",
  "          jq -r .pass ks.json > pass.txt",
  "          \"$ANDROID_HOME/build-tools/$BT/apksigner\" sign --ks ks.p12 --ks-pass file:pass.txt --ks-key-alias chad --out signed.apk \"$APK\"",
  "          mv -f signed.apk \"$APK\"",
  "          rm -f ks.json ks.p12 pass.txt",
  "      - uses: actions/upload-artifact@v4",
  "        with:",
  "          name: app-debug",
  "          path: build/app/outputs/flutter-apk/app-debug.apk",
  ""
].join("\n");

export function isFlutterProject(ex) {
  if (!Array.isArray(ex)) return false;
  return ex.some(function (f) {
    return f && String(f.path || "") === "pubspec.yaml" && /(^|\n)\s*flutter\s*:/.test(String(f.content || ""));
  });
}

function strip(s) {
  return String(s).replace(/'''[\s\S]*?'''|"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, " ");
}

function balanceIssues(path, content) {
  const clean = strip(content);
  const out = [];
  [["{", "}"], ["(", ")"], ["[", "]"]].forEach(function (q) {
    const a = clean.split(q[0]).length - 1;
    const b = clean.split(q[1]).length - 1;
    if (a !== b) out.push(path + ": عدد الأقواس " + q[0] + q[1] + " غير متوازن (" + a + " مقابل " + b + ")");
  });
  return out;
}

function splitBlocks(text) {
  const hdr = /^[ \t]*={2,}\s*FILE:\s*(.+?)\s*={2,}[ \t]*$/gm;
  const marks = [];
  let m;
  while ((m = hdr.exec(text)) !== null) marks.push({ path: m[1], start: m.index, bodyStart: m.index + m[0].length });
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
    const p = String(marks[i].path).trim().replace(/[`'"*]/g, "").replace(/^\.?\/+/, "");
    if (p && p.indexOf("..") < 0 && files.length < 25) files.push({ path: p, content: body.slice(0, 80000) });
  }
  const before = marks.length ? text.slice(0, marks[0].start) : text;
  return { files: files, notes: (before.trim() + "\n" + after.trim()).trim() };
}

function pubspecOk(old, nw) {
  if (/\t/.test(nw)) return false;
  if (!/^name\s*:/m.test(nw) || !/(^|\n)dependencies\s*:/.test(nw) || !/(^|\n)\s*flutter\s*:/.test(nw)) return false;
  const oldName = (/^name\s*:\s*(\S+)/m.exec(old) || [])[1];
  const newName = (/^name\s*:\s*(\S+)/m.exec(nw) || [])[1];
  return !oldName || oldName === newName;
}

export async function buildFlutterPackage(env, text, nameIn, prompt, existing) {
  const raw = String(text || "");
  const parsed = splitBlocks(raw);
  const ex = Array.isArray(existing) ? existing : [];
  if (!parsed.files.length) return { name: "flutter-app", files: [], summary: raw };
  const map = new Map();
  ex.forEach(function (f) {
    if (f && typeof f.path === "string") map.set(f.path, { path: f.path, content: String(f.content || "") });
  });
  const changed = [];
  const rejected = [];
  parsed.files.forEach(function (f) {
    if (!ALLOWED.test(f.path)) { rejected.push(f.path); return; }
    if (f.path === "pubspec.yaml") {
      const old = map.get("pubspec.yaml");
      if (old && !pubspecOk(old.content, f.content)) { rejected.push(f.path + " (تعديل غير آمن)"); return; }
    }
    map.set(f.path, { path: f.path, content: f.content });
    changed.push(f.path);
  });
  let issues = [];
  changed.forEach(function (p) {
    if (/\.dart$/.test(p)) issues = issues.concat(balanceIssues(p, map.get(p).content));
  });
  let repairs = 0;
  if (issues.length) {
    try {
      let ctx = "PROBLEMS TO FIX:\n- " + issues.slice(0, 6).join("\n- ") + "\n\nCURRENT FILES:\n";
      let total = 0;
      changed.forEach(function (p) {
        if (!/\.dart$/.test(p) || total > 22000) return;
        const c = map.get(p).content;
        total += c.length;
        ctx += "=== FILE: " + p + " ===\n" + c + "\n=== END ===\n";
      });
      const r = await chatFailover(env, [
        { role: "system", content: FLUTTER_PROMPT + " You are now FIXING the Dart files below so they compile. Output only the files you changed, complete." },
        { role: "user", content: ctx }
      ], { role: "code" });
      const fixed = splitBlocks(r.content).files.filter(function (f) { return changed.indexOf(f.path) >= 0 && /\.dart$/.test(f.path); });
      fixed.forEach(function (f) {
        if (balanceIssues(f.path, f.content).length === 0) map.set(f.path, { path: f.path, content: f.content });
      });
      issues = [];
      changed.forEach(function (p) {
        if (/\.dart$/.test(p)) issues = issues.concat(balanceIssues(p, map.get(p).content));
      });
      repairs++;
    } catch (e) {}
  }
  const hasWf = Array.from(map.keys()).some(function (p) { return p.indexOf(".github/workflows/") === 0; });
  if (!hasWf) map.set(".github/workflows/build.yml", { path: ".github/workflows/build.yml", content: FLUTTER_WF });
  const files = Array.from(map.values());
  const notes = parsed.notes ? parsed.notes + "\n\n" : "";
  let q = "";
  if (repairs) q += "\n🤖 أُجريت مراجعة بالذكاء الصنعي لإصلاح أقواس غير متوازنة.";
  if (rejected.length) q += "\n🚫 تجاهلتُ ملفات خارج المسموح: " + rejected.join("، ");
  if (issues.length) q += "\n⚠️ ملاحظات متبقية:\n- " + issues.slice(0, 3).join("\n- ");
  const summary = notes + "✏️ الملفات المعدّلة أو الجديدة (" + changed.length + "):\n" + changed.map(function (p) { return "- " + p; }).join("\n") + q +
    "\n\nمشروع Flutter كاملاً (" + files.length + " ملف) جاهز: «حفظ المشروع ZIP» أو «🚀 ابنِ على GitHub» (يُبنى بـ flutter build apk).";
  return { name: "flutter-app", files: files, summary: summary };
}
