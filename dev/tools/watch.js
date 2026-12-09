// Apprentice watch list checks at phone width with a faked server. Names, notes and links are made up.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'); const OUT = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const log = []; const check = (n, ok, x) => log.push((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const it = (id, date, mins, note, state, url) => Object.assign({ id, date, mins, note, state }, url ? { url } : {});
const LONG = 'A private lesson where we workshopped three exercises in detail. A great one to observe for tips and tricks, with lots of hands-on help and a long chat at the end about teaching groups.';
const GROUPS = own => { const s = x => own ? x : 'none'; const g = [
  { key: 'meet', title: 'LEAD meetings', items: [it('meet-1', '2026-01-11', 43, 'Stance, spine placement, new teacher nerves', s('log'), 'https://example.com/m1'), it('meet-2', '2026-01-18', 52, LONG, s('todo'), 'https://example.com/m2'), it('meet-d2026-10-06', '2026-10-06', 60, '', s('todo'))] },
  { key: 'l1r', title: 'Level 1 Reformer workouts', items: [it('l1r-1', '2026-01-06', 51, '', s('done'), 'https://example.com/r1'), it('l1r-2', '2026-01-13', 0, 'Started at the end of short box', s('todo'))] },
  { key: 'l1m', title: 'Level 1 Mat workouts', items: [it('l1m-1', '2026-01-08', 42, '', s('todo'))] },
  { key: 'l2r', title: 'Level 2 Reformer workouts', items: [it('l2r-1', '2026-06-25', 48, '', s('todo'))] },
  { key: 'l2m', title: 'Level 2 Mat workouts', items: [it('l2m-1', '2026-06-28', 43, '', s('todo'))] }];
  g.forEach(x => { x.total = x.items.length; x.done = x.items.filter(i => i.state === 'log' || i.state === 'done').length; }); return g; };
const PEOPLE = [{ name: 'Jamie', counts: [{ key: 'meet', done: 3, total: 3 }, { key: 'l1r', done: 1, total: 2 }] }, { name: 'Bea', counts: [{ key: 'meet', done: 1, total: 3 }, { key: 'l1r', done: 0, total: 2 }] }];

(async () => {
  await new Promise(r => server.listen(8783, r));
  const browser = await chromium.launch(); { const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.clock.setFixedTime(new Date('2026-11-25T18:44:00Z')); return c; }; } const base = 'http://localhost:8783/';
  async function session(who) {
    const own = !!who.apprentice, groups = who.empty ? [] : GROUPS(own); const sent = []; const mode = { down: false, offline: false, fail: '', hold: null };
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    const reply = extra => Object.assign({ ok: true, canCheck: own, groups }, who.role === 'admin' ? { people: PEOPLE } : {}, extra);
    await page.route('**/script.google.com/**', async route => {
      const req = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (req.action === 'boot') { const me = { id: 'p0', name: 'Jamie Test', firstName: 'Jamie', role: who.role, apprentice: own, coteach: false, progress: !!who.watch, tools: who.role === 'admin' }; if (who.watch !== undefined) me.watch = who.watch; out = { ok: true, me, settings: { beta: true }, categories: [], posts: [], canPost: who.role !== 'member', people: [], resources: [], contacts: [] }; }
      else if (req.action === 'watch') { sent.push(req); if (mode.offline) return route.abort(); out = mode.down ? { ok: false, code: 'error', message: 'The watch list did not load. Try again in a minute.' } : reply(); }
      else if (req.action === 'watchSet') {
        sent.push(req); if (mode.hold) await mode.hold; if (mode.offline) return route.abort();
        if (mode.fail) out = reply({ ok: false, code: 'gone', message: 'That one is no longer on the list.' });
        else { groups.forEach(g => { g.items.forEach(i => { if (i.id === req.item) i.state = req.done ? 'done' : 'todo'; }); g.done = g.items.filter(i => i.state === 'log' || i.state === 'done').length; }); out = reply(); }
      }
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto(base + '?k=' + 'k'.repeat(30)); await page.waitForSelector('#tabbar:not([hidden])');
    return { ctx, page, errors, sent, mode };
  }
  const shot = (page, n) => page.screenshot({ path: path.join(OUT, n + '.png'), fullPage: true });
  const text = async page => (await page.textContent('#app')).replace(/\s+/g, ' ');
  const toast = page => page.textContent('#toast');
  const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const boxes = page => page.$$eval('.w-row', e => e.map(x => { const b = x.querySelector('.w-box'); return !b ? 'none' : b.classList.contains('locked') ? 'log' : b.classList.contains('on') ? 'on' : 'off'; }).join());

  // People who should not see it
  let s = await session({ role: 'member', apprentice: false, watch: false }); let pg = s.page;
  check('a team member who is not an apprentice sees no watch list row on Home', !(await pg.$('[data-watch]')));
  await pg.evaluate(() => { location.hash = '#/watch'; }); await pg.waitForTimeout(200);
  check('and typing the address does not open it or ask the server', !(await pg.$('.w-row')) && s.sent.length === 0);
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true }); pg = s.page;
  check('with a server that has not been updated yet, the row stays hidden', !(await pg.$('[data-watch]')));
  await s.ctx.close();

  // An apprentice
  s = await session({ role: 'member', apprentice: true, watch: true }); pg = s.page;
  check('an apprentice sees Watch list in the Apprentices section on Home', (await pg.$$eval('.co-link .co-link-title', e => e.map(x => x.textContent).join('|'))) === 'Your progress|Watch list');
  await pg.click('[data-watch]'); await pg.waitForSelector('.w-row');
  let t = await text(pg);
  check('it opens on LEAD meetings with a short tab for each list', (await pg.textContent('.page-title')) === 'Watch list' && (await pg.$$eval('.w-tab', e => e.map(x => x.textContent).join('|'))) === 'Meetings|Level 1 Reformer|Level 1 Mat|Level 2 Reformer|Level 2 Mat' && (await pg.$eval('.w-tab.on', e => e.textContent)) === 'Meetings');
  check('it says how many are done', (await pg.textContent('.co-tally')).trim() === '1 of 3 done');
  check('each row shows the date, the minutes and the note from LEAD', t.includes('Jan 11, 2026') && t.includes('43 min') && t.includes('Stance, spine placement, new teacher nerves'));
  check('a meeting already in the LEAD log is ticked, labelled, and cannot be tapped', (await boxes(pg)) === 'log,off,off' && (await pg.$eval('.w-row', e => e.textContent)).includes('In your log') && !(await pg.$('.w-row [data-w-set="meet-1"]')));
  check('rows with a recording have a link that opens in a new tab, rows without do not', (await pg.$$eval('.w-link', e => e.map(x => x.getAttribute('href') + ' ' + x.target + ' ' + x.rel).join())) === 'https://example.com/m1 _blank noopener,https://example.com/m2 _blank noopener');
  check('a row with no recording says so instead of looking unfinished', (await pg.$$eval('.w-row', e => e[2].querySelector('.w-main').textContent.trim())) === 'Oct 6, 202660 minNo recording posted yet' && !(await pg.$$eval('.w-row', e => !!e[2].querySelector('.w-note,.w-link'))));
  const side = await pg.$$eval('.w-row', e => e.every(x => { const b = x.querySelector('.w-box').getBoundingClientRect(), m = x.querySelector('.w-main').getBoundingClientRect(); return m.left >= b.right && Math.abs(m.top - b.top) < 12; }));
  check('every row, ticked or not, has its box beside the text', side);
  const size = await pg.$eval('.w-box:not(.locked)', e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); });
  check('the box is big enough to tap', size >= 44, String(size));
  check('a long note wraps and nothing runs off the side', await fits(pg));
  check('the footer explains the log and that this does not add hours', t.includes('Notes are from LEAD.') && t.includes('already in your LEAD log are checked for you') && t.includes('does not add hours to your log'));
  await shot(pg, 'watch-apprentice');

  // Checking off
  let release; s.mode.hold = new Promise(r => { release = r; });
  await pg.click('[data-w-set="meet-2"]'); await pg.waitForTimeout(150);
  check('while saving, the box is not shown as done yet and every box is locked', (await boxes(pg)) === 'log,off,off' && (await pg.$$eval('button.w-box', e => e.every(x => x.disabled))));
  release(); s.mode.hold = null; await pg.waitForFunction(() => document.querySelectorAll('.w-box.on').length === 2);
  check('once the server has saved it, it shows as done and the count goes up', (await boxes(pg)) === 'log,on,off' && (await pg.textContent('.co-tally')).trim() === '2 of 3 done' && JSON.stringify(s.sent.filter(x => x.action === 'watchSet').map(x => [x.item, x.done])) === '[["meet-2",true]]');
  check('the checked box says how to undo it', (await pg.getAttribute('[data-w-set="meet-2"]', 'aria-checked')) === 'true' && (await pg.getAttribute('[data-w-set="meet-2"]', 'aria-label')).startsWith('Watched. Tap to uncheck'));
  await pg.click('[data-w-set="meet-2"]'); await pg.waitForFunction(() => document.querySelectorAll('.w-box.on').length === 1);
  check('tapping again unchecks it', (await boxes(pg)) === 'log,off,off' && s.sent[s.sent.length - 1].done === false);
  s.mode.fail = 'gone'; await pg.click('[data-w-set="meet-2"]'); await pg.waitForFunction(() => document.querySelector('#toast').textContent.includes('no longer'));
  check('if the server refuses, its message shows and the box stays unchecked', (await toast(pg)) === 'That one is no longer on the list.' && (await boxes(pg)) === 'log,off,off');
  s.mode.fail = ''; s.mode.offline = true; await pg.click('[data-w-set="meet-2"]'); await pg.waitForFunction(() => document.querySelector('#toast').textContent.includes('connection'));
  check('with no connection it says so and the box stays unchecked', (await boxes(pg)) === 'log,off,off' && !(await pg.$('button.w-box[disabled]')));
  s.mode.offline = false;

  // Switching lists
  await pg.click('[data-w-tab="l1r"]'); await pg.waitForFunction(() => document.querySelector('.section-label').textContent.includes('Reformer'));
  check('tapping a tab switches list and keeps its own count', (await pg.$eval('.w-tab.on', e => e.textContent)) === 'Level 1 Reformer' && (await pg.textContent('.co-tally')).trim() === '1 of 2 done' && (await boxes(pg)) === 'on,off');
  await pg.click('[data-w-set="l1r-2"]'); await pg.waitForFunction(() => document.querySelectorAll('.w-box.on').length === 2);
  check('after a check-off the same list stays open', (await pg.$eval('.w-tab.on', e => e.textContent)) === 'Level 1 Reformer' && (await pg.textContent('.co-tally')).trim() === '2 of 2 done');
  await shot(pg, 'watch-reformer');
  await pg.goBack(); await pg.waitForSelector('[data-watch]');
  check('going back returns to Home', !(await pg.$('.w-row')));
  check('no script errors for an apprentice', s.errors.length === 0, s.errors.join(';'));
  await s.ctx.close();

  // An admin
  s = await session({ role: 'admin', apprentice: false, watch: true }); pg = s.page;
  await pg.click('[data-watch]'); await pg.waitForSelector('.w-row'); t = await text(pg);
  check('an admin sees the list with no boxes and no personal count', (await boxes(pg)) === 'none,none,none' && !(await pg.$('.co-tally')) && !t.includes('In your log') && !t.includes('your LEAD log'));
  check('an admin sees who has watched how many in this list', (await pg.$$eval('.co-person', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()).join('|'))) === 'Jamie3 of 3|Bea1 of 3' && (await pg.$$eval('.co-count.met', e => e.length)) === 1);
  await pg.click('[data-w-tab="l1m"]'); await pg.waitForFunction(() => document.querySelector('.section-label').textContent.includes('Mat'));
  check('a list with no counts yet shows zero, not a blank', (await pg.$$eval('.co-count', e => e.map(x => x.textContent).join())) === '0 of 1,0 of 1');
  check('the admin view fits the phone', await fits(pg));
  await shot(pg, 'watch-admin');
  check('no script errors for an admin', s.errors.length === 0, s.errors.join(';'));
  await s.ctx.close();

  // Empty and trouble
  s = await session({ role: 'member', apprentice: true, watch: true, empty: true }); pg = s.page;
  await pg.click('[data-watch]'); await pg.waitForSelector('.calm');
  check('an empty list is explained', (await text(pg)).includes('Nothing on the list yet'));
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true, watch: true }); pg = s.page; s.mode.down = true;
  await pg.click('[data-watch]'); await pg.waitForSelector('.calm');
  check('if the tracker does not open, the server\'s message shows with Try again', (await text(pg)).includes('The watch list did not load. Try again in a minute.') && !!(await pg.$('.calm [data-watch]')));
  s.mode.down = false; await pg.click('.calm [data-watch]'); await pg.waitForSelector('.w-row');
  check('Try again loads it', (await boxes(pg)) === 'log,off,off');
  await s.ctx.close();

  // Largest text
  s = await session({ role: 'member', apprentice: true, watch: true }); pg = s.page;
  await pg.evaluate(() => { try { localStorage.setItem('vwp.size', 'largest'); } catch (e) {} }); await pg.reload(); await pg.waitForSelector('#tabbar:not([hidden])');
  await pg.click('[data-watch]'); await pg.waitForSelector('.w-row');
  check('at the largest text size nothing runs off the side', await fits(pg));
  await shot(pg, 'watch-largest');
  await s.ctx.close();

  await browser.close(); server.close();
  console.log(log.join('\n'));
})().catch(e => { console.log(log.join('\n')); console.log('Error ' + e.message); process.exit(1); });
