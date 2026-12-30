// Replies to a bulletin, at phone width: the switch, sending a note with photos and a video, who sees what, viewing, removing.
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
    const page = await ctx.newPage(), s = { ctx, page, errors: [], sent: [], posts: [Object.assign({}, basePost, post)], replies: replies || [], files: {}, dropAt: -1, wide: 0 };
    page.on('pageerror', e => s.errors.push(String(e)));
    await page.route('**/script.google.com/**', async route => {
      const q = JSON.parse(route.request().postData() || '{}'); let out = { ok: true };
      if (!/^(boot|viewPost|today)$/.test(q.action)) s.sent.push(q);
      if (q.action === 'boot') out = { ok: true, me: { id: who.id, name: who.name, firstName: who.firstName, role: who.poster ? 'poster' : 'member', tools: !!who.poster, apprentice: false }, settings: { beta: true }, categories: CATS, posts: s.posts, canPost: !!who.poster, people: who.poster ? PEOPLE : [], defaultCategory: 'cat_announcements', serverTime: '2026-11-25T18:44:00Z' };
      else if (q.action === 'replies') out = { ok: true, postId: 'a', replies: s.replies };
      else if (q.action === 'replyFile') { const id = 'rf' + Object.keys(s.files).length; s.files[id] = { mime: q.mime, size: q.size, thumb: q.thumb, buf: Buffer.alloc(0) }; out = { ok: true, fileId: id, chunk: CH }; }
      else if (q.action === 'replyChunk') {
        const f = s.files[q.fileId], b = Buffer.from(q.data, 'base64');
        if (s.dropAt === q.start && !f.dropped) { f.dropped = true; return route.abort(); }
        if (q.start !== f.buf.length) out = { ok: true, next: f.buf.length }; else { f.buf = Buffer.concat([f.buf, b]); out = f.buf.length === f.size ? { ok: true, done: true } : { ok: true, next: f.buf.length }; }
      } else if (q.action === 'replySend') {
        if (s.refuse) { out = { ok: false, code: 'error', message: 'That didn\'t send. Try again in a moment.' }; s.refuse = false; }
        else { s.replies = [{ id: 'r' + s.replies.length, name: who.name, mine: true, at: '2026-11-25T18:44:00Z', note: q.note.trim(), files: q.fileIds.map(id => ({ id, mime: s.files[id].mime, size: s.files[id].size, thumb: s.files[id].thumb })) }].concat(s.replies); s.posts[0].myReplies = 1; out = { ok: true, posts: s.posts }; }
      } else if (q.action === 'replyGet') { const f = s.files[q.fileId], e = Math.min(f.buf.length, q.start + CH); out = { ok: true, data: f.buf.subarray(q.start, e).toString('base64'), next: e, size: f.buf.length, mime: f.mime }; }
      else if (q.action === 'replyReact') { if (s.hold) await s.hold; const r = s.replies.find(x => x.id === q.replyId); if (s.noReact) out = { ok: false, code: 'gone', message: 'That reply was removed.' }; else { const l = (r.reactions || []).map(x => ({ kind: x.kind, mine: x.kind === q.kind, names: x.names })); if (q.kind && !l.some(x => x.mine)) l.push({ kind: q.kind, mine: true, names: [] }); r.reactions = l.filter(x => x.mine || x.names.length); out = { ok: true, reactions: r.reactions }; } }
      else if (q.action === 'replyRemove') { s.replies = s.replies.filter(r => r.id !== q.replyId); s.posts[0].myReplies = 0; if (s.posts[0].replies !== undefined) s.posts[0].replies--; out = { ok: true, posts: s.posts }; }
      else if (q.action === 'savePost') { s.posts[0] = Object.assign({}, s.posts[0], { title: q.post.title, ask: q.post.askReplies, replyBy: q.post.replyBy }); out = { ok: true, postId: 'a', isNew: !q.post.id, posts: s.posts }; }
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
    });
    s.shot = n => page.screenshot({ path: path.join(OUT, n + '.png') });
    s.noSideways = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    await page.goto(base + '?k=' + K); await page.waitForSelector('.vw-ok, .home-b'); await page.click('[data-tab="bulletins"]');
    return s;
  }
  const open = async s => { await s.page.click('[data-open="a"]'); await s.page.waitForSelector('.post-title'); };
  const mia = Object.assign({ poster: true }, PEOPLE[0]), ian = PEOPLE[1];

  // Pictures drawn here, so no real person is in the repository.
  const mk = await (await browser.newContext()).newPage();
  const draw = (c1, c2) => mk.evaluate(([a, b]) => { const c = document.createElement('canvas'); c.width = 3024; c.height = 4032; const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 3024, 4032); l.addColorStop(0, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(0, 0, 3024, 4032); g.fillStyle = 'rgba(255,255,255,.8)'; [[1000, 1700, 420], [2000, 1500, 460]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, y + 1500, r * 1.6, 1000, 0, 0, 7); g.fill(); }); return c.toDataURL('image/jpeg', .9).split(',')[1]; }, [c1, c2]);
  const pics = [await draw('#A9C4B6', '#465A50'), await draw('#E9C9B5', '#94412C')].map((d, i) => ({ name: 'IMG_' + i + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(d, 'base64') }));
  const mov = { name: 'IMG_9.MOV', mimeType: 'video/quicktime', buffer: Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), Buffer.alloc(CH * 2 + 777, 5)]) };

  // The switch
  let s = await session(mia, { mine: true, canEdit: true, stats: { read: 1, total: 3 }, audience: 'everyone', replies: 0 });
  await open(s); check('no reply button until the poster asks', !(await s.page.$('[data-reply],[data-replies]')));
  await s.page.goBack(); await s.page.click('.fab'); await s.page.fill('#f-title', 'Send us a photo'); await s.page.fill('#f-body', 'By Friday.');
  check('Ask for replies is off to start', (await s.page.getAttribute('[data-toggle="askReplies"]', 'aria-checked')) === 'false');
  check('no reply date until it is on', !(await s.page.$('#f-replyby'))); await s.page.click('[data-toggle="askReplies"]'); await s.page.fill('#f-replyby', '2026-11-20'); await s.page.click('[data-submit]'); check('a past reply date is caught', /already passed/.test(await s.page.textContent('#toast'))); await s.page.fill('#f-replyby', '2026-11-27'); await s.page.waitForTimeout(3000); await s.page.locator('[data-toggle="askReplies"]').scrollIntoViewIfNeeded(); await s.shot('1-switch');
  check('text survives turning it on', (await s.page.inputValue('#f-title')) === 'Send us a photo');
  await s.page.click('[data-submit]'); await s.page.waitForSelector('.sheet .sum'); check('the review step says replies are on', /Replies\s*By Fri, Nov 27/.test(await s.page.textContent('.sheet')));
  await s.page.click('[data-sheet="post"]'); await s.page.waitForSelector('[data-replies]');
  check('the switch is sent with the post', s.sent.find(q => q.action === 'savePost').post.askReplies === true && s.sent.find(q => q.action === 'savePost').post.replyBy === '2026-11-27');
  check('the poster sees the replies button, not a send button', !(await s.page.$('[data-reply]')));
  await s.page.click('[data-replies]'); await s.page.waitForFunction(() => /No replies yet/.test((document.querySelector('h1') || {}).textContent)); check('empty list says so', true);
  check('no script errors, poster', !s.errors.length, s.errors.join(' ')); await s.ctx.close();

  // Sending
  s = await session(ian, { ask: true, replyBy: '2026-11-27' }); await open(s);
  check('the button names the poster and the reply date shows beside it', (await s.page.textContent('[data-reply]')) === 'Reply to Mia' && (await s.page.textContent('.rp-by')) === 'Reply by Friday, Nov 27');
  check('read shows once, beside the date', (await s.page.textContent('#app')).split('Read').length === 2 && !!(await s.page.$('.byline .read-mark')));
  check('a short bulletin has no divider', !(await s.page.$('.orn')));
  check('team member gets one button and no list', !!(await s.page.$('[data-reply]')) && !(await s.page.$('[data-replies]'))); await s.page.waitForTimeout(500); await s.shot('2-post');
  await s.page.click('[data-reply]'); await s.page.waitForSelector('[data-rp-add]'); await s.page.waitForTimeout(500); await s.shot('3a-reply-start');
  check('one line says who sees it and where it may go, with no box to tick', /Visible to Mia and studio managers\.Photos may be shared on Instagram\./.test(await s.page.textContent('#app')) && !(await s.page.$('[type=checkbox]')));
  check('photos come first and the note is tucked away', !(await s.page.$('#rp-note')) && await s.page.evaluate(() => !!(document.querySelector('[data-rp-add]').compareDocumentPosition(document.querySelector('[data-rp-note]')) & 4)));
  check('Send reply sits in the bottom bar beside Back', await s.page.evaluate(() => { const b = document.querySelector('.readbar [data-rp-send]').getBoundingClientRect(), k = document.querySelector('.readbar .bar-back').getBoundingClientRect(); return b.left > k.right && Math.abs(b.bottom - k.bottom) < 2 && b.bottom > innerHeight - 60 && b.height >= 48 && document.querySelectorAll('[data-rp-send]').length === 1; }));
  await s.page.click('[data-rp-send]'); check('an empty reply is caught', /Add a photo, a video or a note/.test(await s.page.textContent('#rp-error')));
  await s.page.setInputFiles('#rp-input', pics[0]); await s.page.waitForSelector('.rp-tile'); check('the count and a small Add more take over', (await s.page.textContent('.rp-count')) === '1 of 6 added+ Add more'); await s.page.click('[data-rp-drop]'); await s.page.waitForSelector('.rp-pick');
  await s.page.click('[data-rp-note]'); check('the note opens ready to type', await s.page.evaluate(() => document.activeElement.id === 'rp-note')); await s.page.fill('#rp-note', 'Mom and me last summer');
  await s.page.setInputFiles('#rp-input', [pics[0], pics[1], mov]); await s.page.waitForFunction(() => document.querySelectorAll('.rp-tile').length === 3 && !document.getElementById('rp-line').textContent, null, { timeout: 30000 });
  check('the note survives choosing files', (await s.page.inputValue('#rp-note')) === 'Mom and me last summer');
  await s.page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await s.shot('3-reply'); check('nothing runs off the side', await s.noSideways());
  s.dropAt = CH; s.refuse = true;
  await s.page.click('[data-rp-send]'); await s.page.waitForFunction(() => /didn't send/.test((document.getElementById('rp-error') || {}).textContent || ''), null, { timeout: 60000 });
  check('a refused reply keeps the note and files', (await s.page.inputValue('#rp-note')) === 'Mom and me last summer' && (await s.page.$$('.rp-tile')).length === 3);
  const uploads = s.sent.filter(q => q.action === 'replyChunk').length;
  await s.page.click('[data-rp-send]'); await s.page.waitForSelector('.rp-sent');
  check('it goes back to the bulletin, which says Reply sent', (await s.page.textContent('.rp-sent')) === 'Reply sent' && !!(await s.page.$('.post-body')) && !(await s.page.$('.rp-ask'))); await s.page.waitForTimeout(500); await s.shot('2b-reply-sent');
  check('sending again does not upload again', s.sent.filter(q => q.action === 'replyChunk').length === uploads);
  const f = Object.values(s.files);
  check('a dropped piece is sent again and the video arrives whole', f.length === 3 && mov.buffer.equals(f[2].buf));
  const dim = await mk.evaluate(async b => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b; await i.decode(); return i.width + 'x' + i.height; }, f[0].buf.toString('base64'));
  check('photos go at Instagram size, as a JPEG', dim === '1620x2160' && f[0].mime === 'image/jpeg', dim);
await s.page.click('[data-reply]'); await s.page.waitForSelector('.rp-item'); await s.page.waitForTimeout(500); await s.shot('3b-your-reply'); check('their reply is there, and the form is clear for another', !(await s.page.$('.rp-form .rp-tile')) && !(await s.page.$('#rp-note')) && !(await s.page.$('[data-rp-send]')));
  await s.page.click('[data-rp-remove]'); await s.page.waitForSelector('.sheet'); check('removing your own says it is for good', /deleted for good/.test(await s.page.textContent('.sheet')));
  await s.page.click('[data-sheet="rpremove"]'); await s.page.waitForFunction(() => !document.querySelector('.rp-item')); check('a person can remove their own', !s.replies.length);
  await s.page.setInputFiles('#rp-input', { name: 'notes.heic', mimeType: 'image/heic', buffer: Buffer.from('nope') }); await s.page.waitForFunction(() => /isn't a photo/.test(document.getElementById('rp-error').textContent)); check('a file the phone cannot open is explained', true);
  await s.page.setInputFiles('#rp-input', [0, 1, 2, 3, 4, 5, 6].map(() => ({ name: 'x.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(ROOT, 'icons', 'icon-192.png')) }))); await s.page.waitForFunction(() => document.querySelectorAll('.rp-tile').length === 6); check('six is the most, and the add button goes', !(await s.page.$('[data-rp-add]')) && /up to 6/.test(await s.page.textContent('#rp-error')));
  check('no script errors, sender', !s.errors.length, s.errors.join(' '));
  const thumbs = f.map(x => x.thumb), files = s.files; await s.ctx.close();

  // Viewing
  const list = [{ id: 'r1', name: 'Ian Preston', mine: false, at: '2026-11-25T15:10:00Z', note: 'Mom and me last summer. She is thrilled <b>to</b> be asked!', files: [0, 1, 2].map(i => ({ id: 'rf' + i, mime: f[i].mime, size: f[i].size, thumb: thumbs[i] })) }, { id: 'r2', name: 'Jo Hartman', mine: false, at: '2026-11-24T15:10:00Z', note: 'I will bring mine in on Thursday.', files: [] }];
  for (const size of ['', 'largest']) {
    s = await session(mia, { mine: true, ask: true, canEdit: true, stats: { read: 1, total: 3 }, audience: 'everyone', replies: 2 }, list, size); s.files = files;
    await open(s); check('the count shows on the post' + (size && ', largest text'), /2 replies/.test(await s.page.textContent('[data-replies]')));
    await s.page.click('[data-replies]'); await s.page.waitForSelector('.rp-item'); await s.page.waitForTimeout(300); await s.shot('4-replies' + size); check('list fits the screen' + (size && ', largest text'), await s.noSideways());
    if (size) { await s.ctx.close(); break; }
    check('a note is shown as plain text', /<b>to<\/b>/.test(await s.page.textContent('.rp-note')));
    // Reactions
    const rows = () => s.page.$$eval('.rp-item', els => els.map(e => [...e.querySelectorAll('.rc-chip')].map(c => c.querySelector('.rc-pic').getAttribute('aria-label') + ':' + c.lastChild.textContent).join('|')));
    check('nothing is open to start', !(await s.page.$('.rc-tray')) && (await s.page.$$('.rc-add')).length === 2);
    await s.page.click('.rp-item:nth-of-type(1) .rp-note'); await s.page.waitForSelector('.rc-tray'); check('tapping a reply opens five reactions', (await s.page.$$('.rc-tray button')).length === 5);
    check('each is big enough to tap and fits', await s.noSideways() && await s.page.$$eval('.rc-tray button, .rc-add', b => b.every(x => x.getBoundingClientRect().height >= 44 && x.getBoundingClientRect().width >= 44)));
    await s.page.locator('.rc-tray').scrollIntoViewIfNeeded(); await s.page.evaluate(() => scrollBy(0, 120)); await s.page.waitForTimeout(300); await s.shot('6-react');
    let free; s.hold = new Promise(r => { free = r; });
    await s.page.click('[data-rc-give="like"]'); check('it shows at once and the tray closes', (await rows())[0] === 'Thumbs up:You' && !(await s.page.$('.rc-tray')));
    await s.page.click('[data-rc-open="r1"]'); await s.page.click('[data-rc-give="love"]'); free(); s.hold = null; await s.page.waitForTimeout(500);
    check('changing it quickly keeps the last one', (await rows())[0] === 'Heart:You' && s.sent.filter(q => q.action === 'replyReact').map(q => q.kind).join() === 'like,love', (await rows()).join(' / '));
    list[1].reactions = [{ kind: 'party', mine: false, names: ['Leah'] }]; await s.page.click('[data-back]'); await s.page.click('[data-replies]'); await s.page.waitForSelector('.rc-chip'); await s.page.click('[data-rc-open="r2"]'); await s.page.click('[data-rc-give="party"]'); await s.page.waitForTimeout(300);
    check('the same one from two people is one line of names', (await rows())[1] === 'Celebrate:You, Leah', (await rows())[1]);
    await s.page.locator('.rp-item:nth-of-type(2)').scrollIntoViewIfNeeded(); await s.page.waitForTimeout(300); await s.shot('6b-reacted');
    await s.page.click('[data-rc-open="r1"]'); check('the one given is marked', (await s.page.getAttribute('[data-rc-give="love"]', 'aria-pressed')) === 'true'); await s.page.click('[data-rc-give="love"]'); await s.page.waitForTimeout(300); check('tapping it again takes it back', (await rows())[0] === '');
    s.noReact = true; await s.page.click('[data-rc-open="r1"]'); await s.page.click('[data-rc-give="clap"]'); await s.page.waitForTimeout(400); check('one that did not save comes off again, and says so', (await rows())[0] === '' && /was removed/.test(await s.page.textContent('#toast'))); s.noReact = false;
    await s.page.click('[data-rp-view="rf0"]'); await s.page.waitForSelector('.viewer img'); await s.page.waitForFunction(() => document.querySelector('.viewer img').naturalWidth === 1620); await s.shot('5-viewer');
    const [dl] = await Promise.all([s.page.waitForEvent('download'), s.page.click('.rp-save')]); check('a photo saves full size with a name on it', dl.suggestedFilename() === 'Ian-1.jpg' && files.rf0.buf.equals(fs.readFileSync(await dl.path())));
    check('Close and Save sit together at the bottom, clear of the photo', await s.page.evaluate(() => { const c = document.querySelector('.viewer-close').getBoundingClientRect(), v = document.querySelector('.rp-save').getBoundingClientRect(), i = document.querySelector('.viewer img').getBoundingClientRect(); return c.top === v.top && c.height === v.height && c.height >= 48 && c.bottom > innerHeight - 90 && i.bottom <= c.top && c.right < v.left; }));
    await s.page.click('.viewer-close'); check('closing the viewer goes back to the list', !(await s.page.$('.viewer')) && !!(await s.page.$('.rp-item')));
    await s.page.click('[data-rp-view="rf2"]'); await s.page.waitForSelector('.viewer video'); check('a video opens with controls, put back together from its pieces', (await s.page.getAttribute('.viewer video', 'controls')) !== null && s.sent.filter(q => q.action === 'replyGet' && q.fileId === 'rf2').length === 3);
    await s.page.keyboard.press('Escape');
    await s.page.click('[data-rp-remove="r2"]'); await s.page.waitForSelector('.sheet'); check('the poster is told to save first', /Save anything you need first/.test(await s.page.textContent('.sheet')));
    await s.page.click('[data-sheet="close"]'); await s.page.click('[data-back]'); await s.page.waitForSelector('.post-title');
    await s.page.click('[data-edit]'); await s.page.waitForSelector('#f-title'); await s.page.click('[data-more]'); await s.page.click('[data-archive]'); check('removing the post warns about its replies', /2 replies are removed too/.test(await s.page.textContent('.sheet')));
    check('no script errors, viewer', !s.errors.length, s.errors.join(' ')); await s.ctx.close();
  }
  // Whoever sent it sees the reactions, and cannot add one
  s = await session(ian, { ask: true, myReplies: 1, reacts: ['love', 'party'] }, [Object.assign({}, list[0], { mine: true, files: [], reactions: [{ kind: 'love', mine: false, names: ['Mia', 'Olive'] }, { kind: 'party', mine: false, names: ['Leah'] }] })]);
  await open(s); check('the bulletin hints at the reactions', (await s.page.$$('.rp-sent .rc-pic')).length === 2); await s.page.waitForTimeout(500); await s.shot('7-sent-reacted');
  await s.page.click('[data-reply]'); await s.page.waitForSelector('.rc-chip'); check('the sender sees who reacted and has no button', (await s.page.$$eval('.rc-chip', c => c.map(x => x.lastChild.textContent).join('|'))) === 'Mia, Olive|Leah' && !(await s.page.$('.rc-add'))); await s.page.waitForTimeout(300); await s.shot('8-your-reply-reacted');
  await s.page.click('.rp-note'); check('tapping their own reply does nothing', !(await s.page.$('.rc-tray'))); check('no script errors, reactions', !s.errors.length, s.errors.join(' ')); await s.ctx.close();
  console.log(log.join('\n')); await browser.close(); server.close();
})().catch(e => { console.log(log.join('\n')); console.log('FAIL Error ' + e.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
