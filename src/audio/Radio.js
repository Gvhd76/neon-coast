// Procedural radio: three original stations whose songs are composed on the fly from chord
// progressions, drum patterns and generated melodies (no samples, nothing licensed).

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const QUALITIES = {
  m: [0, 3, 7],
  M: [0, 4, 7],
  m7: [0, 3, 7, 10],
  M7: [0, 4, 7, 11],
  7: [0, 4, 7, 10],
  m9: [0, 3, 7, 10, 14],
};

export const STATIONS = [
  {
    id: 'neon',
    name: 'NEON FM 88.1',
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
    songs: ['Pink Horizon', 'Midnight Overdrive', 'Chrome Palms', 'Ocean Drive Lights', 'Laser Tide', 'Neon Heartline', 'Afterglow Avenue', 'Starlite Motel'],
  },
  {
    id: 'chill',
    name: 'COAST CHILL 94.5',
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
    songs: ['Salt & Static', 'Lazy Lifeguard', 'Boardwalk Rain', 'Sunday Pier', 'Coffee at Dusk', 'Tidepool Tapes', 'Palm Shade', 'Low Tide Letters'],
  },
  {
    id: 'pulse',
    name: 'PULSE 101.3',
    bpm: 122,
    swing: 0,
    root: 43, // G
    scale: [0, 2, 3, 5, 7, 9, 10],
    progressions: [
      [[0, 'm7'], [5, 'm7'], [3, 'M7'], [10, '7']],
      [[0, 'm9'], [8, 'M7'], [10, '7'], [5, 'm7']],
      [[0, 'm7'], [3, 'M7'], [5, 'm7'], [7, 'm7']],
    ],
    songs: ['Concrete Sunrise', 'Marina Groove', 'Heatwave 101', 'Late Checkout', 'Downtown Motion', 'Signal Green', 'Rooftop Pool', 'Night Shift Disco'],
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
    const sixteenth = 60 / S.bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.25) {
      const st = this.step % 16;
      const swing = st % 2 === 1 ? S.swing * sixteenth : 0;
      this.playStep(this.step, this.nextTime + swing, sixteenth);
      this.step++;
      this.nextTime += sixteenth;
      if (this.step >= this.bars * 16) {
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
    } else if (S.id === 'chill') {
      if (st === 0 || st === 7 || (st === 10 && r() < 0.5)) A.kick(t, 0.6, 0.3);
      if (st === 4 || st === 12) A.snare(t, 0.32, 0.18, true);
      if (st % 2 === 0) A.hat(t, 0.07 + (st % 4 === 2 ? 0.03 : 0), 0.03);
      if (st === 0 || st === 8) A.bass(t, mtof(chord.root - 12 + (st === 8 && r() < 0.4 ? 7 : 0)), sx * 6, 'triangle', 500, 0.32);
      if (st === 0 || st === 6 || (st === 11 && section === 2)) A.epiano(t, chord.notes.map((n) => mtof(n + 12)), st === 0 ? sx * 10 : sx * 4, 0.05);
      const m = (bar % 4 < 2 ? this.motif : this.motif2)[st];
      if (m !== null && st % 2 === 0 && r() < 0.65) A.pluck(t, mtof(this.scaleNote(m + 5, S.root + this.transpose + 12)), sx * 4, 'triangle', 0.05, true);
      if (r() < 0.35) A.crackle(t);
    } else {
      if (st % 4 === 0) A.kick(t, 0.95);
      if ((st === 4 || st === 12) && bar > 1) A.clap(t, 0.32);
      if (st % 4 === 2) A.hat(t, 0.14, 0.16);
      else if (st % 2 === 1 && section > 0) A.hat(t, 0.05, 0.03);
      if (st % 4 === 2 || (st === 15 && section === 2)) A.bass(t, mtof(chord.root - 12), sx * 1.6, 'sawtooth', 380, 0.3);
      if ([3, 6, 10].includes(st) && bar > 1) A.stab(t, chord.notes.map((n) => mtof(n + 12)), sx * 1.4, 0.05);
      const m = this.motif[st];
      if (section === 2 && m !== null && st % 2 === 0) A.pluck(t, mtof(this.scaleNote(m + 7, S.root + this.transpose + 12)), sx * 1.5, 'square', 0.03, true);
    }
    if (lastBar && this.fill && st >= 12) A.snare(t, 0.3, 0.12);
  }
}
