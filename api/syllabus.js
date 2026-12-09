// The syllabus content (schemes, competences, references) for approved Planner users only.
const { plannerAccess, refuse } = require("./_lib/access.js");
const SYLLABUS = require("./_lib/syllabus.json");
module.exports = async (req, res) => {
  if (req.method !== "GET") { res.status(405).json({ error: "Use GET" }); return; }
  const state = await plannerAccess(req);
  if (state !== "ok") { refuse(res, state); return; }
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json(SYLLABUS);
};
