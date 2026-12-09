// Who may use the Teaching Planner: the system owner and teachers the owner approved (members.planner_access).
// The answer comes from the database (planner_my_access), using the teacher's own sign-in.
const SB_URL = "https://fdfezzqqzdqoxbkweffo.supabase.co";
const SB_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZkZmV6enFxemRxb3hia3dlZmZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNTU2MTcsImV4cCI6MjExMTgzMTYxN30.VippVTQv1sUvDT36VPgmgA87w7srEnhac519sxdwPyY";

async function plannerAccess(req) {
  const a = req.headers.authorization || "";
  if (!/^Bearer \S+$/.test(a)) return "sign_in";
  try {
    const r = await fetch(SB_URL + "/rest/v1/rpc/planner_my_access", { method: "POST", headers: { apikey: SB_ANON, authorization: a, "content-type": "application/json" }, body: "{}" });
    if (r.status === 401) return "sign_in";
    if (!r.ok) return "error";
    const j = await r.json();
    return j && j.allowed ? "ok" : "no_access";
  } catch (e) { return "error"; }
}
const MESSAGES = {
  sign_in: "Sign in to use the Teaching Planner.",
  no_access: "The Teaching Planner needs permission from Innovista Prime (WhatsApp 0692 219 480).",
  error: "Could not check your permission. Try again.",
};
function refuse(res, state) { res.status(state === "sign_in" ? 401 : state === "no_access" ? 403 : 503).json({ code: state, error: MESSAGES[state] }); }
module.exports = { plannerAccess, refuse };
