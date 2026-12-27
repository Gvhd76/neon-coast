import * as THREE from 'three';
import { B } from './HeroRig.js';
import { clamp, lerp } from '../core/math.js';
import { FEEL, HOLD } from '../config/weapons.js';
import { GRIPS } from '../combat/guns/grips.js';
import { GunMotion } from '../combat/guns/GunMotion.js';
import { HERO_GRIP } from './HeroModel.js';

// A gun in somebody's hands.
//
// The legs, the back and the swing of the arms come from the animator. This decides where the gun
// is (in the shoulder, lowered, across the chest on the run, in front of the chest while loading,
// folded up at a wall, or hanging in the right hand), and once the back has its final pose for the
// frame the arms are solved so that both hands lie on the gun exactly as fitted (guns/grips.js),
// whatever the body does. The holds blend by weight, so changing from one to another never jumps.
//
// Everything is worked out in the frame of the chest, in body units; "level" below is the frame
// of the character: +z where they face, +y up, +x to their left.

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;
const X = new V3(1, 0, 0);
const Y = new V3(0, 1, 0);
const Z = new V3(0, 0, 1);
const TAU = Math.PI * 2;
const ease = (x) => {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
};
/** 0 before a, 1 after b, eased. */
const ramp = (x, a, b) => ease((x - a) / (b - a));

const HOLDS = ['carry', 'ready', 'aim', 'run', 'load', 'wall', 'cover', 'blind'];
const SPEED = { carry: 17, ready: 15, aim: 21, run: 12, load: 17, wall: 19, cover: 15, blind: 17 };

const euler = new THREE.Euler();
const eq = (x, y, z, order = 'YXZ') => new Q4().setFromEuler(euler.set(x, y, z, order));

const _mq = new Q4();
/** A place and a turn. */
export class Pose {
  constructor(p = null, q = null) {
    this.p = p || new V3();
    this.q = q || new Q4();
  }
  copy(o) {
    this.p.copy(o.p);
    this.q.copy(o.q);
    return this;
  }
  mix(a, b, t) {
    // (Either of them may be this one.)
    _mq.copy(b.q);
    this.p.lerpVectors(a.p, b.p, t);
    this.q.copy(a.q).slerp(_mq, t);
    return this;
  }
}

/** Turn of a hand whose fingers point along f and whose palm faces n (sd +1 left, -1 right). */
export function handTurn(f, n, sd) {
  const F = new V3(...f).normalize();
  const N = new V3(...n);
  N.addScaledVector(F, -N.dot(F)).normalize();
  const bx = N.multiplyScalar(-sd);
  const by = F.negate();
  return new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bx, by, new V3().crossVectors(bx, by)));
}

const mm = (x, y, z) => new V3(x / 1000, y / 1000, z / 1000);
export const curl = (f1, f2, tip, i1, i2, t) => ({ f: [f1, f2], tip, i: [i1, i2, 0], t });
const OPEN = curl(0.35, 0.4, 0.2, 0.25, 0.35, [0, 0.1, -0.1, 0.1]);
const FIST = curl(0.95, 1.15, 0.7, 0.9, 1.1, [0.5, -0.3, 0.1, 0.5]);

/** What the left hand does with every gun while loading, in the gun's frame. */
const WORK = {};
function workOf(id, model) {
  if (WORK[id]) return WORK[id];
  const P = model.points;
  const at = (a, x, y, z) => new V3(a[0] + x / 1000, a[1] + y / 1000, a[2] + z / 1000);
  const W = {};
  if (id === 'pistol') W.mag = { q: handTurn([-0.35, 0.25, 0.9], [-0.35, 0.95, 0], 1), k: at(P.mag, 14, -26, -14), g: curl(0.75, 0.8, 0.5, 0.6, 0.8, [0.1, -0.2, 0, 0.3]) };
  else if (id === 'rpg') W.mag = { q: new Q4(...GRIPS.rpg.L.q).normalize(), k: new V3(GRIPS.rpg.L.k[0], GRIPS.rpg.L.k[1], P.mag[2]), g: GRIPS.rpg.L };
  else if (P.mag && id !== 'revolver') W.mag = { q: handTurn([-0.3, 0.12, 0.95], [-0.95, 0.1, -0.3], 1), k: at(P.mag, id === 'sniper' ? 30 : 27, id === 'sniper' ? -14 : -8, 4), g: curl(0.75, 0.95, 0.5, 0.7, 0.95, [-0.2, -0.2, 0, 0.4]) };
  if (id === 'pistol') W.charge = { q: handTurn([-0.78, 0.12, 0.6], [-0.45, -0.88, 0], 1), k: at(P.charge, 24, 18, -10), g: curl(0.7, 1.0, 0.5, 0.7, 1.0, [0.1, 0.3, -0.2, 0.5]) };
  else if (id === 'smg' || id === 'rifle') W.charge = { q: handTurn([-0.5, 0.3, 0.82], [-0.85, 0.05, -0.5], 1), k: at(P.charge, 30, -10, -36), g: curl(0.75, 1.1, 0.5, 0.65, 1.0, [0, 0, 0, 0.4]) };
  else if (id === 'sniper' || model.rightCharge) W.charge = { q: handTurn([0.32, 0.2, 0.93], [0.93, 0.15, -0.35], -1), k: at(P.charge, -20, -10, -38), g: curl(0.7, 0.9, 0.4, 0.6, 0.8, [0.1, 0, 0, 0.4]) };
  if (id === 'revolver') {
    W.drum = { q: handTurn([-0.35, 0.12, 0.95], [-0.75, 0.65, 0.1], 1), k: at(P.eject, 26, -20, -22), g: curl(0.65, 0.75, 0.5, 0.6, 0.7, [0.1, 0, -0.2, 0.3]) };
    W.seat = { q: handTurn([-0.12, -0.1, 1], [-0.35, -0.92, -0.05], 1), k: at(P.mag, 4, 26, -30), g: curl(0.55, 0.45, 0.3, 0.5, 0.45, [0.5, 0.25, 0, 0.2]) };
  }
  if (model.pump) W.port = { q: handTurn([-0.32, 0.18, 0.95], [-0.2, 0.98, -0.1], 1), k: at(P.load, 10, -34, -52), g: curl(0.45, 0.5, 0.3, 0.4, 0.5, [0.1, -0.3, 0, 0.2]) };
  return (WORK[id] = W);
}

/** Where a gun is worn: which bone, where its grip is and how it is turned (bone's frame). */
export const WORN = {
  hipR: { bone: B.hips, p: new V3(-0.2, 0.055, 0.0), q: eq(Math.PI / 2 - 0.06, 0, 0).multiply(eq(0, 0, -0.1)) },
  hipL: { bone: B.hips, p: new V3(0.2, 0.055, 0.0), q: eq(Math.PI / 2 - 0.06, 0, 0).multiply(eq(0, 0, 0.1)) },
  // Slung on the back, the butt over the right shoulder, the muzzle down to the left (and the other way round).
  backR: { bone: B.spine3, p: new V3(-0.1, 0.2, -0.122), q: handSling(1) },
  backL: { bone: B.spine3, p: new V3(0.1, 0.2, -0.168), q: handSling(-1) },
  // With a backpack: strapped to its sides, the butt up beside the shoulder blade.
  packR: { bone: B.spine3, p: new V3(-0.197, 0.17, -0.2), q: strapped(1) },
  packL: { bone: B.spine3, p: new V3(0.2, 0.17, -0.2), q: strapped(-1) },
};
/** Barrel down along the side of the pack, the sights to the front. */
function strapped(s) {
  const z = new V3(0.05 * s, -0.995, -0.02).normalize();
  const x = new V3().crossVectors(new V3(0, 0, 1), z).normalize();
  return new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new V3().crossVectors(z, x), z));
}
/** Barrel down across the back, the left side of the gun against it. */
function handSling(s) {
  const z = new V3(0.62 * s, -0.78, 0.03).normalize(); // barrel
  const x = new V3(0, 0, s > 0 ? 1 : -1); // the side that lies against the back
  x.addScaledVector(z, -x.dot(z)).normalize();
  return new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new V3().crossVectors(z, x), z));
}

/** Damped spring that is hit by a shot: x and its speed, exact for any time step. */
class Kick {
  constructor() {
    this.x = this.v = 0;
  }
  hit(peak, w) {
    this.v += peak * w * Math.E;
  }
  step(dt, w) {
    const c = this.v + w * this.x;
    const e = Math.exp(-w * dt);
    this.x = (this.x + c * dt) * e;
    this.v = (this.v - w * c * dt) * e;
  }
}

// Scratch.
const _a = new V3();
const _b = new V3();
const _c = new V3();
const _d = new V3();
const _u0 = new V3();
const _w0 = new V3();
const _v0 = new V3();
const _u1 = new V3();
const _w1 = new V3();
const _v1 = new V3();
const _h = new V3();
const _pole = new V3();
const _q = new Q4();
const _q2 = new Q4();
const _q3 = new Q4();
const _qi = new Q4();
const _M0 = new THREE.Matrix4();
const _M1 = new THREE.Matrix4();
const _e = new THREE.Euler();
const _gun = new Pose();
const _pp = new Pose();
const _work = new Pose();
const _worn = new Pose();
const _th = new V3(-0.028, -0.01, 0.016).normalize();
const THUMB_AXIS = [1, -1].map((sd) => {
  const ax = _th.clone().cross(new V3(-0.2, -0.6, -1)).normalize();
  return sd > 0 ? ax : new V3(ax.x, -ax.y, -ax.z);
});

const SIDES = [
  { sd: 1, key: 'L', clav: B.clavL, up: B.upperArmL, lo: B.lowerArmL, hand: B.handL, fingers: B.fingersL, fingers2: B.fingers2L, index: B.indexL, index2: B.index2L, thumb: B.thumbL, thumb2: B.thumb2L },
  { sd: -1, key: 'R', clav: B.clavR, up: B.upperArmR, lo: B.lowerArmR, hand: B.handR, fingers: B.fingersR, fingers2: B.fingers2R, index: B.indexR, index2: B.index2R, thumb: B.thumbR, thumb2: B.thumb2R },
];
export const [LEFT, RIGHT] = SIDES;

const POLES = {
  aimR: new V3(-0.72, -1, -0.1),
  aimL: new V3(0.32, -1, 0),
  pistolR: new V3(-0.6, -1, -0.1),
  pistolL: new V3(0.6, -1, -0.1),
  runR: new V3(-0.8, -0.8, -0.55),
  runL: new V3(0.8, -1, 0.1),
  loadL: new V3(0.75, -1, -0.15),
  sling: new V3(-1, 0.75, -0.2),
};

/** Something held in both hands: where the body's frames are, and arms and fingers brought to it. */
class Hold {
  constructor(anim, pivot, w) {
    this.anim = anim;
    this.pivot = pivot;
    this.w = w;
    this.grip = GRIPS[w.id];
    this.chest = new Pose();
    this.hips = new Pose();
    this.sp3 = new Pose();
    this.gun = new Pose(); // in the chest's frame
    this.arms = [new Pose(), new Pose()];
    this.elbow = new V3();
    this.err = [0, 0]; // how far each hand is from its place (for the tests)
  }

  // ------------------------------------------------------------------ frames
  /** Where the hips, the upper back and the chest are now (level frame). */
  frames() {
    const b = this.anim.bones;
    const { hips, sp3, chest } = this;
    hips.p.copy(b[B.hips].position).applyQuaternion(b[B.root].quaternion).add(b[B.root].position);
    hips.q.multiplyQuaternions(b[B.root].quaternion, b[B.hips].quaternion);
    sp3.copy(hips);
    for (const k of [B.spine, B.spine2, B.spine3]) {
      sp3.p.add(_a.copy(b[k].position).applyQuaternion(sp3.q));
      sp3.q.multiply(b[k].quaternion);
    }
    chest.p.copy(b[B.chest].position).applyQuaternion(sp3.q).add(sp3.p);
    chest.q.multiplyQuaternions(sp3.q, b[B.chest].quaternion);
  }

  /** A gun's place on the body, in the chest's frame. */
  wornPose(W, out) {
    const F = W.bone === B.hips ? this.hips : this.sp3;
    out.p.copy(W.p).applyQuaternion(F.q).add(F.p).sub(this.chest.p);
    _qi.copy(this.chest.q).invert();
    out.p.applyQuaternion(_qi);
    out.q.copy(F.q).multiply(W.q).premultiply(_qi);
    return out;
  }

  /** The hand as the arm's bones have it, in the chest's frame. */
  handNow(S, out) {
    const b = this.anim.bones;
    out.p.copy(b[S.clav].position);
    out.q.copy(b[S.clav].quaternion);
    for (const k of [S.up, S.lo, S.hand]) {
      out.p.add(_a.copy(b[k].position).applyQuaternion(out.q));
      out.q.multiply(b[k].quaternion);
      if (k === S.lo) this.elbow.copy(out.p);
    }
    return out;
  }

  /** The hand (wrist) that holds a gun at `gun` the way `H` describes. */
  handOn(S, H, gun, out) {
    const rest = this.anim.rest;
    out.q.multiplyQuaternions(gun.q, H.qq || (H.qq = H.q.isQuaternion ? H.q : new Q4(...H.q).normalize()));
    _a.copy(rest[S.fingers]).applyQuaternion(out.q);
    if (H.k.isVector3) _b.copy(H.k);
    else _b.fromArray(H.k);
    out.p.copy(_b).applyQuaternion(gun.q).add(gun.p).sub(_a);
    return out;
  }

  /** ... and the other way round: the gun in a hand. */
  gunIn(S, H, hand, out) {
    if (!H.qq) H.qq = H.q.isQuaternion ? H.q : new Q4(...H.q).normalize();
    out.q.copy(hand.q).multiply(_qi.copy(H.qq).invert());
    _b.fromArray(H.k).applyQuaternion(out.q);
    out.p.copy(this.anim.rest[S.fingers]).applyQuaternion(hand.q).add(hand.p).sub(_b);
    return out;
  }

  // ------------------------------------------------------------------ arms and fingers
  /** How far a wrist place is out of reach: the way back (into out), and its length. */
  reachOver(S, at, out) {
    const { bones, rest } = this.anim;
    out.copy(bones[S.up].position).applyQuaternion(bones[S.clav].quaternion).add(bones[S.clav].position).sub(at);
    const max = (rest[S.lo].length() + rest[S.hand].length()) * 0.985;
    const d = out.length();
    if (d <= max) return 0;
    out.multiplyScalar((d - max) / d);
    return d - max;
  }

  /**
   * Two bones to the wrist at `H.p`, elbow towards `pole` (or, for w < 1, partly where the elbow
   * was), and the hand turned to `H.q`. The forearm takes its share of the turn.
   */
  arm(S, H, pole, elbow, w) {
    const { bones, rest, shown } = this.anim;
    const clav = bones[S.clav];
    _qi.copy(clav.quaternion).invert();
    const e0 = rest[S.lo];
    const lb = rest[S.hand].length();
    const la = e0.length();
    // In the collarbone's frame.
    _d.copy(H.p).sub(clav.position).applyQuaternion(_qi).sub(bones[S.up].position);
    const d = clamp(_d.length(), Math.abs(la - lb) + 0.02, la + lb - 5e-4);
    if (w < 1) {
      _c.copy(elbow).sub(clav.position).applyQuaternion(_qi).sub(bones[S.up].position);
      _c.addScaledVector(_d, -_c.dot(_d) / Math.max(1e-6, _d.lengthSq()));
      _a.copy(pole).applyQuaternion(_qi);
      _a.addScaledVector(_d, -_a.dot(_d) / Math.max(1e-6, _d.lengthSq())).normalize();
      pole.copy(_c.normalize()).lerp(_a, w);
    } else pole.applyQuaternion(_qi);
    const th = Math.PI - Math.acos(clamp((la * la + lb * lb - d * d) / (2 * la * lb), -1, 1));
    // The wrist in the upper arm's frame with the elbow bent by th.
    _h.copy(rest[S.hand]).applyAxisAngle(X, -th).add(e0);
    _u0.copy(_h).normalize();
    _w0.copy(e0).addScaledVector(_u0, -e0.dot(_u0)).normalize();
    _v0.crossVectors(_u0, _w0);
    _u1.copy(_d).normalize();
    _w1.copy(pole).addScaledVector(_u1, -pole.dot(_u1));
    if (_w1.lengthSq() < 1e-6) _w1.copy(Y).addScaledVector(_u1, -_u1.y);
    _w1.normalize();
    _v1.crossVectors(_u1, _w1);
    _M0.makeBasis(_u0, _w0, _v0);
    _M1.makeBasis(_u1, _w1, _v1).multiply(_M0.transpose());
    const up = bones[S.up].quaternion.setFromRotationMatrix(_M1);
    const lo = bones[S.lo].quaternion.setFromAxisAngle(X, -th);
    // What is left for the wrist; the part round the forearm is shared with it.
    _q.copy(clav.quaternion).multiply(up).multiply(lo).invert().multiply(H.q);
    let tw = 2 * Math.atan2(_q.y, _q.w);
    if (tw > Math.PI) tw -= TAU;
    else if (tw < -Math.PI) tw += TAU;
    const f = clamp(tw * 0.62, -1.7, 1.7);
    lo.multiply(_q2.setFromAxisAngle(Y, f));
    bones[S.hand].quaternion.copy(_q2.setFromAxisAngle(Y, -f)).multiply(_q);
    up.toArray(shown, S.up * 4);
    lo.toArray(shown, S.lo * 4);
    bones[S.hand].quaternion.toArray(shown, S.hand * 4);
    this.err[S.sd > 0 ? 0 : 1] = Math.max(0, _d.length() - d);
  }

  /** Fingers round the grip `c` (weight w); trig: the index finger on the trigger. */
  fingers(S, c, w, trig = 0) {
    const anim = this.anim;
    const hero = anim.mesh.userData.hero && anim.owner;
    const G = HERO_GRIP.value;
    const r = S.sd < 0;
    if (!c || w < 0.001 || anim.lite) {
      if (hero) {
        // (At ease: the fingers side by side.)
        if (r) (G.y = 0.75), (G.w = 0.3);
        else (G.x = 0.75), (G.z = 0.3);
      }
      return;
    }
    const b = anim.bones;
    const sd = S.sd;
    const set = (k, x, y, z) => b[k].quaternion.slerp(_q.setFromEuler(_e.set(x, y, z, 'XYZ')), w);
    const on = c.on || c.i;
    const i = (n) => lerp(c.i[n], on[n], trig);
    set(S.fingers, 0, 0, -sd * c.f[0]);
    set(S.fingers2, 0, 0, -sd * c.f[1]);
    set(S.index, i(2), 0, -sd * i(0));
    set(S.index2, 0, 0, -sd * i(1));
    set(S.thumb, c.t[0], sd * c.t[1], -sd * c.t[2]);
    b[S.thumb2].quaternion.slerp(_q.setFromAxisAngle(THUMB_AXIS[sd > 0 ? 0 : 1], c.t[3]), w);
    if (hero) {
      if (r) (G.y = w), (G.w = c.tip * w);
      else (G.x = w), (G.z = c.tip * w);
    }
  }
}

export class GunHold extends Hold {
  constructor(anim, pivot, w, model, parts) {
    super(anim, pivot, w);
    this.model = model;
    this.parts = parts || {};
    this.motion = new GunMotion(model, parts);
    this.long = w.cls === 'rifle';
    this.rightCharge = model.action === 'bolt' || !!model.rightCharge; // the right hand works the handle
    this.work = workOf(w.id, model);
    this.feel = FEEL[w.id];
    this.wt = Object.fromEntries(HOLDS.map((k) => [k, k === 'carry' ? 1 : 0]));
    this.wv = Object.fromEntries(HOLDS.map((k) => [k, 0]));
    this.readyT = 0;
    this.prevRec = 0;
    this.back = new Kick();
    this.up = new Kick();
    this.side = new Kick();
    this.roll = new Kick();
    this.body = new Kick();
    this.trig = 0;
    this.pull = 0; // the player keeps the trigger pulled
    this.drawT = 9; // since the hand went for the gun
    this.reach = 0; // seconds of that spent getting to it
    this.place = null; // where it was worn
    this.from = new Pose(); // the right hand when it set off
    this.shown = false;
    this.away = false; // being put away (see showGun)
    this.slip = 0; // the left hand on its way back after loading was broken off
    this.slipFrom = new Pose();
    this.wasLoading = false;
    this.pivot.parent?.remove(this.pivot);
    // The gun hangs off the chest; the hands are brought to it.
    this.carry = { mag: false, round: false, magShown: true, push: 0 }; // what the left hand brings
    this.tug = 0; // the left hand pulls at the gun
    this.now = 'carry';
    this.running = false;
    this.edge = this.long ? stockEdge(w.id, model) : null;
    anim.bones[B.chest].add(pivot);
  }

  /** How much the hands are on the gun in front of the body (0: it hangs in the right hand). */
  get up2() {
    return 1 - this.wt.carry;
  }

  /** The model itself (the pivot stands for having it out). */
  show(on) {
    const m = this.pivot.children[0];
    if (m) m.visible = on;
  }

  /** Reach for the gun where it is worn. */
  draw(place, delay = 0) {
    this.anim.packed && this.show(false);
    this.place = place;
    this.drawT = -delay;
    this.reach = 0.14;
    this.frames();
    this.from.copy(this.handNow(RIGHT, this.arms[1]));
  }

  /** The gun goes back to where it is worn, and from then on it is out of sight. */
  putAway(dt) {
    if (!this.stash(dt, this.anim.wornAt?.(this.w.id) || (this.long ? WORN.backR : WORN.hipR))) return;
    this.away = false;
    this.stashT = undefined;
    this.pivot.visible = false;
  }

  /** Puts the gun back where it is worn (called every frame until it is there: true). */
  stash(dt, place) {
    if (this.stashT === undefined) {
      this.stashT = 0;
      this.from.copy(this.gun);
      this.place = place;
    }
    this.stashT += dt;
    const k = ramp(this.stashT, 0, HOLD.stow);
    // (Under the shirt or behind the back: gone before the hand lets go.)
    if (this.anim.packed && this.stashT > HOLD.stow * 0.8) this.show(false);
    const { gun, arms } = this;
    this.frames();
    this.handNow(RIGHT, arms[1]);
    _elR.copy(this.elbow);
    this.wornPose(place, _worn);
    gun.mix(this.from, _worn, k);
    gun.p.addScaledVector(_a.copy(Z).applyQuaternion(_worn.q), -0.1 * Math.sin(Math.PI * k));
    this.handOn(RIGHT, this.grip.R, gun, _rt);
    if (this.reachOver(RIGHT, _rt.p, _c) > 0) {
      gun.p.add(_c);
      _rt.p.add(_c);
    }
    _pole.copy(POLES[this.long ? 'aimR' : 'pistolR']).lerp(place.bone === B.hips ? POLES.runR : POLES.sling, k);
    this.arm(RIGHT, _rt, _pole, _elR, 1);
    arms[1].copy(_rt);
    this.fingers(RIGHT, this.grip.R, 1);
    this.pivot.position.copy(gun.p);
    this.pivot.quaternion.copy(gun.q);
    if (this.parts.flash) this.parts.flash.visible = false;
    return this.stashT >= HOLD.stow;
  }

  /** Before the pose of the body is made: what is to be done with the gun. */
  think(dt, s, upright) {
    const { wt, wv, long } = this;
    const vis = this.pivot.visible;
    if (vis && !this.shown && this.drawT > 1 && upright) this.draw(this.anim.wornAt?.(this.w.id) || (long ? WORN.backR : WORN.hipR));
    this.shown = vis;
    this.empty = !!s.empty;
    this.cycle(dt, s);
    const loading = upright && s.reload >= 0 && s.reload < 1;
    const wall = upright && vis ? clamp(s.wall || 0, 0, 1) : 0;
    const v = this.anim.vSm;
    if (s.aim) this.running = false;
    else this.running = v > (this.running ? HOLD.runAt - 0.4 : HOLD.runAt);
    let to = 'carry';
    if (vis && upright && !s.atk && !this.away) {
      if (loading) to = 'load';
      else if (s.blindAt) to = 'blind';
      else if (s.aim) to = 'aim';
      else if (s.cover > 0.5 && !this.running) to = 'cover';
      else if (long) to = this.running || s.mode === 'air' ? 'run' : 'ready';
      else if (this.readyT > 0 && !this.running) to = 'ready';
    }
    this.now = to;
    const fold = to === 'load' || to === 'carry' || to === 'blind' || to === 'cover' ? 0 : wall;
    let sum = 0;
    for (const k of HOLDS) {
      const want = k === 'wall' ? fold : k === to ? 1 - fold : 0;
      // (All with the same spring, so that they always add up to one.)
      const w = SPEED[fold > 0.3 ? 'wall' : to];
      const c = wv[k] + w * (wt[k] - want);
      const e = Math.exp(-w * dt);
      wt[k] = Math.max(0, want + (wt[k] - want + c * dt) * e);
      wv[k] = (wv[k] - w * c * dt) * e;
      sum += wt[k];
    }
    for (const k of HOLDS) wt[k] /= sum;
    if (!loading) this.restParts();
    // The finger lies along the frame and goes to the trigger only to fire.
    const fire = (s.aim || s.blindAt) && !loading && (this.motion.shotT < 0.3 || s.trigger);
    this.trig += ((fire ? 1 : 0) - this.trig) * (1 - Math.exp(-(fire ? 45 : 14) * dt));
  }

  /** The works of the gun after each shot, the kick and the muzzle flash. */
  cycle(dt, s) {
    const { parts: P, motion, feel: F } = this;
    const rec = s.recoil || 0;
    const w = F.settle;
    if (rec > this.prevRec + 0.3) {
      motion.shoot();
      const r = () => Math.random() * 2 - 1;
      const k = 0.88 + Math.random() * 0.24;
      this.back.hit(F.back * k, w);
      this.up.hit(F.up * k, w * 0.9);
      this.side.hit(F.side * (r() - 0.25), w * 0.9);
      this.roll.hit(F.roll * (r() + 0.3), w * 0.9);
      this.body.hit(F.body * k, w * 0.6);
      const fl = P.flash;
      if (fl) {
        fl.rotation.z = Math.random() * Math.PI;
        fl.scale.setScalar((FLASH_SIZE[this.w.id] || 1) * (0.75 + Math.random() * 0.5));
      }
    }
    // (Hand first, then the shoulder, then the chest: each is slower than the one before.)
    this.back.step(dt, w);
    this.up.step(dt, w * 0.9);
    this.side.step(dt, w * 0.9);
    this.roll.step(dt, w * 0.9);
    this.body.step(dt, w * 0.6);
    this.prevRec = rec;
    this.readyT = s.aim || s.blindAt ? HOLD.ready : Math.max(0, this.readyT - dt);
    this.drawT += dt;
    motion.update(dt, !!s.empty, this.readyT > 0);
    if (P.flash) P.flash.visible = motion.shotT < 0.05 && rec > 0;
  }

  /** Not loading: everything the left hand moved is back where it belongs. */
  restParts() {
    const { parts: P, motion, model } = this;
    motion.rack = motion.open = 0;
    if (P.mag) {
      P.mag.position.copy(P.mag.userData.rest);
      P.mag.quaternion.identity();
      P.mag.visible = !model.loader && !(model.action === 'tube' && this.empty);
    }
    if (P.round) P.round.visible = false;
    if (P.rounds) P.rounds.visible = true;
  }

  /** The body behind the gun: stance, back, shoulders and head, on top of standing and walking. */
  posture(s) {
    const { anim, wt, long } = this;
    const over = this.model.over;
    const T = anim.tgt;
    const lo = anim.loco;
    const add = (b, x, y, z) => {
      T[b * 3] += x;
      T[b * 3 + 1] += y;
      T[b * 3 + 2] += z;
    };
    const up = this.up2;
    const aim = wt.aim;
    // A pistol in one hand: that arm swings less, and stands off the thigh.
    if (wt.carry > 0 && this.pivot.visible) {
      const c = wt.carry * (s.atk ? 0 : 1);
      const i = B.upperArmR * 3;
      T[i] = lerp(T[i], T[i] * 0.6 - 0.04, c);
      T[i + 2] -= 0.07 * c;
      const j = B.lowerArmR * 3;
      T[j] = lerp(T[j], -0.34 + T[j] * 0.35, c * 0.8);
    }
    if (up < 0.001) return;
    const still = 1 - ease(anim.vSm / 0.9);
    const pitch = clamp(s.pitch || 0, -1.1, 1.1);
    const lead = clamp(s.aimYaw || 0, -1, 1);
    anim.fightTo = Math.max(anim.fightTo, (long ? 0.95 : 0.6) * aim + 0.4 * (wt.ready + wt.wall) + 0.3 * wt.load);
    lo.hipY -= (0.028 * aim * (long ? 1 : 0.7) + 0.012 * wt.ready) * (1 - 0.4 * (1 - still));
    // The feet stay where they stand; the pelvis goes half way with them and the back does the rest.
    const hip = B.hips * 3 + 1;
    let feet = 0;
    if (anim.planned && still > 0) feet = clamp((anim.feet[0].off + anim.feet[1].off) / 2, -0.7, 0.7) * still;
    T[hip] = lerp(T[hip], T[hip] * 0.6 + feet * 0.6 + (long ? -0.24 : -0.08) * still, up);
    // How far the chest is turned: long guns are shot with the left shoulder forward.
    const turn = (over ? -0.35 : long ? -0.56 : -0.06) * aim + (long ? -0.2 : 0) * wt.ready + (long ? -0.05 : 0) * wt.run + (long ? -0.2 : -0.1) * wt.load + (long ? -0.25 : 0) * wt.wall + lead * (aim + wt.wall);
    const rest = turn - T[hip];
    const sp = B.spine * 3;
    const ch = B.chest * 3;
    T[sp + 1] = lerp(T[sp + 1], rest * 0.72 + T[sp + 1] * 0.25, up);
    T[ch + 1] = lerp(T[ch + 1], rest * 0.28, up);
    // Leaning into the gun, and up or down with the aim.
    T[sp] += (0.09 * aim + 0.05 * wt.ready + 0.05 * wt.load) * (long ? 1 : 0.8) - pitch * 0.2 * aim;
    T[ch] += 0.03 * aim - pitch * 0.12 * aim;
    T[sp + 2] *= 1 - 0.6 * up;
    // The kick goes on from the hand to the shoulder and the back.
    const b = this.body.x;
    if (b) {
      T[sp] -= b * 0.55;
      T[ch] -= b * 0.45;
      T[ch + 1] -= b * (long ? 0.7 : 0.15);
      T[B.hips * 3] -= b * 0.15;
      lo.hipZ -= b * 0.18;
    }
    const kb = this.back.x * (long ? 2.6 : 1);
    // Shoulders: both come forward to a pistol, the right one makes a pocket for the butt.
    if (long) {
      add(B.clavR, 0, (0.1 * aim + 0.06 * wt.ready) - kb, -(0.12 * aim + 0.04 * wt.ready));
      add(B.clavL, 0, -0.3 * aim - 0.28 * wt.ready - 0.3 * wt.load, 0.03 * aim);
    } else {
      add(B.clavR, 0, 0.17 * aim - kb, -0.07 * aim);
      add(B.clavL, 0, -0.2 * aim + kb * 0.7, 0.07 * aim);
    }
    // The head: along the sights when aiming, on the gun while loading.
    const nk = B.neck * 3;
    const hd = B.head * 3;
    const wh = clamp(aim + wt.load + wt.wall * 0.6, 0, 1);
    if (wh > 0.001) {
      _q.identity();
      for (const k of [B.hips, B.spine, B.chest]) _q.multiply(_q2.setFromEuler(_e.set(T[k * 3], T[k * 3 + 1], T[k * 3 + 2])));
      const bend = (long ? 0.12 : 0.06) * aim + 0.5 * wt.load * (1 - ramp(s.reload ?? 1, 0.85, 1));
      const look = lead * (aim + wt.wall) + 0.12 * wt.load;
      // (Tilted over to the stock.)
      const tilt = (long ? 0.24 : 0.03) * aim;
      _q2.setFromEuler(_e.set(-pitch * (aim + wt.wall) + bend, look, tilt, 'YXZ'));
      _q.invert().multiply(_q2);
      _q3.identity().slerp(_q, 0.5);
      _q3.multiply(_q2.setFromEuler(_e.set((long ? 0.34 : 0.1) * aim, 0, (long ? 0.36 : 0) * aim, 'XYZ')));
      _qi.copy(_q3).invert().multiply(_q);
      _q.setFromEuler(_e.set(T[nk], T[nk + 1], T[nk + 2], 'XYZ')).slerp(_q3, wh);
      _e.setFromQuaternion(_q, 'XYZ');
      T[nk] = _e.x;
      T[nk + 1] = _e.y;
      T[nk + 2] = _e.z;
      _q.setFromEuler(_e.set(T[hd], T[hd + 1], T[hd + 2], 'XYZ')).slerp(_qi, wh);
      _e.setFromQuaternion(_q, 'XYZ');
      T[hd] = _e.x;
      T[hd + 1] = _e.y;
      T[hd + 2] = _e.z;
    }
  }

  // ------------------------------------------------------------------ where the gun is
  /** The gun in one of the holds, in the chest's frame. */
  holdPose(name, s, out) {
    const { long, model, chest } = this;
    const over = !!model.over; // (on top of the shoulder)
    const st = model.points.stock;
    const { p, q } = out;
    const gait = this.anim.phase || 0;
    const go = clamp(this.anim.vSm / 3, 0, 1);
    const butt = (x, y, z) => p.set(x, y, z).sub(_a.fromArray(st).applyQuaternion(q));
    switch (name) {
      case 'aim': {
        // The barrel points exactly at the target, however the body leans and turns.
        const yaw = clamp(s.aimYaw || 0, -1, 1);
        const pitch = clamp(s.pitch || 0, -1.2, 1.2);
        const t = this.anim.time;
        const sway = 0.0022;
        _q.setFromEuler(_e.set(-pitch - this.up.x + Math.sin(t * 1.7) * sway, yaw + this.side.x + Math.sin(t * 1.1 + 1) * sway, this.roll.x, 'YXZ'));
        _qi.copy(chest.q).invert();
        q.multiplyQuaternions(_qi, _q);
        if (over) butt(...OVER);
        else if (long) butt(-0.12, 0.262, 0.1);
        else {
          _q.setFromEuler(_e.set(-pitch, yaw, 0, 'YXZ'));
          p.set(0, 0.23, 0.02).applyQuaternion(chest.q).add(chest.p);
          p.add(_a.set(-0.012, 0.085, 0.475).applyQuaternion(_q)).sub(chest.p).applyQuaternion(_qi);
        }
        p.addScaledVector(_a.set(0, 0, 1).applyQuaternion(q), -this.back.x);
        p.y += Math.sin(gait * 2) * 0.004 * go;
        break;
      }
      case 'run':
        if (over) {
          q.copy(eq2(-0.3 + 0.03 * Math.sin(gait * 2), 0.14 + 0.04 * Math.sin(gait), 0));
          butt(OVER[0], OVER[1] + 0.006 + 0.006 * Math.sin(gait * 2 + 0.6), OVER[2]);
          break;
        }
        // Across the chest, muzzle up to the left, rocking with the steps.
        q.copy(eq2(-0.62 + 0.05 * Math.sin(gait * 2), 1.02 + 0.09 * Math.sin(gait), 0.12));
        p.set(-0.125 + 0.018 * Math.sin(gait), -0.02 + 0.014 * Math.sin(gait * 2 + 0.6), 0.245);
        break;
      case 'load':
        if (over) {
          // Down from the shoulder and across, so that the left hand gets to the front of the tube.
          q.copy(eq2(-0.6, 0.9, 0.1));
          p.set(-0.16, -0.08, 0.21);
        } else if (long) {
          q.copy(eq2(-0.12, 0.78, 0.42));
          butt(-0.15, 0.13, 0.11);
        } else {
          q.copy(eq2(-0.42, 0.42, 0.4));
          p.set(-0.02, 0.15, 0.37);
        }
        p.addScaledVector(_a.set(0, 0, 1).applyQuaternion(q), -0.012 * this.tug);
        break;
      case 'wall':
        if (over) {
          q.copy(eq2(-0.95, 0.12, 0));
          butt(OVER[0], OVER[1] - 0.02, OVER[2] + 0.06);
        } else if (long) {
          q.copy(eq2(1.08, 0.5, 0));
          butt(-0.125, 0.2, 0.15);
        } else {
          q.copy(eq2(0.5, 0.25, 0));
          p.set(-0.04, 0.08, 0.2);
        }
        break;
      case 'cover':
        // Hiding: up in front of the chest, close to the body, the muzzle clear of the head.
        if (over) {
          q.copy(eq2(-1.3, 0.3, 0.1));
          p.set(-0.15, -0.04, 0.25);
        } else if (long) {
          q.copy(eq2(-1.02, 0.42, 0.1));
          p.set(-0.1, 0.0, 0.215);
        } else {
          q.copy(eq2(-0.95, 0.2, 0));
          p.set(-0.035, 0.125, 0.285);
        }
        break;
      case 'blind': {
        // Held out over the top or round the end, level, the head staying where it is.
        const at = s.blindAt || this.blindAt;
        if (s.blindAt) Object.assign(this.blindAt || (this.blindAt = {}), s.blindAt);
        _q.setFromEuler(_e.set(-this.up.x * 1.6, this.side.x * 2, this.roll.x, 'YXZ'));
        _qi.copy(chest.q).invert();
        q.multiplyQuaternions(_qi, _q);
        p.set(at.x, at.y, at.z).sub(chest.p).applyQuaternion(_qi);
        p.addScaledVector(_a.set(0, 0, 1).applyQuaternion(q), -this.back.x);
        break;
      }
      default:
        // Ready: lowered, the muzzle down.
        // (Crouching, less so: the knee is in the way.)
        if (over) {
          q.copy(eq2(-0.2 + 0.02 * Math.sin(gait * 2) * go, 0.1 + 0.03 * Math.sin(gait) * go, 0));
          butt(OVER[0], OVER[1] + 0.004 * Math.sin(gait * 2) * go, OVER[2]);
        } else if (long) {
          q.copy(eq2(0.66 - 0.4 * (s.crouch || 0) + 0.02 * Math.sin(gait * 2) * go, 0.62 + 0.03 * Math.sin(gait) * go, 0));
          butt(-0.135, 0.2 + 0.008 * Math.sin(gait * 2) * go, 0.13);
        } else {
          q.copy(eq2(0.74, 0.12, 0));
          p.set(-0.03, 0.02 + 0.01 * Math.sin(gait * 2) * go, 0.305);
        }
    }
    return out;
  }

  /**
   * After the body has its pose for this frame: puts the gun in its place and the hands on it.
   */
  solve(dt, s) {
    const { anim, wt, gun, pivot } = this;
    this.frames();
    const hands = this.arms;
    const L = this.handNow(LEFT, hands[0]);
    const elbowL = _elL.copy(this.elbow);
    const R = this.handNow(RIGHT, hands[1]);
    const elbowR = _elR.copy(this.elbow);
    if (!pivot.visible) {
      this.fingers(LEFT, null, 0);
      this.fingers(RIGHT, null, 0);
      return;
    }
    const loading = this.now === 'load';
    this.tug = 0;
    // Where the gun is: every hold by its weight.
    let sum = 0;
    gun.p.set(0, 0, 0);
    gun.q.set(0, 0, 0, 0);
    for (const k of HOLDS) {
      const w = wt[k];
      if (w < 0.001) continue;
      if (k === 'carry') this.gunIn(RIGHT, this.grip.R, R, _pp);
      else this.holdPose(k, s, _pp);
      gun.p.addScaledVector(_pp.p, w);
      const d = gun.q.dot(_pp.q) < 0 ? -w : w;
      gun.q.x += _pp.q.x * d;
      gun.q.y += _pp.q.y * d;
      gun.q.z += _pp.q.z * d;
      gun.q.w += _pp.q.w * d;
      sum += w;
    }
    gun.p.multiplyScalar(1 / sum);
    gun.q.normalize();
    this.clearBody(gun, 1 - wt.carry - wt.blind);
    // Out of the holster (or off the back) first.
    const D = this.drawT - this.reach;
    const out = HOLD.draw - this.reach;
    const drawing = this.place && D < out;
    let got = 1;
    if (this.anim.packed || !drawing) this.show(!drawing || D > 0);
    if (drawing) {
      const k = ramp(D, 0, out);
      this.wornPose(this.place, _worn);
      // (Clear of the holster before it swings round.)
      gun.p.lerpVectors(_worn.p, gun.p, k);
      gun.p.addScaledVector(_a.copy(Z).applyQuaternion(_worn.q), -0.12 * Math.sin(Math.PI * Math.min(1, k * 1.4)) * (k < 0.72 ? 1 : 0));
      gun.q.copy(_worn.q.slerp(gun.q, k));
      got = ramp(this.drawT, 0, this.reach);
    }
    const busy = 1 - wt.carry;
    // The right hand on the grip (or working the bolt).
    const rg = this.grip.R;
    this.handOn(RIGHT, rg, gun, _rt);
    let rc = rg;
    let rk = 0;
    if (this.rightCharge && busy > 0.5) {
      const t = this.motion.shotT;
      rk = loading ? ramp(s.reload, 0.74, 0.8) * (1 - ramp(s.reload, 0.93, 0.99)) : this.model.action === 'bolt' ? ramp(t, 0.15, 0.3) * (1 - ramp(t, 1.03, 1.16)) : 0;
      if (rk > 0.001) {
        this.boltHand(_work);
        _rt.mix(_rt, _work, rk);
        rc = this.work.charge.g;
      }
    }
    if (got < 1) _rt.mix(this.from, _rt, got);
    // Too far for an arm: the gun comes nearer, the hands stay on it.
    const come = ease(busy * 2 - 1) * (drawing ? ramp(D, out * 0.45, out) : 1) * (1 - wt.load);
    if (come > 0 && !loading) {
      const far = this.reachOver(LEFT, this.support(gun, _lt).p, _c);
      if (far > 0) {
        _c.multiplyScalar(come);
        gun.p.add(_c);
        _rt.p.add(_c);
      }
    }
    if (busy > 0.001 || drawing) {
      const far = this.reachOver(RIGHT, _rt.p, _c);
      if (far > 0) {
        gun.p.add(_c);
        _rt.p.add(_c);
      }
    }
    // The left hand: on the fore-end, busy loading, or swinging free.
    let lc = this.grip.L;
    let wl = busy;
    if (drawing) wl *= ramp(D, out * 0.45, out);
    if (wl > 0.001) {
      this.support(gun, _lt);
      if (loading || wt.load > 0.02) lc = this.load(s, gun, _lt, wt.load) || lc;
      // (Loading was broken off: from wherever the hand is back to the gun.)
      if (this.wasLoading && !loading) {
        this.slip = 1;
        this.slipFrom.copy(this.lastL || _lt);
      }
      if (this.slip > 0) {
        _lt.mix(this.slipFrom, _lt, ease(1 - this.slip));
        this.slip -= dt / 0.2;
      }
      if (loading && this.reachOver(LEFT, _lt.p, _c) > 0) for (const o of [gun, _rt, _lt]) o.p.add(_c);
      (this.lastL || (this.lastL = new Pose())).copy(_lt);
    }
    this.wasLoading = loading;
    // Solve the arms.
    if (busy > 0.001 || drawing) {
      const k = drawing ? 1 : ease(busy * 1.5);
      _pole.copy(this.poleFor('R'));
      if (drawing) _pole.lerp(this.place.bone === B.hips ? POLES.runR : POLES.sling, 1 - ramp(D, 0, out));
      this.arm(RIGHT, _rt, _pole, elbowR, k);
      hands[1].copy(_rt);
    }
    if (wl > 0.001) {
      const k = ease(wl);
      if (k < 1) _lt.mix(L, _lt, k);
      this.arm(LEFT, _lt, _pole.copy(this.poleFor('L')), elbowL, k);
      hands[0].copy(_lt);
    }
    this.fingers(RIGHT, rc, got, rk > 0.5 ? 0 : this.trig);
    this.fingers(LEFT, lc, ease(wl), 0);
    pivot.position.copy(gun.p);
    pivot.quaternion.copy(gun.q);
    if (loading) this.moveParts(gun);
  }

  /** How deep the stock is in the chest (m). */
  inside(gun = this.gun) {
    if (!this.edge || this.model.over) return 0;
    const pad = this.anim.pad;
    let most = 0;
    for (const [x, y, z] of this.edge) {
      _a.set(x, y, z).applyQuaternion(gun.q).add(gun.p);
      most = Math.max(most, chestAt(_a.x, _a.y) + pad - _a.z);
    }
    return most;
  }

  /** Nothing of a long gun lies inside the body: it goes forward until its stock rests on the chest. */
  clearBody(gun, w) {
    if (w > 0.01) gun.p.z += Math.min(0.14, this.inside(gun)) * w;
  }

  /** The right hand on the bolt handle, which it lifts, pulls and pushes. */
  boltHand(out) {
    const C = this.work.charge;
    const S = this.parts.slide;
    const turn = S ? S.rotation.z : 0;
    const M = this.model;
    // The knob turns round the axis of the bolt.
    const ax = S ? S.userData.rest : _a.set(0, 0, 0);
    _d.copy(C.k).sub(ax).applyAxisAngle(Z, turn * 0.75).add(ax);
    _d.z -= (M.slideTravel || 0) * this.motion.back;
    _bolt.k = _d;
    _bolt.q = C.q;
    _bolt.qq = C.q;
    return this.handOn(RIGHT, _bolt, this.gun, out);
  }

  /** The left hand's place on the fore-end (riding the pump) or round the right hand. */
  support(gun, out) {
    this.handOn(LEFT, this.grip.L, gun, out);
    if (!this.long) return out;
    // (Short arms: nearer to the grip, as far as there is fore-end.)
    const far = this.reachOver(LEFT, out.p, _b);
    if (far > 0) out.p.addScaledVector(_a.set(0, 0, 1).applyQuaternion(gun.q), -Math.min(far * 1.35, SLIDE[this.w.id] ?? 0.03));
    if (this.model.pump) out.p.addScaledVector(_a.set(0, 0, 1).applyQuaternion(gun.q), -this.model.slideTravel * this.motion.back);
    return out;
  }

  poleFor(k) {
    const { wt, long } = this;
    const aim = long ? POLES['aim' + k] : POLES['pistol' + k];
    _d.copy(aim);
    if (wt.run > 0.001) _d.lerp(POLES['run' + k], wt.run);
    if (k === 'L' && wt.load > 0.001) _d.lerp(POLES.loadL, wt.load);
    return _d;
  }

  // ------------------------------------------------------------------ loading
  /**
   * The left hand while loading (s.reload 0..1); returns how its fingers are bent. k: how much of
   * the loading hold is reached. The parts it carries are placed in moveParts, once the gun is.
   */
  load(s, gun, out, k) {
    const { model: M, motion: G, work: W } = this;
    const u = clamp(s.reload >= 0 ? s.reload : 1, 0, 1);
    const g = this.carry;
    g.mag = g.round = false;
    g.magShown = true;
    G.rack = G.open = 0;
    if (s.reload < 0) return null;
    const home = _home.copy(out); // on the fore-end
    // The pouch on the belt, by the left hip.
    _pouch.p.set(0.215, -0.285, 0.075);
    _pouch.q.copy(POUCH);
    const at = (H, slide = 0, axis = Y) => {
      this.handOn(LEFT, H, gun, _tmp);
      if (slide) _tmp.p.addScaledVector(_a.copy(axis).applyQuaternion(gun.q), slide);
      return _tmp;
    };
    const go = (from, to, a, b, arc = 0) => {
      const t = ramp(u, a, b);
      out.mix(from, to, t);
      if (arc) out.p.addScaledVector(_a.set(0.4, -0.3, 0.86), arc * Math.sin(Math.PI * t));
    };
    let c = this.grip.L;
    if (M.pump) {
      // Shells one by one into the port under the receiver, then the pump.
      const S = this.w.shells;
      const n = Math.max(1, s.shells || 6);
      const all = S.start + n * S.each + S.end;
      const t = u * all;
      if (t < S.start) go(home, _pouch, 0, S.start / all);
      else if (t < S.start + n * S.each) {
        const f = ((t - S.start) / S.each) % 1;
        // From the belt to the port, pushed in with the thumb, and back for the next.
        const last = t > S.start + (n - 1) * S.each;
        const near = ramp(f, 0, 0.5) * (1 - (last ? 0 : ramp(f, 0.68, 1)));
        out.mix(_pouch, at(W.port, -0.03 + 0.03 * ramp(f, 0.42, 0.62)), near);
        g.round = f < 0.62;
        g.push = 0.05 * ramp(f, 0.44, 0.62);
        this.tug = ramp(f, 0.42, 0.55) * (1 - ramp(f, 0.62, 0.8));
        c = near > 0.3 ? W.port.g : FIST;
      } else {
        const b = (S.start + n * S.each) / all;
        out.mix(at(W.port), home, ramp(u, b, b + (1 - b) * 0.4));
        const r = clamp((u - b - (1 - b) * 0.42) / ((1 - b) * 0.55), 0, 1);
        G.rack = Math.sin(r * Math.PI);
      }
      if (t < S.start) c = u * all > S.start * 0.5 ? OPEN : c;
    } else if (M.action === 'revolver') {
      // Cylinder out, cases out, six fresh ones from the speed loader, cylinder home.
      G.open = u < 0.24 ? ramp(u, 0.1, 0.2) : 1 - ramp(u, 0.82, 0.9);
      const drum = _t1.copy(at(W.drum));
      const seat = _t2.copy(at(W.seat));
      const swung = 0.018 * G.open;
      drum.p.addScaledVector(_a.set(1, 0, 0).applyQuaternion(gun.q), swung);
      seat.p.addScaledVector(_a.set(0, 0, 1).applyQuaternion(gun.q), 0.0253 * (ramp(u, 0.6, 0.68) - 1) - 0.02 * (1 - ramp(u, 0.5, 0.6)));
      c = W.drum.g;
      if (u < 0.1) go(home, drum, 0, 0.1);
      else if (u < 0.28) {
        out.copy(drum);
        // The rod is pushed and the cases fall.
        out.p.addScaledVector(_a.set(0, 0, 1).applyQuaternion(gun.q), -0.025 * ramp(u, 0.19, 0.23) * (1 - ramp(u, 0.24, 0.28)));
        this.tug = ramp(u, 0.18, 0.23) * (1 - ramp(u, 0.24, 0.3));
      } else if (u < 0.4) go(drum, _pouch, 0.28, 0.4);
      else if (u < 0.58) {
        go(_pouch, seat, 0.42, 0.58, 0.04);
        c = W.seat.g;
        g.mag = true;
      } else if (u < 0.7) {
        out.copy(seat);
        c = W.seat.g;
        g.mag = u < 0.68;
      } else if (u < 0.8) go(seat, drum, 0.7, 0.8, 0.03);
      else if (u < 0.9) out.copy(drum);
      else go(drum, home, 0.9, 1);
      g.magShown = g.mag && u > 0.41;
      this.parts.rounds.visible = u < 0.22 || u >= 0.68;
    } else if (M.action === 'tube') {
      // A rocket off the back, its tail into the muzzle, and home.
      const seat = _t1.copy(at(W.mag));
      const front = _t2.copy(at(W.mag, 0.15, Z));
      _pouch.p.set(0.26, -0.16, 0.0);
      c = u < 0.24 ? OPEN : W.mag.g;
      if (u < 0.2) go(home, _pouch, 0.02, 0.2);
      else if (u < 0.56) go(_pouch, front, 0.27, 0.56, 0.07);
      else if (u < 0.78) {
        go(front, seat, 0.6, 0.76);
        this.tug = -ramp(u, 0.7, 0.76) * (1 - ramp(u, 0.76, 0.78));
      } else go(seat, home, 0.8, 0.97);
      g.mag = u > 0.24 && u < 0.78;
      g.magShown = u > 0.24;
      if (u >= 0.78 && u > 0.82) c = this.grip.L;
    } else {
      // Magazine out, a new one from the belt, home with a push, and the action worked.
      const mag = _t1.copy(at(W.mag));
      const axis = this.long ? MAG_LONG : MAG_PISTOL;
      const low = _t2.copy(at(W.mag, -0.1, axis));
      const right = this.rightCharge;
      c = W.mag.g;
      if (u < 0.12) go(home, mag, 0, 0.12, 0.02);
      else if (u < 0.23) {
        // Pulled down and thrown away.
        go(mag, low, 0.14, 0.23);
        g.mag = true;
        this.tug = ramp(u, 0.12, 0.15) * (1 - ramp(u, 0.17, 0.22));
      } else if (u < 0.38) {
        go(low, _pouch, 0.23, 0.38);
        g.magShown = false;
        if (u > 0.27) c = OPEN;
      } else if (u < 0.6) {
        go(_pouch, low, 0.42, 0.6);
        g.mag = true;
        g.magShown = u > 0.4;
      } else if (u < 0.7) {
        go(low, mag, 0.6, 0.69);
        g.mag = true;
        this.tug = -ramp(u, 0.67, 0.695);
      } else if (right) {
        go(mag, home, 0.71, 0.82);
        c = u > 0.76 ? this.grip.L : c;
        G.rack = u < 0.87 ? ramp(u, 0.81, 0.87) : 1 - ramp(u, 0.88, 0.93);
      } else {
        const a = u < 0.87 ? ramp(u, 0.82, 0.87) : 1 - ramp(u, 0.88, 0.9);
        const ch = _t2.copy(at(W.charge, -(M.handleTravel || M.slideTravel) * a, Z));
        G.rack = a;
        this.tug = a * 0.7;
        if (u < 0.81) go(mag, ch, 0.71, 0.81, 0.03);
        else if (u < 0.9) out.copy(ch);
        else go(ch, home, 0.905, 1);
        c = u < 0.76 ? c : u < 0.94 ? W.charge.g : this.grip.L;
      }
    }
    if (k < 1) out.mix(home, out, ease(k));
    return c;
  }

  /** The magazine, the speed loader or the shell in the left hand. */
  moveParts(gun) {
    const { parts: P, work: W, model: M, carry: g } = this;
    const hand = this.arms[0];
    // The gun as it would be if this hand were in its place on it; then in the gun's frame.
    const rel = (H, slide) => {
      this.gunIn(LEFT, H.arr || (H.arr = { q: H.q, qq: H.q, k: H.k.toArray() }), hand, _pp);
      _qi.copy(gun.q).invert();
      _pp.p.sub(gun.p).applyQuaternion(_qi);
      _pp.q.premultiply(_qi);
      return _pp;
    };
    if (M.pump) {
      if (P.round) {
        P.round.visible = g.round;
        if (g.round) {
          rel(W.port);
          P.round.quaternion.copy(_pp.q);
          P.round.position.fromArray(M.points.load).applyQuaternion(_pp.q).add(_pp.p);
        }
      }
      return;
    }
    const m = P.mag;
    if (!m) return;
    m.visible = g.magShown && (M.loader ? g.mag : true);
    if (g.mag) {
      rel(M.loader ? W.seat : W.mag);
      const r = m.userData.rest;
      _a.copy(r);
      if (M.loader) _a.set(M.openAt[0] + r.x, M.openAt[1], r.z + 0.0253);
      m.position.copy(_a).applyQuaternion(_pp.q).add(_pp.p);
      m.quaternion.copy(_pp.q);
    } else {
      m.position.copy(m.userData.rest);
      m.quaternion.identity();
    }
  }
}

// How far back the left hand may slide on the fore-end (m).
const SLIDE = { smg: 0.02, rifle: 0.06, ak: 0.05, shotgun: 0.03, sniper: 0.03, rpg: 0.05 };

// Where a tube lies on the shoulder.
const OVER = [-0.148, 0.325, 0.0];

/**
 * The front of the chest and the shoulder, as measured on his body: how far (m) it stands out before
 * the chest's bone at y (rows, from 0.1 up) and to the right of the middle (columns, from 0.06).
 */
const FRONT = {
  y: [0.1, 0.14, 0.18, 0.2, 0.22, 0.24, 0.26, 0.28, 0.3, 0.32],
  z: [
    [0.173, 0.168, 0.166, 0.147, 0.114, 0.097, 0.09, 0.09],
    [0.175, 0.173, 0.17, 0.164, 0.151, 0.136, 0.091, 0.089],
    [0.172, 0.17, 0.166, 0.159, 0.143, 0.138, 0.117, 0.107],
    [0.168, 0.165, 0.161, 0.148, 0.148, 0.131, 0.114, 0.105],
    [0.154, 0.15, 0.145, 0.134, 0.129, 0.116, 0.11, 0.105],
    [0.145, 0.139, 0.137, 0.134, 0.115, 0.106, 0.101, 0.1],
    [0.132, 0.122, 0.112, 0.105, 0.102, 0.094, 0.092, 0.088],
    [0.108, 0.097, 0.097, 0.08, 0.072, 0.078, 0.076, 0.061],
    [0.094, 0.086, 0.078, 0.06, 0.058, 0.046, 0.03, 0.03],
    [0.09, 0.073, 0.061, 0.056, 0.014, 0, -0.03, -0.06],
  ],
};
/** ... at a place of the chest (nothing beside the arm or above the shoulder). */
export function chestAt(x, y) {
  const c = clamp((Math.abs(x) - 0.06) / 0.02, 0, 7);
  if (Math.abs(x) > 0.23 || y > 0.335 || y < -0.2) return -1;
  const Y0 = FRONT.y;
  let i = 0;
  while (i < Y0.length - 2 && y > Y0[i + 1]) i++;
  const v = clamp((y - Y0[i]) / (Y0[i + 1] - Y0[i]), 0, 1);
  const j = Math.min(6, Math.floor(c));
  const u = c - j;
  const row = (r) => lerp(FRONT.z[r][j], FRONT.z[r][j + 1], u);
  return lerp(row(i), row(i + 1), v);
}

/** The outline of a gun behind its grip: top and bottom, both sides, every few centimetres. */
const EDGE = {};
function stockEdge(id, model) {
  if (EDGE[id]) return EDGE[id];
  const a = model.parts.body.geo.attributes.position;
  const z0 = model.points.stock[2];
  const N = 7;
  const bins = Array.from({ length: N }, () => [9, -9, 0]);
  for (let i = 0; i < a.count; i++) {
    const z = a.getZ(i);
    if (z > -0.03) continue;
    const b = bins[clamp(Math.floor(((z - z0) / (-0.03 - z0)) * N), 0, N - 1)];
    b[0] = Math.min(b[0], a.getY(i));
    b[1] = Math.max(b[1], a.getY(i));
    b[2] = Math.max(b[2], Math.abs(a.getX(i)));
  }
  const out = [];
  bins.forEach(([lo, hi, w], k) => {
    if (hi < lo) return;
    // (The edges are rounded.)
    const z = z0 + ((k ? k + 0.5 : 0) / N) * (-0.03 - z0);
    for (const x of [-w * 0.7, w * 0.7]) for (const y of [lo + 0.006, (lo + hi) / 2, hi - 0.006]) out.push([x, y, z]);
  });
  return (EDGE[id] = out);
}

const FLASH_SIZE = { pistol: 0.75, revolver: 1.1, shotgun: 1.35, sniper: 1.25, rpg: 1.6 };
const _eq = new Q4();
/** Pitch (+ down), yaw (+ left), roll (+ top to the right) of a gun held in front of the chest. */
const eq2 = (x, y, z) => _eq.setFromEuler(_e.set(x, y, z, 'YXZ'));
const POUCH = eq(-0.25, -0.5, 0.12);
const MAG_LONG = new V3(0, 1, 0.12).normalize();
const MAG_PISTOL = new V3(0, 0.98, 0.2).normalize();
const _rt = new Pose();
const _lt = new Pose();
const _home = new Pose();
const _pouch = new Pose();
const _tmp = new Pose();
const _t1 = new Pose();
const _t2 = new Pose();
const _elL = new V3();
const _elR = new V3();
const _bolt = { k: null, q: null, qq: null };

const BAT_TWO = [-0.045, 0.047]; // where the left and the right hand hold the handle (m from its middle)
const BAT_ONE = -0.03; // ... and one hand alone
const BAT_POLES = [new V3(0.7, -1, -0.1), new V3(-0.8, -1, -0.15)];
const _two = new Pose();

/** The bat: in the right fist at his side, in both when he fights. */
export class BatHold extends Hold {
  constructor(anim, pivot, w) {
    super(anim, pivot, w);
    this.both = 0; // how much it is held in both hands
    this.want = new Pose(); // where the pose of the body wants it (chest's frame)
    this.last = new Pose();
    this.easeT = 1;
    this.was = false;
    this.hand = new Pose(); // in the right hand alone, in the hand's frame
    const q = new Q4(...this.grip.R.q).normalize().invert();
    // (Let down a little between the fingers.)
    this.hand.q.setFromAxisAngle(X, 0.2).multiply(q);
    this.hand.p.copy(anim.rest[B.fingersR]).sub(_a.fromArray(this.grip.R.k).applyQuaternion(q)).sub(_a.set(0, 0, BAT_ONE).applyQuaternion(this.hand.q));
    this.hang();
  }

  /** In the right hand and nowhere else. */
  hang() {
    const { pivot, anim } = this;
    const h = anim.bones[B.handR];
    if (pivot.parent !== h) h.add(pivot);
    pivot.position.copy(this.hand.p);
    pivot.quaternion.copy(this.hand.q);
  }

  /** The hand `S` round the handle z along it, turned round it so that the wrist stays straight. */
  round(S, z, elbow, out) {
    const H = S.sd > 0 ? this.grip.L : this.grip.R;
    const { gun } = this;
    _q3.set(...H.q).normalize();
    // Up the forearm: how the grip has it, and how the arm comes in.
    _a.copy(Y).applyQuaternion(_q3);
    _b.copy(Z).multiplyScalar(z).applyQuaternion(gun.q).add(gun.p).negate().add(elbow).applyQuaternion(_qi.copy(gun.q).invert());
    _q2.setFromAxisAngle(Z, Math.atan2(_b.y, _b.x) - Math.atan2(_a.y, _a.x));
    out.q.copy(gun.q).multiply(_q2).multiply(_q3);
    _b.fromArray(H.k).applyQuaternion(_q2);
    _b.z += z;
    _a.copy(this.anim.rest[S.fingers]).applyQuaternion(out.q);
    out.p.copy(_b).applyQuaternion(gun.q).add(gun.p).sub(_a);
    return out;
  }

  /** two: both hands hold it now; swap: the pose has just changed to another one. */
  solve(dt, two, swap) {
    const { anim, gun, arms, pivot } = this;
    if (swap || two !== this.was) {
      this.easeT = 0;
      this.last.copy(gun);
    }
    this.easeT += dt;
    this.both = clamp(this.both + ((two ? 1 : -1) * dt) / 0.14, 0, 1);
    this.was = two;
    if (this.both <= 0 || anim.lite) {
      this.hang();
      this.fingers(LEFT, null, 0);
      this.fingers(RIGHT, this.grip.R, 1);
      if (!pivot.visible) this.fingers(RIGHT, null, 0);
      return;
    }
    const k = ease(this.both);
    this.frames();
    const L = this.handNow(LEFT, arms[0]);
    _elL.copy(this.elbow);
    const R = this.handNow(RIGHT, arms[1]);
    _elR.copy(this.elbow);
    // From the right hand to where both have it, gliding from one pose to the next.
    _pp.q.multiplyQuaternions(R.q, this.hand.q);
    _pp.p.copy(this.hand.p).applyQuaternion(R.q).add(R.p);
    _two.copy(this.want);
    if (this.easeT < 0.1) _two.mix(this.last, _two, ease(this.easeT / 0.1));
    if (two) gun.copy(k < 1 ? _two.mix(_pp, _two, k) : _two);
    else gun.mix(_pp, this.want, k);
    const chest = anim.bones[B.chest];
    if (pivot.parent !== chest) chest.add(pivot);
    for (let n = 0; n < 2; n++) {
      // (Whatever is out of reach comes nearer.)
      for (const [S, z, el] of [[RIGHT, BAT_TWO[1], _elR], [LEFT, BAT_TWO[0], _elL]]) {
        if (this.reachOver(S, this.round(S, z, el, _rt).p, _c) > 0) gun.p.addScaledVector(_c, k);
      }
    }
    this.round(RIGHT, lerp(BAT_ONE, BAT_TWO[1], k), _elR, _rt);
    this.round(LEFT, BAT_TWO[0], _elL, _lt);
    if (k < 1) {
      _rt.mix(R, _rt, k);
      _lt.mix(L, _lt, k);
    }
    this.arm(RIGHT, _rt, _pole.copy(BAT_POLES[1]), _elR, k * 0.5);
    this.arm(LEFT, _lt, _pole.copy(BAT_POLES[0]), _elL, k * 0.5);
    arms[1].copy(_rt);
    arms[0].copy(_lt);
    this.fingers(RIGHT, this.grip.R, 1);
    this.fingers(LEFT, this.grip.L, k);
    pivot.position.copy(gun.p);
    pivot.quaternion.copy(gun.q);
  }
}
