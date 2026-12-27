#!/usr/bin/env python3
"""CHAD model doctor: discovers and probes free models for every configured provider,
then writes the best working list per provider to models.env (NAME=a,b,c)."""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

EXCL = re.compile(
    r"embed|whisper|tts|guard|moderat|rerank|ocr|image|imagen|veo|lyria|audio|live|robotics|computer|safeguard|"
    r"orpheus|playai|transcribe|dall|diffusion|flux|sdxl|speech|vision-preview|nano-banana|omni|customtools|aqa|learnlm|gemma-3n",
    re.I,
)

RANK = {
    "groq": [r"gpt-oss-120b", r"llama-3\.3-70b", r"qwen.*(3|32b)", r"kimi", r"llama-4", r"gpt-oss-20b", r"llama-3\.1-8b"],
    "cerebras": [r"gpt-oss-120b", r"qwen.*235b", r"llama-3\.3-70b", r"glm", r"llama"],
    "mistral": [r"mistral-large", r"mistral-medium", r"codestral", r"magistral", r"mistral-small", r"open-mistral"],
    "github": [
        r"gpt-5(?!.*(mini|nano|chat))", r"gpt-4\.1(?!.*(mini|nano))", r"deepseek-(v3|r1)", r"llama-(4|3\.3)",
        r"gpt-(5|4\.1)-mini", r"gpt-4o(?!.*mini)", r"mistral", r"phi-4",
    ],
    "openrouter": [r"qwen3-coder", r"gpt-oss-120b", r"deepseek", r"llama-3\.3-70b", r"glm", r"kimi", r"gemma"],
    "cf": [r"gpt-oss-120b", r"kimi", r"qwen.*coder", r"qwen3", r"deepseek", r"llama-4", r"llama-3\.3-70b", r"glm", r"gemma", r"mistral", r"llama"],
}

CF_FALLBACK = [
    "@cf/openai/gpt-oss-120b",
    "@cf/openai/gpt-oss-20b",
    "@cf/meta/llama-4-scout-17b-16e-instruct",
    "@cf/zai-org/glm-4.7-flash",
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
]

URLS = {
    "groq": ("https://api.groq.com/openai/v1/models", "https://api.groq.com/openai/v1/chat/completions"),
    "cerebras": ("https://api.cerebras.ai/v1/models", "https://api.cerebras.ai/v1/chat/completions"),
    "mistral": ("https://api.mistral.ai/v1/models", "https://api.mistral.ai/v1/chat/completions"),
    "openrouter": ("https://openrouter.ai/api/v1/models", "https://openrouter.ai/api/v1/chat/completions"),
    "github": ("https://models.github.ai/catalog/models", "https://models.github.ai/inference/chat/completions"),
}
GEM_LIST = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200"
GEM_CHAT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"

LOG = []


def log(*a):
    line = " ".join(str(x) for x in a)
    LOG.append(line)
    print(line, flush=True)


def http(method, url, headers=None, body=None, timeout=70):
    data = body.encode("utf-8") if isinstance(body, str) else body
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:  # network error
        return 0, str(e)


def classify_probe(status, text):
    t = text or ""
    if status == 200:
        return "ok"
    if status in (401, 403):
        return "badkey"
    if status == 402 or re.search(r"limit:\s*0\b|billing[^.]*required|requires? (a )?(paid|billing)|insufficient[_ ]?(quota|funds)", t, re.I):
        return "drop"
    if status in (429, 500, 502, 503, 504, 0):
        return "maybe"
    return "drop"


def rank_ids(provider, ids):
    pats = RANK.get(provider, [])
    scored = []
    for i in ids:
        if EXCL.search(i):
            continue
        k = next((n for n, p in enumerate(pats) if re.search(p, i, re.I)), None)
        if k is None:
            continue
        scored.append((k, i))
    scored.sort(key=lambda x: (x[0], x[1]))
    out = []
    for _, i in scored:
        if i not in out:
            out.append(i)
    return out


def rank_gemini(names):
    items = []
    for n in names:
        m = re.match(r"^gemini-(\d+(?:\.\d+)?)-(flash|pro)(-preview)?$", n)
        if not m or EXCL.search(n):
            continue
        ver = float(m.group(1))
        kind = 0 if m.group(2) == "flash" else 1
        items.append((kind, -ver, 1 if m.group(3) else 0, n))
    items.sort()
    out = [x[3] for x in items]
    for extra in ("gemini-flash-latest", "gemini-2.5-flash", "gemini-2.5-flash-lite"):
        if extra in names and extra not in out:
            out.append(extra)
    return out


def probe_openai(url, key, model, extra=None):
    h = {"Content-Type": "application/json", "Authorization": "Bearer " + key}
    h.update(extra or {})
    body = json.dumps({"model": model, "messages": [{"role": "user", "content": "Reply with the single word OK"}], "max_tokens": 200})
    st, tx = http("POST", url, h, body)
    return classify_probe(st, tx), st, tx[:120].replace("\n", " ")


def pick_working(label, candidates, probe, keep=4, limit=7, pause=2.0):
    good, maybe = [], []
    tried = 0
    for m in candidates:
        if tried >= limit or len(good) >= keep:
            break
        tried += 1
        res, st, tx = probe(m)
        log("  %s %s -> %s (%s) %s" % (label, m, res, st, "" if res == "ok" else tx[:70]))
        if res == "badkey":
            log("  ! %s: المفتاح مرفوض (%s)" % (label, st))
            return None
        if res == "ok":
            good.append(m)
        elif res == "maybe":
            maybe.append(m)
        time.sleep(pause)
    final = good + [m for m in maybe if m not in good]
    return final[: max(keep, 1)] if final else []


def do_gemini(key, out):
    st, tx = http("GET", GEM_LIST, {"x-goog-api-key": key})
    if st != 200:
        log("  gemini list failed:", st, tx[:100])
        return
    names = []
    for m in json.loads(tx).get("models", []):
        if "generateContent" in m.get("supportedGenerationMethods", []):
            names.append(m["name"].replace("models/", ""))
    cand = rank_gemini(names)
    log("  gemini candidates:", ", ".join(cand[:8]))
    res = pick_working("gemini", cand, lambda m: probe_openai(GEM_CHAT, key, m), keep=4, limit=7, pause=4)
    if res:
        out["GEMINI_MODELS"] = ",".join(res)


def list_ids(provider, key):
    lst, _ = URLS[provider]
    headers = {"Authorization": "Bearer " + key}
    if provider == "github":
        headers["Accept"] = "application/vnd.github+json"
        headers["X-GitHub-Api-Version"] = "2022-11-28"
    st, tx = http("GET", lst, headers)
    if st != 200:
        log("  %s list failed: %s %s" % (provider, st, tx[:100]))
        return None
    try:
        j = json.loads(tx)
    except Exception:
        return None
    items = j if isinstance(j, list) else j.get("data", j.get("models", []))
    ids = []
    for it in items:
        if isinstance(it, str):
            ids.append(it)
            continue
        i = it.get("id") or it.get("name")
        if not i:
            continue
        outs = it.get("supported_output_modalities")
        if outs is not None and "text" not in outs:
            continue
        caps = it.get("capabilities")
        if provider == "mistral" and isinstance(caps, dict) and caps.get("completion_chat") is False:
            continue
        if provider == "openrouter" and not str(i).endswith(":free"):
            continue
        ids.append(i)
    return ids


def do_openai_compat(provider, key, name, out):
    ids = list_ids(provider, key)
    if ids is None:
        return
    cand = rank_ids(provider, ids)
    log("  %s: %d models listed, %d ranked" % (provider, len(ids), len(cand)))
    extra = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"} if provider == "github" else None
    res = pick_working(provider, cand, lambda m: probe_openai(URLS[provider][1], key, m, extra), keep=4, limit=6, pause=3)
    if res:
        out[name] = ",".join(res)


def cf_candidates(account, token):
    cand = []
    if account and token:
        url = "https://api.cloudflare.com/client/v4/accounts/%s/ai/models/search?task=Text%%20Generation&per_page=100" % account
        st, tx = http("GET", url, {"Authorization": "Bearer " + token})
        if st == 200:
            try:
                for it in json.loads(tx).get("result", []):
                    n = it.get("name")
                    if n:
                        cand.append(n)
                log("  cf: %d text models discovered via API" % len(cand))
            except Exception:
                pass
        else:
            log("  cf: model search not allowed with this token (%s), using the built-in list" % st)
    ranked = rank_ids("cf", cand) if cand else []
    for n in CF_FALLBACK:
        if n not in ranked:
            ranked.append(n)
    return ranked


def do_cf(worker, app_token, account, cf_token, out):
    cand = cf_candidates(account, cf_token)
    good = []
    for i in range(0, min(len(cand), 12), 3):
        chunk = cand[i : i + 3]
        st, tx = http("POST", worker + "/api/cfprobe", {"Content-Type": "application/json", "X-CHAD-Key": app_token}, json.dumps({"models": chunk}), timeout=200)
        try:
            res = json.loads(tx.strip())
        except Exception:
            log("  cf probe failed:", st, tx[:100])
            continue
        for r in res.get("results", []):
            log("  cf %s -> %s %sms %s" % (r.get("model"), "ok" if r.get("ok") else "fail", r.get("ms"), r.get("error", "")[:60]))
            if r.get("ok"):
                good.append(r["model"])
        if len(good) >= 6:
            break
    good = sorted(good, key=lambda m: next((n for n, p in enumerate(RANK["cf"]) if re.search(p, m, re.I)), 99))
    if good:
        out["CF_MODELS"] = ",".join(good[:6])


def selftest():
    assert rank_ids("groq", ["whisper-large-v3", "llama-3.1-8b-instant", "openai/gpt-oss-120b", "llama-3.3-70b-versatile"])[:2] == ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"]
    assert rank_ids("openrouter", ["a/b:free", "qwen/qwen3-coder:free", "openai/gpt-oss-120b:free"])[0] == "qwen/qwen3-coder:free"
    g = rank_gemini(["gemini-2.5-pro", "gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-3.7-flash", "gemini-2.5-flash-image", "gemini-2.5-flash-preview-tts"])
    assert g[0] == "gemini-3.7-flash" and "gemini-2.5-flash-image" not in g and g[-1] == "gemini-2.5-pro", g
    assert classify_probe(429, "limit: 0") == "drop" and classify_probe(429, "slow down") == "maybe"
    assert classify_probe(200, "") == "ok" and classify_probe(401, "") == "badkey" and classify_probe(503, "") == "maybe"
    gh = rank_ids("github", ["openai/gpt-4.1-mini", "openai/gpt-4.1", "openai/text-embedding-3-large", "meta/Llama-3.3-70B-Instruct", "openai/gpt-5"])
    assert gh[0] == "openai/gpt-5" and gh[1] == "openai/gpt-4.1" and not any("embed" in x for x in gh), gh
    calls = []

    def fake_probe(m):
        calls.append(m)
        return ("ok", 200, "") if m != "b" else ("drop", 404, "gone")

    r = pick_working("t", ["a", "b", "c", "d", "e", "f"], fake_probe, keep=3, limit=6, pause=0)
    assert r == ["a", "c", "d"], r
    print("doctor selftest OK")


def main():
    if "--selftest" in sys.argv:
        selftest()
        return
    out = {}
    env = os.environ.get
    log("== CHAD model doctor")
    if env("GEMINI_API_KEY"):
        log("-- Gemini")
        do_gemini(env("GEMINI_API_KEY"), out)
    for prov, key_env, name in (("github", "GH_MODELS_TOKEN", "GH_MODELS"), ("groq", "GROQ_API_KEY", "GROQ_MODELS"), ("cerebras", "CEREBRAS_API_KEY", "CEREBRAS_MODELS"), ("mistral", "MISTRAL_API_KEY", "MISTRAL_MODELS"), ("openrouter", "OPENROUTER_API_KEY", "OPENROUTER_MODELS")):
        if env(key_env):
            log("-- " + prov)
            do_openai_compat(prov, env(key_env), name, out)
        else:
            log("-- %s: لا يوجد مفتاح (تخطي)" % prov)
    if env("WORKER_URL") and env("APP_TOKEN"):
        log("-- Cloudflare Workers AI (عبر الخادم)")
        do_cf(env("WORKER_URL").rstrip("/"), env("APP_TOKEN"), env("CLOUDFLARE_ACCOUNT_ID"), env("CLOUDFLARE_API_TOKEN"), out)
    with open("models.env", "w", encoding="utf-8") as f:
        for k, v in out.items():
            f.write("%s=%s\n" % (k, v))
    log("== النتيجة:")
    for k, v in out.items():
        log("  %s = %s" % (k, v))
    summ = env("GITHUB_STEP_SUMMARY")
    if summ:
        with open(summ, "a", encoding="utf-8") as f:
            f.write("## CHAD model doctor\n\n```\n" + "\n".join(LOG) + "\n```\n")


if __name__ == "__main__":
    main()
