// Live games from ESPN's public scoreboards, matched to the live channels your add-ons
// list. Follows mac/Sources/TVHome/Sports.swift and LiveTv.swift.
TV.sports = (function () {
  var ESPN = 'https://site.api.espn.com/apis/site/v2/sports/', SOON = 3 * 3600000;
  var LEAGUES = [['NFL', 'football/nfl', '', 60], ['College Football', 'football/college-football', 'groups=80&limit=300', 35, true],
    ['NBA', 'basketball/nba', '', 40], ['College Basketball', 'basketball/mens-college-basketball', 'groups=50&limit=400', 20, true],
    ['Women’s Basketball', 'basketball/womens-college-basketball', 'groups=50&limit=400', 15, true], ['NHL', 'hockey/nhl', '', 25],
    ['MLB', 'baseball/mlb', '', 30], ['WNBA', 'basketball/wnba', '', 20], ['Champions League', 'soccer/uefa.champions', '', 22],
    ['Premier League', 'soccer/eng.1', '', 18], ['MLS', 'soccer/usa.1', '', 16]];
  // An add-on that can list a hundred links for one game: only its best few are tried.
  var WEB = /^https:\/\/([^\/]+\.)?nuviosports\./;

  // ---- Networks: "US: ESPN 2 HD", "ESPN2" and "espn two" are all "espn2" ----
  var QUALITY = /^(hd|fhd|uhd|sd|4k|hevc|h265|1080p|720p|east|us|usa)$/, ALIASES = {};
  [['espn2', 'espn 2', 'espn two'], ['espnu', 'espn u'], ['espnews', 'espn news'], ['fs1', 'fox sports 1', 'fox sports one'], ['fs2', 'fox sports 2'],
    ['cbssn', 'cbs sports network', 'cbs sports net', 'cbs sport network'], ['btn', 'big ten network', 'big 10 network', 'b1g network'],
    ['accn', 'acc network', 'acc net'], ['secn', 'sec network', 'sec net'], ['usa', 'usa net', 'usa network'], ['nfln', 'nfl network', 'nfl net'],
    ['nhln', 'nhl network', 'nhl net'], ['mlbn', 'mlb network', 'mlb net'], ['nbatv', 'nba tv', 'nba television'], ['cw', 'the cw', 'cw network'],
    ['trutv', 'tru tv'], ['golf', 'golf channel'], ['tnt', 'tnt sports'], ['pac12n', 'pac 12 network'], ['lhn', 'longhorn network'],
    ['espndeportes', 'espn deportes'], ['tudn', 'univision deportes']].forEach(function (list) {
    list.forEach(function (name) { ALIASES[squash(name)] = list[0]; });
  });
  function squash(name) {
    var words = name.toLowerCase().replace(/\(.*?\)|\[.*?\]|\{.*?\}/g, ' ').replace(/^\s*(us|usa|united states)\s*[:|\-]+/, ' ')
      .replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
    if (words.length > 1 && /^usa?$/.test(words[0]) && words[1].indexOf('net') !== 0) words.shift(); // "USA ESPN" is ESPN, "USA Network" stays
    while (words.length > 1 && QUALITY.test(words[words.length - 1])) words.pop();
    return words.join('');
  }
  function network(name) { var k = squash(name); return ALIASES.hasOwnProperty(k) ? ALIASES[k] : k; }

  // ---- Games ----
  function team(c, college) {
    var t = c.team || {}, rank = (c.curatedRank && c.curatedRank.current) || 99, names = [];
    // Pros go by nickname, colleges by school; a pro city or a college nickname alone is too vague.
    [t.displayName, t.shortDisplayName, college ? t.location : t.name].forEach(function (n) {
      var w = TV.words(n);
      if (w.length >= 4 && names.indexOf(w) < 0) names.push(w);
      if (/ st$/.test(w) && names.indexOf(w + 'ate') < 0) names.push(w + 'ate');
    });
    return { id: String(t.id || ''), name: t.shortDisplayName || t.displayName || '', rank: rank >= 1 && rank <= 25 ? rank : 0, score: c.score || '', names: names, color: t.color || '',
      logo: small(t.logo || (t.logos && t.logos[0] && t.logos[0].href)) };
  }
  function small(logo) { return logo ? 'https://a.espncdn.com/combiner/i?img=' + logo.replace(/^https?:\/\/[^\/]+/, '') + '&h=100&w=100' : null; }
  function parse(league, e) {
    var status = e.status || {}, type = status.type || {}, c = (e.competitions || [])[0], g;
    if (!c || (type.state !== 'in' && type.state !== 'pre')) return null; // over, postponed or canceled
    g = { id: e.id, league: league[0], live: type.state === 'in', status: type.shortDetail || '', start: new Date(e.date).getTime(), networks: [], weight: league[3] };
    (c.competitors || []).forEach(function (x) { g[x.homeAway === 'home' ? 'home' : 'away'] = team(x, league[4]); });
    if (!g.home || !g.away || !g.home.name || !g.away.name) return null;
    function add(n) { n = (n || '').trim(); if (n && g.networks.indexOf(n) < 0) g.networks.push(n); }
    [true, false].forEach(function (national) { // national channels before local ones
      (c.geoBroadcasts || []).forEach(function (b) { if ((!!b.market && b.market.type === 'National') === national) add(b.media && b.media.shortName); });
    });
    (c.broadcasts || []).forEach(function (b) { (b.names || []).forEach(add); });
    // Where a favorite team of yours is in your list, or 1000.
    var teams = TV.prefs.get('teams');
    g.favorite = Math.min.apply(null, [g.home, g.away].map(function (t) {
      var at = teams.indexOf(league[0].replace('’', '\'') + '|' + t.id);
      return at < 0 ? 1000 : at;
    }));
    [g.home, g.away].forEach(function (t) { if (t.rank) g.weight += 26 - t.rank; });
    if (e.season && e.season.type === 3) g.weight += 40;
    if (g.live) {
      var margin = Math.abs(g.home.score - g.away.score), sport = league[1].split('/')[0];
      if (margin <= (sport === 'football' ? 8 : sport === 'basketball' ? 6 : 1)) g.weight += 15;
      if (status.period >= 4) g.weight += 5;
    }
    return g;
  }
  function day(t) {
    var d = new Date(t);
    return String(d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate());
  }
  // Live games, most important first, then ones starting soon. `only` limits it to some leagues.
  // done(games, the leagues that answered). `today`: everything left today, for the Sports page.
  function games(only, done, today) {
    var now = Date.now(), jobs = [], answered = {};
    LEAGUES.forEach(function (l) {
      if (only && only.indexOf(l[0]) < 0) return;
      jobs.push([l, day(now)]);
      if (new Date(now).getHours() < 4) jobs.push([l, day(now - 86400000)]); // last night's late games
    });
    TV.each(jobs, 3, function (j, next) {
      TV.get(ESPN + j[0][1] + '/scoreboard?dates=' + j[1] + (j[0][2] ? '&' + j[0][2] : ''), function (error, r) {
        if (!error) answered[j[0][0]] = true;
        next(((r && r.events) || []).map(function (e) { return parse(j[0], e); }));
      });
    }, function (lists) {
      var seen = {};
      done([].concat.apply([], lists).filter(function (g) {
        if (!g || seen[g.id] || !(g.live || g.favorite < 1000 || (today ? g.start > now - 600000 && day(g.start) === day(now) : Math.abs(g.start - now) < SOON))) return false; // a favorite's show all day
        return (seen[g.id] = true);
      }), answered);
    });
  }
  function order(list) {
    return list.sort(function (a, b) { return a.favorite !== b.favorite ? a.favorite - b.favorite : a.live !== b.live ? (a.live ? -1 : 1) : a.live ? b.weight - a.weight : a.start - b.start || b.weight - a.weight; });
  }

  // ---- Your add-ons' live channels, and listings of single games ----
  var lineup = null, lineupAt = 0;
  function channels(done) {
    if (lineup && Date.now() - lineupAt < 900000) return done(lineup);
    TV.stremio.addons(function (error, addons) {
      if (error) return done(lineup);
      var jobs = [];
      addons.forEach(function (a) {
        (a.manifest.catalogs || []).forEach(function (c) {
          var extra = c.extra || [], required = extra.filter(function (x) { return x.isRequired; }).map(function (x) { return x.name; }).concat(c.extraRequired || []);
          if (!/^(tv|live|events?|sports?)$/i.test(c.type) || /replay|highlight/i.test(c.name + ' ' + c.id)) return;
          if (required.some(function (n) { return n !== 'genre'; })) return;
          var genres = (extra.filter(function (x) { return x.name === 'genre'; })[0] || {}).options || [], url = a.base + '/catalog/' + encodeURIComponent(c.type) + '/' + encodeURIComponent(c.id);
          if (required.indexOf('genre') < 0) jobs.push({ addon: a, type: c.type, url: url, extra: '' });
          genres.filter(function (g) { return required.indexOf('genre') >= 0 || /sport/i.test(g); }).slice(0, 8).forEach(function (g) {
            jobs.push({ addon: a, type: c.type, url: url, extra: 'genre=' + encodeURIComponent(g) });
          });
        });
      });
      TV.each(jobs, 4, function (j, next) {
        var all = [];
        (function page(n) {
          var query = [j.extra, all.length ? 'skip=' + all.length : ''].filter(Boolean).join('&');
          TV.get(j.url + (query ? '/' + query : '') + '.json', function (e, r) {
            var metas = (r && r.metas) || [];
            all = all.concat(metas);
            if (metas.length >= 50 && n < 10) page(n + 1); else next(all.map(function (m) { return { id: m.id, type: m.type || j.type, name: m.name || '', addon: j.addon.name }; }));
          });
        })(1);
      }, function (lists) {
        lineup = sort([].concat.apply([], lists));
        lineupAt = lineup.count ? Date.now() : 0; // none yet: look again next time
        done(lineup);
      });
    });
  }
  function sort(list) {
    var out = { networks: {}, stations: {}, events: [], count: 0 }, seen = {};
    list.forEach(function (c) {
      if (!c.id || !c.name || seen[c.id] || /\u23ea|\breplay\b|\bhighlights?\b|\bcondensed\b|\brecap\b/i.test(c.name)) return;
      seen[c.id] = true;
      out.count++;
      if (/[a-z0-9]{2,}.*\s(vs\.?|v|@|at)\s.*[a-z0-9]{2,}/i.test(c.name)) { out.events.push(c); return; }
      var k = network(c.name), local = /^(abc|cbs|nbc|fox)\s*\d+\b/i.exec(c.name.trim());
      (out.networks[k] = out.networks[k] || []).push(c);
      if (local) (out.stations[local[1].toLowerCase()] = out.stations[local[1].toLowerCase()] || []).push(c);
    });
    return out;
  }

  // Whether a listing like "LIVE: Seattle Seahawks vs Arizona Cardinals - NFL" is this game.
  function isGame(listing, g) {
    var re = /\s(?:vs\.?|v|@|at)\s/gi, m, women = /^(Women|WNBA)/.test(g.league);
    function ends(side, t) { return t.names.some(function (n) { return side === n || side.slice(-n.length - 1) === ' ' + n; }); }
    function starts(side, t) {
      return t.names.some(function (n) { return side === n || (side.indexOf(n + ' ') === 0 && /^ (w|women|womens|m|men|mens|fc|sc|ncaa[bfw]?|nfl|nba|nhl|mlb|wnba)$/.test(side.slice(n.length))); });
    }
    while ((m = re.exec(listing))) {
      var left = TV.words(listing.slice(0, m.index)), right = TV.words(listing.slice(m.index + m[0].length).split(/\s[-|–—]\s/)[0]);
      if (/ (w|women|womens)$/.test(left) || / (w|women|womens)$/.test(right)) {
        if (!women) continue;
        left = left.replace(/ (w|women|womens)$/, '');
      }
      if ((ends(left, g.away) && starts(right, g.home)) || (ends(left, g.home) && starts(right, g.away))) return true;
      re.lastIndex = m.index + 1;
    }
    return false;
  }
  // The channels showing a game, best first: its own listing, then its networks. A local ABC,
  // CBS, NBC or Fox station will do when this is the only game on that network around then.
  function find(lineup, g, all) {
    var found = lineup.events.filter(function (c) { return isGame(c.name, g); });
    function add(list) { (list || []).forEach(function (c) { if (found.indexOf(c) < 0) found.push(c); }); }
    g.networks.forEach(function (n) { add(lineup.networks[network(n)]); });
    g.networks.forEach(function (n) {
      var k = network(n), alone = !all.some(function (o) {
        return o !== g && Math.abs(o.start - g.start) < 4 * 3600000 && o.networks.some(function (x) { return network(x) === k; });
      });
      if (alone) add(lineup.stations[k]);
    });
    return found.slice(0, 6);
  }

  var kept = [], day_ = []; // every game last seen, so a refresh can ask only for the leagues playing now
  function load(quick, done) {
    var only = null;
    if (quick) {
      only = kept.filter(function (g) { return g.live || g.start < Date.now() + 300000; }).map(function (g) { return g.league; });
      if (!only.length) return done(null);
    }
    channels(function (lineup) {
      if (!lineup) return done(null);
      if (!lineup.count) return done([]);
      games(only, function (list, answered) {
        // A league that didn't answer keeps its games as they were.
        list = list.concat(kept.filter(function (g) { return !answered[g.league]; }));
        kept = list;
        list.forEach(function (g) { g.channels = find(lineup, g, list); });
        done(order(list.filter(function (g) { return g.channels.length; })).slice(0, 15));
      });
    });
  }

  // For the Sports page: every game on now or later today, with the channels that have it (if any).
  // `quick` asks only for the leagues playing now. done(null) when there's nothing new.
  function today(quick, done) {
    var only = null;
    if (quick) {
      only = day_.filter(function (g) { return g.live || g.start < Date.now() + 300000; }).map(function (g) { return g.league; });
      if (!only.length) return done(null);
    }
    channels(function (lineup) {
      games(only, function (list, answered) {
        day_ = list = list.concat(day_.filter(function (g) { return !answered[g.league]; }));
        list.forEach(function (g) { g.channels = lineup ? find(lineup, g, list) : []; });
        done(order(list));
      }, true);
    });
  }

  function league(label) { return LEAGUES.filter(function (l) { return l[0].replace('’', '\'') === label.replace('’', '\''); })[0]; }
  // A game from a team's schedule, finished or still to come.
  function scheduled(l, e) {
    var c = (e.competitions || [])[0] || {}, type = (c.status || e.status || {}).type || {}, g;
    g = { id: e.id, league: l[0], live: type.state === 'in', final: !!type.completed, status: type.shortDetail || '', start: new Date(e.date).getTime(), networks: [], channels: [], favorite: 1000, weight: 0 };
    (c.competitors || []).forEach(function (x) {
      var t = g[x.homeAway === 'home' ? 'home' : 'away'] = team(x, l[4]);
      t.score = x.score ? String(x.score.displayValue || (typeof x.score === 'object' ? '' : x.score)) : '';
      t.won = !!x.winner;
    });
    (c.broadcasts || []).forEach(function (b) { var n = b.media && b.media.shortName; if (n && g.networks.indexOf(n) < 0) g.networks.push(n); });
    return g.home && g.away && g.home.name && g.away.name ? g : null;
  }
  // A team: its record, standing, games to come and recent results. key: "NBA|13".
  // With `brief`, just who they are and their record.
  function teamPage(key, brief, done) {
    var parts = key.split('|'), l = league(parts[0]);
    if (!l) return done(null);
    TV.get(ESPN + l[1] + '/teams/' + parts[1], function (error, r) {
      var t = r && r.team, items;
      if (!t) return done(null);
      items = (t.record && t.record.items) || [];
      var page = { key: key, league: l[0], name: t.displayName || '', logo: small(t.logos && t.logos[0] && t.logos[0].href), color: t.color || '',
        record: (items[0] && items[0].summary) || '', standing: t.standingSummary || '', upcoming: [], results: [] };
      if (brief) return done(page);
      // In the postseason ESPN lists only that: a team that isn't in it shows its regular season.
      TV.get(ESPN + l[1] + '/teams/' + parts[1] + '/schedule', function (e2, s) {
        if (s && s.events && s.events.length) return show(s);
        TV.get(ESPN + l[1] + '/teams/' + parts[1] + '/schedule?seasontype=2', function (e3, regular) { show(regular); });
      });
      function show(s) {
        var all = ((s && s.events) || []).map(function (e) { return scheduled(l, e); }).filter(Boolean);
        all.forEach(function (g) { [g.home, g.away].forEach(function (x) { if (x.id === parts[1]) x.color = page.color; }); });
        page.upcoming = all.filter(function (g) { return !g.final && (g.live || g.start > Date.now() - 4 * 3600000); }).sort(function (a, b) { return a.start - b.start; }).slice(0, 12);
        page.results = all.filter(function (g) { return g.final; }).sort(function (a, b) { return b.start - a.start; }).slice(0, 12);
        done(page);
      }
    });
  }

  // Every link for a game's channels, in channel order.
  function links(g, done) {
    TV.stremio.addons(function (error, addons) {
      if (error) return done([]);
      var found = g.channels.map(function () { return []; }), over = false, soon, result = null;
      function finish() {
        if (over) return;
        over = true;
        clearTimeout(soon);
        check([].concat.apply([], found), function (list) { result = list; done(list); });
      }
      // Links that came in after that join the end of the list.
      function late() {
        if (!over) return finish();
        if (!result) return setTimeout(late, 500);
        var have = {};
        result.forEach(function (o) { have[o.url] = true; });
        check([].concat.apply([], found).filter(function (o) { return !have[o.url]; }), function (more) {
          more.forEach(function (o) { if (o.up !== false) result.push(o); });
          TV.log('late channels', more.length);
        });
      }
      TV.each(g.channels, 4, function (c, next) {
        TV.each(addons.filter(function (a) { return TV.stremio.serves(a.manifest, 'stream', c.type, c.id); }), 4, function (a, next2) {
          TV.get(a.base + '/stream/' + encodeURIComponent(c.type) + '/' + encodeURIComponent(c.id) + '.json', function (e, r) {
            var links = ((r && r.streams) || []).filter(function (s) { return /^https?:/.test(s.url); }).map(function (s) {
              return { url: location.protocol === 'https:' ? s.url.replace(/^http:/, 'https:') : s.url, channel: c.name, height: TV.streams.read(s, a).height, addon: TV.streams.clean(a.name),
                about: [s.name, s.title, s.description].filter(Boolean).join('\n'), web: WEB.test(s.url) || !TV.streams.playable({ url: s.url }) };
            });
            links = links.filter(function (o) { return !o.web; }).concat(webLinks(links));
            found[g.channels.indexOf(c)] = found[g.channels.indexOf(c)].concat(links);
            if (links.length && !soon) soon = setTimeout(finish, 1500); // don't wait long for the rest
            next2();
          }, 12000);
        }, function () { next(); });
      }, late);
    });
  }
  // The web engine shows H.264 only, and one add-on can list a hundred links for a game: the
  // best few, English and American first.
  function webLinks(links) {
    return links.filter(function (o) { return o.web && !/hevc|h\.?265|\b4k\b|2160|av1/i.test(o.about); }).map(function (o, i) {
      var mbps = parseFloat((/~\s*([\d.]+)\s*Mbps/i.exec(o.about) || [])[1]) || 0, line = (/\ud83d\udcfa\s*([^\n]+)/.exec(o.about) || [])[1];
      o.rank = (/h\.?264|\bavc\b/i.test(o.about) ? 100 : 0) + (o.height === 1080 ? 30 : o.height === 720 ? 25 : 0) + (/\bUS\b/.test(o.about) ? 25 : 0) +
        (/english/i.test(o.about) ? 40 : /\[[A-Z]{2} \u2022/.test(o.about) ? -60 : 0) - (mbps > 9 ? 25 : 0) - i * 0.01;
      if (line) o.channel = TV.streams.clean(line.replace(/\[.*$/, '')).replace(/\s*\u00b7\s*$/, '');
      return o;
    }).sort(function (a, b) { return b.rank - a.rank; }).slice(0, 8);
  }
  // Asks every link at once whether it's up. Ones that are go first (the one that last worked
  // at the front), ones that said no go last. done() as soon as that's clear.
  function check(links, done) {
    var seen = {}, left, over = false, soon, good = TV.store.get('goodChannels', []);
    links = links.filter(function (o) { return seen[o.url] ? false : (seen[o.url] = true); });
    left = links.length;
    if (!left) return done([]);
    function finish() {
      if (over) return;
      over = true;
      clearTimeout(soon);
      links.forEach(function (o, i) { o.order = (o.up === false ? 1000 : o.up ? 0 : 500) - (good.indexOf(server(o)) >= 0 ? 400 : 0) + (o.web ? 200 : 0) + i; });
      done(links.sort(function (a, b) { return a.order - b.order; }));
    }
    links.forEach(function (o) {
      // Not these: there are many, and hls.js finds out just as fast whether one works.
      if (o.web) { if (--left === 0) finish(); return; }
      TV.answers(o.url, 4000, function (status) {
        o.up = status ? status >= 200 && status < 300 : undefined; // 0: it won't say to a web page
        if (o.up && !soon) soon = setTimeout(finish, 700);
        if (--left === 0) finish();
      });
    });
  }
  function server(o) { return o.channel + '|' + (/^https?:\/\/([^\/?]+)/.exec(o.url) || [])[1]; }
  function worked(option, yes) {
    var good = TV.store.get('goodChannels', []).filter(function (x) { return x !== server(option); });
    if (yes) good.push(server(option));
    TV.store.set('goodChannels', good.slice(-40));
  }
  return { load: load, today: today, teamPage: teamPage, scheduled: scheduled, league: league, small: small, links: links, check: check, webLinks: webLinks, worked: worked, network: network, sort: sort, isGame: isGame, find: find, parse: parse, leagues: LEAGUES };
})();
