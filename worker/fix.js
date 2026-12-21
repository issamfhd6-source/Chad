import { chatFailover } from "./providers.js";

const SYS =
  "You fix Android (Kotlin, Jetpack Compose, Gradle) build errors. You receive an error log and the current content of the files involved. " +
  "Return ONLY the corrected files, each with its COMPLETE new content, in this exact format:\n=== FILE: path ===\n<full file content, no markdown fences>\n=== END ===\n" +
  "Rules: change as little as possible; fix the root cause of the FIRST error; max 3 files; only files under app/; never change Kotlin, Compose, AGP or Gradle versions; keep package names. " +
  "Write one short Arabic line explaining the fix BEFORE the first file.";

function okPath(p) {
  return /^app\/[A-Za-z0-9_.\/-]+\.(kt|xml|kts|pro)$/.test(p) && p.indexOf("..") < 0 && p.length < 140;
}

function parse(text) {
  const re = /^[ \t]*={2,}\s*FILE:\s*(.+?)\s*={2,}[ \t]*$/gm;
  const marks = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    marks.push({ path: m[1].replace(/[`'"*]/g, "").trim(), start: m.index, bodyStart: m.index + m[0].length });
  }
  const files = [];
  for (let i = 0; i < marks.length; i++) {
    const end = i + 1 < marks.length ? marks[i + 1].start : text.length;
    let body = text.slice(marks[i].bodyStart, end);
    const e = body.search(/^[ \t]*={2,}\s*END\s*={2,}[ \t]*$/m);
    if (e >= 0) body = body.slice(0, e);
    body = body.replace(/^\s*```[A-Za-z]*\r?\n/, "").replace(/\r?\n```\s*$/, "");
    body = body.replace(/^\r?\n/, "").replace(/\s+$/, "") + "\n";
    if (okPath(marks[i].path) && body.length > 20) files.push({ path: marks[i].path, content: body });
  }
  const note = marks.length ? text.slice(0, marks[0].start).trim() : "";
  return { files: files.slice(0, 3), note: note };
}

export async function handleFix(body, env) {
  const log = String(body.log || "").slice(-7000);
  const files = Array.isArray(body.files) ? body.files.slice(0, 4) : [];
  if (!log || !files.length) return { success: false, error: "log و files مطلوبان" };
  let ctx = "BUILD ERROR LOG:\n" + log + "\n\nCURRENT FILES:\n";
  let total = 0;
  for (const f of files) {
    const c = String(f.content || "").slice(0, 14000);
    total += c.length;
    if (total > 40000) break;
    ctx += "=== FILE: " + f.path + " ===\n" + c + "\n=== END ===\n";
  }
  try {
    const r = await chatFailover(env, [
      { role: "system", content: SYS },
      { role: "user", content: ctx }
    ]);
    const p = parse(r.content);
    if (!p.files.length) return { success: false, error: "لم يُنتج الوكيل ملفات صالحة", provider: r.provider };
    return { success: true, provider: r.provider, explanation: p.note.slice(0, 200), files: p.files, notice: r.notice || "" };
  } catch (e) {
    return { success: false, error: e.message };
  }
}
