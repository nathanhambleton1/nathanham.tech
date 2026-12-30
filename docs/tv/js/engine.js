// Plays a link in a <video>, one of four ways:
//   native   the browser can play the file as it is (most MP4s)
//   repack   the file is taken apart here and handed over as MP4 pieces, with Dolby and DTS
//            sound turned into AAC. The picture is never re-encoded, so this is light work.
//   hls      live channels, through hls.js (Safari has its own)
//   blind    the server won't let a web page read the file, so the browser gets the bare link
//            and we watch whether picture and sound come out
const AHEAD = 40, BEHIND = 20; // seconds kept in memory after and before where you are
const MOST = 110e6; // and at most this many bytes ahead

const wait = ms => new Promise(r => setTimeout(r, ms));
const Source = () => window.ManagedMediaSource || window.MediaSource;
const supported = type => { const S = Source(); return !!(S && S.isTypeSupported(type)); };

let library = null;
function load() {
  return library = library || (async () => {
    return import('mediabunny');
  })().catch(e => { library = null; throw e; });
}
// The sound converters are big, so each comes only for a file that needs it.
const parts = {};
const part = (name, get) => parts[name] = parts[name] || get().catch(e => { delete parts[name]; throw e; });
function converters(codec) {
  const dolby = /^e?ac-?3$/.test(codec), dts = /^dts/.test(codec);
  return Promise.all([
    (dolby || !dts) && part('ac3', async () => (await import('../vendor/mediabunny-ac3.js')).registerAc3Decoder()),
    (dts || !dolby) && part('dts', async () => (await import('../vendor/mediabunny-dts.js')).registerDtsDecoder()),
    part('aac', async () => {
      const M = await load();
      if (!(await M.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 }).catch(() => false))) {
        (await import('../vendor/mediabunny-aac-encoder.js')).registerAacEncoder(); // Firefox has none of its own
      }
    })]);
}
// Live channels, where the browser has no HLS of its own.
function liveLibrary() {
  if (window.Hls) return Promise.resolve(window.Hls);
  return part('hls', () => new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/hls.js', import.meta.url).href;
    s.onload = () => ok(window.Hls);
    s.onerror = () => bad(new Error('no HLS'));
    document.head.append(s);
  })).catch(() => null);
}
// Gets what a version will need before Play is pressed.
export function warm({ live, probe, audio = '' }) {
  if (live) { if (!document.createElement('video').canPlayType('application/vnd.apple.mpegurl')) liveLibrary(); return; }
  if (probe && !probe.readable) return; // plays as a bare link
  load().catch(() => {});
  const codec = /DTS/.test(audio) ? 'dts' : /Dolby/.test(audio) ? 'eac3' : '';
  if (codec && !supported(`audio/mp4; codecs="${codec === 'dts' ? 'dtsc' : 'ec-3'}"`)) converters(codec).catch(() => {});
}

export class Unplayable extends Error {}

export class Engine {
  // on: { failed(reason), silent(), stage(number) }
  constructor(video, on) {
    this.video = video;
    this.on = on;
    this.mode = '';
    this.audio = []; // [{ language, name, codec }]
    this.audioIndex = 0;
    this.duration = 0;
    this.run = 0;
    this.closed = false;
    this.startStage = -1;
  }

  reportStage(stage) {
    if (this.closed || stage <= this.startStage) return;
    this.startStage = stage;
    if (this.on.stage) this.on.stage(stage);
  }

  async open(url, { start = 0, language = 'en', live = false, probe = null } = {}) {
    if (live || /\.m3u8(\?|$)/i.test(url)) return this.hls(url, start);
    this.reportStage(1);
    let readable = true;
    if (probe) { // the link was just checked, so don't ask the server the same thing again
      if (/mpegurl/i.test(probe.type)) return this.hls(url, start);
      if (!probe.readable) return this.blind(url, start);
      this.reportStage(2);
      return this.inspect(probe.url || url, start, language);
    }
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 6000);
    try {
      const r = await fetch(url, { headers: { Range: 'bytes=0-1' }, signal: stop.signal });
      r.body && r.body.cancel().catch(() => {});
      if (r.status >= 400) throw new Unplayable('The server answered ' + r.status);
      const type = r.headers.get('Content-Type') || '';
      if (/text\/html/.test(type)) throw new Unplayable('Not a video');
      if (/mpegurl/i.test(type)) return this.hls(url, start);
      if (r.redirected && /^https?:/.test(r.url)) url = r.url; // once is enough for the add-on's redirect
    } catch (e) {
      if (e instanceof Unplayable) throw e;
      if (this.closed) return;
      readable = false;
    } finally { clearTimeout(timer); }
    if (this.closed) return;
    if (!readable) return this.blind(url, start);
    this.reportStage(2);
    return this.inspect(url, start, language);
  }

  // ---- What's inside, and the best way to play it ----
  async inspect(url, start, language) {
    const M = this.M = await load();
    if (this.closed) return;
    const input = this.input = new M.Input({
      formats: M.ALL_FORMATS,
      source: new M.UrlSource(url, { maxCacheSize: 48 * 1024 * 1024, getRetryDelay: tries => tries < 4 ? 0.5 * 2 ** tries : null }),
    });
    let track, sounds;
    try {
      track = await input.getPrimaryVideoTrack();
      sounds = await input.getAudioTracks();
    } catch (e) {
      if (this.closed) return;
      return this.blind(url, start);
    }
    if (!track) throw new Unplayable('No picture');
    this.duration = (await input.getDurationFromMetadata().catch(() => null)) || await input.computeDuration();
    this.track = track;
    this.sounds = sounds;
    this.audio = await Promise.all(sounds.map(async a => ({ language: await a.getLanguageCode().catch(() => ''), name: await a.getName().catch(() => '') || '', codec: await a.getCodec() || '' })));
    const same = a => TV.prefs.language((a.language || '').split('-')[0]).code === language && !/commentary|descri/i.test(a.name);
    this.audioIndex = Math.max(0, this.audio.findIndex(same));
    this.videoType = ((await track.getCodecParameterString()) || '').replace(/^hev1/, 'hvc1');
    this.videoCodec = await track.getCodec();
    if (this.closed) return;

    const format = await input.getFormat(), mp4 = /mp4|quicktime/i.test(format.mimeType || '');
    const sound = sounds[this.audioIndex] ? await sounds[this.audioIndex].getCodecParameterString() : '';
    const native = mp4 && this.audioIndex === 0 && this.video.canPlayType(`video/mp4; codecs="${[this.videoType, sound].filter(Boolean).join(', ')}"`) === 'probably';
    if (native) {
      this.mode = 'native';
      input.dispose();
      return this.plain(url, start);
    }
    if (!this.videoCodec || !supported(`video/mp4; codecs="${this.videoType}"`)) {
      throw new Unplayable('This browser can’t show ' + ({ hevc: 'HEVC', av1: 'AV1' }[this.videoCodec] || 'this kind of') + ' video');
    }
    this.mode = 'repack';
    await this.repack(start);
  }

  plain(url, start) {
    return new Promise((ok, bad) => {
      const v = this.video;
      let ready = false;
      const arriving = () => this.reportStage(2);
      const clearProgress = () => {
        if (v.removeEventListener) v.removeEventListener('progress', arriving);
        if (this.nativeProgress === arriving) this.nativeProgress = null;
      };
      this.nativeProgress = arriving;
      if (v.addEventListener) v.addEventListener('progress', arriving);
      v.onloadedmetadata = () => {
        ready = true;
        this.duration = isFinite(v.duration) ? v.duration : 0;
        if (start) v.currentTime = start;
        clearProgress();
        this.reportStage(3);
        ok();
      };
      v.onerror = () => { clearProgress(); const why = new Unplayable('The browser couldn’t play it'); if (ready) this.fail(why); else bad(why); };
      v.src = url;
      v.load();
    });
  }

  async blind(url, start) {
    this.mode = 'blind';
    await this.plain(url, start);
    if (!this.video.videoWidth) throw new Unplayable('No picture');
    // Chrome and Safari count the sound they've decoded; Firefox says whether there is any.
    const v = this.video, mine = this.run;
    const look = setInterval(() => {
      if (this.closed || mine !== this.run) return clearInterval(look);
      if (v.paused || v.currentTime < start + 1.5) return;
      clearInterval(look);
      if (v.webkitAudioDecodedByteCount === 0 || v.mozHasAudio === false) this.on.silent();
    }, 500);
  }

  async hls(url, start) {
    const v = this.video;
    const native = v.canPlayType('application/vnd.apple.mpegurl') || v.canPlayType('application/x-mpegURL');
    this.reportStage(1);
    let H = native ? window.Hls : await liveLibrary();
    if (this.closed) return;
    if (native || !H || !H.isSupported()) {
      // Safari's native HLS can play direct live playlists without needing the
      // JavaScript engine's cross-origin requests. Never bypass access controls.
      this.mode = 'hls-native';
      try { return await this.plain(url, start); }
      catch (e) {
        if (this.closed) throw e;
        H = await liveLibrary();
        if (this.closed || !H || !H.isSupported()) throw e;
      }
    }
    this.mode = 'hls';
    try {
      await new Promise((ok, bad) => {
        let ready = false, retries = 0;
        const hls = this.player = new H({ maxBufferLength: 30, backBufferLength: 60, startPosition: start || -1, manifestLoadingTimeOut: 8000 });
        v.onloadedmetadata = () => {
          ready = true; this.duration = isFinite(v.duration) ? v.duration : 0;
          this.reportStage(3);
          ok();
        };
        hls.on(H.Events.MANIFEST_PARSED, () => { this.reportStage(2); });
        hls.on(H.Events.ERROR, (e, d) => {
          if (!d.fatal || this.closed) return;
          if (!ready) return bad(new Unplayable('The channel didn’t answer'));
          if (++retries > 2) return this.fail(new Unplayable('The channel stopped'));
          if (d.type === H.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError(); else setTimeout(() => { if (!this.closed) hls.startLoad(); }, 1500);
        });
        hls.on(H.Events.FRAG_BUFFERED, () => { retries = 0; });
        hls.loadSource(url);
        hls.attachMedia(v);
      });
    } catch (e) {
      if (this.closed || native || /\.m3u8(?:[?#]|$)/i.test(url)) throw e;
      // Some live add-ons expose regular video links instead of HLS playlists.
      if (this.player) this.player.destroy();
      this.player = null;
      this.mode = 'hls-direct';
      return this.plain(url, start);
    }
  }

  // ---- Repacking ----
  async repack(start) {
    const S = Source(), media = this.media = new S(), v = this.video;
    v.disableRemotePlayback = true; // Safari on iPhone asks for this
    this.address = URL.createObjectURL(media);
    const opened = new Promise(r => media.addEventListener('sourceopen', r, { once: true }));
    v.src = this.address;
    await opened;
    if (this.closed) return;
    media.duration = this.duration;
    this.picture = media.addSourceBuffer(`video/mp4; codecs="${this.videoType}"`);
    if (this.sounds.length) await this.soundBuffer();
    this.seeking = () => {
      if (this.holds(v.currentTime)) return;
      clearTimeout(this.seekTimer);
      this.seekTimer = setTimeout(() => this.restart(), 120);
    };
    v.addEventListener('seeking', this.seeking);
    v.onerror = () => { if (v.error) this.fail(new Unplayable('The browser couldn’t play it: ' + (v.error.message || v.error.code))); };
    this.begin = start;
    this.from(start);
    await new Promise((ok, bad) => {
      const mine = this;
      (function check() {
        if (mine.closed) return;
        if (mine.broken) return bad(mine.broken);
        if (v.readyState >= 1 && mine.holds(start)) { if (start) v.currentTime = start; mine.started = true; mine.reportStage(3); return ok(); }
        setTimeout(check, 60);
      })();
    });
  }
  // How the chosen sound goes in: as it is when the browser takes it, else as AAC.
  async soundBuffer() {
    const track = this.sounds[this.audioIndex], codec = await track.getCodec(), type = await track.getCodecParameterString();
    this.convert = !(type && supported(`audio/mp4; codecs="${type}"`));
    if (codec && this.convert) await converters(codec);
    if (!codec || (this.convert && !(await track.canDecode()))) throw new Unplayable('This browser can’t play ' + (codec || 'this').toUpperCase() + ' sound');
    const mime = `audio/mp4; codecs="${this.convert ? 'mp4a.40.2' : type}"`;
    if (this.sound) this.sound.changeType(mime); else this.sound = this.media.addSourceBuffer(mime);
  }
  // Whether `at` is loaded, sound and picture, or is about to be from where loading already is.
  holds(at) {
    const has = b => { for (let i = 0; i < b.buffered.length; i++) if (b.buffered.start(i) <= at + 0.25 && b.buffered.end(i) > at + 0.05) return true; return false; };
    try { return has(this.picture) && (!this.sound || has(this.sound)); } catch (e) { return false; }
  }

  // Starts loading at a time. Anything loading from before gives up at its next step.
  from(at) {
    const run = ++this.run;
    const state = { ended: 0, need: this.sound ? 2 : 1 };
    const pump = (work, what) => work.call(this, run, at, state).catch(e => {
      if (run !== this.run || this.closed || (this.M && e instanceof this.M.InputDisposedError)) return;
      console.warn('[tv] ' + what, e);
      this.fail(new Unplayable(e.message || String(e)));
    });
    pump(this.pumpPicture, 'picture');
    if (this.sound) pump(this.pumpSound, 'sound');
  }
  async restart() {
    if (this.closed) return;
    const run = ++this.run; // stops the old loading
    for (const b of [this.picture, this.sound]) if (b) await this.locked(b, () => this.clear(b));
    if (run === this.run && !this.closed) this.from(this.video.currentTime);
  }
  async setAudio(index) {
    if (this.mode !== 'repack' || index === this.audioIndex) return;
    const before = this.audioIndex;
    this.audioIndex = index;
    const run = ++this.run;
    try {
      await this.locked(this.sound, () => this.clear(this.sound));
      await this.soundBuffer();
    } catch (e) {
      this.audioIndex = before;
      await this.soundBuffer();
      if (run === this.run) await this.restart();
      throw e;
    }
    if (run === this.run) await this.restart();
  }

  // One thing at a time per buffer.
  locked(buffer, work) {
    const turn = (buffer.turn || Promise.resolve()).then(work);
    buffer.turn = turn.catch(() => {});
    return turn;
  }
  idle(buffer) { return buffer.updating ? new Promise(r => buffer.addEventListener('updateend', r, { once: true })) : Promise.resolve(); }
  async clear(buffer, from = 0, to = Infinity) {
    if (this.closed || this.media.readyState === 'closed') return;
    await this.idle(buffer);
    if (from === 0 && to === Infinity && this.media.readyState === 'open') buffer.abort(); // forgets a half-read piece
    if (!buffer.buffered.length) return;
    buffer.remove(from, to);
    await this.idle(buffer);
  }
  append(buffer, bytes, run) {
    return this.locked(buffer, async () => {
      for (let tries = 0; ; tries++) {
        await this.idle(buffer);
        if (run !== this.run || this.closed) return;
        try {
          await new Promise((ok, bad) => {
            const done = () => { buffer.removeEventListener('error', failed); ok(); }, failed = () => { buffer.removeEventListener('updateend', done); bad(new Error('a piece was refused')); };
            buffer.addEventListener('updateend', done, { once: true });
            buffer.addEventListener('error', failed, { once: true });
            try { buffer.appendBuffer(bytes); } catch (e) {
              buffer.removeEventListener('updateend', done);
              buffer.removeEventListener('error', failed);
              bad(e);
            }
          });
          return;
        } catch (e) {
          if (e.name !== 'QuotaExceededError' || tries > 600) throw e;
          // Full: let go of what's been watched, then wait for more of it to be.
          const old = this.video.currentTime - (tries > 3 ? 2 : BEHIND);
          if (old > 0) await this.clear(buffer, 0, old);
          await wait(500);
        }
      }
    });
  }

  // An MP4 made of pieces, each going straight into a buffer.
  async muxer(buffer, run, source, kind) {
    const M = this.M, engine = this;
    const output = new M.Output({
      format: new M.Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 0.5 }),
      target: new M.AppendOnlyStreamTarget(new WritableStream({ write: bytes => engine.append(buffer, bytes, run) })),
    });
    if (kind === 'video') output.addVideoTrack(source); else output.addAudioTrack(source);
    await output.start();
    return output;
  }
  // Holds loading back once there's enough ahead. False when it should give up.
  async room(run, at, bytes) {
    for (;;) {
      if (run !== this.run || this.closed) return false;
      const now = this.started ? this.video.currentTime : this.begin, ahead = at - now;
      if (ahead < 8 || (ahead < AHEAD && bytes(now) < MOST)) return true;
      await wait(200);
    }
  }
  async tidy(buffer) {
    const old = this.video.currentTime - BEHIND - 10;
    if (old > 0 && buffer.buffered.length && buffer.buffered.start(0) < old - 10) await this.locked(buffer, () => this.clear(buffer, 0, old));
  }
  finished(run, state) {
    if (run !== this.run || ++state.ended < state.need) return;
    const end = async () => {
      await this.idle(this.picture);
      if (this.sound) await this.idle(this.sound);
      if (run === this.run && !this.closed && this.media.readyState === 'open') this.media.endOfStream();
    };
    end().catch(() => {});
  }

  async pumpPicture(run, at, state) {
    const M = this.M, sink = new M.EncodedPacketSink(this.track), source = new M.EncodedVideoPacketSource(this.videoCodec);
    const config = await this.track.getDecoderConfig();
    const first = (await sink.getKeyPacket(at, { verifyKeyPackets: true })) || await sink.getFirstKeyPacket({ verifyKeyPackets: true });
    if (!first) throw new Error('no picture to start from');
    if (run !== this.run) return;
    const output = await this.muxer(this.picture, run, source, 'video');
    const recent = []; // [time, bytes] of what's been loaded, to know how much is ahead
    let count = 0;
    for await (const packet of sink.packets(first)) {
      if (run !== this.run || this.closed) return void output.cancel().catch(() => {});
      if (packet.timestamp < first.timestamp) continue; // leans on a picture from before the start
      await source.add(packet, count ? undefined : { decoderConfig: config });
      recent.push([packet.timestamp, packet.byteLength]);
      if (++count % 24) continue;
      const bytes = now => { while (recent.length && recent[0][0] < now) recent.shift(); return recent.reduce((sum, r) => sum + r[1], 0); };
      if (!(await this.room(run, packet.timestamp, bytes))) return void output.cancel().catch(() => {});
      await this.tidy(this.picture);
    }
    await output.finalize();
    this.finished(run, state);
  }

  async pumpSound(run, at, state) {
    const M = this.M, track = this.sounds[this.audioIndex], from = Math.max(0, at - 0.2);
    const none = () => 0;
    let source, output, count = 0;
    if (this.convert) {
      source = new M.AudioSampleSource({ codec: 'aac', bitrate: 192000, transform: { numberOfChannels: 2, sampleRate: 48000 } });
      output = await this.muxer(this.sound, run, source, 'audio');
      for await (const sample of new M.AudioSampleSink(track).samples(from)) {
        if (run !== this.run || this.closed) { sample.close(); return void output.cancel().catch(() => {}); }
        const time = sample.timestamp;
        if (time >= 0) await source.add(sample);
        sample.close();
        if (++count % 24) continue;
        if (!(await this.room(run, time, none))) return void output.cancel().catch(() => {});
        await this.tidy(this.sound);
      }
    } else {
      const sink = new M.EncodedPacketSink(track), config = await track.getDecoderConfig();
      const first = (await sink.getPacket(from)) || await sink.getFirstPacket();
      source = new M.EncodedAudioPacketSource(await track.getCodec());
      output = await this.muxer(this.sound, run, source, 'audio');
      if (first) for await (const packet of sink.packets(first)) {
        if (run !== this.run || this.closed) return void output.cancel().catch(() => {});
        if (packet.timestamp < 0) continue;
        await source.add(packet, count ? undefined : { decoderConfig: config });
        if (++count % 24) continue;
        if (!(await this.room(run, packet.timestamp, none))) return void output.cancel().catch(() => {});
        await this.tidy(this.sound);
      }
    }
    await output.finalize();
    this.finished(run, state);
  }

  fail(why) {
    if (this.closed || this.broken) return;
    this.broken = why;
    if (this.mode !== 'repack' || this.started) this.on.failed(why);
  }
  close() {
    this.closed = true;
    this.run++;
    clearTimeout(this.seekTimer);
    const v = this.video;
    if (this.seeking) v.removeEventListener('seeking', this.seeking);
    if (this.nativeProgress && v.removeEventListener) v.removeEventListener('progress', this.nativeProgress);
    v.onerror = v.onloadedmetadata = null;
    if (this.player) this.player.destroy();
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
    if (this.address) URL.revokeObjectURL(this.address);
    if (this.input) try { this.input.dispose(); } catch (e) {}
  }
}
