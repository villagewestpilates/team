// Backup checks: runs the real server code against a pretend Sheet and a pretend Drive.
// Nothing here copies a real file.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));

const w = makeWorld(); const copies = []; let failCopy = false, lockFree = true;
w.ctx.ss_ = () => ({ copy: name => { if (failCopy) throw new Error('Drive is full'); copies.push(name); return { getId: () => 'copy-' + copies.length }; } });
w.ctx.LockService = { getScriptLock: () => ({ waitLock() {}, tryLock: () => lockFree, releaseLock() {} }) };
const errors = []; w.ctx.console = { error: m => errors.push(String(m)), log() {} };
const props = w.ctx.PropertiesService.getScriptProperties();
const DAY = 24 * 60 * 60 * 1000, T0 = Date.UTC(2026, 10, 28, 17, 0, 0);   // Saturday 28 November 2026, noon in Maryland
const run = t => w.ctx.backupIfDue_(t);

ok('the first request ever makes a copy', run(T0) === true && copies.length === 1);
ok('the copy is named for the Sheet and the studio\'s date', copies[0] === 'VWP Team App Data backup 2026-11-28', copies[0]);
ok('it remembers which copy was last', props.getProperty('BACKUP_LAST') === 'VWP Team App Data backup 2026-11-28 | copy-1', props.getProperty('BACKUP_LAST'));
ok('a request a minute later makes no second copy', run(T0 + 60000) === false && copies.length === 1);
ok('six days later, still no second copy', run(T0 + 6 * DAY) === false && copies.length === 1);
ok('a week later, the next copy is made', run(T0 + 7 * DAY) === true && copies.length === 2 && copies[1].endsWith('2026-12-05'), copies[1]);
ok('late at night in Maryland it uses the Maryland date, not tomorrow\'s', (() => { const t = Date.UTC(2026, 11, 13, 3, 30, 0); return run(t) === true && copies[2].endsWith('2026-12-12'); })(), copies[2]);

// When the copy fails
const T1 = Date.UTC(2026, 11, 13, 3, 30, 0) + 7 * DAY; failCopy = true;
ok('a failed copy does not throw and is logged', run(T1) === false && copies.length === 3 && errors.length === 1 && errors[0].includes('Backup failed'), errors[0]);
ok('after a failure it does not try again on every request', run(T1 + 60000) === false && errors.length === 1);
failCopy = false;
ok('a day after a failure it tries again and succeeds', run(T1 + DAY) === true && copies.length === 4);

// When another request is already busy
lockFree = false;
ok('if the server is busy it skips quietly and leaves the copy for the next request', run(T1 + 9 * DAY) === false && copies.length === 4 && errors.length === 1);
lockFree = true;
ok('the next request then makes it', run(T1 + 9 * DAY + 1000) === true && copies.length === 5);

// It never gets in the way of the app
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.js'), 'utf8');
const post = src.slice(src.indexOf('function doPost'), src.indexOf('function route_'));
ok('the copy is made only after the person\'s answer is ready', post.indexOf('out = route_(req);') > -1 && post.indexOf('backupIfDue_();') > post.indexOf('out = route_(req);'));
// Studio Today (2026-12-17) reads one Drive folder, so the server holds read-only Drive access.
// Two readers of that folder: the schedule itself and the freshness check (2026-12-20).
const driveUsers = src.split(/\nfunction /).filter((f) => f.indexOf('DriveApp') !== -1).map((f) => f.split('(')[0]).sort().join();
// Replies to bulletins (2026-12) add drive.file, which only reaches files this script itself made. Never the full Drive permission.
ok('Drive access is read-only plus files the app made itself, and only Studio Today reads through DriveApp', (fs.readFileSync(path.join(__dirname, '..', 'src', 'appsscript.json'), 'utf8').match(/auth\/drive[^"]*/g) || []).join() === 'auth/drive.readonly,auth/drive.file' && driveUsers === 'newestScheduleAt_,studioTodayRaw_' && !/setTrashed|createFile|removeFile|setContent/.test(src), driveUsers);
const removers = src.split(/\nfunction /).filter(f => /driveReq_\('(delete|patch)'/.test(f)).map(f => f.split('(')[0]).join();
ok('only one function can remove a Drive file, and it only gets ids from the ReplyFiles tab', removers === 'dropDriveFiles_' && (src.match(/dropDriveFiles_\(/g) || []).length === 3 && (src.match(/dropDriveFiles_\(driveIdsOf_\(/g) || []).length === 2, removers);

console.log(out.join('\n'));
const fails = out.filter(l => l.startsWith('FAIL')).length;
console.log('backup pass=' + (out.length - fails) + ' fail=' + fails);
