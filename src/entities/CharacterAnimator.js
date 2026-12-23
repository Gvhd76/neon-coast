import * as THREE from 'three';
import { B, BONE_COUNT } from './CharacterModel.js';
import { clamp, lerp, wrapAngle } from '../core/math.js';
import { HERO_FIST, HERO_BEND } from './HeroModel.js';
import { seatPose, SIT_HIP_Y } from './SeatPose.js';

// Procedural animation: target poses are computed each frame and every bone eases towards them,
// which gives smooth blends between walking, running, jumping, sitting and falling.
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
// Guns are handled with a small two-bone IK as well: the weapon is placed where it belongs (at
// the shoulder when aiming, in the right hand when carried) and the arms reach for its grip and
// fore-end.

const N = BONE_COUNT;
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
/** Softness (body units) of the pelvis drop the leg IK asks for when a foot is far ahead or behind. */
const SOFT_DROP = 0.025;
const DROP_CAP = 0.08;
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
const _q = new THREE.Quaternion();
const _qr = new THREE.Quaternion();
const _t = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _sup = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _X = new THREE.Vector3(1, 0, 0);
const _Y = new THREE.Vector3(0, 1, 0);
const _V = new THREE.Vector3();
const _A = new THREE.Vector3();
const _B = new THREE.Vector3();
const _C = new THREE.Vector3();
const _D2 = new THREE.Vector3();
const _E = new THREE.Vector3();
const _qi = new THREE.Quaternion();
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

// Where the gun goes when aiming, in the chest bone's frame.
const RIFLE_BUTT = new THREE.Vector3(-0.125, 0.235, 0.085); // right shoulder pocket
const PISTOL_GRIP = new THREE.Vector3(-0.045, 0.24, 0.45); // arms out, in front of the face
const AIM_PIVOT = new THREE.Vector3(0, 0.22, 0); // between the shoulders
const POLE_R_RIFLE = new THREE.Vector3(-1, -0.65, -0.35);
const POLE_L_RIFLE = new THREE.Vector3(0.25, -1, -0.05);
const POLE_R_PISTOL = new THREE.Vector3(-0.55, -1, -0.1);
const POLE_L_PISTOL = new THREE.Vector3(0.55, -1, -0.1);
// Elbows down and a little out while holding a steering wheel.
// Elbows down and a little out on the wheel (kept inside the door).
const POLE_L_DRIVE = new THREE.Vector3(0.18, -1, -0.25);
const POLE_R_DRIVE = new THREE.Vector3(-0.18, -1, -0.25);
const POLE_L_REACH = new THREE.Vector3(0.7, -1, -0.3);
const POLE_R_REACH = new THREE.Vector3(-0.7, -1, -0.3);
const _keep = new Float32Array(6);
const _MW = new THREE.Matrix4();
const _GL = new THREE.Vector3();
const _GR = new THREE.Vector3();

export class CharacterAnimator {
  constructor(mesh) {
    this.mesh = mesh;
    this.bones = mesh.skeleton.bones;
    this.rest = mesh.userData.rest;
    // The palm's grip point below the elbow, and the hip drop when seated: the hero model has
    // its own proportions (seated, the hips land at the same height as everyone else's).
    this.handY = mesh.userData.handY ?? HAND_Y;
    this.sitHipY = mesh.userData.hero ? SIT_HIP_ABS - this.rest[B.hips].y : SIT_HIP_Y;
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
    this.weaponAim = false;
    this.shotT = 9; // seconds since the last shot (from the recoil signal)
    this.prevRec = 0;
    this.readyT = 0; // stays at the ready for a while after aiming
    this.slideK = 0; // 0..1 slide / pump / bolt travel this frame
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
    this.feet = [0, 1].map(() => ({ mode: 'plant', wx: 0, wz: 0, yaw: 0, sx: 0, sz: 0, sYaw: 0, u0: 0, t: 0, y0: 0, pitch: 0, y: ANKLE_H, d: 0, oy: 0, op: 0, od: 0 }));
    this.prevMode = 'locomotion';
    this.airVy = 0;
    this.landT = 9;
    this.landK = 0;
    this.curlL = 0.3;
    this.curlR = 0.3;
    this.fight = 0; // 0..1: fighting stance (left foot forward, knees soft)
    this.fightTo = 0;
    this.heel = 0; // back heel coming up behind a right-hand punch
    this.legW = [1, 1]; // how much of the leg IK each leg takes (getting in and out of cars)
  }

  /** Weapon in hand: `pivot` holds the model in its gun frame (see Weapons.js). */
  setWeapon(pivot, w, model, parts = null) {
    this.weapon = pivot ? { pivot, w, model, parts } : null;
    this.weaponAim = null;
    this.shotT = 9;
    if (pivot) this.carryWeapon();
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
    this.curlL = this.curlR = 0.3;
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
      this.landK = clamp(-this.airVy / 9, 0.12, 1);
      this.landT = 0;
    }
    if (s.mode === 'air') this.airVy = s.vy || 0;
    this.prevMode = s.mode;
    this.landT += dt;
    switch (s.mode) {
      case 'air':
        this.poseAir(s);
        break;
      case 'sit':
        this.poseSit(s, 1);
        if (s.gripL) this.poseWheel(s.gripL, s.gripR);
        break;
      case 'bench':
        this.poseBench();
        break;
      case 'enter':
      case 'exit':
        this.poseTransition(s);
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
        this.posePunch(s);
        break;
      default:
        this.poseLocomotion(dt, s);
    }
    // Upper-body overlays on top of walking / running / jumping.
    const upright = s.mode === 'locomotion' || s.mode === 'air';
    const gun = this.weapon && this.weapon.w.kind === 'gun';
    let aimGun = false;
    if (gun) this.gunCycle(dt, s);
    const reloading = gun && s.reload >= 0 && s.reload < 1;
    if (upright) {
      if (s.atk) this.poseAttack(s);
      else if (reloading) aimGun = this.poseReload(s);
      else if (s.aim && gun) aimGun = this.poseAimGun(s);
      else if (s.aim) this.poseAim(s);
      else if (gun) aimGun = this.poseReady(s);
      else if (s.gesture) this.poseGesture(s);
      else if (s.guard) this.poseGuard(s);
    }
    if (s.reachK > 0 && s.reachAt) this.reach(s);
    if (!this.loco.active) this.planned = false;
    if (this.weapon && !aimGun && this.weaponAim !== false) this.carryWeapon();
    if (gun && !(upright && reloading)) this.resetMag();
    // Hands: a grip around whatever they hold, a fist in a fight, relaxed otherwise.
    if (this.weapon) {
      this.curlR = this.weapon.w.kind === 'gun' ? 1.25 : 1.45;
      if (aimGun) this.curlL = 1.05;
    }
    if (!this.lite) this.poseHands();
    this.distributeSpine();

    const k = 1 - Math.exp(-this.blend * dt);
    for (let i = 0; i < N * 3; i++) this.cur[i] += (this.tgt[i] - this.cur[i]) * k;
    this.curHipY += (this.hipY - this.curHipY) * k;
    this.curRootPitch += (this.rootPitch - this.curRootPitch) * k;
    this.curRootRoll += (this.rootRoll - this.curRootRoll) * k;
    for (let b = 0; b < N; b++) {
      const bone = this.bones[b];
      bone.rotation.set(this.cur[b * 3], this.cur[b * 3 + 1], this.cur[b * 3 + 2]);
    }
    // Walking and running: the feet lead (IK), faded in and out around jumps, seats and falls.
    const lo = this.loco;
    this.ikW += ((lo.active ? 1 : 0) - this.ikW) * (1 - Math.exp(-22 * dt));
    if (this.ikW < 0.002) this.ikW = 0;
    const hips = this.bones[B.hips];
    hips.position.y = this.rest[B.hips].y + lerp(this.curHipY, lo.hipY, this.ikW);
    hips.position.x = this.rest[B.hips].x + lo.hipX * this.ikW;
    this.bones[B.root].rotation.x = this.curRootPitch;
    this.bones[B.root].rotation.z = this.curRootRoll;
    if (this.ikW > 0) this.solveLegs(lo, this.ikW);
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

  /** Fingers (one group) and thumb curl towards the palm; curlL / curlR 0 = open, 1.5 = fist. */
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
      const w = this.weapon ? 0 : 1;
      f.x += (clamp((cl - 0.9) / 0.5, 0, 1) * w - f.x) * 0.3;
      f.y += (clamp((cr - 0.9) / 0.5, 0, 1) * w - f.y) * 0.3;
      fl = f.x;
      fr = f.y;
    }
    this.set(B.fingersL, cl * 0.12, 0, -cl);
    this.set(B.fingersR, cr * 0.12, 0, cr);
    // (In a fist the thumb folds down over the fingers.)
    this.set(B.thumbL, -cl * 0.25 + 1.0 * fl, cl * 0.2 - 0.7 * fl, -cl * 0.45 + 0.1 * fl);
    this.set(B.thumbR, -cr * 0.25 + 1.0 * fr, -cr * 0.2 + 0.7 * fr, cr * 0.45 - 0.1 * fr);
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
    const e = smooth(u);
    o.z = lerp(_fa.z, _fb.z, e);
    // Running swings the heel up behind early; walking clears the ground mid-swing.
    // (eased so the foot peels off the ground instead of snapping up at toe-off).
    const ul = lerp(u, 1 - (1 - u) * (1 - u), run * 0.7);
    o.y = lerp(_fa.y, _fb.y, u) + lift * Math.sin(Math.PI * ul) * smooth(Math.min(1, u * 4));
    o.pitch = lerp(aOff, a0, e) - 0.15 * Math.sin(Math.PI * u) * (1 - run * 0.5);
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
    const run = smooth((vs - 2.3) / 1.9);
    const sprint = smooth((vs - 4.7) / 1.9);
    const acc = dt > 0 ? (v - this.prevV) / dt : 0;
    this.prevV = v;
    this.accSm += (clamp(acc, -12, 12) - this.accSm) * (1 - Math.exp(-5 * dt));
    // One gait cycle (left heel strike to the next) covers a stride that grows with speed; the
    // cadence is whatever makes the planted foot move backwards exactly at the walking speed.
    // (A slightly quicker, shorter step when walking keeps the pelvis from dipping at each
    // footfall.)
    const S = (0.8 + 0.55 * v - 0.012 * v * v) * lerp(0.88, 1, run);
    // (A little faster or slower when the planted foot trails or leads its place in the cycle.)
    if (v > 0.02) this.phase01 = (this.phase01 + (v / S) * (1 + this.phErr) * dt) % 1;
    this.phase = this.phase01 * TAU;
    // Stance share of the cycle: 60 % walking, about a third running, less when sprinting.
    const beta = lerp(lerp(0.6, 0.3, run), 0.23, sprint);
    const half = (S * beta) / 2;
    const back = lerp(0.12, 0.2, run);
    const a0 = lerp(-0.3, -0.06, run);
    const aOff = lerp(0.5, 0.8, run);
    const lift = lerp(0.07, 0.3, run) + 0.12 * sprint;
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
    const idle = 1 - moving;
    const shift = Math.sin(this.time * 0.55) * idle; // slow weight shift from foot to foot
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
        const gx = sd * lerp(0.105, 0.078, run) + mx * _fo.z;
        const gz = mz * _fo.z;
        L.x = lerp(sd * 0.112, gx, moving);
        L.z = lerp(sd * 0.018, gz, moving);
        L.y = lerp(ANKLE_H, _fo.y, moving);
        L.pitch = _fo.pitch * moving;
        L.toe = _fo.toe * moving;
        L.yaw = sd * 0.08;
        L.ground = ground ? ground(L.x, L.z) : 0;
      }
    }
    // Pelvis: two bobs per cycle (high over the standing leg when walking, low when running),
    // a sway over the standing leg, a drop on the swinging side, and a turn with the legs.
    const ms = Math.cos(TAU * (fL - beta / 2)); // +1 at the middle of the left stance
    const bob = Math.cos(2 * TAU * (fL - beta / 2));
    lo.hipY = moving * (lerp(0.008, -0.022, run) * bob - 0.012 - 0.04 * run - 0.02 * sprint);
    lo.hipY -= 0.05 * this.fight * idle;
    lo.hipX = moving * lerp(0.022, 0.008, run) * ms + 0.028 * shift * (1 - this.fight);
    const legSwing = Math.cos(TAU * fL); // +1: left foot forward
    const amz = Math.abs(mz);
    const hipYaw = -lerp(0.11, 0.07, run) * moving * amz * legSwing;
    const hipRoll = lerp(0.055, 0.03, run) * moving * ms + 0.045 * shift;
    this.set(B.hips, 0.04 * run, hipYaw, hipRoll);
    // Shoulders turn against the pelvis (right shoulder forward with the left foot); the torso
    // leans into speed and into acceleration.
    const shYaw = lerp(0.09, 0.15, run) * moving * amz * legSwing;
    const lean = 0.03 * moving + 0.1 * run + 0.09 * sprint;
    this.set(B.spine, lean, shYaw - hipYaw, -hipRoll * 0.85);
    this.rootPitch = clamp(this.accSm * 0.028, -0.1, 0.14) * moving;
    this.rootRoll = -(s.turn || 0) * lerp(0.04, 0.15, run) * moving;
    // Arms swing against the legs, the forward arm bending more at the elbow.
    const aAmp = (lerp(0.3, 0.68, run) + 0.25 * sprint) * moving * (0.55 + 0.45 * amz);
    const out = 0.07 + 0.04 * run + (this.bulk - 1) * 0.5;
    this.set(B.upperArmL, aAmp * legSwing, 0, out);
    this.set(B.upperArmR, -aAmp * legSwing, 0, -out);
    const elbow = lerp(0.2, 1.45, run) + 0.1 * sprint;
    const fwd = lerp(0.3, 0.35, run) * moving;
    this.set(B.lowerArmL, -elbow - Math.max(0, -legSwing) * fwd);
    this.set(B.lowerArmR, -elbow - Math.max(0, legSwing) * fwd);
    this.set(B.clavL, 0, 0.05 * legSwing * moving, 0);
    this.set(B.clavR, 0, 0.05 * legSwing * moving, 0);
    this.set(B.handL, -0.1 * moving, 0, 0);
    this.set(B.handR, -0.1 * moving, 0, 0);
    this.curlL = this.curlR = lerp(0.35, 1.15, run);
    // The head stays level and looks where we are going.
    this.set(B.neck, -lean * 0.3, -shYaw * 0.45, 0);
    this.set(B.head, -lean * 0.5 - this.rootPitch * 0.7, -shYaw * 0.5, -hipRoll * 0.2 - this.rootRoll * 0.6);
    // Idle: breathing, shoulders rising with each breath, glancing around.
    if (idle > 0) {
      const br = Math.sin(this.time * 1.6) * idle;
      this.tgt[B.spine3 * 3] += br * 0.018;
      this.tgt[B.chest * 3] += br * 0.012;
      this.tgt[B.clavL * 3 + 2] += br * 0.03;
      this.tgt[B.clavR * 3 + 2] -= br * 0.03;
      this.tgt[B.upperArmL * 3 + 2] += 0.05 * idle;
      this.tgt[B.upperArmR * 3 + 2] -= 0.05 * idle;
      this.tgt[B.lowerArmL * 3] -= 0.12 * idle;
      this.tgt[B.lowerArmR * 3] -= 0.12 * idle;
      const look = Math.sin(this.time * 0.37) * Math.sin(this.time * 0.13) * 0.6;
      this.tgt[B.head * 3 + 1] += look * idle;
    }
    // Crouch before a jump, give at the knees after landing (the IK bends them).
    const prep = s.prep || 0;
    if (prep > 0) {
      lo.hipY -= 0.14 * prep;
      this.tgt[B.spine * 3] += 0.22 * prep;
      this.tgt[B.upperArmL * 3] += 0.65 * prep;
      this.tgt[B.upperArmR * 3] += 0.65 * prep;
      this.tgt[B.head * 3] -= 0.12 * prep;
    }
    if (this.landT < 0.45) {
      const t = this.landT;
      const e = t < 0.07 ? smooth(t / 0.07) : 1 - smooth((t - 0.07) / 0.38);
      const c = this.landK * e;
      lo.hipY -= 0.2 * c;
      this.tgt[B.spine * 3] += 0.22 * c;
      this.tgt[B.upperArmL * 3] -= 0.35 * c;
      this.tgt[B.upperArmR * 3] -= 0.35 * c;
      this.tgt[B.upperArmL * 3 + 2] += 0.25 * c;
      this.tgt[B.upperArmR * 3 + 2] -= 0.25 * c;
    }
    lo.active = true;
  }

  /** Decide between standing and walking; when setting off, the foot further back goes first. */
  stepOff(v, s, beta) {
    const was = this.walking;
    this.walking = v > (was ? 0.25 : 0.4);
    if (this.walking === was || !this.planned) return;
    for (const f of this.feet) f.capture = true;
    if (!this.walking) return;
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
    }
    let err = 0;
    let stances = 0;
    for (let i = 0; i < 2; i++) {
      const sd = LEGS[i].sd;
      const f = this.feet[i];
      const L = lo.legs[i];
      const gx = sd * lerp(0.105, 0.078, run);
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
        const nx = (gx + mx * (ph < beta ? _fo.g : front)) * sc;
        const nz = mz * (ph < beta ? _fo.g : front) * sc;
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
          err += (ex * cs - ez * sn) * mx + (ex * sn + ez * cs) * mz;
          stances++;
        } else {
          const u = (ph - beta) / (1 - beta);
          if (f.mode !== 'swing') {
            f.mode = 'swing';
            f.sx = f.wx;
            f.sz = f.wz;
            f.sYaw = f.yaw;
            f.u0 = Math.min(u, 0.9);
          }
          const e = smooth((u - f.u0) / (1 - f.u0));
          f.wx = lerp(f.sx, tx, e);
          f.wz = lerp(f.sz, tz, e);
          f.yaw = f.sYaw + wrapAngle(o.heading - f.sYaw) * e;
        }
      } else {
        const nx = sd * lerp(0.112, 0.13, this.fight) * sc;
        const nz = sd * lerp(0.018, 0.17, this.fight) * sc;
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
        } else if (i === 1 && this.heel > 0.01) {
          this.ankleFrom(0, this.heel, _fo);
          y = _fo.y;
          d = _fo.z;
          pitch = this.heel;
          toe = -this.heel;
        }
      }
      // Ease over a change between walking and standing instead of jumping to the new pose.
      if (f.capture) {
        f.capture = false;
        f.oy = f.y - y;
        f.op = f.pitch - pitch;
        f.od = f.d - d;
      } else {
        const k = Math.exp(-16 * dt);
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
      L.yaw = sd * 0.08 + clamp(wrapAngle(f.yaw - o.heading), -0.7, 0.7);
      L.ground = this.groundAt ? this.groundAt(L.x, L.z) : 0;
    }
    // A planted foot behind its place speeds the cadence up, one ahead of it slows it down.
    this.heel = 0;
    this.phErr = stances ? clamp((-err / stances / S) * 3.2, -0.45, 1) : 0;
  }

  /** Both feet on the ground side by side at a place in the world (or about to be). */
  standAt(x, z, heading) {
    const sc = this.mesh.scale.x || 1;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const sd = LEGS[i].sd * sc;
      f.wx = x + sd * 0.112 * Math.cos(heading) + sd * 0.018 * Math.sin(heading);
      f.wz = z - sd * 0.112 * Math.sin(heading) + sd * 0.018 * Math.cos(heading);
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
      L.yaw = LEGS[i].sd * 0.08 + clamp(wrapAngle(f.yaw - o.heading), -0.9, 0.9);
      L.ground = this.groundAt ? this.groundAt(L.x, L.z) : 0;
    }
  }

  /**
   * Leg IK for walking and running: the pelvis comes down if a foot cannot otherwise reach its
   * target (a step down off a curb, a long stride), then each leg bends at the hip and the knee
   * (knees only bend backwards) and the foot turns to its pitch for the heel-toe roll.
   */
  solveLegs(lo, w) {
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
      const need = [0, 0];
      for (let i = 0; i < 2; i++) {
        const leg = LEGS[i];
        const L = lo.legs[i];
        _P.copy(rest[leg.up]).applyMatrix4(_Mh);
        _T.set(L.x, L.y + L.ground, L.z);
        const reach = (rest[leg.lo].length() + rest[leg.foot].length()) * 0.995;
        const x = (_P.distanceTo(_T) - reach) / SOFT_DROP;
        need[i] = SOFT_DROP * (x > 20 ? x : Math.log1p(Math.exp(x))) * this.legW[i];
      }
      const dd = need[0] - need[1];
      let drop = (need[0] + need[1] + Math.sqrt(dd * dd + SOFT_DROP * SOFT_DROP)) / 2 - SOFT_DROP * 0.5;
      // Past a few centimetres the foot rather stops short of the ground for a moment.
      const cap = DROP_CAP - SOFT_DROP * Math.log1p(Math.exp((DROP_CAP - drop) / SOFT_DROP));
      drop = Math.min(drop, Math.max(0, cap));
      if (drop <= 0) break;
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
      _K.set(leg.sd * 0.14, 0, 1).applyQuaternion(_qb);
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
    for (let n = 0; n < 8; n++) {
      const b = IK_BONES[n];
      const j = b * 3;
      const k = w * this.legW[n < 4 ? 0 : 1];
      for (let a = 0; a < 3; a++) cur[j + a] += (ik[j + a] - cur[j + a]) * k;
      bones[b].rotation.set(cur[j], cur[j + 1], cur[j + 2]);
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
    const up = clamp((s.vy || 0) / 5, -1, 1);
    const rise = Math.max(0, up);
    const fall = Math.max(0, -up);
    const tuck = 1 - Math.abs(up);
    this.set(B.upperLegL, -0.3 - 0.75 * tuck - 0.3 * fall, 0, 0.05);
    this.set(B.lowerLegL, 0.25 + 1.05 * tuck + 0.25 * fall);
    this.set(B.upperLegR, 0.15 - 0.45 * tuck - 0.15 * fall, 0, -0.05);
    this.set(B.lowerLegR, 0.35 + 0.8 * tuck + 0.2 * fall);
    this.set(B.footL, 0.1 + 0.5 * rise);
    this.set(B.footR, 0.15 + 0.55 * rise);
    this.set(B.upperArmL, -0.5 - 0.8 * rise + 0.25 * fall, 0, 0.45 + 0.35 * fall);
    this.set(B.upperArmR, -0.5 - 0.8 * rise + 0.25 * fall, 0, -0.45 - 0.35 * fall);
    this.set(B.lowerArmL, -0.6 - 0.25 * tuck);
    this.set(B.lowerArmR, -0.6 - 0.25 * tuck);
    this.set(B.spine, 0.05 + 0.12 * tuck);
    this.set(B.head, -0.05 * tuck);
    this.curlL = this.curlR = 0.6;
    this.blend = 10;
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

  /**
   * Getting in and out of a car. t runs 0..1 (enter: standing to seated, exit: the reverse).
   * The leg nearest the seat goes in first while the other keeps standing on the ground, the
   * head ducks under the roof as the hips come down, then the second leg follows. s.side is +1
   * at the driver's (left) door and -1 at the passenger's.
   */
  poseTransition(s) {
    const k = s.mode === 'enter' ? clamp(s.t, 0, 1) : 1 - clamp(s.t, 0, 1);
    const body = smooth((k - 0.12) / 0.78);
    const lead = smooth(k / 0.55);
    const trail = smooth((k - 0.38) / 0.46);
    const inner = (s.side ?? 1) > 0 ? 1 : 0; // the leg that goes in first: right at the left door
    this.poseSit(s, 1);
    const T = this.tgt;
    for (let b = 0; b < N; b++) {
      let w = body;
      if (b === B.upperLegL || b === B.lowerLegL || b === B.footL) w = inner === 0 ? lead : trail;
      else if (b === B.upperLegR || b === B.lowerLegR || b === B.footR) w = inner === 1 ? lead : trail;
      for (let a = 0; a < 3; a++) T[b * 3 + a] *= w;
    }
    this.hipY *= body;
    const duck = Math.sin(Math.PI * clamp(k * 1.05, 0, 1));
    T[B.spine * 3] += 0.55 * duck;
    T[B.head * 3] -= 0.1 * duck;
    // Each knee lifts as its foot crosses the sill.
    const cross = (at, wide) => Math.exp(-(((k - at) / wide) ** 2));
    const li = cross(0.3, 0.15);
    const lo2 = cross(0.68, 0.16);
    T[(inner ? B.upperLegR : B.upperLegL) * 3] -= 0.5 * li;
    T[(inner ? B.lowerLegR : B.lowerLegL) * 3] += 0.45 * li;
    T[(inner ? B.upperLegL : B.upperLegR) * 3] -= 0.38 * lo2;
    T[(inner ? B.lowerLegL : B.lowerLegR) * 3] += 0.25 * lo2;
    // Arms loose and a little out for balance until the seat takes the weight.
    T[B.upperArmL * 3 + 2] += 0.25 * duck;
    T[B.upperArmR * 3 + 2] -= 0.25 * duck;
    this.blend = 18;
    if (this.owner && this.planned) {
      const lo = this.loco;
      lo.active = true;
      lo.hipY = this.hipY;
      lo.hipX = 0;
      this.holdFeet();
      this.legW[inner] = 1 - smooth(k / 0.16);
      this.legW[1 - inner] = 1 - smooth((k - 0.34) / 0.2);
    }
  }

  /** One hand reaches for a point in the world (a door handle), blended by s.reachK. */
  reach(s) {
    const left = s.reachHand !== 'R';
    const up = left ? B.upperArmL : B.upperArmR;
    const k = clamp(s.reachK, 0, 1);
    const j = up * 3;
    const keep = _keep;
    for (let a = 0; a < 6; a++) keep[a] = this.tgt[j + a];
    _MW.copy(this.bones[B.chest].matrixWorld).invert();
    _GL.copy(s.reachAt).applyMatrix4(_MW);
    this.solveArm(up, _GL, left ? POLE_L_REACH : POLE_R_REACH);
    for (let a = 0; a < 6; a++) this.tgt[j + a] = lerp(keep[a], this.tgt[j + a], k);
    if (left) this.curlL = lerp(this.curlL, 1.1, k);
    else this.curlR = lerp(this.curlR, 1.1, k);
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

  poseDown(s) {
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

  /**
   * Right straight punch thrown with the whole body (also used to pull a driver out): the fist
   * chambers back, then the hips turn, the shoulder follows and the arm drives forward; the left
   * fist stays up by the chin.
   */
  posePunch(s) {
    const t = clamp(s.t, 0, 1);
    const wind = t < 0.3 ? smooth(t / 0.3) : 1 - smooth((t - 0.3) / 0.12);
    const hit = t < 0.3 ? 0 : t < 0.5 ? smooth((t - 0.3) / 0.2) : 1 - smooth((t - 0.5) / 0.5);
    this.set(B.upperArmL, -0.95, 0, -0.18);
    this.set(B.lowerArmL, -1.75);
    this.set(B.upperArmR, lerp(-0.7, -1.55, hit) + 0.35 * wind, 0, lerp(0.25, 0.08, hit));
    this.set(B.lowerArmR, lerp(-1.85, -0.1, hit) - 0.2 * wind);
    this.tgt[B.hips * 3 + 1] += -0.16 * wind + 0.3 * hit;
    this.tgt[B.spine * 3 + 1] += -0.22 * wind + 0.42 * hit;
    this.tgt[B.spine * 3] += 0.1 * hit;
    this.tgt[B.chest * 3 + 1] += 0.12 * hit;
    this.set(B.clavR, 0, 0.2 * hit - 0.08 * wind, 0);
    this.set(B.clavL, 0, 0.06 * hit, 0);
    this.tgt[B.head * 3 + 1] -= 0.45 * hit;
    this.curlL = this.curlR = 1.5;
    this.blend = 22;
  }

  /** Fists up (fighting stance). */
  poseGuard() {
    this.fightTo = 1;
    // Light on the feet: a small sway while waiting.
    this.loco.hipY += 0.008 * Math.sin(this.time * 5.2);
    this.tgt[B.hips * 3 + 1] -= 0.22;
    this.tgt[B.spine * 3 + 1] += 0.1;
    this.curlL = this.curlR = 1.5;
    this.set(B.upperArmL, -0.95, 0, -0.18);
    this.set(B.lowerArmL, -1.75);
    this.set(B.upperArmR, -0.85, 0, 0.18);
    this.set(B.lowerArmR, -1.85);
    this.tgt[B.spine * 3] += 0.08;
    this.blend = 16;
  }

  // ------------------------------------------------------------------ guns
  /** The weapon hangs in the right hand (pistols point at the ground, long guns forward-down). */
  carryWeapon() {
    const wp = this.weapon;
    const hand = this.bones[B.lowerArmR];
    if (wp.pivot.parent !== hand) hand.add(wp.pivot);
    this.weaponAim = false;
    wp.pivot.position.set(0, this.handY, 0.004);
    const w = wp.w;
    const down = w.kind === 'melee' ? Math.PI / 2 : w.cls === 'pistol' ? 1.25 : 0.62;
    wp.pivot.rotation.set(down, w.kind === 'melee' ? 0 : 0.08, 0);
  }

  /**
   * Gun lowered: carried in the right hand at the side, arm swinging less (pistols) or held still
   * (long guns, which are heavy).
   */
  poseCarry() {
    const w = this.weapon.w;
    const swing = this.tgt[B.upperArmR * 3];
    if (w.cls === 'pistol') {
      this.set(B.upperArmR, swing * 0.5 - 0.05, 0, -0.1);
      this.set(B.lowerArmR, -0.28 + Math.min(0, swing) * 0.2);
    } else {
      this.set(B.upperArmR, swing * 0.25 - 0.12, 0, -0.14);
      this.set(B.lowerArmR, -0.42);
      // A slight lean against the weight.
      this.tgt[B.spine * 3 + 2] += 0.03;
    }
  }

  /**
   * Gun raised. Long guns go to the right shoulder with the left hand on the fore-end and a
   * slightly bladed stance; pistols are held out in front in both hands. aimPitch (rad, + up)
   * bends the upper body and tilts the gun; recoil (0..1) kicks it back and up.
   */
  poseAimGun(s) {
    const wp = this.weapon;
    const w = wp.w;
    const model = wp.model;
    const rifle = w.cls === 'rifle';
    const p = clamp(s.aimPitch || 0, -1.1, 1.1);
    const r0 = s.recoil || 0;
    const rec = r0 * r0 * (3 - 2 * r0);
    const kick = w.kick || 0.03;
    // Upper body leans with the pitch; the rest of the pitch is in the arms and the gun. The
    // shoulders soak up part of each shot.
    const lean = p * 0.25;
    this.tgt[B.spine * 3] = 0.04 - lean;
    this.tgt[B.chest * 3] = -lean - rec * (rifle ? 0.02 + kick * 0.5 : 0.015);
    if (rifle) {
      this.tgt[B.hips * 3 + 1] += 0.28;
      this.tgt[B.spine * 3 + 1] = -0.15;
      this.tgt[B.chest * 3 + 1] = -0.13;
    } else {
      this.tgt[B.hips * 3 + 1] *= 0.3;
      this.tgt[B.spine * 3 + 1] = 0;
      this.tgt[B.chest * 3 + 1] = -this.tgt[B.hips * 3 + 1];
    }
    this.tgt[B.chest * 3 + 2] = 0;
    this.tgt[B.spine * 3 + 2] = 0;
    const bodyUp = -(this.tgt[B.spine * 3] + this.tgt[B.chest * 3]);
    const pl = p - bodyUp;
    // Place the gun in the chest frame.
    const piv = wp.pivot;
    const chest = this.bones[B.chest];
    if (piv.parent !== chest) chest.add(piv);
    this.weaponAim = true;
    // Muzzle climb: a wrist flip for pistols, a smaller rise into the shoulder for long guns.
    _q.setFromAxisAngle(_X, -pl - rec * (rifle ? 0.03 + kick * 0.7 : 0.14 + kick * 1.6));
    if (rifle) {
      const st = model.stock || [0, 0.04, -0.28];
      _t.set(st[0], st[1], st[2]).applyQuaternion(_q);
      _grip.copy(RIFLE_BUTT).sub(_t);
      _grip.z -= rec * (0.018 + kick * 0.3);
    } else {
      _qr.setFromAxisAngle(_X, -pl);
      _grip.copy(PISTOL_GRIP).sub(AIM_PIVOT).applyQuaternion(_qr).add(AIM_PIVOT);
      _grip.addScaledVector(_t.set(0, 0, -1).applyQuaternion(_qr), rec * (0.03 + kick * 0.4));
    }
    piv.position.copy(_grip);
    piv.quaternion.copy(_q);
    // Hands to the grip and the fore-end.
    this.supportPoint(_sup, _q, _grip);
    this.solveArm(B.upperArmR, _grip, rifle ? POLE_R_RIFLE : POLE_R_PISTOL);
    this.solveArm(B.upperArmL, _sup, rifle ? POLE_L_RIFLE : POLE_L_PISTOL);
    // Head looks down the sights (cheek on the stock for long guns).
    this.tgt[B.head * 3] = -pl * 0.85 + (rifle ? 0.16 : 0.06);
    this.tgt[B.head * 3 + 1] = rifle ? 0.08 : 0;
    this.tgt[B.head * 3 + 2] = rifle ? 0.14 : 0;
    this.tgt[B.neck * 3] = rifle ? 0.08 : 0;
    this.blend = 24;
    return true;
  }


  /** Support hand in the chest frame: on the fore-end (riding the pump as it cycles). */
  supportPoint(out, q, grip) {
    const model = this.weapon.model;
    const su = model.support || [0.02, -0.03, 0.0];
    const dz = model.pump ? -(model.slideTravel || 0) * this.slideK : 0;
    return out.set(su[0], su[1], su[2] + dz).applyQuaternion(q).add(grip);
  }

  /**
   * Action cycling after each shot (slide / bolt carrier blow back, pump racked, bolt worked),
   * the slide locked back on an empty pistol, and the muzzle flash.
   */
  gunCycle(dt, s) {
    const wp = this.weapon;
    const rec = s.recoil || 0;
    if (rec > this.prevRec + 0.3) {
      this.shotT = 0;
      const fl = wp.parts?.flash;
      if (fl) {
        fl.rotation.z = Math.random() * Math.PI;
        const k = wp.w.id === 'shotgun' ? 1.35 : wp.w.id === 'pistol' ? 0.75 : wp.w.id === 'sniper' ? 1.25 : 1;
        fl.scale.setScalar(k * (0.75 + Math.random() * 0.5));
      }
    } else this.shotT += dt;
    this.prevRec = rec;
    this.readyT = s.aim ? 3.5 : Math.max(0, this.readyT - dt);
    const M = wp.model;
    const t = this.shotT;
    const cyc = (t0, t1) => {
      if (t < t0 || t > t1) return 0;
      const u = (t - t0) / (t1 - t0);
      const v = u < 0.42 ? u / 0.42 : 1 - (u - 0.42) / 0.58;
      return v * v * (3 - 2 * v);
    };
    let k;
    if (M.pump) k = cyc(0.14, 0.5);
    else if (M.bolt) k = cyc(0.32, 0.95);
    else k = t < 0.025 ? t / 0.025 : t < 0.085 ? 1 - (t - 0.025) / 0.06 : 0;
    if (M.lockBack && s.empty) k = 1;
    this.slideK = Math.max(k, this.rackK || 0);
    const P = wp.parts;
    if (!P) return;
    if (P.slide) P.slide.position.z = -(M.slideTravel || 0) * this.slideK;
    if (P.handle) P.handle.position.z = -(M.handleTravel || 0) * (this.rackK || 0);
    if (P.flash) P.flash.visible = t < 0.05 && rec > 0;
  }

  resetMag() {
    const P = this.weapon.parts;
    this.rackK = 0;
    if (P?.mag) {
      P.mag.position.set(0, 0, 0);
      P.mag.visible = true;
    }
  }

  /**
   * Not aiming. Long guns: low ready, stock in the shoulder, muzzle down and across the body,
   * both hands on. Pistols: two-handed low ready for a while after aiming, else one hand at
   * the side.
   */
  poseReady(s) {
    const wp = this.weapon;
    const w = wp.w;
    const rifle = w.cls === 'rifle';
    // Holstered (NPCs hide the gun until they draw) or a pistol after a while: one hand.
    if (!wp.pivot.visible || (!rifle && this.readyT <= 0)) {
      this.poseCarry(s);
      return false;
    }
    const piv = wp.pivot;
    const chest = this.bones[B.chest];
    if (piv.parent !== chest) chest.add(piv);
    this.weaponAim = 'ready';
    if (rifle) {
      _q.setFromAxisAngle(_Y, 0.32);
      _qr.setFromAxisAngle(_X, 0.62);
      _q.multiply(_qr);
      const st = wp.model.stock || [0, 0.04, -0.28];
      _t.set(st[0], st[1], st[2]).applyQuaternion(_q);
      _grip.set(RIFLE_BUTT.x + 0.03, RIFLE_BUTT.y - 0.06, RIFLE_BUTT.z + 0.02).sub(_t);
    } else {
      _q.setFromAxisAngle(_X, 0.72);
      _grip.set(-0.035, -0.02, 0.27);
    }
    // A little weight in the walk.
    const sw = Math.sin(this.phase || 0) * Math.min(1, (s.speed || 0) / 3) * 0.012;
    _grip.y += sw;
    piv.position.copy(_grip);
    piv.quaternion.copy(_q);
    this.supportPoint(_sup, _q, _grip);
    this.solveArm(B.upperArmR, _grip, rifle ? POLE_R_RIFLE : POLE_R_PISTOL);
    this.solveArm(B.upperArmL, _sup, rifle ? POLE_L_RIFLE : POLE_L_PISTOL);
    if (rifle) this.tgt[B.chest * 3 + 1] -= 0.06;
    this.blend = 16;
    return true;
  }

  /**
   * Reload (s.reload 0..1): the gun comes in front of the chest canted towards the support hand,
   * which strips the magazine, stows it, brings a fresh one, seats it and works the action.
   * The shotgun is fed shell by shell through its loading port instead.
   */
  poseReload(s) {
    const wp = this.weapon;
    const w = wp.w;
    const M = wp.model;
    const P = wp.parts || {};
    const rifle = w.cls === 'rifle';
    const u = clamp(s.reload, 0, 1);
    const piv = wp.pivot;
    const chest = this.bones[B.chest];
    if (piv.parent !== chest) chest.add(piv);
    this.weaponAim = 'reload';
    if (rifle) {
      _q.setFromAxisAngle(_Y, 0.38);
      _qr.setFromAxisAngle(_X, 0.3);
      _q.multiply(_qr);
      _qr.setFromAxisAngle(_V.set(0, 0, 1), 0.55);
      _q.multiply(_qr);
      _grip.set(-0.11, -0.06, 0.26);
    } else {
      _q.setFromAxisAngle(_X, -0.35);
      _qr.setFromAxisAngle(_V.set(0, 0, 1), 0.45);
      _q.multiply(_qr);
      _grip.set(-0.04, 0.06, 0.3);
    }
    piv.position.copy(_grip);
    piv.quaternion.copy(_q);
    const toChest = (out, a) => out.set(a[0], a[1], a[2]).applyQuaternion(_q).add(_grip);
    const support = this.supportPoint(_A, _q, _grip).clone();
    const pouch = _B.set(0.14, -0.3, 0.06);
    const ease = (x) => {
      const c = clamp(x, 0, 1);
      return c * c * (3 - 2 * c);
    };
    const hand = _C;
    let magFollow = false;
    let magHidden = false;
    this.rackK = 0;
    if (M.pump) {
      // Shells into the loading port, then one pump.
      const port = toChest(_D2, M.loadAt || [0, -0.01, 0.08]).clone();
      if (u < 0.08) hand.copy(support).lerp(pouch, ease(u / 0.08));
      else if (u < 0.86) {
        const k = ((u - 0.08) / 0.78) * 4;
        const f = k % 1;
        const a = f < 0.5 ? ease(f / 0.5) : 1 - ease((f - 0.5) / 0.5);
        hand.copy(pouch).lerp(port, a);
      } else hand.copy(pouch).lerp(support, ease((u - 0.86) / 0.08));
      if (u > 0.92) {
        this.rackK = Math.sin(((u - 0.92) / 0.08) * Math.PI);
        hand.copy(this.supportPoint(_D2, _q, _grip));
      }
    } else {
      const well = toChest(_D2, M.magAt || [0, -0.08, 0.1]).clone();
      const charge = toChest(_E, M.charge || M.magAt || [0, 0.06, 0]).clone();
      const back = _t.set(0, 0, -(M.handle ? M.handleTravel : M.slideTravel || 0.03)).applyQuaternion(_q);
      const chargeBack = charge.clone().add(back);
      if (u < 0.14) hand.copy(support).lerp(well, ease(u / 0.14));
      else if (u < 0.38) {
        hand.copy(well).lerp(pouch, ease((u - 0.14) / 0.24));
        magFollow = true;
      } else if (u < 0.5) {
        hand.copy(pouch);
        magFollow = true;
        magHidden = u > 0.41 && u < 0.47;
      } else if (u < 0.7) {
        hand.copy(pouch).lerp(well, ease((u - 0.5) / 0.2));
        magFollow = true;
      } else if (u < 0.76) hand.copy(well);
      else if (u < 0.84) hand.copy(well).lerp(charge, ease((u - 0.76) / 0.08));
      else if (u < 0.92) {
        const a = u < 0.88 ? ease((u - 0.84) / 0.04) : 1 - ease((u - 0.88) / 0.04);
        hand.copy(charge).lerp(chargeBack, a);
        this.rackK = a;
      } else hand.copy(charge).lerp(support, ease((u - 0.92) / 0.08));
      if (P.mag) {
        if (magFollow) {
          // Magazine rides in the hand: its offset back in the gun frame.
          _t.copy(hand).sub(well);
          _qi.copy(_q).invert();
          P.mag.position.copy(_t.applyQuaternion(_qi));
        } else P.mag.position.set(0, 0, 0);
        P.mag.visible = !magHidden;
      }
    }
    this.solveArm(B.upperArmR, _grip, rifle ? POLE_R_RIFLE : POLE_R_PISTOL);
    this.solveArm(B.upperArmL, hand, POLE_L_PISTOL);
    // Eyes on the gun.
    this.tgt[B.head * 3] = 0.42;
    this.tgt[B.neck * 3] = 0.12;
    this.tgt[B.chest * 3] += 0.05;
    this.blend = 18;
    return true;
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
    _qcl.setFromEuler(_eu.set(this.cur[ci], this.cur[ci + 1], this.cur[ci + 2])).invert();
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

  /** Melee: jabs and hooks with the fists, a horizontal swing with the bat. atkT 0..1. */
  poseAttack(s) {
    const t = clamp(s.atkT || 0, 0, 1);
    const hit = Math.max(0, Math.sin(Math.min(1, t * 1.6) * Math.PI)); // fast out, slower back
    this.fightTo = 1;
    // The whole body goes into it: down and forward onto the front foot, back heel up.
    const right = s.atk !== 'jabL';
    this.loco.hipY -= (right ? 0.035 : 0.02) * hit;
    this.rootPitch += (right ? 0.09 : 0.05) * hit;
    this.heel = right ? 0.5 * hit : 0.12 * hit;
    switch (s.atk) {
      case 'jabL':
        this.poseGuard();
        this.set(B.upperArmL, -0.95 - 0.7 * hit, 0, -0.18 + 0.12 * hit);
        this.set(B.lowerArmL, -1.75 + 1.6 * hit);
        this.tgt[B.chest * 3 + 1] = -0.35 * hit;
        this.tgt[B.hips * 3 + 1] -= 0.12 * hit;
        this.set(B.clavL, 0, -0.16 * hit, 0);
        break;
      case 'jabR':
        this.poseGuard();
        this.set(B.upperArmR, -0.85 - 0.8 * hit, 0, 0.18 - 0.1 * hit);
        this.set(B.lowerArmR, -1.85 + 1.75 * hit);
        this.tgt[B.chest * 3 + 1] = 0.45 * hit;
        this.tgt[B.hips * 3 + 1] += 0.15 * hit;
        this.set(B.clavR, 0, 0.18 * hit, 0);
        break;
      case 'hook': {
        this.poseGuard();
        const e = clamp(t * 2.2, 0, 1);
        this.set(B.upperArmR, -1.45, 0, lerp(-0.5, 0.55, e) * (t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3));
        this.set(B.lowerArmR, -0.7);
        this.tgt[B.chest * 3 + 1] = lerp(-0.5, 0.75, e) * (t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);
        this.tgt[B.spine * 3 + 1] = 0.2 * hit;
        break;
      }
      case 'swing': {
        // Wind up to the right, sweep through to the left, recover.
        const e = t < 0.3 ? 0 : clamp((t - 0.3) / 0.28, 0, 1);
        const sweep = t < 0.3 ? -t / 0.3 : lerp(-1, 1, e * e * (3 - 2 * e));
        const back = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
        this.set(B.upperArmR, -1.55 + (1 - back) * 1.3, 0, 0.25);
        this.set(B.lowerArmR, -0.25);
        this.set(B.upperArmL, -1.3 + (1 - back) * 1.0, 0, -0.62);
        this.set(B.lowerArmL, -0.55);
        this.tgt[B.chest * 3 + 1] = sweep * 0.95 * back;
        this.tgt[B.spine * 3 + 1] = sweep * 0.35 * back;
        break;
      }
      default:
        this.posePunch({ t });
    }
    this.blend = 24;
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
