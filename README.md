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
| `api/_lib/syllabus.json` | Syllabus content for every subject and form, textbook references — **not public**: sent only by `api/syllabus` to approved users |
| `api/syllabus.js`, `api/_lib/access.js` | Hands out the syllabus only to the system owner and teachers the owner approved |
| `api/draft.js` | Server function that drafts the four IDDR stages with Claude (approved users only) |
| `tests/online_test.py` | Browser test of sign-in, permission and online saving (21 checks) |
| `tests/api_test.js` | Test of the server functions' permission checks (7 checks) |

## Who can use it

Only the **system owner** and teachers the owner approves. Approval is the **Planner** tick in Innovista Shule → Access (`members.planner_access`); only the system owner can switch it on (database guard). Without it a teacher sees a message to contact Innovista Prime (WhatsApp 0692 219 480): the syllabus is not sent, drafting is refused, and nothing can be saved online (row-level security on `tp_data` / `tp_snapshots`). There is no use without an account.

## Saving work

Work is saved **on the device at once** (works offline) **and online** in the teacher's own account whenever there is internet, so the same work shows on phone and computer.

- Online copy: Supabase table `tp_data` (one row per teacher; row-level security: only the owner can read or change it).
- Every save sends `rev`; the database accepts only `rev = old rev + 1`, so an old copy can never overwrite newer work. If two devices both changed the work, this device's version is kept in **Online history** (`tp_snapshots`) before the newer copy is taken.
- One copy a day is kept in `tp_snapshots` (the newest 30).
- The first time a device with existing work signs in, a **backup file is downloaded** before the work is uploaded.
- Same email and password as STS, School Results and Lab Ledgers. On Innovista Shule the planner shares the Hub's sign-in; signing out there signs out of every app and removes the work from the device (it stays safe online).

## AI drafting

"Draft the four stages" calls `api/draft` with the teacher's sign-in; the function checks the sign-in with Supabase before calling the model. On Vercel it uses Vercel AI Gateway automatically (OIDC), or `ANTHROPIC_API_KEY` / `AI_GATEWAY_API_KEY` if set. Optional: `GATEWAY_MODEL` / `DRAFT_MODEL`.

## Tests

`node tests/api_test.js`, and `python3 tests/online_test.py` — needs Playwright and supabase-js 2.45.4 (see the top of the file).

Deployed on Vercel; every push to `main` goes live. Made by **Innovista Prime** · WhatsApp 0692 219 480
