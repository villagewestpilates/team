// Words that follow the clock and the chosen day (v84), and how links in Resources open. Faked server, made-up people, set clock.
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
const g = (start, who, kind) => ({ kind: kind || 'group', name: 'Ref I', start, dur: 50, instructor: who, cap: 8, booked: 5, wait: 0, room: kind === 'virtual' ? '' : 'group' });
// Casey works a split day: 7:00 to 9:00, then 4:00 to 6:00. Sam teaches at 8:30. A virtual session ends last, at 7:50.
const shifts = [{ who: 'Casey', start: '07:00', end: '09:00' }, { who: 'Casey', start: '16:00', end: '18:00' }];
const sess = [g('08:30', 'Sam'), g('19:00', 'Vic', 'virtual')];
const days = [['2026-12-22', 'Tue 12/22'], ['2026-12-23', 'Wed 12/23'], ['2026-12-24', 'Thu 12/24']].map((d, i) => ({ date: d[0], label: d[1], shifts: i ? [] : shifts, sessions: i ? [g('10:30', 'Sam')] : sess }));
const resources = [{ id: 't', title: 'Studio Today', url: 'https://example.com/old', screen: 'today', section: 'Essentials', kind: 'link', audience: 'everyone' },
  ...['Arketa staff login:link', 'Employee Handbook:document', 'Shared Drive:folder', 'Incident Report Form:form'].map((x, i) => ({ id: 'e' + i, title: x.split(':')[0], url: 'https://example.com/e' + i, section: 'Essentials', kind: x.split(':')[1], audience: 'everyone' })),
  { id: 'v', title: 'Checking people in for class', url: 'https://example.com/video', section: 'Arketa how-to', kind: 'video', audience: 'everyone' }];
(async () => {
  await new Promise(r => server.listen(8825, r));
  const browser = await chromium.launch(); const errs = [];
  const open = async (at, tz) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: tz || 'America/New_York', hasTouch: true, isMobile: true });
    const page = await ctx.newPage(); await page.clock.install({ time: new Date(at) }); page.on('pageerror', e => errs.push(e.message));
    await page.route('https://example.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: 'video page' }));
    await ctx.route('https://example.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: 'video page' }));
    await page.route('**/script.google.com/**', route => {
      const q = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (q.action === 'boot') out = { ok: true, me: { id: 'p1', name: 'Casey Lark', firstName: 'Casey', role: 'admin', manager: true }, settings: {}, categories: [], canPost: false, people: [], resources, contacts: [], posts: [] };
      else if (q.action === 'today') out = { ok: true, week: { updated: 'Tue 12/22 ' + new Date(Date.parse(at) - 18e4).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).replace(/\s?([AP])M/, (m, x) => x.toLowerCase()), days } };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto('http://localhost:8825/?k=' + 'k'.repeat(30)); await page.waitForSelector('.in-h'); await page.waitForTimeout(400);
    return { ctx, page };
  };
  const inH = p => p.textContent('.in-h');
  for (const [at, want, why] of [['2026-12-22T13:45:00Z', 'In today', 'people are in (8:45a)'], ['2026-12-22T17:00:00Z', 'In today', 'between the two halves of a split shift (noon)'], ['2026-12-22T22:59:00Z', 'In today', 'a minute before the last shift ends'],
    ['2026-12-22T23:00:00Z', 'Earlier today', 'the moment the last shift ends, with only a virtual session left'], ['2026-12-23T02:00:00Z', 'Earlier today', 'everything is over (9p)']]) {
    const { ctx, page } = await open(at); const h = await inH(page); check('"' + want + '" when ' + why, h === want, h);
    if (at === '2026-12-23T02:00:00Z') { check('and it agrees with "That\'s everything for today."', (await page.textContent('.band')).includes('That\'s everything for today.')); await page.screenshot({ path: path.join(OUT, 'home-evening.png') }); }
    await ctx.close();
  }
  { const { ctx, page } = await open('2026-12-22T22:59:00Z', 'America/Los_Angeles'); check('a phone on Pacific time still goes by studio time: before the end', (await inH(page)) === 'In today');
    await page.focus('.band-link'); await page.clock.runFor(125000); await page.waitForTimeout(200);
    check('left open, Home changes by itself when the last shift ends', (await inH(page)) === 'Earlier today', await inH(page));
    check('and the button being used keeps its place', await page.evaluate(() => document.activeElement.classList.contains('band-link'))); await ctx.close(); }
  { const { ctx, page } = await open('2026-12-22T17:00:00Z'); await page.tap('.band-link'); await page.waitForSelector('.st-tab');
    const t = () => page.textContent('#st-h1'); check('today showing: Studio Today', (await t()) === 'Studio Today');
    await page.screenshot({ path: path.join(OUT, 'studio-today.png') });
    await page.tap('.st-tab:nth-child(2)'); check('another day: Studio Schedule', (await t()) === 'Studio Schedule'); await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, 'studio-other-day.png') });
    await page.tap('[data-tab="home"]'); await page.waitForSelector('.band-link'); await page.tap('.band-link'); await page.waitForSelector('.st-tab');
    const on = await page.getAttribute('.st-tab[aria-pressed="true"]', 'aria-label'); check('coming back, the title still matches the day showing', ((await t()) === 'Studio Today') === on.startsWith('Tue'), on + ': ' + await t());
    await page.tap('.st-tab:nth-child(1)'); check('back to today: Studio Today', (await t()) === 'Studio Today');
    await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row');
    check('links to videos open outside the app', await page.$$eval('a.res-row', a => a.every(x => x.target === '_blank' && /noopener/.test(x.rel) && /noreferrer/.test(x.rel))));
    const [pop] = await Promise.all([ctx.waitForEvent('page'), page.tap('a.res-row[href$="/video"]')]); await pop.waitForLoadState();
    check('a video opens its own page, and the app stays where it was', pop.url() === 'https://example.com/video' && page.url().endsWith('#/resources') && !!(await page.$('.res-row')), pop.url()); await ctx.close(); }
  check('nothing in the app shows a page inside a frame', !/<iframe|createElement\('iframe'\)/.test(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8')));
  check('no script errors', !errs.length, errs.join(' | '));
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('Error ' + e.message.split('\n')[0]); process.exit(1); });
