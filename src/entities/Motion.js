// Keyframed motion: tracks of keys joined by smooth monotone curves, and the clips made of them.
//
// A track is [[time, value], ...] where value is a number or a vector. Between keys it follows a
// cubic Hermite curve whose slopes never overshoot (Fritsch-Carlson), so a hand that is told to
// stop somewhere stops there, and two close keys make a fast, snappy move.
//
// Angles follow the bones: hips / spine / chest yaw + turns the right shoulder forward, pitch +
// leans forward. Hands and elbows are given in the "fighter's frame": metres from the middle of
// the chest, x to their left, y up, z where they face, whatever the torso does meanwhile.

export class Track {
  constructor(keys, period = 0) {
    this.vec = Array.isArray(keys[0][1]);
    this.dim = this.vec ? keys[0][1].length : 1;
    this.period = period;
    let ks = keys;
    // A loop carries on over its ends: a few keys of the next and the last round are added.
    if (period) ks = [...keys.slice(-2).map(([t, v]) => [t - period, v]), ...keys, ...keys.slice(0, 2).map(([t, v]) => [t + period, v])];
    const n = ks.length;
    this.n = n;
    this.t = Float64Array.from(ks, (k) => k[0]);
    this.v = [];
    this.m = [];
    for (let d = 0; d < this.dim; d++) {
      const v = Float64Array.from(ks, (k) => (this.vec ? k[1][d] : k[1]));
      this.v.push(v);
      this.m.push(slopes(this.t, v));
    }
  }

  /** Value at time t (into `out` for vectors). */
  at(t, out) {
    if (this.period) t = ((t % this.period) + this.period) % this.period;
    const T = this.t;
    const n = this.n;
    let i = 0;
    let u = 0;
    let h = 1;
    if (t >= T[n - 1]) {
      i = n - 2;
      u = 1;
    } else if (t > T[0]) {
      while (i < n - 2 && T[i + 1] <= t) i++;
      h = T[i + 1] - T[i];
      u = (t - T[i]) / h;
    }
    if (u === 1) h = 0;
    const u2 = u * u;
    const u3 = u2 * u;
    const a = 2 * u3 - 3 * u2 + 1;
    const b = (u3 - 2 * u2 + u) * h;
    const c = 3 * u2 - 2 * u3;
    const e = (u3 - u2) * h;
    if (!this.vec) return a * this.v[0][i] + b * this.m[0][i] + c * this.v[0][i + 1] + e * this.m[0][i + 1];
    for (let d = 0; d < this.dim; d++) out[d] = a * this.v[d][i] + b * this.m[d][i] + c * this.v[d][i + 1] + e * this.m[d][i + 1];
    return out;
  }
}

/** Monotone cubic slopes; the ends are flat. */
function slopes(t, v) {
  const n = t.length;
  const m = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const h0 = t[i] - t[i - 1];
    const h1 = t[i + 1] - t[i];
    const d0 = (v[i] - v[i - 1]) / h0;
    const d1 = (v[i + 1] - v[i]) / h1;
    if (d0 * d1 <= 0) continue;
    const w1 = 2 * h1 + h0;
    const w2 = h1 + 2 * h0;
    m[i] = (w1 + w2) / (w1 / d0 + w2 / d1);
  }
  return m;
}

const clip = (tracks, period = 0) => {
  const c = {};
  for (const [k, keys] of Object.entries(tracks)) c[k] = new Track(keys, period);
  return c;
};

// ------------------------------------------------------------------ walking and running
// One cycle, 0 = the left heel comes down (the left foot is in front, so the left arm is behind).
// arm / elbow / wrist / shoulder are the left side's; the right side plays half a cycle later.
// Pelvis: `yaw` turns with the legs, `roll` drops the side of the swinging leg, `y` is the
// height. `twist` is the shoulders' turn against the pelvis, a little later than it.
const WALK = clip(
  {
    arm: [[0.02, 0.38], [0.14, 0.3], [0.28, 0.03], [0.4, -0.22], [0.52, -0.36], [0.64, -0.3], [0.78, -0.03], [0.9, 0.26]],
    out: [[0.0, 0.1], [0.26, 0.07], [0.52, 0.05], [0.76, 0.08]],
    elbow: [[0.05, -0.2], [0.28, -0.2], [0.47, -0.44], [0.58, -0.52], [0.76, -0.36], [0.9, -0.23]],
    wrist: [[0.08, 0.06], [0.34, -0.12], [0.6, -0.2], [0.85, 0.02]],
    shoulder: [[0.02, 0.09], [0.27, 0], [0.52, -0.09], [0.77, 0]],
    yaw: [[0.98, -0.13], [0.23, 0.0], [0.48, 0.13], [0.73, 0.0]].sort((a, b) => a[0] - b[0]),
    roll: [[0.04, 0.008], [0.16, 0.046], [0.32, 0.028], [0.54, -0.008], [0.66, -0.046], [0.82, -0.028]],
    y: [[0.06, -0.03], [0.3, 0.004], [0.4, -0.004], [0.56, -0.03], [0.8, 0.004], [0.9, -0.004]],
    x: [[0.05, 0.0], [0.3, 0.018], [0.55, 0.0], [0.8, -0.018]],
    twist: [[0.02, 0.16], [0.28, 0.01], [0.52, -0.16], [0.78, -0.01]],
    lean: [[0.05, 0.05], [0.3, 0.025], [0.55, 0.05], [0.8, 0.025]],
    nod: [[0.08, -0.03], [0.33, -0.01], [0.58, -0.03], [0.83, -0.01]],
  },
  1,
);
const RUN = clip(
  {
    arm: [[0.04, 0.62], [0.13, 0.6], [0.27, 0.2], [0.4, -0.36], [0.54, -0.66], [0.64, -0.6], [0.78, -0.12], [0.92, 0.46]],
    out: [[0.05, 0.2], [0.3, 0.1], [0.55, 0.02], [0.8, 0.12]],
    elbow: [[0.05, -1.55], [0.26, -1.22], [0.42, -1.5], [0.57, -1.84], [0.72, -1.55], [0.86, -1.36]],
    wrist: [[0.1, -0.02], [0.35, -0.16], [0.6, -0.2], [0.85, -0.08]],
    shoulder: [[0.04, 0.12], [0.29, 0], [0.54, -0.12], [0.79, 0]],
    yaw: [[0.0, -0.09], [0.22, 0.02], [0.5, 0.09], [0.72, -0.02]],
    roll: [[0.02, 0.0], [0.13, 0.05], [0.3, 0.01], [0.52, 0.0], [0.63, -0.05], [0.8, -0.01]],
    y: [[0.12, -0.066], [0.36, 0.004], [0.42, 0.006], [0.62, -0.066], [0.86, 0.004], [0.92, 0.006]],
    x: [[0.13, 0.008], [0.38, 0.0], [0.63, -0.008], [0.88, 0.0]],
    twist: [[0.04, 0.17], [0.29, 0.0], [0.54, -0.17], [0.79, 0.0]],
    lean: [[0.14, 0.17], [0.4, 0.12], [0.64, 0.17], [0.9, 0.12]],
    nod: [[0.17, 0.03], [0.42, -0.01], [0.67, 0.03], [0.92, -0.01]],
  },
  1,
);
const SPRINT = clip(
  {
    arm: [[0.04, 0.86], [0.12, 0.82], [0.27, 0.22], [0.4, -0.55], [0.54, -0.98], [0.62, -0.9], [0.78, -0.16], [0.92, 0.62]],
    out: [[0.05, 0.22], [0.3, 0.1], [0.55, 0.0], [0.8, 0.12]],
    elbow: [[0.05, -1.45], [0.25, -1.05], [0.42, -1.5], [0.56, -1.95], [0.72, -1.6], [0.86, -1.3]],
    wrist: [[0.1, 0.0], [0.6, -0.12]],
    shoulder: [[0.04, 0.17], [0.29, 0], [0.54, -0.17], [0.79, 0]],
    yaw: [[0.0, -0.13], [0.22, 0.02], [0.5, 0.13], [0.72, -0.02]],
    roll: [[0.02, 0.0], [0.12, 0.05], [0.3, 0.01], [0.52, 0.0], [0.62, -0.05], [0.8, -0.01]],
    y: [[0.1, -0.078], [0.33, -0.006], [0.4, -0.004], [0.6, -0.078], [0.83, -0.006], [0.9, -0.004]],
    x: [[0.13, 0.006], [0.63, -0.006]],
    twist: [[0.04, 0.24], [0.29, 0.0], [0.54, -0.24], [0.79, 0.0]],
    lean: [[0.12, 0.29], [0.38, 0.22], [0.62, 0.29], [0.88, 0.22]],
    nod: [[0.17, 0.03], [0.42, 0.0], [0.67, 0.03], [0.92, 0.0]],
  },
  1,
);

/** The swinging foot, 0 = it leaves the ground, 1 = it lands: how high (share of the lift). */
const SWING_WALK = new Track([[0, 0], [0.22, 0.72], [0.4, 1], [0.66, 0.62], [0.86, 0.38], [1, 0]]);
const SWING_RUN = new Track([[0, 0], [0.14, 0.44], [0.3, 0.92], [0.42, 1], [0.64, 0.62], [0.84, 0.22], [1, 0]]);
export const swingHeight = (u, run) => SWING_WALK.at(u) * (1 - run) + SWING_RUN.at(u) * run;
/** ... and how far it has travelled (it hangs back, whips through, then reaches). */
const TRAVEL_WALK = new Track([[0, 0], [0.1, 0.0], [0.5, 0.5], [0.86, 1.015], [1, 1]]);
const TRAVEL_RUN = new Track([[0, 0], [0.1, -0.035], [0.36, 0.26], [0.62, 0.74], [0.87, 1.05], [1, 1]]); // heel up under the hips
export const swingTravel = (u, run = 0) => TRAVEL_WALK.at(u) * (1 - run) + TRAVEL_RUN.at(u) * run;

/** Gait values at phase f, blended by speed (run, sprint 0..1). */
export function gait(name, f, run, sprint) {
  let v = run < 1 ? WALK[name].at(f) : 0;
  if (run > 0) {
    let r = RUN[name].at(f);
    if (sprint > 0) r += (SPRINT[name].at(f) - r) * sprint;
    v += (r - v) * run;
  }
  return v;
}

// ------------------------------------------------------------------ standing, setting off, stopping
/** Standing about: a breath (in quicker than out, then a rest), weight from foot to foot. */
export const BREATH = new Track([[0, 0], [1.25, 1], [1.5, 0.98], [3.0, 0.06], [3.7, 0]], 4.0);
export const WEIGHT = new Track([[0, -1], [3.4, -0.9], [4.3, 1], [8.1, 0.88]], 9.2);
export const GLANCE = new Track([[0, 0], [1.6, 0], [2.1, 0.55], [3.9, 0.5], [4.5, 0], [8.2, -0.05], [8.8, -0.6], [10.4, -0.5], [11, 0]], 15);

/**
 * What somebody does who has stood for a while with nothing in their hands: works the shoulders loose,
 * stretches the neck, opens and closes a fist, looks at the wrist. w is how much of it shows; the rest
 * is laid over the way they stand: [x, y, z] turns, fist = how far the right hand is closed.
 */
export const FIDGETS = [
  // Shoulders: up, back and down, twice.
  clip({
    w: [[0, 0], [0.3, 1], [2.5, 1], [2.9, 0]],
    clav: [[0, [0, 0, 0]], [0.35, [0, 0.14, 0.12]], [0.7, [0, -0.1, 0.2]], [1.05, [0, -0.24, 0.02]], [1.35, [0, 0.1, 0.06]], [1.7, [0, -0.08, 0.2]], [2.1, [0, -0.24, 0.02]], [2.9, [0, 0, 0]]],
    chest: [[0, 0], [0.4, 0.05], [1.05, -0.09], [1.4, 0.03], [2.1, -0.1], [2.9, 0]],
    head: [[0, [0, 0, 0]], [1.05, [-0.08, 0, 0.05]], [2.1, [-0.1, 0, -0.05]], [2.9, [0, 0, 0]]],
  }),
  // The neck: over to one side, round the front, over to the other.
  clip({
    w: [[0, 0], [0.4, 1], [2.8, 1], [3.3, 0]],
    clav: [[0, [0, 0, 0]], [1, [0, -0.05, -0.03]], [3.3, [0, 0, 0]]],
    chest: [[0, 0], [1.6, 0.03], [3.3, 0]],
    head: [[0, [0, 0, 0]], [0.6, [0.02, 0.1, 0.34]], [1.0, [0.06, 0.12, 0.38]], [1.6, [0.4, 0, 0.02]], [2.2, [0.04, -0.12, -0.36]], [2.6, [0.0, -0.1, -0.36]], [3.3, [0, 0, 0]]],
  }),
  // The right hand comes up, closes to a fist and opens again; the eyes are on it.
  clip({
    w: [[0, 0], [0.6, 1], [2.9, 1], [3.5, 0]],
    armR: [[0, [-0.42, 0.42, -0.06]], [3.5, [-0.42, 0.42, -0.06]]],
    elbowR: [[0, -1.35], [1.1, -1.5], [2.2, -1.42], [3.5, -1.2]],
    fist: [[0, 0.7], [0.7, 0.4], [1.15, 1.5], [1.7, 1.5], [2.1, 0.35], [2.5, 1.5], [3.0, 0.8], [3.5, 0.7]],
    head: [[0, [0, 0, 0]], [0.6, [0.32, -0.22, -0.04]], [2.8, [0.3, -0.2, -0.04]], [3.5, [0, 0, 0]]],
  }),
  // The left wrist: what time is it?
  clip({
    w: [[0, 0], [0.55, 1], [1.9, 1], [2.5, 0]],
    armL: [[0, [-0.5, -0.42, 0.1]], [2.5, [-0.5, -0.42, 0.1]]],
    elbowL: [[0, -1.5], [2.5, -1.5]],
    turnL: [[0, -0.5], [2.5, -0.5]],
    head: [[0, [0, 0, 0]], [0.55, [0.34, 0.26, 0.04]], [1.8, [0.33, 0.24, 0.04]], [2.5, [0, 0, 0]]],
  }),
];

/** Push-off: the chest drops forward and the arms pump before the legs have caught up. */
export const START = clip({
  spine: [[0, 0], [0.11, 0.15], [0.3, 0.05], [0.5, 0]],
  hipY: [[0, 0], [0.1, -0.045], [0.32, 0]],
  arm: [[0, 0], [0.12, 0.22], [0.34, 0]],
});
/** Stopping: the body carries on over the feet, sits back, settles. */
export const STOP = clip({
  spine: [[0, 0], [0.1, -0.13], [0.27, 0.07], [0.46, -0.012], [0.62, 0]],
  hipY: [[0, 0], [0.13, -0.075], [0.36, 0.006], [0.6, 0]],
  arm: [[0, 0], [0.13, -0.34], [0.34, 0.1], [0.6, 0]],
  head: [[0, 0], [0.14, 0.09], [0.34, -0.03], [0.55, 0]],
});
// ------------------------------------------------------------------ jumping
// 0 = the feet leave the ground, 1 = they touch it again. Thigh - = forward, knee + = bent, foot +
// = toes down; arm - = forward, out = away from the body.
/** From standing: both legs push, the arms throw the body up, the knees come up, the feet reach down. */
export const JUMP = clip({
  thigh: [[0, 0.1], [0.14, 0.04], [0.45, -0.72], [0.62, -0.74], [0.86, -0.4], [1, -0.3]],
  knee: [[0, 0.06], [0.14, 0.24], [0.45, 1.22], [0.62, 1.12], [0.86, 0.42], [1, 0.34]],
  foot: [[0, 0.85], [0.2, 0.75], [0.55, 0.35], [0.85, 0.12], [1, 0.02]],
  arm: [[0, -1.55], [0.12, -2.2], [0.24, -2.25], [0.52, -1.1], [0.8, -0.62], [1, -0.5]],
  out: [[0, 0.16], [0.3, 0.26], [0.62, 0.6], [0.86, 0.66], [1, 0.5]],
  elbow: [[0, -0.75], [0.18, -0.55], [0.5, -1.0], [0.85, -0.75], [1, -0.7]],
  spine: [[0, -0.05], [0.2, -0.08], [0.52, 0.2], [0.82, 0.14], [1, 0.2]],
  head: [[0, -0.2], [0.25, -0.12], [0.6, 0.1], [1, 0.12]],
});
/** From a run: off one foot (`trail`), the other knee (`lead`) drives up and lands first. */
export const LEAP = clip({
  thighLead: [[0, -0.95], [0.18, -1.3], [0.45, -1.2], [0.78, -0.82], [1, -0.52]],
  kneeLead: [[0, 1.35], [0.18, 1.4], [0.45, 1.02], [0.78, 0.4], [1, 0.24]],
  footLead: [[0, 0.1], [0.4, 0.2], [0.8, -0.02], [1, -0.1]],
  thighTrail: [[0, 0.46], [0.16, 0.6], [0.45, 0.4], [0.75, 0.24], [1, 0.12]],
  kneeTrail: [[0, 0.1], [0.16, 0.32], [0.45, 0.86], [0.75, 1.06], [1, 1.2]],
  footTrail: [[0, 0.8], [0.25, 0.7], [0.7, 0.45], [1, 0.4]],
  // (The arm on the side of the lead leg is the one behind.)
  armLead: [[0, 0.62], [0.2, 0.72], [0.5, 0.4], [0.8, 0.3], [1, 0.46]],
  armTrail: [[0, -1.0], [0.2, -1.3], [0.5, -0.86], [0.8, -0.6], [1, -0.62]],
  elbowLead: [[0, -1.35], [0.3, -1.05], [0.7, -0.95], [1, -1.3]],
  elbowTrail: [[0, -1.5], [0.3, -1.2], [0.7, -1.1], [1, -1.45]],
  out: [[0, 0.12], [0.3, 0.24], [0.65, 0.42], [1, 0.22]],
  spine: [[0, 0.1], [0.3, 0.06], [0.65, 0.2], [1, 0.2]],
  twist: [[0, 0.2], [0.5, 0.14], [1, 0.16]],
  head: [[0, -0.1], [0.4, -0.02], [1, 0.02]],
});
/** Coming down from a jump. */
export const LAND = new Track([[0, 0], [0.085, 1], [0.15, 0.95], [0.38, 0.14], [0.52, -0.03], [0.62, 0]]);
/** Getting up from the ground: onto the haunches, then up. */
export const RISE = clip({
  hipY: [[0, -0.55], [0.24, -0.44], [0.5, -0.12], [0.72, 0]],
  spine: [[0, 0.5], [0.24, 0.7], [0.5, 0.25], [0.75, 0]],
  arm: [[0, -0.5], [0.25, -0.75], [0.55, -0.1], [0.75, 0]],
});

// ------------------------------------------------------------------ taking a hit
// Shares of the blow over time. The head goes first, the chest is dragged after it, the knees give.
export const HIT = clip({
  head: [[0, 0], [0.045, 1], [0.1, 0.8], [0.25, 0.1], [0.36, -0.14], [0.56, 0]],
  chest: [[0, 0], [0.075, 1], [0.15, 0.86], [0.36, 0.12], [0.5, -0.08], [0.7, 0]],
  hips: [[0, 0], [0.11, 1], [0.22, 0.7], [0.46, 0.05], [0.7, 0]],
  arms: [[0, 0], [0.09, 1], [0.24, 0.75], [0.6, 0]],
});

// ------------------------------------------------------------------ fighting
/** Fists up: hands and elbow directions in the fighter's frame. */
/** Behind the forearms: fists by the temples, elbows in, the chin down. */
export const BLOCK = { handL: [0.105, 0.365, 0.31], handR: [-0.105, 0.35, 0.275], poleL: [0.16, -1, 0.1], poleR: [-0.16, -1, 0.1], spine: 0.16, hips: 0.1, y: -0.05 };
/** A blow on the raised arms (seconds after it), and a slip out of its way (0..1). */
export const JOLT = new Track([[0, 0], [0.05, 1], [0.14, 0.6], [0.34, 0]]);
export const SLIP = new Track([[0, 0], [0.24, 1], [0.5, 0.9], [1, 0]]);

export const GUARD = {
  hips: -0.24,
  spine: [0.1, 0.05, 0],
  handL: [0.075, 0.25, 0.33],
  handR: [-0.105, 0.22, 0.235],
  poleL: [0.42, -1, 0],
  poleR: [-0.42, -1, 0],
};
const GL = GUARD.handL;
const GR = GUARD.handR;
const PL = GUARD.poleL;
const PR = GUARD.poleR;
const TH = [0, 1, -0.3]; // the thumb side of the fist

/** The bat held ready by the right shoulder: middle of the grip, where the barrel points. */
export const BAT_READY = { hips: -0.26, spine: [0.08, -0.12, 0], grip: [-0.13, 0.17, 0.25], dir: [-0.16, 0.9, -0.36] };
const BG = BAT_READY.grip;
const BD = BAT_READY.dir;

// Strikes, in seconds. Wind-up, a fast blow, a slow way back. The drive climbs up the body: the
// back foot (heel) and the hips turn first, then the waist, the chest, and the arm last. hips /
// spine / chest are added to the stance; fwd is the pelvis over the feet, y its height.
export const STRIKES = {
  // Left straight.
  jabL: clip({
    hips: [[0, 0], [0.07, 0.09], [0.135, -0.2], [0.23, -0.17], [0.44, 0]],
    spine: [[0, [0, 0, 0]], [0.08, [-0.02, 0.09, 0]], [0.15, [0.08, -0.2, 0]], [0.24, [0.07, -0.16, 0]], [0.44, [0, 0, 0]]],
    chest: [[0, 0], [0.09, 0.07], [0.16, -0.2], [0.23, -0.16], [0.42, 0]],
    clavL: [[0, 0], [0.09, 0.08], [0.165, -0.26], [0.21, -0.22], [0.36, 0]],
    fwd: [[0, 0], [0.07, -0.02], [0.15, 0.055], [0.26, 0.04], [0.44, 0]],
    y: [[0, 0], [0.15, -0.025], [0.44, 0]],
    heelR: [[0, 0.1], [0.14, 0.4], [0.26, 0.3], [0.44, 0]],
    handL: [[0, GL], [0.085, [0.12, 0.2, 0.24]], [0.165, [0.03, 0.3, 0.7]], [0.19, [0.03, 0.3, 0.7]], [0.3, [0.07, 0.28, 0.46]], [0.42, GL]],
    poleL: [[0, PL], [0.165, [0.9, -0.8, 0]], [0.42, PL]],
    thumbL: [[0, TH], [0.085, TH], [0.165, [-1, 0.25, 0]], [0.23, [-1, 0.25, 0]], [0.42, TH]],
    handR: [[0, GR], [0.16, [-0.08, 0.27, 0.25]], [0.42, GR]],
  }),
  // Right straight, thrown from the back foot.
  jabR: clip({
    hips: [[0, 0], [0.09, -0.12], [0.175, 0.44], [0.27, 0.4], [0.54, 0]],
    spine: [[0, [0, 0, 0]], [0.1, [-0.02, -0.16, 0]], [0.19, [0.12, 0.3, 0]], [0.28, [0.11, 0.26, 0]], [0.54, [0, 0, 0]]],
    chest: [[0, 0], [0.11, -0.12], [0.2, 0.28], [0.28, 0.23], [0.5, 0]],
    clavR: [[0, 0], [0.12, -0.1], [0.205, 0.3], [0.26, 0.25], [0.44, 0]],
    fwd: [[0, 0], [0.09, -0.045], [0.19, 0.1], [0.3, 0.085], [0.54, 0]],
    y: [[0, 0], [0.1, -0.03], [0.2, -0.05], [0.54, 0]],
    heelR: [[0, 0], [0.08, 0], [0.17, 0.75], [0.3, 0.7], [0.5, 0]],
    handR: [[0, GR], [0.115, [-0.21, 0.18, 0.12]], [0.205, [-0.01, 0.31, 0.72]], [0.235, [-0.01, 0.3, 0.72]], [0.36, [-0.08, 0.26, 0.44]], [0.52, GR]],
    poleR: [[0, PR], [0.115, [-0.7, -0.9, -0.2]], [0.205, [-0.95, -0.7, 0]], [0.5, PR]],
    thumbR: [[0, TH], [0.115, TH], [0.205, [1, 0.25, 0]], [0.28, [1, 0.25, 0]], [0.5, TH]],
    handL: [[0, GL], [0.2, [0.12, 0.28, 0.25]], [0.5, GL]],
  }),
  // Left hook: loads to the left, then the hips whip round and carry a bent arm across.
  hook: clip({
    hips: [[0, 0.1], [0.12, 0.36], [0.225, -0.34], [0.33, -0.38], [0.64, 0]],
    spine: [[0, [0, 0, 0]], [0.13, [0.1, 0.26, -0.08]], [0.24, [0.05, -0.32, 0.05]], [0.34, [0.05, -0.36, 0.04]], [0.64, [0, 0, 0]]],
    chest: [[0, 0], [0.14, 0.2], [0.25, -0.3], [0.34, -0.34], [0.6, 0]],
    clavL: [[0, 0], [0.14, 0.16], [0.25, -0.24], [0.34, -0.2], [0.55, 0]],
    fwd: [[0, 0], [0.12, 0.02], [0.24, 0.05], [0.64, 0]],
    y: [[0, 0], [0.12, -0.07], [0.24, -0.03], [0.4, -0.03], [0.64, 0]],
    heelL: [[0, 0], [0.14, 0], [0.24, 0.6], [0.36, 0.55], [0.58, 0]],
    handL: [[0, GL], [0.14, [0.36, 0.13, 0.16]], [0.205, [0.4, 0.27, 0.36]], [0.25, [0.12, 0.31, 0.52]], [0.31, [-0.13, 0.3, 0.42]], [0.42, [-0.08, 0.27, 0.32]], [0.62, GL]],
    poleL: [[0, PL], [0.14, [1, -0.5, -0.3]], [0.22, [1, 0.12, -0.35]], [0.34, [0.9, 0.05, -0.2]], [0.6, PL]],
    handR: [[0, GR], [0.24, [-0.11, 0.29, 0.29]], [0.6, GR]],
  }),
  // Right uppercut: sinks onto the right leg, then legs, hips and back drive the fist up under the chin.
  upper: clip({
    hips: [[0, 0], [0.13, -0.2], [0.27, 0.42], [0.37, 0.4], [0.7, 0]],
    spine: [[0, [0, 0, 0]], [0.13, [0.2, -0.2, 0.12]], [0.275, [-0.08, 0.26, -0.05]], [0.38, [-0.1, 0.25, -0.05]], [0.7, [0, 0, 0]]],
    chest: [[0, 0], [0.14, -0.14], [0.28, 0.24], [0.38, 0.22], [0.64, 0]],
    clavR: [[0, 0], [0.14, -0.08], [0.28, 0.24], [0.38, 0.2], [0.6, 0]],
    fwd: [[0, 0], [0.13, 0.02], [0.28, 0.085], [0.42, 0.07], [0.7, 0]],
    y: [[0, 0], [0.13, -0.15], [0.21, -0.08], [0.29, 0.015], [0.42, 0], [0.7, 0]],
    heelR: [[0, 0], [0.13, 0.1], [0.28, 0.85], [0.42, 0.75], [0.66, 0]],
    handR: [[0, GR], [0.13, [-0.2, 0.0, 0.17]], [0.21, [-0.13, 0.05, 0.38]], [0.28, [-0.03, 0.32, 0.45]], [0.34, [0.01, 0.44, 0.36]], [0.47, [-0.05, 0.33, 0.3]], [0.68, GR]],
    poleR: [[0, PR], [0.13, [-0.6, -0.8, -0.5]], [0.28, [-0.4, -1, 0.05]], [0.38, [-0.35, -1, 0.15]], [0.68, PR]],
    thumbR: [[0, TH], [0.14, [-0.6, 0.6, -0.2]], [0.27, [-1, 0.1, 0.1]], [0.38, [-1, 0.1, 0]], [0.62, TH]],
    handL: [[0, GL], [0.26, [0.1, 0.27, 0.26]], [0.62, GL]],
  }),
  // Bat, both hands: from the right shoulder across to the left.
  batR: clip({
    hips: [[0, 0], [0.16, -0.24], [0.27, 0.42], [0.42, 0.56], [0.8, 0]],
    spine: [[0, [0, 0, 0]], [0.17, [0, -0.28, 0.05]], [0.3, [0.12, 0.34, -0.04]], [0.44, [0.1, 0.46, -0.05]], [0.8, [0, 0, 0]]],
    chest: [[0, 0], [0.18, -0.26], [0.32, 0.3], [0.44, 0.42], [0.78, 0]],
    fwd: [[0, 0], [0.16, -0.06], [0.3, 0.09], [0.45, 0.08], [0.8, 0]],
    y: [[0, 0], [0.17, -0.03], [0.31, -0.06], [0.8, 0]],
    heelR: [[0, 0], [0.17, 0], [0.29, 0.7], [0.46, 0.75], [0.74, 0]],
    grip: [[0, BG], [0.18, [-0.29, 0.21, 0.04]], [0.255, [-0.2, 0.08, 0.3]], [0.32, [0.0, 0.04, 0.47]], [0.38, [0.2, 0.09, 0.38]], [0.48, [0.29, 0.19, 0.15]], [0.8, BG]],
    dir: [[0, BD], [0.18, [-0.12, 0.78, -0.62]], [0.255, [-0.94, 0.26, -0.2]], [0.32, [-0.12, 0.02, 1]], [0.38, [0.9, 0.05, 0.42]], [0.48, [0.62, 0.42, -0.66]], [0.62, [0.2, 0.9, -0.4]], [0.8, BD]],
  }),
  // ... back again from the left.
  batL: clip({
    hips: [[0, 0.3], [0.14, 0.58], [0.26, 0.02], [0.4, -0.2], [0.8, 0]],
    spine: [[0, [0, 0.2, 0]], [0.15, [0.04, 0.42, -0.05]], [0.29, [0.1, -0.14, 0.03]], [0.42, [0.06, -0.3, 0.05]], [0.8, [0, 0, 0]]],
    chest: [[0, 0.15], [0.16, 0.4], [0.31, -0.18], [0.42, -0.34], [0.78, 0]],
    fwd: [[0, 0.02], [0.15, 0.0], [0.3, 0.07], [0.8, 0]],
    y: [[0, 0], [0.16, -0.05], [0.31, -0.03], [0.8, 0]],
    heelL: [[0, 0], [0.16, 0], [0.29, 0.45], [0.44, 0.45], [0.7, 0]],
    grip: [[0, [0.12, 0.18, 0.26]], [0.16, [0.3, 0.2, 0.1]], [0.24, [0.2, 0.09, 0.33]], [0.31, [-0.01, 0.05, 0.47]], [0.37, [-0.22, 0.09, 0.34]], [0.48, [-0.31, 0.18, 0.09]], [0.8, BG]],
    dir: [[0, [0.3, 0.8, -0.5]], [0.16, [0.42, 0.62, -0.68]], [0.24, [0.95, 0.2, 0.05]], [0.31, [0.12, 0.02, 1]], [0.37, [-0.93, 0.05, 0.36]], [0.48, [-0.7, 0.4, -0.6]], [0.8, BD]],
  }),
  // Overhead, with the whole back in it.
  batDown: clip({
    hips: [[0, 0], [0.2, -0.04], [0.33, 0.22], [0.5, 0.24], [0.92, 0]],
    spine: [[0, [0, 0, 0]], [0.2, [-0.3, 0.02, 0]], [0.34, [0.34, 0.1, 0]], [0.44, [0.46, 0.1, 0]], [0.92, [0, 0, 0]]],
    chest: [[0, 0], [0.22, 0.05], [0.35, 0.05], [0.92, 0]],
    fwd: [[0, 0], [0.2, -0.05], [0.34, 0.11], [0.5, 0.1], [0.92, 0]],
    y: [[0, 0], [0.12, -0.03], [0.23, 0.012], [0.36, -0.12], [0.5, -0.13], [0.92, 0]],
    heelR: [[0, 0], [0.18, 0.2], [0.32, 0.8], [0.55, 0.75], [0.84, 0]],
    grip: [[0, BG], [0.21, [-0.03, 0.6, 0.2]], [0.285, [-0.01, 0.5, 0.38]], [0.35, [0, 0.13, 0.49]], [0.42, [0.01, -0.13, 0.4]], [0.54, [0.0, -0.14, 0.37]], [0.92, BG]],
    dir: [[0, BD], [0.21, [-0.08, 0.62, -0.78]], [0.285, [0, 0.95, 0.3]], [0.35, [0, 0.02, 1]], [0.42, [0.03, -0.62, 0.78]], [0.54, [0.0, -0.6, 0.8]], [0.72, [-0.12, 0.5, 0.75]], [0.92, BD]],
  }),
};
