// Phone-width checks for the Notifications switch in Settings. The phone's notification system is faked.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'); const OUT = process.argv[2];
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith(path.sep) || p === ROOT) p = path.join(ROOT, 'index.html'); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(p)] || 'text/plain', 'cache-control': 'no-store' }); r.end(d); }); });
const K = 'thisisnotarealtokenatall12345678';
const log = []; const check = (n, ok, x) => log.push((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));

/** Stands in for the phone: permission, the worker, and the subscription. */
function fakePhone(o) {
  const st = { perm: o.perm || 'default', answer: o.answer || 'granted', sub: o.sub ? { endpoint: 'https://web.push.apple.com/fake-1' } : null, registered: !!o.sub };
  if (o.noPush) { try { delete window.PushManager; } catch (e) {} Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true }); return; }
  window.PushManager = window.PushManager || function () {};
  window.Notification = { get permission() { return st.perm; }, requestPermission: () => { st.perm = st.answer; return Promise.resolve(st.perm); } };
  const mkSub = () => ({ endpoint: st.sub.endpoint, unsubscribe: () => { st.sub = null; return Promise.resolve(true); } });
  const reg = { update: () => Promise.resolve(), getNotifications: () => Promise.resolve([]), pushManager: { getSubscription: () => Promise.resolve(st.sub ? mkSub() : null), subscribe: opts => { window.__subOpts = { visible: opts.userVisibleOnly, keyLen: opts.applicationServerKey.length }; st.sub = { endpoint: 'https://web.push.apple.com/fake-1' }; return Promise.resolve(mkSub()); } } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { addEventListener: () => {}, register: (u, opt) => { window.__reg = { u, scope: opt && opt.scope }; st.registered = true; return Promise.resolve(reg); }, get ready() { return Promise.resolve(reg); }, getRegistration: () => Promise.resolve(st.registered ? reg : undefined) } });
}

(async () => {
  await new Promise(r => server.listen(8793, r));
  const browser = await chromium.launch({ args: ['--no-proxy-server'] }); /* The checks always run as if it were this moment, so dates in them never go stale. */ { const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.clock.setFixedTime(new Date('2026-11-25T18:44:00Z')); return c; }; } const base = 'http://localhost:8793/';
  async function session(o) {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }, o.ua ? { userAgent: o.ua } : {}));
    await ctx.addInitScript(fakePhone, o); const page = await ctx.newPage(); const errors = [], sent = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/script.google.com/**', async route => {
      const req = JSON.parse(route.request().postData() || '{}'); sent.push(req); let out = { ok: true };
      if (req.action === 'boot') out = { ok: true, me: { id: 'p1', name: 'Molly Hartman', firstName: 'Molly', role: 'member', apprentice: false, tools: false }, settings: { beta: true }, categories: [], posts: [], resources: [], contacts: [] };
      else if (req.action === 'pushKey') out = o.failKey ? { ok: false } : { ok: true, key: 'B' + 'A'.repeat(86) };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto(base + '?k=' + K); await page.waitForSelector('.tabbar-in'); await page.click('[data-tab="home"]').then(() => page.click('[data-tab="team"]')); await page.waitForSelector('[data-setsheet="size"]');
    return { ctx, page, errors, sent };
  }
  const toastText = async p => { await p.waitForSelector('.toast.show', { timeout: 3000 }).catch(() => {}); return (await p.textContent('#toast')).trim(); };
  const labels = p => p.$$eval('.section-label', e => e.map(x => x.textContent.trim()));

  // 1. Off to on
  let s = await session({});
  check('Settings has Notifications first, then text size, with no heading repeating the switch', (await s.page.textContent('.screen .set-group .switch-label')) === 'Notifications' && (await s.page.$$eval('.screen .switch-label', e => e.map(x => x.textContent.trim()).join('|'))).startsWith('Notifications|Text size'), (await labels(s.page)).join('|'));
  check('the switch starts off', (await s.page.getAttribute('[data-pushtoggle]', 'aria-checked')) === 'false');
  await s.page.screenshot({ path: path.join(OUT, '01-notifications-off.png') });
  await s.page.evaluate(() => { window.__saw = false; new MutationObserver(() => { const b = document.querySelector('[data-pushtoggle]'); if (b && b.classList.contains('working') && b.getAttribute('aria-busy') === 'true' && b.querySelector('.switch.on') && b.textContent.includes('Turning on\u2026 a few seconds')) window.__saw = true; }).observe(document.getElementById('app'), { childList: true, subtree: true, characterData: true, attributes: true }); });
  await s.page.click('[data-pushtoggle]');
  check('while it is working, the knob has already moved, pulses, and says it is turning on', await s.page.waitForFunction(() => window.__saw, null, { timeout: 3000 }).then(() => true).catch(() => false));
  check('turning it on says so', (await toastText(s.page)) === 'Notifications are on for this phone');
  check('the switch shows on', (await s.page.getAttribute('[data-pushtoggle]', 'aria-checked')) === 'true');
  check('the working message is gone once it is on', !(await s.page.textContent('#app')).includes('Turning on') && !(await s.page.$('[data-pushtoggle].working')));
  const acts = s.sent.map(r => r.action).filter(a => a.startsWith('push'));
  check('it fetched the key, then saved this phone with the server', acts.join(',') === 'pushKey,pushOn' && s.sent.find(r => r.action === 'pushOn').endpoint === 'https://web.push.apple.com/fake-1', acts.join(','));
  check('the worker is registered for the app only, with a visible-notification subscription', await s.page.evaluate(() => window.__reg.u === 'sw.js' && window.__reg.scope === './' && window.__subOpts.visible === true && window.__subOpts.keyLen === 65));
  await s.page.screenshot({ path: path.join(OUT, '02-notifications-on.png') });
  await s.page.evaluate(() => { const b = document.querySelector('[data-pushtoggle]'); b.click(); b.click(); b.click(); });
  check('turning it off says so, even on a triple tap', (await toastText(s.page)) === 'Notifications are off for this phone' && s.sent.filter(r => r.action === 'pushOff').length === 1, String(s.sent.filter(r => r.action === 'pushOff').length));
  check('the switch shows off again', (await s.page.getAttribute('[data-pushtoggle]', 'aria-checked')) === 'false');
  check('no script errors', s.errors.length === 0, s.errors.join(' | '));
  await s.ctx.close();

  // 2. Already on from an earlier visit
  s = await session({ perm: 'granted', sub: true });
  await s.page.waitForFunction(() => document.querySelector('[data-pushtoggle]').getAttribute('aria-checked') === 'true', null, { timeout: 3000 }).catch(() => {});
  check('a phone that is already signed up shows on, and tells the server again', (await s.page.getAttribute('[data-pushtoggle]', 'aria-checked')) === 'true' && s.sent.some(r => r.action === 'pushOn'));
  await s.ctx.close();

  // 3. The person says no
  s = await session({ answer: 'denied' });
  await s.page.click('[data-pushtoggle]');
  check('declining leaves it off and explains', (await toastText(s.page)) === 'Notifications weren\'t allowed, so they\'re still off.' && !s.sent.some(r => r.action === 'pushOn'));
  check('after declining, it explains how to allow them', (await s.page.textContent('#app')).includes('Notifications are blocked for this app on this phone.') && !(await s.page.$('[data-pushtoggle]')));
  await s.ctx.close();

  // 4. The server cannot be reached
  s = await session({ failKey: true });
  await s.page.click('[data-pushtoggle]');
  check('a failure leaves it off and says to try again', (await toastText(s.page)) === 'That didn\'t work. Check your connection and try again.' && (await s.page.getAttribute('[data-pushtoggle]', 'aria-checked')) === 'false');
  await s.ctx.close();

  // 5. iPhone in Safari, not from the Home Screen
  s = await session({ noPush: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
  check('an iPhone in Safari is told to open from the Home Screen', (await s.page.textContent('#app')).includes('To get notifications on an iPhone, open the app from its Home Screen icon.') && !(await s.page.$('[data-pushtoggle]')));
  await s.page.screenshot({ path: path.join(OUT, '03-notifications-iphone-safari.png') });
  check('no script errors (iPhone)', s.errors.length === 0, s.errors.join(' | '));
  await s.ctx.close();

  // 6. The worker file itself, run with a pretend phone and server
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check('the worker only handles notifications and never intercepts page loads', /addEventListener\('push'/.test(sw) && /notificationclick/.test(sw) && !/addEventListener\('fetch'/.test(sw) && !/caches\./.test(sw));
  check('the worker asks the same server as the app', /var API = '([^']+)'/.exec(sw)[1] === /var API = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'))[1]);
  const arrive = async (answer, noBadge) => {
    const seen = { badge: null, asked: null }, on = {}; let job;
    const nav = noBadge ? {} : { setAppBadge: n => { seen.badge = n; return Promise.resolve(); }, clearAppBadge: () => { seen.badge = 0; return Promise.resolve(); } };
    const self = { addEventListener: (n, f) => { on[n] = f; }, navigator: nav, registration: { scope: 'x', pushManager: { getSubscription: () => Promise.resolve({ endpoint: 'https://web.push.apple.com/a' }) }, showNotification: (t, o) => { seen.title = t; seen.body = o.body; return Promise.resolve(); } } };
    new Function('self', 'fetch', 'setTimeout', sw)(self, (u, o) => { seen.asked = JSON.parse(o.body); return answer === 'hang' ? new Promise(() => {}) : answer === 'down' ? Promise.reject(new Error('down')) : Promise.resolve({ json: () => Promise.resolve(answer) }); }, (f, ms) => setTimeout(f, Math.min(ms, 30)));
    on.push({ waitUntil: p => { job = p; } }); await job; return seen;
  };
  let a = await arrive({ ok: true, kind: 'post', unread: 3 });
  check('a new post: the usual words, and the number on the icon', a.title === 'Something new to read' && a.body === 'Open the app to see it.' && a.badge === 3 && a.asked.action === 'pushInfo' && !a.asked.k, JSON.stringify(a));
  a = await arrive({ ok: true, kind: 'reply', unread: 0 }); check('a comment says so, and an empty count clears the icon', a.title === 'New comment on your post' && a.badge === 0, JSON.stringify(a));
  a = await arrive({ ok: true, kind: 'answer', unread: 1 }); check('so does an answer', a.title === 'Someone answered your comment', JSON.stringify(a));
  a = await arrive({ ok: true, kind: 'remind', unread: 1 }); check('a reminder says Still to read', a.title === 'Still to read' && a.badge === 1);
  for (const bad of ['hang', 'down']) { a = await arrive(bad); check('server ' + bad + ': a notification still shows, the icon is left alone', a.title === 'Something new to read' && a.badge === null); }
  a = await arrive({ ok: true, kind: 'post', unread: 2 }, true); check('a phone without icon numbers still gets the notification', a.title === 'Something new to read');

  // 7. The number on the icon, from the app itself
  { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(() => { window.__b = []; navigator.setAppBadge = n => { window.__b.push(n); return Promise.resolve(); }; navigator.clearAppBadge = () => { window.__b.push(0); return Promise.resolve(); }; });
    const page = await ctx.newPage(); let left = 2;
    await page.route('**/script.google.com/**', route => { const q = JSON.parse(route.request().postData() || '{}'); const ps = ['a', 'b'].map((id, i) => ({ id, title: 'Post ' + id, body: 'Text', author: 'Sam', categoryId: '', createdAt: '2026-11-24T1' + i + ':00:00Z', needsRead: true, forMe: true, links: [], readAt: i >= left ? '2026-11-24T18:00:00Z' : '' }));
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(q.action === 'boot' ? { ok: true, me: { id: 'p1', name: 'Molly H', firstName: 'Molly', role: 'member' }, settings: {}, categories: [], posts: ps, resources: [], contacts: [] } : { ok: true, readAt: '2026-11-25T15:00:00Z' }) }); });
    await page.goto(base + '?k=' + K); await page.waitForSelector('.post-card'); check('opening the app puts the unread number on the icon', JSON.stringify(await page.evaluate(() => window.__b)) === '[2]', JSON.stringify(await page.evaluate(() => window.__b)));
    await page.evaluate(() => document.querySelector('.post-card').click()); await page.waitForSelector('#markread:not([disabled])', { timeout: 6000 }); await page.click('#markread'); await page.waitForTimeout(900);
    check('reading a post lowers it', (await page.evaluate(() => window.__b)).pop() === 1); await ctx.close(); }

  // 8. The one-time line on Home
  const home = async o => { const x = await session(o); await x.page.click('[data-tab="home"]'); await x.page.waitForSelector('.vw-hello'); await x.page.waitForTimeout(200); return x; };
  s = await home({}); check('Home offers notifications in one line', (await s.page.textContent('.push-ask')).trim() === 'Turn on notifications');
  await s.page.screenshot({ path: path.join(OUT, '04-home-line.png') });
  await s.page.click('.push-ask-on'); check('one tap turns them on', (await toastText(s.page)) === 'Notifications are on for this phone' && s.sent.some(r => r.action === 'pushOn')); check('and the line goes away', !(await s.page.$('.push-ask'))); await s.ctx.close();
  s = await home({}); await s.page.click('[data-pushlater]'); check('closing it takes it away', !(await s.page.$('.push-ask')));
  await s.page.reload(); await s.page.waitForSelector('.vw-hello'); await s.page.waitForTimeout(300); check('for good', !(await s.page.$('.push-ask')) && !s.sent.some(r => r.action === 'pushOn')); await s.ctx.close();
  s = await home({ answer: 'denied' }); await s.page.click('.push-ask-on'); await toastText(s.page); check('saying no to the phone takes it away too', !(await s.page.$('.push-ask'))); await s.ctx.close();
  s = await home({ perm: 'granted', sub: true }); check('never shown when they are already on', !(await s.page.$('.push-ask'))); await s.ctx.close();
  s = await home({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' }); check('never shown in Safari on an iPhone, where it can\'t work', !(await s.page.$('.push-ask'))); await s.ctx.close();

  console.log(log.join('\n'));
  await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('Error ' + e.message); process.exit(1); });
