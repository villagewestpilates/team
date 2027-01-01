// Comments and private replies on a bulletin: who can send, who can see, files in pieces, and removal. Made-up people, a pretend Drive.
const fs = require('fs'), path = require('path'), vm = require('vm');
eval(fs.readFileSync(path.join(__dirname, 'server_test.js'), 'utf8').split('const w = makeWorld();')[0]);   // borrows makeWorld()
const out = []; const ok = (n, pass, x) => out.push((pass ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
const w = makeWorld();
const signed = buf => [...buf].map(b => b > 127 ? b - 256 : b);
w.ctx.Utilities.base64Decode = s => { if (!/^[A-Za-z0-9+/]*=*$/.test(s)) throw new Error('bad base64'); return signed(Buffer.from(s, 'base64')); };
w.ctx.Utilities.base64Encode = b => Buffer.from(b.map(x => x & 255)).toString('base64');
w.ctx.ScriptApp.getOAuthToken = () => 'studio-token';
w.ctx.console = Object.assign({}, console, { error() {} });

// The pretend Drive follows Google's published rules for resumable uploads, Range reads, delete and trash.
const drive = { files: {}, sessions: {}, n: 0, down: false, loseNext: false, trashed: [], deleted: [] };
function reply(code, body, headers) { return { getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body || ''), getContent: () => signed(body), getAllHeaders: () => headers || {} }; }
function fetch(url, o) {
  if ((o.headers || {}).Authorization !== 'Bearer studio-token') return reply(401, '');
  const m = o.method, q = new URL(url);
  if (drive.down && !q.searchParams.get('uploadType')) return reply(503, '');
  if (q.pathname === '/drive/v3/files' && m === 'post') { const id = 'folder' + (++drive.n); drive.files[id] = { meta: JSON.parse(o.payload) }; return reply(200, { id }); }
  if (q.searchParams.get('uploadType') === 'resumable') { const s = 's' + (++drive.n); drive.sessions[s] = { meta: JSON.parse(o.payload), size: Number(o.headers['X-Upload-Content-Length']), got: Buffer.alloc(0) }; return reply(200, '', { Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=' + s }); }
  if (q.searchParams.get('uploadType') === 'multipart') { const id = 'thumb' + (++drive.n); drive.files[id] = { data: Buffer.from(/base64\r\n\r\n([^\r]+)/.exec(o.payload)[1], 'base64') }; return reply(200, { id }); }
  if (q.searchParams.get('upload_id')) {
    const s = drive.sessions[q.searchParams.get('upload_id')]; if (!s) return reply(404, '');
    const state = () => s.id ? reply(200, { id: s.id }) : reply(308, '', s.got.length ? { Range: 'bytes=0-' + (s.got.length - 1) } : {});
    const r = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(o.headers['Content-Range']);
    if (!r) return state();
    if (drive.loseNext) { drive.loseNext = false; return reply(503, ''); }
    if (Number(r[1]) !== s.got.length || s.id) return reply(400, '');
    const b = Buffer.from(o.payload.map(x => x & 255)); if (b.length !== r[2] - r[1] + 1 || (Number(r[2]) + 1 < s.size && b.length % 262144)) return reply(400, '');
    s.got = Buffer.concat([s.got, b]);
    if (s.got.length === s.size) { s.id = 'file' + (++drive.n); drive.files[s.id] = { meta: s.meta, data: s.got }; }
    return state();
  }
  const id = q.pathname.split('/').pop(), f = drive.files[id]; if (!f) return reply(404, '');
  if (m === 'delete') { delete drive.files[id]; drive.deleted.push(id); return reply(204, ''); }
  if (m === 'patch') { delete drive.files[id]; drive.trashed.push(id); return reply(200, {}); }
  const g = /^bytes=(\d+)-(\d+)$/.exec((o.headers || {}).Range || ''); return g ? reply(206, f.data.subarray(+g[1], +g[2] + 1)) : reply(200, f.data);
}
w.ctx.UrlFetchApp = { fetch: (u, o) => fetch(u, o), fetchAll: rs => rs.map(r => fetch(r.url, r)) };

const LEAD = '26bd1cd92c1f4b4eaeca6d27bbb1e8e0';
const olive = w.person('Olive', 'admin', false, { ArketaRole: 'admin', ArketaStaffId: 's1' }), mia = w.person('Mia', 'poster', false), lead = w.person('Leah', 'member', false, { ArketaRole: LEAD, ArketaStaffId: 's2' });
const ian = w.person('Ian', 'member', false), jo = w.person('Jo', 'member', false), pat = w.person('Pat', 'poster', false);
const post = (who, more) => w.call(who, { action: 'savePost', post: Object.assign({ title: 'Send a photo of you and your mom', body: 'Text', audience: 'everyone', links: [] }, more) });
const see = (who, id) => w.call(who, { action: 'boot', quiet: true }).posts.find(p => p.id === id);
const pid = post(mia, { askReplies: true }).postId, plain = post(mia, {}).postId;

ok('the switch is off unless turned on', see(ian, pid).ask === true && see(ian, plain).ask === undefined);
ok('a post without it takes no replies', w.call(ian, { action: 'replySend', postId: plain, note: 'Hi' }).code === 'gone' && w.call(ian, { action: 'replyFile', postId: plain, mime: 'image/jpeg', size: 900 }).code === 'gone');
w.call(mia, { action: 'savePost', change: 'small', post: { id: pid, title: 'Send a photo of you and your mom', body: 'Text', audience: 'everyone', links: [] } });
ok('an edit from an older copy of the app leaves the switch alone', see(ian, pid).ask === true);

{ const id = post(mia, { askReplies: true, replyBy: '2026-12-25' }).postId, off = post(mia, { askReplies: false, replyBy: '2026-12-25' }).postId, bad = post(mia, { askReplies: true, replyBy: '<b>' }).postId;
  ok('a reply date goes with the switch, and only a real date', see(ian, id).replyBy === '2026-12-25' && see(ian, off).replyBy === undefined && see(ian, bad).replyBy === undefined); }

// Notes
ok('a note alone can be sent, with no tick', w.call(ian, { action: 'replySend', postId: pid, note: ' My mom is camera shy! ' }).ok);
w.call(ian, { action: 'replySend', postId: pid, note: 'My mom is camera shy!' });
ok('the same note arriving twice is kept once', w.tables.Replies.length === 1);
ok('an empty reply is refused', w.call(ian, { action: 'replySend', postId: pid, note: '  ' }).code === 'invalid');

// Files in pieces
const CH = 4 * 1024 * 1024, JPG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(5000, 7)]), MOV = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), require('crypto').randomBytes(CH * 2 + 1000)]);
const THUMB = 'data:image/jpeg;base64,' + JPG.subarray(0, 300).toString('base64');
function send(who, buf, mime, postId, stop) {
  const s = w.call(who, { action: 'replyFile', postId: postId || pid, mime, size: buf.length, thumb: THUMB, w: 3, h: 4 }); if (!s.ok) return s;
  let at = 0, r, turns = 0;
  do { r = w.call(who, { action: 'replyChunk', fileId: s.fileId, start: at, data: buf.subarray(at, at + s.chunk).toString('base64') }); if (!r.ok) return r; at = r.next; turns++; } while (!r.done && turns < 12 && turns !== stop);
  return { ok: true, fileId: s.fileId, turns, done: !!r.done };
}
const photo = send(ian, JPG, 'image/jpeg');
ok('a photo goes in one piece', photo.done && photo.turns === 1);
drive.loseNext = true;
const video = send(ian, MOV, 'video/quicktime');
ok('a video goes in pieces and survives a dropped one', video.done && video.turns === 4, JSON.stringify(video));
ok('nobody can send someone else\'s file', w.call(jo, { action: 'replySend', postId: pid, fileIds: [photo.fileId] }).code === 'restart' && w.call(jo, { action: 'replyChunk', fileId: photo.fileId, start: 0, data: '' }).code === 'restart');
ok('a file is private until it is part of a reply', w.call(mia, { action: 'replyGet', fileId: photo.fileId, start: 0 }).code === 'gone');
const sent = { action: 'replySend', postId: pid, note: 'Us at the beach', fileIds: [photo.fileId, video.fileId] };
ok('photo and video go in one reply', w.call(ian, sent).ok && w.call(ian, sent).ok && w.tables.Replies.length === 2);
const half = send(jo, MOV, 'video/mp4', pid, 1);
ok('an unfinished file cannot be sent', !half.done && w.call(jo, { action: 'replySend', postId: pid, fileIds: [half.fileId] }).code === 'restart');

// Limits
ok('other kinds of file are refused', ['application/pdf', 'text/html', 'image/svg+xml', 'constructor'].every(m => w.call(ian, { action: 'replyFile', postId: pid, mime: m, size: 900 }).code === 'invalid'));
ok('a video over 100 MB is refused', w.call(ian, { action: 'replyFile', postId: pid, mime: 'video/mp4', size: 100 * 1024 * 1024 + 1 }).code === 'too_big');
ok('a file that is not what it says is refused', send(ian, Buffer.from('<html><script>alert(1)</script></html>'), 'image/jpeg').code === 'invalid');
ok('a piece of the wrong length is refused', (() => { const s = w.call(ian, { action: 'replyFile', postId: pid, mime: 'image/jpeg', size: 9000 }); return w.call(ian, { action: 'replyChunk', fileId: s.fileId, start: 0, data: JPG.toString('base64') }).code === 'invalid'; })());

// Who sees what
w.call(jo, { action: 'replySend', postId: pid, note: 'From Jo' });
const list = (who, more) => w.call(who, Object.assign({ action: 'replies', postId: pid }, more));
ok('the poster sees every reply, with previews', list(mia).replies.length === 3 && list(mia).replies.find(r => r.note === 'Us at the beach').files.every(f => f.thumb === THUMB));
ok('so do managers (Arketa admin, Lead Instructor)', list(olive).replies.length === 3 && list(lead).replies.length === 3 && see(lead, pid).replies === 3);
ok('everyone else sees only their own', list(jo).replies.length === 1 && list(jo).replies[0].note === 'From Jo' && list(pat).replies.length === 0 && see(jo, pid).replies === undefined && see(jo, pid).myReplies === 1);
ok('no address in Drive or person id reaches the phone', !/file\d|thumb\d|upload_id|p_ian/.test(JSON.stringify(list(mia)).replace(/data:image[^"]+/g, '')));
const pull = (who, id) => { let at = 0, r, b = []; do { r = w.call(who, { action: 'replyGet', fileId: id, start: at }); if (!r.ok) return null; b.push(Buffer.from(r.data, 'base64')); at = r.next; } while (at < r.size); return Buffer.concat(b); };
ok('the video comes back exactly as sent', MOV.equals(pull(mia, video.fileId)) && MOV.equals(pull(ian, video.fileId)));
ok('nobody else can open it', pull(jo, video.fileId) === null && pull(pat, video.fileId) === null);
const only = post(olive, { askReplies: true, audience: 'people', audienceIds: [jo.PersonId], title: 'Just Jo' }).postId;
ok('a post they cannot see gives a person nothing', w.call(ian, { action: 'replies', postId: only }).code === 'gone' && w.call(ian, { action: 'replySend', postId: only, note: 'x' }).code === 'gone' && w.call(lead, { action: 'replies', postId: only }).code === 'gone');
ok('nothing in the Sheet holds a picture', !/data:image|\/9j\//.test(JSON.stringify([w.tables.Replies, w.tables.ReplyFiles])));

// Everything above came from a copy of the app that says replies are private. Comments, from v78 on.
const say = (who, note, more) => w.call(who, Object.assign({ action: 'replySend', postId: pid, note, open: true }, more));
const thread = (who, id) => w.call(who, { action: 'replies', postId: id || pid, thread: true });
const names = t => t.comments.map(c => c.gone ? '-' : t.people[c.by].name);
const c1 = say(ian, 'So excited for this').id, a1 = say(jo, 'Same here', { to: c1 }).id, a2 = say(mia, 'Can\'t wait', { to: a1 }).id;
ok('everyone who sees the post sees the comment and its answers', [ian, jo, pat, mia, olive, lead].every(p => ['So excited for this', 'Same here', 'Can\'t wait'].every(n => thread(p).comments.some(c => c.note === n))));
ok('replies sent as private stay private', thread(pat).comments.length === 3 && !thread(jo).comments.some(c => c.note === 'Us at the beach') && thread(jo).comments.filter(c => c.only).map(c => c.note).join() === 'From Jo');
ok('the sender, the poster and managers still see those, marked', [mia, olive, lead].every(p => thread(p).comments.length === 6 && thread(p).comments.filter(c => c.only).length === 3) && thread(ian).comments.length === 5);
ok('the count on the post matches what each person sees', [ian, jo, pat, mia, lead].every(p => see(p, pid).comments === thread(p).comments.length));
{ const c = thread(pat).comments, x = c.find(q => q.id === a2);
  ok('answers sit one level down, and an answer to an answer says who it is to', c.find(q => q.id === a1).parent === c1 && c.find(q => q.id === a1).to === undefined && x.parent === c1 && x.to === 'Jo'); }
ok('oldest first', names(thread(pat)).map(n => n.split(' ')[0]).join() === 'Ian,Jo,Mia', names(thread(pat)).join());
ok('a second comment is fine, the same one arriving twice is kept once', say(ian, 'Another thought').ok && say(ian, 'Another thought').ok && thread(pat).comments.length === 4 && say(ian, 'Yes', { to: a1 }).id !== say(ian, 'Yes', { to: a2 }).id);
ok('a private reply can\'t be answered', say(mia, 'Hi', { to: w.tables.Replies.find(r => r.Note === 'From Jo').ReplyId }).code === 'gone');
{ const n = w.tables.Replies.length, one = say(ian, 'Keyed', { key: 'key-0000-1', lean: true }), two = say(ian, 'Keyed', { key: 'key-0000-1', lean: true });
  ok('the same key posts once, and both answers name the same comment', one.ok && two.ok && one.id === two.id && w.tables.Replies.length === n + 1);
  ok('a light answer leaves the bulletins out', !('posts' in JSON.parse(JSON.stringify(one))) && Array.isArray(say(ian, 'Heavy', { key: 'key-0000-2' }).posts));
  ok('the same words under a new key are a new comment', say(ian, 'Keyed', { key: 'key-0000-3' }).id !== one.id);
  ok('a key belongs to one person', say(pat, 'Mine', { key: 'key-0000-1' }).id !== one.id);
  ok('only the writer sees the key', thread(ian).comments.find(c => c.id === one.id).key === 'key-0000-1' && thread(pat).comments.find(c => c.id === one.id).key === undefined);
  const off = w.call(ian, { action: 'replyRemove', replyId: one.id, lean: true }); ok('removing answers lightly too', off.ok && !('posts' in JSON.parse(JSON.stringify(off))));
  ok('a late retry never brings a removed comment back', say(ian, 'Keyed', { key: 'key-0000-1' }).code === 'gone');
  w.tables.Replies.length = n; }
ok('nor a comment on another bulletin', (() => { const o = post(mia, { askReplies: true }).postId; return w.call(ian, { action: 'replySend', postId: o, open: true, note: 'x', to: c1 }).code === 'gone'; })());
ok('no comments where the poster turned them off', w.call(ian, { action: 'replySend', postId: plain, open: true, note: 'x' }).code === 'gone');
{ const f = send(ian, JPG, 'image/jpeg'); say(ian, 'A picture', { fileIds: [f.fileId] });
  ok('a photo on a comment opens for everyone, one on a private reply does not', JPG.equals(pull(pat, f.fileId)) && pull(pat, photo.fileId) === null); }
ok('no person ids, private notes or Drive addresses in what is sent', !/p_[a-z]|file\d|thumb\d|upload_id|Us at the beach|camera shy/.test(JSON.stringify(thread(pat)).replace(/data:image[^"]+/g, '')));
ok('portraits only for people who may see the Directory', thread(pat).people.every(x => x.photo === ''));
// The audience of the bulletin is the audience of its comments
w.call(jo, { action: 'replySend', postId: only, open: true, note: 'Only Jo and Olive' });
ok('comments never reach past the bulletin\'s audience', [ian, pat, mia, lead].every(p => thread(p, only).code === 'gone' && see(p, only) === undefined) && thread(olive, only).comments.length === 1 && w.call(ian, { action: 'replySend', postId: only, open: true, note: 'x' }).code === 'gone');
// An older copy of the app
ok('an older app still sends privately and lists as before', list(pat).replies.length === 0 && list(mia).replies.length >= 3 && list(jo).replies.every(r => r.mine));

// Reactions
{ const give = (who, kind, id) => w.call(who, { action: 'replyReact', replyId: id || c1, kind }), on = who => thread(who).comments.find(r => r.id === c1).reactions, mail = w.tables.EmailLog.length;
  ok('anyone who sees a comment can react', give(mia, 'love').ok && give(pat, 'love').ok && give(jo, 'party').ok);
  ok('each sees their own marked, and the others by first name', JSON.stringify(on(mia)) === JSON.stringify([{ kind: 'love', mine: true, names: ['Pat'] }, { kind: 'party', mine: false, names: ['Jo'] }]), JSON.stringify(on(mia)));
  ok('one each: another replaces it, and an empty one takes it back', give(mia, 'clap').reactions.map(x => x.kind).join() === 'love,party,clap' && give(mia, '').reactions.every(x => !x.mine));
  ok('not on your own', give(ian, 'like').code === 'gone' && give(mia, 'like', 'nope').code === 'gone');
  const priv = w.tables.Replies.find(r => r.Note === 'From Jo').ReplyId, far = w.tables.Replies.find(r => r.Note === 'Only Jo and Olive').ReplyId;
  ok('nor on one you can\'t see', give(pat, 'like', priv).code === 'gone' && give(ian, 'like', far).code === 'gone' && give(mia, 'like', priv).ok);
  ok('only the reactions on offer', ['<b>', 'constructor', 'Love'].every(k => give(mia, k).code === 'invalid'));
  ok('a reaction alerts nobody', w.tables.EmailLog.length === mail); }

// Removing a comment that has answers
ok('people can\'t remove each other\'s comments', w.call(pat, { action: 'replyRemove', replyId: c1 }).code === 'gone' && !thread(pat).comments.find(c => c.id === c1).can && thread(mia).comments.find(c => c.id === c1).can);
{ const n = see(pat, pid).comments; w.call(ian, { action: 'replyRemove', replyId: c1 }); const t = thread(pat), g = t.comments.find(c => c.id === c1);
  ok('its answers stay under an empty place that says nothing', g.gone === true && !g.note && g.by === undefined && !g.reactions.length && t.comments.some(c => c.id === a1) && see(pat, pid).comments === n - 1);
  ok('and it can\'t be answered any more', say(jo, 'Hello?', { to: c1 }).code === 'gone'); }
// Back to only the private replies, for the checks below
w.tables.Replies.filter(r => r.Open === true && r.PostId === pid && !r.Voided).forEach(r => w.call(mia, { action: 'replyRemove', replyId: r.ReplyId }));
drive.trashed.length = 0; drive.deleted.length = 0;

// Removing
const beach = w.tables.Replies.find(r => r.Note === 'Us at the beach').ReplyId, joId = w.tables.Replies.find(r => r.Note === 'From Jo').ReplyId;
ok('nobody can remove another person\'s reply', w.call(jo, { action: 'replyRemove', replyId: beach }).code === 'gone' && w.call(pat, { action: 'replyRemove', replyId: beach }).code === 'gone');
drive.down = true;
ok('if Drive will not delete, it is not called removed', w.call(ian, { action: 'replyRemove', replyId: beach }).code === 'error' && list(mia).replies.length === 3);
drive.down = false;
ok('the sender\'s own files are deleted for good', w.call(ian, { action: 'replyRemove', replyId: beach }).ok && drive.deleted.length === 4 && !drive.trashed.length && pull(mia, photo.fileId) === null && list(mia).replies.length === 2);
ok('the note goes too', !w.tables.Replies.some(r => r.Note === 'Us at the beach'));
ok('and so do its reactions', !w.tables.Replies.some(r => r.Voided && r.Reactions));
const p2 = send(jo, JPG, 'image/jpeg'); w.call(jo, { action: 'replySend', postId: pid, fileIds: [p2.fileId] });
ok('the poster can remove one; its files go to the trash', w.call(mia, { action: 'replyRemove', replyId: list(mia).replies.find(r => r.files.length).id }).ok && drive.trashed.length === 2);
const p3 = send(jo, JPG, 'image/jpeg'); w.call(jo, { action: 'replySend', postId: pid, fileIds: [p3.fileId] });
w.call(mia, { action: 'savePost', change: 'small', post: { id: pid, title: 'T', body: 'Text', audience: 'everyone', links: [], askReplies: false } });
ok('switching it off stops new replies and keeps the ones sent', w.call(ian, { action: 'replySend', postId: pid, note: 'late' }).code === 'gone' && list(mia).replies.length === 3 && list(jo).replies.length === 2);
w.tables.ReplyFiles.forEach(f => { if (!f.ReplyId) f.CreatedAt = new Date(Date.now() - 2 * 86400000); });
const before = drive.deleted.length; send(ian, JPG, 'image/jpeg', post(mia, { askReplies: true }).postId);
ok('files that never became a reply are cleared after a day', drive.deleted.length > before && !w.tables.ReplyFiles.some(f => !f.ReplyId && !f.Voided && Date.now() - f.CreatedAt > 86400000));
ok('removing the post takes its replies with it', w.call(mia, { action: 'archivePost', postId: pid }).ok && drive.trashed.length === 4 && !w.tables.Replies.some(r => r.PostId === pid && !r.Voided && r.ReplyId !== undefined));
ok('one private folder, made once', Object.values(drive.files).filter(f => /folder/.test((f.meta || {}).mimeType || '')).length === 1);

console.log(out.join('\n'));
console.log('\nreplies on the server: ' + out.filter(l => l.startsWith('PASS')).length + ' passed, ' + out.filter(l => l.startsWith('FAIL')).length + ' failed');
process.exitCode = out.some(l => l.startsWith('FAIL')) ? 1 : 0;
