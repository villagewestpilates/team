// Reply alerts, day-before reminders, and what a phone may ask about a notification. The real server code, a pretend Sheet, mail and phone service.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !pass ? '  [' + x + ']' : ''));
const day = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(ms));
const at = (d, h) => Date.parse(d + 'T' + String(h + 5).padStart(2, '0') + ':00:00Z');   // winter: Eastern is five hours behind
let clock = at('2027-01-05', 10);
function world() {
  const w = makeWorld(); w.mails = []; w.pushes = []; const cache = {};
  const RealDate = Date; class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } }
  w.ctx.Date = FakeDate; vm.runInContext('Date = this.Date', w.ctx);
  const fd = w.ctx.Utilities.formatDate; w.ctx.Utilities.formatDate = (d, tz, f) => f === 'H' ? String(Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d))) : fd(d, tz, f);
  w.ctx.MailApp = { sendEmail: o => w.mails.push(o), getRemainingDailyQuota: () => 1500 };
  w.ctx.UrlFetchApp = { fetchAll: q => q.map(x => { w.pushes.push(x.url); return { getResponseCode: () => 201 }; }) };
  w.ctx.CacheService = { getScriptCache: () => ({ putAll: o => Object.assign(cache, o), get: k => cache[k] || null, put() {} }) };
  w.ctx.console = Object.assign({}, console, { error: x => { w.err = x; } });
  w.mode = m => { w.tables.Settings.find(r => r.Key === 'EmailMode').Value = m; }; w.tables.Settings.push({ Key: 'TestEmail', Value: 'owner@example.com' });
  w.to = () => w.mails.map(m => m.to).sort().join(','); w.clear = () => { w.mails.length = 0; w.pushes.length = 0; };
  w.post = (who, more) => w.call(who, { action: 'savePost', post: Object.assign({ title: 'Holiday hours', body: 'Text', audience: 'everyone', needsRead: true, links: [] }, more) }).postId;
  w.phone = (who, n) => w.call(who, { action: 'pushOn', endpoint: 'https://web.push.apple.com/' + n });
  w.remind = () => { w.ctx.PropertiesService.getScriptProperties().setProperty('REMIND_CHECK_AT', '0'); return w.ctx.remindIfDue_(); };
  return w;
}
{ // Replies
  const w = world(), olive = w.person('Olive', 'admin', false), mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false), test = w.person('Tess', 'member', false, { IsTest: true });
  const id = w.post(mia, { askReplies: true, title: 'Send a photo' });
  const say = (who, note) => w.call(who, { action: 'replySend', postId: id, note });
  w.mode('off'); say(ian, 'Zero'); ok('off: a reply sends nothing', !w.mails.length && !w.pushes.length);
  w.mode('live'); say(ian, 'My secret note');
  ok('a reply emails whoever posted, and only them', w.to() === 'mia@example.com', w.to());
  ok('it says who replied and to what', w.mails[0].subject === 'Ian replied: Send a photo' && /Ian replied to your post/.test(w.mails[0].body));
  ok('never what they wrote', !/secret/.test(JSON.stringify(w.mails)));
  ok('the button opens that post as the poster', w.mails[0].body.includes('k=' + mia.Token + '&p=' + id));
  w.clear(); say(ian, 'My secret note'); ok('the same reply arriving twice alerts once', !w.mails.length);
  w.clear(); say(mia, 'Me too'); ok('replying to your own post alerts nobody', !w.mails.length);
  w.clear(); say(test, 'Testing'); ok('a test person\'s reply alerts nobody', !w.mails.length);
  w.phone(mia, 'mia'); w.clear(); say(ian, 'Second'); ok('with notifications on: the phone, not email', w.pushes.length === 1 && !w.mails.length);
  const info = e => w.ctx.route_({ action: 'pushInfo', endpoint: 'https://web.push.apple.com/' + e });
  ok('the phone is told it was a reply', info('mia').kind === 'reply');
  w.tables.Push.length = 0; w.clear(); w.ctx.MailApp.sendEmail = () => { throw new Error('mail down'); };
  ok('mail being down never fails the reply', say(ian, 'Third').ok === true && w.tables.Replies.some(r => r.Note === 'Third'));
  w.ctx.MailApp.sendEmail = o => w.mails.push(o); w.tables.Team.find(t => t.PersonId === mia.PersonId).Deactivated = true; w.clear(); say(ian, 'Fourth'); ok('nothing goes to someone who has left', !w.mails.length);
}
{ // Comments and answers
  const w = world(), mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false), jo = w.person('Jo', 'member', false); w.mode('live');
  const id = w.post(mia, { askReplies: true, title: 'Send a photo' }), say = (who, note, to) => { w.clear(); return w.call(who, { action: 'replySend', postId: id, note, open: true, to }).id; };
  const c = say(ian, 'Secret plans'); ok('a comment tells whoever posted', w.to() === 'mia@example.com' && w.mails[0].subject === 'Ian commented: Send a photo' && /Ian commented on your post/.test(w.mails[0].body) && !/Secret/.test(JSON.stringify(w.mails)), w.to());
  const a = say(jo, 'Love it', c); ok('an answer tells only the person answered', w.to() === 'ian@example.com' && w.mails[0].subject === 'Jo answered you: Send a photo' && /Jo answered your comment/.test(w.mails[0].body), w.to());
  say(mia, 'Me too', a); ok('an answer to an answer goes to the one it is to, not the whole thread', w.to() === 'jo@example.com', w.to());
  say(ian, 'PS', c); ok('answering yourself alerts nobody', !w.mails.length);
  w.phone(ian, 'ian'); say(jo, 'Again', c); ok('the phone is told it was an answer', w.pushes.length === 1 && !w.mails.length && w.ctx.route_({ action: 'pushInfo', endpoint: 'https://web.push.apple.com/ian' }).kind === 'answer');
  w.tables.Push.length = 0; w.tables.Posts.find(p => p.PostId === id).Audience = 'people'; w.tables.Posts.find(p => p.PostId === id).AudienceIds = jo.PersonId; say(jo, 'Still there?', c); ok('nobody is alerted about a bulletin they can no longer see', !w.mails.length);
}
{ // What a phone may ask
  const w = world(); w.mode('live'); const mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false); w.phone(ian, 'ian'); w.post(mia); w.post(mia);
  const ask = e => w.ctx.route_({ action: 'pushInfo', endpoint: e }); let x = ask('https://web.push.apple.com/ian');
  ok('a known phone gets a kind, an unread count and the bulletin\'s id, and nothing else', x.ok && x.kind === 'post' && x.unread === 2 && Object.keys(x).sort().join() === 'kind,ok,post,unread' && x.post === w.tables.Posts[1].PostId, JSON.stringify(x));
  w.call(ian, { action: 'markRead', postId: w.tables.Posts[0].PostId }); ok('the count follows what was read', ask('https://web.push.apple.com/ian').unread === 1);
  ok('an unknown, empty or made-up address gets nothing', [ask('https://web.push.apple.com/zz'), ask(''), ask('https://example.com/x'), ask(undefined)].every(r => JSON.stringify(r) === '{"ok":false}'));
  w.call(ian, { action: 'pushOff', endpoint: 'https://web.push.apple.com/ian' }); ok('nor does a phone that was switched off', ask('https://web.push.apple.com/ian').ok === false);
  w.phone(ian, 'ian'); w.tables.Team.find(t => t.PersonId === ian.PersonId).Deactivated = true; ok('nor someone whose access ended', ask('https://web.push.apple.com/ian').ok === false);
}
{ // Tags
  const w = world(), ada = w.person('Ada', 'admin', false), mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false), jo = w.person('Jo', 'member', false), pat = w.person('Pat', 'member', true);
  w.person('Tess', 'member', false, { IsTest: true }); w.person('Gone', 'member', false, { Deactivated: true }); w.mode('live');
  const id = w.post(mia, { askReplies: true, title: 'Send a photo' }), say = (who, note, to, post) => { w.clear(); return w.call(who, { action: 'replySend', postId: post || id, note, open: true, to }); };
  const list = (who, post) => w.call(who, { action: 'replies', postId: post || id, thread: true });
  let r = say(ian, 'Secret for @Jo'); ok('a tag alerts the person tagged, and the poster as before', w.to() === 'jo@example.com,mia@example.com', w.to());
  ok('it says who tagged, never the words', w.mails.some(m => m.subject === 'Ian tagged you: Send a photo' && /Ian tagged you in a comment/.test(m.body)) && !/Secret/.test(JSON.stringify(w.mails)));
  ok('the comment carries its tag', JSON.stringify(r.tags) === '["Jo"]' && JSON.stringify(list(mia).comments[0].tags) === '["Jo"]');
  say(ian, 'Hi @Mia'); ok('the poster tagged gets one alert, not two', w.to() === 'mia@example.com', w.to());
  const c = say(jo, 'First').id; say(ian, 'Yes @jo @Jo', c); ok('someone answered and tagged gets one', w.to() === 'jo@example.com' && /answered you/.test(w.mails[0].subject), w.to());
  say(mia, 'me @Mia'); ok('tagging yourself alerts nobody', !w.mails.length);
  say(mia, 'x@jo.com @Joan @Gone @Tess'); ok('emails, half names, people who left and test people are not tags', !w.mails.length, w.to());
  r = say(mia, 'Hello @all'); ok('@all from someone who isn\'t an admin is only words', !w.mails.length && !r.tags.length && list(mia).all === undefined, w.to());
  r = say(ada, 'Hello @All, and @Jo'); ok('@all from an admin reaches everyone once', w.to() === 'ian@example.com,jo@example.com,mia@example.com,pat@example.com' && r.tags.length === 2, w.to()); ok('and the count said so', list(ada).all === 4, list(ada).all);
  w.phone(jo, 'jo'); w.phone(mia, 'mia'); say(ada, 'Again @all'); ok('phones first, email for the rest', w.pushes.length === 2 && w.to() === 'ian@example.com,pat@example.com', w.to());
  { const k = () => w.call(ada, { action: 'replySend', postId: id, open: true, lean: true, key: 'again-0001', note: 'Once @Ian' }); w.mails.length = 0; k(); const first = w.mails.length; k(); ok('a comment sent again with the same key alerts nobody twice', first > 0 && w.mails.length === first, first + ' ' + w.mails.length); say(ada, 'And again @all'); }
  const kind = e => w.ctx.route_({ action: 'pushInfo', endpoint: 'https://web.push.apple.com/' + e }).kind; ok('each phone is told the right thing', kind('jo') === 'tag' && kind('mia') === 'reply'); const where = e => w.ctx.route_({ action: 'pushInfo', endpoint: 'https://web.push.apple.com/' + e }), now = w.tables.Replies[w.tables.Replies.length - 1].ReplyId;
  ok('and which bulletin and comment to open', where('jo').post === id && where('jo').reply === now, JSON.stringify(where('jo'))); ok('the email button opens that comment too', w.mails.every(m => m.body.includes('&p=' + id + '&c=' + now)));
  { const row = w.tables.Posts.find(p => p.PostId === id), was = row.Audience; row.Audience = 'people'; row.AudienceIds = ian.PersonId; ok('never a bulletin they can no longer see', where('jo').ok && !where('jo').post && !where('jo').reply); row.Audience = was; row.AudienceIds = ''; }
  w.tables.Push.length = 0;
  const few = w.post(mia, { askReplies: true, title: 'Few', audience: 'people', audienceIds: [ian.PersonId] }); const names = list(ian, few).canTag.map(t => t.name).join();
  ok('only people who can see the bulletin are offered', !/Jo|Pat|Tess|Gone|Ian/.test(names) && /Mia/.test(names), names); say(ian, 'Hey @Jo', '', few); ok('and tagging anyone else does nothing', w.to() === 'mia@example.com', w.to());
  say(ada, 'Hey @all', '', few); ok('@all stays with that bulletin\'s people', w.to() === 'ian@example.com,mia@example.com', w.to());
  w.person('Jo', 'member', false, { Name: 'Jo Second', Email: 'jo2@example.com' }); ok('two people with one first name are tagged by full name', list(mia).canTag.filter(t => /^Jo/.test(t.name)).every(t => t.tag === t.name));
  w.mode('test'); say(ada, 'Test @all'); ok('test mode: one sample', w.to() === 'owner@example.com', w.to());
  ok('names are all the phone gets', Object.keys(list(mia).canTag[0]).join() === 'name,tag'); ok('no errors, tags', !w.err, w.err);
}
{ // Reminders
  const w = world(); w.mode('live'); clock = at('2027-01-04', 12);
  const mia = w.person('Mia', 'poster', false), ian = w.person('Ian', 'member', false), jo = w.person('Jo', 'member', false), pat = w.person('Pat', 'member', true); w.person('Tess', 'member', false, { IsTest: true }); w.person('Gone', 'member', false, { Deactivated: true });
  const id = w.post(mia, { readBy: '2027-01-07' }); w.call(jo, { action: 'markRead', postId: id }); w.clear();
  clock = at('2027-01-05', 12); ok('two days before: nothing', w.remind() === 0 && !w.mails.length);
  clock = at('2027-01-06', 8); ok('before 9am: nothing yet', w.remind() === 0);
  clock = at('2027-01-06', 9); w.remind(); ok('the day before: only people who haven\'t read it, never the poster', w.to() === 'ian@example.com,pat@example.com', w.to());
  ok('it says by tomorrow', w.mails[0].subject === 'Read by tomorrow: Holiday hours' && /please read this by tomorrow/.test(w.mails[0].body), w.mails[0].subject);
  w.clear(); clock = at('2027-01-06', 15); w.remind(); clock = at('2027-01-07', 10); w.remind(); ok('only once, not again on the day', !w.mails.length, w.to());
  const row = w.tables.Posts.find(p => p.PostId === id); row.ReadBy = '2027-01-09'; clock = at('2027-01-08', 10); w.remind(); ok('moving the date reminds again', w.mails.length === 2, w.to());
  w.clear(); row.ReadBy = '2027-01-11'; clock = at('2027-01-11', 10); w.remind(); ok('a missed day is caught up on the date itself, saying today', w.mails.length === 2 && w.mails[0].subject === 'Read today: Holiday hours' && /please read this today/.test(w.mails[0].body));
  w.clear(); row.ReadBy = '2027-01-13'; clock = at('2027-01-14', 10); w.remind(); ok('never after the date', !w.mails.length);
  const quiet = (name, more, act) => { w.clear(); clock = at('2027-01-18', 12); const p = w.post(mia, Object.assign({ readBy: '2027-01-20', title: name }, more)); const r = w.tables.Posts.find(x => x.PostId === p); if (act) act(r); w.clear(); clock = at('2027-01-19', 12); w.remind(); ok('no reminder: ' + name, !w.mails.length, w.to()); r.Archived = true; };
  quiet('posted quietly', { skipEmail: true }); quiet('removed', {}, r => { r.Archived = true; }); quiet('no date', { readBy: '' }); quiet('draft', {}, r => { r.Status = 'draft'; }); quiet('before the new column exists', {}, r => { delete r.RemindedFor; });
  { w.clear(); clock = at('2027-01-19', 15); const p = w.post(mia, { readBy: '2027-01-20', title: 'Late' }); w.clear(); clock = at('2027-01-19', 17); w.remind(); ok('a post that just went out isn\'t reminded the same day', !w.mails.length); clock = at('2027-01-20', 10); w.remind(); ok('it is the next morning', w.mails.length === 3, w.to()); w.tables.Posts.find(x => x.PostId === p).Archived = true; }
  { clock = at('2027-01-20', 12); const p = w.post(mia, { readBy: '2027-01-22', title: 'Aud', audience: 'apprentices' }); w.clear(); clock = at('2027-01-21', 12); w.remind(); ok('only the post\'s own audience', w.to() === 'pat@example.com', w.to()); w.tables.Posts.find(x => x.PostId === p).Archived = true; }
  { clock = at('2027-01-20', 12); const p = w.post(mia, { readBy: '2027-01-22', title: 'Nudged' }); clock = at('2027-01-21', 8); w.call(mia, { action: 'nudge', postId: p, ids: [ian.PersonId] }); w.clear(); clock = at('2027-01-21', 10); w.phone(jo, 'jo'); w.remind(); ok('someone just nudged is left alone, and phones come before email', w.to() === 'pat@example.com' && w.pushes.length === 1, w.to() + ' ' + w.pushes); w.tables.Posts.find(x => x.PostId === p).Archived = true; }
  { clock = at('2027-01-20', 12); w.post(mia, { readBy: '2027-01-22', title: 'T' }); w.clear(); w.mode('test'); clock = at('2027-01-21', 12); w.remind(); ok('test mode: one sample to the test address, no phones', w.to() === 'owner@example.com' && !w.pushes.length, w.to()); }
  ok('no errors along the way', !w.err, w.err);
}
console.log(out.filter(l => l.startsWith('FAIL')).join('\n')); console.log('alerts pass=' + out.filter(l => l.startsWith('PASS')).length + ' fail=' + out.filter(l => l.startsWith('FAIL')).length);
