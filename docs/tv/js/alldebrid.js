// Asks AllDebrid for a file's address itself, with the key already in your Torrentio or Comet
// add-on, which skips the add-on's redirect. The key only ever goes to AllDebrid.
TV.alldebrid = (function () {
  var API = 'https://api.alldebrid.com/v4/';

  function call(path, key, fields, done) {
    var x = new XMLHttpRequest(), over = false;
    function end(error, data) { if (!over) { over = true; done(error, data); } }
    x.open('POST', API + path);
    x.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
    x.timeout = 8000;
    x.onload = function () {
      var r = null;
      try { r = JSON.parse(x.responseText); } catch (e) {}
      if (r && r.status === 'success') return end(null, r.data);
      end((r && r.error) || { code: 'HTTP_' + x.status });
    };
    x.onerror = x.ontimeout = function () { end({ code: 'UNREACHABLE' }); };
    x.send('agent=tvhome&apikey=' + encodeURIComponent(key) + '&' + fields);
  }

  // The key and torrent an add-on's link stands for, or null if it isn't one we can read.
  // Comet hides its links' details, but names the torrent beside them (option.hash).
  function parse(url, bases, known) {
    var hash = known ? [known, known] : /\/([0-9a-f]{40})(?:[\/?]|$)/i.exec(url), key = /\/alldebrid\/([^\/]+)\//i.exec(url);
    (bases || []).forEach(function (b) { key = key || /[|\/]alldebrid=([^|\/&]+)/i.exec(decodeURIComponent(b)); });
    return hash && key ? { hash: hash[1].toLowerCase(), key: decodeURIComponent(key[1]) } : null;
  }

  // Folders come as { n: name, e: [entries] } and files as { n: name, s: size, l: link }.
  function flat(entries, out) {
    (entries || []).forEach(function (f) { if (f.e) flat(f.e, out); else if (f.l) out.push(f); });
    return out;
  }
  function pick(files, option) {
    var name = TV.words(option.file.split('/').pop()), videos = files.filter(function (f) { return /\.(mkv|mp4|m4v|avi|ts|m2ts|mov|wmv)$/i.test(f.n); }), found;
    function first(test) { found = found || videos.filter(test)[0]; }
    if (name) first(function (f) { return TV.words(f.n) === name; });
    if (option.videoSize) first(function (f) { return f.s === option.videoSize; });
    if (option.episode) {
      first(function (f) {
        var m = /\bs(\d{1,2})[ ._-]?e(\d{1,3})\b/i.exec(f.n);
        return m && Number(m[1]) === option.season && Number(m[2]) === option.episode;
      });
      return found || (videos.length === 1 ? videos[0] : null); // never guess an episode
    }
    return found || videos.sort(function (a, b) { return b.s - a.s; })[0] || null;
  }

  // done(null, url), or done({ code, account }) where account means every link will be refused.
  function resolve(option, bases, done) {
    var want = parse(option.url, bases, option.hash);
    if (!want) return done({ code: 'NOT_READABLE' });
    function failed(error) {
      TV.log('alldebrid', error.code);
      done({ code: error.code, account: /^(AUTH_|MUST_BE_PREMIUM|FREE_TRIAL)/.test(error.code) });
    }
    call('magnet/upload', want.key, 'magnets[]=' + want.hash, function (error, data) {
      var m = data && data.magnets && data.magnets[0];
      if (error || !m || m.error) return failed(error || (m && m.error) || { code: 'NO_MAGNET' });
      if (!m.ready) return failed({ code: 'NOT_READY' });
      call('magnet/files', want.key, 'id[]=' + m.id, function (error, data) {
        var one = data && data.magnets && data.magnets[0];
        if (error || !one || one.error) return failed(error || (one && one.error) || { code: 'NO_FILES' });
        var file = pick(flat(one.files, []), option);
        if (!file) return failed({ code: 'NO_MATCH' });
        call('link/unlock', want.key, 'link=' + encodeURIComponent(file.l), function (error, data) {
          if (error || !data || !data.link) return failed(error || { code: 'NO_LINK' });
          done(null, data.link.replace(/^http:/, 'https:'));
        });
      });
    });
  }
  return { resolve: resolve, parse: parse, pick: pick, flat: flat };
})();
