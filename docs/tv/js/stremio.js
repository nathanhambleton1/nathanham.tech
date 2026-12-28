// Your Stremio account and Cinemeta's catalogs, as in mac/Sources/TVHome/Stremio.swift.
TV.stremio = (function () {
  var CINEMETA = 'https://v3-cinemeta.strem.io', API = 'https://api.strem.io/api/', LINK = 'https://link.stremio.com/api/';
  var FINISHED = 0.92, MAX = 20;
  var addonList = null, addonsAt = 0, watching = [];

  function key() { return TV.store.get('authKey', null); }
  function now() { return new Date().toISOString(); }
  // "small" is 480x270, "medium" 1920x1080.
  function background(id, large) { return 'https://images.metahub.space/background/' + (large ? 'medium' : 'small') + '/' + id + '/img'; }
  function poster(url) { return (url || '').replace(/^(https:\/\/images\.metahub\.space\/poster\/)(medium|large)\//, '$1medium/'); }
  function episodeLabel(video) {
    var p = (video || '').split(':');
    return p.length === 3 ? 'S' + p[1] + ' E' + p[2] : '';
  }
  function hidden(item) { return item.removed && !item.temp; }

  function library(ids, done) {
    if (!key()) return done('not linked');
    TV.post(API + 'datastoreGet', { authKey: key(), collection: 'libraryItem', ids: ids, all: !ids.length }, function (error, r) {
      if (!error && r.error) error = 'signed out';
      if (!error && !(r.result instanceof Array)) error = 'no library';
      done(error, error ? null : r.result);
    });
  }
  function put(item, done) {
    TV.post(API + 'datastorePut', { authKey: key(), collection: 'libraryItem', changes: [item] }, function (error, r) {
      done(error || (r.error ? 'not saved' : null));
    });
  }

  // The top five always, then a different handful of the rest every couple of hours.
  function mixed(metas, seedText) {
    if (metas.length <= MAX) return metas;
    var seed = Math.floor(Date.now() / 7200000) % 100000, i;
    for (i = 0; i < seedText.length; i++) seed = (seed * 31 + seedText.charCodeAt(i)) % 233280;
    var rest = [], picked;
    for (i = 5; i < metas.length; i++) {
      seed = (seed * 9301 + 49297) % 233280;
      rest.push({ i: i, r: seed });
    }
    picked = rest.sort(function (a, b) { return a.r - b.r; }).slice(0, MAX - 5).sort(function (a, b) { return a.i - b.i; });
    return metas.slice(0, 5).concat(picked.map(function (p) { return metas[p.i]; }));
  }
  function catalog(type, id, extra, done) {
    var base = CINEMETA + '/catalog/' + type + '/' + id;
    TV.get(base + (extra ? '/' + extra : '') + '.json', function (error, r) {
      if (error) return done(error);
      var metas = r.metas || [];
      TV.get(base + '/' + (extra ? extra + '&' : '') + 'skip=' + metas.length + '.json', function (e, more) {
        var seen = {};
        metas = metas.concat((more && more.metas) || []).filter(function (m) {
          if (!m.poster || seen[m.id]) return false;
          return (seen[m.id] = true);
        });
        done(null, mixed(metas, type + id + extra).slice(0, MAX).map(function (m) {
          return { id: m.id, type: m.type || type, name: m.name, image: poster(m.poster) };
        }));
      });
    });
  }

  function meta(type, id, done) {
    TV.get(CINEMETA + '/meta/' + type + '/' + encodeURIComponent(id) + '.json', function (error, r) {
      done(error || (r.meta && r.meta.id ? null : 'no details'), error ? null : r.meta);
    });
  }
  function episodes(videos) {
    return (videos || []).filter(function (v) { return v.season > 0; }).sort(function (a, b) {
      return a.season - b.season || (a.episode || a.number) - (b.episode || b.number);
    });
  }
  // The episode after this one that's already out, or null. Specials don't count.
  function nextEpisode(video, videos) {
    var list = episodes(videos);
    for (var i = 0; i < list.length - 1; i++) {
      if (list[i].id === video) return list[i + 1].released && list[i + 1].released <= now() ? list[i + 1] : null;
    }
    return null;
  }

  function lastWatched(item) { return (item.state && item.state.lastWatched) || ''; }
  function newest(a, b) { return lastWatched(a) < lastWatched(b) ? 1 : -1; }
  // Things you've started, plus the next episode of shows whose last one you finished.
  function continueWatching(done) {
    library([], function (error, items) {
      if (error) return done(error);
      var cards = [], ids = {};
      items.filter(function (i) { return i.state && !hidden(i) && i.state.timeOffset > 0 && /^(movie|series)$/.test(i.type) && /^tt/.test(i._id); })
        .forEach(function (i) {
          ids[i._id] = true;
          var s = i.state;
          cards.push({ id: i._id, type: i.type, name: i.name, image: background(i._id), wide: true, at: lastWatched(i),
            detail: i.type === 'series' ? episodeLabel(s.video_id) : '',
            progress: s.duration > 0 ? Math.min(1, s.timeOffset / s.duration) : 0 });
        });
      var cutoff = new Date(Date.now() - 60 * 86400000).toISOString();
      var finished = items.filter(function (i) {
        var s = i.state;
        return s && i.type === 'series' && !ids[i._id] && /^tt/.test(i._id) && !hidden(i) && !(s.timeOffset > 0) &&
          (s.video_id || '').split(':').length === 3 && lastWatched(i) >= cutoff && (s.timesWatched > 0 || s.watched);
      }).sort(newest).slice(0, 8);
      TV.each(finished, 4, function (i, next) {
        meta('series', i._id, function (e, m) {
          var up = m && nextEpisode(i.state.video_id, m.videos);
          if (up) cards.push({ id: i._id, type: 'series', name: i.name, image: background(i._id), wide: true, at: lastWatched(i),
            detail: 'Up next · ' + episodeLabel(up.id) });
          next();
        });
      }, function () {
        watching = cards.map(function (c) { return c.id; });
        done(null, cards.sort(function (a, b) { return a.at < b.at ? 1 : -1; }).slice(0, 30));
      });
    });
  }

  function addons(done) {
    if (!key()) return done('not linked');
    if (addonList && Date.now() - addonsAt < 600000) return done(null, addonList);
    TV.post(API + 'addonCollectionGet', { authKey: key(), update: true }, function (error, r) {
      if (!error && !(r.result && r.result.addons)) error = 'no add-ons';
      if (error) return done(error);
      addonList = r.result.addons.filter(function (a) { return a.manifest && /^https?:/.test(a.transportUrl); }).map(function (a) {
        return { name: a.manifest.name || 'Add-on', manifest: a.manifest, base: a.transportUrl.replace(/\/manifest\.json.*$/, ''), transportUrl: a.transportUrl, fixed: !!(a.flags && a.flags.protected) };
      });
      addonsAt = Date.now();
      done(null, addonList);
    });
  }
  // ---- Changing the account's add-ons, as in the Mac app's Stremio.swift ----
  // An add-on's address from any link to it: its manifest, a stremio:// link or its setup page.
  function addonLink(link) {
    var s = (link || '').trim();
    if (!s) return '';
    s = s.replace(/^stremio:\/\//i, 'https://');
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    s = s.replace(/\/+$/, '').replace(/\/configure$/, '');
    return /manifest\.json$/.test(s) ? s : s + '/manifest.json';
  }
  // change(list) gets a fresh copy of the whole list and returns the new one, or null to leave it.
  function changeAddons(change, done) {
    TV.post(API + 'addonCollectionGet', { authKey: key(), update: true }, function (error, r) {
      var list = r && r.result && r.result.addons;
      // Saving replaces everything on the account, so never from a list that didn't arrive whole.
      if (error || !(list instanceof Array) || !list.length) return done('Couldn’t reach Stremio');
      list = change(list);
      if (!list) return done(null);
      TV.post(API + 'addonCollectionSet', { authKey: key(), addons: list }, function (error, r) {
        var ok = !error && r.result && r.result.success;
        if (ok) addonList = null;
        done(ok ? null : 'Stremio didn’t save it');
      });
    });
  }
  // done(why not, name)
  function install(link, done) {
    var url = addonLink(link);
    if (!url) return done('Paste an add-on’s link first');
    TV.get(url, function (error, m) {
      if (error || !m.id || !m.name) return done('That link isn’t a Stremio add-on, or it isn’t answering');
      if (m.behaviorHints && m.behaviorHints.configurationRequired) return done('This add-on needs setting up on its own page first. Then paste the link it gives you');
      var entry = { transportUrl: url, transportName: 'http', manifest: m, flags: { official: false, protected: false } };
      changeAddons(function (list) {
        for (var i = 0; i < list.length; i++) {
          if (list[i].transportUrl !== url && !(list[i].manifest && list[i].manifest.id === m.id)) continue;
          if (list[i].flags) entry.flags = list[i].flags;
          list[i] = entry; // the same add-on with new settings takes the old one's place
          return list;
        }
        return list.concat([entry]);
      }, function (error) { done(error, m.name); });
    }, 15000);
  }
  function uninstall(url, done) {
    changeAddons(function (list) {
      var kept = list.filter(function (a) { return a.transportUrl !== url || (a.flags && a.flags.protected); });
      return kept.length < list.length ? kept : null;
    }, done);
  }

  function has(list, value) { return !(list instanceof Array) || list.indexOf(value) >= 0; }
  function prefixed(list, id) {
    return !(list instanceof Array) || !list.length || list.some(function (p) { return id.indexOf(p) === 0; });
  }
  // Whether an add-on answers "stream" or "subtitles" for this type and id.
  function serves(manifest, kind, type, id) {
    return (manifest.resources || []).some(function (r) {
      if (r === kind) return has(manifest.types, type) && prefixed(manifest.idPrefixes, id);
      return r && r.name === kind && has(r.types || manifest.types, type) && prefixed(r.idPrefixes || manifest.idPrefixes, id);
    });
  }

  // Rows of results, Cinemeta's movies and shows first, then other add-ons' catalogs.
  function search(query, done) {
    addons(function (error, list) {
      var catalogs = [], types = {};
      (list || []).concat([{ name: 'Cinemeta', base: CINEMETA, manifest: { catalogs: [
        { type: 'movie', id: 'top', extra: [{ name: 'search' }] }, { type: 'series', id: 'top', extra: [{ name: 'search' }] }] } }]).forEach(function (a) {
        var official = a.base.indexOf(CINEMETA) === 0;
        (a.manifest.catalogs || []).forEach(function (c) {
          var can = (c.extra || []).some(function (x) { return x.name === 'search'; }) || (c.extraSupported || []).indexOf('search') >= 0;
          if (!can || !/^(movie|series)$/.test(c.type) || (official && types[c.type])) return;
          if (official) types[c.type] = true;
          var kind = c.type === 'movie' ? 'Movies' : 'Shows';
          catalogs.push({ base: a.base, type: c.type, id: c.id, official: official, title: official ? kind : a.name + ' · ' + (c.name || kind) });
        });
      });
      catalogs.sort(function (a, b) { return (b.official - a.official) || (a.official ? (a.type < b.type ? -1 : 1) : 0); });
      var seen = {};
      TV.each(catalogs, 6, function (c, next) {
        TV.get(c.base + '/catalog/' + c.type + '/' + encodeURIComponent(c.id) + '/search=' + encodeURIComponent(query) + '.json', function (e, r) {
          next((r && r.metas) || []);
        }, 12000);
      }, function (found) {
        done(found.map(function (metas, i) {
          return { title: catalogs[i].title, cards: metas.filter(function (m) {
            var id = m.id || m.imdb_id;
            if (!/^tt/.test(id) || seen[id]) return false;
            return (seen[id] = true);
          }).slice(0, 30).map(function (m) {
            return { id: m.id || m.imdb_id, type: m.type || catalogs[i].type, name: m.name, detail: String(m.releaseInfo || m.year || ''), image: poster(m.poster) };
          }) };
        }).filter(function (r) { return r.cards.length; }));
      });
    });
  }

  // Records how far you got, the way Stremio's player does. p: { type, id, videoId, name,
  // poster, position, duration, at } in seconds. Kept in the browser and sent later if it can't be saved.
  function saveProgress(p, done) {
    if (!(p.duration > 0) || p.position <= 5) return done && done();
    var at = p.at || now(), finished = p.position > p.duration * FINISHED;
    function ended(error) {
      var waiting = TV.store.get('unsaved', {});
      if (error) { p.at = at; waiting[p.id] = p; } else delete waiting[p.id];
      TV.store.set('unsaved', waiting);
      if (error) TV.log('progress', 'not saved: ' + error);
      if (done) done(error);
    }
    // Without the current copy, saving would wipe its watch history: wait and try later.
    library([p.id], function (error, items) {
      if (error) return ended(error);
      var item = items[0] || { _id: p.id, name: p.name, type: p.type, poster: p.poster || '', posterShape: 'poster', removed: true,
        temp: true, _ctime: at, state: {}, behaviorHints: { defaultVideoId: null } };
      var s = item.state = item.state || {}, ms = Math.floor(p.position * 1000);
      if (p.at && (s.lastWatched || '') > p.at) return ended(null); // newer from another device wins
      s.lastWatched = at;
      s.timeOffset = finished ? 0 : ms;
      s.duration = Math.floor(p.duration * 1000);
      s.video_id = p.videoId;
      s.timeWatched = ms;
      s.overallTimeWatched = Math.max(s.overallTimeWatched || 0, ms);
      s.timesWatched = (s.timesWatched || 0) + (finished ? 1 : 0);
      s.flaggedWatched = finished && p.type === 'movie' ? 1 : s.flaggedWatched || 0;
      if (s.noNotif === undefined) s.noNotif = false;
      item._mtime = at;
      if (!finished || p.type !== 'series') return put(item, ended);
      meta('series', p.id, function (e, m) {
        var ids = ((m && m.videos) || []).map(function (v) { return v.id; });
        var watched = ids.length ? TV.watched.decode(s.watched, ids) : null;
        if (watched) {
          watched[p.videoId] = true;
          s.watched = TV.watched.encode(watched, ids);
        }
        put(item, ended);
      });
    });
  }
  function sendUnsaved(done) {
    var waiting = TV.store.get('unsaved', {});
    TV.each(Object.keys(waiting), 1, function (id, next) { saveProgress(waiting[id], function () { next(); }); }, function () { done(); });
  }

  return {
    CINEMETA: CINEMETA, FINISHED: FINISHED, key: key, watching: function () { return watching; }, background: background, poster: poster, episodeLabel: episodeLabel, library: library, put: put, catalog: catalog, meta: meta,
    episodes: episodes, nextEpisode: nextEpisode, continueWatching: continueWatching, addons: addons, addonLink: addonLink, install: install, uninstall: uninstall, serves: serves, search: search,
    saveProgress: saveProgress, sendUnsaved: sendUnsaved,
    linkCode: function (done) {
      TV.get(LINK + 'create?type=Create', function (error, r) { done(error || (r.result && r.result.code ? null : 'no code'), r && r.result); });
    },
    linked: function (code, done) {
      TV.get(LINK + 'read?type=Read&code=' + encodeURIComponent(code), function (error, r) { done((r && r.result && r.result.authKey) || null); });
    },
    signIn: function (k) { TV.store.set('authKey', k); addonList = null; },
    signOut: function () {
      ['authKey', 'unsaved', 'prefs', 'favorites'].forEach(TV.store.remove);
      addonList = null;
      watching = [];
    }
  };
})();
