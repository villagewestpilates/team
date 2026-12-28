// Apprentice progress checks: runs the real server code against a pretend progress feed held in memory.
// Nothing here opens the real workbook. Names and numbers are made up.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));

const w = makeWorld();
const adam = w.person('Adam', 'admin', false), molly = w.person('Molly', 'member', false), jamie = w.person('Jamie', 'member', true), bea = w.person('Bea', 'member', true), nia = w.person('Nia', 'member', true), ada = w.person('Ada', 'admin', true), newbie = w.person('Noor', 'member', true);
let broken = false;
const feed = [
  { Name: 'Jamie', Level: '2', PctDone: '0.6322777778', HoursToGo: '110.3', Finish: 'Apr 2027', LastLogged: 'Nov 30, 2026', LeftTeaching: '15.01666667', LeftPractice: '0', LeftObservation: '4.166666667', LeftMeetings: '5.85', LeadDone: '11', LeadTotal: '28', VwpAttended: '18', VwpMissed: '1', CoTeachClaimed: '1', CoTeachTarget: '2' },
  { Name: 'Bea', Level: '3', PctDone: '74.7%', HoursToGo: '76.0 hrs', Finish: 'No hours logged in 8 weeks', LastLogged: 'Sep 1, 2026', LeftTeaching: '31.5', LeftPractice: '24.25', LeftObservation: '12.75', LeftMeetings: '7.5', LeadDone: '27', LeadTotal: '28', VwpAttended: '16', VwpMissed: '0', CoTeachClaimed: '', CoTeachTarget: '' },
  { Name: 'Nia', Level: '', PctDone: '', HoursToGo: '', Finish: '', LastLogged: '', LeftTeaching: '', LeftPractice: '', LeftObservation: '', LeftMeetings: '', LeadDone: '', LeadTotal: '', VwpAttended: '10', VwpMissed: '5', CoTeachClaimed: '0', CoTeachTarget: '' },
  { Name: 'Ada', Level: '#REF!', PctDone: '#REF!', HoursToGo: '#REF!', Finish: '#REF!', LastLogged: '#REF!', LeftTeaching: '#REF!', LeftPractice: '#REF!', LeftObservation: '#REF!', LeftMeetings: '#REF!', LeadDone: '3', LeadTotal: '28', VwpAttended: '#N/A', VwpMissed: '', CoTeachClaimed: '#REF!', CoTeachTarget: '' }
];
w.ctx.progressRows_ = () => { if (broken) throw new Error('no sheet'); return JSON.parse(JSON.stringify(feed)); };
w.ctx.console = { error() {}, log() {} };
const LOG = n => (n + '-made-up-log-id-0123456789abcdef').slice(0, 34), URL_ = n => 'https://docs.google.com/spreadsheets/d/' + LOG(n) + '/edit';
const imp = n => '=IMPORTRANGE("' + LOG(n) + '", "Dashboard!D4:F7")', row = (name, tab) => ({ name, formulas: ['', "='" + tab + "'!B30", "=IFERROR('" + tab + "'!B24,\"\")"] });
let reads = 0; w.ctx.progressLogsRead_ = () => { reads++; return { jamie: LOG('jamie'), ada: LOG('ada') }; };
const view = who => w.call(who, { action: 'progress' });
const boot = who => w.call(who, { action: 'boot', quiet: true }).me;

// Who can see it
ok('a team member who is not an apprentice is refused', view(molly).ok === false && view(molly).code === 'forbidden');
ok('sign-in tells the app who may see progress', boot(molly).progress === false && boot(jamie).progress === true && boot(adam).progress === true);
let v = view(jamie);
ok('an apprentice gets their own numbers', v.ok && v.apprentice === true && v.me.name === 'Jamie' && v.me.hasLog === true && v.me.pct === 63 && v.me.hoursToGo === 110.3 && v.me.level === 2 && v.me.finish === 'Apr 2027' && v.me.lastLogged === 'Nov 30, 2026', JSON.stringify(v.me));
ok('hours left are rounded to a tenth and keep their order', JSON.stringify(v.me.left) === '[{"label":"Practice teaching","hours":15},{"label":"Personal practice","hours":0},{"label":"Observation","hours":4.2},{"label":"Meetings","hours":5.9}]', JSON.stringify(v.me.left));
ok('meetings and co-teaching come through', JSON.stringify([v.me.lead, v.me.studio, v.me.coteach]) === '[{"done":11,"total":28},{"attended":18,"missed":1},{"claimed":1,"target":2}]', JSON.stringify([v.me.lead, v.me.studio, v.me.coteach]));
ok('an apprentice is never sent anyone else', v.people === undefined && JSON.stringify(v).indexOf('Bea') === -1 && JSON.stringify(v).indexOf('Nia') === -1);
v = view(bea);
ok('a percent typed as 74.7% and hours typed as 76.0 hrs still read correctly', v.me.pct === 75 && v.me.hoursToGo === 76 && v.me.finish === 'No hours logged in 8 weeks');
ok('a blank co-teaching cell is left off, not shown as zero', v.me.coteach === undefined && v.me.studio.missed === 0);
v = view(nia);
ok('an apprentice whose hours log is not connected still gets meetings and co-teaching', v.ok && v.me.hasLog === false && v.me.pct === undefined && v.me.left === undefined && v.me.lead === undefined && v.me.studio.attended === 10 && v.me.coteach.claimed === 0 && v.me.coteach.target === 2, JSON.stringify(v.me));
v = view(newbie);
ok('an apprentice who is not on the sheet yet gets an empty answer, not an error', v.ok && v.me === null && v.people === undefined);

// Admins
v = view(adam);
ok('an admin gets every apprentice and no card of their own', v.ok && v.apprentice === false && v.me === null && v.people.map(p => p.name).join() === 'Jamie,Bea,Nia,Ada');
v = view(ada);
ok('an admin who is also an apprentice gets only their own', v.ok && v.apprentice === true && v.me.name === 'Ada' && v.people === undefined && !/Jamie|Bea/.test(JSON.stringify(v)));
ok('broken cells in the sheet are left off, never passed along', v.me.hasLog === false && v.me.studio === undefined && v.me.coteach === undefined && JSON.stringify(v).indexOf('#') === -1, JSON.stringify(v.me));

// The shortcut to each apprentice's own hours log
const logs = (rows, tabs) => JSON.stringify(w.ctx.progressLogsFrom_(rows, t => tabs[t] || []));
const T = { _Sync_Jamie: ['', imp('jamie'), '=IMPORTRANGE("' + LOG('studio') + '", "Attendance!A1")'], _Sync_Bea: ['=IMPORTRANGE("https://docs.google.com/spreadsheets/d/' + LOG('bea') + '/edit#gid=0"; "Dashboard!A1")'] };
ok('each name gets the log its own numbers are imported from', logs([row('jamie', '_Sync_Jamie'), row('bea', '_Sync_Bea')], T) === JSON.stringify({ jamie: LOG('jamie'), bea: LOG('bea') }), logs([row('jamie', '_Sync_Jamie'), row('bea', '_Sync_Bea')], T));
ok('a name listed twice gets no link', logs([row('jamie', '_Sync_Jamie'), row('jamie', '_Sync_Bea')], T) === '{}');
ok('two names pointing at one log get no link', logs([row('jamie', '_Sync_Jamie'), row('bea', '_Sync_Jamie')], T) === '{}');
ok('a row that points at two people\'s tabs gets no link', logs([{ name: 'jamie', formulas: ["='_Sync_Jamie'!B1", "='_Sync_Bea'!B2"] }], T) === '{}');
ok('a tab with two logs, or none, gets no link', logs([row('jamie', '_Sync_Two'), row('nia', '_Sync_Gone')], { _Sync_Two: [imp('jamie'), imp('bea')] }) === '{}');
ok('sign-in gives an apprentice their own log only', boot(jamie).log === URL_('jamie') && boot(ada).log === URL_('ada') && !JSON.stringify(boot(jamie)).includes(LOG('ada')));
ok('nobody else is sent a log at sign-in, and an apprentice without one gets none', boot(molly).log === '' && boot(adam).log === '' && boot(bea).log === '');
ok('those who oversee apprentices get each person\'s log', JSON.stringify(view(adam).people.map(p => p.log || '')) === JSON.stringify([URL_('jamie'), '', '', URL_('ada')]));
ok('the workbook is looked through once a day, not at every sign-in', reads === 1, String(reads));
w.ctx.PropertiesService.getScriptProperties().setProperty('PROGRESS_LOGS', ''); const good = w.ctx.progressLogsRead_; w.ctx.progressLogsRead_ = () => { throw new Error('no sheet'); };
ok('if the workbook does not open, sign-in works with no link', boot(jamie).progress === true && boot(jamie).log === '');
w.ctx.progressLogsRead_ = good;

// Trouble
broken = true;
ok('if the workbook does not open, a clear message comes back', view(jamie).ok === false && view(jamie).code === 'error' && /did not load/.test(view(jamie).message));
ok('and sign-in still works', boot(jamie).progress === true);
broken = false;
ok('a made-up token gets nothing', w.ctx.route_({ action: 'progress', k: 'x'.repeat(32) }).code === 'auth');
const before = JSON.stringify(w.tables);
view(jamie); view(adam);
ok('looking at progress writes nothing to the app\'s own data', JSON.stringify(w.tables) === before);

console.log(out.join('\n'));
console.log('progress ' + out.filter(x => x.startsWith('PASS')).length + ' passed, ' + out.filter(x => x.startsWith('FAIL')).length + ' failed');
