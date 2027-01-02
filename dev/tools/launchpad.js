// Home as a launchpad (v83): the Full schedule button and the four shortcuts from Resources. Faked server, made-up people.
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
const R = (id, title, section, kind, more) => Object.assign({ id, title, url: 'https://example.com/' + id, section, kind, audience: 'everyone' }, more || {});
const today = R('st', 'Studio Today', 'Essentials', 'link', { screen: 'today' });
const ess = [R('al', 'Arketa staff login', 'Essentials', 'link'), R('hb', 'Employee Handbook', 'Essentials', 'document'), R('sd', 'Shared Drive', 'Essentials', 'folder'), R('ir', 'Incident Report Form', 'Essentials', 'form'), R('ev', 'E-Verify Participation', 'Essentials', 'document')];
const how = [R('ck', 'Checking people in for class', 'Arketa how-to', 'video'), R('al2', 'Setting the alarm', 'Studio how-to', 'video')];
const co = R('co', 'Co-Teaching Sign Up', 'Apprenticeship', 'spreadsheet', { screen: 'coteach' });
const day = (d, l, s) => ({ date: d, label: l, shifts: s ? [{ who: 'Casey', start: '11:30', end: '19:30' }] : [], sessions: s || [] });
const g = (start, name, who, booked) => ({ kind: 'group', name, start, dur: 50, instructor: who, cap: 8, booked, wait: 0, room: 'group' });
const week = { updated: 'Tue 12/22 7:06a', days: [day('2026-12-22', 'Tue 12/22', [g('08:30', 'Ref I', 'Sam', 5), g('09:30', 'Ref II', 'Sam', 6), g('16:30', 'Mat', 'Casey', 5)]), day('2026-12-23', 'Wed 12/23')] };
const post = (id, read) => ({ id, title: 'New towel bins', body: 'Used towels go in the bin by the door from Monday.', author: 'Casey Lark', categoryId: 'ann', createdAt: '2026-12-21T15:00:00Z', needsRead: true, forMe: true, links: [], readAt: read ? '2026-12-21T16:00:00Z' : '' });
const people = {
  manager: { me: { id: 'p1', name: 'Casey Lark', firstName: 'Casey', role: 'admin', manager: true }, res: [today].concat(ess, how, co) },
  instructor: { me: { id: 'p2', name: 'Sam Rivers', firstName: 'Sam', role: 'member' }, res: ess.concat(how) },
  apprentice: { me: { id: 'p3', name: 'Robin Hale', firstName: 'Robin', role: 'member', apprentice: true, coteach: true }, res: ess.concat(how, co) }
};
(async () => {
  await new Promise(r => server.listen(8823, r));
  const browser = await chromium.launch(); const errs = [];
  const open = async (who, o) => {
    o = o || {};
    const ctx = await browser.newContext({ viewport: { width: o.w || 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'America/New_York', hasTouch: true, isMobile: true });
    const page = await ctx.newPage(); await page.clock.install({ time: new Date('2026-12-22T12:10:00Z') });
    if (o.size) await page.addInitScript(s => localStorage.setItem('vwp.size', s), o.size);
    page.on('pageerror', e => errs.push(e.message));
    await page.route('**/script.google.com/**', route => {
      const q = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (q.action === 'boot') out = { ok: true, me: people[who].me, settings: {}, categories: [{ id: 'ann', name: 'Announcements', color: '#3F5FC0' }], canPost: false, people: [], resources: o.res || people[who].res, contacts: [], posts: [post('a', !o.unread)] };
      else if (q.action === 'today') out = { ok: true, week };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto('http://localhost:8823/?k=' + 'k'.repeat(30)); await page.waitForSelector('.home-b'); await page.waitForTimeout(900);
    return { ctx, page };
  };
  const tiles = p => p.$$eval('.quick-tile', a => a.map(x => x.textContent.trim()));
  const small = p => p.$$eval('.quick-tile, .quick-all, .band-link', a => a.filter(x => x.getBoundingClientRect().height < 44 || x.getBoundingClientRect().width < 44).length);
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [].some.call(document.querySelectorAll('.quick-tile, .quick-tile span, .band-link'), x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline'));
  const shot = (p, n) => p.screenshot({ path: path.join(OUT, n) });
  const want = 'Arketa staff login|Employee Handbook|Shared Drive|Incident Report Form';
  for (const who of ['manager', 'instructor', 'apprentice']) {
    const { ctx, page } = await open(who); const t = await tiles(page);
    check(who + ': the first four links of their own Resources', t.join('|') === want, t.join('|'));
    check(who + ': every button is at least 44 points', (await small(page)) === 0);
    check(who + ': the shortcuts come right after "caught up"', await page.evaluate(() => document.querySelector('.vw-ok').nextElementSibling.classList.contains('quick')));
    check(who + ': Full schedule shows only to people with the Studio tab', !!(await page.$('.band-link')) === (who === 'manager') && !!(await page.$('[data-tab="studio"]')) === (who === 'manager'));
    await shot(page, 'home-' + who + '.png');
    if (who === 'manager') {
      check('Full schedule has an arrow', (await page.$$('.band-link svg')).length === 2);
      await page.tap('.band-link'); await page.waitForTimeout(400);
      check('and opens the Studio tab', page.url().endsWith('#/today') && (await page.textContent('.tab.on')).includes('Studio'), page.url());
      await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row'); check('Resources has no category buttons', !(await page.$('[data-rcat]'))); await page.tap('[data-tab="home"]'); await page.waitForSelector('.quick-all');
      await page.tap('.quick-all'); await page.waitForSelector('.res-row');
      check('See all opens Resources with everything showing', page.url().endsWith('#/resources') && (await page.textContent('#res-list')).includes('Checking people in') && (await page.textContent('#res-list')).includes('Setting the alarm'));
    } else {
      const [pop] = await Promise.all([ctx.waitForEvent('page'), page.tap('.quick-tile')]);
      check(who + ': a shortcut opens its link', pop.url().includes('example.com/al') || pop.url() === 'about:blank' || pop.url().startsWith('chrome-error'), pop.url());
    }
    await ctx.close();
  }
  { const { ctx, page } = await open('manager', { unread: true });
    check('with something unread, the shortcuts sit below it', await page.evaluate(() => { const s = [...document.querySelectorAll('.vw-sec')]; return s[0].textContent.includes('New towel bins') && s[1].classList.contains('quick'); })); await shot(page, 'home-unread.png'); await ctx.close(); }
  for (const [n, res, c] of [['three', ess.slice(0, 3), 3], ['three, then another category', ess.slice(0, 3).concat(how), 3], ['none', [], 0], ['only an empty link and an app screen', [R('x', 'No link yet', 'Essentials', 'link', { url: '' }), co], 0]]) {
    const { ctx, page } = await open('instructor', { res }); check('links to show: ' + n, (await tiles(page)).length === c && !!(await page.$('.quick')) === !!c);
    if (c === 3) check('three leave no gap', await page.evaluate(() => { const a = document.querySelectorAll('.quick-tile'); return a[2].offsetWidth > a[0].offsetWidth * 1.9; })); await ctx.close(); }
  const broken = p => p.evaluate(() => [...document.querySelectorAll('.quick-tile > span')].filter(x => { x.style.overflowWrap = 'normal'; const b = x.scrollWidth > x.clientWidth + 1; x.style.overflowWrap = ''; return b; }).map(x => x.textContent));
  for (const [w, size] of [[320, 'standard'], [320, 'large'], [320, 'largest'], [375, 'largest'], [390, 'largest']]) { const { ctx, page } = await open('manager', { w, size }); const br = await broken(page); check(size + ' text at ' + w + ' wide: nothing cut off, no word split, nothing under 44 points', !(await wide(page)) && !(await small(page)) && !br.length, br.join()); await page.evaluate(() => document.querySelector('.quick').scrollIntoView({ block: 'end' })); await page.waitForTimeout(200); await shot(page, size + '-' + w + '.png'); await ctx.close(); }
  check('no script errors', !errs.length, errs.join(' | '));
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('Error ' + e.message.split('\n')[0]); process.exit(1); });
