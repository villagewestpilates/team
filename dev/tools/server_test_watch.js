// Apprentice watch list checks: runs the real server code against a pretend tracker held in memory.
// Nothing here opens a real sheet. Names, notes and links are made up.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));

const w = makeWorld();
const adam = w.person('Adam', 'admin', false), molly = w.person('Molly', 'member', false), jamie = w.person('Jamie', 'member', true), bea = w.person('Bea', 'member', true), ada = w.person('Ada', 'admin', true), gone = w.person('Gia', 'member', true, { Deactivated: true });
let broken = false, extrasBroken = false, today = '2026-12-06';
const it = (id, date, mins, note) => ({ id, date, mins, note });
const catalog = () => [
  { key: 'meet', title: 'LEAD meetings', items: [it('meet-2', '2026-01-18', 52, 'breathing'), it('meet-1', '2026-01-11', 43, 'stance'), it('meet-3', '2026-12-20', 0, '')] },
  { key: 'l1r', title: 'Level 1 Reformer workouts', items: [it('l1r-1', '2026-01-06', 51, ''), it('l1r-2', '2026-01-13', 27, 'short box')] },
  { key: 'l2m', title: 'Level 2 Mat workouts', items: [it('l2m-1', '2027-01-05', 0, '')] }
];
const extras = () => ({ links: { 'meet-1': 'https://example.com/m1', 'l1r-2': 'https://example.com/r2' }, lead: [
  { date: '2026-01-11', mins: 43, by: { jamie: true } }, { date: '2026-01-18', mins: 52, by: { bea: true, ada: true } },
  { date: '2026-10-06', mins: 60, by: { jamie: true } }, { date: '2026-12-22', mins: 60, by: {} }] });
w.ctx.watchCatalog_ = () => { if (broken) throw new Error('no sheet'); return catalog(); };
w.ctx.watchExtras_ = () => { if (extrasBroken) throw new Error('no workbook'); return extras(); };
w.ctx.watchToday_ = () => today;
w.ctx.console = { error() {}, log() {} };
const view = who => w.call(who, { action: 'watch' });
const set = (who, item, done) => w.call(who, { action: 'watchSet', item, done });
const boot = who => w.call(who, { action: 'boot', quiet: true }).me;
const live = () => w.tables.Watch.filter(r => !r.Voided).map(r => r.PersonId + ':' + r.ItemId).join();

// Off for everyone at launch (owner, 2026-12-28)
ok('at launch nobody can open it or check anything off', [adam, molly, jamie, ada].every(p => view(p).code === 'forbidden' && set(p, 'l1r-1', true).code === 'forbidden' && boot(p).watch === false) && !live());
// The rest checks it as it was, for when it comes back
vm.runInContext('WATCH_ON = true', w.ctx);

// Who can see it
ok('a team member who is not an apprentice is refused', view(molly).code === 'forbidden' && set(molly, 'l1r-1', true).code === 'forbidden');
ok('sign-in tells the app who may see the watch list', boot(molly).watch === false && boot(jamie).watch === true && boot(adam).watch === true);
let v = view(jamie);
ok('an apprentice gets the lists, oldest first, with nothing from the future', v.ok && v.canCheck === true && v.groups.map(g => g.key + ':' + g.items.map(i => i.id).join('+')).join(' ') === 'meet:meet-1+meet-2+meet-d2026-10-06 l1r:l1r-1+l1r-2', v.groups.map(g => g.key + ':' + g.items.map(i => i.id).join('+')).join(' '));
ok('a LEAD meeting the tracker does not list yet is added from the progress workbook', v.groups[0].items[2].date === '2026-10-06' && v.groups[0].items[2].mins === 60 && v.groups[0].items[2].note === '');
ok('a list with nothing in it yet is left off', !v.groups.some(g => g.key === 'l2m'));
ok('meetings already in their LEAD log show as done without a check-off', v.groups[0].items.map(i => i.state).join() === 'log,todo,log' && v.groups[0].done === 2 && v.groups[0].total === 3);
ok('recording links and notes come through', v.groups[0].items[0].url === 'https://example.com/m1' && v.groups[0].items[1].url === undefined && v.groups[1].items[1].url === 'https://example.com/r2' && v.groups[1].items[1].note === 'short box');
ok('an apprentice is never sent anyone else', v.people === undefined && JSON.stringify(v).toLowerCase().indexOf('bea') === -1 && JSON.stringify(v).indexOf('"by"') === -1);

// Checking off
let r = set(jamie, 'l1r-1', true);
ok('checking one off saves it and returns the updated lists', r.ok && r.groups[1].items[0].state === 'done' && r.groups[1].done === 1 && live() === jamie.PersonId + ':l1r-1');
r = set(jamie, 'l1r-1', true);
ok('checking it twice saves it once', r.ok && w.tables.Watch.length === 1);
ok('another apprentice does not see it as theirs', view(bea).groups[1].items[0].state === 'todo' && view(bea).groups[1].done === 0);
r = set(jamie, 'l1r-1', false);
ok('unchecking keeps the row but marks it void', r.ok && r.groups[1].items[0].state === 'todo' && w.tables.Watch.length === 1 && w.tables.Watch[0].Voided === true && live() === '');
r = set(jamie, 'l1r-1', true);
ok('checking it again after that works', r.ok && r.groups[1].done === 1 && w.tables.Watch.length === 2);
r = set(jamie, 'meet-2', true);
ok('a meeting not in the log can be checked off by hand', r.ok && r.groups[0].items[1].state === 'done' && r.groups[0].done === 3);
r = set(jamie, 'meet-1', true);
ok('a meeting already in the log cannot be checked or unchecked here', r.ok === false && r.code === 'invalid' && Array.isArray(r.groups) && set(jamie, 'meet-1', false).code === 'invalid' && w.tables.Watch.length === 3);
r = set(jamie, 'l1r-99', true);
ok('something that is not on the list is refused', r.ok === false && r.code === 'gone' && w.tables.Watch.length === 3);
r = set(jamie, 'meet-3', true);
ok('something dated in the future is refused', r.ok === false && r.code === 'gone');
set(bea, 'l1r-2', true);

// Admins
v = view(adam);
ok('an admin sees the lists but has no boxes', v.ok && v.canCheck === false && v.groups[0].items.every(i => i.state === 'none') && v.groups[0].done === 0 && set(adam, 'l1r-1', true).code === 'forbidden');
ok('an admin gets a count per apprentice per list, log and check-offs together', JSON.stringify(v.people.map(p => [p.name, p.counts.map(c => c.key + ' ' + c.done + '/' + c.total).join(',')])) === '[["Jamie","meet 3/3,l1r 1/2"],["Bea","meet 1/3,l1r 1/2"],["Ada","meet 1/3,l1r 0/2"]]', JSON.stringify(v.people.map(p => [p.name, p.counts.map(c => c.key + ' ' + c.done + '/' + c.total).join(',')])));
ok('someone who has left is not counted', !v.people.some(p => p.name === 'Gia'));
v = view(ada);
ok('an admin who is also an apprentice gets boxes, and nobody else\'s counts', v.canCheck === true && v.groups[0].items[1].state === 'log' && v.people === undefined && set(ada, 'l1r-1', true).ok);

// Trouble
extrasBroken = true;
v = view(jamie);
ok('if the progress workbook does not open, the list still loads without links or log ticks', v.ok && v.groups[0].items.length === 2 && v.groups[0].items[0].state === 'todo' && v.groups[0].items[0].url === undefined && v.groups[1].items[0].state === 'done');
extrasBroken = false; broken = true;
ok('if the tracker does not open, a clear message comes back and nothing is saved', view(jamie).code === 'error' && /did not load/.test(view(jamie).message) && set(jamie, 'l1r-2', true).code === 'error' && !/l1r-2/.test(live().split(',').filter(x => x.startsWith(jamie.PersonId)).join()));
broken = false;
ok('a made-up token gets nothing', w.ctx.route_({ action: 'watch', k: 'x'.repeat(32) }).code === 'auth' && w.ctx.route_({ action: 'watchSet', k: 'x'.repeat(32), item: 'l1r-1', done: true }).code === 'auth');
today = '2027-01-05';
ok('items appear on the day they happen', view(jamie).groups.map(g => g.key).join() === 'meet,l1r,l2m' && view(jamie).groups[0].total === 5);

// Reading the tracker's layout
const D = s => new Date(s + 'T12:00:00Z');
const vals = [['LEAD Level 1 Reformer Live Workouts Tuesday at 7:00PM ', '', '', '', '', ''], ['', '#', 'watched', 'link', 'time\nminutes', 'notes from lead'], ['', 1, false, D('2026-01-06'), 51, ''], ['', 2, false, D('2026-01-13'), 27, ' Started late '], ['', 3, false, '', '', ''], ['', '', '', '', '', ''],
  ['LEAD Level 1 Mat Live Workouts Thursday at 6:00PM ', '', '', '', '', ''], ['', '#', 'watched', 'link', 'time', 'notes'], ['', 1, false, D('2026-01-08'), '', ''], ['Some other table', '', '', '', '', ''], ['', 1, false, D('2026-02-01'), 10, 'ignored'],
  ['LEAD Apprentice Meetings -Sundays at 7PM', '', '', '', '', ''], ['', 1, 'pending', D('2026-01-11'), 43, 'stance'], ['', '', '', 'Video Totals:', '10 hr', '']];
const shown = vals.map(row => row.map(c => c instanceof Date ? 'date' : String(c)));
w.ctx.Utilities = { formatDate: (d) => d.toISOString().slice(0, 10) };
const g = w.ctx.watchParse_(vals, shown, 'UTC');
ok('the tracker layout is read into lists by section heading', JSON.stringify(g.map(x => [x.key, x.title, x.items.map(i => i.id + ' ' + i.date + ' ' + i.mins + ' ' + i.note).join('|')])) === '[["l1r","Level 1 Reformer workouts","l1r-1 2026-01-06 51 |l1r-2 2026-01-13 27 Started late"],["l1m","Level 1 Mat workouts","l1m-1 2026-01-08 0 "],["meet","LEAD meetings","meet-1 2026-01-11 43 stance"]]', JSON.stringify(g.map(x => [x.key, x.title, x.items.map(i => i.id + ' ' + i.date + ' ' + i.mins + ' ' + i.note).join('|')])));
const wg = w.ctx.watchGroup_;
ok('section headings map to the right list in either word order', [wg('LEAD Reformer Level 2 Live Workouts Thursdays 7PM').key, wg('LEAD Level 2 Mat Live Workouts Sundays 6PM').key, wg('LEAD Apprentice Meetings').key, String(wg('Video Totals')), String(wg('Level 3 notes'))].join() === 'l2r,l2m,meet,null,null');

console.log(out.join('\n'));
console.log('watch ' + out.filter(x => x.startsWith('PASS')).length + ' passed, ' + out.filter(x => x.startsWith('FAIL')).length + ' failed');
