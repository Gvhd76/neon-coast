import * as THREE from 'three';
import { Vehicle } from './Vehicle.js';
import { getBikeGeometry } from './BikeModels.js';
import { riderGeometry, riderLook } from './Riders.js';
import { characterMaterial } from '../entities/CharacterModel.js';
import { peopleMaterial, peopleReady } from '../entities/People.js';
import { clamp, damp } from '../core/math.js';
import { RIDING as R } from '../config/tuning.js';

const _m = new THREE.Matrix4();
const _f = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _axis = new THREE.Vector3();

/**
 * A motorcycle: the cars' physics on two wheels, plus everything a car does not do. It leans into
 * its corners, lifts the front wheel (handbrake button with the gas on), rests on its stand,
 * and in a hard crash throws the rider and ends up on its side.
 */
export class Motorcycle extends Vehicle {
  constructor(sys, model, color, opts = {}) {
    super(sys, model, color, opts);
    this.bike = true;
    // A slim bike would otherwise spin like a top at every touch.
    this.inertia *= 2.2;
  }

  geometryFor(color) {
    return getBikeGeometry(this.model, color);
  }

  buildVisual(npcDriver) {
    const M = this.sys.mats;
    this.lean = 0;
    this.leanV = 0;
    this.wheelie = 0; // how far the front is up (rad)
    this.wheelieV = 0;
    this.wheelieT = 0; // seconds on one wheel
    this.fallen = false;
    this.fallSide = 1;
    this.fall01 = 0;
    this.holding = false; // someone is holding it upright (getting on or off)
    this.footDown = 1;
    this.vx0 = this.vz0 = 0;
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);
    this.bodyMesh = new THREE.Mesh(this.geo.body, M.paint);
    this.bodyMesh.castShadow = this.bodyMesh.receiveShadow = true;
    // Fork, bars and headlamp turn together about the steering head.
    this.forkGroup = new THREE.Group();
    this.forkGroup.position.set(0, ...this.info.head);
    this.forkMesh = new THREE.Mesh(this.geo.fork, M.paint);
    this.forkMesh.castShadow = true;
    this.lightsMesh = new THREE.Mesh(this.geo.lens, M.lights);
    this.forkGroup.add(this.forkMesh);
    (this.info.fixedLamp ? this.bodyGroup : this.forkGroup).add(this.lightsMesh); // (a full fairing keeps its lamps)
    this.brakeMesh = new THREE.Mesh(this.geo.brake, M.brake);
    this.brakeMesh.visible = false;
    this.standMesh = new THREE.Mesh(this.geo.stand, M.paint); // side stand, folded away while riding
    this.farMesh = new THREE.Mesh(this.geo.far, M.paint);
    this.farMesh.visible = false;
    this.bodyGroup.add(this.bodyMesh, this.forkGroup, this.brakeMesh, this.standMesh, this.farMesh);
    if (this.geo.barred) {
      this.barRed = new THREE.Mesh(this.geo.barred, M.redOff);
      this.barBlue = new THREE.Mesh(this.geo.barblue, M.blueOff);
      this.bodyGroup.add(this.barRed, this.barBlue);
    }
    // Clear things of the modelled bikes: the cover of the headlamp or a windscreen, turning with the bars or not.
    this.clear = [['forkglass', this.forkGroup], ['glass', this.bodyGroup]].filter(([k]) => this.geo[k]).map(([k, to]) => {
      const m = new THREE.Mesh(this.geo[k], M.glass);
      m.name = k;
      m.renderOrder = 1;
      to.add(m);
      return m;
    });
    if (this.geo.blink) {
      // Turn signals, as the cars have them (there is no reversing lamp).
      this.turnHeld = this.turn = 0;
      const [left, right] = [1, -1].map((s) => {
        const m = new THREE.Mesh(this.geo.blink, M.blink);
        m.scale.x = s;
        m.visible = false;
        this.bodyGroup.add(m);
        return m;
      });
      this.signals = [{}, left, right, {}];
    }
    this.doorPivot = new THREE.Group(); // (no door; the shared code turns it)
    this.riderMesh = null;
    this.riderIdx = Math.floor(Math.random() * 997);
    this.npcVisible = !!npcDriver;
    this.near = true;
    // The light on the road stays flat while the bike leans.
    this.flat = new THREE.Group();
    this.pool = new THREE.Mesh(this.sys.poolGeo, M.headPool);
    this.pool.position.set(0, 0.06, this.info.front + 5);
    this.pool.scale.set(0.75, 1, 1);
    this.pool.visible = false;
    this.flat.add(this.pool);
    // (The front and the rear wheel of a modelled bike are of two kinds.)
    this.wheelSets = this.info.wheels.map((w) => this.sys.wheelSet(w.kind || this.info.wheelKind));
    this.wheelSlots = this.wheelSets.map((s) => s.alloc(1)[0]);
    this.sys.scene.add(this.root, this.flat);
    this.syncRider();
    this.syncVisual(0);
  }

  /** The traffic's rider: a person baked in the riding pose (feet on the pegs, or one down). */
  syncRider() {
    if (this.npcVisible && !this.riderMesh) {
      this.riderMesh = new THREE.Mesh(undefined, peopleReady() ? peopleMaterial() : characterMaterial());
      this.bodyGroup.add(this.riderMesh);
    }
    if (!this.riderMesh) return;
    this.riderMesh.visible = this.npcVisible;
    if (!this.npcVisible) return;
    this.riderMesh.castShadow = this.near;
    const stop = this.near && this.footDown > 0.5;
    this.riderMesh.geometry = riderGeometry(this.model, this.info, this.riderIdx, stop, !this.near);
  }

  /** What the rider looks like (the one thrown off is the same person). */
  get riderLook() {
    return riderLook(this.model, this.riderIdx);
  }

  setDriverVisible(v) {
    this.npcVisible = v;
    this.syncRider();
  }

  setPaint(color) {
    this.color = color;
    this.geo = this.geometryFor(color);
    this.farMesh.geometry = this.geo.far;
    this.dropFine();
    this.wear(this.geo);
    if (this.close) this.setClose(true);
  }

  /** Put on a set of bodywork: the plain one, or the finely modelled one. */
  wear(skin) {
    this.skin = skin;
    this.bodyMesh.geometry = skin.body;
    this.forkMesh.geometry = skin.fork;
    this.lightsMesh.geometry = skin.lens;
    this.brakeMesh.geometry = skin.brake;
    this.standMesh.geometry = skin.stand;
    for (const m of this.clear) m.geometry = skin[m.name];
    if (this.signals) this.signals[1].geometry = this.signals[2].geometry = skin.blink;
    if (this.barRed) {
      this.barRed.geometry = skin.barred;
      this.barBlue.geometry = skin.barblue;
    }
    if (this.nearSlots) {
      this.nearWheels(true);
      this.syncVisual();
    }
  }

  setWheel(i, m) {
    if (this.nearSlots && this.nearSlots[i] >= 0) this.nearSets[i].setNear(this.nearSlots[i], m);
    else this.wheelSets[i].set(this.wheelSlots[i], m);
  }

  nearWheels(near) {
    if (near && !this.plateSlots) this.plateSlots = this.sys.plates.alloc(this);
    else if (!near) this.freePlates();
    const fine = !!this.fine;
    if (this.nearSlots && (!near || this.nearFine !== fine)) this.freeNearWheels();
    if (near && !this.nearSlots) {
      this.nearFine = fine;
      this.nearSets = fine ? this.info.wheels.map((w) => this.sys.wheelSet(`${w.kind}!`)) : this.wheelSets;
      this.nearSlots = this.nearSets.map((s) => s.allocNear(1)[0]);
      this.wheelSets.forEach((s, i) => s.hide(this.wheelSlots[i]));
    }
  }

  freeNearWheels() {
    this.nearSets?.forEach((s, i) => this.nearSlots && s.freeNear([this.nearSlots[i]]));
    this.nearSlots = null;
  }

  // ------------------------------------------------------------------ physics
  update(dt) {
    this.vx0 = this.vx;
    this.vz0 = this.vz;
    if (!this.driver && !this.fallen && !this.holding && !this.reservedBy && this.speed > 2.5) this.fall();
    if (this.fallen) {
      this.slide(dt);
      return;
    }
    const brakeBtn = this.handbrake;
    const steer = this.steer;
    const s = this.spec;
    // Handbrake button with the gas on: up on the back wheel. Without gas it is the rear brake.
    const pop = brakeBtn && !!this.driver && this.throttle > 0.3 && this.brake < 0.2 && this.forward > 1.5 && this.surface !== 'water';
    if (pop) {
      this.handbrake = false;
      const want = s.wheelie * (0.8 + 0.2 * this.throttle);
      this.wheelieV += ((want - this.wheelie) * R.wheelieRise - this.wheelieV * R.wheelieCalm) * dt;
    } else if (this.wheelie > 0 || this.wheelieV > 0) {
      // Gravity brings the front down again, the brake sooner; the gas slows the drop.
      this.wheelieV -= (R.wheelieFall * (1 - 0.45 * this.throttle) + this.brake * 12) * dt;
    }
    this.wheelie += this.wheelieV * dt;
    if (this.wheelie <= 0) {
      if (this.wheelieV < -0.8) {
        this.pitchV += Math.min(1.6, -this.wheelieV * 0.7); // the fork takes the landing
        this.landed = -this.wheelieV;
      }
      this.wheelie = 0;
      this.wheelieV = 0;
    }
    this.wheelieT = this.wheelie > 0.12 ? this.wheelieT + dt : 0;
    // On one wheel the bars do little: only the weight steers.
    if (this.wheelie > 0.05) this.steer *= 1 - 0.65 * Math.min(1, this.wheelie / 0.4);
    super.update(dt);
    this.handbrake = brakeBtn;
    this.steer = steer;
  }

  /** On its side: scrapes along until friction stops it. */
  slide(dt) {
    this.wheelie = Math.max(0, this.wheelie - 3 * dt);
    this.wheelieV = 0;
    this.throttle = 0;
    this.gas = this.brk = this.spin = this.lock = 0;
    this.gear = 1;
    this.engR = 0;
    const sp = Math.hypot(this.vx, this.vz);
    if (this.wake > 0) this.wake -= dt;
    else if (sp < 0.05 && Math.abs(this.w) < 0.02) {
      this.vx = this.vz = this.w = this.speed = this.forward = this.lateral = 0;
      this.sleeping = true;
      return;
    }
    this.sleeping = false;
    const k = sp > 0 ? Math.max(0, sp - R.slideFriction * dt) / sp : 0;
    this.vx *= k;
    this.vz *= k;
    this.w *= Math.exp(-2.6 * dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.h += this.w * dt;
    this.speed = sp * k;
    this.forward = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h);
    this.lateral = 0;
    this.slip = 0;
    this.drift = 0;
    this.aLong = this.aLat = this.turn = 0;
    this.syncBox();
  }

  /** Over it goes, onto side sd (+1 left). */
  fall(sd = Math.random() < 0.5 ? 1 : -1) {
    if (this.fallen) return;
    this.fallen = true;
    this.fallSide = sd;
    this.wake = Math.max(this.wake, 0.8);
    this.sleeping = false;
    this.settled = 0;
    this.throttle = 0;
    this.siren = false;
  }

  /** Picked up again. */
  standUp() {
    this.fallen = false;
    this.settled = 0;
    this.sleeping = false;
    this.wake = 0.3;
  }

  // ------------------------------------------------------------------ visuals
  postUpdate(dt, night, time) {
    // Lean: gravity and cornering balance along the bike (it follows the real path, so it looks
    // right in a drift too), a light spring takes it there. Parked, it rests on its side stand.
    let want;
    if (this.fallen) want = 0;
    else if (this.driver) want = -clamp(Math.atan2(this.aLat, 9.8) * R.leanGain, -this.spec.maxLean, this.spec.maxLean) + 0.05 * this.footDown;
    else want = this.holding ? 0.02 : -R.standLean;
    this.lean = damp(this.lean, want, this.driver ? R.leanRate : 5, dt);
    this.fall01 = clamp(this.fall01 + (this.fallen ? dt / 0.42 : -dt / 0.55), 0, 1);
    // One foot goes down when the bike stops.
    const stop = this.footDown > 0.5;
    this.footDown = damp(this.footDown, this.speed < 1.4 && this.wheelie === 0 ? 1 : 0, 9, dt);
    if (this.npcVisible && stop !== this.footDown > 0.5) this.syncRider();
    if (Math.abs(this.lean - want) > 0.004 || (this.fall01 > 0 && this.fall01 < 1)) this.settled = -1;
    this.standMesh.visible = this.near && !this.driver && !this.holding;
    super.postUpdate(dt, night, time);
    if (this.fallen) this.pool.visible = false;
  }

  syncVisual() {
    const f = this.fall01;
    const fe = f * f * (3 - 2 * f);
    const w = this.wheelie;
    const zr = this.info.wheels[1].z;
    // The tail stays on the ground: a wheelie turns about the rear tyre's contact.
    const back = zr * (1 - Math.cos(w));
    const sn = Math.sin(this.rh);
    const cs = Math.cos(this.rh);
    this.root.position.set(this.rx + sn * back, this.y - zr * Math.sin(w) + fe * R.lieHeight, this.rz + cs * back);
    const roll = this.lean * (1 - fe) - this.fallSide * R.lieAngle * fe;
    _e.set(this.pitch + this.bodyPitch * (w > 0 ? 0 : 1) - w, this.rh, roll + this.roll * 0.3, 'YXZ');
    this.root.quaternion.setFromEuler(_e);
    this.flat.position.set(this.rx, this.y, this.rz);
    this.flat.rotation.y = this.rh;
    // Bars: wide at walking pace, a touch at speed. (A baked rider's hands stay near the grips.)
    const sp = Math.abs(this.forward);
    const max = this.driver && this.driver !== 'player' ? 0.2 : 0.55;
    let turn = clamp((-this.steerCur * 0.6) / (1 + sp * 0.16) - this.beta * 0.5 * this.drift, -max, max);
    if (this.fallen) turn = this.fallSide * 0.45 * fe;
    else if (!this.driver && !this.holding) turn = 0.42;
    this.barTurn = turn;
    _axis.fromArray(this.info.axis);
    this.forkGroup.quaternion.setFromAxisAngle(_axis, turn);
    this.root.updateMatrixWorld();
    this.flat.updateMatrixWorld();
    for (let i = 0; i < 2; i++) {
      const wd = this.info.wheels[i];
      _q.setFromAxisAngle(_v.set(1, 0, 0), wd.front ? this.wheelSpin : this.wheelSpinR);
      if (wd.front) {
        // Turns with the fork, about the steering head.
        const [hy, hz] = this.info.head;
        _m.compose(_v.set(0, wd.r - hy, wd.z - hz), _q, _s.set(wd.w, wd.r, wd.r));
        _f.compose(_v.set(0, hy, hz), this.forkGroup.quaternion, _s.set(1, 1, 1));
        _m.premultiply(_f);
      } else _m.compose(_v.set(0, wd.r, wd.z), _q, _s.set(wd.w, wd.r, wd.r));
      _m.premultiply(this.root.matrixWorld);
      this.setWheel(i, _m);
    }
    if (this.plateSlots) this.sys.plates.place(this.plateSlots, this.bodyGroup.matrixWorld);
  }

  /** The two grips, turning with the bars (bike frame). */
  wheelGrips(outL, outR) {
    const [gx, gy, gz] = this.info.ride.grip;
    const [hy, hz] = this.info.head;
    for (const [out, sd] of [[outL, 1], [outR, -1]]) {
      out.set(sd * gx, gy + 0.02 - hy, gz - hz).applyQuaternion(this.forkGroup.quaternion);
      out.y += hy;
      out.z += hz;
    }
    return true;
  }

  doorHandle(_inside, out) {
    return out.set(this.info.ride.grip[0], this.info.ride.grip[1], this.info.ride.grip[2]).applyMatrix4(this.root.matrixWorld);
  }

  setWrecked() {
    this.wrecked = true;
    this.burning = 0;
    this.health = 0;
    this.siren = false;
    for (const m of [this.bodyMesh, this.forkMesh, this.standMesh, this.farMesh]) m.material = this.sys.mats.burnt;
    for (const m of this.clear) m.visible = false;
    this.setDriverVisible(false);
    this.fall();
  }

  setVisible(v) {
    this.flat.visible = this.root.visible = v;
    if (v) return this.syncVisual();
    this.wheelSets.forEach((s, i) => s.hide(this.wheelSlots[i]));
    if (this.nearSlots) this.nearSets.forEach((s, i) => s.hideNear(this.nearSlots[i]));
    if (this.plateSlots) this.sys.plates.hide(this.plateSlots);
  }

  setDetail(near) {
    this.near = near;
    this.bodyMesh.visible = near;
    this.forkGroup.visible = this.lightsMesh.visible = near;
    this.farMesh.visible = !near;
    for (const m of this.clear) m.visible = near && !this.wrecked;
    if (!near && this.signals) this.signals[1].visible = this.signals[2].visible = false;
    this.nearWheels(near);
    this.standMesh.visible = near && !this.driver;
    this.syncRider();
    if (this.root.visible) this.syncVisual();
  }

  dispose() {
    this.sys.scene.remove(this.flat, this.root);
    this.dropFine();
    this.freePlates();
    this.freeNearWheels();
    this.wheelSets.forEach((s, i) => s.free([this.wheelSlots[i]]));
    this.active = false;
  }
}
