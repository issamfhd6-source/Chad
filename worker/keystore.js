const ISS = "https://token.actions.githubusercontent.com";
let JWKS = null;
let JWKS_AT = 0;
let OWNER = "";

function b64u(s) {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function jpart(s) {
  return JSON.parse(new TextDecoder().decode(b64u(s)));
}

async function jwks(force) {
  if (!force && JWKS && Date.now() - JWKS_AT < 3600000) return JWKS;
  const r = await fetch(ISS + "/.well-known/jwks");
  if (!r.ok) throw new Error("jwks " + r.status);
  JWKS = await r.json();
  JWKS_AT = Date.now();
  return JWKS;
}

async function verify(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) throw new Error("bad token");
  const header = jpart(parts[0]);
  const claims = jpart(parts[1]);
  if (header.alg !== "RS256") throw new Error("bad alg");
  let set = await jwks(false);
  let jwk = (set.keys || []).filter(function (k) { return k.kid === header.kid; })[0];
  if (!jwk) {
    set = await jwks(true);
    jwk = (set.keys || []).filter(function (k) { return k.kid === header.kid; })[0];
  }
  if (!jwk) throw new Error("unknown key");
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64u(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1])
  );
  if (!ok) throw new Error("bad signature");
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== ISS) throw new Error("bad issuer");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (aud.indexOf("chad-brain") < 0) throw new Error("bad audience");
  if (!claims.exp || claims.exp < now) throw new Error("expired");
  return claims;
}

async function getOwner(env) {
  if (OWNER) return OWNER;
  if (env.GH_OWNER) {
    OWNER = String(env.GH_OWNER).toLowerCase();
    return OWNER;
  }
  const r = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: "Bearer " + env.GH_PUBLISH_TOKEN,
      Accept: "application/vnd.github+json",
      "User-Agent": "chad-brain"
    }
  });
  if (!r.ok) throw new Error("owner " + r.status);
  const j = await r.json();
  OWNER = String(j.login || "").toLowerCase();
  return OWNER;
}

export async function handleKeystore(req, env) {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return { success: false, error: "unauthorized" };
  let claims;
  try {
    claims = await verify(token);
  } catch (e) {
    return { success: false, error: "رمز GitHub غير صالح" };
  }
  let owner;
  try {
    owner = await getOwner(env);
  } catch (e) {
    return { success: false, error: "تعذر تحديد صاحب الحساب" };
  }
  const repo = String(claims.repository || "").toLowerCase();
  const re = new RegExp("^" + owner.replace(/[^a-z0-9-]/g, "") + "/(chad-app-[a-z0-9-]+|chad)$");
  const allowed =
    String(claims.repository_owner || "").toLowerCase() === owner &&
    re.test(repo) &&
    claims.ref === "refs/heads/main";
  if (!allowed) return { success: false, error: "هذا المستودع غير مصرّح له" };
  if (!env.KEYSTORE_B64 || !env.KEYSTORE_PASS) {
    return { success: false, error: "مفتاح التوقيع لم يُنشأ بعد. شغّل setup-android-20." };
  }
  return { success: true, keystore: env.KEYSTORE_B64, pass: env.KEYSTORE_PASS, alias: "chad" };
}
