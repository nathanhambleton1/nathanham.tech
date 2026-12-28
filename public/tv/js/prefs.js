// Settings. All but quality follow your Stremio account, shared with the Mac and iPhone
// (the hidden `tvhome:settings` item, see mac/Sources/TVHome/SettingsSync.swift).
TV.prefs = (function () {
  var ITEM = 'tvhome:settings';
  var SHARED = { subtitlesOn: 'pref.subtitles.on', subtitleLanguage: 'pref.subtitles.language', audioLanguage: 'pref.audio.language',
    skip: 'pref.skip', autoplayNext: 'pref.autoplayNext' };
  var DEFAULTS = { quality: 1080, subtitlesOn: false, subtitleLanguage: 'en', audioLanguage: 'en', skip: 10, autoplayNext: true, teams: [], teamList: [] };
  var LANGUAGES = [['en', 'English', 'eng'], ['es', 'Spanish', 'spa'], ['fr', 'French', 'fre', 'fra'], ['de', 'German', 'ger', 'deu'],
    ['it', 'Italian', 'ita'], ['pt', 'Portuguese', 'por', 'pob'], ['ja', 'Japanese', 'jpn'], ['ko', 'Korean', 'kor'],
    ['zh', 'Chinese', 'chi', 'zho'], ['hi', 'Hindi', 'hin'], ['ar', 'Arabic', 'ara'], ['ru', 'Russian', 'rus']];

  function get(name) {
    var value = TV.store.get('prefs', {})[name];
    return value === undefined ? DEFAULTS[name] : value;
  }
  function keep(name, value) {
    var all = TV.store.get('prefs', {});
    all[name] = value;
    TV.store.set('prefs', all);
  }
  function remote(done) {
    TV.stremio.library([ITEM], function (error, items) {
      var values = null;
      try { values = items[0] ? JSON.parse(items[0].name).settings : null; } catch (e) { error = error || 'unreadable'; }
      done(error, values, items && items[0]);
    });
  }
  function pull(done) {
    remote(function (error, values) {
      // Favorite teams, picked on the Mac or iPhone: ["NBA|13"], most favorite first.
      var teams = values && values['pref.favoriteTeams'];
      if (teams instanceof Array) {
        teams = teams.filter(function (t) { return t && t.key; });
        keep('teams', teams.map(function (t) { return t.key; }));
        keep('teamList', teams.map(function (t) { return { key: t.key, name: t.name || '', league: t.league || '', logo: t.logo || '' }; }));
      }
      if (values) Object.keys(SHARED).forEach(function (n) {
        var v = values[SHARED[n]];
        if (v === undefined || v === null) return;
        keep(n, typeof DEFAULTS[n] === 'boolean' ? !!v : typeof DEFAULTS[n] === 'number' ? Math.max(5, Number(v) || 10) : String(v));
      });
      if (done) done();
    });
  }
  function set(name, value) {
    keep(name, value);
    if (!SHARED[name]) return;
    // Changes only this one in the account's copy; if that can't be read, nothing is overwritten.
    remote(function (error, values, item) {
      if (error) return;
      values = values || {};
      values[SHARED[name]] = value;
      var at = new Date().toISOString();
      TV.stremio.put({ _id: ITEM, name: JSON.stringify({ v: 1, settings: values }), type: 'other', posterShape: 'poster', removed: true, temp: true,
        _ctime: (item && item._ctime) || at, _mtime: at,
        state: { timeOffset: 0, timeWatched: 0, overallTimeWatched: 0, timesWatched: 0, flaggedWatched: 0, duration: 0, noNotif: true } }, function () {});
    });
  }
  function language(tag) {
    tag = (tag || '').toLowerCase();
    for (var i = 0; i < LANGUAGES.length; i++) {
      if (LANGUAGES[i].indexOf(tag) >= 0 || LANGUAGES[i][1].toLowerCase() === tag) return { code: LANGUAGES[i][0], name: LANGUAGES[i][1] };
    }
    return { code: tag, name: tag && tag !== 'und' ? tag.toUpperCase() : '' };
  }
  return { get: get, set: set, pull: pull, language: language, languages: LANGUAGES };
})();
