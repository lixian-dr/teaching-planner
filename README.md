# Teaching Planner (Biology, Forms I–IV)

Generates schemes of work, IDDR lesson plans and subject log books as PDFs, following the 2023 curriculum and the TIE formats. Built for Kinzudi Secondary School.

- `index.html` — the app (Setup, Scheme of work, Lesson plan, Log book)
- `core.js` — calendar, week placement and PDF layouts
- `data.json` — Biology O-level syllabus content for Forms I–IV, textbook references
- `api/draft.js` — server function that drafts the four IDDR stages with Claude

## Saving work
Work is saved in the browser on each device. Use **Setup → Backup and restore** to move it between devices.

## AI drafting
The "Draft the four stages" button calls `/api/draft`. On Vercel it uses Vercel AI Gateway automatically (OIDC).
Alternatively set `ANTHROPIC_API_KEY` (or `AI_GATEWAY_API_KEY`) in the Vercel project's environment variables.
Optional: `GATEWAY_MODEL` / `DRAFT_MODEL` to change the model.

Deployed on Vercel; every push to `main` goes live.
