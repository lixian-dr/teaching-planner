// Server functions: api/syllabus and api/draft answer only approved Planner users.  node tests/api_test.js
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const tokens = { 'Bearer owner': { allowed: true }, 'Bearer teacher-ok': { allowed: true }, 'Bearer teacher-no': { allowed: false } };
global.fetch = async (url, o) => {
  if (url.endsWith('/rest/v1/rpc/planner_my_access')) {
    const a = tokens[o.headers.authorization];
    return a ? { ok: true, status: 200, json: async () => a } : { ok: false, status: 401, json: async () => ({}) };
  }
  if (url.includes('ai-gateway') || url.includes('anthropic')) return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"stages":[]}' } }], content: [{ type: 'text', text: '{"stages":[]}' }] }) };
  throw new Error('unexpected ' + url);
};
const call = async (fn, method, auth, body) => {
  const res = { code: 0, body: null, headers: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; } };
  await fn({ method, headers: auth ? { authorization: auth } : {}, body }, res); return res;
};
(async () => {
  const syl = require('../api/syllabus.js'), draft = require('../api/draft.js');
  let r = await call(syl, 'GET'); ok(r.code === 401 && r.body.code === 'sign_in', 'syllabus: no sign-in -> 401');
  r = await call(syl, 'GET', 'Bearer stranger'); ok(r.code === 401, 'syllabus: unknown sign-in -> 401');
  r = await call(syl, 'GET', 'Bearer teacher-no'); ok(r.code === 403 && /0692 219 480/.test(r.body.error), 'syllabus: not approved -> 403 with contact');
  r = await call(syl, 'GET', 'Bearer teacher-ok'); ok(r.code === 200 && r.body.subjects && r.body.subjects.Biology, 'syllabus: approved -> the syllabus');
  ok(r.headers['Cache-Control'] === 'private, no-store', 'syllabus: never cached by shared caches');
  r = await call(draft, 'POST', 'Bearer teacher-no', { prompt: 'x' }); ok(r.code === 403, 'draft: not approved -> 403');
  process.env.AI_GATEWAY_API_KEY = 'test';
  r = await call(draft, 'POST', 'Bearer owner', { prompt: 'Draft the stages' }); ok(r.code === 200 && r.body.result, 'draft: owner -> drafted');
  console.log(fails ? fails + ' OF ' + n + ' CHECKS FAILED' : 'ALL ' + n + ' API CHECKS PASSED'); if (fails) process.exit(1);
})();
// free tier: the first model is refused, the next one drafts
(async () => {
  await new Promise(r => setTimeout(r, 200));
  let f = 0; const seen = [];
  global.fetch = async (url, o) => {
    if (url.endsWith('/rest/v1/rpc/planner_my_access')) return { ok: true, status: 200, json: async () => ({ allowed: true }) };
    const m = JSON.parse(o.body).model; seen.push(m);
    if (m === 'anthropic/claude-sonnet-5.5') return { ok: false, status: 403, json: async () => ({ error: { message: 'Free tier users do not have access to this model.' } }) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"stages":[1,2,3,4]}' } }] }) };
  };
  const draft = require('../api/draft.js');
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {} };
  await draft({ method: 'POST', headers: { authorization: 'Bearer owner' }, body: { prompt: 'x' } }, res);
  if (!(res.code === 200 && seen.join() === 'anthropic/claude-sonnet-5.5,anthropic/claude-haiku-5.5')) { f++; console.log('FAIL free-tier fallback', res.code, seen); }
  console.log(f ? 'FREE-TIER FALLBACK FAILED' : 'FREE-TIER FALLBACK PASSED'); if (f) process.exit(1);
})();
