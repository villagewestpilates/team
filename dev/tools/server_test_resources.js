// Resources: who sees what, decided by the server from each person's Arketa role. Made-up people and links.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const w = makeWorld();
const ROLE = { lead: '26bd1cd92c1f4b4eaeca6d27bbb1e8e0', instr: '35dc4de4c42440208e97079fc0309306', appr: 'a570d07be8d148b2b39962f96b9afa6e', guest: '5b65e20091ec403c9565eaf78a016a39',
  mkt: '0cb088ac479b4a2cb2aedb1430932036', desk: '829bb4c26916489d9e975771d5b90ccc', books: '276cbe8c388d47bd8bb3fd3677ad0fb9' };
const link = (role, id) => ({ ArketaRole: role, ArketaStaffId: id || 'staff_' + role.slice(0, 6) });
const owner = w.person('Olive', 'admin', false, link('admin', 's_olive'));                      // app admin with tools
const viewer = w.person('Vera', 'admin', false, Object.assign({ EditTools: false }, link('admin', 's_vera')));
const lead = w.person('Leah', 'member', false, link(ROLE.lead, 's_leah'));
const inst = w.person('Ian', 'member', false, link(ROLE.instr, 's_ian'));
const appr = w.person('Ada', 'member', true, link(ROLE.appr, 's_ada'));
const guest = w.person('Gus', 'member', false, link(ROLE.guest, 's_gus'));
const mkt = w.person('Mia', 'poster', false, Object.assign({ EditTools: true }, link(ROLE.mkt, 's_mia')));
const desk = w.person('Desk', 'member', false, link(ROLE.desk, 's_desk'));
const books = w.person('Bo', 'member', false, link(ROLE.books, 's_bo'));
const none = w.person('Nell', 'member', false);                                                  // no Arketa link
const noId = w.person('Nico', 'member', false, { ArketaRole: ROLE.instr });                      // role but no staff id
const adminRoleOnly = w.person('Arlo', 'admin', false, { EditTools: false });                    // app admin, no Arketa link
const tickOnly = w.person('Tia', 'member', true);                                                // Apprentices tick, no Arketa link
const R = (id, aud, url) => ({ ResourceId: id, Title: id, Url: url === undefined ? 'https://example.com/' + id : url, Section: 'S', Audience: aud, SortOrder: Number(id.slice(1)), Archived: false });
w.tables.Resources.push(R('r1', 'everyone'), R('r2', 'studio'), R('r3', 'instructors'), R('r4', 'apprentices'), R('r5', 'leadership'), R('r6', 'admins'), R('r7', 'mystery'), R('r8', 'everyone', ''), Object.assign(R('r9', 'everyone'), { Archived: true }));
const ids = who => w.call(who, { action: 'boot', quiet: true }).resources.map(r => r.id).join();
const expect = [
  ['Arketa Admin, no editing tools', viewer, 'r1,r2,r3,r4,r5,r6,r7'],
  ['Lead Instructor', lead, 'r1,r2,r3,r4,r5,r6,r7'],
  ['VWP Instructor', inst, 'r1,r2,r3'],
  ['Apprentice Instructor with the Apprentices tick', appr, 'r1,r2,r3,r4'],
  ['Guest Instructor', guest, 'r1,r2,r3'],
  ['Marketing sees what an instructor sees', mkt, 'r1,r2,r3'],
  ['Front Desk iPad', desk, 'r1,r2'],
  ['Bookkeeping', books, 'r1'],
  ['no Arketa link', none, 'r1'],
  ['an Arketa role with no staff id', noId, 'r1'],
  ['app admin with no Arketa link: only what admins who follow the apprentices get (oversees_)', adminRoleOnly, 'r1,r4'],
  ['Apprentices tick with no Arketa link', tickOnly, 'r1,r4']
];
expect.forEach(([name, who, want]) => { const got = ids(who); ok('resources: ' + name + ' sees ' + want, got === want, got); });
ok('resources: an admin with editing tools gets everything to manage, including entries with no link, never archived ones', ids(owner) === 'r1,r2,r3,r4,r5,r6,r7,r8', ids(owner));
const one = (who, id) => w.call(who, { action: 'boot', quiet: true }).resources.find(r => r.id === id);
ok('resources: the old "admins" audience is sent as leadership', one(lead, 'r6').audience === 'leadership');
ok('resources: an unknown audience value is treated as leadership, never as everyone', one(owner, 'r7').audience === 'leadership' && !ids(inst).includes('r7'));

// The two apprentice sheets: who gets them, and for whom they open the app's own screens (owner, 2026-12-28)
{
  const x = makeWorld(), CO = 'https://docs.google.com/spreadsheets/d/1kn0BHD0mMGTcYtUxlnJj2-MND4HAEftXMoQeQlu49W4/edit', PR = 'https://docs.google.com/spreadsheets/d/1Qi9-aTF4oLJKr6iqyw5ygBZi4M0WmcF8O3bzJdlmr18/edit';
  const boss = x.person('Olive', 'admin', false, link('admin', 's1')), leadAdmin = x.person('Leah', 'admin', false, link(ROLE.lead, 's2')), both = x.person('Bea', 'admin', true, link('admin', 's3')), app = x.person('Ada', 'member', true, link(ROLE.appr, 's4')), ins = x.person('Ian', 'member', false, link(ROLE.instr, 's5'));
  x.tables.Resources.push(R('r1', 'apprentices', CO), R('r2', 'leadership', PR));
  const see = who => x.call(who, { action: 'boot', quiet: true }).resources.map(r => r.id + ':' + (r.screen || 'link')).join();
  ok('sheets: the owner and the Lead Instructor get both, opening in the app', see(boss) === 'r1:coteach,r2:progress' && see(leadAdmin) === 'r1:coteach,r2:progress', see(boss));
  ok('sheets: a manager who is an apprentice never gets the progress workbook, even with editing tools', see(both) === 'r1:link', see(both));
  ok('sheets: an apprentice keeps the sign-up sheet as it was, an instructor gets neither', see(app) === 'r1:link' && see(ins) === '', see(app));
}

// Saving: audiences and kinds are checked by the server
let r = w.call(owner, { action: 'saveResource', resource: { title: 'Alarm video', url: 'https://example.com/alarm', section: 'In the studio', audience: 'studio', kind: 'video' } });
let saved = r.resources.find(x => x.title === 'Alarm video');
ok('save: keeps a studio audience and a video kind', r.ok && saved.audience === 'studio' && saved.kind === 'video', JSON.stringify(saved));
r = w.call(owner, { action: 'saveResource', resource: { id: saved.id, title: 'Alarm video', url: 'https://example.com/alarm', section: 'In the studio', audience: 'root', kind: '<b>' } });
saved = r.resources.find(x => x.title === 'Alarm video');
ok('save: an unknown audience becomes everyone and an unknown kind is dropped', r.ok && saved.audience === 'everyone' && saved.kind === '', JSON.stringify(saved));
r = w.call(owner, { action: 'saveResource', resource: { id: saved.id, title: 'Alarm video', url: 'https://example.com/alarm', section: 'In the studio', audience: 'admins' } });
ok('save: an older app sending "admins" saves leadership', r.resources.find(x => x.title === 'Alarm video').audience === 'leadership');
ok('save: only admins with editing tools can save', w.call(mkt, { action: 'saveResource', resource: { title: 'x', section: 'y' } }).code === 'forbidden' && w.call(viewer, { action: 'saveResource', resource: { title: 'x', section: 'y' } }).code === 'forbidden');

// The one-time move into the approved categories
const m = makeWorld();
m.ctx.seedV1_();
const before = m.tables.Resources.length;
m.tables.Resources.find(x => x.Title === 'Thermostat').Section = 'Building';   // an admin already moved this one
m.ctx.seedV14_();
const row = t => m.tables.Resources.find(x => x.Title === t);
const secs = []; m.tables.Resources.slice().sort((a, b) => a.SortOrder - b.SortOrder).forEach(x => { if (!secs.includes(x.Section)) secs.push(x.Section); });
ok('move: categories in the approved order', secs.filter(x => x !== 'Building').join('|') === 'Essentials|Arketa how-to|In the studio|Teaching|Apprenticeship|Leadership', secs.join('|'));
ok('move: no rows added or removed', m.tables.Resources.length === before);
ok('move: Arketa videos go to Arketa how-to, studio team, video', ['Checking members in for class', 'Private session notes'].every(t => row(t).Section === 'Arketa how-to' && row(t).Audience === 'studio' && row(t).Kind === 'video'));
ok('move: building videos go to In the studio', row('Setting the alarm').Section === 'In the studio' && row('Milestone photos').Kind === 'video');
ok('move: safety items are for everyone', row('Emergency panic button').Section === 'Essentials' && row('Emergency panic button').Audience === 'everyone' && row('Incident Report Form').Audience === 'everyone');
ok('move: Studio Today stays for everyone (the Studio tab depends on it)', row('Studio Today').Audience === 'everyone');
ok('move: Teaching is for instructors, Apprenticeship for apprentices, Leadership for leadership', row('Class Menu and Instructor Guidelines').Audience === 'instructors' && row('Co-Teaching Sign Up').Audience === 'apprentices' && row('Spring Inspection and Replacement').Section === 'Leadership' && row('Spring Inspection and Replacement').Audience === 'leadership');
ok('move: an entry an admin already moved is left where they put it', row('Thermostat').Section === 'Building' && !row('Thermostat').Kind);
const snap = JSON.stringify(m.tables.Resources); m.ctx.seedV14_();
ok('move: running it again changes nothing', JSON.stringify(m.tables.Resources) === snap);


// Named exceptions (owner, 2026-12-30). The staff ids live only in the private server code, so they are read from it here.
const x = makeWorld();
const EXTRAS = vm.runInContext('STAFF_EXTRAS', x.ctx);
const idWith = (want, not) => Object.keys(EXTRAS).find(k => EXTRAS[k][want] && !(not && EXTRAS[k][not]));
const xr = (role, id) => ({ ArketaRole: role, ArketaStaffId: id });
const mentor = x.person('Meg', 'member', false, xr(ROLE.instr, idWith('apprentices', 'today')));
const brand = x.person('Bree', 'poster', false, Object.assign({ EditTools: true }, xr(ROLE.mkt, idWith('today'))));
const plain = x.person('Pia', 'member', false, xr(ROLE.instr, 's_pia'));
const PS = vm.runInContext('PROGRESS.SHEET_ID', x.ctx), OLD = vm.runInContext('TODAY_OLD_PAGE', x.ctx);
x.tables.Resources.push(R('r1', 'apprentices'), R('r2', 'apprentices', 'https://docs.google.com/spreadsheets/d/' + PS + '/edit'), R('r3', 'everyone', OLD + 'x'));
const xid = who => x.call(who, { action: 'boot', quiet: true }).resources.map(r => r.id).join();
const teamRow = who => x.tables.Team.find(t => t.PersonId === who.PersonId);
const oversees = who => vm.runInContext('oversees_', x.ctx)(teamRow(who));
ok('exceptions: two people listed, each by Arketa staff id', Object.keys(EXTRAS).length === 2 && !!mentor.ArketaStaffId && !!brand.ArketaStaffId);
ok('exceptions: the mentoring instructor follows the apprentices and gets the Apprenticeship section with progress', xid(mentor) === 'r1,r2' && oversees(mentor), xid(mentor));
ok('exceptions: Marketing & Brand gets Apprenticeship with progress, and Studio Today', xid(brand) === 'r1,r2,r3' && oversees(brand), xid(brand));
ok('exceptions: another instructor gets neither', xid(plain) === '' && !oversees(plain), xid(plain));
const tAccess = who => vm.runInContext('todayAccess_', x.ctx)(teamRow(who));
const tSee = who => vm.runInContext('todayCanSee_', x.ctx)(teamRow(who));
ok('exceptions: Studio Today opens for Marketing & Brand but client details stay at their Arketa level (own sessions only)', tSee(brand) && tAccess(brand) === 'own' && !tSee(mentor) && x.call(mentor, { action: 'today' }).code === 'forbidden');
ok('exceptions: someone unlinked gets nothing', (() => { const n = x.person('Nan', 'member', false); return xid(n) === '' && !oversees(n); })());

// Second layout (owner, 2026-12-30). Built from the layout in the server code, with placeholder titles for the existing rows.
const y = makeWorld();
const L2 = vm.runInContext('RES_LAYOUT_V2', y.ctx), RM = vm.runInContext('RES_REMOVE_V2', y.ctx);
let k = 0; const keep = [];
L2.forEach(sec => sec[2].forEach(it => { if (it[0]) keep.push(it[0]); }));
keep.concat(RM).forEach(id => y.tables.Resources.push({ ResourceId: id, Title: 'Old ' + (k++), Url: 'https://example.com/' + k, Section: 'Old', Audience: 'everyone', SortOrder: k, Archived: false, Kind: '' }));
y.tables.Resources.push({ ResourceId: 'r_extra', Title: 'Something an admin added', Url: 'https://example.com/x', Section: 'Mine', Audience: 'everyone', SortOrder: 99, Archived: false, Kind: '' });
const before2 = y.tables.Resources.length, newCount = L2.reduce((n, sec) => n + sec[2].filter(it => !it[0]).length, 0);
y.ctx.resLayoutV2_();
const live = y.tables.Resources.filter(r => !r.Archived && r.ResourceId !== 'r_extra').sort((a, b) => a.SortOrder - b.SortOrder);
const secs2 = []; live.forEach(r => { if (!secs2.includes(r.Section)) secs2.push(r.Section); });
ok('layout 2: sections in order, no Leadership', secs2.join('|') === 'Essentials|Arketa how-to|Studio how-to|In the studio|Class guidelines|Apprenticeship', secs2.join('|'));
ok('layout 2: removed entries are archived, not deleted, and new ones added once', RM.every(id => y.tables.Resources.find(r => r.ResourceId === id).Archived === true) && y.tables.Resources.length === before2 + newCount, String(newCount));
ok('layout 2: 10 Arketa videos and 5 studio how-tos', live.filter(r => r.Section === 'Arketa how-to').length === 10 && live.filter(r => r.Section === 'Arketa how-to').every(r => r.Kind === 'video' || /^Old/.test(r.Title)) && live.filter(r => r.Section === 'Studio how-to').length === 5);
ok('layout 2: renamed entries get their new title and link', L2.every(sec => sec[2].every(it => !it[0] || !it[1] || (() => { const r = y.tables.Resources.find(z => z.ResourceId === it[0]); return r.Title === it[1] && r.Url === it[2]; })())));
ok('layout 2: the panic button stays for everyone', live.filter(r => r.Section === 'Studio how-to')[0].Audience === 'everyone');
ok('layout 2: Class guidelines are 4 Drive files for instructors (apprentices included)', live.filter(r => r.Section === 'Class guidelines').length === 4 && live.filter(r => r.Section === 'Class guidelines').every(r => r.Audience === 'instructors' && r.Url.indexOf('https://drive.google.com/file/') === 0));
ok('layout 2: Studio Today row stays first and for everyone', live[0].ResourceId === L2[0][2][0][0] && live[0].Audience === 'everyone');
ok('layout 2: an entry it does not know about is left alone', y.tables.Resources.find(r => r.ResourceId === 'r_extra').Section === 'Mine');
const snap2 = JSON.stringify(y.tables.Resources); y.ctx.resLayoutV2_();
ok('layout 2: running it again adds nothing and changes nothing', JSON.stringify(y.tables.Resources) === snap2);
const z = makeWorld(); z.ctx.seedV1_(); z.ctx.seedV14_(); const zb = JSON.stringify(z.tables.Resources); z.ctx.resLayoutV2_();
ok('layout 2: a fresh copy without the studio rows is left alone', JSON.stringify(z.tables.Resources) === zb);

// The live server was already at the current SEED_VERSION, so layout 2 must run from ensureSeeded_ anyway (found live 2027-01-01).
const w2 = makeWorld(); k = 0;
keep.concat(RM).forEach(id => w2.tables.Resources.push({ ResourceId: id, Title: 'Old ' + (k++), Url: 'https://example.com/' + k, Section: 'Old', Audience: 'everyone', SortOrder: k, Archived: false, Kind: '' }));
const p2 = w2.ctx.PropertiesService.getScriptProperties();
ok('layout 2: runs on a request even when SEED_VERSION is already current', Number(p2.getProperty('SEED_VERSION')) >= vm.runInContext('SEED_VERSION', w2.ctx) && (w2.ctx.ensureSeeded_(), !!p2.getProperty('RES_LAYOUT_V2')) && RM.every(id => w2.tables.Resources.find(r => r.ResourceId === id).Archived === true));
const snap3 = JSON.stringify(w2.tables.Resources); w2.ctx.ensureSeeded_();
ok('layout 2: later requests leave the list alone', JSON.stringify(w2.tables.Resources) === snap3);

out.forEach(l => console.log(l));
console.log('resources ' + out.filter(l => l.startsWith('PASS')).length + ' passed, ' + out.filter(l => l.startsWith('FAIL')).length + ' failed');
