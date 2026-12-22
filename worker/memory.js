const SKIP = /^(\.github\/|settings\.gradle|build\.gradle\.kts|gradle\.properties|\.gitignore)/;

export function projectContext(project) {
  if (!Array.isArray(project) || !project.length) return "";
  const list = project.filter(function (f) { return f && typeof f.path === "string"; });
  if (!list.length) return "";
  let out =
    "CURRENT PROJECT (the user is iterating on this project). Use it as context. " +
    "If you output files, output ONLY changed or new files using the same === FILE: path === format, never repeat unchanged files.\n" +
    "Files: " + list.map(function (f) { return f.path; }).join(", ") + "\n";
  let total = 0;
  for (const f of list) {
    if (SKIP.test(f.path)) continue;
    const c = String(f.content || "").slice(0, 4000);
    if (total + c.length > 9000) break;
    total += c.length;
    out += "=== FILE: " + f.path + " ===\n" + c + "\n=== END ===\n";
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
  return Array.from(map.values()).slice(0, 40);
}
