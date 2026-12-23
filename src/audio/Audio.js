import { Radio, STATIONS } from './Radio.js';
import { clamp } from '../core/math.js';
import { t as tr } from '../core/i18n.js';

/**
 * All game sound, synthesised with the Web Audio API (no audio files):
 * engine (follows rpm, throttle and gear), tyre screech, horn, police siren, footsteps,
 * city / beach ambience, impacts, explosions, UI and mission jingles, plus the radio.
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
    game.bus.on('settings', ({ key }) => {
      if (key === 'musicVolume' || key === 'sfxVolume') this.applyVolumes();
    });
  }

  /** Must be called from a user gesture (Play button). */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC({ latencyHint: 'interactive' });
        this.build();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch (_) {
      this.ctx = null;
    }
  }

  build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    // Noise buffers.
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      b[i] = last * 3.5;
    }
    this.buildEngine();
    this.buildLoops();
    this.radio = new Radio(this);
    this.radio.setStation(this.stationIndex);
    this.applyVolumes();
    this.ready = true;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.game.settings;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(s.get('sfxVolume'), t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.get('musicVolume') * 0.9, t, 0.05);
  }

  setPaused(p) {
    this.paused = p;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(p ? 0.35 : 1, this.ctx.currentTime, 0.1);
  }

  // ------------------------------------------------------------------ continuous voices
  loopNoise(buffer, filterType, freq, q = 1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = Math.random();
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g);
    src.start(0, Math.random() * 1.5);
    return { src, f, g };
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
    const gains = [0.75, 0.3];
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = gains[i];
      o.connect(g).connect(e.shaper);
      o.start();
      e.osc.push(o);
    }
    e.shaper.connect(e.filter).connect(e.out).connect(this.sfx);
    // Intake / exhaust noise layer.
    e.rumble = this.loopNoise(this.brown, 'lowpass', 220, 1);
    e.rumble.g.connect(this.sfx);
    // Air through the intake, pulsed by the cylinders: opens up with the throttle.
    e.intake = this.loopNoise(this.noise, 'bandpass', 900, 0.8);
    const pulse = ctx.createGain();
    pulse.gain.value = 0.5;
    e.pulse = ctx.createOscillator();
    const pd = ctx.createGain();
    pd.gain.value = 0.5;
    e.pulse.connect(pd).connect(pulse.gain);
    e.pulse.start();
    e.intake.g.connect(pulse).connect(this.sfx);
    e.popT = 0;
    this.engine = e;
    // The road: tyres on the surface, spray when wet, and the wind.
    this.roll = this.loopNoise(this.brown, 'bandpass', 420, 0.6);
    this.roll.g.connect(this.sfx);
    this.wind = this.loopNoise(this.noise, 'bandpass', 700, 0.5);
    this.wind.g.connect(this.sfx);
    // Brake pads on the discs.
    this.pads = this.loopNoise(this.noise, 'bandpass', 3100, 5);
    this.pads.g.connect(this.sfx);
    // Tyre screech.
    this.screech = this.loopNoise(this.noise, 'bandpass', 1900, 7);
    const s2 = this.ctx.createBiquadFilter();
    s2.type = 'peaking';
    s2.frequency.value = 2600;
    s2.gain.value = 9;
    this.screech.g.disconnect();
    this.screech.f.disconnect();
    this.screech.f.connect(s2).connect(this.screech.g).connect(this.sfx);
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
    hf.connect(this.horn.g).connect(this.sfx);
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
    if (this.sirenPan) sg.connect(this.sirenPan).connect(this.sfx);
    else sg.connect(this.sfx);
    so.start();
    lfo.start();
    this.siren = { g: sg, lfo };
  }

  buildLoops() {
    this.city = this.loopNoise(this.brown, 'lowpass', 520, 0.7);
    this.city.g.connect(this.sfx);
    this.traffic = this.loopNoise(this.brown, 'lowpass', 300, 1.2);
    this.traffic.g.connect(this.sfx);
    // The hum of a crowd: a band of noise that rises and falls at the pace of talk.
    this.crowd = this.loopNoise(this.brown, 'bandpass', 480, 0.9);
    this.crowdLevel = this.ctx.createGain();
    this.crowdLevel.gain.value = 0;
    this.crowd.g.gain.value = 0.7;
    for (const [f, d] of [[3.3, 0.22], [4.9, 0.18]]) {
      const o = this.ctx.createOscillator();
      o.frequency.value = f;
      const dg = this.ctx.createGain();
      dg.gain.value = d;
      o.connect(dg).connect(this.crowd.g.gain);
      o.start();
    }
    this.crowd.g.connect(this.crowdLevel).connect(this.sfx);
    this.waves = this.loopNoise(this.noise, 'lowpass', 700, 0.6);
    const wl = this.ctx.createGain();
    wl.gain.value = 0;
    this.waves.g.connect(wl).connect(this.sfx);
    this.wavesLevel = wl;
    this.waveLfo = this.ctx.createOscillator();
    this.waveLfo.frequency.value = 0.11;
    const wd = this.ctx.createGain();
    wd.gain.value = 0.5;
    this.waveLfo.connect(wd).connect(this.waves.g.gain);
    this.waves.g.gain.value = 0.55;
    this.waveLfo.start();
    // Helicopter rotor: low noise chopped by a square LFO.
    const ctx = this.ctx;
    this.heliLoop = this.loopNoise(this.brown, 'lowpass', 380, 1.2);
    this.heliLoop.g.gain.value = 0.5;
    const chopLfo = ctx.createOscillator();
    chopLfo.type = 'square';
    chopLfo.frequency.value = 15;
    const chopDepth = ctx.createGain();
    chopDepth.gain.value = 0.45;
    chopLfo.connect(chopDepth).connect(this.heliLoop.g.gain);
    chopLfo.start();
    this.heliLevel = ctx.createGain();
    this.heliLevel.gain.value = 0;
    this.heliLoop.g.connect(this.heliLevel).connect(this.sfx);
    // Rain: a hiss of high noise and a softer patter band.
    this.rainHiss = this.loopNoise(this.noise, 'highpass', 1800, 0.4);
    this.rainHiss.g.connect(this.sfx);
    this.rainPatter = this.loopNoise(this.noise, 'bandpass', 700, 0.6);
    this.rainPatter.g.connect(this.sfx);
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const g = this.game;
    const t = this.ctx.currentTime;
    const p = g.player;
    this.listener.x = p.x;
    this.listener.z = p.z;
    this.listener.yaw = g.camRig.yaw;
    const v = p.state === 'drive' ? p.vehicle : null;
    const playing = g.state === 'playing';
    // Rain, muffled inside a car (with drops drumming on the roof instead).
    const rain = g.weather?.rain || 0;
    if (this.rainHiss) {
      this.rainHiss.g.gain.setTargetAtTime(rain * (v && !v.bike ? 0.03 : 0.085), t, 0.4);
      this.rainPatter.g.gain.setTargetAtTime(rain * (v && !v.bike ? 0.1 : 0.06), t, 0.4);
    }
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
      e.osc[0].frequency.setTargetAtTime(cycle, t, 0.025);
      e.osc[1].frequency.setTargetAtTime(cycle * 1.006, t, 0.025);
      e.pulse.frequency.setTargetAtTime(cycle * cyl, t, 0.025);
      const frac = clamp((rpm - eng.idle) / (eng.redline - eng.idle), 0, 1);
      const load = Math.max(v.gas, v.throttle * 0.4);
      const inside = g.camRig.cockpitOn ? 0.55 : 1;
      e.filter.frequency.setTargetAtTime((300 + load * 1700 + frac * 1500) * inside * (eng.bright || 1), t, 0.05);
      const on = v.rpm > 50 ? 1 : 0;
      e.out.gain.setTargetAtTime(on * (0.1 + load * 0.15 + frac * 0.07) * (eng.vol || 1), t, 0.05);
      e.rumble.g.gain.setTargetAtTime(on * (0.05 + load * 0.08) * (eng.rough || 1), t, 0.08);
      e.rumble.f.frequency.setTargetAtTime(110 + frac * 300, t, 0.1);
      e.intake.g.gain.setTargetAtTime(on * load * (0.02 + frac * 0.06) * inside, t, 0.06);
      e.intake.f.frequency.setTargetAtTime(500 + frac * 1500, t, 0.08);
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
      this.roll.g.gain.setTargetAtTime(clamp(sp / 45, 0, 1) * 0.16 * soft, t, 0.1);
      this.roll.f.frequency.setTargetAtTime(260 + sp * 9 + wet * 900, t, 0.1);
      this.wind.g.gain.setTargetAtTime(clamp((sp - (v.bike ? 6 : 12)) / 50, 0, 1) ** 1.6 * (v.bike ? 0.24 : 0.15) * inside, t, 0.15);
      this.wind.f.frequency.setTargetAtTime(500 + sp * 14, t, 0.15);
      this.pads.g.gain.setTargetAtTime(v.forward > 3 ? v.brk * clamp(sp / 18, 0.2, 1) * 0.035 : 0, t, 0.05);
      this.screech.g.gain.setTargetAtTime(clamp(v.screech || 0, 0, 1) * 0.22, t, 0.05);
      // Higher and thinner the faster the tyres slide.
      this.screech.f.frequency.setTargetAtTime(1350 + clamp(sp / 40, 0, 1) * 900, t, 0.08);
      const hornOn = v.horn && !v.police;
      this.horn.g.gain.setTargetAtTime(hornOn ? 0.12 : 0, t, 0.015);
    } else {
      e.out.gain.setTargetAtTime(0, t, 0.15);
      e.rumble.g.gain.setTargetAtTime(0, t, 0.15);
      for (const n of [e.intake, this.roll, this.wind, this.pads]) n.g.gain.setTargetAtTime(0, t, 0.12);
      e.lastLoad = e.pops = 0;
      this.screech.g.gain.setTargetAtTime(0, t, 0.05);
      this.horn.g.gain.setTargetAtTime(0, t, 0.02);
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
    this.siren.g.gain.setTargetAtTime(playing ? best * 0.11 : 0, t, 0.1);
    if (this.sirenPan && best > 0) this.sirenPan.pan.setTargetAtTime(this.panFor(bx, bz) * 0.7, t, 0.1);
    // Police helicopter.
    const heli = g.police?.heli;
    const hk = heli && heli.active ? Math.max(0, 1 - Math.hypot(heli.x - p.x, heli.z - p.z) / 170) ** 1.4 : 0;
    this.heliLevel.gain.setTargetAtTime(playing ? hk * 0.5 : 0, t, 0.3);
    // Ambience.
    const night = g.world.night;
    const beach = clamp((-70 - p.x) / 45, 0, 1);
    this.city.g.gain.setTargetAtTime(playing ? 0.05 * (1 - beach * 0.6) * (1 - night * 0.3) : 0.02, t, 0.5);
    this.wavesLevel.gain.setTargetAtTime(playing ? 0.025 + beach * 0.11 : 0.04, t, 0.5);
    let moving = 0;
    for (const o of g.vehicles.list) if (o !== v && o.speed > 3 && Math.abs(o.x - p.x) < 40 && Math.abs(o.z - p.z) < 40) moving += Math.min(1, o.speed / 14);
    this.traffic.g.gain.setTargetAtTime(playing ? Math.min(0.09, moving * 0.018) : 0, t, 0.3);
    // People about: the hum of the street, and now and then a voice that stands out.
    let people = 0;
    let voice = null;
    for (const o of g.peds?.list || []) {
      const d2 = (o.ch.x - p.x) ** 2 + (o.ch.z - p.z) ** 2;
      if (d2 > 900 || o.state === 'dead') continue;
      people += 1 - Math.sqrt(d2) / 30;
      if (d2 < 400 && Math.random() < 0.3) voice = o.ch;
    }
    this.crowdLevel.gain.setTargetAtTime(playing ? Math.min(0.2, people * 0.035) * (v && !v.bike ? 0.35 : 1) : 0, t, 0.6);
    this.talkT = (this.talkT ?? 3) - dt;
    if (playing && voice && this.talkT <= 0 && !(v && !v.bike)) {
      this.talkT = 1.2 + Math.random() * 4;
      this.play('talk', voice.x, voice.z);
    }
    // Birds by day, crickets at night (on foot only).
    if (playing && !v) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = 2 + Math.random() * 6;
        if (night < 0.4) this.bird();
        else this.cricket();
      }
    }
    // The city further off: a horn, a car passing a block away, a distant siren at night.
    if (playing) {
      this.lifeT = (this.lifeT ?? 4) - dt;
      if (this.lifeT <= 0 && beach < 0.8) {
        this.lifeT = (night > 0.5 ? 5 : 2.5) + Math.random() * 8;
        this.cityLife(night);
      }
    }
    // Radio: plays inside vehicles (and quietly in the pause menu).
    const radioOn = this.stationIndex < STATIONS.length;
    const audible = radioOn && (v || (g.state === 'paused' && p.vehicle));
    this.radio.out.gain.setTargetAtTime(audible ? 0.9 : 0, t, 0.4);
    this.radio.tone.frequency.setTargetAtTime(g.state === 'paused' ? 900 : 20000, t, 0.2);
    this.radio.update(audible);
  }

  /** One faint sound from somewhere else in town. */
  cityLife(night) {
    const a = Math.random() * Math.PI * 2;
    const d = 45 + Math.random() * 20;
    const out = this.spatial(this.listener.x + Math.sin(a) * d, this.listener.z + Math.cos(a) * d, 1.1, 100);
    if (!out) return;
    const t = this.ctx.currentTime;
    const k = Math.random();
    if (k < 0.55) {
      // Impatient drivers: a tap, two or three quick ones, or one long lean on the horn.
      const f = 330 + Math.random() * 120;
      const n = 1 + Math.floor(Math.random() * 3);
      const len = n === 1 && Math.random() < 0.4 ? 0.9 : 0.12 + Math.random() * 0.12;
      for (let i = 0; i < n; i++) for (const m of [1, 1.26]) this.tone(out, t + i * (len + 0.09), f * m, len, 'triangle', 0.16, 0.015);
    } else if (k < 0.8) {
      // A car going by: noise that swells and drops in pitch.
      const f = this.noiseBurst(out, t, 3.2, 'bandpass', 520, 0.7, 0.4, 1.3);
      f.frequency.linearRampToValueAtTime(300, t + 3);
    } else if (night > 0.5) {
      for (let i = 0; i < 4; i++) this.tone(out, t + i * 0.7, i % 2 ? 620 : 820, 0.68, 'sine', 0.05, 0.12, i % 2 ? 820 : 620);
    } else this.noiseBurst(out, t, 0.7, 'lowpass', 180, 0.8, 0.6, 0.02);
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
  spatial(x, z, vol, maxDist = 80) {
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
        g.connect(pan).connect(this.sfx);
      } else g.connect(this.sfx);
    } else g.connect(this.sfx);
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
   * A voice without words: notes [frequency, length, vowel] sung or spoken through three formants
   * that glide from vowel to vowel.
   */
  voice(out, t, notes, vol = 0.3, vibrato = 0.012) {
    const ctx = this.ctx;
    const V = { a: [760, 1250, 2550], e: [520, 1850, 2550], i: [310, 2250, 2950], o: [480, 860, 2500], u: [340, 780, 2300] };
    const total = notes.reduce((s, n) => s + n[1], 0);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.6;
    const vg = ctx.createGain();
    vg.gain.value = notes[0][0] * vibrato;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    const F = [0, 1, 2].map((i) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 6 + i * 3;
      const bg = ctx.createGain();
      bg.gain.value = [1.5, 0.9, 0.35][i];
      o.connect(bp).connect(bg).connect(g);
      return bp;
    });
    let at = t;
    for (const [f, len, v] of notes) {
      o.frequency.setTargetAtTime(f, at, 0.022);
      F.forEach((bp, i) => bp.frequency.setTargetAtTime(V[v][i], at, 0.025));
      // Each syllable starts with a small dip, like a consonant.
      g.gain.setTargetAtTime(vol * 0.12, at, 0.012);
      g.gain.setTargetAtTime(vol, at + 0.045, 0.02);
      at += len;
    }
    g.gain.setTargetAtTime(0.0001, at - 0.05, 0.05);
    o.frequency.setValueAtTime(notes[0][0], t);
    g.connect(out);
    for (const x of [o, vib]) {
      x.start(t);
      x.stop(t + total + 0.3);
    }
  }

  /** A street vendor calling out their goods, half sung: the last syllable is held. */
  vendorCall(out, t) {
    const f = 196 + Math.random() * 50;
    const q = 2 ** (1.5 / 12); // a neutral second, as in Shur
    const calls = [
      [[1, 0.16, 'i'], [1, 0.16, 'a'], [q, 0.16, 'e'], [q * 1.12, 0.2, 'a'], [q * 1.12, 0.16, 'a'], [q, 0.75, 'e']],
      [[1.26, 0.2, 'a'], [1.26, 0.14, 'e'], [q, 0.3, 'i'], [1.2, 0.14, 'o'], [1.2, 0.14, 'e'], [1, 0.85, 'a']],
      [[1, 0.13, 'e'], [1.34, 0.42, 'a'], [1.2, 0.14, 'i'], [q, 0.14, 'e'], [1, 0.13, 'a'], [q, 0.6, 'i']],
    ];
    const c = calls[Math.floor(Math.random() * calls.length)];
    this.voice(out, t, c.map(([m, len, v]) => [f * m, len, v]), 0.5, 0.016);
    return c.reduce((s, n) => s + n[1], 0);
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
    const t = this.ctx.currentTime;
    const far = name === 'explosion' ? 220 : name === 'pistol' || name === 'smg' || name === 'shotgun' || name === 'm4' ? 150 : name === 'sniper' ? 260 : name === 'horn' || name === 'alarm' ? 90 : name === 'tink' || name === 'hulldrop' || name === 'magdrop' ? 22 : 60;
    const out = this.spatial(x, z, vol, far);
    if (!out) return;
    switch (name) {
      case 'ui':
        this.tone(out, t, 880, 0.06, 'sine', 0.12);
        break;
      case 'door':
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
      case 'vendor':
        this.vendorCall(out, t);
        break;
      case 'talk': {
        // A few syllables of talk, high or low.
        const f = Math.random() < 0.5 ? 115 + Math.random() * 35 : 190 + Math.random() * 45;
        const n = 3 + Math.floor(Math.random() * 6);
        this.voice(out, t, Array.from({ length: n }, (_, i) => [f * (1.12 - (i / n) * 0.2 + Math.random() * 0.12), 0.08 + Math.random() * 0.09, 'aeiou'[Math.floor(Math.random() * 5)]]), 0.11, 0.004);
        break;
      }
      case 'yelp':
        this.yelp(out, t);
        break;
      case 'pistol':
        this.noiseBurst(out, t, 0.16, 'bandpass', 1500, 0.7, 0.9, 0.001);
        this.noiseBurst(out, t, 0.09, 'highpass', 3500, 0.7, 0.35, 0.001);
        this.tone(out, t, 150, 0.12, 'sine', 0.55, 0.001, 55);
        this.noiseBurst(out, t + 0.03, 0.4, 'lowpass', 700, 0.7, 0.18, 0.01); // tail / echo
        break;
      case 'smg':
        this.noiseBurst(out, t, 0.08, 'bandpass', 2200, 0.8, 0.7, 0.001);
        this.tone(out, t, 190, 0.07, 'sine', 0.35, 0.001, 80);
        this.noiseBurst(out, t + 0.02, 0.18, 'lowpass', 900, 0.7, 0.1, 0.01);
        break;
      case 'm4':
        this.noiseBurst(out, t, 0.1, 'bandpass', 1800, 0.7, 0.85, 0.001);
        this.noiseBurst(out, t, 0.05, 'highpass', 4200, 0.7, 0.3, 0.001);
        this.tone(out, t, 130, 0.09, 'sine', 0.5, 0.001, 60);
        this.noiseBurst(out, t + 0.025, 0.26, 'lowpass', 800, 0.7, 0.14, 0.01);
        break;
      case 'sniper':
        this.noiseBurst(out, t, 0.22, 'bandpass', 1100, 0.6, 1, 0.001);
        this.noiseBurst(out, t, 0.08, 'highpass', 3000, 0.7, 0.45, 0.001);
        this.tone(out, t, 80, 0.35, 'sine', 0.9, 0.001, 32);
        this.noiseBurst(out, t + 0.06, 1.1, 'lowpass', 420, 0.6, 0.3, 0.03); // rolling echo
        // Bolt cycling.
        this.noiseBurst(out, t + 0.55, 0.05, 'bandpass', 2200, 2.5, 0.22);
        this.noiseBurst(out, t + 0.75, 0.05, 'bandpass', 1600, 2.5, 0.22);
        break;
      case 'shotgun':
        this.noiseBurst(out, t, 0.32, 'lowpass', 2600, 0.6, 1, 0.001);
        this.tone(out, t, 95, 0.3, 'sine', 0.8, 0.001, 38);
        this.noiseBurst(out, t + 0.05, 0.6, 'lowpass', 500, 0.7, 0.25, 0.02);
        // Pump.
        this.noiseBurst(out, t + 0.42, 0.06, 'bandpass', 1800, 2, 0.25);
        this.noiseBurst(out, t + 0.55, 0.06, 'bandpass', 1400, 2, 0.25);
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
    this.noiseBurst(out, now, 0.25 + v * 0.3, 'lowpass', 1200 + v * 2500, 0.8, 0.9);
    this.tone(out, now, 85, 0.3, 'sine', 0.6 * v, 0.002, 45);
    // Panels folding, and glass in the hard ones.
    this.noiseBurst(out, now + 0.03, 0.18 + v * 0.35, 'bandpass', 420 + Math.random() * 260, 1.6, 0.6 * v, 0.01);
    if (speed > 13) for (let i = 0; i < 6; i++) this.tone(out, now + 0.05 + Math.random() * 0.45, 3200 + Math.random() * 3600, 0.09 + Math.random() * 0.1, 'sine', 0.05 * v, 0.001);
    if (speed > 8) for (const f of [740, 1530, 2610]) this.tone(out, now + 0.01, f * (0.9 + Math.random() * 0.2), 0.35, 'triangle', 0.05 * v, 0.002);
  }

  footstep(speed, x, z) {
    if (!this.ctx || this.ctx.state !== 'running' || this.game.state !== 'playing') return;
    const t = this.ctx.currentTime;
    const surf = this.game.player.ch.y > 0.3 && x < -110 ? 'wood' : null;
    const s = surf || (x < -116 ? 'sand' : 'hard');
    const vol = clamp(0.06 + speed * 0.025, 0.05, 0.25);
    const out = this.spatial(undefined, undefined, vol);
    if (s === 'sand') this.noiseBurst(out, t, 0.09, 'lowpass', 900, 0.8, 0.8, 0.01);
    else if (s === 'wood') {
      this.noiseBurst(out, t, 0.06, 'bandpass', 500, 2, 0.8);
      this.tone(out, t, 140, 0.08, 'sine', 0.5);
    } else this.noiseBurst(out, t, 0.05, 'bandpass', 1400 + Math.random() * 600, 1.4, 0.9);
  }

  bird() {
    const t = this.ctx.currentTime;
    const out = this.spatial(undefined, undefined, 0.035);
    const n = 2 + Math.floor(Math.random() * 3);
    const base = 2600 + Math.random() * 1400;
    for (let i = 0; i < n; i++) this.tone(out, t + i * 0.13, base, 0.09, 'sine', 1, 0.01, base * 1.35);
  }

  cricket() {
    const t = this.ctx.currentTime;
    const out = this.spatial(undefined, undefined, 0.02);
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
