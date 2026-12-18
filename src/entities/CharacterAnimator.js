import * as THREE from 'three';
import { B } from './CharacterModel.js';
import { clamp, lerp } from '../core/math.js';

// Procedural animation: target poses are computed each frame and every bone eases towards them,
// which gives smooth blends between walking, running, jumping, sitting and falling. Guns are
// handled with a small two-bone IK: the weapon is placed where it belongs (at the shoulder when
// aiming, in the right hand when carried) and the arms reach for its grip and fore-end.

const N = 14;
/** Centre of the palm in the forearm bone's frame (the elbow is the origin). */
export const HAND_Y = -0.325;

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

// Where the gun goes when aiming, in the chest bone's frame.
const RIFLE_BUTT = new THREE.Vector3(-0.125, 0.235, 0.085); // right shoulder pocket
const PISTOL_GRIP = new THREE.Vector3(-0.045, 0.24, 0.45); // arms out, in front of the face
const AIM_PIVOT = new THREE.Vector3(0, 0.22, 0); // between the shoulders
const POLE_R_RIFLE = new THREE.Vector3(-1, -0.65, -0.35);
const POLE_L_RIFLE = new THREE.Vector3(0.25, -1, -0.05);
const POLE_R_PISTOL = new THREE.Vector3(-0.55, -1, -0.1);
const POLE_L_PISTOL = new THREE.Vector3(0.55, -1, -0.1);
// Elbows down and a little out while holding a steering wheel.
const POLE_L_DRIVE = new THREE.Vector3(0.45, -1, -0.2);
const POLE_R_DRIVE = new THREE.Vector3(-0.45, -1, -0.2);
const _MW = new THREE.Matrix4();
const _GL = new THREE.Vector3();
const _GR = new THREE.Vector3();

export class CharacterAnimator {
  constructor(mesh) {
    this.mesh = mesh;
    this.bones = mesh.skeleton.bones;
    this.rest = mesh.userData.rest;
    this.cur = new Float32Array(N * 3);
    this.tgt = new Float32Array(N * 3);
    this.phase = Math.random() * 6;
    this.time = Math.random() * 10;
    this.hipY = 0;
    this.curHipY = 0;
    this.rootPitch = 0;
    this.curRootPitch = 0;
    this.rootRoll = 0;
    this.curRootRoll = 0;
    this.blend = 14;
    this.footstep = null; // callback(foot) for audio
    this.lastStepSign = 0;
    this.lookYaw = 0;
    this.bulk = 1; // build: heavier people walk with their arms further out
    this.weapon = null; // { pivot, w, model, parts }
    this.weaponAim = false;
    this.shotT = 9; // seconds since the last shot (from the recoil signal)
    this.prevRec = 0;
    this.readyT = 0; // stays at the ready for a while after aiming
    this.slideK = 0; // 0..1 slide / pump / bolt travel this frame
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
  }

  /**
   * state: { mode, speed, grounded, vy, t (0..1 progress for transitions), turn }
   * modes: locomotion, air, sit, enter, exit, knocked, down, getup, surrender, dead
   * Upper-body extras: aim (gun raised), aimPitch, recoil, atk/atkT (melee), gesture, guard;
   * moveX/moveZ: walking direction relative to the facing (strafing while aiming).
   */
  update(dt, s) {
    this.time += dt;
    this.clear();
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
    if (this.weapon && !aimGun && this.weaponAim !== false) this.carryWeapon();
    if (gun && !(upright && reloading)) this.resetMag();

    const k = 1 - Math.exp(-this.blend * dt);
    for (let i = 0; i < N * 3; i++) this.cur[i] += (this.tgt[i] - this.cur[i]) * k;
    this.curHipY += (this.hipY - this.curHipY) * k;
    this.curRootPitch += (this.rootPitch - this.curRootPitch) * k;
    this.curRootRoll += (this.rootRoll - this.curRootRoll) * k;
    for (let b = 0; b < N; b++) {
      const bone = this.bones[b];
      bone.rotation.set(this.cur[b * 3], this.cur[b * 3 + 1], this.cur[b * 3 + 2]);
    }
    this.bones[B.hips].position.y = this.rest[B.hips].y + this.curHipY;
    this.bones[B.root].rotation.x = this.curRootPitch;
    this.bones[B.root].rotation.z = this.curRootRoll;
  }

  // ------------------------------------------------------------------ locomotion
  poseLocomotion(dt, s) {
    const speed = s.speed;
    const run = clamp((speed - 2.6) / 3.5, 0, 1);
    const sprint = clamp((speed - 5.6) / 1.6, 0, 1);
    const moving = clamp(speed / 1.2, 0, 1);
    const stride = lerp(1.3, 2.4, run);
    this.phase += (speed / stride) * Math.PI * dt;
    const p = this.phase;
    const sp = Math.sin(p);
    const cp = Math.cos(p);
    // Direction of travel relative to the facing: forward by default, sideways when strafing.
    const mz = s.moveZ ?? 1;
    const mx = s.moveX ?? 0;
    const legAmp = lerp(0.5, 0.86, run) * moving;
    const knee = lerp(0.5, 1.3, run) * moving;
    this.set(B.upperLegL, -sp * legAmp * mz, 0, sp * legAmp * 0.55 * mx);
    this.set(B.upperLegR, sp * legAmp * mz, 0, -sp * legAmp * 0.55 * mx);
    // Knee bends through the swing, with a small give at heel strike.
    this.set(B.lowerLegL, Math.max(0, cp) * knee + Math.max(0, -cp) * 0.12 * moving + 0.05);
    this.set(B.lowerLegR, Math.max(0, -cp) * knee + Math.max(0, cp) * 0.12 * moving + 0.05);
    // Arms swing against the legs; the forward arm bends more at the elbow.
    const armAmp = lerp(0.42, 0.95, run) * moving * (0.55 + 0.45 * Math.abs(mz));
    const out = 0.08 + 0.05 * run + (this.bulk - 1) * 0.5;
    this.set(B.upperArmL, sp * armAmp, 0, out);
    this.set(B.upperArmR, -sp * armAmp, 0, -out);
    const elbow = lerp(0.22, 1.35, run) * moving + 0.1;
    this.set(B.lowerArmL, -elbow - Math.max(0, -sp) * 0.35 * moving);
    this.set(B.lowerArmR, -elbow - Math.max(0, sp) * 0.35 * moving);
    // Pelvis twist and drop, counter-rotating shoulders, steady head: a weighty walk.
    const hipYaw = sp * lerp(0.13, 0.09, run) * moving;
    const hipRoll = -cp * 0.05 * moving * (1 - run * 0.4);
    this.set(B.hips, 0, hipYaw, hipRoll);
    this.set(B.spine, 0.03 + run * 0.16 + sprint * 0.08, sp * 0.04 * moving, -hipRoll * 0.6);
    this.set(B.chest, 0, -sp * 0.15 * moving, (s.turn || 0) * -0.12);
    this.set(B.head, -cp * 0.015 * moving - run * 0.08, -(hipYaw + sp * 0.04 * moving - sp * 0.15 * moving) * 0.85, -hipRoll * 0.4);
    this.hipY = (Math.abs(cp) * 0.032 + 0.008) * moving * (1 + run) - run * 0.045;
    // Lean into turns when running.
    this.rootRoll = -(s.turn || 0) * 0.1 * run;
    // Idle: breathing, a slow weight shift from foot to foot and glancing around.
    const idle = 1 - moving;
    if (idle > 0) {
      const br = Math.sin(this.time * 1.6) * 0.025 * idle;
      const shift = Math.sin(this.time * 0.55) * 0.035 * idle;
      this.tgt[B.chest * 3] += br;
      this.tgt[B.hips * 3 + 2] += shift;
      this.tgt[B.spine * 3 + 2] -= shift * 0.8;
      this.tgt[B.upperLegL * 3 + 2] -= shift;
      this.tgt[B.upperLegR * 3 + 2] -= shift;
      this.tgt[B.upperArmL * 3 + 2] += 0.06 * idle;
      this.tgt[B.upperArmR * 3 + 2] -= 0.06 * idle;
      this.tgt[B.lowerArmL * 3] -= 0.1 * idle;
      this.tgt[B.lowerArmR * 3] -= 0.1 * idle;
      const look = Math.sin(this.time * 0.37) * Math.sin(this.time * 0.13) * 0.6;
      this.tgt[B.head * 3 + 1] += look * idle;
    }
    // Footstep events at foot plants.
    const sign = sp > 0 ? 1 : -1;
    if (moving > 0.5 && sign !== this.lastStepSign) {
      this.lastStepSign = sign;
      this.footstep?.(speed);
    }
  }

  poseAir(s) {
    const up = clamp(s.vy / 5, -1, 1);
    this.set(B.upperLegL, -0.7 - up * 0.2);
    this.set(B.lowerLegL, 1.1);
    this.set(B.upperLegR, 0.25);
    this.set(B.lowerLegR, 0.5);
    this.set(B.upperArmL, -0.5, 0, 0.5 + up * 0.2);
    this.set(B.upperArmR, -0.5, 0, -0.5 - up * 0.2);
    this.set(B.lowerArmL, -0.6);
    this.set(B.lowerArmR, -0.6);
    this.set(B.spine, 0.1);
    this.blend = 10;
  }

  poseSit(s, amount) {
    const a = amount;
    this.set(B.upperLegL, -1.45 * a, 0.08 * a);
    this.set(B.upperLegR, -1.45 * a, -0.08 * a);
    this.set(B.lowerLegL, 1.35 * a);
    this.set(B.lowerLegR, 1.35 * a);
    const steer = s.steer || 0;
    this.set(B.upperArmL, -1.0 * a + steer * 0.25, 0, 0.12);
    this.set(B.upperArmR, -1.0 * a - steer * 0.25, 0, -0.12);
    this.set(B.lowerArmL, -0.55 * a);
    this.set(B.lowerArmR, -0.55 * a);
    this.set(B.spine, -0.08 * a);
    this.set(B.head, 0, -steer * 0.25);
    this.hipY = -0.42 * a;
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
    this.blend = 22;
  }

  /** Relaxed seated pose (hands resting on the thighs, looking around). */
  poseBench() {
    this.poseSit({ steer: 0 }, 1);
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

  poseTransition(s) {
    // t: 0 = standing beside the door, 1 = seated.
    const t = clamp(s.t, 0, 1);
    const sit = s.mode === 'enter' ? clamp((t - 0.25) / 0.75, 0, 1) : clamp(1 - t / 0.75, 0, 1);
    this.poseSit(s, sit);
    // Reach for the door handle at the start of entering / end of exiting.
    const reach = s.mode === 'enter' ? clamp(1 - t * 3, 0, 1) : clamp((t - 0.6) * 3, 0, 1);
    this.tgt[B.upperArmL * 3] -= reach * 1.1;
    this.tgt[B.upperArmL * 3 + 2] += reach * 0.4;
    this.blend = 16;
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

  posePunch(s) {
    const t = clamp(s.t, 0, 1);
    const swing = Math.sin(t * Math.PI);
    this.tgt[B.upperArmR * 3] = -1.6 * swing;
    this.tgt[B.lowerArmR * 3] = -0.3;
    this.tgt[B.chest * 3 + 1] = -0.5 * swing;
    this.blend = 22;
  }

  /** Fists up (fighting stance). */
  poseGuard() {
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
    wp.pivot.position.set(0, HAND_Y, 0.004);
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
    const S = this.rest[upper];
    const e0 = this.rest[lower];
    _D.copy(target).sub(S);
    const d = _D.length();
    const L1sq = e0.lengthSq();
    const k = 2 * e0.y * HAND_Y;
    const cosT = clamp((d * d - L1sq - HAND_Y * HAND_Y) / k, -1, 1);
    const th = Math.max(0.08, Math.acos(cosT));
    // Palm in the upper arm's frame with the elbow bent by th.
    _H.set(e0.x, e0.y + HAND_Y * Math.cos(th), e0.z - HAND_Y * Math.sin(th));
    _u0.copy(_H).normalize();
    _w0.copy(e0).addScaledVector(_u0, -e0.dot(_u0)).normalize();
    _v0.crossVectors(_u0, _w0);
    _u1.copy(_D).normalize();
    _pole.copy(pole);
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
    const hit = Math.sin(Math.min(1, t * 1.6) * Math.PI); // fast out, slower back
    switch (s.atk) {
      case 'jabL':
        this.poseGuard();
        this.set(B.upperArmL, -0.95 - 0.7 * hit, 0, -0.18 + 0.12 * hit);
        this.set(B.lowerArmL, -1.75 + 1.6 * hit);
        this.tgt[B.chest * 3 + 1] = 0.35 * hit;
        break;
      case 'jabR':
        this.poseGuard();
        this.set(B.upperArmR, -0.85 - 0.8 * hit, 0, 0.18 - 0.1 * hit);
        this.set(B.lowerArmR, -1.85 + 1.75 * hit);
        this.tgt[B.chest * 3 + 1] = -0.45 * hit;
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
