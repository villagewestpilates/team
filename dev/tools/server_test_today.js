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
// Studio management flag for Today's Team: Arketa role only, linked by staff id, unknown means no.
const MG = vm.runInContext('ARKETA_MANAGEMENT', w.ctx), LEAD = Object.keys(MG).find((k) => k !== 'admin' && k !== 'manager');
const mgr = (extra) => w.call(w.person('M' + Math.random().toString(36).slice(2, 8), 'member', false, extra), { action: 'boot', quiet: true }).me.manager;
ok('an Arketa admin linked by staff id is management', mgr({ ArketaStaffId: 's1', ArketaRole: 'admin' }) === true);
ok('the Lead Instructor role is management', mgr({ ArketaStaffId: 's2', ArketaRole: LEAD }) === true && !!LEAD);
ok('any other role is not management', mgr({ ArketaStaffId: 's3', ArketaRole: 'instructor_role' }) === false && mgr({ ArketaStaffId: 's4', ArketaRole: 'apprentice_role' }) === false);
ok('an unknown role, or a role without a staff id, is not management', mgr({ ArketaStaffId: 's5', ArketaRole: 'nobody' }) === false && mgr({ ArketaRole: 'admin' }) === false);
ok('app admin or posting rights alone are not management', w.call(adam, { action: 'boot', quiet: true }).me.manager === false);

const fail = out.filter((l) => l.startsWith('FAIL'));
console.log(out.join('\n')); console.log('today ' + (out.length - fail.length) + ' passed, ' + fail.length + ' failed');
