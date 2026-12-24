import { B } from './HeroRig.js';

/**
 * Going down for good after a bullet. Each fall is made up on the spot from where the bullet hit
 * and where it came from, with chance in the timing, the turn and the limbs, so that no two look
 * the same: over backwards, crumpling, onto the knees and then the face, doubled up round the
 * belly, spun round, thrown forwards.
 *
 * A fall goes from standing through a middle pose (the knees give) to the pose on the ground:
 * lists of [bone, axis, angle], the height of the hips, and the tilt of the whole body.
 */
const rnd = (a, b) => a + Math.random() * (b - a);
const coin = () => (Math.random() < 0.5 ? 1 : -1);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Arms on the ground: out to the side, overhead or by the body, the elbow bent along the ground. */
function arm(side, face, spread = pick([0.35, 0.8, 1.25, 1.25, 2.3])) {
  const up = side > 0 ? B.upperArmL : B.upperArmR;
  return [
    [up, 0, face ? rnd(0.02, 0.1) : rnd(-0.12, 0.05)],
    [up, 2, side * (spread + rnd(-0.18, 0.22))],
    [up + 1, 0, face ? 0 : rnd(-0.35, -0.1)],
    [up + 1, 2, side * (spread > 2 ? rnd(-0.6, 0.3) : rnd(-0.2, 1.1))],
  ];
}
const leg = (side, thigh, out, knee) => {
  const up = side > 0 ? B.upperLegL : B.upperLegR;
  return [
    [up, 0, thigh],
    [up, 2, side * out],
    [up + 1, 0, knee],
  ];
};
/** Both knees giving way under the body. */
const buckled = (a) => [...leg(1, -a + rnd(-0.1, 0.1), 0.1, 2 * a), ...leg(-1, -a + rnd(-0.1, 0.1), 0.1, 2 * a)];
const kneeling = () => [...leg(1, rnd(-0.12, 0.05), 0.12, 1.5), ...leg(-1, rnd(-0.12, 0.05), 0.12, 1.5)];
const limp = (bend = 0.5) => [
  [B.spine, 0, bend],
  [B.neck, 0, 0.25],
  [B.head, 0, 0.35],
  [B.upperArmL, 0, rnd(-0.4, 0)],
  [B.upperArmL, 2, 0.2],
  [B.upperArmR, 0, rnd(-0.4, 0)],
  [B.upperArmR, 2, -0.2],
  [B.lowerArmL, 0, -0.5],
  [B.lowerArmR, 0, -0.5],
];

/** On their back: legs loose, perhaps a knee up, the head to one side. */
function onBack() {
  const up = Math.random() < 0.4 ? coin() : 0;
  const l = (s) => (s === up ? leg(s, rnd(-0.75, -0.45), rnd(0.05, 0.25), rnd(1, 1.35)) : leg(s, rnd(-0.12, 0), rnd(0.08, 0.34), rnd(0.05, 0.3)));
  return [...l(1), ...l(-1), ...arm(1, false), ...arm(-1, false), [B.head, 1, coin() * rnd(0.3, 0.9)], [B.head, 0, rnd(-0.1, 0.1)], [B.spine, 2, rnd(-0.14, 0.14)]];
}
/** On their face, the cheek on the ground. */
function onFace() {
  return [...leg(1, 0, rnd(0.05, 0.32), rnd(0.05, 0.3)), ...leg(-1, 0, rnd(0.05, 0.32), rnd(0.05, 0.3)), ...arm(1, true), ...arm(-1, true), [B.head, 1, coin() * rnd(0.7, 1.05)], [B.head, 0, -0.12], [B.spine, 2, rnd(-0.16, 0.16)], [B.spine, 0, -0.03]];
}
/** Curled up on one side (turn: which way they roll over). */
function curled(turn) {
  return [
    [B.hips, 1, turn * rnd(1.35, 1.5)],
    [B.spine, 0, rnd(0.3, 0.6)],
    [B.spine, 2, turn * -0.2],
    [B.head, 0, rnd(0.1, 0.35)],
    ...leg(1, rnd(-1.1, -0.5), 0.04, rnd(0.9, 1.5)),
    ...leg(-1, rnd(-1.1, -0.5), 0.04, rnd(0.9, 1.5)),
    [B.upperArmL, 0, rnd(-1.1, -0.6)],
    [B.upperArmR, 0, rnd(-1.1, -0.6)],
    // (The arm they lie on is drawn in.)
    [B.upperArmL, 2, turn > 0 ? -0.3 : 0.05],
    [B.upperArmR, 2, turn < 0 ? 0.3 : -0.05],
    [B.lowerArmL, 0, rnd(-1.4, -0.7)],
    [B.lowerArmR, 0, rnd(-1.4, -0.7)],
  ];
}

const BACK = -Math.PI / 2;
const FACE = Math.PI / 2;

/**
 * kind: { mid, midHip (m), at (s, when the middle pose is reached), hold (s), dur (s), end, endHip,
 * tilt, roll, spin (turn on the way down), lift (how high the body lies) }
 */
const KINDS = {
  /** Knocked over backwards. */
  back: () => ({ mid: [...buckled(0.35), ...limp(-0.15)], midHip: -0.06, at: 0.16, hold: 0, dur: rnd(0.62, 0.8), end: onBack(), endHip: -0.05, tilt: BACK, spin: rnd(-0.4, 0.4), lift: 0.13 }),
  /** The strings are cut: straight down, then over to one side or the other. */
  crumple: () => {
    const f = Math.random() < 0.5;
    return { mid: [...buckled(1.02), ...limp(0.55)], midHip: -0.4, at: 0.3, hold: 0, dur: rnd(0.68, 0.85), end: f ? onFace() : onBack(), endHip: -0.32, tilt: f ? FACE : BACK, spin: rnd(-0.9, 0.9), lift: 0.13 };
  },
  /** Down on the knees, a moment there, then forward onto the face. */
  kneel: () => ({ mid: [...kneeling(), ...limp(rnd(0.15, 0.5))], midHip: -0.42, at: 0.34, hold: rnd(0.08, 0.4), dur: rnd(0.9, 1.05), end: onFace(), endHip: -0.42, tilt: FACE, spin: rnd(-0.5, 0.5), lift: 0.13 }),
  /** Doubled up, down on the knees and over on one side. */
  fold: () => {
    const turn = coin();
    return {
      mid: [...kneeling(), [B.spine, 0, 0.95], [B.neck, 0, 0.2], [B.head, 0, 0.3], [B.upperArmL, 0, -0.75], [B.upperArmR, 0, -0.75], [B.upperArmL, 2, 0.05], [B.upperArmR, 2, -0.05], [B.lowerArmL, 0, -1.5], [B.lowerArmR, 0, -1.5]],
      midHip: -0.42, at: 0.4, hold: rnd(0.1, 0.35), dur: rnd(0.95, 1.1), end: curled(turn), endHip: -0.42, tilt: FACE, spin: rnd(-0.4, 0.4), lift: 0.25,
    };
  },
  /** Spun round by the bullet. side: the shoulder that is thrown back. */
  spin: (side) => ({ mid: [...buckled(0.6), ...limp(0.2), [B.spine, 1, side * 0.5]], midHip: -0.15, at: 0.24, hold: 0, dur: rnd(0.75, 0.9), ...(Math.random() < 0.6 ? { end: onFace(), tilt: FACE } : { end: onBack(), tilt: BACK }), endHip: -0.12, spin: side * rnd(1.3, 2.3), lift: 0.13 }),
  /** Thrown on their face from behind. */
  front: () => ({ mid: [...leg(1, -0.55, 0.05, 0.6), ...leg(-1, 0.25, 0.05, 0.7), [B.spine, 0, -0.25], [B.head, 0, -0.3], [B.upperArmL, 0, -0.9], [B.upperArmR, 0, -0.6], [B.upperArmL, 2, 0.5], [B.upperArmR, 2, -0.5], [B.lowerArmL, 0, -0.7], [B.lowerArmR, 0, -0.7]], midHip: -0.08, at: 0.16, hold: 0, dur: rnd(0.62, 0.78), end: onFace(), endHip: -0.05, tilt: FACE, spin: rnd(-0.5, 0.5), lift: 0.13 }),
};

/**
 * A fall for a bullet that hit `zone` on `side` (+1 their left), pushing along (px, pz) in the
 * body's own frame (+x their left, +z the way they face).
 */
export function makeFall(zone, side, px, pz) {
  const across = Math.abs(px) > 0.75;
  let kind;
  if (zone === 'head') kind = pick(pz > 0.4 ? ['front', 'crumple', 'crumple'] : ['back', 'crumple', 'crumple']);
  else if (zone === 'belly') kind = pick(['fold', 'fold', pz > 0.4 ? 'front' : 'kneel']);
  else if (zone === 'leg') kind = pick(['kneel', 'fold', 'crumple']);
  else if (zone === 'arm' || across) kind = pick(['spin', 'spin', 'crumple']);
  else kind = pick(pz > 0.4 ? ['front', 'front', 'kneel'] : ['back', 'back', 'spin', 'kneel']);
  // (Hit in front on the left, the left shoulder goes back: a turn to the left.)
  const turn = side ? side * (pz > 0 ? -1 : 1) : across ? Math.sign(px) : coin();
  return { kind, ...KINDS[kind](turn), t: 0, on: false };
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Adds the fall to a pose: set(bone, axis, angle) for each joint; returns hips height and tilt. */
export function poseFall(F, add) {
  const a = ease(F.t / F.at);
  const t0 = F.at + F.hold;
  const T = F.dur + F.hold;
  const u = Math.min(1, Math.max(0, (F.t - t0 * 0.8) / (T - t0 * 0.8)));
  // Heavy: slow to start, faster and faster, and a small bounce where it ends.
  const w = ease(u);
  const over = F.t - T;
  const bounce = over > 0 && over < 0.24 ? Math.sin((over / 0.24) * Math.PI) * 0.05 : 0;
  for (const [b, k, v] of F.mid) add(b, k, v * a * (1 - w));
  for (const [b, k, v] of F.end) add(b, k, v * w);
  return { hip: F.midHip * a * (1 - w) + F.endHip * w, tilt: F.tilt * (u ** 2.3 - bounce), down: u };
}
