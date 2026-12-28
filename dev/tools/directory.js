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
const P = (name, group, n, title, photo, me) => ({ name, title: title || '', group, phone: '+1443555' + String(n).padStart(4, '0'), photo: photo || '', me });
const ROSTER = () => [
  P('Theo Park', 'apprentices', 131), P('Molly Hartman', 'apprentices', 130, '', '', true), P('Rosa Vale', 'apprentices', 132),
  P('Priya Nair', 'instructors', 123), P('Jordan Lee', 'instructors', 122, 'Guest Instructor'), P('Imani Brooks', 'instructors', 121, '', faces[1]), P('Alexandria Featherstone-Montgomery', 'instructors', 120), P('Jordan Abbott', 'instructors', 124),
  P('Cole Whitman', 'management', 103, 'Lead Instructor', 'data:image/jpeg;base64,AAAA'), P('Bethany Carr', 'management', 101, 'Studio Manager, Apprentice Instructor', faces[0]), P('Adam Keller', 'management', 102, 'Owner')];
const FORM = 'https://villagewestpilates.w.arketa.com/form/ekbE897UCdAStTJH1VSF';
const AGREE = 'I understand and agree that my name, mobile number and profile photo, if available, will be visible to all active Village West team members, including management, instructors and apprentices, for work-related communication.';

(async () => {
  await new Promise(r => server.listen(8791, r));
  const browser = await chromium.launch(); const base = 'http://localhost:8791/';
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
  const rows = page => page.$$eval('button.dir-row', e => e.map(b => { const r = b.getBoundingClientRect(), n = b.querySelector('.dir-name').getBoundingClientRect(), t = b.querySelector('.dir-num').getBoundingClientRect(), q = b.querySelector('.dir-num'); return { name: b.querySelector('.dir-name').textContent, h: Math.round(r.height), top: r.top, bottom: r.bottom, below: t.top >= n.bottom - 1, right: Math.round(r.right - t.right), oneLine: q.getClientRects().length === 1 && t.height < 30, inside: t.right <= r.right + 1 && n.right <= r.right + 1, nested: b.querySelectorAll('a,button').length }; }));

  // The page
  let s = await open('ok'), pg = s.page; await s.contact(); await s.shot('01-contact-390');
  check('order: Contact, Text the studio, Requests + Feedback, Team Directory', (await pg.$$eval('.contact > *', e => e.slice(0, 4).map(x => x.textContent.trim().replace(/\s+\S*\u2197.*$/, '')))).join('|') === 'Contact|Text the studio|Requests + Feedback|Team Directory');
  const studio = await pg.$eval('.contact-studio', a => ({ h: a.getBoundingClientRect().height, href: a.getAttribute('href'), svg: !!a.querySelector('svg') }));
  check('the studio button is 48px, opens a blank message to the studio, and has no icon', studio.h === 48 && studio.href === 'sms:+14435550100' && !studio.svg, JSON.stringify(studio));
  const form = await pg.$eval('.contact-form-link', a => ({ h: a.getBoundingClientRect().height, href: a.href, t: a.target }));
  check('Requests + Feedback opens the Arketa form in a new tab', form.h >= 44 && form.href === FORM && form.t === '_blank');
  check('groups in order, sorted by first then last name', (await pg.$$eval('.dir-group', e => e.map(x => x.textContent))).join() === 'Management,Instructors,Apprentices' && (await names(pg)).join() === 'Adam Keller,Bethany Carr,Cole Whitman,Alexandria Featherstone-Montgomery,Imani Brooks,Jordan Abbott,Jordan Lee,Priya Nair,Molly Hartman,Rosa Vale,Theo Park', (await names(pg)).join());
  const bar = await pg.$eval('#tabbar', e => e.getBoundingClientRect().top); let rr = await rows(pg);
  check('at least four complete people above the bottom navigation at 390 x 844', rr.filter(r => r.bottom <= bar).length >= 4, rr.filter(r => r.bottom <= bar).length + ' people');
  check('every row is one button, 68px or taller, with nothing nested', rr.every(r => r.h >= 68 && !r.nested), rr.map(r => r.h).join());
  check('the number is right-aligned, or under the name when it does not fit, and never split', rr.every(r => r.oneLine && r.inside && (r.below || r.right === 0)) && rr.find(r => /Montgomery/.test(r.name)).below && rr.filter(r => !r.below).length >= 8, rr.filter(r => r.below).map(r => r.name).join());
  check('no person row is a direct text or call link', !(await pg.$('.dir-list a')));
  check('a photo that fails to load falls back to initials', await pg.$$eval('button.dir-row', e => { const b = e.find(x => /Cole/.test(x.textContent)); return !b.querySelector('img') && b.querySelector('.portrait').textContent === 'CW'; }));
  check('no photo shows initials, and photos fill the circle without stretching', await pg.$$eval('button.dir-row', e => { const a = e.find(x => /Adam/.test(x.textContent)), b = e.find(x => /Bethany/.test(x.textContent)).querySelector('img'); return a.querySelector('.portrait').textContent === 'AK' && getComputedStyle(b).objectFit === 'cover' && b.getBoundingClientRect().width === 42; }));
  await pg.evaluate(() => window.scrollTo(0, 99999)); await pg.waitForTimeout(100); rr = await rows(pg);
  check('the last person clears the bottom navigation', rr[rr.length - 1].bottom <= bar - 8);
  await s.shot('01b-contact-end'); check('no side scroll', await fits(pg));
  check('nothing personal is saved on the phone', await pg.evaluate(() => { const all = JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)); return !/Bethany|555010[1-9]|555012|Imani/.test(all); }));
  // The sheet
  await pg.evaluate(() => window.scrollTo(0, 0)); await pg.click('button.dir-row:has-text("Bethany Carr") .dir-num'); await pg.waitForSelector('.dir-sheet'); await pg.waitForTimeout(300); await s.shot('02-sheet');
  check('tapping the number opens the sheet, and does not text or call', pg.url().startsWith(base));
  const acts = await pg.$$eval('.dir-sheet .btn', e => e.map(b => ({ t: b.textContent, h: b.getBoundingClientRect().height, href: b.getAttribute('href') })));
  check('Text, Call, Copy number, Cancel, each 48px', acts.map(a => a.t).join() === 'Text,Call,Copy number,Cancel' && acts.every(a => a.h >= 48), JSON.stringify(acts));
  check('Text and Call go to that person', acts[0].href === 'sms:+14435550101' && acts[1].href === 'tel:+14435550101');
  check('the sheet is a named dialog with the name, title and number', await pg.$eval('.dir-sheet', d => d.getAttribute('role') === 'dialog' && d.getAttribute('aria-modal') === 'true' && document.getElementById(d.getAttribute('aria-labelledby')).textContent === 'Bethany Carr' && /Studio Manager/.test(d.textContent) && /\(443\) 555-0101/.test(d.textContent) && !!d.querySelector('.portrait img')));
  await pg.click('[data-sheet="dircopy"]'); await pg.waitForTimeout(150);
  check('Copy number copies only the number and says so', (await pg.evaluate(() => navigator.clipboard.readText())) === '(443) 555-0101' && (await pg.textContent('#toast')) === 'Number copied.');
  await pg.click('[data-sheet="close"]'); await pg.waitForTimeout(100);
  check('Cancel closes it and returns focus to the row', !(await pg.$('.sheet')) && /Bethany/.test(await pg.evaluate(() => document.activeElement.textContent)) && (await pg.evaluate(() => document.activeElement.classList.contains('dir-row'))));
  await pg.keyboard.press('Tab'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.dir-sheet');
  check('the keyboard opens the next person', (await pg.textContent('.dir-sheet h2')) === 'Cole Whitman');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(100); check('Escape closes it, back to the row', !(await pg.$('.sheet')) && /Cole/.test(await pg.evaluate(() => document.activeElement.textContent)));
  await pg.click('button.dir-row:has-text("Bethany Carr")'); await pg.waitForSelector('.dir-sheet'); await pg.mouse.click(195, 40); check('tapping outside closes it', !(await pg.$('.sheet')));
  // Coming back to the app checks again.
  const back = () => pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pg.click('button.dir-row:has-text("Bethany Carr")'); await pg.waitForSelector('.dir-sheet');
  let n = s.w.sent.filter(q => q.action === 'directory').length; s.w.people = s.w.people.filter(p => p.name !== 'Bethany Carr'); await back(); await pg.waitForTimeout(400);
  check('coming back asks the server again, and someone who left is gone, sheet included', s.w.sent.filter(q => q.action === 'directory').length > n && !(await pg.$('.sheet')) && !(await names(pg)).includes('Bethany Carr'));
  s.w.mode = 'dirfail'; await back(); await pg.waitForTimeout(400); await s.shot('03-retry');
  check('if it fails, the list goes and Try again shows, with the studio button still there', !(await names(pg)).length && !!(await pg.$('[data-dirretry]')) && !!(await pg.$('.contact-studio')) && !!(await pg.$('.contact-form-link')));
  s.w.mode = 'ok'; await pg.click('[data-dirretry]'); await pg.waitForSelector('button.dir-row'); check('Try again brings it back', (await names(pg)).length === 10);
  s.w.mode = 'auth'; await back(); await pg.waitForTimeout(400);
  check('losing access clears everything on screen and on the phone', !(await names(pg)).length && (await pg.textContent('h1')) === 'This link didn\'t work' && !(await pg.evaluate(() => localStorage.getItem('vwp.data'))));
  check('no script errors', !s.w.errors.length, s.w.errors.join(' | ')); await s.ctx.close();

  // Your own row, blocked copying, offline
  s = await open('ok', { noClip: true }); pg = s.page; await s.contact();
  await pg.click('button.dir-row:has-text("Molly Hartman")'); await pg.waitForSelector('.dir-sheet'); await pg.click('[data-sheet="dircopy"]'); await pg.waitForTimeout(150);
  check('when copying is blocked, the number is selected to copy by hand', (await pg.evaluate(() => String(getSelection()))) === '(443) 555-0130' && /Press and hold/.test(await pg.textContent('#dir-manual')) && !/copied/.test(await pg.textContent('#toast')));
  await pg.click('[data-sheet="dirwrong"]'); await pg.waitForSelector('.sheet h2:has-text("hidden")');
  check('reporting your number hides it first, then offers a text to the studio', s.w.sent.some(q => q.action === 'directoryDispute' && q.phone === '+14435550130') && /^sms:\+14435550100\?&body=/.test(await pg.getAttribute('.sheet a', 'href')) && !(await names(pg)).length);
  await s.shot('04-reported'); await s.ctx.close();
  s = await open('ok'); pg = s.page; let free; s.w.hold = new Promise(r => { free = r; }); await pg.click('[data-tab="contact"]'); await pg.waitForTimeout(150); check('while it loads, the studio actions already work', !!(await pg.$('[aria-busy="true"]')) && !!(await pg.$('.contact-studio')));
  await pg.click('[data-tab="home"]'); free(); await pg.waitForTimeout(200); check('a late answer never draws over another screen', !(await pg.$('.dir-row'))); s.w.hold = null;
  s.w.mode = 'down'; await pg.click('[data-tab="contact"]'); await pg.waitForSelector('[data-dirretry]'); check('offline: retry shows, no names', !(await names(pg)).length); await s.ctx.close();

  // Setup
  s = await open('needed'); pg = s.page; await pg.waitForSelector('#dir-agree'); await pg.waitForTimeout(300); await s.shot('05-setup'); await s.shot('05-setup-full', true);
  check('someone who has not agreed starts at setup, with only their own details', (await pg.textContent('h1')) === 'Your contact information' && /Molly Hartman/.test(await pg.textContent('.dir-me')) && /\(443\) 555-0130/.test(await pg.textContent('.dir-me')) && !s.w.sent.some(q => q.action === 'directory'));
  check('the wording is the owner\'s, and the box starts empty', (await pg.textContent('.dir-check span')) === AGREE && !(await pg.isChecked('#dir-agree')) && (await pg.textContent('.dir-setup')).includes('Please keep team contact information private. Don\u2019t share it outside Village West or use it for personal solicitation.'));
  await pg.click('[data-diragree]'); check('it cannot be completed without the box', (await pg.textContent('#dir-err')) === 'Check the box to continue.' && !s.w.sent.some(q => q.action === 'directoryConfirm') && (await pg.evaluate(() => document.activeElement.id)) === 'dir-agree');
  s.w.phone = '+14435550139'; await pg.check('#dir-agree'); await pg.click('[data-diragree]'); await pg.waitForFunction(() => /0139/.test((document.querySelector('.dir-me') || {}).textContent || '')); check('a number that changed meanwhile is shown again, with the box empty', !(await pg.isChecked('#dir-agree')));
  await pg.check('#dir-agree'); await pg.click('[data-diragree]'); await pg.waitForSelector('button.dir-row');
  const sentC = s.w.sent.filter(q => q.action === 'directoryConfirm').pop(); check('agreeing sends the number and policy they saw, then opens the directory', sentC.agree === true && sentC.policy === 'P1' && sentC.phone === '+14435550139' && (await names(pg)).length === 11);
  await pg.reload(); await pg.waitForSelector('#tabbar:not([hidden])'); await pg.waitForTimeout(400); check('it does not ask again', !(await pg.$('.dir-setup')));
  check('no script errors (setup)', !s.w.errors.length, s.w.errors.join(' | ')); await s.ctx.close();
  s = await open('needed'); pg = s.page; await pg.waitForSelector('#dir-agree'); check('the studio can be texted from setup', (await pg.getAttribute('.dir-foot a', 'href')) === 'sms:+14435550100');
  await pg.click('[data-dirlater]'); await pg.waitForSelector('#tabbar:not([hidden])'); await pg.click('[data-tab="contact"]'); await pg.waitForSelector('[data-dirsetup]'); await pg.waitForTimeout(200); await s.shot('06-contact-not-set-up');
  check('Not now leaves the directory closed and the studio actions open', !(await pg.$('.dir-row')) && !!(await pg.$('.contact-studio')) && !!(await pg.$('.contact-form-link'))); await s.ctx.close();
  for (const [st, words] of [['nophone', 'no mobile number on file'], ['disputed', 'stays out of the directory']]) { s = await open(st); await s.page.click('[data-tab="contact"]'); await s.page.waitForTimeout(250); check(st + ': says why, shows nobody', (await s.page.textContent('.contact')).includes(words) && !(await s.page.$('.dir-row'))); await s.ctx.close(); }
  for (const st of ['none', undefined]) { s = await open(st); await s.page.click('[data-tab="contact"]'); await s.page.waitForTimeout(250); check('no directory for ' + (st ? 'an account that is not a team member' : 'an older server') + ', studio actions stay', !(await s.page.$('.dir-head')) && !!(await s.page.$('.contact-studio'))); await s.ctx.close(); }
  // Numbers an older version saved on the phone are dropped
  const old = JSON.stringify({ k: 'k'.repeat(30), res: { ok: true, me: { id: 'p0', name: 'Molly Hartman', role: 'member' }, posts: [], contacts: [{ name: 'The studio', phone: '+14435550100', primary: true }, { name: 'Bethany', phone: '+14435550101' }] } });
  s = await open('ok', { oldCache: old }); await s.page.waitForTimeout(500); check('staff numbers saved by an older version are removed from the phone', !/5550101/.test(await s.page.evaluate(() => localStorage.getItem('vwp.data')))); await s.ctx.close();

  // Narrow, larger text, tablet
  for (const [name, o] of [['07-contact-320', { width: 320, height: 693 }], ['08-contact-largest', { size: 'largest' }], ['09-contact-320-largest', { width: 320, height: 693, size: 'largest' }], ['10-tablet', { width: 820, height: 1180 }]]) {
    s = await open('ok', o); await s.contact(); await s.shot(name); rr = await rows(s.page);
    check(name + ': nothing cut, split or scrolling sideways', (await fits(s.page)) && rr.every(r => r.oneLine && r.inside));
    await s.page.click('button.dir-row:has-text("Montgomery")'); await s.page.waitForSelector('.dir-sheet'); await s.page.waitForTimeout(250); await s.shot(name + '-sheet');
    check(name + ': the sheet fits, Cancel in reach', await s.page.$eval('.dir-sheet', d => { const r = d.getBoundingClientRect(), c = d.querySelector('[data-sheet="close"]'); c.scrollIntoView(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= 0 && c.getBoundingClientRect().bottom <= innerHeight + 1; })); await s.ctx.close();
  }
  s = await open('needed', { width: 320, height: 693, size: 'largest' }); await s.page.waitForSelector('#dir-agree'); await s.shot('11-setup-320-largest', true); check('setup fits at 320 with the largest text', await fits(s.page)); await s.ctx.close();

  // Admin
  s = await open('ok', { role: 'admin' }); pg = s.page; await s.contact(); await pg.click('[data-contact-edit]'); await pg.waitForSelector('#cf-phone'); await pg.fill('#cf-phone', '12'); await pg.click('[data-sheet="savecontact"]'); check('a short studio number is caught', !s.w.sent.some(q => q.action === 'saveContacts'));
  await pg.fill('#cf-phone', '(443) 555-0199'); await pg.click('[data-sheet="savecontact"]'); await pg.waitForTimeout(300); check('an admin can change the studio number', (await pg.getAttribute('.contact-studio', 'href')) === 'sms:4435550199'); check('no script errors (admin)', !s.w.errors.length, s.w.errors.join(' | ')); await s.ctx.close();
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.error(e); process.exit(1); });
