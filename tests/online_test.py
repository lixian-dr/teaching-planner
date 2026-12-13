# Teaching Planner online saving + Innovista Shule sign-in, tested in a real browser against a stand-in Supabase.
# Run from the repo root:  python3 tests/online_test.py
#   needs: pip install playwright; playwright install chromium; and supabase-js 2.45.4's UMD file via SUPABASE_JS
#   (default: node_modules/@supabase/supabase-js/dist/umd/supabase.min.js, from `npm i @supabase/supabase-js@2.45.4`)
import json, os, sys, time, uuid, threading, tempfile, functools, http.server, urllib.parse as up
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SBJS = os.environ.get('SUPABASE_JS', os.path.join(ROOT, 'node_modules/@supabase/supabase-js/dist/umd/supabase.min.js'))
SUPA = 'https://fdfezzqqzdqoxbkweffo.supabase.co'
HK = 'sb-fdfezzqqzdqoxbkweffo-auth-token'
USERS = {'u1': {'email': 'mwalimu@kinzudi.test', 'pw': 'mwalimu2026'}}
ALLOWED = {'u1', 'u2'}                      # the owner and teachers the owner approved (members.planner_access)
SYL = os.path.join(ROOT, 'api/_lib/syllabus.json')
TOK, ROWS, SNAPS, CALLS, SYL_CALLS = {}, {}, [], [], []
# the owner's STS: Form 3A with 3 girls and 2 boys; attendance on Monday 11 Jan 2027: 2 girls and 1 boy present (one of them late)
STS = {'u1': {'subj': 'Biology', 'others': {'sCHE': {'settings': {'subjectEn': 'Chemistry'}, 'classes': [{'id': 'ch3', 'name': 'Form 3C', 'form': 3, 'days': []}], 'students': [], 'attendance': [], 'lessons': []}}, 'classes': [{'id': 'c3a', 'name': 'Form 3A', 'form': 3, 'days': [1]}, {'id': 'c3b', 'name': 'Form 3B', 'form': 3, 'days': []}],
              'students': [{'id': 's1', 'classId': 'c3a', 'gender': 'F'}, {'id': 's2', 'classId': 'c3a', 'gender': 'F'}, {'id': 's3', 'classId': 'c3a', 'gender': 'F'},
                           {'id': 's4', 'classId': 'c3a', 'gender': 'M'}, {'id': 's5', 'classId': 'c3a', 'gender': 'M'}, {'id': 's6', 'classId': 'c3b', 'gender': 'M'}],
              'attendance': [{'id': 'a1', 'classId': 'c3a', 'date': '2027-01-11', 'period': 1, 'marks': {'s1': 'P', 's2': 'L', 's3': 'A', 's4': 'P', 's5': 'A'}}],
              'lessons': []}}
LOCK = threading.RLock()
LA = []

def session(uid):
    a = 'acc-' + uuid.uuid4().hex; TOK[a] = uid
    return {'access_token': a, 'refresh_token': 'ref-' + uuid.uuid4().hex, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600,
            'user': {'id': uid, 'email': USERS[uid]['email'], 'aud': 'authenticated', 'role': 'authenticated'}}

def handler(route, req):
    with LOCK:
        u = up.urlparse(req.url); q = up.parse_qs(u.query); p = u.path; CALLS.append(req.method + ' ' + p)
        H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'}
        def J(o, st=200): route.fulfill(status=st, content_type='application/json', body=json.dumps(o), headers=H)
        if req.method == 'OPTIONS': return route.fulfill(status=200, headers=H)
        body = json.loads(req.post_data) if req.post_data else None
        uid = TOK.get(req.headers.get('authorization', '').replace('Bearer ', ''))
        if p == '/auth/v1/token':
            for i, x in USERS.items():
                if body and x['email'] == body.get('email') and x['pw'] == body.get('password'): return J(session(i))
            return J({'error': 'invalid_grant', 'error_description': 'Invalid login credentials'}, 400)
        if p == '/auth/v1/logout': return route.fulfill(status=204, headers=H)
        if p == '/auth/v1/user': return J({'id': uid, 'email': USERS[uid]['email']}) if uid else J({'msg': 'no'}, 401)
        if not uid: return J({'message': 'permission denied'}, 401)
        if p == '/rest/v1/rpc/planner_my_access': return J({'allowed': uid in ALLOWED, 'owner': uid == 'u1'})
        single = 'vnd.pgrst.object' in req.headers.get('accept', '')
        if p == '/rest/v1/sts_data':
            row = STS.get(uid)
            return J(row if single else ([row] if row else [])) if row or not single else J(None)
        eq = lambda k: (q.get(k, [''])[0]).replace('eq.', '')
        if p == '/rest/v1/tp_data':
            if eq('user_id') and eq('user_id') != uid: return J([])
            row = ROWS.get(uid)
            if req.method == 'GET':
                if single: return J(row) if row else J({'message': 'no rows'}, 406)
                return J([row] if row else [])
            if req.method in ('POST', 'PATCH') and uid not in ALLOWED: return J({'code': '42501', 'message': 'new row violates row-level security policy'}, 403)
            if req.method == 'POST':
                if row: return J({'code': '23505', 'message': 'duplicate key'}, 409)
                ROWS[uid] = {'user_id': uid, 'data': body['data'], 'rev': 1, 'device': body.get('device')}
                return J(ROWS[uid] if single else [ROWS[uid]], 201)
            if req.method == 'PATCH':
                if not row or str(row['rev']) != eq('rev'): return J([])
                if body['rev'] != row['rev'] + 1: return J({'code': '40001', 'message': 'revision must increase by one'}, 400)
                row.update(data=body['data'], rev=body['rev'], device=body.get('device')); return J([row])
        if p == '/rest/v1/members': return J([{'school_id': 'sch', 'schools': {'name': 'Kinzudi Secondary School'}}] if uid == 'u2' else [])
        if p == '/rest/v1/teacher_profiles': return J({'full_name': 'Mwl Juma Hamisi'}) if uid == 'u2' else (J(None) if single else J([]))
        if p == '/rest/v1/teacher_assignments': return J([{'subject_id': 'sCHE', 'form': 2}, {'subject_id': 'sMAT', 'form': 1}, {'subject_id': 'sMAT', 'form': 2}] if uid == 'u2' else [])
        if p == '/rest/v1/school_subjects': return J([{'id': 'sCHE', 'name': 'Chemistry'}, {'id': 'sMAT', 'name': 'Basic Mathematics'}, {'id': 'sBIO', 'name': 'Biology'}])
        if p == '/rest/v1/lesson_attendance':
            if req.method == 'POST': LA.append({**body, 'teacher': uid}); return J([], 201)
            return J([])
        if p == '/rest/v1/tp_snapshots' and req.method == 'POST':
            SNAPS.append({'user_id': uid, 'note': body.get('note'), 'data': body['data']}); return J([], 201)
        return J({'message': 'not mocked ' + p}, 404)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = tempfile.mkdtemp(); os.symlink(ROOT, os.path.join(srv, 'planner')); os.symlink(ROOT, os.path.join(srv, 'own'))
httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=srv))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d' % httpd.server_address[1]

fails = 0; n = 0
def ok(c, m):
    global fails, n; n += 1
    if not c: fails += 1; print('FAIL', m)

with sync_playwright() as pw:
    b = pw.chromium.launch()
    def device(path='planner', seed=None, local=None):
        c = b.new_context(accept_downloads=True); c.route(SUPA + '/**', handler)
        c.route('**/supabase-js@2.45.4/**', lambda r: r.fulfill(path=SBJS, content_type='application/javascript'))
        c.route('**/pdfmake@**', lambda r: r.fulfill(body='', content_type='application/javascript'))
        def syllabus(r):
            uid = TOK.get(r.request.headers.get('authorization', '').replace('Bearer ', ''))
            if not uid: return r.fulfill(status=401, content_type='application/json', body='{"code":"sign_in"}')
            if uid not in ALLOWED: return r.fulfill(status=403, content_type='application/json', body='{"code":"no_access"}')
            SYL_CALLS.append(uid); r.fulfill(path=SYL, content_type='application/json')
        c.route('**/api/syllabus', syllabus)
        c.route('**fonts.g**', lambda r: r.abort())
        pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(BASE + '/' + path + '/missing.txt')
        if seed: pg.evaluate('([k, v]) => localStorage.setItem(k, v)', [HK, json.dumps(seed)])
        for k, v in (local or {}).items(): pg.evaluate('([k, v]) => localStorage.setItem(k, v)', ['tp:' + k, json.dumps(v)])
        pg.errs = errs; return pg
    def open_app(pg, path='planner'):
        pg.goto(BASE + '/' + path + '/#setup'); pg.wait_for_timeout(1800)
    status = lambda pg: pg.inner_text('#status')
    def set_school(pg, name):
        pg.fill('#s-school', name); pg.dispatch_event('#s-school', 'change'); pg.dispatch_event('#s-school', 'input'); pg.wait_for_timeout(2600)

    # 1. signed in on the Hub: no sign-in dialog; nothing online yet and nothing on the device
    A = device(seed=session('u1')); open_app(A); A.wait_for_timeout(2500)   # the owner's first open also publishes the STS summary
    ok(A.is_hidden('#auth'), 'Hub sign-in reused: no sign-in dialog')
    ok('Saved online' in status(A), 'status shows saved online (%s)' % status(A))
    ok(A.inner_text('#acct').startswith('Toka'), 'sign-out button shown')
    ok(A.get_attribute('#shule-home', 'href') == '/', 'inside Innovista Shule: a button back to its home')
    # 2. a change goes online
    set_school(A, 'Kinzudi Secondary School')
    ok(ROWS.get('u1') and ROWS['u1']['data'].get('settings', {}).get('school') == 'Kinzudi Secondary School', 'change saved online')
    ok(ROWS['u1']['rev'] >= 1 and any(s['note'] == 'daily' for s in SNAPS), 'saved online and a daily copy is kept')
    # 2b. for the owner the Planner publishes its schemes for STS (topics, subtopics, planned weeks)
    A.wait_for_timeout(1500)
    ex = ROWS['u1']['data'].get('stsExport')
    ok(ex and ex['subjects']['Biology']['III'][0]['topic'] and ex['subjects']['Biology']['III'][0]['week'] == 1 and set(ex['subjects']) >= {'Biology', 'Chemistry', 'Mathematics'}, 'owner: schemes published for STS with planned weeks')
    ok(ex['subjects']['Biology']['III'][0].get('acts'), 'learning activities included for STS')
    # 2c. attendance from STS fills registered and present numbers
    A.goto(BASE + '/planner/#lesson'); A.wait_for_timeout(1500)
    ok(A.is_visible('#lp-att'), 'owner: Attendance from STS button shown')
    A.select_option('#lp-form', 'III'); A.dispatch_event('#lp-form', 'change'); A.wait_for_timeout(300)
    A.fill('#lp-date', '2027-01-11'); A.dispatch_event('#lp-date', 'input'); A.dispatch_event('#lp-date', 'change'); A.wait_for_timeout(1500)
    vals = [A.input_value('#lp-' + k) for k in ('rg', 'rb', 'pg', 'pb')]
    ok(vals == ['3', '2', '2', '1'], 'attendance from STS: registered 3 girls 2 boys, present 2 girls 1 boy (%s)' % vals)
    ok('Form 3A' in A.inner_text('#lp-attmsg'), 'says which class it used (%s)' % A.inner_text('#lp-attmsg'))
    ok(A.input_value('#lp-cls') == 'c3a' and 'absent) 2' in A.inner_text('#lp-attmsg'), 'Form 3A chosen automatically (the stream with a register that day); absent count shown')
    A.select_option('#subj', 'Chemistry'); A.wait_for_timeout(1500)
    opts = A.eval_on_selector_all('#lp-cls option', 'els => els.map(e => e.textContent.trim())')
    ok('Form 3C' in opts and 'Form 3A' not in ' '.join(opts), "Chemistry lesson: streams from STS's Chemistry space (%s)" % opts)
    A.select_option('#subj', 'Biology'); A.wait_for_timeout(1500)
    A.select_option('#lp-cls', 'c3b'); A.wait_for_timeout(1500)
    vals = [A.input_value('#lp-' + k) for k in ('rg', 'rb')]
    ok(vals == ['0', '1'] and 'not in STS yet' in A.inner_text('#lp-attmsg'), 'another stream chosen: its registered numbers, and a clear note when it has no register (%s)' % A.inner_text('#lp-attmsg'))
    A.select_option('#lp-cls', 'c3a'); A.wait_for_timeout(1500)
    A.click('#lp-save'); A.wait_for_timeout(1200)
    la = LA[-1] if LA else {}
    ok(la.get('class_name') == 'Form 3A' and la.get('pres_girls') == 2 and la.get('pres_boys') == 1 and la.get('reg_girls') == 3 and la.get('marks') == {'P': 2, 'A': 2, 'L': 1, 'E': 0} and la.get('source') == 'sts' and la.get('date') == '2027-01-11', 'saved lesson sends its attendance for the head of school (%s)' % la)
    A.goto(BASE + '/planner/#setup'); A.wait_for_timeout(1500)
    # 3. a second device (laptop) signs in with email and password and sees the same work
    B = device(); open_app(B)
    ok(B.is_visible('#auth'), 'no session: sign-in dialog shown')
    B.fill('#a-email', 'mwalimu@kinzudi.test'); B.fill('#a-pass', 'wrong'); B.click('#a-go'); B.wait_for_timeout(600)
    ok('Wrong email or password' in B.inner_text('#a-msg'), 'wrong password refused')
    B.fill('#a-pass', 'mwalimu2026'); B.click('#a-go'); B.wait_for_timeout(1800)
    ok(B.is_hidden('#auth') and B.input_value('#s-school') == 'Kinzudi Secondary School', 'laptop shows the work from the phone')
    # 4. both devices change the work: the later one is kept, the earlier device's version goes to Online history
    rev0 = ROWS['u1']['rev']; set_school(B, 'Kinzudi Sec (laptop)')
    ok(ROWS['u1']['rev'] == rev0 + 1, 'laptop change saved as the next revision')
    A.evaluate("() => { const s = JSON.parse(localStorage.getItem('tp:settings')); s.teacher = 'Mwl Lyebu (phone, offline)'; localStorage.setItem('tp:settings', JSON.stringify(s)); const m = JSON.parse(localStorage.getItem('tp-sync')); m.dirty = true; localStorage.setItem('tp-sync', JSON.stringify(m)); }")
    A.reload(); A.wait_for_timeout(1800)                       # the phone opens the planner again, back online
    ok(A.input_value('#s-school') == 'Kinzudi Sec (laptop)', 'phone takes the newer online work')
    ok(any('two devices' in s['note'] and s['data']['settings']['teacher'] == 'Mwl Lyebu (phone, offline)' for s in SNAPS), "phone's own version kept in Online history")
    # 5. first sign-in on a device that already has work: a backup file is downloaded, then the work is uploaded
    USERS['u2'] = {'email': 'mwalimu2@kinzudi.test', 'pw': 'mwalimu2026'}
    C = device(local={'settings': {'school': 'Old device school', 'subject': 'Biology', 'teacher': 'T', 'year': 2027,
               'terms': {'I': {'name': 'I', 'open': '2027-01-11', 'bclose': '2027-03-25', 'bopen': '2027-04-05', 'close': '2027-06-08', 'tests': [11], 'exams': 2},
                         'II': {'name': 'II', 'open': '2027-07-12', 'bclose': '2027-09-10', 'bopen': '2027-09-20', 'close': '2027-12-03', 'tests': [9], 'exams': 2}}}})
    C.goto(BASE + '/planner/#setup'); C.wait_for_timeout(1500)
    C.fill('#a-email', 'mwalimu2@kinzudi.test'); C.fill('#a-pass', 'mwalimu2026')
    with C.expect_download(timeout=8000) as dl: C.click('#a-go')
    ok(dl.value.suggested_filename.startswith('Teaching Planner backup'), 'backup file downloaded before the first upload')
    C.wait_for_timeout(1500)
    ok(ROWS.get('u2', {}).get('data', {}).get('settings', {}).get('school') == 'Old device school', "device's existing work uploaded")
    C.wait_for_timeout(1500); C.goto(BASE + '/planner/#lesson'); C.wait_for_timeout(1500)
    ok('stsExport' not in ROWS['u2']['data'] and C.is_visible('#lp-att'), 'an approved teacher who is not the owner: no schemes sent to STS, but attendance from their own STS')
    groups = C.eval_on_selector_all('#subj optgroup', "els => els.map(g => g.label + ':' + [...g.children].map(o => o.value).join(','))")
    ok(groups and groups[0] == 'Masomo yangu (My subjects):Chemistry,Mathematics' and C.input_value('#subj') == 'Chemistry', 'profile: her own subjects first; Chemistry chosen (%s)' % groups)
    ok(C.input_value('#lp-form') == 'II' and '★' in C.inner_text('#lp-form'), 'profile: lesson form opens on Form II, which she teaches')
    C.goto(BASE + '/planner/#setup'); C.wait_for_timeout(800)
    ok(C.input_value('#s-school') == 'Old device school' and C.input_value('#s-teacher') == 'T', 'names she typed herself are kept')
    # 6. a teacher without the owner's approval: no device-only option, no syllabus, a message to contact Innovista Prime
    USERS['u3'] = {'email': 'mgeni@shule.test', 'pw': 'mgeni2026'}
    D = device(path='own'); open_app(D, 'own')
    ok(D.query_selector('#a-local') is None, 'no "use on this device only" option any more')
    ok(D.query_selector('#shule-home') is None, 'own address: no Innovista Shule button')
    D.fill('#a-email', 'mgeni@shule.test'); D.fill('#a-pass', 'mgeni2026'); D.click('#a-go'); D.wait_for_timeout(1800)
    ok(D.is_visible('#blocked') and '0692 219 480' in D.inner_text('#blocked') and 'mgeni@shule.test' in D.inner_text('#blocked'), 'not approved: contact message with WhatsApp and who is signed in')
    ok('u3' not in SYL_CALLS and D.evaluate("localStorage.getItem('tp-syllabus')") is None and D.input_value('#s-school') in ('', None), 'not approved: syllabus never sent, nothing loaded')
    ok('u3' not in ROWS, 'not approved: nothing saved online')
    D.click('#b-out'); D.wait_for_timeout(1200)
    ok(D.is_visible('#aform') and not D.is_visible('#blocked'), 'not approved: sign-out goes back to the sign-in form')
    # 7. sign out on the Hub clears the work from the device and every app's sign-in, and returns to the Hub
    A.evaluate("localStorage.setItem('subjectTeacherSystem_session_v1', '{}')")
    A.click('#acct'); A.wait_for_timeout(1500)
    left = A.evaluate("k => [localStorage.getItem(k), localStorage.getItem('subjectTeacherSystem_session_v1'), localStorage.getItem('tp:settings')]", HK)
    ok(A.url.rstrip('/') == BASE and left == [None, None, None], 'sign-out clears the device and returns to the Hub')
    # 8. no script errors anywhere
    ok('u1' in SYL_CALLS, 'approved: syllabus sent by the server')
    ok(not (A.errs + B.errs + C.errs + D.errs), 'no page errors: %s' % (A.errs + B.errs + C.errs + D.errs))
    b.close()
httpd.shutdown()
print(('%d OF %d CHECKS FAILED' % (fails, n)) if fails else 'ALL %d CHECKS PASSED' % n)
sys.exit(1 if fails else 0)
