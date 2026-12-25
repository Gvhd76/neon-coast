import { Radio, STATIONS } from './Radio.js';
import { Voices } from './Voices.js';
import { Samples } from './Samples.js';
import { VOICE, AUDIO } from '../config/tuning.js';
import { SOUND } from '../config/weapons.js';
import { rotor, squeal, drops, surf } from './Loops.js';
import { clamp } from '../core/math.js';
import { surfaceAt, LAKE_BOX } from '../world/CityLayout.js';
import { FIRES } from '../world/ForestPlaces.js';
import { t as tr } from '../core/i18n.js';

const LATENCY_KEY = 'neoncoast.sound'; // what this phone has turned out to need

// The short sounds that are kept once worked out: [seconds, versions, may vary in pitch].
const BAKED = {
  ui: [0.15, 1], door: [0.25, 1, 1], jump: [0.2, 1, 1], land: [0.15, 1, 1], thud: [0.35, 1, 1], metal: [1, 2, 1], horn: [0.45, 3, 1], alarm: [1, 1],
  explosion: [1.8, 2, 1], cash: [0.55, 1], pickup: [0.55, 1], buy: [0.45, 1], checkpoint: [0.5, 1], countdown: [0.3, 1], go: [0.6, 1],
  'mission-start': [0.8, 1], 'mission-pass': [1.7, 1], 'mission-fail': [1, 1], star: [0.45, 1], stinger: [2.4, 1], refuel: [0.75, 1], repair: [0.7, 1],
  hit: [0.25, 2, 1], 'mark-hit': [0.06, 1], 'mark-kill': [0.2, 1], 'mark-head': [0.32, 1], ricochet: [0.3, 3, 1],
  reload: [0.25, 1, 1], empty: [0.1, 1], magout: [0.25, 1, 1], magin: [0.2, 1, 1], rack: [0.3, 1, 1], bolt: [0.45, 1, 1], shell: [0.18, 1, 1], pump: [0.3, 1, 1],
  tink: [0.16, 3, 1], hulldrop: [0.12, 1, 1], magdrop: [0.17, 1, 1], swish: [0.26, 1, 1], punch: [0.22, 1, 1], bat: [0.25, 1, 1], plate: [0.4, 2, 1], hull: [0.45, 2, 1],
  howl: [3, 3, 1], growl: [1.1, 3, 1], yip: [0.4, 2, 1], bite: [0.35, 2, 1], roar: [1.9, 2, 1], squeal: [0.8, 2, 1], al: [1.7, 2, 1], whisper: [1.8, 2, 1],
  divroar: [2.6, 2, 1], divbreath: [2.4, 1, 1], stomp: [0.4, 2, 1], heart: [0.42, 1], owl: [1.5, 2, 1], twig: [0.25, 3, 1], eat: [0.75, 3, 1],
  'step-hard': [0.12, 4, 1], 'step-sand': [0.16, 3, 1], 'step-grass': [0.16, 3, 1], 'door-open': [0.25, 1, 1], 'step-wood': [0.16, 3, 1],
};
// The guns (see SOUND): from close by, and what is left of the shot from far away.
for (const [id, S] of Object.entries(SOUND)) {
  if (!S.crack) continue;
  const parts = Math.max(0, ...S.parts.map((p) => p[0] + 0.1));
  BAKED[id] = [Math.max(S.tail[1] * 1.3 + 0.1, S.crack[1] * 2 + 0.05, S.body[2] * 2 + 0.05, parts), S.tail[1] > 0.6 ? 2 : 3, 1];
  BAKED[`${id}-far`] = [Math.max(S.tail[1] * 2 + 0.12, S.crack[1] * 4 + 0.25), 2, 1];
}

const STEPS = { grass: 'grass', dirt: 'grass', sand: 'sand', water: 'sand', wood: 'wood' }; // what one walks on
const FAR = { howl: 170, roar: 120, divroar: 150, al: 100, owl: 90, squeal: 80, divbreath: 60 }; // how far some are heard
const WRITTEN = new Map(); // the loops of Loops.js, once written

function write(make, rate) {
  let w = WRITTEN.get(make);
  if (w?.rate !== rate) WRITTEN.set(make, (w = { rate, d: make(rate) }));
  return w.d;
}

/** Straight up to 0.7, then bent towards (never over) full level. Input range: twice full level. */
function softClip() {
  const n = 1025;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 2;
    const a = Math.abs(x);
    c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
  }
  return c;
}

/**
 * All game sound, synthesised with the Web Audio API (only the voices are
 * recordings, see Voices.js, and what no recipe gets right, see Samples.js):
 * engine (follows rpm, throttle and gear), tyre screech, horn, police siren, footsteps,
 * surf, rain and passing cars, impacts, explosions, UI and mission jingles, plus the radio.
 *
 * A phone has little time to spare for sound: when it comes too late there is a crackle or a gap. So
 * the short sounds and the songs of the radio are worked out beforehand (`render`) and only played
 * back, loops that are silent are taken off the graph, and the loudest moments are rounded off
 * instead of clipped. Should the sound still come too late, `measure` starts it again with more in
 * hand. And no loud bed of noise lies under the town: on the speaker of a phone that sounds like a fault.
 */
export class AudioSystem {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this.stationIndex = 0; // 0..STATIONS.length (last = off)
    this.listener = { x: 0, z: 0, yaw: 0 };
    this.paused = false;
    this.birdTimer = 2;
    this.ready = false;
    this.loops = []; // everything that sounds on and on; silent ones are unplugged
    this.aims = new Map(); // where each level or pitch is heading (see aim)
    this.baked = new Map(); // short sounds, ready to play
    this.shots = new Set(); // those playing now
    this.voices = new Voices(this);
    this.samples = new Samples(this);
    this.late = { n: 0, last: 0, t: 0, wall: 0, at: 0, all: 0 }; // sound that came too late (see measure)
    try {
      this.latency = clamp(Number(localStorage.getItem(LATENCY_KEY)) || AUDIO.latency[0], AUDIO.latency[0], AUDIO.latency[AUDIO.latency.length - 1]);
    } catch (_) {
      this.latency = AUDIO.latency[0];
    }
    game.bus.on('settings', ({ key }) => {
      if (key === 'musicVolume' || key === 'sfxVolume' || key === 'voiceVolume' || key === 'ambienceVolume') this.applyVolumes();
    });
  }

  /** Must be called from a user gesture (Play button). */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        // (A bigger buffer than for 'interactive': a few hundredths of a second later, but no gaps.)
        this.ctx = new AC({ latencyHint: this.latency });
        this.build();
        this.keepAlive();
      }
      this.wake();
    } catch (_) {
      this.ctx = null;
    }
  }

  /**
   * A call, another app, headphones or a locked screen stop the sound of a page, and it does not come
   * back by itself: it is started again as soon as the system allows, at the latest with the next touch.
   */
  keepAlive() {
    this.ctx.onstatechange = () => setTimeout(() => this.wake(), 60);
    if (this.watched) return;
    this.watched = true;
    const wake = () => this.wake();
    for (const e of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(e, wake, { capture: true, passive: true });
    for (const e of ['focus', 'pageshow']) window.addEventListener(e, wake);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.ctx?.suspend().catch(() => {});
      else this.wake();
    });
  }

  wake() {
    const c = this.ctx;
    if (!c || document.visibilityState === 'hidden') return;
    if (c.state === 'closed') {
      this.ctx = null;
      this.ready = false;
      this.unlock();
    } else if (c.state !== 'running') c.resume().catch(() => {});
  }

  /** Every frame: has the sound stopped although it should be running? */
  watch(dt) {
    const c = this.ctx;
    const moved = c.currentTime !== this.clock;
    this.clock = c.currentTime;
    this.stuckT = moved ? 0 : (this.stuckT || 0) + dt;
    if (this.stuckT < AUDIO.stuck) return;
    this.stuckT = 0;
    if (c.state !== 'running') this.wake();
    else c.suspend().then(() => this.wake()).catch(() => {});
  }

  /**
   * Listens whether this phone keeps up: the browser counts the gaps itself, or else the clock of the
   * sound falls behind the real one. Twice within a short time, and a bigger buffer is taken for good.
   */
  measure(dt) {
    const L = this.late;
    const c = this.ctx;
    L.t += dt;
    if (L.t < 2) return;
    const now = performance.now() / 1000;
    const wall = now - L.wall;
    const heard = c.currentTime - L.at;
    const total = c.playbackStats?.underrunEvents;
    let gaps = 0;
    if (total !== undefined) gaps = total - L.last;
    else if (wall < 4 && wall - heard > 0.15) gaps = 1;
    // (Right after the start the browser is still finding its feet.)
    if (!L.wall || L.wall < (this.since || 0) + 4) gaps = 0;
    Object.assign(L, { t: 0, last: total ?? 0, wall: now, at: c.currentTime });
    L.all += gaps;
    L.n = Math.max(0, L.n + (gaps ? Math.min(gaps, 3) : -0.1));
    if (L.n < 2 || this.voices.live.size) return;
    const more = AUDIO.latency.find((x) => x > this.latency + 0.001);
    L.n = 0;
    if (more) this.restart(more);
  }

  /** Starts the sound anew with a buffer of `latency` seconds. */
  restart(latency) {
    this.latency = latency;
    try {
      localStorage.setItem(LATENCY_KEY, String(latency));
    } catch (_) {
      // (then it is found out again next time)
    }
    const old = this.ctx;
    old.onstatechange = null;
    this.radio?.stop();
    this.ready = false;
    this.ctx = null;
    old.close().catch(() => {});
    this.unlock();
    if (this.paused) this.setPaused(true);
  }

  /** How the sound is doing, for the test menu. */
  report() {
    const c = this.ctx;
    if (!c) return '-';
    const ms = (x) => Math.round((x || 0) * 1000);
    return `${c.state} · ${c.sampleRate} Hz · ${ms(c.baseLatency)}+${ms(c.outputLatency)} ms · gaps ${this.late.all} · loops ${this.loops.filter((l) => l.on).length} · shots ${this.shots.size}`;
  }

  build() {
    const ctx = this.ctx;
    this.since = performance.now() / 1000;
    Object.assign(this.late, { n: 0, last: 0, t: 0, wall: 0, at: 0 });
    this.loops = [];
    this.aims.clear();
    this.baked.clear();
    this.shots.clear();
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    // (Only for what is really loud. Set lower, it lifts and drops everything else with every shot.)
    comp.threshold.value = -7;
    comp.knee.value = 6;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.3;
    // What the compressor lets through is rounded off, so a gunfight never clips.
    const half = ctx.createGain();
    half.gain.value = 0.5;
    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    this.master.connect(comp).connect(half).connect(clip).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    this.airBus = ctx.createGain(); // the surroundings: surf, rain, birds, distant horns
    this.airBus.connect(this.sfx);
    this.voiceBus = ctx.createGain(); // (not turned down with the rest while a mission is explained)
    this.voiceBus.connect(comp);
    // Noise buffers.
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // (Brown noise wanders: its end is blended into its beginning, or the loop would tick.)
    const blen = ctx.sampleRate * 4;
    const mix = Math.floor(ctx.sampleRate * 0.25);
    this.brown = ctx.createBuffer(1, blen, ctx.sampleRate);
    const b = this.brown.getChannelData(0);
    const extra = new Float32Array(mix);
    let last = 0;
    for (let i = -4000; i < blen + mix; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      if (i >= blen) extra[i - blen] = last * 3.5;
      else if (i >= 0) b[i] = last * 3.5;
    }
    for (let i = 0; i < mix; i++) {
      const k = i / mix;
      b[i] = b[i] * Math.sqrt(k) + extra[i] * Math.sqrt(1 - k);
    }
    this.buildEngine();
    this.buildLoops();
    this.radio = new Radio(this);
    this.radio.setStation(Math.min(this.stationIndex, STATIONS.length - 1));
    this.applyVolumes();
    // (One after another while the game is starting, so that none has to be written in the middle of it.)
    [surf, drops, rotor, squeal].forEach((make, i) => setTimeout(() => write(make, ctx.sampleRate), 300 + i * 150));
    this.samples.unpack();
    this.ready = true;
  }

  // ------------------------------------------------------------------ keeping it light
  /** Sends a level or pitch towards `v`, but only when that is really somewhere else. */
  aim(param, v, tc, step = 0.02) {
    const last = this.aims.get(param);
    if (v === last) return;
    if (last !== undefined && v !== 0 && Math.abs(v - last) < step * Math.max(Math.abs(v), Math.abs(last))) return;
    this.aims.set(param, v);
    param.setTargetAtTime(v, this.ctx.currentTime, tc);
  }

  /** Registers something that sounds all the time: its loudness and the last node before the bus. */
  loop(vol, out, bus = this.sfx) {
    const l = { vol, out, bus, on: false, off: 0 };
    this.loops.push(l);
    return l;
  }

  /** Loudness of a loop. After it has faded out it is unplugged, and costs nothing any more. */
  level(l, v, tc) {
    if (v > 0) {
      if (!l.on) {
        l.on = true;
        l.out.connect(l.bus);
      }
      l.off = 0;
    } else if (!l.on) return;
    this.aim(l.vol, v, tc);
    l.tc = tc;
  }

  unplug(dt) {
    for (const l of this.loops) {
      if (!l.on || this.aims.get(l.vol) !== 0) continue;
      l.off += dt;
      if (l.off < (l.tc || 0.1) * 7 + 0.1) continue;
      l.on = false;
      l.vol.cancelScheduledValues?.(0);
      l.vol.value = 0;
      l.out.disconnect(l.bus);
    }
  }

  /**
   * Works out `seconds` of sound in the background. `make(synth, ctx)` gets a copy of this system that
   * plays into a buffer, starting at time 0. Returns { start } → a promise of the buffer, or null.
   */
  offline(seconds) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OC) return null;
    const rate = this.ctx.sampleRate;
    const ctx = new OC(1, Math.ceil(seconds * rate), rate);
    const synth = Object.create(this, { ctx: { value: ctx }, radio: { value: null, writable: true } });
    const start = () =>
      new Promise((ok, no) => {
        ctx.oncomplete = (e) => ok(e.renderedBuffer);
        ctx.startRendering()?.then?.(ok, no);
      });
    return { ctx, synth, start };
  }

  /** Has one (more) version of a short sound made for the next time it is needed. */
  bake(name, had) {
    const [len] = BAKED[name];
    had.busy = true;
    try {
      const job = this.offline(len);
      if (!job) return;
      job.synth.synth(name, job.ctx.destination, 0);
      job.start().then(
        (buf) => {
          had.push(buf);
          had.busy = false;
        },
        () => {},
      );
    } catch (_) {
      // (stays busy: the sound is made live every time)
    }
  }

  /** Plays a ready-made sound through `out` (from `spatial`). */
  shot(buf, out, rate, late = 0) {
    while (this.shots.size >= AUDIO.maxShots) {
      const old = this.shots.values().next().value;
      this.shots.delete(old);
      old.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
      old.src.stop(this.ctx.currentTime + 0.05);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(out);
    const s = { src, out };
    this.shots.add(s);
    src.onended = () => {
      this.shots.delete(s);
      out.disconnect();
      out.pan?.disconnect();
    };
    src.start(late ? this.ctx.currentTime + late : 0);
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.game.settings;
    const t = this.ctx.currentTime;
    const [music, sfx] = this.ducked ? VOICE.duck : [1, 1];
    this.sfx.gain.setTargetAtTime(s.get('sfxVolume') * sfx, t, 0.08);
    this.musicBus.gain.setTargetAtTime(s.get('musicVolume') * 0.9 * music, t, 0.08);
    this.voiceBus.gain.setTargetAtTime(s.get('voiceVolume'), t, 0.05);
    this.airBus.gain.setTargetAtTime(s.get('ambienceVolume'), t, 0.08);
  }

  /** While somebody of the story speaks, the radio and the street step back. */
  duck(on) {
    this.ducked = on;
    this.applyVolumes();
  }

  setPaused(p) {
    this.paused = p;
    if (!this.ctx) return;
    this.voices.pause(p);
    this.master.gain.setTargetAtTime(p ? 0.35 : 1, this.ctx.currentTime, 0.1);
  }

  // ------------------------------------------------------------------ continuous voices
  loopNoise(buffer, filterType, freq, q = 1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    // (Working out a filter anew for every single sample is the costliest thing here: once per block will do.)
    f.frequency.automationRate = g.gain.automationRate = 'k-rate';
    src.connect(f).connect(g);
    src.start(0, Math.random() * 1.5);
    return { src, f, g };
  }

  /** A loop from Loops.js; written when it is first heard. */
  written(make, freq, bus) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = 0;
    f.frequency.automationRate = g.gain.automationRate = 'k-rate';
    f.connect(g);
    const o = { f, g, src: null };
    o.start = () => {
      if (o.src) return;
      const d = write(make, ctx.sampleRate);
      const buf = ctx.createBuffer(1, d.length, ctx.sampleRate);
      buf.getChannelData(0).set(d);
      o.src = ctx.createBufferSource();
      o.src.buffer = buf;
      o.src.loop = true;
      o.src.connect(f);
      o.src.start();
    };
    o.loop = this.loop(g.gain, g, bus);
    return o;
  }

  /** Loudness of a written loop. */
  hear(o, v, tc) {
    if (v > 0) o.start();
    this.level(o.loop, v, tc);
  }

  buildEngine() {
    const ctx = this.ctx;
    const e = {};
    e.out = ctx.createGain();
    e.out.gain.value = 0;
    e.filter = ctx.createBiquadFilter();
    e.filter.type = 'lowpass';
    e.filter.Q.value = 2.5;
    e.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    e.shaper.curve = curve;
    // One wave per crankshaft cycle (two turns): the firing order is strongest, the orders between
    // cylinders give each engine its unevenness. Rebuilt for 4, 6 and 8 cylinders.
    e.waves = {};
    for (const cyl of [1, 2, 3, 4, 6, 8]) {
      const n = 40;
      const re = new Float32Array(n);
      const im = new Float32Array(n);
      for (let k = 1; k < n; k++) {
        const firing = k % cyl === 0;
        const half = cyl === 8 ? k % 4 === 0 : k % (cyl / 2) === 0; // a V8's lope
        const amp = cyl === 1 ? (k === 1 ? 0.55 : 1) : firing ? 1 : half ? (cyl === 8 ? 0.55 : 0.28) : 0.07;
        im[k] = (amp / Math.pow(k / cyl + 0.35, 1.05)) * (k % 2 ? 1 : -1);
        re[k] = im[k] * 0.4 * Math.sin(k * 2.3);
      }
      e.waves[cyl] = ctx.createPeriodicWave(re, im);
    }
    e.cyl = 0;
    e.osc = [];
    const gains = [0.8, 0.1]; // (the second only thickens it: any louder and the two beat against each other)
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = gains[i];
      o.connect(g).connect(e.shaper);
      o.start();
      e.osc.push(o);
    }
    for (const a of [e.filter.frequency, ...e.osc.map((o) => o.frequency)]) a.automationRate = 'k-rate';
    e.shaper.connect(e.filter).connect(e.out);
    e.loop = this.loop(e.out.gain, e.out);
    // Intake / exhaust noise layer.
    e.rumble = this.loopNoise(this.brown, 'lowpass', 220, 1);
    e.rumbleLoop = this.loop(e.rumble.g.gain, e.rumble.g);
    e.popT = 0;
    this.engine = e;
    // The road under the tyres and, when really fast, the wind.
    this.roll = this.loopNoise(this.brown, 'lowpass', 220, 0.6);
    this.roll.loop = this.loop(this.roll.g.gain, this.roll.g);
    this.wind = this.loopNoise(this.brown, 'bandpass', 500, 0.5);
    this.wind.loop = this.loop(this.wind.g.gain, this.wind.g);
    // Tyre screech.
    this.screech = this.written(squeal, 2600);
    // Horn (player): two detuned squares.
    this.horn = { g: ctx.createGain() };
    this.horn.g.gain.value = 0;
    const hf = ctx.createBiquadFilter();
    hf.type = 'lowpass';
    hf.frequency.value = 1800;
    for (const f of [370, 466]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.connect(hf);
      o.start();
    }
    hf.connect(this.horn.g);
    this.horn.loop = this.loop(this.horn.g.gain, this.horn.g);
    // Siren.
    const so = ctx.createOscillator();
    so.type = 'sawtooth';
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.32;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 320;
    lfo.connect(lfoG).connect(so.frequency);
    so.frequency.value = 980;
    const sf = ctx.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 2400;
    const sg = ctx.createGain();
    sg.gain.value = 0;
    this.sirenPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    so.connect(sf).connect(sg);
    if (this.sirenPan) sg.connect(this.sirenPan);
    so.start();
    lfo.start();
    this.siren = { g: sg, lfo, loop: this.loop(sg.gain, this.sirenPan || sg) };
  }

  buildLoops() {
    // The town far away, so low and soft that it is hardly noticed. It is there because complete silence
    // between two steps is worse: a phone switches its speaker off and on again, and that is heard.
    this.hush = this.loopNoise(this.brown, 'lowpass', 240, 0.5);
    this.hush.loop = this.loop(this.hush.g.gain, this.hush.g);
    this.waves = this.written(surf, 1400, this.airBus);
    this.rain = this.written(drops, 5200, this.airBus);
    this.heliLoop = this.written(rotor, 900);
    // The car that passes nearest: its engine, from the side it is on.
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.setPeriodicWave(this.engine.waves[4]);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0;
    o.frequency.automationRate = f.frequency.automationRate = g.gain.automationRate = 'k-rate';
    const pan = ctx.createStereoPanner?.() || null;
    o.connect(f).connect(g);
    if (pan) g.connect(pan);
    o.start();
    this.passer = { o, g, pan, who: null, loop: this.loop(g.gain, pan || g, this.airBus) };
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.ctx) return;
    this.watch(dt);
    if (this.ctx.state !== 'running') return;
    this.measure(dt);
    if (this.ctx?.state !== 'running') return;
    this.unplug(dt);
    const g = this.game;
    const t = this.ctx.currentTime;
    const p = g.player;
    this.listener.x = p.x;
    this.listener.z = p.z;
    this.listener.yaw = g.camRig.yaw;
    const v = p.state === 'drive' ? p.vehicle : null;
    const playing = g.state === 'playing';
    // Rain, muffled inside a car.
    const rain = g.weather?.rain || 0;
    const indoors = !!g.home?.on;
    const roofed = indoors || (v && !v.bike);
    this.hear(this.rain, rain > 0.02 ? rain * (roofed ? 0.3 : 0.4) : 0, 0.5);
    if (rain > 0.02) this.aim(this.rain.f.frequency, roofed ? 900 : 5200, 0.3);
    const e = this.engine;
    // Engine of the player's car.
    if (v && playing) {
      const eng = v.spec.engine;
      const rpm = Math.max(v.rpm, 1);
      const cyl = e.waves[eng.cyl] ? eng.cyl : eng.cyl > 6 ? 8 : 4;
      if (e.cyl !== cyl) {
        e.cyl = cyl;
        for (const o of e.osc) o.setPeriodicWave(e.waves[cyl]);
      }
      // A cylinder fires every other turn, so the wave repeats at half the crank speed.
      const cycle = (rpm / 120) * (eng.tone || 1);
      this.aim(e.osc[0].frequency, cycle, 0.025, 0.004);
      this.aim(e.osc[1].frequency, cycle * 1.006, 0.025, 0.004);
      const frac = clamp((rpm - eng.idle) / (eng.redline - eng.idle), 0, 1);
      const load = Math.max(v.gas, v.throttle * 0.4);
      const inside = g.camRig.cockpitOn ? 0.55 : 1;
      this.aim(e.filter.frequency, (300 + load * 1700 + frac * 1500) * inside * (eng.bright || 1), 0.05);
      const on = v.rpm > 50 ? 1 : 0;
      this.level(e.loop, on * (0.1 + load * 0.15 + frac * 0.07) * (eng.vol || 1), 0.05);
      this.level(e.rumbleLoop, on * (0.03 + load * 0.035) * (eng.rough || 1), 0.12);
      this.aim(e.rumble.f.frequency, 110 + frac * 300, 0.1);
      // Lifting off at high revs: a few pops from the exhaust of the powerful cars.
      e.popT -= dt;
      if (e.lastLoad > 0.7 && load < 0.35 && frac > 0.55 && (eng.cyl >= 6 || eng.bright > 1.4)) e.pops = 2 + Math.floor(Math.random() * 3);
      if (load < 0.35 || e.lastLoad < load) e.lastLoad = load;
      if (e.pops > 0 && e.popT <= 0) {
        e.pops--;
        e.popT = 0.07 + Math.random() * 0.12;
        this.noiseBurst(this.spatial(undefined, undefined, 0.3), t, 0.09, 'lowpass', 500 + Math.random() * 500, 1.5, 0.8, 0.002);
      }
      // Road, wind and brakes.
      const sp = v.speed;
      const wet = g.weather?.wet || 0;
      const soft = v.surface === 'grass' || v.surface === 'sand' ? 1.6 : 1;
      this.level(this.roll.loop, clamp((sp - 3) / 45, 0, 1) * 0.07 * soft, 0.2);
      this.aim(this.roll.f.frequency, 160 + sp * 4 + wet * 120, 0.2);
      const fast = v.bike ? 14 : 26;
      this.level(this.wind.loop, clamp((sp - fast) / 40, 0, 1) * (v.bike ? 0.12 : 0.07) * inside, 0.4);
      this.aim(this.wind.f.frequency, 320 + sp * 6, 0.3);
      // The squeal needs a real slide to start, and does not break off at every bump.
      const slide = clamp(v.screech || 0, 0, 1);
      if (slide > 0.22) this.slideT = 0.18;
      else this.slideT = Math.max(0, (this.slideT || 0) - dt);
      this.hear(this.screech, this.slideT > 0 ? 0.05 + slide * 0.13 : 0, slide > 0.22 ? 0.05 : 0.12);
      if (this.screech.src) this.aim(this.screech.src.playbackRate, 0.85 + clamp(sp / 40, 0, 1) * 0.3, 0.12);
      const hornOn = v.horn && !v.police;
      this.level(this.horn.loop, hornOn ? 0.12 : 0, 0.015);
    } else {
      this.level(e.loop, 0, 0.15);
      this.level(e.rumbleLoop, 0, 0.15);
      for (const l of [this.roll.loop, this.wind.loop]) this.level(l, 0, 0.12);
      e.lastLoad = e.pops = 0;
      this.level(this.screech.loop, 0, 0.1);
      this.level(this.horn.loop, 0, 0.02);
    }
    // Siren: loudest active siren nearby (including the player's own police car).
    let best = 0;
    let bx = 0;
    let bz = 0;
    for (const o of g.vehicles.list) {
      if (!o.siren || o.wrecked) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      const k = Math.max(0, 1 - d / 150) ** 2;
      if (k > best) (best = k), (bx = o.x), (bz = o.z);
    }
    this.level(this.siren.loop, playing ? best * 0.11 : 0, 0.1);
    if (this.sirenPan && best > 0) this.aim(this.sirenPan.pan, this.panFor(bx, bz) * 0.7, 0.1);
    // Police helicopter.
    const heli = g.police?.heli;
    const hk = heli && heli.active ? Math.max(0, 1 - Math.hypot(heli.x - p.x, heli.z - p.z) / 170) ** 1.4 : 0;
    this.hear(this.heliLoop, playing ? hk * 0.26 : 0, 0.4);
    // Ambience.
    const night = g.world.night;
    const beach = clamp(1 - Math.hypot(Math.max(LAKE_BOX.x0 - p.x, 0, p.x - LAKE_BOX.x1), Math.max(LAKE_BOX.z0 - p.z, 0, p.z - LAKE_BOX.z1)) / 45, 0, 1) * 0.5;
    // In the forest the city fades away; there are more birds, and wind in the leaves.
    const wild = clamp((p.x - 525) / 60, 0, 1);
    this.level(this.hush.loop, 0.022, 0.8);
    this.hear(this.waves, beach > 0 ? beach * (playing ? 0.3 : 0.15) : 0, 0.8);
    this.pass(playing, v, dt);
    this.hearFire(playing);
    // People about: now and then somebody is heard talking.
    let voice = null;
    for (const o of g.peds?.list || []) {
      const d2 = (o.ch.x - p.x) ** 2 + (o.ch.z - p.z) ** 2;
      if (d2 > 900 || o.state === 'dead') continue;
      if (d2 < 400 && Math.random() < 0.3) voice = o.ch;
    }
    this.talkT = (this.talkT ?? 3) - dt;
    if (playing && voice && this.talkT <= 0 && !(v && !v.bike)) {
      this.talkT = VOICE.overheard[0] + Math.random() * VOICE.overheard[1];
      g.talk?.overhear(voice);
    }
    // Birds by day, crickets at night (on foot only).
    if (playing && !v && !indoors) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = (2 + Math.random() * 6) * (1 - wild * 0.65);
        if (night < 0.4) this.bird(wild);
        else this.cricket();
      }
    }
    // The city further off: a horn, a car passing a block away, a distant siren at night.
    if (playing) {
      this.lifeT = (this.lifeT ?? 4) - dt;
      if (this.lifeT <= 0 && beach < 0.8 && wild < 0.5) {
        this.lifeT = (night > 0.5 ? 14 : 8) + Math.random() * 14;
        this.cityLife(night);
      }
    }
    // Radio: plays inside vehicles (and quietly in the pause menu).
    const radioOn = this.stationIndex < STATIONS.length;
    const telly = indoors && g.home.tvOn; // (music from the small speaker of the television)
    const audible = radioOn && (v || telly || (g.state === 'paused' && p.vehicle));
    this.aim(this.radio.out.gain, audible ? (telly ? 0.35 : 0.9) : 0, 0.4);
    this.aim(this.radio.tone.frequency, g.state === 'paused' ? 900 : telly ? 3200 : 20000, 0.2);
    this.radio.update(audible, dt);
  }

  /** The nearest car that is driving past: it stays the same one until another is clearly nearer. */
  pass(playing, own, dt) {
    const P = this.passer;
    const p = this.listener;
    const near = (o) => (o.speed > 2 && !o.wrecked && o !== own ? Math.max(0, 1 - Math.hypot(o.x - p.x, o.z - p.z) / 34) ** 1.6 : 0);
    const now = playing && P.who ? near(P.who) : 0;
    if (!now) P.who = null;
    let best = now;
    let next = null;
    if (playing) {
      for (const o of this.game.vehicles.list) {
        const k = near(o);
        if (o !== P.who && k > best * 1.7 + 0.02) (best = k), (next = o);
      }
    }
    // One fades out before the next fades in.
    P.swap = next ? (P.swap || 0) + dt : 0;
    if (next && (!P.who || P.swap > 0.35)) (P.who = next), (P.swap = 0);
    const w = P.who;
    const loud = !w || P.swap > 0 ? 0 : near(w);
    this.level(P.loop, loud * (own && !own.bike ? 0.05 : 0.11), 0.12);
    if (!w) return;
    // The pitch drops as it goes by.
    const dx = w.x - p.x;
    const dz = w.z - p.z;
    const away = ((w.vx || 0) * dx + (w.vz || 0) * dz) / (Math.hypot(dx, dz) || 1);
    this.aim(P.o.frequency, (17 + w.speed * 0.9) * (1 - away / 220), 0.12, 0.01);
    if (P.pan) this.aim(P.pan.pan, this.panFor(w.x, w.z) * 0.7, 0.1);
  }

  /** The nearest fire: it crackles, louder the nearer one stands. */
  hearFire(playing) {
    const buf = this.samples.takes.get('fire')?.[0];
    if (!buf) return;
    const p = this.listener;
    let best = 0;
    let at = null;
    const look = (x, z, k) => {
      const v = k * Math.max(0, 1 - Math.hypot(x - p.x, z - p.z) / AUDIO.fireRange) ** 1.6;
      if (v > best) (best = v), (at = [x, z]);
    };
    if (playing) {
      for (const v of this.game.vehicles.list) if (v.burning) look(v.x, v.z, 1.3);
      if (this.game.world.night > 0.12) for (const f of FIRES) look(f.x, f.z, 1);
    }
    let F = this.fire;
    if (F?.ctx !== this.ctx) {
      if (!best) return;
      const ctx = this.ctx;
      F = this.fire = { ctx, src: ctx.createBufferSource(), g: ctx.createGain(), pan: ctx.createStereoPanner?.() || null };
      F.src.buffer = buf;
      F.src.loop = true;
      F.g.gain.value = 0;
      F.src.connect(F.g);
      if (F.pan) F.g.connect(F.pan);
      F.src.start();
      F.loop = this.loop(F.g.gain, F.pan || F.g);
    }
    this.level(F.loop, best * AUDIO.fire, 0.3);
    if (at && F.pan) this.aim(F.pan.pan, this.panFor(...at) * 0.6, 0.15);
  }

  /** One faint sound from somewhere else in town. */
  cityLife(night) {
    const a = Math.random() * Math.PI * 2;
    const d = 45 + Math.random() * 20;
    const out = this.spatial(this.listener.x + Math.sin(a) * d, this.listener.z + Math.cos(a) * d, 0.8, 100, this.airBus);
    if (!out) return;
    const t = this.ctx.currentTime;
    const k = Math.random();
    if (k < 0.7 || night <= 0.5) {
      // Impatient drivers: a tap, two or three quick ones, or one long lean on the horn.
      const f = 330 + Math.random() * 120;
      const rec = this.samples.pick('horn');
      if (rec) return this.shot(rec, out, 0.8 + Math.random() * 0.5);
      const n = 1 + Math.floor(Math.random() * 3);
      const len = n === 1 && Math.random() < 0.4 ? 0.9 : 0.12 + Math.random() * 0.12;
      for (let i = 0; i < n; i++) for (const m of [1, 1.26]) this.tone(out, t + i * (len + 0.09), f * m, len, 'triangle', 0.16, 0.015);
    } else {
      for (let i = 0; i < 4; i++) this.tone(out, t + i * 0.7, i % 2 ? 620 : 820, 0.68, 'sine', 0.05, 0.12, i % 2 ? 820 : 620);
    }
  }

  panFor(x, z) {
    const dx = x - this.listener.x;
    const dz = z - this.listener.z;
    const yaw = this.listener.yaw;
    // Camera right vector is (-cos yaw, sin yaw).
    const right = dx * -Math.cos(yaw) + dz * Math.sin(yaw);
    const d = Math.hypot(dx, dz) || 1;
    return clamp(right / d, -1, 1);
  }

  /** Output node for a positioned one-shot (gain by distance, stereo pan). */
  spatial(x, z, vol, maxDist = 80, bus = this.sfx) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    let k = 1;
    if (x !== undefined && z !== undefined) {
      const d = Math.hypot(x - this.listener.x, z - this.listener.z);
      k = Math.max(0, 1 - d / maxDist) ** 1.5;
      if (k <= 0.001) return null;
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = this.panFor(x, z) * 0.6;
        g.connect(pan).connect(bus);
        g.pan = pan;
      } else g.connect(bus);
    } else g.connect(bus);
    g.gain.value = vol * k;
    return g;
  }

  noiseBurst(out, t, dur, type, freq, q = 1, vol = 1, attack = 0.002) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5, dur + 0.05);
    return f;
  }

  /** Short vocal-like shout: a gliding sawtooth through three formant filters. */
  yelp(out, t) {
    const ctx = this.ctx;
    const f0 = 230 + Math.random() * 200;
    const len = 0.35 + Math.random() * 0.25;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (1.35 + Math.random() * 0.3), t + 0.1);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + len);
    const vib = ctx.createOscillator();
    vib.frequency.value = 6 + Math.random() * 3;
    const vg = ctx.createGain();
    vg.gain.value = f0 * 0.03;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const vowel = Math.random() < 0.5 ? [800, 1300, 2600] : [650, 1800, 2700];
    vowel.forEach((ff, i) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = ff * (0.9 + Math.random() * 0.2);
      bp.Q.value = 7 + i * 2;
      const bg = ctx.createGain();
      bg.gain.value = [1.4, 0.8, 0.35][i];
      o.connect(bp).connect(bg).connect(g);
    });
    g.connect(out);
    o.start(t);
    vib.start(t);
    o.stop(t + len + 0.05);
    vib.stop(t + len + 0.05);
  }

  /**
   * The throat of an animal: a rough tone whose pitch follows `curve` ([seconds, Hz], ...) through a
   * few resonances `form` ([Hz, sharpness, level], ...), hoarse by `rasp` (0..1), `shake` Hz of flutter.
   */
  throat(out, t, { curve, form, vol = 0.5, rasp = 0.3, shake = 0, type = 'sawtooth', attack = 0.05 }) {
    const ctx = this.ctx;
    const end = curve[curve.length - 1][0];
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + end * 0.62);
    g.gain.exponentialRampToValueAtTime(0.0001, t + end);
    g.connect(out);
    const src = ctx.createGain();
    for (const k of [1, 1.012]) {
      const o = ctx.createOscillator();
      o.type = type;
      curve.forEach(([at, f], i) => (i ? o.frequency.exponentialRampToValueAtTime(f * k, t + at) : o.frequency.setValueAtTime(f * k, t)));
      o.connect(src);
      o.start(t);
      o.stop(t + end + 0.05);
    }
    if (shake) {
      // The flutter of a growl: loud and soft many times a second.
      const lfo = ctx.createOscillator();
      const d = ctx.createGain();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(shake * 1.15, t);
      lfo.frequency.linearRampToValueAtTime(shake * 0.85, t + end);
      src.gain.value = 0.6;
      d.gain.value = 0.5;
      lfo.connect(d).connect(src.gain);
      lfo.start(t);
      lfo.stop(t + end + 0.05);
    }
    if (rasp) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      const ng = ctx.createGain();
      ng.gain.value = rasp * 1.6;
      n.connect(ng).connect(src);
      n.start(t, Math.random());
      n.stop(t + end + 0.05);
    }
    for (const [f, q, v] of form) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * (0.95 + Math.random() * 0.1);
      bp.Q.value = q;
      const bg = ctx.createGain();
      bg.gain.value = v;
      src.connect(bp).connect(bg).connect(g);
    }
  }

  tone(out, t, freq, dur, type = 'sine', vol = 0.3, attack = 0.005, freqEnd = null) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /**
   * Thunder after a lightning strike: a sharp crack when it is close, then a long rolling rumble
   * of low swells (`delay` seconds from now; `loud` 0..1).
   */
  thunder(delay, loud = 1, close = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const r = Math.random;
    const t = this.ctx.currentTime + delay;
    const out = this.spatial(undefined, undefined, Math.min(1, loud) * 0.85);
    if (close) {
      this.noiseBurst(out, t, 0.3, 'highpass', 1600, 0.7, 0.45, 0.003);
      this.noiseBurst(out, t, 0.7, 'bandpass', 520, 0.8, 0.75, 0.004);
    }
    let tt = t + (close ? 0.06 : 0);
    const n = 4 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      this.noiseBurst(out, tt, 1.3 + r() * 1.7, 'lowpass', 130 + r() * 170, 0.9, (0.5 + r() * 0.5) * (1 - i / (n + 1)), 0.1 + r() * 0.25);
      tt += 0.3 + r() * 0.7;
    }
    this.tone(out, t, 46, 3.2 + r(), 'sine', 0.3, 0.25, 30);
  }

  // ------------------------------------------------------------------ one-shots
  play(name, x, z, vol = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (SOUND[name]?.crack) return this.gunshot(name, x, z, vol);
    const far = name === 'explosion' ? 220 : name === 'horn' || name === 'alarm' ? 90 : name === 'hull' ? 130 : FAR[name] || name === 'tink' || name === 'hulldrop' || name === 'magdrop' ? 22 : 60;
    this.sound(name, this.spatial(x, z, vol, far));
  }

  /**
   * A gun going off. The further away, the later, the duller and the more echo: the sharp crack
   * fades into the far version, made of the thump and what the houses throw back.
   */
  gunshot(id, x, z, vol) {
    const { far, dull, speed } = SOUND;
    const d = x === undefined ? 0 : Math.hypot(x - this.listener.x, z - this.listener.z);
    const { carry } = SOUND[id];
    const u = clamp((d - dull / 2) / (far - dull / 2), 0, 1);
    const late = d / speed;
    const rate = 1 - 0.1 * clamp(d / carry, 0, 1);
    if (u < 1) this.sound(id, this.spatial(x, z, vol * Math.cos((u * Math.PI) / 2), carry), late, rate);
    if (u > 0) this.sound(`${id}-far`, this.spatial(x, z, vol * Math.sin((u * Math.PI) / 2), carry), late, rate);
  }

  // (A phone's speaker gives nothing below some 300 Hz: every thump has its share above that.)
  gunNear({ crack, air, body, tail, parts }, out, t) {
    this.noiseBurst(out, t, crack[1] * 2, 'bandpass', crack[0], 0.7, crack[2], 0.001);
    this.noiseBurst(out, t, air[1], 'highpass', air[0], 0.7, air[2], 0.001);
    this.noiseBurst(out, t, body[2] * 2, 'lowpass', body[0] * 5, 0.8, body[3] * 0.8, 0.002);
    this.tone(out, t, body[0], body[2], 'sine', body[3] * 0.6, 0.001, body[1]);
    this.tone(out, t, body[0] * 3.4, body[2] * 0.8, 'triangle', body[3] * 0.5, 0.001, body[1] * 3);
    this.noiseBurst(out, t + 0.03, tail[1] * 1.3, 'bandpass', tail[0], 0.5, tail[2] * 1.8, 0.02);
    for (const [at, f, v] of parts) this.noiseBurst(out, t + at, 0.06, 'bandpass', f, 2.2, v * 1.4);
  }

  gunFar({ crack, body, tail }, out, t) {
    this.noiseBurst(out, t, crack[1] * 4, 'lowpass', 260 + crack[0] * 0.3, 0.6, crack[2] * 0.8, 0.008);
    this.tone(out, t, body[0] * 0.9, body[2] * 1.4, 'sine', body[3] * 0.4, 0.006, body[1] * 0.9);
    this.noiseBurst(out, t + 0.05, tail[1] * 2, 'bandpass', 180 + tail[0] * 0.45, 0.5, tail[2] * 3.4, 0.06);
    // (Thrown back by the houses.)
    this.noiseBurst(out, t + 0.17, crack[1] * 3, 'lowpass', 220 + crack[0] * 0.2, 0.6, crack[2] * 0.28, 0.015);
  }

  /** Plays a short sound through `out` (from `spatial`): the version made beforehand, if there is one. */
  sound(name, out, late = 0, rate = 1) {
    if (!out) return;
    const rec = this.samples.pick(name);
    if (rec) return this.shot(rec, out, (0.95 + Math.random() * 0.1) * rate, late);
    const b = BAKED[name];
    if (b) {
      let had = this.baked.get(name);
      if (!had) this.baked.set(name, (had = []));
      if (had.length < b[1] && !had.busy) this.bake(name, had);
      if (had.length) return this.shot(had[Math.floor(Math.random() * had.length)], out, (b[2] ? 0.96 + Math.random() * 0.08 : 1) * rate, late);
    }
    this.synth(name, out, this.ctx.currentTime + late);
  }

  /** The recipes of the short sounds. */
  synth(name, out, t) {
    const id = name.replace('-far', '');
    if (SOUND[id]?.crack) return id === name ? this.gunNear(SOUND[id], out, t) : this.gunFar(SOUND[id], out, t);
    switch (name) {
      case 'ui':
        this.tone(out, t, 880, 0.06, 'sine', 0.12);
        break;
      case 'door':
      case 'door-open':
        this.noiseBurst(out, t, 0.12, 'lowpass', 700, 1, 0.5);
        this.tone(out, t, 95, 0.14, 'sine', 0.35);
        break;
      case 'jump':
        this.noiseBurst(out, t, 0.12, 'bandpass', 900, 1, 0.12, 0.03);
        break;
      case 'land':
        this.noiseBurst(out, t, 0.08, 'lowpass', 500, 1, 0.25);
        break;
      case 'thud':
        this.tone(out, t, 70, 0.25, 'sine', 0.5, 0.003, 40);
        this.noiseBurst(out, t, 0.15, 'lowpass', 600, 1, 0.3);
        break;
      case 'metal':
        for (const [f, v] of [[520, 0.12], [1310, 0.08], [2230, 0.05], [3170, 0.03]]) this.tone(out, t, f, 0.6 + Math.random() * 0.3, 'sine', v, 0.002);
        this.noiseBurst(out, t, 0.08, 'highpass', 2000, 1, 0.2);
        break;
      case 'horn': {
        const base = 300 + Math.random() * 160;
        this.tone(out, t, base, 0.35, 'square', 0.05, 0.01);
        this.tone(out, t, base * 1.26, 0.35, 'square', 0.04, 0.01);
        break;
      }
      case 'alarm':
        this.tone(out, t, 1180, 0.42, 'square', 0.09);
        this.tone(out, t + 0.5, 880, 0.42, 'square', 0.09);
        break;
      case 'explosion':
        this.noiseBurst(out, t, 1.6, 'lowpass', 1800, 0.7, 1, 0.003).frequency.exponentialRampToValueAtTime(120, t + 1.4);
        this.tone(out, t, 70, 1.2, 'sine', 0.9, 0.003, 28);
        break;
      case 'cash':
      case 'pickup':
        [0, 4, 7, 12].forEach((n, i) => this.tone(out, t + i * 0.06, 880 * Math.pow(2, n / 12), 0.25, 'triangle', 0.13));
        break;
      case 'buy':
        [0, 7].forEach((n, i) => this.tone(out, t + i * 0.08, 660 * Math.pow(2, n / 12), 0.25, 'triangle', 0.14));
        break;
      case 'checkpoint':
        this.tone(out, t, 988, 0.18, 'triangle', 0.16);
        this.tone(out, t + 0.09, 1319, 0.3, 'triangle', 0.16);
        break;
      case 'countdown':
        this.tone(out, t, 660, 0.18, 'square', 0.07);
        break;
      case 'go':
        this.tone(out, t, 1320, 0.45, 'square', 0.08);
        break;
      case 'mission-start':
        [0, 5, 9].forEach((n, i) => this.tone(out, t + i * 0.12, 440 * Math.pow(2, n / 12), 0.4, 'sawtooth', 0.06));
        break;
      case 'mission-pass':
        [0, 4, 7, 12, 16].forEach((n, i) => this.tone(out, t + i * 0.11, 523 * Math.pow(2, n / 12), 0.5, 'square', 0.06));
        this.tone(out, t + 0.55, 1047, 1.0, 'triangle', 0.12);
        break;
      case 'mission-fail':
        [7, 3, 0, -5].forEach((n, i) => this.tone(out, t + i * 0.16, 330 * Math.pow(2, n / 12), 0.4, 'sawtooth', 0.06));
        break;
      case 'star':
        this.tone(out, t, 220, 0.35, 'sawtooth', 0.08, 0.005, 160);
        this.tone(out, t, 330, 0.35, 'sawtooth', 0.05, 0.005, 240);
        break;
      case 'stinger':
        this.tone(out, t, 110, 2.2, 'sawtooth', 0.12, 0.05, 55);
        this.noiseBurst(out, t, 1.5, 'lowpass', 400, 1, 0.3, 0.05);
        break;
      case 'refuel':
        for (let i = 0; i < 8; i++) this.tone(out, t + i * 0.07, 200 + Math.random() * 200, 0.08, 'sine', 0.12);
        break;
      case 'repair':
        for (let i = 0; i < 10; i++) this.noiseBurst(out, t + i * 0.06, 0.03, 'highpass', 3000, 1, 0.3);
        break;
      case 'hit':
        this.noiseBurst(out, t, 0.12, 'lowpass', 900, 1, 0.6);
        this.tone(out, t, 120, 0.15, 'sine', 0.4, 0.002, 60);
        break;
      case 'yelp':
        this.yelp(out, t);
        break;
      case 'glass':
        this.noiseBurst(out, t, 0.14, 'highpass', 3800, 0.8, 0.8, 0.001);
        for (let i = 0; i < 9; i++) this.tone(out, t + 0.02 + Math.random() * 0.4, 2600 + Math.random() * 4200, 0.06 + Math.random() * 0.1, 'sine', 0.12, 0.001);
        break;
      case 'mark-hit':
        this.tone(out, t, 1900, 0.04, 'triangle', 0.2, 0.001, 1500);
        break;
      case 'mark-kill':
        this.tone(out, t, 760, 0.07, 'triangle', 0.17, 0.001, 520);
        this.tone(out, t + 0.06, 380, 0.12, 'triangle', 0.17, 0.001, 240);
        break;
      case 'mark-head':
        this.tone(out, t, 2350, 0.26, 'sine', 0.12, 0.001);
        this.tone(out, t, 3530, 0.16, 'sine', 0.06, 0.001);
        this.tone(out, t, 420, 0.09, 'triangle', 0.18, 0.001, 210);
        break;
      case 'ricochet':
        this.tone(out, t, 2400 + Math.random() * 1200, 0.18, 'sine', 0.07, 0.002, 1100);
        this.noiseBurst(out, t, 0.04, 'highpass', 3000, 1, 0.2);
        break;
      case 'reload':
        this.noiseBurst(out, t, 0.04, 'bandpass', 2500, 3, 0.25);
        this.noiseBurst(out, t + 0.12, 0.05, 'bandpass', 1600, 3, 0.3);
        break;
      case 'empty':
        // Dry fire: the hammer / striker falls on nothing.
        this.noiseBurst(out, t, 0.025, 'bandpass', 3200, 4, 0.45);
        this.tone(out, t, 1900, 0.03, 'square', 0.05, 0.001, 900);
        break;
      // Reload stages (in step with the animation).
      case 'magout':
        this.noiseBurst(out, t, 0.03, 'bandpass', 2800, 5, 0.3); // release button
        this.noiseBurst(out, t + 0.05, 0.09, 'bandpass', 1100, 1.5, 0.22, 0.01); // mag slides out
        break;
      case 'magin':
        this.noiseBurst(out, t, 0.06, 'bandpass', 1400, 1.5, 0.22, 0.01);
        this.noiseBurst(out, t + 0.06, 0.035, 'bandpass', 2400, 4, 0.5); // seats with a click
        this.tone(out, t + 0.06, 420, 0.05, 'triangle', 0.12, 0.001, 260);
        break;
      case 'rack':
        // Slide / charging handle back, then slams home.
        this.noiseBurst(out, t, 0.07, 'bandpass', 1700, 2, 0.3, 0.005);
        this.noiseBurst(out, t + 0.11, 0.05, 'bandpass', 2300, 3, 0.55);
        this.tone(out, t + 0.11, 300, 0.07, 'triangle', 0.16, 0.001, 160);
        break;
      case 'bolt':
        this.noiseBurst(out, t, 0.05, 'bandpass', 2000, 2.5, 0.3);
        this.noiseBurst(out, t + 0.16, 0.06, 'bandpass', 1500, 2.5, 0.3);
        this.noiseBurst(out, t + 0.32, 0.04, 'bandpass', 2600, 4, 0.45);
        break;
      case 'shell':
        // A shell pushed into the magazine tube.
        this.noiseBurst(out, t, 0.05, 'bandpass', 1300, 2.5, 0.25, 0.005);
        this.noiseBurst(out, t + 0.05, 0.03, 'bandpass', 2600, 4, 0.3);
        break;
      case 'pump':
        this.noiseBurst(out, t, 0.07, 'bandpass', 1500, 2, 0.4, 0.005);
        this.noiseBurst(out, t + 0.12, 0.07, 'bandpass', 1200, 2, 0.45, 0.005);
        this.tone(out, t + 0.12, 210, 0.08, 'triangle', 0.15, 0.001, 120);
        break;
      case 'tink': {
        // Brass on the pavement: a couple of bright, slightly detuned pings.
        const f = 4200 + Math.random() * 1800;
        this.tone(out, t, f, 0.09, 'sine', 0.12, 0.001, f * 0.98);
        this.tone(out, t + 0.002, f * 1.47, 0.06, 'sine', 0.06, 0.001);
        this.noiseBurst(out, t, 0.012, 'highpass', 6000, 1, 0.12);
        break;
      }
      case 'hulldrop':
        this.noiseBurst(out, t, 0.03, 'bandpass', 1800, 3, 0.25);
        this.tone(out, t, 2600, 0.04, 'sine', 0.05, 0.001);
        break;
      case 'magdrop':
        this.noiseBurst(out, t, 0.06, 'bandpass', 900, 1.5, 0.45);
        this.tone(out, t, 1500, 0.07, 'triangle', 0.08, 0.001, 1100);
        break;
      case 'plate':
        // A bullet stopped by the vest: a dull slap on cloth and a hard plate behind it.
        this.noiseBurst(out, t, 0.09, 'lowpass', 1100, 1, 0.8, 0.001);
        this.tone(out, t, 210, 0.14, 'triangle', 0.5, 0.001, 90);
        this.tone(out, t + 0.004, 1650, 0.1, 'sine', 0.1, 0.001, 1300);
        break;
      case 'hull':
        // Rounds through the thin skin of a helicopter.
        this.noiseBurst(out, t, 0.06, 'bandpass', 2600, 1.2, 0.8, 0.001);
        for (const [f, v] of [[640, 0.22], [1480, 0.12], [2350, 0.07]]) this.tone(out, t, f * (0.95 + Math.random() * 0.1), 0.28, 'triangle', v, 0.001);
        break;
      case 'howl': {
        const f = 300 + Math.random() * 70;
        this.throat(out, t, { curve: [[0, f * 0.72], [0.45, f * 1.45], [1.1, f * 1.55], [1.9, f * 1.4], [2.7, f * 0.8]], form: [[480, 2.4, 1.1], [980, 4, 0.55], [1900, 5, 0.12]], vol: 0.42, rasp: 0.02, type: 'triangle', attack: 0.22 });
        const e = f * 1.26;
        this.throat(out, t + 0.5, { curve: [[0, e * 0.8], [0.5, e * 1.3], [1.4, e * 1.22], [2.2, e * 0.75]], form: [[620, 3, 0.8], [1250, 5, 0.3]], vol: 0.16, rasp: 0.02, type: 'triangle', attack: 0.3 });
        break;
      }
      case 'growl': {
        const f = 62 + Math.random() * 22;
        this.throat(out, t, { curve: [[0, f], [0.4, f * 1.25], [1.0, f * 0.85]], form: [[260, 1.6, 1.2], [620, 2.4, 1], [1450, 3, 0.45], [2600, 3, 0.16]], vol: 0.75, rasp: 0.4, shake: 27, attack: 0.09 });
        break;
      }
      case 'yip': {
        const f = 620 + Math.random() * 200;
        this.throat(out, t, { curve: [[0, f], [0.07, f * 1.7], [0.3, f * 0.75]], form: [[1100, 2, 1], [2300, 3, 0.5]], vol: 0.5, rasp: 0.1, attack: 0.012 });
        break;
      }
      case 'bite':
        this.throat(out, t, { curve: [[0, 130], [0.12, 210], [0.3, 90]], form: [[420, 1.6, 1.2], [1200, 2.2, 0.9], [2700, 3, 0.3]], vol: 0.8, rasp: 0.6, shake: 34, attack: 0.012 });
        this.noiseBurst(out, t + 0.06, 0.04, 'bandpass', 2400, 1.6, 0.6, 0.001);
        this.noiseBurst(out, t + 0.07, 0.12, 'lowpass', 700, 1, 0.5, 0.004);
        break;
      case 'roar':
        this.throat(out, t, { curve: [[0, 74], [0.35, 128], [1.0, 112], [1.8, 58]], form: [[330, 1.3, 1.3], [720, 1.8, 1.1], [1500, 2.6, 0.5], [2800, 3, 0.2]], vol: 0.85, rasp: 0.7, shake: 22, attack: 0.12 });
        break;
      case 'squeal': {
        const f = 420 + Math.random() * 120;
        this.throat(out, t, { curve: [[0, f * 0.5], [0.1, f * 1.9], [0.45, f * 1.6], [0.7, f * 0.5]], form: [[900, 1.6, 1], [1900, 2.4, 0.8], [3200, 3, 0.3]], vol: 0.55, rasp: 0.55, shake: 41, attack: 0.02 });
        this.throat(out, t, { curve: [[0, 90], [0.6, 60]], form: [[380, 1.6, 1]], vol: 0.5, rasp: 0.5, shake: 24 });
        break;
      }
      case 'al':
        // A scream that is nearly a voice, and a second one a hair beside it.
        for (const k of [1, 1.06, 0.53]) this.throat(out, t + (k - 1) * 0.2 + 0.1, { curve: [[0, 420 * k], [0.18, 980 * k], [0.8, 1120 * k], [1.45, 520 * k]], form: [[950, 3, 1], [1700, 4, 0.7], [3100, 5, 0.35]], vol: k === 1 ? 0.4 : 0.2, rasp: 0.3, shake: 9, attack: 0.06 });
        break;
      case 'whisper':
        // Breath through teeth: no word in it.
        for (let i = 0; i < 6; i++) {
          const f = this.noiseBurst(out, t + i * 0.24 + Math.random() * 0.06, 0.2 + Math.random() * 0.14, 'bandpass', 1500 + Math.random() * 2600, 4, 0.5, 0.05);
          f.frequency.exponentialRampToValueAtTime(900 + Math.random() * 2600, t + i * 0.24 + 0.3);
        }
        this.tone(out, t, 196, 1.6, 'sine', 0.06, 0.6, 185);
        break;
      case 'divroar':
        this.throat(out, t, { curve: [[0, 46], [0.5, 92], [1.4, 78], [2.4, 34]], form: [[210, 1.2, 1.4], [480, 1.6, 1.3], [1050, 2.2, 0.7], [2300, 3, 0.25]], vol: 0.9, rasp: 0.8, shake: 17, attack: 0.18 });
        this.throat(out, t + 0.05, { curve: [[0, 138], [0.5, 236], [1.4, 205], [2.2, 98]], form: [[700, 2, 0.9], [1600, 3, 0.5]], vol: 0.25, rasp: 0.3, shake: 13, attack: 0.2 });
        break;
      case 'divbreath':
        for (const [at, f] of [[0, 420], [1.15, 300]]) this.noiseBurst(out, t + at, 1.05, 'bandpass', f, 1.4, 0.7, 0.4).frequency.exponentialRampToValueAtTime(f * 0.6, t + at + 1);
        this.throat(out, t, { curve: [[0, 40], [2.3, 34]], form: [[220, 1.6, 1]], vol: 0.35, rasp: 0.5, shake: 15, attack: 0.5 });
        break;
      case 'stomp':
        this.tone(out, t, 74, 0.3, 'sine', 0.8, 0.003, 36);
        this.noiseBurst(out, t, 0.16, 'lowpass', 420, 1, 0.8, 0.004);
        this.noiseBurst(out, t + 0.03, 0.12, 'bandpass', 1500, 0.8, 0.12, 0.01);
        break;
      case 'heart':
        for (const [at, v] of [[0, 0.8], [0.17, 0.5]]) {
          this.tone(out, t + at, 92, 0.13, 'sine', v, 0.008, 48);
          this.noiseBurst(out, t + at, 0.07, 'lowpass', 340, 1, v * 0.5, 0.008);
        }
        break;
      case 'owl': {
        const f = 390 + Math.random() * 60;
        for (const [at, len] of [[0, 0.24], [0.42, 0.14], [0.62, 0.5]]) this.tone(out, t + at, f, len + 0.12, 'sine', 0.42, 0.05, f * 0.93);
        break;
      }
      case 'twig':
        for (const at of [0, 0.03 + Math.random() * 0.05]) {
          this.noiseBurst(out, t + at, 0.05, 'bandpass', 1700 + Math.random() * 1300, 2.5, 1, 0.001);
          this.tone(out, t + at, 420, 0.04, 'triangle', 0.3, 0.001, 200);
        }
        break;
      case 'eat': // a bite and two chews
        for (const [at, f, v] of [[0, 2100, 0.8], [0.03, 3200, 0.4], [0.3, 900, 0.45], [0.55, 760, 0.35]]) {
          this.noiseBurst(out, t + at + Math.random() * 0.02, at ? 0.09 : 0.05, 'bandpass', f, 1.4, v, 0.006);
          this.noiseBurst(out, t + at, 0.08, 'lowpass', 420, 0.8, v * 0.7, 0.01);
        }
        break;
      case 'step-sand':
      case 'step-grass':
        this.noiseBurst(out, t, 0.09, 'lowpass', 520, 0.8, 0.8, 0.015);
        break;
      case 'step-wood':
        this.noiseBurst(out, t, 0.06, 'bandpass', 500, 2, 0.8);
        this.tone(out, t, 140, 0.08, 'sine', 0.5);
        break;
      case 'step-hard':
        this.tone(out, t, 150 + Math.random() * 40, 0.06, 'sine', 0.9, 0.002, 80);
        this.noiseBurst(out, t, 0.03, 'bandpass', 900 + Math.random() * 400, 1.2, 0.5);
        this.noiseBurst(out, t + 0.035, 0.04, 'lowpass', 700, 0.8, 0.22, 0.008);
        break;
      case 'swish':
        this.noiseBurst(out, t, 0.16, 'bandpass', 1200, 1.5, 0.18, 0.05).frequency.exponentialRampToValueAtTime(500, t + 0.16);
        break;
      case 'punch':
        this.tone(out, t, 110, 0.12, 'sine', 0.6, 0.001, 50);
        this.noiseBurst(out, t, 0.07, 'lowpass', 1400, 1, 0.55);
        break;
      case 'bat':
        this.tone(out, t, 180, 0.15, 'triangle', 0.4, 0.001, 70);
        this.noiseBurst(out, t, 0.1, 'bandpass', 900, 1.2, 0.7);
        break;
      default:
        break;
    }
  }

  crash(speed, x, z) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.lastCrash || 0) < 0.12) return;
    this.lastCrash = now;
    const v = clamp(speed / 20, 0.15, 1);
    const out = this.spatial(x, z, v, 90);
    if (!out) return;
    const rec = this.samples.pick(speed > 9 ? 'crash-hard' : 'crash-soft');
    if (rec) return this.shot(rec, out, 1.12 - v * 0.2 + Math.random() * 0.08);
    this.noiseBurst(out, now, 0.25 + v * 0.3, 'lowpass', 1200 + v * 2500, 0.8, 0.9);
    this.tone(out, now, 85, 0.3, 'sine', 0.6 * v, 0.002, 45);
    // Panels folding, and glass in the hard ones.
    this.noiseBurst(out, now + 0.03, 0.18 + v * 0.35, 'bandpass', 420 + Math.random() * 260, 1.6, 0.6 * v, 0.01);
    if (speed > 13) for (let i = 0; i < 6; i++) this.tone(out, now + 0.05 + Math.random() * 0.45, 3200 + Math.random() * 3600, 0.09 + Math.random() * 0.1, 'sine', 0.05 * v, 0.001);
    if (speed > 8) for (const f of [740, 1530, 2610]) this.tone(out, now + 0.01, f * (0.9 + Math.random() * 0.2), 0.35, 'triangle', 0.05 * v, 0.002);
  }

  footstep(speed, x, z) {
    if (!this.ctx || this.ctx.state !== 'running' || this.game.state !== 'playing') return;
    const { home } = this.game;
    const surf = home?.on ? home.underfoot() : STEPS[surfaceAt(x, z)] || 'hard';
    this.play('step-' + surf, undefined, undefined, clamp(0.06 + speed * 0.025, 0.05, 0.25));
  }

  bird(wild) {
    // Somewhere in the trees around; in the forest a crow now and then.
    const a = Math.random() * Math.PI * 2;
    const d = 12 + Math.random() * 30;
    const rec = this.samples.pick(wild > 0.5 && Math.random() < 0.22 ? 'crow' : 'bird');
    if (rec) {
      const from = this.spatial(this.listener.x + Math.sin(a) * d, this.listener.z + Math.cos(a) * d, AUDIO.birds, 80, this.airBus);
      if (from) this.shot(rec, from, 0.9 + Math.random() * 0.25);
      return;
    }
    const t = this.ctx.currentTime;
    const out = this.spatial(undefined, undefined, 0.035, 80, this.airBus);
    const n = 2 + Math.floor(Math.random() * 3);
    const base = 2600 + Math.random() * 1400;
    for (let i = 0; i < n; i++) this.tone(out, t + i * 0.13, base, 0.09, 'sine', 1, 0.01, base * 1.35);
  }

  cricket() {
    const t = this.ctx.currentTime;
    const out = this.spatial(undefined, undefined, 0.02, 80, this.airBus);
    for (let i = 0; i < 6; i++) this.tone(out, t + i * 0.05, 4600, 0.03, 'sine', 1, 0.004);
  }

  // ------------------------------------------------------------------ radio instruments
  get mOut() {
    return this.radio.out;
  }

  kick(t, vol = 0.9, decay = 0.35) {
    this.tone(this.mOut, t, 150, decay, 'sine', vol, 0.002, 42);
  }

  snare(t, vol = 0.5, decay = 0.2, soft = false) {
    this.noiseBurst(this.mOut, t, decay, soft ? 'bandpass' : 'highpass', soft ? 2200 : 1300, soft ? 0.8 : 0.7, vol);
    this.tone(this.mOut, t, 190, 0.1, 'triangle', vol * 0.5, 0.002, 150);
  }

  clap(t, vol = 0.4) {
    for (let i = 0; i < 3; i++) this.noiseBurst(this.mOut, t + i * 0.011, 0.09 + i * 0.03, 'bandpass', 1500, 1.2, vol);
  }

  hat(t, vol = 0.1, decay = 0.04) {
    this.noiseBurst(this.mOut, t, decay, 'highpass', 7500, 0.8, vol);
  }

  bass(t, freq, dur, type = 'sawtooth', cutoff = 600, vol = 0.3) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(cutoff * 2.5, t);
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.6, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.mOut);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  pad(t, freqs, dur, vol = 0.07) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.linearRampToValueAtTime(vol * 0.7, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.mOut);
    for (const fr of freqs) {
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = fr;
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }

  pluck(t, freq, dur, type = 'square', vol = 0.05, echo = false) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.mOut);
    if (echo) g.connect(this.radio.delay);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  lead(t, freq, dur, vol = 0.06) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.setTargetAtTime(0.0001, t + dur * 0.6, dur * 0.3);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2600;
    f.connect(g).connect(this.mOut);
    g.connect(this.radio.delay);
    for (const det of [-9, 9]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur * 1.6);
    }
  }

  epiano(t, freqs, dur, vol = 0.05) {
    for (const fr of freqs) {
      this.tone(this.mOut, t, fr, dur, 'sine', vol, 0.006);
      this.tone(this.mOut, t, fr * 2, dur * 0.4, 'triangle', vol * 0.25, 0.004);
    }
  }

  stab(t, freqs, dur, vol = 0.05) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3000, t);
    f.frequency.exponentialRampToValueAtTime(500, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.mOut);
    g.connect(this.radio.delay);
    for (const fr of freqs) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /** One struck course of a santur: bright metal strings, a hair out of tune with each other. */
  santur(t, freq, vol = 0.07) {
    const ctx = this.ctx;
    const dur = Math.min(1.9, 900 / freq + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.mOut);
    if (vol > 0.03) g.connect(this.radio.delay);
    // (The soft strokes of a roll get by with one string.)
    for (const [k, type] of vol > 0.03 ? [[1, 'triangle'], [1.003, 'sawtooth']] : [[1, 'triangle']]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq * k;
      const v = ctx.createGain();
      v.gain.value = type === 'triangle' ? 1 : 0.28;
      o.connect(v).connect(g);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    if (vol > 0.03) this.noiseBurst(this.mOut, t, 0.02, 'highpass', 4500, 0.7, vol * 0.5);
  }

  /** A plucked tar: nasal, dry, with the click of the brass plectrum. */
  tar(t, freq, vol = 0.09) {
    const ctx = this.ctx;
    const dur = 0.62;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq * 1.012, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(Math.min(9000, freq * 11), t);
    f.frequency.exponentialRampToValueAtTime(freq * 2.2, t + 0.3);
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 900;
    body.Q.value = 1.4;
    body.gain.value = 9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.6, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(body).connect(g).connect(this.mOut);
    g.connect(this.radio.delay);
    o.start(t);
    o.stop(t + dur + 0.02);
    this.noiseBurst(this.mOut, t, 0.012, 'bandpass', 3200, 1, vol * 0.7);
  }

  /** A held note with vibrato that comes in late, through a filter: ney (breathy) and violin. */
  held(t, freq, dur, vol, type, cutoff, breath) {
    const ctx = this.ctx;
    const end = t + Math.max(0.1, dur);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq * 0.965, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.07);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.4;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(freq * 0.011, t + Math.min(0.4, dur));
    vib.connect(vg).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.06, dur * 0.4));
    g.gain.setValueAtTime(vol, Math.max(t + 0.07, end - 0.06));
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
    o.connect(f).connect(g).connect(this.mOut);
    g.connect(this.radio.delay);
    for (const x of [o, vib]) {
      x.start(t);
      x.stop(end + 0.08);
    }
    if (breath) this.noiseBurst(this.mOut, t, Math.min(1.6, dur + 0.05), 'bandpass', freq * 2, 2.5, vol * breath, 0.04);
  }

  ney(t, freq, dur, vol = 0.07) {
    this.held(t, freq, dur, vol, 'triangle', 2400, 0.55);
  }

  violin(t, freq, dur, vol = 0.05) {
    this.held(t, freq, dur, vol, 'sawtooth', 2900, 0);
  }

  /** Goblet drum: 'tom' in the middle of the skin, 'bak' at the rim. */
  tombak(t, kind, vol = 0.4) {
    if (kind === 'tom') {
      this.tone(this.mOut, t, 128, 0.26, 'sine', vol, 0.002, 82);
      this.noiseBurst(this.mOut, t, 0.03, 'lowpass', 900, 0.7, vol * 0.4);
    } else {
      this.tone(this.mOut, t, 420, 0.07, 'triangle', vol * 0.6, 0.001, 330);
      this.noiseBurst(this.mOut, t, 0.05, 'bandpass', 2300, 1.4, vol);
    }
  }

  /** Frame drum with its rings. */
  daf(t, vol = 0.3) {
    this.tone(this.mOut, t, 105, 0.32, 'sine', vol, 0.003, 70);
    this.noiseBurst(this.mOut, t + 0.01, 0.16, 'highpass', 6200, 0.8, vol * 0.35, 0.01);
  }

  crackle(t) {
    this.noiseBurst(this.mOut, t + Math.random() * 0.1, 0.01, 'highpass', 3000, 1, 0.04);
  }

  // ------------------------------------------------------------------ radio control
  nextStation() {
    this.stationIndex = (this.stationIndex + 1) % (STATIONS.length + 1);
    if (this.radio && this.stationIndex < STATIONS.length) this.radio.setStation(this.stationIndex);
    this.announce();
  }

  announce() {
    const hud = this.game.hud;
    if (this.stationIndex >= STATIONS.length) hud.showRadio(tr('radioOff'));
    else hud.showRadio(`${STATIONS[this.stationIndex].name}${this.radio ? ' · ' + this.radio.title : ''}`);
  }

  onSong(name, title) {
    if (this.game.player.state === 'drive') this.game.hud.showRadio(`${name} · ${title}`);
  }

  serialize() {
    return { station: STATIONS[this.stationIndex]?.id || 'off' };
  }

  load(data) {
    // (Saves from before v1.15 hold the number of a station in the old list: 3 was "off".)
    const id = data.station || (data.radio === 3 ? 'off' : null);
    if (id) {
      const i = STATIONS.findIndex((s) => s.id === id);
      this.stationIndex = i < 0 ? STATIONS.length : i;
      if (this.radio && this.stationIndex < STATIONS.length) this.radio.setStation(this.stationIndex);
    }
  }
}
