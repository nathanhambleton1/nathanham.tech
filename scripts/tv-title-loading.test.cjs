const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attrs = {};
    this.style = {};
    this.hidden = false;
    this.events = {};
    const names = new Set();
    this.classList = {
      add: n => names.add(n),
      remove: n => names.delete(n),
      contains: n => names.has(n),
      toggle: (n, on) => on ? names.add(n) : names.delete(n)
    };
  }
  append(...children) {
    for (const child of children) {
      if (child instanceof Element) child.parentElement = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  set textContent(s) { this.replaceChildren(s); }
  get textContent() { return this.children.map(c => c instanceof Element ? c.textContent : c).join(''); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(n, f) { this.events[n] = f; }
  removeEventListener(n, f) { if (this.events[n] === f) delete this.events[n]; }
  remove() { const p = this.parentElement; if (p) p.children = p.children.filter(n => n !== this); }
}

let Player, titleLoading, startupFill, Engine;
before(async () => {
  global.window = {};
  global.document = { createElement: tag => new Element(tag) };
  global.TV = { stremio: {}, prefs: { get: () => 'en' }, streams: {
    first(list, i, cb) { queueMicrotask(() => cb(i, list[i].url)); },
    summary: () => '1080p · Source', remember() {}, subtitles() {}
  }};
  const js = n => pathToFileURL(path.join(__dirname, '../public/tv/js', n)).href;
  ({ Player, titleLoading, startupFill } = await import(js('player.js')));
  ({ Engine } = await import(js('engine.js')));
});
test('movie loading uses its backdrop, falls back to its poster, replaces the title only once its logo loads', () => {
  const want = { name: 'Example movie', image: 'https://test.invalid/background.jpg', poster: 'https://test.invalid/poster.jpg', logo: 'https://test.invalid/logo.png' };
  // Capture the logo element before the onload handler inserts it.
  const created = [], original = document.createElement;
  document.createElement = tag => { const el = original(tag); created.push(el); return el; };
  let view;
  try { view = titleLoading(want); } finally { document.createElement = original; }
  const art = view.backdrop.children[0].children[0];
  assert.equal(art.src, want.image);
  art.onerror();
  assert.equal(art.src, want.poster);
  assert.equal(view.heading.textContent, want.name);
  assert.equal(view.episode.hidden, true);
  const logo = created.find(el => el.src === want.logo);
  logo.onload();
  assert.equal(view.heading.children[0], logo);
  assert.equal(logo.attrs.alt, want.name);
});
test('TV episode loader displays episode details and falls back to text without a usable logo', () => {
  const view = titleLoading({ name: 'Example show', type: 'series', episodeName: 'S2 E3 · Example episode', logo: 'javascript:invalid' });
  assert.equal(view.heading.textContent, 'Example show');
  assert.equal(view.episode.textContent, 'S2 E3 · Example episode');
  assert.equal(view.episode.hidden, false);
  assert.equal(view.backdrop.attrs['aria-hidden'], 'true');
});
test('Mac progress gradually advances but cannot cross a stage boundary before the next event', () => {
  const bounds = [0, .1, .45, .8, .97];
  for (let stage = 0; stage < 4; stage++) {
    assert.equal(startupFill(stage, 0), bounds[stage]);
    assert.ok(startupFill(stage, 1000) > bounds[stage]);
    assert.ok(startupFill(stage, 120000) < bounds[stage + 1]);
  }
});
function player(want) {
  const p = Object.create(Player.prototype);
  Object.assign(p, { want, state: 'loading', session: 0, silent: [], index: 0, versions: [{ url: 'https://test.invalid/movie.mp4' }],
    loading: new Element('div'), spin: new Element('div'), el: new Element('div'), line: new Element('p'),
    step: new Element('p'), episode: new Element('p'), sub: new Element('small'), next: new Element('button'),
    startProgress: new Element('div'), startFill: new Element('i'), startLabels: Array.from({length: 4}, () => new Element('span')),
    setSubtitle() {}, ending() {}, paused() {}, show() {}
  });
  p.startProgress.append(p.startFill);
  return p;
}
test('episode change or retry resets the four-stage indicator and updates the episode label', () => {
  const p = player({ name: 'Example show', type: 'series', episodeName: 'S1 E1' });
  p.announce('', 'Finding a source');
  const track = p.startFill.parentElement;
  assert.equal(track.attrs['aria-valuetext'], 'Finding a source');
  p.setStartStage(2);
  assert.equal(track.attrs['aria-valuetext'], 'Loading video');
  assert.equal(p.startLabels[0].classList.contains('done'), true);
  assert.equal(p.startLabels[2].classList.contains('current'), true);
  p.setStartStage(1); // stale media event must not move the progress backward
  assert.equal(p.startPhase, 2);
  p.want.episodeName = 'S1 E2';
  p.announce('', 'Finding the next episode');
  assert.equal(track.attrs['aria-valuenow'], '1');
  assert.equal(p.startLabels[0].classList.contains('current'), true);
  assert.equal(p.episode.textContent, 'S1 E2');
});
test('non-HLS video emits connection and loading stages when HTTP range requests succeed', async () => {
  const old = global.fetch, stages = [];
  global.fetch = async () => ({ status: 206, headers: { get: () => 'video/mp4' } });
  try {
    const engine = new Engine({}, { stage: n => stages.push(n) });
    engine.inspect = async () => engine.reportStage(3);
    await engine.open('https://test.invalid/movie.mp4');
    assert.deepEqual(stages, [1, 2, 3]);
  } finally { global.fetch = old; }
});
test('direct native video reports real progress and removes listener after metadata', async () => {
  const old = global.fetch, stages = [], v = new Element('video');
  v.load = () => queueMicrotask(() => { v.events.progress(); v.events.progress(); v.onloadedmetadata(); });
  v.duration = 7200; v.videoWidth = 1920;
  global.fetch = async () => { throw new TypeError('CORS'); };
  try {
    const engine = new Engine(v, { stage: n => stages.push(n) });
    // Exercise the fallback without its unrelated periodic audio probe.
    engine.blind = (url, at) => engine.plain(url, at);
    await engine.open('https://test.invalid/movie.mp4');
    assert.deepEqual(stages, [1, 2, 3]);
    assert.equal(v.events.progress, undefined);
    engine.reportStage(2);
    assert.deepEqual(stages, [1, 2, 3]);
  } finally { global.fetch = old; }
});
test('title startup stays visible while actual Play is pending, then disappears; autoplay denial allows manual play', async () => {
  const old = Engine.prototype.open;
  Engine.prototype.open = async function() { this.reportStage(1); this.reportStage(2); this.reportStage(3); this.duration = 7200; };
  try {
    for (const denied of [false, true]) {
      const p = player({ name: 'Example movie', type: 'movie', minutes: 120 });
      let played;
      p.video = { play: () => new Promise((resolve, reject) => { played = () => denied ? reject(Object.assign(new Error('Tap play'), {name: 'NotAllowedError'})) : resolve(); }) };
      const started = p.start(0);
      await new Promise(setImmediate);
      assert.equal(p.loading.hidden, false);
      assert.equal(p.state, 'loading');
      assert.equal(p.startPhase, 3);
      played();
      await started;
      assert.equal(p.state, 'playing');
      assert.equal(p.loading.hidden, true);
    }
  } finally { Engine.prototype.open = old; }
});
test('startup errors preserve the artwork and title but remove the progress indicator', () => {
  const p = player({ name: 'Example movie', type: 'movie' });
  p.announce('', 'Finding a source');
  p.give('No versions found');
  assert.equal(p.loading.hidden, false);
  assert.equal(p.startProgress.hidden, true);
  assert.equal(p.state, 'over');
  assert.match(p.step.textContent, /No versions found/);
  assert.match(p.step.textContent, /Versions/);
});
