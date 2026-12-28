// Contact and Team Directory checks at phone width with a faked server. Every name, number and face is made up.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'); const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const log = []; const check = (n, ok, x) => log.push((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// Optional: PORTRAITS=file.json (a list of data URLs) puts sample faces in the pictures.
const faces = process.env.PORTRAITS ? JSON.parse(fs.readFileSync(process.env.PORTRAITS, 'utf8')) : [DOT, DOT];
const P = (name, n, title, photo, me) => ({ name, title: title || '', phone: '+1443555' + String(n).padStart(4, '0'), photo: photo || '', me });
const ROSTER = () => [
  P('Theo Park', 131, 'Apprentice Instructor'), P('Molly Hartman', 130, 'Apprentice Instructor', '', true), P('Rosa Vale', 132, 'Apprentice Instructor'),
  P('Priya Nair', 123, 'Instructor'), P('Jordan Lee', 122, 'Guest Instructor'), P('Imani Brooks', 121, 'Instructor', faces[1]), P('Alexandria Featherstone-Montgomery', 120, 'Instructor'), P('Jordan Abbott', 124, 'Instructor'),
  P('Cole Whitman', 103, 'Lead Instructor', 'data:image/jpeg;base64,AAAA'), P('Bethany Carr', 101, 'Studio Manager', faces[0]), P('Adam Keller', 102, process.env.PORTRAITS ? 'Founder & CEO' : '')];
const IN_ORDER = 'Adam Keller,Alexandria Featherstone-Montgomery,Bethany Carr,Cole Whitman,Imani Brooks,Jordan Abbott,Jordan Lee,Molly Hartman,Priya Nair,Rosa Vale,Theo Park';
const FORM = 'https://villagewestpilates.w.arketa.com/form/ekbE897UCdAStTJH1VSF';
const AGREE = 'I understand that my name, mobile number and profile photo, if available, are visible to all active Village West team members, including management, instructors and apprentices, for work-related communication.';

(async () => {
  await new Promise(r => server.listen(8788, r));
  const browser = await chromium.launch(); const base = 'http://localhost:8788/';
  async function open(directory, o) {
    o = Object.assign({ width: 390, height: 844, role: 'member' }, o || {});
    const w = { directory, people: ROSTER(), mode: 'ok', sent: [], errors: [], policy: 'P1', phone: '+14435550130' };
    const ctx = await browser.newContext({ viewport: { width: o.width, height: o.height }, deviceScaleFactor: 2, hasTouch: true, permissions: o.noClip ? [] : ['clipboard-read', 'clipboard-write'] });
    if (o.noClip) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }); });
    await ctx.addInitScript(([size, edit, old]) => { try { if (size) localStorage.setItem('vwp.size', size); if (edit) localStorage.setItem('vwp.edit', '1'); if (old && !localStorage.getItem('vwp.data')) localStorage.setItem('vwp.data', old); } catch (e) {} }, [o.size || '', o.role === 'admin', o.oldCache || '']);
    const page = await ctx.newPage(); page.on('pageerror', e => w.errors.push(String(e)));
    await page.route('**/script.google.com/**', async route => {
      const q = JSON.parse(route.request().postData() || '{}'); w.sent.push(q); let out = { ok: true };
      if (w.mode === 'down') return route.abort();
      if (w.mode === 'auth') out = { ok: false, code: 'auth' };
      else if (q.action === 'boot') out = { ok: true, me: { id: 'p0', name: 'Molly Hartman', firstName: 'Molly', role: o.role, tools: o.role === 'admin', directory: w.directory }, settings: {}, categories: [], posts: [], canPost: false, people: [], resources: [{ id: 'r', title: 'Studio Today', url: 'https://example.com', section: 'Essentials', audience: 'everyone', screen: 'today' }], contacts: [{ name: 'The studio', label: 'Text the studio', phone: '+14435550100', primary: true }] };
      else if (q.action === 'directory') { if (w.hold) await w.hold; out = w.mode === 'dirfail' ? { ok: false, code: 'error' } : w.directory === 'ok' ? { ok: true, people: w.people } : { ok: false, code: 'setup', directory: w.directory }; }
      else if (q.action === 'directorySetup') out = { ok: true, directory: w.directory, policy: w.policy, name: 'Molly Hartman', phone: w.phone, photo: '' };
      else if (q.action === 'directoryConfirm') { if (q.phone !== w.phone) out = { ok: false, code: 'changed', message: 'Your details were just updated. Check them and try again.' }; else { w.directory = 'ok'; out = { ok: true, directory: 'ok' }; } }
      else if (q.action === 'directoryDispute') { w.directory = 'disputed'; out = { ok: true, directory: 'disputed' }; }
      else if (q.action === 'saveContacts') out = { ok: true, contacts: q.contacts };
      else if (q.action === 'today') out = { ok: false };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) }).catch(() => {});
    });
    await page.goto(base + '?k=' + 'k'.repeat(30)); await page.waitForFunction(() => document.querySelector('#tabbar:not([hidden]), .dir-setup'));
    const shot = (n, full) => page.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!full });
    const contact = async () => { await page.click('[data-tab="contact"]'); await page.waitForSelector('button.dir-row'); await page.waitForTimeout(250); };
    return { w, ctx, page, shot, contact };
  }
  const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const names = page => page.$$eval('.dir-name', e => e.map(x => x.textContent));
  const rows = page => page.$$eval('button.dir-row', e => e.map(b => { const r = b.getBoundingClientRect(), n = b.querySelector('.dir-name').getBoundingClientRect(), f = b.querySelector('.portrait').getBoundingClientRect(), t = b.querySelector('.dir-title'); return { name: b.querySelector('.dir-name').textContent, h: Math.round(r.height), top: r.top, bottom: r.bottom, w: r.width, face: f.left >= r.left && f.right <= r.right, under: !t || t.getBoundingClientRect().top >= n.bottom - 1, inside: n.right <= r.right + 1 && b.scrollWidth <= b.clientWidth + 1, nested: b.querySelectorAll('a,button').length }; }));
  const barTop = page => page.$eval('.studio-bar', e => e.getBoundingClientRect().top);

  // The page
  let s = await open('ok'), pg = s.page; await s.contact(); await s.shot('01-contact-390');
  check('order: title, the list, and no other headings', (await pg.$$eval('.contact > *', e => e.map(x => x.className.split(' ')[0]))).join() === 'page-title,dir-list' && (await pg.$$('#app h1, #app h2, #app h3')).length === 1 && !/Team Directory|Management|Instructors|Apprentices/.test(await pg.textContent('#app')));
  const acts2 = page => page.evaluate(() => { const t = document.getElementById('tabbar').getBoundingClientRect().top; return [...document.querySelectorAll('.studio-bar .btn')].map(a => { const r = a.getBoundingClientRect(), w = a.querySelector('span').getBoundingClientRect(); return { t: a.textContent.trim(), l: r.left, r: r.right, top: r.top, h: r.height, w: r.width, gap: t - r.bottom, href: a.getAttribute('href'), tab: a.target, icon: !!a.querySelector('svg'), whole: w.left >= r.left && w.right <= r.right + .5 && w.height < 30 }; }); });
  const two = await acts2(pg);
  check('two buttons side by side just above the tabs, Text the studio on the right, same size, 48px, each with an icon', two.map(b => b.t).join() === 'Requests + Ideas,Text the studio' && two.every(b => b.h === 48 && b.icon && b.whole && b.gap >= 0 && b.gap <= 12) && two[0].top === two[1].top && Math.abs(two[0].w - two[1].w) < 6 && two[1].l - two[0].r >= 8, JSON.stringify(two));
  check('one texts the studio, the other opens the Arketa form in a new tab', two[1].href === 'sms:+14435550100' && two[0].href === FORM && two[0].tab === '_blank');
  check('one list by first name, then last', (await names(pg)).join() === IN_ORDER, (await names(pg)).join());
  check('titles sit under names, and no number shows in the list', (await pg.$$eval('.dir-title', e => e.map(x => x.textContent))).length >= 10 && !/555|\d{3}/.test(await pg.textContent('.dir-list')));
  let rr = await rows(pg), bar = await barTop(pg);
  check('at least six complete people above the sticky button at 390 x 844', rr.filter(r => r.bottom <= bar).length >= 6, rr.filter(r => r.bottom <= bar).length + ' people');
  check('the whole row is one button, photo included, 60px or taller, nothing nested', rr.every(r => r.h >= 60 && r.w > 340 && r.face && r.under && r.inside && !r.nested), rr.map(r => r.h).join());
  check('no person row is a direct text or call link', !(await pg.$('.dir-list a')));
  check('a photo that fails to load falls back to initials', await pg.$$eval('button.dir-row', e => { const b = e.find(x => /Cole/.test(x.textContent)); return !b.querySelector('img') && b.querySelector('.portrait').textContent === 'CW'; }));
  check('no photo shows initials, and photos fill the circle without stretching', await pg.$$eval('button.dir-row', e => { const a = e.find(x => /Adam/.test(x.textContent)), b = e.find(x => /Bethany/.test(x.textContent)).querySelector('img'); return a.querySelector('.portrait').textContent === 'AK' && getComputedStyle(b).objectFit === 'cover' && b.getBoundingClientRect().width === 42; }));
  await pg.evaluate(() => window.scrollTo(0, 99999)); await pg.waitForTimeout(100); rr = await rows(pg);
  check('the last person clears the sticky button', rr[rr.length - 1].bottom <= bar - 4, String(bar - rr[rr.length - 1].bottom));
  await s.shot('01b-contact-end'); check('no side scroll', await fits(pg));
  check('nothing personal is saved on the phone', await pg.evaluate(() => { const all = JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)); return !/Bethany|555010[1-9]|555012|Imani/.test(all); }));
  // Tabbing down the list never leaves the focused row under the button.
  await pg.evaluate(() => { window.scrollTo(0, 0); document.querySelector('button.dir-row').focus(); }); let hidden = 0;
  for (let i = 0; i < 10; i++) { await pg.keyboard.press('Tab'); await pg.waitForTimeout(30); hidden += await pg.evaluate(() => document.activeElement.getBoundingClientRect().bottom > document.querySelector('.studio-bar').getBoundingClientRect().top + 1 ? 1 : 0); }
  check('keyboard focus is never hidden behind the button', hidden === 0, String(hidden));
  const plain = await pg.$eval('button.dir-row', b => getComputedStyle(b).backgroundColor); const spot = await (await pg.$('button.dir-row:has-text("Rosa Vale")')).boundingBox(); await pg.mouse.move(spot.x + 30, spot.y + 30); await pg.mouse.down(); await pg.waitForTimeout(200);
  const down = await pg.$eval('button.dir-row:has-text("Rosa Vale")', b => getComputedStyle(b).backgroundColor); await pg.mouse.move(5, 5); await pg.mouse.up(); check('a pressed row shades softly', plain !== down, plain + ' > ' + down);
  // The sheet
  await pg.evaluate(() => window.scrollTo(0, 0)); await pg.click('button.dir-row:has-text("Bethany Carr") .portrait'); await pg.waitForSelector('.dir-sheet'); await pg.waitForTimeout(300); await s.shot('02-sheet');
  check('tapping the photo opens the sheet, and does not text or call', pg.url().startsWith(base));
  const acts = await pg.$$eval('.dir-sheet .btn, .dir-sheet .dir-act', e => e.map(b => ({ t: b.textContent.trim(), h: b.getBoundingClientRect().height, y: b.getBoundingClientRect().top, w: b.getBoundingClientRect().width, ic: !!b.querySelector('svg'), href: b.getAttribute('href') })));
  check('Text and Call side by side, then Copy number, Add to contacts and Cancel, each 48px or taller, with icons', acts.map(a => a.t).join() === 'Text,Call,Copy number,Add to contacts,Cancel' && acts.every(a => a.h >= 48) && acts[0].y === acts[1].y && acts[0].w === acts[1].w && acts[2].y > acts[0].y && acts.slice(0, 4).every(a => a.ic), JSON.stringify(acts));
  check('Text and Call go to that person', acts[0].href === 'sms:+14435550101' && acts[1].href === 'tel:+14435550101');
  check('the sheet is a named dialog with the name, title and number', await pg.$eval('.dir-sheet', d => d.getAttribute('role') === 'dialog' && d.getAttribute('aria-modal') === 'true' && document.getElementById(d.getAttribute('aria-labelledby')).textContent === 'Bethany Carr' && /Studio Manager/.test(d.textContent) && /\(443\) 555-0101/.test(d.textContent) && !!d.querySelector('.portrait img')));
  await pg.click('[data-sheet="dircopy"]'); await pg.waitForTimeout(150);
  check('Copy number copies only the number and says so', (await pg.evaluate(() => navigator.clipboard.readText())) === '(443) 555-0101' && (await pg.textContent('#toast')) === 'Number copied.');
  const [file] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-sheet="diradd"]')]); const card = fs.readFileSync(await file.path(), 'utf8');
  check('Add to contacts hands over a contact card for that person only', file.suggestedFilename() === 'Bethany Carr.vcf' && card === 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Carr;Bethany;;;\r\nFN:Bethany Carr\r\nORG:Village West Pilates\r\nTITLE:Studio Manager\r\nTEL;TYPE=CELL,VOICE:+14435550101\r\nEND:VCARD\r\n', JSON.stringify(card));
  await pg.click('[data-sheet="close"]'); await pg.waitForTimeout(100);
  check('Cancel closes it and returns focus to the row', !(await pg.$('.sheet')) && /Bethany/.test(await pg.evaluate(() => document.activeElement.textContent)) && (await pg.evaluate(() => document.activeElement.classList.contains('dir-row'))));
  await pg.keyboard.press('Tab'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.dir-sheet');
  check('the keyboard opens the next person', (await pg.textContent('.dir-sheet h2')) === 'Cole Whitman');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(100); check('Escape closes it, back to the row', !(await pg.$('.sheet')) && /Cole/.test(await pg.evaluate(() => document.activeElement.textContent)));
  await pg.click('button.dir-row:has-text("Bethany Carr")'); await pg.waitForSelector('.dir-sheet'); await pg.mouse.click(195, 40); check('tapping outside closes it', !(await pg.$('.sheet')));
  // Swiping down, with real touch events
  const cdp = await s.ctx.newCDPSession(pg);
  const swipe = async (dy, dx, ms, steps = 8) => { const b = await (await pg.$('.dir-sheet .dir-top')).boundingBox(), x = b.x + b.width / 2, y = b.y + 20; const T = (type, px, py) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] }); await T('touchStart', x, y); for (let i = 1; i <= steps; i++) { await T('touchMove', x + dx * i / steps, y + dy * i / steps); await pg.waitForTimeout(ms / steps); } await T('touchEnd'); await pg.waitForTimeout(260); };
  const openB = async () => { if (!(await pg.$('.dir-sheet'))) await pg.click('button.dir-row:has-text("Bethany Carr")'); await pg.waitForSelector('.dir-sheet'); };
  await openB(); await swipe(50, 0, 600); check('a small, slow pull springs back', !!(await pg.$('.dir-sheet')) && await pg.$eval('.dir-sheet', d => !d.style.transform));
  await swipe(10, 120, 200); check('a sideways swipe does nothing', !!(await pg.$('.dir-sheet')));
  await swipe(180, 0, 400); check('swiping down closes it, back to the row', !(await pg.$('.sheet')) && /Bethany/.test(await pg.evaluate(() => document.activeElement.textContent)));
  await openB(); await swipe(80, 0, 30, 3); check('a quick flick closes it too', !(await pg.$('.sheet')));
  // Coming back to the app checks again.
  const back = () => pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pg.click('button.dir-row:has-text("Bethany Carr")'); await pg.waitForSelector('.dir-sheet');
  let n = s.w.sent.filter(q => q.action === 'directory').length; s.w.people = s.w.people.filter(p => p.name !== 'Bethany Carr'); await back(); await pg.waitForTimeout(400);
  check('coming back asks the server again, and someone who left is gone, sheet included', s.w.sent.filter(q => q.action === 'directory').length > n && !(await pg.$('.sheet')) && !(await names(pg)).includes('Bethany Carr'));
  s.w.mode = 'dirfail'; await back(); await pg.waitForTimeout(400); await s.shot('03-retry');
  check('if it fails, the list goes and Try again shows, with the studio button still there', !(await names(pg)).length && !!(await pg.$('[data-dirretry]')) && !!(await pg.$('.studio-bar .btn')) && !!(await pg.$('.studio-bar .btn-outline')));
  s.w.mode = 'ok'; await pg.click('[data-dirretry]'); await pg.waitForSelector('button.dir-row'); check('Try again brings it back', (await names(pg)).length === 10);
  s.w.mode = 'auth'; await back(); await pg.waitForTimeout(400);
  check('losing access clears everything on screen and on the phone', !(await names(pg)).length && (await pg.textContent('h1')) === 'This link didn\'t work' && !(await pg.evaluate(() => localStorage.getItem('vwp.data'))));
  check('no script errors', !s.w.errors.length, s.w.errors.join(' | ')); await s.ctx.close();

  // Someone whose number is hidden or missing is still listed
  s = await open('ok'); pg = s.page; s.w.people.find(p => p.name === 'Theo Park').phone = ''; await s.contact();
  check('someone without a number is still listed', (await names(pg)).join() === IN_ORDER);
  await pg.click('button.dir-row:has-text("Theo Park")'); await pg.waitForSelector('.dir-sheet'); await pg.waitForTimeout(300); await s.shot('03b-no-number');
  check('their sheet says so, with no dead buttons', /No number available right now/.test(await pg.textContent('.dir-sheet')) && !(await pg.$('.dir-sheet a, #dir-num, [data-sheet="dircopy"], [data-sheet="diradd"]')) && !!(await pg.$('.dir-sheet [data-sheet="close"]'))); await s.ctx.close();

  // Your own row, blocked copying, offline
  s = await open('ok', { noClip: true }); pg = s.page; await s.contact();
  await pg.click('button.dir-row:has-text("Molly Hartman")'); await pg.waitForSelector('.dir-sheet'); await pg.click('[data-sheet="dircopy"]'); await pg.waitForTimeout(150);
  check('when copying is blocked, the number is selected to copy by hand', (await pg.evaluate(() => String(getSelection()))) === '(443) 555-0130' && /Press and hold/.test(await pg.textContent('#dir-manual')) && !/copied/.test(await pg.textContent('#toast')));
  await pg.click('[data-sheet="dirwrong"]'); await pg.waitForSelector('.sheet h2:has-text("hidden")');
  check('reporting your number hides it first, then offers a text to the studio', s.w.sent.some(q => q.action === 'directoryDispute' && q.phone === '+14435550130') && /^sms:\+14435550100\?&body=/.test(await pg.getAttribute('.sheet a', 'href')) && !(await names(pg)).length);
  await s.shot('04-reported'); await s.ctx.close();
  s = await open('ok'); pg = s.page; let free; s.w.hold = new Promise(r => { free = r; }); await pg.click('[data-tab="contact"]'); await pg.waitForTimeout(150); check('while it loads, the studio actions already work', !!(await pg.$('[aria-busy="true"]')) && !!(await pg.$('.studio-bar .btn')));
  await pg.click('[data-tab="home"]'); free(); await pg.waitForTimeout(200); check('a late answer never draws over another screen', !(await pg.$('.dir-row'))); s.w.hold = null;
  s.w.mode = 'down'; await pg.click('[data-tab="contact"]'); await pg.waitForSelector('[data-dirretry]'); check('offline: retry shows, no names', !(await names(pg)).length); await s.ctx.close();

  // Setup
  s = await open('needed'); pg = s.page; await pg.waitForSelector('#dir-agree'); await pg.waitForTimeout(300); await s.shot('05-setup'); await s.shot('05-setup-full', true);
  check('someone who has not agreed starts at setup, with only their own details', (await pg.textContent('h1')) === 'Your contact information' && /Molly Hartman/.test(await pg.textContent('.dir-me')) && /\(443\) 555-0130/.test(await pg.textContent('.dir-me')) && !s.w.sent.some(q => q.action === 'directory'));
  check('the wording says they are visible, and the box starts empty', (await pg.textContent('.dir-check span')) === AGREE && !(await pg.isChecked('#dir-agree')) && (await pg.textContent('.dir-setup')).includes('Please keep team contact information private. Don\u2019t share it outside Village West or use it for personal solicitation.'));
  await pg.click('[data-diragree]'); check('it cannot be completed without the box', (await pg.textContent('#dir-err')) === 'Check the box to continue.' && !s.w.sent.some(q => q.action === 'directoryConfirm') && (await pg.evaluate(() => document.activeElement.id)) === 'dir-agree');
  s.w.phone = '+14435550139'; await pg.check('#dir-agree'); await pg.click('[data-diragree]'); await pg.waitForFunction(() => /0139/.test((document.querySelector('.dir-me') || {}).textContent || '')); check('a number that changed meanwhile is shown again, with the box empty', !(await pg.isChecked('#dir-agree')));
  await pg.check('#dir-agree'); await pg.click('[data-diragree]'); await pg.waitForSelector('button.dir-row');
  const sentC = s.w.sent.filter(q => q.action === 'directoryConfirm').pop(); check('agreeing sends the number and policy they saw, then opens the directory', sentC.agree === true && sentC.policy === 'P1' && sentC.phone === '+14435550139' && (await names(pg)).length === 11);
  await pg.reload(); await pg.waitForSelector('#tabbar:not([hidden])'); await pg.waitForTimeout(400); check('it does not ask again', !(await pg.$('.dir-setup')));
  check('no script errors (setup)', !s.w.errors.length, s.w.errors.join(' | ')); await s.ctx.close();
  s = await open('needed'); pg = s.page; await pg.waitForSelector('#dir-agree'); check('the studio can be texted from setup', (await pg.getAttribute('.dir-foot a', 'href')) === 'sms:+14435550100');
  await pg.click('[data-dirlater]'); await pg.waitForSelector('#tabbar:not([hidden])'); await pg.click('[data-tab="contact"]'); await pg.waitForSelector('[data-dirsetup]'); await pg.waitForTimeout(200); await s.shot('06-contact-not-set-up');
  check('Not now leaves the directory closed and the studio actions open', !(await pg.$('.dir-row')) && !!(await pg.$('.studio-bar .btn')) && !!(await pg.$('.studio-bar .btn-outline'))); await s.ctx.close();
  for (const [st, words] of [['nophone', 'no mobile number on file'], ['disputed', 'hidden while the studio corrects it']]) { s = await open(st); await s.page.click('[data-tab="contact"]'); await s.page.waitForTimeout(250); check(st + ': says why, shows nobody', (await s.page.textContent('.contact')).includes(words) && !(await s.page.$('.dir-row'))); await s.ctx.close(); }
  for (const st of ['none', undefined]) { s = await open(st); await s.page.click('[data-tab="contact"]'); await s.page.waitForTimeout(250); check('no directory for ' + (st ? 'an account that is not a team member' : 'an older server') + ', studio actions stay', !(await s.page.$('.dir-list, .dir-note')) && !!(await s.page.$('.studio-bar .btn'))); await s.ctx.close(); }
  // Numbers an older version saved on the phone are dropped
  const old = JSON.stringify({ k: 'k'.repeat(30), res: { ok: true, me: { id: 'p0', name: 'Molly Hartman', role: 'member' }, posts: [], contacts: [{ name: 'The studio', phone: '+14435550100', primary: true }, { name: 'Bethany', phone: '+14435550101' }] } });
  s = await open('ok', { oldCache: old }); await s.page.waitForTimeout(500); check('staff numbers saved by an older version are removed from the phone', !/5550101/.test(await s.page.evaluate(() => localStorage.getItem('vwp.data')))); await s.ctx.close();

  // Narrow, larger text, tablet
  for (const [name, o] of [['07-contact-320', { width: 320, height: 693 }], ['07b-contact-360-large', { width: 360, height: 740, size: 'large' }], ['08-contact-largest', { size: 'largest' }], ['09-contact-320-largest', { width: 320, height: 693, size: 'largest' }], ['10-tablet', { width: 820, height: 1180 }]]) {
    s = await open('ok', o); await s.contact(); await s.shot(name); rr = await rows(s.page);
    check(name + ': nothing cut or scrolling sideways', (await fits(s.page)) && rr.every(r => r.inside && r.under));
    await s.page.evaluate(() => window.scrollTo(0, 99999)); await s.page.waitForTimeout(80); rr = await rows(s.page); check(name + ': the last person clears the sticky button', rr[rr.length - 1].bottom <= (await barTop(s.page)) - 2); const b2 = await acts2(s.page); check(name + ': both labels are whole and the buttons match in height', b2.length === 2 && b2[0].h === b2[1].h && b2.every(b => b.whole && b.h >= 48) && (b2[1].l > b2[0].l || b2[1].top > b2[0].top), (b2[0].top === b2[1].top ? 'side by side' : 'stacked') + ' ' + b2.map(b => Math.round(b.w)).join()); await s.page.evaluate(() => window.scrollTo(0, 0));
    await s.page.click('button.dir-row:has-text("Montgomery")'); await s.page.waitForSelector('.dir-sheet'); await s.page.waitForTimeout(250); await s.shot(name + '-sheet');
    check(name + ': the sheet fits, Cancel in reach', await s.page.$eval('.dir-sheet', d => { const r = d.getBoundingClientRect(), c = d.querySelector('[data-sheet="close"]'); c.scrollIntoView(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= 0 && c.getBoundingClientRect().bottom <= innerHeight + 1; })); await s.ctx.close();
  }
  s = await open('needed', { width: 320, height: 693, size: 'largest' }); await s.page.waitForSelector('#dir-agree'); await s.shot('11-setup-320-largest', true); check('setup fits at 320 with the largest text', await fits(s.page)); await s.ctx.close();

  // A phone on its side: too short for two bars, so the button joins the page.
  s = await open('ok', { width: 844, height: 390 }); await s.contact(); check('sideways: the button is part of the page, not stuck over it', await s.page.$eval('.studio-bar', e => getComputedStyle(e).position === 'static')); await s.page.evaluate(() => window.scrollTo(0, 99999)); check('sideways: it clears the tabs at the end', await s.page.evaluate(() => document.querySelector('.studio-bar .btn:last-child').getBoundingClientRect().bottom <= document.getElementById('tabbar').getBoundingClientRect().top)); await s.ctx.close();
  // Admin
  s = await open('ok', { role: 'admin' }); pg = s.page; await s.contact(); await pg.click('[data-contact-edit]'); await pg.waitForSelector('#cf-phone'); await pg.fill('#cf-phone', '12'); await pg.click('[data-sheet="savecontact"]'); check('a short studio number is caught', !s.w.sent.some(q => q.action === 'saveContacts'));
  await pg.fill('#cf-phone', '(443) 555-0199'); await pg.click('[data-sheet="savecontact"]'); await pg.waitForTimeout(300); check('an admin can change the studio number', (await pg.getAttribute('.studio-bar .btn-primary', 'href')) === 'sms:4435550199'); check('no script errors (admin)', !s.w.errors.length, s.w.errors.join(' | ')); await s.ctx.close();
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.error(e); process.exit(1); });
