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

// At launch only management may open it, by Arketa role (owner, 2026-12-28)
{
  const w2 = makeWorld(); w2.ctx.console = { error() {}, log() {} };
  const full = Object.keys(vm.runInContext('TODAY_FULL_ROLES', w2.ctx)), other = Object.keys(vm.runInContext('ARKETA_PRIVATES', w2.ctx)).filter(k => !full.includes(k));
  let read = 0; w2.ctx.studioTodayRaw_ = () => { read++; return good('x'); }; w2.ctx.CacheService = { getScriptCache: () => ({ get: () => null, put() {} }) };
  w2.tables.Resources.push({ ResourceId: 't', Title: 'Studio Today', Url: vm.runInContext('TODAY_OLD_PAGE', w2.ctx) + 'exec', Section: 'Essentials', Audience: 'everyone', SortOrder: 1 }, { ResourceId: 'h', Title: 'Handbook', Url: 'https://example.com/h', Section: 'Essentials', Audience: 'everyone', SortOrder: 2 });
  const sees = p => { const b = w2.call(p, { action: 'boot', quiet: true }); return w2.call(p, { action: 'today' }).ok + ':' + b.resources.map(x => x.screen || x.title).join('+'); };
  const lead = full.map((k, i) => w2.person('Lead' + i, 'member', false, { ArketaStaffId: 'a' + i, ArketaRole: k })), rest = other.map((k, i) => w2.person('Rest' + i, 'member', i % 2 === 0, { ArketaStaffId: 'b' + i, ArketaRole: k }));
  const odd = [w2.person('Post', 'poster', false), w2.person('Appadmin', 'admin', false), w2.person('Noid', 'admin', false, { ArketaRole: 'admin' })];
  ok('at launch, management opens Studio Today', lead.length === 3 && lead.every(p => sees(p) === 'true:today+Handbook'));
  const n = read; ok('...and every other role, app admins without an Arketa management role included, is refused and never sees the entry', rest.length === 5 && rest.concat(odd).every(p => sees(p) === 'false:Handbook'), rest.concat(odd).map(sees).join());
  ok('...before the schedule is read', read === n);
}
// The rest checks what the team would see when it is opened to everyone
vm.runInContext("TODAY_FOR = 'team'", w.ctx);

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
const FULL = vm.runInContext('TODAY_FULL_ROLES', w.ctx);
const roleWith = (v, not) => Object.keys(ROLES).find((k) => ROLES[k] === v && !(not || []).includes(k) && !FULL[k]);
const STAFF_ALL = roleWith('all'), STAFF_OWN = roleWith('own'), STAFF_NONE = roleWith('none');
const STAFF_LEAD = Object.keys(FULL).find((k) => k !== 'admin' && k !== 'manager');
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


// The Lead Instructor role sees the whole schedule; the role table only holds roles that exist.
const lead = w.person('Lena', 'member', false, link('arketa_lena', STAFF_LEAD));
ok('the Lead Instructor role is in the table with a full view', !!STAFF_LEAD && ROLES[STAFF_LEAD] === 'all' && sess(lead)[1].client === secret && sess(lead)[4].client === 'Wren Client');
ok('every role with a full view has an all ceiling', Object.keys(FULL).every((k) => ROLES[k] === 'all'));
ok('Arketa\'s own-privates instructor roles are own, never all', Object.keys(ROLES).filter((k) => ROLES[k] === 'own').length >= 2);
ok('a manager-style full view is never given to an unknown role', !FULL.role_nobody_has && clientFree(unknownRole));

// Co-teaching: names on a group class only when the sign-up sheet verifiably puts the apprentice there. All names made up.
const cot = (who, extra) => w.person(who, 'member', true, Object.assign({ CoTeach: true }, link('arketa_' + who.toLowerCase(), STAFF_ALL), extra || {}));
const casey = cot('Casey'), noCo = w.person('Devon', 'member', true, link('arketa_devon', STAFF_ALL)), twin1 = cot('Jo'), twin2 = w.person('Jo', 'member', false, { PersonId: 'p_jo2', Name: 'Jo Two', Token: 'jo2token'.padEnd(32, 'j') });
let claims = [];
w.ctx.coteachTabs_ = () => [{ tab: 'December 26', ym: '2026-12', label: 'December 2026', names: [], rows: claims }];
const claim = (time, lead, who, date) => ({ row: 15, date: date || '2026-12-17', time, name: 'Reformer Flow', lead, who });
const coWeek = (more) => week([{ kind: 'group', name: 'Mat', start: '08:00', dur: 50, instructor: 'Sam', instructorId: 'arketa_sam', cap: 8, booked: 3, roster: ['Quinn Client'] }].concat(more || []));
const groupRoster = (who) => sess(who).filter((s) => s.kind === 'group').map((s) => (s.roster || []).join('+'));
serve(coWeek());
claims = [claim('08:00', 'Lee', 'Casey')];
ok('an apprentice sees the roster of a group class they verifiably co-teach, and no other', groupRoster(casey).join() === secret + ',' && raw(casey).indexOf('Quinn') === -1 && raw(casey).indexOf('Wren') === -1, groupRoster(casey).join());
ok('the sheet\'s 12-hour time and full lead name still match', (() => { claims = [claim('8:00 AM', 'Lee Lastname', 'casey')]; const r = groupRoster(casey).join() === secret + ','; return r; })());
ok('a claim with the wrong lead shows nothing', (() => { claims = [claim('08:00', 'Morgan', 'Casey')]; return clientFree(casey); })());
ok('a claim on another day or time shows nothing', (() => { claims = [claim('08:00', 'Lee', 'Casey', '2026-12-18'), claim('08:30', 'Lee', 'Casey')]; return clientFree(casey); })());
ok('an open or blank claim shows nothing', (() => { claims = [claim('08:00', 'Lee', 'Available'), claim('08:00', 'Lee', '')]; return clientFree(casey); })());
ok('someone else\'s claim shows nothing', (() => { claims = [claim('08:00', 'Lee', 'Robin')]; return clientFree(casey); })());
ok('a claim matching two group classes at once shows nothing', (() => { serve(coWeek([{ kind: 'group', name: 'Reformer Two', start: '08:00', dur: 50, instructor: 'Lee Other', cap: 8, booked: 2, roster: ['Tess Client'] }])); claims = [claim('08:00', 'Lee', 'Casey')]; const r = clientFree(casey); serve(coWeek()); return r; })());
ok('a claim never opens a private, even at a matching time', (() => { claims = [claim('09:00', 'Pat', 'Casey')]; return clientFree(casey); })());
ok('an apprentice with co-teaching off gets nothing from a claim', (() => { claims = [claim('08:00', 'Lee', 'Devon')]; return clientFree(noCo); })());
ok('a first name shared with another active team member gets nothing', (() => { claims = [claim('08:00', 'Lee', 'Jo')]; return clientFree(twin1); })());
ok('an apprentice not linked to Arketa gets nothing from a claim', (() => { const t = w.tables.Team.find((x) => x.PersonId === casey.PersonId); const id = t.ArketaStaffId; t.ArketaStaffId = ''; claims = [claim('08:00', 'Lee', 'Casey')]; const r = clientFree(casey); t.ArketaStaffId = id; return r; })());
ok('if the sign-up sheet cannot be read, nobody gets co-taught names', (() => { claims = [claim('08:00', 'Lee', 'Casey')]; w.ctx.coteachTabs_ = () => { throw new Error('no sheet'); }; const r = clientFree(casey); return r; })());
ok('non-apprentices never get names from the sheet', (() => { w.ctx.coteachTabs_ = () => [{ rows: [claim('08:00', 'Lee', 'Pat')] }]; return sess(pat)[0].roster === undefined; })());

// Studio management flag for Today's Team: Arketa role only, linked by staff id, unknown means no.
const MG = vm.runInContext('TODAY_FULL_ROLES', w.ctx), LEAD = Object.keys(MG).find((k) => k !== 'admin' && k !== 'manager');
const mgr = (extra) => w.call(w.person('M' + Math.random().toString(36).slice(2, 8), 'member', false, extra), { action: 'boot', quiet: true }).me.manager;
ok('an Arketa admin linked by staff id is management', mgr({ ArketaStaffId: 's1', ArketaRole: 'admin' }) === true);
ok('the Lead Instructor role is management', mgr({ ArketaStaffId: 's2', ArketaRole: LEAD }) === true && !!LEAD);
ok('any other role is not management', mgr({ ArketaStaffId: 's3', ArketaRole: 'instructor_role' }) === false && mgr({ ArketaStaffId: 's4', ArketaRole: 'apprentice_role' }) === false);
ok('an unknown role, or a role without a staff id, is not management', mgr({ ArketaStaffId: 's5', ArketaRole: 'nobody' }) === false && mgr({ ArketaRole: 'admin' }) === false);
ok('app admin or posting rights alone are not management', w.call(adam, { action: 'boot', quiet: true }).me.manager === false);

// Rooms: only Arketa's room id places a session in a studio. The ids are read from the server code, so none are written here.
const ROOMS = vm.runInContext('TODAY_ROOMS', w.ctx), GROUP_ID = Object.keys(ROOMS).find((k) => ROOMS[k] === 'group'), PRIV_ID = Object.keys(ROOMS).find((k) => ROOMS[k] === 'private');
w.ctx.coteachTabs_ = () => [];
serve(JSON.stringify({ updated: 'now', days: [{ date: '2026-12-17', label: 'Thu 12/17', sessions: [
  { kind: 'group', name: 'Mat', start: '08:00', dur: 50, instructor: 'Lee', roomId: GROUP_ID },
  { kind: 'private', name: 'Private', start: '09:00', dur: 55, instructor: 'Pat', roomId: PRIV_ID, client: secret },
  { kind: 'virtual', name: 'Virtual private', start: '10:00', dur: 55, instructor: 'Pat', roomId: '' },
  { kind: 'private', name: 'Private', start: '11:00', dur: 55, instructor: 'Pat' },
  { kind: 'private', name: 'Private', start: '12:00', dur: 55, instructor: 'Pat', roomId: 'someOtherRoom', room: 'group' }] }] }));
const roomsOf = (who) => sess(who).map((s) => s.room || '-').join();
ok('the two studios are the only rooms the server knows', Object.keys(ROOMS).length === 2 && !!GROUP_ID && !!PRIV_ID);
ok('sessions get group or private from the Arketa room id, for every role', roomsOf(books) === 'group,private,-,-,-' && roomsOf(owner) === 'group,private,-,-,-', roomsOf(books));
ok('a virtual session, a missing id or an unknown id gets no room, and a room written in the file is not trusted', roomsOf(apprentice) === 'group,private,-,-,-');
ok('the room never opens client details', clientFree(apprentice));

const fail = out.filter((l) => l.startsWith('FAIL'));
console.log(out.join('\n')); console.log('today ' + (out.length - fail.length) + ' passed, ' + fail.length + ' failed');
