// Drafts the four IDDR stages of a lesson plan.
// Uses the Anthropic API when ANTHROPIC_API_KEY is set; otherwise Vercel AI Gateway
// (AI_GATEWAY_API_KEY, or the project's automatic OIDC token on Vercel).

const ANTHROPIC_MODEL = process.env.DRAFT_MODEL || "claude-sonnet-5-5";
const GATEWAY_MODEL = process.env.GATEWAY_MODEL || "anthropic/claude-sonnet-5.5";
// Only signed-in teachers (accounts in the shared Innovista Prime Supabase project) can draft,
// so nobody else can run up the AI bill through this address.
const SB_URL = "https://fdfezzqqzdqoxbkweffo.supabase.co";
const SB_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZkZmV6enFxemRxb3hia3dlZmZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNTU2MTcsImV4cCI6MjExMTgzMTYxN30.VippVTQv1sUvDT36VPgmgA87w7srEnhac519sxdwPyY";
async function signedIn(req) {
  const a = req.headers.authorization || "";
  if (!/^Bearer \S+$/.test(a)) return false;
  try { const r = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: SB_ANON, authorization: a } }); return r.ok; } catch (e) { return false; }
}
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

async function viaGateway(prompt, token) {
  const r = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ model: GATEWAY_MODEL, max_tokens: 4000, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && (j.error.message || j.error)) || "AI Gateway error " + r.status), { status: r.status });
  return j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : "";
}

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ error: "Use POST" }); return; }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const prompt = body && typeof body.prompt === "string" ? body.prompt : "";
  if (!prompt || prompt.length > 20000) { res.status(400).json({ error: "Missing or too long prompt" }); return; }

  if (!(await signedIn(req))) { res.status(401).json({ code: "sign_in", error: "Sign in to draft with Claude." }); return; }

  const gwToken = process.env.AI_GATEWAY_API_KEY || req.headers["x-vercel-oidc-token"] || process.env.VERCEL_OIDC_TOKEN;
  if (!process.env.ANTHROPIC_API_KEY && !gwToken) {
    res.status(503).json({ code: "not_configured", error: "No AI key is set for this site." });
    return;
  }
  try {
    const text = process.env.ANTHROPIC_API_KEY ? await viaAnthropic(prompt) : await viaGateway(prompt, gwToken);
    res.status(200).json({ result: parseJson(text) });
  } catch (e) {
    const code = e.status === 429 ? "rate_limited" : (e.status === 401 || e.status === 403) ? "not_configured" : "failed";
    res.status(e.status === 429 ? 429 : 502).json({ code, error: String(e.message || e).slice(0, 300) });
  }
};
