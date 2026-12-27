import * as THREE from 'three';
import { GAIT, SWAY } from '../config/tuning.js';
import { poseFall } from './Falls.js';
import { B, BONE_COUNT } from './CharacterModel.js';
import { clamp, lerp, wrapAngle } from '../core/math.js';
import { HERO_FIST, HERO_GRIP, HERO_BEND, HERO_BREATH } from './HeroModel.js';
import { FaceMotion } from './HeroFace.js';
import { GunHold } from './GunHold.js';
import { WheelHold } from './WheelHold.js';
import { seatPose, SIT_HIP_Y } from './SeatPose.js';
import { entryBends, entryFoot, entryHands } from './CarEntry.js';
import { HOLD } from '../config/weapons.js';
import { BAT_READY, BLOCK, BREATH, GLANCE, GUARD, HIT, JOLT, JUMP, LAND, LEAP, RISE, SLIP, START, STOP, STRIKES, WEIGHT, gait, swingHeight, swingTravel, FIDGETS } from './Motion.js';

// Animation: keyframed clips (Motion.js) for the gaits, strikes and reactions, laid over each
// other and over solvers that keep feet on the ground and hands on what they hold. Changing from
// one state to another never cuts: the difference between the pose shown and the new one is
// carried over and dies out in 0.15-0.25 s, with the speed the limbs had (see blendPose).
//
// Walking and running are driven by the feet: each foot follows a gait cycle (heel strike, a
// planted stance that rolls from the heel over the ball of the foot, toe-off, then a swing
// forward), and a two-bone IK bends the hip and knee so the ankle lands exactly there, on the
// ground under it (curbs and steps included). Stride length and cadence follow the speed, and a
// planted foot is pinned to its spot in the world until it lifts off, so it never slides: not
// when setting off, stopping or turning either (standing still, the feet shuffle into place with
// small steps). The pelvis bobs twice per cycle, sways over the standing leg and
// turns with the legs while the shoulders turn the other way and the head stays level.
//
// Guns are a chapter of their own: see GunHold.js.

const N = BONE_COUNT;
/** Length (s) of the crossfade between two states. */
const FADE = 0.2;
const FADE_FAST = 0.15; // into and out of strikes, jumps and landings
const FADE_RISE = 0.45; // getting up from the ground
const _off = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _hT = new THREE.Vector3();
const _hP = new THREE.Vector3();
const _hD = new THREE.Vector3();
const _bq = new THREE.Quaternion();
const _bq2 = new THREE.Quaternion();
const _ff = new THREE.Quaternion();
const _foreQ = new THREE.Quaternion();
const _bv = new THREE.Vector3();
const _bw = new THREE.Vector3();
const _bp = new THREE.Vector3();
const _bs = new THREE.Vector3();
const _bm = new THREE.Matrix4();
const _bm2 = new THREE.Matrix4();
const _v3 = [0, 0, 0];
const UP3 = [0, 1, -0.3]; // where the thumb side points with the fists up
/** Centre of the palm in the forearm bone's frame (the elbow is the origin). */
export const HAND_Y = -0.325;
/** Seated hip height (body units) the cars are built around: standing hips 0.95 + SIT_HIP_Y. */
const SIT_HIP_ABS = 0.95 + SIT_HIP_Y;

// Foot geometry in the bind pose (metres): the ankle above the ground, the heel behind it and
// the ball of the foot in front of it.
const ANKLE_H = 0.085;
const HEEL_BACK = 0.075;
const BALL_FWD = 0.105;
const TAU = Math.PI * 2;
/** Gravity on people (PhysicsWorld.js), to tell when a jump will land. */
const AIR_G = 19;
/** Softness (body units) of the pelvis drop the leg IK asks for when a foot is far ahead or behind. */
const SOFT_DROP = 0.025;
const DROP_CAP = 0.08;
/** The longest way a foot stays down under the body (body units). */
const STANCE_MAX = 0.96;
/** Gait cycles per second of a run at v (m/s). */
const runCadence = (v) => Math.max(1.38, 1.47 + 0.096 * (v - 4.4));
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const _D = new THREE.Vector3();
const _H = new THREE.Vector3();
const _u0 = new THREE.Vector3();
const _w0 = new THREE.Vector3();
const _v0 = new THREE.Vector3();
const _u1 = new THREE.Vector3();
const _w1 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _M0 = new THREE.Matrix4();
const _M1 = new THREE.Matrix4();
const _eu = new THREE.Euler();
const _t = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _sup = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _X = new THREE.Vector3(1, 0, 0);
const _Y = new THREE.Vector3(0, 1, 0);
const _qcl = new THREE.Quaternion();
// Leg IK scratch.
const _Mh = new THREE.Matrix4();
const _Mi = new THREE.Matrix4();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qc = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
const _P = new THREE.Vector3();
const _T = new THREE.Vector3();
const _K = new THREE.Vector3();
const _ct = new THREE.Vector3();
const _cp = new THREE.Vector3();
const _ec = new THREE.Euler();
const _fa = { z: 0, y: 0, pitch: 0, toe: 0 };
const _fb = { z: 0, y: 0, pitch: 0, toe: 0 };
const _fo = { z: 0, y: 0, pitch: 0, toe: 0, g: 0 };
const LEGS = [
  { up: B.upperLegL, lo: B.lowerLegL, foot: B.footL, toe: B.toeL, sd: 1 },
  { up: B.upperLegR, lo: B.lowerLegR, foot: B.footR, toe: B.toeR, sd: -1 },
];
const IK_BONES = [B.upperLegL, B.lowerLegL, B.footL, B.toeL, B.upperLegR, B.lowerLegR, B.footR, B.toeR];

// Elbows down and a little out while holding a steering wheel.
// Elbows down and a little out on the wheel (kept inside the door).
const POLE_L_DRIVE = new THREE.Vector3(0.18, -1, -0.25);
const POLE_R_DRIVE = new THREE.Vector3(-0.18, -1, -0.25);
const POLE_L_RIDE = new THREE.Vector3(0.75, -0.8, -0.3);
const POLE_R_RIDE = new THREE.Vector3(-0.75, -0.8, -0.3);
const _arms = new Float32Array(12);
const POLE_L_REACH = new THREE.Vector3(0.7, -1, -0.3);
const POLE_R_REACH = new THREE.Vector3(-0.7, -1, -0.3);
const _keep = new Float32Array(6);
const _from = [0, 0, 0];
const _to = [0, 0, 0];
const _foot = [0, 0, 0];
const _bends = {};
const _hold = {};
const _seatAt = new THREE.Vector3();
const _MW = new THREE.Matrix4();
const _GL = new THREE.Vector3();
const _GR = new THREE.Vector3();

/** Rotation vector direction * angle (0..pi) of a unit quaternion; returns the angle. */
function rotVec(q, out) {
  const s = q.w < 0 ? -1 : 1;
  const l = Math.hypot(q.x, q.y, q.z);
  if (l < 1e-7) {
    out.set(0, 0, 0);
    return 0;
  }
  const a = 2 * Math.atan2(l, q.w * s);
  out.set(q.x, q.y, q.z).multiplyScalar((s * a) / l);
  return a;
}

/** Quintic from x (moving at v) to rest at 0 after D seconds. */
function fade(x, v, t, D) {
  const D2 = D * D;
  const A = -(6 * v * D + 12 * x) / (2 * D2 * D2 * D);
  const Bq = (16 * v * D + 30 * x) / (2 * D2 * D2);
  const C = -(12 * v * D + 20 * x) / (2 * D2 * D);
  return (((A * t + Bq) * t + C) * t * t + v) * t + x;
}

export class CharacterAnimator {
  /** (A passer-by's skeleton changes with who they are: People.js.) */
  get handY() {
    return this.mesh.userData.handY ?? HAND_Y;
  }

  get sitHipY() {
    return this.mesh.userData.hero || this.mesh.userData.real ? SIT_HIP_ABS - this.rest[B.hips].y : SIT_HIP_Y;
  }

  constructor(mesh) {
    this.mesh = mesh;
    this.bones = mesh.skeleton.bones;
    this.rest = mesh.userData.rest;
    // The palm's grip point below the elbow, and the hip drop when seated: the hero model has
    // its own proportions (seated, the hips land at the same height as everyone else's).
    this.cur = new Float32Array(N * 3);
    this.tgt = new Float32Array(N * 3);
    this.ik = new Float32Array(N * 3);
    this.phase01 = Math.random();
    this.phase = this.phase01 * TAU;
    this.time = Math.random() * 10;
    this.hipY = 0;
    this.curHipY = 0;
    this.rootPitch = 0;
    this.curRootPitch = 0;
    this.rootRoll = 0;
    this.curRootRoll = 0;
    this.blend = 14;
    this.footstep = null; // callback(speed) for audio, at each heel strike
    this.groundAt = null; // (x, z) in the character frame -> ground height relative to the feet
    this.lite = false; // far away: no ground sampling, no finger detail
    this.bulk = 1; // build: heavier people walk with their arms further out
    this.weapon = null; // { pivot, w, model, parts }
    this.gun = null; // the hands on it, if it is a gun (GunHold)
    this.stow = null; // the last gun, on its way back to where it is worn
    this.wornAt = null; // (id) -> where a gun is worn on this body
    this.weaponAim = false;
    this.legYaw = 0; // the legs turned towards where they walk, the body facing elsewhere
    // Gait state.
    this.vSm = 0;
    this.prevV = 0;
    this.accSm = 0;
    this.prevFL = 0;
    this.prevFR = 0;
    this.ikW = 0;
    this.loco = {
      active: false,
      hipY: 0,
      hipX: 0,
      legs: [
        { x: 0.1, y: ANKLE_H, z: 0, pitch: 0, toe: 0, yaw: 0, ground: 0 },
        { x: -0.1, y: ANKLE_H, z: 0, pitch: 0, toe: 0, yaw: 0, ground: 0 },
      ],
    };
    // Where each foot stands in the world (see planFeet).
    this.owner = null; // the character (x, z, heading), needed to pin feet to the ground
    this.planned = false;
    this.walking = false;
    this.phErr = 0;
    this.feet = [0, 1].map(() => ({ mode: 'plant', wx: 0, wz: 0, yaw: 0, sx: 0, sz: 0, sYaw: 0, u0: 0, t: 0, y0: 0, pitch: 0, y: ANKLE_H, d: 0, oy: 0, op: 0, od: 0, off: 0 }));
    this.prevMode = 'locomotion';
    this.airVy = 0;
    this.airT = 0; // time in the air, how much of a leap it is (0 = from standing), which leg leads
    this.leap = 0;
    this.lead = 0;
    this.landT = 9;
    this.landK = 0;
    this.landRun = 0;
    this.curlL = 0.3;
    this.curlR = 0.3;
    this.toeOut = 0.08;
    this.stillT = 0; // standing with nothing to do, and what they do about it (see fidget)
    this.fidgetAt = 6;
    this.fidgetT = null;
    this.fidgetN = 0;
    this.fidgetOut = 1;
    this.fight = 0; // 0..1: fighting stance (left foot forward, knees soft)
    this.fightTo = 0;
    this.block = 0; // 0..1: behind the raised forearms
    this.lungT = Math.random() * 4; // where in a breath, and how deep it is (0..1)
    this.lung = 0;
    this.joltT = 9; // since a blow landed on them
    this.sway = { x: 0, vx: 0, z: 0, vz: 0, gas: 0, brake: 0, clutch: 0 }; // sitting in a moving car: thrown forward, to the side
    this.heel = 0; // back heel coming up behind a right-hand punch
    this.heelF = 0; // ... and the front one behind a left hook
    // Crossfade between states: what is left of the old pose, per bone (turn axis, angle and its
    // speed), and for the pelvis (x, y, z) and the root (pitch, roll).
    this.shown = new Float32Array(N * 4); // pose on screen
    this.shown0 = new Float32Array(N * 4); // ... one frame earlier
    this.goal = new Float32Array(N * 4); // pose asked for last frame
    for (let b = 0; b < N; b++) this.shown[b * 4 + 3] = this.shown0[b * 4 + 3] = this.goal[b * 4 + 3] = 1;
    this.off = new Float32Array(N * 5);
    this.pel = new Float32Array(5);
    this.pel0 = new Float32Array(5);
    this.pelOff = new Float32Array(10);
    this.pelGoal = new Float32Array(5);
    this.fadeT = 9;
    this.fadeD = FADE;
    this.fresh = true;
    this.key = { mode: '', atk: null, atkT: 0, guard: false, gesture: null, aim: false, weapon: null, grip: false };
    this.exact = true; // the pose is shown as computed (clips), not eased towards
    this.softDrop = SOFT_DROP; // over how much of a shortfall that begins (m)
    this.drop = 0; // how far the pelvis has come down for the legs to reach
    this.legsW = 0;
    // Setting off, stopping, turning, taking a hit, getting up.
    this.startT = 9;
    this.stopT = 9;
    this.stopK = 0;
    this.topV = 0;
    this.riseT = 9;
    this.turnSm = 0;
    this.turnSlow = 0;
    this.prevH = null;
    this.hitT = 9;
    this.hitX = this.hitZ = this.hitTwist = this.hitK = 0;
    this.hitZone = null;
    this.hitSide = 0;
    this.pivT = 9;
    this.pivPos = new THREE.Vector3();
    this.pivQ = new THREE.Quaternion();
    this.pivOn = null;
    this.legW = [1, 1]; // how much of the leg IK each leg takes (getting in and out of cars)
  }

  /** Weapon in hand: `pivot` holds the model in its gun frame (see Weapons.js). */
  setWeapon(pivot, w, model, parts = null) {
    const last = this.gun;
    const old = this.weapon;
    this.weapon = pivot ? { pivot, w, model, parts } : null;
    this.gun = null;
    this.weaponAim = null;
    this.pivOn = null;
    // The last gun goes back to where it is worn before the next one is drawn.
    this.stow?.pivot.parent?.remove(this.stow.pivot);
    this.stow = null;
    const place = last && last.pivot.visible && w?.kind !== 'melee' && this.prevMode === 'locomotion' && this.wornAt?.(last.w.id);
    if (place) {
      this.stow = last;
      last.back0 = place;
      last.pivot.name = 'weapon-stow';
    } else old?.pivot.parent?.remove(old.pivot);
    if (!pivot) return;
    if (w.kind !== 'gun') return this.carryWeapon();
    this.gun = new GunHold(this, pivot, w, model, parts);
    const from = this.wornAt?.(w.id);
    if (from && this.prevMode === 'locomotion') this.gun.draw(from, place ? HOLD.stow : 0);
    this.gun.shown = true;
  }

  set(bone, x, y = 0, z = 0) {
    const i = bone * 3;
    this.tgt[i] = x;
    this.tgt[i + 1] = y;
    this.tgt[i + 2] = z;
  }

  clear() {
    this.tgt.fill(0);
    this.hipY = 0;
    this.rootPitch = 0;
    this.rootRoll = 0;
    this.blend = 14;
    this.loco.active = false;
    this.loco.hipZ = 0;
    this.loco.legs[0].knee = this.loco.legs[1].knee = 0.14;
    this.loco.legs[0].kneeYaw = this.loco.legs[1].kneeYaw = 0;
    this.exact = false;
    this.curlL = this.curlR = 0.3;
  }

  /** A blow is caught on the forearms. */
  jolt() {
    this.joltT = 0;
  }

  /**
   * A blow (or a bullet) lands: (dx, dz) is where it pushes in the world, power about 1 for a
   * punch, twist -1..1 turns the head and shoulders (+ : towards their left). For a bullet: the
   * part of the body and its side.
   */
  hit(dx, dz, power = 1, twist = 0, zone = null, side = 0) {
    const h = this.owner?.heading || 0;
    const l = Math.hypot(dx, dz) || 1;
    this.hitX = (dx * Math.cos(h) - dz * Math.sin(h)) / l;
    this.hitZ = (dx * Math.sin(h) + dz * Math.cos(h)) / l;
    this.hitZone = zone; // a bullet: where, and on which side (+1 their left)
    this.hitSide = side;
    // (A shoulder or an arm is thrown the way the bullet goes, and the body turns after it.)
    this.hitTwist = zone === 'arm' ? clamp(-this.hitZ * side + this.hitX * 0.3, -1, 1) : twist;
    this.hitK = Math.min(1.7, power);
    this.hitT = 0;
  }

  /**
   * state: { mode, speed, grounded, vy, t (0..1 progress for transitions), turn }
   * modes: locomotion, air, sit, enter, exit, knocked, down, getup, surrender, dead, punch
   * Upper-body extras: aim (gun raised), aimPitch, recoil, atk/atkT (melee), gesture, guard;
   * moveX/moveZ: walking direction relative to the facing (strafing while aiming);
   * prep (0..1): crouching to jump.
   */
  update(dt, s) {
    this.time += dt;
    this.clear();
    // Landing: remember how fast we came down, and give at the knees for a moment.
    if (this.prevMode === 'air' && s.mode !== 'air') {
      this.landK = clamp(-this.airVy / 8, 0.12, 1.25);
      this.landT = 0;
      this.landRun = smooth(((s.speed || 0) - 1) / 2.5);
      // A leap comes down on the leading leg, and that is where the run goes on.
      if (this.leap > 0.3) this.phase01 = this.lead === 0 ? 0.03 : 0.53;
    }
    if (s.mode === 'air' && this.prevMode !== 'air') {
      this.airT = 0;
      this.leap = smooth(((s.speed || 0) - 1.4) / 1.8);
      // The foot that came down last pushes off, the other leg swings up.
      this.lead = this.phase01 < 0.5 ? 1 : 0;
    }
    if (s.mode === 'air') this.airVy = s.vy || 0;
    if (this.prevMode === 'down' && s.mode === 'locomotion') this.riseT = 0;
    this.prevMode = s.mode;
    if (s.fall) {
      if (s.mode === 'dead') this.fallOver(s.fall, dt);
      else if (s.fall.on) s.fall = null;
    }
    this.landT += dt;
    this.airT += dt;
    this.riseT += dt;
    this.hitT += dt;
    this.joltT += dt;
    // Breathing: faster and deeper after a run.
    const puffed = this.face?.breath || 0;
    this.lungT += dt * (1 + 1.9 * puffed);
    this.lung = BREATH.at(this.lungT);
    this.block += ((s.block ? 1 : 0) - this.block) * (1 - Math.exp(-18 * dt));
    if (s.mode === 'sit' || s.mode === 'ride') this.swing(s.car, dt);
    // How fast they turn on the spot or in a curve (rad/s, + left), smoothed.
    const hd = this.owner ? this.owner.heading : 0;
    const tr = this.prevH === null || dt <= 0 ? 0 : clamp(wrapAngle(hd - this.prevH) / dt, -7, 7);
    this.prevH = hd;
    this.turnSm += (tr - this.turnSm) * (1 - Math.exp(-9 * dt));
    this.turnSlow += (this.turnSm - this.turnSlow) * (1 - Math.exp(-5 * dt));
    const upright = s.mode === 'locomotion' || s.mode === 'air';
    const gun = this.gun;
    if (gun) gun.think(dt, s, upright);
    switch (s.mode) {
      case 'air':
        this.poseAir(s);
        break;
      case 'sit':
        this.poseSit(s, 1);
        this.poseSway(s);
        if (s.gripL) this.poseWheel(s.gripL, s.gripR);
        else if (s.passenger) this.poseHandsOnLap(s);
        break;
      case 'ride':
        this.planned = false;
        this.poseRide(s, 1);
        break;
      case 'bench':
        this.poseBench();
        break;
      case 'enter':
      case 'exit':
        if (s.ride) this.poseRide(s, s.mode === 'enter' ? clamp(s.t, 0, 1) : 1 - clamp(s.t, 0, 1));
        else this.poseTransition(s);
        break;
      case 'knocked':
        this.poseKnocked(s);
        break;
      case 'down':
      case 'dead':
        this.poseDown(s);
        break;
      case 'surrender':
        this.poseSurrender(s);
        break;
      case 'punch':
        this.poseLocomotion(dt, s);
        this.poseStrike('jabR', clamp(s.t, 0, 1) * 0.54);
        break;
      default:
        this.poseLocomotion(dt, s);
    }
    // Upper-body overlays on top of walking / running / jumping.
    let bat = false;
    if (upright) {
      if (s.atk) bat = this.poseStrike(s.atk, s.atkT || 0);
      else if (gun && gun.pivot.visible) gun.posture(s);
      else if (s.aim) this.poseAim(s);
      else if (s.gesture) this.poseGesture(s);
      else if (s.guard) bat = this.poseGuard();
      if (s.dodge > 0) this.poseDodge(s);
      if (this.hitT < 0.7) this.poseHit();
      // Leaning out of cover, to the right (+) or the left.
      const n = s.lean || 0;
      if (n) {
        this.loco.hipX -= 0.05 * n;
        this.tgt[B.spine * 3 + 2] += 0.2 * n;
        this.tgt[B.head * 3 + 2] -= 0.08 * n;
      }
    }
    if (s.reachK > 0 && s.reachAt) this.reach(s);
    if (!this.loco.active) this.planned = false;
    if (this.weapon && !gun && !bat) this.carryWeapon();
    // Hands: a fist in a fight or round the bat, relaxed otherwise (round a gun: GunHold).
    if (this.weapon && !gun) this.curlR = 1.45;
    if (!this.lite) this.poseHands();
    if (this.mesh.userData.hero && this.owner) {
      // The face, and the head going after the eyes.
      const f = (this.face ||= new FaceMotion());
      f.update(dt, s, this);
      const T = this.tgt;
      const k = this.fidgetT === null ? 1 : 0.4;
      T[B.neck * 3 + 1] += f.headX * 0.4 * k;
      T[B.head * 3 + 1] += f.headX * 0.6 * k;
      T[B.head * 3] -= f.headY * 0.7 * k;
      T[B.neck * 3] -= f.headY * 0.3 * k;
    }
    this.distributeSpine();

    // Clips are shown as they are; aiming, driving and gestures ease towards their pose.
    const k = this.exact ? 1 : 1 - Math.exp(-this.blend * dt);
    for (let i = 0; i < N * 3; i++) this.cur[i] += (this.tgt[i] - this.cur[i]) * k;
    this.curHipY += (this.hipY - this.curHipY) * k;
    this.curRootPitch += (this.rootPitch - this.curRootPitch) * k;
    this.curRootRoll += (this.rootRoll - this.curRootRoll) * k;
    // Walking and running: the feet lead (IK), faded in and out around jumps, seats and falls.
    const lo = this.loco;
    // (Coming down they take over almost at once: the ground is where it is.)
    this.legsW = clamp(this.legsW + ((lo.active ? 1 : -1) * dt) / (lo.active && this.landT < 0.3 ? 0.016 : FADE_FAST), 0, 1);
    this.ikW = smooth(this.legsW);
    this.blendPose(dt, s);
    if (this.ikW > 0) this.solveLegs(lo, this.ikW, dt);
    if (this.stow?.stash(dt, this.stow.back0)) {
      this.stow.pivot.parent?.remove(this.stow.pivot);
      this.stow = null;
      this.again = true;
    }
    if (gun) {
      if (this.stow) gun.from.copy(this.stow.arms[1]);
      if (gun.away && gun.pivot.visible) gun.putAway(dt);
      else gun.solve(dt, s);
    } else if (this.weapon) this.settleWeapon(dt);
    // Driving: the hands on the wheel.
    if (!this.lite && (this.wheel || s.rim)) (this.wheel ||= new WheelHold(this)).solve(dt, s, s.mode === 'sit' && !!s.rim);
  }

  /** Has the state changed since the last frame? Returns the length of the crossfade it needs. */
  stateChange(s) {
    const K = this.key;
    let d = 0;
    const mode = s.mode;
    const atk = s.atk || null;
    const atkT = s.atkT || 0;
    if (mode !== K.mode) d = K.mode === 'down' ? FADE_RISE : mode === 'air' || K.mode === 'air' ? FADE_FAST : mode === 'down' || mode === 'dead' ? 0.25 : FADE;
    if (atk !== K.atk || (atk && atkT < K.atkT - 1e-6)) d = Math.max(d, atk ? FADE_FAST : FADE);
    if (!!s.guard !== K.guard || (s.gesture || null) !== K.gesture || (!this.gun && !!s.aim) !== K.aim || this.weapon !== K.weapon || this.again || !!s.gripL !== K.grip) d = Math.max(d, FADE);
    K.mode = mode;
    K.atk = atk;
    K.atkT = atkT;
    K.guard = !!s.guard;
    K.gesture = s.gesture || null;
    K.aim = !this.gun && !!s.aim;
    this.again = false;
    K.weapon = this.weapon;
    K.grip = !!s.gripL;
    return d;
  }

  /**
   * Writes the pose to the bones. When the state changes, the difference between the pose on
   * screen and the new one is measured once, with its speed, and fades to nothing along a quintic
   * curve: the new motion plays at full strength from its first frame and nothing jumps.
   */
  blendPose(dt, s) {
    const { shown, shown0, goal, off, pel, pel0, pelOff, pelGoal, cur, bones } = this;
    let D = this.stateChange(s);
    const lo = this.loco;
    const w = lo.active ? 1 : 0;
    const hx = lo.active ? lo.hipX : 0;
    const hz = lo.active ? lo.hipZ : 0;
    const hy = w ? lo.hipY : this.curHipY;
    // A pose that jumps for any other reason is caught as well.
    const limit = Math.cos((0.45 + 26 * dt) / 2);
    for (let b = 0; b < N; b++) {
      _bq.setFromEuler(_eu.set(cur[b * 3], cur[b * 3 + 1], cur[b * 3 + 2]));
      const j = b * 4;
      if (!D && this.exact && b !== B.root) {
        const dot = Math.abs(_bq.x * goal[j] + _bq.y * goal[j + 1] + _bq.z * goal[j + 2] + _bq.w * goal[j + 3]);
        if (dot < limit && !(this.ikW > 0.99 && IK_BONES.includes(b))) D = FADE_FAST;
      }
      goal[j] = _bq.x;
      goal[j + 1] = _bq.y;
      goal[j + 2] = _bq.z;
      goal[j + 3] = _bq.w;
    }
    pelGoal[0] = hx;
    pelGoal[1] = hy;
    pelGoal[2] = hz;
    pelGoal[3] = this.curRootPitch;
    pelGoal[4] = this.curRootRoll;
    if (this.fresh) {
      this.fresh = false;
      D = 0;
      this.fadeT = 9;
      shown.set(goal);
      pel.set(pelGoal);
    }
    if (D) {
      this.fadeT = 0;
      this.fadeD = D;
      const idt = dt > 0 ? 1 / dt : 0;
      for (let b = 0; b < N; b++) {
        const j = b * 4;
        const o = b * 5;
        // What is left over: shown = off * goal.
        _bq.fromArray(goal, j).invert();
        _bq2.fromArray(shown, j).multiply(_bq);
        const a = rotVec(_bq2, _off);
        // Its speed along that turn.
        _bq.fromArray(shown0, j).invert();
        _bq2.fromArray(shown, j).multiply(_bq);
        rotVec(_bq2, _vel);
        if (a > 1e-5) _off.multiplyScalar(1 / a);
        off[o] = _off.x;
        off[o + 1] = _off.y;
        off[o + 2] = _off.z;
        off[o + 3] = a;
        off[o + 4] = clamp(_vel.dot(_off) * idt, (-5 * a) / D, 0);
      }
      for (let i = 0; i < 5; i++) {
        const a = pel[i] - pelGoal[i];
        pelOff[i] = a;
        const v = (pel[i] - pel0[i]) * idt;
        pelOff[i + 5] = a > 0 ? clamp(v, (-5 * a) / D, 0) : clamp(v, 0, (-5 * a) / D);
      }
    }
    this.fadeT += dt;
    shown0.set(shown);
    pel0.set(pel);
    const T = this.fadeT;
    const live = T < this.fadeD;
    for (let b = 0; b < N; b++) {
      const j = b * 4;
      _bq.fromArray(goal, j);
      if (live) {
        const o = b * 5;
        const a = fade(off[o + 3], off[o + 4], T, this.fadeD);
        if (a > 1e-5) {
          _off.set(off[o], off[o + 1], off[o + 2]);
          _bq.premultiply(_bq2.setFromAxisAngle(_off, a));
        }
      }
      _bq.toArray(shown, j);
      if (b !== B.root) bones[b].quaternion.copy(_bq);
    }
    for (let i = 0; i < 5; i++) pel[i] = pelGoal[i] + (live ? fade(pelOff[i], pelOff[i + 5], T, this.fadeD) : 0);
    const hips = bones[B.hips];
    const rest = this.rest[B.hips];
    hips.position.set(rest.x + pel[0], rest.y + pel[1], rest.z + pel[2]);
    bones[B.root].rotation.x = pel[3];
    bones[B.root].rotation.z = pel[4];
  }

  /** The weapon glides when it changes from one hold to another (hand, shoulder, both hands). */
  settleWeapon(dt) {
    const piv = this.weapon.pivot;
    const grp = this.mesh.parent;
    if (!grp || !piv.parent || this.lite) return;
    const hold = this.weaponAim;
    if (this.pivOn !== null && this.pivOn !== hold) {
      // Where it was on screen, relative to the character.
      _bm.copy(grp.matrixWorld).invert().multiply(piv.matrixWorld);
      _bm.decompose(this.pivPos, this.pivQ, _bs);
      this.pivT = 0;
    }
    this.pivOn = hold;
    this.pivT += dt;
    if (this.pivT < FADE_FAST) {
      const k = smooth(this.pivT / FADE_FAST);
      piv.parent.updateWorldMatrix(true, false);
      _bm.compose(piv.position, piv.quaternion, piv.scale).premultiply(piv.parent.matrixWorld).premultiply(_bm2.copy(grp.matrixWorld).invert());
      _bm.decompose(_bp, _bq, _bs);
      _bp.lerpVectors(this.pivPos, _bp, k);
      _bq2.copy(this.pivQ).slerp(_bq, k);
      _bm.compose(_bp, _bq2, _bs).premultiply(grp.matrixWorld).premultiply(_bm2.copy(piv.parent.matrixWorld).invert());
      _bm.decompose(piv.position, piv.quaternion, _bs);
    }
  }

  /**
   * The spine is posed as one bend (on `spine`) and shared over its three segments here, so the
   * back curves instead of folding at one point.
   */
  distributeSpine() {
    const t = this.tgt;
    const a = B.spine * 3;
    const b = B.spine2 * 3;
    const c = B.spine3 * 3;
    for (let i = 0; i < 3; i++) {
      const v = t[a + i];
      t[a + i] = v * 0.36;
      t[b + i] += v * 0.32;
      t[c + i] += v * 0.32;
    }
  }

  /** Fingers and thumb curl towards the palm; curlL / curlR 0 = open, 1.5 = fist. */
  poseHands() {
    const cl = this.curlL;
    const cr = this.curlR;
    let fl = 0;
    let fr = 0;
    if (this.mesh.userData.hero && this.owner) {
      // Bare hands clench fully; around a grip they stay as the grip needs them.
      const f = HERO_FIST.value;
      // The creases of his clothes follow the joints.
      const bend = (b) => clamp(Math.abs(this.bones[b].rotation.x) / 1.5, 0, 1);
      HERO_BEND.left.value.set(bend(B.lowerArmL), bend(B.lowerLegL), bend(B.upperLegL));
      HERO_BEND.right.value.set(bend(B.lowerArmR), bend(B.lowerLegR), bend(B.upperLegR));
      const deep = 0.75 + 0.75 * (this.face?.breath || 0);
      HERO_BREATH.value.set(this.lung * deep, BREATH.at(this.lungT - 0.3) * deep);
      const w = this.gun ? 0 : this.weapon ? 0.88 : 1;
      f.x += (clamp((cl - 0.9) / 0.5, 0, 1) * w - f.x) * 0.3;
      f.y += (clamp((cr - 0.9) / 0.5, 0, 1) * w - f.y) * 0.3;
      // (At ease the fingers lie side by side and their tips bend a little more.)
      if (!this.gun) HERO_GRIP.value.set(0.75, 0.75, 0.3 * this.legsW, 0.3 * this.legsW);
      fl = f.x;
      fr = f.y;
    }
    // Relaxed fingers bend at both joints, the index a little less than the others. (A fist is
    // bent at the knuckles here; the hero's shader does the rest.)
    const jl = lerp(0.72, 1, fl);
    const jr = lerp(0.72, 1, fr);
    const kl = 0.55 * (1 - fl);
    const kr = 0.55 * (1 - fr);
    const il = lerp(0.78, 1, fl);
    const ir = lerp(0.78, 1, fr);
    this.set(B.fingersL, cl * 0.12, 0, -cl * jl);
    this.set(B.fingersR, cr * 0.12, 0, cr * jr);
    this.set(B.indexL, cl * 0.12, 0, -cl * jl * il);
    this.set(B.indexR, cr * 0.12, 0, cr * jr * ir);
    this.set(B.fingers2L, 0, 0, -cl * kl);
    this.set(B.fingers2R, 0, 0, cr * kr);
    this.set(B.index2L, 0, 0, -cl * kl * il);
    this.set(B.index2R, 0, 0, cr * kr * ir);
    // (In a fist the thumb folds down over the fingers.)
    // (The hero's hangs down beside the index finger.)
    const own = this.mesh.userData.hero || this.mesh.userData.real ? 1 : 0;
    const tx = lerp(-0.25, 0.85, own);
    const ty = lerp(0.2, -0.05, own);
    const tz = lerp(-0.45, -0.1, own);
    this.set(B.thumbL, lerp(cl * tx, 1.09, fl), lerp(cl * ty, -0.5, fl), lerp(cl * tz, 0.32, fl));
    this.set(B.thumbR, lerp(cr * tx, 1.09, fr), lerp(-cr * ty, 0.5, fr), lerp(-cr * tz, -0.32, fr));
  }

  // ------------------------------------------------------------------ locomotion
  /**
   * Ankle position and foot angles at gait phase f (0 = heel strike) in the walking frame
   * (+z = direction of travel, y = height above the ground). half: half the stance length;
   * beta: the share of the cycle a foot is on the ground; a0: foot pitch at heel strike (toe
   * up, negative); aOff: pitch at toe-off (heel up); lift: swing height.
   */
  footAt(f, half, beta, a0, aOff, lift, run, o, back = 0) {
    // The stance runs from heel strike a little ahead of the hips to toe-off well behind them.
    const front = half * (1 - back);
    const rear = -half * (1 + back);
    if (f < beta) {
      const u = f / beta;
      const P = lerp(front, rear, u);
      let a = 0;
      if (u < 0.18) a = a0 * (1 - smooth(u / 0.18));
      else if (u > 0.55) {
        const k = (u - 0.55) / 0.45;
        a = aOff * k * k;
      }
      this.ankleFrom(P, a, o);
      o.toe = a > 0 ? -a : 0;
      o.g = P;
      return;
    }
    const u = (f - beta) / (1 - beta);
    this.ankleFrom(rear, aOff, _fa);
    this.ankleFrom(front, a0, _fb);
    const e = swingTravel(u, run);
    o.z = lerp(_fa.z, _fb.z, e);
    // Running swings the heel up behind early; walking clears the ground mid-swing.
    const h = swingHeight(u, run);
    o.y = lerp(_fa.y, _fb.y, u) + lift * h;
    o.pitch = lerp(aOff, a0, e) - 0.15 * h * (1 - run * 0.5);
    o.toe = -aOff * Math.max(0, 1 - u * 2.5);
    o.g = lerp(rear, front, e);
  }

  /**
   * Ankle for a foot pitched by a whose flat-foot ground position is P: the heel stays on the
   * ground while the toes are up, the ball of the foot while the heel is up.
   */
  ankleFrom(P, a, o) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (a < 0) {
      o.z = P - HEEL_BACK + ANKLE_H * s + HEEL_BACK * c;
      o.y = ANKLE_H * c - HEEL_BACK * s;
    } else {
      o.z = P + BALL_FWD + ANKLE_H * s - BALL_FWD * c;
      o.y = ANKLE_H * c + BALL_FWD * s;
    }
    o.pitch = a;
  }

  poseLocomotion(dt, s) {
    this.legW[0] = this.legW[1] = 1;
    const sc = this.mesh.scale.x || 1;
    const v = (s.speed || 0) / sc; // in body units, so tall and short people stride alike
    this.vSm += (v - this.vSm) * (1 - Math.exp(-6 * dt));
    const vs = this.vSm;
    const moving = smooth(vs / 0.6);
    const low = (this.low = s.crouch || 0);
    const tuck = (s.tuck || 0) * low;
    const run = smooth((vs - 1.95) / 1.35) * (1 - low);
    const sprint = smooth((vs - 4.7) / 1.9);
    const acc = dt > 0 ? (v - this.prevV) / dt : 0;
    this.prevV = v;
    this.accSm += (clamp(acc, -12, 12) - this.accSm) * (1 - Math.exp(-5 * dt));
    // One gait cycle (left heel strike to the next) covers a stride that grows with speed; the
    // cadence is whatever makes the planted foot move backwards exactly at the walking speed.
    // (A slightly quicker, shorter step when walking keeps the pelvis from dipping at each
    // footfall.)
    // Running keeps its rhythm whatever the speed: round a corner the steps get short, not slow (a
    // slow run hangs in the air with both knees bent).
    const walkS = (0.8 + 0.55 * v - 0.012 * v * v) * 0.88 * (1 - 0.2 * low);
    const cadence = lerp(v / walkS, runCadence(v), run);
    // (Stopped dead there is no cadence to divide by: the length of a slow step.)
    const S = cadence > 1e-6 ? Math.max(0.2, v / cadence) : walkS;
    // (A little faster or slower when the planted foot trails or leads its place in the cycle.)
    if (v > 0.02) this.phase01 = (this.phase01 + cadence * (1 + this.phErr) * dt) % 1;
    this.phase = this.phase01 * TAU;
    // Stance share of the cycle: 60 % walking, about a third running, less when sprinting.
    // (Never longer than the legs can span: getting up to speed the foot lets go early.)
    const beta = Math.min(lerp(lerp(0.6, 0.3, run), 0.23, sprint), STANCE_MAX / S);
    const half = (S * beta) / 2;
    const back = lerp(0.12, 0.2, run);
    const a0 = lerp(-0.3, -0.06, run);
    const aOff = lerp(0.5, 0.8, run);
    const lift = lerp(0.07, 0.34, run) + 0.1 * sprint + 0.05 * low;
    this.fight += (this.fightTo - this.fight) * (1 - Math.exp(-9 * dt));
    this.fightTo = 0;
    const pinned = !!this.owner && !this.lite;
    if (pinned) this.stepOff(v, s, beta);
    const fL = this.phase01;
    const fR = (this.phase01 + 0.5) % 1;
    if (moving > 0.5 && (fL < this.prevFL || fR < this.prevFR)) this.footstep?.(s.speed);
    this.prevFL = fL;
    this.prevFR = fR;
    // Direction of travel relative to the facing (strafing and backing up while aiming).
    let mx = s.moveX ?? 0;
    let mz = s.moveZ ?? 1;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    // Facing one way and walking another, the legs turn (half way) towards the walk, or away from it
    // when backing up, so that they never cross.
    let ly = 0;
    if (Math.abs(mx) > 0.05 || mz < 0) {
      const phi = Math.atan2(mx, mz);
      const lim = this.legYaw * mx < 0 ? 1.35 : 1.85;
      this.backing = Math.abs(phi) > (this.backing ? lim - 0.3 : lim);
      ly = clamp((this.backing ? phi - Math.sign(phi) * Math.PI : phi) * 0.62, -0.9, 0.9) * moving;
    } else this.backing = false;
    this.legYaw += (ly - this.legYaw) * (1 - Math.exp(-9 * dt));
    const legYaw = this.legYaw;
    const idle = 1 - moving;
    const shift = WEIGHT.at(this.time) * idle; // slow weight shift from foot to foot
    const lo = this.loco;
    const ground = this.groundAt && !this.lite ? this.groundAt : null;
    if (pinned) this.planFeet(dt, v, S, half, beta, a0, aOff, lift, run, back, mx, mz);
    else {
      this.planned = false;
      this.phErr = 0;
      for (let i = 0; i < 2; i++) {
        const sd = LEGS[i].sd;
        this.footAt(i === 0 ? fL : fR, half, beta, a0, aOff, lift, run, _fo, back);
        const L = lo.legs[i];
        const gw = sd * lerp(GAIT.width[0], GAIT.width[1], run);
        const gx = gw * Math.cos(legYaw) + mx * _fo.z;
        const gz = -gw * Math.sin(legYaw) + mz * _fo.z;
        // (Crouching: one foot ahead, the other on its ball.)
        const up = i === 1 ? 0.72 * low : 0;
        this.ankleFrom(0, up, _fa);
        L.x = lerp(sd * lerp(GAIT.stand, 0.15, low), gx, moving);
        L.z = lerp(sd * lerp(0.018, 0.21, low) + (up ? _fa.z : 0), gz, moving);
        L.y = lerp(up ? _fa.y : ANKLE_H, _fo.y, moving);
        L.pitch = lerp(up, _fo.pitch, moving);
        L.toe = lerp(-up, _fo.toe, moving);
        L.yaw = sd * this.toeOut + legYaw;
        L.kneeYaw = legYaw;
        L.ground = ground ? ground(L.x, L.z) : 0;
      }
    }
    // The body plays the gait's keyframes: walk, run and sprint blended by speed.
    const amz = lerp(1, Math.abs(Math.cos(Math.atan2(mx, mz) - legYaw)), moving);
    const G = (n, f = fL) => gait(n, f, run, sprint) * moving;
    this.turnFor(dt, moving);
    const turn = this.turnSm;
    for (const L of lo.legs) L.knee = lerp(lerp(GAIT.knee[0], 0.14, Math.max(low, this.fight)), GAIT.knee[1], moving * (1 - low));
    lo.hipY = G('y') - 0.05 * this.fight * idle;
    this.softDrop = lerp(SOFT_DROP, 0.003, idle * (1 - this.fight) * (1 - low));
    // (All the weight on one leg: that hip is out and up, the shoulders lean back over it.)
    const rest = shift * (1 - this.fight) * (1 - low);
    lo.hipX = G('x') + 0.042 * rest;
    const hipYaw = G('yaw') * amz + legYaw * 0.65 - 0.07 * rest;
    const hipRoll = G('roll') + 0.075 * rest;
    this.toeOut = lerp(0.15, 0.06, Math.max(moving, low));
    this.set(B.hips, 0.04 * run, hipYaw, hipRoll);
    // Shoulders turn against the pelvis (right shoulder forward with the left foot); the torso
    // leans into speed and into acceleration, and leads into turns.
    const lead = clamp(turn * 0.035, -0.14, 0.14);
    const twist = G('twist') * amz;
    const lean = G('lean') * (mz < -0.3 ? -0.4 : 1);
    this.set(B.spine, lean, twist - hipYaw + lead, -hipRoll * (0.85 + 0.45 * idle));
    this.rootPitch = clamp(this.accSm * 0.02, -0.08, 0.1) * moving;
    // (Only a curve that lasts tips them inwards, and only a little: a change of direction is a turn, not a fall.)
    this.rootRoll = -clamp(this.turnSlow * lerp(GAIT.lean[0], GAIT.lean[1], run), -GAIT.leanMax, GAIT.leanMax) * moving;
    // Arms swing against the legs, the forward arm bending more at the elbow.
    const aw = 0.55 + 0.45 * amz;
    const bulk = (this.bulk - 1) * 0.5;
    const swing = idle * 0.02;
    // (Standing they hang from the shoulders, never quite alike, the backs of the hands half forward.)
    const hang = idle * (0.1 + 0.025 * rest);
    const hang2 = idle * (0.1 - 0.025 * rest);
    const roll = 0.3 * (1 - run);
    this.set(B.upperArmL, G('arm', fL) * aw + swing - 0.02 * idle, 0, G('out', fL) + hang + bulk);
    this.set(B.upperArmR, G('arm', fR) * aw + swing + 0.03 * idle, 0, -G('out', fR) - hang2 - bulk);
    this.set(B.lowerArmL, G('elbow', fL) - 0.3 * idle, -roll);
    this.set(B.lowerArmR, G('elbow', fR) - 0.22 * idle, roll);
    this.set(B.clavL, 0, G('shoulder', fL) * amz, 0);
    this.set(B.clavR, 0, -G('shoulder', fR) * amz, 0);
    this.set(B.handL, G('wrist', fL), 0, 0);
    this.set(B.handR, G('wrist', fR), 0, 0);
    this.curlL = lerp(0.8, 1.25, run);
    this.curlR = lerp(0.72, 1.25, run);
    // The head stays level and looks where we are going, a little ahead of a turn.
    const look = clamp(turn * 0.11, -0.5, 0.5);
    this.set(B.neck, -lean * 0.3, -twist * 0.45 + look * 0.4, 0);
    this.set(B.head, -lean * 0.5 - this.rootPitch * 0.7 + G('nod'), -twist * 0.5 - lead * 0.5 + look * 0.5, -hipRoll * 0.2 - this.rootRoll * 0.6);
    const add = this.tgt;
    // Idle: breathing, shoulders rising with each breath, glancing around.
    if (idle > 0) {
      const br = (this.lung - 0.4) * 2 * (1 + 0.7 * (this.face?.breath || 0)) * idle;
      add[B.spine3 * 3] -= br * 0.012;
      add[B.chest * 3] -= br * 0.012;
      add[B.clavL * 3 + 2] += br * 0.03;
      add[B.clavR * 3 + 2] -= br * 0.03;
      add[B.upperArmL * 3 + 2] += br * 0.012;
      add[B.upperArmR * 3 + 2] -= br * 0.012;
      add[B.head * 3] += br * 0.01;
      const g = GLANCE.at(this.time) * idle * (1 - this.fight);
      add[B.head * 3 + 1] += g * 0.6;
      add[B.neck * 3 + 1] += g * 0.35;
      add[B.spine * 3 + 1] += g * 0.12 + 0.03 * shift;
    }
    this.fidget(dt, s, idle * (1 - this.fight) * (1 - low));
    // Setting off and stopping.
    this.startT += dt;
    this.stopT += dt;
    if (this.startT < 0.5) {
      const a = START.spine.at(this.startT);
      add[B.spine * 3] += a;
      add[B.head * 3] -= a * 0.7;
      lo.hipY += START.hipY.at(this.startT);
      const w = START.arm.at(this.startT);
      const sd = this.phase01 < 0.5 ? 1 : -1;
      add[B.upperArmL * 3] += w * sd;
      add[B.upperArmR * 3] -= w * sd;
      add[B.lowerArmL * 3] -= w * 0.8;
      add[B.lowerArmR * 3] -= w * 0.8;
    }
    if (this.stopT < 0.62) {
      const k = this.stopK;
      const a = STOP.spine.at(this.stopT) * k;
      add[B.spine * 3] += a;
      add[B.head * 3] += STOP.head.at(this.stopT) * k - a * 0.3;
      lo.hipY += STOP.hipY.at(this.stopT) * k;
      const w = STOP.arm.at(this.stopT) * k;
      add[B.upperArmL * 3] += w;
      add[B.upperArmR * 3] += w;
      add[B.lowerArmL * 3] += w * 0.6;
      add[B.lowerArmR * 3] += w * 0.6;
    }
    if (this.riseT < 0.75) {
      const u = this.riseT;
      const a = RISE.spine.at(u);
      lo.hipY += RISE.hipY.at(u);
      add[B.spine * 3] += a;
      add[B.head * 3] -= a * 0.5;
      add[B.upperArmL * 3] += RISE.arm.at(u);
      add[B.upperArmR * 3] += RISE.arm.at(u);
    }
    // Dragging a wounded leg: down on it for as short as can be, the body thrown over the other.
    if (s.limp > 0.01) {
      const sd = s.limpSide;
      const f = sd > 0 ? fL : fR;
      const on = s.limp * (f < 0.52 ? Math.sin((f / 0.52) * Math.PI) : 0) * moving;
      const off = s.limp * (f >= 0.5 ? Math.sin(((f - 0.5) / 0.5) * Math.PI) : 0) * moving;
      lo.hipY -= 0.085 * on + 0.02 * s.limp;
      lo.hipX -= 0.03 * sd * s.limp * idle;
      this.rootRoll += (0.05 * off - 0.11 * on) * sd;
      add[B.spine * 3] += 0.14 * s.limp + 0.12 * on;
      add[B.spine * 3 + 2] += 0.1 * sd * on;
      add[B.head * 3] -= 0.1 * s.limp;
      const arm = (sd > 0 ? B.upperArmL : B.upperArmR) * 3;
      add[arm] = lerp(add[arm], 0.02, s.limp * 0.7);
      add[arm + 3] = lerp(add[arm + 3], -0.35, s.limp * 0.7);
    }
    this.exact = true;
    // Crouch before a jump, give at the knees after landing (the IK bends them).
    // Ducking behind cover: hips well down, back rounded, head in.
    const duck = s.duck || 0;
    if (duck > 0.01) {
      lo.hipY -= 0.42 * duck;
      this.tgt[B.spine * 3] += 0.42 * duck;
      this.tgt[B.head * 3] -= 0.18 * duck;
    }
    // Crouching: down between the feet, the back forward, the eyes ahead; well down behind
    // something low, the back round and the head in.
    if (low > 0.001) {
      const st = 1 - 0.45 * (this.gun ? this.gun.wt.aim : 0);
      lo.hipY -= 0.35 * low + 0.12 * tuck;
      lo.hipZ -= 0.05 * low + 0.05 * tuck;
      add[B.hips * 3] += 0.12 * low + 0.12 * tuck;
      add[B.spine * 3] += (0.3 * low + 0.4 * tuck) * st;
      add[B.chest * 3] += 0.12 * tuck;
      add[B.neck * 3] -= 0.12 * low * st;
      add[B.head * 3] -= (0.24 * low + 0.2 * tuck) * st;
      add[B.upperArmL * 3] -= 0.25 * low;
      add[B.upperArmR * 3] -= 0.25 * low;
      add[B.lowerArmL * 3] -= 0.45 * low;
      add[B.lowerArmR * 3] -= 0.45 * low;
      this.heel = Math.max(this.heel, 0.72 * low * idle);
    }
    // Up on the toes, to shoot over the roof of a car.
    if (s.tip > 0.001) {
      lo.hipY += 0.19 * s.tip * idle; // (first of all the knees are straight again)
      this.heel = Math.max(this.heel, 0.6 * s.tip * idle);
      this.heelF = Math.max(this.heelF, 0.6 * s.tip * idle);
    }
    const prep = s.prep || 0;
    if (prep > 0) {
      const st = prep * (1 - 0.7 * smooth((vs - 1) / 2.5)); // hardly any from a run
      lo.hipY -= 0.27 * st;
      this.tgt[B.spine * 3] += 0.42 * st;
      this.tgt[B.upperArmL * 3] += 0.95 * st;
      this.tgt[B.upperArmR * 3] += 0.95 * st;
      this.tgt[B.lowerArmL * 3] -= 0.1 * st;
      this.tgt[B.lowerArmR * 3] -= 0.1 * st;
      this.tgt[B.head * 3] -= 0.3 * st;
    }
    if (this.landT < 0.62) {
      // Knees and hips take it up, the arms sink after the body; on the run most of it goes forward.
      const r = this.landRun;
      const c = this.landK * LAND.at(this.landT);
      lo.hipY -= lerp(0.31, 0.1, r) * c;
      this.tgt[B.spine * 3] += lerp(0.42, 0.14, r) * c;
      this.tgt[B.head * 3] -= lerp(0.26, 0.08, r) * c;
      const a = lerp(1, 0.25, r) * c;
      this.tgt[B.upperArmL * 3] -= 0.38 * a;
      this.tgt[B.upperArmR * 3] -= 0.38 * a;
      this.tgt[B.lowerArmL * 3] -= 0.35 * a;
      this.tgt[B.lowerArmR * 3] -= 0.35 * a;
      this.tgt[B.upperArmL * 3 + 2] += 0.32 * a;
      this.tgt[B.upperArmR * 3 + 2] -= 0.32 * a;
    }
    lo.active = true;
  }

  /** The player's own character, left standing for a while with empty hands, does not stay still. */
  fidget(dt, s, idle) {
    if (!this.mesh.userData.hero || !this.owner || this.lite) return;
    const busy = idle < 0.95 || this.weapon || s.gesture || s.guard || s.aim || s.atk || s.reachK > 0 || s.duck > 0.01 || s.prep > 0 || s.limp > 0.05 || s.mood || this.hitT < 1;
    if (busy) this.stillT = 0;
    else this.stillT += dt;
    if (this.fidgetT === null) {
      if (this.stillT < this.fidgetAt) return;
      this.fidgetN = (this.fidgetN + 1 + Math.floor(Math.random() * (FIDGETS.length - 1))) % FIDGETS.length;
      this.fidgetT = 0;
      this.fidgetOut = 1;
    }
    const F = FIDGETS[this.fidgetN];
    this.fidgetT += dt;
    // (Broken off as soon as there is something to do.)
    if (busy) this.fidgetOut = Math.max(0, this.fidgetOut - dt * 6);
    if (this.fidgetT >= F.w.t[F.w.n - 1] || this.fidgetOut === 0) {
      this.fidgetT = null;
      this.stillT = 0;
      this.fidgetAt = 5 + Math.random() * 7;
      return;
    }
    const t = this.fidgetT;
    const w = F.w.at(t) * this.fidgetOut;
    const T = this.tgt;
    const to = (b, v, k = w) => (T[b] += (v - T[b]) * k);
    if (F.clav) {
      const c = F.clav.at(t, _v3);
      T[B.clavL * 3 + 1] += c[1] * w;
      T[B.clavR * 3 + 1] -= c[1] * w;
      T[B.clavL * 3 + 2] += c[2] * w;
      T[B.clavR * 3 + 2] -= c[2] * w;
      T[B.chest * 3] += F.chest.at(t) * w;
    }
    if (F.armR) {
      const a = F.armR.at(t, _v3);
      for (let i = 0; i < 3; i++) to(B.upperArmR * 3 + i, a[i]);
      to(B.lowerArmR * 3, F.elbowR.at(t));
      this.curlR = lerp(this.curlR, F.fist.at(t), w);
    }
    if (F.armL) {
      const a = F.armL.at(t, _v3);
      for (let i = 0; i < 3; i++) to(B.upperArmL * 3 + i, a[i]);
      to(B.lowerArmL * 3, F.elbowL.at(t));
      to(B.lowerArmL * 3 + 1, F.turnL.at(t));
    }
    const h = F.head.at(t, _v3);
    for (let i = 0; i < 3; i++) {
      T[B.head * 3 + i] = T[B.head * 3 + i] * (1 - 0.7 * w) + h[i] * 0.6 * w;
      T[B.neck * 3 + i] = T[B.neck * 3 + i] * (1 - 0.7 * w) + h[i] * 0.4 * w;
    }
  }

  /** Remembers how fast they were going, for the way they stop. */
  turnFor(dt, moving) {
    this.topV = Math.max(this.vSm, this.topV * Math.exp(-1.6 * dt)) * (moving > 0.02 ? 1 : 0.98);
  }

  /** Decide between standing and walking; when setting off, the foot further back goes first. */
  stepOff(v, s, beta) {
    const was = this.walking;
    this.walking = v > (was ? 0.25 : 0.4);
    if (this.walking === was || !this.planned) return;
    for (const f of this.feet) f.capture = true;
    if (!this.walking) {
      this.stopT = 0;
      this.startT = 9;
      this.stopK = clamp((this.topV - 1) / 4, 0, 1.15);
      this.topV = 0;
      return;
    }
    this.startT = 0;
    this.stopT = 9;
    const o = this.owner;
    const sn = Math.sin(o.heading);
    const cs = Math.cos(o.heading);
    const mx = s.moveX ?? 0;
    const mz = s.moveZ ?? 1;
    const along = this.feet.map((f) => {
      const dx = f.wx - o.x;
      const dz = f.wz - o.z;
      return (dx * cs - dz * sn) * mx + (dx * sn + dz * cs) * mz;
    });
    let i = along[0] < along[1] ? 0 : 1;
    if (this.feet[1 - i].mode === 'step') i = 1 - i; // already in the air
    this.phase01 = (beta + 0.03 + i * 0.5) % 1;
  }

  /**
   * Foot placement in the world. Walking: a foot in its stance stays exactly where it came
   * down, a swinging foot travels from where it lifted off to its next place ahead of the hips.
   * Standing: a foot that ended up away from its place takes one small step back to it, one foot
   * at a time. Fills loco.legs (ankle targets in the character's frame).
   */
  planFeet(dt, v, S, half, beta, a0, aOff, lift, run, back, mx, mz) {
    const o = this.owner;
    const sc = this.mesh.scale.x || 1;
    const sn = Math.sin(o.heading);
    const cs = Math.cos(o.heading);
    const lo = this.loco;
    const amp = clamp(v / 1.3, 0.25, 1);
    const front = half * (1 - back);
    if (this.planned) {
      // Moved by something else (a respawn, a mission): start afresh.
      const f = this.feet[0];
      if (Math.abs(f.wx - o.x) + Math.abs(f.wz - o.z) > 2.4) this.planned = false;
    }
    if (!this.planned) {
      this.standAt(o.x, o.z, o.heading);
      this.walking = v > 0.4;
      // On the move already (out of the air): each foot is where the stride has it.
      if (this.walking) {
        for (let i = 0; i < 2; i++) {
          const f = this.feet[i];
          this.footAt(i === 0 ? this.phase01 : (this.phase01 + 0.5) % 1, half, beta, a0, aOff, lift, run, _fo, back);
          const gw = LEGS[i].sd * lerp(GAIT.width[0], GAIT.width[1], run);
          const nx = (gw * Math.cos(this.legYaw) + mx * _fo.g) * sc;
          const nz = (-gw * Math.sin(this.legYaw) + mz * _fo.g) * sc;
          f.wx = o.x + nx * cs + nz * sn;
          f.wz = o.z - nx * sn + nz * cs;
        }
      }
    }
    const lim = lerp(GAIT.side[0], GAIT.side[1], run) * sc;
    let err = 0;
    let stances = 0;
    for (let i = 0; i < 2; i++) {
      const sd = LEGS[i].sd;
      const f = this.feet[i];
      const L = lo.legs[i];
      const gx = sd * (lerp(GAIT.width[0], GAIT.width[1], run) + 0.035 * this.low);
      let y = ANKLE_H;
      let pitch = 0;
      let d = 0; // ankle ahead of the foot's place on the ground, along the direction of travel
      let toe = 0;
      if (this.walking) {
        const ph = i === 0 ? this.phase01 : (this.phase01 + 0.5) % 1;
        this.footAt(ph, half, beta, a0 * amp, aOff * amp, lift * (0.45 + 0.55 * amp), run, _fo, back);
        y = _fo.y;
        pitch = _fo.pitch;
        toe = _fo.toe;
        d = _fo.z - _fo.g;
        // The place on the ground the cycle would have this foot at, in the character's frame.
        const nx = (gx * Math.cos(this.legYaw) + mx * _fo.g) * sc;
        const nz = (-gx * Math.sin(this.legYaw) + mz * _fo.g) * sc;
        const tx = o.x + nx * cs + nz * sn;
        const tz = o.z - nx * sn + nz * cs;
        if (ph < beta) {
          if (f.mode !== 'plant') f.mode = 'plant';
          // Out of reach (shoved, or a very sharp turn): give way just enough.
          const ex = f.wx - tx;
          const ez = f.wz - tz;
          const e = Math.hypot(ex, ez);
          const max = (0.24 + 0.12 * run) * sc;
          if (e > max) {
            f.wx = tx + (ex / e) * max;
            f.wz = tz + (ez / e) * max;
          }
          // The body turned away from it: the foot is picked up and put down under the hips again, turned the
          // new way (left where it was, the knee would swing out and the whole body tip over the foot).
          const wx = mx * cs + mz * sn; // the walk's direction in the world
          const wz = mz * cs - mx * sn;
          const off = (f.wx - tx) * wz - (f.wz - tz) * wx;
          const over = off - clamp(off, -lim, lim);
          const ease = 1 - Math.exp(-17 * dt);
          f.wx -= wz * over * ease;
          f.wz += wx * over * ease;
          const yo = wrapAngle(o.heading + this.legYaw - f.yaw);
          f.yaw += (yo - clamp(yo, -GAIT.pivot, GAIT.pivot)) * ease;
          y += Math.min(0.045, Math.abs(over) * 0.4);
          err += (ex * cs - ez * sn) * mx + (ex * sn + ez * cs) * mz;
          stances++;
        } else {
          const u = (ph - beta) / (1 - beta);
          if (f.mode !== 'swing') {
            f.mode = 'swing';
            // (Speeding up shortens the stance: the foot may be well into its swing already.)
            f.capture = true;
            f.sx = f.wx - tx;
            f.sz = f.wz - tz;
            f.sYaw = f.yaw;
            f.u0 = Math.min(u, 0.9);
          }
          // From where it stood, over to the cycle's own path.
          const e = smooth((u - f.u0) / (1 - f.u0) / 0.8);
          f.wx = tx + f.sx * (1 - e);
          f.wz = tz + f.sz * (1 - e);
          f.yaw = f.sYaw + wrapAngle(o.heading + this.legYaw - f.sYaw) * e;
        }
      } else {
        // (Crouching: the left foot well ahead, the right one behind, on its ball.)
        const nx = sd * lerp(lerp(GAIT.stand, 0.13, this.fight), 0.15, this.low) * sc;
        const nz = (sd * lerp(lerp(0.018, 0.17, this.fight), 0.21, this.low) - 0.02 * this.low) * sc;
        const tx = o.x + nx * cs + nz * sn;
        const tz = o.z - nx * sn + nz * cs;
        const other = this.feet[1 - i];
        const turn = wrapAngle(o.heading - f.yaw);
        if (f.mode === 'swing' || (f.mode === 'plant' && other.mode === 'plant' && (Math.hypot(f.wx - tx, f.wz - tz) > 0.07 || Math.abs(turn) > 0.4))) {
          f.t = 0;
          f.y0 = f.mode === 'swing' ? Math.max(0, f.y - ANKLE_H) : 0;
          if (f.y0 > 0) f.capture = false;
          f.mode = 'step';
          f.sx = f.wx;
          f.sz = f.wz;
          f.sYaw = f.yaw;
          if (f.y0 > 0) f.oy = 0;
        }
        if (f.mode === 'step') {
          f.t += dt / 0.26;
          const u = Math.min(1, f.t);
          const e = smooth(u);
          f.wx = lerp(f.sx, tx, e);
          f.wz = lerp(f.sz, tz, e);
          f.yaw = f.sYaw + turn * e;
          y += f.y0 * (1 - e) + 0.05 * Math.sin(Math.PI * u) * (f.y0 > 0.04 ? 0.3 : 1);
          pitch = 0.22 * Math.sin(Math.PI * u) * (1 - u);
          if (u >= 1) f.mode = 'plant';
        } else if ((i === 1 ? this.heel : this.heelF) > 0.01) {
          const up = i === 1 ? this.heel : this.heelF;
          this.ankleFrom(0, up, _fo);
          y = _fo.y;
          d = _fo.z;
          pitch = up;
          toe = -up;
        }
      }
      // Ease over a change between walking and standing instead of jumping to the new pose.
      if (f.capture) {
        f.capture = false;
        f.oy = f.y - y;
        f.op = f.pitch - pitch;
        f.od = f.d - d;
      } else {
        const k = Math.exp(-(f.mode === 'swing' ? 10 : 16) * dt);
        f.oy *= k;
        f.op *= k;
        f.od *= k;
      }
      f.y = Math.max(ANKLE_H * 0.9, y + f.oy);
      f.pitch = pitch + f.op;
      f.d = d + f.od;
      const dx = (f.wx - o.x) / sc;
      const dz = (f.wz - o.z) / sc;
      L.x = dx * cs - dz * sn + mx * f.d;
      L.z = dx * sn + dz * cs + mz * f.d;
      L.y = f.y;
      L.pitch = f.pitch;
      L.toe = toe;
      f.off = clamp(wrapAngle(f.yaw - o.heading), -1.1, 1.1);
      L.yaw = sd * this.toeOut + f.off;
      L.kneeYaw = clamp(f.off * 0.5, -0.35, 0.35);
      L.ground = this.groundAt ? this.groundAt(L.x, L.z) : 0;
    }
    // A planted foot behind its place speeds the cadence up, one ahead of it slows it down.
    this.heel = this.heelF = 0;
    this.phErr = stances ? clamp((-err / stances / S) * 3.2, -0.45, 1) : 0;
  }

  /** Both feet on the ground side by side at a place in the world (or about to be). */
  standAt(x, z, heading) {
    const sc = this.mesh.scale.x || 1;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const sd = LEGS[i].sd * sc;
      f.wx = x + sd * GAIT.stand * Math.cos(heading) + sd * 0.018 * Math.sin(heading);
      f.wz = z - sd * GAIT.stand * Math.sin(heading) + sd * 0.018 * Math.cos(heading);
      f.yaw = heading;
      f.mode = 'plant';
      f.y = ANKLE_H;
      f.pitch = f.d = f.oy = f.op = f.od = 0;
      f.capture = false;
    }
    this.planned = true;
    this.phErr = 0;
  }

  /** Ankle targets for feet that stay where they stand, whatever the body does. */
  holdFeet() {
    const o = this.owner;
    const sc = this.mesh.scale.x || 1;
    const sn = Math.sin(o.heading);
    const cs = Math.cos(o.heading);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const L = this.loco.legs[i];
      const dx = (f.wx - o.x) / sc;
      const dz = (f.wz - o.z) / sc;
      L.x = dx * cs - dz * sn;
      L.z = dx * sn + dz * cs;
      L.y = ANKLE_H;
      L.pitch = L.toe = 0;
      L.yaw = LEGS[i].sd * this.toeOut + clamp(wrapAngle(f.yaw - o.heading), -0.9, 0.9);
      L.ground = this.groundAt ? this.groundAt(L.x, L.z) : 0;
    }
  }

  /**
   * Leg IK for walking and running: the pelvis comes down if a foot cannot otherwise reach its
   * target (a step down off a curb, a long stride), then each leg bends at the hip and the knee
   * (knees only bend backwards) and the foot turns to its pitch for the heel-toe roll.
   */
  solveLegs(lo, w, dt) {
    const bones = this.bones;
    const root = bones[B.root];
    const hips = bones[B.hips];
    const rest = this.rest;
    for (let pass = 0; pass < 2; pass++) {
      root.updateMatrix();
      hips.updateMatrix();
      _Mh.multiplyMatrices(root.matrix, hips.matrix);
      if (pass === 1) break;
      // How far each leg falls short, eased (soft-plus) and combined with a smooth maximum, so
      // the pelvis glides down and up again instead of jerking at every footfall.
      // (Standing still nothing jerks, and the same softness would leave the knees bent for good.)
      const soft = this.softDrop;
      const need = [0, 0];
      for (let i = 0; i < 2; i++) {
        const leg = LEGS[i];
        const L = lo.legs[i];
        _P.copy(rest[leg.up]).applyMatrix4(_Mh);
        _T.set(L.x, L.y + L.ground, L.z);
        const reach = (rest[leg.lo].length() + rest[leg.foot].length()) * lerp(0.998, 0.995, soft / SOFT_DROP);
        const x = (_P.distanceTo(_T) - reach) / soft;
        need[i] = soft * (x > 20 ? x : Math.log1p(Math.exp(x))) * this.legW[i];
      }
      const dd = need[0] - need[1];
      let drop = (need[0] + need[1] + Math.sqrt(dd * dd + soft * soft)) / 2 - soft * 0.5;
      // Past a few centimetres the foot rather stops short of the ground for a moment.
      const cap = DROP_CAP - SOFT_DROP * Math.log1p(Math.exp((DROP_CAP - drop) / SOFT_DROP));
      drop = Math.min(drop, Math.max(0, cap));
      drop = this.drop += (Math.max(0, drop) - this.drop) * (dt > 0 ? 1 - Math.exp(-22 * dt) : 1);
      if (drop <= 1e-4) break;
      hips.position.y -= drop * w;
    }
    _Mi.copy(_Mh).invert();
    _qa.copy(root.quaternion).multiply(hips.quaternion);
    _qb.copy(_qa).invert();
    const ik = this.ik;
    const cur = this.cur;
    for (let i = 0; i < 2; i++) {
      const leg = LEGS[i];
      const L = lo.legs[i];
      _T.set(L.x, L.y + L.ground, L.z).applyMatrix4(_Mi);
      _K.set(leg.sd * L.knee, 0, 1).applyAxisAngle(_Y, L.kneeYaw || 0).applyQuaternion(_qb);
      const th = this.twoBone(leg.up, leg.lo, leg.foot, _T, _K);
      // Foot: from the shin's orientation to the wanted pitch (and a slight toe-out).
      _qc.setFromEuler(_ec.set(ik[leg.up * 3], ik[leg.up * 3 + 1], ik[leg.up * 3 + 2]));
      _qd.setFromAxisAngle(_X, th);
      _qc.premultiply(_qa).multiply(_qd);
      _qd.setFromEuler(_ec.set(L.pitch, L.yaw, 0, 'YXZ'));
      _qc.invert().multiply(_qd);
      _ec.setFromQuaternion(_qc, 'XYZ');
      ik[leg.foot * 3] = _ec.x;
      ik[leg.foot * 3 + 1] = _ec.y;
      ik[leg.foot * 3 + 2] = _ec.z;
      ik[leg.toe * 3] = L.toe;
      ik[leg.toe * 3 + 1] = 0;
      ik[leg.toe * 3 + 2] = 0;
    }
    const step = (w < 0.999 && this.landT > 0.3) || this.riseT < 0.9 ? 14 * dt : 0;
    for (let n = 0; n < 8; n++) {
      const b = IK_BONES[n];
      const j = b * 3;
      const k = w * this.legW[n < 4 ? 0 : 1];
      _bq.setFromEuler(_ec.set(ik[j], ik[j + 1], ik[j + 2], 'XYZ'));
      if (k < 0.999) _bq.slerpQuaternions(bones[b].quaternion, _bq2.copy(_bq), k);
      // Coming from a fall or a seat no joint whips round: a limit on how far it turns per frame.
      if (step) {
        _bq2.fromArray(this.shown0, b * 4);
        _bq.copy(_bq2.rotateTowards(_bq, step));
      }
      bones[b].quaternion.copy(_bq);
      _bq.toArray(this.shown, b * 4);
      for (let a = 0; a < 3; a++) cur[j + a] += (ik[j + a] - cur[j + a]) * k;
    }
  }

  /**
   * Two-bone IK in the parent's frame: rotates `up` and bends `lo` about its x axis (positive =
   * the far end swings back, as a knee does) so `end` reaches T, the middle joint towards pole.
   * Writes into this.ik and returns the bend angle.
   */
  twoBone(up, lo, end, T, pole) {
    const S = this.rest[up];
    const e0 = this.rest[lo];
    const f0 = this.rest[end];
    _D.copy(T).sub(S);
    const a = e0.length();
    const b = f0.length();
    const d = clamp(_D.length(), Math.abs(a - b) + 1e-3, a + b - 1e-4);
    const th = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
    _H.copy(f0).applyAxisAngle(_X, th).add(e0);
    _u0.copy(_H).normalize();
    _w0.copy(e0).addScaledVector(_u0, -e0.dot(_u0)).normalize();
    _v0.crossVectors(_u0, _w0);
    _u1.copy(_D).normalize();
    _w1.copy(pole).addScaledVector(_u1, -pole.dot(_u1));
    if (_w1.lengthSq() < 1e-6) _w1.set(0, 0, 1).addScaledVector(_u1, -_u1.z);
    _w1.normalize();
    _v1.crossVectors(_u1, _w1);
    _M0.makeBasis(_u0, _w0, _v0);
    _M1.makeBasis(_u1, _w1, _v1);
    _M1.multiply(_M0.transpose());
    _eu.setFromRotationMatrix(_M1, 'XYZ');
    const ik = this.ik;
    ik[up * 3] = _eu.x;
    ik[up * 3 + 1] = _eu.y;
    ik[up * 3 + 2] = _eu.z;
    ik[lo * 3] = th;
    ik[lo * 3 + 1] = 0;
    ik[lo * 3 + 2] = 0;
    return th;
  }

  /** In the air: pushing off (legs long, toes pointed), tucked at the top, reaching down to land. */
  poseAir(s) {
    // How far through the jump they are: the time so far against what is left until the ground.
    const vy = s.vy || 0;
    const h = Math.max(0, s.height ?? 0);
    const left = (vy + Math.sqrt(vy * vy + 2 * AIR_G * h)) / AIR_G;
    const u = clamp(this.airT / Math.max(this.airT + left, 0.05), 0, 1);
    const k = this.leap;
    // A long way down: arms out, legs treading, until the ground comes near.
    const fall = smooth((-vy - 7) / 5) * smooth((left - 0.12) / 0.25);
    const tread = Math.sin(this.time * 9) * 0.22 * fall;
    const J = (n) => JUMP[n].at(u);
    for (let i = 0; i < 2; i++) {
      const sd = LEGS[i].sd;
      const L = LEGS[i];
      const n = i === this.lead ? 'Lead' : 'Trail';
      const K = (m) => LEAP[m + n].at(u);
      const odd = i === this.lead ? -0.1 : 0.08; // (never quite the same on both sides)
      const thigh = lerp(lerp(J('thigh') + odd, K('thigh'), k), -0.35 + odd * 2 + tread * sd, fall);
      const knee = lerp(lerp(J('knee') - odd * 0.8, K('knee'), k), 0.6 - tread * sd, fall);
      this.set(L.up, thigh, 0, sd * (0.05 + 0.05 * fall));
      this.set(L.lo, Math.max(0, knee));
      this.set(L.foot, lerp(lerp(J('foot'), K('foot'), k), 0.3, fall));
      const arm = lerp(lerp(J('arm') + odd, K('arm'), k), -0.55 - tread * 1.5 * sd, fall);
      const out = lerp(lerp(J('out'), LEAP.out.at(u), k), 1.05, fall);
      this.set(i ? B.upperArmR : B.upperArmL, arm, 0, sd * out);
      this.set(i ? B.lowerArmR : B.lowerArmL, lerp(lerp(J('elbow'), K('elbow'), k), -0.6, fall));
    }
    // The shoulders turn against the leading leg.
    const twist = LEAP.twist.at(u) * k * (1 - fall) * (this.lead === 0 ? 1 : -1);
    const spine = lerp(lerp(J('spine'), LEAP.spine.at(u), k), 0.2, fall);
    this.set(B.hips, 0, -twist * 0.4, 0);
    this.set(B.spine, spine, twist, 0);
    this.set(B.head, lerp(lerp(J('head'), LEAP.head.at(u), k), 0.25, fall) - spine * 0.3, -twist * 0.6, 0);
    this.curlL = this.curlR = lerp(0.6, 1.1, k * (1 - fall));
    this.exact = true;
  }

  /**
   * Driving seat: the torso reclines about the hips, the thighs run forward and a little up, the
   * shins reach down to the pedals and the head nods forward to keep the eyes on the road.
   * s.low (0..1) is how low and reclined the car's seat is (see SeatPose).
   */
  poseSit(s, amount) {
    const a = amount;
    const P = seatPose(s.low || 0);
    const r = P.recline * a;
    this.set(B.hips, -r);
    // Leg angles are relative to the reclined pelvis.
    const thigh = (-(Math.PI / 2 + P.lift)) * a + r;
    const knee = (P.lift + P.drop) * a;
    const foot = (Math.PI / 2 - P.drop - P.pedal) * a;
    this.set(B.upperLegL, thigh, 0.06 * a, -0.04 * a);
    this.set(B.upperLegR, thigh, -0.06 * a, 0.04 * a);
    this.set(B.lowerLegL, knee);
    this.set(B.lowerLegR, knee);
    this.set(B.footL, foot);
    this.set(B.footR, foot);
    const steer = s.steer || 0;
    this.set(B.upperArmL, -1.0 * a + steer * 0.25, 0, 0.12);
    this.set(B.upperArmR, -1.0 * a - steer * 0.25, 0, -0.12);
    this.set(B.lowerArmL, -0.55 * a);
    this.set(B.lowerArmR, -0.55 * a);
    // Shoulders round a little towards the wheel; neck and head bring the eyes level again.
    this.set(B.spine, 0.1 * a);
    this.set(B.neck, r * 0.45);
    this.set(B.head, r * 0.4, -steer * 0.25);
    this.hipY = this.sitHipY * a;
  }

  /** The weight of a body in a car that brakes, pulls away and corners, and the feet on its pedals. */
  swing(v, dt) {
    const W = this.sway;
    const d = Math.min(dt, 1 / 30);
    const on = v && v.driver === 'player' && !v.sleeping;
    const [k, c] = SWAY.spring;
    const m = SWAY.max;
    W.vx += (((on ? clamp(-v.aLong, -m, m) : 0) - W.x) * k - W.vx * c) * d;
    W.x += W.vx * d;
    W.vz += (((on ? clamp(v.aLat, -m, m) : 0) - W.z) * k - W.vz * c) * d;
    W.z += W.vz * d;
    const f = 1 - Math.exp(-14 * d);
    W.gas += ((on ? clamp(v.throttle, 0, 1) : 0) - W.gas) * f;
    W.brake += ((on ? clamp(v.brake, 0, 1) : 0) - W.brake) * f;
    W.clutch += ((on && v.shiftT > 0 ? 1 : 0) - W.clutch) * f;
  }

  /** ... on top of the pose in the seat. */
  poseSway(s) {
    const T = this.tgt;
    if (s.pull > 0) {
      // Leaning out for the door to pull it shut.
      const to = s.side < 0 ? -s.pull : s.pull;
      T[B.spine * 3] += 0.2 * s.pull;
      T[B.spine * 3 + 1] += 0.3 * to;
      T[B.spine * 3 + 2] -= 0.24 * to;
      T[B.head * 3 + 1] += 0.35 * to;
      T[B.head * 3 + 2] += 0.12 * to;
    }
    const W = this.sway;
    const x = W.x * (W.x > 0 ? SWAY.brake : SWAY.gas);
    const hz = W.z * SWAY.head[1];
    T[B.spine * 3] += x;
    T[B.chest * 3] += x * 0.3;
    T[B.spine * 3 + 2] += W.z * SWAY.roll;
    T[B.neck * 3] += W.x * SWAY.head[0] * 0.4;
    T[B.head * 3] += W.x * SWAY.head[0] * 0.6 - x * 0.6;
    T[B.head * 3 + 2] -= hz + W.z * SWAY.roll * 0.6; // (eyes level, and into the bend)
    if (s.passenger) return;
    const [gas, brake, clutch] = SWAY.pedal;
    T[B.footR * 3] += gas * W.gas + brake * W.brake;
    T[B.upperLegR * 3 + 2] += 0.07 * W.brake;
    T[B.footL * 3] += clutch * W.clutch;
    T[B.upperLegL * 3] -= 0.05 * W.clutch;
  }

  /**
   * Both hands on the steering wheel: grip points come in the character's own frame (the group
   * that sits in the seat) and go through the chest frame to the arm IK.
   */
  poseWheel(gl, gr) {
    const grp = this.mesh.parent;
    if (!grp) return;
    _MW.copy(this.bones[B.chest].matrixWorld).invert().multiply(grp.matrixWorld);
    _GL.copy(gl).applyMatrix4(_MW);
    _GR.copy(gr).applyMatrix4(_MW);
    this.solveArm(B.upperArmL, _GL, POLE_L_DRIVE);
    this.solveArm(B.upperArmR, _GR, POLE_R_DRIVE);
    this.curlL = this.curlR = 1.3;
    this.blend = 22;
  }

  /**
   * On a motorcycle: the back leans to the bars (s.ride.lean), the hands hold the grips and the
   * feet stand on the pegs, or one on the ground when it is stopped (s.footL / s.footR: ankles in
   * the frame of the group). k: 0 standing beside the bike .. 1 in the saddle, for getting on and
   * off, with one leg swinging over the back.
   */
  poseRide(s, k) {
    const sc = this.mesh.scale.x || 1;
    const b = smooth((k - 0.12) / 0.7);
    const mid = Math.sin(Math.PI * k);
    const lean = s.ride.lean * b;
    this.set(B.hips, lean * 0.5 + 0.1 * mid);
    this.set(B.spine, lean * 0.5 + 0.12 + 0.3 * mid);
    this.set(B.neck, -lean * 0.4 - 0.05);
    this.set(B.head, -lean * 0.5 - 0.1 * mid, -(s.steer || 0) * 0.3);
    if (k === 1) {
      // Braking pushes up from the bars, the throttle tucks in; in a bend the body goes with the machine and the head stays upright.
      const W = this.sway;
      const T = this.tgt;
      const up = Math.atan2(W.z, 9.8);
      T[B.spine * 3] -= clamp(W.x * 0.012, -0.09, 0.12);
      T[B.head * 3] += clamp(W.x * 0.012, -0.09, 0.12) * 0.8;
      T[B.spine * 3 + 2] -= 0.1 * up;
      T[B.head * 3 + 2] += 0.45 * up;
    }
    const lo = this.loco;
    lo.active = true;
    lo.hipX = lo.hipZ = 0;
    lo.hipY = this.sitHipY * b + 0.05 * mid;
    this.hipY = lo.hipY;
    this.legW[0] = this.legW[1] = 1;
    for (let i = 0; i < 2; i++) {
      const L = lo.legs[i];
      const f = i ? s.footR : s.footL;
      L.x = f.x / sc;
      L.y = f.y / sc;
      L.z = f.z / sc;
      L.ground = 0;
      L.pitch = 0.08;
      L.toe = 0;
      L.yaw = LEGS[i].sd * 0.14;
      L.knee = 0.14 + s.ride.knee * b;
    }
    this.exact = true;
    const T = this.tgt;
    const w = smooth((k - 0.02) / 0.35);
    // Arms hanging (standing), then on the bars.
    this.set(B.upperArmL, 0.05, 0, 0.12);
    this.set(B.upperArmR, 0.05, 0, -0.12);
    this.set(B.lowerArmL, -0.25);
    this.set(B.lowerArmR, -0.25);
    if (!s.gripL || w <= 0) return;
    const grp = this.mesh.parent;
    if (!grp) return;
    for (let a = 0; a < 12; a++) _arms[a] = T[B.upperArmL * 3 + a];
    _MW.copy(this.bones[B.chest].matrixWorld).invert().multiply(grp.matrixWorld);
    this.solveArm(B.upperArmL, _GL.copy(s.gripL).applyMatrix4(_MW), POLE_L_RIDE);
    this.solveArm(B.upperArmR, _GR.copy(s.gripR).applyMatrix4(_MW), POLE_R_RIDE);
    if (w < 1) for (let a = 0; a < 12; a++) T[B.upperArmL * 3 + a] = lerp(_arms[a], T[B.upperArmL * 3 + a], w);
    this.curlL = this.curlR = lerp(0.3, 1.35, w);
  }

  /** A passenger: as in the driver's seat, but with the hands on the thighs, looking out now and then. */
  poseHandsOnLap(s) {
    this.set(B.upperArmL, -0.42, 0, 0.1);
    this.set(B.upperArmR, -0.42, 0, -0.1);
    this.set(B.lowerArmL, -0.85);
    this.set(B.lowerArmR, -0.85);
    this.tgt[B.head * 3 + 1] = Math.sin(this.time * 0.37) * Math.sin(this.time * 0.13 + 1) * 0.8;
    this.blend = s.pull > 0 || s.reachK > 0 ? 22 : 8; // (with the door as it shuts, not behind it)
  }

  /** Relaxed seated pose (hands resting on the thighs, looking around). */
  poseBench() {
    // Upright on a park bench: thighs level, shins straight down to the ground.
    this.set(B.upperLegL, -1.45, 0.08);
    this.set(B.upperLegR, -1.45, -0.08);
    this.set(B.lowerLegL, 1.35);
    this.set(B.lowerLegR, 1.35);
    this.hipY = this.sitHipY;
    this.set(B.upperArmL, -0.35, 0, 0.12);
    this.set(B.upperArmR, -0.35, 0, -0.12);
    this.set(B.lowerArmL, -0.75);
    this.set(B.lowerArmR, -0.75);
    this.set(B.spine, -0.12);
    const look = Math.sin(this.time * 0.29) * Math.sin(this.time * 0.11 + 1) * 0.7;
    this.set(B.head, 0.05, look);
    this.tgt[B.chest * 3] += Math.sin(this.time * 1.5) * 0.02;
    this.blend = 6;
  }

  /** Where the ankles rest in the seat (lowness k), in the frame of the group. */
  seatedAnkle(i, low, out) {
    const P = seatPose(low);
    const L = LEGS[i];
    const sd = L.sd;
    _qa.setFromAxisAngle(_X, -P.recline);
    _qb.setFromEuler(_eu.set(-(Math.PI / 2 + P.lift) + P.recline, 0.06 * sd, -0.04 * sd));
    _qb.premultiply(_qa);
    out.copy(this.rest[L.up]).applyQuaternion(_qa);
    _qc.copy(_qb).multiply(_qd.setFromAxisAngle(_X, P.lift + P.drop));
    out.add(_T.copy(this.rest[L.lo]).applyQuaternion(_qb)).add(_T.copy(this.rest[L.foot]).applyQuaternion(_qc));
    out.add(this.rest[B.hips]);
    out.y += this.sitHipY;
    return out.multiplyScalar(this.mesh.scale.x || 1);
  }

  /**
   * Getting in and out of a car (CarEntry.js has the steps; s.entry comes from moveToSeat). The
   * feet and hands are led by IK, so they stay on the ground, the sill, the door and the wheel
   * while the hips go across; the back bends to bring the head in under the roof.
   */
  poseTransition(s) {
    const E = s.entry;
    if (!E) return this.poseSit(s, 1);
    const k = E.k;
    const T = this.tgt;
    this.poseSit(s, 1);
    // The seated pose comes in as the back finds the seat.
    const back = smooth((k - 0.7) / 0.3);
    for (let b = 0; b < N; b++) for (let a = 0; a < 3; a++) T[b * 3 + a] *= back;
    this.hipY = this.sitHipY * E.down;
    const F = entryBends(k, _bends);
    const steep = 0.8 + 0.5 * (s.low || 0);
    T[B.hips * 3] += F.hips * steep;
    T[B.spine * 3] += F.back * steep;
    T[B.spine * 3 + 2] += F.side * E.side;
    // The eyes go to where they are about to sit, then up to the road.
    T[B.neck * 3] -= (F.back * 0.3 + F.hips * 0.4) * steep;
    T[B.head * 3] -= (F.back * 0.15 + F.hips * 0.2) * steep;
    T[B.head * 3 + 2] -= F.side * 0.35 * E.side;
    // Arms: loose, but for what the hands hold.
    const loose = 1 - back;
    T[B.upperArmL * 3] -= 0.25 * loose;
    T[B.upperArmR * 3] -= 0.25 * loose;
    T[B.upperArmL * 3 + 2] += 0.16 * loose;
    T[B.upperArmR * 3 + 2] -= 0.16 * loose;
    T[B.lowerArmL * 3] -= 0.45 * loose;
    T[B.lowerArmR * 3] -= 0.45 * loose;
    const H = entryHands(k, _hold);
    const outer = E.side > 0;
    if (E.holdDoor && H.door > 0) this.reachFor(outer, E.door, H.door, 0.9);
    if (E.holdWheel && H.wheel > 0) this.reachFor(!outer, E.wheel, H.wheel, 1.3);
    this.exact = true;
    if (!this.owner) return;
    if (!this.planned) {
      const o = this.owner;
      this.standAt(o.x, o.z, o.heading);
    }
    const lo = this.loco;
    const sc = this.mesh.scale.x || 1;
    lo.active = true;
    lo.hipY = this.hipY;
    lo.hipX = lo.hipZ = 0;
    this.holdFeet();
    _Mi.copy(E.mat).invert();
    const seatAt = _seatAt.set(E.side * E.info.seat[0], E.info.seat[1], E.info.seat[2]);
    for (let i = 0; i < 2; i++) {
      const L = lo.legs[i];
      const inner = (i === 1) === outer; // the leg that goes in first
      _bv.set(L.x * sc, (L.y + L.ground) * sc, L.z * sc).applyMatrix4(_Mi).toArray(_from);
      this.seatedAnkle(i, s.low || 0, _bw).add(seatAt).toArray(_to);
      entryFoot(E.info, E.side, k, inner, _from, _to, E.ground + ANKLE_H * sc, _foot);
      _bv.fromArray(_foot).applyMatrix4(E.mat);
      L.x = _bv.x / sc;
      L.y = _bv.y / sc;
      L.z = _bv.z / sc;
      L.ground = 0;
      const free = smooth((k - (inner ? 0.18 : 0.02)) / 0.25);
      L.yaw = lerp(L.yaw, LEGS[i].sd * 0.1, free);
      // Toes hang as the foot is in the air.
      L.pitch = 0.42 * _foot.lift;
      L.toe = 0;
      L.knee = 0.1;
      this.legW[i] = 1 - smooth((k - 0.9) / 0.1);
    }
  }

  /** A hand (left or right) goes to a point in the world, k of the way; curl of the fingers. */
  reachFor(left, at, k, curl) {
    const up = left ? B.upperArmL : B.upperArmR;
    const j = up * 3;
    for (let a = 0; a < 6; a++) _keep[a] = this.tgt[j + a];
    _MW.copy(this.bones[B.chest].matrixWorld).invert();
    this.solveArm(up, _GL.copy(at).applyMatrix4(_MW), left ? POLE_L_REACH : POLE_R_REACH);
    for (let a = 0; a < 6; a++) this.tgt[j + a] = lerp(_keep[a], this.tgt[j + a], k);
    if (left) this.curlL = lerp(this.curlL, curl, k);
    else this.curlR = lerp(this.curlR, curl, k);
  }

  /** One hand reaches for a point in the world (a door handle), blended by s.reachK. */
  reach(s) {
    this.reachFor(s.reachHand !== 'R', s.reachAt, clamp(s.reachK, 0, 1), 1.1);
  }

  poseKnocked(s) {
    // Tumbling through the air.
    const spin = s.spin || 0;
    this.rootPitch = -1.2 - spin;
    this.set(B.upperArmL, -2.2, 0, 0.9);
    this.set(B.upperArmR, -2.0, 0, -0.9);
    this.set(B.upperLegL, -0.6);
    this.set(B.upperLegR, 0.3);
    this.set(B.lowerLegL, 0.9);
    this.set(B.lowerLegR, 0.6);
    this.hipY = -0.2;
    this.blend = 9;
  }

  /** Time goes on in a fall; the body turns on its way down. */
  fallOver(F, dt) {
    F.on = true;
    const T = F.dur + F.hold;
    const d = clamp(T - F.t, 0, dt);
    if (this.owner) this.owner.heading += (F.spin * d) / T;
    F.t += dt;
  }

  poseDown(s) {
    if (s.fall && s.mode === 'dead') {
      const T = this.tgt;
      const r = poseFall(s.fall, (b, k, v) => (T[b * 3 + k] += v));
      this.hipY = r.hip;
      this.rootPitch = r.tilt;
      this.blend = 26;
      return;
    }
    this.rootPitch = -Math.PI / 2;
    this.rootRoll = 0.1;
    this.set(B.upperArmL, -2.6, 0, 0.6);
    this.set(B.upperArmR, -0.4, 0, -0.5);
    this.set(B.upperLegL, -0.15, 0, 0.15);
    this.set(B.upperLegR, 0.1, 0, -0.1);
    this.set(B.lowerLegL, 0.35);
    this.set(B.head, 0, 0.6, 0.2);
    this.blend = s.mode === 'dead' ? 4 : 7;
  }

  poseSurrender() {
    this.set(B.upperArmL, -2.9, 0, 0.35);
    this.set(B.upperArmR, -2.9, 0, -0.35);
    this.set(B.lowerArmL, -0.5);
    this.set(B.lowerArmR, -0.5);
    this.set(B.upperLegL, -0.05);
    this.set(B.upperLegR, 0.05);
    this.set(B.head, 0.15);
    this.blend = 8;
  }

  // ------------------------------------------------------------------ fighting
  /** The torso's turn, as posed so far: points in the fighter's frame go through its inverse. */
  fighterFrame() {
    const T = this.tgt;
    _ff.identity();
    for (const b of [B.hips, B.spine, B.chest]) _ff.multiply(_bq.setFromEuler(_eu.set(T[b * 3], T[b * 3 + 1], T[b * 3 + 2])));
    _ff.invert();
  }

  /** Hand to a place given in the fighter's frame, the elbow towards pole. */
  handTo(upper, at, pole, thumb = UP3) {
    _hT.fromArray(at).applyQuaternion(_ff);
    _hP.fromArray(pole).applyQuaternion(_ff);
    this.solveArm(upper, _hT, _hP);
    this.turnHand(upper, _hD.fromArray(thumb).applyQuaternion(_ff));
  }

  /**
   * Turns the forearm (and bends the wrist, if asked) until the thumb side of the hand points
   * along `thumb` (chest frame). Half of the turn is the forearm's, half the wrist's.
   */
  turnHand(upper, thumb, wrist = 0) {
    const T = this.tgt;
    const clav = upper === B.upperArmL ? B.clavL : B.clavR;
    const hand = upper === B.upperArmL ? B.handL : B.handR;
    const low = (upper + 1) * 3;
    const q = _bq.setFromEuler(_eu.set(T[clav * 3], T[clav * 3 + 1], T[clav * 3 + 2]));
    q.multiply(_bq2.setFromEuler(_eu.set(T[upper * 3], T[upper * 3 + 1], T[upper * 3 + 2])));
    q.multiply(_bq2.setFromEuler(_eu.set(T[low], 0, 0)));
    _foreQ.copy(q);
    _t.copy(thumb).applyQuaternion(q.invert());
    const f = clamp(Math.atan2(_t.x, _t.z), -1.9, 1.9);
    const d = wrist ? clamp(Math.atan2(-_t.y, Math.hypot(_t.x, _t.z)), -wrist, wrist) : 0;
    T[low + 1] = f * 0.5;
    _eu.setFromQuaternion(_bq2.setFromEuler(_ec.set(d, f * 0.5, 0, 'YXZ')));
    T[hand * 3] = _eu.x;
    T[hand * 3 + 1] = _eu.y;
    T[hand * 3 + 2] = _eu.z;
  }

  /** A hand round a handle at `at` running along `dir`: thumb side towards dir, palm against it. */
  gripHandle(upper, at, pole, dir) {
    this.solveArm(upper, at, pole);
    this.turnHand(upper, dir, 0.8);
    // Which way the forearm comes in decides where the palm is; the hand sits beside the handle.
    _bv.set(0, -1, 0).applyQuaternion(_foreQ);
    _bv.addScaledVector(dir, -_bv.dot(dir)).normalize();
    _bw.crossVectors(dir, _bv).multiplyScalar(upper === B.upperArmL ? -1 : 1); // palm normal
    _bw.multiplyScalar(-0.026).addScaledVector(_bv, -0.014).add(at);
    this.solveArm(upper, _bw, pole);
    this.turnHand(upper, dir, 0.8);
  }

  /** Two-handed hold on the bat: the middle of the grip and where the barrel points. */
  holdBat(grip, dir) {
    const piv = this.weapon.pivot;
    const chest = this.bones[B.chest];
    if (piv.parent !== chest) chest.add(piv);
    this.weaponAim = 'both';
    _hD.fromArray(dir).applyQuaternion(_ff).normalize();
    _hT.fromArray(grip).applyQuaternion(_ff);
    piv.quaternion.setFromUnitVectors(_t.set(0, 0, 1), _hD);
    piv.position.copy(_hT).addScaledVector(_hD, -0.005);
    // The right hand above the left on the handle, elbows out and down.
    _sup.copy(_hT).addScaledVector(_hD, -0.05);
    _grip.copy(_hT).addScaledVector(_hD, 0.042);
    this.gripHandle(B.upperArmR, _grip, _hP.set(-0.8, -1, -0.15).applyQuaternion(_ff), _hD);
    this.gripHandle(B.upperArmL, _sup, _hP.set(0.7, -1, -0.1).applyQuaternion(_ff), _hD);
    this.curlL = 1.45;
  }

  /** Eyes on the opponent, however the shoulders turn. */
  faceFront() {
    const T = this.tgt;
    const yaw = T[B.hips * 3 + 1] + T[B.spine * 3 + 1] + T[B.chest * 3 + 1];
    const pitch = T[B.hips * 3] + T[B.spine * 3] + T[B.chest * 3];
    this.set(B.neck, -pitch * 0.3, clamp(-yaw * 0.4, -0.5, 0.5), 0);
    this.set(B.head, -pitch * 0.45 + 0.05, clamp(-yaw * 0.52, -0.7, 0.7), 0);
  }

  /** Is there a bat in their hands? */
  get batUp() {
    return !!this.weapon && this.weapon.w.kind === 'melee' && this.weapon.pivot.visible;
  }

  /** The stance: side on, knees soft, fists up or the bat by the shoulder. */
  stance(bat, hips = 0, spine = null, chest = 0) {
    const T = this.tgt;
    const S = bat ? BAT_READY : GUARD;
    this.fightTo = 1;
    // On the move the legs keep walking: the turn is taken by the waist instead of the pelvis.
    const m = smooth(this.vSm / 0.9);
    const h = S.hips + hips;
    T[B.hips * 3 + 1] += h * (1 - m);
    T[B.spine * 3] += S.spine[0] + (spine ? spine[0] : 0);
    T[B.spine * 3 + 1] += S.spine[1] + (spine ? spine[1] : 0) + h * m * 0.8;
    T[B.spine * 3 + 2] += spine ? spine[2] : 0;
    T[B.chest * 3 + 1] += chest;
    this.set(B.clavL, 0, 0, 0.06);
    this.set(B.clavR, 0, 0, -0.06);
    this.set(B.handL, 0, 0, 0);
    this.set(B.handR, 0, 0, 0);
    this.curlL = this.curlR = 1.5;
    this.exact = true;
    return m;
  }

  poseGuard() {
    const bat = this.batUp;
    this.stance(bat);
    // Light on the feet while waiting.
    const b = BREATH.at(this.time * 2.6);
    this.loco.hipY -= 0.014 * b;
    const k = bat ? 0 : this.block;
    const j = JOLT.at(Math.min(0.34, this.joltT)) * (0.4 + 0.6 * k);
    const T = this.tgt;
    T[B.spine * 3] += BLOCK.spine * k - 0.16 * j;
    T[B.hips * 3 + 1] += BLOCK.hips * k;
    this.loco.hipY += BLOCK.y * k - 0.03 * j;
    this.loco.hipZ -= 0.05 * j;
    this.fighterFrame();
    if (bat) {
      const g = BAT_READY.grip;
      _v3[0] = g[0];
      _v3[1] = g[1] - 0.012 * b;
      _v3[2] = g[2];
      this.holdBat(_v3, BAT_READY.dir);
    } else {
      const at = (a, c, i) => lerp(a[i], c[i], k);
      const hand = (up, a, c, p, q, sink) => this.handTo(up, [at(a, c, 0), at(a, c, 1) - sink * b * (1 - k), at(a, c, 2) - 0.045 * j], [at(p, q, 0), -1, at(p, q, 2)]);
      hand(B.upperArmL, GUARD.handL, BLOCK.handL, GUARD.poleL, BLOCK.poleL, 0.014);
      hand(B.upperArmR, GUARD.handR, BLOCK.handR, GUARD.poleR, BLOCK.poleR, 0.01);
      T[B.clavL * 3 + 2] += 0.14 * k;
      T[B.clavR * 3 + 2] -= 0.14 * k;
    }
    this.faceFront();
    T[B.head * 3] += 0.16 * k - 0.12 * j;
    return bat;
  }

  /** Out of the way of a blow: the head goes first, the knees take the body down and across. */
  poseDodge(s) {
    const k = SLIP.at(clamp(s.dodge, 0, 1));
    const T = this.tgt;
    const x = s.dodgeX || 0;
    const z = s.dodgeZ || 0;
    const lo = this.loco;
    lo.hipY -= (0.1 + 0.06 * Math.abs(x) + 0.08 * Math.max(0, z)) * k;
    lo.hipX += 0.05 * x * k;
    T[B.hips * 3] += (0.05 * Math.abs(x) + 0.14 * z) * k;
    T[B.spine * 3] += (0.04 * Math.abs(x) + 0.26 * z) * k;
    T[B.spine * 3 + 2] -= 0.3 * x * k;
    T[B.chest * 3 + 2] -= 0.12 * x * k;
    T[B.head * 3 + 2] += 0.2 * x * k;
    T[B.head * 3] -= 0.22 * z * k;
  }

  /** A strike from Motion.js, t seconds in. The legs drive it when standing, and walk on when not. */
  poseStrike(name, t) {
    const C = STRIKES[name] || STRIKES.jabR;
    const bat = !!C.grip && this.batUp;
    if (!!C.grip && !bat) return this.poseStrike('jabR', t);
    const v = (k) => (C[k] ? C[k].at(t) : 0);
    const m = this.stance(bat, v('hips'), C.spine.at(t, _v3), v('chest'));
    const still = 1 - m;
    const lo = this.loco;
    lo.hipZ += v('fwd') * (0.35 + 0.65 * still);
    lo.hipY += v('y') * still;
    this.heel = v('heelR') * still;
    this.heelF = v('heelL') * still;
    this.tgt[B.clavL * 3 + 1] = v('clavL');
    this.tgt[B.clavR * 3 + 1] = v('clavR');
    this.fighterFrame();
    if (bat) this.holdBat(C.grip.at(t, [0, 0, 0]), C.dir.at(t, [0, 0, 0]));
    else {
      this.handTo(B.upperArmL, C.handL.at(t, _v3), C.poleL ? C.poleL.at(t, [0, 0, 0]) : GUARD.poleL, C.thumbL ? C.thumbL.at(t, [0, 0, 0]) : undefined);
      this.handTo(B.upperArmR, C.handR.at(t, _v3), C.poleR ? C.poleR.at(t, [0, 0, 0]) : GUARD.poleR, C.thumbR ? C.thumbR.at(t, [0, 0, 0]) : undefined);
    }
    this.faceFront();
    return bat;
  }

  /** Reeling from a blow, the way it came: head first, then the chest, the knees give. */
  poseHit() {
    const T = this.tgt;
    const t = this.hitT;
    const p = this.hitK;
    const x = this.hitX * p;
    const z = this.hitZ * p;
    const tw = this.hitTwist * p;
    const h = HIT.head.at(t);
    const c = HIT.chest.at(t);
    const g = HIT.hips.at(t);
    const a = HIT.arms.at(t);
    T[B.head * 3] += 0.42 * z * h;
    T[B.head * 3 + 1] += 0.55 * tw * h;
    T[B.head * 3 + 2] -= 0.4 * x * h;
    T[B.neck * 3] += 0.2 * z * h;
    T[B.neck * 3 + 1] += 0.25 * tw * h;
    T[B.spine * 3] += 0.3 * z * c;
    T[B.spine * 3 + 1] += 0.4 * tw * c;
    T[B.spine * 3 + 2] -= 0.3 * x * c;
    T[B.chest * 3 + 1] += 0.15 * tw * c;
    const lo = this.loco;
    if (this.hitZone === 'head') {
      T[B.head * 3] += 0.35 * z * h;
      T[B.neck * 3] += 0.2 * z * h;
    } else if (this.hitZone === 'belly') {
      // Doubles up, whichever way it came.
      T[B.spine * 3] += 0.6 * p * c;
      T[B.head * 3] += 0.15 * p * c;
      lo.hipZ -= 0.05 * p * g;
    } else if (this.hitZone === 'leg') {
      // That knee gives.
      const sd = this.hitSide;
      lo.hipY -= 0.13 * p * g;
      lo.hipX += 0.05 * sd * p * g;
      this.rootRoll -= 0.13 * sd * p * g;
      T[B.spine * 3] += 0.28 * p * c;
      T[B.spine * 3 + 2] += 0.12 * sd * p * c;
    } else if (this.hitZone === 'arm') {
      const sd = this.hitSide;
      T[(sd > 0 ? B.clavL : B.clavR) * 3 + 1] -= 0.35 * z * sd * c;
      T[(sd > 0 ? B.upperArmL : B.upperArmR) * 3] -= 0.9 * z * a;
    }
    lo.hipX += 0.07 * x * g;
    lo.hipZ += 0.08 * z * g;
    lo.hipY -= 0.06 * p * g;
    this.rootPitch += 0.07 * z * g;
    this.rootRoll -= 0.07 * x * g;
    T[B.upperArmL * 3] -= 0.35 * p * a;
    T[B.upperArmL * 3 + 2] += 0.4 * p * a;
    T[B.lowerArmL * 3] -= 0.4 * p * a;
    T[B.upperArmR * 3] -= 0.35 * p * a;
    T[B.upperArmR * 3 + 2] -= 0.4 * p * a;
    T[B.lowerArmR * 3] -= 0.4 * p * a;
  }

  // ------------------------------------------------------------------ arms
  /** The bat hangs in the right hand. */
  carryWeapon() {
    const wp = this.weapon;
    const hand = this.bones[B.lowerArmR];
    if (wp.pivot.parent !== hand) hand.add(wp.pivot);
    this.weaponAim = false;
    wp.pivot.position.set(0, this.handY, 0.004);
    wp.pivot.rotation.set(Math.PI / 2, 0, 0);
  }

  /**
   * Two-bone IK for an arm, in the chest frame: rotates the upper arm and bends the elbow so the
   * palm lands on `target`, with the elbow pointing towards `pole`.
   */
  solveArm(upper, target, pole) {
    const lower = upper + 1;
    // The shoulder hangs off the collarbone: bring the target and the pole into its frame.
    const clav = upper === B.upperArmL ? B.clavL : B.clavR;
    const ci = clav * 3;
    _qcl.setFromEuler(_eu.set(this.tgt[ci], this.tgt[ci + 1], this.tgt[ci + 2])).invert();
    _ct.copy(target).sub(this.rest[clav]).applyQuaternion(_qcl);
    _cp.copy(pole).applyQuaternion(_qcl);
    const S = this.rest[upper];
    const e0 = this.rest[lower];
    _D.copy(_ct).sub(S);
    const d = _D.length();
    const L1sq = e0.lengthSq();
    const hy = this.handY;
    const k = 2 * e0.y * hy;
    const cosT = clamp((d * d - L1sq - hy * hy) / k, -1, 1);
    // Elbows only bend forwards.
    const th = Math.max(0.08, Math.acos(cosT));
    // Palm in the upper arm's frame with the elbow bent by th.
    _H.set(e0.x, e0.y + hy * Math.cos(th), e0.z - hy * Math.sin(th));
    _u0.copy(_H).normalize();
    _w0.copy(e0).addScaledVector(_u0, -e0.dot(_u0)).normalize();
    _v0.crossVectors(_u0, _w0);
    _u1.copy(_D).normalize();
    _pole.copy(_cp);
    _w1.copy(_pole).addScaledVector(_u1, -_pole.dot(_u1));
    if (_w1.lengthSq() < 1e-6) _w1.copy(_Y).addScaledVector(_u1, -_u1.y);
    _w1.normalize();
    _v1.crossVectors(_u1, _w1);
    _M0.makeBasis(_u0, _w0, _v0);
    _M1.makeBasis(_u1, _w1, _v1);
    _M1.multiply(_M0.transpose());
    _eu.setFromRotationMatrix(_M1, 'XYZ');
    this.set(upper, _eu.x, _eu.y, _eu.z);
    this.set(lower, -th, 0, 0);
  }

  /** Bat / unarmed "aim" (NPCs without a gun model): arms forward. */
  poseAim(s) {
    const p = clamp(s.aimPitch || 0, -0.9, 0.9);
    const fwd = -Math.PI / 2 - p;
    this.set(B.upperArmR, fwd, 0, 0.14);
    this.set(B.lowerArmR, -0.04);
    this.set(B.upperArmL, fwd + 0.16, 0, -0.62);
    this.set(B.lowerArmL, -0.42);
    this.blend = 20;
  }

  /** Idle body language: phone call, chatting, waving, arms crossed. */
  poseGesture(s) {
    const tm = this.time;
    switch (s.gesture) {
      case 'phone':
        this.set(B.upperArmR, -0.55, 0.2, -0.45);
        this.set(B.lowerArmR, -2.45, 0, 0);
        this.tgt[B.head * 3 + 2] = -0.12;
        break;
      case 'talk': {
        // Hands gesturing in front of the belly.
        const a = Math.sin(tm * 2.3) * 0.5 + 0.5;
        const b2 = Math.sin(tm * 1.7 + 1.3) * 0.5 + 0.5;
        this.set(B.upperArmR, -0.12 - a * 0.18, 0.5, 0.04);
        this.set(B.lowerArmR, -1.0 - a * 0.45);
        this.set(B.upperArmL, -0.1 - b2 * 0.12, -0.5, -0.04);
        this.set(B.lowerArmL, -0.8 - b2 * 0.4);
        this.tgt[B.head * 3] += Math.sin(tm * 3.1) * 0.06;
        break;
      }
      case 'eat': {
        // Up to the mouth for a bite, down a little to chew.
        const k = 0.5 + 0.5 * Math.cos(tm * 4.6);
        this.set(B.upperArmR, -0.74 - k * 0.38, 0.66, 0.02);
        this.set(B.lowerArmR, -1.6 - k * 0.8, 0, 0);
        this.tgt[B.head * 3] += 0.1 + k * 0.06 + Math.sin(tm * 17) * 0.012;
        break;
      }
      case 'wave':
        this.set(B.upperArmR, -2.7, 0, -0.25 + Math.sin(tm * 9) * 0.25);
        this.set(B.lowerArmR, -0.35);
        break;
      case 'cross':
        // Arms folded: the elbow bend is twisted inwards so the forearms lie across the chest.
        this.set(B.upperArmL, -0.28, -1.25, -0.06);
        this.set(B.lowerArmL, -1.95);
        this.set(B.upperArmR, -0.24, 1.25, 0.06);
        this.set(B.lowerArmR, -2.0);
        break;
      case 'cuffed':
        // Hands together behind the back, head down.
        this.set(B.upperArmL, 0.62, -0.5, 0.16);
        this.set(B.lowerArmL, -0.62, 0, 0.5);
        this.set(B.upperArmR, 0.62, 0.5, -0.16);
        this.set(B.lowerArmR, -0.62, 0, -0.5);
        this.tgt[B.spine * 3] += 0.1;
        this.tgt[B.head * 3] += 0.34;
        break;
      case 'sign': {
        // The sheet lies on the left forearm, the right hand writes.
        this.set(B.upperArmL, -0.42, -0.45, -0.05);
        this.set(B.lowerArmL, -1.45, 0, 0.2);
        this.set(B.upperArmR, -0.55 + Math.sin(tm * 11) * 0.02, 0.62 + Math.sin(tm * 3.4) * 0.06, 0.05);
        this.set(B.lowerArmR, -1.42 + Math.sin(tm * 9) * 0.05);
        this.tgt[B.head * 3] += 0.38;
        break;
      }
      case 'cheer': {
        // One fist up, then the other; everybody at their own time.
        const k = Math.sin(tm * 6.5);
        this.set(B.upperArmR, -2.55 - k * 0.22, 0, -0.22);
        this.set(B.lowerArmR, -0.55 + k * 0.35);
        this.set(B.upperArmL, -2.3 + k * 0.3, 0, 0.26);
        this.set(B.lowerArmL, -0.75 - k * 0.35);
        this.hipY += Math.max(0, k) * 0.025;
        break;
      }
      case 'flinch':
        this.set(B.upperArmL, -1.6, 0, -0.5);
        this.set(B.lowerArmL, -1.5);
        this.set(B.upperArmR, -1.6, 0, 0.5);
        this.set(B.lowerArmR, -1.5);
        this.tgt[B.spine * 3] += 0.25;
        this.tgt[B.head * 3] += 0.3;
        this.hipY -= 0.08;
        break;
      default:
        break;
    }
    this.blend = Math.max(this.blend, 10);
  }
}
