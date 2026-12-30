// Shared helpers, from the Samsung app (tv_home repo, samsung/app/js), like the other files here
// written in ES5: callbacks are done(error, value).
var TV = {};

TV.request = function (method, url, body, timeout, done) {
  var x = new XMLHttpRequest(), finished = false;
  function finish(error, text) {
    if (finished) return;
    finished = true;
    done(error, text);
  }
  try {
    x.open(method, url);
    x.timeout = timeout || 15000;
    x.onload = function () { finish(x.status >= 200 && x.status < 300 ? null : 'status ' + x.status, x.responseText); };
    x.onerror = function () { finish('unreachable'); };
    x.ontimeout = function () { finish('timed out'); };
    x.send(body === null ? undefined : body);
  } catch (e) { finish(String(e)); }
};

function parsed(done) {
  return function (error, text) {
    var value = null;
    if (!error) {
      try { value = JSON.parse(text); } catch (e) { error = 'not JSON'; }
      if (!error && (value === null || typeof value !== 'object')) error = 'not JSON';
    }
    done(error, value);
  };
}
TV.get = function (url, done, timeout) { TV.request('GET', url, null, timeout, parsed(done)); };
TV.text = function (url, done) { TV.request('GET', url, null, 20000, done); };
// No Content-Type header: a plain-text body needs no CORS preflight, and Stremio reads it the same.
TV.post = function (url, body, done) { TV.request('POST', url, JSON.stringify(body), 20000, parsed(done)); };

// Whether a link answers at all: done(status, type, timed out), 0 if not. Stops at the headers, since a live
// stream's body never ends.
TV.answers = function (url, timeout, done) {
  var x = new XMLHttpRequest(), over = false;
  function end(status, type, late) { if (!over) { over = true; try { x.abort(); } catch (e) {} done(status, type || '', !!late, x.responseURL || ''); } }
  try {
    x.open('GET', url);
    x.timeout = timeout;
    x.onreadystatechange = function () { if (x.readyState >= 2) end(x.status, x.status ? x.getResponseHeader('Content-Type') : ''); };
    x.onerror = function () { end(0); };
    x.ontimeout = function () { end(0, '', true); };
    x.send();
  } catch (e) { end(0); }
};

// Runs work(item, next) over a list, a few at a time; done(results) keeps the order.
TV.each = function (list, limit, work, done) {
  var results = [], started = 0, left = list.length;
  if (!left) return done(results);
  function start() {
    if (started >= list.length) return;
    var i = started++;
    work(list[i], function (value) {
      results[i] = value;
      if (--left === 0) done(results); else start();
    });
  }
  for (var n = 0; n < Math.min(limit, list.length); n++) start();
};

TV.store = {
  get: function (key, fallback) {
    try {
      var text = localStorage.getItem('tvhome.' + key);
      return text === null ? fallback : JSON.parse(text);
    } catch (e) { return fallback; }
  },
  set: function (key, value) { try { localStorage.setItem('tvhome.' + key, JSON.stringify(value)); } catch (e) {} },
  remove: function (key) { try { localStorage.removeItem('tvhome.' + key); } catch (e) {} }
};

TV.el = function (cls, text, parent) {
  var e = document.createElement('div');
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};
TV.image = function (e, url) {
  if (url && /^https?:/.test(url)) e.style.backgroundImage = 'url("' + url.replace(/["\\\n]/g, encodeURIComponent) + '")';
};
TV.move = function (e, x, y) {
  var t = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
  e.style.webkitTransform = t;
  e.style.transform = t;
};
TV.words = function (text) { return (text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
TV.clock = function (seconds) {
  var s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  s = s % 60;
  return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
};
// "2h 6min" or "126 min" in minutes, and minutes as "2h 6m".
TV.minutes = function (runtime) {
  var m = /(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/.exec(runtime || '');
  return (Number(m[1]) || 0) * 60 + (Number(m[2]) || 0);
};
// "2008-2013", or "2024–Present" for a show still going.
TV.years = function (m) { return String(m.releaseInfo || m.year || '').replace(/-/g, '–').replace(/–$/, '–Present'); };
TV.length = function (minutes) { return minutes >= 60 ? Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm' : minutes ? minutes + 'm' : ''; };
TV.remaining = function (seconds) {
  var m = Math.max(1, Math.round(seconds / 60));
  return m >= 60 ? Math.floor(m / 60) + 'h ' + m % 60 + 'm left' : m + ' min left';
};

// Development builds report here (test/server.js). Never pass account keys or video links.
TV.log = function (name, value) {
  if (!window.DEV_SERVER) return;
  TV.request('POST', DEV_SERVER + '/log', JSON.stringify({ name: name, result: value }), 5000, function () {});
};
