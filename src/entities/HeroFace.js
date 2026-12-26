import * as THREE from 'three';
import { FACE } from '../config/tuning.js';

// The hero's face is alive: he blinks, his eyes wander, he narrows them over a gun, bares his teeth
// at a blow, pants after a sprint. The head has a single bone, so all of this happens in the vertex
// shader: a small table (assets/hero.glb, made by tools/hero/expr.py) says how far each vertex of the
// head goes for every expression, and the expressions are mixed by the numbers below.

export const MOVES = ['blink', 'squint', 'brows', 'open', 'smile', 'pain', 'round', 'frown', 'press', 'worry', 'wide'];
const M = Object.fromEntries(MOVES.map((n, i) => [n, i]));

/** What each state of mind does to the face (`lid`: how far the upper lids hang). */
export const MOODS = {
  neutral: {},
  smile: { smile: 0.85, brows: 0.12 },
  anger: { frown: 1, squint: 0.3, press: 0.45 },
  pain: { pain: 0.85, worry: 0.35, open: 0.04 },
  fear: { worry: 1, wide: 0.8, brows: 0.3, open: 0.28 },
  surprise: { brows: 1, wide: 0.75, open: 0.5 },
  fatigue: { worry: 0.4, open: 0.08, lid: 0.26 },
  focus: { squint: 0.62, frown: 0.2, press: 0.3 },
};
const NAMES = Object.keys(MOODS);

/** Shared by the hero's materials: how much of each expression, and where the eyes look (right, up; radians). */
export const HERO_FACE = { moves: { value: new Float32Array(MOVES.length) }, gaze: { value: new THREE.Vector2() }, table: { value: null }, on: { value: 0 } };

const WIDTH = 256;

/** The table of the asset (count x moves x 3 numbers, 1/100 mm) as a texture. */
export function faceTable(array, count) {
  const n = count * MOVES.length;
  const h = Math.ceil(n / WIDTH);
  const d = new Float32Array(4 * WIDTH * h);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) d[4 * i + k] = array[3 * i + k] * 1e-5;
  const t = new THREE.DataTexture(d, WIDTH, h, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  HERO_FACE.table.value = t;
  HERO_FACE.on.value = 1;
}

export function faceUniforms(sh) {
  sh.uniforms.uMoves = HERO_FACE.moves;
  sh.uniforms.uMoveTable = HERO_FACE.table;
  sh.uniforms.uFaceOn = HERO_FACE.on;
}
export const FACE_PARS = `
attribute float fid;
uniform highp sampler2D uMoveTable;
uniform float uMoves[${MOVES.length}];
uniform float uFaceOn;
vec3 faceMove() {
	vec3 d = vec3(0.0);
	if (abs(fid) < 0.5 || uFaceOn < 0.5) return d;
	int at = int(abs(fid) + 0.5) * ${MOVES.length};
	for (int i = 0; i < ${MOVES.length}; i++) {
		if (uMoves[i] > 0.002) { int k = at + i; d += uMoves[i] * texelFetch(uMoveTable, ivec2(k % ${WIDTH}, k / ${WIDTH}), 0).xyz; }
	}
	return d;
}`;

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Decides what the face does, from what the body does. */
export class FaceMotion {
  constructor(rnd = Math.random) {
    this.rnd = rnd;
    this.w = new Float32Array(MOVES.length); // (eased, without the blink)
    this.to = new Float32Array(MOVES.length);
    this.blinkT = 9;
    this.nextBlink = 1.5;
    this.gx = this.gy = 0;
    this.lookX = this.lookY = 0;
    this.nextLook = 1;
    this.breath = 0; // out of breath, 0..1
    this.time = 0;
    this.painT = 9;
    this.moodT = 4;
    this.idle = null; // what crosses his mind while he stands about
    this.mood = 'neutral';
    this.feel = new Float32Array(NAMES.length); // how much of each mood shows
    this.headX = this.headY = 0; // the head following the eyes (radians, left and up)
    this.farX = 0; // how far off he looks in his idle moments
  }

  /** s: the animation state; a: the animator (turning, blows, breath). */
  update(dt, s, a) {
    const { to, w, rnd } = this;
    this.time += dt;
    to.fill(0);
    const dead = s.mode === 'dead';
    const down = s.mode === 'down' || s.mode === 'knocked';
    // Out of breath from running, and it takes a while to get it back.
    const pace = s.mode === 'locomotion' ? clamp01(((s.speed || 0) - 4.6) / 2.4) : 0;
    this.breath += clamp01(dt / (pace > this.breath ? FACE.tire : FACE.rest)) * (pace > this.breath ? 1 : -1) * (pace > this.breath ? pace : 1);
    this.breath = clamp01(this.breath);
    if (this.breath > 0.02) {
      const puff = 1 - (a?.lung ?? 0.5); // (out through the mouth)
      to[M.open] += this.breath * (0.16 + 0.24 * puff);
      to[M.brows] += this.breath * 0.18 * puff;
    }
    const aim = s.aim ? 1 : 0;
    const fight = s.guard ? 1 : 0;
    // Throwing himself into a blow, a jump or a landing.
    const hard = s.atk ? 1 : s.mode === 'air' ? 0.45 : a.landT < 0.3 ? 0.6 * a.landK : 0;
    if (hard) {
      to[M.pain] += 0.55 * hard;
      to[M.open] += 0.22 * hard;
    }
    // Hit: a grimace that fades.
    if (a.hitT < this.painT) this.hurt = Math.min(1, a.hitK || 1);
    this.painT = a.hitT;
    if (a.hitT < 0.9) {
      const k = (this.hurt || 1) * (1 - clamp01((a.hitT - 0.25) / 0.65));
      to[M.pain] += k;
      to[M.open] += 0.35 * k;
    }
    if (down) {
      to[M.pain] += 0.7;
      to[M.open] += 0.2;
    }
    if (s.limp > 0.05) to[M.pain] += 0.4 * s.limp;
    // Standing about: now and then a thought crosses the face.
    const calm = !aim && !fight && !hard && !down && !dead && this.breath < 0.2;
    if ((this.moodT -= dt) < 0) {
      this.idle = calm ? [null, 'surprise', 'smile', 'focus'][Math.floor(rnd() * 4)] : null;
      this.moodT = this.idle ? 1.2 + rnd() * 1.6 : 3 + rnd() * 5;
    }
    // One mood at a time, and each melts into the next: a start is quick, the rest takes its time.
    this.mood = dead ? 'neutral' : aim ? 'focus' : s.mood || (fight ? 'anger' : down ? 'pain' : this.breath > 0.4 ? 'fatigue' : (calm && this.idle) || 'neutral');
    let lids = 0;
    for (let i = 0; i < NAMES.length; i++) {
      const n = NAMES[i];
      const on = n === this.mood ? (n === this.idle && calm ? 0.55 : 1) : 0;
      this.feel[i] = damp(this.feel[i], on, on > this.feel[i] ? FACE.mood[n === 'surprise' ? 2 : 0] : FACE.mood[1], dt);
      const f = this.feel[i];
      if (f < 0.004) continue;
      const mix = MOODS[n];
      for (const k in mix) k === 'lid' ? (lids += mix[k] * f) : (to[M[k]] += mix[k] * f);
    }
    if (dead) {
      to.fill(0);
      to[M.open] = 0.18;
    }
    for (let i = 0; i < w.length; i++) w[i] = damp(w[i], Math.min(1.1, to[i]), to[i] > w[i] ? 16 : 6, dt);
    // The eyes go first, in quick jumps from one thing to the next: to somebody (s.lookAt), towards a turn, or
    // here and there. What is more than a glance aside the head goes after, and the eyes give way again.
    const T = !dead && !down && s.lookAt;
    const o = a.owner;
    let tx = 0;
    let ty = 0;
    if (T && o) {
      tx = Math.atan2(T.x - o.x, T.z - o.z) - o.heading;
      tx = Math.atan2(Math.sin(tx), Math.cos(tx));
      ty = Math.atan2(T.y - (o.y + 1.62), Math.hypot(T.x - o.x, T.z - o.z));
      if (Math.abs(tx) > FACE.look[2]) tx = ty = 0; // (behind him)
    }
    if ((this.nextLook -= dt) < 0) {
      this.nextLook = 0.5 + rnd() * rnd() * 3.5;
      const far = aim || fight ? 0.03 : tx ? 0.05 : calm && rnd() < 0.3 ? 0.62 : 0.2;
      this.lookX = (rnd() * 2 - 1) * far;
      this.lookY = (rnd() * 2 - 1) * Math.min(0.2, far) * 0.35;
      if (!aim && Math.abs(this.lookX - this.farX) > 0.16 && rnd() < 0.5) this.nextBlink = 0;
      this.farX = this.lookX;
    }
    const turn = Math.max(-0.35, Math.min(0.35, (a.turnSm || 0) * 0.16));
    const x = dead ? 0 : tx + this.lookX + turn;
    const y = dead ? -0.1 : ty + this.lookY;
    const follow = !aim && !dead && !down && !hard;
    const past = (v, m) => Math.sign(v) * Math.max(0, Math.abs(v) - m);
    this.headX = damp(this.headX, follow ? Math.max(-FACE.look[1], Math.min(FACE.look[1], past(x - turn, 0.12) * FACE.look[0])) : 0, 5, dt);
    this.headY = damp(this.headY, follow ? Math.max(-0.4, Math.min(0.35, past(y, 0.08) * FACE.look[0])) : 0, 5, dt);
    this.gx = damp(this.gx, Math.max(-0.5, Math.min(0.5, x - this.headX)), 30, dt);
    this.gy = damp(this.gy, Math.max(-0.35, Math.min(0.3, y - this.headY)), 30, dt);
    // Blinks: a sixth of a second, sometimes two in a row, rarer over the sights.
    this.blinkT += dt;
    if ((this.nextBlink -= dt) < 0) {
      this.blinkT = 0;
      this.nextBlink = rnd() < 0.15 ? 0.28 : (FACE.blink[0] + rnd() * (FACE.blink[1] - FACE.blink[0])) * (aim ? 1.8 : 1);
    }
    const u = this.blinkT / FACE.blinkTime;
    let lid = u < 0.35 ? u / 0.35 : u < 0.5 ? 1 : u < 1 ? 1 - (u - 0.5) / 0.5 : 0;
    lid = lid * lid * (3 - 2 * lid);
    if (dead) lid = Math.max(lid, clamp01((this.deadT = (this.deadT || 0) + dt) - 0.6));
    else this.deadT = 0;
    // The upper lid follows the eye down.
    const rest = Math.max(0, FACE.lid + lids - this.gy * 0.8);
    const out = (this.out = HERO_FACE.moves.value);
    out.set(w);
    out[M.blink] = Math.max(lid, Math.min(1, rest)) * (1 - 0.35 * Math.min(1, w[M.squint]) * (1 - lid));
    HERO_FACE.gaze.value.set(this.gx, this.gy);
  }
}
