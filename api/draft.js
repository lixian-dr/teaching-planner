// Drafts the four IDDR stages of a lesson plan.
// Uses the Anthropic API when ANTHROPIC_API_KEY is set; otherwise Vercel AI Gateway
// (AI_GATEWAY_API_KEY, or the project's automatic OIDC token on Vercel).

const ANTHROPIC_MODEL = process.env.DRAFT_MODEL || "claude-sonnet-5-5";
// Only the system owner and teachers the owner approved can draft (members.planner_access),
// so nobody else can run up the AI bill through this address.
const { plannerAccess, refuse } = require("./_lib/access.js");
const SYSTEM = "You write lesson plans for Tanzanian secondary-school teachers. Reply with a single JSON object only, no markdown fences, no commentary.";

function parseJson(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error("not json");
}

async function viaAnthropic(prompt) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: ANTHROPIC_MODEL, max_tokens: 4000, system: SYSTEM, messages: [{ role: "user", content: prompt }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || "Anthropic API error " + r.status), { status: r.status });
  return (j.content || []).filter(c => c.type === "text").map(c => c.text).join("");
}

// Models tried in order. On the free AI Gateway credit some models are not allowed (403 naming the free tier):
// then the next one is tried. With purchased credit the first one is used.
const GATEWAY_MODELS = (process.env.GATEWAY_MODEL ? [process.env.GATEWAY_MODEL] : []).concat(["anthropic/claude-sonnet-5.5", "anthropic/claude-haiku-5.5", "anthropic/claude-haiku-4.5"])
  .filter((m, i, a) => a.indexOf(m) === i);
async function viaGateway(prompt, token) {
  let last;
  for (const model of GATEWAY_MODELS) {
    const r = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: JSON.stringify({ model, max_tokens: 4000, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }] }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { console.log("draft ok via", model); return j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : ""; }
    const msg = String((j.error && (j.error.message || j.error)) || "AI Gateway error " + r.status);
    last = Object.assign(new Error(msg), { status: r.status });
    if (!(r.status === 403 && /free tier/i.test(msg))) throw last;      // only a free-tier refusal moves on to the next model
    console.error("draft: " + model + " not on the free tier, trying the next model");
  }
  throw last;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ error: "Use POST" }); return; }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const prompt = body && typeof body.prompt === "string" ? body.prompt : "";
  if (!prompt || prompt.length > 20000) { res.status(400).json({ error: "Missing or too long prompt" }); return; }

  const access = await plannerAccess(req);
  if (access !== "ok") { refuse(res, access); return; }

  const gwToken = process.env.AI_GATEWAY_API_KEY || req.headers["x-vercel-oidc-token"] || process.env.VERCEL_OIDC_TOKEN;
  if (!process.env.ANTHROPIC_API_KEY && !gwToken) {
    console.error("draft: no AI key — set AI_GATEWAY_API_KEY (or ANTHROPIC_API_KEY) in the project settings");
    res.status(503).json({ code: "not_configured", error: "No AI key is set for this site." });
    return;
  }
  try {
    const text = process.env.ANTHROPIC_API_KEY ? await viaAnthropic(prompt) : await viaGateway(prompt, gwToken);
    res.status(200).json({ result: parseJson(text) });
  } catch (e) {
    const code = e.status === 429 ? "rate_limited" : (e.status === 401 || e.status === 403) ? "not_configured" : "failed";
    console.error("draft failed:", code, e.status || "", String(e.message || e).slice(0, 300), "via", process.env.ANTHROPIC_API_KEY ? "anthropic" : process.env.AI_GATEWAY_API_KEY ? "gateway key" : "gateway oidc");
    res.status(e.status === 429 ? 429 : 502).json({ code, error: String(e.message || e).slice(0, 300) });
  }
};
