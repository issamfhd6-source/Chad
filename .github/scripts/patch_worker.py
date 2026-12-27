# يعدّل entry.js و maint.js (آمن ومتكرر): مسار cfprobe، حالة التحديث الذاتي، وربط طبيب المزودين
import sys

def patch_entry(path):
    s = open(path, encoding="utf-8").read()
    if "handleCfProbe" in s:
        print("entry: cfprobe already present")
    else:
        a = 'import base from "./index.js";'
        assert a in s, "import anchor not found in entry.js"
        s = s.replace(a, a + '\nimport { handleCfProbe } from "./cfprobe.js";', 1)
        b = 'if (u.pathname === "/api/providers") {'
        assert b in s, "providers route anchor not found in entry.js"
        route = ('if (u.pathname === "/api/cfprobe" && req.method === "POST") {\n'
                 '  let cb = {};\n'
                 '  try { cb = await req.json(); } catch (e) {}\n'
                 '  return (typeof streamJson === "function") ? streamJson(ctx, function () { return handleCfProbe(cb, env); }) : J(await handleCfProbe(cb, env), 200);\n'
                 '}\n')
        s = s.replace(b, route + b, 1)
        open(path, "w", encoding="utf-8").write(s)
        print("entry: cfprobe added")

def patch_maint(path):
    s = open(path, encoding="utf-8").read()
    changed = False
    if 'doctor: "doctor.yml"' not in s:
        assert 'doctor: "setup-android-23.yml",' in s, "doctor flow line not found in maint.js"
        s = s.replace('doctor: "setup-android-23.yml",', 'doctor: "doctor.yml",', 1)
        changed = True
    if '"selfstatus"' not in s:
        a = 'const exp = meR.headers.get("github-authentication-token-expiration");'
        assert a in s, "status anchor not found in maint.js"
        block = '''if (action === "selfstatus") {
        const one = async function (file) {
          try {
            const rr = await fetch(GH + "/repos/" + login + "/" + repo + "/actions/workflows/" + file + "/runs?per_page=1", { headers: hdr(env) });
            if (!rr.ok) return null;
            const jj = await rr.json();
            const x = (jj.workflow_runs || [])[0];
            return x ? { status: x.status, conclusion: x.conclusion, at: x.created_at, url: x.html_url } : null;
          } catch (e) {
            return null;
          }
        };
        let art = null;
        try {
          const ar = await fetch(GH + "/repos/" + login + "/" + repo + "/actions/artifacts?name=CHAD-signed&per_page=3", { headers: hdr(env) });
          if (ar.ok) {
            const aj = await ar.json();
            const y = (aj.artifacts || []).filter(function (q) { return !q.expired; })[0];
            if (y) art = { id: y.id, at: y.created_at, size: y.size_in_bytes };
          }
        } catch (e) {}
        return { success: true, build: await one("android-build.yml"), sign: await one("sign-chad.yml"), artifact: art, now: new Date().toISOString() };
      }

      '''
        s = s.replace(a, block + a, 1)
        changed = True
    if changed:
        open(path, "w", encoding="utf-8").write(s)
        print("maint: patched")
    else:
        print("maint: already patched")

if __name__ == "__main__":
    patch_entry(sys.argv[1])
    if len(sys.argv) > 2:
        patch_maint(sys.argv[2])
