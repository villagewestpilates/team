// Checks the Text the studio button on Home and inside a post. Faked server, made-up number.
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
const post = (id, title, body) => ({ id, title, body, author: 'Adam', categoryId: 'c', createdAt: '2026-11-24T15:00:00Z', needsRead: true, links: [] });
const data = (contacts, canPost) => ({ ok: true, me: { id: 'p', name: 'Molly H', firstName: 'Molly', role: canPost ? 'admin' : 'member' }, settings: {}, categories: [{ id: 'c', name: 'Policies', color: '#3F5FC0' }], canPost, people: [], resources: [], contacts,
  posts: [post('a', 'Client health updates', 'Please text the studio when a client mentions a new injury.\n\nWe pass it to every teacher before class.\n\nThank you for looking out for our clients.'), post('b', 'Holiday week schedule', 'The studio is closed Thursday.\n\nClasses pick back up Friday morning.')] });
(async () => {
  await new Promise(r => server.listen(8779, r));
  const browser = await chromium.launch();
  const open = async (contacts, canPost, width, size) => {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    if (size) await page.addInitScript(s => localStorage.setItem('vwp.size', s), size);
    await page.route('**/script.google.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(data(contacts, canPost)) }));
    await page.goto('http://localhost:8779/?k=' + 'k'.repeat(30)); await page.waitForSelector('.top'); await page.waitForTimeout(400);
    return page;
  };
  const line = [{ name: 'The studio', label: 'Text the studio', phone: '+14105550123', primary: true }, { name: 'Someone', label: 'Text someone', phone: '+14105550199' }];
  const box = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1; return { w: r.width, h: r.height, right: r.right, bottom: r.bottom, top: r.top, href: e.getAttribute('href'), label: e.getAttribute('aria-label'), text: e.textContent.trim(), vw: window.innerWidth, tabTop: document.querySelector('#tabbar').getBoundingClientRect().top, z }; }, sel);

  let page = await open(line, false, 390);
  let b = await box(page, '.textus-fab');
  check('Home shows the button for a team member', !!b);
  check('it opens a blank text to the studio line from the Contact list', b && b.href === 'sms:+14105550123', b && b.href);
  check('it is an icon only, named for screen readers', b && b.label === 'Text the studio' && b.text === '');
  check('tap area is at least 44 by 44', b && b.w >= 44 && b.h >= 44, b && b.w + 'x' + b.h);
  check('it sits lower right, just above the bottom bar', b && b.right > b.vw - 40 && b.bottom < b.tabTop && b.bottom > b.tabTop - 40, b && JSON.stringify(b));
  await page.screenshot({ path: path.join(OUT, 'home-member.png') });
  await page.tap('#tabbar .tab:nth-child(2)'); await page.waitForTimeout(300);
  check('it is on Home only', !(await page.$('.textus-fab')) && !(await page.$('.hello')));
  await page.tap('#tabbar .tab:nth-child(1)'); await page.waitForTimeout(300); await page.click('button[data-open="a"]'); await page.waitForSelector('.post-title'); await page.waitForTimeout(300);
  const inl = await page.evaluate(() => { const a = document.querySelector('.ask-text .textus'); if (!a) return null; const p = a.parentElement.firstElementChild; const r = a.getBoundingClientRect(), q = p.getBoundingClientRect(); return { href: a.getAttribute('href'), beside: r.left >= q.right - 1 && r.top < q.bottom && r.bottom > q.top, says: p.textContent, n: document.querySelectorAll('.post-body .textus').length, w: r.width, h: r.height, fits: document.documentElement.scrollWidth <= window.innerWidth }; });
  check('a post that asks for a text shows the button beside that sentence', inl && inl.beside && /text the studio/i.test(inl.says) && inl.n === 1 && inl.href === 'sms:+14105550123', JSON.stringify(inl));
  check('the in-post button is at least 44 by 44 and the page fits', inl && inl.w >= 44 && inl.h >= 44 && inl.fits);
  check('nothing new is pinned to the bottom of a post', !(await page.$('.readbar .textus')) && (await page.evaluate(() => getComputedStyle(document.querySelector('.post-body .textus')).position)) !== 'fixed');
  await page.screenshot({ path: path.join(OUT, 'post-asks.png') });
  await page.click('[data-back]'); await page.waitForTimeout(400); await page.click('[data-open="b"]'); await page.waitForSelector('.post-title'); await page.waitForTimeout(300);
  check('a post that does not ask for a text has no button', !(await page.$('.post-body .textus')));
  await page.context().close();

  page = await open(line, true, 390);
  await page.click('[data-tab="team"]'); await page.waitForSelector('.switch-row[data-editmode]'); await page.click('.switch-row[data-editmode]'); await page.waitForTimeout(300); await page.click('[data-tab="home"]'); await page.waitForSelector('.fab'); await page.waitForTimeout(3200);
  const both = await page.evaluate(() => { const f = document.querySelector('.fab'), t = document.querySelector('.textus-fab'); if (!f || !t) return null; const a = f.getBoundingClientRect(), c = t.getBoundingClientRect(); return { clear: c.bottom <= a.top, on: c.top > 0 }; });
  check('with New post showing, the button sits above it without overlap', both && both.clear && both.on, JSON.stringify(both));
  await page.screenshot({ path: path.join(OUT, 'home-admin.png') });
  await page.context().close();

  page = await open([], false, 390);
  check('no studio line in the Contact list: no button', !(await page.$('.textus')));
  await page.context().close();

  page = await open(line, false, 320, 'largest');
  b = await box(page, '.textus-fab');
  check('small phone at Largest text: still on screen above the bar', b && b.right * 1 <= b.vw + 1 && b.bottom <= b.tabTop + 1 && b.w >= 44, b && JSON.stringify(b));
  await page.screenshot({ path: path.join(OUT, 'home-320-largest.png') });
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.error(e); process.exit(1); });
