// The bell, hearts on bulletins and the comment email switch: who sees what, and never anyone else's. The real server code, a pretend Sheet.
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, 'server_test_alerts.js'), 'utf8');
eval(src.slice(src.indexOf('eval('), src.indexOf('{ // Replies')).replace(/^(const|let) /gm, 'var ').replace(/; const ok = /, '; var ok = '));   // borrows world(), ok() and the clock
{
  const w = world(); w.mode('live');
  const mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false), jo = w.person('Jo', 'member', false), pat = w.person('Pat', 'member', false), ada = w.person('Ada', 'admin', false), tess = w.person('Tess', 'member', false, { IsTest: true });
  const id = w.post(mia, { askReplies: true, title: 'Send a photo' }), id2 = w.post(mia, { askReplies: true, title: 'Second one' });
  const say = (who, note, more) => { clock += 60000; return w.call(who, Object.assign({ action: 'replySend', postId: id, note, open: true }, more)).id; };
  const bell = who => w.call(who, { action: 'boot' }).bell, seen = (who, more) => w.call(who, Object.assign({ action: 'bell' }, more));
  const line = who => bell(who).items.map(x => bell(who).people[x.by].name + ' ' + x.kind + (x.fresh ? '*' : '')).join(', ');
  const row = who => w.tables.Team.find(t => t.PersonId === who.PersonId);
  ok('a quiet bell is empty', bell(ian).items.length === 0 && line(mia) === '');
  const c1 = say(ian, 'Secret plans for @Jo');
  ok('the poster sees a comment, the person tagged sees a tag', /^Ian\b.* reply\*$/.test(line(mia)) && /^Ian\b.* tag\*$/.test(line(jo)), line(mia) + ' / ' + line(jo)); ok('nobody else sees either, nor does the writer', line(pat) === '' && line(ian) === '' && line(ada) === '');
  const raw = JSON.stringify([bell(mia), bell(jo), seen(jo)]); ok('it says how the comment starts, to those it is for', bell(mia).items[0].text === 'Secret plans for @Jo' && bell(jo).items[0].text === 'Secret plans for @Jo' && ![ian, pat, ada].some(q => /Secret/.test(JSON.stringify(bell(q))))); ok('it never holds ids of people',  ![mia, ian, jo, pat].some(p => raw.includes(p.PersonId)) && !/Token|@example/.test(raw));
  ok('it names the bulletin and the comment', bell(jo).items[0].title === 'Send a photo' && bell(jo).items[0].post === id && bell(jo).items[0].id === c1);
  const c2 = say(jo, 'Yes', { to: c1 }); ok('an answer goes to the person answered, not the poster', /answer\*$/.test(line(ian)) && bell(mia).items.length === 1, line(ian) + ' / ' + line(mia));
  w.tables.Replies.length && say(ian, 'For @Mia'); ok('tagged on your own bulletin is one line, not two', bell(mia).items.length === 2, line(mia));
  say(ada, 'Hello @all'); ok('@all reaches everyone it alerts', /tag\*/.test(line(pat)) && bell(jo).items.length === 2);
  say(tess, 'Testing @Jo'); ok('a test person never rings it', bell(jo).items.length === 2);
  // Newest first, and what counts as new
  ok('newest first', bell(jo).items[0].at > bell(jo).items[1].at);
  const first = bell(jo).items[1].at; seen(jo, { seen: first, lean: true }); ok('looking settles what was there, not what came after', bell(jo).items.map(x => !!x.fresh).join() === 'true,false');
  say(ian, 'And @Jo here', { postId: id2 }); seen(jo, { seen: new Date(clock).toISOString(), postId: id, lean: true }); ok('reading one bulletin settles only that one', bell(jo).items.map(x => x.post === id2 ? !!x.fresh : !x.fresh).every(Boolean) && bell(jo).items.some(x => x.fresh));
  seen(jo, { seen: '2099-01-01T00:00:00Z' }); ok('Mark all as read settles all of it', !bell(jo).items.some(x => x.fresh)); say(ian, 'Later, @Jo'); ok('a time from the future can\'t silence what comes next', bell(jo).items[0].fresh === true);
  const was = row(jo).Bell; seen(jo, { seen: 'nonsense' }); seen(jo, { seen: new Date(clock).toISOString(), postId: 'made-up' }); ok('nonsense changes nothing', row(jo).Bell === was); ok('one person\'s looking never touches another\'s', !row(pat).Bell && bell(pat).items[0].fresh === true);
  ok('what is kept stays small', JSON.parse(row(jo).Bell).at > 0 && Object.keys(JSON.parse(row(jo).Bell).p).length === 0, row(jo).Bell);
  // The words
  say(ian, 'Two\n\n  lines @Jo'); ok('one line, however it was typed', bell(jo).items[0].text === 'Two lines @Jo'); say(ian, '@Jo ' + '\u{1F389}'.repeat(200)); ok('a long one is cut short, never through an emoji', Array.from(bell(jo).items[0].text).length === 121 && /\u{1F389}\u2026$/u.test(bell(jo).items[0].text), bell(jo).items[0].text.length); w.tables.Replies[w.tables.Replies.length - 1].Note = ''; ok('with only a photo it says so', bell(mia).items[0].pic === true && bell(mia).items[0].text === undefined);
  // Gone is gone
  const n = bell(jo).items.length; w.call(ian, { action: 'replyRemove', replyId: c1 }); ok('and so do its words, for everyone', ![mia, jo, ian, pat, ada].some(q => /Secret/.test(JSON.stringify(bell(q))))); ok('a removed comment leaves the bell', bell(jo).items.length === n - 1 && !bell(jo).items.some(x => x.id === c1)); ok('an answer to it still counts for who was answered', /answer/.test(line(ian)));
  const p = w.tables.Posts.find(x => x.PostId === id2), aud = p.Audience; p.Audience = 'people'; p.AudienceIds = pat.PersonId; ok('a bulletin they can no longer see is not in it', !bell(jo).items.some(x => x.post === id2)); p.Audience = aud; p.AudienceIds = ''; p.Archived = true; ok('nor one that was removed', !bell(jo).items.some(x => x.post === id2)); p.Archived = false;
  const priv = w.call(pat, { action: 'replySend', postId: id, note: 'Just for Mia' }).id; ok('an old style private reply rings only for who can read it', bell(mia).items.some(x => x.id === priv) && ![jo, ian].some(q => bell(q).items.some(x => x.id === priv) || /Just for Mia/.test(JSON.stringify(bell(q)))));
  // The app's number
  w.phone(jo, 'jo'); const info = () => w.ctx.route_({ action: 'pushInfo', endpoint: 'https://web.push.apple.com/jo' }).unread, unread = w.call(jo, { action: 'boot' }).posts.filter(x => x.needsRead && !x.readAt).length;
  ok('a new comment on a bulletin still to read isn\'t counted twice', info() === unread && bell(jo).items.some(x => x.fresh), info() + ' ' + unread); w.call(jo, { action: 'markRead', postId: id }); w.call(jo, { action: 'markRead', postId: id2 }); ok('once read, new comments are what is counted', info() === bell(jo).items.filter(x => x.fresh).length && info() > 0, info());
  const stay = clock; clock += 31 * 86400000; ok('a month later it has cleared itself', bell(jo).items.length === 0); clock = stay; for (let i = 0; i < 40; i++) say(ian, 'Number ' + i + ' @Jo'); ok('never more than thirty', bell(jo).items.length === 30);
  ok('it needs a working link', w.ctx.route_({ action: 'bell', k: 'made-up-link-made-up-link' }).code === 'auth');
}
{ // Comment emails
  const w = world(); w.mode('live'); const mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false), jo = w.person('Jo', 'member', false);
  const id = w.post(mia, { askReplies: true, title: 'Send a photo' }), say = (who, note) => { w.clear(); clock += 60000; w.call(who, { action: 'replySend', postId: id, note, open: true }); };
  const me = who => w.call(who, { action: 'boot' }).me.commentMail; ok('comment emails start on', me(mia) === true && me(jo) === true); say(ian, 'Hi @Jo'); ok('and are sent', w.to() === 'jo@example.com,mia@example.com');
  w.call(jo, { action: 'commentMail', on: false }); ok('switching them off is that person\'s alone', me(jo) === false && me(mia) === true); say(ian, 'Again @Jo'); ok('then no email about a tag, and others still get theirs', w.to() === 'mia@example.com', w.to()); ok('it is still under the bell', w.call(jo, { action: 'boot' }).bell.items.length === 2);
  w.clear(); w.post(mia, { title: 'New one' }); ok('new bulletins are still emailed', w.to().includes('jo@example.com'), w.to()); w.phone(jo, 'jo'); say(ian, 'Phone @Jo'); ok('phone alerts are not affected', w.pushes.length === 1 && w.to() === 'mia@example.com');
  w.tables.Push.length = 0; w.call(jo, { action: 'commentMail', on: true }); say(ian, 'Back @Jo'); ok('and they can come back on', w.to() === 'jo@example.com,mia@example.com');
}
{ // Hearts
  const w = world(), mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false), jo = w.person('Jo', 'member', false); w.mode('live');
  const id = w.post(mia, {}), only = w.post(mia, { audience: 'people', audienceIds: [jo.PersonId] }); w.clear();
  const heart = (who, on, p) => w.call(who, { action: 'postHeart', postId: p || id, on }), see = who => w.call(who, { action: 'boot' }).posts.find(p => p.id === id);
  ok('anyone who sees a bulletin can heart it', heart(ian, true).ok && heart(jo, true).ok && see(ian).hearted === true && see(ian).hearts.join() === 'Jo' && see(mia).hearts.join() === 'Ian,Jo' && !see(mia).hearted, JSON.stringify(see(mia).hearts));
  heart(ian, true); ok('twice is still once', see(mia).hearts.length === 2); heart(ian, false); ok('and it can be taken back', see(mia).hearts.join() === 'Jo'); ok('it tells nobody', !w.mails.length && !w.pushes.length); ok('no ids go out', !JSON.stringify(see(mia)).includes(jo.PersonId));
  ok('not on a bulletin they can\'t see, or a made-up one', heart(ian, true, only).code === 'gone' && heart(ian, true, 'nope').code === 'gone' && !w.tables.Posts.find(p => p.PostId === only).Hearts);
  const d = w.call(mia, { action: 'savePost', post: { title: 'Draft', body: '', status: 'draft', audience: 'everyone', links: [] } }).postId; ok('nor on a draft', !d || heart(mia, true, d).code === 'gone');
  const p = w.call(mia, { action: 'savePost', post: { id, title: 'Edited', body: 'Text', audience: 'everyone', needsRead: true, links: [] } }); ok('editing a bulletin keeps its hearts', p.ok && see(mia).hearts.join() === 'Jo', JSON.stringify(p).slice(0, 200));
}
console.log(out.join('\n')); console.log('\nbell pass=' + out.filter(x => x.startsWith('PASS')).length + ' fail=' + out.filter(x => x.startsWith('FAIL')).length);
