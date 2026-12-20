// Studio Today checks: runs the real server code against a pretend Drive folder held in memory. The schedule is made up.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const w = makeWorld();
const adam = w.person('Adam', 'admin', false), molly = w.person('Molly', 'member', false), gone = w.person('Gia', 'member', false, { Deactivated: true });
w.ctx.console = { error() {}, log() {} };
const stamp = (back) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - back * 86400000)).replace(/-/g, '');
const good = (u) => JSON.stringify({ updated: u, days: [{ date: '2026-12-17', label: 'Thu 12/17', sessions: [] }] });
let files = [], searches = [], cache = {}, trashed = 0;
const file = (name, text) => ({ getName: () => name, getBlob: () => ({ getDataAsString: () => text }), setTrashed: () => { trashed++; } });
w.ctx.DriveApp = { getFolderById: () => ({ searchFiles: (q) => { searches.push(q); const hit = files.filter((f) => q.indexOf(f.getName().slice(0, 21)) !== -1); let i = 0; return { hasNext: () => i < hit.length, next: () => hit[i++] }; },
  getFiles: () => { throw new Error('the whole folder must never be listed'); } }) };
w.ctx.CacheService = { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; } }) };
w.ctx.Utilities = Object.assign({}, w.ctx.Utilities, { formatDate: (d, tz, f) => f === 'yyyyMMdd' ? new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).replace(/-/g, '') : '' });
const today = (who) => w.call(who, { action: 'today' });

ok('someone without a working link is refused', today({ Token: 'nope'.padEnd(32, 'x') }).code === 'auth' && today(gone).code === 'auth');
let r = today(molly);
ok('no schedule file gives a plain message, not an error page', r.ok === false && /No schedule yet/.test(r.message) && searches.length === 8, String(searches.length));
files = [file('studio-today-' + stamp(0) + '-0959.json', good('early')), file('studio-today-' + stamp(0) + '-1258.json', good('late')), file('studio-today-' + stamp(0) + '-notes.txt', 'x'), file('studio-today-' + stamp(1) + '-1858.json', good('yesterday'))];
searches = []; r = today(molly);
ok('any team member gets the newest file of the day', r.ok && r.week.updated === 'late' && r.week.days.length === 1, JSON.stringify(r).slice(0, 80));
ok('it only looked at today, and asked for files not in the trash', searches.length === 1 && searches[0].indexOf('trashed = false') !== -1 && searches[0].indexOf(stamp(0)) !== -1);
files = []; r = today(adam);
ok('a second look within two minutes is served from memory', r.ok && r.week.updated === 'late');
cache = {}; files = [file('studio-today-' + stamp(0) + '-1258.json', '{broken'), file('studio-today-' + stamp(0) + '-0959.json', JSON.stringify({ days: [] })), file('studio-today-' + stamp(2) + '-1858.json', good('two days ago'))];
r = today(molly);
ok('a broken or empty file is skipped for the last good one', r.ok && r.week.updated === 'two days ago');
cache = {}; w.ctx.DriveApp = { getFolderById: () => { throw new Error('no access'); } };
r = today(molly);
ok('if Drive cannot be reached the app gets a plain message', r.ok === false && /No schedule yet/.test(r.message));
ok('nothing is ever moved to the trash', trashed === 0);
// Resources: the old page's entry opens the in-app screen.
const OLD = vm.runInContext('TODAY_OLD_PAGE', w.ctx);
w.tables.Resources.push({ ResourceId: 'r1', Title: 'Studio Today', Url: OLD + 'exec', Section: 'Forms and tools', Audience: 'everyone', SortOrder: 1 }, { ResourceId: 'r2', Title: 'Handbook', Url: 'https://example.com/h', Section: 'Forms and tools', Audience: 'everyone', SortOrder: 2 });
const res = w.call(molly, { action: 'boot', quiet: true }).resources;
ok('the Resources entry for the old page is marked to open in the app, and only that one', res[0].screen === 'today' && res[1].screen === undefined, JSON.stringify(res.map((x) => x.screen)));

// Private client details: Arketa's own role settings are the ceiling, matched on Arketa staff ids, and anything unknown gets nothing.
// Everyone and everything below is made up. Role ids are read from the server code, so none are written here.
const ROLES = vm.runInContext('ARKETA_PRIVATES', w.ctx);
const roleWith = (v, not) => Object.keys(ROLES).find((k) => ROLES[k] === v && !(not || []).includes(k));
const STAFF_ALL = roleWith('all', ['admin', 'manager']), STAFF_OWN = roleWith('own'), STAFF_NONE = roleWith('none');
const link = (id, role) => ({ ArketaStaffId: id, ArketaRole: role });
const pat = w.person('Pat', 'member', false, link('arketa_pat', STAFF_ALL)),
  apprentice = w.person('Aubrey', 'member', true, link('arketa_aubrey', STAFF_ALL)),
  teachingApprentice = w.person('Robin', 'member', true, link('arketa_robin', STAFF_ALL)),
  guest = w.person('Gwen', 'member', false, link('arketa_gwen', STAFF_OWN)),
  books = w.person('Bo', 'member', false, link('arketa_bo', STAFF_NONE)),
  manager = w.person('Mara', 'member', false, link('arketa_mara', 'manager')),
  owner = w.person('Olive', 'admin', false, link('arketa_olive', 'admin')),
  poster = w.person('Charlotte', 'poster', false),                                   // posts bulletins, not linked to Arketa
  unknownRole = w.person('Uma', 'member', false, link('arketa_uma', 'role_nobody_has')),
  noId = w.person('Nia', 'member', false, { ArketaRole: 'admin' }),
  namesake = w.person('Pat', 'member', false, { PersonId: 'p_pat2', Name: 'Pat Other', Token: 'pat2token'.padEnd(32, 'k'), ArketaStaffId: 'arketa_pat2', ArketaRole: STAFF_ALL });
const secret = 'Zelda Client';
const week = (extra) => JSON.stringify({ updated: 'now', secretTopLevel: secret, days: [{ date: '2026-12-17', label: 'Thu 12/17', notes: secret,
  shifts: [{ who: 'Robin', start: '09:00', end: '13:00', phone: '555-0100' }],
  sessions: [
    { kind: 'group', name: 'Reformer Flow', start: '08:00', dur: 50, instructor: 'Lee', instructorId: 'arketa_lee', cap: 8, booked: 6, wait: 1, roster: [secret] },
    { kind: 'private', name: 'Private with ' + secret, start: '09:00', dur: 55, instructor: 'Pat', instructorId: 'arketa_pat', client: secret, clientEmail: 'z@example.com' },
    { kind: 'duet', name: 'Duet', start: '10:00', dur: 55, instructor: 'Lee', instructorIds: ['arketa_lee', 'arketa_gwen'], client: secret + ' and Yuri Client' },
    { kind: 'virtual', name: 'Virtual', start: '11:00', dur: 55, instructor: 'Robin', instructorId: 'arketa_robin', client: 'Xena Client' },
    { kind: 'private', name: 'Private', start: '12:00', dur: 55, instructor: 'Pat', client: 'Wren Client' }].concat(extra || []) }] });
const serve = (text) => { cache = {}; files = [file('studio-today-' + stamp(0) + '-1300.json', text)]; };
w.ctx.DriveApp = { getFolderById: () => ({ searchFiles: () => { let i = 0; return { hasNext: () => i < files.length, next: () => files[i++] }; } }) };
serve(week());
const raw = (who) => JSON.stringify(today(who));
const sess = (who) => today(who).week.days[0].sessions;
const clientFree = (who) => !/Client|z@example\.com|555-0100/.test(raw(who));

ok('the role table only holds all, own or none', Object.values(ROLES).every((v) => ['all', 'own', 'none'].includes(v)) && ROLES.admin === 'all' && ROLES.manager === 'all' && !!STAFF_ALL && !!STAFF_OWN && !!STAFF_NONE);
ok('an apprentice gets no client details on sessions they do not teach', today(apprentice).ok && clientFree(apprentice), raw(apprentice).slice(0, 120));
ok('everyone still gets every session, time, kind and instructor for the availability timeline',
  sess(books).length === 5 && sess(books).map((s) => s.kind + s.start + s.instructor).join() === 'group08:00Lee,private09:00Pat,duet10:00Lee,virtual11:00Robin,private12:00Pat');
ok('class spots booked and waiting stay, rosters do not', sess(apprentice)[0].cap === 8 && sess(apprentice)[0].booked === 6 && sess(apprentice)[0].wait === 1 && sess(apprentice)[0].roster === undefined);
ok('a private that is not theirs gets a plain title', sess(apprentice)[1].name === 'Private' && sess(apprentice)[2].name === 'Duet' && sess(apprentice)[3].name === 'Virtual private');
ok('shifts keep who and when, and nothing else', JSON.stringify(today(apprentice).week.days[0].shifts) === '[{"who":"Robin","start":"09:00","end":"13:00"}]');
ok('an instructor sees the client on their own private, matched by Arketa staff id', sess(pat)[1].client === secret && sess(pat)[1].clientEmail === 'z@example.com');
ok('an instructor sees no other instructor\'s clients', sess(pat)[2].client === undefined && sess(pat)[3].client === undefined && raw(pat).indexOf('Xena') === -1);
ok('a session with no staff id belongs to nobody, even with a matching name', sess(pat)[4].client === undefined && raw(pat).indexOf('Wren') === -1);
ok('two people with the same first name never see each other\'s clients', clientFree(namesake));
ok('an apprentice who teaches a private sees that client and no other', sess(teachingApprentice)[3].client === 'Xena Client' && raw(teachingApprentice).indexOf('Zelda') === -1);
ok('a co-taught session counts for each listed instructor', sess(guest)[2].client.indexOf('Yuri') !== -1 && sess(guest)[1].client === undefined);
ok('an Arketa role with View Privates off gets nothing, even on a session listing them', (() => { serve(week([{ kind: 'private', start: '13:00', dur: 55, instructor: 'Bo', instructorId: 'arketa_bo', client: 'Vic Client' }])); const r = clientFree(books); serve(week()); return r; })());
ok('Arketa admins get the whole schedule as it is', raw(owner).indexOf('Wren') !== -1 && sess(owner)[1].client === secret && today(owner).week.days[0].notes === secret);
ok('Arketa managers get the whole schedule as it is', sess(manager)[1].client === secret && sess(manager)[4].client === 'Wren Client');
ok('bulletin rights are not client access: an app admin or poster not linked to Arketa gets nothing', clientFree(adam) && clientFree(poster));
ok('an Arketa role the server does not know gets nothing', clientFree(unknownRole));
ok('a role without a staff id gets nothing, even admin', clientFree(noId));
ok('a team member not linked to Arketa gets nothing', clientFree(molly));
ok('the role is checked on every request, so a change in the Sheet applies at once', (() => { const t = w.tables.Team.find((x) => x.PersonId === apprentice.PersonId); t.ArketaRole = 'admin'; const up = sess(apprentice)[1].client === secret; t.ArketaRole = STAFF_ALL; return up && clientFree(apprentice); })());
ok('the cached copy on the server stays complete, so each person is filtered on every request', (cache.today || '').indexOf('Zelda') !== -1);
ok('the Arketa link is never sent to the phone or shown in the Team view', !/ArketaStaffId|arketa_olive/.test(JSON.stringify(w.call(owner, { action: 'boot', quiet: true }))) && !/arketa_/.test(JSON.stringify(w.call(adam, { action: 'team' }))));

const fail = out.filter((l) => l.startsWith('FAIL'));
console.log(out.join('\n')); console.log('today ' + (out.length - fail.length) + ' passed, ' + fail.length + ' failed');
