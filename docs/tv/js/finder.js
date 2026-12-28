// Picks movies and shows from Cinemeta's catalogs for "Find Something to Watch": the popular list
// for a genre, several pages deep, plus the newest releases when you ask for something new,
// filtered and ranked by your answers. Follows mac/Sources/TVHome/Finder.swift.
TV.finder = (function () {
  var PAGES = 6, NEW_PAGES = 3, POOL = 80; // 50 a page; shuffles draw from the best this many
  var KINDS = [['movie', 'Movies'], ['series', 'Shows'], ['either', 'Either']];
  var ERAS = [['any', 'Any time'], ['new', 'Brand new'], ['recent', 'Last few years'], ['tens', '2010s'], ['noughts', '2000s'], ['classic', 'Before 2000']];
  var TASTES = [['popular', 'Popular right now'], ['acclaimed', 'Highly rated'], ['gems', 'Hidden gems']];
  var GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Horror', 'Sci-Fi', 'Crime', 'Romance', 'Mystery', 'Adventure', 'Fantasy', 'Animation', 'Family',
    'Documentary', 'Biography', 'History', 'War', 'Sport', 'Western'];

  function thisYear() { return new Date().getFullYear(); }
  function during(era, year) {
    var now = thisYear();
    return era === 'new' ? year >= now - 1 : era === 'recent' ? year >= now - 5 : era === 'tens' ? year >= 2010 && year <= 2019 :
      era === 'noughts' ? year >= 2000 && year <= 2009 : era === 'classic' ? year > 0 && year < 2000 : true;
  }
  function pick(m, type) {
    var years = TV.years(m);
    return { type: type, id: m.imdb_id || m.id || '', name: m.name || '', poster: m.poster || '', background: m.background || '', logo: m.logo || '', description: m.description || '',
      years: years, year: Number((/\d{4}/.exec(years) || [])[0]) || 0, rating: parseFloat(m.imdbRating) || 0, minutes: TV.minutes(m.runtime),
      popularity: Number(m.popularity) || 0, genres: Array.isArray(m.genres) ? m.genres : Array.isArray(m.genre) ? m.genre : typeof m.genre === 'string' ? [m.genre] : [] };
  }
  // "2019  ·  ★ 7.8  ·  1h 52m  ·  Crime, Drama"
  function facts(p) {
    return [p.years, p.rating ? '★ ' + p.rating : '', p.type === 'series' ? 'Series' : TV.length(p.minutes), p.genres.slice(0, 3).join(', ')].filter(Boolean).join('  ·  ');
  }

  function rank(candidates, a, skip) {
    var now = thisYear(), matches = candidates.filter(function (p) {
      if (skip.indexOf(p.id) >= 0 || (a.genre && p.genres.indexOf(a.genre) < 0) || !during(a.era, p.year)) return false;
      // Unrated means unreleased or barely seen: fine only for "brand new".
      if (p.rating ? p.rating < 5.5 : a.era !== 'new') return false;
      return a.taste === 'popular' || p.rating >= 7;
    });
    if (!matches.length) return matches;
    var popular = matches.map(function (p) { return p.popularity; }).sort(function (x, y) { return x - y; }), median = popular[Math.floor(popular.length / 2)];
    matches.forEach(function (p) {
      // "Right now" means recent: old shows keep a following that ranks them high.
      var recent = p.year >= now - 2 ? 3 : p.year >= now - 6 ? 1.5 : p.year >= 2000 ? 0 : -2.5;
      var pop = Math.log(1 + p.popularity * 10) / Math.LN10, rating = p.rating || 6.5;
      p.rank = a.taste === 'popular' ? pop * 3 + rating * 0.3 + recent : a.taste === 'acclaimed' ? rating * 2 + pop * 0.5 : (p.popularity <= median ? 4 : 0) + rating * 2 - pop;
    });
    if (a.taste === 'gems') {
      var quieter = matches.filter(function (p) { return p.popularity <= median; });
      if (quieter.length >= 10) matches = quieter;
    }
    return matches.sort(function (x, y) { return y.rank - x.rank; });
  }
  // Everything that matches, best first. If that's too little the answers are loosened one at a
  // time, and what that adds goes after what matched exactly.
  function choose(candidates, answers, skip) {
    var a = { genre: answers.genre, era: answers.era, taste: answers.taste }, loosened = [], ranked = rank(candidates, a, skip);
    function loosen(name, value, words) {
      if (ranked.length >= 10 || a[name] === value) return;
      a[name] = value;
      loosened.push(words);
      ranked = ranked.concat(rank(candidates, a, skip.concat(ranked.map(function (p) { return p.id; }))));
    }
    loosen('taste', 'popular', 'popular picks');
    loosen('era', 'any', 'any year');
    return { pool: ranked.slice(0, POOL), note: !ranked.length ? 'Nothing matched. Try a different mood or time.' :
      loosened.length ? 'Not many matched, so this also includes ' + loosened.join(' and ') + '.' : '' };
  }

  // answers: { kind, genre (null for any), era, taste }; skip: ids to leave out.
  // done(error, { pool, note }).
  function load(answers, skip, done) {
    var urls = [], now = thisYear(), reached = false;
    function add(type, id, extra, pages) {
      for (var n = 0; n < pages; n++) {
        var bits = [extra, n ? 'skip=' + n * 50 : ''].filter(Boolean).join('&');
        urls.push({ type: type, url: TV.stremio.CINEMETA + '/catalog/' + type + '/' + id + (bits ? '/' + bits : '') + '.json' });
      }
    }
    (answers.kind === 'either' ? ['movie', 'series'] : [answers.kind]).forEach(function (type) {
      add(type, 'top', answers.genre ? 'genre=' + encodeURIComponent(answers.genre) : '', PAGES);
      if (answers.era === 'new' || answers.era === 'recent') for (var y = now; y >= now - (answers.era === 'new' ? 1 : 2); y--) add(type, 'year', 'genre=' + y, NEW_PAGES);
    });
    TV.each(urls, 6, function (u, next) {
      TV.get(u.url, function (error, r) {
        if (!error) reached = true;
        // Only what's needed is kept: a page of these is 130 KB.
        next(((r && r.metas) || []).map(function (m) { return pick(m, u.type); }));
      });
    }, function (lists) {
      if (!reached) return done('unreachable');
      var seen = {};
      done(null, choose([].concat.apply([], lists).filter(function (p) {
        if (!/^tt/.test(p.id) || !p.poster || seen[p.id]) return false;
        return (seen[p.id] = true);
      }), answers, skip));
    });
  }

  // Draws `count` picks, favoring the best ranked but never the same few every time, skipping
  // ones already in `shown` (id: true). Starts over once everything's been shown.
  function draw(pool, shown, count) {
    var fresh = pool.filter(function (p) { return !shown[p.id]; }), picked = [];
    if (fresh.length < count) {
      Object.keys(shown).forEach(function (id) { delete shown[id]; });
      fresh = pool;
    }
    var left = fresh.map(function (p, i) { return { pick: p, weight: Math.exp(-i / 10) }; });
    while (picked.length < count && left.length) {
      var r = Math.random() * left.reduce(function (sum, x) { return sum + x.weight; }, 0), i = 0;
      while (i < left.length - 1 && (r -= left[i].weight) > 0) i++;
      picked.push(left.splice(i, 1)[0].pick);
    }
    picked.forEach(function (p) { shown[p.id] = true; });
    return picked;
  }
  return { KINDS: KINDS, ERAS: ERAS, TASTES: TASTES, GENRES: GENRES, during: during, pick: pick, facts: facts, choose: choose, load: load, draw: draw };
})();
