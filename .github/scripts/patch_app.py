# يعدّل ملفات التطبيق الموجودة (آمن ومتكرر): رفع الملفات الثنائية مع النشر، ودمج زري البناء والتحديث
import re
import sys

BASE = "app/src/main/java/com/chad/app/"


def read(p):
    return open(p, encoding="utf-8").read()


def write(p, s):
    open(p, "w", encoding="utf-8").write(s)


def patch_export():
    p = BASE + "PackageExport.kt"
    s = read(p)
    if "ccZipBinaries" in s:
        print("PackageExport: already patched")
        return
    a = 'val body = JSONObject().put("name", "chad-app").put("files", JSONArray(filesJson))'
    assert a in s, "ccPublish body anchor not found in PackageExport.kt (run setup-android-15 first)"
    s = s.replace(a, a + '\n                      val bin = ccZipBinaries(ctx)\n                      if (bin.length() > 0) body.put("binary", bin)', 1)
    write(p, s)
    print("PackageExport: patched (binary assets are sent with the project)")


def patch_maint():
    p = BASE + "Maintenance.kt"
    s = read(p)
    done = []
    if "ccSelfUpdateFlow" not in s:
        a = 'run("البحث عن نسخة موقّعة") { ccSelfUpdate(ctx) }'
        if a in s:
            s = s.replace(a, 'run("تحديث CHAD") { ccSelfUpdateFlow(ctx) { p -> out = p } }', 1)
            done.append("update button now builds then installs")
        else:
            print("SKIP maintenance update button (anchor not found)")
        s = s.replace("⬆️ تحديث CHAD (نسخة موقّعة)", "⬆️ تحديث CHAD (بناء + تثبيت)")
    s2, n = re.subn(r'\n\s*"🏗️ بناء التطبيق" to "build",', "", s, count=1)
    if n:
        s = s2
        done.append("separate build button removed")
    a = 'sb.append(if (ok) "🟢 " else "🟠 ").append(p.optString("id"))'
    if a in s:
        s = s.replace(a, 'val paid = p.optString("kind") == "paid" || p.optString("kind") == "auth"\n                      sb.append(if (ok) "🟢 " else if (paid) "💳 " else "🟠 ").append(p.optString("id"))', 1)
        done.append("subscription state shown with a card icon")
    old_note = re.search(r"• تحديث التطبيق نفسه:[^\n]*\n", s)
    if old_note:
        s = s.replace(old_note.group(0), "• تحديث التطبيق نفسه: زر «⬆️ تحديث CHAD» يبني نسخة جديدة إن لزم، ينتظر التوقيع، ثم ينزّل ويثبّت تلقائياً (يعمل مع النسخة الموقّعة CHAD-signed).\n", 1)
        done.append("notes updated")
    extra = "• عند انتهاء حصة مزوّد أو طلبه اشتراكاً مدفوعاً: يُحوَّل الطلب تلقائياً إلى مزوّد آخر مع إشعار في المحادثة. «فحص الحالة» يعرض 💳 للمزوّد الذي يتطلب اشتراكاً.\n• «🩺 طبيب Gemini» صار يفحص كل المزودين ويحدّث قوائم الموديلات تلقائياً (ويعمل أسبوعياً).\n"
    marker = "• التوقيع الثابت:"
    if "عند انتهاء حصة مزوّد" not in s and marker in s:
        s = s.replace(marker, extra + marker, 1)
        done.append("subscription notes added")
    write(p, s)
    print("Maintenance:", "; ".join(done) if done else "nothing to change")


if __name__ == "__main__":
    patch_export()
    patch_maint()
