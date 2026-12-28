// Team directory checks: runs the real server code in memory. Every person and number is made up.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const w = makeWorld(); const logged = []; w.ctx.console = { log: (...a) => logged.push(a.join(' ')), error: (...a) => logged.push(a.join(' ')) };
// Google Sheets turns text that looks like a number or a date into one. Do the same here, so nothing relies on text staying text.
const put = w.ctx.appendRows_; w.ctx.appendRows_ = (name, rows) => put(name, rows.map(o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v !== 'string' ? v : /^\d+$/.test(v) ? Number(v) : /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v) : v]))));
const POLICY = vm.runInContext('DIR_POLICY', w.ctx), ROLES = vm.runInContext('DIR_ROLES', w.ctx);
const role = title => Object.keys(ROLES).find(k => ROLES[k] === title);
const INSTRUCTOR = role('Instructor'), APPRENTICE = role('Apprentice Instructor'), LEAD = role('Lead Instructor');
const link = (n, arketaRole, extra) => Object.assign({ ArketaStaffId: 'arketa_' + n, ArketaRole: arketaRole, Mobile: '(443) 555-01' + String(n).padStart(2, '0') }, extra);
const ask = (who, action, extra) => w.call(who, Object.assign({ action }, extra));
const agree = who => { const s = ask(who, 'directorySetup'); return ask(who, 'directoryConfirm', { agree: true, policy: s.policy, phone: s.phone }); };
const names = who => { const r = ask(who, 'directory'); return r.ok ? r.people.map(p => p.name.split(' ')[0]).sort().join() : r.code + ':' + r.directory; };

const olive = w.person('Olive', 'admin', false, link(1, 'admin', { Title: 'Owner' })), lee = w.person('Lee', 'member', true, link(2, LEAD)), ivy = w.person('Ivy', 'member', false, link(3, INSTRUCTOR, { Mobile: 4435550103 })),
  ann = w.person('Ann', 'member', true, link(4, APPRENTICE)), ned = w.person('Ned', 'member', false, link(5, INSTRUCTOR)), nora = w.person('Nora', 'member', false, link(6, INSTRUCTOR, { Mobile: '' })), zed = w.person('Zed', 'member', false, link(7, INSTRUCTOR, { Mobile: '555-0107' }));
const refused = {
  'a shared front desk login': w.person('Desk', 'member', false, link(10, '8c1c0f5d0desk')), 'a test account': w.person('Testy', 'admin', false, link(11, 'admin', { IsTest: true })), 'an unknown role': w.person('Uma', 'admin', false, link(12, 'role_nobody_has')),
  'a role that is only a word the language knows': w.person('Con', 'member', false, link(13, 'constructor')), 'no role': w.person('Rae', 'admin', false, link(14, '')), 'no staff id, even with app admin': w.person('Nia', 'admin', false, link(15, 'admin', { ArketaStaffId: '' }))
};
const gone = w.person('Gia', 'member', false, link(20, INSTRUCTOR, { Deactivated: true }));

// Before anyone confirms
ok('nobody can open it before confirming', [olive, lee, ivy, ann].every(p => names(p) === 'setup:needed') && names(nora) === 'setup:nophone' && names(zed) === 'setup:nophone');
let r = ask(ivy, 'directorySetup'); ok('setup shows only your own name, number and photo', r.ok && Object.keys(r).sort().join() === 'directory,name,ok,phone,photo,policy' && r.phone === '+14435550103' && r.policy === POLICY, JSON.stringify(r));
ok('agreeing needs the box, the current wording and the number you were shown', ask(ivy, 'directoryConfirm', { policy: POLICY, phone: r.phone }).code === 'invalid' && ask(ivy, 'directoryConfirm', { agree: 'yes', policy: POLICY, phone: r.phone }).code === 'invalid' && ask(ivy, 'directoryConfirm', { agree: true, policy: 'old', phone: r.phone }).code === 'changed' && ask(ivy, 'directoryConfirm', { agree: true, policy: POLICY, phone: '+14435559999' }).code === 'changed' && ask(ivy, 'directoryConfirm', { agree: true }).code === 'changed' && !w.tables.DirectoryLog.length);
for (const [what, p] of Object.entries(refused)) ok(what + ' is refused everywhere', names(p) === 'forbidden:none' && ask(p, 'directorySetup').code === 'forbidden' && ask(p, 'directoryConfirm', { agree: true, policy: POLICY, phone: p.Mobile }).code === 'forbidden' && ask(p, 'directoryDispute', { phone: p.Mobile }).code === 'forbidden');
ok('a deactivated person and a wrong link are refused before anything is read', ['directory', 'directorySetup', 'directoryConfirm', 'directoryDispute'].every(a => ask(gone, a).code === 'auth' && ask({ Token: 'nope'.padEnd(32, 'x') }, a).code === 'auth'));
// Even if a confirmation row exists for them
[...Object.values(refused), gone].forEach(p => put('DirectoryLog', [{ PersonId: p.PersonId, ArketaStaffId: p.ArketaStaffId, Kind: 'confirmed', PolicyVersion: POLICY, Phone: p.Mobile, At: new Date() }]));
ok('...and a stray confirmation does not let them in', Object.values(refused).every(p => names(p) === 'forbidden:none'));

// Agreeing
const ALL = 'Ann,Ivy,Lee,Ned,Nora,Olive,Zed';
ok('the first person to confirm sees every active team member, confirmed or not', agree(ivy).directory === 'ok' && names(ivy) === ALL, names(ivy));
{ const seen = ask(ivy, 'directory').people, num = n => seen.find(p => p.name.startsWith(n)).phone;
  ok('...with the numbers on file, and none for a missing or broken one', num('Lee') === '+14435550102' && num('Nora') === '' && num('Zed') === '');
  ok('...and never a shared, test, unlinked or deactivated account', !/Desk|Testy|Uma|Con|Rae|Nia|Gia/.test(names(ivy))); }
const row = w.tables.DirectoryLog.filter(x => x.PersonId === ivy.PersonId); agree(ivy);
ok('the record holds the staff id, the wording version, the number and the time, once', row.length === 1 && row[0].ArketaStaffId === 'arketa_3' && row[0].PolicyVersion === POLICY && !isNaN(new Date(row[0].At)) && w.tables.DirectoryLog.filter(x => x.PersonId === ivy.PersonId).length === 1);
[olive, lee, ann, ned].forEach(agree);
ok('management, instructors and apprentices all see the same list', [olive, lee, ivy, ann].every(p => names(p) === ALL), names(ann));
w.tables.Portraits.push({ PersonId: ivy.PersonId, Data: 'data:image/jpeg;base64,AAAA' }, { PersonId: ned.PersonId, Data: 'https://example.com/private.jpg' }, { PersonId: lee.PersonId, Data: 'data:image/svg+xml;base64,AAAA' });
r = ask(ann, 'directory'); const by = n => r.people.find(p => p.name.startsWith(n));
ok('only the name, title, number and photo are sent', r.people.every(p => Object.keys(p).filter(k => k !== 'me').sort().join() === 'name,phone,photo,title') && Object.keys(r).join() === 'ok,people' && r.people.filter(p => p.me).length === 1 && !/@example|arketa_|token|p_ivy/i.test(JSON.stringify(r)));
ok('titles: the Team tab\'s own first, otherwise from the Arketa role; someone with two roles is listed once', by('Lee').title === 'Lead Instructor' && by('Olive').title === 'Owner' && by('Ivy').title === 'Instructor' && by('Ann').title === 'Apprentice Instructor' && r.people.filter(p => /^Lee/.test(p.name)).length === 1);
ok('only small embedded pictures are used, never links', by('Ivy').photo === 'data:image/jpeg;base64,AAAA' && by('Ned').photo === '' && by('Lee').photo === '');
ok('a leadership title grants nothing', !w.call(lee, { action: 'team' }).ok && !w.call(lee, { action: 'saveContacts', contacts: [{ phone: '4435550100', primary: true }] }).ok);
w.person('Ivytwo', 'member', false, { ArketaStaffId: 'arketa_3', ArketaRole: INSTRUCTOR, Mobile: '4435550103' }); put('DirectoryLog', [{ PersonId: 'p_ivytwo', ArketaStaffId: 'arketa_3', Kind: 'confirmed', PolicyVersion: POLICY, Phone: '+14435550103' }]);
ok('two rows for one staff id show once', names(ann) === ALL);
w.tables.Team.find(t => t.PersonId === 'p_ivytwo').Deactivated = true;

// Changes
const shown = p => { const x = ask(ann, 'directory').people.find(y => y.name.startsWith(p.FirstName || p.Name.split(' ')[0])); return x && x.phone; };
const team = p => w.tables.Team.find(t => t.PersonId === p.PersonId);
team(ned).Mobile = '4435550166'; ok('a changed number shows right away, and that person is asked to confirm it', names(ann) === ALL && shown(ned) === '+14435550166' && names(ned) === 'setup:changed');
agree(ned); ok('...and is let back in once they do', names(ned) === ALL && shown(ned) === '+14435550166');
r = ask(ned, 'directoryDispute', { phone: '+14435550166' }); ok('reporting a wrong number hides the number at once, keeps the name, and closes the directory for that person', r.directory === 'disputed' && names(ann) === ALL && shown(ned) === '' && names(ned) === 'setup:disputed');
ok('...without changing the number on file', team(ned).Mobile === '4435550166');
team(ned).Mobile = '4435550177'; ok('a corrected number shows again', shown(ned) === '+14435550177' && names(ned) === 'setup:changed' && agree(ned).directory === 'ok');
team(ned).ArketaStaffId = 'arketa_someone_else'; ok('a confirmation belongs to one staff id', names(ned) === 'setup:needed' && names(ann) === ALL);
team(ivy).Deactivated = true; ok('deactivating someone removes them and closes it on their next request', names(ann) === 'Ann,Lee,Ned,Nora,Olive,Zed' && ask(ivy, 'directory').code === 'auth');
vm.runInContext("DIR_POLICY = 'v2099-01-01'", w.ctx); ok('new wording asks everyone again', names(ann) === 'setup:needed' && names(olive) === 'setup:needed'); vm.runInContext('DIR_POLICY = ' + JSON.stringify(POLICY), w.ctx);

// Titles are words only: changing one changes nothing about what a person can see or do
{
  const can = p => JSON.stringify([w.call(p, { action: 'boot', quiet: true }), w.call(p, { action: 'team' }), w.call(p, { action: 'savePost', post: {} }), w.call(p, { action: 'saveResource', resource: { title: 'x', section: 'y' } }).code, w.call(p, { action: 'today' })].map(x => x && typeof x === 'object' ? { ok: x.ok, code: x.code, me: x.me, canPost: x.canPost, people: x.people && x.people.length } : x));
  const before = [lee, ann].map(can);
  for (const t of ['Founder & CEO', 'Studio Manager', 'admin', 'manager', 'Lead Instructor', '']) { [lee, ann].forEach(p => { team(p).Title = t; }); ok('title "' + t + '" changes no access', [lee, ann].map(can).join() === before.join()); }
  const kept = team(olive).Title; team(olive).Title = 'Apprentice Instructor'; ok('...and a smaller title takes nothing away', w.call(olive, { action: 'team' }).ok); team(olive).Title = kept;
}

// The rest of the app
const boot = who => w.call(who, { action: 'boot', quiet: true });
ok('opening the app says where you stand, and carries nobody\'s number', boot(ann).me.directory === 'ok' && boot(nora).me.directory === 'nophone' && boot(refused['no role']).me.directory === 'none' && [ann, olive].every(p => !/55501\d\d/.test(JSON.stringify(boot(p)))));
const save = (who, person) => w.call(who, { action: 'savePerson', person }); const base = { id: ann.PersonId, name: 'Ann Test', email: 'ann@example.com', role: 'member', apprentice: true };
ok('only admins can change a number or title', save(ann, Object.assign({ mobile: '4435550188' }, base)).code === 'forbidden');
ok('an admin\'s wrong number is caught', save(olive, Object.assign({ mobile: '555' }, base)).code === 'invalid');
ok('an older app that sends neither leaves both alone', save(olive, base).ok && team(ann).Mobile === '(443) 555-0104');
ok('an admin\'s change shows right away', save(olive, Object.assign({ mobile: '443 555 0188', title: ' Second  Year ' }, base)).ok && team(ann).Mobile === '+14435550188' && team(ann).Title === 'Second Year' && ask(olive, 'directory').people.find(p => p.name.startsWith('Ann')).phone === '+14435550188' && names(ann) === 'setup:changed');
ok('no name or number is written to the server log', !/555|Test/.test(logged.join('\n')), logged.join(' | '));
console.log(out.join('\n'));
console.log('directory server pass=' + out.filter(l => l.startsWith('PASS')).length + ' fail=' + out.filter(l => l.startsWith('FAIL')).length);
