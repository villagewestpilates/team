/* Village West Team app. Stage 2: Home, Bulletins, reading a post. */
(function () {
  'use strict';

  var API = 'https://script.google.com/macros/s/AKfycbz7i8unoDEf_x9vOwhwvel71qbyrDs0QVSsQWK7Gm33_LzL9L3EVv3RS_AEXhrVUKMJjQ/exec';
  /** The version this copy of the app was loaded as. index.html puts it in the address of this file. */
  var RUNNING = (/[?&]v=([^&]+)/.exec((document.currentScript && document.currentScript.src) || '') || [])[1] || '';
  var STORE_KEY = 'vwp.k';
  var CACHE_KEY = 'vwp.data';
  var EDIT_KEY = 'vwp.edit';
  var SIZE_KEY = 'vwp.size';
  var SIZES = { standard: 1, large: 1.14, largest: 1.28 };
  /** Makes everything in the app bigger for this phone only. */
  function applySize() {
    var z = SIZES[lsGet(SIZE_KEY)] || 1;
    var root = document.documentElement;
    root.style.zoom = z === 1 ? '' : String(z);
    // Sizes based on the screen do not grow with the text, so the styles divide them by this to keep pop-ups on screen.
    root.style.setProperty('--z', String(z));
    root.setAttribute('data-z', z === 1 ? 'standard' : z < 1.2 ? 'large' : 'largest');
  }
  var TZ = 'America/New_York';

  var app = document.getElementById('app');
  var tabbar = document.getElementById('tabbar');
  var toastEl = document.getElementById('toast');
  var veil = document.createElement('div');
  veil.className = 'veil'; veil.setAttribute('aria-hidden', 'true');
  document.body.appendChild(veil);

  var state = {
    k: '', me: null, settings: { beta: false }, categories: [], posts: [],
    tab: 'home',            // which bottom tab is showing
    view: 'tab',            // 'tab' | 'post' | 'done'
    postId: '',             // open post
    flow: null,             // { total, done, justRead: [ids] } while reading through unread posts
    canPost: false, people: [], defaultCategory: '', draft: null, photos: {}, readers: null, cm: null, team: null, setTab: 'me', personForm: null, catForm: null, dir: null, dirMine: null, resources: [], contacts: [], resSearch: '', resCat: '', resForm: null, coteach: null, coError: '', coBusy: '', progress: null, prError: '', watch: null, wError: '', wBusy: '', wTab: '',
    filter: 'all', search: '', lastSeen: lsGet('vwp.seen'), holdFor: '',
    loadedAt: 0
  };

  /* ---------- Small helpers ---------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(name) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (window.ICONS[name] || '') + '</svg>'; }
  function greeting() {
    var h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }
  function lsGet(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
  function lsSet(key, v) { try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch (e) {} }

  applySize();
  /** Editing tools (pencils, New post, read counts) only show while Edit mode is on. */
  function hasTools() { var me = state.me; if (!me) return false; return me.tools === undefined ? (me.role === 'admin' || me.role === 'poster') : !!me.tools; }
  function editing() { return lsGet(EDIT_KEY) === '1' && hasTools(); }
  function editChip() {
    if (!state.me || !(state.canPost || state.me.role === 'admin')) return '';
    var on = editing();
    return '<button class="editchip' + (on ? ' on' : '') + '" data-editmode="1" role="switch" aria-checked="' + on + '" aria-label="Edit mode">' + icon('pencil') + '<span>Edit mode</span><span class="switch' + (on ? ' on' : '') + '"><span></span></span></button>';
  }

  var toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('low', state.view === 'tab' || state.view === 'done');
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  /* ---------- Dates (always studio time) ---------- */

  function asDate(v) {
    if (!v) return null;
    // A date-only value is treated as midday so the time zone never shifts the day.
    var d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T17:00:00Z') : new Date(v);
    return isNaN(d) ? null : d;
  }
  function fmt(v, opts) {
    var d = asDate(v);
    if (!d) return '';
    opts.timeZone = TZ;
    return new Intl.DateTimeFormat('en-US', opts).format(d);
  }
  function fullDate(v) { return fmt(v, { weekday: 'short', month: 'short', day: 'numeric' }); }
  function dayKey(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  function daysFromToday(dayStr) {
    var a = new Date(dayKey(new Date()) + 'T00:00:00Z'), b = new Date(dayStr + 'T00:00:00Z');
    return Math.round((b - a) / 86400000);
  }
  /** "Read by Fri" for the coming week, "Read by today", otherwise "Read by Nov 20". Was "Due by" until posts could also ask for replies, which have their own date (owner, 2026-12-21). */
  function readByText(dayStr) {
    var n = daysFromToday(dayStr);
    if (n === 0) return 'Read by today';
    if (n > 0 && n < 7) return 'Read by ' + fmt(dayStr, { weekday: 'short' });
    return 'Read by ' + fmt(dayStr, { month: 'short', day: 'numeric' });
  }
  function readWhen(iso) {
    if (!iso) return 'Read';
    return dayKey(asDate(iso)) === dayKey(new Date()) ? 'Read today' : 'Read ' + fmt(iso, { month: 'short', day: 'numeric' });
  }

  /* ---------- Post helpers ---------- */

  function cat(id) {
    for (var i = 0; i < state.categories.length; i++) if (state.categories[i].id === id) return state.categories[i];
    return { id: '', name: 'Announcements', color: '#3F5FC0' };
  }
  function activeCats() { return state.categories.filter(function (c) { return !c.archived; }); }
  function tint(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#EEF1F8';
    var n = parseInt(m[1], 16), mix = function (c) { return Math.round(c + (255 - c) * 0.86); };
    return 'rgb(' + mix(n >> 16) + ',' + mix((n >> 8) & 255) + ',' + mix(n & 255) + ')';
  }
  function shade(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#243A7A';
    var n = parseInt(m[1], 16), mix = function (c) { return Math.round(c * 0.55); };
    return 'rgb(' + mix(n >> 16) + ',' + mix((n >> 8) & 255) + ',' + mix(n & 255) + ')';
  }
  function byId(id) {
    for (var i = 0; i < state.posts.length; i++) if (state.posts[i].id === id) return state.posts[i];
    return null;
  }
  /** Posted since this person last opened the app, and not written by them. */
  function isNew(p) { return !!state.lastSeen && !p.mine && !p.readAt && p.createdAt > state.lastSeen; }
  function isUnread(p) { return p.needsRead && p.forMe && !p.readAt && !p.status; }
  function newestFirst(a, b) { return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0; }
  function pinnedThenNewest(a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || newestFirst(a, b); }
  /** Reading order: earliest read-by date first, then pinned, then oldest so news is read in order. */
  function unreadQueue() {
    return state.posts.filter(isUnread).sort(function (a, b) {
      var da = a.readBy || '9999', db = b.readBy || '9999';
      if (da !== db) return da < db ? -1 : 1;
      return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || -newestFirst(a, b);
    });
  }
  function preview(body) { return String(body).replace(/\*\*/g, '').replace(/^\s*[-•*]\s+/gm, '').replace(/\s+/g, ' ').trim().slice(0, 220); }
  function linkify(text) {
    return esc(text).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g,
      '<a href="$1" target="_blank" rel="noopener">$1</a>');
  }
  function inline(t) { return linkify(t).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>'); }
  /** A link on a line of its own gets the height of a button, so a thumb can hit it. */
  function soloLinks(html) { return html.replace(/^([ \t]*)<a (href="[^"]*" target="_blank" rel="noopener">[^<]*<\/a>[ \t]*)$/gm, '$1<a class="solo" $2'); }
  /** Plain text with line breaks and links, plus **bold** and lines that start with "- " as bullets. */
  function renderBody(text) {
    var out = '', buf = [], list = [];
    function flushText() { if (buf.join('').trim()) out += '<div class="para">' + soloLinks(inline(buf.join('\n').replace(/^\n+|\n+$/g, ''))) + '</div>'; buf = []; }
    function flushList() { if (list.length) out += '<ul>' + list.map(function (l) { return '<li>' + soloLinks(inline(l)) + '</li>'; }).join('') + '</ul>'; list = []; }
    String(text).split('\n').forEach(function (l) {
      var m = /^\s*[-•*]\s+(.*)$/.exec(l);
      if (m) { flushText(); list.push(m[1]); } else { flushList(); buf.push(l); }
    });
    flushText(); flushList();
    return out;
  }
  /** The round Text the studio button. The number comes from the Contact list, never from this file. */
  var ASKS_TEXT = /\btext (?:the studio|us)\b/i;
  function textStudio(cls) {
    var c = state.contacts.filter(function (x) { return x.primary; })[0] || state.contacts[0];
    if (!c || !c.phone) return '';
    return '<a class="textus ' + cls + '" href="sms:' + esc(c.phone) + '" target="_blank" rel="noopener" aria-label="Text the studio">' + icon('message-circle') + '</a>';
  }
  /** Puts the button beside the first paragraph that asks for a text. */
  function withTextStudio(html) {
    var btn = textStudio('textus-inline'), done = false;
    if (!btn) return html;
    var out = html.replace(/<(div class="para"|p class="post-lead")>([\s\S]*?)<\/(div|p)>/g, function (all, open, inner, close) {
      if (done || !ASKS_TEXT.test(inner.replace(/<[^>]+>/g, ''))) return all;
      done = true;
      return '<div class="ask-text"><' + open + '>' + inner + '</' + close + '>' + btn + '</div>';
    });
    return done ? out : html + '<div class="ask-text ask-end">' + btn + '</div>';
  }
  function safeUrl(u) { return /^(https?:|sms:|tel:|mailto:)/i.test(u) ? u : '#'; }

  /* ---------- Talking to the server ---------- */

  function api(action, data, wait) {
    var body = Object.assign({ action: action, k: state.k }, data || {});
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, wait || 30000);
    return fetch(API, {
      method: 'POST', credentials: 'omit', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }, function (err) { clearTimeout(timer); throw err; });
  }

  function applyData(res) {
    state.me = res.me;
    state.settings = res.settings || state.settings;
    state.categories = res.categories || [];
    state.canPost = !!res.canPost;
    state.people = res.people || [];
    state.defaultCategory = res.defaultCategory || '';
    state.resources = res.resources || [];
    state.contacts = studioOnly(res.contacts);
    dirWatch();
    // Keep any read we marked locally that the server has not echoed back yet.
    var pending = {};
    state.posts.forEach(function (p) { if (p._pending) pending[p.id] = p.readAt; });
    state.posts = (res.posts || []).map(function (p) {
      if (pending[p.id] && !p.readAt) { p.readAt = pending[p.id]; p._pending = true; }
      return p;
    });
    heartKeep(); bellTake(res.bell);
    state.loadedAt = Date.now();
    obLoad();
  }
  /** Only the studio's line is kept with the app's saved data. Older versions kept people's numbers there too, so those are dropped. */
  function studioOnly(list) { return (list || []).filter(function (c) { return c.primary; }).slice(0, 1).map(function (c) { return { name: 'The studio', label: 'Text the studio', phone: c.phone, primary: true }; }); }
  function saveCache(res) { lsSet(CACHE_KEY, JSON.stringify({ k: state.k, res: Object.assign({}, res, { contacts: studioOnly(res.contacts) }) })); }
  function loadCache() {
    try {
      var c = JSON.parse(lsGet(CACHE_KEY) || 'null');
      return c && c.k === state.k ? c.res : null;
    } catch (e) { return null; }
  }

  /* ---------- Shared pieces ---------- */

  /** Morning, afternoon, evening, or night, with a matching icon and color. */
  function timeOfDay() {
    var h = new Date().getHours();
    if (h >= 5 && h < 12) return { word: 'Good morning', icon: 'sunrise', cls: 'tod-morning' };
    if (h >= 12 && h < 17) return { word: 'Good afternoon', icon: 'sun', cls: 'tod-afternoon' };
    if (h >= 17 && h < 21) return { word: 'Good evening', icon: 'sunset', cls: 'tod-evening' };
    return { word: 'Good evening', icon: 'moon', cls: 'tod-night' };
  }
  function stampDay() { return new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(new Date()) + ', ' + new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(new Date()); }
  function header() {
    var me = state.me, t = timeOfDay();
    var initial = String(me.firstName || me.name || '?').trim().charAt(0).toUpperCase() || '?';
    return '<header class="top vw-top"><h1 class="sr-only">Home</h1>' +
      '<div class="vw-bar"><img class="wordmark-img" src="brand/wordmark.png" alt="Village West" width="156" height="13">' +
      '<span class="vw-right">' + bellBtn() + '<button class="vw-me" data-tab="team" aria-label="Settings">' + esc(initial) + '</button></span></div>' +
      '<p class="stamp-day vw-date">' + stampDay() + '</p>' +
      '<p class="hello vw-hello"><span class="hello-small">' + t.word + ',</span> <em class="hello-name">' + esc(me.firstName) + '</em></p>' +
    '</header>';
  }

  function catTag(p) {
    var c = cat(p.categoryId);
    return '<span class="tag" style="background:' + tint(c.color) + ';color:' + shade(c.color) + '">' +
      '<span class="dot" style="background:' + esc(c.color) + '"></span>' + esc(c.name) + '</span>';
  }
  function statusPill(p) {
    if (isUnread(p)) return '<span class="pill pill-coral">' + (p.readBy ? esc(readByText(p.readBy)) : 'Unread') + '</span>';
    if (p.readAt) return '<span class="pill pill-read">' + icon('check') + 'Read</span>';
    return '';
  }
  function metaLine(p) {
    var bits = ['By ' + esc(p.author), fullDate(p.createdAt)];
    return bits.join(' · ');
  }
  function extras(p) {
    var out = '';
    if (isNew(p)) out += '<span class="mini mini-new">New</span>';
    if (p.pinned) out += '<span class="mini mini-pin">' + icon('pin') + 'Pinned</span>';
    if (p.updated) out += '<span class="mini mini-updated">Updated</span>';
    if (p.eventDate) out += '<span class="mini">' + fullDate(p.eventDate) + '</span>';
    return out ? '<div class="minis">' + out + '</div>' : '';
  }

  /** Big card for a post that still needs to be read. */
  function unreadCard(p, i) {
    return '<article class="card post-card" data-open="' + esc(p.id) + '" onclick="">' +
      '<div class="card-top">' + catTag(p) + statusPill(p) + '</div>' +
      '<div class="card-main"><div class="card-main-text"><h3 class="card-title">' + esc(p.title) + '</h3>' +
      extras(p) +
      '<p class="preview">' + esc(preview(p.body)) + '</p></div>' +
      (p.thumb ? '<img class="thumb" src="' + esc(p.thumb) + '" alt="">' : '') + '</div>' +
      '<div class="meta">' + metaLine(p) + '</div>' +
      (i ? '' : '<button class="btn btn-primary" data-open="' + esc(p.id) + '">Open and read' + icon('arrow-right') + '</button>') +
    '</article>';
  }

  /** Compact row for a post that is read, or that does not need marking. */
  function compactRow(p, when) {
    var c = cat(p.categoryId);
    // One quiet line under the title: what kind of post it is and when it went out. Weight does the rest: bold is unread.
    // The author's first name leads it (owner, 2026-12-21), so a post from a teammate reads as theirs at a glance.
    var by = String(p.author || '').trim().split(/\s+/)[0];
    var sub = '<span class="row-kind">' + (by ? '<span class="row-by">' + esc(by) + '</span><span class="sep">·</span>' : '') + esc(c.name) + '<span class="sep">·</span>' + fullDate(p.createdAt) +
      (p.comments ? '<span class="sep">·</span><span class="row-cm">' + icon('message-circle') + p.comments + '<span class="rp-hid">' + (p.comments === 1 ? ' comment' : ' comments') + '</span></span>' : '') + '</span>';
    var status = isUnread(p) ? statusPill(p) : '';
    return '<button class="post-row' + (isUnread(p) ? ' is-unread' : '') + '" data-open="' + esc(p.id) + '">' +
      '<span class="post-row-text">' + (p.pinned ? '<span class="row-pinline"><span class="mini mini-pin">' + icon('pin') + 'Pinned</span></span>' : '') +
      '<span class="post-row-title">' + esc(p.title) + '</span>' +
      '<span class="post-row-sub">' + sub + status + '</span></span>' +
      icon('chevron-right') +
    '</button>';
  }

  var SIZE_WORDS = { standard: 'Standard', large: 'Large', largest: 'Largest' };
  function curSize() { return SIZES[lsGet(SIZE_KEY)] ? lsGet(SIZE_KEY) : 'standard'; }
  function isInstalled() { return window.navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); }
  function setSheet(which) {
    if (which === 'email') return sheet('<h2>Email and notifications</h2>' + emailControl(state.team) + '<button class="btn btn-ghost" data-sheet="close" style="margin-top:10px">Done</button>');
    if (which === 'cats') return sheet('<h2>Categories</h2><div class="rows-list" style="margin-top:10px">' + (state.catRows || '') + '</div><button class="link-btn" data-cat-open="">' + icon('plus') + 'Add a category</button><button class="btn btn-ghost" data-sheet="close">Done</button>');
    if (which === 'size') return sheet('<h2>Text size</h2><p>Makes everything in the app bigger. It only changes this phone.</p>' + textSizeControl() + '<button class="btn btn-primary" data-sheet="close" style="margin-top:18px">Done</button>');
    sheet('<h2>Add the app to your Home Screen</h2><p><b>iPhone:</b> open your link in Safari, tap the Share button, then "Add to Home Screen."</p>' +
      '<p style="margin-top:10px"><b>Android:</b> open it in Chrome, tap the menu, then "Add to Home screen" or "Install." If it asks again, tap "Install."</p><button class="btn btn-primary" data-sheet="close" style="margin-top:18px">Done</button>');
  }
  function textSizeControl() {
    var cur = curSize();
    return '<div class="textsize"><div class="seg-group">' +
      [['standard', 'Standard', 15], ['large', 'Large', 18], ['largest', 'Largest', 21]].map(function (x) {
        return '<button class="seg-btn' + (cur === x[0] ? ' on' : '') + '" data-size="' + x[0] + '" aria-pressed="' + (cur === x[0]) + '"><b style="font-size:' + x[2] + 'px">A</b>' + x[1] + '</button>';
      }).join('') + '</div></div>';
  }

  /* ---------- Home ---------- */

  /* The navy "today" band on Home, built from the Studio Today schedule. Shows only what is still ahead. */
  /** The Resources entry the server marked as opening one of the app's own screens. */
  function screenRes(name) { return state.resources.filter(function (r) { return r.screen === name; })[0]; }
  /** Where a co-teaching or progress screen was opened from, so the right tab stays lit. */
  function screenTab(name) { return screenRes(name) ? 'resources' : 'home'; }
  function screenSheet(name, words) {
    var r = screenRes(name);
    return r ? '<a class="link-btn" data-sheet-link href="' + esc(safeUrl(r.url)) + '" target="_blank" rel="noopener">' + icon('external-link') + words + '</a>' : '';
  }
  function todayRes() { return state.resources.filter(function (r) { return r.screen === 'today'; })[0]; }
  function stDate(off) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + (off || 0) * 864e5)); } catch (e) { return ''; }
  }
  function stDay(off) { var ds = stDate(off); return ((state.today && state.today.days) || []).filter(function (d) { return d && d.date === ds; })[0] || null; }
  function stSessions(day) {
    return ((day && day.sessions) || []).filter(function (x) { return x && x.start; }).map(function (x) {
      var a = stMin(x.start); return { s: x, a: a, b: a + (Number(x.dur) || 50), k: stKind(x.kind) };
    }).sort(function (x, y) { return x.a - y.a; });
  }
  function isMine(x) { var me = state.me; return !!(x.s.instructor && me.firstName && String(x.s.instructor).trim().toLowerCase() === String(me.firstName).trim().toLowerCase()); }
  function stName(x) {
    var n = ({ p: 'Private', d: 'Duet', v: 'Virtual private', m: 'Apprentice meeting' })[x.k] || String(x.s.name || 'Class');
    // Client names only for the person teaching it and for admins.
    if ((x.k === 'p' || x.k === 'd' || x.k === 'v') && x.s.client && (isMine(x) || state.me.role === 'admin')) n += ' with ' + String(x.s.client);
    return n;
  }
  function stSpots(x) {
    if (x.k === 'p' || x.k === 'd' || x.k === 'v' || !x.s.cap) return '';
    var b = Number(x.s.booked) || 0, c = Number(x.s.cap) || 0, w = Number(x.s.wait) || 0;
    return b >= c ? 'Full' + (w ? ' +' + w : '') : b + ' of ' + c;
  }
  function bandRow(t, n, v, hot) {
    return '<div class="band-row"><span class="band-t">' + esc(t) + '</span><span class="band-n">' + esc(n) + '</span>' + (v ? '<span class="band-v' + (hot ? ' hot' : '') + '">' + esc(v) + '</span>' : '') + '</div>';
  }
  /** Everyone scheduled in the studio today: shift calendar shifts plus in-person teaching from Arketa (virtual sessions use no studio).
   *  One entry per person, overlapping or back-to-back times joined, real gaps kept. Scheduled times, not confirmed presence. */
  function stInToday(shifts, all) {
    var people = {}, order = [], add = function (who, a, b) {
      who = String(who || '').trim(); if (!who || !(b > a)) return;
      if (!people[who]) { people[who] = []; order.push(who); }
      people[who].push({ a: a, b: b });
    };
    shifts.forEach(function (x) { add(x.who, stMin(x.start), stMin(x.end)); });
    all.forEach(function (x) { if (x.k !== 'v') add(x.s.instructor, x.a, x.b); });
    return order.map(function (who) {
      var bl = people[who].sort(function (x, y) { return x.a - y.a; }), out = [];
      bl.forEach(function (x) { var cur = out[out.length - 1]; if (cur && x.a - cur.b <= 10) cur.b = Math.max(cur.b, x.b); else out.push({ a: x.a, b: x.b }); });
      return { who: who, first: out[0].a, last: out[out.length - 1].b, times: out.map(function (x) { return stFmt(x.a) + ' to ' + stFmt(x.b); }) };
    }).sort(function (x, y) { return x.first - y.first; });
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function homeBand() {
    if (!todayRes()) return '';
    var w = state.today, now = stNow();
    var foot = '<div class="band-foot"><button class="band-link" data-today="1">' + icon('calendar') + '<span>Full schedule</span>' + icon('chevron-right') + '</button></div>';
    if (!w) {
      if (!state.tError && !state.tHomeAsked) { state.tHomeAsked = true; loadToday(true); }
      return '<section class="band" aria-busy="' + (state.tError ? 'false' : 'true') + '"><p class="band-label">Today</p><div class="band-big">' +
        (state.tError ? 'The schedule didn\'t load.' : 'Getting today\'s schedule\u2026') + '</div>' + foot + '</section>';
    }
    var all = stSessions(stDay(0)), ahead = all.filter(function (x) { return x.b > now; });
    var me = state.me, admin = me.role === 'admin', label = 'Today', big, sub = '', rows = '';
    var mine = all.filter(isMine), mineAhead = ahead.filter(isMine);
    var nextDay = function () {
      for (var i = 1; i < 7; i++) { var d = stSessions(stDay(i)); var m = d.filter(isMine); if (m.length) return { off: i, x: m[0] }; }
      return null;
    };
    if (admin) {
      var cls = all.filter(function (x) { return x.k === 'g' || x.k === 'a'; }), pv = all.filter(function (x) { return x.k === 'p' || x.k === 'd' || x.k === 'v'; });
      var booked = 0, cap = 0;
      cls.forEach(function (x) { booked += Number(x.s.booked) || 0; cap += Number(x.s.cap) || 0; });
      if (!all.length) big = 'Nothing on the schedule today.';
      else big = esc(plural(cls.length, 'class', 'classes')) + (pv.length ? ', ' + esc(plural(pv.length, 'private', 'privates')) : '') + '.';
      // Booked spots over capacity across today's classes, from Arketa's own counts (owner, 2026-12-21). Privates are not counted.
      if (cap) sub = Math.round(booked / cap * 100) + '% utilization';
      // The "needs a look" rows (full with a waitlist, one or none booked) are gone: not useful day to day (owner, 2026-12-21).
      mineAhead.forEach(function (x) { rows += bandRow(stFmt(x.a), 'You: ' + stName(x), stSpots(x)); });
      if (all.length && !ahead.length) rows += bandRow('', 'That\'s everything for today.', '');
    } else if (mine.length) {
      if (mineAhead.length) big = 'You have ' + esc(plural(mineAhead.length, 'session', 'sessions')) + ', <em>next at ' + stFmt(mineAhead[0].a) + '</em>';
      else { var nx = nextDay(); big = 'You\'re done for today.' + (nx ? ' <em>Next: ' + esc(nx.off === 1 ? 'tomorrow' : stDay(nx.off).label.split(' ')[0]) + ' at ' + stFmt(nx.x.a) + '.</em>' : ''); }
      mineAhead.slice(0, 4).forEach(function (x) { rows += bandRow(stFmt(x.a), stName(x), stSpots(x)); });
    } else {
      var nx2 = me.apprentice ? nextDay() : null;
      if (ahead.length) big = esc(plural(ahead.length, 'session', 'sessions')) + ' left at the studio, <em>next at ' + stFmt(ahead[0].a) + '</em>';
      else big = all.length ? 'That\'s everything for today.' : 'Nothing on the schedule today.';
      ahead.filter(function (x) { return x.k === 'm'; }).forEach(function (x) { rows += bandRow(stFmt(x.a), stName(x), ''); });
      if (nx2) rows += bandRow(stDay(nx2.off).label.split(' ')[0], stName(nx2.x) + ' at ' + stFmt(nx2.x.a), '');
    }
    var shifts = (stDay(0) && stDay(0).shifts || []).filter(function (x) { return x && x.who && x.start && x.end; });
    // Your own shift goes first in your list (owner, 2026-12-21). Matched by first name like isMine(), until the feed carries staff ids on shifts.
    var mineShift = shifts.filter(function (x) { return stMin(x.end) > now && me.firstName && String(x.who).trim().toLowerCase() === String(me.firstName).trim().toLowerCase(); });
    rows = mineShift.map(function (x) { return bandRow(stFmt(stMin(x.start)), 'Your shift, until ' + stFmt(stMin(x.end)), ''); }).join('') + rows;
    if (admin) { var inToday = stInToday(shifts, all); if (inToday.length) rows += '<div class="in-today"><p class="in-h">' +
      // "Earlier today" only once everyone's last shift or class has ended, so it never says someone has left who hasn't (owner, 2027-01-01).
      (inToday.every(function (x) { return x.last <= now; }) ? 'Earlier today' : 'In today') + '</p>' + inToday.map(function (x) {
      return '<div class="in-p"><span>' + esc(x.who) + '</span><span>' + x.times.map(function (t) { return '<span class="in-t">' + esc(t) + '</span>'; }).join(' ') + '</span></div>'; }).join('') + '</div>'; }
    return '<section class="band"><p class="band-label">' + label + '</p><div class="band-big">' + big + '</div>' + (sub ? '<p class="band-sub">' + esc(sub) + '</p>' : '') +
      (rows ? '<div class="band-rows">' + rows + '</div>' : '') + foot +
      (w.updated ? '<p class="band-fresh">From Arketa, ' + esc(w.updated) + '</p>' : '') + '</section>';
  }

  /** Quick shortcuts on Home: the first four links in the first category (Essentials) of this person's own Resources, in order.
   *  No separate pin to keep up. Entries that open a screen in the app, or have no link yet, are skipped. */
  function quickLinks() {
    var list = state.resources.filter(function (r) { return r.url && !r.screen; });
    // One category only, so Open and close (In the studio) can never slide onto Home (owner, 2026-12-28).
    list = list.filter(function (r) { return r.section === list[0].section; }).slice(0, 4);
    if (!list.length) return '';
    return '<section class="vw-sec quick"><div class="vw-h"><h2>Quick shortcuts</h2><button class="quick-all" data-tab="resources" data-seeall aria-label="See all resources">See all' + icon('chevron-right') + '</button></div><div class="quick-grid">' +
      list.map(function (r) {
        return '<a class="quick-tile" href="' + esc(safeUrl(r.url)) + '" target="_blank" rel="noopener noreferrer">' + icon(resIcon(r)) + '<span>' + esc(r.title) + '</span></a>';
      }).join('') + '</div></section>';
  }

  /** Keeps the navy card true to the clock while Home stays open. Redraws only the card, and only when its words change. */
  setInterval(function () {
    if (document.hidden || !state.me || state.view !== 'tab' || state.tab !== 'home' || !state.today) return;
    var old = document.querySelector('.home-b .band'), box = document.createElement('div');
    if (!old) return;
    box.innerHTML = homeBand();
    if (!box.firstChild || box.innerHTML === old.outerHTML) return;
    var had = old.contains(document.activeElement);
    old.parentNode.replaceChild(box.firstChild, old);
    if (had) { var b = document.querySelector('.home-b .band-link'); if (b) b.focus(); }
  }, 60000);

  function renderHome() {
    var unread = unreadQueue();
    var fyi = state.posts.filter(function (p) { return !p.readAt && !isUnread(p) && !p.status; }).sort(pinnedThenNewest);
    var html = '<div class="screen home-b">' + header() + homeBand() + pushAsk();

    if (unread.length) {
      html += '<section class="vw-sec"><div class="vw-h"><h2>Needs your attention</h2><span>' + unread.length + '</span></div>' +
        unread.map(function (p, i) { return unreadCard(p, i); }).join('') + '</section>';
    } else {
      html += '<p class="vw-ok">' + icon('check') + '<span class="calm-title">' + (state.posts.length ? 'You\'re all caught up' : 'Nothing posted yet') + '</span></p>';
    }

    html += quickLinks();

    // The people who follow the apprentices open these from Resources instead (owner, 2026-12-28). A row stays here only
    // when Resources has no entry for it, so neither screen can ever be out of reach.
    var hProgress = canProgress() && !screenRes('progress'), hCoteach = canCoteach() && !screenRes('coteach');
    if (hCoteach || hProgress || canWatch()) {
      html += '<section class="vw-sec"><div class="vw-h"><h2>' + (state.me.apprentice ? 'Your apprenticeship' : 'Apprentices') + '</h2></div><div class="vw-list">';
      if (hProgress) html += '<button class="co-link" data-progress="1">' +
        '<span class="co-link-text"><span class="co-link-title">' + (state.me.apprentice ? 'Your progress' : 'Apprentice progress') + '</span><span class="co-link-sub">Hours, meetings and co-teaching</span></span>' + icon('chevron-right') + '</button>';
      if (state.me.apprentice && state.me.log) html += '<a class="co-link" data-log href="' + esc(safeUrl(state.me.log)) + '" target="_blank" rel="noopener">' +
        '<span class="co-link-text"><span class="co-link-title">Your hours log</span><span class="co-link-sub">Your LEAD log, in Google Drive</span></span>' + icon('external-link') + '</a>';
      if (hCoteach) html += '<button class="co-link" data-coteach="1">' +
        '<span class="co-link-text"><span class="co-link-title">Co-teaching</span><span class="co-link-sub">' + (state.me.coteach ? 'Claim the classes you\'ll co-teach' : 'Who has claimed which classes') + '</span></span>' + icon('chevron-right') + '</button>';
      if (canWatch()) html += '<button class="co-link" data-watch="1">' +
        '<span class="co-link-text"><span class="co-link-title">Watch list</span><span class="co-link-sub">LEAD meetings and live workouts</span></span>' + icon('chevron-right') + '</button>';
      html += '</div></section>';
    }

    var waiting = pendingPosts().length;
    if (waiting) html += '<button class="link-btn pending-link" data-tab="bulletins">' + icon('pencil') + waiting + (waiting === 1 ? ' draft or scheduled post' : ' drafts and scheduled posts') + icon('chevron-right') + '</button>';
    if (fyi.length) {
      html += '<section class="vw-sec"><div class="vw-h"><h2>Around the studio</h2></div><div class="rows-list">' +
        fyi.slice(0, 5).map(function (p) { return compactRow(p); }).join('') + '</div></section>';
    }
    return html + '</div>';
  }

  /* ---------- Bulletins ---------- */

  function bulletinList() {
    var q = state.search.trim().toLowerCase();
    var list = state.posts.filter(function (p) {
      if (p.status) return false;
      if (state.filter === 'unread' && !isUnread(p)) return false;
      if (state.filter !== 'all' && state.filter !== 'unread' && p.categoryId !== state.filter) return false;
      if (q && (p.title + ' ' + p.body + ' ' + p.author + ' ' + cat(p.categoryId).name).toLowerCase().indexOf(q) === -1) return false;
      return true;
    }).sort(pinnedThenNewest);
    if (!list.length) {
      var filtered = q || state.filter !== 'all';
      return '<div class="empty"><div class="bubble sm">' + icon(filtered ? 'search' : 'newspaper') + '</div>' +
        '<div class="calm-title">' + (state.filter === 'unread' && !q ? 'Nothing left to read' : filtered ? 'No posts match' : 'Nothing posted yet') + '</div>' +
        '<div class="calm-sub">' + (filtered ? 'Try a different word or filter.' : 'New posts from the studio will show up here.') + '</div>' +
        (filtered ? '<button class="btn btn-outline sm" data-clear="1">Show all posts</button>' : '') + '</div>';
    }
    var one = function (p) { return compactRow(p, p.readAt ? 'Read' : ''); };
    var pins = list.filter(function (p) { return p.pinned; }), rest = list.filter(function (p) { return !p.pinned; });
    if (!pins.length) return rest.map(one).join('');
    return '<h2 class="section-label pin-label">' + icon('pin') + 'Pinned</h2><div class="pin-group">' + pins.map(one).join('') + '</div>' +
      (rest.length ? '<h2 class="section-label">Latest</h2>' + rest.map(one).join('') : '');
  }

  function chips() {
    var n = unreadQueue().length;
    var all = [['all', 'All'], ['unread', 'Unread' + (n ? ' ' + n : '')]].concat(activeCats().map(function (c) { return [c.id, c.name, c.color]; }));
    return all.map(function (c) {
      var on = state.filter === c[0];
      return '<button class="chip' + (on ? ' on' : '') + '" data-filter="' + esc(c[0]) + '" aria-pressed="' + on + '">' +
        (c[2] ? '<span class="dot" style="background:' + esc(c[2]) + '"></span>' : '') + esc(c[1]) + '</button>';
    }).join('');
  }

  function pendingPosts() {
    return !state.canPost ? [] : state.posts.filter(function (p) { return p.status && p.canEdit; }).sort(function (a, b) { return (a.savedAt || '') < (b.savedAt || '') ? 1 : -1; });
  }
  function whenFull(iso) { return fullDate(iso) + ' at ' + fmt(iso, { hour: 'numeric', minute: '2-digit' }); }
  function pendingSection() {
    var list = pendingPosts();
    if (!list.length) return '';
    return '<h2 class="section-label" style="margin-top:6px">Drafts and scheduled</h2><div class="rows-list" style="margin-bottom:8px">' + list.map(function (p) {
      var sub = p.status === 'draft' ? 'Draft, saved ' + whenFull(p.savedAt) : 'Goes out ' + whenFull(p.publishAt);
      return '<button class="post-row pending-row" data-edit="' + esc(p.id) + '"><span class="pending-ic">' + icon(p.status === 'draft' ? 'pencil' : 'clock') + '</span>' +
        '<span class="post-row-text"><span class="post-row-title">' + esc(p.title || 'Untitled') + '</span><span class="post-row-sub">' + esc(sub) + '</span></span>' + icon('chevron-right') + '</button>';
    }).join('') + '</div>';
  }

  /* ---------- The bell ---------- */

  // Tags, answers and comments meant for this person, worked out by the server. New bulletins are not here: they are on Home and in Bulletins.
  var bell = { items: [], people: [] }, bellWas = {}, bellShow = {};
  var BELL_WORDS = { tag: 'tagged you', answer: 'replied to you', reply: 'commented on your post' };
  function bellTake(b) {
    if (!b || !Array.isArray(b.items)) return;
    var faces = {}; bell.people.forEach(function (w) { if (w.photo) faces[w.name] = w.photo; });
    b.people.forEach(function (w) { if (!w.photo && faces[w.name]) w.photo = faces[w.name]; });
    // Anything already looked at on this phone stays looked at, even if this answer left the server before it knew.
    b.items.forEach(function (x) { if (bellWas[x.id]) delete x.fresh; });
    bell = { items: b.items, people: b.people };
  }
  function bellNew() { return bell.items.filter(function (x) { return x.fresh; }); }
  function bellBtn() {
    var n = bellNew().length;
    return '<button class="vw-bell" data-bell="1" aria-label="Notifications' + (n ? ', ' + n + ' new' : '') + '">' + icon('bell') + (n ? '<span class="count" aria-hidden="true">' + (n > 9 ? '9+' : n) + '</span>' : '') + '</button>';
  }
  function renderBell() {
    return '<div class="screen"><div class="post-top">' + backTop() + '<span class="top-gap"></span><span class="back-spacer"></span></div><h1 class="page-title">For you</h1><div id="bell-list">' + bellList() + '</div></div>';
  }
  function bellList() {
    if (!bell.items.length) return '<p class="bell-none">Nothing yet. Tags, replies and comments on your posts show up here.</p>';
    return '<div class="bell-list">' + bell.items.map(function (x) {
      var who = bell.people[x.by] || { name: 'Someone' }, on = !!bellShow[x.id];
      return '<button class="bell-row' + (on ? ' new' : '') + '" data-bellgo="' + esc(x.id) + '">' + portrait(who, 'sm') + '<span class="bell-t"><span><b>' + esc(who.name) + '</b> ' + BELL_WORDS[x.kind] + '</span><small>' + esc(x.title) + ' \u00b7 ' + esc(cmWhen(x.at)) + '</small></span>' + (on ? '<i><span class="sr-only">New</span></i>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function bellSaw(list) { list.forEach(function (x) { bellWas[x.id] = true; delete x.fresh; }); iconCount(); saveLocalSnapshot(); }
  /** Looking at the list clears the number. What was new keeps its dot until they leave. */
  function openBell(push) {
    var fresh = bellNew(), last = bell.items[0];
    bellShow = {}; fresh.forEach(function (x) { bellShow[x.id] = true; });
    state.view = 'bell'; state.tab = 'home'; state.flow = null; bellSaw(fresh);
    if (push !== false) { pushRoute('#/bell'); render('fade'); window.scrollTo(0, 0); }
    var ask = last ? { seen: last.at } : {};
    api('bell', ask, 45000).then(function (res) {
      if (!res || !res.ok) return;
      // One that came in just now is shown as new, and counts as seen now that it is on screen.
      res.bell.items.forEach(function (x) { if (x.fresh) bellShow[x.id] = true; });
      bellTake(res.bell); var more = bellNew();
      if (state.view !== 'bell') return;
      bellSaw(more); var el = document.getElementById('bell-list');
      if (el) { var m = el.contains(document.activeElement) ? focusMark() : null; el.innerHTML = bellList(); if (m) focusBack(m); }
      if (more.length) api('bell', { seen: bell.items[0].at, lean: true }).catch(function () {});
    }).catch(function () {});
  }
  /** Reading a bulletin's comments settles its lines under the bell too. */
  function bellRead(postId) {
    var mine = bellNew().filter(function (x) { return x.post === postId; }); if (!mine.length) return;
    bellSaw(mine);
    api('bell', { seen: mine[0].at, postId: postId, lean: true }).catch(function () {});
  }
  function bellGo(rid) {
    var x = bell.items.filter(function (y) { return y.id === rid; })[0]; if (!x) return;
    cmGoal = x.id; openPost(x.post);
  }

  function renderBulletins() {
    return '<div class="screen">' +
      '<h1 class="page-title">Bulletins</h1>' +
      '<label class="search">' + icon('search') +
        '<input id="search" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Search posts" aria-label="Search posts" value="' + esc(state.search) + '">' +
      '</label>' +
      '<div class="chips" id="chips">' + chips() + '</div>' +
      pendingSection() +
      '<div id="list">' + bulletinList() + '</div>' +
    '</div>';
  }

  /* ---------- Open post ---------- */

  function backTop() { return '<button class="back" data-back="1" aria-label="Back">' + icon('chevron-left') + '</button>'; }
  /** Once a bulletin is read, its comment box sits on the tabs. Before that, Mark as read is there and the box ends the comments. */
  function cmPinned(p) { return cmHas(p) && !!p.ask && !isUnread(p); }

  /* Hearts on a bulletin. Shown at once, then saved. Quick changes of mind go one after another, so the last tap stays. */
  var heartWait = {};
  function heartRow(p) {
    var n = (p.hearts || []).length + (p.hearted ? 1 : 0), c = cmCount(p);
    return '<div class="post-acts" id="post-acts"><button class="pa-heart' + (p.hearted ? ' on' : '') + '" data-heart="1" aria-pressed="' + !!p.hearted + '" aria-label="Heart this bulletin">' + icon('heart') + '</button>' +
      (n ? '<button class="pa-n" data-hearts="1" aria-label="' + n + (n === 1 ? ' heart' : ' hearts') + '. See who">' + n + '</button>' : '<span class="pa-n"></span>') +
      (cmHas(p) ? '<button class="pa-cm" data-tocomments="1" aria-label="' + (c ? c + (c === 1 ? ' comment' : ' comments') : 'Comment') + '">' + icon('message-circle') + '<span>' + (c || '') + '</span></button>' : '') + '</div>';
  }
  function heartDraw(p) {
    var el = document.getElementById('post-acts'); if (!el || !cmOn(p.id)) return;
    var m = el.contains(document.activeElement) ? focusMark() : null;
    el.outerHTML = heartRow(p); if (m) focusBack(m);
  }
  function heartTap() {
    var p = byId(state.postId); if (!p) return;
    var w = heartWait[p.id] || (heartWait[p.id] = { was: !!p.hearted, busy: false });
    w.want = p.hearted = !p.hearted; heartDraw(p); if (!w.busy) heartSave(p.id);
  }
  function heartSave(id) {
    var w = heartWait[id], sent = w.want; w.busy = true;
    var back = function (say) { var p = byId(id); delete heartWait[id]; if (p) { p.hearted = w.was; heartDraw(p); } toast(say); };
    api('postHeart', { postId: id, on: sent }, 45000).then(function (res) {
      if (!res || !res.ok) return back((res && res.message) || 'That didn\'t save. Try again.');
      w.was = sent;
      if (w.want !== sent) return heartSave(id);
      delete heartWait[id]; saveLocalSnapshot();
    }).catch(function () { back('That didn\'t save. Check your connection and try again.'); });
  }
  /** A refresh that left before a tap was saved doesn't undo it on screen. */
  function heartKeep() { Object.keys(heartWait).forEach(function (id) { var p = byId(id); if (p) p.hearted = heartWait[id].want; }); }

  function renderPost(p) {
    var unread = isUnread(p);
    var f = state.flow;
    var progress = '';
    if (f && unread && f.total > 1) {
      var segs = '';
      for (var i = 0; i < f.total; i++) segs += '<span class="seg' + (i <= f.done ? ' on' : '') + '"></span>';
      progress = '<div class="progress"><div class="progress-text">' + (f.done + 1) + ' of ' + f.total + ' to read</div>' +
        '<div class="segs">' + segs + '</div></div>';
    }
    var links = (p.links || []).map(function (l) {
      return '<a class="link-row" href="' + esc(safeUrl(l.url)) + '" target="_blank" rel="noopener">' +
        icon(/^sms:/i.test(l.url) ? 'message-circle' : 'external-link') + '<span>' + esc(l.label) + '</span>' + icon('chevron-right') + '</a>';
    }).join('');

    // A short opening paragraph is set larger, so the one thing to do is the first thing read.
    var lead = /^\s*([^\n]{1,200})\n\s*\n([\s\S]*\S[\s\S]*)$/.exec(String(p.body || ''));
    if (lead && /^\s*[-•*]\s/.test(lead[1])) lead = null;
    // The divider is only for a longer post, where the opening and the rest are really two sections.
    var twoParts = lead && lead[2].trim().length > 280 && /\n\s*\n/.test(lead[2].trim());
    var bodyHtml = lead ? '<p class="post-lead">' + inline(lead[1]) + '</p>' + (twoParts ? '<div class="orn" aria-hidden="true"><i></i></div>' : '') + renderBody(lead[2]) : renderBody(p.body);
    var hold = unread && state.holdFor === p.id;
    state.holdFor = '';
    // The tabs stay. One bar sits on them: Mark as read until it's read, then the comment box.
    var more = unread && f && f.done + 1 < f.total;
    var foot = unread ? '<div class="readbar pin"><div class="readbar-in"><div class="readbar-row">' +
        '<button class="btn btn-primary' + (hold ? ' holding' : '') + '" id="markread"' + (hold ? ' disabled data-hold="1"' : '') + '>' + icon('check') + esc(p.buttonText || 'Mark as read') + '</button></div>' +
        '<p class="readbar-note" id="readnote">' + (lsGet('vwp.readnote') ? '' : 'This tells the studio you\'ve read it.' + (more ? ' Then you\'ll go to the next one.' : '') + ' Still reading? It\'ll stay on your list.') + '</p>' +
      '</div></div>' : cmPinned(p) ? '<div class="pin cm-pin"><div class="pin-in">' + cmForm(p) + '</div></div>' : '';

    return '<div class="screen post-screen' + (foot ? ' has-bar' : '') + '">' +
      '<div class="post-top">' + backTop() + (progress || '<span class="top-gap"></span>') +
        (p.canEdit ? '<button class="back" data-edit="' + esc(p.id) + '" aria-label="Edit this post">' + icon('pencil') + '</button>' : '<span class="back-spacer"></span>') + '</div>' +
      (p.status ? '<div class="sched-note">' + icon(p.status === 'draft' ? 'pencil' : 'clock') + (p.status === 'draft' ? 'Draft. Only you and admins can see it.' : 'Goes out ' + esc(whenFull(p.publishAt)) + '. Only you and admins can see it until then.') + '</div>' : '') +
      '<h1 class="post-title">' + esc(p.title) + '</h1>' +
      '<div class="meta byline">' + esc(p.author) + '<span class="sep">·</span>' + fmt(p.createdAt, { month: 'short', day: 'numeric' }) + (p.readAt && !unread ? '<span class="sep">·</span><span class="read-mark">' + icon('check') + 'Read</span>' : '') + '<span class="sep">·</span>' + esc(cat(p.categoryId).name) + '</div>' +
      (unread ? '<div class="post-status">' + statusPill(p) + '</div>' : '') + extras(p) +
      (p.stats && p.needsRead && editing() ? '<button class="stats" data-readers="' + esc(p.id) + '">' + icon('users') + p.stats.read + ' of ' + p.stats.total + ' read' + icon('chevron-right') + '</button>' : '') +
      (p.photo ? '<button class="photo" data-photo="' + esc(p.id) + '" aria-label="See the photo full size" style="aspect-ratio:' + p.photo.w + '/' + p.photo.h + '"><span class="sk"></span></button>' : '') +
      '<div class="post-body">' + (ASKS_TEXT.test(p.title + '\n' + p.body) ? withTextStudio(bodyHtml) : bodyHtml) + '</div>' +
      (links ? '<div class="links">' + links + '</div>' : '') + (p.status ? '' : heartRow(p)) + commentsPart(p) +
    '</div>' + foot;
  }

  /* ---------- All caught up ---------- */

  function renderDone() {
    var ids = (state.flow && state.flow.justRead) || [];
    var n = ids.length;
    var line = n === 1 ? 'That post is marked as read.' : n === 2 ? 'Both posts are marked as read.' : 'All ' + n + ' posts are marked as read.';
    var rows = ids.map(byId).filter(Boolean).map(function (p) { return compactRow(p, 'Read today'); }).join('');
    return '<div class="screen">' + header() +
      '<div class="done"><div class="bubble">' + icon('check') + '</div>' +
      '<h1>You\'re all caught up</h1>' +
      '<p>' + line + ' Thank you, ' + esc(state.me.firstName) + '.</p></div>' +
      (rows ? '<h2 class="section-label">Just read</h2><div class="rows-list">' + rows + '</div>' : '') +
      '<button class="btn btn-outline" data-home="1" style="margin-top:20px">Back to Home</button>' +
    '</div>';
  }

  /* ---------- A little celebration for getting caught up ---------- */

  var PARTY = ['#465A50', '#163D38', '#E58B7C', '#B8892B', '#7B52B9', '#3F5FC0', '#A9C4B6'];
  function celebrate() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var from = app.querySelector('.done .bubble');
    if (!from) return;
    var r = from.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var box = document.createElement('div');
    box.className = 'party'; box.setAttribute('aria-hidden', 'true');
    var html = '';
    for (var i = 0; i < 46; i++) {
      var ang = (Math.PI * 2 * i) / 46 + (Math.random() - 0.5) * 0.5;
      var dist = 90 + Math.random() * 150;
      var dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 60;      // a burst that leans upward
      var shape = i % 3;                                                  // dot, strip, or ring
      var size = 6 + Math.random() * 7;
      html += '<i class="bit s' + shape + '" style="left:' + cx + 'px;top:' + cy + 'px;width:' + (shape === 1 ? size * 0.55 : size) + 'px;height:' + (shape === 1 ? size * 1.7 : size) + 'px;' +
        (shape === 2 ? 'border-color:' : 'background:') + PARTY[i % PARTY.length] + ';--dx:' + dx.toFixed(0) + 'px;--dy:' + dy.toFixed(0) + 'px;--fall:' + (120 + Math.random() * 140).toFixed(0) + 'px;--rot:' + (Math.random() * 720 - 360).toFixed(0) + 'deg;animation-delay:' + (Math.random() * 90).toFixed(0) + 'ms;animation-duration:' + (1300 + Math.random() * 700).toFixed(0) + 'ms"></i>';
    }
    box.innerHTML = html;
    document.body.appendChild(box);
    from.classList.add('pop');
    setTimeout(function () { box.remove(); }, 2400);
  }

  /* ---------- Other tabs (later stages) ---------- */

  var TAB_ICONS = { home: 'house', studio: 'calendar', bulletins: 'newspaper', resources: 'layout-grid', contact: 'message-circle', team: 'settings' };
  function renderSoon() {
    var names = { resources: 'Resources', contact: 'Contact', team: 'Team' };
    return '<div class="center"><div class="bubble">' + icon(TAB_ICONS[state.tab]) + '</div>' +
      '<h1>' + names[state.tab] + '</h1><p>This screen is coming in a later stage.</p></div>';
  }

  /* ---------- Co-teaching sign-up (Apprentices group) ---------- */

  // Apprentices claim the classes they will co-teach. The list comes from the studio's sign-up sheet through the server,
  // and a claim only shows as theirs once the server has saved it.
  function canCoteach() { var me = state.me; return !!me && (!!me.coteach || me.role === 'admin'); }
  function coTime(t) { var h = Number(t.slice(0, 2)); return ((h % 12) || 12) + ':' + t.slice(3, 5) + (h < 12 ? ' AM' : ' PM'); }
  function coRedraw() { if (state.view === 'coteach') { var y = window.scrollY; render(); window.scrollTo(0, y); } }
  function loadCoteach() {
    state.coError = '';
    api('coteach').then(function (res) {
      if (res && res.ok) state.coteach = res; else state.coError = (res && res.message) || 'The sign-up list didn\'t load. Try again.';
      coRedraw();
    }).catch(function () { state.coError = 'The sign-up list didn\'t load. Check your connection and try again.'; coRedraw(); });
  }
  function openCoteach() {
    state.view = 'coteach'; state.tab = screenTab('coteach'); state.flow = null;
    if (location.hash !== '#/coteach') pushRoute('#/coteach');
    loadCoteach();
    render('fade');
    window.scrollTo(0, 0);
  }
  function setCoteach(id, claim) {
    if (state.coBusy) return;
    state.coBusy = id; coRedraw();
    api('coteachSet', { slot: id, claim: claim }).then(function (res) {
      state.coBusy = '';
      if (res && res.months) state.coteach = { ok: true, canClaim: res.canClaim !== false, months: res.months };
      toast(res && res.ok ? (claim ? 'Claimed. It\'s yours.' : 'Given back.') : (res && res.message) || 'That didn\'t save. Try again.');
      coRedraw();
    }).catch(function () { state.coBusy = ''; toast('That didn\'t save. Check your connection and try again.'); coRedraw(); });
  }
  function coAction(c, s) {
    if (!c.canClaim) return '<span class="co-state ' + (s.state === 'open' ? 'open' : 'taken') + '">' + (s.state === 'open' ? 'Open' : esc(s.who || 'Taken')) + '</span>';
    if (s.state === 'taken') return '<span class="co-state taken">Taken</span>';
    var busy = state.coBusy === s.id, off = state.coBusy ? ' disabled' : '';
    if (s.state === 'mine') return '<button class="co-btn mine" data-co-set="' + esc(s.id) + '" aria-label="Yours. Tap to give it back"' + off + '>' + (busy ? 'Saving' : 'Yours') + '</button>';
    return '<button class="co-btn" data-co-set="' + esc(s.id) + '" data-co-claim="1"' + off + '>' + (busy ? 'Saving' : 'Claim') + '</button>';
  }
  /** For admins: each apprentice's month at a glance. */
  function coOverview(m) {
    if (!m.people.length) return '';
    return '<div class="co-over"><div class="co-over-title">Who\'s booked</div>' + m.people.map(function (p) {
      var met = p.claimed >= p.target;
      var list = p.classes.length ? p.classes.map(function (k) {
        return '<li' + (k.done ? ' class="done"' : '') + '>' + fullDate(k.date + 'T17:00:00Z') + ', ' + coTime(k.time) + ' ' + esc(k.name) + ' with ' + esc(k.lead) + (k.done ? ' (taught)' : '') + '</li>';
      }).join('') : '<li class="none">Nothing claimed yet</li>';
      return '<div class="co-person"><div class="co-person-top"><b>' + esc(p.name) + '</b><span class="co-count' + (met ? ' met' : '') + '">' + p.claimed + ' of ' + p.target + '</span></div><ul>' + list + '</ul></div>';
    }).join('') + '</div>';
  }
  function renderCoteach() {
    var c = state.coteach, html = '<div class="screen"><h1 class="page-title">Co-teaching</h1>';
    if (!c) {
      return html + (state.coError
        ? '<section class="calm"><div class="bubble sm">' + icon('circle-alert') + '</div><div><div class="calm-title">' + esc(state.coError) + '</div><button class="btn btn-outline sm" data-coteach="1">Try again</button></div></section>'
        : '<p class="fine" id="co-loading">Loading the sign-up list.</p>') + '</div>';
    }

    if (!c.months.length) html += '<section class="calm"><div class="bubble sm">' + icon('clipboard-list') + '</div><div><div class="calm-title">No sign-up list yet</div><div class="calm-sub">Classes show up here once the schedule is set.</div></div></section>';
    c.months.forEach(function (m) {
      html += '<h2 class="section-label">' + esc(m.label) + '</h2>';
      if (c.canClaim) html += '<div class="co-tally"><b>' + m.claimed + ' of ' + m.target + ' claimed</b><span>Sign up for at least ' + m.target + ' classes each month.</span></div>';
      if (m.people) html += coOverview(m);
      if (c.canClaim && !m.onList) html += '<p class="fine">Your name isn\'t on this month\'s sheet yet, so claiming won\'t work. Text the studio.</p>';
      if (!m.slots.length) html += '<p class="fine">No classes left to claim this month.</p>';
      var day = '';
      m.slots.forEach(function (s) {
        if (s.date !== day) { day = s.date; html += '<h3 class="co-day">' + fullDate(s.date + 'T17:00:00Z') + '</h3>'; }
        html += '<div class="co-row"><span class="co-when">' + coTime(s.time) + '</span>' +
          '<span class="co-what"><b>' + esc(s.name) + '</b><span>with ' + esc(s.lead) + '</span></span>' + coAction(c, s) + '</div>';
      });
    });
    if (c.canClaim && c.months.length) html += '<p class="fine co-foot">After you claim a class, text that instructor so they know you\'re coming and you can plan what you\'ll teach together. Tap Yours to give one back.</p>';
    return html + screenSheet('coteach', 'Open the sign-up sheet') + '</div>';
  }

  // Apprentice progress: hours, meetings and co-teaching, read by the server from the studio's progress workbook.
  // The server says at sign-in whether this person may see it, and only ever sends an apprentice their own numbers.
  function canProgress() { return !!state.me && !!state.me.progress; }
  function prRedraw() { if (state.view === 'progress') { var y = window.scrollY; render(); window.scrollTo(0, y); } }
  function loadProgress() {
    state.prError = '';
    api('progress').then(function (res) {
      if (res && res.ok) state.progress = res; else state.prError = (res && res.message) || 'Your progress didn\'t load. Try again.';
      prRedraw();
    }).catch(function () { state.prError = 'Your progress didn\'t load. Check your connection and try again.'; prRedraw(); });
  }
  function openProgress() {
    state.view = 'progress'; state.tab = screenTab('progress'); state.flow = null;
    if (location.hash !== '#/progress') pushRoute('#/progress');
    loadProgress();
    render('fade');
    window.scrollTo(0, 0);
  }
  function prHours(n) { return (Math.round(n * 10) / 10).toString(); }
  function prRow(label, value) { return '<div class="pr-row"><span>' + label + '</span><b>' + value + '</b></div>'; }
  /** One apprentice's card. Anything the server left off is simply not shown. */
  function prCard(p, named) {
    var html = '<section class="pr-card">';
    if (named) html += '<div class="pr-name">' + esc(p.name) + '</div>';
    if (p.hasLog) {
      html += '<div class="pr-top"><span class="pr-pct">' + p.pct + '%</span><span class="pr-top-text">' + (p.level ? '<b>Level ' + p.level + ' of 3</b>' : '') + '<span>of the program done</span></span></div>' +
        '<div class="pr-bar" aria-hidden="true"><span style="width:' + p.pct + '%"></span></div>' +
        '<p class="pr-line">' + (p.hoursToGo > 0 ? prHours(p.hoursToGo) + ' hours to go.' : 'All hours are in.') +
        (p.hoursToGo > 0 && p.finish ? ' ' + (/^[A-Z][a-z]{2} \d{4}$/.test(p.finish) ? 'On pace to finish ' + esc(p.finish) : esc(p.finish)) + '.' : '') + '</p>';
      if (p.left && p.left.length) {
        html += '<div class="pr-sub">Hours left' + (p.level ? ' in Level ' + p.level : '') + '</div>' + p.left.map(function (x) {
          return prRow(esc(x.label), x.hours > 0 ? prHours(x.hours) : '<span class="pr-done">Done</span>');
        }).join('');
      }
    } else {
      html += '<p class="pr-line">' + (named ? 'Hours log not shared yet.' : 'Your hours log isn\'t connected yet. Your hours will show here once it is.') + '</p>';
    }
    var more = '';
    if (p.coteach) more += prRow('Co-teaching this month', p.coteach.claimed + ' of ' + p.coteach.target);
    if (p.lead) more += prRow('LEAD meetings', p.lead.done + ' of ' + p.lead.total + ' done');
    if (p.studio) more += prRow('Studio meetings', p.studio.attended + ' attended' + (p.studio.missed ? ', ' + p.studio.missed + ' missed' : ''));
    if (more) html += '<div class="pr-sub">Meetings and co-teaching</div>' + more;
    if (p.hasLog && p.lastLogged) html += '<p class="fine pr-foot">' + (named ? 'Last log entry ' : 'Hours come from your LEAD log. Last entry ') + esc(p.lastLogged) + '.</p>';
    if (named && p.log) html += '<a class="link-btn" href="' + esc(safeUrl(p.log)) + '" target="_blank" rel="noopener">' + icon('external-link') + 'Open hours log</a>';
    return html + '</section>';
  }
  function renderProgress() {
    var c = state.progress, own = !!state.me.apprentice;
    var html = '<div class="screen"><h1 class="page-title">' + (own ? 'Your progress' : 'Apprentice progress') + '</h1>';
    if (!c) {
      return html + (state.prError
        ? '<section class="calm"><div class="bubble sm">' + icon('circle-alert') + '</div><div><div class="calm-title">' + esc(state.prError) + '</div><button class="btn btn-outline sm" data-progress="1">Try again</button></div></section>'
        : '<p class="fine" id="pr-loading">Loading your progress.</p>') + '</div>';
    }
    if (c.me) html += prCard(c.me, false);
    else if (own) html += '<section class="calm"><div class="bubble sm">' + icon('list') + '</div><div><div class="calm-title">Your progress isn\'t set up yet</div><div class="calm-sub">Text the studio and we\'ll add you.</div></div></section>';
    if (c.people) {
      var others = c.people.filter(function (p) { return !c.me || p.name !== c.me.name; });
      if (others.length) html += (own ? '<h2 class="section-label">Everyone else</h2>' : '') + others.map(function (p) { return prCard(p, true); }).join('');
      else if (!own) html += '<p class="fine">No apprentices on the progress sheet yet.</p>';
    }
    return html + screenSheet('progress', 'Open the full dashboard') + '</div>';
  }

  // Apprentice watch list: LEAD meetings and live workouts to work through. The list comes from the studio's tracker through the server.
  // A box only shows as checked once the server has saved it.
  function canWatch() { return !!state.me && !!state.me.watch; }
  function wRedraw() { if (state.view === 'watch') { var y = window.scrollY; render(); window.scrollTo(0, y); } }
  function loadWatch() {
    state.wError = '';
    api('watch').then(function (res) {
      if (res && res.ok) state.watch = res; else state.wError = (res && res.message) || 'The watch list didn\'t load. Try again.';
      wRedraw();
    }).catch(function () { state.wError = 'The watch list didn\'t load. Check your connection and try again.'; wRedraw(); });
  }
  function openWatch() {
    state.view = 'watch'; state.tab = 'home'; state.flow = null;
    if (location.hash !== '#/watch') pushRoute('#/watch');
    loadWatch();
    render('fade');
    window.scrollTo(0, 0);
  }
  function setWatch(id, done) {
    if (state.wBusy) return;
    state.wBusy = id; wRedraw();
    api('watchSet', { item: id, done: done }).then(function (res) {
      state.wBusy = '';
      if (res && res.groups) state.watch = { ok: true, canCheck: res.canCheck !== false, groups: res.groups, people: res.people };
      if (!res || !res.ok) toast((res && res.message) || 'That didn\'t save. Try again.');
      wRedraw();
    }).catch(function () { state.wBusy = ''; toast('That didn\'t save. Check your connection and try again.'); wRedraw(); });
  }
  function wShort(title) { return title.replace(' workouts', '').replace('LEAD meetings', 'Meetings'); }
  function wItem(c, it) {
    var done = it.state === 'done' || it.state === 'log', busy = state.wBusy === it.id;
    var when = fmt(it.date + 'T17:00:00Z', { month: 'short', day: 'numeric', year: 'numeric' });
    var box = '';
    if (c.canCheck) {
      box = it.state === 'log'
        ? '<span class="w-box on locked" role="img" aria-label="Already in your LEAD log">' + icon('check') + '</span>'
        : '<button class="w-box' + (done ? ' on' : '') + '" role="checkbox" aria-checked="' + done + '" aria-label="' + (done ? 'Watched. Tap to uncheck' : 'Mark as watched') + ', ' + esc(when) + '" data-w-set="' + esc(it.id) + '"' + (done ? '' : ' data-w-done="1"') + (state.wBusy ? ' disabled' : '') + '>' + (busy ? '' : done ? icon('check') : '') + '</button>';
    }
    return '<div class="w-row' + (done ? ' w-done' : '') + '">' + box + '<div class="w-main"><div class="w-top"><b>' + esc(when) + '</b>' + (it.mins ? '<span>' + it.mins + ' min</span>' : '') +
      (it.state === 'log' ? '<span class="w-tag">In your log</span>' : '') + '</div>' +
      (it.note ? '<p class="w-note">' + esc(it.note) + '</p>' : '') +
      (it.url ? '<a class="w-link" href="' + esc(it.url) + '" target="_blank" rel="noopener">' + icon('circle-play') + 'Watch the recording</a>' : '<p class="w-none">No recording posted yet</p>') + '</div></div>';
  }
  function renderWatch() {
    var c = state.watch, html = '<div class="screen"><h1 class="page-title">Watch list</h1>';
    if (!c) {
      return html + (state.wError
        ? '<section class="calm"><div class="bubble sm">' + icon('circle-alert') + '</div><div><div class="calm-title">' + esc(state.wError) + '</div><button class="btn btn-outline sm" data-watch="1">Try again</button></div></section>'
        : '<p class="fine" id="w-loading">Loading the watch list.</p>') + '</div>';
    }
    if (!c.groups.length) return html + '<section class="calm"><div class="bubble sm">' + icon('circle-play') + '</div><div><div class="calm-title">Nothing on the list yet</div><div class="calm-sub">Meetings and workouts show up here once they\'re on the studio\'s tracker.</div></div></section></div>';
    var g = c.groups.filter(function (x) { return x.key === state.wTab; })[0] || c.groups[0];
    html += '<div class="w-tabs" role="tablist">' + c.groups.map(function (x) {
      return '<button class="w-tab' + (x === g ? ' on' : '') + '" role="tab" aria-selected="' + (x === g) + '" data-w-tab="' + esc(x.key) + '">' + esc(wShort(x.title)) + '</button>';
    }).join('') + '</div>';
    html += '<h2 class="section-label">' + esc(g.title) + '</h2>';
    if (c.canCheck) html += '<div class="co-tally"><b>' + g.done + ' of ' + g.total + ' done</b></div>';
    if (c.people && c.people.length) {
      html += '<div class="co-over"><div class="co-over-title">Who\'s watched</div>' + c.people.map(function (p) {
        var n = p.counts.filter(function (k) { return k.key === g.key; })[0] || { done: 0, total: g.total };
        return '<div class="co-person"><div class="co-person-top"><b>' + esc(p.name) + '</b><span class="co-count' + (n.total && n.done >= n.total ? ' met' : '') + '">' + n.done + ' of ' + n.total + '</span></div></div>';
      }).join('') + '</div>';
    }
    html += '<div class="w-list">' + g.items.map(function (it) { return wItem(c, it); }).join('') + '</div>';
    html += '<p class="fine co-foot">Notes are from LEAD.' + (c.canCheck ? ' LEAD meetings already in your LEAD log are checked for you. Checking a box here does not add hours to your log.' : '') + '</p>';
    return html + '</div>';
  }

  /* ---------- Screen readers: where focus goes ---------- */

  var shownScreen = null, modalOpener = null, CAN_FOCUS = 'button, a[href]';
  function modalOpen() { return !!document.querySelector('.sheet-wrap,.viewer'); }
  function quietFocus(el) { if (el) try { el.focus({ preventScroll: true }); } catch (e) {} }
  /** A new screen starts at its heading, so a screen reader says where you are. */
  function focusHeading() {
    var h = app.querySelector('h1') || app.querySelector('h2');
    if (h) { h.setAttribute('tabindex', '-1'); quietFocus(h); }
  }
  /** Redrawing the same screen puts focus back on the button that was just used. Typing fields are left alone. */
  function focusMark() {
    var a = document.activeElement;
    if (!a || !app.contains(a) || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return null;
    return { i: [].indexOf.call(app.querySelectorAll(CAN_FOCUS), a), tag: a.tagName };
  }
  function focusBack(m) {
    var el = m.i < 0 ? null : app.querySelectorAll(CAN_FOCUS)[m.i];
    if (el && el.tagName === m.tag) quietFocus(el);
  }
  /** While a pop-up is open, the screen behind it is out of reach. Closing it returns to where you were. */
  function modalOn(label) {
    if (!modalOpener) modalOpener = document.activeElement;
    app.inert = true; tabbar.inert = true;
    quietFocus(label);
  }
  function modalOff() {
    if (modalOpen() || !app.inert) return;
    app.inert = false; tabbar.inert = false;
    var o = modalOpener; modalOpener = null;
    // The list may have been redrawn behind the pop-up. Go back to the same person's row.
    if (o && !document.contains(o) && o.hasAttribute('data-dir')) o = [].filter.call(app.querySelectorAll('[data-dir]'), function (b) { return b.textContent === o.textContent; })[0] || null;
    if (o && o !== document.body && document.contains(o)) quietFocus(o); else focusHeading();
  }
  // Safety net: however a pop-up goes away, the screen behind it never stays locked.
  if (window.MutationObserver) new MutationObserver(modalOff).observe(document.body, { childList: true });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var v = document.querySelector('.viewer');
    if (v) { v.remove(); modalOff(); } else if (document.querySelector('.sheet-wrap')) closeSheet();
  });


  /* ---------- Studio Today: the week's schedule ---------- */

  // The schedule comes from the server, which reads the studio's newest schedule file. It opens from Resources.
  // It used to be its own Google page, which would not open on a phone signed in to more than one Google account.
  var ST_PRIV = ['private', 'duet', 'virtual'];
  var stSel = '', stTimer = null, stTicks = 0, stPlaced = '';
  /** Management (Arketa Admin, Manager or Lead Instructor) gets the full team list, open. The server sets this flag from the person's Arketa role; anyone else gets shifts only. */
  function stManager() { return !!(state.me && state.me.manager === true); }
  function stDayTitle(ds) { try { return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(ds + 'T12:00:00Z')); } catch (e) { return ds; } }
  /** One row per person: shifts from the shift calendar, then what they teach from Arketa. Scheduled times only, never presence. */
  function stTeam(day, S, shifts, now, isToday, full) {
    var people = {}, add = function (who, blk) { who = String(who || '').trim(); if (!who) return; (people[who] = people[who] || []).push(blk); };
    shifts.forEach(function (x) { add(x.who, { a: stMin(x.start), b: stMin(x.end), what: x.remote ? 'Remote' : '', kind: x.remote ? 'remote' : 'shift' }); });
    if (full) {
      (day.practice || []).forEach(function (x) { if (x && x.who && x.start && x.end) add(x.who, { a: stMin(x.start), b: stMin(x.end), what: 'Practice (planned)', kind: 'planned' }); });
      S.forEach(function (s) {
        if (!s.instructor) return;
        var what = ({ private: 'Private', duet: 'Duet', virtual: 'Virtual private', meeting: 'Apprentice meeting' })[s.kind] || String(s.name || 'Class');
        add(s.instructor, { a: s.a, b: s.b, what: what + (s.sub ? ' (sub)' : ''), kind: s.kind === 'virtual' ? 'virtual' : 'teach' });
      });
    }
    var rows = Object.keys(people).map(function (who) {
      var bl = people[who].sort(function (x, y) { return x.a - y.a || y.b - x.b; }), out = [], cur = null;   // a shift comes before the sessions inside it
      bl.forEach(function (x) {
        // Back-to-back teaching (10 minutes or less apart) reads as one block; real gaps stay split. Shifts, remote, planned and virtual stay their own blocks.
        if (cur && x.kind === 'teach' && cur.kind === 'teach' && x.a - cur.b <= 10) { cur.b = Math.max(cur.b, x.b); cur.what.push(x.what); return; }
        cur = { a: x.a, b: x.b, what: [x.what], kind: x.kind }; out.push(cur);
      });
      return { who: who, first: out[0].a, blocks: out };
    }).sort(function (x, y) { return x.first - y.first || (x.who < y.who ? -1 : 1); });
    if (!full && !rows.length) return null;
    var box = full ? stEl('details', 'st-team') : stEl('section', 'st-team st-team-compact');
    if (full) box.open = true;
    var h = stEl(full ? 'summary' : 'div', 'st-team-h');
    h.appendChild(stEl('h3', '', full ? (isToday ? 'Today\u2019s Team' : stDayTitle(day.date).split(',')[0] + '\u2019s Team') : 'On shift'));
    if (full) h.appendChild(stEl('span', 'st-team-n', rows.length ? String(rows.length) : ''));
    box.appendChild(h);
    if (full && !rows.length) box.appendChild(stEl('p', 'st-team-none', 'Nobody is scheduled this day.'));
    rows.forEach(function (r) {
      var row = stEl('div', 'st-team-row');
      row.appendChild(stEl('span', 'st-team-who', r.who));
      var bl = stEl('span', 'st-team-bl');
      r.blocks.forEach(function (x) {
        var c = stEl('span', 'st-blk st-blk-' + x.kind + (now >= 0 && x.a <= now && now < x.b ? ' st-blk-now' : now >= 0 && x.b <= now ? ' st-blk-past' : ''));
        c.appendChild(stEl('b', '', stFmt(x.a) + '\u2013' + stFmt(x.b)));
        // A shift is just its times (owner, 2026-12-28). Everything else says what it is.
        if (x.what.join('')) c.appendChild(document.createTextNode(' ' + x.what.join(', ')));
        bl.appendChild(c);
      });
      row.appendChild(bl);
      box.appendChild(row);
    });
    return box;
  }
  function loadToday(quiet) {
    if (!quiet) state.tError = '';
    state.tLoadedAt = Date.now();
    return api('today').then(function (res) {
      var ok = !!(res && res.ok && res.week && Array.isArray(res.week.days));
      if (ok) { state.today = res.week; state.tError = ''; }
      else if (!quiet || !state.today) state.tError = (res && res.message) || 'The schedule didn\'t load. Try again.';
      tRedraw();
      return ok;
    }).catch(function () { if (!quiet || !state.today) state.tError = 'The schedule didn\'t load. Check your connection and try again.'; tRedraw(); return false; });
  }
  function tRedraw() { if (state.view === 'tab' && state.tab === 'home') { var y0 = window.scrollY; render(); window.scrollTo(0, y0); return; } if (state.view !== 'today') return; if (document.getElementById('st-root') && state.today) drawToday(); else { var y = window.scrollY; render(); window.scrollTo(0, y); } }
  function openToday() {
    state.view = 'today'; state.tab = 'studio'; state.flow = null;
    if (location.hash !== '#/today') pushRoute('#/today');
    loadToday(!!state.today);
    render('fade');
    window.scrollTo(0, 0);
    if (!stTimer) stTimer = setInterval(function () {
      if (state.view !== 'today' || document.hidden) return;
      if (++stTicks % 5 === 0) loadToday(true); else tRedraw();
    }, 60000);
  }
  /** "Studio Today" only while today is the day showing; any other day is "Studio Schedule" (owner, 2027-01-01). */
  function stHeading() { return !stSel || stSel === dayKey(new Date()) ? 'Studio Today' : 'Studio Schedule'; }
  function renderToday() {
    var html = '<div class="screen st"><h1 class="page-title" id="st-h1">' + stHeading() + '</h1>';
    if (!state.today) {
      return html + (state.tError
        ? '<section class="calm"><div class="bubble sm">' + icon('circle-alert') + '</div><div><div class="calm-title">' + esc(state.tError) + '</div><button class="btn btn-outline sm" data-today="1">Try again</button></div></section>'
        : '<p class="fine">Loading the schedule...</p>') + '</div>';
    }
    var c = state.contacts.filter(function (x) { return x.primary; })[0] || state.contacts[0];
    return html + '<div id="st-root"></div>' +
      (state.me.apprentice && c && c.phone ? '<p class="st-note">Coming in to practice or film? <a href="sms:' + esc(c.phone) + '" target="_blank" rel="noopener">Text the studio first</a>.</p>' : '') + '</div>';
  }
  function stMin(t) { var p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function stFmt(n) { var h = Math.floor(n / 60), m = n % 60, s = h >= 12 ? 'p' : 'a'; h = h % 12; if (h === 0) h = 12; return h + ':' + (m < 10 ? '0' : '') + m + s; }
  function stNow() {
    try {
      var p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()), h = 0, m = 0;
      p.forEach(function (x) { if (x.type === 'hour') h = Number(x.value); if (x.type === 'minute') m = Number(x.value); });
      return (h % 24) * 60 + m;
    } catch (e) { return -1; }
  }
  function stHoliday(ds) {
    var q = ds.split('-').map(Number), y = q[0], m = q[1], d = q[2];
    var dow = function (yy, mm, dd) { return new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay(); };
    var nth = function (mm, wd, n) { return 1 + (wd - dow(y, mm, 1) + 7) % 7 + (n - 1) * 7; };
    var lastMon = function (mm) { var days = new Date(Date.UTC(y, mm, 0)).getUTCDate(); return days - (dow(y, mm, days) + 6) % 7; };
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, dd = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - dd - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm2 = Math.floor((a + 11 * h + 22 * l) / 451), em = Math.floor((h + l - 7 * mm2 + 114) / 31), ed = (h + l - 7 * mm2 + 114) % 31 + 1;
    var H = { '1-1': 'New Year\'s Day', '6-19': 'Juneteenth', '7-4': 'Independence Day', '11-11': 'Veterans Day', '12-24': 'Christmas Eve', '12-25': 'Christmas Day', '12-31': 'New Year\'s Eve' };
    H['1-' + nth(1, 1, 3)] = 'MLK Day'; H['2-' + nth(2, 1, 3)] = 'Presidents\' Day'; H[em + '-' + ed] = 'Easter';
    H['5-' + lastMon(5)] = 'Memorial Day'; H['9-' + nth(9, 1, 1)] = 'Labor Day'; H['11-' + nth(11, 4, 4)] = 'Thanksgiving';
    return H[m + '-' + d] || '';
  }
  function stKind(k) { return ({ group: 'g', apparatus: 'a', play: 'a', private: 'p', duet: 'd', virtual: 'v', meeting: 'm' })[k] || 'g'; }
  function stEl(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  /** Fills the schedule screen. Built with DOM calls, so nothing from the schedule file is ever read as HTML. */
  // Studio Today freshness. The schedule file is written at these times, in minutes after midnight studio time.
  // Change ST_RUNS whenever the schedule feed's timing changes (see team-server docs/feeds/studio-today.md).
  // Since the switch to the 15-minute Arketa sync (2026-12-21): a file at least every hour, day and night. So the check is hourly:
  // a warning shows once the newest file is about 90 minutes to 2.5 hours old.
  var ST_RUNS = [], ST_GRACE = 60;
  for (var stH = 0; stH < 24; stH++) ST_RUNS.push(stH * 60);
  function etNow(d) {
    var o = {};
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hour12: false })
      .formatToParts(d).forEach(function (p) { if (p.type !== 'literal') o[p.type] = Number(p.value); });
    o.hour = o.hour % 24;
    return o;
  }
  /** True when the newest schedule is older than the last run that should have landed by now. Unreadable stamps never warn. */
  function stStale(updated, now) {
    var m = String(updated || '').match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})\s*([ap])/i);
    if (!m) return false;
    var n = etNow(now || new Date()), mo = Number(m[1]), y = mo > n.month + 1 ? n.year - 1 : n.year;
    var h = Number(m[3]) % 12 + (m[5].toLowerCase() === 'p' ? 12 : 0);
    var file = Date.UTC(y, mo - 1, Number(m[2]), h, Number(m[4])) / 60000;
    var nowM = Date.UTC(n.year, n.month - 1, n.day, n.hour, n.minute) / 60000, midnight = Date.UTC(n.year, n.month - 1, n.day) / 60000, due = 0;
    for (var back = 0; back < 2 && !due; back++) {
      for (var i = ST_RUNS.length - 1; i >= 0; i--) { var t = midnight - back * 1440 + ST_RUNS[i]; if (t + ST_GRACE <= nowM) { due = t; break; } }
    }
    return due > 0 && file < due - 30;
  }
  function drawToday() {
    var root = document.getElementById('st-root'), week = state.today;
    if (!root || !week) return;
    var days = week.days || [], today = dayKey(new Date());
    var i = -1;
    days.forEach(function (d, j) { if (d.date === stSel) i = j; });
    if (i < 0) days.forEach(function (d, j) { if (d.date === today) i = j; });
    if (i < 0) i = 0;
    var oldBox = root.querySelector('.st-scroll'), keepTop = oldBox ? oldBox.scrollTop : -1;
    root.textContent = '';
    if (!days.length) { root.appendChild(stEl('p', 'st-none', 'No schedule yet. Try again in a few minutes.')); return; }
    var day = days[i];
    stSel = day.date;
    var h1 = document.getElementById('st-h1'), name = stHeading();
    if (h1 && h1.textContent !== name) h1.textContent = name;
    if (week.updated) {
      var u = String(week.updated).replace(/(\d)([ap])$/, '$1$2m'), td = days.filter(function (d) { return d.date === today; })[0];
      root.appendChild(stEl('p', 'st-upd', 'Updated ' + (td && u.indexOf(td.label + ' ') === 0 ? u.slice(td.label.length + 1) : u)));
      if (stStale(week.updated)) root.appendChild(stEl('p', 'st-stale', 'This schedule may be out of date. Check Arketa for recent changes.'));
    }
    var tabs = stEl('div', 'st-tabs');
    days.forEach(function (d, j) {
      var b = stEl('button', 'st-tab'), parts = String(d.label).split(' '), hol = stHoliday(d.date);
      b.type = 'button';
      b.appendChild(stEl('span', 'st-d', parts[0]));
      b.appendChild(stEl('span', 'st-n', (parts[1] || '').split('/')[1] || ''));
      b.setAttribute('aria-label', d.label + (hol ? ', ' + hol : ''));
      b.setAttribute('aria-pressed', j === i ? 'true' : 'false');
      b.addEventListener('click', function () { stSel = d.date; drawToday(); var on = root.querySelector('.st-tab[aria-pressed="true"]'); if (on) on.focus(); });
      tabs.appendChild(b);
    });
    root.appendChild(tabs);
    var head = stEl('h2', 'st-day', stDayTitle(day.date)), hol = stHoliday(day.date);
    if (hol) head.appendChild(stEl('span', 'st-hol', hol));
    root.appendChild(head);

    var S = (day.sessions || []).map(function (s, n) { var o = {}; for (var k in s) o[k] = s[k]; o.id = n; o.a = stMin(s.start); o.b = o.a + s.dur; return o; });
    var shifts = (day.shifts || []).filter(function (x) { return x && x.who && x.start && x.end; });
    if (!S.length) {
      var t0 = stTeam(day, S, shifts, day.date === today ? stNow() : -1, day.date === today, stManager());
      if (t0) root.appendChild(t0);
      root.appendChild(stEl('p', 'st-none', 'No classes or privates booked this day.'));
      return;
    }
    var isPriv = function (s) { return ST_PRIV.indexOf(s.kind) !== -1; };
    // Rooms come only from Arketa's room assignment (the server turns the room id into group or private). A virtual session
    // with no room uses neither studio. A session in the studio with no known room is listed as a warning, and neither studio
    // is shown as free while it runs. Blocks run to their real end time.
    S.forEach(function (s) { s.col = s.room === 'group' ? 'g' : s.room === 'private' ? 'p' : ''; s.x = s.b; });
    var offSite = S.filter(function (s) { return !s.col && s.kind === 'virtual'; });
    var unknown = S.filter(function (s) { return !s.col && s.kind !== 'virtual'; });
    var onGrid = S.filter(function (s) { return !!s.col || s.kind !== 'virtual'; });
    var now = day.date === today ? stNow() : -1;
    var meets = S.filter(function (s) { return s.kind === 'meeting'; }).length;
    var classes = S.filter(function (s) { return !isPriv(s) && s.kind !== 'meeting'; }).length;
    var privs = S.filter(isPriv).length;
    var last = S.reduce(function (m, s) { return s.b > m.b ? s : m; }, S[0]);
    root.appendChild(stEl('p', 'st-sum', [classes ? classes + (classes === 1 ? ' class' : ' classes') : '', privs ? privs + (privs === 1 ? ' private' : ' privates') : '',
      meets ? (meets === 1 ? 'apprentice meeting' : meets + ' apprentice meetings') : ''].filter(Boolean).join(', ') + '. ' +
      (last.kind === 'meeting' ? 'Apprentice meeting' : 'Last ' + (isPriv(last) ? 'private' : 'class')) + (now >= last.b ? ' ended at ' : ' ends at ') + stFmt(last.b) + 'm'));
    var team = stTeam(day, S, shifts, now, day.date === today, stManager());
    if (team) root.appendChild(team);
    var when = function (s) { return stFmt(s.a) + '\u2013' + stFmt(s.b) + ' ' + (isPriv(s) ? (s.kind === 'duet' ? 'Duet' : s.kind === 'virtual' ? 'Virtual private' : 'Private') : String(s.name || '')) + (s.instructor ? ', ' + s.instructor : ''); };
    if (unknown.length) {
      var warn = stEl('div', 'st-roomwarn');
      warn.appendChild(stEl('p', 'st-roomwarn-h', 'Room not set in Arketa'));
      unknown.forEach(function (s) { warn.appendChild(stEl('p', 'st-roomwarn-i', when(s))); });
      warn.appendChild(stEl('p', 'st-roomwarn-f', 'Neither studio is shown as free then.'));
      root.appendChild(warn);
    }
    if (!onGrid.length) {
      root.appendChild(stEl('p', 'st-offsite', 'Virtual, no studio used: ' + offSite.map(when).join('; ')));
      return;
    }

    var pts = [];
    onGrid.forEach(function (s) { [s.a, s.x].forEach(function (v) { if (pts.indexOf(v) === -1) pts.push(v); }); });
    pts.sort(function (x, y) { return x - y; });
    var end = pts[pts.length - 1], slices = [{ label: 'until ' + stFmt(pts[0]), a: 0, b: pts[0] }];
    for (var n = 0; n < pts.length - 1; n++) slices.push({ label: stFmt(pts[n]), a: pts[n], b: pts[n + 1] });
    slices.push({ label: stFmt(end) + ' on', a: end, b: 1440 });
    slices.forEach(function (sl) { sl.act = onGrid.filter(function (s) { return s.a <= sl.a && sl.a < s.x; }); });

    var span = 6, grid = stEl('div', 'st-grid');
    var place = function (node, col, span, row, rows) { node.style.gridColumn = col + ' / span ' + span; node.style.gridRow = row + ' / span ' + rows; grid.appendChild(node); };
    var cols = [['g', 2, 'Group studio'], ['p', 2 + span, 'Private studio']];
    place(stEl('div', 'st-head'), 1, 1, 1, 1);
    cols.forEach(function (c) { place(stEl('div', 'st-head', c[2]), c[1], span, 1, 1); });
    slices.forEach(function (sl, n) {
      var t = stEl('div', 'st-tm'), cur = now >= 0 && sl.a <= now && now < sl.b, open = sl.a === 0 || sl.b === 1440;
      var starts = onGrid.some(function (s) { return s.a === sl.a; }), ends = !starts && sl.a > 0 && onGrid.some(function (s) { return s.b === sl.a; });
      if (ends && !cur) t.classList.add('st-tm-end');
      t.appendChild(stEl('span', '', cur && (open || !starts) ? stFmt(now) : (sl.a === 0 || starts || ends ? sl.label : '')));
      if (now >= 0 && sl.b <= now) t.classList.add('st-past');
      if (cur) { t.classList.add('st-now'); t.appendChild(stEl('span', 'st-pill', 'Now')); var nl = stEl('div', 'st-nowline'); nl.appendChild(stEl('i')); place(nl, 1, 13, n + 2, 1); }
      place(t, 1, 1, n + 2, 1);
    });
    cols.forEach(function (rc) {
      var room = rc[0], col0 = rc[1];
      var R = S.filter(function (s) { return s.col === room; }).sort(function (x, y) { return x.a - y.a; }), laneEnd = [];
      R.forEach(function (s) {
        var l = -1;
        laneEnd.forEach(function (e, n) { if (l < 0 && e <= s.a) l = n; });
        if (l < 0) { l = laneEnd.length; laneEnd.push(0); }
        laneEnd[l] = s.x; s.lane = l;
      });
      var lanes = Math.min(3, Math.max(1, laneEnd.length)), w = span / lanes;
      R.forEach(function (s) {
        var first = -1;
        slices.forEach(function (sl, n) { if (first < 0 && sl.a === s.a) first = n; });
        var rows = slices.filter(function (sl) { return s.a <= sl.a && sl.a < s.x; }).length;
        var alone = !R.some(function (o) { return o !== s && o.a < s.x && s.a < o.x; });
        var c = stEl('div', 'st-cell st-' + stKind(s.kind));
        c.appendChild(stEl('p', 'st-t1', String(s.name || '') + (s.kind === 'virtual' && !/virtual/i.test(String(s.name || '')) ? ' (virtual)' : '')));
        var sub = s.instructor || 'No instructor';
        if (isPriv(s)) { if (s.client && !(state.me.apprentice && state.me.role !== 'admin')) sub += ' with ' + s.client; }
        else if (s.cap) sub += ', ' + s.booked + '/' + s.cap + (s.wait ? ' +' + s.wait : '');
        c.appendChild(stEl('p', 'st-t2', sub));
        if (!isPriv(s) && s.cap && s.booked === 0) c.appendChild(stEl('span', 'st-zero', '0 booked'));
        if (now >= 0 && s.b <= now) c.classList.add('st-past');
        c.setAttribute('aria-label', stFmt(s.a) + ' to ' + stFmt(s.b) + ', ' + c.textContent);
        if (alone) place(c, col0, span, first + 2, rows); else place(c, col0 + Math.min(s.lane, lanes - 1) * w, w, first + 2, rows);
      });
      // Each stretch with nothing in this room is Free, unless a session with no known room is running: then it says so.
      var roomState = function (sl) { return sl.act.some(function (s) { return s.col === room; }) ? 'busy' : sl.act.some(function (s) { return !s.col; }) ? 'unk' : 'free'; };
      var n = 0;
      while (n < slices.length) {
        var st = roomState(slices[n]);
        if (st === 'busy') { n++; continue; }
        var j = n;
        while (j + 1 < slices.length && roomState(slices[j + 1]) === st) j++;
        var a0 = slices[n].a, b = slices[j].b, cell;
        if (st === 'unk') cell = stEl('div', 'st-cell st-free st-unk', 'Room not set ' + stFmt(a0) + ' to ' + stFmt(b));
        else {
          // Short turnovers (15 minutes or less between sessions) stay blank rather than claiming the room is free.
          if (a0 > 0 && b < 1440 && b - a0 <= 15) { n = j + 1; continue; }
          cell = stEl('div', 'st-cell st-free', a0 === 0 ? (b >= 1440 ? 'Free all day' : 'Free until ' + stFmt(b)) : b >= 1440 ? 'Free from ' + stFmt(a0) : 'Free ' + stFmt(a0) + ' to ' + stFmt(b));
        }
        if (now >= 0 && b <= now) cell.classList.add('st-past');
        place(cell, col0, span, n + 2, j - n + 1);
        n = j + 1;
      }
    });
    var box = stEl('div', 'st-scroll'), back = stEl('button', 'st-back', 'Back to now');
    box.appendChild(grid);
    root.appendChild(box);
    if (offSite.length) root.appendChild(stEl('p', 'st-offsite', 'Virtual, no studio used: ' + offSite.map(when).join('; ')));
    if (now >= 0) {
      back.type = 'button'; back.hidden = true;
      var nowEl = grid.querySelector('.st-nowline');
      var toNow = function (smooth) { if (!nowEl) return; var top = Math.max(0, nowEl.offsetTop - 70); if (smooth && box.scrollTo) box.scrollTo({ top: top, behavior: 'smooth' }); else box.scrollTop = top; };
      var check = function () { if (!nowEl) return; var y = nowEl.offsetTop - box.scrollTop; back.hidden = y > 40 && y < box.clientHeight - 20; };
      back.addEventListener('click', function () { toNow(true); });
      box.addEventListener('scroll', check, { passive: true });
      root.appendChild(back);
      if (keepTop >= 0 && stPlaced === day.date) box.scrollTop = keepTop; else { toNow(false); stPlaced = day.date; }
      check();
    }
  }

  /* ---------- Rendering and navigation ---------- */

  function render(anim) {
    var html;
    if (state.view === 'post') {
      var p = byId(state.postId);
      if (!p) { state.view = 'tab'; return render(); }
      html = renderPost(p);
    } else if (state.view === 'compose' && state.draft) {
      html = renderCompose();
    } else if (state.view === 'readers') {
      html = renderReaders();
    } else if (state.view === 'bell') {
      html = renderBell();
    } else if (state.view === 'done') {
      html = renderDone();
    } else if (state.view === 'coteach') {
      html = renderCoteach();
    } else if (state.view === 'progress') {
      html = renderProgress();
    } else if (state.view === 'watch') {
      html = renderWatch();
    } else if (state.view === 'dirsetup') {
      html = renderDirSetup();
    } else if (state.view === 'today') {
      html = renderToday();
    } else {
      html = state.tab === 'home' ? renderHome() : state.tab === 'bulletins' ? renderBulletins() : state.tab === 'team' ? renderTeam() : state.tab === 'resources' ? renderResources() : state.tab === 'contact' ? renderContact() : renderSoon();
      if (state.canPost && state.tab === 'bulletins') {
        html += '<button class="fab" data-compose="new">' + icon('plus') + 'New post</button>';
      }
    }
    var key = state.view + '|' + (state.view === 'tab' ? state.tab : '') + '|' + (state.view === 'post' ? state.postId : '');
    var mark = key === shownScreen ? focusMark() : null;
    app.innerHTML = html;
    if (state.view === 'today') drawToday();
    fitStudioBar();
    if (key === shownScreen) { if (mark) focusBack(mark); }
    else if (shownScreen !== null && !modalOpen()) focusHeading();
    shownScreen = key;
    // A soft white veil fades away over the new screen. The text itself never animates,
    // so it cannot shift or change size as it settles.
    if (anim) { veil.classList.remove('go'); void veil.offsetWidth; veil.classList.add('go'); }
    var held = document.querySelector('#markread[data-hold]');
    if (held) setTimeout(function () { held.disabled = false; held.classList.remove('holding'); }, 3000);
    tabbar.hidden = state.view === 'compose' || state.view === 'dirsetup';
    if (state.view === 'post') { loadPhoto(state.postId); if (cmHas(byId(state.postId))) { cmGrow(document.getElementById('cm-note')); cmLoad(state.postId); } }
    if (!tabbar.hidden) renderTabbar();
    iconCount();
  }
  /** The unread number on the app's icon, where the phone shows one. An iPhone only does once notifications are allowed. */
  function iconCount() {
    var q = unreadQueue();
    iconBadge(q.length + bell.items.filter(function (x) { return x.fresh && !q.some(function (p) { return p.id === x.post; }); }).length);
  }
  var badgeShown = -1;
  function iconBadge(n) {
    if (n === badgeShown || !navigator.setAppBadge) return;
    badgeShown = n;
    try { (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () {}); } catch (e) {}
  }

  function renderTabbar() {
    var tabs = [['home', 'Home']];
    if (todayRes()) tabs.push(['studio', 'Studio']);
    tabs.push(['bulletins', 'Bulletins'], ['resources', 'Resources'], ['contact', 'Contact']);
    var n = unreadQueue().length;
    tabbar.innerHTML = '<div class="tabbar-in">' + tabs.map(function (t) {
      var on = state.tab === t[0];
      var badge = t[0] === 'bulletins' && n > 0 ? '<span class="count" aria-label="' + n + ' to read">' + n + '</span>' : '';
      return '<button class="tab' + (on ? ' on' : '') + '" data-tab="' + t[0] + '"' + (on ? ' aria-current="page"' : '') + (badge ? ' aria-label="' + t[1] + ', ' + n + ' to read"' : '') + '>' +
        '<span class="ic-wrap">' + icon(TAB_ICONS[t[0]]) + badge + '</span><span>' + t[1] + '</span></button>';
    }).join('') + '</div>';
  }

  /** The address keeps ?k= so a saved shortcut always works. Screens live after the #. */
  function depth() { return (history.state && history.state.d) || 0; }
  function pushRoute(hash) {
    try { history.pushState({ vwp: 1, d: depth() + 1 }, '', location.pathname + location.search + hash); } catch (e) {}
  }
  function replaceRoute(hash) {
    try { history.replaceState({ vwp: 1, d: depth() }, '', location.pathname + location.search + hash); } catch (e) {}
  }

  function goTab(tab, push) {
    if (tab === 'studio') return openToday();
    state.view = 'tab'; state.tab = tab; state.flow = null;
    if (tab === 'team') { state.team = null; state.setTab = 'me'; }
    if (tab === 'contact') loadDir();
    if (push !== false) pushRoute('#/' + tab); else replaceRoute('#/' + tab);
    render('fade');
    window.scrollTo(0, 0);
  }

  function openPost(id, opts) {
    opts = opts || {};
    var p = byId(id);
    if (!p) { toast('That post is no longer available.'); return; }
    if (isUnread(p) && !opts.keepFlow) {
      state.flow = { total: unreadQueue().length, done: 0, justRead: [] };
    } else if (!isUnread(p)) {
      state.flow = opts.keepFlow ? state.flow : null;
    }
    state.view = 'post'; state.postId = id; rcOpen = '';
    if (state.cm) state.cm.at = 0;   // opening a bulletin always asks for the newest comments
    // Longer posts get a short pause before the button turns on, so it can't be tapped by reflex.
    state.holdFor = isUnread(p) && p.body.length > 280 ? id : '';
    if (opts.replace) replaceRoute('#/post/' + id); else pushRoute('#/post/' + id);
    render(opts.anim || 'slide');
    window.scrollTo(0, 0);
    api('viewPost', { postId: id }).catch(function () {});
    alertDone(id);
    if (!lsGet('vwp.swipetip') && 'ontouchstart' in window) { lsSet('vwp.swipetip', '1'); setTimeout(function () { if (state.view === 'post') toast('Tip: swipe sideways to go back'); }, 900); }
  }

  function showDone() {
    state.view = 'done'; state.tab = 'home';
    toastEl.classList.remove('show'); // this screen already says it
    setTimeout(celebrate, 120);
    replaceRoute('#/home');
    render('fade');
    window.scrollTo(0, 0);
  }

  var marking = false;
  /** A post only counts as read once the server has saved it. Nothing moves on until then. */
  function markRead() {
    var p = byId(state.postId);
    if (!p || marking || !isUnread(p)) return;
    marking = true;
    var btn = document.getElementById('markread');
    var note = document.getElementById('readnote');
    var noteWas = note ? note.textContent : '';
    if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
    if (note) { note.className = 'readbar-note'; note.removeAttribute('role'); note.textContent = 'Saving\u2026'; }
    var onPost = function () { return state.view === 'post' && state.postId === p.id; };
    api('markRead', { postId: p.id }, 15000).then(function (res) {
      if (!res || !res.ok) { var e = new Error('not saved'); e.message2 = res && res.message; throw e; }
      marking = false;
      p.readAt = res.readAt || new Date().toISOString();
      var f = state.flow || (state.flow = { total: 1, done: 0, justRead: [] });
      f.justRead.push(p.id);
      f.done += 1;
      lsSet('vwp.readnote', '1');
      saveLocalSnapshot();
      toast('Marked as read');
      // If they left the post while it was saving, just keep what they are looking at up to date.
      if (!onPost()) { if (state.view === 'tab') render(); return; }
      var next = unreadQueue()[0];
      if (next) openPost(next.id, { keepFlow: true, replace: true, anim: 'slide' });
      else showDone();
    }).catch(function (err) {
      marking = false;
      var msg = (err && err.message2) || 'That didn\'t save, so it isn\'t marked as read yet. Check your connection and tap again.';
      if (!onPost()) { toast(msg); return; }
      var b = document.getElementById('markread'), n = document.getElementById('readnote');
      if (b) { b.disabled = false; b.removeAttribute('aria-busy'); }
      if (n) { n.className = 'readbar-note err'; n.setAttribute('role', 'alert'); n.textContent = msg; }
      else toast(msg);
    });
  }

  function saveLocalSnapshot() {
    saveCache({ ok: true, me: state.me, settings: state.settings, categories: state.categories,
      canPost: state.canPost, people: state.people, defaultCategory: state.defaultCategory, resources: state.resources, contacts: state.contacts, bell: bell,
      posts: state.posts.map(function (p) { var c = Object.assign({}, p); delete c._pending; return c; }) });
  }


  /* ---------- Photos ---------- */

  function loadPhoto(id) {
    var p = byId(id), box = app.querySelector('.photo[data-photo]');
    if (!p || !p.photo || !box) return;
    function show(src) {
      var now = app.querySelector('.photo[data-photo="' + id + '"]');
      if (now) now.innerHTML = '<img src="' + src + '" alt="Photo for this post">';
    }
    if (state.photos[id]) return show(state.photos[id]);
    api('getPhoto', { postId: id }).then(function (res) {
      if (!res || !res.ok) throw new Error('no photo');
      state.photos[id] = res.data;
      show(res.data);
    }).catch(function () {
      var now = app.querySelector('.photo[data-photo="' + id + '"]');
      if (now) now.innerHTML = '<span class="photo-fail">' + icon('refresh-cw') + 'Photo didn\'t load. Tap to try again.</span>';
    });
  }

  function showPhotoFull(src) {
    var v = document.createElement('div');
    v.className = 'viewer'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Photo');
    v.innerHTML = '<img src="' + src + '" alt="Photo for this post"><div class="viewer-bar"><button class="viewer-close" aria-label="Close photo">' + icon('x') + 'Close</button></div>';
    v.addEventListener('click', function (e) { if (e.target.tagName !== 'IMG') { v.remove(); modalOff(); } });
    document.body.appendChild(v);
    modalOn(v.querySelector('button'));
  }

  /** Shrinks a chosen photo in the browser so posts stay quick to load. */
  function shrinkPhoto(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var tries = [[1100, 0.7], [960, 0.62], [800, 0.55], [640, 0.5]], out = null;
          for (var i = 0; i < tries.length; i++) {
            var scale = Math.min(1, tries[i][0] / Math.max(img.naturalWidth, img.naturalHeight));
            var w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
            var c = document.createElement('canvas'); c.width = w; c.height = h;
            var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
            out = { data: c.toDataURL('image/jpeg', tries[i][1]), w: w, h: h };
            if (out.data.length < 240000) break;
          }
          var side = Math.min(img.naturalWidth, img.naturalHeight), tc = document.createElement('canvas');
          tc.width = tc.height = 200;
          tc.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 200, 200);
          out.thumb = tc.toDataURL('image/jpeg', 0.55);
          URL.revokeObjectURL(url);
          resolve(out);
        } catch (err) { reject(err); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
      img.src = url;
    });
  }

  /* ---------- Replies to a bulletin ---------- */

  // On posts where the poster has comments on. Everyone who can see the post sees them. Replies sent before comments (v78)
  // were private and stay that way: the server only sends those to the sender, the poster and managers, marked `only`.
  var RP_MAX = 6, RP_VIDEO_MAX = 100 * 1024 * 1024, CM_FRESH = 15000, rpDraft = {}, rpBlobs = {}, rpSeq = 0, cmGoal = '', cmAsked = '';
  function rpFor(id) { return rpDraft[id] || (rpDraft[id] = { note: '', to: null, files: [], line: '', error: '' }); }
  /** A post that asks for something to share says so, in one quiet line. There is no box to tick (owner, 2026-12-21). */
  function rpShares(p) { return /\binstagram\b|\bsocial( media|s)?\b/i.test(p.title + '\n' + p.body); }
  function cmHas(p) { return !p.status && !!(p.ask || p.comments); }
  function cmOn(id) { return state.view === 'post' && state.postId === id; }
  /** What is on screen: the comments from the server, less any being removed, plus this phone's own that are still on their way. */
  function cmList() {
    var c = state.cm; if (!c) return [];
    var list = c.list || [];
    Object.keys(cmHide).forEach(function (rid) { list = cmWithout(list, rid); });
    return list.concat(ob.list.filter(function (it) { return it.postId === c.postId && !list.some(function (x) { return x.key === it.key; }); }).map(function (it) { return obShow(it, list); }));
  }
  /** A removed comment keeps an empty place while it has answers, and that place goes with the last one. */
  function cmWithout(list, rid) {
    var kids = list.some(function (y) { return y.parent === rid; });
    list = list.map(function (y) { return y.id === rid && kids ? { id: rid, gone: true, at: y.at, note: '', files: [], reactions: [] } : y; }).filter(function (y) { return y.id !== rid || kids; });
    return list.filter(function (y) { return !y.gone || list.some(function (z) { return z.parent === y.id; }); });
  }

  /** The comments under a bulletin. The list and the box are drawn apart, so new comments never disturb what someone is typing. */
  function commentsPart(p) {
    if (!cmHas(p)) return '';
    return '<section class="cms" aria-label="Comments"><h2 class="sr-only" id="cm-h">' + cmHead(p) + '</h2>' + (p.ask && p.replyBy ? '<p class="rp-by">Reply by ' + esc(fmt(p.replyBy, { weekday: 'long', month: 'short', day: 'numeric' })) + '</p>' : '') + '<div id="cm-list">' + cmListHtml(p) + '</div>' + (p.ask && !cmPinned(p) ? cmForm(p) : '') + '</section>';
  }
  function cmCount(p) { return state.cm && state.cm.postId === p.id && state.cm.list ? cmList().filter(function (x) { return !x.gone; }).length : p.comments || 0; }
  function cmHead(p) { var n = cmCount(p); return n ? n + (n === 1 ? ' comment' : ' comments') : 'Comments'; }
  function cmDraw(id) {
    if (!cmOn(id)) return;
    var p = byId(id), box = document.getElementById('cm-list'), h = document.getElementById('cm-h'); if (!p || !box) return;
    var m = box.contains(document.activeElement) ? focusMark() : null;
    box.innerHTML = cmListHtml(p); if (h) h.textContent = cmHead(p); heartDraw(p);
    var me = document.getElementById('cm-me'); if (me) me.innerHTML = cmMe();
    if (m) focusBack(m);
  }
  function cmLoad(id, again) {
    var c = state.cm;
    if (!c || c.postId !== id) c = state.cm = { postId: id, list: null, people: [], error: '', at: 0 };
    else if (!again && (c.busy || Date.now() - c.at < CM_FRESH)) return;
    c.busy = true; c.error = '';
    var turn = c.turn = (c.turn || 0) + 1;
    api('replies', { postId: id, thread: true }, 45000).then(function (res) {
      // Something was posted, removed or given while this was on its way: what is on screen is newer.
      if (c.turn !== turn) return;
      if (res && res.ok) { c.list = res.comments || []; c.people = res.people || []; c.canTag = res.canTag || []; c.all = res.all || 0; c.at = Date.now(); var p = byId(id); if (p) p.comments = c.list.filter(function (x) { return !x.gone; }).length; if (cmOn(id)) bellRead(id); }
      else c.error = (res && res.message) || 'The comments didn\'t load.';
    }).catch(function () { c.error = 'The comments didn\'t load. Check your connection.'; }).then(function () { if (c.turn === turn) c.busy = false; if (state.cm === c) { cmDraw(id); cmReach(id); } });
  }
  /** Stops a list that is still loading from replacing a change made since. */
  function cmTouch() { if (state.cm) { state.cm.turn = (state.cm.turn || 0) + 1; state.cm.busy = false; } }

  function cmWhen(at) {
    var m = Math.floor((Date.now() - new Date(at).getTime()) / 60000), d = asDate(at);
    if (m < 1) return 'Just now';
    if (m < 60) return m + ' min';
    if (dayKey(d) === dayKey(new Date())) return Math.floor(m / 60) + ' hr';
    if (dayKey(d) === dayKey(new Date(Date.now() - 86400000))) return 'Yesterday';
    return fmt(at, { month: 'short', day: 'numeric' });
  }
  function cmWho(x) { return x.who || ((state.cm || {}).people || [])[x.by] || { name: 'Someone' }; }
  function cmListHtml(p) {
    var c = state.cm;
    var list = c && c.postId === p.id ? cmList() : [];
    if (!list.length && (!c || c.postId !== p.id || (!c.list && !c.error))) return p.comments ? '<div class="sk cm-sk"></div>' : '';
    if (!list.length && !c.list) return '<div class="cm-none">' + esc(c.error) + ' <button class="cm-act" data-cm-reload="1">Try again</button></div>';
    if (!list.length) return p.ask ? '<p class="cm-none">Be the first to comment.</p>' : '';
    var kids = {}; list.forEach(function (x) { if (x.parent) (kids[x.parent] = kids[x.parent] || []).push(x); });
    return list.filter(function (x) { return !x.parent; }).map(function (x) {
      var under = kids[x.id] || [];
      return '<div class="cm-thread">' + cmOne(p, x) + (under.length ? '<div class="cm-kids">' + under.map(function (y) { return cmOne(p, y); }).join('') + '</div>' : '') + '</div>';
    }).join('');
  }
  function cmOne(p, x) {
    if (x.gone) return '<p class="cm-gone">This comment was removed.</p>';
    var who = cmWho(x), open = rcOpen === x.id;
    return '<article class="cm" data-cm="' + esc(x.id) + '"' + (x.mine ? '' : ' data-rc-tap="' + esc(x.id) + '"') + '>' + portrait(who, 'sm') + '<div class="cm-main">' +
      '<p class="cm-note"><b>' + (x.mine ? 'You' : esc(who.name)) + '</b> ' + (x.note && x.to ? '<span class="cm-to">To ' + esc(x.to) + '</span> ' : '') + (x.note ? cmWords(x) : '') + '</p>' +
      (x.files.length ? '<div class="rp-grid' + (x.files.length === 1 ? ' one' : '') + '">' + x.files.map(function (f, i) {
        var video = /^video/.test(f.mime);
        return '<button class="rp-tile" data-rp-view="' + esc(f.id) + '" aria-label="Open ' + (video ? 'video ' : 'photo ') + (i + 1) + ' from ' + esc(x.mine ? 'you' : who.name) + '">' + (f.thumb ? '<img src="' + esc(f.thumb) + '" alt="">' : '') + (video ? '<span class="rp-play">' + icon('circle-play') + '</span>' : '') + '</button>';
      }).join('') + '</div>' : '') +
      (x.pend === 'failed' ? '<p class="rp-error cm-fail" role="alert"><b>Not posted.</b> ' + esc(x.say) + '</p><div class="cm-acts"><button class="cm-act" data-ob-again="' + esc(x.pkey) + '">Try again</button><button class="cm-act quiet" data-ob-drop="' + esc(x.pkey) + '">Delete</button></div>' :
      x.pend ? '<div class="cm-acts cm-wait"><span class="cm-ago">' + esc(x.line || 'Posting\u2026') + '</span></div>' :
      '<div class="cm-acts"><span class="cm-ago">' + esc(cmWhen(x.at)) + '</span>' + (x.only ? '<span class="cm-ago cm-only">Private reply</span>' : '') +
        (p.ask && !x.only ? '<button class="cm-act" data-cm-answer="' + esc(x.id) + '" aria-label="Reply to ' + esc(x.mine ? 'your comment' : who.name) + '">Reply</button>' : '') +
        rcCount(x, open) +
        (x.can ? '<button class="cm-more" data-rp-remove="' + esc(x.id) + '" aria-label="Remove ' + (x.mine ? 'your comment' : 'the comment from ' + esc(who.name)) + '">' + icon('ellipsis') + '</button>' : '') + '</div>' +
      (open ? rcNames(x) : '')) + '</div>' + (x.pend ? '' : rcHeart(x, who)) + (open && !x.mine ? rcTray(x) : '') + '</article>';
  }
  /** The words of a comment, with the tags the server found in it standing out. */
  function cmWords(x) {
    if (!x.tags || !x.tags.length) return esc(x.note);
    var any = x.tags.slice().sort(function (a, b) { return b.length - a.length; }).map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|');
    var re = new RegExp('(^|[^\\w@.\\u00c0-\\u024f])(@(?:' + any + '))(?![\\w\\u00c0-\\u024f])', 'gi'), out = '', at = 0, m;
    while ((m = re.exec(x.note))) { out += esc(x.note.slice(at, m.index) + m[1]) + '<b class="cm-tag">' + esc(m[2]) + '</b>'; at = m.index + m[0].length; }
    return out + esc(x.note.slice(at));
  }
  function cmSelf() { var mine = ((state.cm || {}).list || []).filter(function (x) { return x.mine; })[0]; return mine ? cmWho(mine) : { name: state.me.name, photo: '' }; }
  function cmMe() { return portrait(cmSelf(), 'sm'); }

  /** One box at the end of the comments. The words typed in it are never redrawn, only what is around them. */
  function cmForm(p) {
    var d = rpFor(p.id);
    return '<div class="cm-form' + (cmFull(d) ? ' has' : '') + '" id="cm-form">' +
      '<div id="cm-to">' + cmToHtml(d) + '</div>' +
      '<div class="cm-bar"><span id="cm-me">' + cmMe() + '</span><div class="cm-pill"><div id="cm-who"></div>' +
      '<label class="rp-hid" for="cm-note">Your comment</label><textarea class="cm-text" id="cm-note" rows="1" maxlength="1000" autocomplete="off" aria-autocomplete="list" aria-controls="cm-who" placeholder="' + cmHint(d) + '">' + esc(d.note) + '</textarea>' +
      '<button class="cm-pic" id="cm-pic" data-rp-add="1" aria-label="Add photos or videos"' + (d.files.length >= RP_MAX ? ' disabled' : '') + '>' + icon('camera') + '</button>' +
      '<button class="cm-go" id="cm-post" data-rp-send="1" aria-label="Post comment"' + (cmFull(d) ? '' : ' hidden') + '><span>' + icon('arrow-up') + '</span></button></div></div>' +
      '<div id="cm-files">' + cmFilesHtml(d) + '</div><input type="file" id="rp-input" accept="image/*,video/*" multiple hidden>' +
      '<p class="rp-error" id="rp-error" role="alert">' + esc(d.error) + '</p><p class="rp-line" id="rp-line" role="status">' + esc(d.line) + '</p>' +
      '<p class="rp-quiet">Visible to everyone who sees this bulletin.' + (rpShares(p) ? '<br>Photos may be shared on Instagram.' : '') + '</p></div>';
  }
  function cmFull(d) { return !!(d.note.trim() || d.files.length); }
  function cmHint(d) { return d.to ? 'Reply to ' + esc(d.to.name) : 'Add a comment'; }
  /** The send button and the line about who sees it wait until there is something to post. */
  function cmReady(d) { var b = document.getElementById('cm-post'); if (b) { b.hidden = !cmFull(d); document.getElementById('cm-form').classList.toggle('has', cmFull(d)); } }

  /* Tagging. Typing @ offers the people who can see this bulletin. The server reads the tags from the words itself. */
  var tgAt = -1, tgOn = 0, tgNow = [];
  function tgFind(box) {
    var c = state.cm, m = /(^|[^\w@.])@([^\s@]{0,24})$/.exec(box.value.slice(0, box.selectionStart));
    if (!m || !c || !c.canTag || box.selectionStart !== box.selectionEnd) return [];
    var q = m[2].toLowerCase(); tgAt = box.selectionStart - m[2].length - 1;
    var list = c.canTag.filter(function (t) { return t.name.toLowerCase().split(/\s+/).some(function (w) { return w.indexOf(q) === 0; }); });
    return (c.all && ('all'.indexOf(q) === 0 || 'everyone'.indexOf(q) === 0) ? [{ tag: 'all', name: 'Everyone', all: c.all }] : []).concat(list);
  }
  function tgDraw(list) {
    var box = document.getElementById('cm-who'), note = document.getElementById('cm-note'); if (!box) return;
    tgNow = list; tgOn = Math.min(tgOn, Math.max(0, list.length - 1));
    box.innerHTML = !list.length ? '' : '<div class="tg" role="listbox" aria-label="People to tag">' + list.map(function (t, i) {
      var face = ((state.cm || {}).people || []).filter(function (w) { return w.name === t.name; })[0];
      return '<button class="tg-row" role="option" tabindex="-1" id="tg-' + i + '" data-tg="' + i + '" aria-selected="' + (i === tgOn) + '">' + (t.all ? '<span class="portrait sm tg-all" aria-hidden="true">@</span>' : portrait(face || t, 'sm')) +
        '<span><b>' + esc(t.name) + '</b>' + (t.all ? '<small>Alerts ' + (t.all === 1 ? '1 person' : 'all ' + t.all + ' people') + '</small>' : '') + '</span></button>';
    }).join('') + '</div>';
    if (list.length) note.setAttribute('aria-activedescendant', 'tg-' + tgOn); else note.removeAttribute('aria-activedescendant');
  }
  function tgShut() { tgOn = 0; if (tgNow.length) tgDraw([]); }
  function tgPick(i) {
    var box = document.getElementById('cm-note'), t = tgNow[i]; if (!t || !box) return;
    var rest = box.value.slice(box.selectionStart), put = box.value.slice(0, tgAt) + '@' + t.tag + (/^\s/.test(rest) ? '' : ' ');
    if ((put + rest).length > 1000) return tgShut();
    box.value = put + rest; rpFor(state.postId).note = box.value; box.focus(); box.setSelectionRange(put.length, put.length);
    cmGrow(box); tgShut();
  }
  function cmToHtml(d) { return d.to ? '<p class="cm-toline">Replying to ' + esc(d.to.name) + '<button data-cm-unto="1" aria-label="Stop replying to ' + esc(d.to.name) + '">' + icon('x') + '</button></p>' : ''; }
  function cmFilesHtml(d) {
    var n = d.files.length; if (!n) return '';
    return '<div class="rp-grid">' + d.files.map(function (f, i) {
      return '<div class="rp-tile">' + (f.thumb ? '<img src="' + esc(f.thumb) + '" alt="' + (f.video ? 'Video ' : 'Photo ') + (i + 1) + '">' : '') + (f.video ? '<span class="rp-play">' + icon('circle-play') + '</span>' : '') +
        '<button class="photo-x" data-rp-drop="' + f.n + '" aria-label="Take out ' + (f.video ? 'video ' : 'photo ') + (i + 1) + '">' + icon('x') + '</button></div>';
    }).join('') + '</div><p class="cm-of">' + n + ' of ' + RP_MAX + ' added</p>';
  }
  function cmGrow(t) { if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(220, t.scrollHeight) + 'px'; }
  function rpRedraw(id) {
    var f = cmOn(id) && document.getElementById('cm-form'); if (!f) return;
    var d = rpFor(id), $ = function (x) { return document.getElementById(x); };
    $('cm-to').innerHTML = cmToHtml(d); $('cm-files').innerHTML = cmFilesHtml(d);
    $('rp-error').textContent = d.error; $('rp-line').textContent = d.line;
    if ($('cm-note').value !== d.note) $('cm-note').value = d.note;
    $('cm-note').placeholder = d.to ? 'Reply to ' + d.to.name : 'Add a comment'; cmReady(d); cmGrow($('cm-note')); tgShut();
    $('cm-pic').disabled = d.files.length >= RP_MAX;
    $('cm-post').disabled = !!d.line;
  }
  /** Arriving from an alert or an email: shows the comment it was about. If the list was already on its way without it, asks once more. */
  function cmReach(id) {
    var want = cmGoal; if (!want || !cmOn(id) || !state.cm.list) return;
    if (rcFind(want)) { cmGoal = cmAsked = ''; cmShow(want); }
    else if (cmAsked !== want) { cmAsked = want; cmLoad(id, true); }
    else cmGoal = cmAsked = '';
  }
  function cmShow(rid) {
    var el = document.querySelector('[data-cm="' + rid + '"]'); if (!el) return;
    var r = el.getBoundingClientRect();
    var bar = document.querySelector('.pin'), low = bar ? bar.getBoundingClientRect().top : window.innerHeight - 130;
    if (r.top < 70 || r.bottom > low - 10) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 140), behavior: 'smooth' });
    el.classList.add('new');
  }

  /* Reactions. One each, on anyone's comment but your own. No alert goes out. */
  var REACTS = [['like', 'Thumbs up', '\uD83D\uDC4D'], ['love', 'Heart', '\u2764\uFE0F'], ['party', 'Celebrate', '\uD83C\uDF89'], ['laugh', 'Laugh', '\uD83D\uDE02'], ['clap', 'Applause', '\uD83D\uDC4F']];
  var rcOpen = '', rcWait = {};
  function rcPic(kind) {
    var k = REACTS.filter(function (x) { return x[0] === kind; })[0];
    return k ? '<span class="rc-pic" role="img" aria-label="' + k[1] + '">' + k[2] + '</span>' : '';
  }
  function rcMine(x) { return ((x.reactions || []).filter(function (r) { return r.mine; })[0] || {}).kind || ''; }
  /** The emoji given and how many people gave one. Tapping it says who. */
  /** The other reactions, beside Reply. Hearts are counted under the heart. */
  function rcCount(x, open) {
    var got = (x.reactions || []).filter(function (r) { return r.kind !== 'love'; }), n = rcSum(got);
    return n ? '<button class="rc-count" data-rc-open="' + esc(x.id) + '" aria-expanded="' + open + '" aria-label="' + n + (n === 1 ? ' reaction' : ' reactions') + '. See who">' + got.map(function (r) { return rcPic(r.kind); }).join('') + '<span>' + n + '</span></button>' : '';
  }
  function rcSum(list) { return list.reduce(function (sum, r) { return sum + r.names.length + (r.mine ? 1 : 0); }, 0); }
  function rcHeart(x, who) {
    var n = rcSum((x.reactions || []).filter(function (r) { return r.kind === 'love'; })), on = rcMine(x) === 'love';
    // On your own there is nothing to give, only who gave.
    if (x.mine) return n ? '<button class="cm-heart own" data-rc-open="' + esc(x.id) + '" aria-label="' + n + (n === 1 ? ' heart' : ' hearts') + '. See who">' + icon('heart') + '<span>' + n + '</span></button>' : '';
    return '<button class="cm-heart' + (on ? ' on' : '') + '" data-rc-heart="' + esc(x.id) + '" aria-pressed="' + on + '" aria-label="Heart ' + esc(who.name.split(' ')[0]) + '\'s comment' + (n ? ', ' + n : '') + '">' + icon('heart') + '<span>' + (n || '') + '</span></button>';
  }
  var hdT = null, hdAt = 0, hdXY = null;
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('[data-rc-heart]'); clearTimeout(hdT); if (!b) return;
    hdXY = [e.clientX, e.clientY];
    hdT = setTimeout(function () { hdT = null; hdAt = Infinity; rcOpen = b.getAttribute('data-rc-heart'); cmDraw(state.postId); }, 450);
  });
  document.addEventListener('pointermove', function (e) { if (hdT && Math.abs(e.clientX - hdXY[0]) + Math.abs(e.clientY - hdXY[1]) > 12) { clearTimeout(hdT); hdT = null; } });
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function () { clearTimeout(hdT); hdT = null; if (hdAt === Infinity) hdAt = performance.now(); }); });
  document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('[data-rc-heart]')) e.preventDefault(); });
  function rcNames(x) {
    var got = (x.reactions || []).map(function (r) { return '<span class="rc-chip">' + rcPic(r.kind) + '<span>' + esc((r.mine ? ['You'] : []).concat(r.names).join(', ')) + '</span></span>'; }).join('');
    return got ? '<div class="rc-row">' + got + '</div>' : '';
  }
  function rcTray(x) {
    var mine = rcMine(x);
    return '<div class="rc-tray" role="group" aria-label="Reactions">' + REACTS.map(function (k) { return '<button data-rc-give="' + k[0] + '" data-rc-to="' + esc(x.id) + '" aria-label="' + k[1] + '" aria-pressed="' + (mine === k[0]) + '">' + k[2] + '</button>'; }).join('') + '</div>';
  }
  function rcFind(rid) { return cmList().filter(function (x) { return x.id === rid; })[0]; }
  /** Shows at once, then saves. Quick changes of mind go one after another, so the last tap is the one that stays. */
  function rcGive(rid, kind) {
    var x = rcFind(rid), postId = state.postId; if (!x) return;
    cmTouch();
    var next = rcMine(x) === kind ? '' : kind, w = rcWait[rid];
    if (!w) w = rcWait[rid] = { was: x.reactions || [], busy: false };
    w.want = next;
    var list = (x.reactions || []).map(function (c) { return { kind: c.kind, mine: c.kind === next, names: c.names }; });
    if (next && !list.some(function (c) { return c.mine; })) list.push({ kind: next, mine: true, names: [] });
    var order = REACTS.map(function (k) { return k[0]; });
    x.reactions = list.filter(function (c) { return c.mine || c.names.length; }).sort(function (a, b) { return order.indexOf(a.kind) - order.indexOf(b.kind); });
    rcOpen = ''; cmDraw(postId);
    if (!w.busy) rcSave(rid, postId);
  }
  function rcSave(rid, postId) {
    var w = rcWait[rid], sent = w.want;
    w.busy = true;
    var end = function (list, say) { var x = rcFind(rid); delete rcWait[rid]; if (x) { x.reactions = list; cmDraw(postId); } if (say) toast(say); };
    api('replyReact', { replyId: rid, kind: sent }, 45000).then(function (res) {
      if (!res || !res.ok) return end(w.was, (res && res.message) || 'That didn\'t save. Try again.');
      if (w.want !== sent) { w.was = res.reactions; return rcSave(rid, postId); }
      end(res.reactions);
    }).catch(function () { end(w.was, 'That didn\'t save. Check your connection and try again.'); });
  }

  /* Getting files ready. Photos are redrawn as a JPEG big enough for Instagram, which also drops where they were taken. */
  function rpDraw(src, w, h, side, q) {
    var k = Math.min(1, side / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
    return { c: c, url: function () { return c.toDataURL('image/jpeg', q); } };
  }
  function rpPhoto(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var big = rpDraw(img, img.naturalWidth, img.naturalHeight, 2160, 0.88), thumb = rpDraw(img, img.naturalWidth, img.naturalHeight, 360, 0.7).url();
          big.c.toBlob(function (b) { URL.revokeObjectURL(url); if (b) resolve({ blob: b, mime: 'image/jpeg', w: big.c.width, h: big.c.height, thumb: thumb }); else reject(new Error('blank')); }, 'image/jpeg', 0.88);
        } catch (err) { URL.revokeObjectURL(url); reject(err); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
      img.src = url;
    });
  }
  /** A video goes as it is. The still is a nicety: if the phone won't give one, it goes without. */
  function rpVideo(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file), v = document.createElement('video'), over = false;
      var mime = /^video\/(mp4|quicktime|webm)$/.test(file.type) ? file.type : /\.mov$/i.test(file.name) ? 'video/quicktime' : /\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4';
      function done(thumb) { if (over) return; over = true; clearTimeout(t); resolve({ blob: file, mime: mime, w: v.videoWidth || 0, h: v.videoHeight || 0, thumb: thumb || '', video: true }); v.removeAttribute('src'); URL.revokeObjectURL(url); }
      var t = setTimeout(done, 5000);
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onloadeddata = function () { try { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); } catch (e) { done(); } };
      v.onseeked = function () { try { done(rpDraw(v, v.videoWidth, v.videoHeight, 360, 0.7).url()); } catch (e) { done(); } };
      v.onerror = function () { done(); };
      v.src = url;
    });
  }
  function rpAdd(id, picked) {
    var d = rpFor(id), room = RP_MAX - d.files.length, list = picked.slice(0, room), bad = '';
    if (picked.length > room) bad = 'You can send up to ' + RP_MAX + ' at a time.';
    d.error = ''; d.line = 'Getting ' + (list.length === 1 ? 'it' : 'them') + ' ready\u2026'; rpRedraw(id);
    list.reduce(function (chain, file) {
      return chain.then(function () {
        var video = /^video\//.test(file.type) || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
        if (video && file.size > RP_VIDEO_MAX) { bad = 'That video is ' + Math.round(file.size / 1048576) + ' MB, over the 100 MB limit. Trim it shorter in Photos and try again.'; return; }
        return (video ? rpVideo(file) : rpPhoto(file)).then(function (f) { f.n = ++rpSeq; d.files.push(f); }, function () { bad = 'One of those isn\'t a photo this phone can open. Try a different one.'; });
      });
    }, Promise.resolve()).then(function () { d.line = ''; d.error = bad; rpRedraw(id); });
  }

  /* Sending. It carries on if they look at another screen, and Send again picks up where it stopped. */
  function b64Of(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); resolve(s.slice(s.indexOf(',') + 1)); }; r.onerror = function () { reject(r.error); };
      r.readAsDataURL(blob);
    });
  }
  function rpStop(res) { var e = new Error('refused'); e.say = (res && res.message) || 'That didn\'t send. Try again in a moment.'; e.code = res && res.code; return e; }
  function rpUpload(id, f, tell) {
    var tries = 0;
    function piece() {
      return b64Of(f.blob.slice(f.at, f.at + f.chunk)).then(function (data) { return api('replyChunk', { fileId: f.id, start: f.at, data: data }, 180000); }).then(function (res) {
        if (!res || !res.ok) { if (res && res.code === 'restart') f.id = ''; throw rpStop(res); }
        tries = 0;
        if (res.done) { f.done = true; tell(1); return; }
        f.at = res.next; tell(f.at / f.blob.size);
        return piece();
      }).catch(function (err) {
        if ((err.say && err.code !== 'error') || ++tries > 3) throw err;
        return new Promise(function (go) { setTimeout(go, tries * 1500); }).then(piece);
      });
    }
    if (f.done) { tell(1); return Promise.resolve(); }
    if (f.id) return piece();
    return api('replyFile', { postId: id, mime: f.mime, size: f.blob.size, w: f.w, h: f.h, thumb: f.thumb }, 60000).then(function (res) {
      if (!res || !res.ok) throw rpStop(res);
      f.id = res.fileId; f.chunk = res.chunk; f.at = 0;
      return piece();
    });
  }
  /* Posting. A comment is on screen the moment it is posted, and is saved behind it, one at a time. Until the server has it,
     it sits in this list and in the phone's own storage, so a lost signal or a closed app never loses the words or the photos.
     Each carries its own key, so trying again can never post it twice. */
  var ob = { list: [], busy: false, lock: null, loaded: '' }, cmHide = {}, OB_FRESH = 3600000;
  function obStore(work) {
    return new Promise(function (ok, no) {
      var open = indexedDB.open('vwp', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('outbox', { keyPath: 'key' }); };
      open.onerror = function () { no(open.error); };
      open.onsuccess = function () {
        var db = open.result, got = null, t;
        try { t = db.transaction('outbox', 'readwrite'); got = work(t.objectStore('outbox')); } catch (e) { db.close(); return no(e); }
        t.oncomplete = function () { db.close(); ok(got && got.result); }; t.onabort = t.onerror = function () { db.close(); no(t.error); };
      };
    });
  }
  function obTry(work) { try { return obStore(work); } catch (e) { return Promise.reject(e); } }
  function obKeep(it) { it.kept = false; var copy = Object.assign({}, it, { line: '' }); return obTry(function (s) { return s.put(copy); }).then(function () { it.kept = true; if (ob.list.indexOf(it) === -1) obForget(it.key); }).catch(function () {}); }
  function obForget(key) { obTry(function (s) { return s.delete(key); }).catch(function () {}); }
  function obClear() { ob.list = []; ob.loaded = ''; obTry(function (s) { return s.clear(); }).catch(function () {}); }
  /** Picks up what was left when the app was closed. Anything recent goes by itself; older ones wait to be asked. */
  function obLoad() {
    var me = state.me.id; if (ob.loaded === me) return; ob.loaded = me;
    obTry(function (s) { return s.getAll(); }).then(function (all) {
      if (!state.me || state.me.id !== me) return;
      (all || []).filter(function (it) { return it.me === me && !ob.list.some(function (x) { return x.key === it.key; }); }).forEach(function (it) {
        it.kept = true; it.tries = 0;
        if (it.state !== 'failed' && Date.now() - new Date(it.at).getTime() > OB_FRESH) { it.state = 'failed'; it.say = 'This didn\'t post before the app was closed.'; }
        obPics(it); ob.list.push(it);
      });
      if (ob.list.some(function (it) { return it.state === 'failed' && !cmOn(it.postId); })) toast('A comment didn\'t post. Open the bulletin to try again.');
      cmDraw(state.postId); obRun();
    }).catch(function () {});
  }
  function obPics(it) { it.files.forEach(function (f, i) { rpBlobs['tmp-' + it.key + '-' + i] = f.blob; }); }
  function obShow(it, list) {
    var id = 'tmp-' + it.key, c = state.cm || {}, x = { id: id, pkey: it.key, who: cmSelf(), mine: true, pend: it.state, line: it.line, say: it.say, at: it.at, note: it.note, reactions: [],
      tags: (c.canTag || []).map(function (t) { return t.tag; }).concat(c.all ? ['all'] : []),
      files: it.files.map(function (f, i) { return { id: id + '-' + i, mime: f.mime, size: f.blob.size, thumb: f.thumb }; }) };
    if (it.parent && list.some(function (y) { return y.id === it.parent; })) { x.parent = it.parent; if (it.toName) x.to = it.toName; }
    return x;
  }
  function obOut(it) {
    ob.list = ob.list.filter(function (x) { return x !== it; }); obForget(it.key);
    it.files.forEach(function (f, i) { delete rpBlobs['tmp-' + it.key + '-' + i]; });
  }
  function obRun() {
    if (ob.busy || !state.me) return;
    var it = ob.list.filter(function (x) { return x.state === 'wait'; })[0];
    if (!it) { if (ob.lock) { ob.lock.release(); ob.lock = null; } return; }
    ob.busy = true;
    // Keeps the screen on while files go, where the phone allows it. A locked phone pauses the sending.
    try { if (it.files.length && !ob.lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (ob.busy && !ob.lock) ob.lock = l; else l.release(); }, function () {}); } catch (e) {}
    var all = it.files.reduce(function (n, f) { return n + f.blob.size; }, 0), before = 0;
    var line = function (t) { it.line = t; var el = document.querySelector('[data-cm="tmp-' + it.key + '"] .cm-ago'); if (el) el.textContent = t; };
    it.files.reduce(function (chain, f) {
      return chain.then(function () {
        return rpUpload(it.postId, f, function (part) { line('Posting ' + Math.min(99, Math.round((before + part * f.blob.size) / all * 100)) + '%'); }).then(function () { before += f.blob.size; });
      });
    }, Promise.resolve()).then(function () {
      return api('replySend', { postId: it.postId, open: true, lean: true, key: it.key, to: it.to, note: it.note, fileIds: it.files.map(function (f) { return f.id; }) }, 45000);
    }).then(function (res) {
      if (!res || !res.ok) throw rpStop(res);
      obDone(it, res);
    }).catch(function (err) {
      it.line = ''; it.tries++;
      if (err.code === 'restart') it.files.forEach(function (f) { f.id = ''; f.done = false; });
      // A lost signal is tried twice more by itself. Anything the server refused waits for the person.
      if ((!err.say || err.code === 'restart') && it.tries < 3 && navigator.onLine !== false) return new Promise(function (go) { setTimeout(go, it.tries * 2000); });
      it.state = 'failed'; it.net = !err.say; it.say = err.say || 'Check your connection.';
      if (ob.list.indexOf(it) === -1) return;
      obKeep(it); cmDraw(it.postId);
      if (!cmOn(it.postId)) toast('Your comment didn\'t post. Open the bulletin to try again.');
    }).then(function () { ob.busy = false; obRun(); });
  }
  /** The server has it. The one on screen quietly becomes the real one. */
  function obDone(it, res) {
    var c = state.cm, p = byId(it.postId), x = obShow(it, (c && c.postId === it.postId && c.list) || []);
    if (!state.me || ob.list.indexOf(it) === -1) return;
    obOut(it);
    it.files.forEach(function (f) { if (!f.video) rpBlobs[f.id] = f.blob; });
    if (p) p.comments = (p.comments || 0) + 1; saveLocalSnapshot();
    if (!c || c.postId !== it.postId) return;
    cmTouch(); c.at = 0;
    if (!c.list) return cmLoad(it.postId, true);
    if (!c.list.some(function (y) { return y.id === res.id; })) {
      c.list.push(Object.assign({ id: res.id, key: it.key, who: x.who, mine: true, can: true, at: it.at, note: it.note, reactions: [], tags: res.tags || [],
        files: it.files.map(function (f) { return { id: f.id, mime: f.mime, size: f.blob.size, thumb: f.thumb }; }) }, x.parent ? { parent: x.parent, to: x.to } : {}));
    }
    cmDraw(it.postId);
  }
  function obAgain(it) { it.state = 'wait'; it.tries = 0; it.say = ''; obKeep(it); cmDraw(it.postId); obRun(); }
  window.addEventListener('online', function () { ob.list.filter(function (it) { return it.state === 'failed' && it.net; }).forEach(obAgain); });

  function rpSend(id) {
    var d = rpFor(id); if (d.line) return;
    if (!cmFull(d)) { d.error = 'Write something or add a photo first.'; return rpRedraw(id); }
    var to = d.to && rcFind(d.to.id), key = '';
    try { key = crypto.randomUUID(); } catch (e) { key = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); }
    var it = { key: key, me: state.me.id, postId: id, note: d.note.trim(), to: d.to ? d.to.id : '', parent: to ? to.parent || to.id : '', toName: to && to.parent ? (d.to.name === 'yourself' ? state.me.firstName : d.to.name) : '',
      files: d.files, at: new Date().toISOString(), state: 'wait', say: '', line: '', tries: 0, net: false };
    obPics(it); ob.list.push(it); obKeep(it);
    delete rpDraft[id]; rpRedraw(id); cmDraw(id); cmShow('tmp-' + key); obRun();
  }

  function rpRemoveSheet(rid) {
    var x = rcFind(rid); if (!x) return;
    sheet('<h2>Remove this comment?</h2><p>' + (x.mine ? 'It\'s deleted for good.' : 'Everyone stops seeing it.' + (x.files.length ? ' Save anything you need first.' : '')) + '</p>' +
      '<button class="btn btn-danger" data-sheet="rpremove" data-arg="' + esc(rid) + '">Remove</button><button class="btn btn-ghost" data-sheet="close">Keep it</button>');
  }
  /** Off the screen at once. If it can't be removed it comes back, and says so. */
  function rpRemove(rid) {
    var id = state.postId, d = rpDraft[id]; closeSheet(); if (cmHide[rid]) return;
    cmHide[rid] = true; cmTouch(); cmDraw(id);
    if (d && d.to && d.to.id === rid) { d.to = null; rpRedraw(id); }
    var back = function (say) { delete cmHide[rid]; cmDraw(id); toast(say); };
    api('replyRemove', { replyId: rid, lean: true }, 60000).then(function (res) {
      if ((!res || !res.ok) && !(res && res.code === 'gone')) return back((res && res.message) || 'That didn\'t come off. Try again.');
      var c = state.cm, p = byId(id); delete cmHide[rid]; cmTouch();
      if (c && c.postId === id && c.list) { c.list = cmWithout(c.list, rid); if (p) p.comments = c.list.filter(function (x) { return !x.gone; }).length; cmDraw(id); }
      else if (p && p.comments) p.comments--;
      saveLocalSnapshot();
    }).catch(function () { back('That didn\'t come off. Check your connection and try again.'); });
  }

  /* Opening one full size. It comes in pieces, then plays or saves from the phone's memory. */
  function rpFetch(f, tell, alive) {
    if (rpBlobs[f.id]) return Promise.resolve(rpBlobs[f.id]);
    var parts = [], tries = 0;
    function next(at) {
      if (!alive()) return Promise.reject(new Error('closed'));
      return api('replyGet', { fileId: f.id, start: at }, 120000).then(function (res) {
        if (!res || !res.ok) throw rpStop(res);
        var s = atob(res.data), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
        parts.push(u); tries = 0; tell(res.next / res.size);
        if (res.next < res.size) return next(res.next);
        var b = new Blob(parts, { type: res.mime });
        // Videos are big, so only the last one opened is kept in memory.
        if (f.video) Object.keys(rpBlobs).forEach(function (k) { if (/^video/.test(rpBlobs[k].type)) delete rpBlobs[k]; });
        return (rpBlobs[f.id] = b);
      }).catch(function (err) { if (err.say || err.message === 'closed' || ++tries > 2) throw err; return next(at); });
    }
    return next(0);
  }
  function rpView(fid) {
    var who = '', f = null;
    cmList().forEach(function (x) { x.files.forEach(function (y, i) { if (y.id === fid) { f = { id: y.id, video: /^video/.test(y.mime), mime: y.mime, thumb: y.thumb }; who = cmWho(x).name.split(' ')[0] + '-' + (i + 1); } }); });
    if (!f) return;
    var v = document.createElement('div'), word = f.video ? 'video' : 'photo', url = '';
    v.className = 'viewer rp-viewer'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', f.video ? 'Video' : 'Photo');
    v.innerHTML = (f.thumb ? '<img class="rp-soon" src="' + esc(f.thumb) + '" alt="">' : '') + '<p class="rp-loading" role="status">Loading</p><div class="viewer-bar"><button class="viewer-close" aria-label="Close ' + word + '">' + icon('x') + 'Close</button></div>';
    document.body.appendChild(v); modalOn(v.querySelector('button'));
    var gone = function () { return !document.body.contains(v); };
    v.addEventListener('click', function (e) { if (e.target === v || e.target.closest('.viewer-close')) { v.remove(); modalOff(); if (url) setTimeout(function () { URL.revokeObjectURL(url); }, 1000); } });
    var line = v.querySelector('.rp-loading');
    rpFetch(f, function (part) { line.textContent = 'Loading ' + Math.round(part * 100) + '%'; }, function () { return !gone(); }).then(function (blob) {
      if (gone()) return;
      url = URL.createObjectURL(blob); line.remove(); var soon = v.querySelector('.rp-soon'); if (soon) soon.remove();
      var el = document.createElement(f.video ? 'video' : 'img');
      if (f.video) { el.controls = true; el.playsInline = true; el.setAttribute('playsinline', ''); el.onerror = function () { toast('This phone can\'t play it here. Save it to watch.'); }; } else el.alt = 'Photo from ' + who.split('-')[0];
      el.src = url; v.insertBefore(el, v.lastChild);
      var save = document.createElement('button'), name = who + '.' + ({ 'image/jpeg': 'jpg', 'video/quicktime': 'mov', 'video/webm': 'webm' }[f.mime] || 'mp4');
      save.className = 'btn rp-save'; save.textContent = 'Save'; save.setAttribute('aria-label', 'Save ' + word);
      save.addEventListener('click', function () {
        var file = null; try { file = new File([blob], name, { type: f.mime }); } catch (e) {}
        // On a phone this opens the share sheet, where "Save Image" or "Save Video" puts it in Photos.
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(function () {});
        var a = document.createElement('a'); a.href = url; a.download = name; a.click();
      });
      v.lastChild.appendChild(save);
    }).catch(function (err) { if (!gone()) line.textContent = err.say || 'That didn\'t load. Check your connection and open it again.'; });
  }

  document.addEventListener('change', function (e) {
    if (e.target.id !== 'rp-input') return;
    var picked = [].slice.call(e.target.files || []); e.target.value = '';
    if (picked.length) rpAdd(state.postId, picked);
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'cm-note') { rpFor(state.postId).note = e.target.value; cmReady(rpFor(state.postId)); cmGrow(e.target); tgOn = 0; tgDraw(tgFind(e.target)); } });
  document.addEventListener('keydown', function (e) {
    if (e.target.id !== 'cm-note' || !tgNow.length || e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { tgOn = (tgOn + (e.key === 'ArrowDown' ? 1 : -1) + tgNow.length) % tgNow.length; tgDraw(tgNow); var on = document.getElementById('tg-' + tgOn); if (on) on.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' || e.key === 'Tab') tgPick(tgOn);
    else if (e.key === 'Escape') { e.stopPropagation(); tgShut(); }
    else return;
    e.preventDefault();
  }, true);
  /* While someone types, the box sits on the keyboard and the tabs make way. Phones lay the keyboard over the page, so its height
     is what is missing from the part of the page that can be seen. */
  function kbFit() {
    var vv = window.visualViewport, root = document.documentElement, on = document.activeElement && document.activeElement.id === 'cm-note' && !!document.activeElement.closest('.pin');
    var up = on && vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    on = on && vv && window.innerHeight - vv.height > 120;
    root.classList.toggle('kb', !!on);
    root.style.setProperty('--kb', (on ? up / (SIZES[lsGet(SIZE_KEY)] || 1) : 0) + 'px');
  }
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', kbFit); window.visualViewport.addEventListener('scroll', kbFit); }
  document.addEventListener('focusin', kbFit); document.addEventListener('focusout', function () { setTimeout(kbFit, 50); });

  // Choosing a name keeps the keyboard up. Tapping anywhere else puts the names away.
  document.addEventListener('mousedown', function (e) { if (e.target.closest('.tg')) e.preventDefault(); else if (e.target.id !== 'cm-note') tgShut(); });
  function replyClick(e) {
    var t = e.target.closest('[data-tg],[data-ob-again],[data-ob-drop],[data-cm-reload],[data-cm-answer],[data-cm-unto],[data-rp-view],[data-rp-remove],[data-rp-add],[data-rp-drop],[data-rp-send],[data-rc-open],[data-rc-give],[data-rc-heart],[data-heart],[data-hearts],[data-tocomments],[data-rc-tap]');
    // Lifting the finger after a hold is not a tap.
    if (hdAt && performance.now() - hdAt < 350 && !e.target.closest('.rc-tray')) { hdAt = 0; return true; }
    hdAt = 0;
    // A tap anywhere else puts the reactions away.
    if (rcOpen && state.view === 'post' && !e.target.closest('[data-cm="' + rcOpen + '"]')) { rcOpen = ''; cmDraw(state.postId); if (!t || t.hasAttribute('data-rc-tap')) return true; }
    if (!t) return false;
    var id = state.postId, d;
    if (t.hasAttribute('data-tg')) tgPick(Number(t.getAttribute('data-tg')));
    else if (t.hasAttribute('data-ob-again') || t.hasAttribute('data-ob-drop')) {
      var k = t.getAttribute('data-ob-again') || t.getAttribute('data-ob-drop'), it = ob.list.filter(function (y) { return y.key === k; })[0]; if (!it) return true;
      if (t.hasAttribute('data-ob-again')) obAgain(it);
      // It may have got there after all, with only the answer lost. Looking again shows it, and then it can be removed.
      else { obOut(it); cmDraw(id); cmLoad(id, true); }
    }
    else if (t.hasAttribute('data-cm-reload')) { state.cm = null; cmLoad(id); cmDraw(id); }
    else if (t.hasAttribute('data-cm-answer')) {
      var x = rcFind(t.getAttribute('data-cm-answer')); d = rpFor(id); if (!x) return true;
      d.to = { id: x.id, name: x.mine ? 'yourself' : cmWho(x).name.split(' ')[0] }; d.error = ''; rpRedraw(id);
      var box = document.getElementById('cm-note'); box.focus({ preventScroll: true }); if (!box.closest('.pin')) box.scrollIntoView({ block: 'center' });
    }
    else if (t.hasAttribute('data-cm-unto')) { rpFor(id).to = null; rpRedraw(id); document.getElementById('cm-note').focus(); }
    else if (t.hasAttribute('data-rp-view')) rpView(t.getAttribute('data-rp-view'));
    else if (t.hasAttribute('data-rp-remove')) rpRemoveSheet(t.getAttribute('data-rp-remove'));
    else if (t.hasAttribute('data-rp-add')) document.getElementById('rp-input').click();
    else if (t.hasAttribute('data-rp-drop')) { d = rpFor(id); d.files = d.files.filter(function (f) { return String(f.n) !== t.getAttribute('data-rp-drop'); }); d.error = ''; rpRedraw(id); }
    else if (t.hasAttribute('data-heart')) heartTap();
    else if (t.hasAttribute('data-hearts')) { var hp = byId(id); sheet('<h2>Hearts</h2><p>' + esc((hp.hearted ? ['You'] : []).concat(hp.hearts || []).join(', ')) + '</p><button class="btn btn-ghost" data-sheet="close">Close</button>'); }
    else if (t.hasAttribute('data-tocomments')) { var nb = document.getElementById('cm-note'), cs = document.querySelector('.cms'); if (nb) nb.focus({ preventScroll: true }); if (cs) cs.scrollIntoView({ block: 'start' }); }
    else if (t.hasAttribute('data-rc-heart')) rcGive(t.getAttribute('data-rc-heart'), 'love');
    else if (t.hasAttribute('data-rc-give')) rcGive(t.getAttribute('data-rc-to'), t.getAttribute('data-rc-give'));
    else if (t.hasAttribute('data-rc-open') || t.hasAttribute('data-rc-tap')) {
      // Anywhere on a comment opens the reactions, except while words in it are being selected.
      if (!t.hasAttribute('data-rc-open') && String(window.getSelection && window.getSelection())) return true;
      var rid = t.getAttribute('data-rc-open') || t.getAttribute('data-rc-tap');
      rcOpen = rcOpen === rid ? '' : rid; cmDraw(id);
    } else rpSend(id);
    return true;
  }

  /* ---------- Writing and editing a post ---------- */

  var DRAFT_KEY = 'vwp.draft';
  function blankDraft() {
    return { id: '', title: '', body: '', categoryId: state.defaultCategory || (state.categories[0] || {}).id || '',
      pinned: false, needsRead: true, readBy: dayKey(new Date(Date.now() + 3 * 86400000)), audience: 'everyone', audienceIds: [], buttonText: '',
      links: [{ label: '', url: '' }, { label: '', url: '' }], eventDate: '', skipEmail: false,
      askReplies: true, replyBy: '', photo: null, hasPhoto: false, removePhoto: false, more: false, dirty: false, authorId: state.me.id, when: 'now', publishLocal: '', wasStatus: '' };
  }
  function saveDraft() {
    var d = state.draft;
    if (!d || d.id) return; // only brand-new posts are kept as a draft
    var copy = Object.assign({}, d); copy.photo = null; // photos are too big to keep here
    lsSet(DRAFT_KEY, JSON.stringify(copy));
  }
  function isPromo(id) { return /promo|event/i.test(id + ' ' + cat(id).name); }

  function openCompose(id) {
    if (!state.canPost) return;
    var d = blankDraft();
    if (id) {
      var p = byId(id);
      if (!p || !p.canEdit) return;
      Object.assign(d, { id: p.id, title: p.title, body: p.body, categoryId: p.categoryId, pinned: p.pinned,
        needsRead: true, readBy: p.readBy, audience: p.audience || 'everyone', audienceIds: (p.audienceIds || []).slice(),
        buttonText: p.buttonText, eventDate: p.eventDate, skipEmail: !!p.skipEmail, askReplies: !!p.ask, replyBy: p.replyBy || '', hasPhoto: !!p.photo, authorId: p.authorId || state.me.id });
      (p.links || []).forEach(function (l, i) { if (i < 2) d.links[i] = { label: l.label, url: l.url }; });
      d.wasStatus = p.status || '';
      if (p.status === 'scheduled') { d.when = 'later'; d.publishLocal = localInput(p.publishAt); }
      if (p.status && !d.readBy) d.readBy = dayKey(new Date(Date.now() + 3 * 86400000));
      d.more = !!(d.replyBy || d.links[0].url || d.pinned || d.skipEmail || d.authorId !== state.me.id);
    } else {
      try { var saved = JSON.parse(lsGet(DRAFT_KEY) || 'null'); if (saved && (saved.title || saved.body)) { d = Object.assign(d, saved); d.restored = true; } } catch (e) {}
    }
    state.draft = d; state.view = 'compose';
    pushRoute('#/compose');
    render('fade');
    window.scrollTo(0, 0);
    if (d.restored) { d.restored = false; toast('We kept your draft from last time'); }
  }

  /** Studio wall-clock time (Eastern) for a date and time box, as YYYY-MM-DDTHH:mm. */
  function studioClock(d) {
    var o = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach(function (x) { o[x.type] = x.value; });
    return o.year + '-' + o.month + '-' + o.day + 'T' + (o.hour === '24' ? '00' : o.hour) + ':' + o.minute;
  }
  function clockMs(str) {
    var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(str || '');
    return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
  }
  /** Turns a studio wall-clock time into an exact moment, allowing for daylight saving. */
  function studioToIso(str) {
    var want = clockMs(str);
    if (isNaN(want)) return '';
    var guess = want;
    for (var i = 0; i < 3; i++) guess += want - clockMs(studioClock(new Date(guess)));
    return new Date(guess).toISOString();
  }
  window.__vwpTest = studioToIso;
  function localInput(iso) { return studioClock(iso ? new Date(iso) : new Date(Date.now() + 3600000)); }
  function notOutYet(d) { return !d.id || !!d.wasStatus; }

  function leaveCompose() {
    var d = state.draft;
    if (d && d.id && d.dirty) {
      return sheet('<h2>Leave without saving?</h2><p>Your changes to this post will be lost.</p>' +
        '<button class="btn btn-primary" data-sheet="leave">Leave</button><button class="btn btn-ghost" data-sheet="close">Keep editing</button>');
    }
    closeCompose();
  }
  function closeCompose() {
    var d = state.draft; state.draft = null;
    if (d && d.id && byId(d.id)) { state.view = 'post'; state.postId = d.id; replaceRoute('#/post/' + d.id); render('fade'); }
    else goTab(state.tab === 'bulletins' ? 'bulletins' : 'home', false);
    window.scrollTo(0, 0);
  }

  function toggle(key, on, label, hint) {
    return '<button class="switch-row" role="switch" aria-checked="' + !!on + '" data-toggle="' + key + '">' +
      '<span class="switch-text"><span class="switch-label">' + label + '</span>' + (hint ? '<span class="switch-hint">' + hint + '</span>' : '') + '</span>' +
      '<span class="switch' + (on ? ' on' : '') + '"><span></span></span></button>';
  }
  function audienceCount(d) {
    // Apprentices posts also reach every manager (server: isManagement_), so the count includes them (owner, 2026-12-21).
    if (d.audience === 'apprentices') return state.people.filter(function (x) { return x.apprentice || x.manager; }).length;
    if (d.audience === 'people') return d.audienceIds.length;
    return state.people.length;
  }
  function audienceWords(d) {
    var n = audienceCount(d);
    if (d.audience === 'apprentices') return 'Apprentices (' + n + (n === 1 ? ' person)' : ' people)');
    if (d.audience === 'people') {
      var names = state.people.filter(function (x) { return d.audienceIds.indexOf(x.id) !== -1; }).map(function (x) { return x.firstName; });
      return names.length <= 3 ? names.join(', ') : names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more';
    }
    return 'Everyone (' + n + ' people)';
  }

  function photoField(d) {
    if (d.photo) return '<div class="photo-pick has"><img src="' + d.photo.data + '" alt="Chosen photo"><button class="photo-x" data-rmphoto="1" aria-label="Remove photo">' + icon('x') + '</button></div>';
    if (d.hasPhoto && !d.removePhoto) {
      return '<div class="photo-pick has">' + (state.photos[d.id] ? '<img src="' + state.photos[d.id] + '" alt="Current photo">' : '<div class="photo-note">This post has a photo.</div>') +
        '<button class="photo-x" data-rmphoto="1" aria-label="Remove photo">' + icon('x') + '</button></div>';
    }
    return '<button class="photo-pick" data-addphoto="1">' + icon('plus') + '<span>Add a photo</span><small>One per post.</small></button>';
  }

  function postAs(d) {
    var who = state.people.filter(function (x) { return x.role === 'admin' || x.role === 'poster'; });
    if (state.me.role !== 'admin' || who.length < 2) return '';
    return '<div class="lbl">Posted by <span class="opt">shows as their post</span></div><div class="chips wrap">' + who.map(function (x) {
      var on = d.authorId === x.id;
      return '<button class="chip' + (on ? ' on' : '') + '" data-author="' + esc(x.id) + '" aria-pressed="' + on + '">' + esc(x.id === state.me.id ? 'Me' : x.firstName) + '</button>';
    }).join('') + '</div>';
  }

  function renderCompose() {
    var d = state.draft, editing = !!d.id;
    var cats = activeCats().map(function (c) {
      var on = d.categoryId === c.id;
      return '<button class="chip' + (on ? ' on' : '') + '" data-cat="' + esc(c.id) + '" aria-pressed="' + on + '"><span class="dot" style="background:' + esc(c.color) + '"></span>' + esc(c.name) + '</button>';
    }).join('');
    var auds = [['everyone', 'Everyone'], ['apprentices', 'Apprentices'], ['people', 'Selected people']].map(function (a) {
      var on = d.audience === a[0];
      return '<button class="seg-btn' + (on ? ' on' : '') + '" data-aud="' + a[0] + '" aria-pressed="' + on + '">' + a[1] + '</button>';
    }).join('');
    var people = d.audience !== 'people' ? '' : '<div class="people">' + state.people.map(function (x) {
      var on = d.audienceIds.indexOf(x.id) !== -1;
      return '<button class="person' + (on ? ' on' : '') + '" data-person="' + esc(x.id) + '" aria-pressed="' + on + '"><span class="tick">' + (on ? icon('check') : '') + '</span>' + esc(x.name) + '</button>';
    }).join('') + '</div>';
    var today = dayKey(new Date());
    var linkRows = d.links.map(function (l, i) {
      return '<div class="pair"><input class="input" data-f="link' + i + 'label" maxlength="40" placeholder="Button label, like Sign up" value="' + esc(l.label) + '" aria-label="Link ' + (i + 1) + ' label">' +
        '<input class="input" data-f="link' + i + 'url" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="https://" value="' + esc(l.url) + '" aria-label="Link ' + (i + 1) + ' address"></div>';
    }).join('');

    return '<div class="screen compose">' +
      '<div class="post-top"><button class="back" data-back="1" aria-label="Close">' + icon('x') + '</button>' +
      '<div class="compose-head">' + (editing ? 'Edit post' : 'New post') + '</div><span class="back-spacer"></span></div>' +

      '<label class="lbl" for="f-title">Title</label>' +
      '<textarea class="input title-input" id="f-title" data-f="title" rows="1" maxlength="140" placeholder="What is this about?">' + esc(d.title) + '</textarea>' +

      '<div class="lbl-row"><label class="lbl" for="f-body">Post</label><div class="fmt">' +
        '<button data-fmt="bold" aria-label="Bold"><b>B</b> Bold</button><button data-fmt="list" aria-label="Bullet list">' + icon('list') + 'List</button></div></div>' +
      '<textarea class="input body-input" id="f-body" data-f="body" rows="7" placeholder="Write it the way you\'d say it. Links you paste become tappable.">' + esc(d.body) + '</textarea>' +

      '<div class="lbl">Who sees it</div><div class="seg-group">' + auds + '</div>' + people +

      '<div class="lbl">Category</div><div class="chips wrap">' + cats + '</div>' +
      (isPromo(d.categoryId) ? '<label class="lbl" for="f-event">Event or end date <span class="opt">optional</span></label><input class="input" type="date" id="f-event" data-f="eventDate" value="' + esc(d.eventDate) + '">' : '') +

      '<div class="lbl">Photo <span class="opt">optional</span></div><div id="photo-field">' + photoField(d) + '</div>' +
      '<input type="file" id="photo-input" accept="image/*" hidden>' +

      (notOutYet(d) ? '<div class="lbl">When it goes out</div><div class="seg-group">' +
        '<button class="seg-btn' + (d.when !== 'later' ? ' on' : '') + '" data-when="now" aria-pressed="' + (d.when !== 'later') + '">Right away</button>' +
        '<button class="seg-btn' + (d.when === 'later' ? ' on' : '') + '" data-when="later" aria-pressed="' + (d.when === 'later') + '">' + icon('clock') + 'Schedule it</button></div>' : '') +
      (notOutYet(d) && d.when === 'later' ? '<div class="sched-box"><label class="lbl" for="f-when" style="margin-top:0">Date and time</label>' +
        '<input class="input" type="datetime-local" id="f-when" data-f="publishLocal" min="' + localInput(new Date().toISOString()) + '" value="' + esc(d.publishLocal) + '" aria-label="Date and time to post">' +
        '<p class="fine" style="margin-top:6px">Studio time (Eastern).</p></div>' : '') +

      '<label class="lbl" for="f-readby">Read by</label><input class="input" type="date" id="f-readby" data-f="readBy" min="' + today + '" value="' + esc(d.readBy) + '">' +

      '<div class="group">' + toggle('askReplies', d.askReplies, 'Comments', 'Everyone who sees this can join in') + '</div>' +

      '<button class="more-btn" data-more="1" aria-expanded="' + !!d.more + '">' + (d.more ? 'Fewer options' : 'More options') + icon(d.more ? 'chevron-left' : 'chevron-right') + '</button>' +
      (d.more ? '<div class="more">' +
        (d.askReplies ? '<div class="group"><div class="rp-byrow"><label for="f-replyby">Reply by <span class="opt">optional</span></label><input class="input" type="date" id="f-replyby" data-f="replyBy" min="' + today + '" value="' + esc(d.replyBy) + '"></div></div>' : '') +
        '<div class="group">' + toggle('pinned', d.pinned, 'Pin to the top', 'Stays first in Bulletins until you unpin it.') +
          toggle('skipEmail', d.skipEmail, 'Don\'t notify people about this post', 'No email and no phone notification. People will only see it when they open the app.') + '</div>' +
        '<div class="lbl">Link buttons <span class="opt">up to two</span></div>' + linkRows + postAs(d) +
        (editing ? '<button class="danger-link" data-archive="1">Remove this post</button>' : '') +
      '</div>' : '') +
    '</div>' +
    '<div class="readbar"><div class="readbar-in"><div class="readbar-row">' +
      (notOutYet(d) ? '<button class="btn btn-outline draft-btn" data-savedraft="1">Save draft</button>' : '') +
      '<button class="btn btn-primary" data-submit="1">' + (!notOutYet(d) ? 'Save changes' : d.when === 'later' ? 'Review and schedule' : 'Review and post') + '</button></div></div></div>';
  }

  function rerenderCompose() {
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
    grow(document.getElementById('f-title'));
  }
  function grow(el) { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }

  function composeInput(e) {
    var d = state.draft, f = e.target.getAttribute && e.target.getAttribute('data-f');
    if (!d || !f) return false;
    var v = e.target.value, m = /^link(\d)(label|url)$/.exec(f);
    if (m) d.links[+m[1]][m[2]] = v; else d[f] = v;
    d.dirty = true;
    if (f === 'title') grow(e.target);
    saveDraft();
    return true;
  }

  document.addEventListener('change', function (e) {
    if (e.target.id !== 'photo-input' || !state.draft) return;
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    var field = document.getElementById('photo-field');
    if (field) field.innerHTML = '<div class="photo-pick busy"><span class="sk" style="position:absolute;inset:0;border-radius:18px"></span><span style="position:relative">Getting your photo ready</span></div>';
    shrinkPhoto(file).then(function (out) {
      if (!state.draft) return;
      state.draft.photo = out; state.draft.removePhoto = false; state.draft.dirty = true;
      var fld = document.getElementById('photo-field'); if (fld) fld.innerHTML = photoField(state.draft);
    }).catch(function () {
      var fld = document.getElementById('photo-field'); if (fld && state.draft) fld.innerHTML = photoField(state.draft);
      toast('That file isn\'t a photo we can use. Try another one.');
    });
  });

  function composeClick(e) {
    var ph = e.target.closest('[data-photo]');
    if (ph) {
      var pid = ph.getAttribute('data-photo');
      if (state.photos[pid]) showPhotoFull(state.photos[pid]); else { ph.innerHTML = '<span class="sk"></span>'; loadPhoto(pid); }
      return;
    }
    var sh = e.target.closest('[data-sheet]');
    if (sh) return sheetAction(sh.getAttribute('data-sheet'), sh.getAttribute('data-arg') || '');
    if (e.target.classList && e.target.classList.contains('sheet-wrap')) return closeSheet();
    if (stage4Click(e)) return;
    var t = e.target.closest('[data-when],[data-savedraft],[data-fmt],[data-author],[data-compose],[data-edit],[data-cat],[data-aud],[data-person],[data-toggle],[data-more],[data-addphoto],[data-rmphoto],[data-submit],[data-archive]');
    if (!t) return;
    if (t.hasAttribute('data-compose')) return openCompose('');
    if (t.hasAttribute('data-edit')) return openCompose(t.getAttribute('data-edit'));
    var d = state.draft;
    if (!d) return;
    if (t.hasAttribute('data-addphoto')) return document.getElementById('photo-input').click();
    if (t.hasAttribute('data-fmt')) return formatBody(t.getAttribute('data-fmt'));
    if (t.hasAttribute('data-submit')) return submitPost();
    if (t.hasAttribute('data-savedraft')) return saveDraftToServer();
    if (t.hasAttribute('data-when')) { d.when = t.getAttribute('data-when'); if (d.when === 'later' && !d.publishLocal) d.publishLocal = localInput(''); d.dirty = true; saveDraft(); return rerenderCompose(); }
    if (t.hasAttribute('data-archive')) {
      return sheet('<h2>Remove this post?</h2><p>It disappears from the app for everyone. The record stays in your Sheet.' + (byId(d.id) && byId(d.id).comments ? ' Its ' + (byId(d.id).comments === 1 ? 'comment is' : byId(d.id).comments + ' comments are') + ' removed too, with any photos and videos, so save what you need first.' : '') + '</p>' +
        '<button class="btn btn-danger" data-sheet="archive">Remove post</button><button class="btn btn-ghost" data-sheet="close">Keep it</button>');
    }
    d.dirty = true;
    if (t.hasAttribute('data-rmphoto')) { d.photo = null; if (d.hasPhoto) d.removePhoto = true; document.getElementById('photo-field').innerHTML = photoField(d); return; }
    if (t.hasAttribute('data-cat')) d.categoryId = t.getAttribute('data-cat');
    else if (t.hasAttribute('data-author')) d.authorId = t.getAttribute('data-author');
    else if (t.hasAttribute('data-aud')) d.audience = t.getAttribute('data-aud');
    else if (t.hasAttribute('data-person')) {
      var id = t.getAttribute('data-person'), i = d.audienceIds.indexOf(id);
      if (i === -1) d.audienceIds.push(id); else d.audienceIds.splice(i, 1);
    }
    else if (t.hasAttribute('data-toggle')) { var k = t.getAttribute('data-toggle'); d[k] = !d[k]; }
    else if (t.hasAttribute('data-more')) { d.more = !d.more; d.dirty = d.dirty && true; }
    saveDraft();
    rerenderCompose();
  }

  /* A small sheet that slides up from the bottom for confirmations. */
  function sheet(html) {
    closeSheet(true);
    toastEl.classList.remove('show');
    var w = document.createElement('div');
    w.className = 'sheet-wrap';
    w.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(w);
    var h = w.querySelector('h2'), box = w.firstChild;
    if (h) { h.id = 'sheet-h'; h.setAttribute('tabindex', '-1'); box.setAttribute('aria-labelledby', 'sheet-h'); }
    else { box.setAttribute('aria-label', 'Working'); box.setAttribute('tabindex', '-1'); }
    modalOn(h || box);
  }
  function closeSheet(swap) { var w = document.querySelector('.sheet-wrap'); if (w) { w.remove(); if (swap !== true) modalOff(); } }
  function sheetAction(what, arg) {
    if (what === 'close') return closeSheet();
    if (teamSheetAction(what, arg)) return;
    if (what === 'saveres' || what === 'removeres') return saveResource(what === 'removeres');
    if (what === 'savecontact') return saveContact();
    if (what === 'dircopy') return dirCopy();
    if (what === 'diradd') return dirAdd();
    if (what === 'dirwrong') return dirWrong();
    if (what === 'leave') { closeSheet(); return closeCompose(); }
    if (what === 'post') return sendPost('');
    if (what === 'small' || what === 'real') return sendPost(what);
    if (what === 'archive') return archivePost();
    if (what === 'rpremove') return rpRemove(arg);
  }

  function focusField(id) { var el = document.getElementById(id); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } }

  function submitPost() {
    var d = state.draft;
    if (!d.title.trim()) { toast('Add a title'); return focusField('f-title'); }
    if (!d.body.trim()) { toast('Add the post text'); return focusField('f-body'); }
    var was = byId(d.id), fresh = notOutYet(d) || !was || was.readBy !== d.readBy;
    if (notOutYet(d) && !d.readBy) { toast('Pick a read by date'); return focusField('f-readby'); }
    if (fresh && d.readBy && d.readBy < dayKey(new Date())) { toast('The read by date has already passed. Pick a new one.'); return focusField('f-readby'); }
    if (d.audience === 'people' && !d.audienceIds.length) return toast('Pick at least one person');
    for (var i = 0; i < 2; i++) {
      var l = d.links[i];
      if (l.label.trim() && !l.url.trim()) { d.more = true; rerenderCompose(); return toast('Add the link for "' + l.label.trim() + '"'); }
      if (l.url.trim() && !/^(https?:\/\/|sms:|tel:|mailto:)\S+$/i.test(l.url.trim())) { d.more = true; rerenderCompose(); return toast('Links need to start with https://'); }
    }
    var later = notOutYet(d) && d.when === 'later';
    var whenIso = later ? studioToIso(d.publishLocal) : '';
    if (later && (!whenIso || new Date(whenIso).getTime() < Date.now() + 120000)) { toast('Pick a date and time in the future'); return focusField('f-when'); }
    if (later && d.readBy < dayKey(new Date(whenIso))) { toast('The read by date is before the post goes out. Pick a later one.'); return focusField('f-readby'); }
    if (d.askReplies && d.replyBy && (!was || was.replyBy !== d.replyBy) && d.replyBy < dayKey(later ? new Date(whenIso) : new Date())) { toast(later ? 'The reply date is before the post goes out. Pick a later one.' : 'The reply date has already passed. Pick a new one.'); return focusField('f-replyby'); }
    var who = audienceWords(d);
    if (notOutYet(d)) {
      var lines = '<div class="sum"><span>Goes out</span><b>' + (later ? esc(whenFull(whenIso)) : 'Now') + '</b></div>' +
        '<div class="sum"><span>Category</span><b>' + esc(cat(d.categoryId).name) + '</b></div>' +
        '<div class="sum"><span>Goes to</span><b>' + esc(who) + '</b></div>' +
        '<div class="sum"><span>Read by</span><b>' + (d.readBy ? fullDate(d.readBy) : 'Any time') + '</b></div>' +
        '<div class="sum"><span>Comments</span><b>' + (d.askReplies ? (d.replyBy ? 'By ' + fullDate(d.replyBy) : 'On') : 'Off') + '</b></div>' +
        '<div class="sum"><span>Notify</span><b>' + esc(emailLine(d, later)) + '</b></div>';
      return sheet('<h2>' + (later ? 'Ready to schedule?' : 'Ready to post?') + '</h2><p class="sheet-title">' + esc(d.title.trim()) + '</p>' + lines +
        '<button class="btn btn-primary" data-sheet="post">' + (later ? 'Schedule it' : 'Post now') + '</button>' +
        '<button class="btn btn-ghost" data-sheet="close">Keep editing</button>');
    }
    var p = byId(d.id);
    if (!(p && p.needsRead)) return sendPost('small');
    sheet('<h2>Small fix or real change?</h2>' +
      '<button class="choice" data-sheet="small"><b>Small fix</b><span>A typo or a tidy-up. Nobody is asked to read it again.</span></button>' +
      '<button class="choice" data-sheet="real"><b>Real change</b><span>The meaning changed. Everyone reads it again and it gets an Updated tag.</span></button>' +
      '<button class="btn btn-ghost" data-sheet="close">Keep editing</button>');
  }

  function saveDraftToServer() {
    var d = state.draft; if (!d) return;
    if (!d.title.trim()) { toast('Give the draft a title first'); return focusField('f-title'); }
    sendPost('', true);
  }

  function emailLine(d, later) {
    var m = state.settings.emailMode;
    if (d.skipEmail) return 'Skipped for this post';
    if (m === 'live') return later ? 'Sent when it goes out' : 'Yes, to everyone it goes to';
    if (m === 'test') return 'Test only. The team gets nothing.';
    return 'Off for now';
  }
  function emailToast(res, word) {
    var e = res.email;
    if (!e || e.skipped || e.mode === 'off') return word;
    if (e.quota) return word + '. The email didn\'t go out: today\'s limit is used up.';
    if (e.error) return word + '. The email didn\'t send, so nudge people later.';
    if (e.mode === 'test') return e.sent ? word + '. One test email went to the test address only.' + (e.push ? ' Your phone got a sample notification.' : '') : word;
    if (e.push) { var n = e.sent + e.push; return word + ' and told ' + n + (n === 1 ? ' person' : ' people') + ' by notification or email'; }
    return e.sent ? word + ' and emailed ' + e.sent + (e.sent === 1 ? ' person' : ' people') : word;
  }

  var sending = false;
  function sendPost(change, asDraft) {
    if (sending) return;
    var d = state.draft; if (!d) return;
    var later = !asDraft && notOutYet(d) && d.when === 'later';
    if (asDraft) sheet('<div class="sheet-busy"></div>');
    sending = true;
    var box = document.querySelector('.sheet');
    if (box) box.innerHTML = '<div class="sheet-busy" role="status"><div class="sk" style="width:48px;height:48px;border-radius:50%"></div><p>' + (asDraft ? 'Saving your draft' : later ? 'Scheduling' : d.id && !d.wasStatus ? 'Saving' : 'Posting') + (d.photo ? ' and sending the photo' : '') + '</p></div>';
    api('savePost', {
      change: change || '', removePhoto: !!d.removePhoto, photo: d.photo ? { data: d.photo.data, w: d.photo.w, h: d.photo.h } : null, thumb: d.photo ? d.photo.thumb : '',
      post: { id: d.id, status: asDraft ? 'draft' : '', publishAt: later ? studioToIso(d.publishLocal) : '', authorId: d.authorId, title: d.title, body: d.body, categoryId: d.categoryId, pinned: d.pinned, needsRead: true,
        readBy: d.readBy, audience: d.audience, audienceIds: d.audienceIds, buttonText: d.buttonText,
        links: d.links, eventDate: isPromo(d.categoryId) ? d.eventDate : '', skipEmail: d.skipEmail, askReplies: !!d.askReplies, replyBy: d.askReplies ? d.replyBy : '' }
    }, 75000).then(function (res) {
      sending = false;
      closeSheet();
      if (!res || !res.ok) { toast((res && res.message) || 'That didn\'t save. Try again.'); return; }
      state.posts = res.posts || state.posts;
      if (d.photo) state.photos[res.postId] = d.photo.data; else if (d.removePhoto) delete state.photos[res.postId];
      if (!d.id) lsSet(DRAFT_KEY, '');
      state.draft = null; state.flow = null;
      saveLocalSnapshot();
      if (res.status) { // a draft or a scheduled post is not out yet, so go to the list where it waits
        goTab('bulletins', false);
        var made = byId(res.postId);
        toast(res.status === 'draft' ? 'Draft saved' : 'Scheduled for ' + (made ? whenFull(made.publishAt) : 'later'));
        return;
      }
      state.view = 'post'; state.postId = res.postId;
      replaceRoute('#/post/' + res.postId);
      render('fade'); window.scrollTo(0, 0);
      toast(res.isNew || d.wasStatus ? emailToast(res, 'Posted') : res.real ? emailToast(res, 'Saved. Everyone is asked to read it again') : 'Saved');
    }).catch(function () {
      sending = false; closeSheet();
      toast('That didn\'t send. Check your connection and try again. Your post is still here.');
    });
  }

  function archivePost() {
    var d = state.draft; if (!d || !d.id || sending) return;
    sending = true;
    api('archivePost', { postId: d.id }).then(function (res) {
      sending = false; closeSheet();
      if (!res || !res.ok) return toast((res && res.message) || 'That didn\'t work. Try again.');
      state.posts = res.posts || state.posts; state.draft = null; saveLocalSnapshot();
      goTab('bulletins', false);
      toast('Post removed');
    }).catch(function () { sending = false; closeSheet(); toast('That didn\'t work. Check your connection and try again.'); });
  }


  /* ---------- Bold and bullet buttons ---------- */

  function formatBody(kind) {
    var ta = document.getElementById('f-body'), d = state.draft;
    if (!ta || !d) return;
    var v = ta.value, a = ta.selectionStart || 0, b = ta.selectionEnd || 0, selA, selB;
    if (kind === 'bold') {
      var inner = v.slice(a, b) || 'bold text';
      v = v.slice(0, a) + '**' + inner + '**' + v.slice(b);
      selA = a + 2; selB = a + 2 + inner.length;
    } else {
      var start = v.lastIndexOf('\n', a - 1) + 1, end = v.indexOf('\n', b); if (end === -1) end = v.length;
      var block = v.slice(start, end).split('\n').map(function (l) { return /^\s*[-•*]\s+/.test(l) ? l : '- ' + l; }).join('\n');
      v = v.slice(0, start) + block + v.slice(end);
      selA = selB = start + block.length;
    }
    ta.value = v; d.body = v; d.dirty = true; saveDraft();
    ta.focus(); try { ta.setSelectionRange(selA, selB); } catch (e) {}
  }

  /* ---------- Who has read ---------- */

  function whenText(iso) {
    if (!iso) return '';
    var d = asDate(iso), time = fmt(iso, { hour: 'numeric', minute: '2-digit' });
    return dayKey(d) === dayKey(new Date()) ? 'today at ' + time : fullDate(iso);
  }

  function loadReaders(id) {
    state.readers = null;
    api('readers', { postId: id }).then(function (res) {
      if (state.postId !== id) return;
      if (res && res.ok) { state.readers = res; var p = byId(id); if (p && p.stats) { p.stats.read = res.groups.read.length; p.stats.total = res.groups.read.length + res.groups.opened.length + res.groups.notOpened.length; } }
      else state.readers = { postId: id, error: (res && res.message) || 'That didn\'t load.' };
      if (state.view === 'readers') render();
    }).catch(function () { state.readers = { postId: id, error: 'Can\'t connect right now.' }; if (state.view === 'readers') render(); });
  }
  function openReaders(id) {
    state.view = 'readers'; state.postId = id;
    pushRoute('#/readers/' + id);
    loadReaders(id);
    render('fade'); window.scrollTo(0, 0);
  }

  function renderReaders() {
    var p = byId(state.postId), r = state.readers;
    var top = '<div class="screen post-screen"><div class="post-top">' + backTop() +
      '<div class="compose-head">Who has read</div><span class="back-spacer"></span></div>' +
      '<p class="readers-title">' + esc(p ? p.title : '') + '</p>';
    if (!r) return top + '<div class="sk" style="height:86px;border-radius:20px;margin-top:16px"></div><div class="sk" style="height:64px;border-radius:18px;margin-top:26px"></div><div class="sk" style="height:64px;border-radius:18px;margin-top:10px"></div><div class="sk" style="height:64px;border-radius:18px;margin-top:10px"></div></div>';
    if (r.error) return top + '<div class="empty"><div class="bubble sm coral">' + icon('wifi-off') + '</div><div class="calm-title">' + esc(r.error) + '</div><button class="btn btn-outline sm" data-readers="' + esc(state.postId) + '" data-reload="1">Try again</button></div></div>';
    var g = r.groups, total = g.read.length + g.opened.length + g.notOpened.length, left = g.opened.length + g.notOpened.length;
    var pct = total ? Math.round(g.read.length / total * 100) : 0;
    function rows(list, kind) {
      return '<div class="rows-list">' + list.map(function (x) {
        var sub = kind === 'read' ? 'Read ' + whenText(x.at)
          : kind === 'opened' ? 'Opened ' + whenText(x.at)
          : (x.lastVisit ? 'Last in the app ' + whenText(x.lastVisit) : 'Hasn\'t opened the app yet');
        if (kind !== 'read' && x.nudgedAt) sub += ' · Nudged ' + whenText(x.nudgedAt);
        return '<div class="person-row"><span class="person-row-text"><span class="person-name">' + esc(x.name) + '</span><span class="person-sub">' + esc(sub) + '</span></span>' +
          (kind === 'read' ? '<span class="row-read">' + icon('check') + '</span>' : '<button class="mini-btn" data-nudge="' + esc(x.id) + '">Nudge</button>') + '</div>';
      }).join('') + '</div>';
    }
    function section(label, list, kind) { return list.length ? '<h2 class="section-label">' + label + ' <span class="n">' + list.length + '</span></h2>' + rows(list, kind) : ''; }
    return top +
      '<div class="tally"><div class="tally-top"><b>' + g.read.length + ' of ' + total + ' read</b><span>' + (left ? left + ' to go' : 'Everyone has read it') + '</span></div>' +
      '<div class="bar"><span style="width:' + pct + '%"></span></div></div>' +
      (left ? '<button class="btn btn-outline" data-nudge="all" style="margin-top:14px">' + icon('mail') + 'Nudge all ' + left + '</button>' : '') +
      (total ? '' : '<p class="muted" style="margin-top:16px">Nobody is in this post\'s audience right now.</p>') +
      section('Read', g.read, 'read') + section('Opened but not marked', g.opened, 'opened') + section('Not opened', g.notOpened, 'not') +
      '<p class="fine">The full record is in your Sheet, in the Reads and Views tabs.</p></div>';
  }

  var nudging = false;
  function nudge(who) {
    var r = state.readers; if (!r || !r.groups || nudging) return;
    nudging = true;
    var ids = who === 'all' ? r.groups.opened.concat(r.groups.notOpened).map(function (x) { return x.id; }) : [who];
    api('nudge', { postId: state.postId, ids: ids }).then(function (res) {
      nudging = false;
      if (!res || !res.ok) return toast((res && res.message) || 'That didn\'t send.');
      if (res.mode === 'test') return toast('Test nudge sent to the test address only. The team got nothing.');
      var now = new Date().toISOString(), g = state.readers && state.readers.groups;
      if (g) g.opened.concat(g.notOpened).forEach(function (x) { if ((res.nudged || []).indexOf(x.id) !== -1) x.nudgedAt = now; });
      if (state.view === 'readers') { var y = window.scrollY; render(); window.scrollTo(0, y); }
      toast(res.sent === 1 ? 'Nudge sent' : 'Nudged ' + res.sent + ' people');
    }).catch(function () { nudging = false; toast('That didn\'t send. Check your connection.'); });
  }

  /* ---------- Team screen (admins) ---------- */

  var ROLE_WORDS = { admin: 'Admin', poster: 'Poster', member: 'Team member' };
  var SWATCHES = ['#3F5FC0', '#7B52B9', '#4E8A6B', '#B8892B', '#C9432F', '#2E8C9A', '#C25B8E', '#5A6470'];

  function loadTeam() {
    api('team').then(function (res) {
      if (res && res.ok) applyTeam(res); else state.team = { error: (res && res.message) || 'That didn\'t load.' };
      if (state.view === 'tab' && state.tab === 'team') render();
    }).catch(function () { state.team = { error: 'Can\'t connect right now.' }; if (state.view === 'tab' && state.tab === 'team') render(); });
  }
  function applyTeam(res) {
    state.team = res;
    state.settings = res.settings || state.settings;
    state.categories = res.categories || state.categories;
    if (res.newK) { // my own link changed: switch to it so I stay signed in
      state.k = res.newK; lsSet(STORE_KEY, res.newK);
      try { history.replaceState(history.state, '', location.pathname + '?k=' + res.newK + location.hash); } catch (e) {}
    }
    saveLocalSnapshot();
  }
  function person(id) { return ((state.team && state.team.team) || []).filter(function (x) { return x.id === id; })[0]; }
  function linkFor(x) { return location.origin + location.pathname + '?k=' + x.token; }

  /* ---------- Phone notifications (this phone only) ---------- */

  var PUSH_KEY = 'vwp.push';
  var push = { on: lsGet(PUSH_KEY) === '1', busy: false, checked: false };
  /** 'ok', 'blocked', 'needs-home' (an iPhone that has not opened the app from its Home Screen), or 'none'. */
  function pushSupport() {
    var standalone = window.navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    if (ios && !standalone) return 'needs-home';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'none';
    if (Notification.permission === 'denied') return 'blocked';
    return 'ok';
  }
  function pushSection() {
    var s = pushSupport(), body;
    if (s === 'needs-home') body = '<div class="card set-group"><p>To get notifications on an iPhone, open the app from its Home Screen icon. How to add it is just below.</p></div>';
    else if (s === 'none') body = '<div class="card set-group"><p>This browser can\'t show notifications from the app.</p></div>';
    else if (s === 'blocked') body = '<div class="card set-group"><p>Notifications are blocked for this app on this phone. To allow them, open your phone\'s Settings, tap Notifications, then VW Team.</p></div>';
    else {
      checkPush();
      var busy = push.busy, shown = busy ? busy === 'on' : push.on;   // the knob moves the moment it's tapped, and pulses until it's really done
      body = '<div class="group set-group"><button class="switch-row' + (busy ? ' working' : '') + '" role="switch" aria-checked="' + !!push.on + '"' + (busy ? ' aria-busy="true"' : '') + ' data-pushtoggle="1">' +
        '<span class="switch-text"><span class="switch-label">' + 'Phone alerts' + '</span><span class="switch-hint" aria-live="polite">' +
        (busy === 'on' ? 'Turning on\u2026 a few seconds' : busy === 'off' ? 'Turning off\u2026 a few seconds' : push.on ? 'On this phone. While this is on, you get alerts instead of emails.' : 'Get alerts on this phone instead of emails.') + '</span></span>' +
        '<span class="switch' + (shown ? ' on' : '') + '"><span></span></span></button></div>';
    }
    var on = state.me.commentMail !== false;
    return '<h2 class="section-label">Notifications</h2>' + body + '<div class="group set-group set-mail"><button class="switch-row" role="switch" aria-checked="' + on + '" data-commentmail="1"><span class="switch-text"><span class="switch-label">Emails about comments</span><span class="switch-hint">' +
      (on ? 'Comments, replies and tags. Only sent while phone alerts are off.' : 'Off. Comments, replies and tags are still under the bell on Home.') + '</span></span><span class="switch' + (on ? ' on' : '') + '"><span></span></span></button></div>' +
      '<p class="set-foot">New bulletins always reach you, by alert or by email.</p>';
  }
  var mailTurn = 0;
  function setCommentMail() {
    var was = state.me.commentMail !== false, turn = ++mailTurn, me = state.me;
    var back = function (say) { if (turn !== mailTurn) return; me.commentMail = was; toast(say); if (state.tab === 'team') render(); };
    me.commentMail = !was; render();
    api('commentMail', { on: !was }, 45000).then(function (res) { if (!res || !res.ok) back('That didn\'t save. Try again.'); else saveLocalSnapshot(); }).catch(function () { back('That didn\'t save. Check your connection and try again.'); });
  }
  /** One small line on Home until this phone's notifications are on or the person closes it. Shown only where the button can work. */
  var PUSH_ASK = 'vwp.pushask';
  function pushAsk() {
    if (lsGet(PUSH_ASK) || pushSupport() !== 'ok') return '';
    checkPush();
    if (push.on) return '';
    return '<div class="push-ask"><button class="push-ask-on" data-pushtoggle="1"' + (push.busy ? ' disabled aria-busy="true"' : '') + '>' + icon('bell') + '<span>' + (push.busy ? 'Turning on\u2026' : 'Turn on notifications') + '</span></button>' +
      '<button class="push-ask-x" data-pushlater="1" aria-label="Not now">' + icon('x') + '</button></div>';
  }
  function pushReg() { return navigator.serviceWorker.getRegistration('./'); }
  function redrawSettings() { if (state.view === 'tab' && (state.tab === 'team' || state.tab === 'home')) { var y = window.scrollY; render(); window.scrollTo(0, y); } }
  /** Once per visit, make the switch match what this phone really has, and keep the server in step. */
  function checkPush() {
    if (push.checked) return; push.checked = true;
    pushReg().then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).then(function (sub) {
      var on = !!sub && Notification.permission === 'granted';
      if (on) api('pushOn', { endpoint: sub.endpoint }).catch(function () {});
      if (on !== push.on) { push.on = on; lsSet(PUSH_KEY, on ? '1' : ''); redrawSettings(); }
    }).catch(function () {});
  }
  function keyBytes(k) {
    k = String(k).replace(/-/g, '+').replace(/_/g, '/'); while (k.length % 4) k += '=';
    var raw = atob(k), out = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out;
  }
  function setPush(turnOn) {
    if (push.busy) return; push.busy = turnOn ? 'on' : 'off';
    var done = function (on, msg) { push.busy = false; push.on = on; lsSet(PUSH_KEY, on ? '1' : ''); redrawSettings(); toast(msg); };
    if (turnOn) {
      var asked = Notification.requestPermission();   // asked first, so it still counts as the person's own tap
      redrawSettings();
      Promise.resolve(asked).then(function (perm) {
        if (perm !== 'granted') { var e = new Error('perm'); e.notAllowed = true; throw e; }
        return navigator.serviceWorker.register('sw.js', { scope: './' });
      }).then(function () { return navigator.serviceWorker.ready; })
        .then(function (reg) { return api('pushKey').then(function (k) { if (!k || !k.ok || !k.key) throw new Error('key'); return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(k.key) }); }); })
        .then(function (sub) { return api('pushOn', { endpoint: sub.endpoint }).then(function (res) { if (!res || !res.ok) { try { sub.unsubscribe(); } catch (e) {} throw new Error('save'); } }); })
        .then(function () { done(true, 'Notifications are on for this phone'); })
        .catch(function (err) { done(false, err && err.notAllowed ? 'Notifications weren\'t allowed, so they\'re still off.' : 'That didn\'t work. Check your connection and try again.'); });
    } else {
      redrawSettings();
      pushReg().then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).then(function (sub) {
        if (!sub) return;
        return api('pushOff', { endpoint: sub.endpoint }).catch(function () {}).then(function () { return sub.unsubscribe(); });
      }).then(function () { done(false, 'Notifications are off for this phone'); })
        .catch(function () { done(false, 'Notifications are off for this phone'); });
    }
  }

  function mySettings() {
    var me = state.me;
    return pushSection() +
      '<div class="group set-group">' +
        '<button class="switch-row" data-setsheet="size"><span class="switch-text"><span class="switch-label">Text size</span></span><span class="set-val">' + SIZE_WORDS[curSize()] + '</span>' + icon('chevron-right') + '</button>' +
        // Once the app is opened from its Home Screen icon there is nothing left to explain, so the row goes away.
        (isInstalled() ? '' : '<button class="switch-row" data-setsheet="install"><span class="switch-text"><span class="switch-label">Add the app to your Home Screen</span><span class="switch-hint">Opens like any other app. Takes a minute.</span></span>' + icon('chevron-right') + '</button>') +
      '</div>' +
      '' +
      '<p class="fine who">Signed in as ' + esc(me.name) + ' \u00b7 ' + esc(ROLE_WORDS[me.role] || 'Team member') + (me.apprentice ? ', Apprentice' : '') + '</p>' +
      (lsGet('vwp.v') ? '<p class="fine ver">Version ' + esc(lsGet('vwp.v')) + '</p>' : '');
  }

  function renderTeam() {
    var t = state.team;
    var isAdmin = state.me.role === 'admin' && hasTools();
    if (!isAdmin) state.setTab = 'me';
    var head = '<div class="screen"><h1 class="page-title">Settings</h1>';
    if (isAdmin) head += '<div class="seg-group set-tabs"><button class="seg-btn' + (state.setTab !== 'team' ? ' on' : '') + '" data-settab="me" aria-pressed="' + (state.setTab !== 'team') + '">My settings</button><button class="seg-btn' + (state.setTab === 'team' ? ' on' : '') + '" data-settab="team" aria-pressed="' + (state.setTab === 'team') + '">Team</button></div>';
    if (state.setTab !== 'team') {
      if (hasTools()) head += '<div class="group set-group">' +
        toggle('edit', editing(), 'Edit mode', 'Turns on the pencils for Resources and Contact, and read counts. Posting works either way.').replace('data-toggle="edit"', 'data-editmode="1"') + '</div>';
      return head + mySettings() + '</div>';
    }
    if (!t) { loadTeam(); return head + '<div class="sk" style="height:56px;border-radius:16px;margin-top:22px"></div><div class="sk" style="height:64px;border-radius:18px;margin-top:26px"></div><div class="sk" style="height:64px;border-radius:18px;margin-top:10px"></div><div class="sk" style="height:64px;border-radius:18px;margin-top:10px"></div></div>'; }
    if (t.error) return head + '<div class="empty"><div class="bubble sm coral">' + icon('wifi-off') + '</div><div class="calm-title">' + esc(t.error) + '</div><button class="btn btn-outline sm" data-teamreload="1">Try again</button></div></div>';
    head += '<div style="height:22px"></div>';
    function row(x) {
      var tags = (x.role !== 'member' ? '<span class="badge">' + ROLE_WORDS[x.role] + '</span>' : '') + (x.apprentice ? '<span class="badge soft">Apprentice</span>' : '') + (x.coteach ? '<span class="badge soft">Co-teaching</span>' : '') + (x.tools ? '<span class="badge soft">Can edit</span>' : '');
      return '<button class="person-row tap" data-person-open="' + esc(x.id) + '"><span class="person-row-text"><span class="person-name">' + esc(x.name) + tags + '</span>' +
        '<span class="person-sub">' + (x.deactivated ? 'Deactivated. Link is off.' : x.lastVisit ? 'Last in the app ' + esc(whenText(x.lastVisit)) : 'Hasn\'t opened the app yet') + '</span></span>' + icon('chevron-right') + '</button>';
    }
    var on = t.team.filter(function (x) { return !x.deactivated; }), off = t.team.filter(function (x) { return x.deactivated; });
    var cats = t.categories.filter(function (c) { return !c.archived; }).map(function (c) {
      return '<button class="person-row tap" data-cat-open="' + esc(c.id) + '"><span class="dot" style="background:' + esc(c.color) + '"></span><span class="person-row-text"><span class="person-name">' + esc(c.name) + '</span></span>' + icon('pencil') + '</button>';
    }).join('');
    state.catRows = cats;
    return head +
      '<button class="btn btn-primary" data-person-add="1">' + icon('plus') + 'Add team member</button>' +
      '<button class="btn btn-outline" data-text-links="1">' + icon('message-circle') + 'Text everyone their link</button>' +
      '<h2 class="section-label">On the team <span class="n">' + on.length + '</span></h2><div class="rows-list">' + on.map(row).join('') + '</div>' +
      (off.length ? '<h2 class="section-label">Deactivated <span class="n">' + off.length + '</span></h2><div class="rows-list">' + off.map(row).join('') + '</div>' : '') +
      '<div class="group set-group" style="margin-top:26px">' + toggle('beta', state.settings.beta, 'Show the Beta tag', 'The small tag above the logo on Home.').replace('data-toggle="beta"', 'data-setting="Beta"') +
        '<button class="switch-row" data-setsheet="email"><span class="switch-text"><span class="switch-label">Email and notifications</span></span><span class="set-val">' + MODE_WORDS[t.emailMode || 'off'] + '</span>' + icon('chevron-right') + '</button>' +
        '<button class="switch-row" data-setsheet="cats"><span class="switch-text"><span class="switch-label">Categories</span></span><span class="set-val">' + t.categories.filter(function (c) { return !c.archived; }).length + '</span>' + icon('chevron-right') + '</button>' +
      '</div>' +
    '</div>';
  }

  var MODE_HINT = {
    off: 'Nothing is sent, by email or to phones. People see new posts when they open the app.',
    test: 'Every email goes only to the test address, marked as a test. A sample notification goes only to your own phone. The team gets nothing.',
    live: 'New posts, real changes, reminders, and nudges reach the team, and comments reach the person they\'re for: a notification for people who turned them on, email for everyone else.'
  };
  var MODE_WORDS = { off: 'Off', test: 'Test', live: 'Live' };
  function emailControl(t) {
    var m = t.emailMode || 'off';
    return '<div class="seg-group" style="margin-top:14px">' + [['off', 'Off'], ['test', 'Test'], ['live', 'Live']].map(function (x) {
      return '<button class="seg-btn' + (m === x[0] ? ' on' : '') + '" data-emailmode="' + x[0] + '" aria-pressed="' + (m === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<p class="fine" style="margin-top:10px">' + MODE_HINT[m] + (m === 'test' && t.testEmail ? ' Test address: ' + esc(t.testEmail) + '.' : '') +
      (m !== 'off' && t.emailsLeftToday != null ? ' Google allows ' + t.emailsLeftToday + ' more emails today.' : '') + '</p>';
  }
  function setEmailMode(m) {
    teamCall('saveSetting', { key: 'EmailMode', value: m }, function () {
      toast(m === 'live' ? 'Email is live. New posts will email the team.' : m === 'test' ? 'Email is in test mode' : 'Email is off');
    });
  }

  var DIR_WORDS = { ok: 'Listed, confirmed', needed: 'Listed, not confirmed yet', changed: 'Listed, new number not confirmed yet', disputed: 'Listed, number reported wrong and hidden', nophone: 'Listed, no mobile number' };
  function personSheet(id, note) {
    var x = person(id); if (!x) return;
    var me = x.id === state.me.id, link = linkFor(x);
    sheet('<h2>' + esc(x.name) + '</h2><p>' + esc(x.email) + '</p>' +
      '<div class="sum"><span>Role</span><b>' + ROLE_WORDS[x.role] + (x.apprentice ? ', Apprentice' : '') + '</b></div>' +
      '<div class="sum"><span>Last in the app</span><b>' + (x.lastVisit ? esc(whenText(x.lastVisit)) : 'Not yet') + '</b></div>' +
      '<div class="sum"><span>Link emailed</span><b>' + (x.linkSentAt ? esc(whenText(x.linkSentAt)) : 'Not yet') + '</b></div>' +
      (DIR_WORDS[x.directory] ? '<div class="sum"><span>Team directory</span><b>' + DIR_WORDS[x.directory] + '</b></div>' : '') +
      (x.deactivated
        ? '<p class="note">Deactivated. Their link is off and their read history is kept.</p><button class="btn btn-primary" data-sheet="reactivate" data-arg="' + esc(x.id) + '">Reactivate</button>'
        : (note ? '<p class="note">' + esc(note) + '</p>' : '') +
          '<div class="linkbox">' + esc(link.replace(/^https?:\/\//, '')) + '</div>' +
          '<button class="btn btn-primary" data-sheet="copy" data-arg="' + esc(x.id) + '">' + icon('copy') + 'Copy link</button>' +
          '<button class="btn btn-outline" data-sheet="emaillink" data-arg="' + esc(x.id) + '">' + icon('mail') + (state.team && state.team.emailMode === 'test' ? 'Email it (test, goes to you)' : state.team && state.team.emailMode === 'off' ? 'Email it (email is off)' : 'Email it') + '</button>' +
          '<div class="sheet-links"><button data-sheet="editperson" data-arg="' + esc(x.id) + '">Edit details</button><button data-sheet="asknewlink" data-arg="' + esc(x.id) + '">New link</button>' +
          (me ? '' : '<button class="red" data-sheet="askdeactivate" data-arg="' + esc(x.id) + '">Deactivate</button>') + '</div>') +
      '<button class="btn btn-ghost" data-sheet="close">Done</button>');
  }

  // Texting everyone their link: each button opens Messages with the number, the words and that person's own link filled in.
  // The app never sends anything. Which ones were opened is remembered on this device only.
  var TEXTED_KEY = 'vwp.texted';
  function texted() { return lsGet(TEXTED_KEY).split(',').filter(Boolean); }
  function linkText(x) {
    return 'Hi ' + x.firstName + ', our team app is ready! This is your own link, so please don\'t share it.\n\n' + linkFor(x) +
      '\n\niPhone: open it in Safari, tap Share, then Add to Home Screen.\nAndroid: open it in Chrome, tap the menu, then Add to Home screen or Install. If it asks again, tap Install.\nAfter that, just tap the icon.\n\nHave a look around and try everything! To share what you think of the app, open Bulletins and reply to "Tell us what you think of the app". If you can\'t get in, text me. ' + state.me.firstName;
  }
  function textLinksSheet() {
    var done = texted(), list = state.team.team.filter(function (x) { return !x.deactivated && x.id !== state.me.id; });
    sheet('<h2>Text everyone their link</h2><p>Tap Text, then send it from Messages. Nothing goes out until you press send.</p><div class="tl-list">' +
      list.map(function (x) {
        var opened = done.indexOf(x.id) !== -1;
        return '<div class="tl-row"><span class="person-row-text"><span class="person-name">' + esc(x.name) + '</span><span class="person-sub">' +
          (x.lastVisit ? 'Has opened the app' : !x.mobile ? 'No mobile number on file' : opened ? 'Text started' : 'Not texted yet') + '</span></span>' +
          (x.mobile ? '<a class="btn ' + (opened ? 'btn-outline' : 'btn-primary') + ' sm" data-sheet="texted" data-arg="' + esc(x.id) + '" aria-label="Text ' + esc(x.name) + '" href="sms:' + esc(x.mobile) + '?&body=' + encodeURIComponent(linkText(x)) + '" target="_blank" rel="noopener">' + (opened ? 'Again' : 'Text') + '</a>' : '') + '</div>';
      }).join('') + '</div><button class="btn btn-ghost" data-sheet="close">Done</button>');
  }

  function personForm(id) {
    var x = id ? person(id) : null;
    state.personForm = { id: id || '', role: x ? x.role : 'member', apprentice: x ? x.apprentice : false, coteach: x ? !!x.coteach : false, tools: x ? !!x.tools : false };
    var f = state.personForm;
    sheet('<h2>' + (x ? 'Edit details' : 'Add team member') + '</h2>' +
      '<label class="lbl" for="pf-name" style="margin-top:6px">Name</label><input class="input" id="pf-name" autocomplete="off" placeholder="First and last name" value="' + esc(x ? x.name : '') + '">' +
      '<label class="lbl" for="pf-email">Email</label><input class="input" id="pf-email" type="email" inputmode="email" autocapitalize="off" autocorrect="off" autocomplete="off" placeholder="name@example.com" value="' + esc(x ? x.email : '') + '">' +
      (x && x.mobile === undefined ? '' : '<label class="lbl" for="pf-mobile">Mobile number</label><input class="input" id="pf-mobile" type="tel" inputmode="tel" autocomplete="off" placeholder="(443) 555-0100" value="' + esc(x && x.mobile ? fmtPhone(x.mobile) : '') + '">' +
        '<p class="fine" style="margin-top:8px">A new number shows in the directory right away. Change it in Arketa too.</p>' +
        '<label class="lbl" for="pf-title">Title <span class="opt">optional</span></label><input class="input" id="pf-title" maxlength="60" autocomplete="off" placeholder="Studio Manager" value="' + esc(x ? x.title || '' : '') + '">') +
      '<div class="lbl">Role</div><div class="seg-group" id="pf-role">' + ['member', 'poster', 'admin'].map(function (r) {
        return '<button class="seg-btn' + (f.role === r ? ' on' : '') + '" data-prole="' + r + '" aria-pressed="' + (f.role === r) + '">' + ROLE_WORDS[r] + '</button>'; }).join('') + '</div>' +
      '<p class="fine" id="pf-rolehint" style="margin-top:8px">' + roleHint(f.role) + '</p>' +
      '<div class="group" style="margin-top:14px"><button class="switch-row" role="switch" aria-checked="' + f.apprentice + '" data-papp="1"><span class="switch-text"><span class="switch-label">In the Apprentices group</span></span><span class="switch' + (f.apprentice ? ' on' : '') + '"><span></span></span></button>' +
      '<button class="switch-row" role="switch" aria-checked="' + (f.apprentice && f.coteach) + '" data-pco="1"' + (f.apprentice ? '' : ' hidden') + '><span class="switch-text"><span class="switch-label">Co-teaching sign-up</span><span class="switch-hint">Switch on when this apprentice is ready to co-teach. They get the sign-up on their Home screen.</span></span><span class="switch' + (f.apprentice && f.coteach ? ' on' : '') + '"><span></span></span></button>' +
      '</div>' +
      '<button class="btn btn-primary" data-sheet="saveperson" style="margin-top:14px">' + (x ? 'Save' : 'Add and create their link') + '</button><button class="btn btn-ghost" data-sheet="' + (x ? 'backtoperson' : 'close') + '" data-arg="' + esc(id || '') + '">Cancel</button>');
  }
  function roleHint(r) {
    return r === 'admin' ? 'Admins can post, edit Resources and the studio number, and manage this Team screen.' : r === 'poster' ? 'Posters can write posts and see who read their own. Nothing else.' : 'Team members read posts and mark them as read. They can\'t post.';
  }

  function catForm(id) {
    var c = id ? cat(id) : null;
    state.catForm = { id: id || '', color: c ? c.color : SWATCHES[5] };
    sheet('<h2>' + (c ? 'Edit category' : 'Add a category') + '</h2>' +
      '<label class="lbl" for="cf-name" style="margin-top:6px">Name</label><input class="input" id="cf-name" maxlength="28" autocomplete="off" value="' + esc(c ? c.name : '') + '">' +
      '<div class="lbl">Color</div><div class="swatches" id="cf-colors">' + SWATCHES.concat(c && SWATCHES.indexOf(c.color) === -1 ? [c.color] : []).map(function (col) {
        return '<button class="swatch' + (state.catForm.color === col ? ' on' : '') + '" data-swatch="' + col + '" style="background:' + col + '" aria-label="Color ' + col + '">' + icon('check') + '</button>'; }).join('') + '</div>' +
      '<button class="btn btn-primary" data-sheet="savecat" style="margin-top:14px">Save</button>' +
      (c ? '<div class="sheet-links"><button class="red" data-sheet="retirecat" data-arg="' + esc(id) + '">Retire this category</button></div>' : '') +
      '<button class="btn btn-ghost" data-sheet="close">Cancel</button>');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); } finally { ta.remove(); }
    });
  }

  var teamBusy = false;
  // The button that was just tapped, so a slow save can show it is working.
  var lastTap = null;
  document.addEventListener('click', function (e) { lastTap = e.target.closest ? e.target.closest('button') : null; }, true);
  function teamCall(action, data, then) {
    if (teamBusy) return; teamBusy = true;
    var b = lastTap && document.contains(lastTap) ? lastTap : null;
    if (b) { b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true'); }
    var idle = function () { teamBusy = false; if (b) { b.classList.remove('is-busy'); b.removeAttribute('aria-busy'); } };
    api(action, data).then(function (res) {
      idle();
      if (!res || !res.ok) return toast((res && res.message) || 'That didn\'t work. Try again.');
      applyTeam(res);
      if (state.view === 'tab' && state.tab === 'team') { var y = window.scrollY; render(); window.scrollTo(0, y); }
      then(res);
      refresh(); // keeps the people list for posting in step
    }).catch(function () { idle(); toast('That didn\'t work. Check your connection and try again.'); });
  }

  var emailingLink = false;
  function teamSheetAction(what, arg) {
    var x = arg ? person(arg) : null, first = x ? x.firstName : '';
    if (what === 'copy') { copyText(linkFor(x)).then(function () { toast('Link copied. Paste it into a text or email to ' + first + '.'); }, function () { toast('Couldn\'t copy. Press and hold the link to copy it.'); }); return true; }
    if (what === 'texted') {
      if (texted().indexOf(arg) === -1) lsSet(TEXTED_KEY, texted().concat(arg).join(','));
      setTimeout(function () { var s = document.querySelector('.sheet'), y = s ? s.scrollTop : 0; textLinksSheet(); s = document.querySelector('.sheet'); if (s) s.scrollTop = y; }, 600); // after Messages has opened
      return true;
    }
    if (what === 'emaillink') {
      if (emailingLink) return true;
      emailingLink = true;
      api('emailLink', { id: arg }).then(function (res) {
        emailingLink = false;
        if (!res || !res.ok) return toast((res && res.message) || 'That didn\'t send.');
        applyTeam(res);
        toast(res.mode === 'test' ? 'Test email sent to the test address only. ' + first + ' got nothing.' : 'Link emailed to ' + first);
        if (res.mode !== 'test') personSheet(arg);
      }).catch(function () { emailingLink = false; toast('That didn\'t send.'); });
      return true;
    }
    if (what === 'golive') { closeSheet(); setEmailMode('live'); return true; }
    if (what === 'editperson') { personForm(arg); return true; }
    if (what === 'backtoperson') { personSheet(arg); return true; }
    if (what === 'asknewlink') {
      sheet('<h2>Give ' + esc(first) + ' a new link?</h2><p>' + (arg === state.me.id ? 'This is your own link. This phone will switch to the new one right away. Your other devices and your home screen icon will need the new link.' : 'Their current link stops working right away. You\'ll need to send them the new one.') + '</p>' +
        '<button class="btn btn-primary" data-sheet="newlink" data-arg="' + esc(arg) + '">Make a new link</button><button class="btn btn-ghost" data-sheet="backtoperson" data-arg="' + esc(arg) + '">Cancel</button>');
      return true;
    }
    if (what === 'newlink') { teamCall('newLink', { id: arg }, function () { personSheet(arg, 'New link is ready. The old one no longer works.'); }); return true; }
    if (what === 'askdeactivate') {
      sheet('<h2>Deactivate ' + esc(first) + '?</h2><p>Their link stops working and they come off the read counts. Their read history stays, and you can reactivate them later.</p>' +
        '<button class="btn btn-danger" data-sheet="deactivate" data-arg="' + esc(arg) + '">Deactivate</button><button class="btn btn-ghost" data-sheet="backtoperson" data-arg="' + esc(arg) + '">Cancel</button>');
      return true;
    }
    if (what === 'deactivate') { teamCall('setActive', { id: arg, active: false }, function () { closeSheet(); toast(first + ' is deactivated'); }); return true; }
    if (what === 'reactivate') { teamCall('setActive', { id: arg, active: true }, function () { personSheet(arg, 'Reactivated. Their link works again.'); }); return true; }
    if (what === 'saveperson') {
      var f = state.personForm, name = document.getElementById('pf-name').value, email = document.getElementById('pf-email').value;
      if (name.trim().length < 2) { toast('Add their name'); return true; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { toast('That email doesn\'t look right'); return true; }
      var who = { id: f.id, name: name, email: email, role: f.role, apprentice: f.apprentice, coteach: f.apprentice && f.coteach, tools: f.role !== 'member' };
      if (document.getElementById('pf-mobile')) { who.mobile = document.getElementById('pf-mobile').value; who.title = document.getElementById('pf-title').value; }
      teamCall('savePerson', { person: who }, function (res) {
        personSheet(res.personId, res.added ? 'Added. Copy their link and send it to them.' : 'Saved.');
      });
      return true;
    }
    if (what === 'savecat') {
      var cf = state.catForm, cname = document.getElementById('cf-name').value;
      if (!cname.trim()) { toast('Give the category a name'); return true; }
      teamCall('saveCategory', { category: { id: cf.id, name: cname, color: cf.color } }, function () { closeSheet(); toast('Category saved'); });
      return true;
    }
    if (what === 'retirecat') {
      var c = cat(arg);
      teamCall('saveCategory', { category: { id: arg, name: c.name, color: c.color, archived: true } }, function () { closeSheet(); toast('Category retired. Old posts keep it.'); });
      return true;
    }
    return false;
  }

  function stage4Click(e) {
    if (e.target.closest('[data-text-links]')) return textLinksSheet();
    var t = e.target.closest('[data-settab],[data-ptools],[data-editmode],[data-commentmail],[data-pushtoggle],[data-pushlater],[data-contact-edit],[data-size],[data-setsheet],[data-emailmode],[data-res-edit],[data-res-add],[data-res-clear],[data-rcat],[data-rsec],[data-raud],[data-rkind],[data-readers],[data-nudge],[data-person-open],[data-person-add],[data-cat-open],[data-setting],[data-teamreload],[data-prole],[data-papp],[data-pco],[data-swatch]');
    if (!t) return false;
    if (t.hasAttribute('data-settab')) { state.setTab = t.getAttribute('data-settab'); if (state.setTab === 'team') state.team = null; render(); window.scrollTo(0, 0); return true; }
    if (t.hasAttribute('data-ptools')) {
      state.personForm.tools = !state.personForm.tools;
      t.setAttribute('aria-checked', state.personForm.tools); t.querySelector('.switch').classList.toggle('on', state.personForm.tools);
      return true;
    }
    if (t.hasAttribute('data-editmode')) {
      var turnOn = !editing(); lsSet(EDIT_KEY, turnOn ? '1' : '');
      var yy = window.scrollY; render(); window.scrollTo(0, yy);
      toast(turnOn ? 'Edit mode is on. Editing tools are showing.' : 'Edit mode is off. This is what the team sees.');
      return true;
    }
    if (t.hasAttribute('data-commentmail')) { setCommentMail(); return true; }
    if (t.hasAttribute('data-pushtoggle')) { setPush(!push.on); return true; }
    if (t.hasAttribute('data-pushlater')) { lsSet(PUSH_ASK, '1'); redrawSettings(); toast('You can turn them on any time in Settings'); return true; }
    if (t.hasAttribute('data-contact-edit')) { contactForm(); return true; }
    if (t.hasAttribute('data-setsheet')) { setSheet(t.getAttribute('data-setsheet')); return true; }
    if (t.hasAttribute('data-size')) {
      lsSet(SIZE_KEY, t.getAttribute('data-size')); applySize(); render();
      // The picker sits in a sheet above the screen, so its buttons are updated in place and keep focus.
      [].forEach.call(document.querySelectorAll('.sheet [data-size]'), function (b) { var on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      return true;
    }
    if (t.hasAttribute('data-emailmode')) {
      var em = t.getAttribute('data-emailmode');
      if (em === (state.team && state.team.emailMode)) return true;
      if (em === 'live') {
        sheet('<h2>Turn on email and notifications to the team?</h2><p>From now on, new posts, real changes, comments, reminders, and nudges will reach real team members, by phone notification or email. Nothing already posted gets sent.</p>' +
          '<button class="btn btn-primary" data-sheet="golive">Turn it on</button><button class="btn btn-ghost" data-sheet="close">Not yet</button>');
      } else { closeSheet(); setEmailMode(em); }
      return true;
    }
    if (t.hasAttribute('data-res-edit')) return resForm(t.getAttribute('data-res-edit')), true;
    if (t.hasAttribute('data-res-add')) return resForm(''), true;
    if (t.hasAttribute('data-res-clear')) { state.resSearch = ''; render(); return true; }
    if (t.hasAttribute('data-rsec')) {
      state.resForm.section = t.getAttribute('data-rsec'); document.getElementById('rf-newsec').value = '';
      [].forEach.call(document.querySelectorAll('#rf-secs .chip'), function (b) { b.classList.toggle('on', b === t); });
      return true;
    }
    if (t.hasAttribute('data-rcat')) {
      state.resCat = t.getAttribute('data-rcat');
      var rl = document.getElementById('res-list'); if (rl) rl.innerHTML = resourceList();
      return true;
    }
    if (t.hasAttribute('data-raud')) {
      state.resForm.audience = t.getAttribute('data-raud');
      [].forEach.call(document.querySelectorAll('#rf-aud .chip'), function (b) { b.classList.toggle('on', b === t); b.setAttribute('aria-pressed', String(b === t)); });
      return true;
    }
    if (t.hasAttribute('data-rkind')) {
      var k = t.getAttribute('data-rkind'); state.resForm.kind = state.resForm.kind === k ? '' : k;
      [].forEach.call(document.querySelectorAll('#rf-kind .chip'), function (b) { var o = b.getAttribute('data-rkind') === state.resForm.kind; b.classList.toggle('on', o); b.setAttribute('aria-pressed', String(o)); });
      return true;
    }
    if (t.hasAttribute('data-readers')) { if (t.hasAttribute('data-reload')) { loadReaders(state.postId); render(); } else openReaders(t.getAttribute('data-readers')); }
    else if (t.hasAttribute('data-nudge')) nudge(t.getAttribute('data-nudge'));
    else if (t.hasAttribute('data-person-open')) personSheet(t.getAttribute('data-person-open'));
    else if (t.hasAttribute('data-person-add')) personForm('');
    else if (t.hasAttribute('data-cat-open')) catForm(t.getAttribute('data-cat-open'));
    else if (t.hasAttribute('data-teamreload')) { state.team = null; render(); }
    else if (t.hasAttribute('data-setting')) {
      var val = !state.settings.beta; state.settings.beta = val; render();
      teamCall('saveSetting', { key: 'Beta', value: val }, function () { toast(val ? 'Beta tag is on' : 'Beta tag is off'); });
    }
    else if (t.hasAttribute('data-prole')) {
      state.personForm.role = t.getAttribute('data-prole');
      [].forEach.call(document.querySelectorAll('#pf-role .seg-btn'), function (b) { b.classList.toggle('on', b === t); b.setAttribute('aria-pressed', String(b === t)); });
      document.getElementById('pf-rolehint').textContent = roleHint(state.personForm.role);
    }
    else if (t.hasAttribute('data-papp')) {
      state.personForm.apprentice = !state.personForm.apprentice;
      t.setAttribute('aria-checked', state.personForm.apprentice); t.querySelector('.switch').classList.toggle('on', state.personForm.apprentice);
      var co = document.querySelector('[data-pco]');
      if (co) { co.hidden = !state.personForm.apprentice; if (!state.personForm.apprentice) { state.personForm.coteach = false; co.setAttribute('aria-checked', false); co.querySelector('.switch').classList.remove('on'); } }
    }
    else if (t.hasAttribute('data-pco')) {
      state.personForm.coteach = !state.personForm.coteach;
      t.setAttribute('aria-checked', state.personForm.coteach); t.querySelector('.switch').classList.toggle('on', state.personForm.coteach);
    }
    else if (t.hasAttribute('data-swatch')) {
      state.catForm.color = t.getAttribute('data-swatch');
      [].forEach.call(document.querySelectorAll('#cf-colors .swatch'), function (b) { b.classList.toggle('on', b === t); });
    }
    return true;
  }


  /* ---------- Resources ---------- */

  // Who sees a resource. The server decides from each person's Arketa role; these are only the words for the editor.
  var AUD_WORDS = { everyone: 'Everyone', studio: 'Studio team', instructors: 'Instructors', apprentices: 'Apprentices', leadership: 'Leadership', admins: 'Leadership' };
  var AUD_ORDER = ['everyone', 'studio', 'instructors', 'apprentices', 'leadership'];
  var KIND_WORDS = { video: 'Video', document: 'Document', spreadsheet: 'Spreadsheet', form: 'Form', folder: 'Folder', link: 'Link' };
  var KIND_ICONS = { video: 'circle-play', document: 'file-text', spreadsheet: 'sheet', form: 'clipboard-list', folder: 'folder', link: 'external-link' };
  function resIcon(r) {
    if (KIND_ICONS[r.kind]) return KIND_ICONS[r.kind];
    var u = r.url, t = (r.title + ' ' + r.section).toLowerCase();
    if (/docs\.google\.com\/forms|forms\.gle/.test(u) || /\b(form|quiz|sign up)\b/.test(t)) return 'clipboard-list';
    if (/\/spreadsheets\//.test(u)) return 'sheet';
    if (/\/folders\//.test(u) || /\bdrive\b/.test(r.title.toLowerCase())) return 'folder';
    if (/video|recording/.test(t)) return 'circle-play';
    if (/docs\.google\.com\/document|drive\.google\.com\/file/.test(u)) return 'file-text';
    return 'external-link';
  }
  function sections() {
    var out = [];
    state.resources.forEach(function (r) { if (out.indexOf(r.section) === -1) out.push(r.section); });
    return out;
  }
  function resourceList() {
    var admin = state.me.role === 'admin' && editing(), q = state.resSearch.trim().toLowerCase();
    // Studio Today has its own tab, so Resources leaves it out (owner, 2026-12-21). Admins in Edit mode still see the entry,
    // because the Studio tab and the Home band depend on it: removing it would remove both.
    var list = state.resources.filter(function (r) { return (admin || (r.url && r.screen !== 'today')) && (!q || (r.title + ' ' + r.section + ' ' + (r.about || '') + ' ' + (r.words || '')).toLowerCase().indexOf(q) !== -1); });
    if (!list.length) {
      return '<div class="empty"><div class="bubble sm">' + icon(q ? 'search' : 'layout-grid') + '</div><div class="calm-title">' + (q ? 'Nothing matches' : 'No resources yet') + '</div>' +
        '<div class="calm-sub">' + (q ? 'Try a shorter word, or ask the studio where it lives.' : 'Forms, documents, and links will show up here.') + '</div>' + (q ? '<button class="btn btn-outline sm" data-res-clear="1">Show everything</button>' : '') + '</div>';
    }
    // Category buttons: only when there is more than one category to choose from, and not while searching (search covers every category).
    var cats = sections().filter(function (sec) { return list.some(function (r) { return r.section === sec; }); });
    var cur = !q && cats.indexOf(state.resCat) !== -1 ? state.resCat : '';
    var html = !q && cats.length > 1 ? '<div class="chips res-cats" role="group" aria-label="Categories">' + [''].concat(cats).map(function (c) {
      return '<button class="chip' + (cur === c ? ' on' : '') + '" data-rcat="' + esc(c) + '" aria-pressed="' + (cur === c) + '">' + (c ? esc(c) : 'All') + '</button>';
    }).join('') + '</div>' : '';
    cats.forEach(function (sec) {
      if (cur && sec !== cur) return;
      var rows = list.filter(function (r) { return r.section === sec; });
      html += '<h2 class="section-label">' + esc(sec) + ' <span class="n">' + rows.length + '</span></h2><div class="rows-list">' + rows.map(function (r) {
        var badge = admin && r.audience !== 'everyone' ? '<span class="badge soft">' + (AUD_WORDS[r.audience] || 'Leadership') + ' only</span>' : '';
        var opens = ({ coteach: ['data-coteach', 'Who has claimed which classes'], progress: ['data-progress', 'Hours, meetings and co-teaching'] })[r.screen];
        var sub = opens ? (r.about ? esc(r.about) : opens[1]) : [KIND_WORDS[r.kind] || '', r.about ? esc(r.about) : ''].filter(String).join(' \u00b7 ');
        var edit = admin ? '<button class="res-edit" data-res-edit="' + esc(r.id) + '" aria-label="Edit ' + esc(r.title) + '">' + icon('pencil') + '</button>' : '';
        if (!r.url) { // only admins ever receive these
          return '<div class="res-item"><button class="res-row todo-link" data-res-edit="' + esc(r.id) + '">' + icon('link') +
            '<span class="res-text"><span class="res-title">' + esc(r.title) + '</span><span class="res-sub"><span class="pill pill-coral">Needs a link</span>Hidden from the team until it has one</span></span></button></div>';
        }
        var inner = icon(resIcon(r)) + '<span class="res-text"><span class="res-title">' + esc(r.title) + badge + '</span>' + (sub ? '<span class="res-sub">' + sub + '</span>' : '') + '</span>' + (admin ? '' : icon('chevron-right'));
        // The server marks an entry that now opens a screen inside the app.
        if (r.screen === 'today') return '<div class="res-item"><button class="res-row" data-today="1">' + inner + '</button>' + edit + '</div>';
        if (opens) return '<div class="res-item"><button class="res-row" ' + opens[0] + '="1">' + inner + '</button>' + edit + '</div>';
        return '<div class="res-item"><a class="res-row" href="' + esc(safeUrl(r.url)) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>' + edit + '</div>';
      }).join('') + '</div>';
    });
    return html;
  }
  function renderResources() {
    return '<div class="screen"><h1 class="page-title">Resources</h1>' +
      '<label class="search">' + icon('search') + '<input id="res-search" type="search" enterkeyhint="search" autocomplete="off" placeholder="Search resources" aria-label="Search resources" value="' + esc(state.resSearch) + '"></label>' +
      (state.me.role === 'admin' && editing() ? '<button class="btn btn-outline" data-res-add="1" style="margin-top:14px">' + icon('plus') + 'Add a resource</button>' : '') +
      '<div id="res-list">' + resourceList() + '</div></div>';
  }

  function resForm(id) {
    var r = id ? state.resources.filter(function (x) { return x.id === id; })[0] : null;
    var secs = sections();
    state.resForm = { id: id || '', section: r ? r.section : (secs[0] || ''), audience: r ? (r.audience === 'admins' ? 'leadership' : r.audience) : 'everyone', kind: r ? r.kind || '' : '' };
    var f = state.resForm;
    sheet('<h2>' + (r ? 'Edit resource' : 'Add a resource') + '</h2>' +
      '<label class="lbl" for="rf-title" style="margin-top:6px">Name</label><input class="input" id="rf-title" maxlength="80" autocomplete="off" value="' + esc(r ? r.title : '') + '">' +
      '<label class="lbl" for="rf-url">Link <span class="opt">leave empty to add later</span></label><input class="input" id="rf-url" inputmode="url" autocapitalize="off" autocorrect="off" autocomplete="off" placeholder="https://" value="' + esc(r ? r.url : '') + '">' +
      '<label class="lbl" for="rf-about">What it\'s for <span class="opt">optional</span></label><input class="input" id="rf-about" maxlength="120" autocomplete="off" placeholder="One line the team sees under the name" value="' + esc(r ? r.about || '' : '') + '">' +
      '<label class="lbl" for="rf-words">Search words <span class="opt">optional</span></label><input class="input" id="rf-words" maxlength="200" autocapitalize="off" autocomplete="off" placeholder="closing, lock up, end of day" value="' + esc(r ? r.words || '' : '') + '">' +
      '<p class="fine" style="margin-top:6px">Other words people might type when looking for this. The team doesn\'t see them.</p>' +
      '<div class="lbl">Category</div><div class="chips wrap" id="rf-secs">' + secs.map(function (x) { return '<button class="chip' + (f.section === x ? ' on' : '') + '" data-rsec="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>' +
      '<input class="input" id="rf-newsec" maxlength="40" autocomplete="off" placeholder="Or type a new category" style="margin-top:8px">' +
      '<div class="lbl">What it is <span class="opt">optional</span></div><div class="chips wrap" id="rf-kind">' + Object.keys(KIND_WORDS).map(function (k) { return '<button class="chip' + (f.kind === k ? ' on' : '') + '" data-rkind="' + k + '" aria-pressed="' + (f.kind === k) + '">' + KIND_WORDS[k] + '</button>'; }).join('') + '</div>' +
      '<div class="lbl">Who sees it</div><div class="chips wrap" id="rf-aud">' + AUD_ORDER.map(function (a) { return '<button class="chip' + (f.audience === a ? ' on' : '') + '" data-raud="' + a + '" aria-pressed="' + (f.audience === a) + '">' + AUD_WORDS[a] + '</button>'; }).join('') + '</div>' +
      '<p class="fine" style="margin-top:6px">Set by each person\'s role in Arketa. Studio team: instructors and the front desk iPad. Instructors: everyone who teaches. Apprentices: the Apprentices group and leadership. Leadership: Admin and Lead Instructor.</p>' +
      '<button class="btn btn-primary" data-sheet="saveres" style="margin-top:14px">Save</button>' +
      (r ? '<div class="sheet-links"><button class="red" data-sheet="removeres">Remove this resource</button></div>' : '') +
      '<button class="btn btn-ghost" data-sheet="close">Cancel</button>');
  }
  var resBusy = false;
  function saveResource(remove) {
    var f = state.resForm; if (!f || resBusy) return;
    var title = document.getElementById('rf-title').value.trim(), url = document.getElementById('rf-url').value.trim();
    var section = document.getElementById('rf-newsec').value.trim() || f.section;
    if (!title) return toast('Give it a name');
    if (!section) return toast('Pick a category');
    if (url && !/^https:\/\/\S+$/i.test(url)) return toast('Links need to start with https://');
    resBusy = true;
    api('saveResource', { resource: { id: f.id, title: title, url: url, section: section, audience: f.audience, kind: f.kind || '', archived: !!remove, about: document.getElementById('rf-about').value.trim(), words: document.getElementById('rf-words').value.trim() } }).then(function (res) {
      resBusy = false;
      if (!res || !res.ok) return toast((res && res.message) || 'That didn\'t save. Try again.');
      state.resources = res.resources; saveLocalSnapshot(); closeSheet();
      if (state.view === 'tab' && state.tab === 'resources') { var y = window.scrollY; render(); window.scrollTo(0, y); }
      toast(remove ? 'Resource removed' : url ? 'Saved' : 'Saved. It stays hidden from the team until it has a link.');
    }).catch(function () { resBusy = false; toast('That didn\'t save. Check your connection and try again.'); });
  }

  /* ---------- Contact ---------- */

  // The studio's request form in Arketa. A public form page: no sign-in, nothing private in the address.
  var REQUEST_FORM = 'https://villagewestpilates.w.arketa.com/form/ekbE897UCdAStTJH1VSF';

  function fmtPhone(p) {
    var d = String(p).replace(/\D/g, '');
    if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
    return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(p);
  }
  function contactAdmin() { return state.me.role === 'admin' && editing(); }
  function studioLine() { return state.contacts[0] || null; }
  function studioSms(text) { var c = studioLine(); return c ? 'sms:' + c.phone + (text ? '?&body=' + encodeURIComponent(text) : '') : ''; }

  function renderContact() {
    var line = studioLine();
    return '<div class="screen contact"><h1 class="page-title">Contact</h1>' +
      (contactAdmin() ? '<button class="contact-form-link muted" data-contact-edit="0">Edit the studio number</button>' : '') +
      directoryPart() + '</div>' +
      // Sits just above the tabs, within reach of either thumb. The screen leaves room for it, so it never covers the list.
      '<div class="studio-bar"><div class="studio-acts">' +
      '<a class="btn btn-outline" href="' + REQUEST_FORM + '" target="_blank" rel="noopener">' + icon('clipboard-list') + '<span>Requests + Ideas</span></a>' +
      // Last on purpose: on the right side by side, and at the bottom when stacked, so it's the easier one to reach (owner, 2026-12-28).
      (line ? '<a class="btn btn-primary" href="' + esc(studioSms()) + '" target="_blank" rel="noopener">' + icon('message-circle') + '<span>Text the studio</span></a>' : '') + '</div></div>';
  }
  /** Side by side when both labels fit, one above the other when they don't. The screen needs to know which, to leave enough room. */
  function fitStudioBar() {
    var bar = app.querySelector('.studio-bar'), b = bar ? bar.querySelectorAll('.btn') : [];
    if (bar) bar.classList.toggle('stacked', b.length > 1 && b[1].getBoundingClientRect().top >= b[0].getBoundingClientRect().bottom);
  }
  window.addEventListener('resize', fitStudioBar);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitStudioBar);

  /* ---------- Team directory ---------- */

  // Names, numbers and portraits are asked for each time and held in memory only. They are never saved on the phone,
  // and anything that goes wrong clears them, so an old list is never shown in place of the current one.
  var DIR_KEEP = 5 * 60 * 1000;   // how long a list may stay on screen while a new one is fetched
  var dirTurn = 0, dirLater = false;
  function dirState() { return (state.me && state.me.directory) || ''; }
  function dirWaiting() { return ['needed', 'changed', 'nophone', 'disputed'].indexOf(dirState()) !== -1; }
  function onContact() { return state.view === 'tab' && state.tab === 'contact'; }
  function dirRedraw() { if (onContact() || state.view === 'dirsetup') { var y = window.scrollY; render(); window.scrollTo(0, y); } }

  /** One round portrait for the whole app: a photo when there is one that loads, otherwise initials. */
  function portrait(p, size) {
    var parts = String(p.name || '').trim().split(/\s+/), letters = (parts[0] || '').charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '');
    return '<span class="portrait' + (size ? ' ' + size : '') + '" aria-hidden="true"><span>' + esc(letters.toUpperCase()) + '</span>' +
      (/^data:image\/(jpeg|png|webp);base64,/.test(p.photo || '') ? '<img src="' + esc(p.photo) + '" alt="">' : '') + '</span>';
  }
  // A photo that doesn't load takes itself away and leaves the initials.
  document.addEventListener('error', function (e) { var i = e.target; if (i && i.tagName === 'IMG' && i.parentNode && i.parentNode.classList.contains('portrait')) i.remove(); }, true);

  /** Opening data can say the person may no longer see the directory. Then what is on screen goes. */
  function dirWatch() {
    if (dirState() !== 'ok' && state.dir) { state.dir = null; dirTurn++; if (document.querySelector('.dir-sheet')) closeSheet(); }
    else if (dirState() === 'ok' && !state.dir && onContact()) loadDir();
  }

  function loadDir(retry) {
    if (dirState() !== 'ok') { state.dir = null; return; }
    if (state.dir && (state.dir.error || Date.now() - state.dir.at > DIR_KEEP)) state.dir = null;
    var turn = ++dirTurn, k = state.k;
    var fail = function () { state.dir = { error: true }; if (document.querySelector('.dir-sheet')) closeSheet(); dirRedraw(); };
    if (retry) dirRedraw();
    api('directory').then(function (res) {
      if (turn !== dirTurn || k !== state.k || !state.me) return;
      if (res && res.code === 'auth') return lostAccess();
      if (res && res.directory) { state.me.directory = res.directory; dirWatch(); state.dir = null; return dirRedraw(); }
      if (!res || !res.ok) return fail();
      state.dir = { at: Date.now(), people: dirSort(res.people || []) };
      var open = document.querySelector('.dir-sheet');
      if (open && !state.dir.people.some(function (p) { return p.name + p.phone === open.getAttribute('data-who'); })) closeSheet();
      dirRedraw();
    }).catch(function () { if (turn === dirTurn && state.me) fail(); });
  }
  /** One list, by first name, then last. */
  function dirSort(list) {
    var key = function (p) { var n = p.name.trim().split(/\s+/); return [n[0], n.slice(1).join(' ')]; };
    return list.slice().sort(function (a, b) { var x = key(a), y = key(b); return x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]); });
  }

  function directoryPart() {
    var st = dirState();
    if (!st || st === 'none') return '';
    if (st === 'nophone') return '<p class="dir-note">There\'s no mobile number on file for you yet. Text the studio to add it, then the directory opens here.</p>';
    if (st === 'disputed') return '<p class="dir-note">Thanks for letting us know. Your number is hidden while the studio corrects it.</p><button class="btn btn-outline dir-btn" data-dirsetup="1">Review my information</button>';
    if (st !== 'ok') return '<p class="dir-note">' + (st === 'changed' ? 'Your number was updated. Confirm it to open the directory again.' : 'Confirm your own contact information to open the directory.') + '</p><button class="btn btn-outline dir-btn" data-dirsetup="1">Confirm my information</button>';
    if (state.dir && state.dir.error) return '<div class="dir-retry" role="status"><span>The directory didn\'t load.</span><button data-dirretry="1">Try again</button></div>';
    if (!state.dir) return '<div aria-busy="true" aria-label="Loading the directory">' + [0, 1, 2, 3].map(function () { return '<div class="dir-row"><span class="portrait sk"></span><span class="dir-main"><span class="sk dir-sk"></span></span></div>'; }).join('') + '</div>';
    return '<ul class="dir-list" aria-label="Team directory">' + state.dir.people.map(function (p, i) {
      return '<li><button class="dir-row" data-dir="' + i + '" aria-haspopup="dialog">' + portrait(p) + '<span class="dir-main"><span class="dir-name">' + esc(p.name) + '</span> ' +
        (p.title ? '<span class="dir-title">' + esc(p.title) + '</span>' : '') + '</span></button></li>';
    }).join('') + '</ul>';
  }

  function dirSheet(i) {
    var p = state.dir && state.dir.people && state.dir.people[i]; if (!p) return;
    var row = function (what, ic, words) { return '<button class="dir-act" data-sheet="' + what + '">' + icon(ic) + '<span>' + words + '</span></button>'; };
    sheet('<div class="grab" aria-hidden="true"></div>' +
      '<div class="dir-top">' + portrait(p, 'xl') + '<h2>' + esc(p.name) + '</h2>' + (p.title ? '<p>' + esc(p.title) + '</p>' : '') + (p.phone ? '<p class="dir-sheet-num" id="dir-num">' + esc(fmtPhone(p.phone)) + '</p>' : '<p class="dir-note">No number available right now.</p>') + '</div>' +
      (p.phone ? '<div class="dir-main-acts"><a class="btn btn-primary" href="sms:' + esc(p.phone) + '" target="_blank" rel="noopener">' + icon('message-circle') + '<span>Text</span></a>' +
      '<a class="btn btn-primary" href="tel:' + esc(p.phone) + '">' + icon('phone') + '<span>Call</span></a></div>' +
      '<div class="dir-acts">' + row('dircopy', 'copy', 'Copy number') + (p.me ? row('dirwrong', 'flag', 'Report an incorrect number') : row('diradd', 'user-plus', 'Add to contacts')) + '</div>' : '') +
      '<button class="btn btn-ghost" data-sheet="close">Cancel</button>');
    var box = document.querySelector('.sheet'); box.classList.add('dir-sheet'); box.setAttribute('data-who', p.name + p.phone);
  }
  /* Swiping the contact sheet down closes it. Only this sheet: the others hold unsaved choices. Cancel, Escape and tapping outside do the same. */
  var sd = null;
  document.addEventListener('touchstart', function (e) {
    var box = e.target.closest && e.target.closest('.dir-sheet');
    sd = box && e.touches.length === 1 && box.scrollTop <= 0 ? { box: box, x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), dy: 0, on: false } : null;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!sd) return;
    if (e.touches.length !== 1) return sdEnd(true);
    var dx = e.touches[0].clientX - sd.x, dy = e.touches[0].clientY - sd.y;
    if (!sd.on) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dy <= 0 || Math.abs(dx) > dy) { sd = null; return; }   // reading further down, or sideways
      sd.on = true;
    }
    if (e.cancelable) e.preventDefault();
    sd.dy = Math.max(0, dy); sd.box.style.transition = 'none'; sd.box.style.transform = 'translateY(' + sd.dy + 'px)';
  }, { passive: false });
  function sdEnd(stay) {
    var g = sd; sd = null;
    if (!g || !g.on) return;
    var quick = g.dy > 40 && g.dy / Math.max(1, Date.now() - g.at) > 0.35;
    if (stay !== true && document.contains(g.box) && (g.dy > 100 || quick)) return closeSheet();
    g.box.style.transition = ''; g.box.style.transform = '';
  }
  document.addEventListener('touchend', function () { sdEnd(); });
  document.addEventListener('touchcancel', function () { sdEnd(true); });
  /** A contact file made on the phone when asked for: name, title, studio and number. The phone's own Contacts app does the saving. */
  function dirCard(p) {
    var t = function (v) { return String(v || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, ' ').replace(/([;,])/g, '\\$1'); };
    var n = p.name.trim().split(/\s+/), first = n.shift();
    return ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + t(n.join(' ')) + ';' + t(first) + ';;;', 'FN:' + t(p.name), 'ORG:Village West Pilates'].concat(p.title ? ['TITLE:' + t(p.title)] : [], ['TEL;TYPE=CELL,VOICE:' + p.phone, 'END:VCARD', '']).join('\r\n');
  }
  function dirAdd() {
    var box = document.querySelector('.dir-sheet'), who = box && box.getAttribute('data-who');
    var p = ((state.dir && state.dir.people) || []).filter(function (x) { return x.name + x.phone === who; })[0]; if (!p) return;
    try {
      var url = URL.createObjectURL(new Blob([dirCard(p)], { type: 'text/vcard;charset=utf-8' })), a = document.createElement('a');
      a.href = url; a.download = p.name.replace(/[^\p{L}\p{N} .'-]/gu, '').trim() + '.vcf';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      toast('Open the contact card to save it.');
    } catch (e) { toast('That didn\'t work here. Copy the number instead.'); }
  }
  function dirCopy() {
    var el = document.getElementById('dir-num'); if (!el) return;
    copyText(el.textContent).then(function () { toast('Number copied.'); }, function () {
      if (!document.contains(el)) return;
      try { var r = document.createRange(); r.selectNodeContents(el); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) {}
      if (!document.getElementById('dir-manual')) el.insertAdjacentHTML('afterend', '<p class="fine" id="dir-manual" role="alert">Copying is blocked here. Press and hold the number to copy it.</p>');
    });
  }

  /* The setup step: each person sees their own entry and confirms it before they can open the directory. They are listed either way. */
  function dirAsk() {
    if (dirLater || (dirState() !== 'needed' && dirState() !== 'changed') || modalOpen() || state.view !== 'tab' || state.tab !== 'home') return;
    openDirSetup();
  }
  function openDirSetup() {
    state.view = 'dirsetup'; state.dirMine = null; loadDirMine();
    pushRoute('#/directory'); render('fade'); window.scrollTo(0, 0);
  }
  function loadDirMine() {
    state.dirMine = null; dirRedraw();
    api('directorySetup').then(function (res) {
      if (!state.me) return;
      if (res && res.code === 'auth') return lostAccess();
      if (res && res.directory) state.me.directory = res.directory;
      state.dirMine = res && res.ok ? res : { error: true };
      if (state.view === 'dirsetup') render();
    }).catch(function () { if (!state.me) return; state.dirMine = { error: true }; if (state.view === 'dirsetup') render(); });
  }
  function renderDirSetup() {
    var m = state.dirMine, line = studioLine();
    var foot = '<div class="dir-foot">' + (line ? '<a class="contact-form-link muted" href="' + esc(studioSms()) + '" target="_blank" rel="noopener">Text the studio</a>' : '') + '<button class="contact-form-link muted" data-dirlater="1">Not now</button></div>';
    var top = '<div class="screen contact dir-setup"><h1 class="page-title">Your contact information</h1>';
    if (!m) return top + '<div class="dir-me" aria-busy="true" aria-label="Loading"><span class="portrait big sk"></span><span class="sk dir-sk"></span></div>' + foot + '</div>';
    if (m.error) return top + '<div class="dir-retry" role="status"><span>That didn\'t load.</span><button data-dirretry="1">Try again</button></div>' + foot + '</div>';
    return top + '<div class="dir-me">' + portrait(m, 'big') + '<div><div class="dir-me-name">' + esc(m.name) + '</div><div class="dir-sheet-num">' + (m.phone ? esc(fmtPhone(m.phone)) : 'No mobile number on file') + '</div></div></div>' +
      (m.phone ? '<button class="contact-form-link" data-dirwrong="1">Report an incorrect number</button>' +
        (m.directory === 'disputed' ? '<p class="dir-note">You reported this number. If it\'s right after all, you can confirm it here.</p>' : '') +
        '<label class="dir-check"><input type="checkbox" id="dir-agree" aria-describedby="dir-err"><span>I understand that my name, mobile number and profile photo, if available, are visible to all active Village West team members, including management, instructors and apprentices, for work-related communication.</span></label>' +
        '<p class="dir-note">Please keep team contact information private. Don\u2019t share it outside Village West or use it for personal solicitation.</p>' +
        '<p class="dir-err" id="dir-err" role="alert"></p>' +
        '<button class="btn btn-primary" data-diragree="1">Confirm and continue</button>'
      : '<p class="dir-note">Text the studio to add your mobile number. The directory opens once you\'ve confirmed it.</p>') + foot + '</div>';
  }
  var dirBusy = false;
  function dirAgree() {
    var box = document.getElementById('dir-agree'), err = document.getElementById('dir-err'), m = state.dirMine;
    if (dirBusy || !box || !m) return;
    if (!box.checked) { err.textContent = 'Check the box to continue.'; box.focus(); return; }
    var btn = document.querySelector('[data-diragree]'); dirBusy = true; btn.disabled = true; err.textContent = '';
    api('directoryConfirm', { agree: true, policy: m.policy, phone: m.phone }).then(function (res) {
      dirBusy = false;
      if (!state.me) return;
      if (res && res.code === 'auth') return lostAccess();
      if (res && res.ok) {
        state.me.directory = res.directory; state.dirMine = null; saveLocalSnapshot();
        state.view = 'tab'; state.tab = 'contact'; replaceRoute('#/contact'); loadDir();
        render('fade'); window.scrollTo(0, 0);
        return toast('You\'re all set.');
      }
      if (res && res.code === 'changed') { toast(res.message); return loadDirMine(); }
      btn.disabled = false; err.textContent = (res && res.message) || 'That didn\'t save. Try again.';
    }).catch(function () { dirBusy = false; btn.disabled = false; err.textContent = 'That didn\'t save. Check your connection and try again.'; });
  }
  /** Reporting hides the number in the directory first, then offers the text to the studio. Nothing is changed in Arketa. */
  function dirWrong() {
    var mine = state.dirMine && state.dirMine.phone ? state.dirMine : ((state.dir && state.dir.people) || []).filter(function (p) { return p.me; })[0];
    if (!mine || dirBusy) return;
    dirBusy = true;
    api('directoryDispute', { phone: mine.phone }).then(function (res) {
      dirBusy = false;
      if (!state.me) return;
      if (res && res.code === 'auth') return lostAccess();
      if (!res || !res.ok) return toast((res && res.message) || 'That didn\'t save. Text the studio instead.');
      state.me.directory = res.directory; state.dir = null; dirTurn++; saveLocalSnapshot();
      if (state.view === 'dirsetup') loadDirMine(); else dirRedraw();
      sheet('<h2>Your number is hidden</h2><p>It stays hidden until the studio corrects it. Send them the right one.</p>' +
        '<a class="btn btn-primary" href="' + esc(studioSms('Hi! The mobile number listed for me in the team app is incorrect. The right number is ')) + '" target="_blank" rel="noopener">Text the studio</a><button class="btn btn-ghost" data-sheet="close">Done</button>');
    }).catch(function () { dirBusy = false; toast('That didn\'t save. Check your connection, or text the studio.'); });
  }

  /* The studio line, for admins in Edit mode. */
  function contactForm() {
    var c = studioLine();
    sheet('<h2>Edit the studio number</h2><p>Everyone\'s "Text the studio" button uses this number.</p>' +
      '<label class="lbl" for="cf-phone">Studio number</label><input class="input" id="cf-phone" type="tel" inputmode="tel" autocomplete="off" placeholder="(443) 555-0100" value="' + esc(c ? fmtPhone(c.phone) : '') + '">' +
      '<button class="btn btn-primary" data-sheet="savecontact" style="margin-top:14px">Save</button><button class="btn btn-ghost" data-sheet="close">Cancel</button>');
  }
  var contactBusy = false;
  function saveContact() {
    if (contactBusy) return;
    var phone = document.getElementById('cf-phone').value.replace(/[^\d+]/g, '');
    if (!/^\+?\d{10,15}$/.test(phone)) return toast('That number doesn\'t look right');
    contactBusy = true;
    api('saveContacts', { contacts: [{ name: 'The studio', label: 'Text the studio', phone: phone, primary: true }] }).then(function (res) {
      contactBusy = false;
      if (!res || !res.ok) return toast((res && res.message) || 'That didn\'t save. Try again.');
      state.contacts = studioOnly(res.contacts); saveLocalSnapshot(); closeSheet();
      if (onContact()) dirRedraw();
      toast('Saved');
    }).catch(function () { contactBusy = false; toast('That didn\'t save. Check your connection and try again.'); });
  }

  /* ---------- Events ---------- */

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tab],[data-bell],[data-bellgo],[data-open],[data-start],[data-back],[data-home],[data-filter],[data-clear],[data-coteach],[data-co-set],[data-progress],[data-watch],[data-today],[data-w-set],[data-w-tab],[data-dir],[data-dirsetup],[data-dirretry],[data-diragree],[data-dirlater],[data-dirwrong],#markread');
    if (!t) return replyClick(e) || composeClick(e);
    if (t.id === 'markread') return markRead();
    if (t.hasAttribute('data-bell')) return openBell();
    if (t.hasAttribute('data-bellgo')) return bellGo(t.getAttribute('data-bellgo'));
    if (t.hasAttribute('data-seeall')) { state.resCat = ''; state.resSearch = ''; }
    if (t.hasAttribute('data-tab')) return goTab(t.getAttribute('data-tab'));
    if (t.hasAttribute('data-open')) return openPost(t.getAttribute('data-open'));
    if (t.hasAttribute('data-start')) { var q = unreadQueue(); if (q[0]) openPost(q[0].id); return; }
    if (t.hasAttribute('data-back')) return goBack();
    if (t.hasAttribute('data-home')) return goTab('home');
    if (t.hasAttribute('data-coteach')) return openCoteach();
    if (t.hasAttribute('data-progress')) return openProgress();
    if (t.hasAttribute('data-watch')) return openWatch();
    if (t.hasAttribute('data-today')) return openToday();
    if (t.hasAttribute('data-dir')) return dirSheet(Number(t.getAttribute('data-dir')));
    if (t.hasAttribute('data-dirsetup')) return openDirSetup();
    if (t.hasAttribute('data-dirretry')) { if (state.view === 'dirsetup') loadDirMine(); else loadDir(true); return; }
    if (t.hasAttribute('data-diragree')) return dirAgree();
    if (t.hasAttribute('data-dirlater')) { dirLater = true; return goBack(); }
    if (t.hasAttribute('data-dirwrong')) return dirWrong();
    if (t.hasAttribute('data-w-set')) return setWatch(t.getAttribute('data-w-set'), t.hasAttribute('data-w-done'));
    if (t.hasAttribute('data-w-tab')) { state.wTab = t.getAttribute('data-w-tab'); render(); window.scrollTo(0, 0); return; }
    if (t.hasAttribute('data-co-set')) return setCoteach(t.getAttribute('data-co-set'), t.hasAttribute('data-co-claim'));
    if (t.hasAttribute('data-filter')) { state.filter = t.getAttribute('data-filter'); return refreshBulletins(); }
    if (t.hasAttribute('data-clear')) {
      state.filter = 'all'; state.search = '';
      var s = document.getElementById('search'); if (s) s.value = '';
      return refreshBulletins();
    }
  });

  document.addEventListener('input', function (e) {
    if (composeInput(e)) return;
    if (e.target.id === 'res-search') { state.resSearch = e.target.value; if (state.resSearch.trim()) state.resCat = ''; /* a search covers every category */ var rl = document.getElementById('res-list'); if (rl) rl.innerHTML = resourceList(); return; }
    if (e.target.id !== 'search') return;
    state.search = e.target.value;
    var list = document.getElementById('list');
    if (list) list.innerHTML = bulletinList();
  });

  function refreshBulletins() {
    var c = document.getElementById('chips'), l = document.getElementById('list');
    if (c) c.innerHTML = chips();
    if (l) l.innerHTML = bulletinList();
  }

  function routeFromHash() {
    var h = location.hash || '';
    var m = /^#\/(?:post|reply|replies)\/(.+)$/.exec(h);   // reply and replies were screens of their own before v78
    if (m && byId(m[1])) {
      state.view = 'post'; state.postId = m[1];
      if (!isUnread(byId(m[1]))) state.flow = null;
      else if (!state.flow) state.flow = { total: unreadQueue().length, done: 0, justRead: [] };
    } else if (/^#\/readers\/(.+)$/.test(h) && byId(h.slice(10)) && byId(h.slice(10)).canEdit) {
      state.view = 'readers'; state.postId = h.slice(10);
      if (!state.readers || state.readers.postId !== state.postId) loadReaders(state.postId);
    } else if (h === '#/compose' && state.draft && state.canPost) {
      state.view = 'compose';
    } else if (h === '#/bell') {
      if (state.view !== 'bell') openBell(false);
    } else if (h === '#/coteach' && canCoteach()) {
      state.view = 'coteach'; state.tab = screenTab('coteach'); state.flow = null;
      if (!state.coteach) loadCoteach();
    } else if (h === '#/progress' && canProgress()) {
      state.view = 'progress'; state.tab = screenTab('progress'); state.flow = null;
      if (!state.progress) loadProgress();
    } else if (h === '#/today' && todayRes()) {
      state.view = 'today'; state.tab = 'studio'; state.flow = null;
      if (!state.today) loadToday();
    } else if (h === '#/watch' && canWatch()) {
      state.view = 'watch'; state.tab = 'home'; state.flow = null;
      if (!state.watch) loadWatch();
    } else if (h === '#/directory' && dirWaiting()) {
      state.view = 'dirsetup'; state.tab = 'contact'; state.flow = null;
      if (!state.dirMine) loadDirMine();
    } else {
      var tab = (/^#\/(home|bulletins|resources|contact|team)$/.exec(h) || [])[1] || 'home';
      state.view = 'tab'; state.tab = tab; state.flow = null;
      if (tab === 'contact') loadDir();
    }
  }
  window.addEventListener('popstate', function () {
    if (!state.me) return;
    routeFromHash();
    render('fade');
  });

  /* ---------- Swipe sideways to go back ---------- */

  function goBack() {
    if (state.view === 'compose') return leaveCompose();
    if (depth() > 0) history.back(); else goTab(state.tab, false);
  }
  var sw = { on: false, decided: false, x: 0, y: 0, dx: 0, el: null };
  function canSwipe() { return state.me && (state.view === 'post' || state.view === 'readers') && !document.querySelector('.sheet-wrap,.viewer'); }
  document.addEventListener('touchstart', function (e) {
    sw.on = false; sw.decided = false; sw.dx = 0;
    if (!canSwipe() || e.touches.length !== 1) return;
    var t = e.touches[0];
    // The outer edges are left alone so the phone's own edge gestures keep working without doubling up.
    if (t.clientX < 22 || t.clientX > window.innerWidth - 22) return;
    sw.on = true; sw.x = t.clientX; sw.y = t.clientY; sw.el = app.querySelector('.screen');
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!sw.on) return;
    var t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (!sw.decided) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw.on = false; return; }   // scrolling, not swiping
      if (Math.abs(dx) < 14) return;
      sw.decided = true;
    }
    sw.dx = dx;
    if (sw.el) { sw.el.style.transition = 'none'; sw.el.style.transform = 'translateX(' + (dx * 0.5) + 'px)'; sw.el.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 420)); }
  }, { passive: true });
  function endSwipe() {
    if (!sw.on) return;
    sw.on = false;
    var far = sw.decided && Math.abs(sw.dx) > 90;
    if (sw.el) { sw.el.style.transition = 'transform .18s ease, opacity .18s ease'; sw.el.style.transform = ''; sw.el.style.opacity = ''; }
    if (far) goBack();
  }
  document.addEventListener('touchend', endSwipe);
  document.addEventListener('touchcancel', function () { sw.dx = 0; endSwipe(); });

  /* ---------- Loading, errors, start ---------- */

  function showSkeleton() {
    tabbar.hidden = true;
    app.innerHTML =
      '<div class="screen" aria-busy="true" aria-label="Loading">' +
        '<div class="hello"><div class="sk sk-circle"></div><div class="hello-text">' +
          '<div class="sk" style="width:110px;height:14px;margin-bottom:8px"></div>' +
          '<div class="sk" style="width:150px;height:22px"></div></div></div>' +
        '<div class="sk sk-card" style="height:84px"></div>' +
        '<div class="sk" style="width:90px;height:13px;margin:30px 0 14px"></div>' +
        '<div class="sk sk-card" style="height:230px;margin-top:0"></div><div class="sk sk-card" style="height:230px"></div>' +
      '</div>';
  }

  function showLinkProblem() {
    tabbar.hidden = true;
    app.innerHTML =
      '<div class="center full">' +
        '<div class="bubble">' + icon('link') + '</div>' +
        '<h1>This link didn\'t work</h1>' +
        '<p>Open your personal link again, or ask the studio to send you a new one.</p>' +
        '<a class="btn btn-outline" href="sms:+14437025786" target="_blank" rel="noopener">' + icon('message-circle') + 'Text the studio</a>' +
      '</div>';
  }

  function showOffline() {
    tabbar.hidden = true;
    app.innerHTML =
      '<div class="center full">' +
        '<div class="bubble coral">' + icon('wifi-off') + '</div>' +
        '<h1>Can\'t connect right now</h1>' +
        '<p>Check your signal or Wi-Fi, then try again.</p>' +
        '<button class="btn btn-primary" id="retry">' + icon('refresh-cw') + 'Try again</button>' +
      '</div>';
    document.getElementById('retry').addEventListener('click', boot);
  }

  function firstRoute() {
    // A link from an email can point at one post with &p=POSTID.
    // Opening the app always starts on Home, whatever screen it was on when the icon was saved.
    // The one exception is an email link that points at a post with &p=POSTID.
    var qs = new URLSearchParams(location.search), p = qs.get('p'), start = '#/home';
    cmGoal = p ? qs.get('c') || '' : '';
    var keep = [];
    qs.forEach(function (v, k) { if (k !== 'p' && k !== 'c') keep.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); });
    if (p && byId(p)) start = '#/post/' + p;
    // A post newer than what this phone had saved: open it once the fresh list is in.
    else if (p) goal = { p: p, c: cmGoal };
    // The app just loaded a newer version of itself: stay on the screen the person was on.
    try { var back = sessionStorage.getItem('vwp.back'); sessionStorage.removeItem('vwp.back'); if (/^#\/(home|bulletins|resources|contact|today)$/.test(back || '')) start = back; } catch (e) {}
    try { history.replaceState({ vwp: 1, d: 0 }, '', location.pathname + (keep.length ? '?' + keep.join('&') : '') + start); } catch (e) {}
    routeFromHash();
    if (!history.state) replaceRoute(location.hash || '#/home');
  }

  /** The link has stopped working. Everything shown or kept from the server goes away with it. */
  function lostAccess() {
    // The link is the source of truth. A bad link never falls back to a saved one.
    lsSet(CACHE_KEY, '');
    if (!new URLSearchParams(location.search).get('k')) lsSet(STORE_KEY, '');
    iconBadge(0); obClear(); bell = { items: [], people: [] };
    state.me = null; state.dir = null; state.dirMine = null; state.team = null; state.people = []; state.posts = [];
    closeSheet();
    showLinkProblem();
  }

  /* ---------- Opening what an alert was about ---------- */

  // goal is a bulletin still to be opened. cmGoal is the comment to show on it once its comments are in.
  var goal = null, touched = 0, IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function goalTry(fresh) {
    if (!goal || !state.me) return;
    var g = goal;
    if (!byId(g.p)) { if (fresh) { goal = null; toast('That post is no longer available.'); } return; }
    goal = null;
    // Something half written stays where it is.
    if (state.draft || modalOpen()) return;
    cmGoal = g.c || '';
    if (cmOn(g.p)) { if (cmHas(byId(g.p))) cmLoad(g.p, true); } else openPost(g.p);
  }
  function goalGo(to) { goal = { p: to.p, c: to.c }; if (state.me && byId(to.p)) goalTry(); else if (state.me && !booting) refresh(); }
  function alertDb(work) {
    return new Promise(function (ok, no) {
      var open = indexedDB.open('vwp-alerts', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('shown', { keyPath: 'tag' }); open.result.createObjectStore('tap', { keyPath: 'tag' }); };
      open.onerror = function () { no(open.error); };
      open.onsuccess = function () {
        var db = open.result, t = db.transaction(['shown', 'tap'], 'readwrite'), got = work(t.objectStore('shown'), t.objectStore('tap'));
        t.oncomplete = function () { db.close(); ok(got); }; t.onabort = t.onerror = function () { db.close(); no(t.error); };
      };
    });
  }
  /** Looks once for an alert that was just tapped. sw.js notes the tap. On an iPhone it often can't, so there an alert that was shown
   *  and is now gone from the phone's list counts as tapped, unless the person is already doing something. Each is used once. */
  function alertLook(since) {
    if (!state.me || !('serviceWorker' in navigator)) return;
    var shown, tap;
    alertDb(function (a, b) { shown = a.getAll(); tap = b.get('tap'); }).then(function () {
      var hit = tap.result, old = Date.now() - 12 * 3600000;
      if (hit) return hit.at > Date.now() - 120000 ? hit : alertDb(function (a, b) { b.clear(); }).then(function () { return null; });
      var mine = shown.result.filter(function (x) { return x.at > old; });
      if (!IOS || !mine.length || touched > since) return null;
      return pushReg().then(function (reg) { return reg ? reg.getNotifications() : null; }).then(function (up) {
        if (!up) return null;
        return mine.filter(function (x) { return !up.some(function (n) { return n.tag === x.tag; }); }).sort(function (a, b) { return b.at - a.at; })[0] || null;
      });
    }).then(function (hit) {
      if (!hit || (hit.tag !== 'tap' && touched > since)) return;
      return alertDb(function (a, b) { b.clear(); a.delete('vw-' + (hit.c || hit.p)); }).then(function () { goalGo(hit); });
    }).catch(function () {});
  }
  /** The note can land a moment after the app is on screen, so it looks a few times. */
  function alertCheck() { var since = Date.now(); [0, 400, 1200, 2500].forEach(function (ms) { setTimeout(function () { if (document.visibilityState === 'visible') alertLook(since); }, ms); }); }
  /** Opening a bulletin settles its alerts, so they can't pull the app there again later. */
  function alertDone(p) {
    if (!('serviceWorker' in navigator) || !window.indexedDB) return;
    var all, gone = [];
    alertDb(function (a) { all = a.getAll(); all.onsuccess = function () { all.result.forEach(function (x) { if (x.p === p) { gone.push(x.tag); a.delete(x.tag); } }); }; }).then(function () {
      return gone.length && pushReg().then(function (reg) { return reg && reg.getNotifications(); }).then(function (up) { (up || []).forEach(function (n) { if (gone.indexOf(n.tag) !== -1) n.close(); }); });
    }).catch(function () {});
  }
  document.addEventListener('pointerdown', function () { touched = Date.now(); }, true);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data === 'alert') alertCheck(); });
    // Phones can hold on to an old copy of sw.js, so each opening asks for the newest.
    navigator.serviceWorker.getRegistration('./').then(function (reg) { if (reg) return reg.update(); }).catch(function () {});
  }

  var booting = false, seenSaved = false;
  function boot() {
    if (booting) return;
    var fromLink = new URLSearchParams(location.search).get('k') || '';
    state.k = fromLink || lsGet(STORE_KEY);
    if (!state.k) { showLinkProblem(); return; }

    // Show what we had last time straight away, then quietly update it.
    var cached = loadCache();
    if (cached && !state.me) {
      applyData(cached);
      firstRoute();
      render('fade');
      alertCheck();
    } else if (!state.me) {
      showSkeleton();
    }

    booting = true;
    api('boot', { quiet: !!state.loadedAt && !cached ? true : false }).then(function (res) {
      booting = false;
      if (res && res.ok) {
        var first = !state.me;
        var wasTyping = document.activeElement && document.activeElement.id === 'search';
        applyData(res);
        saveCache(res);
        lsSet(STORE_KEY, state.k);
        if (!seenSaved) { seenSaved = true; lsSet('vwp.seen', res.serverTime || new Date().toISOString()); }
        if (first) { firstRoute(); render('fade'); alertCheck(); }
        else if (state.view === 'tab' && !wasTyping) { var y = window.scrollY; render(); window.scrollTo(0, y); }
        else if (state.view === 'tab') { refreshBulletins(); renderTabbar(); }
        goalTry(true);
        dirAsk();
      } else if (res && res.code === 'auth') {
        lostAccess();
      } else if (!state.me) {
        showOffline();
      }
    }).catch(function () {
      booting = false;
      if (!state.me) showOffline();
    });
  }

  function refresh(done) {
    state.loadedAt = Date.now();
    // The schedule is its own request: refresh it too, or the Home band keeps the copy from when the app opened.
    if (todayRes() && state.view !== 'today') loadToday(true);
    api('boot', { quiet: true }).then(function (res) {
      if (res && res.ok) {
        var typing = document.activeElement && document.activeElement.id === 'search';
        applyData(res); saveCache(res);
        if (state.view === 'tab' && !typing) { var y = window.scrollY; render(); window.scrollTo(0, y); }
        else if (state.view === 'post' && byId(state.postId) && cmHas(byId(state.postId))) cmLoad(state.postId);
        goalTry(true);
      } else if (res && res.code === 'auth') lostAccess();
      if (done) done(!!(res && res.ok));
    }).catch(function () { if (done) done(false); });
  }

  /* ---------- New versions ---------- */

  /** True only when loading the app again would lose nothing: a plain screen, nothing open, nothing half written, nothing being saved. */
  function canReload() {
    var el = document.activeElement;
    if (!state.me || marking || push.busy || state.draft || modalOpen() || state.search || state.resSearch || state.resForm || state.coBusy || state.wBusy) return false;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return false;
    if (Object.keys(rpDraft).some(function (id) { var d = rpDraft[id]; return d.files.length || String(d.note || '').trim(); })) return false;
    if (Object.keys(cmHide).length || ob.list.some(function (it) { return it.state === 'wait' || !it.kept; })) return false;
    return state.view === 'today' || (state.view === 'tab' && ['home', 'bulletins', 'resources', 'contact'].indexOf(state.tab) !== -1);
  }
  var versionAt = Date.now(), versionBusy = false;
  /** Loads a newer version of the app, if there is one, when that is safe. If it isn't, the next return or pull to refresh tries again.
   *  The new files are fetched first, so a weak signal never leaves an empty screen, and each version is tried once per session, so it can't loop. */
  function checkVersion() {
    if (!RUNNING || versionBusy || !canReload()) return;
    versionBusy = true; versionAt = Date.now();
    var next = '';
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
      next = String((j && j.v) || '');
      if (!/^[\w.-]+$/.test(next) || next === RUNNING || sessionStorage.getItem('vwp.tried') === next) { next = ''; return; }
      return Promise.all(['app.css', 'icons.js', 'app.js'].map(function (f) {
        return fetch(f + '?v=' + next).then(function (r) { if (!r.ok) throw 0; return r.text(); });
      }));
    }).then(function () {
      versionBusy = false;
      if (!next || !canReload()) return;
      sessionStorage.setItem('vwp.tried', next);
      sessionStorage.setItem('vwp.back', state.view === 'today' ? '#/today' : '#/' + state.tab);
      lsSet('vwp.v', next);
      location.reload();
    }).catch(function () { versionBusy = false; });
  }

  // When someone comes back to the app after a while, quietly check for new posts.
  document.addEventListener('visibilitychange', function () {
    // Staff numbers are checked again every time the app comes back, however short the break.
    if (document.visibilityState === 'visible' && state.me && state.dir) { if (onContact()) { loadDir(); dirRedraw(); } else state.dir = null; }
    if (document.visibilityState === 'visible' && state.me) alertCheck();
    if (document.visibilityState === 'visible' && state.me && Date.now() - state.loadedAt > 60000 && !marking) refresh();
    if (document.visibilityState === 'visible' && Date.now() - versionAt > 60000) checkVersion();
  });

  // Pull down on Home, Bulletins or Studio Today to check for new posts and a newer schedule.
  var ptr = document.createElement('div');
  ptr.className = 'ptr'; ptr.setAttribute('aria-hidden', 'true');
  ptr.innerHTML = icon('refresh-cw');
  document.body.appendChild(ptr);
  var pull = { y: 0, on: false, d: 0, busy: false };
  function canPull() { return state.me && (state.view === 'today' || (state.view === 'tab' && (state.tab === 'home' || state.tab === 'bulletins'))) && window.scrollY <= 0 && !pull.busy; }
  document.addEventListener('touchstart', function (e) {
    pull.on = canPull() && e.touches.length === 1; pull.y = e.touches[0].clientY; pull.d = 0;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!pull.on) return;
    pull.d = e.touches[0].clientY - pull.y;
    if (pull.d <= 0 || window.scrollY > 0) { ptr.style.transform = ''; ptr.style.opacity = 0; return; }
    var t = Math.min(pull.d * 0.45, 64);
    ptr.style.transition = 'none';
    ptr.style.opacity = Math.min(t / 50, 1);
    ptr.style.transform = 'translate(-50%,' + t + 'px) rotate(' + (t * 4) + 'deg)';
  }, { passive: true });
  document.addEventListener('touchend', function () {
    if (!pull.on) return;
    pull.on = false;
    ptr.style.transition = '';
    if (pull.d * 0.45 >= 56) {
      pull.busy = true;
      ptr.classList.add('spin'); ptr.style.transform = 'translate(-50%,56px)'; ptr.style.opacity = 1;
      var after = function (ok) {
        pull.busy = false;
        ptr.classList.remove('spin'); ptr.style.transform = ''; ptr.style.opacity = 0;
        if (!ok) toast('Couldn\'t check right now. Try again in a moment.'); else checkVersion();
      };
      if (state.view === 'today') loadToday(true).then(after); else refresh(after);
    } else { ptr.style.transform = ''; ptr.style.opacity = 0; }
  });

  boot();
})();
