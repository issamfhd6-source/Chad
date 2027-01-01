// Dynamic versions & expandable Kotlin/Gradle library table stored in CHAD_KV
const KV_KEY = "versions_table_v1";

export const DEFAULT_VERSIONS = {
  kotlin: "1.9.22",
  agp: "8.2.2",
  compileSdk: "34",
  targetSdk: "34",
  minSdk: "26",
  composeBom: "2023.10.01",
  composeCompiler: "1.5.8",
  activityCompose: "1.8.2",
  coreKtx: "1.12.0",
  lifecycleRuntime: "2.7.0",
  coroutines: "1.7.3",
  datastore: "1.0.0"
};

function hasKv(env) {
  return !!(env && env.CHAD_KV && typeof env.CHAD_KV.get === "function" && typeof env.CHAD_KV.put === "function");
}

function cleanKey(k) {
  return String(k || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 48);
}

function cleanVer(v) {
  return String(v || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 32);
}

export async function getVersions(env) {
  let saved = {};
  if (hasKv(env)) {
    try {
      const raw = await env.CHAD_KV.get(KV_KEY);
      if (raw) saved = JSON.parse(raw) || {};
    } catch (e) {}
  }
  const merged = Object.assign({}, DEFAULT_VERSIONS, saved.versions || {});
  const extras = Array.isArray(saved.extras) ? saved.extras : [];
  return { versions: merged, extras: extras, updatedAt: saved.updatedAt || "" };
}

async function fetchLatestMaven(group, artifact) {
  const path = group.replace(/\./g, "/") + "/" + artifact + "/maven-metadata.xml";
  const urls = [
    "https://dl.google.com/dl/android/maven2/" + path,
    "https://repo1.maven.org/maven2/" + path
  ];
  for (const url of urls) {
    try {
      const r = await fetch(url, { method: "GET" });
      if (!r.ok) continue;
      const xml = await r.text();
      const rel = /<release>([^<]+)<\/release>/.exec(xml);
      const lat = /<latest>([^<]+)<\/latest>/.exec(xml);
      const v = (rel && rel[1]) || (lat && lat[1]) || "";
      if (v) return v.trim();
    } catch (e) {}
  }
  return "";
}

export async function handleVersions(body, env) {
  const action = String((body && body.action) || "get").toLowerCase();

  if (action === "get") {
    const data = await getVersions(env);
    return { success: true, action: "get", versions: data.versions, extras: data.extras, updatedAt: data.updatedAt, persistent: hasKv(env) };
  }

  if (action === "check") {
    const data = await getVersions(env);
    const probes = [
      { key: "composeBom", group: "androidx.compose", artifact: "compose-bom" },
      { key: "activityCompose", group: "androidx.activity", artifact: "activity-compose" },
      { key: "coreKtx", group: "androidx.core", artifact: "core-ktx" },
      { key: "datastore", group: "androidx.datastore", artifact: "datastore-preferences" },
      { key: "coroutines", group: "org.jetbrains.kotlinx", artifact: "kotlinx-coroutines-android" }
    ];
    const updates = [];
    for (const p of probes) {
      const latest = await fetchLatestMaven(p.group, p.artifact);
      if (latest && latest !== data.versions[p.key]) {
        updates.push({ key: p.key, current: data.versions[p.key], latest: latest });
      }
    }
    return { success: true, action: "check", versions: data.versions, extras: data.extras, updates: updates };
  }

  if (!hasKv(env)) {
    return { success: false, status: 500, error: "اربط CHAD_KV أولاً لحفظ تغييرات الإصدارات والمكتبات." };
  }

  if (action === "set") {
    const key = cleanKey(body && body.key);
    const val = cleanVer(body && body.value);
    if (!key || !val) return { success: false, status: 400, error: "أدخل اسم المكتبة والإصدار بشكل صحيح." };
    const data = await getVersions(env);
    data.versions[key] = val;
    const payload = { versions: data.versions, extras: data.extras, updatedAt: new Date().toISOString() };
    await env.CHAD_KV.put(KV_KEY, JSON.stringify(payload));
    return { success: true, action: "set", versions: payload.versions, extras: payload.extras, message: "تم اعتماد الإصدار " + key + " = " + val };
  }

  if (action === "add_lib") {
    const coord = String((body && body.coord) || "").trim();
    const note = String((body && body.note) || "").trim().slice(0, 80);
    if (!/^[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+$/.test(coord)) {
      return { success: false, status: 400, error: "الصيغة المطلوبة: group:artifact:version (مثال: com.squareup.okhttp3:okhttp:4.12.0)" };
    }
    const data = await getVersions(env);
    const extras = data.extras.filter(function (x) { return x.coord !== coord; });
    extras.push({ coord: coord, note: note, addedAt: new Date().toISOString() });
    const payload = { versions: data.versions, extras: extras, updatedAt: new Date().toISOString() };
    await env.CHAD_KV.put(KV_KEY, JSON.stringify(payload));
    return { success: true, action: "add_lib", versions: payload.versions, extras: extras, message: "تمت إضافة المكتبة " + coord };
  }

  if (action === "delete_lib") {
    const coord = String((body && body.coord) || "").trim();
    const data = await getVersions(env);
    const extras = data.extras.filter(function (x) { return x.coord !== coord; });
    const payload = { versions: data.versions, extras: extras, updatedAt: new Date().toISOString() };
    await env.CHAD_KV.put(KV_KEY, JSON.stringify(payload));
    return { success: true, action: "delete_lib", versions: payload.versions, extras: extras, message: "تم حذف المكتبة." };
  }

  return { success: false, status: 400, error: "الإجراء غير مدعوم: " + action };
}
