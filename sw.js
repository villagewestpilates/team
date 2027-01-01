/* Village West Team: phone notifications only. This file does not cache or change how the app loads. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

/* The notification itself carries nothing. The phone asks the server what it was for and how many posts are unread,
   using its own notification address. No names or titles come back, only which bulletin and comment to open. If the answer is slow or missing, the first wording is used. */
var API = 'https://script.google.com/macros/s/AKfycbz7i8unoDEf_x9vOwhwvel71qbyrDs0QVSsQWK7Gm33_LzL9L3EVv3RS_AEXhrVUKMJjQ/exec';
var WORDS = {
  post: ['Something new to read', 'Open the app to see it.', 'vw-new'],
  nudge: ['Still to read', 'Open the app to read it.', 'vw-new'],
  remind: ['Still to read', 'Open the app to read it.', 'vw-new'],
  reply: ['New comment on your post', 'Open the app to see it.', 'vw-reply'],
  answer: ['Someone answered your comment', 'Open the app to see it.', 'vw-reply'],
  tag: ['You were tagged in a comment', 'Open the app to see it.', 'vw-reply']
};
function ask() {
  var info = self.registration.pushManager.getSubscription().then(function (sub) {
    if (!sub) return null;
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'pushInfo', endpoint: sub.endpoint }) }).then(function (r) { return r.json(); });
  }).catch(function () { return null; });
  return Promise.race([info, new Promise(function (done) { setTimeout(function () { done(null); }, 6000); })]);
}
/* iPhones often bring the app forward without telling this file which alert was tapped (WebKit bug 268797), and ignore the
   address it asks for (bug 263687). So each alert is noted here as it is shown, and a tap when there is one. The app reads
   both when it comes to the front (alertCheck in app.js). Only ids and a time are kept. */
function note(store, row) {
  return new Promise(function (done) {
    setTimeout(done, 1500);
    try {
      var open = indexedDB.open('vwp-alerts', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('shown', { keyPath: 'tag' }); open.result.createObjectStore('tap', { keyPath: 'tag' }); };
      open.onerror = done;
      open.onsuccess = function () {
        try { var t = open.result.transaction(store, 'readwrite'); t.objectStore(store).put(row); t.oncomplete = t.onerror = t.onabort = function () { open.result.close(); done(); }; } catch (e) { done(); }
      };
    } catch (e) { done(); }
  });
}
self.addEventListener('push', function (e) {
  e.waitUntil(ask().then(function (x) {
    var w = (x && x.ok && WORDS[x.kind]) || WORDS.post, to = x && x.ok && x.post ? { tag: 'vw-' + (x.reply || x.post), p: x.post, c: x.reply || '', at: Date.now() } : null;
    var jobs = [self.registration.showNotification(w[0], { body: w[1], icon: 'icons/icon-192.png', tag: to ? to.tag : w[2], data: to })];
    if (to) jobs.push(note('shown', to));
    if (x && x.ok && self.navigator.setAppBadge) jobs.push((x.unread ? self.navigator.setAppBadge(x.unread) : self.navigator.clearAppBadge()).catch(function () {}));
    return Promise.all(jobs);
  }));
});

/* Tapping it brings the app forward if it is open, or opens it, at the bulletin it was about. The app signs in from the link saved on this phone. */
self.addEventListener('notificationclick', function (e) {
  var to = e.notification.data;
  e.notification.close();
  var saved = to ? note('tap', { tag: 'tap', p: to.p, c: to.c, at: Date.now() }) : Promise.resolve();
  e.waitUntil(Promise.all([saved, self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf(self.registration.scope) === 0 && list[i].url.indexOf('/lab/') === -1 && 'focus' in list[i]) {
        var c = list[i];
        return Promise.resolve(c.focus()).catch(function () {}).then(function () { return saved; }).then(function () { c.postMessage('alert'); });
      }
    }
    return self.clients.openWindow(self.registration.scope + (to ? '?p=' + encodeURIComponent(to.p) + (to.c ? '&c=' + encodeURIComponent(to.c) : '') : ''));
  })]));
});
