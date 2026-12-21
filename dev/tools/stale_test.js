// Studio Today freshness rule (stStale in app.js), checked against fixed clock times in studio time.
const fs=require('fs');const s=fs.readFileSync(require('path').join(__dirname, '..', 'site', 'app.js'),'utf8');
const a=s.indexOf('  var ST_RUNS'), b=s.indexOf('  function drawToday()');
eval(s.slice(a,b));
const et=(iso)=>new Date(iso); // ISO with -05:00
const cases=[
 // Hourly rule for the 15-minute sync (2026-12-21).
 ['Mon 12/21 7:06a','2026-12-21T07:20:00-05:00',false,'fresh'],
 ['Mon 12/21 5:51a','2026-12-21T07:30:00-05:00',false,'about 100 minutes old, inside the window'],
 ['Mon 12/21 5:06a','2026-12-21T07:30:00-05:00',true,'over two hours old in the morning'],
 ['Sun 12/20 6:58p','2026-12-21T07:09:00-05:00',true,'last night\'s file at 7am (the case the owner saw)'],
 ['Mon 12/21 3:06a','2026-12-21T04:30:00-05:00',false,'overnight hourly file'],
 ['Sun 12/20 11:06p','2026-12-21T00:40:00-05:00',false,'just after midnight'],
 ['Thu 12/17 7:00p','2026-12-20T09:00:00-05:00',true,'days old'],
 ['Thu 12/31 11:51p','2027-01-01T00:30:00-05:00',false,'year wrap fresh'],
 ['Wed 12/30 7:00p','2027-01-01T09:00:00-05:00',true,'year wrap stale'],
 ['garbage','2026-12-20T12:00:00-05:00',false,'unreadable'],
];
let f=0;for(const [u,n,exp,name] of cases){const r=stStale(u,et(n)); if(r!==exp){f++;console.log('FAIL',name,r)} }
console.log('stale ' + (cases.length - f) + ' passed, ' + f + ' failed');
