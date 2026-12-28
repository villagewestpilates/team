// Reading checks: contrast of text and form fields, and that the larger text sizes still fit small phones. Faked server.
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
const MEASURE = () => {
  const lum = c => { const a = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
  const parse = s => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat([1]);
  const bgOf = el => { const chain = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) { chain.push(c); if (c[3] === 1) break; } } let b = [255, 255, 255, 1]; for (let i = chain.length - 1; i >= 0; i--) b = over(chain[i], b); return b; };
  const ratio = (f, b) => { const l1 = lum(f), l2 = lum(b); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); };
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const out = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { if (!n.textContent.trim()) continue; const el = n.parentElement; if (!vis(el) || el.closest('[hidden]')) continue; const s = getComputedStyle(el); let op = 1; for (let e = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity); const bg = bgOf(el); let fg = parse(s.color); fg[3] *= op; fg = over(fg, bg); const px = parseFloat(s.fontSize), big = px >= 24 || (px >= 18.66 && parseInt(s.fontWeight) >= 700); const r = ratio(fg, bg); if (r < (big ? 3 : 4.5)) out.push('TEXT ' + r.toFixed(2) + ' ' + hex(fg) + ' on ' + hex(bg) + ' ' + Math.round(px) + 'px .' + (el.className || el.tagName).toString().split(' ')[0] + (el.closest('[disabled]') ? ' (disabled)' : '') + ' "' + n.textContent.trim().slice(0, 28) + '"'); }
  document.querySelectorAll('input,textarea').forEach(el => { if (!vis(el) || !el.placeholder) return; const bg = bgOf(el); const fg = over(parse(getComputedStyle(el, '::placeholder').color), bg); const r = ratio(fg, bg); if (r < 4.5) out.push('PLACEHOLDER ' + r.toFixed(2) + ' ' + hex(fg) + ' on ' + hex(bg) + ' .' + el.className.split(' ')[0]); });
  document.querySelectorAll('input,textarea,select,.search,.seg-btn,.chip,.switch,.choice,.fmt button,.back,.res-edit').forEach(el => { if (!vis(el)) return; const s = getComputedStyle(el); const own = parse(s.backgroundColor); const outer = bgOf(el.parentElement); const fill = own[3] > 0 ? over(own, outer) : outer; const bw = parseFloat(s.borderTopWidth); const edge = bw > 0 ? over(parse(s.borderTopColor), outer) : fill; const r = Math.max(ratio(edge, outer), ratio(fill, outer)); if (r < 3) out.push('EDGE ' + r.toFixed(2) + ' border ' + hex(edge) + ' fill ' + hex(fill) + ' on ' + hex(outer) + ' .' + el.className.toString().split(' ').slice(0, 2).join('.')); });
  return [...new Set(out)];
};
const LAYOUT = () => {
  const out = []; const W = window.innerWidth, H = window.innerHeight;
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push('SIDE-SCROLL page ' + document.documentElement.scrollWidth + ' > ' + document.documentElement.clientWidth);
  const sh = document.querySelector('.sheet'); if (sh) { const r = sh.getBoundingClientRect(); if (r.top < -1) out.push('SHEET top cut off by ' + Math.round(-r.top) + 'px'); if (r.bottom > H + 1) out.push('SHEET bottom off by ' + Math.round(r.bottom - H)); }
  document.querySelectorAll('.tab span:last-child').forEach(s => { if (s.scrollWidth > s.clientWidth + 1) out.push('TAB label clipped: ' + s.textContent); });
  document.querySelectorAll('.tab span:last-child').forEach(s => { const g = document.createRange(); g.selectNodeContents(s); const rs = [...g.getClientRects()].filter(r => r.width); if (rs.length > 1 && Math.abs(rs[0].top - rs[rs.length-1].top) > 3) out.push('TAB label wraps: ' + s.textContent); const t = s.closest('.tab').getBoundingClientRect(); const r = g.getBoundingClientRect(); if (r.left < t.left - 0.5 || r.right > t.right + 0.5) out.push('TAB label wider than its tab: ' + s.textContent); });
  // words split across lines: a text node whose single word occupies more than one line box
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { const el = n.parentElement; if (!el || !el.getClientRects().length || el.closest('.linkbox,[hidden]')) continue; const t = n.textContent; const re = /[A-Za-z][A-Za-z'’-]{2,}/g; let m; while ((m = re.exec(t))) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); const rs = [...g.getClientRects()].filter(r => r.width > 0); if (rs.length > 1 && Math.abs(rs[0].top - rs[rs.length - 1].top) > 4) out.push('WORD split "' + m[0] + '" in .' + (el.className || el.tagName).toString().split(' ')[0]); } }
  document.querySelectorAll('button,a,.btn').forEach(el => { const r = el.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1) && !el.closest('.chips,.cats')) out.push('OFFSCREEN .' + (el.className || el.tagName).toString().split(' ')[0] + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); });
  return [...new Set(out)];
};
(async () => {
  await new Promise(r => server.listen(8791, r));
  const browser = await chromium.launch(); const found = {}; const failed = [];
  const add = (kind, where, items) => items.forEach(i => { (found[i] = found[i] || new Set()).add(where); });
  for (const vp of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }]) for (const size of ['standard', 'largest']) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 }); await ctx.clock.setFixedTime(new Date('2026-11-25T18:44:00Z'));
    await ctx.addInitScript(sz => { try { localStorage.setItem('vwp.edit', '1'); localStorage.setItem('vwp.size', sz); } catch (e) {} }, size);
    const page = await ctx.newPage(); page.on('pageerror', e => console.log('PAGEERROR', String(e)));
    await page.route('**/script.google.com/**', route => { const q = JSON.parse(route.request().postData()); route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(q.action === 'boot' ? boot : q.action === 'team' ? { ok: true, team, settings: { beta: true }, categories: cats, emailOn: false, emailMode: 'test' } : { ok: true }) }); });
    const tag = vp.width + '-' + size; let n = 0;
    const look = async name => { await page.waitForTimeout(350); const where = tag + ' ' + name; if (size === 'standard' && vp.width === 390) add('c', name, await page.evaluate(MEASURE)); add('l', where, await page.evaluate(LAYOUT)); await page.screenshot({ path: path.join(OUT, tag + '-' + String(++n).padStart(2, '0') + '-' + name + '.png') }); };
    const step = async (name, fn) => { try { await fn(); await look(name); } catch (e) { failed.push(tag + ' ' + name + ': ' + String(e).split('\n')[0]); } };
    await page.goto('http://localhost:8791/?k=' + 'k'.repeat(32));
    await step('home', () => page.waitForSelector('.post-card'));
    await step('post', async () => { await page.click('[data-open="a"]'); await page.waitForSelector('.post-title'); });
    await step('readers', async () => { const b = await page.$('[data-readers]'); if (!b) throw new Error('no readers button'); await b.click(); });
    await page.goto('http://localhost:8791/?k=' + 'k'.repeat(32)); await page.waitForSelector('.post-card');
    await step('bulletins', async () => { await page.click('[data-tab="bulletins"]'); await page.waitForSelector('#search'); });
    await step('compose', async () => { await page.click('[data-compose]'); await page.waitForTimeout(300); });
    await step('compose-more', async () => { const b = await page.$('[data-more]'); if (b) await b.click(); await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); });
    
    await page.goto('http://localhost:8791/?k=' + 'k'.repeat(32)); await page.waitForSelector('.post-card');
    await step('resources', async () => { await page.click('[data-tab="resources"]'); await page.waitForTimeout(200); });
    await step('resource-form', async () => { await page.click('[data-res-add]'); });
    await page.goto('http://localhost:8791/?k=' + 'k'.repeat(32)); await page.waitForSelector('.post-card');
    await step('contact', async () => { await page.click('[data-tab="contact"]'); await page.waitForSelector('.contact-studio'); });
    await step('contact-form', async () => { await page.click('[data-contact-edit]'); });
    await page.goto('http://localhost:8791/?k=' + 'k'.repeat(32)); await page.waitForSelector('.post-card');
    await step('settings', async () => { await page.click('[data-tab="home"]').then(() => page.click('[data-tab="team"]')); await page.waitForSelector('[data-setsheet="size"]'); });
    await step('team', async () => { await page.click('[data-settab="team"]'); await page.waitForSelector('[data-person-open]'); });
    await step('person-sheet', async () => { await page.click('[data-person-open="q"]'); await page.waitForSelector('.sheet'); });
    await step('newlink-sheet', async () => { await page.click('[data-sheet="asknewlink"]'); });
    await page.goto('http://localhost:8791/?k=' + 'k'.repeat(32)); await page.waitForSelector('.post-card'); await page.click('[data-tab="home"]').then(() => page.click('[data-tab="team"]')); await page.click('[data-settab="team"]'); await page.waitForSelector('[data-person-add]');
    await step('person-form', async () => { await page.click('[data-person-add]'); await page.waitForSelector('.sheet'); });
    await ctx.close();
  }
  const all = Object.keys(found).map(k => ({ k, where: [...found[k]] })); const log = [];
  const check = (n, items) => log.push((items.length ? 'FAIL ' : 'PASS ') + n + (items.length ? '  [' + items.slice(0, 4).map(i => i.k + ' @ ' + i.where[0]).join(' | ') + ']' : ''));
  const has = re => all.filter(i => re.test(i.k));
  check('all text is dark enough against its background', has(/^TEXT /));
  check('hint text inside empty fields is dark enough to read', has(/^PLACEHOLDER /));
  check('text fields, the search box and off switches have an edge you can see', has(/^EDGE .*\.(input|search|switch)/));
  check('no pop-up is cut off at the top or bottom at any text size', has(/^SHEET /));
  check('tab names stay on one line inside their tab at any text size', has(/^TAB /));
  check('nothing runs off the side of the screen at any text size', has(/^(SIDE-SCROLL|OFFSCREEN) /));
  const splits = has(/^WORD /);
  check('no word is split across lines on a current iPhone, even at Largest', splits.filter(i => i.where.some(w => !w.startsWith('320-largest'))));
  check('on the smallest phones at Largest, at most a couple of long words split', splits.length > 2 ? splits : []);
  check('every screen in the walk opened', failed.map(f => ({ k: f, where: [''] })));
  console.log(log.join('\n'));
  await browser.close(); server.close();
})().catch(e => { console.error('Error', e); process.exit(1); });
