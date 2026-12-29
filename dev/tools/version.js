// New versions load by themselves, and never while something is being written. Faked server, made-up names.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site');
const log = []; const check = (n, ok, x) => log.push((ok ? 'PASS ' : 'FAIL ') + n + (ok || x === undefined ? '' : '  [' + x + ']'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
let live = '1', broken = false;
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p === '/version.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ v: live })); }
  if (broken && p === '/app.js') { res.writeHead(500); return res.end(); }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const cats = [{ id: 'ann', name: 'Announcements', color: '#3F5FC0' }];
const posts = [{ id: 'f1', title: 'Hello', body: 'Hello team.', author: 'Casey Lark', categoryId: 'ann', createdAt: '2026-12-21T15:00:00Z', needsRead: true, forMe: true, links: [], readAt: '2026-12-21T16:00:00Z', ask: true }];
(async () => {
  await new Promise(r => server.listen(8798, r));
  const browser = await chromium.launch(); const errs = [];
  const open = async () => {
    live = '1'; broken = false;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
    await page.clock.install({ time: new Date('2026-12-22T15:00:00Z') });
    await page.route('**/script.google.com/**', route => {
      const q = JSON.parse(route.request().postData() || '{}');
      const out = q.action === 'boot' ? { ok: true, me: { id: 'p1', name: 'Casey Lark', firstName: 'Casey', role: 'admin' }, settings: {}, categories: cats, canPost: true, people: [], resources: [], contacts: [], posts } : { ok: true, replies: [], mine: [] };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto('http://localhost:8798/?k=' + 'k'.repeat(30)); await page.waitForSelector('.vw-hello'); await page.waitForTimeout(300);
    let loads = 0; page.on('load', () => loads++);
    page.on('framenavigated', () => {});
    return { ctx, page, loads: () => loads };
  };
  const ver = page => page.evaluate(() => (document.querySelector('script[src^="app.js"]').src.match(/v=(.*)/) || [])[1]);
  const back = async (page, secs) => { await page.clock.fastForward((secs === undefined ? 120 : secs) * 1000); await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(900); };
  const waits = async (name, setup) => {
    const s = await open(); await setup(s.page); live = '2'; await back(s.page);
    check('waits while ' + name, s.loads() === 0 && await ver(s.page) === '1', s.loads()); await s.ctx.close();
  };
  await Promise.resolve();
  {
    const s = await open(); await back(s.page); check('same version: nothing reloads', s.loads() === 0);
    await s.page.tap('[data-tab="bulletins"]'); live = '2'; await back(s.page, 20); check('a quick glance away does nothing', s.loads() === 0);
    await back(s.page); await s.page.waitForSelector('.page-title');
    check('coming back loads the new version', await ver(s.page) === '2', await ver(s.page));
    check('and stays on the same tab', (await s.page.textContent('.page-title')) === 'Bulletins' && /#\/bulletins$/.test(s.page.url()));
    check('one reload only', s.loads() === 1, s.loads());
    await back(s.page); check('no loop', s.loads() === 1, s.loads());
    await s.ctx.close();
  }
  { const s = await open(); live = '2'; broken = true; await back(s.page); check('new files can\'t be fetched: the old version stays up', s.loads() === 0 && !!(await s.page.$('.vw-hello')));
    broken = false; await back(s.page); await s.page.waitForSelector('.vw-hello'); check('and the next return tries again', await ver(s.page) === '2'); await s.ctx.close(); }
  { const s = await open(); live = '2';
    await s.page.evaluate(() => { const f = (t, y) => { const e = new Event(t, { bubbles: true }); e.touches = [{ clientX: 100, clientY: y }]; document.body.dispatchEvent(e); }; f('touchstart', 100); f('touchmove', 300); f('touchend', 300); });
    await s.page.waitForTimeout(900); await s.page.waitForSelector('.vw-hello'); check('pull to refresh loads it too', await ver(s.page) === '2'); await s.ctx.close(); }
  await waits('writing a post', async p => { await p.tap('[data-tab="bulletins"]'); await p.tap('.fab'); await p.waitForSelector('textarea'); });
  await waits('reading a post', async p => { await p.tap('[data-tab="bulletins"]'); await p.tap('.post-row'); await p.waitForSelector('.post-title'); });
  await waits('searching', async p => { await p.tap('[data-tab="bulletins"]'); await p.fill('#search', 'hel'); });
  await waits('in Settings', async p => { await p.tap('.vw-me'); });
  await waits('a half-written reply is kept, even from Home', async p => {
    await p.tap('[data-tab="bulletins"]'); await p.tap('.post-row'); await p.waitForSelector('.post-title');
    await p.evaluate(() => { location.hash = '#/reply/f1'; }); await p.waitForSelector('#rp-input', { state: 'attached' });
    if (!(await p.$('textarea'))) await p.locator('.rp-line-btn').first().click(); await p.fill('textarea', 'Half a thought');
    await p.evaluate(() => { document.activeElement.blur(); location.hash = '#/home'; }); await p.waitForSelector('.vw-hello');
  });
  check('no script errors', !errs.length, errs.join(' | '));
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('Error ' + e.message); process.exit(1); });
