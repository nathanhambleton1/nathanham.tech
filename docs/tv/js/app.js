// The pages: signing in, Home, a title, Sports, Favorites, Find Something to Watch, Search
// and Settings. Each has an address after the #, so Back and reloading work.
import { h, add, icon, button, round, spinner, picture, web, toast, sheet, versionRow, go, enc } from './dom.js';
import { Player } from './player.js';
import { warm } from './engine.js';
import { cast } from './cast.js';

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
let edge = PLAIN, tinted = '', top = PLAIN, painted = '';
function paintTop(color) {
  top = color;
  document.documentElement.style.setProperty('--top', color);
  paintEdges();
}
// Past the ends of the page a phone shows the page's own color, at the bottom as well as the top.
// So it's the artwork's color only at the very top, and has faded to the usual dark by the time
// the artwork has scrolled away or the bottom comes up.
function paintEdges() {
  const room = document.documentElement.scrollHeight - innerHeight, far = room > 0 ? Math.min(1, Math.max(0, scrollY) / Math.min(room, innerHeight * 0.4)) : 0;
  const part = (c, i) => parseInt(c.substr(1 + i * 2, 2), 16);
  const color = player ? '#000000' : '#' + [0, 1, 2].map(i => Math.round(part(top, i) + (part(PLAIN, i) - part(top, i)) * far).toString(16).padStart(2, '0')).join('');
  if (color === painted) return;
  painted = color;
  document.documentElement.style.setProperty('--edges', color);
  theme.content = color;
}
// `deep` takes just that much of the picture's height, from where it meets the top of the page and
// as it's cropped there, so the two run together.
function tint(urls, strength = 0.42, deep = 0) {
  // The next is tried when one can't be read. Newer titles' pictures are passed on to a second
  // server in a way that keeps a page from reading them, but asked directly it allows it.
  const [url, ...others] = [...new Set([urls].flat().filter(web).flatMap(u => [u, u.replace('//images.metahub.space/', '//live.metahub.space/')]))];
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
      const W = img.naturalWidth, H = img.naturalHeight, box = deep && document.querySelector('.hero-art');
      const wide = box && box.clientHeight ? Math.min(W, H * box.clientWidth / box.clientHeight) : W;
      x.drawImage(img, (W - wide) / 2, 0, wide, H * (deep || 1 / 3), 0, 0, 1, 1);
      const p = x.getImageData(0, 0, 1, 1).data;
      edge = '#' + [8, 9, 12].map((b, i) => Math.round(b + (p[i] - b) * strength).toString(16).padStart(2, '0')).join('');
    } catch (e) { edge = PLAIN; }
    if (!player) paintTop(edge);
  };
  img.onerror = () => { if (tinted === url) tint(others, strength, deep); };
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
  forget();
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
  names.set(c.id, c.name);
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
// Versions already looked up, kept for ten minutes so coming back to a page is instant.
const looked = new Map();
function forget() { looked.clear(); home = null; } // the account or its add-ons changed
const names = new Map(); // id -> name, from the cards, to open a page with
// Someone in the cast, as on the iPhone: a portrait, their name and their part.
function castCard(p) {
  const photo = picture(p.photo, ''), initials = p.name.split(/\s+/).slice(0, 2).map(x => x[0]).join('');
  photo.prepend(h('span.initials', { 'aria-hidden': 'true' }, initials));
  return h('div.person', { role: 'listitem' }, photo, h('b', null, p.name), p.role && h('small', null, p.role));
}
function title(type, id) {
  const series = type === 'series', el = h('div.title'), found = {};
  let meta, state = null, watched = {}, season = 0, gone = false, tab = 'episodes', wide = false, earlier = false;
  const FINISHED = S.FINISHED;
  const small = S.background(id), large = S.background(id, true);
  // The small picture is usually here already from the card, and shows until the large one is.
  const art = h('div.hero-art', { style: `background-image:url("${large}"),url("${small}")` });
  const people = h('div.cast', { role: 'list', 'aria-label': 'Cast', 'aria-busy': 'true' }, Array.from({ length: 8 }, () => h('div.person.ghost', { 'aria-hidden': 'true' }, h('div.art'), h('i'), h('i'))));
  const castBox = h('section.cast-box', null, !series && h('h2', null, 'Cast'), people);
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
  const want = v => ({ type, id, videoId: v.id, name: meta.name, title: meta.name, poster: meta.poster, logo: meta.logo, videos: meta.videos, image: web(meta.background) || large,
    episodeName: series ? [S.episodeLabel(v.id), v.name || v.title].filter(Boolean).join('  ·  ') : '', minutes: TV.minutes(meta.runtime) || parseInt(meta.runtime, 10) || 0 });
  // Looked up once per video and kept while the page is open.
  function versions(v) {
    if (found[v.id]) return found[v.id];
    const key = v.id + '|' + TV.prefs.get('quality'), old = looked.get(key);
    if (old && Date.now() - old.at < 600000) return found[v.id] = old.versions;
    const versions = found[v.id] = call(TV.streams.find, want(v)).then(({ error, value }) => {
      const list = value || [];
      if (!list.length) { delete found[v.id]; looked.delete(key); }
      return { list, elsewhere: list.elsewhere || [], why: list.problem ? list.problem + '.' : error === 'none' ? 'None of your Stremio add-ons have videos for this.' : error ? 'Couldn’t reach your add-ons.' : 'No versions a browser can play yet.' };
    });
    looked.set(key, { at: Date.now(), versions });
    return versions;
  }
  // As on the iPhone: once you've stopped on a page, its best version is got ready to play.
  let readying;
  function ready(option) {
    clearTimeout(readying);
    readying = setTimeout(() => { if (!gone && !player) TV.streams.address(option, url => { if (url && !gone) warm(option); }); }, 700);
  }
  function start(v, { over = false, index = 0 } = {}) {
    play({ ...want(v), resume: over ? 0 : resumeAt(v.id) }, {
      index,
      find: done => versions(v).then(r => done(r.list, r.why)),
      gaveUp() { looked.clear(); delete found[v.id]; }, // look afresh next time
      changed(video, position, duration) {
        const done = position > duration * FINISHED;
        state = { ...state, video_id: video, duration: duration * 1000, timeOffset: done ? 0 : position * 1000 };
        if (done) { watched[video] = true; state.timesWatched = (state.timesWatched || 0) + 1; }
      },
      closed() { if (!gone) { season = 0; draw(); } },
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
  // What's needed now and then: starting over, and picking a version by hand.
  function more(v) {
    const about = h('small', null, 'Looking for versions');
    const row = (name, text, detail, pick) => h('button.choice.option', { type: 'button', onclick: () => { close(); pick(); } }, icon(name), h('span', null, text, detail));
    const close = sheet('More', series ? S.episodeLabel(v.id) + '  ·  ' + (v.name || v.title || '') : meta.name, [
      row('restart', 'Start over', h('small', null, 'Play from the beginning'), () => start(v, { over: true })),
      row('versions', 'Choose a version', about, () => list(v))], '.small');
    versions(v).then(r => { about.textContent = r.list.length ? 'Now: ' + TV.streams.summary(r.list[0]) : r.why; });
  }

  // ---- Seasons and episodes ----
  const inSeason = n => S.episodes(meta.videos).filter(v => v.season === n);
  const isOut = v => !!v.released && v.released <= new Date().toISOString();
  function seenIn(n) {
    const all = inSeason(n), out = all.filter(isOut), seen = out.filter(v => watched[v.id]).length;
    return { all, out, seen, done: out.length > 0 && seen === out.length };
  }
  function pickSeason(seasons, show) {
    const close = sheet('Seasons', meta.name, seasons.map(n => {
      const { all, out, seen, done } = seenIn(n), year = new Date(all[0].released || '').getFullYear();
      return h('button.choice' + (n === season ? '.on' : ''), { type: 'button', 'aria-current': n === season && 'true', onclick: () => { close(); show(n); } },
        h('span', null, 'Season ' + n, h('small', null, [year || '', all.length + (all.length === 1 ? ' episode' : ' episodes')].filter(Boolean).join(', '))),
        done ? icon('check') : seen > 0 && h('small', null, `${seen} of ${out.length} watched`));
    }), '.small');
    const on = document.querySelector('.over .choice.on');
    if (on) on.scrollIntoView({ block: 'center' });
  }
  function episode(v, next) {
    const out = isOut(v), r = resumeAt(v.id), box = picture([v.thumbnail, small], ''), when = new Date(v.released || '');
    if (r) box.append(h('div.meter', null, h('i', { style: `width:${Math.round(r * 100000 / state.duration)}%` })));
    if (watched[v.id]) box.append(h('span.seen', { title: 'Watched' }, icon('check')));
    return h('button.episode' + (v.id === next.id ? '.next' : '') + (out ? '' : '.later'), { type: 'button', onclick: () => out ? start(v) : toast('This episode isn’t out yet.') }, box,
      h('div', null, h('b', null, `${v.episode || v.number}. ${v.name || v.title || 'Episode'}`),
        h('small', null, r ? TV.remaining(state.duration / 1000 - r) : isNaN(when) ? 'Not out yet' : (out ? '' : 'Coming ') + when.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })),
        h('p', null, v.overview || v.description || '')));
  }
  function episodes(seasons, show) {
    const next = upTo(), { all, out, seen } = seenIn(season), at = all.findIndex(v => v.id === next.id);
    // Far into a season, the ones you've been through fold away above the one you're up to.
    const fold = !earlier && at > 7 ? at - 1 : 0;
    return h('div', null,
      h('div.season-bar', null,
        seasons.length > 1 ? h('button.season', { type: 'button', 'aria-haspopup': 'dialog', onclick: () => pickSeason(seasons, show) }, h('span', null, 'Season ' + season), icon('down')) : h('h2', null, 'Season ' + season),
        h('span.dim', null, seen ? `${seen} of ${out.length} watched` : all.length + (all.length === 1 ? ' episode' : ' episodes'))),
      seasons.length > 1 && h('div.chips.seasons', null, seasons.map(n => h('button.chip' + (n === season ? '.on' : ''), { type: 'button', 'aria-pressed': String(n === season), onclick: () => show(n) }, 'Season ' + n))),
      fold > 0 && h('button.earlier', { type: 'button', onclick: () => { earlier = true; show(season); } }, `Show ${fold} earlier episodes`),
      h('div.episodes', null, all.slice(fold).map(v => episode(v, next))));
  }

  // ---- The page ----
  function logoFor(url, name) {
    const heading = h('h1', null, name);
    if (!web(url)) return heading;
    const logo = h('img.title-logo', { alt: name });
    logo.onload = () => heading.replaceChildren(logo);
    logo.src = url;
    if (logo.complete && logo.naturalWidth) heading.replaceChildren(logo);
    return heading;
  }
  // The page's shape, with its artwork and name, while the details come in.
  function waiting() {
    el.setAttribute('aria-busy', 'true');
    el.replaceChildren(art, h('div.title-text', null, logoFor(/^tt/.test(id) && `https://images.metahub.space/logo/medium/${id}/img`, names.get(id) || ''),
      h('i.line-ghost.short'), h('i.line-ghost.play-ghost'), h('i.line-ghost'), h('i.line-ghost'), h('i.line-ghost.short')));
  }
  function draw() {
    const v = upTo(), at = v ? resumeAt(v.id) : 0, key = TV.trailer.find(meta), problem = h('div.pick', { hidden: true });
    const few = (x, n) => [x || []].flat().slice(0, n).join(', ');
    const seasons = series ? [...new Set(S.episodes(meta.videos).map(e => e.season))] : [];
    if (!season && v) season = v.season;
    const done = v && !at && (series ? watched[v.id] : state && (state.flaggedWatched || state.timesWatched > 0));
    const facts = [TV.years(meta), series ? seasons.length && `${seasons.length} Season${seasons.length === 1 ? '' : 's'}` : TV.length(TV.minutes(meta.runtime)), few(meta.genres || meta.genre, 2), meta.imdbRating && '★ ' + meta.imdbRating].filter(Boolean);
    const act = (name, label, onclick) => h('button.act', { type: 'button', onclick }, icon(name), h('span', null, label));
    const heart = act('heart', 'Favorite', () => { TV.favorites.toggle({ id, type, name: meta.name, poster: meta.poster }); mark(); });
    const mark = () => { const on = TV.favorites.contains(id); heart.firstChild.replaceWith(icon(on ? 'hearted' : 'heart')); heart.classList.toggle('hearted', on); heart.setAttribute('aria-pressed', String(on)); };
    mark();
    // One button says it all: what plays, how much is left, and how far in you are.
    const main = v && h('button.play', { type: 'button', onclick: () => start(v) }, at > 0 && h('i.play-far', { style: `width:${Math.round(at * 100000 / state.duration)}%` }), icon('play'),
      h('span', null, (at ? 'Resume' : done ? 'Play again' : 'Play') + (series ? ' ' + S.episodeLabel(v.id) : '')), at > 0 && h('small', null, TV.remaining(state.duration / 1000 - at)));
    const plot = h('p.plot' + (wide ? '.open' : ''), null, meta.description || '');
    const unfold = h('button.unfold', { type: 'button', hidden: true, onclick: () => { wide = true; plot.classList.add('open'); unfold.hidden = true; } }, 'Read more');
    const credits = h('p.credits', null, few(meta.cast, 4) && 'Starring ' + few(meta.cast, 4), !series && few(meta.director, 2) && h('span', null, 'Directed by ' + few(meta.director, 2)));
    let below = castBox;
    if (series && v) {
      const pane = h('div.pane'), tabs = [['episodes', 'Episodes'], ...(/^tt/.test(id) ? [['cast', 'Cast']] : [])].map(([name, words]) => h('button.tab', { type: 'button', 'data-tab': name, onclick: () => { tab = name; fill(); } }, words));
      const showSeason = n => { season = n; fill(); };
      const fill = () => {
        tabs.forEach(t => { t.classList.toggle('on', t.dataset.tab === tab); t.setAttribute('aria-pressed', String(t.dataset.tab === tab)); });
        pane.replaceChildren(tab === 'cast' ? castBox : episodes(seasons, showSeason));
        const chip = pane.querySelector('.chip.on');
        if (chip) chip.parentElement.scrollLeft = chip.offsetLeft - chip.parentElement.offsetLeft - 60;
      };
      fill();
      below = h('section.show', null, h('div.tabs', null, tabs), pane);
    }
    el.removeAttribute('aria-busy');
    el.replaceChildren(art, h('div.title-text', null, logoFor(meta.logo, meta.name),
      h('p.facts', null, facts.map(f => h('span', null, f)), done && h('span.watched', null, icon('check'), 'Watched')),
      h('div.actions', null, main, h('div.acts', null, heart, key && act('trailer', 'Trailer', () => trailer(key)), v && (at > 0 ? act('more', 'More', () => more(v)) : act('versions', 'Versions', () => list(v))))),
      problem, h('div', null, plot, unfold), credits), below);
    if (!v) { problem.hidden = false; problem.textContent = 'No episodes listed yet.'; }
    unfold.hidden = wide || plot.scrollHeight <= plot.clientHeight + 2;
    if (v) versions(v).then(async r => {
      if (gone) return;
      if (r.list.length) return ready(r.list[0]);
      const { value } = await call(S.addons), able = !value || setUp(value), others = r.elsewhere;
      problem.hidden = false;
      add(problem, [able ? r.why : 'To play this here, add an add-on with videos to your Stremio account.',
        !able && h('span.buttons', null, button('link', 'Add an Add-on', () => addAddon())),
        others.length > 0 && h('span.watch-on', null, h('b', null, 'Watch it on'), h('span.buttons', null, others.slice(0, 6).map(x => h('a.pill', { href: x.url, target: '_blank', rel: 'noopener', title: x.about }, icon('out'), h('span', null, x.name)))))]);
    });
  }
  function use(item) {
    state = (item && item.state) || null;
    watched = {};
    if (state && meta.videos) {
      watched = TV.watched.decode(state.watched, meta.videos.map(v => v.id)) || {};
      if (state.duration > 0 && state.timeOffset / state.duration >= FINISHED) watched[state.video_id] = true;
    }
  }
  (async () => {
    const mine = call(S.library, [id]), m = await call(S.meta, type, id);
    if (gone) return;
    if (m.error) return el.replaceChildren(message('alert', 'Couldn’t load this title', 'Go back and try again.'));
    meta = m.value;
    cast(type, id, meta).then(list => {
      people.setAttribute('aria-busy', 'false');
      if (list.length) people.replaceChildren(...list.map(castCard));
      else if (series) people.replaceChildren(h('p.dim', null, 'No cast listed.'));
      else castBox.hidden = true;
      el.classList.toggle('has-cast', list.length > 0);
    });
    // Your place, if Home already knows it; checked again as soon as Stremio answers.
    const known = S.recent(id), text = JSON.stringify(known);
    if (known !== undefined) { use(known); draw(); }
    const r = await mine;
    if (gone) return;
    if (r.error === 'signed out') return signedOut();
    const fresh = (r.value && r.value[0]) || null;
    if (known !== undefined && (r.error || player || JSON.stringify(fresh) === text)) return;
    use(fresh);
    season = 0;
    draw();
  })();
  waiting();
  backdrop(null);
  tint([small, large], 0.6, 0.06);
  return { el, leave() { gone = true; clearTimeout(readying); } };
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
  // Laid out like a title's page: the pick's artwork across the top, and everything over it.
  const art = h('div.hero-art'), out = h('div.finder-results'), choices = h('div.finder-filters');
  let pool = [], shown = {}, asked = 0, note = '', loading = false;
  const change = (key, value) => { if (answers[key] === value) return; answers[key] = value; style(); find(); };
  function menu(key, entries, label) {
    const now = entries.find(([value]) => value === answers[key]) || entries[0];
    return h('span.value.finder-menu' + (now === entries[0] ? '' : '.on'), null, h('span', null, now[1]), icon('down'),
      h('select', { 'aria-label': label, onchange: e => change(key, entries[e.target.selectedIndex][0]) }, entries.map(([value, words]) => h('option', { selected: answers[key] === value }, words))));
  }
  function style() {
    choices.replaceChildren(
      h('div.finder-segment.tabs', { role: 'group', 'aria-label': 'What to watch' },
        F.KINDS.map(([value, words]) => h('button.tab' + (answers.kind === value ? '.on' : ''), { type: 'button', 'aria-pressed': String(answers.kind === value), onclick: () => change('kind', value) }, words))),
      h('div.finder-menus', null, menu('genre', [[null, 'All genres'], ...F.GENRES.map(g => [g, g])], 'Genre'), menu('era', F.ERAS, 'Release date'), menu('taste', F.TASTES, 'Taste')));
  }
  // Stays in the corner, so there's another draw to be had however far down you are.
  const shuffle = h('button.finder-shuffle', { type: 'button', title: 'Shuffle', 'aria-label': 'Shuffle', onclick: () => { if (!loading && pool.length) draw(); } }, icon('shuffle'));
  const el = h('div.title.finder', null, art, h('div.finder-blur', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('h1', null, 'Find something to watch'), choices, out, shuffle);
  const href = p => '#/title/' + enc(p.type) + '/' + enc(p.id);
  const paint = p => { art.hidden = !p; if (p) { art.style.backgroundImage = [S.background(p.id, true), S.background(p.id), web(p.background)].filter(Boolean).map(u => `url("${u.replace(/["\\\n]/g, encodeURIComponent)}")`).join(); tint([S.background(p.id), S.background(p.id, true), p.background, p.poster], 0.6, 0.2); } else tint(null); };
  function moreCard(p) {
    names.set(p.id, p.name);
    const box = picture([p.poster, S.poster(p.poster)], p.name);
    if (p.rating) box.append(h('span.rating', null, '★ ' + p.rating.toFixed(1)));
    return h('a.finder-pick', { href: href(p), 'aria-label': p.name }, box, h('b', null, p.name), h('small', null, p.years || (p.type === 'series' ? 'Series' : 'Movie')));
  }
  function favorite(p) {
    const heart = h('button.act', { type: 'button', onclick: () => { TV.favorites.toggle({ id: p.id, type: p.type, name: p.name, poster: p.poster }); mark(); } });
    const mark = () => { const on = TV.favorites.contains(p.id); heart.replaceChildren(icon(on ? 'hearted' : 'heart'), h('span', null, 'Favorite')); heart.className = 'act' + (on ? ' hearted' : ''); heart.setAttribute('aria-pressed', String(on)); };
    mark();
    return heart;
  }
  // Posters always come in whole rows, however many fit across: at least a dozen, two rows or more.
  const grid = h('div.finder-grid');
  const across = () => Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  const full = () => { const n = across(); return n * Math.max(2, Math.ceil(12 / n)); };
  let picks = [];
  // Draws what's missing after the window grows, and hides what would spill over when it shrinks.
  function fit() {
    if (loading || !picks.length) return;
    const want = full();
    if (grid.children.length < want) {
      const here = new Set(picks.map(p => p.id)), more = F.draw(pool.filter(p => !here.has(p.id)), shown, want - grid.children.length);
      picks.push(...more);
      grid.append(...more.map(moreCard));
    }
    // With too few matches for that, as many whole rows as there are.
    const n = across(), have = grid.children.length, show = have >= want ? want : have >= n ? have - have % n : have;
    [...grid.children].forEach((card, i) => { card.hidden = i >= show; });
  }
  function draw() {
    const [first, ...rest] = picks = F.draw(pool, shown, full() + 1);
    shuffle.disabled = !first;
    paint(first);
    if (!first) return out.replaceChildren(message('sparkles', 'Nothing matched', note || 'Try another genre or time.'));
    names.set(first.id, first.name);
    const title = h('h2.finder-title', null, first.name), name = h('div.finder-name', null, title);
    if (web(first.logo)) {
      const logo = h('img.title-logo', { src: first.logo, alt: first.name, hidden: true, onerror: () => logo.remove(), onload: () => { title.hidden = true; logo.hidden = false; } });
      name.append(logo);
    }
    const facts = [first.years, first.type === 'series' ? 'Series' : TV.length(first.minutes), [answers.genre, ...first.genres.filter(g => g !== answers.genre)].filter(Boolean).slice(0, 2).join(', '), first.rating > 0 && '★ ' + first.rating.toFixed(1)].filter(Boolean);
    const hero = h('article.finder-hero', null, name, h('p.facts', null, facts.map(f => h('span', null, f))),
      h('div.actions', null, h('a.play', { href: href(first) }, icon('play'), h('span', null, 'Watch this')), favorite(first)),
      first.description && h('p.plot', null, first.description));
    out.replaceChildren(...[hero, note && h('p.finder-note.dim', null, icon('alert'), note),
      rest.length && h('h2.finder-more', null, 'More picks'), rest.length && grid].filter(Boolean));
    grid.replaceChildren(...rest.map(moreCard));
    fit();
  }
  function find() {
    const mine = ++asked;
    loading = true;
    shuffle.disabled = true;
    out.replaceChildren(h('div.finder-hero', { 'aria-label': 'Loading picks' }, h('div.finder-name', null, h('i.line-ghost.name-ghost')), h('i.line-ghost.short'),
      h('div.actions', null, h('i.line-ghost.play-ghost')), h('i.line-ghost'), h('i.line-ghost.short')),
      h('h2.finder-more', null, 'More picks'), grid);
    grid.replaceChildren(...Array.from({ length: full() }, () => h('div.finder-skeleton.finder-poster')));
    F.load({ ...answers }, S.watching(), (error, r) => {
      if (mine !== asked) return;
      loading = false;
      shown = {};
      pool = error ? [] : r.pool;
      note = error ? 'Can’t reach Stremio. Check your connection.' : r.note;
      draw();
    });
  }
  backdrop(null);
  style();
  // Once it's on the page, where the grid can be measured.
  return { el, show() { addEventListener('resize', fit); find(); }, leave() { asked++; removeEventListener('resize', fit); } };
}

// ---- Settings ----
function settings() {
  const P = TV.prefs, languages = P.languages.map(l => [l[0], l[1]]);
  const line = (symbol, name, about, control) => h('label.line', null, icon(...[symbol].flat()), h('span', null, name, about && h('small', null, about)), control);
  // The choice in words with arrows beside it, and the browser's own menu lying unseen over it.
  const pick = (key, list) => {
    const now = h('span', null, (list.find(([v]) => v === P.get(key)) || ['', ''])[1]);
    const s = h('select', { onchange: () => { P.set(key, list[s.selectedIndex][0]); now.textContent = list[s.selectedIndex][1]; } }, list.map(([v, words]) => h('option', { selected: P.get(key) === v }, words)));
    return h('span.value', null, now, icon('choose'), s);
  };
  // An add-on's own logo, or a symbol for what it does.
  const tile = (symbol, logo) => {
    const box = h('span.tile', { 'aria-hidden': 'true' }, icon(symbol));
    if (/^https:/.test(logo || '')) { const img = h('img', { alt: '', src: logo }); img.onload = () => box.replaceChildren(img); }
    return box;
  };
  const SYMBOLS = { free: 'play', free2: 'versions', sports: 'trophy', tv: 'tv', Streams: 'play', Subtitles: 'captions', Catalogs: 'versions' };
  const flip = key => { const c = h('input.switch', { type: 'checkbox', role: 'switch', onchange: () => P.set(key, c.checked) }); c.checked = P.get(key); return c; };
  const addons = h('div.lines'), recommendations = h('section.addon-suggestions', { 'aria-label': 'Suggested add-ons' });
  const manual = h('button.line.add-line', { type: 'button', onclick: () => addAddon(drawAddons) }, h('span.tile', null, icon('plus')), h('span', null, 'Add another by link'), icon('chevron'));
  let list = [], loading = true, loadError = false, working = false, adding = [], feedback = '';
  const does = a => { const r = JSON.stringify(a.manifest.resources || []); return r.includes('stream') ? 'Streams' : r.includes('subtitles') ? 'Subtitles' : 'Catalogs'; };
  function renderAddons() {
    manual.disabled = loading || working;
    if (loadError) addons.replaceChildren(h('div.line', null, icon('alert'), h('span.dim', null, 'Couldn’t load your add-ons.'), button('cycle', 'Retry', drawAddons)), manual);
    else if (loading) addons.replaceChildren(h('p.line.dim', null, spinner(), 'Loading your add-ons'), manual);
    else if (!list.length) addons.replaceChildren(h('p.line.dim', null, 'No add-ons installed.'), manual);
    else addons.replaceChildren(...list.map(a => {
      let sure = false;
      const remove = a.fixed ? null : button('', 'Remove', () => {
        if (working || loading) return;
        if (!sure) { sure = true; remove.classList.add('sure'); remove.lastChild.textContent = 'Remove everywhere?'; return; }
        working = true;
        feedback = '';
        renderAddons();
        S.uninstall(a.transportUrl, error => {
          if (error) toast(error + '.'); else { forget(); toast(TV.streams.clean(a.name) + ' removed'); }
          working = false;
          drawAddons();
        });
      });
      if (remove) remove.disabled = working;
      return h('div.line', null, tile(SYMBOLS[does(a)], a.manifest.logo), h('span', null, TV.streams.clean(a.name), h('small', null, does(a))), remove);
    }), manual);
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
        return h('div.line', null, tile(SYMBOLS[s.id] || 'puzzle'), h('span', null, s.name, h('small', null, s.about)), install);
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
        if (result.added.length) forget();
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
      line('tv', 'Quality', 'Only for this browser', pick('quality', [[2160, 'Best (4K)'], [1080, '1080p'], [720, '720p']])),
      line('next', 'Play next episode automatically', '', flip('autoplayNext')),
      line('forward', 'Skip back and forward', '', pick('skip', [[5, '5 seconds'], [10, '10 seconds'], [15, '15 seconds'], [30, '30 seconds']]))),
    h('h2', null, 'Audio and subtitles'), h('div.lines', null,
      line('volume', 'Audio language', '', pick('audioLanguage', languages)), line('captions', 'Show subtitles', '', flip('subtitlesOn')), line('globe', 'Subtitle language', '', pick('subtitleLanguage', languages))),
    h('h2', null, 'Your add-ons'), addons, h('p.dim', null, 'These are on your Stremio account, so changes reach your other devices too.'), recommendations,
    h('h2', null, 'Stremio'), h('div.lines', null, h('div.line.signed-in', null, icon('check'), h('span', null, 'Signed in'), button('', 'Sign out', () => { S.signOut(); forget(); start(); }))),
    h('p.dim', null, 'Your settings, apart from quality, are shared with your TV, Mac and iPhone.'));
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
addEventListener('scroll', () => { bar.classList.toggle('scrolled', scrollY > 24); paintEdges(); }, { passive: true });
addEventListener('resize', paintEdges);
// A press elsewhere closes an empty search.
document.addEventListener('pointerdown', e => { if (bar.classList.contains('open') && !bar.input.value && !bar.contains(e.target)) bar.search(false); });
document.addEventListener('keydown', e => { if (e.key === '/' && !player && bar.input && !/INPUT|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); bar.search(true, true); } });
start();
