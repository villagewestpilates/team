// Co-teaching sign-up checks: runs the real server code against a pretend sign-up sheet held in memory.
// Nothing here opens the real sheet. Names are made up.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));

const w = makeWorld();
const on = { CoTeach: true };
const adam = w.person('Adam', 'admin', false), molly = w.person('Molly', 'member', false), ash = w.person('Aubrey', 'member', true, on), bea = w.person('Bea', 'member', true, on), nia = w.person('Nia', 'member', true, on), newbie = w.person('Noor', 'member', true), old = w.person('Olive', 'member', false, on);
let now = '2026-12-06 15:00', broken = false;
const row = (r, date, time, name, lead, who) => ({ row: r, date, time, name, lead, who });
const tabs = [
  { tab: 'December 26', ym: '2026-12', label: 'December 2026', names: [{ name: 'Aubrey', target: 2 }, { name: 'Bea', target: 3 }], rows: [
    row(15, '2026-12-02', '09:30', 'Mat', 'Lead One', 'Aubrey'),            // already happened, counts toward the month
    row(16, '2026-12-06', '08:30', 'Reformer II', 'Lead Two', 'Available'), // earlier today
    row(17, '2026-12-06', '17:30', 'Reformer I', 'Lead Two', 'Available'),  // later today
    row(18, '2026-12-07', '16:30', 'Mat', 'Lead One', ''),
    row(19, '2026-12-07', '16:30', 'Reformer I', 'Lead Two', 'Bea'),        // same time, another lead
    row(20, '2026-12-09', '09:30', 'Mat', 'Lead One', 'Bea')] },
  { tab: 'January 27', ym: '2027-01', label: 'January 2027', names: [{ name: 'Aubrey', target: 2 }, { name: 'Bea', target: 3 }], rows: [
    row(15, '2027-01-04', '16:30', 'Mat', 'Lead One', 'Available')] }
];
const writes = [];
w.ctx.coteachNow_ = () => now;
w.ctx.coteachTabs_ = () => { if (broken) throw new Error('no sheet'); return JSON.parse(JSON.stringify(tabs)); };
w.ctx.coteachWrite_ = (tab, r, value) => { writes.push([tab, r, value].join('|')); tabs.find(t => t.tab === tab).rows.find(x => x.row === r).who = value; };
w.ctx.console = { error() {}, log() {} };
const view = who => w.call(who, { action: 'coteach' });
const set = (who, slot, claim) => w.call(who, { action: 'coteachSet', slot, claim });

// Who can see it
check = ok;
ok('a team member who is not an apprentice is refused', view(molly).code === 'forbidden' && set(molly, '2026-12-07 16:30|Lead One', true).code === 'forbidden');
let v = view(ash);
ok('an apprentice sees this month and next', v.ok && v.canClaim === true && v.months.length === 2 && v.months[0].label === 'December 2026' && v.months[1].label === 'January 2027');
ok('classes that already started are hidden, later today still shows', v.months[0].slots.map(s => s.id).join() === '2026-12-06 17:30|Lead Two,2026-12-07 16:30|Lead One,2026-12-07 16:30|Lead Two,2026-12-09 09:30|Lead One', v.months[0].slots.map(s => s.id).join());
ok('a class already taught still counts toward the month', v.months[0].claimed === 1 && v.months[0].target === 2);
ok('each class says open, mine or taken, and never who has it', v.months[0].slots.map(s => s.state).join() === 'open,open,taken,taken' && JSON.stringify(v).indexOf('Bea') === -1);
ok('the target comes from the sheet for each person', view(bea).months[0].target === 3 && view(bea).months[0].claimed === 2);
v = view(adam);
ok('an admin is told who holds each class', v.months[0].slots.filter(s => s.state === 'taken').map(s => s.who).join() === 'Bea,Bea' && v.months[0].slots.filter(s => s.state === 'open').every(s => s.who === undefined));
ok('an admin gets each apprentice\'s month, with classes already taught marked', JSON.stringify(v.months[0].people.map(p => [p.name, p.claimed, p.target, p.classes.map(k => k.date + (k.done ? '*' : '')).join('+')])) === '[["Aubrey",1,2,"2026-12-02*"],["Bea",2,3,"2026-12-07+2026-12-09"]]', JSON.stringify(v.months[0].people.map(p => [p.name, p.claimed, p.target, p.classes.map(k => k.date + (k.done ? '*' : '')).join('+')])));
ok('an apprentice gets no such list', view(ash).months[0].people === undefined);
{ const both = w.person('Ada', 'admin', true, on), b = view(both); ok('an admin who is also an apprentice gets an apprentice\'s view: no names, no overview', b.ok && b.canClaim === true && b.months.every(m => m.people === undefined && m.slots.every(s => s.who === undefined))); w.tables.Team = w.tables.Team.filter(t => t.PersonId !== both.PersonId); }
v = view(adam);
ok('an admin can look but cannot claim', v.ok && v.canClaim === false && set(adam, '2026-12-07 16:30|Lead One', true).code === 'forbidden' && writes.length === 0);

// Claiming
let r = set(ash, '2026-12-07 16:30|Lead One', true);
ok('claiming an open class writes the name as the sheet spells it', r.ok && writes.join() === 'December 26|18|Aubrey' && r.months[0].claimed === 2 && r.months[0].slots[1].state === 'mine', writes.join());
ok('the other apprentice now sees it as taken', view(bea).months[0].slots[1].state === 'taken');
r = set(ash, '2026-12-07 16:30|Lead One', true);
ok('claiming it twice changes nothing', r.ok && writes.length === 1);
r = set(ash, '2026-12-07 16:30|Lead Two', true);
ok('a class someone else holds cannot be taken', r.ok === false && r.code === 'taken' && writes.length === 1 && Array.isArray(r.months));
r = set(bea, '2026-12-07 16:30|Lead One', false);
ok('nobody can give back a class that is not theirs', r.ok && writes.length === 1 && tabs[0].rows[3].who === 'Aubrey');
r = set(ash, '2026-12-07 16:30|Lead One', false);
ok('giving one back reopens it', r.ok && writes[1] === 'December 26|18|Available' && r.months[0].claimed === 1 && r.months[0].slots[1].state === 'open', writes[1]);
r = set(ash, '2027-01-04 16:30|Lead One', true);
ok('next month can be claimed too', r.ok && r.months[1].claimed === 1 && writes[2] === 'January 27|15|Aubrey');

// Refusals
r = set(ash, '2026-12-06 08:30|Lead Two', true);
ok('a class that already started is refused', r.ok === false && r.code === 'past' && writes.length === 3);
r = set(ash, '2026-12-02 09:30|Lead One', false);
ok('a class already taught cannot be given back', r.ok === false && r.code === 'past' && tabs[0].rows[0].who === 'Aubrey');
r = set(ash, '2026-12-25 09:30|Lead One', true);
ok('a class that left the schedule is refused', r.ok === false && r.code === 'gone');
r = set(nia, '2026-12-07 16:30|Lead One', true);
ok('an apprentice whose name is not on the sheet yet is told so, and nothing is written', r.ok === false && r.code === 'invalid' && writes.length === 3 && view(nia).months[0].onList === false);
now = '2026-12-07 16:30';
r = set(ash, '2026-12-07 16:30|Lead One', true);
ok('the minute a class starts it can no longer be claimed', r.ok === false && r.code === 'past');
now = '2026-12-06 15:00';
broken = true;
ok('if the sheet does not open, a clear message comes back and nothing breaks', view(ash).ok === false && view(ash).code === 'error' && set(ash, '2026-12-07 16:30|Lead One', true).code === 'error');
broken = false;

// The on and off switch
ok('an apprentice who has not been switched on sees nothing and cannot claim', view(newbie).code === 'forbidden' && set(newbie, '2026-12-07 16:30|Lead One', true).code === 'forbidden' && w.call(newbie, { action: 'boot', quiet: true }).me.coteach === false);
ok('the switch means nothing for someone outside the Apprentices group', view(old).code === 'forbidden' && w.call(old, { action: 'boot', quiet: true }).me.coteach === false);
ok('an apprentice who is switched on is told so at sign-in', w.call(ash, { action: 'boot', quiet: true }).me.coteach === true);
r = w.call(adam, { action: 'savePerson', person: { id: newbie.PersonId, name: 'Noor Test', email: 'noor@example.com', role: 'member', apprentice: true, coteach: true } });
ok('an admin can switch it on for one apprentice', r.ok && view(newbie).ok && view(newbie).canClaim === true && r.team.find(x => x.id === newbie.PersonId).coteach === true);
r = w.call(adam, { action: 'savePerson', person: { id: newbie.PersonId, name: 'Noor Test', email: 'noor@example.com', role: 'member', apprentice: true } });
ok('saving from an app that does not send the switch leaves it as it was', r.ok && view(newbie).ok);
r = w.call(adam, { action: 'savePerson', person: { id: newbie.PersonId, name: 'Noor Test', email: 'noor@example.com', role: 'member', apprentice: true, coteach: false } });
ok('and switch it off again', r.ok && view(newbie).code === 'forbidden');
r = w.call(adam, { action: 'savePerson', person: { id: ash.PersonId, name: 'Aubrey Test', email: 'aubrey@example.com', role: 'member', apprentice: false, coteach: true } });
ok('leaving the Apprentices group switches it off', r.ok && view(ash).code === 'forbidden' && w.tables.Team.find(x => x.PersonId === ash.PersonId).CoTeach === false);
r = w.call(adam, { action: 'savePerson', person: { name: 'Fresh Start', email: 'fresh@example.com', role: 'member', apprentice: true } });
ok('a new apprentice starts with it off', r.ok && w.tables.Team.find(x => x.PersonId === r.personId).CoTeach === false);
w.tables.Team.push({ PersonId: 'p_legacy1', Name: 'Legacy One', FirstName: 'Legacy', Email: 'l1@example.com', Role: 'member', Apprentice: true, Token: 'legacy1'.padEnd(32, 'k'), Deactivated: false, IsTest: false, EditTools: false, CoTeach: '' }, { PersonId: 'p_legacy2', Name: 'Legacy Two', FirstName: 'Other', Email: 'l2@example.com', Role: 'member', Apprentice: false, Token: 'legacy2'.padEnd(32, 'k'), Deactivated: false, IsTest: false, EditTools: false, CoTeach: '' });
w.ctx.seedV11_();
ok('the first run switches it on for people already in the Apprentices group, and nobody else', w.tables.Team.find(x => x.PersonId === 'p_legacy1').CoTeach === true && w.tables.Team.find(x => x.PersonId === 'p_legacy2').CoTeach === false && w.tables.Team.find(x => x.PersonId === newbie.PersonId).CoTeach === false);

// The real time reader
const t = w.ctx.coteachTime_;
ok('times read from the sheet in any common spelling', [t('4:30 PM'), t('4:30p'), t('16:30'), t('12:00 AM'), t('12:15 PM'), t('9:05:00 AM'), t('soon'), t('')].join() === '16:30,16:30,16:30,00:00,12:15,09:05,,', [t('4:30 PM'), t('4:30p'), t('16:30'), t('12:00 AM'), t('12:15 PM'), t('9:05:00 AM')].join());

console.log(out.join('\n'));
console.log('coteach ' + out.filter(x => x.startsWith('PASS')).length + ' passed, ' + out.filter(x => x.startsWith('FAIL')).length + ' failed');
