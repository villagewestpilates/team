// Checks that Home has no floating Text the studio button (removed 2026-12-17) and that the in-post one works. Faked server, made-up number.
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
const data = (contacts, canPost, tools) => ({ ok: true, me: { id: 'p', name: 'Molly H', firstName: 'Molly', role: canPost ? 'admin' : 'member' }, settings: {}, categories: [{ id: 'c', name: 'Policies', color: '#3F5FC0' }], canPost, people: [], resources: tools || [], contacts,
  posts: [post('a', 'Client health updates', 'Please text the studio when a client mentions a new injury.\n\nWe pass it to every teacher before class.\n\nThank you for looking out for our clients.'), post('b', 'Holiday week schedule', 'The studio is closed Thursday.\n\nClasses pick back up Friday morning.')] });
(async () => {
  await new Promise(r => server.listen(8779, r));
  const browser = await chromium.launch();
  const open = async (contacts, canPost, width, size, tools) => {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
    const page = await ctx.newPage();
    if (size) await page.addInitScript(s => localStorage.setItem('vwp.size', s), size);
    await page.route('**/script.google.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(data(contacts, canPost, tools)) }));
    await page.goto('http://localhost:8779/?k=' + 'k'.repeat(30)); await page.waitForSelector('.top'); await page.waitForTimeout(400);
    return page;
  };
  const line = [{ name: 'The studio', label: 'Text the studio', phone: '+14105550123', primary: true }, { name: 'Someone', label: 'Text someone', phone: '+14105550199' }];
  const box = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1; return { w: r.width, h: r.height, right: r.right, bottom: r.bottom, top: r.top, href: e.getAttribute('href'), label: e.getAttribute('aria-label'), text: e.textContent.trim(), vw: window.innerWidth, tabTop: document.querySelector('#tabbar').getBoundingClientRect().top, z }; }, sel);

  let page = await open(line, false, 390);
  check('Home has no floating Text the studio button', !(await page.$('.textus-fab')) && !(await page.$('.screen a[href^="sms:"]')));
  check('Home no longer lists posts already read', !/Already read/i.test(await page.textContent('.screen')));
  await page.screenshot({ path: path.join(OUT, 'home-member.png') });
  await page.tap('#tabbar .tab:nth-child(2)'); await page.waitForTimeout(300);
  check('nor on Bulletins', !(await page.$('.textus-fab')));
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
  check('someone who can post: Home has no New post and no floating text button', !(await page.$('.fab')) && !(await page.$('.textus-fab')));
  await page.screenshot({ path: path.join(OUT, 'home-admin.png') });
  await page.tap('#tabbar .tab:nth-child(2)'); await page.waitForSelector('.fab');
  check('New post lives on Bulletins', !!(await page.$('.fab')));
  await page.context().close();

  page = await open([], false, 390);
  check('no studio line in the Contact list: no button', !(await page.$('.textus')));
  await page.context().close();

  // Daily tools on Home, and your own number left off Contact (2026-12-18).
  page = await open(line, false, 390);
  check('no Studio Today in Resources: Home shows no band', !(await page.$('.band')));
  await page.context().close();
  const tools = [{ id: 'r1', title: 'Studio Today', url: 'https://example.com/old', section: 'Essentials', audience: 'everyone', screen: 'today' },
    { id: 'r2', title: 'Opening and Closing Quick Reference', url: 'https://example.com/openclose', section: 'In the studio', audience: 'everyone' },
    { id: 'r3', title: 'Employee Handbook', url: 'https://example.com/handbook', section: 'Essentials', audience: 'everyone' }].sort((a, b) => a.section < b.section ? -1 : 1);
  const people = [line[0], { name: 'Molly', phone: '+14105550111' }, { name: 'Jordan', phone: '+14105550122' }];
  for (const w of [390, 320]) {
    page = await open(people, false, w, w === 320 ? 'xl' : null, tools);
    const q = await page.evaluate(() => { const b = [...document.querySelectorAll('.band-foot .band-link')]; return { n: b.length, text: b.map(e => e.textContent.trim()).join('|'), minH: Math.min(...b.map(e => e.getBoundingClientRect().height)), fits: document.documentElement.scrollWidth <= window.innerWidth, cut: b.some(e => e.scrollWidth > e.clientWidth + 1) }; });
    check('Home shows only Full schedule under today, no Open and close, at ' + w + ' wide', q.n === 1 && q.text === 'Full schedule' && !(await page.$('.screen a[href="https://example.com/openclose"]')), JSON.stringify(q));
    check('...big enough to tap, nothing cut off or off the side', q.minH >= 40 && q.fits && !q.cut, JSON.stringify(q));
    await page.screenshot({ path: path.join(OUT, 'home-tools-' + w + '.png') });
    if (w === 390) {
      await page.tap('.band-foot [data-today]'); await page.waitForTimeout(500);
      check('the Studio Today button opens the screen', /#\/today$/.test(page.url()));
      await page.goBack(); await page.waitForSelector('.band');
      check('back returns to Home', !!(await page.$('.top')));
      await page.tap('[data-tab="resources"]'); await page.waitForSelector('.res-row');
      check('Open and close is in Resources', !!(await page.$('.screen a[href="https://example.com/openclose"]')));
      await page.tap('[data-tab="contact"]'); await page.waitForSelector('.studio-bar');
      check('Contact never shows staff numbers from the opening data', !/Jordan|555-0122/.test(await page.textContent('.screen')));
      await page.screenshot({ path: path.join(OUT, 'contact.png') });
    }
    await page.context().close();
  }
  page = await open(people, false, 390, null, [tools[0], tools[2]]);
  check('only one daily tool: one button, the handbook is not mistaken for it', (await page.$$('.band-foot .band-link')).length === 1);
  await page.click('[data-tab="home"]').then(() => page.click('[data-tab="team"]')); await page.waitForSelector('[data-setsheet="size"]');
  check('Settings has no Text the studio link (the Contact tab covers it)', !(await page.$('.screen [data-tab="contact"]')) && !(await page.textContent('.screen')).includes('Something not working'));
  await page.click('[data-tab="resources"]'); await page.waitForSelector('#res-search'); await page.fill('#res-search', 'zzzz'); await page.waitForSelector('[data-res-clear]');
  check('Resources search with no results: the sentence and Show everything, no extra text link', (await page.textContent('#res-list')).includes('ask the studio where it lives') && !(await page.$('#res-list [data-tab="contact"]')));
  await page.context().close();

  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.error(e); process.exit(1); });
