// App update checker for CHAD A.V.S via GitHub Releases (cached in CHAD_KV)
const GH = "https://api.github.com";
const DEFAULT_REPO = "issamfhd6-source/Chad";
const CACHE_KEY = "app_update_cache_v1";
const CACHE_TTL_SEC = 1800; // 30 minutes

function parseVersionCode(tag, body) {
  const mBody = /versionCode\s*[:=]\s*(\d+)/i.exec(String(body || ""));
  if (mBody) return parseInt(mBody[1], 10);
  const mBuild = /b(\d+)/i.exec(String(tag || ""));
  if (mBuild) return parseInt(mBuild[1], 10);
  const nums = String(tag || "").replace(/^v/i, "").split(".").map(function (x) {
    return parseInt(x.replace(/\D+/g, ""), 10) || 0;
  });
  if (!nums.length) return 0;
  return (nums[0] || 0) * 10000 + (nums[1] || 0) * 100 + (nums[2] || 0);
}

export async function handleAppUpdate(env, currentVersionCode, forceRefresh) {
  const repo = String((env && env.CHAD_UPDATE_REPO) || DEFAULT_REPO).trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return { success: false, error: "اسم مستودع التحديثات غير صالح." };
  }
  const curCode = Math.max(0, parseInt(String(currentVersionCode || "0"), 10) || 0);

  let cached = null;
  if (!forceRefresh && env && env.CHAD_KV) {
    try {
      const raw = await env.CHAD_KV.get(CACHE_KEY);
      if (raw) cached = JSON.parse(raw);
    } catch (e) {}
  }

  let info = cached;
  let fromCache = !!cached;

  if (!info) {
    fromCache = false;
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "chad-brain",
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (env && env.GH_PUBLISH_TOKEN) {
      headers.Authorization = "Bearer " + env.GH_PUBLISH_TOKEN;
    }
    try {
      const r = await fetch(GH + "/repos/" + repo + "/releases/latest", { headers: headers });
      if (r.status === 404) {
        info = { hasRelease: false, repo: repo, releaseUrl: "https://github.com/" + repo + "/releases" };
      } else if (!r.ok) {
        return { success: false, error: "تعذر فحص الإصدارات من GitHub (HTTP " + r.status + ")." };
      } else {
        const j = await r.json();
        const assets = Array.isArray(j.assets) ? j.assets : [];
        const apk = assets.find(function (a) { return /\.apk$/i.test(String((a && a.name) || "")); }) || null;
        const tag = String(j.tag_name || "");
        info = {
          hasRelease: true,
          repo: repo,
          tagName: tag,
          versionName: tag.replace(/^v/i, "") || String(j.name || ""),
          versionCode: parseVersionCode(tag, j.body),
          downloadUrl: apk ? String(apk.browser_download_url || "") : "",
          assetName: apk ? String(apk.name || "") : "",
          assetSize: apk ? (apk.size || 0) : 0,
          releaseUrl: String(j.html_url || ("https://github.com/" + repo + "/releases")),
          notes: String(j.body || "").slice(0, 600),
          publishedAt: String(j.published_at || "")
        };
      }
      if (env && env.CHAD_KV) {
        try {
          await env.CHAD_KV.put(CACHE_KEY, JSON.stringify(info), { expirationTtl: CACHE_TTL_SEC });
        } catch (e) {}
      }
    } catch (e) {
      return { success: false, error: "خطأ اتصال عند فحص التحديثات: " + String(e.message || e) };
    }
  }

  const latestCode = info.versionCode || 0;
  const hasUpdate = !!info.hasRelease && latestCode > 0 && curCode > 0 ? latestCode > curCode : !!info.hasRelease && curCode === 0;

  return Object.assign({ success: true, fromCache: fromCache, currentVersionCode: curCode, hasUpdate: hasUpdate }, info);
}
