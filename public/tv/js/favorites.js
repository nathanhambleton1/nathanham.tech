// Your favorite movies and shows, the same on the TV, Mac and iPhone: one hidden item in your
// Stremio library, `tvhome:favorites`, with the list as JSON in its name. Follows
// mac/Sources/TVHome/Favorites.swift: per title the later change wins, and removals are kept
// for a while so a device that hasn't heard yet can't bring one back.
TV.favorites = (function () {
  var ITEM = 'tvhome:favorites', KEEP = 90 * 86400000, MOST = 400;
  var busy = false, again = false, timer;

  function entries() { return TV.store.get('favorites', []); }
  function newest(a, b) { return b.at - a.at || (a.id < b.id ? -1 : 1); }
  function merge(a, b) {
    var byId = {};
    a.concat(b).forEach(function (f) {
      var have = byId[f.id];
      // On a tie, taking it off wins (the safer guess).
      if (!have || f.at > have.at || (f.at === have.at && f.removed && !have.removed)) byId[f.id] = f;
    });
    return Object.keys(byId).map(function (id) { return byId[id]; }).sort(newest);
  }
  function trimmed(list, now) {
    return list.filter(function (f) { return !f.removed || now - f.at < KEEP; }).sort(newest).slice(0, MOST);
  }
  function visible(list) { return list.filter(function (f) { return !f.removed; }).sort(newest); }
  function same(a, b) {
    var byId = {};
    b.forEach(function (f) { byId[f.id] = f; });
    return a.length === b.length && a.every(function (f) {
      var g = byId[f.id];
      return g && ['type', 'name', 'poster', 'at'].every(function (k) { return (f[k] || '') === (g[k] || ''); }) && !f.removed === !g.removed;
    });
  }
  // The list in an account item, or null when it can't be read (so it's never written over).
  function decode(item) {
    try {
      var list = JSON.parse(item.name).favorites;
      return list instanceof Array ? list.filter(function (f) { return f && f.id; }).map(function (f) {
        var c = { id: f.id, type: f.type || 'movie', name: f.name || '', at: Number(f.at) || 0 };
        if (f.poster) c.poster = f.poster;
        if (f.removed) c.removed = true;
        return c;
      }) : null;
    } catch (e) { return null; }
  }

  // Brings in the account's list and sends up anything only this TV knows.
  function sync(done) {
    if (!TV.stremio.key()) return;
    if (busy) { again = true; return; }
    busy = true;
    TV.stremio.library([ITEM], function (error, items) {
      var remote = error ? null : items[0] ? decode(items[0]) : [];
      if (!remote) return ended(error || 'unreadable');
      var list = trimmed(merge(entries(), remote), Date.now());
      TV.store.set('favorites', list);
      if (same(list, remote)) return ended();
      var at = new Date().toISOString();
      TV.stremio.put({ _id: ITEM, name: JSON.stringify({ v: 1, favorites: list }), type: 'other', posterShape: 'poster', removed: true, temp: true,
        _ctime: items[0] && items[0]._ctime || at, _mtime: at,
        state: { timeOffset: 0, timeWatched: 0, overallTimeWatched: 0, timesWatched: 0, flaggedWatched: 0, duration: 0, noNotif: true } }, ended);
    });
    function ended(error) {
      busy = false;
      TV.log('favorites', error || visible(entries()).length);
      if (again) { again = false; return sync(done); }
      if (done) done(error);
    }
  }
  function contains(id) { return entries().some(function (f) { return f.id === id && !f.removed; }); }
  // Favorites it, or takes it off: here at once, then on your account.
  function toggle(title) {
    var f = { id: title.id, type: title.type, name: title.name, at: Date.now() };
    if (title.poster) f.poster = title.poster;
    if (contains(title.id)) f.removed = true;
    TV.store.set('favorites', merge(entries().filter(function (e) { return e.id !== f.id; }), [f]));
    clearTimeout(timer);
    timer = setTimeout(sync, 800); // a few quick presses go up as one
    return !f.removed;
  }
  return { sync: sync, contains: contains, toggle: toggle, list: function () { return visible(entries()); }, merge: merge, trimmed: trimmed, same: same, decode: decode };
})();
