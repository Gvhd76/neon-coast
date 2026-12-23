import { RADIO } from '../config/names.js';

// Procedural radio: original stations whose songs are composed on the fly (no samples, nothing
// licensed). Two are Iranian: melodies in the modes of Persian music, quarter tones included, played
// on synthesised santur, tar, ney, violin, tombak and daf. The other two are the town's synth
// stations, built from chord progressions and drum patterns. Station and song names: config/names.js.

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const QUALITIES = {
  m: [0, 3, 7],
  M: [0, 4, 7],
  m7: [0, 3, 7, 10],
  M7: [0, 4, 7, 11],
  7: [0, 4, 7, 10],
  m9: [0, 3, 7, 10, 14],
};

// Steps of the modes in semitones; x.5 is a quarter tone (koron). `shahed` is the note a melody
// circles round, as a degree of the scale.
const MODES = {
  shur: { scale: [0, 1.5, 3, 5, 7, 8, 10], shahed: 3 },
  homayoun: { scale: [0, 1.5, 4, 5, 7, 8, 10], shahed: 2 },
  mahur: { scale: [0, 2, 4, 5, 7, 9, 11], shahed: 4 },
  segah: { scale: [0, 1.5, 3.5, 5, 7, 8.5, 10.5], shahed: 2 },
  esfahan: { scale: [0, 2, 3, 5, 7, 8.5, 11], shahed: 4 },
};

export const STATIONS = [
  { id: 'sonnati', ...RADIO.sonnati, bpm: 108, steps: 12, swing: 0, root: 50, modes: ['shur', 'homayoun', 'mahur', 'segah'], progressions: [[[0, 'm']]] },
  { id: 'shad', ...RADIO.shad, bpm: 168, steps: 12, swing: 0, root: 45, modes: ['esfahan', 'shur', 'homayoun'], progressions: [[[0, 'm']]] },
  {
    id: 'neon',
    ...RADIO.neon,
    bpm: 104,
    swing: 0,
    root: 45, // A
    scale: [0, 2, 3, 5, 7, 8, 10],
    progressions: [
      [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],
      [[0, 'm'], [5, 'm'], [8, 'M'], [10, 'M']],
      [[0, 'm'], [10, 'M'], [8, 'M'], [7, 'm']],
      [[0, 'm'], [3, 'M'], [10, 'M'], [5, 'm']],
    ],
  },
  {
    id: 'chill',
    ...RADIO.chill,
    bpm: 80,
    swing: 0.18,
    root: 48, // C
    scale: [0, 2, 4, 7, 9],
    progressions: [
      [[0, 'M7'], [9, 'm7'], [2, 'm7'], [7, '7']],
      [[5, 'M7'], [4, 'm7'], [2, 'm7'], [0, 'M7']],
      [[2, 'm7'], [7, '7'], [0, 'M7'], [9, 'm7']],
      [[0, 'M7'], [5, 'M7'], [4, 'm7'], [9, 'm9']],
    ],
  },
];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One station's sequencer. Schedules notes slightly ahead of the audio clock. */
export class Radio {
  constructor(audio) {
    this.audio = audio;
    this.ctx = audio.ctx;
    this.out = this.ctx.createGain();
    this.out.gain.value = 0;
    // Shared echo for leads / arps.
    this.delay = this.ctx.createDelay(1.5);
    this.fb = this.ctx.createGain();
    this.fb.gain.value = 0.32;
    this.delayOut = this.ctx.createGain();
    this.delayOut.gain.value = 0.35;
    this.delay.connect(this.fb).connect(this.delay);
    this.delay.connect(this.delayOut).connect(this.out);
    this.tone = this.ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 20000;
    this.out.connect(this.tone);
    this.tone.connect(audio.musicBus);
    this.stationIndex = 0;
    this.nextTime = 0;
    this.step = 0;
    this.songSeed = (Math.random() * 1e9) | 0;
    this.on = false;
    this.newSong();
  }

  get station() {
    return STATIONS[this.stationIndex];
  }

  newSong() {
    const S = this.station;
    this.songSeed = (this.songSeed * 1664525 + 1013904223) >>> 0;
    const r = rng(this.songSeed);
    this.rand = r;
    this.prog = S.progressions[Math.floor(r() * S.progressions.length)];
    this.transpose = [0, 2, -2, 3, -3, 5][Math.floor(r() * 6)];
    this.title = S.songs[Math.floor(r() * S.songs.length)];
    this.bars = 24 + Math.floor(r() * 3) * 8;
    this.step = 0;
    // Melody motif: 16 sixteenth-steps, scale degrees or rests.
    this.motif = [];
    for (let i = 0; i < 16; i++) {
      const strong = i % 4 === 0;
      this.motif.push(r() < (strong ? 0.75 : 0.32) ? Math.floor(r() * 7) - 1 : null);
    }
    this.motif2 = this.motif.map((d) => (d === null ? (r() < 0.2 ? Math.floor(r() * 5) : null) : d + (r() < 0.35 ? 1 : 0)));
    this.arpShape = Math.floor(r() * 3);
    this.fill = r() < 0.5;
    if (S.modes) this.composePersian(r);
  }

  /** A tune in one of the modes: short motifs that step down the scale and come to rest. */
  composePersian(r) {
    const S = this.station;
    this.mode = MODES[S.modes[Math.floor(r() * S.modes.length)]];
    this.bars = 32;
    // Rhythms of a 6/8 bar, as lengths in sixteenths.
    const cells = [[4, 2, 4, 2], [2, 2, 2, 4, 2], [6, 2, 2, 2], [4, 2, 2, 2, 2], [2, 4, 6], [6, 6], [3, 1, 2, 4, 2]];
    const motif = () => {
      const lens = cells[Math.floor(r() * cells.length)];
      let d = 0;
      let at = 0;
      return lens.map((len, i) => {
        if (i) d += r() < 0.7 ? (r() < 0.5 ? 1 : -1) : r() < 0.5 ? 2 : -2;
        d = Math.max(-2, Math.min(3, d));
        const n = { at, len, d };
        at += len;
        return n;
      });
    };
    // Four bars: the motif three times, each a step lower, then the cadence onto the resting note.
    const phrase = (top) => {
      const m = motif();
      const out = [];
      for (let b = 0; b < 3; b++) out.push(m.map((n) => ({ ...n, d: top - b + n.d })));
      out.push([{ at: 0, len: 2, d: 2 }, { at: 2, len: 2, d: 1 }, { at: 4, len: 2, d: r() < 0.5 ? -1 : 1 }, { at: 6, len: 6, d: 0 }]);
      return out;
    };
    const k = this.mode.shahed;
    const [A, B, C] = [phrase(k + 1), phrase(k + 3), phrase(k + 5)];
    this.tune = [...A, ...A, ...B, ...A, ...C, ...B, ...A, ...A];
    this.speed = 0.92 + r() * 0.16;
    this.drone = r() < 0.6; // a plucked pedal note under the tune (chahar-mezrab style)
  }

  playPersian(st, bar, t, sx) {
    const A = this.audio;
    const S = this.station;
    const r = this.rand;
    const base = S.root + this.transpose;
    const { scale } = this.mode;
    const note = (d) => {
      const o = Math.floor(d / 7);
      return mtof(base + 12 + o * 12 + scale[d - o * 7]);
    };
    const part = Math.floor(bar / 8); // 0 opening, 1 and 2 middle, 3 last
    const now = this.tune[bar].find((n) => n.at === st);
    const loud = bar % 4 === 3 ? 0.8 : 1;
    if (S.id === 'sonnati') {
      // The opening is free of drums: santur over a held drone.
      if (st === 0 && (part === 0 || bar % 2 === 0)) A.pad(t, [mtof(base - 12), mtof(base - 5)], sx * 24, 0.03);
      if (part > 0) {
        if (st === 0) A.tombak(t, 'tom', 0.6);
        if (st === 4 || st === 10) A.tombak(t, 'bak', 0.28);
        if (st === 6) A.tombak(t, 'tom', 0.34);
        if (st === 8 || (part > 1 && st % 2 === 1 && r() < 0.35)) A.tombak(t, 'bak', 0.12);
        if (part === 3 && (st === 0 || st === 6)) A.daf(t, st ? 0.2 : 0.34);
      }
      if (now) {
        const f = note(now.d);
        const dur = now.len * sx;
        if (part === 2) {
          A.ney(t, f, dur * 0.98, 0.075 * loud);
          if (now.len >= 4) A.santur(t + dur * 0.5, f * 2, 0.02);
        } else if (part === 1) {
          A.tar(t, f, 0.1 * loud);
          if (now.len >= 4) for (let i = 1; i < now.len; i++) A.tar(t + i * sx, f, 0.045);
        } else {
          A.santur(t, f, 0.095 * loud);
          A.santur(t + 0.012, f * 2, 0.036 * loud);
          // Long notes are kept alive with a roll of the hammers.
          if (now.len >= 4) for (let i = 1; i < now.len * 2 - 1; i++) A.santur(t + (i * sx) / 2, f, 0.016 + 0.014 * (i / now.len));
        }
      } else if (this.drone && part > 0 && st % 2 === 1) A.santur(t, mtof(base), 0.02);
    } else {
      // Six-eight for weddings.
      if (st === 0 || st === 6) A.kick(t, st ? 0.6 : 0.85, 0.22);
      if (st === 4 || st === 10) A.clap(t, 0.2);
      if (st % 2 === 0) A.hat(t, st % 6 === 4 ? 0.1 : 0.05, 0.03);
      if (bar > 1) {
        if (st === 2 || st === 8) A.tombak(t, 'bak', 0.2);
        if (st === 5 || st === 11) A.tombak(t, 'bak', 0.14);
        if (bar % 4 === 3 && st >= 6) A.tombak(t, st % 3 ? 'bak' : 'tom', 0.24);
      }
      const root = this.tune[bar][0].d % 7 === 3 ? 3 : bar % 4 === 2 ? -2 : 0;
      const low = note(root) / 4;
      if (st === 0 || st === 6 || st === 10) A.bass(t, st === 6 ? low * 1.5 : low, sx * 3.2, 'triangle', 520, 0.34);
      if ((st === 4 || st === 10) && part > 0) A.stab(t, [note(root), note(root) * 1.5], sx * 1.6, 0.028);
      if (now) {
        const f = note(now.d);
        if (part % 2) A.violin(t, f, now.len * sx * 0.96, 0.055 * loud);
        else A.pluck(t, f, Math.max(0.12, now.len * sx), 'sawtooth', 0.052 * loud, true);
      }
    }
  }

  setStation(i) {
    this.stationIndex = i;
    this.newSong();
    this.nextTime = this.ctx.currentTime + 0.1;
  }

  /** Called every frame. Keeps ~0.25 s of notes scheduled. */
  update(audible) {
    if (!audible) {
      this.nextTime = 0;
      return;
    }
    const ctx = this.ctx;
    if (this.nextTime < ctx.currentTime) this.nextTime = ctx.currentTime + 0.05;
    const S = this.station;
    const sixteenth = 60 / (S.bpm * (S.modes ? this.speed : 1)) / 4;
    const steps = S.steps || 16;
    while (this.nextTime < ctx.currentTime + 0.25) {
      const st = this.step % steps;
      const swing = st % 2 === 1 ? S.swing * sixteenth : 0;
      this.playStep(this.step, this.nextTime + swing, sixteenth);
      this.step++;
      this.nextTime += sixteenth;
      if (this.step >= this.bars * steps) {
        this.newSong();
        this.audio.onSong?.(S.name, this.title);
      }
    }
  }

  chordAt(bar) {
    const [deg, q] = this.prog[bar % this.prog.length];
    const root = this.station.root + this.transpose + deg;
    return { root, notes: QUALITIES[q].map((i) => root + i) };
  }

  scaleNote(degree, base) {
    const sc = this.station.scale;
    const o = Math.floor(degree / sc.length);
    const d = ((degree % sc.length) + sc.length) % sc.length;
    return base + o * 12 + sc[d];
  }

  playStep(step, t, sx) {
    const S = this.station;
    if (S.modes) return this.playPersian(step % S.steps, Math.floor(step / S.steps), t, sx);
    const st = step % 16;
    const bar = Math.floor(step / 16);
    const section = Math.floor(bar / 8) % 3; // 0 intro-ish, 1 main, 2 variation
    const chord = this.chordAt(bar);
    const A = this.audio;
    const lastBar = bar === this.bars - 1;
    const r = this.rand;
    if (S.id === 'neon') {
      if (st === 0 || st === 8 || (st === 10 && section === 2)) A.kick(t, 0.9);
      if (st === 4 || st === 12) A.snare(t, 0.55, 0.32);
      if (st % 2 === 0 && bar > 0) A.hat(t, 0.16, st % 4 === 2 ? 0.06 : 0.03);
      if (st % 2 === 0) A.bass(t, mtof(chord.root - 12 + (st % 4 === 2 ? 12 : 0)), sx * 1.8, 'sawtooth', 600, 0.28);
      if (st === 0) A.pad(t, chord.notes.map((n) => mtof(n + 12)), sx * 16, 0.07);
      if (section > 0) {
        const notes = chord.notes.concat([chord.notes[0] + 12]);
        const idx = this.arpShape === 0 ? st % notes.length : this.arpShape === 1 ? (notes.length - 1) - (st % notes.length) : [0, 2, 1, 3][st % 4] % notes.length;
        A.pluck(t, mtof(notes[idx] + 24), sx * 1.2, 'square', 0.035, true);
      }
      const m = (bar % 4 < 2 ? this.motif : this.motif2)[st];
      if (section !== 0 && m !== null && st % 2 === 0) A.lead(t, mtof(this.scaleNote(m + 7, S.root + this.transpose + 12)), sx * 2.2, 0.06);
    } else {
      if (st === 0 || st === 7 || (st === 10 && r() < 0.5)) A.kick(t, 0.6, 0.3);
      if (st === 4 || st === 12) A.snare(t, 0.32, 0.18, true);
      if (st % 2 === 0) A.hat(t, 0.07 + (st % 4 === 2 ? 0.03 : 0), 0.03);
      if (st === 0 || st === 8) A.bass(t, mtof(chord.root - 12 + (st === 8 && r() < 0.4 ? 7 : 0)), sx * 6, 'triangle', 500, 0.32);
      if (st === 0 || st === 6 || (st === 11 && section === 2)) A.epiano(t, chord.notes.map((n) => mtof(n + 12)), st === 0 ? sx * 10 : sx * 4, 0.05);
      const m = (bar % 4 < 2 ? this.motif : this.motif2)[st];
      if (m !== null && st % 2 === 0 && r() < 0.65) A.pluck(t, mtof(this.scaleNote(m + 5, S.root + this.transpose + 12)), sx * 4, 'triangle', 0.05, true);
      if (r() < 0.35) A.crackle(t);
    }
    if (lastBar && this.fill && st >= 12) A.snare(t, 0.3, 0.12);
  }
}
