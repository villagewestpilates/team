// Pictures of the Concept B Home for each role. Faked server, made-up names, a fixed clock (Tue Dec 22, 8:40a Eastern).
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'); const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const cats = [{ id: 'pol', name: 'Policies', color: '#7A5BB5' }, { id: 'sch', name: 'Schedule', color: '#4E8A6A' }, { id: 'pro', name: 'Promotions & Events', color: '#B08A2E' }];
const post = (id, cat, title, body, extra) => Object.assign({ id, title, body, author: 'Morgan', categoryId: cat, createdAt: '2026-12-19T15:00:00Z', needsRead: true, forMe: true, links: [] }, extra || {});
const unreadPosts = [post('u1', 'pol', 'Updated late cancel wording for clients', 'When a client cancels inside 12 hours, use the new wording below.', { readBy: '2026-12-23' }), post('u2', 'sch', 'Holiday week schedule', 'Studio hours change Dec 24 to Jan 1.', { readBy: '2026-12-24' })];
const fyiPosts = [post('f1', 'pro', 'Downtown tree lighting Friday', 'Main St closes at 5:00p. Suggest the lot behind the bank.', { needsRead: false }), post('f2', 'pro', 'New grip socks are in', 'Two new colors at the front desk.', { needsRead: false, createdAt: '2026-12-15T15:00:00Z' })];
const res = [{ id: 'r1', title: 'Studio Today', screen: 'today', section: 'tools' }, { id: 'r2', title: 'Open and close checklist', url: 'https://example.com/openclose', section: 'tools' }];
const days = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'];
const lab = ['Tue 12/22', 'Wed 12/23', 'Thu 12/24', 'Fri 12/25', 'Sat 12/26', 'Sun 12/27', 'Mon 12/28'];
const busyDay = [
  { kind: 'group', name: 'Ref I', start: '07:00', dur: 50, instructor: 'Riley', cap: 8, booked: 8, wait: 0 },
  { kind: 'group', name: 'Ref I', start: '09:30', dur: 50, instructor: 'Sam', cap: 8, booked: 6, wait: 0 },
  { kind: 'private', name: 'Private', start: '11:00', dur: 55, instructor: 'Sam', client: 'Tony D.' },
  { kind: 'group', name: 'Ref 1.5', start: '12:00', dur: 50, instructor: 'Riley', cap: 8, booked: 7, wait: 0 },
  { kind: 'duet', name: 'Duet', start: '15:30', dur: 55, instructor: 'Morgan', client: 'Sara M. and Lee K.' },
  { kind: 'group', name: 'Ref II', start: '17:30', dur: 50, instructor: 'Sam', cap: 8, booked: 8, wait: 2 },
  { kind: 'group', name: 'Mat', start: '19:00', dur: 55, instructor: 'Riley', cap: 8, booked: 1, wait: 0 },
  { kind: 'meeting', name: 'Apprentice meeting', start: '19:00', dur: 60, instructor: 'Morgan', cap: 6, booked: 4, wait: 0 }];
const quietDay = [{ kind: 'group', name: 'Ref I', start: '09:30', dur: 50, instructor: 'Riley', cap: 8, booked: 5, wait: 0 }, { kind: 'group', name: 'Mat', start: '17:30', dur: 55, instructor: 'Riley', cap: 8, booked: 4, wait: 0 }];
const week = busy => ({ updated: 'Tue 12/22 6:28a', days: days.map((d, i) => ({ date: d, label: lab[i], shifts: i === 0 && busy ? [{ who: 'Robin', start: '11:30', end: '19:30' }] : [], sessions: i === 0 ? (busy ? busyDay : quietDay) : i === 2 ? [{ kind: 'group', name: 'Ref I', start: '09:30', dur: 50, instructor: 'Sam', cap: 8, booked: 4, wait: 0 }] : [] })) });
const who = { instructor: { id: 'p1', name: 'Sam Rivers', firstName: 'Sam', role: 'member' }, apprentice: { id: 'p2', name: 'Jamie Lane', firstName: 'Jamie', role: 'member', apprentice: true, coteach: true, progress: true }, admin: { id: 'p3', name: 'Morgan Hale', firstName: 'Morgan', role: 'admin' } };
(async () => {
  await new Promise(r => server.listen(8795, r));
  const browser = await chromium.launch();
  const shots = [['instructor', 0], ['instructor', 1], ['apprentice', 0], ['apprentice', 1], ['admin', 0], ['admin', 1]];
  let n = 1;
  for (const [role, busy] of shots) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'America/New_York' });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date('2026-12-22T13:40:00Z') });
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.route('**/script.google.com/**', route => {
      const q = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (q.action === 'boot') out = { ok: true, me: who[role], settings: { beta: true }, categories: cats, canPost: role === 'admin', people: [], resources: res, contacts: [], posts: (busy ? unreadPosts : []).concat(fyiPosts) };
      else if (q.action === 'today') out = { ok: true, week: week(busy) };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto('http://localhost:8795/?k=' + 'k'.repeat(30)); await page.waitForSelector('.band-row, .band-big'); await page.waitForTimeout(900);
    await page.evaluate(() => { const t = document.getElementById('tabbar'); if (t) t.style.position = 'static'; });
    await page.screenshot({ path: path.join(OUT, `${n++}-${role}-${busy ? 'busy' : 'quiet'}.png`), fullPage: true });
    console.log(role, busy ? 'busy' : 'quiet', 'errors:', errs.length ? errs.join(' | ') : 'none', '| tabs:', await page.$$eval('.tab', t => t.map(x => x.textContent).join(',')));
    await ctx.close();
  }
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
