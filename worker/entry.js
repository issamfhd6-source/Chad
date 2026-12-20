import base from "./index.js";
import { handleAgent, AGENT_NAMES } from "./agents.js";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
const J = (o, s) => new Response(JSON.stringify(o), {
  status: s || 200,
  headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, CORS)
});
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.pathname === "/api/agent") {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      if (req.method === "GET") return J({ success: true, agents: AGENT_NAMES });
      let body = {};
      try { body = await req.json(); } catch (e) {}
      const res = await handleAgent(body, env);
      return J(res, res.success ? 200 : 500);
    }
    return base.fetch(req, env, ctx);
  }
};
