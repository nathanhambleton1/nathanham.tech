// Asks your stream add-ons for a video and ranks what they have for this browser.
// The reading and scoring follow the Mac app's Streams.swift; a browser's limits differ:
// no torrents, only the video formats it says it has, and no TrueHD sound.
TV.streams = (function () {
  var LANGS = [['Italian', /\b(ita|italian)\b/, 'IT'], ['Spanish', /\b(spa|spanish|castellano|latino)\b/, 'ES', 'MX'], ['French', /\b(fre|french|vff|vf|truefrench)\b/, 'FR'],
    ['German', /\b(ger|german|deutsch)\b/, 'DE'], ['Russian', /\b(rus|russian|coldfilm|kerob|lostfilm|newstudio|hdrezka|alexfilm|baibako|jaskier|rutracker|rgzsrutracker)\b/, 'RU'], ['Hindi', /\b(hin|hindi|tamil|telugu)\b/, 'IN'],
    ['Portuguese', /\b(por|portuguese|dublado|pt-br)\b/, 'PT', 'BR'], ['Polish', /\b(pol|polish|lektor)\b/, 'PL'], ['Japanese', /\b(jpn|japanese)\b/, 'JP'],
    ['Korean', /\b(kor|korean)\b/, 'KR'], ['Chinese', /\b(chi|chinese|mandarin)\b/, 'CN'], ['Dutch', /\b(dut|dutch)\b/, 'NL'], ['Turkish', /\b(tur|turkish)\b/, 'TR'],
    ['Ukrainian', /\b(ukr|ukrainian)\b/, 'UA'], ['Hungarian', /\b(hun|hungarian)\b/, 'HU'], ['Czech', /\b(cze|czech)\b/, 'CZ'], ['Swedish', /\b(swe|swedish)\b/, 'SE'],
    ['Danish', /\b(dan|danish)\b/, 'DK'], ['Finnish', /\b(fin|finnish)\b/, 'FI'], ['Greek', /\b(gre|greek)\b/, 'GR'], ['Arabic', /\b(ara|arabic)\b/, 'SA'],
    ['Hebrew', /\b(heb|hebrew)\b/, 'IL'], ['Thai', /\b(tha|thai)\b/, 'TH'], ['Vietnamese', /\b(vie|vietnamese)\b/, 'VN'], ['Indonesian', /\b(ind|indonesian)\b/, 'ID'],
    ['Romanian', /\b(rum|romanian)\b/, 'RO'], ['Bulgarian', /\b(bul|bulgarian)\b/, 'BG'], ['Croatian', /\b(hrv|croatian)\b/, 'HR'], ['Serbian', /\b(srp|serbian)\b/, 'RS'],
    ['Lithuanian', /\b(lit|lithuanian)\b/, 'LT'], ['Latvian', /\b(lav|latvian)\b/, 'LV'], ['Estonian', /\b(est|estonian)\b/, 'EE']];
  var SERVICES = [[/(\brd\b|\[rd|real[ -]?debrid)/i, 'Real-Debrid'], [/(\bad\b|\[ad|all[ -]?debrid)/i, 'AllDebrid'], [/(\bpm\b|\[pm|premiumize)/i, 'Premiumize'],
    [/(\btb\b|\[tb|torbox)/i, 'TorBox'], [/(\bdl\b|\[dl|debrid[ -]?link)/i, 'Debrid-Link'], [/(\bed\b|\[ed|easydebrid)/i, 'EasyDebrid'],
    [/(\boc\b|\[oc|offcloud)/i, 'Offcloud'], [/(\bpp\b|\[pp|put\.?io)/i, 'Put.io']];

  function flag(country) { // "IT" as the flag emoji
    return country.replace(/./g, function (c) { return '\ud83c' + String.fromCharCode(0xdde6 + c.charCodeAt(0) - 65); });
  }
  function height(t) {
    return /\b(2160p?|4k|uhd)\b/i.test(t) ? 2160 : /\b(1080[pi]?|fhd)\b/i.test(t) ? 1080 : /\b720p?\b/i.test(t) ? 720 :
      /\b(480p?|576p?|360p?|sd|dvdrip|xvid)\b/i.test(t) ? 480 : 0;
  }
  function size(bytes) {
    var gb = bytes / 1073741824;
    return gb >= 10 ? Math.round(gb) + ' GB' : gb >= 1 ? gb.toFixed(1) + ' GB' : Math.round(bytes / 1048576) + ' MB';
  }
  function clean(text) { // without emoji and symbols the TV's font can't draw
    return text.replace(/[\ud800-\udfff\u2190-\u2bff\ufe0f\u200d]/g, '').replace(/\s+/g, ' ').trim();
  }

  function read(stream, addon) {
    var hints = stream.behaviorHints || {}, name = stream.name || '', title = stream.title || '', about = stream.description || '';
    var file = hints.filename || (title || about).split('\n')[0].replace(/^\ud83d\udcc4\s*/, '');
    var text = [name, title, about, hints.filename || ''].join('\n'), m, best = 0, re = /(\d+(?:[.,]\d+)?)\s*(tb|gb|mb|gib|mib)\b/gi;
    // A secure page can't load plain http, but many servers answer both.
    var insecure = /^http:/.test(stream.url) && location.protocol === 'https:';
    var o = { url: insecure ? stream.url.replace(/^http:/, 'https:') : stream.url, insecure: insecure, addon: addon.name, file: file, height: height(name) || height(text), bytes: Number(hints.videoSize) || 0, videoSize: Number(hints.videoSize) || 0 };
    var dv = /\b(dv|dovi|dolby[ .-]?vision)\b/i.test(text), plus = /\bhdr10(\+|plus|p)/i.test(text), hdr = /\bhdr(10)?\b/i.test(text);
    o.hdr = dv ? 'Dolby Vision' : plus ? 'HDR10+' : hdr ? 'HDR' : '';
    o.dvOnly = dv && !hdr && !plus;
    o.codec = /\bav1\b/i.test(text) ? 'AV1' : /\b(hevc|[xh][ .]?265)\b/i.test(text) ? 'HEVC' : /\b(avc|[xh][ .]?264)\b/i.test(text) ? 'H.264' : '';
    o.source = /\b(cam|camrip|hdcam|ts|telesync|hdts|tc|telecine|scr|screener|dvdscr|hdtc)\b/i.test(text) ? 'Theater recording' :
      /\bremux\b/i.test(text) ? 'Remux' : /\b(blu[ .-]?ray|bdrip|brrip|bd)\b/i.test(text) ? 'Blu-ray' : /\bweb[ .-]?rip\b/i.test(text) ? 'WEBRip' :
      /\b(web[ .-]?dl|web)\b/i.test(text) ? 'WEB-DL' : /\bhdtv\b/i.test(text) ? 'HDTV' : '';
    var six = /\b(5[ .]1|7[ .]1)\b/i.test(text);
    o.audio = /\btrue[ .-]?hd\b/i.test(text) ? 'TrueHD' : /\bdts[ .-]?(hd|x|ma)\b/i.test(text) ? 'DTS-HD' : /\batmos\b/i.test(text) ? 'Dolby Atmos' :
      /\bdts\b/i.test(text) ? 'DTS' : /\b(ddp|dd\+|eac3|e-ac-3)/i.test(text) ? (six ? 'Dolby 5.1' : 'Dolby Digital+') : six ? '5.1' : '';
    if (!o.bytes) {
      // Season packs list the pack size too; the smaller one is this file.
      while ((m = re.exec(text))) {
        var unit = m[2].toLowerCase(), b = parseFloat(m[1].replace(',', '.')) * (unit === 'tb' ? 1e12 : unit.charAt(0) === 'g' ? 1073741824 : 1048576);
        if (b > 0 && (!best || b < best)) best = b;
      }
      o.bytes = best;
    }
    SERVICES.some(function (s) { return s[0].test(name) && (o.service = s[1]); });
    o.uncached = !!o.service && /(\[(rd|ad|pm|tb|dl|oc|ed|pp)( download)?\]|download|\u23f3|\u2b07|not cached|uncached)/i.test(name);
    o.instant = !o.uncached && (!!o.service || /(\[(rd|ad|pm|tb|dl|oc|ed|pp)\+\]|\u26a1|instant|cached)/i.test(name));
    var lower = text.toLowerCase(), found = LANGS.filter(function (l) {
      return l[1].test(lower) || l.slice(2).some(function (c) { return text.indexOf(flag(c)) >= 0; });
    }).map(function (l) { return l[0]; });
    var multi = /\b(multi|dual[ .-]?audio)\b/i.test(text);
    var english = /\beng(lish)?\b/i.test(text) || text.indexOf(flag('GB')) >= 0 || text.indexOf(flag('US')) >= 0;
    o.english = !found.length || english || multi;
    o.language = !found.length ? (multi ? 'Multi-audio' : '') : o.english ? (found.length > 1 || multi ? 'Multi-audio' : 'English + ' + found[0]) :
      found[0] + (found.length > 1 ? ' + ' + (found.length - 1) + ' more' : '');
    o.hash = (/^comet\|alldebrid\|([0-9a-f]{40})$/i.exec(hints.bingeGroup || '') || [])[1];
    o.aac = /\baac|\byify|\byts\b/i.test(text);
    o.needsHeaders = !!(hints.proxyHeaders && hints.proxyHeaders.request);
    return o;
  }

  function wrongEpisode(o, t) {
    var m = /\bs(\d{1,2})[ ._-]?e(\d{1,3})\b/i.exec(o.file);
    return !!(t.season && m && (Number(m[1]) !== t.season || Number(m[2]) !== t.episode));
  }
  function wrongTitle(o, t) {
    if (!o.file) return false;
    if (wrongEpisode(o, t)) return true;
    var words = ' ' + TV.words(o.file) + ' ', joined = words.replace(/ /g, '');
    var check = TV.words(t.title).split(' ').filter(function (w) { return w.length > 2 && w !== 'the' && w !== 'and'; });
    return check.length > 0 && !check.some(function (w) { return joined.indexOf(w) >= 0; });
  }

  function can(codecs) {
    var M = window.ManagedMediaSource || window.MediaSource, type = 'video/mp4; codecs="' + codecs + '"';
    try { return !!((M && M.isTypeSupported(type)) || document.createElement('video').canPlayType(type)); } catch (e) { return false; }
  }
  var HEVC = can('hvc1.2.4.L153.B0'), AV1 = can('av01.0.08M.10');
  // Links that are pages rather than videos, left out altogether, and servers that wouldn't connect.
  var NEVER = /(^|\.)hubcloud\.\w+$/;
  function hostOf(url) { return (/^https:\/\/([^\/:?]+)/.exec(url) || [])[1] || ''; }
  function badHosts() { return TV.store.get('badHosts', []).filter(function (h) { return Date.now() - h[1] < 14 * 86400000; }); }
  function playable(o) {
    if (o.service === 'AllDebrid' && (o.hash || /\/alldebrid\//.test(o.url))) return true; // gets an address of its own
    var host = hostOf(o.url);
    return !host || !(NEVER.test(host) || badHosts().some(function (h) { return h[0] === host; }));
  }
  function wontConnect(url) {
    var host = hostOf(url);
    if (!host) return;
    TV.store.set('badHosts', badHosts().filter(function (h) { return h[0] !== host; }).concat([[host, Date.now()]]).slice(-30));
  }

  function fileKey(o) { return TV.words(o.file) + '|' + Math.floor(o.bytes / 67108864); }
  // Remembers what this browser could and couldn't play, so the next time starts with what works.
  function remember(videoId, option, worked) {
    var bad = badFiles(), good = TV.store.get('goodFiles', []), k = fileKey(option);
    bad = bad.filter(function (b) { return b[0] !== k; });
    if (!worked) bad.push([k, Date.now()]);
    good = good.filter(function (g) { return g[0] !== videoId; });
    if (worked) good.push([videoId, k]);
    TV.store.set('badFiles', bad.slice(-60));
    TV.store.set('goodFiles', good.slice(-60));
  }
  function badFiles() { // for a week: it may have been the link, not the file
    return TV.store.get('badFiles', []).filter(function (b) { return Date.now() - b[1] < 7 * 86400000; });
  }
  function goodFirst(videoId, list) {
    var good = TV.store.get('goodFiles', []).filter(function (g) { return g[0] === videoId; })[0];
    if (!good) return list;
    return list.filter(function (o) { return fileKey(o) === good[1]; }).concat(list.filter(function (o) { return fileKey(o) !== good[1]; }));
  }

  // AllDebrid's servers don't let a web page read their files, so their sound can't be converted:
  // it has to be one the browser plays by itself. Safari does Dolby but no MKVs; the rest, the reverse.
  var SAFARI = /^((?!chrome|chromium|android|crios|fxios).)*safari/i.test(navigator.userAgent) || /iPhone|iPad/.test(navigator.userAgent);
  function unreadable(o) {
    if (o.service !== 'AllDebrid') return 0;
    if (SAFARI) return /\.mp4$/i.test(o.file) ? 40 : -260;
    return o.aac ? 40 : o.audio && o.audio !== '5.1' ? -260 : /\.mp4$/i.test(o.file) ? 20 : -30;
  }

  function score(o, t) {
    var s = o.height === t.height ? 100 : o.height === 2160 ? 55 : o.height === 1080 ? 70 : o.height === 720 ? 35 : o.height ? 5 : 25;
    if (o.source === 'Theater recording') s -= 1000;
    if (!o.english) s -= 400; else if (o.language) s -= 45;
    if (o.wrongTitle) s -= 300;
    if (o.instant) s += 60;
    if (o.uncached) s -= 250;
    if (o.bytes) {
      var mbps = o.bytes * 8 / ((t.minutes || 110) * 60) / 1e6;
      // A browser holds about 150 MB at most, so very big files are the ones that stop to buffer.
      var low = o.height >= 2160 ? 8 : o.height >= 1080 ? 3 : 1.5, high = o.height >= 2160 ? 30 : o.height >= 1080 ? 16 : 7;
      if (mbps < low) s -= Math.min(60, (low - mbps) / low * 80);
      if (mbps > high) s -= Math.min(140, (mbps - high) / high * 100);
    } else s -= 8;
    if (o.codec === 'AV1' && !AV1) s -= 600;
    if (o.codec === 'HEVC' && !HEVC) s -= 600;
    if (o.codec === 'H.264') s += 8; // plays everywhere
    if (/\.mp4$/i.test(o.file)) s += 10; // needs no converting
    if (o.hdr) s += o.dvOnly ? -500 : t.height >= 2160 ? 10 : -10;
    s += { 'Remux': -25, 'Blu-ray': 12, 'WEB-DL': 12, 'WEBRip': 6, 'HDTV': -10 }[o.source] || 0;
    s += { 'TrueHD': -300, 'DTS-HD': -30, 'DTS': -10 }[o.audio] || 0;
    if (o.needsHeaders) s -= 500; // a page can't send them
    if (o.insecure) s -= 150;
    s += unreadable(o);
    if (o.failedBefore) s -= 300;
    if (o.refused) s -= 600;
    return s;
  }
  function rank(options, t) {
    options.forEach(function (o) { o.wrongTitle = wrongTitle(o, t); });
    // A title spelled differently in every release must not sink everything.
    if (!options.some(function (o) { return !o.wrongTitle && o.file; })) options.forEach(function (o) { o.wrongTitle = wrongEpisode(o, t); });
    var bad = badFiles().map(function (b) { return b[0]; });
    options.forEach(function (o, i) {
      o.failedBefore = bad.indexOf(fileKey(o)) >= 0;
      o.score = score(o, t) - i * 0.01;
    });
    var seen = {};
    return options.slice().sort(function (a, b) { return b.score - a.score; }).filter(function (o) {
      var k = fileKey(o);
      if (seen[k]) return false;
      return (seen[k] = true);
    });
  }

  // Versions without English are left out, unless there's nothing else.
  function understood(list) {
    var mine = list.filter(function (o) { return o.english; });
    return mine.length ? mine : list;
  }

  function plainName(text) { return (text || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  // Some add-ons answer with a notice in place of versions: "[x] alldebrid / alldebrid: No active subscription."
  function notice(s) {
    if ((s.name || '').indexOf('\u274c') < 0) return null;
    var m = /^\s*([\w .-]+):\s*([^\n]+)/.exec(s.description || s.title || '');
    if (!m) return { service: '', text: clean(s.description || s.title || 'An add-on reported a problem') };
    var known = SERVICES.filter(function (x) { return plainName(x[1]) === plainName(m[1]); })[0];
    return { service: plainName(m[1]), text: (known ? known[1] : m[1]) + ': ' + clean(m[2]).replace(/\.$/, '') };
  }

  // Whether a link really leads to the video. Torrentio answers with a clip of a few
  // hundred KB when the debrid service turns it down. done(true) unless that's certain.
  function check(option, done) {
    var x = new XMLHttpRequest(), over = false;
    function end(ok) { if (!over) { over = true; try { x.abort(); } catch (e) {} done(ok); } }
    try {
      x.open('GET', option.url);
      x.setRequestHeader('Range', 'bytes=0-1');
      x.timeout = 10000;
      x.onreadystatechange = function () {
        if (x.readyState < 2 || over) return;
        var m = /\/(\d+)/.exec(x.getResponseHeader('Content-Range') || '');
        if (x.status && /\/videos\/[a-z_]*(fail|access|infring|limit|download|too_many)[^\/]*\.mp4/i.test(x.responseURL || '')) return end(false); // Torrentio's notice
        var type = x.getResponseHeader('Content-Type') || '', url = x.responseURL || option.url;
        if (x.status) option.probe = { readable: true, url: /^https?:/.test(url) ? url : option.url, type: type, at: Date.now() };
        end(x.status < 400 && !(m && Number(m[1]) < 5e6) && !/text\/html/.test(type));
      };
      x.onerror = function () { if (!over) option.probe = { readable: false, at: Date.now() }; end(true); };
      x.ontimeout = function () { end(true); };
      x.send();
    } catch (e) { end(true); }
  }

  // The address to play. done(url), or done(null, reason) when it's certain not to play.
  // Looked up once and kept for an hour, so the next version can be got ready ahead of time.
  function address(option, done) {
    var a = option.address;
    if (a && a.waiting) { a.waiting.push(done); return; }
    if (a && a.url && Date.now() - a.at < 3600000) return done(a.url);
    if (a && a.reason && Date.now() - a.at < 60000) return done(null, a.reason);
    a = option.address = { waiting: [done], at: Date.now() };
    look(option, function (url, reason) {
      var waiting = a.waiting;
      a.waiting = null;
      a.url = url;
      a.reason = reason;
      waiting.forEach(function (f) { f(url, reason); });
    });
  }
  function look(option, done) {
    if (option.service !== 'AllDebrid') return plain();
    TV.stremio.addons(function (e, addons) {
      TV.alldebrid.resolve(option, (addons || []).map(function (a) { return a.base; }), function (error, url) {
        // Asked for just now, so it should answer at once. One that doesn't would keep the player waiting.
        if (url) return TV.answers(url, 5000, function (status, type, late, at) {
          if (!late) option.probe = { readable: status > 0, url: at || url, type: type, at: Date.now() };
          status === 0 || (status >= 200 && status < 300) /* 0: it won't say to a web page */ ? done(url) : done(null, 'That version isn’t responding'); });
        if (error.account) return done(null, 'AllDebrid isn’t accepting your account');
        if (error.code === 'NOT_READY') return done(null, 'AllDebrid doesn’t have this one ready yet');
        if (error.code !== 'NOT_READABLE') return done(null, 'AllDebrid couldn’t open this one');
        plain();
      });
    });
    function plain() { check(option, function (ok) { ok ? done(option.url) : done(null, option.service ? option.service + ' turned this one down' : 'That version isn’t working'); }); }
  }

  // The best version that answers, looking a few ahead at once: done(index, url), or
  // done(-1, null, reason) when none of these do. One that's slow to answer gives way to the next.
  function first(versions, index, done) {
    var group = versions.slice(index, index + 3), results = [], over = false, patience;
    function decide(hurry) {
      if (over) return;
      for (var i = 0; i < group.length; i++) {
        var r = results[i];
        if (r && r.url) { over = true; clearTimeout(patience); return done(index + i, r.url); }
        if (!r && !hurry) return;
      }
      if (results.filter(Boolean).length < group.length) return;
      over = true;
      clearTimeout(patience);
      if (index + group.length < versions.length && index < 12) return first(versions, index + group.length, done);
      done(-1, null, results[0].reason);
    }
    group.forEach(function (o, i) {
      address(o, function (url, reason) {
        results[i] = { url: url, reason: reason };
        if (url && i && !patience) patience = setTimeout(function () { decide(true); }, 1500);
        decide(false);
      });
    });
  }

  // want: { type, videoId, title, minutes }. The list's `problem` says what an add-on complained about.
  function find(want, done) {
    var parts = want.videoId.split(':'), episode = parts.length === 3;
    var target = { height: TV.prefs.get('quality'), minutes: want.minutes, title: want.title, season: episode ? Number(parts[1]) : 0, episode: episode ? Number(parts[2]) : 0 };
    TV.stremio.addons(function (error, addons) {
      if (error) return done(error);
      addons = addons.filter(function (a) { return TV.stremio.serves(a.manifest, 'stream', want.type, want.videoId); });
      if (!addons.length) return done('none');
      var skipped = 0, torrents = 0, elsewhere = [], options = [], notices = [], over = false, late, soon, list;
      var good = TV.store.get('goodFiles', []).filter(function (g) { return g[0] === want.videoId; })[0];
      function finish() {
        if (over) return;
        over = true;
        clearTimeout(soon);
        clearTimeout(late);
        options.forEach(function (o) {
          o.season = target.season;
          o.episode = target.episode;
          o.refused = !!o.service && notices.some(function (n) { return n.service === plainName(o.service); });
        });
        list = goodFirst(want.videoId, understood(rank(options, target)));
        list.elsewhere = elsewhere;
        if (notices.length) list.problem = notices[0].text;
        else if (!list.length && skipped) list.problem = 'The only versions found can’t play in a browser';
        else if (!list.length && torrents) list.problem = 'Your add-ons only have torrents for this, which a browser can’t play. Link a debrid service in your add-on’s own settings';
        TV.log('versions', list.length + ' (left out ' + skipped + ')');
        done(null, list);
      }
      // Slow add-ons don't hold up the rest: a moment after there's a version that's just
      // right, go. What comes in later joins the end of the list.
      late = setTimeout(function () { if (options.length) finish(); }, 4500);
      function answered(added) {
        if (over) {
          var have = {};
          list.forEach(function (o) { have[fileKey(o)] = true; });
          rank(added, target).forEach(function (o) { if (!have[fileKey(o)] && o.english) list.push(o); });
        } else if (added.some(function (o) { return good && fileKey(o) === good[1]; })) {
          finish(); // the one that played last time
        } else if (!soon && added.some(function (o) { return o.instant && o.english && o.height === target.height; })) {
          soon = setTimeout(finish, 700);
        }
      }
      TV.each(addons, 12, function (a, next) {
        TV.get(a.base + '/stream/' + want.type + '/' + encodeURIComponent(want.videoId) + '.json', function (e, r) {
          var added = [];
          ((r && r.streams) || []).forEach(function (s) {
            var n = notice(s);
            if (n) notices.push(n);
            else if (/^https?:/.test(s.url) && !s.externalUrl && !s.ytId) {
              var o = read(s, a);
              if (playable(o)) added.push(o); else skipped++;
            } else if (s.infoHash) torrents++;
            else if (/^https:/.test(s.externalUrl) && s.name && !elsewhere.some(function (x) { return x.name === clean(s.name); })) {
              elsewhere.push({ name: clean(s.name), about: clean(s.title || s.description || ''), url: s.externalUrl }); // Netflix and the like
            }
          });
          options = options.concat(added);
          answered(added);
          next();
        }, 15000);
      }, finish);
    });
  }

  function subtitles(want, option, done) {
    TV.stremio.addons(function (error, addons) {
      addons = (addons || []).filter(function (a) { return TV.stremio.serves(a.manifest, 'subtitles', want.type, want.videoId); });
      var extra = [];
      if (option.videoSize) extra.push('videoSize=' + option.videoSize);
      if (option.file) extra.push('filename=' + encodeURIComponent(option.file));
      TV.each(addons, 4, function (a, next) {
        TV.get(a.base + '/subtitles/' + want.type + '/' + encodeURIComponent(want.videoId) + (extra.length ? '/' + extra.join('&') : '') + '.json', function (e, r) {
          next(((r && r.subtitles) || []).filter(function (s) { return /^https?:/.test(s.url); }).map(function (s) {
            return { url: location.protocol === 'https:' ? s.url.replace(/^http:/, 'https:') : s.url, language: TV.prefs.language(s.lang), addon: a.name };
          }));
        });
      }, function (lists) { done([].concat.apply([], lists)); });
    });
  }

  function label(o) { return o.height >= 2160 ? '4K' : o.height ? (o.height >= 720 ? o.height + 'p' : 'SD') : 'Unknown quality'; }
  return {
    clean: clean, read: read, rank: rank, notice: notice, address: address, first: first, playable: playable, wontConnect: wontConnect, remember: remember, goodFirst: goodFirst, understood: understood, find: find, subtitles: subtitles, label: label,
    summary: function (o) {
      return [label(o) + (o.hdr ? ' ' + o.hdr : ''), o.source, o.bytes ? size(o.bytes) : '', o.english ? '' : o.language, o.instant ? 'Instant' : ''].filter(Boolean).join('  ·  ');
    },
    tags: function (o) { return [o.bytes ? size(o.bytes) : '', o.source, o.codec, o.audio, o.language].filter(Boolean).join('  ·  '); },
    origin: function (o) { return [clean(o.addon), o.service, o.uncached ? 'Not ready yet' : ''].filter(Boolean).join('  ·  '); }
  };
})();
