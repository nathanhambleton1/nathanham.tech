const assert = require('node:assert/strict');
const { test, before } = require('node:test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

class Cue {
  constructor(startTime, endTime, text) { Object.assign(this, { startTime, endTime, text }); }
}
class Track {
  constructor() { this.mode = 'disabled'; this.items = []; }
  get cues() { return this.mode === 'disabled' ? null : this.items; }
  addCue(cue) { this.items.push(cue); }
  removeCue(cue) { this.items.splice(this.items.indexOf(cue), 1); }
}
function video() {
  return {
    textTracks: [],
    addTextTrack(kind, label) {
      const track = Object.assign(new Track(), { kind, label });
      this.textTracks.push(track);
      return track;
    },
    webkitDisplayingFullscreen: false,
    webkitPresentationMode: 'inline'
  };
}

let NativeCaptions, Player, parseSubtitles;
before(async () => {
  global.window = { VTTCue: Cue };
  global.TV = { stremio: {}, prefs: {} };
  global.DOMParser = class {
    parseFromString(text) { return { body: { textContent: text.replace(/<[^>]*>/g, '') } }; }
  };
  global.document = {
    fullscreenElement: null,
    fullscreenEnabled: false,
    createElement: () => ({ append() {}, setAttribute() {} })
  };
  ({ NativeCaptions, Player, parseSubtitles } = await import(pathToFileURL(path.join(__dirname, '../public/tv/js/player.js')).href));
});
const cues = [{ from: 1.2, to: 3.4, text: 'Hello\nworld' }, { from: 5, to: 8, text: 'Second line' }];
function player(v) {
  const p = Object.create(Player.prototype);
  Object.assign(p, { video: v, el: {}, subs: { hidden: false, textContent: '' }, nativeCaptions: new NativeCaptions(v),
    full: { replaceChildren() {}, setAttribute() {} }, gone: false });
  return p;
}
test('SRT and WebVTT use the same timing for overlay and native cues', () => {
  const srt = '1\n00:00:01,200 --> 00:00:03,400\nHello\nworld\n\n2\n00:00:05,000 --> 00:00:08,000\nSecond line';
  const vtt = 'WEBVTT\n\n00:01.200 --> 00:03.400\nHello\nworld\n\n00:05.000 --> 00:08.000\nSecond line';
  assert.deepEqual(parseSubtitles(srt), cues);
  assert.deepEqual(parseSubtitles(vtt), cues);
  const v = video(), native = new NativeCaptions(v);
  native.setCues(parseSubtitles(srt));
  assert.equal(v.textTracks.length, 1);
  assert.equal(native.track.mode, 'hidden');
  assert.deepEqual(native.track.cues.map(c => [c.startTime, c.endTime, c.text]), [[1.2, 3.4, 'Hello\nworld'], [5, 8, 'Second line']]);
});
test('native fullscreen enables cues before WebKit takes over video; exiting restores inline overlay', () => {
  const v = video(), p = player(v);
  p.nativeCaptions.setCues(cues);
  let entered = false;
  v.webkitEnterFullscreen = () => {
    assert.equal(p.nativeCaptions.track.mode, 'showing');
    assert.equal(p.subs.hidden, true);
    v.webkitDisplayingFullscreen = true;
    entered = true;
    p.setNativeFullscreen(true); // webkitbeginfullscreen
  };
  v.webkitExitFullscreen = () => { v.webkitDisplayingFullscreen = false; p.setNativeFullscreen(false); };
  p.fullscreen();
  assert.equal(entered, true);
  assert.equal(p.full.title, 'Exit Full Screen');
  p.fullscreen();
  assert.equal(p.nativeCaptions.track.mode, 'hidden');
  assert.equal(p.subs.hidden, false);
  assert.equal(p.full.title, 'Full Screen');
});
test('captions arriving after fullscreen starts show natively without leaving fullscreen', () => {
  const v = video(), p = player(v);
  p.setNativeFullscreen(true);
  p.nativeCaptions.setCues(cues);
  assert.equal(p.nativeCaptions.track.mode, 'showing');
  assert.equal(p.nativeCaptions.track.cues.length, 2);
  assert.equal(p.subs.hidden, true);
});
test('changing subtitles or turning them off removes previous cues; handles detached tracks', () => {
  const v = video(), native = new NativeCaptions(v);
  native.setFullscreen(true);
  native.setCues(cues);
  const first = native.track;
  native.setCues([{ from: 9, to: 10, text: '<b>literal</b> & more' }]);
  assert.equal(v.textTracks.length, 1);
  assert.equal(first.cues.length, 1);
  assert.equal(first.cues[0].text, '&lt;b&gt;literal&lt;/b&gt; &amp; more');
  native.clear();
  assert.equal(first.mode, 'disabled');
  assert.equal(first.items.length, 0);
  v.textTracks = [];
  native.setCues(cues);
  assert.notEqual(native.track, first);
  assert.equal(v.textTracks.length, 1);
  assert.equal(native.track.mode, 'showing');
});
test('a late subtitle download cannot re-enable subtitles or replace a newer selection', () => {
  const p = player(video()), callbacks = [];
  TV.text = (_, done) => callbacks.push(done);
  const old = { url: 'first' }, next = { url: 'second' };
  p.setNativeFullscreen(true);
  p.setSubtitle(old, true);
  p.setSubtitle(next, true);
  callbacks[1](null, '1\n00:00:01,000 --> 00:00:02,000\nNew');
  callbacks[0](null, '1\n00:00:01,000 --> 00:00:02,000\nOld');
  assert.equal(p.nativeCaptions.track.cues[0].text, 'New');
  p.setSubtitle(old, true);
  p.setSubtitle(null, true);
  callbacks[2](null, '1\n00:00:01,000 --> 00:00:02,000\nOld');
  assert.equal(p.nativeCaptions.track.mode, 'disabled');
  assert.equal(p.nativeCaptions.track.items.length, 0);
  assert.equal(p.cues, null);
});
test('regular fullscreen keeps the existing HTML overlay and does not double-render captions', () => {
  const p = player(video());
  p.nativeCaptions.setCues(cues);
  document.fullscreenElement = p.el;
  p.setNativeFullscreen(false);
  assert.equal(p.nativeCaptions.track.mode, 'hidden');
  assert.equal(p.subs.hidden, false);
  assert.equal(p.full.title, 'Exit Full Screen');
  document.fullscreenElement = null;
});
test('failed native entry restores inline captions, and missing native APIs do not break the overlay', () => {
  const v = video(), p = player(v);
  p.nativeCaptions.setCues(cues);
  v.webkitEnterFullscreen = () => { throw new Error('not available'); };
  p.fullscreen();
  assert.equal(p.subs.hidden, false);
  assert.equal(p.nativeCaptions.track.mode, 'hidden');
  const unsupported = new NativeCaptions({});
  unsupported.setCues(cues);
  assert.equal(unsupported.ready, false);
  assert.equal(unsupported.track, null);
});
