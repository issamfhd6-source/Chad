// Deterministic zero-token Kotlin auto-fixes for CHAD A.V.S
export function deterministicKotlinFix(src) {
  let s = String(src || "");
  const fixes = [];

  // 1) Wrong Compose icon package: icons.default.* -> icons.filled.*
  const beforeIcons = s;
  s = s.replace(/^(import\s+androidx\.compose\.material\.icons\.)default(\.[A-Za-z0-9_*]+)/gm, "$1filled$2");
  if (s !== beforeIcons) fixes.push("icons.default → icons.filled");

  // 1b) Remove invalid function-wildcard imports like .edit.* or .first.*
  const beforeWild = s;
  s = s.replace(/^import\s+(?:androidx\.datastore\.preferences\.core\.edit|kotlinx\.coroutines\.flow\.first(?:OrNull)?)\.\*\s*\n?/gm, "");
  if (s !== beforeWild) fixes.push("removed invalid .edit.*/.first.*");

  // 2) Bare package imports that fail Kotlin compilation
  const beforePkg = s;
  s = s.replace(/^import\s+(android\.(?:content|os|view|widget|app|net|graphics|util)|org\.json)\s*$/gm, "import $1.*");
  if (s !== beforePkg) fixes.push("bare package → .*");

  // Helper to inject missing import lines safely right after package or last import
  function ensureImport(imp) {
    const re = new RegExp("^\\s*import\\s+" + imp.replace(/\./g, "\\.") + "\\s*$", "m");
    if (re.test(s)) return false;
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

  // 3) DataStore & Flow extensions
  if (/\.edit\s*[({]/.test(s) && /datastore|dataStore|Preferences/.test(s)) {
    ensureImport("androidx.datastore.preferences.core.edit");
  }
  if (/\.first\s*\(/.test(s)) {
    ensureImport("kotlinx.coroutines.flow.first");
  }
  if (/\.firstOrNull\s*\(/.test(s)) {
    ensureImport("kotlinx.coroutines.flow.firstOrNull");
  }
  if (/\.asStateFlow\s*\(/.test(s)) {
    ensureImport("kotlinx.coroutines.flow.asStateFlow");
  }
  if (/\bIcons\.Default\.([A-Z]\w*)/.test(s)) {
    ensureImport("androidx.compose.material.icons.Icons");
    const mAll = s.match(/\bIcons\.Default\.([A-Z]\w*)/g) || [];
    const seen = new Set();
    mAll.forEach(function (tok) {
      const name = tok.split(".").pop();
      if (!seen.has(name)) {
        seen.add(name);
        ensureImport("androidx.compose.material.icons.filled." + name);
      }
    });
  }

  return { content: s, fixes: fixes };
}
