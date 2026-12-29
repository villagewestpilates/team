// Home band and bulletin row checks (owner's polish list, 2026-12-21). Faked server, made-up names, fixed clock (Tue Dec 22, 7:10a Eastern).
// Also saves phone pictures of the manager's and an instructor's Home, and the Bulletins list.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'); const OUT = process.argv[2] || '.'; fs.mkdirSync(OUT, { recursive: true });
const log = []; const check = (n, ok, x) => log.push((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const cats = [{ id: 'ann', name: 'Announcements', color: '#3F5FC0' }];
const posts = [{ id: 'f1', title: 'Hello from the front desk', body: 'Hello team.', author: 'Casey Lark', categoryId: 'ann', createdAt: '2026-12-21T15:00:00Z', needsRead: false, forMe: true, links: [], readAt: '2026-12-21T16:00:00Z' }];
const res = [{ id: 'r1', title: 'Studio Today', url: 'https://example.com/old', screen: 'today', section: 'Tools', audience: 'everyone' },
  { id: 'r2', title: 'Handbook', url: 'https://example.com/handbook', section: 'Tools', audience: 'everyone' }];
const days = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'];
const lab = ['Tue 12/22', 'Wed 12/23', 'Thu 12/24', 'Fri 12/25', 'Sat 12/26', 'Sun 12/27', 'Mon 12/28'];
const g = (start, name, who, booked, wait) => ({ kind: 'group', name, start, dur: 50, instructor: who, cap: 8, booked, wait, room: 'group' });
const p = (start, who, client) => ({ kind: 'private', name: 'Private', start, dur: 50, instructor: who, client, room: 'private' });
const today = [g('05:30', 'Ref 1.5', 'Riley', 5, 0), g('06:30', 'Ref 1.5', 'Riley', 1, 0), g('08:30', 'Ref I', 'Sam', 2, 0), g('09:30', 'Ref II', 'Sam', 6, 0),
  p('11:30', 'Casey', 'Jo T.'), p('12:20', 'Casey', 'Pat Q.'), g('16:30', 'Mat', 'Casey', 5, 0), g('17:30', 'Ref II', 'Casey', 7, 0), g('18:30', 'Ref 1.5', 'Casey', 8, 2),
  { kind: 'virtual', name: 'Virtual private', start: '20:00', dur: 50, instructor: 'Vic', client: 'Lee K.' }];
const week = { updated: 'Tue 12/22 7:06a', days: days.map((d, i) => ({ date: d, label: lab[i], shifts: i === 0 ? [{ who: 'Casey', start: '11:30', end: '19:30' }] : [], sessions: i === 0 ? today : [] })) };
const who = { manager: { id: 'p1', name: 'Casey Lark', firstName: 'Casey', role: 'admin', manager: true }, instructor: { id: 'p2', name: 'Sam Rivers', firstName: 'Sam', role: 'member' } };
(async () => {
  await new Promise(r => server.listen(8796, r));
  const browser = await chromium.launch(); const errs = [];
  const open = async (role) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'America/New_York', hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date('2026-12-22T12:10:00Z') });
    page.on('pageerror', e => errs.push(e.message));
    await page.route('**/script.google.com/**', route => {
      const q = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (q.action === 'boot') out = { ok: true, me: who[role], settings: { beta: true }, categories: cats, canPost: false, people: [], resources: res, contacts: [], posts };
      else if (q.action === 'today') out = { ok: true, week };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto('http://localhost:8796/?k=' + 'k'.repeat(30)); await page.waitForSelector('.band-row'); await page.waitForTimeout(600);
    return { ctx, page };
  };
  { // Manager with a shift who also teaches.
    const { ctx, page } = await open('manager');
    const band = await page.textContent('.band');
    const big = await page.textContent('.band-big'), sub = await page.textContent('.band-sub');
    check('the count stays, with no "spots booked"', big === '7 classes, 3 privates.' && !band.includes('spots booked'), big);
    check('utilization is a small line under it, from booked over capacity', sub === '61% utilization', sub);
    const rows = await page.$$eval('.band-row', r => r.map(x => x.textContent));
    check('her own shift is the first row', rows[0] === '11:30aYour shift, until 7:30p', rows[0]);
    check('a full class with a waitlist reads Full +2', rows.some(r => r.startsWith('6:30pYou: Ref 1.5') && r.endsWith('Full +2')), rows.join(' | '));
    check('no highlighted "needs a look" rows for other people\u2019s classes', !(await page.$('.band-v.hot')) && !band.includes('Nothing needs a look') && !band.includes('with Riley'));
    const inToday = (await page.$$eval('.in-p', r => r.map(x => x.firstChild.textContent + ' ' + [...x.querySelectorAll('.in-t')].map(t => t.textContent).join(', ')))).join(' | ');
    check('In today lists everyone scheduled in the studio, shifts and teaching, in order, a line each', inToday === 'Riley 5:30a to 7:20a | Sam 8:30a to 10:20a | Casey 11:30a to 7:30p', inToday);
    check('a virtual-only teacher is not counted as in the studio', !inToday.includes('Vic'));
    await page.evaluate(() => { const t = document.getElementById('tabbar'); if (t) t.style.position = 'static'; });
    await page.screenshot({ path: path.join(OUT, '1-home-manager.png'), fullPage: true });
    await page.tap('[data-tab="bulletins"]'); await page.waitForSelector('.post-row'); await page.waitForTimeout(700);
    const sub2 = await page.textContent('.post-row .post-row-sub');
    check('a bulletin row shows its author\u2019s first name under the title', sub2.startsWith('Casey·Announcements'), sub2);
    await page.screenshot({ path: path.join(OUT, '3-bulletins.png') });
    await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row');
    check('Resources leaves out Studio Today (it has its own tab)', !(await page.textContent('#res-list')).includes('Studio Today') && !!(await page.$('[data-tab="studio"]')));
    await ctx.close();
  }
  { // Instructor: no counts, no In today.
    const { ctx, page } = await open('instructor');
    const band = await page.textContent('.band');
    check('an instructor gets their own day, no utilization and no In today', (await page.textContent('.band-label')) === 'Today' && (await page.textContent('.band-big')).startsWith('You') && !(await page.$('.band-sub')) && !band.includes('In today'), band.slice(0, 80));
    await page.evaluate(() => { const t = document.getElementById('tabbar'); if (t) t.style.position = 'static'; });
    await page.screenshot({ path: path.join(OUT, '2-home-instructor.png'), fullPage: true });
    await ctx.close();
  }
  check('no script errors', errs.length === 0, errs.join(' | '));
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('Error ' + e.message.split('\n')[0]); process.exit(1); });
