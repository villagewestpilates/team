// Studio Today screen checks. A pretend server hands over a made-up week; nothing real is read.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'site'), OUT = process.argv[2] || '.';
const log = []; const check = (n, ok, x) => log.push((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const day = (off) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + off * 86400000));
const label = (ds) => { const d = new Date(ds + 'T17:00:00Z'); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
let upd = null;
const week = () => ({ updated: upd || label(day(0)) + ' 9:58a', days: [0, 1, 2, 3, 4, 5, 6].map((o) => ({ date: day(o), label: label(day(o)), shifts: o === 0 ? [{ who: 'Robin', start: '09:00', end: '13:00' }] : [],
  sessions: o === 1 ? [] : [
    { kind: 'group', name: 'Reformer Flow', start: '00:05', dur: 50, instructor: 'Pat', cap: 8, booked: 6, wait: 1, room: 'group' },
    { kind: 'apparatus', name: 'Tower', start: '00:10', dur: 50, instructor: 'Lee', cap: 4, booked: 0, room: 'private' },
    { kind: 'private', name: 'Private', start: '09:00', dur: 55, instructor: 'Pat', client: 'Sam <b>T</b>', room: 'private' },
    { kind: 'group', name: 'Evening Mat', start: '23:00', dur: 55, instructor: 'Lee', cap: 8, booked: 3, room: 'group' }].concat(o === 2 ? [
    // A later day with a virtual private (no studio) and an in-person private whose room Arketa does not give.
    { kind: 'virtual', name: 'Virtual private', start: '12:00', dur: 50, instructor: 'Lee', client: 'Vic' },
    { kind: 'private', name: 'Private', start: '14:00', dur: 55, instructor: 'Pat', client: 'Uma' }] : []) })) });
let fail = false, calls = 0;
const boot = { ok: true, me: { id: 'p1', name: 'Molly Test', firstName: 'Molly', role: 'member' }, settings: {}, categories: [{ id: 'c', name: 'Announcements', color: '#3F5FC0' }], posts: [], canPost: false, people: [], defaultCategory: 'c',
  resources: [{ id: 'r1', title: 'Studio Today', url: 'https://example.com/old', section: 'Forms and tools', audience: 'everyone', about: 'Who is in the studio this week', words: '', screen: 'today' },
    { id: 'r2', title: 'Handbook', url: 'https://example.com/handbook', section: 'Forms and tools', audience: 'everyone', about: '', words: '' }],
  contacts: [{ name: 'The studio', label: 'Text the studio', phone: '+15555550100', primary: true }], serverTime: new Date().toISOString() };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const fake = (page) => page.route('**/script.google.com/**', (route) => {
  const q = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
  if (q.action === 'boot') out = boot;
  else if (q.action === 'today') { calls++; out = fail ? { ok: false, code: 'error', message: 'No schedule yet. Try again in a few minutes.' } : { ok: true, week: week() }; }
  route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
});
(async () => {
  await new Promise((r) => server.listen(8791, r)); const port = 8791;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await fake(page); fail = true;
  await page.goto('http://localhost:' + port + '/?k=' + 'k'.repeat(30)); await page.waitForSelector('#tabbar:not([hidden])');
  await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row');
  check('Studio Today is left out of Resources now it has its own tab (owner, 2026-12-21)', !(await page.$('.res-row[data-today]')) && !(await page.$('a.res-row[href*="example.com/old"]')) && !(await page.textContent('#res-list')).includes('Studio Today'));
  check('other resources still open as links', !!(await page.$('a.res-row[href="https://example.com/handbook"]')));
  await page.tap('[data-tab="studio"]'); await page.waitForSelector('.st .calm-title');
  check('a schedule that will not load says so, with Try again', (await page.textContent('.st .calm-title')).startsWith('No schedule yet') && !!(await page.$('.st [data-today]')));
  fail = false; await page.tap('.st [data-today]'); await page.waitForSelector('.st-grid');
  check('the schedule opens on today with seven day buttons', (await page.$$('.st-tab')).length === 7 && (await page.getAttribute('.st-tab >> nth=0', 'aria-pressed')) === 'true' && (await page.$eval('.st-day', (h) => h.firstChild.textContent)) === new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(day(0) + 'T12:00:00Z')));
  check('the summary counts classes and privates', /^3 classes, 1 private\. Last class end/.test(await page.textContent('.st-sum')), await page.textContent('.st-sum'));
  check('a team member sees a compact On shift list, not a paragraph', ((await page.textContent('.st-team-compact')) || '').includes('Robin9:00a\u20131:00p') && !/shift/i.test((await page.textContent('.st-team-compact')).replace('On shift', '')) && !(await page.$('.st-shift')), await page.textContent('.st-team-compact'));
  check('both rooms show, with bookings and a waitlist', (await page.$$eval('.st-head', (h) => h.map((x) => x.textContent).filter(Boolean).join('|'))) === 'Group studio|Private studio' && (await page.textContent('.st-grid')).includes('Pat, 6/8 +1'));
  check('an empty class is flagged', (await page.textContent('.st-zero')) === '0 booked');
  check('the Right now box and Both in use are gone (owner, 2026-12-20)', !(await page.$('.st-status')) && !(await page.textContent('.st-grid')).includes('Both in use'));
  check('text from the schedule is never read as HTML', (await page.textContent('.st-grid')).includes('Pat with Sam <b>T</b>') && !(await page.$('.st-grid b')));
  check('one Now line shows for today, inside a timeline that opens near Now', (await page.$$('.st-nowline')).length === 1 && !!(await page.$('.st-pill')) && (await page.$eval('.st-scroll', (b) => b.scrollTop >= 0)));
  check('a team member does not get the manager list', !(await page.$('details.st-team')));
  check('no colour key (owner, 2026-12-20)', !(await page.$('.st-key')));
  check('someone who isn\'t an apprentice gets no note about texting first', !(await page.$('.st-note')));
  { const p2 = await ctx.newPage(); boot.me.apprentice = true; await fake(p2); await p2.goto('http://localhost:' + port + '/?k=' + 'k'.repeat(30)); await p2.waitForSelector('[data-tab="studio"]'); await p2.tap('[data-tab="studio"]'); await p2.waitForSelector('.st-note');
    check('an apprentice does, and it uses the Contact number', (await p2.textContent('.st-note')) === 'Coming in to practice or film? Text the studio first.' && (await p2.getAttribute('.st-note a', 'href')) === 'sms:+15555550100');
    const kept = boot.resources; boot.resources = kept.filter((r) => r.screen !== 'today'); await p2.goto('about:blank'); await p2.goto('http://localhost:' + port + '/#/today'); await p2.waitForSelector('#tabbar:not([hidden])'); await p2.waitForTimeout(500);
    check('without Studio Today there is no tab or band, and an old link to it lands on Home', !(await p2.$('[data-tab="studio"]')) && !(await p2.$('.band')) && !!(await p2.$('.home-b')) && !(await p2.$('.st')));
    boot.resources = kept; boot.me.apprentice = false; await p2.close(); }
  check('no side scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  check('day buttons are big enough to tap', await page.$$eval('.st-tab', (b) => b.every((x) => x.getBoundingClientRect().height >= 44 && x.getBoundingClientRect().width >= 40)));
  await page.screenshot({ path: path.join(OUT, '01-today.png'), fullPage: true });
  { const at = await page.evaluate(async () => { window.scrollTo(0, 99999); await new Promise(r => setTimeout(r, 80)); const y = window.scrollY, b = document.querySelector('.st-tabs').getBoundingClientRect(), t = document.querySelector('.st-tab').getBoundingClientRect(), hit = document.elementFromPoint(t.left + 10, t.top + 10); return { y, top: b.top, on: !!(hit && hit.closest('.st-tab')) }; });
    check('the day buttons stay at the top while scrolling', at.y > 60 && Math.abs(at.top) < 1 && at.on, JSON.stringify(at)); await page.screenshot({ path: path.join(OUT, '01b-scrolled.png') }); await page.evaluate(() => window.scrollTo(0, 0)); }
  { const n = new Date(Date.now() - 5 * 60000), hh = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(n)) % 24, mm = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', minute: '2-digit' }).format(n).padStart(2, '0');
    upd = label(day(0)) + ' ' + (hh % 12 || 12) + ':' + mm + (hh < 12 ? 'a' : 'p'); }
  await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row'); { const c0 = calls; await page.tap('[data-tab="studio"]'); await page.waitForSelector('.st-grid'); while (calls === c0) await page.waitForTimeout(50); await page.waitForTimeout(200); }
  check('a schedule written a few minutes ago carries no warning', !(await page.$('.st-stale')));
  upd = label(day(-3)) + ' 7:00p';
  await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row'); { const c0 = calls; await page.tap('[data-tab="studio"]'); await page.waitForSelector('.st-grid'); while (calls === c0) await page.waitForTimeout(50); await page.waitForTimeout(200); }
  check('a schedule three days old says it may be out of date', ((await page.textContent('.st-stale')) || '').startsWith('This schedule may be out of date'));
  upd = null;
  await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row'); await page.tap('[data-tab="studio"]'); await page.waitForSelector('.st-grid');
  await page.tap('.st-tab >> nth=1'); await page.waitForTimeout(100);
  check('another day can be picked, and an empty day says so', (await page.getAttribute('.st-tab >> nth=1', 'aria-pressed')) === 'true' && (await page.textContent('.st-none')).startsWith('No classes') && !(await page.$('.st-status')));
  await page.tap('.st-tab >> nth=2'); await page.waitForTimeout(100);
  check('a later day has no right now line', !!(await page.$('.st-grid')) && !(await page.$('.st-status')) && !(await page.$('.st-pill')));
  {
    const heads = await page.$$eval('.st-head', (h) => h.map((x) => x.textContent).filter(Boolean).join('|'));
    const grid = await page.textContent('.st-grid'), warn = (await page.textContent('.st-roomwarn')) || '';
    check('always two studio columns, never a third', heads === 'Group studio|Private studio', heads);
    check('an in-person private with no room is a short, timed warning', warn.startsWith('Room not set in Arketa') && warn.includes('2:00p\u20132:55p Private, Pat') && !warn.includes('Uma'), warn);
    check('neither studio is shown free while a room is unknown', (await page.$$('.st-unk')).length === 2 && (await page.$$eval('.st-unk', (c) => c.every((x) => x.textContent === 'Room not set 2:00p to 2:55p'))) && (await page.$$eval('.st-free:not(.st-unk)', (c) => c.map((x) => x.textContent))).filter((t) => / to 2:00p$|^Free (from )?2:55p/.test(t)).length === 4);
    check('a virtual private takes no studio and is listed apart', !grid.includes('Virtual') && ((await page.textContent('.st-offsite')) || '').includes('12:00p\u201312:50p Virtual private, Lee'));
  }
  check('the tab bar stays, on Studio', (await page.getAttribute('[data-tab="studio"]', 'aria-current')) === 'page');
  await page.goBack(); await page.waitForTimeout(300);
  check('Back leaves the schedule', !(await page.$('.st')));
  await page.reload(); await page.waitForSelector('#tabbar:not([hidden])'); await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForSelector('.st-grid');
  check('the screen can be reopened directly', (await page.$$('.st-tab')).length === 7);
  await ctx.close();
  const big = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  const p2 = await big.newPage(); p2.on('pageerror', (e) => errors.push(e.message));
  await fake(p2);
  await p2.goto('http://localhost:' + port + '/?k=' + 'k'.repeat(30)); await p2.waitForSelector('#tabbar:not([hidden])');
  await p2.tap('[data-tab="studio"]'); await p2.waitForSelector('.st-grid');
  check('small phone: no side scroll', await p2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await p2.screenshot({ path: path.join(OUT, '02-today-small.png'), fullPage: true });
  await big.close();
  // Apprentices see Private without the client's name (2026-12-20).
  boot.me.apprentice = true;
  const ap = await browser.newContext({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
  const p3 = await ap.newPage(); p3.on('pageerror', (e) => errors.push(e.message));
  await fake(p3);
  await p3.goto('http://localhost:' + port + '/?k=' + 'k'.repeat(30)); await p3.waitForSelector('#tabbar:not([hidden])');
  await p3.evaluate(() => { location.hash = '#/today'; }); await p3.waitForSelector('.st-grid');
  const g = await p3.textContent('.st-grid');
  check('an apprentice sees the private session but not the client', g.includes('Private') && !g.includes('Sam'), g.slice(0, 120));
  await ap.close(); boot.me.apprentice = false;
  // Management (server flag from the Arketa role) gets Today's Team, open, one row per person in order of first start.
  boot.me.manager = true;
  const mg = await browser.newContext({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
  const p4 = await mg.newPage(); p4.on('pageerror', (e) => errors.push(e.message));
  await fake(p4);
  await p4.goto('http://localhost:' + port + '/?k=' + 'k'.repeat(30)); await p4.waitForSelector('#tabbar:not([hidden])');
  await p4.evaluate(() => { location.hash = '#/today'; }); await p4.waitForSelector('details.st-team');
  check('management sees Today\u2019s Team, open by default', (await p4.textContent('details.st-team summary h3')) === 'Today\u2019s Team' && (await p4.$eval('details.st-team', (d) => d.open)));
  const who = await p4.$$eval('.st-team-who', (e) => e.map((x) => x.textContent).join('|'));
  check('one row per person, ordered by first start', who === 'Pat|Lee|Robin', who);
  check('the team list carries no client names', !(await p4.textContent('details.st-team')).includes('Sam'));
  check('no "not confirmed" note and no info icon under the team list (owner, 2026-12-21)', !(await p4.textContent('details.st-team')).includes('not confirmed') && !(await p4.$('.st-info')) && !(await p4.$('.st-team-foot')));
  await p4.tap('details.st-team summary'); check('it can be collapsed', !(await p4.$eval('details.st-team', (d) => d.open)));
  await mg.close(); boot.me.manager = false;
  check('no script errors', errors.length === 0, errors.join(' | '));
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch((e) => { console.log(log.join('\n')); console.log('Error ' + e.message.split('\n')[0]); process.exit(1); });
