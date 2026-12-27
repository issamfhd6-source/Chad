import { cfExtract } from "./providers.js";

export async function handleCfProbe(body, env) {
  if (!env.AI) return { success: false, error: "لا يوجد ربط AI" };
  const models = (Array.isArray(body && body.models) ? body.models : [])
    .filter(function (m) { return /^@cf\/[\w.\-\/]+$/.test(String(m)); })
    .slice(0, 4);
  const results = [];
  for (const m of models) {
    const t0 = Date.now();
    try {
      const r = await Promise.race([
        env.AI.run(m, { messages: [{ role: "user", content: "Reply with the single word OK" }], max_tokens: 60 }),
        new Promise(function (_, rej) { setTimeout(function () { rej(new Error("timeout")); }, 40000); })
      ]);
      const c = cfExtract(r);
      results.push({ model: m, ok: !!c, ms: Date.now() - t0, sample: String(c).slice(0, 30) });
    } catch (e) {
      results.push({ model: m, ok: false, ms: Date.now() - t0, error: String(e && e.message ? e.message : e).slice(0, 100) });
    }
  }
  return { success: true, results: results };
}
