// Apprentice progress checks at phone width with a faked server. Names and numbers are made up.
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
const JAMIE = { name: 'Jamie', hasLog: true, pct: 63, hoursToGo: 110.3, level: 2, finish: 'Apr 2027', lastLogged: 'Nov 30, 2026', left: [{ label: 'Practice teaching', hours: 15 }, { label: 'Personal practice', hours: 0 }, { label: 'Observation', hours: 4.2 }, { label: 'Meetings', hours: 5.9 }], lead: { done: 11, total: 28 }, studio: { attended: 18, missed: 1 }, coteach: { claimed: 1, target: 2 } };
const BEA = { name: 'Bea', hasLog: true, pct: 100, hoursToGo: 0, level: 3, finish: '', lastLogged: 'Dec 1, 2026', left: [{ label: 'Practice teaching', hours: 0 }], lead: { done: 28, total: 28 }, studio: { attended: 20, missed: 0 } };
const NIA = { name: 'Nia', hasLog: false, studio: { attended: 10, missed: 5 }, coteach: { claimed: 0, target: 2 } };
const SLOW = { name: 'Sam', hasLog: true, pct: 20, hoursToGo: 240, finish: 'No hours logged in 8 weeks', lastLogged: 'Sep 1, 2026', left: [] };

(async () => {
  await new Promise(r => server.listen(8781, r));
  const browser = await chromium.launch(); { const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.clock.setFixedTime(new Date('2026-11-25T18:44:00Z')); return c; }; } const base = 'http://localhost:8781/';
  // who: { role, apprentice, progress (what sign-in says), coteach, reply (what the progress call answers) }
  async function session(who) {
    const sent = []; const mode = { down: false, offline: false };
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/script.google.com/**', async route => {
      const req = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (req.action === 'boot') { const me = { id: 'p0', name: 'Jamie Test', firstName: 'Jamie', role: who.role, apprentice: !!who.apprentice, coteach: !!who.coteach, tools: who.role === 'admin' }; if (who.progress !== undefined) me.progress = who.progress; if (who.log) me.log = who.log; out = { ok: true, me, settings: { beta: true }, categories: [], posts: [], canPost: who.role !== 'member', people: [], resources: who.resources || [], contacts: [] }; }
      else if (req.action === 'progress') { sent.push(req); if (mode.offline) return route.abort(); out = mode.down ? { ok: false, code: 'error', message: 'Your progress did not load. Try again in a minute.' } : Object.assign({ ok: true, apprentice: !!who.apprentice }, who.reply); }
      else if (req.action === 'coteach') out = { ok: true, canClaim: true, months: [] };
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    await page.goto(base + '?k=' + 'k'.repeat(30)); await page.waitForSelector('#tabbar:not([hidden])');
    return { ctx, page, errors, sent, mode };
  }
  const shot = (page, n) => page.screenshot({ path: path.join(OUT, n + '.png'), fullPage: true });
  const text = async page => (await page.textContent('#app')).replace(/\s+/g, ' ');
  const rows = page => page.$$eval('.pr-row', e => e.map(x => x.children[0].textContent.trim() + ': ' + x.children[1].textContent.trim()));
  const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  // People who should not see it
  let s = await session({ role: 'member', apprentice: false, progress: false }); let pg = s.page;
  check('a team member who is not an apprentice sees no progress row on Home', !(await pg.$('[data-progress]')) && !(await text(pg)).includes('Apprentices'));
  await pg.evaluate(() => { location.hash = '#/progress'; }); await pg.waitForTimeout(200);
  check('and typing the address does not open it or ask the server', !(await pg.$('.pr-card')) && s.sent.length === 0);
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true, coteach: true }); pg = s.page;
  check('with a server that has not been updated yet, the row stays hidden and co-teaching still shows', !(await pg.$('[data-progress]')) && !!(await pg.$('[data-coteach]')));
  await s.ctx.close();

  // An apprentice
  s = await session({ role: 'member', apprentice: true, coteach: true, progress: true, reply: { me: JAMIE } }); pg = s.page;
  check('an apprentice sees Your progress above Co-teaching on Home', (await pg.$$eval('.co-link .co-link-title', e => e.map(x => x.textContent).join('|'))) === 'Your progress|Co-teaching');
  const gap = await pg.evaluate(() => { const a = document.querySelectorAll('.co-link'); return a[1].getBoundingClientRect().top - a[0].getBoundingClientRect().bottom; });
  check('the two rows are one list with a hairline between them', gap >= 0 && gap < 2, String(gap));
  await shot(pg, 'home-apprentice');
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card');
  let t = await text(pg);
  check('the screen is titled Your progress and shows percent and level', (await pg.textContent('.page-title')) === 'Your progress' && (await pg.textContent('.pr-pct')) === '63%' && t.includes('Level 2 of 3'));
  check('it says hours to go and the pace in one line', (await pg.textContent('.pr-line')).trim() === '110.3 hours to go. On pace to finish Apr 2027.', await pg.textContent('.pr-line'));
  check('the bar is filled to the same percent', (await pg.$eval('.pr-bar span', e => e.style.width)) === '63%');
  let r = await rows(pg);
  check('hours left are listed for the current level, with Done for a finished one', t.includes('Hours left in Level 2') && r.slice(0, 4).join(' / ') === 'Practice teaching: 15 / Personal practice: Done / Observation: 4.2 / Meetings: 5.9', r.join(' / '));
  check('meetings and co-teaching follow', r.slice(4).join(' / ') === 'Co-teaching this month: 1 of 2 / LEAD meetings: 11 of 28 done / Studio meetings: 18 attended, 1 missed', r.slice(4).join(' / '));
  check('it says where the hours come from and when the log was last filled in', t.includes('Hours come from your LEAD log. Last entry Nov 30, 2026.'));
  check('their own card does not repeat their name, and nobody else is listed', !(await pg.$('.pr-name')) && (await pg.$$('.pr-card')).length === 1);
  check('nothing runs off the side of the phone', await fits(pg));
  check('the tab bar stays and Home is lit', !(await pg.$eval('#tabbar', e => e.hidden)) && (await pg.$eval('.tab.on', e => e.textContent)).includes('Home'));
  await shot(pg, 'progress-apprentice');
  await pg.goBack(); await pg.waitForSelector('[data-progress]');
  check('going back returns to Home', !(await pg.$('.pr-card')));
  check('no script errors for an apprentice', s.errors.length === 0, s.errors.join(';'));
  await s.ctx.close();

  // The shortcut to their hours log
  const LOG = 'https://docs.google.com/spreadsheets/d/made-up/edit';
  s = await session({ role: 'member', apprentice: true, coteach: true, progress: true, log: LOG, reply: { me: JAMIE } }); pg = s.page;
  check('an apprentice has a shortcut to their hours log on Home, between progress and co-teaching', (await pg.$$eval('.co-link-title', e => e.map(x => x.textContent).join('|'))) === 'Your progress|Your hours log|Co-teaching');
  check('it opens their log in a new window', (await pg.$eval('[data-log]', e => e.href + ' ' + e.target)) === LOG + ' _blank');
  check('the row lines up with the ones around it', (await pg.$$eval('.co-link', e => new Set(e.map(x => [x.offsetLeft, x.offsetWidth, Math.round(x.offsetHeight / 4)].join())).size)) === 1 && (await pg.$eval("[data-log] .co-link-title", e => getComputedStyle(e.parentNode.parentNode).textDecorationLine)) === "none" && await fits(pg));
  await shot(pg, 'home-hours-log');
  await s.ctx.close();
  s = await session({ role: 'admin', apprentice: false, progress: true, log: LOG, reply: { me: null, people: [Object.assign({ log: LOG }, JAMIE), NIA] } }); pg = s.page;
  check('someone who is not an apprentice has no hours log of their own', !(await pg.$('[data-log]')));
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card');
  check('their list links to a log only for people who have one', (await pg.$$eval('.pr-card', e => e.map(x => (x.querySelector('a') || { href: '' }).href).join('|'))) === LOG + '|' && await fits(pg));
  await shot(pg, 'progress-admin-log');
  await s.ctx.close();

  // Edge cases in what the sheet holds
  s = await session({ role: 'member', apprentice: true, progress: true, reply: { me: NIA } }); pg = s.page;
  check('an apprentice with co-teaching switched off still gets the progress row', !!(await pg.$('[data-progress]')) && !(await pg.$('[data-coteach]')));
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card'); t = await text(pg);
  check('without an hours log it says so plainly and shows no percent', t.includes('Your hours log isn\'t connected yet') && !(await pg.$('.pr-pct')) && !(await pg.$('.pr-bar')));
  check('and still shows meetings and co-teaching', (await rows(pg)).join(' / ') === 'Co-teaching this month: 0 of 2 / Studio meetings: 10 attended, 5 missed', (await rows(pg)).join(' / '));
  await shot(pg, 'progress-no-log');
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true, progress: true, reply: { me: BEA } }); pg = s.page;
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card');
  check('someone who has finished sees 100% and no pace line', (await pg.textContent('.pr-pct')) === '100%' && (await pg.textContent('.pr-line')).trim() === 'All hours are in.' && (await rows(pg)).includes('Studio meetings: 20 attended'));
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true, progress: true, reply: { me: SLOW } }); pg = s.page;
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card'); t = await text(pg);
  check('when no hours were logged lately it says that in place of a finish date', (await pg.textContent('.pr-line')).trim() === '240 hours to go. No hours logged in 8 weeks.' && !t.includes('Hours left') && !t.includes('Level'), await pg.textContent('.pr-line'));
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true, progress: true, reply: { me: null } }); pg = s.page;
  await pg.click('[data-progress]'); await pg.waitForSelector('.calm'); t = await text(pg);
  check('an apprentice who is not on the sheet yet is told what to do', t.includes('Your progress isn\'t set up yet') && t.includes('Text the studio') && !(await pg.$('.pr-card')));
  await s.ctx.close();

  // An admin
  s = await session({ role: 'admin', apprentice: false, progress: true, reply: { me: null, people: [JAMIE, BEA, NIA] } }); pg = s.page;
  check('an admin sees the row named Apprentice progress', (await pg.$eval('[data-progress] .co-link-title', e => e.textContent)) === 'Apprentice progress');
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card'); t = await text(pg);
  check('an admin gets one named card per apprentice', (await pg.textContent('.page-title')) === 'Apprentice progress' && (await pg.$$eval('.pr-name', e => e.map(x => x.textContent).join())) === 'Jamie,Bea,Nia');
  check('wording on those cards is about the apprentice, not the admin', t.includes('Last log entry Nov 30, 2026.') && t.includes('Hours log not shared yet.') && !t.includes('your LEAD log') && !t.includes('Your hours log'));
  check('the admin list fits the phone', await fits(pg));
  await shot(pg, 'progress-admin');
  check('no script errors for an admin', s.errors.length === 0, s.errors.join(';'));
  await s.ctx.close();
  s = await session({ role: 'admin', apprentice: true, progress: true, reply: { me: JAMIE, people: [JAMIE, BEA] } }); pg = s.page;
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card'); t = await text(pg);
  check('an admin who is also an apprentice sees their own card first, then everyone else once', (await pg.textContent('.page-title')) === 'Your progress' && (await pg.$$('.pr-card')).length === 2 && t.includes('Everyone else') && (await pg.$$eval('.pr-name', e => e.map(x => x.textContent).join())) === 'Bea');
  await s.ctx.close();
  s = await session({ role: 'admin', apprentice: false, progress: true, reply: { me: null, people: [] } }); pg = s.page;
  await pg.click('[data-progress]'); await pg.waitForFunction(() => !document.querySelector('#pr-loading'));
  check('an empty sheet is explained to an admin', (await text(pg)).includes('No apprentices on the progress sheet yet.'));
  await s.ctx.close();

  // The people who follow the apprentices: both screens live in Resources, and Home is clear
  const SHEETS = [
    { id: 'r1', title: 'Co-Teaching Sign Up', url: 'https://docs.google.com/spreadsheets/d/co/edit', section: 'Apprenticeship', audience: 'apprentices', kind: 'spreadsheet', about: '', words: '', screen: 'coteach' },
    { id: 'r2', title: 'Apprentice Progress Dashboard', url: 'https://docs.google.com/spreadsheets/d/pr/edit', section: 'Apprenticeship', audience: 'leadership', kind: 'spreadsheet', about: '', words: '', screen: 'progress' }];
  s = await session({ role: 'admin', apprentice: false, progress: true, resources: SHEETS, reply: { me: null, people: [JAMIE, BEA] } }); pg = s.page;
  check('Home has no apprentice section once Resources opens both screens', !(await pg.$('[data-progress],[data-coteach]')) && !(await text(pg)).includes('Apprentices'));
  await shot(pg, 'home-admin-clean');
  await pg.click('[data-tab="resources"]'); await pg.waitForSelector('.res-row[data-progress]');
  check('Resources rows are one line each, and a screen reader hears that they open in the app', !(await pg.$('.res-row[data-progress] .res-sub')) && (await pg.textContent('.res-row[data-progress] .sr-only')) === ', opens in the app');
  await shot(pg, 'resources-admin');
  await pg.click('.res-row[data-progress]'); await pg.waitForSelector('.pr-card');
  check('the progress entry opens the app\'s own screen, with a link to the full dashboard', (await pg.getAttribute('[data-sheet-link]', 'href')) === SHEETS[1].url && (await pg.textContent('[data-sheet-link]')).trim() === 'Open the full dashboard');
  check('Resources stays lit in the tab bar', (await pg.getAttribute('[data-tab="resources"]', 'aria-current')) === 'page');
  await shot(pg, 'progress-from-resources');
  await pg.goBack(); await pg.waitForSelector('.res-row[data-coteach]');
  await pg.click('.res-row[data-coteach]'); await pg.waitForSelector('[data-sheet-link]');
  check('the co-teaching entry opens the app\'s own screen, with a link to the sheet', (await pg.textContent('.page-title')) === 'Co-teaching' && (await pg.getAttribute('[data-sheet-link]', 'href')) === SHEETS[0].url);
  check('no script errors on that path', s.errors.length === 0, s.errors.join(';'));
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true, coteach: true, progress: true, resources: [Object.assign({}, SHEETS[0], { screen: undefined })], reply: { me: JAMIE } }); pg = s.page;
  check('an apprentice\'s Home keeps both rows', (await pg.$$eval('.co-link-title', e => e.map(x => x.textContent).join('|'))) === 'Your progress|Co-teaching');
  await pg.click('[data-tab="resources"]'); await pg.waitForSelector('a.res-row');
  check('and their Resources still opens the sheet itself', (await pg.getAttribute('a.res-row', 'href')) === SHEETS[0].url);
  await s.ctx.close();

  // Trouble
  s = await session({ role: 'member', apprentice: true, progress: true, reply: { me: JAMIE } }); pg = s.page; s.mode.down = true;
  await pg.click('[data-progress]'); await pg.waitForSelector('.calm'); t = await text(pg);
  check('if the workbook does not open, the server\'s message shows with Try again', t.includes('Your progress did not load. Try again in a minute.') && !!(await pg.$('.calm [data-progress]')));
  s.mode.down = false; await pg.click('.calm [data-progress]'); await pg.waitForSelector('.pr-card');
  check('Try again loads it', (await pg.textContent('.pr-pct')) === '63%' && s.sent.length === 2);
  await s.ctx.close();
  s = await session({ role: 'member', apprentice: true, progress: true, reply: { me: JAMIE } }); pg = s.page; s.mode.offline = true;
  await pg.click('[data-progress]'); await pg.waitForSelector('.calm');
  check('with no connection it says to check the connection', (await text(pg)).includes('Check your connection and try again.'));
  await s.ctx.close();

  // Largest text
  s = await session({ role: 'member', apprentice: true, progress: true, reply: { me: JAMIE } }); pg = s.page;
  await pg.evaluate(() => { try { localStorage.setItem('vwp.size', 'largest'); } catch (e) {} }); await pg.reload(); await pg.waitForSelector('#tabbar:not([hidden])');
  await pg.click('[data-progress]'); await pg.waitForSelector('.pr-card');
  check('at the largest text size nothing runs off the side', await fits(pg));
  await shot(pg, 'progress-largest');
  await s.ctx.close();

  await browser.close(); server.close();
  console.log(log.join('\n'));
})().catch(e => { console.log(log.join('\n')); console.log('Error ' + e.message); process.exit(1); });
