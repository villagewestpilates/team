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

// Private client names: the server decides who gets them. Hiding them on screen is not enough, because the reply lands on the phone.
// Everyone below is made up. "Pat" teaches the privates; a second Pat-less member shares a first name with nobody.
const pat = w.person('Pat', 'member', false), apprentice = w.person('Aubrey', 'member', true), poster = w.person('Charlotte', 'poster', false),
  posterNoTools = w.person('Nico', 'poster', false, { EditTools: false }), adminNoTools = w.person('Ada', 'admin', false, { EditTools: false }),
  teachingApprentice = w.person('Robin', 'member', true);
const secret = 'Zelda Client';
const week = () => JSON.stringify({ updated: 'now', secretTopLevel: secret, days: [{ date: '2026-12-17', label: 'Thu 12/17', notes: secret,
  shifts: [{ who: 'Robin', start: '09:00', end: '13:00', phone: '555-0100' }],
  sessions: [
    { kind: 'group', name: 'Reformer Flow', start: '08:00', dur: 50, instructor: 'Lee', cap: 8, booked: 6, wait: 1, roster: [secret] },
    { kind: 'private', name: 'Private with ' + secret, start: '09:00', dur: 55, instructor: 'Pat', client: secret, clientEmail: 'z@example.com' },
    { kind: 'duet', name: 'Duet', start: '10:00', dur: 55, instructor: 'Lee', client: secret + ' and Yuri Client' },
    { kind: 'virtual', name: 'Virtual', start: '11:00', dur: 55, instructor: 'Robin', client: 'Xena Client' }] }] });
cache = {}; files = [file('studio-today-' + stamp(0) + '-1300.json', week())];
w.ctx.DriveApp = { getFolderById: () => ({ searchFiles: () => { let i = 0; return { hasNext: () => i < files.length, next: () => files[i++] }; } }) };
const raw = (who) => JSON.stringify(today(who));
const sess = (who) => today(who).week.days[0].sessions;
ok('an apprentice gets no client name anywhere in the reply', today(apprentice).ok && raw(apprentice).indexOf('Client') === -1 && raw(apprentice).indexOf('z@example.com') === -1, raw(apprentice).slice(0, 120));
ok('an apprentice still gets every session, time, room-relevant kind and instructor for the availability timeline',
  sess(apprentice).length === 4 && sess(apprentice).map((s) => s.kind + s.start + s.instructor).join() === 'group08:00Lee,private09:00Pat,duet10:00Lee,virtual11:00Robin');
ok('an apprentice still gets class spots booked and waiting', sess(apprentice)[0].cap === 8 && sess(apprentice)[0].booked === 6 && sess(apprentice)[0].wait === 1 && sess(apprentice)[0].roster === undefined);
ok('a private that is not theirs gets a plain title', sess(apprentice)[1].name === 'Private' && sess(apprentice)[2].name === 'Duet' && sess(apprentice)[3].name === 'Virtual private');
ok('shifts keep who and when, and nothing else', JSON.stringify(today(apprentice).week.days[0].shifts) === '[{"who":"Robin","start":"09:00","end":"13:00"}]');
ok('a team member who does not teach a private gets no client name', raw(molly).indexOf('Client') === -1);
ok('a poster without editing tools gets no client name', raw(posterNoTools).indexOf('Client') === -1);
ok('the instructor sees the client on their own private, and only there', sess(pat)[1].client === secret && sess(pat)[1].clientEmail === 'z@example.com' && sess(pat)[2].client === undefined && sess(pat)[3].client === undefined && raw(pat).indexOf('Xena') === -1);
ok('an apprentice who teaches a private sees that client and no other', sess(teachingApprentice)[3].client === 'Xena Client' && sess(teachingApprentice)[1].client === undefined && raw(teachingApprentice).indexOf('Zelda') === -1);
ok('an admin gets the whole schedule as it is', raw(adam).indexOf('Zelda') !== -1 && sess(adam)[1].client === secret && sess(adam)[2].client.indexOf('Yuri') !== -1 && today(adam).week.days[0].notes === secret);
ok('an admin with editing tools off still sees client names', sess(adminNoTools)[1].client === secret);
ok('studio management (poster with editing tools) gets the whole schedule', sess(poster)[1].client === secret && sess(poster)[3].client === 'Xena Client');
const pat2 = w.person('Pat', 'member', false, { PersonId: 'p_pat2', Name: 'Pat Other', Token: 'pat2token'.padEnd(32, 'k') });
ok('two people with the same first name do not see each other\'s clients', raw(pat).indexOf('Zelda') === -1 && raw(pat2).indexOf('Zelda') === -1);
w.tables.Team.find((t) => t.PersonId === 'p_pat2').Deactivated = true;
ok('once the other is gone, the instructor sees their own client again', sess(pat)[1].client === secret);
w.tables.Team.find((t) => t.PersonId === 'p_pat2').Deactivated = false;
ok('a full-name match still works when the first name is shared', (() => { files = [file('studio-today-' + stamp(0) + '-1301.json', week().replace('"instructor":"Pat"', '"instructor":"Pat Test"'))]; cache = {}; return sess(pat)[1].client === secret && raw(pat2).indexOf('Zelda') === -1; })());
ok('the cached copy on the server stays complete, so each person is filtered on every request', (cache.today || '').indexOf('Zelda') !== -1);

const fail = out.filter((l) => l.startsWith('FAIL'));
console.log(out.join('\n')); console.log('today ' + (out.length - fail.length) + ' passed, ' + fail.length + ' failed');
