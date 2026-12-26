// Co-teaching sign-up checks at phone width with a faked server. Names are made up.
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
const slot = (date, time, name, lead, state) => ({ id: date + ' ' + time + '|' + lead, date, time, name, lead, state });
const MONTHS = () => [
  { label: 'November 2026', target: 2, claimed: 1, onList: true, slots: [slot('2026-11-25', '17:30', 'Reformer I', 'Lead Two', 'open'), slot('2026-11-27', '09:30', 'Mat', 'Lead One', 'taken'), slot('2026-11-27', '10:30', 'Reformer II', 'Lead One', 'mine'), slot('2026-11-30', '16:30', 'Mat', 'Lead One', 'open')] },
  { label: 'December 2026', target: 2, claimed: 0, onList: true, slots: [slot('2026-12-01', '17:30', 'Reformer I', 'Lead Two', 'open')] }
];

(async () => {
  await new Promise(r => server.listen(8779, r));
  const browser = await chromium.launch(); { const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.clock.setFixedTime(new Date('2026-11-25T18:44:00Z')); return c; }; } const base = 'http://localhost:8779/';
  async function session(role, apprentice, opts) {
    opts = opts || {}; const months = MONTHS(); const people = [{ id: 'p0', name: 'Molly Hartman', firstName: 'Molly', email: 'molly@example.com', role: 'admin', apprentice: false, coteach: false, token: 'a'.repeat(32), tools: true }, { id: 'p1', name: 'Aubrey Test', firstName: 'Aubrey', email: 'aubrey@example.com', role: 'member', apprentice: true, coteach: false, token: 'b'.repeat(32), tools: false }, { id: 'p2', name: 'Cole Test', firstName: 'Cole', email: 'cole@example.com', role: 'member', apprentice: false, coteach: false, token: 'c'.repeat(32), tools: false }]; const sent = []; const mode = { fail: '', down: false, hold: null };
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); if (opts.edit) await ctx.addInitScript(() => { try { localStorage.setItem('vwp.edit', '1'); } catch (e) {} });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/script.google.com/**', async route => {
      const req = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (req.action === 'boot') out = { ok: true, me: { id: 'p0', name: 'Molly Hartman', firstName: 'Molly', role, apprentice: apprentice || !!opts.off, coteach: apprentice, tools: role === 'admin' }, settings: { beta: true }, categories: [], posts: [], canPost: role !== 'member', people: [], resources: [], contacts: [] };
      else if (req.action === 'team' || req.action === 'savePerson') {
        if (req.action === 'savePerson') { sent.push(req); Object.assign(people.find(x => x.id === req.person.id), { apprentice: req.person.apprentice, coteach: req.person.coteach }); }
        out = { ok: true, team: people, settings: { beta: true, emailMode: 'off' }, categories: [], emailOn: false, emailMode: 'off', testEmail: '', emailsLeftToday: 100 };
      }
      else if (req.action === 'coteach') { sent.push(req); out = mode.down ? { ok: false, code: 'error', message: 'The sign-up sheet did not open. Try again in a minute.' } : { ok: true, canClaim: apprentice, months: role === 'admin' ? months.map((m, i) => Object.assign({}, m, { slots: m.slots.map(s => s.state === 'open' ? s : Object.assign({ who: 'Aubrey' }, s)), people: i ? [{ name: 'Aubrey', target: 2, claimed: 0, classes: [] }] : [{ name: 'Aubrey', target: 2, claimed: 2, classes: [{ date: '2026-11-20', time: '09:30', name: 'Mat', lead: 'Lead One', done: true }, { date: '2026-11-27', time: '09:30', name: 'Mat', lead: 'Lead One', done: false }] }, { name: 'Bea', target: 2, claimed: 0, classes: [] }] })) : months }; }
      else if (req.action === 'coteachSet') {
        sent.push(req); if (mode.hold) await mode.hold;
        const m = months.find(x => x.slots.some(s => s.id === req.slot)), s = m && m.slots.find(x => x.id === req.slot);
        if (mode.fail === 'taken') { s.state = 'taken'; out = { ok: false, code: 'taken', message: 'Someone else just claimed that one.', canClaim: true, months }; }
        else { if (req.claim && s.state === 'open') { s.state = 'mine'; m.claimed++; } else if (!req.claim && s.state === 'mine') { s.state = 'open'; m.claimed--; } out = { ok: true, canClaim: true, months }; }
      }
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto(base + '?k=' + 'k'.repeat(30) + (opts.hash || '')); await page.waitForSelector('#tabbar:not([hidden])');
    return { ctx, page, errors, sent, mode };
  }
  const shot = (page, n) => page.screenshot({ path: path.join(OUT, n + '.png'), fullPage: true });
  const toast = page => page.textContent('#toast');
  const rows = page => page.$$eval('.co-row', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));

  // A team member who is not an apprentice
  let s = await session('member', false); let pg = s.page;
  check('a team member who is not an apprentice sees no co-teaching row on Home', !(await pg.$('[data-coteach]')));
  await pg.evaluate(() => { location.hash = '#/coteach'; }); await pg.waitForTimeout(200);
  check('and typing the address does not open it', !(await pg.$('.co-row')) && !(await pg.textContent('#app')).includes('Co-teaching') && s.sent.length === 0);
  await s.ctx.close();

  // An apprentice who has not been switched on yet
  s = await session('member', false, { off: true }); pg = s.page;
  check('an apprentice who is not switched on yet sees no co-teaching row', !(await pg.$('[data-coteach]')));
  await s.ctx.close();

  // An apprentice
  s = await session('member', true); pg = s.page;
  check('an apprentice sees the co-teaching row on Home', (await pg.textContent('[data-coteach] .co-link-title')) === 'Co-teaching');
  await shot(pg, '01-home-apprentice');
  await pg.click('[data-coteach]'); await pg.waitForSelector('.co-row');
  check('it opens with a title and keeps the tab bar', (await pg.textContent('.page-title')) === 'Co-teaching' && !(await pg.$eval('#tabbar', e => e.hidden)) && (await pg.evaluate(() => location.hash)) === '#/coteach');
  check('each month has its own count', (await pg.$$eval('.co-tally b', e => e.map(x => x.textContent))).join('|') === '1 of 2 claimed|0 of 2 claimed');
  check('classes are grouped under their day', (await pg.$$eval('.co-day', e => e.map(x => x.textContent))).join('|') === 'Wed, Nov 25|Fri, Nov 27|Mon, Nov 30|Tue, Dec 1', (await pg.$$eval('.co-day', e => e.map(x => x.textContent))).join('|'));
  check('each row shows the time, class, lead and what can be done', (await rows(pg)).join('|') === '5:30 PMReformer Iwith Lead TwoClaim|9:30 AMMatwith Lead OneTaken|10:30 AMReformer IIwith Lead OneYours|4:30 PMMatwith Lead OneClaim|5:30 PMReformer Iwith Lead TwoClaim', (await rows(pg)).join('|'));
  check('buttons are big enough to tap', await pg.$$eval('.co-btn', e => e.every(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44)));
  check('nothing runs off the side of the screen', await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await shot(pg, '02-coteach');

  // Claiming waits for the server
  let release; s.mode.hold = new Promise(r => { release = r; });
  await pg.click('.co-row:nth-of-type(1) .co-btn, .co-btn[data-co-claim]'); await pg.waitForTimeout(150);
  check('while saving, the button says so and nothing shows as claimed yet', (await pg.$$eval('.co-btn', e => e.map(b => b.textContent + (b.disabled ? '*' : '')))).join() === 'Saving*,Yours*,Claim*,Claim*' && (await pg.$$eval('.co-tally b', e => e[0].textContent)) === '1 of 2 claimed', (await pg.$$eval('.co-btn', e => e.map(b => b.textContent + (b.disabled ? '*' : '')))).join());
  release(); s.mode.hold = null; await pg.waitForFunction(() => document.querySelectorAll('.co-btn.mine').length === 2);
  check('once saved it is theirs and the count goes up', (await pg.$$eval('.co-tally b', e => e[0].textContent)) === '2 of 2 claimed' && (await toast(pg)).includes('Claimed') && s.sent.filter(x => x.action === 'coteachSet')[0].slot === '2026-11-25 17:30|Lead Two' && s.sent.filter(x => x.action === 'coteachSet')[0].claim === true);
  await pg.click('.co-btn.mine'); await pg.waitForFunction(() => document.querySelectorAll('.co-btn.mine').length === 1);
  check('tapping Yours gives it back', (await pg.$$eval('.co-tally b', e => e[0].textContent)) === '1 of 2 claimed' && (await toast(pg)).includes('Given back') && s.sent.filter(x => x.action === 'coteachSet')[1].claim === false);
  s.mode.fail = 'taken';
  await pg.click('.co-btn[data-co-claim]'); await pg.waitForFunction(() => document.querySelector('#toast').textContent.includes('Someone else'));
  check('if someone else got there first, it says so and shows Taken', (await rows(pg))[0].endsWith('Taken'));
  s.mode.fail = '';
  await pg.route('**/script.google.com/**', route => route.abort());
  await pg.click('.co-btn[data-co-claim]'); await pg.waitForFunction(() => document.querySelector('#toast').textContent.includes('connection'));
  check('with no connection nothing changes and the buttons come back', (await pg.$$eval('.co-btn', e => e.every(b => !b.disabled))) && (await pg.$$('.co-btn.mine')).length === 1);
  await pg.click('[data-tab="home"]'); await pg.waitForSelector('[data-coteach]');
  check('the Home tab leaves the screen', !(await pg.$('.co-row')));
  check('no script errors for the apprentice', s.errors.length === 0, s.errors.join(' ; '));
  await s.ctx.close();

  // When the sheet is down
  s = await session('member', true); pg = s.page; s.mode.down = true;
  await pg.click('[data-coteach]'); await pg.waitForSelector('.calm .btn');
  check('if the list does not load, it says why and offers Try again', (await pg.textContent('.calm-title')).includes('did not open'));
  s.mode.down = false; await pg.click('.calm .btn'); await pg.waitForSelector('.co-row');
  check('Try again loads it', (await pg.$$('.co-row')).length === 5 && s.errors.length === 0);
  await s.ctx.close();

  // An admin: only in edit mode, and only to look
  s = await session('admin', false); pg = s.page;
  check('an admin sees the row with Edit mode off too', !!(await pg.$('[data-coteach]')));
  await pg.click('[data-coteach]'); await pg.waitForSelector('.co-row');
  check('open and taken classes are told apart by more than the word', await pg.evaluate(() => { const o = getComputedStyle(document.querySelector('.co-state.open')), k = getComputedStyle(document.querySelector('.co-state.taken')); return o.backgroundColor !== k.backgroundColor && o.color !== k.color; }));
  await s.ctx.close();
  s = await session('admin', false, { edit: true }); pg = s.page;
  await pg.click('[data-coteach]'); await pg.waitForSelector('.co-row');
  check('an admin in Edit mode can look but has no Claim buttons', !(await pg.$('.co-btn')) && (await pg.$$eval('.co-state', e => e.map(x => x.textContent))).join() === 'Open,Aubrey,Aubrey,Open,Open' && !(await pg.$('.co-tally')), (await pg.$$eval('.co-state', e => e.map(x => x.textContent))).join());
  check('an admin sees who is booked for the month, with the count met or not', (await pg.$$eval('.co-over', e => e.length)) === 2 && (await pg.$$eval('.co-over:first-of-type .co-person', e => e.map(x => x.querySelector('b').textContent + ' ' + x.querySelector('.co-count').textContent + (x.querySelector('.co-count.met') ? ' met' : '')).join('|'))) === 'Aubrey 2 of 2 met|Bea 0 of 2' && (await pg.textContent('.co-over')).includes('Fri, Nov 20, 9:30 AM Mat with Lead One (taught)') && (await pg.textContent('.co-over')).includes('Nothing claimed yet'), await pg.textContent('.co-over'));
  await shot(pg, '03-coteach-admin');
  // Switching it on for one apprentice from the Team screen
  await pg.click('[data-tab="home"]').then(() => pg.click('[data-tab="team"]')); await pg.click('[data-settab="team"]'); await pg.waitForSelector('[data-person-open="p1"]');
  await pg.click('[data-person-open="p1"]'); await pg.click('[data-sheet="editperson"]'); await pg.waitForSelector('[data-pco]');
  check('an apprentice has a Co-teaching sign-up switch, off to start', (await pg.$eval('[data-pco]', e => !e.hidden && e.getAttribute('aria-checked') === 'false' && e.textContent.includes('Co-teaching sign-up'))));
  await pg.click('[data-pco]'); await pg.click('[data-sheet="saveperson"]'); await pg.waitForFunction(() => document.querySelector('#app').textContent.includes('Co-teaching') || document.querySelector('.sheet-wrap'));
  await pg.waitForTimeout(400);
  check('switching it on is sent to the server', s.sent.filter(x => x.action === 'savePerson').length === 1 && s.sent.filter(x => x.action === 'savePerson')[0].person.coteach === true && s.sent.filter(x => x.action === 'savePerson')[0].person.apprentice === true);
  await pg.evaluate(() => { const w = document.querySelector('.sheet-wrap'); if (w) w.remove(); }); await pg.waitForTimeout(200);
  check('the Team list tags who has it on', await pg.$$eval('[data-person-open="p1"] .badge', e => e.map(x => x.textContent).join()) === 'Apprentice,Co-teaching', await pg.$$eval('[data-person-open="p1"] .badge', e => e.map(x => x.textContent).join()));
  await pg.click('[data-person-open="p2"]'); await pg.click('[data-sheet="editperson"]'); await pg.waitForSelector('[data-papp]');
  check('someone outside the Apprentices group has no such switch', await pg.$eval('[data-pco]', e => e.hidden));
  await pg.click('[data-papp]');
  check('it appears once they are put in the Apprentices group, still off', await pg.$eval('[data-pco]', e => !e.hidden && e.getAttribute('aria-checked') === 'false'));
  await pg.click('[data-pco]'); await pg.click('[data-papp]');
  check('and goes away, switched off, if they are taken back out', await pg.$eval('[data-pco]', e => e.hidden && e.getAttribute('aria-checked') === 'false'));
  await shot(pg, '04-person-switch');
  check('no script errors for the admin', s.errors.length === 0, s.errors.join(' ; '));
  await s.ctx.close();

  await browser.close(); server.close();
  console.log(log.join('\n'));
})().catch(e => { console.log('Error ' + e); process.exit(1); });
