// Tapping a phone alert, or the button in an email, opens the bulletin and comment it was about. The real sw.js and the phone's real storage,
// with a pretend notification list: app closed, in the background and open, on a phone that reports the tap and on an iPhone that doesn't.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'), K = 'thisisnotarealtokenatall12345678';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith(path.sep) || p === ROOT) p = path.join(ROOT, 'index.html'); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(p)] || 'text/plain', 'cache-control': 'no-store' }); r.end(d); }); });
const log = [], check = (n, ok, x) => log.push((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  [' + x + ']' : ''));
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';
function phone() {
  if (location.protocol === 'about:') return;
  const list = window.__up = JSON.parse(sessionStorage.getItem('up') || '[]'); const ears = [];
  const keep = () => sessionStorage.setItem('up', JSON.stringify(window.__up));
  const reg = { update: () => Promise.resolve(), pushManager: { getSubscription: () => Promise.resolve({ endpoint: 'https://web.push.apple.com/a' }) }, getNotifications: () => Promise.resolve(window.__up.map(n => ({ tag: n.tag, close() { window.__up = window.__up.filter(x => x.tag !== n.tag); keep(); } }))) };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve(reg), register: () => Promise.resolve(reg), getRegistration: () => Promise.resolve(reg), addEventListener: (n, f) => ears.push(f) } });
  window.__vis = 'visible'; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__vis });
  window.__front = v => { window.__vis = v ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); };
  /** Runs the real sw.js: an alert arrives, and, where the phone reports it, is tapped. */
  window.__sw = (code, answer) => { const on = {}, out = window.__out = { opened: '' };
    const self = { addEventListener: (n, f) => { on[n] = f; }, navigator: {}, clients: { matchAll: () => Promise.resolve(out.client ? [out.client] : []), openWindow: u => { out.opened = u; return Promise.resolve(); } },
      registration: { scope: location.origin + '/', pushManager: reg.pushManager, showNotification: (t, o) => { window.__up.push({ title: t, tag: o.tag, data: o.data }); keep(); return Promise.resolve(); } } };
    new Function('self', 'fetch', code)(self, () => Promise.resolve({ json: () => Promise.resolve(answer) }));
    window.__tap = open => { const n = window.__up.pop(); keep(); let job; out.client = open && { url: location.origin + '/', focus: () => open === 'refuses' ? Promise.reject(new Error('no')) : Promise.resolve(), postMessage: d => ears.forEach(f => f({ data: d })) }; on.notificationclick({ notification: { data: n.data, close() {} }, waitUntil: p => { job = p; } }); return job.then(() => out.opened); };
    let job; on.push({ waitUntil: p => { job = p; } }); return job.then(() => window.__up[window.__up.length - 1].title); };
}
(async () => {
  await new Promise(r => server.listen(8811, r)); const browser = await chromium.launch({ args: ['--no-proxy-server'] }), base = 'http://localhost:8811/';
  const post = (id, more) => Object.assign({ id, title: 'Post ' + id, body: 'Text. '.repeat(60), author: 'Sam', categoryId: '', createdAt: '2026-11-24T10:00:00Z', needsRead: true, forMe: true, links: [], readAt: '2026-11-24T18:00:00Z', ask: true, comments: 14 }, more);
  const comments = Array.from({ length: 14 }, (x, i) => ({ id: 'c' + i, by: 0, mine: false, at: '2026-11-25T1' + (i % 10) + ':00:00Z', note: 'Comment number ' + i, files: [], reactions: [] }));
  async function session(ua, posts) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: ua, hasTouch: true }), s = { ctx, posts: posts || [post('a'), post('b')], errors: [], list: comments };
    await ctx.addInitScript(phone); const page = s.page = await ctx.newPage(); page.on('pageerror', e => s.errors.push(String(e)));
    await page.route('**/script.google.com/**', async route => { const q = JSON.parse(route.request().postData() || '{}'); if (s.slow && q.action === 'boot') await new Promise(r => setTimeout(r, s.slow));
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(q.action === 'boot' ? { ok: true, me: { id: 'p1', name: 'Molly H', firstName: 'Molly', role: 'poster', tools: true }, canPost: true, people: [], settings: {}, categories: [{ id: 'c', name: 'News', color: '#333' }], posts: s.posts, resources: [], contacts: [] } : q.action === 'replies' ? { ok: true, people: [{ name: 'Jo Hart', photo: '' }], comments: s.list } : { ok: true }) }); });
    await page.goto(base + '?k=' + K); await page.waitForSelector('.vw-hello'); return s;
  }
  // The app is in the background when an alert comes, unless a check says otherwise: one that was just opened is still looking, and would use it up.
  const alert = async (s, kind, p, c) => { await s.page.evaluate(() => { window.__vis = 'hidden'; }); await s.page.waitForTimeout(150); return s.page.evaluate(([code, a]) => window.__sw(code, a), [SW, { ok: true, kind, unread: 0, post: p, reply: c }]); };
  const on = async (s, id, c) => { try { await s.page.waitForFunction(([i, r]) => location.hash === '#/post/' + i && (!r || (() => { const e = document.querySelector('[data-cm="' + r + '"]'); if (!e) return false; const q = e.getBoundingClientRect(); return q.top >= 0 && q.bottom <= innerHeight; })()), [id, c || ''], { timeout: 5000 }); return true; } catch (e) { return false; } };
  const home = async s => { await s.page.waitForTimeout(3000); return !/#\/post/.test(await s.page.evaluate(() => location.hash)); };
  const drop = s => s.page.evaluate(() => { window.__up = []; sessionStorage.setItem('up', '[]'); });
  const reopen = async s => { await s.page.goto('about:blank'); await s.page.goto(base + '?k=' + K); await s.page.waitForSelector('.vw-hello, .post-title'); };
  const jobs = [];
  const run = f => jobs.push(f().catch(e => check('ran to the end: ' + e.message.split('\n')[0], false)));

  // An iPhone that says nothing about the tap: the alert is simply gone from its list
  for (const [kind, c, words] of [['post', '', 'Something new to read'], ['remind', '', 'Still to read'], ['nudge', '', 'Still to read'], ['reply', 'c9', 'New comment on your post'], ['answer', 'c9', 'Someone answered your comment'], ['tag', 'c9', 'You were tagged in a comment']]) run(async () => {
    const s = await session(IPHONE); const t = await alert(s, kind, 'b', c); await drop(s); await reopen(s);
    check('iPhone, app closed, ' + kind + ': opens the bulletin' + (c ? ' at the comment' : ''), t === words && await on(s, 'b', c), t + ' ' + s.page.url()); check('no script errors, ' + kind, !s.errors.length, s.errors.join()); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await s.page.evaluate(() => window.__front(false)); await alert(s, 'tag', 'b', 'c9'); await drop(s); await s.page.evaluate(() => window.__front(true)); check('iPhone, app in the background: opens it at the comment', await on(s, 'b', 'c9'));
    await s.page.evaluate(() => { location.hash = '#/home'; }); await s.page.waitForTimeout(300); await s.page.evaluate(() => { window.__front(false); window.__front(true); }); check('and only once', await home(s)); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await s.page.evaluate(() => { location.hash = '#/post/b'; }); await on(s, 'b'); await s.page.evaluate(() => { window.__front(false); window.scrollTo(0, 0); }); await s.page.waitForTimeout(500); await alert(s, 'tag', 'b', 'c11'); await drop(s); await s.page.evaluate(() => window.__front(true)); check('already on that bulletin: goes to the comment', await on(s, 'b', 'c11')); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await alert(s, 'tag', 'b', 'c9'); await reopen(s); check('opened from its icon with the alert still waiting: stays on Home', await home(s)); await s.page.evaluate(() => { location.hash = '#/home'; }); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await s.page.evaluate(() => window.__front(false)); await alert(s, 'tag', 'b', 'c9'); await s.page.click('[data-tab="bulletins"]'); await s.page.click('[data-open="b"]'); await on(s, 'b'); await s.page.waitForTimeout(400); check('reading the bulletin clears its alert', (await s.page.evaluate(() => window.__up.length)) === 0); await reopen(s); check('and it can\'t pull the app there later', await home(s)); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await s.page.evaluate(() => window.__front(false)); await alert(s, 'tag', 'b', 'c9'); await s.page.evaluate(() => { location.hash = '#/home'; }); await s.page.click('[data-tab="bulletins"]'); await s.page.click('.fab'); await s.page.fill('#f-title', 'Half written'); await drop(s); await s.page.evaluate(() => window.__front(true)); await s.page.waitForTimeout(3000); check('a half written post is never left', (await s.page.inputValue('#f-title')) === 'Half written'); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await s.page.evaluate(() => window.__front(false)); s.posts = s.posts.concat([post('new')]); await alert(s, 'post', 'new', ''); await drop(s); await s.page.evaluate(() => window.__front(true)); check('a bulletin this phone hasn\'t loaded yet is fetched, then opened', await on(s, 'new')); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await alert(s, 'tag', 'b', 'c13'); await drop(s); s.list = comments.slice(0, 5); await reopen(s); check('a comment since removed still opens the bulletin', await on(s, 'b')); await s.page.waitForTimeout(800); check('with no errors', !s.errors.length, s.errors.join()); await s.ctx.close(); });
  // A phone that reports the tap
  run(async () => { const s = await session(ANDROID); await alert(s, 'tag', 'b', 'c9'); const u = await s.page.evaluate(() => window.__tap(false)); check('Android, app closed: asks for the bulletin\'s own address', u === base + '?p=b&c=c9', u); await s.page.goto('about:blank'); await s.page.goto(u); check('which opens it at the comment', await on(s, 'b', 'c9')); check('with the address tidied', !/[?&][pc]=/.test(s.page.url())); await s.page.waitForTimeout(2800); await s.page.click('[data-back]'); await s.page.waitForSelector('.vw-hello'); check('and Back goes Home', true); await s.ctx.close(); });
  for (const how of ['focus', 'refuses']) run(async () => { const s = await session(ANDROID); await alert(s, 'reply', 'b', 'c9'); await s.page.evaluate(h => { window.__vis = 'visible'; return window.__tap(h); }, how); check('app already open (' + how + '): goes to the comment', await on(s, 'b', 'c9')); await s.ctx.close(); });
  run(async () => { const s = await session(IPHONE); await alert(s, 'tag', 'b', 'c9'); await s.page.evaluate(() => window.__tap(false)); await reopen(s); check('an iPhone that reports the tap but ignores the address still gets there', await on(s, 'b', 'c9')); await s.ctx.close(); });
  run(async () => { const s = await session(ANDROID); await alert(s, 'tag', 'b', 'c9'); await drop(s); await reopen(s); check('swiping an alert away on Android opens nothing later', await home(s)); await s.ctx.close(); });
  run(async () => { const s = await session(ANDROID); const t = await s.page.evaluate(([c]) => window.__sw(c, null), [SW]); check('no answer from the server: the usual words still show', t === 'Something new to read'); check('and a tap just opens the app', (await s.page.evaluate(() => window.__tap(false))) === base); await s.ctx.close(); });
  // The button in an email
  run(async () => { const s = await session(ANDROID); s.posts = s.posts.concat([post('new')]); s.slow = 700; await s.page.goto('about:blank'); await s.page.goto(base + '?k=' + K + '&p=new&c=c9'); check('an email link to a bulletin newer than this phone\'s copy opens it, at the comment', await on(s, 'new', 'c9')); await s.ctx.close(); });
  run(async () => { const s = await session(ANDROID); await s.page.goto('about:blank'); await s.page.goto(base + '?k=' + K + '&p=zzz'); await s.page.waitForFunction(() => /no longer available/.test(document.getElementById('toast').textContent)); check('a link to a bulletin that is gone says so, on Home', await home(s)); await s.ctx.close(); });
  await Promise.all(jobs); console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('FAIL Error ' + e.message.split('\n')[0]); process.exit(1); });
