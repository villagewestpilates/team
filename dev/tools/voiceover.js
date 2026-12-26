// Screen reader checks: where focus goes on a new screen, pop-ups that behave as dialogs, and honest button roles. Faked server.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'); const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const b0 = { pinned: false, needsRead: true, readBy: '', eventDate: '', updated: false, buttonText: '', links: [], forMe: true, photo: null, canEdit: true };
const posts = () => [
  Object.assign({}, b0, { id: 'a', title: 'Text the studio with any client health updates', body: 'When a client tells you about a new injury, a surgery, or anything else that changes how we teach them, text the studio the same day. Congratulations on an extraordinarily straightforward acknowledgement.', categoryId: 'c2', author: 'Adam', mine: false, createdAt: '2026-11-24T15:00:00Z', readAt: '', readBy: '2026-11-28', links: [{ label: 'Client intake form', url: 'https://example.com' }], stats: { read: 2, total: 6 } }),
  Object.assign({}, b0, { id: 'b', title: 'Welcome to the new Village West team app', body: 'Hello', categoryId: 'c1', pinned: true, author: 'Adam', mine: false, createdAt: '2026-11-20T15:00:00Z', readAt: '2026-11-21T15:00:00Z', stats: { read: 6, total: 6 } }),
  Object.assign({}, b0, { id: 'c', title: 'CPR/AED renewal with Resuscitech', body: 'Hello', categoryId: 'c3', author: 'Cole', mine: false, createdAt: '2026-11-19T15:00:00Z', readAt: '2026-11-20T15:00:00Z' })];
const team = [{ id: 'p', name: 'Molly Hartman', firstName: 'Molly', email: 'molly@example.com', role: 'admin', apprentice: false, deactivated: false, token: 'k'.repeat(32), tools: true, lastVisit: '2026-11-25T15:00:00Z' }, { id: 'q', name: 'Charlotte Holt', firstName: 'Charlotte', email: 'c@example.com', role: 'member', apprentice: true, deactivated: false, token: 'q'.repeat(32), tools: false, lastVisit: '' }];
const cats = [{ id: 'c1', name: 'Announcements', color: '#3F5FC0' }, { id: 'c2', name: 'Policies', color: '#7B52B9' }, { id: 'c3', name: 'Schedule', color: '#4E8A6B' }];
const boot = { ok: true, me: { id: 'p', name: 'Molly Hartman', firstName: 'Molly', role: 'admin' }, settings: { beta: true }, categories: cats, posts: posts(), canPost: true, people: team.map(t => ({ id: t.id, name: t.name, firstName: t.firstName, apprentice: t.apprentice, role: t.role })), resources: [{ id: 'r1', title: 'Employee Handbook', url: 'https://drive.google.com/file/d/1/view', section: 'Documents', audience: 'everyone', about: 'Policies, pay, time off' }, { id: 'r2', title: 'Setting the alarm', url: 'https://drive.google.com/file/d/2/view', section: 'How-to videos', audience: 'everyone' }], contacts: [{ name: 'The studio', label: 'Text the studio', phone: '+14435550100', primary: true, note: 'Schedule changes, client updates' }, { name: 'Bethany', label: 'Text Bethany', phone: '+14435550101', note: 'Studio Manager' }] };
let pass = 0; const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + (extra || ''))); if (ok) pass++; };
(async () => {
  await new Promise(r => server.listen(8793, r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }); await ctx.clock.setFixedTime(new Date('2026-11-25T18:44:00Z'));
  await ctx.addInitScript(() => { try { localStorage.setItem('vwp.edit', '1'); } catch (e) {} });
  const page = await ctx.newPage(); page.on('pageerror', e => console.log('PAGEERROR', String(e)));
  await page.route('**/script.google.com/**', route => { const q = JSON.parse(route.request().postData()); route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(q.action === 'boot' ? boot : q.action === 'team' ? { ok: true, team, settings: { beta: true }, categories: cats, emailOn: false, emailMode: 'test' } : { ok: true }) }); });
  const focus = () => page.evaluate(() => { const a = document.activeElement; return a ? (a.tagName + '|' + (a.textContent || '').trim().slice(0, 40)) : ''; });
  const settle = () => page.waitForTimeout(350);
  await page.goto('http://localhost:8793/?k=' + 'k'.repeat(32)); await page.waitForSelector('.post-card'); await settle();

  check('the whole screen is no longer re-read on every change', !(await page.$('#app[aria-live]')));
  check('the app area and the tab bar are named regions', !!(await page.$('main#app')) && (await page.getAttribute('#tabbar', 'aria-label')) === 'Sections');
  check('opening the app does not grab focus', (await focus()).startsWith('BODY'));
  check('Home has a heading for screen readers', (await page.textContent('#app h1')) === 'Home');
  check('post cards and the to-read banner are not fake buttons', !(await page.$('#app [role="button"]')) && !(await page.$('.post-card[tabindex]')));
  check('each post card still has a real button', (await page.$$eval('.post-card', els => els.every(e => e.querySelector('button[data-open]')))));
  const lab = await page.getAttribute('[data-tab="bulletins"]', 'aria-label');
  check('the Bulletins tab says how many are waiting', /^Bulletins, \d+ to read$/.test(lab || ''), lab);

  await page.click('[data-tab="bulletins"]'); await page.waitForSelector('#search'); await settle();
  check('a new tab starts at its heading', (await focus()) === 'H1|Bulletins', await focus());
  await page.click('[data-tab="home"]'); await page.waitForSelector('.post-card'); await settle();
  check('going Home starts at the Home heading', (await focus()) === 'H1|Home', await focus());
  await page.click('.post-card button[data-open="a"]'); await page.waitForSelector('.post-title'); await settle();
  check('opening a post starts at its title', (await focus()).startsWith('H1|Text the studio'), await focus());
  check('moving focus does not draw a ring on the heading', (await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)) === 'none');

  await page.goto('http://localhost:8793/?k=' + 'k'.repeat(32)); await page.waitForSelector('.post-card');
  await page.click('[data-tab="home"]').then(() => page.click('[data-tab="team"]')); await page.waitForSelector('[data-setsheet="size"]'); await settle();
  await page.click('[data-setsheet="size"]'); await page.waitForSelector('.sheet .textsize'); await settle();
  await page.click('[data-size="large"]'); await settle();
  check('using a control keeps focus on it after the screen redraws', (await focus()).startsWith('BUTTON|') && (await page.evaluate(() => document.activeElement.getAttribute('data-size'))) === 'large', await focus());
  await page.click('[data-size="standard"]'); await settle(); await page.click('.sheet [data-sheet="close"]'); await page.waitForTimeout(350);
  check('My settings and Team say which one is chosen', (await page.getAttribute('[data-settab="me"]', 'aria-pressed')) === 'true' && (await page.getAttribute('[data-settab="team"]', 'aria-pressed')) === 'false');

  await page.click('[data-settab="team"]'); await page.waitForSelector('[data-person-open]'); await settle();
  await page.click('[data-person-open="q"]'); await page.waitForSelector('.sheet'); await settle();
  const dlg = await page.evaluate(() => { const s = document.querySelector('.sheet'); const h = document.getElementById(s.getAttribute('aria-labelledby')); return { role: s.getAttribute('role'), modal: s.getAttribute('aria-modal'), name: h && h.textContent, inside: s.contains(document.activeElement), inert: document.getElementById('app').inert && document.getElementById('tabbar').inert }; });
  check('a pop-up is a dialog named by its title', dlg.role === 'dialog' && dlg.modal === 'true' && !!dlg.name, JSON.stringify(dlg));
  check('focus moves into the pop-up', dlg.inside);
  check('the screen behind the pop-up is out of reach', dlg.inert === true);
  await page.click('[data-sheet="asknewlink"]'); await settle();
  const two = await page.evaluate(() => ({ n: document.querySelectorAll('.sheet').length, inside: document.querySelector('.sheet').contains(document.activeElement), inert: document.getElementById('app').inert }));
  check('a second pop-up replaces the first and keeps focus inside', two.n === 1 && two.inside && two.inert, JSON.stringify(two));
  await page.keyboard.press('Escape'); await settle();
  const after = await page.evaluate(() => ({ open: !!document.querySelector('.sheet-wrap'), inert: document.getElementById('app').inert || document.getElementById('tabbar').inert, back: document.activeElement.getAttribute('data-person-open') }));
  check('Escape closes the pop-up and the screen is reachable again', !after.open && !after.inert, JSON.stringify(after));
  check('focus returns to the row that opened it', after.back === 'q', JSON.stringify(after));

  await page.click('[data-person-add]'); await page.waitForSelector('.sheet'); await settle();
  await page.click('#pf-role .seg-btn:not(.on)'); await settle();
  const pressed = await page.$$eval('#pf-role .seg-btn', els => els.map(e => e.classList.contains('on') + ':' + e.getAttribute('aria-pressed')));
  check('role buttons in the form say which one is chosen', pressed.every(p => p === 'true:true' || p === 'false:false') && pressed.filter(p => p === 'true:true').length === 1, pressed.join(' '));
  await page.mouse.click(195, 20); await settle();
  check('tapping outside closes the pop-up and frees the screen', !(await page.$('.sheet-wrap')) && !(await page.evaluate(() => document.getElementById('app').inert)));

  await page.click('[data-person-add]'); await page.waitForSelector('.sheet'); await settle();
  await page.evaluate(() => document.querySelector('.sheet-wrap').remove()); await settle();
  check('the screen never stays locked, however a pop-up goes away', !(await page.evaluate(() => document.getElementById('app').inert || document.getElementById('tabbar').inert)));

  console.log('voiceover pass=' + pass);
  await browser.close(); server.close();
})();
