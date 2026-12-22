const SKIP = /^(\.github\/|settings\.gradle|build\.gradle\.kts|build\.gradle$|gradle\.properties|\.gitignore)/;

export function projectContext(project, prompt) {
  if (!Array.isArray(project) || !project.length) return "";
  const list = project.filter(function (f) { return f && typeof f.path === "string"; });
  if (!list.length) return "";
  const q = String(prompt || "").toLowerCase();
  const score = function (f) {
    const p = f.path.toLowerCase();
    const base = p.split("/").pop().replace(/\.[^.]+$/, "");
    let s = 0;
    if (base.length > 2 && q.indexOf(base) >= 0) s += 100;
    if (/androidmanifest\.xml$/.test(p)) s += 40;
    if (/mainactivity/.test(p)) s += 30;
    if (/app\/build\.gradle/.test(p)) s += 20;
    if (/\.(kt|java)$/.test(p)) s += 10;
    return s - Math.min(String(f.content || "").length, 20000) / 5000;
  };
  const sorted = list.slice().sort(function (a, b) { return score(b) - score(a); });
  let out =
    "CURRENT PROJECT (the user is working on this project). Use it as context. " +
    "Keep the project's existing package names, folder structure and build setup. " +
    "If you output files, output ONLY changed or new files with COMPLETE content in the same === FILE: path === format, never repeat unchanged files.\n" +
    "Files (" + list.length + "): " + list.slice(0, 200).map(function (f) { return f.path; }).join(", ") + "\n";
  let total = 0;
  for (const f of sorted) {
    if (SKIP.test(f.path)) continue;
    const full = String(f.content || "");
    const c = full.slice(0, 7000);
    if (total + c.length > 30000) continue;
    total += c.length;
    out += "=== FILE: " + f.path + " ===\n" + c + (full.length > c.length ? "\n[... truncated]" : "") + "\n=== END ===\n";
  }
  return out;
}

export function mergeFiles(oldFiles, newFiles) {
  const map = new Map();
  (oldFiles || []).forEach(function (f) {
    if (f && typeof f.path === "string") map.set(f.path, { path: f.path, content: String(f.content || "") });
  });
  (newFiles || []).forEach(function (f) {
    if (f && typeof f.path === "string") map.set(f.path, f);
  });
  return Array.from(map.values()).slice(0, 400);
}
