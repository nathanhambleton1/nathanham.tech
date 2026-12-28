// The pages: signing in, Home, a title, Sports, Favorites, Find Something to Watch, Search
// and Settings. Each has an address after the #, so Back and reloading work.
import { h, add, icon, button, round, spinner, picture, web, toast, sheet, versionRow, go, enc } from './dom.js';
import { Player } from './player.js';

const S = TV.stremio, view = document.getElementById('view'), bar = document.getElementById('bar'), glow = document.getElementById('glow');
const call = (f, ...args) => new Promise(r => f(...args, (error, value) => r({ error, value }))); // done(error, value) as a promise
const poster = id => 'https://images.metahub.space/poster/medium/' + id + '/img';
let page = null; // the page showing: { el, leave() }
let player = null, home = null;

function backdrop(url) {
  glow.style.backgroundImage = web(url) ? `url("${url.replace(/["\\\n]/g, encodeURIComponent)}")` : '';
  glow.classList.toggle('on', !!web(url));
  tint(url);
}
// The color of the very top edge. A phone paints the strip around its clock and Dynamic Island
// itself, in the page's color, so the page starts in a color from the artwork there.
const PLAIN = '#08090c', theme = document.querySelector('meta[name=theme-color]');
let edge = PLAIN, tinted = '';
function paintTop(color) {
  document.documentElement.style.setProperty('--top', color);
  theme.content = color;
}
function tint(url, strength = 0.42) {
  tinted = url;
  if (!web(url)) return paintTop(edge = PLAIN);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (tinted !== url) return;
    try {
      const c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = c.height = 1;
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight / 3, 0, 0, 1, 1);
      const p = x.getImageData(0, 0, 1, 1).data;
      edge = '#' + [8, 9, 12].map((b, i) => Math.round(b + (p[i] - b) * strength).toString(16).padStart(2, '0')).join('');
    } catch (e) { edge = PLAIN; }
    if (!player) paintTop(edge);
  };
  img.src = url;
}

// ---- Signing in ----
// Stremio's own approval page does the asking, so no password is ever typed here.
function signIn() {
  const code = h('div.code', null, '····'), status = h('p.dim.waiting', null, spinner(), 'Getting a code…');
  const open = h('a.pill.main', { target: '_blank', rel: 'noopener', 'aria-disabled': 'true' }, icon('link'), h('span', null, 'Sign in with Stremio'));
  const el = h('section.signin', null, h('div.signin-card', null,
    h('img.logo', { src: 'icon.png', alt: '' }), h('h1', null, 'TV Home'),
    h('p', null, 'Sign in once in this browser. Your add-ons, streaming links, Continue Watching and favorites come with your account.'),
    open, h('p.dim', null, 'Or open link.stremio.com on your phone and enter'), code, status,
    h('p.fine', null, 'You sign in on Stremio’s site, so your password never comes here. The sign-in stays in this browser.')));
  let over = false, timer;
  const say = (...what) => status.replaceChildren(...what);
  async function begin() {
    const { error, value } = await call(S.linkCode);
    if (over) return;
    if (error) { say(spinner(), 'Can’t reach Stremio. Trying again…'); timer = setTimeout(begin, 5000); return; }
    code.textContent = value.code;
    open.href = 'https://link.stremio.com/' + enc(value.code);
    open.removeAttribute('aria-disabled');
    say(spinner(), 'Waiting for you to approve it');
    let asked = 0;
    const ask = () => S.linked(value.code, key => {
      if (over) return;
      if (key) { S.signIn(key); toast('Signed in'); return start(); }
      if (++asked > 200) return begin(); // codes run out after a while
      timer = setTimeout(ask, 2500);
    });
    timer = setTimeout(ask, 2500);
  }
  begin();
  paintTop(edge = '#1b2536');
  return { el, leave() { over = true; clearTimeout(timer); } };
}
function signedOut() {
  S.signOut();
  home = null;
  toast('Stremio signed this browser out. Sign in again to keep watching.');
  start();
}

// ---- Shelves and cards ----
function shelf(title, cls = '') {
  const strip = h('div.strip'), el = h('section.shelf' + cls, { hidden: true }, h('div.shelf-head', null, h('h2', null, title)), strip);
  const turn = by => strip.scrollBy({ left: by * strip.clientWidth * 0.85, behavior: 'smooth' });
  el.append(h('div.arrows', null, round('left', 'Back', () => turn(-1)), round('chevron', 'More', () => turn(1))));
  return { el, strip,
    ghosts(wide) { el.hidden = false; strip.replaceChildren(...Array.from({ length: 8 }, () => h('div.card.ghost' + (wide ? '.wide' : ''), null, h('div.art')))); },
    fill(cards) { el.hidden = !cards.length; strip.replaceChildren(...cards); } };
}
function card(c) {
  const box = picture(c.wide ? [c.image, S.background(c.id)] : [c.image, /^tt/.test(c.id) && poster(c.id)], c.name);
  if (c.progress) box.append(h('div.meter', null, h('i', { style: `width:${Math.round(c.progress * 100)}%` })));
  if (c.rating) box.append(h('span.rating', null, '★ ' + c.rating.toFixed(1)));
  return h('a.card' + (c.wide ? '.wide' : ''), { href: `#/title/${enc(c.type)}/${enc(c.id)}`, 'aria-label': c.name, onmouseenter: () => backdrop(S.background(c.id)) }, box,
    (c.wide || c.named) && h('b', null, c.name), (c.wide || c.named) && h('small', null, c.detail || '\u00a0'));
}
const shade = color => /^[0-9a-f]{6}$/i.test(color || '') ? `color-mix(in srgb, #${color} 72%, #0b0d11)` : '#252b35';
const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function sportsGhosts(s, count = 4) {
  s.el.hidden = false;
  s.el.setAttribute('aria-busy', 'true');
  s.strip.replaceChildren(...Array.from({ length: count }, () => h('div.card.wide.game-ghost', { 'aria-hidden': 'true' },
    h('div.art', null, h('div.game-ghost-team', null, h('i')), h('div.game-ghost-team', null, h('i')), h('span.game-ghost-score')),
    h('span.game-ghost-title'), h('span.game-ghost-detail'))));
}
function sportsFill(s, cards) {
  s.el.setAttribute('aria-busy', 'false');
  s.fill(cards);
}
function gameCard(g) {
  const side = t => h('div.team', { style: `background:${shade(t.color)}` }, t.logo ? h('img', { src: t.logo, alt: '', loading: 'lazy' }) : h('span', null, t.name));
  const named = t => (t.rank ? '#' + t.rank + ' ' : '') + t.name;
  const channel = g.sourcePending ? 'Checking sources…' : g.channels.length ? (g.networks[0] || TV.streams.clean(g.channels[0].name)) : (g.networks[0] ? g.networks[0] + ' · No source found' : 'No source found');
  return h('button.card.wide.game', { type: 'button', onclick: () => watchGame(g) },
    h('div.art', null, side(g.away), side(g.home),
      h('span.score', null, g.live ? `${g.away.score}  –  ${g.home.score}` : clock(g.start)),
      g.live ? h('span.tag.live', null, 'LIVE') : h('span.tag', null, g.league), g.live && h('span.when', null, g.status)),
    h('b', null, `${named(g.away)} vs ${named(g.home)}`), h('small', null, `${g.league}  ·  ${channel}`));
}

// ---- Playing ----
function play(want, options) {
  if (player) player.close();
  player = new Player(want, { ...options, closed() { player = null; paintTop(edge); if (options.closed) options.closed(); } });
  paintTop('#000000');
}
function watchGame(g) {
  if (!g.live && g.start > Date.now() + 600000) return toast(`Starts at ${clock(g.start)}${g.networks[0] ? ' on ' + g.networks[0] : ''}.`);
  play({ live: true, type: 'tv', id: g.id, videoId: g.id, name: `${g.away.name} vs ${g.home.name}`, episodeName: g.league, game: g }, {
    find: done => TV.sports.links(g, (links, why) => done(links, why || 'None of your add-ons have a link for this game right now.')) });
}

// ---- Home ----
function makeHome() {
  const year = new Date().getFullYear(), hello = h('div'), watching = shelf('Continue Watching'), sports = shelf('Live Sports', '.sports');
  const rows = [['Popular Movies', 'movie', 'top', ''], ['Popular Shows', 'series', 'top', ''], ['New Movies', 'movie', 'year', 'genre=' + year], ['New Shows', 'series', 'year', 'genre=' + year]]
    .map(r => ({ r, s: shelf(r[0]) }));
  const el = h('div.home', null, hello, watching.el, sports.el, rows.map(x => x.s.el));
  sports.el.querySelector('h2').append(h('i.dot'));
  sports.el.querySelector('.shelf-head').append(h('a.more', { href: '#/sports' }, 'All Games'));
  watching.ghosts(true);
  sportsGhosts(sports);
  let drawn = '', failed = 0;
  function refresh() {
    S.sendUnsaved(async () => {
      const { error, value } = await call(S.continueWatching);
      if (error === 'signed out') return signedOut();
      if (error) { if (!drawn) watching.fill([]); return; }
      const now = JSON.stringify(value);
      if (now !== drawn) watching.fill(value.map(card));
      if (!drawn && value[0]) backdrop(value[0].image);
      drawn = now;
    });
  }
  for (const { r, s } of rows) {
    s.ghosts();
    S.catalog(r[1], r[2], r[3], (error, list) => {
      s.fill(error ? [] : list.map(card));
      if (error && ++failed === rows.length) hello.append(message('offline', 'Can’t reach Stremio', 'Check your internet connection, then reload this page.'));
    });
  }
  S.addons((error, list) => {
    if (error || setUp(list)) return;
    hello.replaceChildren(noAddons());
  });
  const games = watchScores((quick, done) => TV.sports.load(quick, done), (list, status = {}) => { if (status.pending && !list.length) sportsGhosts(sports); else sportsFill(sports, list.map(gameCard)); });
  TV.favorites.sync();
  TV.prefs.pull();
  return { el, keep: true, show() { refresh(); games.start(); }, leave: games.stop };
}
// Asks for scores every 45 seconds while showing, and the whole list every ten minutes.
function watchScores(load, show) {
  let timer, busy = false, fullAt = 0, on = false;
  function tick() {
    clearTimeout(timer);
    if (!on) return;
    timer = setTimeout(tick, 45000);
    if (busy || document.hidden) return;
    const full = Date.now() - fullAt > 600000;
    busy = true;
    load(!full, (list, status = {}) => { if (!status.pending) { busy = false; if (list && full && !status.scoreError && !status.channelError) fullAt = Date.now(); } if (on && list) show(list, status); });
  }
  return { start() { on = true; tick(); }, stop() { on = false; clearTimeout(timer); } };
}
const message = (mark, title, text, ...more) => h('div.message', null, icon(mark), h('h2', null, title), h('p.dim', null, text), more);
// What every new Stremio account starts with: none of it has videos a browser can play.
const STARTER = /watchhub\.strem\.io|publicdomainmovies|\/\/(127\.0\.0\.1|localhost):11470/;
const setUp = list => list.some(a => !STARTER.test(a.transportUrl) && ['movie', 'series'].some(t => S.serves(a.manifest, 'stream', t, 'tt0111161')));
const noAddons = () => message('link', 'One more step to play', 'Your Stremio account doesn’t have an add-on with videos yet. Add one and movies and shows play right here. It’s saved to your account, so you only do it once.', button('link', 'Add an Add-on', () => addAddon(), '.main'));
function addAddon(added) {
  const input = h('input', { type: 'text', inputmode: 'url', placeholder: 'Add-on link', 'aria-label': 'Add-on link', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' }), say = h('p.dim');
  const save = button('', 'Add', null, '.main');
  const form = h('form.addon-form', { onsubmit: e => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    say.replaceChildren(spinner(), 'Adding it to your account');
    S.install(input.value, (error, name) => {
      save.disabled = false;
      if (error) return say.replaceChildren(error + '.');
      close();
      toast(TV.streams.clean(name) + ' added');
      home = null; // its shelves and games may change
      if (added) added(); else route();
    });
  } }, h('p', null, 'Open the add-on’s page, choose its settings (with your debrid service, if you have one), then copy its install link and paste it here.'), h('label.field.boxed', null, icon('link'), input), save, say,
    h('p.dim', null, 'Add-ons are made by other people, and whoever runs one can see what you look up in it. Only add ones you trust.'));
  save.type = 'submit';
  const close = sheet('Add an add-on', 'Saved to your Stremio account, on every device', form, '.small');
  input.focus({ preventScroll: true });
}

// ---- A title ----
function title(type, id) {
  const series = type === 'series', el = h('div.title.loading', null, spinner()), found = {};
  let meta, state = null, watched = {}, season = 0, gone = false;
  const FINISHED = S.FINISHED;
  function resumeAt(video) {
    if (!state || !(state.duration > 0) || (state.video_id && state.video_id !== video)) return 0;
    const p = state.timeOffset / state.duration;
    return p > 0 && p < FINISHED ? state.timeOffset / 1000 : 0;
  }
  // The episode you're up to: the one you're in, or the next one out, or the first.
  function upTo() {
    if (!series) return { id };
    const all = S.episodes(meta.videos), at = all.find(v => state && v.id === state.video_id);
    if (!at) return all[0];
    const done = !resumeAt(at.id) && (watched[at.id] || (!(state.timeOffset > 0) && state.timesWatched > 0));
    return done ? S.nextEpisode(at.id, all) || at : at;
  }
  const want = v => ({ type, id, videoId: v.id, name: meta.name, title: meta.name, poster: meta.poster, logo: meta.logo, videos: meta.videos, image: web(meta.background) || S.background(id, true),
    episodeName: series ? [S.episodeLabel(v.id), v.name || v.title].filter(Boolean).join('  ·  ') : '', minutes: TV.minutes(meta.runtime) || parseInt(meta.runtime, 10) || 0 });
  // Looked up once per video and kept while the page is open.
  function versions(v) {
    return found[v.id] = found[v.id] || call(TV.streams.find, want(v)).then(({ error, value }) => {
      const list = value || [];
      if (!list.length) delete found[v.id];
      return { list, elsewhere: list.elsewhere || [], why: list.problem ? list.problem + '.' : error === 'none' ? 'None of your Stremio add-ons have videos for this.' : error ? 'Couldn’t reach your add-ons.' : 'No versions a browser can play yet.' };
    });
  }
  function start(v, { over = false, index = 0 } = {}) {
    play({ ...want(v), resume: over ? 0 : resumeAt(v.id) }, {
      index,
      find: done => versions(v).then(r => done(r.list, r.why)),
      changed(video, position, duration) {
        const done = position > duration * FINISHED;
        state = { ...state, video_id: video, duration: duration * 1000, timeOffset: done ? 0 : position * 1000 };
        if (done) { watched[video] = true; state.timesWatched = (state.timesWatched || 0) + 1; }
      },
      closed() { if (!gone) draw(); },
    });
  }
  async function list(v) {
    const r = await versions(v);
    if (gone) return;
    if (!r.list.length) return toast(r.why);
    const close = sheet('Versions', `${r.list.length} found  ·  best match first`, r.list.slice(0, 60).map((o, i) => versionRow(o, !i, false, () => { close(); start(v, { index: i }); })));
  }
  function trailer(key) {
    sheet('Trailer', meta.name, h('iframe', { src: `https://www.youtube-nocookie.com/embed/${key}?autoplay=1`, allow: 'autoplay; fullscreen; encrypted-media', allowfullscreen: true, title: 'Trailer', referrerpolicy: 'strict-origin' }), '.video');
  }
  function episodes() {
    const now = new Date().toISOString(), next = upTo();
    return h('div.episodes', null, S.episodes(meta.videos).filter(v => v.season === season).map(v => {
      const out = v.released && v.released <= now, r = resumeAt(v.id), box = picture([v.thumbnail, S.background(id)], '');
      if (r) box.append(h('div.meter', null, h('i', { style: `width:${Math.round(r * 100000 / state.duration)}%` })));
      if (watched[v.id]) box.append(h('span.seen', { title: 'Watched' }, icon('check')));
      const when = new Date(v.released || '');
      return h('button.episode' + (v.id === next.id ? '.next' : '') + (out ? '' : '.later'), { type: 'button', onclick: () => out ? start(v) : toast('This episode isn’t out yet.') }, box,
        h('div', null, h('b', null, `${v.episode || v.number}. ${v.name || v.title || 'Episode'}`),
          h('small', null, r ? TV.remaining(state.duration / 1000 - r) : isNaN(when) ? 'Not out yet' : (out ? '' : 'Coming ') + when.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })),
          h('p', null, v.overview || v.description || '')));
    }));
  }
  function draw() {
    const v = upTo(), at = v ? resumeAt(v.id) : 0, key = TV.trailer.find(meta), pick = h('p.pick', null, spinner(), 'Finding the best version');
    const names = (x, n) => [x || []].flat().slice(0, n).join(', ');
    const seasons = series ? [...new Set(S.episodes(meta.videos).map(e => e.season))] : [];
    if (!season && v) season = v.season;
    const heading = h('h1', null, meta.name);
    if (web(meta.logo)) {
      const logo = h('img.title-logo', { alt: meta.name });
      logo.onload = () => heading.replaceChildren(logo);
      logo.src = meta.logo;
    }
    const facts = [TV.years(meta), series ? seasons.length && `${seasons.length} Season${seasons.length === 1 ? '' : 's'}` : TV.length(TV.minutes(meta.runtime)), names(meta.genres || meta.genre, 3), meta.imdbRating && '★ ' + meta.imdbRating].filter(Boolean);
    const heart = round('heart', '', () => { TV.favorites.toggle({ id, type, name: meta.name, poster: meta.poster }); mark(); });
    const mark = () => { const on = TV.favorites.contains(id), say = on ? 'Remove from Favorites' : 'Add to Favorites'; heart.replaceChildren(icon(on ? 'hearted' : 'heart')); heart.classList.toggle('hearted', on); heart.title = say; heart.setAttribute('aria-label', say); };
    mark();
    const done = v && (series ? watched[v.id] : state && (state.flaggedWatched || state.timesWatched > 0));
    let guide = null;
    const showSeason = n => { season = n; const fresh = make(); guide.replaceWith(fresh); guide = fresh; };
    const make = () => h('div', null, seasons.length > 1 && h('div.chips', null, seasons.map(n => h('button.chip' + (n === season ? '.on' : ''), { type: 'button', onclick: () => showSeason(n) }, 'Season ' + n))), episodes());
    el.className = 'title';
    el.replaceChildren(
      h('div.hero-art', { style: `background-image:url("${S.background(id, true)}")` }),
      h('div.title-text', null, heading, h('p.facts', null, facts.join('   ·   ')), h('p.plot', null, meta.description || ''),
        h('p.credits', null, names(meta.cast, 4) && 'Starring ' + names(meta.cast, 4), !series && names(meta.director, 2) && h('span', null, 'Directed by ' + names(meta.director, 2))),
        v ? h('div.buttons', null, button('play', (at ? 'Resume' : 'Play') + (series ? ' ' + S.episodeLabel(v.id) : ''), () => start(v), '.main'),
          at > 0 && button('restart', 'Start Over', () => start(v, { over: true })), button('versions', 'Versions', () => list(v)), key && button('trailer', 'Trailer', () => trailer(key)), heart)
          : h('div.buttons', null, heart),
        at ? h('p.far', null, h('span.meter', null, h('i', { style: `width:${Math.round(at * 100000 / state.duration)}%` })), TV.remaining(state.duration / 1000 - at)) : done && h('p.far', null, icon('check'), 'Watched'),
        v ? pick : h('p.pick', null, 'No episodes listed yet.')),
      ...(series && v ? [guide = make()] : []));
    if (v) versions(v).then(async r => {
      if (r.list.length) return pick.replaceChildren(TV.streams.summary(r.list[0]));
      const { value } = await call(S.addons), ready = !value || setUp(value), others = r.elsewhere;
      pick.replaceChildren(ready ? r.why : 'To play this here, add an add-on with videos to your Stremio account.',
        !ready && h('span.buttons', null, button('link', 'Add an Add-on', () => addAddon())),
        others.length > 0 && h('span.watch-on', null, h('b', null, 'Watch it on'), h('span.buttons', null, others.slice(0, 6).map(x => h('a.pill', { href: x.url, target: '_blank', rel: 'noopener', title: x.about }, icon('out'), h('span', null, x.name))))));
    });
  }
  (async () => {
    const [m, mine] = await Promise.all([call(S.meta, type, id), call(S.library, [id])]);
    if (gone) return;
    if (mine.error === 'signed out') return signedOut();
    if (m.error) return el.replaceChildren(message('alert', 'Couldn’t load this title', 'Go back and try again.'));
    meta = m.value;
    document.title = meta.name + ' · TV Home';
    state = (mine.value && mine.value[0] && mine.value[0].state) || null;
    if (state && meta.videos) {
      watched = TV.watched.decode(state.watched, meta.videos.map(v => v.id)) || {};
      if (state.duration > 0 && state.timeOffset / state.duration >= FINISHED) watched[state.video_id] = true;
    }
    draw();
  })();
  backdrop(null);
  tint(S.background(id), 0.5);
  return { el, leave() { gone = true; } };
}

// ---- Sports ----
function sportsPage() {
  const live = shelf('Watch Live', '.sports'), scores = shelf('More Live Scores', '.sports'), later = h('div'), note = h('p.dim.note');
  const el = h('div.page', null, h('h1', null, 'Sports'), note, live.el, scores.el, later);
  sportsGhosts(live);
  const games = watchScores((quick, done) => TV.sports.today(quick, done), (list, status = {}) => {
    const now = list.filter(g => g.live), can = now.filter(g => g.channels.length);
    if (status.pending && !can.length) sportsGhosts(live, Math.min(4, now.length || 4));
    else sportsFill(live, can.map(gameCard));
    scores.fill(now.filter(g => !g.channels.length).map(gameCard));
    note.textContent = status.pending ? 'Checking your add-ons for live sources…' : status.scoreError ? 'Couldn’t refresh scores. Try again shortly.' : status.channelError ? 'Couldn’t reach all live add-on catalogs. You can still select a game to retry.' : can.length ? '' : now.length ? 'No matching sources yet. Select a live game to check again.' : list.length ? 'No games live right now.' : 'No games left today.';
    later.replaceChildren(...TV.sports.leagues.map(l => {
      const s = shelf(l[0] + '  ·  Later Today', '.sports');
      s.fill(list.filter(g => !g.live && g.league === l[0]).slice(0, 40).map(gameCard));
      return s.el;
    }));
  });
  backdrop(null);
  return { el, show: games.start, leave: games.stop };
}

// ---- Favorites ----
function favorites() {
  const el = h('div.page');
  const draw = () => {
    const list = TV.favorites.list();
    el.replaceChildren(h('h1', null, 'Favorites'), list.length ? h('div.grid', null, list.map(f => card({ id: f.id, type: f.type, name: f.name, image: S.poster(f.poster) })))
      : message('heart', 'No favorites yet', 'Press the heart on a movie or show to keep it here. Favorites follow you to the TV, Mac and iPhone.'));
  };
  draw();
  TV.favorites.sync(draw);
  backdrop(null);
  return { el };
}

// ---- Search ----
function search(query) {
  const el = h('div.page'), note = h('h1', null, query ? `Results for “${query}”` : 'Search');
  let gone = false;
  el.append(note);
  backdrop(null);
  if (query.length < 2) { el.append(message('search', 'Find a movie or show', 'Type in the box at the top.')); return { el }; }
  const wait = h('p.dim', null, spinner(), 'Searching');
  el.append(wait);
  S.search(query, rows => {
    if (gone) return;
    wait.remove();
    if (!rows.length) el.append(message('search', `Nothing found for “${query}”`, 'Check the spelling, or try fewer words.'));
    for (const r of rows) { const s = shelf(r.title); s.fill(r.cards.map(c => card({ ...c, named: true }))); el.append(s.el); }
  });
  return { el, leave() { gone = true; } };
}

// ---- Find Something to Watch ----
function finder() {
  const F = TV.finder, answers = { kind: 'movie', genre: null, era: 'any', taste: 'popular' };
  const el = h('div.page.finder'), out = h('div.finder-results'), choices = h('div.finder-filters');
  let pool = [], shown = {}, asked = 0, note = '', loading = false;
  const genreIcons = { Action: 'bolt', 'Sci-Fi': 'sparkles', Romance: 'heart', Crime: 'search', Sport: 'bolt', Mystery: 'search', History: 'calendar' };
  const change = (key, value) => { if (answers[key] === value) return; answers[key] = value; style(); find(); };
  function menu(key, entries, symbol, label, defaultValue) {
    const select = h('select', { 'aria-label': label, onchange: e => change(key, e.target.value) },
      entries.map(([value, words]) => h('option', { value, selected: answers[key] === value }, words)));
    return h('label.finder-menu' + (answers[key] !== defaultValue ? '.on' : ''), null,
      icon(symbol), select, icon('down'));
  }
  function style() {
    choices.replaceChildren(
      h('div.finder-segment', { role: 'group', 'aria-label': 'What to watch' },
        F.KINDS.map(([value, words]) => h('button' + (answers.kind === value ? '.on' : ''), { type: 'button', 'aria-pressed': String(answers.kind === value), onclick: () => change('kind', value) }, words))),
      h('div.finder-menus', null, menu('era', F.ERAS, 'calendar', 'Release date', 'any'), menu('taste', F.TASTES, 'sparkles', 'Taste', 'popular')),
      h('div.finder-genres', { role: 'group', 'aria-label': 'Genres' }, [[null, 'All genres'], ...F.GENRES.map(g => [g, g])].map(([value, words]) =>
        h('button.chip' + (answers.genre === value ? '.on' : ''), { type: 'button', 'aria-pressed': String(answers.genre === value), onclick: () => change('genre', value) }, icon(genreIcons[value] || (value ? 'play' : 'versions')), words))));
  }
  const shuffle = button('shuffle', 'Shuffle', () => { if (!loading && pool.length) draw(); }, '.main.finder-shuffle');
  const href = p => '#/title/' + enc(p.type) + '/' + enc(p.id);
  function moreCard(p) {
    const art = picture([p.poster, S.poster(p.poster)], p.name);
    if (p.rating) art.append(h('span.finder-rating', null, h('span', null, '★'), p.rating.toFixed(1)));
    return h('a.finder-pick', { href: href(p), 'aria-label': p.name }, art, h('b', null, p.name), h('small', null, p.years || (p.type === 'series' ? 'Series' : 'Movie')));
  }
  function draw() {
    const [first, ...rest] = F.draw(pool, shown, 13);
    shuffle.disabled = !first;
    if (!first) {
      backdrop(null);
      return out.replaceChildren(message('sparkles', 'Nothing matched', note || 'Try another genre or time.'));
    }
    const background = web(first.background) || S.background(first.id, true);
    backdrop(background || first.poster);
    const title = h('h2.finder-title', null, first.name);
    let mark = null;
    if (web(first.logo)) {
      const logo = h('img.finder-logo', { src: first.logo, alt: first.name, hidden: true, onerror: () => { logo.remove(); title.hidden = false; }, onload: () => { title.hidden = true; logo.hidden = false; } });
      title.hidden = false;
      mark = h('div.finder-mark', null, title, logo);
    }
    const facts = [first.years, first.type === 'series' ? 'Series' : TV.length(first.minutes), first.genres[0]].filter(Boolean);
    const hero = h('article.finder-hero', null,
      h('a.finder-art', { href: href(first), 'aria-label': 'Open ' + first.name }, picture([background, first.poster], '', false)),
      h('div.finder-shade'),
      h('div.finder-copy', null, h('span.finder-kicker', null, 'TONIGHT’S PICK'), mark || title,
        h('div.finder-facts', null, first.rating > 0 && h('span.finder-stars', null, '★ ', h('b', null, first.rating.toFixed(1))), facts.map(f => h('span', null, f))),
        first.description && h('p.finder-description', null, first.description),
        h('div.buttons.finder-actions', null, h('a.pill.main', { href: href(first) }, icon('play'), h('span', null, 'Watch this')), button('cycle', 'Not this one', draw))));
    out.replaceChildren(...[note && h('p.finder-note.dim', null, icon('alert'), note), hero,
      rest.length && h('h2.finder-more', null, 'More picks'), rest.length && h('div.finder-grid', null, rest.map(moreCard))].filter(Boolean));
  }
  function find() {
    const mine = ++asked;
    loading = true;
    shuffle.disabled = true;
    backdrop(null);
    out.replaceChildren(h('div.finder-hero.finder-skeleton', { 'aria-label': 'Loading picks' }),
      h('div.finder-grid', null, Array.from({ length: 6 }, () => h('div.finder-skeleton.finder-poster'))));
    F.load({ ...answers }, S.watching(), (error, r) => {
      if (mine !== asked) return;
      loading = false;
      shown = {};
      pool = error ? [] : r.pool;
      note = error ? 'Can’t reach Stremio. Check your connection.' : r.note;
      draw();
    });
  }
  style();
  el.append(h('h1', null, 'Find Something'), choices, out, h('div.finder-shuffle-dock', null, shuffle));
  find();
  return { el, leave() { asked++; } };
}

// ---- Settings ----
function settings() {
  const P = TV.prefs, languages = P.languages.map(l => [l[0], l[1]]);
  const line = (name, about, control) => h('label.line', null, h('span', null, name, about && h('small', null, about)), control);
  const pick = (key, list) => { const s = h('select', { onchange: () => P.set(key, list[s.selectedIndex][0]) }, list.map(([v, words]) => h('option', { selected: P.get(key) === v }, words))); return s; };
  const flip = key => { const c = h('input.switch', { type: 'checkbox', role: 'switch', onchange: () => P.set(key, c.checked) }); c.checked = P.get(key); return c; };
  const addons = h('div.lines'), recommendations = h('section.addon-suggestions', { 'aria-label': 'Suggested add-ons' });
  const manual = button('link', 'Add an Add-on', () => addAddon(drawAddons));
  let list = [], loading = true, loadError = false, working = false, adding = [], feedback = '';
  const does = a => { const r = JSON.stringify(a.manifest.resources || []); return r.includes('stream') ? 'Streams' : r.includes('subtitles') ? 'Subtitles' : 'Catalogs'; };
  function renderAddons() {
    manual.disabled = loading || working;
    if (loadError) addons.replaceChildren(h('div.line', null, h('span.dim', null, 'Couldn’t load your add-ons.'), button('cycle', 'Retry', drawAddons)));
    else if (loading) addons.replaceChildren(h('p.line.dim', null, spinner(), 'Loading your add-ons'));
    else if (!list.length) addons.replaceChildren(h('p.line.dim', null, 'No add-ons installed.'));
    else addons.replaceChildren(...list.map(a => {
      let sure = false;
      const remove = a.fixed ? null : button('', 'Remove', () => {
        if (working || loading) return;
        if (!sure) { sure = true; remove.lastChild.textContent = 'Remove everywhere?'; return; }
        working = true;
        feedback = '';
        renderAddons();
        S.uninstall(a.transportUrl, error => {
          if (error) toast(error + '.'); else { home = null; toast(TV.streams.clean(a.name) + ' removed'); }
          working = false;
          drawAddons();
        });
      });
      if (remove) remove.disabled = working;
      return h('div.line', null, h('span', null, TV.streams.clean(a.name), h('small', null, does(a))), remove);
    }));
    const missing = loading || loadError ? [] : S.missingSuggested(list);
    recommendations.replaceChildren();
    if (!missing.length) return;
    const addAll = button('link', adding.length > 1 ? 'Adding…' : 'Add all missing', () => installSuggestions(missing), '.main');
    addAll.disabled = working;
    add(recommendations, [
      h('h2', null, 'Suggested add-ons'),
      h('div.lines', null, missing.map(s => {
        const install = button('', adding.includes(s.id) ? 'Adding…' : 'Add', () => installSuggestions([s]));
        install.setAttribute('aria-label', 'Add ' + s.name);
        install.disabled = working;
        return h('div.line', null, h('span', null, s.name, h('small', null, s.about)), install);
      })),
      missing.length > 1 && h('p.suggested-actions', null, addAll),
      h('p.dim.suggestion-note', null, 'These third-party add-ons are saved to your Stremio account. No personal debrid settings are included. Only add sources you trust.'),
      feedback && h('p.dim.suggestion-note', { role: 'status' }, feedback)
    ]);
  }
  function drawAddons() {
    loading = true;
    loadError = false;
    renderAddons();
    S.addons((error, fresh) => {
      loading = false;
      loadError = !!error;
      list = fresh || [];
      renderAddons();
    }, true);
  }
  function installSuggestions(items) {
    if (loading || loadError || working) return;
    working = true;
    adding = items.map(s => s.id);
    feedback = '';
    renderAddons();
    S.installSuggested(adding, (error, result) => {
      working = false;
      adding = [];
      if (error) {
        feedback = error + '. Try again.';
        toast(feedback);
      } else {
        if (result.added.length) home = null;
        const count = result.added.length;
        const summary = count ? count + (count === 1 ? ' add-on added' : ' add-ons added') : 'Nothing new added';
        feedback = result.failed.length ? 'Couldn’t add ' + result.failed.join(', ') + '. Try again or add a link manually.' : '';
        toast(summary + (result.skipped.length ? ' · ' + result.skipped.length + ' already installed' : '') +
          (result.failed.length ? ' · ' + result.failed.length + ' unavailable' : ''));
      }
      drawAddons();
    });
  }
  drawAddons();
  const el = h('div.page.settings', null, h('h1', null, 'Settings'),
    h('h2', null, 'Playback'), h('div.lines', null,
      line('Quality', 'Only for this browser', pick('quality', [[2160, 'Best (4K)'], [1080, '1080p'], [720, '720p']])),
      line('Play next episode automatically', '', flip('autoplayNext')),
      line('Skip back and forward', '', pick('skip', [[5, '5 seconds'], [10, '10 seconds'], [15, '15 seconds'], [30, '30 seconds']]))),
    h('h2', null, 'Audio and Subtitles'), h('div.lines', null,
      line('Audio language', '', pick('audioLanguage', languages)), line('Show subtitles', '', flip('subtitlesOn')), line('Subtitle language', '', pick('subtitleLanguage', languages))),
    h('h2', null, 'Your Add-ons'), addons, h('p.dim', null, 'These are on your Stremio account, so changes reach your other devices too.'), h('p', null, manual), recommendations,
    h('h2', null, 'Stremio'), h('div.lines', null, line('Signed in', 'Settings other than quality are shared with your TV, Mac and iPhone', button('', 'Sign Out', () => { S.signOut(); home = null; start(); }))));
  backdrop(null);
  return { el };
}

// ---- The bar at the top, and moving between pages ----
function drawBar() {
  const input = h('input', { type: 'search', placeholder: 'Movies and shows', 'aria-label': 'Search', enterkeyhint: 'search' });
  let timer;
  const run = () => {
    clearTimeout(timer);
    const q = input.value.trim(), to = '#/search/' + enc(q);
    if (q.length < 2 || location.hash === to) return;
    if (location.hash.startsWith('#/search')) location.replace(to); else location.hash = to; // Back leaves the search, not each letter
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 500); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { run(); input.blur(); }
    if (e.key === 'Escape') { bar.search(false); find.focus(); }
  });
  const link = (to, name, label) => h('a.tool', { href: '#/' + to, 'data-to': to, title: label, 'aria-label': label }, icon(name));
  // Search opens out of the bottom of the island.
  const find = h('button.tool', { type: 'button', title: 'Search', 'aria-label': 'Search', 'aria-expanded': 'false', onclick: () => bar.search(!bar.classList.contains('open'), true) }, icon('search'));
  const drop = h('div.drop', { inert: true }, h('div', null, h('label.field', null, icon('search'), input)));
  bar.search = (open, type) => {
    bar.classList.toggle('open', open);
    drop.inert = !open;
    find.replaceChildren(icon(open ? 'close' : 'search'));
    find.title = open ? 'Close search' : 'Search';
    find.setAttribute('aria-label', find.title);
    find.setAttribute('aria-expanded', open);
    if (open && type) input.focus({ preventScroll: true }); else if (!open) input.blur();
  };
  bar.replaceChildren(h('div.island', null, h('div.row', null, h('a.brand', { href: '#/' }, h('img', { src: 'icon.png', alt: '' }), h('span', null, 'TV Home')),
    h('nav', null, find, link('find', 'sparkles', 'Find Something to Watch'), link('favorites', 'heart', 'Favorites'), link('settings', 'settings', 'Settings'))), drop));
  bar.input = input;
}
function route() {
  if (!S.key()) return;
  if (player) player.close();
  const [name, a = '', b = ''] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch (e) { return ''; } });
  document.title = 'TV Home';
  if (name !== 'search') bar.input.value = ''; else if (document.activeElement !== bar.input) bar.input.value = a;
  bar.search(name === 'search');
  bar.querySelectorAll('nav a').forEach(l => l.classList.toggle('on', l.dataset.to === name));
  show(name === 'title' && /^(movie|series)$/.test(a) && b ? title(a, b) : name === 'sports' ? sportsPage() : name === 'favorites' ? favorites() : name === 'find' ? finder() :
    name === 'search' ? search(a) : name === 'settings' ? settings() : (home = home || makeHome()));
}
function show(next) {
  if (page) { page.y = scrollY; if (page.leave) page.leave(); }
  page = next;
  view.replaceChildren(page.el);
  scrollTo(0, (page.keep && page.y) || 0);
  if (page.show) page.show();
}
function start() {
  if (player) player.close();
  bar.hidden = !S.key();
  if (!S.key()) { backdrop(null); return show(signIn()); }
  drawBar();
  route();
}
addEventListener('hashchange', route);
addEventListener('scroll', () => bar.classList.toggle('scrolled', scrollY > 24), { passive: true });
// A press elsewhere closes an empty search.
document.addEventListener('pointerdown', e => { if (bar.classList.contains('open') && !bar.input.value && !bar.contains(e.target)) bar.search(false); });
document.addEventListener('keydown', e => { if (e.key === '/' && !player && bar.input && !/INPUT|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); bar.search(true, true); } });
start();
