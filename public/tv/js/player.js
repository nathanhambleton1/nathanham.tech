// The player: finds a version that works here, and the controls over it. If one won't play,
// it moves on to the next. Follows the Samsung app's player.js.
import { h, icon, round, button, spinner, picture, toast, sheet, versionRow, web } from './dom.js';
import { Engine, warm } from './engine.js';

const S = TV.stremio, P = TV.prefs, FINISHED = S.FINISHED;

function plain(text) { const d = new DOMParser().parseFromString(text.replace(/<br\s*\/?>/gi, '\n').replace(/\{\\[^}]*\}/g, ''), 'text/html'); return (d.body.textContent || '').trim(); }
export function parseSubtitles(text) { // SRT or WebVTT
  return text.replace(/^\ufeff/, '').replace(/\r/g, '').split(/\n\n+/).map(block => {
    const m = /(?:(\d+):)?(\d+):(\d+)[,.](\d+)\s*-->\s*(?:(\d+):)?(\d+):(\d+)[,.](\d+)[^\n]*\n([\s\S]+)/.exec(block);
    const at = i => (m[i] || 0) * 3600 + m[i + 1] * 60 + Number(m[i + 2]) + m[i + 3] / 1000;
    return m && { from: at(1), to: at(5), text: plain(m[9]) };
  }).filter(Boolean).sort((a, b) => a.from - b.from);
}

// Native video fullscreen (not the page's fullscreen) can only render text tracks
// attached to the video. Keep a single reusable track with the same parsed cues as
// the HTML overlay, and enable native rendering only while the video owns fullscreen.
export class NativeCaptions {
  constructor(video) {
    this.video = video;
    this.track = null;
    this.ready = false;
    this.fullscreen = false;
  }
  clear() {
    this.ready = false;
    const track = this.track;
    if (!track) return;
    try {
      track.mode = 'hidden'; // disabled tracks may not expose their cues
      for (const cue of Array.from(track.cues || [])) track.removeCue(cue);
    } catch (e) { /* a source change may already have removed the track */ }
    try { track.mode = 'disabled'; } catch (e) {}
  }
  setCues(cues) {
    this.clear();
    const Cue = window.VTTCue;
    if (!cues || !cues.length || !Cue || !this.video.addTextTrack) return;
    try {
      // Some browsers detach programmatic tracks when the video source changes.
      if (!this.track || !Array.from(this.video.textTracks || []).includes(this.track)) {
        this.track = this.video.addTextTrack('subtitles', 'TV Home subtitles');
      }
      this.track.mode = 'hidden';
      for (const c of cues) {
        if (!Number.isFinite(c.from) || !Number.isFinite(c.to) || c.from < 0 || c.to <= c.from || !c.text) continue;
        // The HTML overlay displays plain text, while native WebVTT cues parse markup.
        const text = c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        try { this.track.addCue(new Cue(c.from, c.to, text)); } catch (e) { /* skip a malformed cue */ }
      }
      this.ready = !!(this.track.cues && this.track.cues.length);
      this.sync();
    } catch (e) { this.clear(); }
  }
  setFullscreen(on) {
    this.fullscreen = on;
    this.sync();
  }
  sync() {
    if (!this.track) return;
    try { this.track.mode = !this.ready ? 'disabled' : this.fullscreen ? 'showing' : 'hidden'; } catch (e) {}
  }
}

// Apps that play anything, for when the browser can't.
function otherApps(url) {
  const u = encodeURIComponent(url), ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return [['VLC', 'vlc-x-callback://x-callback-url/stream?url=' + u], ['Infuse', 'infuse://x-callback-url/play?url=' + u]];
  if (/Android/.test(ua)) return [['a video app', `intent:${url}#Intent;action=android.intent.action.VIEW;type=video/*;end`]];
  return /Mac/.test(ua) ? [['IINA', 'iina://weblink?url=' + u]] : [];
}

// The Mac's GameBackdrop + Matchup: team colours, faint logos, the score and status.
export function gameLoading(game) {
  const color = team => /^[a-f0-9]{6}$/i.test(team.color || '') ? '#' + team.color : '#273142';
  const logo = (team, faint) => {
    const box = h('div' + (faint ? '.game-faint-logo' : '.match-logo'));
    if (web(team.logo)) {
      const image = h('img', { src: team.logo, alt: '', onerror: () => { image.remove(); if (!faint) box.textContent = team.name.slice(0, 1); } });
      box.append(image);
    } else if (!faint) box.textContent = team.name.slice(0, 1);
    return box;
  };
  const team = t => h('div.match-team', null, logo(t, false), h('b', null, (t.rank ? '#' + t.rank + ' ' : '') + t.name));
  const backdrop = h('div.game-loading-art', { 'aria-hidden': 'true', style: 'background:linear-gradient(100deg,' + color(game.away) + ',' + color(game.home) + ')' }, logo(game.away, true), logo(game.home, true));
  const score = h('div.match-score'), status = h('div.match-status'), league = h('p.match-league', null, game.league.toUpperCase());
  const matchup = h('div.matchup', null, h('div.match-row', null, team(game.away), h('div.match-center', null, score, status), team(game.home)), league);
  function update(g) {
    const hasScore = g.live && g.away.score !== '' && g.home.score !== '';
    score.replaceChildren(...(hasScore ? [h('span', null, g.away.score), h('span.match-dash', null, '–'), h('span', null, g.home.score)] : [h('span.match-vs', null, 'vs')]));
    status.replaceChildren(...(g.live ? [h('span.tag.live.match-live', null, 'LIVE'), g.status || 'Live'] :
      ['Starts ' + new Date(g.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })]));
  }
  update(game);
  return { backdrop, matchup, update };
}
// The Mac's title loading screen: a slowly breathing backdrop, title logo (or
// readable title when a logo is missing), and the episode below it.
export function titleLoading(want) {
  const backdrop = h('div.loading-art', { 'aria-hidden': 'true' }, picture([want.image, want.poster], '', false));
  const heading = h('h1', null, want.name);
  const episode = h('p.loading-episode', null, want.episodeName);
  episode.hidden = !want.episodeName;
  if (web(want.logo)) {
    const logo = h('img.title-logo', { alt: want.name });
    logo.onload = () => heading.replaceChildren(logo);
    logo.src = want.logo;
  }
  return { backdrop, heading, episode };
}

// Where captions go, in pixels: just inside the bottom of the picture, or above `controls`.
export function captionBox(width, height, videoWidth, videoHeight, controls) {
  const w = videoWidth || 16, t = videoHeight || 9, scale = Math.min(width / w, height / t), tall = t * scale;
  return { bottom: Math.round(Math.max((height - tall) / 2 + tall * 0.05, controls)), size: Math.round(Math.max(16, Math.min(40, w * scale * 0.028))) };
}

const START_STAGES = ['Finding a source', 'Connecting', 'Loading video', 'Starting'];
const STAGE_STARTS = [0, 0.1, 0.45, 0.8, 0.97];
const STAGE_PACE = [2000, 5000, 3000, 1500];
// Ease toward the next stage without claiming to have reached it.
export function startupFill(stage, elapsed) {
  const start = STAGE_STARTS[stage], end = STAGE_STARTS[stage + 1];
  return start + (end - start) * 0.9 * (1 - Math.exp(-Math.max(0, elapsed) / STAGE_PACE[stage]));
}

export class Player {
  // want: { type, id, videoId, name, episodeName, poster, image, logo, minutes, title, videos, resume, live }
  // options: find(done(list, why not)), index (a version picked by hand), changed(videoId, position, duration), closed()
  constructor(want, options) {
    this.want = want;
    this.options = options;
    this.versions = [];
    this.index = options.index || 0;
    this.exact = options.index > 0;
    this.session = 0;
    this.position = want.resume || 0;
    this.duration = 0;
    this.state = 'loading';
    this.silent = [];
    if (want.live) warm(want);
    this.build();
    const mine = this.session;
    options.find((list, why) => {
      if (mine !== this.session || this.gone) return;
      this.versions = list;
      if (!list.length) return this.give(why);
      this.start(this.position);
    });
  }

  // ---- What's on screen ----
  build() {
    const v = this.video = h('video', { playsinline: true, preload: 'auto' }), skip = P.get('skip'), live = this.want.live;
    v.volume = TV.store.get('volume', 1);
    this.subs = h('div.subs');
    this.nativeCaptions = new NativeCaptions(v);
    this.step = h('p.step');
    this.line = h('p.dim');
    this.name = h('div', null, h('b', null, this.want.name), this.sub = h('small'));
    const game = this.want.game;
    this.gameView = live && game ? gameLoading(game) : null;
    this.startFill = h('i');
    this.startLabels = START_STAGES.map(label => h('span', null, label));
    this.startProgress = h('div.start-progress', null,
      h('div.start-progress-track', { role: 'progressbar', 'aria-label': 'Playback startup stage', 'aria-valuemin': 1, 'aria-valuemax': 4 }, this.startFill),
      h('div.start-progress-labels', null, this.startLabels));
    if (this.gameView) {
      this.episode = h('p');
      this.nextScoreAt = Date.now() + 30000;
      this.loading = h('div.loading.game-loading', null, this.gameView.backdrop, h('div.game-loading-vignette'),
        h('div.loading-text.live-loading-text', null, this.gameView.matchup, this.step, this.startProgress, this.line));
    } else {
      const title = titleLoading(this.want);
      this.episode = title.episode;
      this.loading = h('div.loading.title-loading-screen', null, title.backdrop, h('div.title-loading-vignette'),
        h('div.loading-text.title-loading-text', null, h('div.loading-identity', null, title.heading, title.episode), this.step, this.startProgress, this.line));
    }
    this.spin = h('div.spin', { hidden: true }, spinner());
    this.playButton = round('pause', 'Pause', () => this.toggle());
    this.sound = round('volume', 'Mute', () => { v.muted = !v.muted; });
    this.level = h('input.level', { type: 'range', min: 0, max: 1, step: 0.02, 'aria-label': 'Volume', oninput: () => { v.volume = this.level.value; v.muted = false; TV.store.set('volume', v.volume); } });
    this.level.value = v.volume;
    this.loaded = h('i.loaded');
    this.played = h('i.played');
    this.tip = h('span.tip');
    this.time = h('span.time');
    this.track = h('div.track', { role: 'slider', tabindex: '0', 'aria-label': 'Position' }, h('div.rail', null, this.loaded, this.played), this.tip);
    this.track.addEventListener('pointerdown', e => this.drag(e));
    this.track.addEventListener('pointermove', e => { const at = this.at(e); this.tip.textContent = TV.clock(at * this.duration); this.tip.style.left = at * 100 + '%'; });
    this.next = round('next', 'Next Episode', () => this.nextEpisode());
    this.full = round('full', 'Full Screen', () => this.fullscreen());
    const pip = document.pictureInPictureEnabled && round('pip', 'Picture in Picture',  () => (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => {}));
    if (pip) pip.classList.add('extra');
    this.sound.classList.add('extra');
    this.tracks = round('captions', 'Audio and Subtitles', () => this.pickTracks());
    this.el = h('div.player.busy' + (live ? '.live' : ''), { role: 'region', 'aria-label': 'Player' }, v, this.subs, this.loading, this.spin,
      h('div.top', null, round('left', 'Back', () => this.leave()), this.name),
      this.bar = h('div.bottom', null, !live && this.track, h('div.controls', null,
        this.playButton, !live && round('back', `Back ${skip} seconds`, () => this.skip(-skip), skip), !live && round('forward', `Forward ${skip} seconds`, () => this.skip(skip), skip),
        this.sound, this.level, live ? h('span.tag.live', null, 'LIVE') : this.time, h('span.space'),
        !live && this.next, !live && this.tracks, round('versions', live ? 'Channels' : 'Versions', () => this.pickVersion()), pip, this.full)));
    document.body.append(this.el);
    document.body.classList.add('playing');
    history.pushState({ player: true }, ''); // so Back closes the player and stays on the page
    this.pushed = true;

    const on = (target, name, f) => { target.addEventListener(name, f); this.off.push(() => target.removeEventListener(name, f)); };
    this.off = [];
    on(window, 'popstate', () => { this.pushed = false; this.close(); });
    on(document, 'keydown', e => this.key(e));
    // A finger shows and hides the controls; a mouse click plays and pauses.
    let finger = false, hidden = false;
    on(v, 'pointerdown', e => { finger = e.pointerType === 'touch'; hidden = this.el.classList.contains('quiet'); });
    on(this.el, 'pointermove', e => { if (e.pointerType !== 'touch') this.show(); });
    on(this.el, 'click', e => { if (e.target !== v) this.show(); });
    on(v, 'click', () => { if (!finger) this.toggle(); else if (hidden) this.show(); else this.hide(); });
    on(v, 'dblclick', () => { if (!finger) this.fullscreen(); });
    on(v, 'play', () => this.paused()); on(v, 'pause', () => { this.paused(); this.save(); });
    on(v, 'waiting', () => { if (this.state === 'playing') this.spin.hidden = false; });
    for (const n of ['playing', 'canplay', 'seeked']) on(v, n, () => { this.spin.hidden = true; });
    on(v, 'playing', () => { if (this.want.live && this.state === 'playing' && this.option) TV.sports.worked(this.option, true); });
    on(v, 'volumechange', () => { this.sound.replaceChildren(icon(v.muted || !v.volume ? 'muted' : 'volume')); this.level.value = v.muted ? 0 : v.volume; });
    on(v, 'ended', () => this.ended());
    on(document, 'fullscreenchange', () => this.setNativeFullscreen(document.fullscreenElement === v || !!v.webkitDisplayingFullscreen || v.webkitPresentationMode === 'fullscreen'));
    on(v, 'webkitbeginfullscreen', () => this.setNativeFullscreen(true));
    on(v, 'webkitendfullscreen', () => this.setNativeFullscreen(false));
    on(v, 'webkitpresentationmodechanged', () => {
      if (v.webkitPresentationMode) this.setNativeFullscreen(v.webkitPresentationMode === 'fullscreen');
    });
    on(window, 'resize', () => this.placeSubs());
    on(window, 'pagehide', () => this.keep());
    on(document, 'visibilitychange', () => { if (document.hidden) this.save(); });
    this.timer = setInterval(() => this.tick(), 250);
    this.announce('', this.want.live ? 'Finding a channel for this game' : 'Finding the best version');
  }
  announce(line, step) {
    this.loading.hidden = false;
    this.spin.hidden = true;
    this.el.classList.add('busy');
    this.episode.textContent = this.want.episodeName || '';
    this.episode.hidden = !this.want.episodeName;
    this.sub.textContent = this.want.episodeName || '';
    this.next.hidden = !this.upNext();
    this.startProgress.hidden = false;
    this.startPhase = -1;
    this.setStartStage(0, step);
    this.line.textContent = line;
  }
  setStartStage(stage, text) {
    if (this.state !== 'loading' || stage < this.startPhase || stage < 0 || stage >= START_STAGES.length) return;
    if (stage === this.startPhase) {
      if (text) this.step.textContent = text;
      return;
    }
    this.startPhase = stage;
    this.stageSince = Date.now();
    this.step.textContent = text || START_STAGES[stage];
    this.updateStartFill();
    this.startFill.parentElement.setAttribute('aria-valuenow', String(stage + 1));
    this.startFill.parentElement.setAttribute('aria-valuetext', START_STAGES[stage]);
    this.startLabels.forEach((label, i) => {
      label.classList.toggle('current', i === stage);
      label.classList.toggle('done', i < stage);
      label.replaceChildren(...(i < stage ? [icon('check'), START_STAGES[i]] : [START_STAGES[i]]));
    });
  }
  updateStartFill() {
    if (this.startPhase >= 0) this.startFill.style.width = Math.max(1.8, startupFill(this.startPhase, Date.now() - this.stageSince) * 100) + '%';
  }
  describe(o) { return this.want.live ? o.channel + (o.height ? '  ·  ' + TV.streams.label(o) : '') : TV.streams.summary(o); }
  upNext() { return this.want.type === 'series' && this.want.videos ? S.nextEpisode(this.want.videoId, this.want.videos) : null; }

  // ---- Getting a version going ----
  async start(at, tries = 0) {
    const mine = ++this.session, over = () => mine !== this.session || this.gone, want = this.want;
    this.state = 'loading';
    this.position = at || 0;
    if (this.engine) this.engine.close();
    this.engine = null;
    this.setSubtitle(null, true);
    this.external = [];
    this.ending(false);
    let option = this.option = this.versions[this.index];
    this.announce(this.describe(option), this.trouble ? this.trouble + '. Trying another' : want.live ? 'Finding a channel' : 'Finding a source');
    let url = option.url, reason;
    if (!want.live) {
      const answer = await new Promise(r => this.exact ? TV.streams.address(option, (u, why) => r([u ? this.index : -1, u, why])) : TV.streams.first(this.versions, this.index, (i, u, why) => r([i, u, why])));
      if (over()) return;
      [, url, reason] = answer;
      if (!url) { this.exact = false; this.trouble = this.versions.problem || reason; if (this.versions[this.index + 1] && answer[0] === -1 && tries < 8 && this.index > 12) { this.index++; return this.start(at, tries + 1); } return this.give((reason || 'None of these versions would play') + '.'); }
      this.index = answer[0];
      option = this.option = this.versions[this.index];
      this.line.textContent = this.describe(option);
    }
    this.url = url;
    this.setStartStage(1, this.trouble ? 'Trying another source' : 'Connecting');
    // Asked for while the video loads, so captions are there from the first line.
    const written = want.live ? null : new Promise(r => TV.streams.subtitles(want, option, r));
    const failed = why => {
      if (over()) return;
      console.info('[tv] moved on:', why && why.message);
      if (want.live) TV.sports.worked(option, false); else TV.streams.remember(want.videoId, option, false);
      this.trouble = (why && why.message) || 'That version didn’t start';
      this.exact = false;
      const from = this.state === 'loading' ? at : this.position;
      if (tries + 1 < (want.live ? 12 : 8) && this.versions[this.index + 1]) { this.index++; return this.start(from, tries + 1); }
      this.give(want.live ? ('None of the available channels could play in this browser. ' + (option.needsHeaders ? 'Some sources need headers only a native player can use.' : this.trouble + '.')) : 'None of these versions would play in this browser. Last problem: ' + this.trouble + '.');
    };
    const engine = this.engine = new Engine(this.video, {
      failed,
      stage: step => { if (!over()) this.setStartStage(step); },
      silent: () => { if (over()) return; this.silent.push(url); failed(new Error('That version’s sound doesn’t play in this browser')); },
    });
    let limit;
    try {
      const open = async () => {
        await engine.open(url, { start: at, language: P.get('audioLanguage'), live: want.live, probe: option.probe && Date.now() - option.probe.at < 300000 ? option.probe : null });
        if (over()) return;
        // Reject short service notice clips before playing them.
        if (!want.live && want.minutes > 15 && engine.duration && engine.duration < want.minutes * 60 * 0.3) {
          throw new Error((option.service || 'The add-on') + ' turned that one down');
        }
        this.setStartStage(3);
        // Metadata alone doesn't mean playback is ready. Keep the title visible
        // until the first play succeeds, or the browser requires a manual tap.
        try { await this.video.play(); }
        catch (e) { if (e.name !== 'NotAllowedError') throw e; }
      };
      await Promise.race([open(), new Promise((ok, bad) => { limit = setTimeout(() => bad(new Error('That version was too slow')), want.live ? 18000 : this.versions[this.index + 1] ? 15000 : 45000); })]);
    } catch (e) { if (!over()) { engine.close(); failed(e); } return; } finally { clearTimeout(limit); }
    if (over()) return;
    this.duration = engine.duration;
    this.trouble = '';
    this.state = 'playing';
    this.lastSave = Date.now();
    this.saved = false;
    this.loading.hidden = true;
    this.el.classList.remove('busy');
    console.info('[tv] playing', engine.mode, engine.videoType || '', engine.audio.map(a => a.codec + ':' + a.language).join(' '));
    this.paused(); // autoplay may require a real click on Play
    this.show();
    if (want.live) { if (!this.video.paused) TV.sports.worked(option, true); return; }
    TV.streams.remember(want.videoId, option, true);
    written.then(list => {
      if (over()) return;
      this.external = list;
      // What was picked in this player carries over to the next version and episode.
      const code = this.captions === undefined ? P.get('subtitlesOn') && P.get('subtitleLanguage') : this.captions;
      const [match, ...spare] = code ? list.filter(x => x.language.code === code) : [];
      if (match) this.setSubtitle(match, false, spare);
    });
  }
  // Nothing left to try: say why, and offer what can still be done.
  give(why) {
    this.session++;
    this.setSubtitle(null, true);
    if (this.engine) this.engine.close();
    this.state = 'over';
    if (this.options && this.options.gaveUp) this.options.gaveUp();
    this.loading.hidden = false;
    this.el.classList.add('busy');
    this.spin.hidden = true;
    this.line.textContent = '';
    this.startProgress.hidden = true;
    const url = this.silent[0] || this.url;
    this.step.replaceChildren(h('span.why', null, why), h('span.buttons', null, this.want.live && button('cycle', 'Try again', () => this.retryLive(), '.main'), button('left', 'Go Back', () => this.leave()),
      this.versions.length > 0 && button('versions', this.want.live ? 'Channels' : 'Versions', () => this.pickVersion()), url && button('out', 'Play in Another App', () => this.elsewhere(url))));
  }
  retryLive() {
    if (!this.want.live || this.gone) return;
    const mine = ++this.session;
    if (this.engine) this.engine.close();
    this.versions = []; this.index = 0; this.trouble = ''; this.url = null; this.state = 'loading';
    if (this.want.game) { this.want.game.channels = []; this.want.game.sourcePending = true; }
    this.announce('', 'Finding a channel for this game');
    this.options.find((list, why) => {
      if (mine !== this.session || this.gone) return;
      this.versions = list;
      if (!list.length) return this.give(why);
      this.start(0);
    });
  }
  elsewhere(url) {
    sheet('Play in another app', 'For videos this browser can’t play. Your place isn’t saved from there.', [
      ...otherApps(url).map(([name, link]) => h('a.pill', { href: link }, icon('out'), h('span', null, 'Open in ' + name))),
      button('link', 'Copy video link', () => navigator.clipboard.writeText(url).then(() => toast('Link copied. It’s private to you, so don’t share it.'), () => toast('Couldn’t copy the link.')))], '.small');
  }

  // ---- Controls ----
  toggle() { if (this.state !== 'playing') return; if (this.video.paused) this.video.play().catch(() => {}); else this.video.pause(); this.show(); }
  paused() { const p = this.video.paused; this.playButton.replaceChildren(icon(p ? 'play' : 'pause')); this.playButton.title = p ? 'Play' : 'Pause'; this.playButton.setAttribute('aria-label', this.playButton.title); this.show(); }
  seek(to) {
    if (this.state !== 'playing' || !this.duration) return;
    this.video.currentTime = this.position = Math.max(0, Math.min(this.duration - 1, to));
    this.show();
    this.tick();
  }
  skip(by) { this.seek(this.video.currentTime + by); }
  at(e) { const r = this.track.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); }
  drag(e) {
    if (!this.duration || this.state !== 'playing') return;
    this.track.setPointerCapture(e.pointerId);
    const move = x => { this.dragging = this.at(x) * this.duration; this.tick(); };
    const up = () => { this.track.removeEventListener('pointermove', move); if (this.dragging !== undefined) this.seek(this.dragging); this.dragging = undefined; };
    this.track.addEventListener('pointermove', move);
    this.track.addEventListener('pointerup', up, { once: true });
    move(e);
  }
  setNativeFullscreen(on) {
    clearTimeout(this.fullscreenPending);
    this.nativeCaptions.setFullscreen(on);
    this.subs.hidden = on; // never draw the HTML overlay and the native captions together
    const f = on || !!document.fullscreenElement;
    this.full.replaceChildren(icon(f ? 'unfull' : 'full'));
    this.full.title = f ? 'Exit Full Screen' : 'Full Screen';
    this.full.setAttribute('aria-label', this.full.title);
  }
  fullscreen() {
    if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {});
    const v = this.video;
    if (this.nativeCaptions.fullscreen || v.webkitDisplayingFullscreen || v.webkitPresentationMode === 'fullscreen') {
      if (v.webkitExitFullscreen) try { v.webkitExitFullscreen(); } catch (e) { this.setNativeFullscreen(false); }
      return;
    }
    const enterNative = () => {
      if (this.gone || !v.webkitEnterFullscreen) return;
      // Select the track before iOS takes over the video surface, not after the
      // page's timers may have been throttled. The fullscreen events keep it in sync.
      this.setNativeFullscreen(true);
      this.fullscreenPending = setTimeout(() => {
        if (!v.webkitDisplayingFullscreen && v.webkitPresentationMode !== 'fullscreen') this.setNativeFullscreen(false);
      }, 1500);
      try { v.webkitEnterFullscreen(); } catch (e) { this.setNativeFullscreen(false); }
    };
    if (this.el.requestFullscreen && document.fullscreenEnabled !== false) {
      try { this.el.requestFullscreen().catch(enterNative); } catch (e) { enterNative(); }
    } else enterNative();
  }
  show() {
    this.el.classList.remove('quiet');
    this.placeSubs();
    clearTimeout(this.hiding);
    this.hiding = setTimeout(() => { if (this.state === 'playing' && !this.video.paused) this.hide(); }, 3000);
  }
  hide() { this.el.classList.add('quiet'); this.placeSubs(); }
  // Captions sit on the picture, not at the bottom of the screen: on an upright phone that's far
  // below it, behind the browser's own bar. They move up for the controls when those are in the way.
  placeSubs() {
    if (!this.cues || !this.el.clientWidth) return;
    const v = this.video, box = captionBox(this.el.clientWidth, this.el.clientHeight, v.videoWidth, v.videoHeight, this.el.classList.contains('quiet') ? 0 : this.bar.offsetHeight - 50);
    this.subs.style.bottom = box.bottom + 'px';
    this.subs.style.fontSize = box.size + 'px';
  }
  key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.over')) return;
    const by = P.get('skip'), k = e.key.length === 1 ? e.key.toLowerCase() : e.key, v = this.video;
    if ((k === ' ' || k === 'Enter') && e.target.closest && e.target.closest('button, a')) return; // it's pressing that
    const does = { ' ': () => this.toggle(), k: () => this.toggle(), ArrowLeft: () => this.skip(-by), ArrowRight: () => this.skip(by), j: () => this.skip(-by), l: () => this.skip(by),
      ArrowUp: () => { v.volume = Math.min(1, v.volume + 0.05); this.show(); }, ArrowDown: () => { v.volume = Math.max(0, v.volume - 0.05); this.show(); },
      f: () => this.fullscreen(), m: () => { v.muted = !v.muted; }, c: () => this.pickTracks(), n: () => this.upNext() && this.nextEpisode(), Escape: () => this.leave() }[k];
    if (!does) return;
    if (this.want.live && /^(Arrow(Left|Right)|j|l|c|n)$/.test(k)) return;
    e.preventDefault();
    does();
  }
  tick() {
    if (this.state === 'loading') this.updateStartFill();
    if (this.state === 'loading' && this.gameView && Date.now() >= this.nextScoreAt) {
      this.nextScoreAt = Date.now() + 30000;
      TV.sports.refreshGame(this.want.game, fresh => { if (fresh && !this.gone && this.state === 'loading') this.gameView.update(fresh); });
    }
    if (this.state !== 'playing') return;
    const v = this.video;
    if (!v.seeking && this.dragging === undefined) this.position = v.currentTime;
    if (this.want.live) return;
    const at = this.dragging === undefined ? this.position : this.dragging, d = this.duration;
    if (!d) return;
    this.played.style.width = at / d * 100 + '%';
    let end = 0;
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= at + 1) end = Math.max(end, v.buffered.end(i));
    this.loaded.style.width = Math.min(100, end / d * 100) + '%';
    this.time.textContent = `${TV.clock(at)} / ${TV.clock(d)}`;
    this.track.setAttribute('aria-valuetext', TV.clock(at));
    if (this.cues) { this.placeSubs(); const t = this.cues.filter(c => c.from <= at && c.to > at).map(c => c.text).join('\n'); if (this.subs.textContent !== t) this.subs.textContent = t; }
    if (Date.now() - this.lastSave > 60000 && !v.paused) this.save();
    // Up Next comes in for the credits: the last 2.5% of an episode, 20 to 60 seconds.
    if (d >= 300 && at > d - 180 && this.upNext()) this.findNext(this.upNext()).catch(() => {});
    const credits = d >= 300 && at > d - Math.min(60, Math.max(20, d * 0.025));
    if (!credits) this.dismissed = false;
    this.ending(credits && !this.dismissed && !!this.upNext());
  }

  // ---- Remembering where you are ----
  progress() { const w = this.want; return { type: w.type, id: w.id, videoId: w.videoId, name: w.name, poster: w.poster, position: this.position, duration: this.duration }; }
  save() {
    if (this.want.live || this.state !== 'playing' || !(this.duration > 0) || this.saved || this.position <= 5) return;
    if (this.position > this.duration * FINISHED) this.saved = true; // finished counts once
    this.lastSave = Date.now();
    if (this.options.changed) this.options.changed(this.want.videoId, this.position, this.duration);
    S.saveProgress(this.progress(), () => {});
  }
  // The tab is closing, with no time to ask Stremio: kept here, and sent the next time Home opens.
  keep() {
    if (this.want.live || this.state !== 'playing' || !(this.duration > 0) || this.saved || this.position <= 5) return;
    const waiting = TV.store.get('unsaved', {});
    waiting[this.want.id] = { ...this.progress(), at: new Date().toISOString() };
    TV.store.set('unsaved', waiting);
  }

  // ---- The next episode ----
  ending(on, count) {
    if (!on) { if (this.card) { this.card.remove(); this.card = null; } return; }
    const e = this.upNext();
    if (!this.card) {
      this.card = h('div.upnext', null, picture(e.thumbnail, ''), h('small', null, 'UP NEXT'), h('b', null, `${S.episodeLabel(e.id)}  ·  ${e.name || e.title || 'Next Episode'}`),
        h('div.buttons', null, this.cardButton = button('play', 'Play', () => this.nextEpisode(), '.main'), button('', 'Hide', () => { this.dismissed = true; clearTimeout(this.counting); this.ending(false); })));
      this.el.append(this.card);
    }
    this.cardButton.lastChild.textContent = count ? `Playing in ${count}` : 'Play';
  }
  ended() {
    if (this.want.live || this.state !== 'playing') return;
    this.position = this.duration;
    this.save();
    if (!this.upNext()) return this.leave();
    if (!P.get('autoplayNext')) { this.ending(true); return this.show(); }
    let left = 5;
    const mine = this.session, count = () => {
      if (mine !== this.session || this.gone) return;
      if (!left) return this.nextEpisode();
      this.ending(true, left--);
      this.counting = setTimeout(count, 1000);
    };
    this.state = 'ended';
    count();
  }
  episode(e) { return { ...this.want, videoId: e.id, episodeName: [S.episodeLabel(e.id), e.name || e.title].filter(Boolean).join('  ·  '), resume: 0 }; }
  // Looked up in the last minutes of an episode, so the next one starts right away.
  findNext(e) {
    if (this.ahead && this.ahead.id === e.id) return this.ahead.list;
    const ahead = this.ahead = { id: e.id };
    return ahead.list = new Promise(r => TV.streams.find(this.episode(e), (error, list) => {
      list = list || [];
      if (list.length) TV.streams.address(list[0], () => {}); else if (this.ahead === ahead) this.ahead = null;
      r(list);
    }));
  }
  nextEpisode() {
    const e = this.upNext();
    if (!e) return;
    if (this.state === 'playing') this.save();
    clearTimeout(this.counting);
    this.ending(false);
    const mine = ++this.session;
    if (this.engine) this.engine.close();
    this.want = this.episode(e);
    this.state = 'loading';
    this.duration = 0;
    this.silent = [];
    this.url = null;
    this.trouble = '';
    this.setSubtitle(null, true);
    this.announce('', 'Finding the next episode');
    this.findNext(e).then(list => {
      if (mine !== this.session || this.gone) return;
      this.versions = list;
      this.index = 0;
      this.exact = false;
      if (!this.versions.length) return this.give(this.versions.problem ? this.versions.problem + '.' : 'No versions of the next episode yet.');
      this.start(0);
    });
  }

  // ---- Sound, subtitles and versions ----
  setSubtitle(choice, quiet, spare = []) {
    const request = this.subtitleRequest = (this.subtitleRequest || 0) + 1;
    this.subtitle = choice;
    this.cues = null;
    this.subs.textContent = '';
    this.nativeCaptions.clear();
    if (!choice) return;
    TV.text(choice.url, (error, text) => {
      if (this.gone || request !== this.subtitleRequest || this.subtitle !== choice) return;
      const cues = error ? [] : parseSubtitles(text);
      if (cues.length) {
        this.cues = cues;
        // Load all timed cues into the actual video, including when the subtitle
        // download completes after entering fullscreen.
        this.nativeCaptions.setCues(cues);
        this.placeSubs();
      } else if (spare.length) this.setSubtitle(spare[0], quiet, spare.slice(1));
      else {
        this.subtitle = null;
        if (!quiet) toast('Those subtitles couldn’t be loaded.');
      }
    });
  }
  pickTracks() {
    if (this.state !== 'playing') return;
    const e = this.engine, code = P.get('subtitleLanguage'), count = {};
    const choice = (name, from, on, pick) => h('button.choice' + (on ? '.on' : ''), { type: 'button', onclick: () => { close(); pick(); } }, h('span', null, name, from && h('small', null, from)), on && icon('check'));
    const sounds = e.audio.map((a, i) => choice(P.language((a.language || '').split('-')[0]).name || 'Track ' + (i + 1), a.name || a.codec.toUpperCase(), i === e.audioIndex, () => {
      if (i === e.audioIndex) return;
      if (e.mode !== 'repack') return toast('This version’s sound can’t be switched here. Try another version.');
      e.setAudio(i).catch(x => toast(x.message + '.'));
    }));
    const written = this.external.filter(x => (count[x.language.code] = (count[x.language.code] || 0) + 1) <= (x.language.code === code ? 6 : 1)).sort((a, b) => (b.language.code === code) - (a.language.code === code));
    const close = sheet('Audio and Subtitles', '', h('div.columns', null, h('div', null, h('h3', null, 'Audio'), sounds.length ? sounds : h('p.dim', null, 'The browser picks the sound for this one.')),
      h('div', null, h('h3', null, 'Subtitles'), choice('Off', '', !this.subtitle, () => { this.captions = ''; this.setSubtitle(null); }), written.map(x => choice(x.language.name || 'Unknown', x.addon, this.subtitle === x, () => { this.captions = x.language.code; this.setSubtitle(x, false, this.external.filter(y => y !== x && y.language.code === x.language.code)); })))));
  }
  pickVersion() {
    if (!this.versions.length) return;
    const live = this.want.live, pick = i => {
      close();
      this.save();
      this.index = i;
      this.exact = true;
      this.trouble = '';
      this.start(live ? 0 : this.position);
    };
    const rows = this.versions.slice(0, 60).map((o, i) => live ? h('button.choice' + (i === this.index ? '.on' : ''), { type: 'button', onclick: () => pick(i) }, h('span', null, o.channel, h('small', null, [o.height ? TV.streams.label(o) : '', o.addon].filter(Boolean).join('  ·  '))), i === this.index && icon('check'))
      : versionRow(o, !i, i === this.index, () => pick(i)));
    const close = sheet(live ? 'Channels' : 'Versions', `${this.versions.length} found  ·  best match first`, [rows, this.url && h('div.sheet-foot', null, button('out', 'Play in another app', () => { close(); this.elsewhere(this.url); }))]);
  }

  leave() { if (this.pushed) history.back(); else this.close(); }
  close() {
    if (this.gone) return;
    this.save();
    this.gone = true;
    this.session++;
    clearInterval(this.timer);
    clearTimeout(this.hiding);
    clearTimeout(this.counting);
    clearTimeout(this.fullscreenPending);
    this.setSubtitle(null, true);
    if (this.nativeCaptions.fullscreen && this.video.webkitExitFullscreen) try { this.video.webkitExitFullscreen(); } catch (e) {}
    this.off.forEach(f => f());
    if (this.engine) this.engine.close();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    document.querySelectorAll('.over').forEach(e => e.remove());
    this.el.remove();
    document.body.classList.remove('playing');
    this.options.closed();
  }
}
