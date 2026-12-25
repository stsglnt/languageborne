// Sound: licensed noir jazz for music, and effects drawn with Web Audio (no files to load).
// Nothing is fetched until the game is running and the browser lets sound play (it needs a click or key first).
// The first track starts from a ~200 KB clip of its opening; the full file streams in behind it and takes over
// at the same moment in the music, so the page never waits on a 2–3 MB download.
// Music: Kevin MacLeod (incompetech.com), CC BY 4.0. See public/audio/CREDITS.txt.

export type Sfx =
  | 'tick' | 'click' | 'good' | 'bad' | 'swing' | 'switch' | 'hit' | 'break' | 'hurt' | 'death'
  | 'ride' | 'clack' | 'train' | 'depart' | 'doors' | 'pickup' | 'coin' | 'rest' | 'gate' | 'travel' | 'page' | 'windup' | 'step' | 'type'
  // from somewhere just outside the city: a flat tone, a thump on a chest, the monitor's beep
  | 'flatline' | 'thump' | 'beep'
  // puzzles: a radio between stations, a match
  | 'hiss' | 'match'
  // a cat being stroked, a dog that likes it
  | 'purr' | 'pant'
  // many boots coming down at once
  | 'march';

/** `head`, `tail`: next to silent seconds at either end of the recording, which are skipped */
interface Track { src: string; intro?: string; head: number; tail: number }

const TRACKS: Track[] = [
  { src: '/audio/docks.m4a', intro: '/audio/docks-intro.m4a', head: 11, tail: 5 },
  { src: '/audio/just-as-soon.m4a', head: 0, tail: 15 },
  { src: '/audio/anamalie.m4a', head: 0, tail: 4 },
];
const MUSIC_LEVEL = 0.42, SFX_LEVEL = 0.8, RAIN_LEVEL = 0.16, FAN_LEVEL = 0.5;
/** the next track comes in this long before the last one ends, so the music never stops; it is fetched well ahead */
const CROSSFADE = 5, FETCH_AHEAD = 40;
const PREF_KEY = 'lb-sound', VOL_KEY = 'lb-volume';
/** where the sliders start; at this point the levels above are what you hear */
const NORMAL = 0.7;

class Voice {
  readonly el: HTMLAudioElement;
  readonly gain: GainNode;
  constructor(private ctx: AudioContext, src: string, out: AudioNode, from = 0) {
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.src = src;
    if (from) this.el.currentTime = from;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    ctx.createMediaElementSource(this.el).connect(this.gain).connect(out);
  }
  fade(to: number, sec: number) {
    const g = this.gain.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(to, now + sec);
  }
  /** resolves once enough is buffered to play through (or on error, so the caller can move on) */
  ready(): Promise<boolean> {
    return new Promise(res => {
      if (this.el.readyState >= 4) return res(true);
      const done = (ok: boolean) => { this.el.removeEventListener('canplaythrough', yes); this.el.removeEventListener('error', no); res(ok); };
      const yes = () => done(true), no = () => done(false);
      this.el.addEventListener('canplaythrough', yes);
      this.el.addEventListener('error', no);
    });
  }
  stop() { this.el.pause(); this.el.removeAttribute('src'); this.el.load(); this.gain.disconnect(); }
}

class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private rainGain: GainNode | null = null;
  private noiseBuf!: AudioBuffer;
  private voice: Voice | null = null;
  private trackIx = 0;
  private musicStarted = false;
  private next: Voice | null = null;
  private musicVol!: GainNode;
  private sfxVol!: GainNode;
  /** the player's own sliders, 0..1 */
  readonly volume = { music: NORMAL, sfx: NORMAL };
  private wantRain = false;
  private ducked = false;
  muted: boolean;
  /** told when muting changes (the HUD button) */
  onMute: (muted: boolean) => void = () => {};

  constructor() {
    let pref: string | null = null;
    try { pref = localStorage.getItem(PREF_KEY); } catch { /* private mode */ }
    this.muted = pref === 'off';
    try {
      const v = JSON.parse(localStorage.getItem(VOL_KEY) ?? '{}');
      for (const k of ['music', 'sfx'] as const) if (typeof v?.[k] === 'number') this.volume[k] = Math.min(1, Math.max(0, v[k]));
    } catch { /* private mode, or not ours */ }
  }

  /** call once the game is up: sound starts on the first click/key (or at once if the browser already allows it) */
  attach() {
    if (typeof AudioContext === 'undefined' || this.ctx) return;
    const ctx = this.ctx = new AudioContext();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = MUSIC_LEVEL;
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = SFX_LEVEL;
    this.musicVol = ctx.createGain(); this.musicVol.gain.value = this.volume.music / NORMAL;
    this.sfxVol = ctx.createGain(); this.sfxVol.gain.value = this.volume.sfx / NORMAL;
    this.musicBus.connect(this.musicVol).connect(this.master);
    this.sfxBus.connect(this.sfxVol).connect(this.master);
    // two seconds of white noise, reused by every noisy effect and the rain
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const unlock = () => {
      void ctx.resume().then(() => this.onRunning());
    };
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(ev, unlock, { capture: true, passive: true });
    ctx.onstatechange = () => this.onRunning();
    // pause everything while the tab is hidden
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.voice?.el.pause(); void ctx.suspend(); }
      else { void ctx.resume(); if (!this.muted && this.voice && this.voice.el.currentTime > 0 && !this.voice.el.ended) void this.voice.el.play().catch(() => {}); }
    });
    this.onRunning();
    setInterval(() => this.tend(), 500);
  }

  private onRunning() {
    if (this.ctx?.state !== 'running') return;
    this.syncRain();
    if (!this.musicStarted && !this.muted) { this.musicStarted = true; setTimeout(() => void this.startTrack(0, true), 1200); }
  }

  get running() { return this.ctx?.state === 'running'; }

  /** music, or everything else (effects and the rain); moving a slider also ends the mute */
  setVolume(kind: 'music' | 'sfx', v: number) {
    this.volume[kind] = Math.min(1, Math.max(0, v));
    try { localStorage.setItem(VOL_KEY, JSON.stringify(this.volume)); } catch { /* ok */ }
    if (this.ctx) (kind === 'music' ? this.musicVol : this.sfxVol).gain.setTargetAtTime(this.volume[kind] / NORMAL, this.ctx.currentTime, 0.03);
    if (this.muted) this.setMuted(false);
  }

  toggleMute() { this.setMuted(!this.muted); }
  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem(PREF_KEY, m ? 'off' : 'on'); } catch { /* ok */ }
    this.onMute(m);
    const ctx = this.ctx;
    if (!ctx) return;
    const g = this.master.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(m ? 0 : 1, ctx.currentTime + 0.4);
    // muted: stop downloading and playing music; unmuted: pick it up again
    if (m) setTimeout(() => { if (this.muted) this.voice?.el.pause(); }, 450);
    else if (this.voice && !this.voice.el.ended) { const v = this.voice; void v.el.play().then(() => v.fade(1, 1)).catch(() => {}); }
    else if (!this.voice) this.onRunning();
    this.syncRain();
  }

  /** quieter music while someone talks or the notebook is open */
  duck(on: boolean) {
    if (on === this.ducked || !this.ctx) return;
    this.ducked = on;
    this.rampMusic();
  }

  /** the white room of the endings: the music and the rain fall away, only the monitor is left */
  private hushed = false;
  hush(on: boolean) {
    if (on === this.hushed) return;
    this.hushed = on;
    this.rampMusic(2.5);
    this.syncRain();
  }

  private rampMusic(secs = 0.8) {
    if (!this.ctx) return;
    const g = this.musicBus.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(this.hushed ? 0 : MUSIC_LEVEL * (this.ducked ? 0.55 : 1), now + secs);
  }

  // ---------- music ----------
  private async startTrack(ix: number, first = false) {
    const ctx = this.ctx;
    if (!ctx || this.muted) { this.musicStarted = false; return; }
    this.trackIx = ix % TRACKS.length;
    const t = TRACKS[this.trackIx];
    if (!first || !t.intro) { this.take(new Voice(ctx, t.src, this.musicBus, t.head), 3); return; }
    // play the short opening at once, and fetch the whole piece behind it
    const intro = new Voice(ctx, t.intro, this.musicBus, t.head);
    this.voice = intro;
    intro.el.play().then(() => intro.fade(1, 2.5)).catch(() => {});
    const full = new Voice(ctx, t.src, this.musicBus);
    full.el.onended = () => this.trackEnded(full);
    let fullOk = false, rounds = 0;
    intro.el.onended = () => {
      if (this.voice !== intro) return;
      // a slow connection: the opening plays again meanwhile (but not for ever: some browsers never say they are ready)
      if (!fullOk && ++rounds < 4) { intro.el.currentTime = t.head; void intro.el.play().catch(() => {}); }
      else this.handOver(intro, full, true);
    };
    fullOk = await full.ready();
    if (fullOk && this.voice === intro && !intro.el.ended) this.handOver(intro, full, false);
  }

  /** the full piece takes over from the clip at the same point in the music */
  private handOver(intro: Voice, full: Voice, introEnded: boolean) {
    this.voice = full;
    full.el.currentTime = introEnded ? intro.el.duration || 0 : intro.el.currentTime + 0.05;
    const go = () => {
      full.fade(1, introEnded ? 2 : 0.6);
      intro.fade(0, 0.6);
      setTimeout(() => intro.stop(), 800);
    };
    if (this.muted) { intro.stop(); full.fade(1, 0.1); return; }
    full.el.play().then(go).catch(() => { intro.stop(); if (this.voice === full) this.trackEnded(full); });
  }

  /** `v` becomes the music; the track before it (if still sounding) fades out underneath */
  private take(v: Voice, secs: number) {
    const old = this.voice;
    this.voice = v;
    v.el.onended = () => this.trackEnded(v);
    v.el.play().then(() => {
      v.fade(1, secs);
      if (old) { old.fade(0, CROSSFADE); setTimeout(() => old.stop(), CROSSFADE * 1000 + 200); }
    }).catch(() => {
      if (this.voice !== v || this.muted || document.hidden) return;
      // this one can't be played: keep the one before it, from its beginning if it is over
      v.stop();
      this.voice = old;
      if (old) { old.fade(1, 1); if (old.el.ended) void old.el.play().catch(() => {}); }
      else setTimeout(() => { if (!this.voice) void this.startTrack(this.trackIx + 1); }, 3000);
    });
  }

  /** twice a second: fetches the next track ahead of time, brings it in before this one ends, and picks up music that
   *  the browser stopped */
  private tend() {
    const v = this.voice, ctx = this.ctx;
    if (!v || !ctx || this.muted || document.hidden || ctx.state !== 'running') return;
    const el = v.el;
    if (el.paused && !el.ended && el.readyState >= 3) { void el.play().then(() => v.fade(1, 1)).catch(() => {}); return; }
    const t = TRACKS[this.trackIx];
    if (!Number.isFinite(el.duration) || !el.src.endsWith(t.src)) return; // (the opening clip hands over by itself)
    const left = el.duration - t.tail - el.currentTime;
    if (left < FETCH_AHEAD && !this.next) this.next = this.nextVoice(ctx);
    // not fetched yet: wait for it as long as there is still music
    if (left < CROSSFADE && this.next && this.next.el.readyState >= 3) this.playNext();
  }

  private nextVoice(ctx: AudioContext) {
    const t = TRACKS[(this.trackIx + 1) % TRACKS.length];
    return new Voice(ctx, t.src, this.musicBus, t.head);
  }

  private playNext() {
    const v = this.next ?? this.nextVoice(this.ctx!);
    this.next = null;
    this.trackIx = (this.trackIx + 1) % TRACKS.length;
    this.take(v, 2.5);
  }

  /** a track ran out before the next one was brought in: go on at once */
  private trackEnded(v: Voice) { if (this.voice === v) this.playNext(); }

  // ---------- rain ----------
  setRain(on: boolean) { this.wantRain = on; this.syncRain(); }

  private syncRain() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (!this.rainGain) {
      // hiss of the rain (band-limited noise) and a low rumble of water in the gutters
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
      const rumble = ctx.createBufferSource();
      rumble.buffer = this.noiseBuf; rumble.loop = true; rumble.playbackRate.value = 0.7;
      const rlp = ctx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 260;
      const rg = ctx.createGain(); rg.gain.value = 0.9;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      src.connect(hp).connect(lp).connect(this.rainGain);
      rumble.connect(rlp).connect(rg).connect(this.rainGain);
      this.rainGain.connect(this.sfxVol);
      src.start(); rumble.start(0, 1);
    }
    const g = this.rainGain.gain, now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(this.wantRain && !this.hushed ? RAIN_LEVEL : 0, now + 1.5);
  }

  // ---------- the ventilator ----------
  private fan: { out: GainNode; rattle: GainNode; hum: GainNode } | null = null;
  /** `level` 0..1 by distance; `rough` 1: a worn motor that rattles and stumbles, 0: a new one that only breathes */
  setFan(level: number, rough: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || (!this.fan && !level)) return;
    if (!this.fan) {
      const out = ctx.createGain(), rattle = ctx.createGain(), hum = ctx.createGain(), air = ctx.createBufferSource(), chop = ctx.createBufferSource();
      out.gain.value = rattle.gain.value = hum.gain.value = 0;
      const osc = (type: OscillatorType, hz: number, to: AudioNode | AudioParam, vol: number) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz; g.gain.value = vol; o.connect(g); if (to instanceof AudioParam) g.connect(to); else g.connect(to); o.start(); };
      const filter = (type: BiquadFilterType, hz: number, q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };
      // worn: a mains growl, and metal chopped fourteen times a second
      const low = filter('lowpass', 420); low.connect(rattle);
      osc('sawtooth', 50, low, 0.3); osc('sawtooth', 101.5, low, 0.16);
      const blade = ctx.createGain(); blade.gain.value = 0.35;
      chop.buffer = this.noiseBuf; chop.loop = true; chop.connect(filter('bandpass', 1500, 2.2)).connect(blade).connect(rattle);
      osc('square', 14, blade.gain, 0.3);
      // new: soft air that swells and sinks like somebody asleep
      const breath = ctx.createGain(); breath.gain.value = 0.55;
      air.buffer = this.noiseBuf; air.loop = true; air.connect(filter('lowpass', 480)).connect(breath).connect(hum);
      osc('sine', 0.25, breath.gain, 0.35);
      rattle.connect(out); hum.connect(out); out.connect(this.sfxVol);
      air.start(); chop.start(0, 0.7);
      this.fan = { out, rattle, hum };
    }
    const now = ctx.currentTime;
    this.fan.out.gain.setTargetAtTime(this.hushed ? 0 : level, now, 0.15);
    this.fan.rattle.gain.setTargetAtTime(rough * FAN_LEVEL, now, 0.8);
    this.fan.hum.gain.setTargetAtTime((1 - rough) * 0.12, now, 0.8);
  }

  // ---------- the library ----------
  private dream: { out: GainNode; tone: BiquadFilterNode } | null = null;
  /** a low, sour chord that never settles, with air moving behind it; `level` 0..1 is also how far it opens */
  setDream(level: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || (!this.dream && !level)) return;
    if (!this.dream) {
      const out = ctx.createGain(), tone = ctx.createBiquadFilter();
      out.gain.value = 0; tone.type = 'lowpass'; tone.frequency.value = 160; tone.Q.value = 3;
      const osc = (type: OscillatorType, hz: number, to: AudioNode | AudioParam, vol: number) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz; g.gain.value = vol; o.connect(g); if (to instanceof AudioParam) g.connect(to); else g.connect(to); o.start(); return o; };
      for (const hz of [41.2, 43.9, 61.9, 87.8]) { const o = osc('sawtooth', hz, tone, 0.13); osc('sine', 0.05 + hz / 900, o.detune, 38); }
      const air = ctx.createBufferSource(), pipe = ctx.createBiquadFilter(), breath = ctx.createGain();
      air.buffer = this.noiseBuf; air.loop = true; pipe.type = 'bandpass'; pipe.frequency.value = 520; pipe.Q.value = 9; breath.gain.value = 0.22;
      osc('sine', 0.11, pipe.frequency, 260); osc('sine', 0.17, breath.gain, 0.16);
      air.connect(pipe).connect(breath).connect(out); air.start();
      tone.connect(out); out.connect(this.sfxVol);
      this.dream = { out, tone };
    }
    this.dream.out.gain.setTargetAtTime(level * 0.2, ctx.currentTime, 0.9);
    this.dream.tone.frequency.setTargetAtTime(140 + level * 420, ctx.currentTime, 1.5);
  }

  // ---------- effects ----------
  play(name: Sfx, level = 1) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const t = ctx.currentTime;
    switch (name) {
      case 'type': // one typewriter key
        this.noise(t, 0.025, 'bandpass', 3200 + Math.random() * 1400, 1.2, 0.18 * level, 0.001);
        this.tone(t, 0.02, 'square', 140 + Math.random() * 40, 0.03 * level);
        break;
      case 'tick': // the next line of dialogue: a typewriter key with its carriage thunk
        this.noise(t, 0.03, 'bandpass', 3600, 1.4, 0.22 * level, 0.001);
        this.noise(t + 0.012, 0.06, 'lowpass', 500, 1, 0.12 * level, 0.002);
        break;
      case 'click':
        this.noise(t, 0.02, 'highpass', 2500, 0.7, 0.14 * level, 0.001);
        break;
      case 'good': // a vibraphone: two soft notes
        this.bell(t, 659.25, 0.9, 0.13 * level);
        this.bell(t + 0.11, 987.77, 1.1, 0.11 * level);
        break;
      case 'bad': // a dull low thud and a sour pair of notes
        this.noise(t, 0.15, 'lowpass', 220, 1, 0.35 * level, 0.003);
        this.tone(t, 0.55, 'triangle', 146.83, 0.12 * level);
        this.tone(t, 0.55, 'triangle', 155.56, 0.1 * level);
        break;
      case 'swing':
        this.sweep(t, 0.2, 700, 2600, 0.22 * level);
        break;
      case 'switch': // the torch's button: a dry double click
        this.noise(t, 0.012, 'highpass', 3200, 0.8, 0.3 * level, 0.001);
        this.noise(t + 0.045, 0.014, 'bandpass', 1900, 1.2, 0.22 * level, 0.001);
        break;
      case 'hit': // a blow that lands
        this.noise(t, 0.12, 'lowpass', 900, 1.5, 0.5 * level, 0.001);
        this.tone(t, 0.12, 'sine', 95, 0.35 * level, 50);
        break;
      case 'break': // wood splintering
        for (let i = 0; i < 6; i++) this.noise(t + i * 0.025 + Math.random() * 0.02, 0.05, 'bandpass', 1400 + Math.random() * 2200, 2, 0.28 * level, 0.001);
        this.noise(t, 0.25, 'lowpass', 400, 1, 0.3 * level, 0.002);
        break;
      case 'hurt': // you take a hit
        this.noise(t, 0.2, 'lowpass', 500, 1.2, 0.55 * level, 0.001);
        this.tone(t, 0.3, 'sawtooth', 70, 0.12 * level, 42);
        break;
      case 'death':
        this.tone(t, 2.8, 'sine', 110, 0.3 * level, 38);
        this.tone(t + 0.05, 2.8, 'triangle', 116.5, 0.1 * level, 40);
        this.noise(t, 2.4, 'lowpass', 300, 1, 0.18 * level, 0.6);
        break;
      case 'flatline': // one long, flat tone
        this.tone(t, 1.6 * level, 'sine', 880, 0.05);
        break;
      case 'thump': // something pressing on a chest
        this.tone(t, 0.35, 'sine', 110, 0.4 * level, 38);
        this.noise(t, 0.2, 'lowpass', 180, 1, 0.3 * level, 0.004);
        break;
      case 'beep': // the monitor, steady
        this.tone(t, 0.09, 'sine', 880, 0.05 * level);
        break;
      case 'hiss': // between stations
        this.noise(t, 0.7, 'bandpass', 2600 + Math.random() * 900, 0.5, 0.07 * level, 0.15);
        break;
      case 'match': // struck, and the flame
        this.noise(t, 0.12, 'highpass', 2600, 0.8, 0.14 * level, 0.004);
        this.noise(t + 0.08, 0.3, 'bandpass', 900, 0.8, 0.08 * level, 0.04);
        break;
      case 'pickup': // something found
        this.bell(t, 523.25, 0.8, 0.1 * level);
        this.bell(t + 0.09, 783.99, 0.9, 0.09 * level);
        this.bell(t + 0.18, 1046.5, 1.2, 0.07 * level);
        break;
      case 'coin': // słowa gathered
        this.bell(t, 1318.5, 0.5, 0.06 * level);
        this.bell(t + 0.06, 1760, 0.6, 0.05 * level);
        break;
      case 'rest': // a slow minor chord, rolled
        [220, 261.63, 329.63, 392, 493.88].forEach((f, i) => this.bell(t + i * 0.14, f, 2.6, 0.08 * level));
        break;
      case 'gate': // a bolt sliding, a barrier lifting
        this.noise(t, 0.05, 'bandpass', 1800, 3, 0.3 * level, 0.001);
        this.noise(t + 0.08, 0.5, 'bandpass', 380, 2, 0.16 * level, 0.05);
        this.noise(t + 0.62, 0.08, 'lowpass', 600, 1, 0.3 * level, 0.002);
        break;
      case 'ride': // inside a moving train: a low roar under everything
        this.noise(t, 7.6, 'lowpass', 190, 0.8, 0.5 * level, 1.2);
        this.noise(t, 7.4, 'bandpass', 620, 0.7, 0.05 * level, 1.5);
        break;
      case 'clack': // wheels over a rail joint
        for (const d of [0, 0.13]) { this.noise(t + d, 0.09, 'lowpass', 320, 1.4, 0.3 * level, 0.002); this.tone(t + d, 0.08, 'sine', 74, 0.16 * level, 48); }
        break;
      case 'train': // pulling in: the roar opens out, the brakes sing, it settles
        this.noise(t, 5.6, 'lowpass', 260, 0.8, 0.6 * level, 0.5);
        this.noise(t + 1.6, 3.7, 'bandpass', 2700, 14, 0.12 * level, 1.4);
        this.noise(t + 2.1, 3.1, 'bandpass', 3550, 18, 0.07 * level, 1.2);
        this.tone(t + 5.4, 0.35, 'sine', 70, 0.25 * level, 40);
        this.sweep(t + 5.6, 0.7, 5200, 1500, 0.1 * level);
        break;
      case 'depart': // pulling away: the brakes let go, the motors wind up, the roar sinks into the tunnel
        this.sweep(t, 0.5, 4200, 1800, 0.08 * level);
        this.noise(t + 0.3, 6.6, 'lowpass', 240, 0.8, 0.5 * level, 2.6);
        this.tone(t + 0.4, 4.6, 'triangle', 90, 0.05 * level, 420);
        break;
      case 'doors': // air, the leaves sliding, a thud
        this.noise(t, 0.35, 'highpass', 3000, 0.8, 0.14 * level, 0.01);
        this.noise(t + 0.1, 0.95, 'bandpass', 480, 1.6, 0.14 * level, 0.1);
        this.noise(t + 1.02, 0.12, 'lowpass', 420, 1, 0.35 * level, 0.002);
        break;
      case 'travel':
        this.sweep(t, 0.7, 1800, 200, 0.12 * level);
        break;
      case 'page': // paper
        for (let i = 0; i < 4; i++) this.noise(t + i * 0.04 + Math.random() * 0.03, 0.07, 'bandpass', 2400 + Math.random() * 3000, 0.8, 0.07 * level, 0.01);
        break;
      case 'windup': // an enemy gathering itself: a rising whine
        this.tone(t, 0.45, 'sawtooth', 180, 0.03 * level, 520);
        break;
      case 'purr': // breath after breath of quick soft beats, in and out
        for (let i = 0; i < 84; i++) {
          const at = i / 24, breath = 0.45 + 0.55 * Math.abs(Math.sin(at * Math.PI / 1.2));
          this.noise(t + at, 0.035, 'lowpass', at % 2.4 < 1.2 ? 240 : 190, 2, 0.3 * breath * level, 0.008);
        }
        break;
      case 'pant': // quick breaths
        for (let i = 0; i < 12; i++) this.noise(t + i * 0.24, 0.14, 'bandpass', i % 2 ? 1100 : 1500, 1, 0.05 * level, 0.04);
        break;
      case 'march': // a block of men in step: a dull stamp, not quite one sound
        this.tone(t, 0.16, 'sine', 82, 0.3 * level, 40);
        for (let i = 0; i < 5; i++) this.noise(t + Math.random() * 0.035, 0.07, 'lowpass', 320 + Math.random() * 380, 1, 0.13 * level, 0.002);
        this.noise(t + 0.02, 0.05, 'bandpass', 2400, 1, 0.02 * level, 0.002);
        break;
      case 'step': // a footstep on wet stone
        this.noise(t, 0.05, 'lowpass', 600 + Math.random() * 300, 1, 0.1 * level, 0.002);
        this.noise(t + 0.01, 0.04, 'bandpass', 3000, 1, 0.025 * level, 0.002);
        break;
    }
  }

  /** a lamp's own note (the four lamps by the lift) */
  note(freq: number, level = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    this.tone(this.ctx.currentTime, 0.28, 'sine', freq, 0.09 * level);
  }

  private env(t: number, dur: number, peak: number, attack: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
    g.connect(this.sfxBus);
    return g;
  }

  private noise(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number, attack: number) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(this.env(t, dur, peak, attack));
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }

  private tone(t: number, dur: number, type: OscillatorType, freq: number, peak: number, glideTo?: number) {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    o.connect(this.env(t, dur, peak, 0.005));
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** a vibraphone-ish note: sine with a faint octave and a slow shimmer */
  private bell(t: number, freq: number, dur: number, peak: number) {
    const ctx = this.ctx!;
    const out = this.env(t, dur, peak, 0.004);
    const trem = ctx.createGain();
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 5.5; depth.gain.value = 0.25;
    lfo.connect(depth).connect(trem.gain);
    trem.connect(out);
    const a = ctx.createOscillator(); a.frequency.value = freq;
    const b = ctx.createOscillator(); b.frequency.value = freq * 4;
    const bg = ctx.createGain(); bg.gain.value = 0.08;
    a.connect(trem); b.connect(bg).connect(trem);
    for (const o of [a, b, lfo]) { o.start(t); o.stop(t + dur + 0.05); }
  }

  /** a whoosh: noise through a moving band */
  private sweep(t: number, dur: number, from: number, to: number, peak: number) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 1.6;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    s.connect(f).connect(this.env(t, dur, peak, dur * 0.35));
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }
}

/** the one sound system; calls before it is attached or while muted do nothing */
export const audio = new GameAudio();
