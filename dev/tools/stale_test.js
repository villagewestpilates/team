// Studio Today freshness rule (stStale in app.js), checked against fixed clock times in studio time.
const fs=require('fs');const s=fs.readFileSync(require('path').join(__dirname, '..', 'site', 'app.js'),'utf8');
const a=s.indexOf('  var ST_RUNS'), b=s.indexOf('  function drawToday()');
eval(s.slice(a,b));
const et=(iso)=>new Date(iso); // ISO with -05:00
const cases=[
 ['Sun 12/20 10:01a','2026-12-20T10:30:00-05:00',false,'fresh, before grace of 10am'],
 ['Sun 12/20 10:01a','2026-12-20T12:00:00-05:00',false,'10am file at noon'],
 ['Sat 12/19 7:00p','2026-12-20T09:00:00-05:00',false,'overnight before first run'],
 ['Sat 12/19 7:00p','2026-12-20T11:05:00-05:00',true,'10am run missed'],
 ['Sun 12/20 9:59a','2026-12-20T11:05:00-05:00',false,'run landed at 9:59'],
 ['Thu 12/17 7:00p','2026-12-20T09:00:00-05:00',true,'days old'],
 ['Thu 12/31 7:00p','2027-01-01T09:00:00-05:00',false,'year wrap fresh'],
 ['Wed 12/30 7:00p','2027-01-01T09:00:00-05:00',true,'year wrap stale'],
 ['garbage','2026-12-20T12:00:00-05:00',false,'unreadable'],
 ['Sun 12/20 7:00p','2026-12-20T23:30:00-05:00',false,'late night'],
];
let f=0;for(const [u,n,exp,name] of cases){const r=stStale(u,et(n)); if(r!==exp){f++;console.log('FAIL',name,r)} }
console.log('stale ' + (cases.length - f) + ' passed, ' + f + ' failed');
