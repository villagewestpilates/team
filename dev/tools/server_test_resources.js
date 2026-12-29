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
  ['app admin with no Arketa link: the app role grants nothing', adminRoleOnly, 'r1'],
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

out.forEach(l => console.log(l));
console.log('resources ' + out.filter(l => l.startsWith('PASS')).length + ' passed, ' + out.filter(l => l.startsWith('FAIL')).length + ' failed');
