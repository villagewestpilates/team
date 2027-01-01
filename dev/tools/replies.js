// Comments on a bulletin, at phone width: the switch, writing one with photos and a video, answers, reactions, viewing, removing.
// The server is faked here; its own rules are checked in server_test_replies.js.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'site'); const OUT = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const K = 'faketokenfaketokenfaketoken1234', CH = 4 * 1024 * 1024;
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const log = []; const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  [' + extra + ']' : ''));
const CATS = [{ id: 'cat_announcements', name: 'Announcements', color: '#3F5FC0' }];
const PEOPLE = ['Mia Marsh', 'Ian Preston', 'Jo Hartman'].map((n, i) => ({ id: 'p' + i, name: n, firstName: n.split(' ')[0] }));
const basePost = { id: 'a', title: 'Mother\'s Day photos', body: 'We\'re making a Mother\'s Day post for Instagram. Send a favorite photo or short video of you and your mom.', categoryId: 'cat_announcements', pinned: false, needsRead: true, readBy: '', eventDate: '', author: 'Mia', updated: false, buttonText: '', links: [], forMe: true, readAt: '2026-11-24T18:00:00Z', photo: null, createdAt: '2026-11-23T15:00:00Z' };

(async () => {
  await new Promise(r => server.listen(8796, r));
  const browser = await chromium.launch(), base = 'http://localhost:8796/';
  async function session(who, post, replies, size) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true }); await ctx.clock.setFixedTime(new Date('2026-11-25T18:44:00Z'));
    await ctx.addInitScript(z => { try { localStorage.setItem('vwp.edit', '1'); if (z) localStorage.setItem('vwp.size', z); } catch (e) {} }, size || '');
    const page = await ctx.newPage(), s = { ctx, page, people: PEOPLE.map(p => ({ name: p.name, photo: '' })), errors: [], sent: [], posts: [Object.assign({}, basePost, post)], replies: replies || [], files: {}, dropAt: -1, wide: 0 };
    page.on('pageerror', e => s.errors.push(String(e)));
    await page.route('**/script.google.com/**', async route => {
      const q = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (!/^(boot|viewPost|today)$/.test(q.action)) s.sent.push(q);
      if (q.action === 'boot') out = { ok: true, me: { id: who.id, name: who.name, firstName: who.firstName, role: who.poster ? 'poster' : 'member', tools: !!who.poster, apprentice: false }, settings: { beta: true }, categories: CATS, posts: s.posts, canPost: !!who.poster, people: who.poster ? PEOPLE : [], defaultCategory: 'cat_announcements', serverTime: '2026-11-25T18:44:00Z' };
      else if (q.action === 'replies') { if (s.slow) await s.slow; out = s.noList ? { ok: false, message: 'The comments didn\'t load.' } : { ok: true, postId: 'a', people: s.people, comments: s.replies, canTag: s.canTag, all: s.all }; }
      else if (q.action === 'replyFile') { const id = 'rf' + Object.keys(s.files).length; s.files[id] = { mime: q.mime, size: q.size, thumb: q.thumb, buf: Buffer.alloc(0) }; out = { ok: true, fileId: id, chunk: CH }; }
      else if (q.action === 'replyChunk') {
        const f = s.files[q.fileId], b = Buffer.from(q.data, 'base64');
        if (s.dropAt === q.start && !f.dropped) { f.dropped = true; return route.abort(); }
        if (q.start !== f.buf.length) out = { ok: true, next: f.buf.length }; else { f.buf = Buffer.concat([f.buf, b]); out = f.buf.length === f.size ? { ok: true, done: true } : { ok: true, next: f.buf.length }; }
      } else if (q.action === 'replySend') {
        if (s.refuse) { out = { ok: false, code: 'error', message: 'That didn\'t send. Try again in a moment.' }; s.refuse = false; }
        else if (s.lost) { s.lost--; return route.abort(); }
        else { if (s.holdSend) await s.holdSend; const had = s.replies.find(r => r.key === q.key); if (had) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, id: had.id, tags: [] }) }); const to = s.replies.find(r => r.id === q.to), id = 'n' + s.replies.length, me = s.people.findIndex(p => p.name === who.name); s.replies = s.replies.concat([Object.assign({ id, key: q.key, by: me, mine: true, can: true, at: '2026-11-25T18:44:00Z', note: q.note.trim(), reactions: [], files: q.fileIds.map(f => ({ id: f, mime: s.files[f].mime, size: s.files[f].size, thumb: s.files[f].thumb })) }, to ? { parent: to.parent || to.id } : {})]); s.posts[0].comments = s.replies.length; Object.assign(s.replies[s.replies.length - 1], { tags: s.tags }); out = { ok: true, id, tags: s.tags || [] }; if (s.lostAnswer) { s.lostAnswer = false; return route.abort(); } }
      } else if (q.action === 'replyGet') { const f = s.files[q.fileId], e = Math.min(f.buf.length, q.start + CH); out = { ok: true, data: f.buf.subarray(q.start, e).toString('base64'), next: e, size: f.buf.length, mime: f.mime }; }
      else if (q.action === 'replyReact') { if (s.hold) await s.hold; const r = s.replies.find(x => x.id === q.replyId); if (s.noReact) out = { ok: false, code: 'gone', message: 'That comment was removed.' }; else { const l = (r.reactions || []).map(x => ({ kind: x.kind, mine: x.kind === q.kind, names: x.names })); if (q.kind && !l.some(x => x.mine)) l.push({ kind: q.kind, mine: true, names: [] }); r.reactions = l.filter(x => x.mine || x.names.length); out = { ok: true, reactions: r.reactions }; } }
      else if (q.action === 'replyRemove') { if (s.holdSend) await s.holdSend; if (s.noRemove) out = { ok: false, code: 'error', message: 'That didn\'t come off. Try again in a moment.' }; else { s.replies = s.replies.filter(r => r.id !== q.replyId); s.posts[0].comments = s.replies.length; } }
      else if (q.action === 'savePost') { s.posts[0] = Object.assign({}, s.posts[0], { title: q.post.title, ask: q.post.askReplies, comments: 0, replyBy: q.post.replyBy }); out = { ok: true, postId: 'a', isNew: !q.post.id, posts: s.posts }; }
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    s.shot = n => page.screenshot({ path: path.join(OUT, n + '.png') });
    s.noSideways = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    await page.goto(base + '?k=' + K); await page.waitForSelector('.vw-ok, .home-b'); await page.click('[data-tab="bulletins"]');
    return s;
  }
  const posted = s => s.page.waitForFunction(() => document.querySelector('.cm') && !document.querySelector('.cm-wait, [data-ob-again]'), null, { timeout: 30000 });
  const open = async s => { await s.page.click('[data-open="a"]'); await s.page.waitForSelector('.post-title'); };
  const mia = Object.assign({ poster: true }, PEOPLE[0]), ian = PEOPLE[1];

  // Pictures drawn here, so no real person is in the repository.
  const mk = await (await browser.newContext()).newPage();
  const draw = (c1, c2) => mk.evaluate(([a, b]) => { const c = document.createElement('canvas'); c.width = 3024; c.height = 4032; const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 3024, 4032); l.addColorStop(0, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(0, 0, 3024, 4032); g.fillStyle = 'rgba(255,255,255,.8)'; [[1000, 1700, 420], [2000, 1500, 460]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, y + 1500, r * 1.6, 1000, 0, 0, 7); g.fill(); }); return c.toDataURL('image/jpeg', .9).split(',')[1]; }, [c1, c2]);
  const pics = [await draw('#A9C4B6', '#465A50'), await draw('#E9C9B5', '#94412C')].map((d, i) => ({ name: 'IMG_' + i + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(d, 'base64') }));
  const mov = { name: 'IMG_9.MOV', mimeType: 'video/quicktime', buffer: Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), Buffer.alloc(CH * 2 + 777, 5)]) };

  const text = (s, sel) => s.page.textContent(sel), boss = { mine: true, canEdit: true, stats: { read: 1, total: 3 }, audience: 'everyone' };

  // The switch
  let s = await session(mia, Object.assign({ comments: 0 }, boss));
  await open(s); check('no comments where they are off', !(await s.page.$('.cms')));
  await s.page.goBack(); await s.page.click('.fab'); await s.page.fill('#f-title', 'Send us a photo'); await s.page.fill('#f-body', 'By Friday.');
  check('comments are on for a new post', (await s.page.getAttribute('[data-toggle="askReplies"]', 'aria-checked')) === 'true');
  check('the reply date waits under More options', !(await s.page.$('#f-replyby'))); await s.page.locator('[data-toggle="askReplies"]').scrollIntoViewIfNeeded(); await s.page.waitForTimeout(600); await s.shot('1-switch');
  await s.page.click('[data-more]'); await s.page.fill('#f-replyby', '2026-11-20'); await s.page.click('[data-submit]'); check('a past reply date is caught', /already passed/.test(await text(s, '#toast'))); await s.page.fill('#f-replyby', '2026-11-27');
  await s.page.click('[data-submit]'); await s.page.waitForSelector('.sheet .sum'); check('the review step says so', /Comments\s*By Fri, Nov 27/.test(await text(s, '.sheet')));
  await s.page.click('[data-sheet="post"]'); await s.page.waitForSelector('.cms');
  check('the switch is sent with the post', s.sent.find(q => q.action === 'savePost').post.askReplies === true && s.sent.find(q => q.action === 'savePost').post.replyBy === '2026-11-27');
  await s.page.waitForSelector('.cm-none'); check('an empty bulletin invites the first one', /first to comment/.test(await text(s, '#cm-list')) && (await text(s, '.rp-by')) === 'Reply by Friday, Nov 27');
  check('no script errors, poster', !s.errors.length, s.errors.join(' ')); await s.ctx.close();

  // Writing one
  s = await session(ian, { ask: true, comments: 0 }); await open(s); await s.page.waitForSelector('.cm-none');
  await s.page.click('#cm-note'); check('a line says who sees it and where photos may go', await s.page.isVisible('.cm-form .rp-quiet') && /Visible to everyone who sees this bulletin\.Photos may be shared on Instagram\./.test(await text(s, '#cm-form')));
  check('the send button waits until there is something to post', !(await s.page.isVisible('#cm-post')));
  await s.page.fill('#cm-note', 'Mom and me last summer');
  await s.page.setInputFiles('#rp-input', pics[0]); await s.page.waitForSelector('.rp-tile'); check('the count shows', (await text(s, '.cm-of')) === '1 of 6 added'); await s.page.click('[data-rp-drop]'); await s.page.waitForFunction(() => !document.querySelector('.rp-tile'));
  await s.page.setInputFiles('#rp-input', [pics[0], pics[1], mov]); await s.page.waitForFunction(() => document.querySelectorAll('.rp-tile').length === 3 && !document.getElementById('rp-line').textContent, null, { timeout: 30000 });
  check('the words survive choosing files', (await s.page.inputValue('#cm-note')) === 'Mom and me last summer'); await s.page.locator('#cm-post').scrollIntoViewIfNeeded(); await s.shot('2-writing'); check('nothing runs off the side', await s.noSideways());
  s.dropAt = CH; s.refuse = true;
  await s.page.click('[data-rp-send]'); await s.page.waitForSelector('[data-ob-again]', { timeout: 60000 });
  check('a refused comment stays in the list with its words and files, and says why', /Not posted/.test(await text(s, '.cm')) && /Mom and me last summer/.test(await text(s, '.cm')) && /didn't send/.test(await text(s, '.cm-fail')) && (await s.page.$$('.cm .rp-tile')).length === 3); await s.shot('10-not-posted');
  const uploads = s.sent.filter(q => q.action === 'replyChunk').length;
  await s.page.click('[data-ob-again]'); await posted(s);
  check('Try again posts it, and the box is empty', /You.*Mom and me/.test(await text(s, '.cm')) && (await s.page.$$('.cm .rp-tile')).length === 3 && (await s.page.inputValue('#cm-note')) === '' && !(await s.page.$('#cm-files .rp-tile')) && (await text(s, '#cm-h')) === '1 comment', await text(s, '#cm-h'));
  check('photos are small in the list', await s.page.$$eval('.cm .rp-tile', t => t.every(x => x.getBoundingClientRect().width <= 84 && x.getBoundingClientRect().width >= 44)));
  check('it goes as a comment, not a private reply', s.sent.filter(q => q.action === 'replySend').every(q => q.open === true));
  check('sending again does not upload again', s.sent.filter(q => q.action === 'replyChunk').length === uploads);
  const f = Object.values(s.files);
  check('a dropped piece is sent again and the video arrives whole', f.length === 3 && mov.buffer.equals(f[2].buf));
  const dim = await mk.evaluate(async b => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b; await i.decode(); return i.width + 'x' + i.height; }, f[0].buf.toString('base64'));
  check('photos go at Instagram size, as a JPEG', dim === '1620x2160' && f[0].mime === 'image/jpeg', dim);
  await s.page.fill('#cm-note', 'And one more thing'); await s.page.click('[data-rp-send]'); await s.page.waitForFunction(() => document.querySelectorAll('.cm').length === 2); await posted(s); check('people can comment more than once', (await text(s, '#cm-h')) === '2 comments');
  await s.page.click('.cm [data-rp-remove]'); await s.page.waitForSelector('.sheet'); check('removing your own says it is for good', /deleted for good/.test(await text(s, '.sheet')));
  await s.page.click('[data-sheet="rpremove"]'); await s.page.waitForFunction(() => document.querySelectorAll('.cm').length === 1); await s.page.waitForTimeout(300); check('a person can remove their own', s.replies.length === 1);
  await s.page.setInputFiles('#rp-input', { name: 'notes.heic', mimeType: 'image/heic', buffer: Buffer.from('nope') }); await s.page.waitForFunction(() => /isn't a photo/.test(document.getElementById('rp-error').textContent)); check('a file the phone cannot open is explained', true);
  await s.page.setInputFiles('#rp-input', [0, 1, 2, 3, 4, 5, 6].map(() => ({ name: 'x.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(ROOT, 'icons', 'icon-192.png')) }))); await s.page.waitForFunction(() => document.querySelectorAll('#cm-files .rp-tile').length === 6); check('six is the most', (await s.page.isDisabled('#cm-pic')) && /up to 6/.test(await text(s, '#rp-error')));
  check('no script errors, writing', !s.errors.length, s.errors.join(' '));
  const files = s.files; await s.ctx.close();

  // The conversation
  const face = await mk.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#A9C4B6'; g.fillRect(0, 0, 96, 96); return c.toDataURL('image/jpeg', .8); });
  const list = () => [
    { id: 'c1', by: 2, mine: false, can: true, at: '2026-11-24T15:10:00Z', note: 'I love this idea! Does it have to be a recent photo?', files: [], reactions: [{ kind: 'love', mine: false, names: ['Ian', 'Mia', 'Leah'] }] },
    { id: 'c2', by: 0, mine: true, can: true, parent: 'c1', at: '2026-11-24T16:10:00Z', note: 'Not at all. Old ones are even better.', files: [], reactions: [{ kind: 'like', mine: false, names: ['Jo'] }] },
    { id: 'c3', by: 1, mine: false, can: true, parent: 'c1', to: 'Mia', at: '2026-11-25T15:10:00Z', note: 'Found a good one from 1994', files: [], reactions: [] },
    { id: 'c4', by: 1, mine: false, can: true, at: '2026-11-25T18:14:00Z', note: 'Us at the beach <b>last</b> summer', files: [0, 1, 2].map(i => ({ id: 'rf' + i, mime: f[i].mime, size: f[i].size, thumb: f[i].thumb })), reactions: [] },
    { id: 'c5', by: 2, mine: false, can: true, only: true, at: '2026-11-23T18:14:00Z', note: 'Mine is a little silly', files: [], reactions: [] }];
  const chips = (s, id) => s.page.$eval('[data-cm="' + id + '"]', el => { const c = el.querySelector('.rc-count'), h = el.querySelector('.cm-heart'), n = h && h.textContent.trim(); return [n && 'Heart:' + n, c && [...c.querySelectorAll('.rc-pic')].map(y => y.getAttribute('aria-label')).join('+') + ':' + c.lastChild.textContent].filter(Boolean).join('|'); });
  const hold = async (s, id, ms) => { const h = s.page.locator('[data-rc-heart="' + id + '"]'); await h.evaluate(e => e.scrollIntoView({ block: 'center' })); await s.page.waitForTimeout(150); const b = await h.boundingBox(); await s.page.mouse.move(b.x + 20, b.y + 16); await s.page.mouse.down(); await s.page.waitForTimeout(ms || 600); await s.page.mouse.up(); };
  const named = (s, id) => s.page.$$eval('[data-cm="' + id + '"] .rc-chip', c => c.map(x => x.querySelector('.rc-pic').getAttribute('aria-label') + ':' + x.lastChild.textContent).join('|'));
  for (const size of ['', 'largest']) {
    s = await session(mia, Object.assign({ ask: true, comments: 5 }, boss), list(), size); s.files = files; s.people[1].photo = face;
    check('the count shows in the list' + (size && ', largest text'), /5 comments/.test(await text(s, '[data-open="a"]')) && await s.noSideways()); if (!size) { await s.page.waitForTimeout(600); await s.shot('3-list'); }
    await open(s); await s.page.waitForSelector('.cm'); await s.page.waitForTimeout(400); await s.page.evaluate(() => document.querySelector('.cms').scrollIntoView()); await s.shot('4-thread' + size); check('comments fit the screen' + (size && ', largest text'), await s.noSideways());
    if (size) { await s.ctx.close(); break; }
    check('answers sit under their comment', (await s.page.$$('.cm-kids .cm')).length === 2 && (await s.page.$$('.cm-thread')).length === 3 && /To Mia/.test(await text(s, '[data-cm="c3"]')));
    check('an old private reply is marked and can\'t be answered', /Managers only/.test(await text(s, '[data-cm="c5"]')) && !/Private reply/.test(await text(s, '#app')) && !(await s.page.$('[data-cm-answer="c5"]')) && (await s.page.$$('.cm-only')).length === 1);
    check('a comment is shown as plain text', /<b>last<\/b>/.test(await text(s, '[data-cm="c4"]'))); check('portraits when there are any, initials otherwise', !!(await s.page.$('[data-cm="c4"] .portrait img')) && !(await s.page.$('[data-cm="c1"] .portrait img')));
    check('buttons are big enough to tap', await s.page.$$eval('.cm-act, .cm-heart, .cm-more, .rc-count, .cm-pic, .post-acts button, .post-top button', b => b.length > 8 && b.every(x => x.getBoundingClientRect().height >= 44 && x.getBoundingClientRect().width >= 44)));

    // Answering
    await s.page.fill('#cm-note', 'half'); await s.page.click('[data-cm-answer="c3"]'); check('Reply says who it is to, keeps the words, and is ready to type', /Replying to Ian/.test(await text(s, '#cm-to')) && await s.page.evaluate(() => document.activeElement.id === 'cm-note' && document.activeElement.value === 'half')); await s.page.waitForTimeout(500); await s.shot('5-answering');
    await s.page.click('[data-cm-unto]'); check('and can be undone', (await text(s, '#cm-to')) === ''); await s.page.click('[data-cm-answer="c3"]'); await s.page.fill('#cm-note', 'Perfect!'); await s.page.click('[data-rp-send]'); await s.page.waitForFunction(() => document.querySelectorAll('.cm-kids .cm').length === 3); await posted(s);
    check('the answer goes to that comment and lands in the thread', s.sent.filter(q => q.action === 'replySend').pop().to === 'c3' && /To Ian Perfect!/.test(await text(s, '.cm-kids .cm:last-child')) && (await text(s, '#cm-h')) === '6 comments');

    // Reactions
    check('hearts are counted under the heart, and nothing says React', !/React\b/.test(await text(s, '#cm-list')) && (await chips(s, 'c1')) === 'Heart:3', await chips(s, 'c1'));
    await s.page.click('[data-cm="c1"] .cm-note'); await s.page.waitForSelector('.rc-tray'); check('tapping a comment opens five reactions and names everyone', (await s.page.$$('.rc-tray button')).length === 5 && (await named(s, 'c1')) === 'Heart:Ian, Mia, Leah'); check('they fit', await s.noSideways()); await s.page.evaluate(() => document.querySelector('.cms').scrollIntoView()); await s.page.waitForTimeout(300); await s.shot('6-react');
    let free; s.hold = new Promise(r => { free = r; });
    await s.page.click('[data-rc-give="like"]'); check('it shows at once and the tray closes', (await chips(s, 'c1')) === 'Heart:3|Thumbs up:1' && !(await s.page.$('.rc-tray')));
    await s.page.click('[data-rc-heart="c1"]'); free(); s.hold = null; await s.page.waitForTimeout(500);
    check('changing it quickly keeps the last one', (await chips(s, 'c1')) === 'Heart:4' && s.sent.filter(q => q.action === 'replyReact').map(q => q.kind).join() === 'like,love', await chips(s, 'c1'));
    check('a heart of yours is filled', (await s.page.getAttribute('[data-rc-heart="c1"]', 'aria-pressed')) === 'true'); await s.page.click('[data-rc-heart="c1"]'); await s.page.waitForTimeout(300); check('tapping it again takes it back, with no tray', (await chips(s, 'c1')) === 'Heart:3' && !(await s.page.$('.rc-tray')));
    await hold(s, 'c3'); check('holding the heart opens the rest and gives nothing yet', (await s.page.$$('[data-cm="c3"] .rc-tray button')).length === 5 && (await chips(s, 'c3')) === ''); check('the tray is on screen', await s.page.$eval('.rc-tray', t => { const q = t.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.top >= 0; })); await s.page.waitForTimeout(300); await s.shot('6-hold'); await s.page.click('.post-body'); check('tapping elsewhere puts it away', !(await s.page.$('.rc-tray')));
    s.noReact = true; await hold(s, 'c4'); await s.page.click('[data-rc-give="clap"]'); await s.page.waitForTimeout(400); check('one that did not save comes off again, and says so', (await chips(s, 'c4')) === '' && /was removed/.test(await text(s, '#toast')), await chips(s, 'c4') + ' ' + await text(s, '#toast')); s.noReact = false;
    await s.page.click('[data-cm="c2"] .rc-count'); check('on your own you see who reacted, and can\'t react', (await named(s, 'c2')) === 'Thumbs up:Jo' && !(await s.page.$('.rc-tray')) && !(await s.page.$('[data-rc-heart="c2"]')));

    // Photos and videos
    await s.page.click('[data-rp-view="rf0"]'); await s.page.waitForSelector('.viewer img'); await s.page.waitForFunction(() => document.querySelector('.viewer img').naturalWidth === 1620); await s.shot('7-viewer');
    const [dl] = await Promise.all([s.page.waitForEvent('download'), s.page.click('.rp-save')]); check('a photo saves full size with a name on it', dl.suggestedFilename() === 'Ian-1.jpg' && files.rf0.buf.equals(fs.readFileSync(await dl.path())));
    check('Close and Save sit together at the bottom, clear of the photo', await s.page.evaluate(() => { const c = document.querySelector('.viewer-close').getBoundingClientRect(), v = document.querySelector('.rp-save').getBoundingClientRect(), i = document.querySelector('.viewer img').getBoundingClientRect(); return c.top === v.top && c.height === v.height && c.height >= 48 && c.bottom > innerHeight - 90 && i.bottom <= c.top && c.right < v.left; }));
    await s.page.click('.viewer-close'); check('closing the viewer goes back to the comments', !(await s.page.$('.viewer')) && !!(await s.page.$('.cm')));
    await s.page.click('[data-rp-view="rf2"]'); await s.page.waitForSelector('.viewer video'); check('a video opens with controls, put back together from its pieces', (await s.page.getAttribute('.viewer video', 'controls')) !== null && s.sent.filter(q => q.action === 'replyGet' && q.fileId === 'rf2').length === 3);
    await s.page.keyboard.press('Escape');

    // Removing
    check('the word Remove isn\'t on every comment', !/Remove/.test(await text(s, '#cm-list'))); await s.page.click('[data-rp-remove="c1"]'); await s.page.waitForSelector('.sheet'); check('removing someone else\'s says what happens', /Everyone stops seeing it/.test(await text(s, '.sheet')));
    await s.page.click('[data-sheet="rpremove"]'); await s.page.waitForSelector('.cm-gone'); check('its answers stay under an empty place', (await s.page.$$('.cm-kids .cm')).length === 3 && (await text(s, '#cm-h')) === '5 comments');
    await s.page.click('[data-edit]'); await s.page.waitForSelector('#f-title'); await s.page.click('[data-more]'); await s.page.click('[data-archive]'); check('removing the post warns about its comments', /5 comments are removed too/.test(await text(s, '.sheet')));
    check('no script errors, conversation', !s.errors.length, s.errors.join(' ')); await s.ctx.close();
  }

  // Tagging
  { s = await session(mia, { ask: true, comments: 5 }, list()); s.files = files; s.people[1].photo = face; s.canTag = [{ name: 'Ian Preston', tag: 'Ian' }, { name: 'Jo Hartman', tag: 'Jo' }]; s.all = 9; await open(s); await s.page.waitForSelector('.cm');
    const rows = () => s.page.$$eval('.tg-row b', b => b.map(x => x.textContent).join()), val = () => s.page.inputValue('#cm-note');
    await s.page.click('#cm-note'); await s.page.keyboard.type('Ask mia@'); check('an email address offers nobody', (await rows()) === ''); await s.page.fill('#cm-note', ''); await s.page.keyboard.type('Thanks @'); check('typing @ offers everyone who can see it', (await rows()) === 'Everyone,Ian Preston,Jo Hartman'); check('Everyone says how many it alerts', /Alerts all 9 people/.test(await text(s, '.tg')));
    await s.page.waitForTimeout(400); await s.shot('9-tagging'); check('the names fit, and are big enough to tap', await s.noSideways() && await s.page.$$eval('.tg-row', b => b.every(x => { const q = x.getBoundingClientRect(); return q.height >= 44 && q.top >= 0 && q.bottom <= innerHeight; })));
    await s.page.keyboard.type('har'); check('typing narrows it, by last name too', (await rows()) === 'Jo Hartman'); await s.page.click('.tg-row'); check('tapping a name puts it in and keeps the keyboard up', (await val()) === 'Thanks @Jo ' && await s.page.evaluate(() => document.activeElement.id === 'cm-note') && (await rows()) === '');
    await s.page.keyboard.type('and @'); await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('Enter'); check('arrows and Enter choose too', (await val()) === 'Thanks @Jo and @Ian '); await s.page.keyboard.type('@i'); await s.page.keyboard.press('Escape'); check('Escape puts the names away and stays on the bulletin', (await rows()) === '' && !!(await s.page.$('.cms')));
    await s.page.keyboard.press('Backspace'); await s.page.click('.post-title'); check('so does tapping elsewhere', (await rows()) === ''); await s.page.fill('#cm-note', 'Thanks @Jo and @ian <b>x</b> @Joan'); s.tags = ['Ian', 'Jo']; await s.page.click('[data-rp-send]'); await s.page.waitForFunction(() => document.querySelectorAll('.cm-tag').length);
    check('tags stand out, other words and half names do not', (await s.page.$$eval('.cm-tag', b => b.map(x => x.textContent).join())) === '@Jo,@ian' && /<b>x<\/b> @Joan/.test(await text(s, '#cm-list'))); check('no script errors, tagging', !s.errors.length, s.errors.join(' ')); await s.ctx.close();
    s = await session(ian, { ask: true, comments: 1 }, [Object.assign(list()[0], { can: false })], 'largest'); s.canTag = [{ name: 'Jo Hartman', tag: 'Jo' }]; await open(s); await s.page.waitForSelector('.cm'); await s.page.click('#cm-note'); await s.page.keyboard.type('@'); check('someone who isn\'t an admin is not offered Everyone, and it fits at the largest text', (await rows()) === 'Jo Hartman' && await s.noSideways()); await s.shot('9-tagging-largest'); await s.ctx.close(); }

  // At once, and never lost
  { const say = async (s, t) => { await s.page.fill('#cm-note', t); await s.page.click('[data-rp-send]'); }, sends = s => s.sent.filter(q => q.action === 'replySend'), mine = s => s.replies.filter(r => r.mine).map(r => r.note).join();
    const back = async s => { await s.page.goto('about:blank'); await s.page.goto(base + '?k=' + K); await s.page.waitForSelector('.vw-ok, .home-b'); await s.page.click('[data-tab="bulletins"]'); await open(s); };
    let free; s = await session(ian, { ask: true, comments: 0 }); await open(s); await s.page.waitForSelector('.cm-none'); s.holdSend = new Promise(r => { free = r; });
    await s.page.fill('#cm-note', 'First'); await s.page.evaluate(() => { document.querySelector('[data-rp-send]').click(); window.__now = document.querySelectorAll('.cm').length; }); check('a comment is on screen the moment it is posted', (await s.page.evaluate(() => window.__now)) === 1 && /Posting/.test(await text(s, '.cm-ago')));
    await say(s, 'Second'); check('the next one can go straight after', (await s.page.$$('.cm')).length === 2 && sends(s).length === 1); await s.shot('11-posting'); free(); s.holdSend = null; await posted(s); check('they arrive in order, once each', mine(s) === 'First,Second' && (await text(s, '#cm-h')) === '2 comments' && !/Posting/.test(await text(s, '#cm-list')), mine(s));
    s.lost = 1; await say(s, 'Third'); await posted(s); check('a lost signal is tried again by itself', mine(s) === 'First,Second,Third');
    s.lostAnswer = true; await say(s, 'Fourth'); await posted(s); const k = sends(s).filter(q => q.note === 'Fourth'); check('a lost answer is asked again with the same key, and posts once', k.length === 2 && k[0].key === k[1].key && /^[a-z0-9-]{8,40}$/i.test(k[0].key) && (await s.page.$$('.cm')).length === 4);
    s.holdSend = new Promise(r => { free = r; }); await s.page.click('.cm [data-rp-remove]'); await s.page.click('[data-sheet="rpremove"]'); check('removing takes it off at once', (await s.page.$$('.cm')).length === 3 && !(await s.page.$('.sheet'))); s.noRemove = true; free(); s.holdSend = null; await s.page.waitForFunction(() => document.querySelectorAll('.cm').length === 4); check('and it comes back if that fails, and says so', /didn't come off/.test(await text(s, '#toast'))); s.noRemove = false;
    check('no script errors, posting', !s.errors.length, s.errors.join(' ')); await s.ctx.close();
    s = await session(ian, { ask: true, comments: 0 }); await open(s); s.holdSend = new Promise(() => {}); await s.page.setInputFiles('#rp-input', pics[0]); await s.page.waitForSelector('#cm-files .rp-tile img'); await s.page.waitForFunction(() => !document.getElementById('rp-line').textContent); await say(s, 'Closed too soon'); await s.page.waitForTimeout(700); s.holdSend = null; await back(s); await posted(s);
    check('closing the app half way loses nothing: it posts when reopened, photo and all', mine(s) === 'Closed too soon' && s.replies[0].files.length === 1 && (await s.page.$$('.cm')).length === 1); await s.page.waitForTimeout(300); await back(s); await s.page.waitForSelector('.cm'); await s.page.waitForTimeout(500); check('and only once', s.replies.length === 1 && (await s.page.$$('.cm')).length === 1);
    s.lost = 99; await say(s, 'No signal'); await s.page.waitForSelector('[data-ob-again]', { timeout: 20000 }); check('no signal says so after three tries', /Not posted/.test(await text(s, '#cm-list')) && /Check your connection/.test(await text(s, '.cm-fail')) && s.lost === 96); await back(s); await s.page.waitForSelector('[data-ob-again]'); check('it is still there after closing the app', /No signal/.test(await text(s, '#cm-list')));
    s.lost = 0; await s.page.evaluate(() => window.dispatchEvent(new Event('online'))); await posted(s); check('and goes by itself when the signal is back', mine(s) === 'Closed too soon,No signal');
    s.refuse = true; await say(s, 'Never mind'); await s.page.waitForSelector('[data-ob-drop]'); await s.page.click('[data-ob-drop]'); await s.page.waitForFunction(() => document.querySelectorAll('.cm').length === 2); await s.page.waitForTimeout(300); await back(s); await s.page.waitForSelector('.cm'); await s.page.waitForTimeout(400); check('Delete lets it go for good', (await s.page.$$('.cm')).length === 2 && !/Never mind/.test(await text(s, '#cm-list')));
    check('no script errors, reopening', !s.errors.length, s.errors.join(' ')); await s.ctx.close(); }

  // Nothing is lost while the list loads or fails
  { let free; s = await session(ian, { ask: true, comments: 1, readAt: '' }, [Object.assign(list()[0], { can: false })]); s.slow = new Promise(r => { free = r; });
    await open(s); await s.page.click('#cm-note'); await s.page.keyboard.type('Typing whi'); free(); await s.page.waitForSelector('.cm'); await s.page.keyboard.type('le it loads');
    check('comments arriving never disturb typing', (await s.page.inputValue('#cm-note')) === 'Typing while it loads'); check('a teammate can react and answer but not remove', !!(await s.page.$('[data-rc-heart="c1"]')) && !!(await s.page.$('[data-cm-answer="c1"]')) && !(await s.page.$('[data-rp-remove]')));
    check('Mark as read stays in the bottom bar', !!(await s.page.$('.readbar #markread'))); await s.page.waitForTimeout(3200); await s.shot('8-unread'); await s.page.click('[data-back]'); await open(s); check('words are kept if they leave and come back', (await s.page.inputValue('#cm-note')) === 'Typing while it loads'); await s.ctx.close();
    s = await session(ian, { ask: true, comments: 1 }, [list()[0]]); s.noList = true; await open(s); await s.page.waitForSelector('[data-cm-reload]'); s.noList = false; await s.page.click('[data-cm-reload]'); await s.page.waitForSelector('.cm'); check('a list that didn\'t load can be tried again', true);
    await s.page.evaluate(() => { location.hash = '#/replies/a'; }); await s.page.waitForTimeout(300); check('an old address for replies opens the bulletin', !!(await s.page.$('.post-title')) && !!(await s.page.$('.cms'))); check('no script errors, teammate', !s.errors.length, s.errors.join(' ')); await s.ctx.close(); }
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('FAIL Error ' + e.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
