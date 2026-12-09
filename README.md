# Teaching Planner — by Innovista Prime

Generates schemes of work, IDDR lesson plans and subject log books as PDFs, following the 2023 curriculum and the TIE formats.
Subjects: **Biology, Chemistry, Geography, History, Mathematics, Physics**, Forms I–IV.

- **On Innovista Shule:** https://innovista-shule.vercel.app/planner/ (one sign-in for all school apps)
- **Own address:** https://teaching-planner-sigma.vercel.app

## Files

| File | Purpose |
|---|---|
| `index.html` | The app (Setup, Scheme of work, Lesson plan, Log book), sign-in and online saving |
| `core.js` | Calendar, week placement and PDF layouts |
| `data.json` | Syllabus content for every subject and form, textbook references |
| `api/draft.js` | Server function that drafts the four IDDR stages with Claude (signed-in teachers only) |
| `tests/online_test.py` | Browser test of sign-in and online saving (16 checks) |

## Saving work

Work is saved **on the device at once** (works offline) **and online** in the teacher's own account whenever there is internet, so the same work shows on phone and computer.

- Online copy: Supabase table `tp_data` (one row per teacher; row-level security: only the owner can read or change it).
- Every save sends `rev`; the database accepts only `rev = old rev + 1`, so an old copy can never overwrite newer work. If two devices both changed the work, this device's version is kept in **Online history** (`tp_snapshots`) before the newer copy is taken.
- One copy a day is kept in `tp_snapshots` (the newest 30).
- The first time a device with existing work signs in, a **backup file is downloaded** before the work is uploaded.
- Teachers can still choose **"Use on this device only"** without an account.
- Same email and password as STS, School Results and Lab Ledgers. On Innovista Shule the planner shares the Hub's sign-in; signing out there signs out of every app and removes the work from the device (it stays safe online).

## AI drafting

"Draft the four stages" calls `api/draft` with the teacher's sign-in; the function checks the sign-in with Supabase before calling the model. On Vercel it uses Vercel AI Gateway automatically (OIDC), or `ANTHROPIC_API_KEY` / `AI_GATEWAY_API_KEY` if set. Optional: `GATEWAY_MODEL` / `DRAFT_MODEL`.

## Tests

`python3 tests/online_test.py` — needs Playwright and supabase-js 2.45.4 (see the top of the file).

Deployed on Vercel; every push to `main` goes live. Made by **Innovista Prime** · WhatsApp 0692 219 480
