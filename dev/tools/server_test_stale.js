// Studio Today freshness alert: runs the real server code against a pretend Drive folder and a pretend mail service. Times are made up.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const w = makeWorld();
w.ctx.console = { error() {}, log() {} };
const sent = []; w.ctx.MailApp = { sendEmail: (m) => sent.push(m), getRemainingDailyQuota: () => 1500 };
const fmt = (d, tz, f) => f === 'H' ? String(Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: false }).format(d)) % 24)
  : f === 'yyyyMMdd' ? new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).replace(/-/g, '') : '';
w.ctx.Utilities = Object.assign({}, w.ctx.Utilities, { formatDate: fmt });
let files = [], listed = 0;
const file = (name, at) => ({ getName: () => name, getLastUpdated: () => new Date(at) });
w.ctx.DriveApp = { getFolderById: () => ({ searchFiles: (q) => { const hit = files.filter((f) => q.indexOf(f.getName().slice(0, 21)) !== -1); let i = 0; return { hasNext: () => i < hit.length, next: () => hit[i++] }; },
  getFiles: () => { listed++; throw new Error('the whole folder must never be listed'); } }) };
const props = w.ctx.PropertiesService.getScriptProperties();
const run = vm.runInContext('scheduleStaleIfDue_', w.ctx);
const T = (iso) => Date.parse(iso);   // times written with the studio's offset
const stamp = (iso) => fmt(new Date(T(iso)), 'America/New_York', 'yyyyMMdd');
const mode = (m) => { w.tables.Settings = w.tables.Settings.filter((r) => r.Key !== 'EmailMode' && r.Key !== 'TestEmail'); w.tables.Settings.push({ Key: 'EmailMode', Value: m }, { Key: 'TestEmail', Value: 'owner@example.com' }); };
const reset = () => { props.setProperty('STALE_CHECK_AT', '0'); };
mode('test');

files = [file('studio-today-' + stamp('2026-12-20T10:01:00-05:00') + '-1001.json', T('2026-12-20T10:01:00-05:00'))];
ok('a fresh schedule sends nothing', run(T('2026-12-20T12:00:00-05:00')) === false && sent.length === 0);
ok('it looks at most once an hour', run(T('2026-12-20T12:30:00-05:00')) === false && props.getProperty('STALE_CHECK_AT') === String(T('2026-12-20T12:00:00-05:00')));
files = [file('studio-today-' + stamp('2026-12-19T19:00:00-05:00') + '-1900.json', T('2026-12-19T19:00:00-05:00'))];
reset(); ok('overnight, before the first run is due, a 7pm file is not an outage', run(T('2026-12-20T09:30:00-05:00')) === false && sent.length === 0);
reset(); ok('when the morning run is missed, one email goes out', run(T('2026-12-20T13:30:00-05:00')) === true && sent.length === 1 && /stopped updating/.test(sent[0].subject), sent.map((m) => m.subject).join('|'));
ok('in test mode it goes to the test address only', sent[0].to === 'owner@example.com' && /^\[Test\]/.test(sent[0].subject));
ok('the email has no link with anyone\'s key in it', !/\?k=/.test(sent[0].body) && /drive\.google\.com/.test(sent[0].body));
reset(); ok('the same outage does not email again an hour later', run(T('2026-12-20T14:31:00-05:00')) === false && sent.length === 1);
files.push(file('studio-today-' + stamp('2026-12-20T16:00:00-05:00') + '-1600.json', T('2026-12-20T16:00:00-05:00')));
reset(); ok('once a new file lands, the outage is over', run(T('2026-12-20T16:30:00-05:00')) === false && !props.getProperty('STALE_ALERTED'));
files = files.slice(0, 1);
reset(); ok('a later outage emails again', run(T('2026-12-21T13:30:00-05:00')) === true && sent.length === 2);
files = []; props.setProperty('STALE_ALERTED', '');
reset(); ok('no file at all counts as an outage', run(T('2026-12-22T13:30:00-05:00')) === true && sent.length === 3);
mode('off'); props.setProperty('STALE_ALERTED', '');
reset(); run(T('2026-12-23T13:30:00-05:00')); ok('with email off, nothing is sent', sent.length === 3);
w.ctx.DriveApp = { getFolderById: () => { throw new Error('no access'); } };
reset(); ok('if Drive cannot be reached it fails quietly', run(T('2026-12-24T13:30:00-05:00')) === false);
ok('the folder is never listed whole', listed === 0);
const fail = out.filter((l) => l.startsWith('FAIL'));
console.log(out.join('\n')); console.log('stale alert ' + (out.length - fail.length) + ' passed, ' + fail.length + ' failed');
